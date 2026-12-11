// Agenda Pet — painel (autenticado). tenant_id SEMPRE vem de req.user.tenantId. Ver docs/agenda-pet.md.
import type { Request, Response } from "express";
import { Prisma } from "@prisma/client";

import { prisma } from "../config/prisma";
import type { AuthenticatedRequest } from "../types/auth";
import {
  ALL_STATUSES, APPOINTMENT_INCLUDE, OCCUPYING_STATUSES, PetAgendaError, addDaysToDateStr, createAppointment,
  dateToLocalDateStr, dateToLocalTime, getOrCreateSettings, getSlotsForDate, localToDate,
  parseWeeklyHours, reserveSlot, safeWeeklyHours, timeToMinutes, todayLocalStr, weekdayOf, withScheduleLock,
} from "../services/pet-agenda/slots";
import { handle, serializeAppointment, serializeService } from "../services/pet-agenda/serialize";
import {
  DEFAULT_MESSAGES, MESSAGE_TYPES, MESSAGE_VARIABLES, buildMessage, notifyAppointment, resolveEnabled, renderPetTemplate, resolveMessages, sendNow,
  waLink, type PetMessageType,
} from "../services/pet-agenda/notify";
import { getWorkspaceWithTenantByTenantId } from "../services/whatsapp.service";
import * as v from "../services/pet-agenda/validation";

function tenantOf(req: Request): number {
  const t = (req as AuthenticatedRequest).user?.tenantId;
  if (!t) throw new PetAgendaError(403, "Loja não identificada.");
  return t;
}

const STEPS = [15, 20, 30, 60];
const isP2002 = (e: unknown) => (e as { code?: string })?.code === "P2002";

// ------------------------------------------------------------------ settings

async function settingsView(tenantId: number) {
  const s = await getOrCreateSettings(tenantId);
  let connected = false;
  try { connected = (await getWorkspaceWithTenantByTenantId(tenantId)).workspace.is_enabled; } catch { connected = false; }
  return {
    ...s,
    messages: resolveMessages(s.messages),
    msg_enabled: resolveEnabled(s.msg_enabled),
    default_messages: DEFAULT_MESSAGES,
    message_variables: MESSAGE_VARIABLES,
    whatsapp_connected: connected,
  };
}

export const getSettings = handle(async (req, res) => {
  res.json(await settingsView(tenantOf(req)));
});

export const updateSettings = handle(async (req, res) => {
  const tenantId = tenantOf(req);
  const b = v.body(req);
  await getOrCreateSettings(tenantId);
  const data: Prisma.PetScheduleSettingsUpdateInput = {};
  if (b.slot_step_min !== undefined) {
    const n = v.int(b.slot_step_min, "O intervalo dos horários", 5, 240);
    if (!STEPS.includes(n)) throw new PetAgendaError(422, "O intervalo dos horários deve ser 15, 20, 30 ou 60 minutos.");
    data.slot_step_min = n;
  }
  if (b.min_notice_hours !== undefined) data.min_notice_hours = v.int(b.min_notice_hours, "A antecedência mínima", 0, 720);
  if (b.max_advance_days !== undefined) data.max_advance_days = v.int(b.max_advance_days, "O limite de dias à frente", 1, 365);
  if (b.capacity !== undefined) data.capacity = v.int(b.capacity, "A capacidade", 1, 50);
  if (b.cancel_limit_hours !== undefined) data.cancel_limit_hours = v.int(b.cancel_limit_hours, "O prazo de cancelamento", 0, 720);
  if (b.auto_confirm !== undefined) data.auto_confirm = v.bool(b.auto_confirm, "Confirmação automática");
  if (b.booking_enabled !== undefined) data.booking_enabled = v.bool(b.booking_enabled, "Agendamento online");
  if (b.notify_whatsapp !== undefined) data.notify_whatsapp = v.bool(b.notify_whatsapp, "Aviso por WhatsApp");
  if (b.weekly_hours !== undefined) data.weekly_hours = parseWeeklyHours(b.weekly_hours) as unknown as Prisma.InputJsonValue;
  if (b.page_title !== undefined) data.page_title = v.str(b.page_title, 120, "O título");
  if (b.page_intro !== undefined) data.page_intro = v.str(b.page_intro, 2000, "O texto de apresentação");
  if (b.cover_url !== undefined) data.cover_url = v.url(b.cover_url, "A capa");
  if (b.accent_color !== undefined) data.accent_color = v.hexColor(b.accent_color, "A cor de destaque");
  if (b.reminder_hours_before !== undefined) data.reminder_hours_before = v.int(b.reminder_hours_before, "A antecedência do lembrete", 0, 168);
  if (b.messages !== undefined) {
    if (!b.messages || typeof b.messages !== "object" || Array.isArray(b.messages)) throw new PetAgendaError(422, "Modelos de mensagem inválidos.");
    const cur = resolveMessages((await prisma.petScheduleSettings.findUnique({ where: { tenant_id: tenantId } }))?.messages);
    for (const [k, val] of Object.entries(b.messages as Record<string, unknown>)) {
      if (!(MESSAGE_TYPES as readonly string[]).includes(k)) throw new PetAgendaError(422, `Tipo de mensagem desconhecido: ${k}.`);
      const t = v.str(val, 1000, "O modelo de mensagem", true)!;
      cur[k as PetMessageType] = t;
    }
    data.messages = cur as unknown as Prisma.InputJsonValue;
  }
  if (b.msg_enabled !== undefined) {
    if (!b.msg_enabled || typeof b.msg_enabled !== "object" || Array.isArray(b.msg_enabled)) throw new PetAgendaError(422, "Avisos inválidos.");
    const cur = resolveEnabled((await prisma.petScheduleSettings.findUnique({ where: { tenant_id: tenantId } }))?.msg_enabled);
    for (const [k, val] of Object.entries(b.msg_enabled as Record<string, unknown>)) {
      if (!(MESSAGE_TYPES as readonly string[]).includes(k)) throw new PetAgendaError(422, `Tipo de mensagem desconhecido: ${k}.`);
      cur[k as PetMessageType] = v.bool(val, "Aviso");
    }
    data.msg_enabled = cur as unknown as Prisma.InputJsonValue;
  }
  await prisma.petScheduleSettings.update({ where: { tenant_id: tenantId }, data });
  res.json(await settingsView(tenantId));
});

