// Mensagens da Agenda Pet por WhatsApp (modelos editáveis, lembretes, envio manual com link wa.me).
// As funções de gatilho (notifyAppointment) NUNCA lançam e NUNCA atrasam a resposta HTTP.
import type { Prisma } from "@prisma/client";

import { prisma } from "../../config/prisma";
import { buildTenantAccessUrl } from "../../utils/tenant-domain";
import { getWorkspaceWithTenantByTenantId, normalizePhone, sendTextMessage } from "../whatsapp.service";

import { PetAgendaError, dateToLocalDateStr, dateToLocalTime } from "./slots";

export const MESSAGE_TYPES = ["confirmation", "reminder", "ready", "cancelled", "rescheduled", "thanks"] as const;
export type PetMessageType = (typeof MESSAGE_TYPES)[number];

export const DEFAULT_MESSAGES: Record<PetMessageType, string> = {
  confirmation: "Oi {tutor}! 🐶 Agendamento confirmado na {loja}: {pet} - {servico} em {data} às {hora}{profissional}. Para consultar ou cancelar: {link}. Até lá! 🐾",
  reminder: "Oi {tutor}! 🐾 Lembrete: {pet} tem {servico} em {data} às {hora}, na {loja}. Se precisar remarcar ou cancelar: {link}",
  ready: "Oi {tutor}! 🐾 O(a) {pet} já está prontinho(a) e cheirosinho(a)! Pode vir buscar. {loja}",
  cancelled: "Oi {tutor}. O agendamento de {pet} ({servico}) em {data} às {hora} na {loja} foi cancelado. Quando quiser, agende um novo horário: {link}",
  rescheduled: "Oi {tutor}! Seu agendamento foi remarcado: {pet} - {servico} agora em {data} às {hora}{profissional}. {loja} 🐱",
  thanks: "Obrigado pela visita, {tutor}! 🐶 Foi um prazer cuidar do(a) {pet}. Esperamos vocês de novo em breve! {loja}",
};
export const DEFAULT_MSG_ENABLED: Record<PetMessageType, boolean> = {
  confirmation: true, reminder: true, ready: true, cancelled: true, rescheduled: true, thanks: false,
};
export const MESSAGE_VARIABLES = ["tutor", "pet", "servico", "data", "hora", "profissional", "loja", "endereco", "link"] as const;

export function resolveMessages(raw: unknown): Record<PetMessageType, string> {
  const out = { ...DEFAULT_MESSAGES };
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    for (const t of MESSAGE_TYPES) {
      const v = (raw as Record<string, unknown>)[t];
      if (typeof v === "string" && v.trim()) out[t] = v;
    }
  }
  return out;
}
export function resolveEnabled(raw: unknown): Record<PetMessageType, boolean> {
  const out = { ...DEFAULT_MSG_ENABLED };
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    for (const t of MESSAGE_TYPES) {
      const v = (raw as Record<string, unknown>)[t];
      if (typeof v === "boolean") out[t] = v;
    }
  }
  return out;
}

/** Substitui {variavel}; variáveis desconhecidas ficam intactas, ausentes viram texto vazio. */
export function renderPetTemplate(template: string, vars: Record<string, string>): string {
  return template
    .replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? vars[k] : m))
    .replace(/[ \t]+([.,!?])/g, "$1")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

export function formatDateBr(d: Date): string {
  const [y, m, day] = dateToLocalDateStr(d).split("-");
  return `${day}/${m}/${y}`;
}

type ApptCtx = Prisma.PetAppointmentGetPayload<{
  include: {
    patient: true;
    service: { select: { name: true } };
    professional: { select: { name: true } };
    tenant: { select: { id: true; name: true; subdomain: true; address: true; address_city: true; show_address: true } };
  };
}>;