// ------------------------------------------------------------------ serviços

async function serviceData(b: Record<string, unknown>, partial: boolean) {
  const d: Prisma.PetServiceUncheckedUpdateInput = {};
  if (!partial || b.name !== undefined) d.name = v.str(b.name, 120, "o nome do serviço", true)!;
  if (b.description !== undefined) d.description = v.str(b.description, 2000, "A descrição");
  if (!partial || b.price !== undefined) d.price = v.money(b.price, "O preço");
  if (!partial || b.duration_min !== undefined) d.duration_min = v.durationMin(b.duration_min);
  if (b.species !== undefined) d.species = v.species(b.species, true);
  if (b.price_by_size !== undefined) {
    const p = v.priceBySize(b.price_by_size);
    d.price_by_size = p === null ? Prisma.DbNull : (p as Prisma.InputJsonValue);
  }
  if (b.color !== undefined) d.color = v.hexColor(b.color, "A cor");
  if (b.image_url !== undefined) d.image_url = v.url(b.image_url, "A imagem");
  if (b.is_active !== undefined) d.is_active = v.bool(b.is_active, "Ativo");
  if (b.sort_order !== undefined) d.sort_order = v.int(b.sort_order, "A ordem", 0, 100000);
  return d;
}

export const listServices = handle(async (req, res) => {
  const rows = await prisma.petService.findMany({ where: { tenant_id: tenantOf(req) }, orderBy: [{ sort_order: "asc" }, { id: "asc" }] });
  res.json(rows.map(serializeService));
});

export const createService = handle(async (req, res) => {
  const tenantId = tenantOf(req);
  const b = v.body(req);
  const d = await serviceData(b, false);
  const row = await prisma.petService.create({
    data: {
      tenant_id: tenantId, name: d.name as string, description: d.description as string | null | undefined,
      price: d.price as number, duration_min: d.duration_min as number, species: (d.species as string) ?? "all",
      price_by_size: d.price_by_size === Prisma.DbNull ? undefined : (d.price_by_size as Prisma.InputJsonValue | undefined),
      color: d.color as string | null | undefined, image_url: d.image_url as string | null | undefined,
      is_active: d.is_active as boolean | undefined, sort_order: d.sort_order as number | undefined,
    },
  });
  res.status(201).json(serializeService(row));
});

export const updateService = handle(async (req, res) => {
  const tenantId = tenantOf(req);
  const id = v.id(req.params.id, "Serviço");
  const found = await prisma.petService.findFirst({ where: { id, tenant_id: tenantId }, select: { id: true } });
  if (!found) throw new PetAgendaError(404, "Serviço não encontrado.");
  const b = v.body(req);
  const d = await serviceData(b, true);
  const row = await prisma.petService.update({ where: { id }, data: d });
  res.json(serializeService(row));
});

export const deleteService = handle(async (req, res) => {
  const tenantId = tenantOf(req);
  const id = v.id(req.params.id, "Serviço");
  const found = await prisma.petService.findFirst({ where: { id, tenant_id: tenantId }, select: { id: true } });
  if (!found) throw new PetAgendaError(404, "Serviço não encontrado.");
  const used = await prisma.petAppointment.count({ where: { tenant_id: tenantId, service_id: id } });
  if (used > 0) {
    await prisma.petService.update({ where: { id }, data: { is_active: false } });
    res.json({ ok: true, deactivated: true, message: "O serviço tem atendimentos no histórico e foi desativado em vez de excluído." });
    return;
  }
  await prisma.petService.delete({ where: { id } });
  res.json({ ok: true, deactivated: false });
});