async function loadContext(tenantId: number, appointmentId: number): Promise<ApptCtx | null> {
  return prisma.petAppointment.findFirst({
    where: { id: appointmentId, tenant_id: tenantId },
    include: {
      patient: true,
      service: { select: { name: true } },
      professional: { select: { name: true } },
      tenant: { select: { id: true, name: true, subdomain: true, address: true, address_city: true, show_address: true } },
    },
  });
}

export function templateVars(a: ApptCtx): Record<string, string> {
  const base = buildTenantAccessUrl(a.tenant.subdomain).replace(/\/+$/, "");
  return {
    tutor: a.patient.tutor_name.split(" ")[0] || a.patient.tutor_name,
    pet: a.patient.pet_name,
    servico: a.service.name,
    data: formatDateBr(a.start_at),
    hora: dateToLocalTime(a.start_at),
    profissional: a.professional?.name ? ` com ${a.professional.name}` : "",
    loja: a.tenant.name,
    endereco: a.tenant.show_address ? [a.tenant.address, a.tenant.address_city].filter(Boolean).join(" - ") : "",
    link: `${base}/agendar/consulta/${a.code}`,
  };
}

export function waLink(phoneDigits: string, text: string): string {
  let p = normalizePhone(phoneDigits);
  if (p.length <= 11) p = `55${p}`;
  return `https://wa.me/${p}?text=${encodeURIComponent(text)}`;
}

/** Monta a mensagem (prévia). exampleTemplate permite pré-visualizar um modelo ainda não salvo. */
export async function buildMessage(tenantId: number, appointmentId: number, type: PetMessageType, exampleTemplate?: string) {
  const a = await loadContext(tenantId, appointmentId);
  if (!a) throw new PetAgendaError(404, "Agendamento não encontrado.");
  const settings = await prisma.petScheduleSettings.findUnique({ where: { tenant_id: tenantId } });
  const template = exampleTemplate ?? resolveMessages(settings?.messages)[type];
  return { appt: a, settings, message: renderPetTemplate(template, templateVars(a)) };
}

async function sendViaWhatsapp(tenantId: number, phoneDigits: string, text: string): Promise<boolean> {
  try {
    const { workspace } = await getWorkspaceWithTenantByTenantId(tenantId);
    if (!workspace.is_enabled) return false;
    let phone = normalizePhone(phoneDigits);
    if (!phone) return false;
    if (phone.length <= 11) phone = `55${phone}`;
    await sendTextMessage(workspace.id, phone, text);
    return true;
  } catch (error) {
    console.error("Falha ao enviar WhatsApp da agenda pet:", error);
    return false;
  }
}

async function appendLog(tenantId: number, appointmentId: number, entry: { type: string; via: string; ok: boolean }) {
  const row = await prisma.petAppointment.findFirst({ where: { id: appointmentId, tenant_id: tenantId }, select: { notifications: true } });
  if (!row) return;
  const list = Array.isArray(row.notifications) ? (row.notifications as unknown[]) : [];
  const next = [...list, { ...entry, at: new Date().toISOString() }].slice(-50);
  await prisma.petAppointment.updateMany({ where: { id: appointmentId, tenant_id: tenantId }, data: { notifications: next as Prisma.InputJsonValue } });
}

/** Envio pedido pelo painel: tenta WhatsApp; se não houver conexão/falhar, devolve link wa.me. Ignora os toggles. */
export async function sendNow(tenantId: number, appointmentId: number, type: PetMessageType) {
  const { appt, message } = await buildMessage(tenantId, appointmentId, type);
  const sent = await sendViaWhatsapp(tenantId, appt.patient.tutor_phone, message);
  const via = sent ? "whatsapp" : "link";
  await appendLog(tenantId, appointmentId, { type, via, ok: sent }).catch(() => undefined);
  return {
    sent, via: via as "whatsapp" | "link", message,
    ...(sent ? {} : { whatsapp_link: waLink(appt.patient.tutor_phone, message) }),
  };
}