// ------------------------------------------------------------------ profissionais

async function professionalServiceIds(tenantId: number, raw: unknown): Promise<number[] | null> {
  if (raw === null) return null;
  if (!Array.isArray(raw)) throw new PetAgendaError(422, "Lista de serviços inválida.");
  const ids = [...new Set(raw.map((x) => v.id(x, "Serviço")))];
  if (ids.length) {
    const count = await prisma.petService.count({ where: { tenant_id: tenantId, id: { in: ids } } });
    if (count !== ids.length) throw new PetAgendaError(422, "Algum serviço informado não existe.");
  }
  return ids;
}

export const listProfessionals = handle(async (req, res) => {
  res.json(await prisma.petProfessional.findMany({ where: { tenant_id: tenantOf(req) }, orderBy: [{ sort_order: "asc" }, { id: "asc" }] }));
});

export const createProfessional = handle(async (req, res) => {
  const tenantId = tenantOf(req);
  const b = v.body(req);
  const service_ids = b.service_ids === undefined ? null : await professionalServiceIds(tenantId, b.service_ids);
  const row = await prisma.petProfessional.create({
    data: {
      tenant_id: tenantId, name: v.str(b.name, 120, "o nome do profissional", true)!,
      photo_url: v.url(b.photo_url, "A foto"), specialty: v.str(b.specialty, 120, "A especialidade"),
      color: v.hexColor(b.color, "A cor"),
      service_ids: service_ids === null ? undefined : (service_ids as Prisma.InputJsonValue),
      is_active: b.is_active === undefined ? true : v.bool(b.is_active, "Ativo"),
      sort_order: b.sort_order === undefined ? 0 : v.int(b.sort_order, "A ordem", 0, 100000),
    },
  });
  res.status(201).json(row);
});

export const updateProfessional = handle(async (req, res) => {
  const tenantId = tenantOf(req);
  const id = v.id(req.params.id, "Profissional");
  const found = await prisma.petProfessional.findFirst({ where: { id, tenant_id: tenantId }, select: { id: true } });
  if (!found) throw new PetAgendaError(404, "Profissional não encontrado.");
  const b = v.body(req);
  const d: Prisma.PetProfessionalUpdateInput = {};
  if (b.name !== undefined) d.name = v.str(b.name, 120, "o nome do profissional", true)!;
  if (b.photo_url !== undefined) d.photo_url = v.url(b.photo_url, "A foto");
  if (b.specialty !== undefined) d.specialty = v.str(b.specialty, 120, "A especialidade");
  if (b.color !== undefined) d.color = v.hexColor(b.color, "A cor");
  if (b.service_ids !== undefined) {
    const ids = await professionalServiceIds(tenantId, b.service_ids);
    d.service_ids = ids === null ? Prisma.DbNull : (ids as Prisma.InputJsonValue);
  }
  if (b.is_active !== undefined) d.is_active = v.bool(b.is_active, "Ativo");
  if (b.sort_order !== undefined) d.sort_order = v.int(b.sort_order, "A ordem", 0, 100000);
  res.json(await prisma.petProfessional.update({ where: { id }, data: d }));
});

export const deleteProfessional = handle(async (req, res) => {
  const tenantId = tenantOf(req);
  const id = v.id(req.params.id, "Profissional");
  const found = await prisma.petProfessional.findFirst({ where: { id, tenant_id: tenantId }, select: { id: true } });
  if (!found) throw new PetAgendaError(404, "Profissional não encontrado.");
  const used = await prisma.petAppointment.count({ where: { tenant_id: tenantId, professional_id: id } });
  if (used > 0) {
    await prisma.petProfessional.update({ where: { id }, data: { is_active: false } });
    res.json({ ok: true, deactivated: true, message: "O profissional tem atendimentos no histórico e foi desativado em vez de excluído." });
    return;
  }
  await prisma.petProfessional.delete({ where: { id } });
  res.json({ ok: true, deactivated: false });
});

// ------------------------------------------------------------------ folgas / bloqueios

export const listTimeOff = handle(async (req, res) => {
  const tenantId = tenantOf(req);
  const where: Prisma.PetTimeOffWhereInput = { tenant_id: tenantId };
  if (req.query.from) where.end_at = { gt: localToDate(v.dateStr(req.query.from, "A data inicial")) };
  if (req.query.to) where.start_at = { lt: localToDate(addDaysToDateStr(v.dateStr(req.query.to, "A data final"), 1)) };
  res.json(await prisma.petTimeOff.findMany({ where, orderBy: { start_at: "asc" }, take: 500 }));
});