async function autoSend(tenantId: number, appointmentId: number, type: PetMessageType) {
  const settings = await prisma.petScheduleSettings.findUnique({ where: { tenant_id: tenantId } });
  if (settings && !settings.notify_whatsapp) return;
  if (!resolveEnabled(settings?.msg_enabled)[type]) return;
  const { appt, message } = await buildMessage(tenantId, appointmentId, type);
  const sent = await sendViaWhatsapp(tenantId, appt.patient.tutor_phone, message);
  if (sent) await appendLog(tenantId, appointmentId, { type, via: "whatsapp", ok: true });
}

/** Gatilho automático (não bloqueia, não lança). Só envia se o WhatsApp da loja estiver ativo e o aviso ligado. */
export function notifyAppointment(tenantId: number, appointmentId: number, type: PetMessageType = "confirmation"): void {
  setImmediate(() => {
    autoSend(tenantId, appointmentId, type).catch((error) => {
      console.error(`Falha ao notificar agendamento pet (${type}):`, error);
    });
  });
}

// ------------------------------------------------------------------ lembretes (agendador periódico)

const REMINDER_INTERVAL_MS = 5 * 60 * 1000;
let reminderLoopStarted = false;
let reminderRunning = false;

/** Idempotente: cada agendamento é "reservado" com reminder_sent_at antes do envio (updateMany condicional). */
export async function runPetReminderJob(now = new Date()) {
  if (reminderRunning) return;
  reminderRunning = true;
  try {
    const rows = await prisma.petScheduleSettings.findMany({
      where: { reminder_hours_before: { gt: 0 }, notify_whatsapp: true, tenant: { pet_enabled: true } },
      select: { tenant_id: true, reminder_hours_before: true, msg_enabled: true },
    });
    for (const s of rows) {
      if (!resolveEnabled(s.msg_enabled).reminder) continue;
      const { workspace } = await getWorkspaceWithTenantByTenantId(s.tenant_id).catch(() => ({ workspace: null }));
      if (!workspace || !workspace.is_enabled) continue; // sem WhatsApp: não faz nada (nem marca)
      const windowMs = s.reminder_hours_before * 3_600_000;
      const due = await prisma.petAppointment.findMany({
        where: {
          tenant_id: s.tenant_id, status: "confirmed", reminder_sent_at: null,
          start_at: { gt: now, lte: new Date(now.getTime() + windowMs) },
        },
        select: { id: true, created_at: true, start_at: true },
        take: 200,
      });
      for (const a of due) {
        const claimed = await prisma.petAppointment.updateMany({
          where: { id: a.id, tenant_id: s.tenant_id, reminder_sent_at: null, status: "confirmed" },
          data: { reminder_sent_at: now },
        });
        if (claimed.count === 0) continue;
        // Agendado já dentro da janela do lembrete: a confirmação basta.
        if (a.created_at.getTime() > a.start_at.getTime() - windowMs) continue;
        try {
          const { appt, message } = await buildMessage(s.tenant_id, a.id, "reminder");
          const ok = await sendViaWhatsapp(s.tenant_id, appt.patient.tutor_phone, message);
          if (ok) await appendLog(s.tenant_id, a.id, { type: "reminder", via: "whatsapp", ok: true });
          else await prisma.petAppointment.updateMany({ where: { id: a.id, tenant_id: s.tenant_id }, data: { reminder_sent_at: null } });
        } catch (error) {
          console.error("Falha no lembrete da agenda pet:", error);
          await prisma.petAppointment.updateMany({ where: { id: a.id, tenant_id: s.tenant_id }, data: { reminder_sent_at: null } }).catch(() => undefined);
        }
      }
    }
  } finally {
    reminderRunning = false;
  }
}

export function startPetReminderLoop() {
  if (reminderLoopStarted) return;
  reminderLoopStarted = true;
  const timer = setInterval(() => {
    runPetReminderJob().catch((error) => console.error("Job de lembretes da agenda pet falhou:", error));
  }, REMINDER_INTERVAL_MS);
  timer.unref?.();
}