function parseInstant(raw: unknown, field: string): Date {
  if (typeof raw !== "string" || raw.length > 40) throw new PetAgendaError(422, `${field} inválido.`);
  // aceita ISO com fuso; sem fuso, interpreta como horário de Brasília
  const hasZone = /(Z|[+-]\d{2}:?\d{2})$/.test(raw);
  const d = new Date(hasZone ? raw : `${raw.length === 10 ? `${raw}T00:00:00` : raw}-03:00`);
  if (Number.isNaN(d.getTime())) throw new PetAgendaError(422, `${field} inválido.`);
  return d;
}

export const createTimeOff = handle(async (req, res) => {
  const tenantId = tenantOf(req);
  const b = v.body(req);
  const start = parseInstant(b.start_at, "O início");
  const end = parseInstant(b.end_at, "O fim");
  if (end <= start) throw new PetAgendaError(422, "O fim deve ser depois do início.");
  const professional_id = v.optId(b.professional_id, "Profissional");
  if (professional_id) {
    const p = await prisma.petProfessional.findFirst({ where: { id: professional_id, tenant_id: tenantId }, select: { id: true } });
    if (!p) throw new PetAgendaError(404, "Profissional não encontrado.");
  }
  const row = await prisma.petTimeOff.create({
    data: { tenant_id: tenantId, professional_id, start_at: start, end_at: end, reason: v.str(b.reason, 191, "O motivo") },
  });
  res.status(201).json(row);
});

export const deleteTimeOff = handle(async (req, res) => {
  const tenantId = tenantOf(req);
  const id = v.id(req.params.id, "Bloqueio");
  const r = await prisma.petTimeOff.deleteMany({ where: { id, tenant_id: tenantId } });
  if (r.count === 0) throw new PetAgendaError(404, "Bloqueio não encontrado.");
  res.json({ ok: true });
});

// ------------------------------------------------------------------ horários livres

export const getSlots = handle(async (req, res) => {
  const tenantId = tenantOf(req);
  const serviceId = v.id(req.query.service_id, "Serviço");
  const date = v.dateStr(req.query.date);
  const professionalId = v.optId(req.query.professional_id, "Profissional");
  const slots = await getSlotsForDate(tenantId, serviceId, date, professionalId);
  res.json({ date, slots });
});

// ------------------------------------------------------------------ agendamentos

export const listAppointments = handle(async (req, res) => {
  const tenantId = tenantOf(req);
  const today = todayLocalStr();
  const from = req.query.from ? v.dateStr(req.query.from, "A data inicial") : today;
  const to = req.query.to ? v.dateStr(req.query.to, "A data final") : addDaysToDateStr(from, 6);
  const span = (Date.parse(to) - Date.parse(from)) / 86_400_000;
  if (span < 0 || span > 400) throw new PetAgendaError(422, "Período inválido (máximo de 400 dias).");
  const where: Prisma.PetAppointmentWhereInput = {
    tenant_id: tenantId,
    start_at: { gte: localToDate(from), lt: localToDate(addDaysToDateStr(to, 1)) },
  };
  if (req.query.status) {
    const statuses = String(req.query.status).split(",").filter((s) => (ALL_STATUSES as readonly string[]).includes(s));
    if (statuses.length === 0) throw new PetAgendaError(422, "Status inválido.");
    where.status = { in: statuses };
  }
  if (req.query.professional_id) where.professional_id = v.id(req.query.professional_id, "Profissional");
  const rows = await prisma.petAppointment.findMany({ where, include: APPOINTMENT_INCLUDE, orderBy: { start_at: "asc" }, take: 2000 });
  res.json(rows.map(serializeAppointment));
});

export const createAdminAppointment = handle(async (req, res) => {
  const tenantId = tenantOf(req);
  const b = v.body(req);
  const patientId = v.optId(b.patient_id, "Pet");
  let status: string | undefined;
  if (b.status !== undefined) {
    if (typeof b.status !== "string" || !(ALL_STATUSES as readonly string[]).includes(b.status)) throw new PetAgendaError(422, "Status inválido.");
    status = b.status;
  }
  const row = await createAppointment({
    tenantId,
    serviceId: v.id(b.service_id, "Serviço"),
    date: v.dateStr(b.date),
    time: v.timeStr(b.time),
    professionalId: v.optId(b.professional_id, "Profissional"),
    patientId: patientId ?? undefined,
    patient: patientId ? undefined : v.patientFromBody(b),
    notes: v.str(b.notes, 1000, "A observação"),
    source: "admin",
    status: status ?? "confirmed",
    force: b.force === true,
    price: b.price !== undefined && b.price !== null && b.price !== "" ? v.money(b.price, "O preço") : undefined,
  });
  if (row.status === "confirmed") notifyAppointment(tenantId, row.id, "confirmation");
  res.status(201).json(serializeAppointment(row));
});

export const updateAppointment = handle(async (req, res) => {
  const tenantId = tenantOf(req);
  const id = v.id(req.params.id, "Agendamento");
  const b = v.body(req);
  const current = await prisma.petAppointment.findFirst({ where: { id, tenant_id: tenantId } });
  if (!current) throw new PetAgendaError(404, "Agendamento não encontrado.");

  const data: Prisma.PetAppointmentUncheckedUpdateInput = {};
  let newStatus = current.status;
  if (b.status !== undefined) {
    if (typeof b.status !== "string" || !(ALL_STATUSES as readonly string[]).includes(b.status)) throw new PetAgendaError(422, "Status inválido.");
    newStatus = b.status;
    data.status = b.status;
    if (b.status === "cancelled" && current.status !== "cancelled") data.cancelled_at = new Date();
    if (b.status !== "cancelled" && current.status === "cancelled") { data.cancelled_at = null; data.cancel_reason = null; }
  }
  if (b.cancel_reason !== undefined) data.cancel_reason = v.str(b.cancel_reason, 191, "O motivo");
  if (b.notes !== undefined) data.notes = v.str(b.notes, 1000, "A observação");
  if (b.price !== undefined) data.price = v.money(b.price, "O preço");
  if (b.record !== undefined) data.record = b.record === null ? Prisma.DbNull : (cleanRecord(b.record) as Prisma.InputJsonValue);
  if (b.before_photo_url !== undefined) data.before_photo_url = v.url(b.before_photo_url, "A foto de antes");
  if (b.after_photo_url !== undefined) data.after_photo_url = v.url(b.after_photo_url, "A foto de depois");
  if (newStatus !== current.status) {
    const nowTs = new Date();
    if (newStatus === "checked_in" && !current.checked_in_at) data.checked_in_at = nowTs;
    if (newStatus === "in_progress" && !current.started_at) data.started_at = nowTs;
    if (newStatus === "ready" && !current.ready_at) data.ready_at = nowTs;
    if (newStatus === "done" && !current.picked_up_at) data.picked_up_at = nowTs;
  }

  const reschedule = b.date !== undefined || b.time !== undefined;
  if (reschedule && (b.date === undefined || b.time === undefined)) throw new PetAgendaError(422, "Informe a data e o horário para remarcar.");
  const proProvided = b.professional_id !== undefined;
  const wasOccupying = (OCCUPYING_STATUSES as readonly string[]).includes(current.status);
  const nowOccupying = (OCCUPYING_STATUSES as readonly string[]).includes(newStatus);
  const needsReserve = nowOccupying && (reschedule || proProvided || !wasOccupying);

  const finish = async (tx: Prisma.TransactionClient) => {
    if (needsReserve) {
      const date = reschedule ? v.dateStr(b.date) : dateToLocalDateStr(current.start_at);
      const time = reschedule ? v.timeStr(b.time) : dateToLocalTime(current.start_at);
      const proId = proProvided ? v.optId(b.professional_id, "Profissional") : current.professional_id;
      const r = await reserveSlot(tx, {
        tenantId, serviceId: current.service_id, date, time, professionalId: proId,
        excludeAppointmentId: id, force: b.force === true,
      });
      data.start_at = r.start;
      data.end_at = r.end;
      data.professional_id = r.professionalId;
    } else if (proProvided) {
      const proId = v.optId(b.professional_id, "Profissional");
      if (proId) {
        const p = await tx.petProfessional.findFirst({ where: { id: proId, tenant_id: tenantId }, select: { id: true } });
        if (!p) throw new PetAgendaError(422, "Profissional não encontrado.");
      }
      data.professional_id = proId;
    }
    return tx.petAppointment.update({ where: { id }, data, include: APPOINTMENT_INCLUDE });
  };

  const row = needsReserve ? await withScheduleLock(tenantId, finish) : await prisma.$transaction(finish);
  if (newStatus !== current.status) {
    if (newStatus === "cancelled") notifyAppointment(tenantId, id, "cancelled");
    else if (newStatus === "ready") notifyAppointment(tenantId, id, "ready");
    else if (newStatus === "done") notifyAppointment(tenantId, id, "thanks");
    else if (newStatus === "confirmed" && current.status === "pending") notifyAppointment(tenantId, id, "confirmation");
  }
  if (reschedule && nowOccupying && newStatus === current.status && (row.start_at.getTime() !== current.start_at.getTime())) {
    notifyAppointment(tenantId, id, "rescheduled");
  }
  res.json(serializeAppointment(row));
});

export const deleteAppointment = handle(async (req, res) => {
  const tenantId = tenantOf(req);
  const id = v.id(req.params.id, "Agendamento");
  const r = await prisma.petAppointment.deleteMany({ where: { id, tenant_id: tenantId } });
  if (r.count === 0) throw new PetAgendaError(404, "Agendamento não encontrado.");
  res.json({ ok: true });
});

// ------------------------------------------------------------------ pets / tutores

function petData(b: Record<string, unknown>, partial: boolean) {
  const d: Prisma.PetPatientUncheckedUpdateInput = {};
  if (!partial || b.tutor_name !== undefined) d.tutor_name = v.str(b.tutor_name, 120, "o nome do tutor", true)!;
  if (!partial || b.tutor_phone !== undefined) d.tutor_phone = v.phone(b.tutor_phone);
  if (b.tutor_email !== undefined) d.tutor_email = v.email(b.tutor_email);
  if (!partial || b.pet_name !== undefined) d.pet_name = v.str(b.pet_name, 80, "o nome do pet", true)!;
  if (!partial || b.species !== undefined) d.species = v.species(b.species);
  if (b.breed !== undefined) d.breed = v.str(b.breed, 80, "A raça");
  if (!partial || b.size !== undefined) d.size = v.size(b.size);
  if (b.birth_date !== undefined) {
    if (b.birth_date === null || b.birth_date === "") d.birth_date = null;
    else {
      const s = v.dateStr(b.birth_date, "A data de nascimento");
      if (s > todayLocalStr()) throw new PetAgendaError(422, "A data de nascimento não pode ser futura.");
      d.birth_date = new Date(`${s}T00:00:00Z`);
    }
  }
  if (b.notes !== undefined) d.notes = v.str(b.notes, 2000, "As observações");
  if (b.photo_url !== undefined) d.photo_url = v.url(b.photo_url, "A foto");
  if (b.allergies !== undefined) d.allergies = v.str(b.allergies, 2000, "As alergias");
  if (b.weight_kg !== undefined) d.weight_kg = b.weight_kg === null || b.weight_kg === "" ? null : weight(b.weight_kg);
  if (b.coat_type !== undefined) d.coat_type = coatType(b.coat_type);
  if (b.grooming_preferences !== undefined) d.grooming_preferences = v.str(b.grooming_preferences, 2000, "As preferências de tosa");
  if (b.vaccines_ok !== undefined) d.vaccines_ok = b.vaccines_ok === null ? null : v.bool(b.vaccines_ok, "Vacinas em dia");
  if (b.vet_notes !== undefined) d.vet_notes = v.str(b.vet_notes, 2000, "As observações veterinárias");
  if (b.customer_id !== undefined) d.customer_id = v.optId(b.customer_id, "Cliente");
  return d;
}

async function assertCustomer(tenantId: number, customerId: unknown) {
  if (typeof customerId !== "number") return;
  const c = await prisma.customer.findFirst({ where: { id: customerId, tenant_id: tenantId }, select: { id: true } });
  if (!c) throw new PetAgendaError(422, "Cliente não encontrado.");
}

const COAT_TYPES = ["curto", "medio", "longo", "duplo", "cacheado"];
function coatType(x: unknown): string | null {
  if (x === null || x === "") return null;
  const s = String(x).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (!COAT_TYPES.includes(s)) throw new PetAgendaError(422, "Tipo de pelagem inválido. Use: curto, médio, longo, duplo ou cacheado.");
  return s;
}
function weight(x: unknown): number {
  const n = typeof x === "string" ? Number(x.replace(",", ".")) : x;
  if (typeof n !== "number" || !Number.isFinite(n) || n <= 0 || n > 200) throw new PetAgendaError(422, "Peso inválido (use kg, entre 0 e 200).");
  return Math.round(n * 100) / 100;
}

const RECORD_TEXT_KEYS = ["bath_type", "grooming_style", "coat_condition", "skin_notes", "behavior", "products_used", "belongings", "observations"] as const;
/** Normaliza o registro do atendimento (somente chaves conhecidas). */
function cleanRecord(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new PetAgendaError(422, "Registro do atendimento inválido.");
  const r = raw as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  if (r.services_done !== undefined) {
    if (!Array.isArray(r.services_done) || r.services_done.length > 30) throw new PetAgendaError(422, "Lista de serviços realizados inválida.");
    out.services_done = r.services_done.map((x) => v.str(x, 80, "O serviço realizado", true)!);
  }
  for (const k of RECORD_TEXT_KEYS) {
    if (r[k] !== undefined && r[k] !== null && r[k] !== "") out[k] = v.str(r[k], k === "observations" || k === "skin_notes" ? 2000 : 300, "O campo do registro");
  }
  if (r.next_visit_days !== undefined && r.next_visit_days !== null && r.next_visit_days !== "") out.next_visit_days = v.int(r.next_visit_days, "O retorno sugerido (dias)", 1, 365);
  if (r.weight_kg !== undefined && r.weight_kg !== null && r.weight_kg !== "") out.weight_kg = weight(r.weight_kg);
  return out;
}

export const listPets = handle(async (req, res) => {
  const tenantId = tenantOf(req);
  const search = typeof req.query.search === "string" ? req.query.search.trim().slice(0, 80) : "";
  const where: Prisma.PetPatientWhereInput = { tenant_id: tenantId };
  if (search) {
    const digits = search.replace(/\D/g, "");
    where.OR = [
      { pet_name: { contains: search } },
      { tutor_name: { contains: search } },
      ...(digits.length >= 3 ? [{ tutor_phone: { contains: digits } }] : []),
    ];
  }
  const rows = await prisma.petPatient.findMany({ where, orderBy: [{ pet_name: "asc" }, { id: "asc" }], take: 200 });
  res.json(rows.map((p) => ({ ...p, weight_kg: p.weight_kg === null ? null : Number(p.weight_kg) })));
});

export const createPet = handle(async (req, res) => {
  const tenantId = tenantOf(req);
  const d = petData(v.body(req), false);
  await assertCustomer(tenantId, d.customer_id);
  try {
    const row = await prisma.petPatient.create({
      data: { ...(d as Prisma.PetPatientUncheckedCreateInput), tenant_id: tenantId },
    });
    res.status(201).json({ ...row, weight_kg: row.weight_kg === null ? null : Number(row.weight_kg) });
  } catch (e) {
    if (isP2002(e)) throw new PetAgendaError(409, "Já existe um pet com esse nome para este telefone.");
    throw e;
  }
});

export const updatePet = handle(async (req, res) => {
  const tenantId = tenantOf(req);
  const id = v.id(req.params.id, "Pet");
  const found = await prisma.petPatient.findFirst({ where: { id, tenant_id: tenantId }, select: { id: true } });
  if (!found) throw new PetAgendaError(404, "Pet não encontrado.");
  const d = petData(v.body(req), true);
  await assertCustomer(tenantId, d.customer_id);
  try {
    const row = await prisma.petPatient.update({ where: { id }, data: d });
    res.json({ ...row, weight_kg: row.weight_kg === null ? null : Number(row.weight_kg) });
  } catch (e) {
    if (isP2002(e)) throw new PetAgendaError(409, "Já existe um pet com esse nome para este telefone.");
    throw e;
  }
});

export const getPet = handle(async (req, res) => {
  const tenantId = tenantOf(req);
  const id = v.id(req.params.id, "Pet");
  const pet = await prisma.petPatient.findFirst({ where: { id, tenant_id: tenantId } });
  if (!pet) throw new PetAgendaError(404, "Pet não encontrado.");
  const appointments = await prisma.petAppointment.findMany({
    where: { tenant_id: tenantId, patient_id: id },
    include: { service: { select: { id: true, name: true, duration_min: true, color: true, price: true } }, professional: { select: { id: true, name: true } } },
    orderBy: { start_at: "desc" },
    take: 100,
  });
  const lastDone = appointments.find((a) => a.status === "done");
  const lastVisit = lastDone ?? appointments.find((a) => ["ready", "in_progress", "checked_in"].includes(a.status));
  const rec = lastDone?.record as { next_visit_days?: number } | null | undefined;
  const nextDays = rec && typeof rec.next_visit_days === "number" ? rec.next_visit_days : null;
  res.json({
    ...pet,
    weight_kg: pet.weight_kg === null ? null : Number(pet.weight_kg),
    appointments: appointments.map(serializeAppointment),
    last_visit_at: lastVisit?.start_at ?? null,
    next_suggested_at: lastDone && nextDays ? new Date(lastDone.start_at.getTime() + nextDays * 86_400_000) : null,
  });
});

export const deletePet = handle(async (req, res) => {
  const tenantId = tenantOf(req);
  const id = v.id(req.params.id, "Pet");
  const found = await prisma.petPatient.findFirst({ where: { id, tenant_id: tenantId }, select: { id: true } });
  if (!found) throw new PetAgendaError(404, "Pet não encontrado.");
  const used = await prisma.petAppointment.count({ where: { tenant_id: tenantId, patient_id: id } });
  if (used > 0) throw new PetAgendaError(409, "Este pet tem atendimentos no histórico e não pode ser excluído.");
  await prisma.petPatient.delete({ where: { id } });
  res.json({ ok: true });
});

// ------------------------------------------------------------------ resumo

export const getSummary = handle(async (req, res) => {
  const tenantId = tenantOf(req);
  const date = req.query.date ? v.dateStr(req.query.date) : todayLocalStr();
  const dayFrom = localToDate(date);
  const dayTo = localToDate(addDaysToDateStr(date, 1));
  const weekStart = addDaysToDateStr(date, -weekdayOf(date));
  const weekFrom = localToDate(weekStart);
  const weekTo = localToDate(addDaysToDateStr(weekStart, 7));
  const monthStart = `${date.slice(0, 7)}-01`;
  const nextMonth = new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)), 1)).toISOString().slice(0, 10);

  const [dayRows, weekTotal, next, revenue] = await Promise.all([
    prisma.petAppointment.groupBy({
      by: ["status"], where: { tenant_id: tenantId, start_at: { gte: dayFrom, lt: dayTo } }, _count: { _all: true },
    }),
    prisma.petAppointment.count({
      where: { tenant_id: tenantId, start_at: { gte: weekFrom, lt: weekTo }, status: { notIn: ["cancelled", "no_show"] } },
    }),
    prisma.petAppointment.findMany({
      where: { tenant_id: tenantId, start_at: { gte: new Date() }, status: { in: ["pending", "confirmed"] } },
      include: APPOINTMENT_INCLUDE, orderBy: { start_at: "asc" }, take: 5,
    }),
    prisma.petAppointment.aggregate({
      where: { tenant_id: tenantId, status: "done", start_at: { gte: localToDate(monthStart), lt: localToDate(nextMonth) } },
      _sum: { price: true },
    }),
  ]);
  const c = (s: string) => dayRows.find((r) => r.status === s)?._count._all ?? 0;
  const total = dayRows.filter((r) => r.status !== "cancelled" && r.status !== "no_show").reduce((a, r) => a + r._count._all, 0);
  res.json({
    today: { total, pending: c("pending"), confirmed: c("confirmed"), done: c("done") },
    week_total: weekTotal,
    next: next.map(serializeAppointment),
    revenue_month: Number(revenue._sum.price ?? 0),
  });
});

// ------------------------------------------------------------------ fechar / reabrir o dia

async function daySpan(tenantId: number, date: string) {
  const settings = await getOrCreateSettings(tenantId);
  const blocks = safeWeeklyHours(settings.weekly_hours)[String(weekdayOf(date))] ?? [];
  if (blocks.length === 0) throw new PetAgendaError(422, "A loja já está fechada neste dia da semana.");
  const startMin = Math.min(...blocks.map((b) => timeToMinutes(b.start)));
  const endMin = Math.max(...blocks.map((b) => timeToMinutes(b.end)));
  const fmt = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  return { start: localToDate(date, fmt(startMin)), end: localToDate(date, fmt(endMin)) };
}

async function checkProfessional(tenantId: number, id: number | null) {
  if (!id) return;
  const p = await prisma.petProfessional.findFirst({ where: { id, tenant_id: tenantId }, select: { id: true } });
  if (!p) throw new PetAgendaError(404, "Profissional não encontrado.");
}

export const closeDay = handle(async (req, res) => {
  const tenantId = tenantOf(req);
  const b = v.body(req);
  const date = v.dateStr(b.date);
  const professional_id = v.optId(b.professional_id, "Profissional");
  await checkProfessional(tenantId, professional_id);
  const { start, end } = await daySpan(tenantId, date);
  const existing = await prisma.petTimeOff.findFirst({ where: { tenant_id: tenantId, professional_id, start_at: start, end_at: end } });
  if (existing) { res.json(existing); return; }
  const row = await prisma.petTimeOff.create({
    data: { tenant_id: tenantId, professional_id, start_at: start, end_at: end, reason: v.str(b.reason, 191, "O motivo") ?? "Dia fechado" },
  });
  res.status(201).json(row);
});

export const reopenDay = handle(async (req, res) => {
  const tenantId = tenantOf(req);
  const date = v.dateStr(req.query.date);
  const professional_id = v.optId(req.query.professional_id, "Profissional");
  const { start, end } = await daySpan(tenantId, date);
  const r = await prisma.petTimeOff.deleteMany({ where: { tenant_id: tenantId, professional_id, start_at: start, end_at: end } });
  res.json({ ok: true, removed: r.count });
});

// ------------------------------------------------------------------ mensagens

function messageType(x: unknown): PetMessageType {
  if (typeof x !== "string" || !(MESSAGE_TYPES as readonly string[]).includes(x)) {
    throw new PetAgendaError(422, `Tipo de mensagem inválido. Use: ${MESSAGE_TYPES.join(", ")}.`);
  }
  return x as PetMessageType;
}

export const notifyAppointmentNow = handle(async (req, res) => {
  const tenantId = tenantOf(req);
  const id = v.id(req.params.id, "Agendamento");
  const type = messageType(v.body(req).type);
  res.json(await sendNow(tenantId, id, type));
});

export const previewMessage = handle(async (req, res) => {
  const tenantId = tenantOf(req);
  const type = messageType(req.query.type);
  const appointmentId = v.optId(req.query.appointment_id, "Agendamento");
  const template = typeof req.query.template === "string" ? req.query.template.slice(0, 1000) : undefined;
  if (!appointmentId) {
    // Prévia com dados de exemplo
    const s = await getOrCreateSettings(tenantId);
    const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true, address: true } });
    const message = renderPetTemplate(template ?? resolveMessages(s.messages)[type], {
      tutor: "Maria", pet: "Thor", servico: "Banho e tosa", data: "15/12/2026", hora: "14:30", profissional: " com Ana",
      loja: tenant?.name ?? "Sua loja", endereco: tenant?.address ?? "", link: "https://exemplo.com/agendar/consulta/ABC123",
    });
    res.json({ type, message });
    return;
  }
  const { message, appt } = await buildMessage(tenantId, appointmentId, type, template);
  res.json({ type, message, whatsapp_link: waLink(appt.patient.tutor_phone, message) });
});
