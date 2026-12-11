// Agenda Pet — API pública (sem login). :slug = slug OU subdomínio da loja. Ver docs/agenda-pet.md.
import type { NextFunction, Request, Response } from "express";

import { prisma } from "../config/prisma";
import { getTenantAccessState } from "../utils/tenant-access";
import {
  PetAgendaError, createAppointment, dateToLocalDateStr, dateToLocalTime, getMonthAvailability, getOrCreateSettings,
  getSlotsForDate, safeWeeklyHours,
} from "../services/pet-agenda/slots";
import { handle, serializeService } from "../services/pet-agenda/serialize";
import { notifyAppointment } from "../services/pet-agenda/notify";
import { renderIcon, type IconVariant } from "../services/pet-agenda/pwa";
import * as v from "../services/pet-agenda/validation";

// ------------------------------------------------------------------ limite de taxa (memória, por IP)

const RATE_WINDOW_MS = 60 * 60 * 1000;
const RATE_MAX = 10;
const hits = new Map<string, number[]>();
let lastSweep = Date.now();

export function appointmentRateLimit(req: Request, res: Response, next: NextFunction) {
  const now = Date.now();
  if (now - lastSweep > RATE_WINDOW_MS) {
    for (const [k, list] of hits) if (list.every((t) => now - t > RATE_WINDOW_MS)) hits.delete(k);
    lastSweep = now;
  }
  const key = req.ip || req.socket.remoteAddress || "unknown";
  const recent = (hits.get(key) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX) {
    res.status(429).json({ error: "Muitas tentativas de agendamento. Tente novamente mais tarde." });
    return;
  }
  recent.push(now);
  hits.set(key, recent);
  next();
}

// ------------------------------------------------------------------ tenant

async function resolveTenant(req: Request) {
  const key = String(req.params.slug ?? "").trim().toLowerCase().slice(0, 100);
  if (!key) throw new PetAgendaError(404, "Loja não encontrada.");
  const tenant = await prisma.tenant.findFirst({
    where: { OR: [{ slug: key }, { subdomain: key }] },
    include: { platform_subscription: true },
  });
  if (!tenant || !tenant.pet_enabled) throw new PetAgendaError(404, "Loja não encontrada.");
  const access = getTenantAccessState(tenant);
  if (!access.allowed) throw new PetAgendaError(403, "Agendamento indisponível no momento.");
  return tenant;
}

// ------------------------------------------------------------------ catálogo

export const getPublicInfo = handle(async (req, res) => {
  const tenant = await resolveTenant(req);
  const settings = await getOrCreateSettings(tenant.id);
  const [services, professionals] = await Promise.all([
    prisma.petService.findMany({ where: { tenant_id: tenant.id, is_active: true }, orderBy: [{ sort_order: "asc" }, { id: "asc" }] }),
    prisma.petProfessional.findMany({ where: { tenant_id: tenant.id, is_active: true }, orderBy: [{ sort_order: "asc" }, { id: "asc" }] }),
  ]);
  res.json({
    tenant: {
      name: tenant.name, slug: tenant.slug, logo_url: tenant.logo_url, primary_color: tenant.primary_color,
      whatsapp: tenant.whatsapp, address: tenant.show_address ? tenant.address : null, city: tenant.show_address ? tenant.address_city : null,
      instagram_url: tenant.instagram_url,
    },
    settings: {
      page_title: settings.page_title, page_intro: settings.page_intro, cover_url: settings.cover_url,
      accent_color: settings.accent_color, booking_enabled: settings.booking_enabled, auto_confirm: settings.auto_confirm,
      min_notice_hours: settings.min_notice_hours, max_advance_days: settings.max_advance_days,
      cancel_limit_hours: settings.cancel_limit_hours, weekly_hours: safeWeeklyHours(settings.weekly_hours),
    },
    services: services.map((s) => {
      const x = serializeService(s);
      return {
        id: x.id, name: x.name, description: x.description, price: x.price, price_by_size: x.price_by_size,
        duration_min: x.duration_min, species: x.species, color: x.color, image_url: x.image_url,
      };
    }),
    professionals: professionals.map((p) => ({
      id: p.id, name: p.name, photo_url: p.photo_url, specialty: p.specialty, service_ids: p.service_ids,
    })),
  });
});

export const getPublicAvailability = handle(async (req, res) => {
  const tenant = await resolveTenant(req);
  const days = await getMonthAvailability(
    tenant.id, v.id(req.query.service_id, "Serviço"), String(req.query.month ?? ""), v.optId(req.query.professional_id, "Profissional"),
  );
  res.json({ days });
});

export const getPublicSlots = handle(async (req, res) => {
  const tenant = await resolveTenant(req);
  const date = v.dateStr(req.query.date);
  const slots = await getSlotsForDate(tenant.id, v.id(req.query.service_id, "Serviço"), date, v.optId(req.query.professional_id, "Profissional"));
  res.json({ date, slots });
});

// ------------------------------------------------------------------ agendamentos

function publicView(a: {
  code: string; status: string; start_at: Date; end_at: Date; price: unknown; notes?: string | null;
  service: { name: string }; professional: { name: string } | null; patient: { pet_name: string; tutor_name: string };
}) {
  return {
    code: a.code, status: a.status, start_at: a.start_at, end_at: a.end_at, price: Number(a.price),
    service: { name: a.service.name }, professional: a.professional ? { name: a.professional.name } : null,
    pet_name: a.patient.pet_name, tutor_name: a.patient.tutor_name,
  };
}

export const createPublicAppointment = handle(async (req, res) => {
  const tenant = await resolveTenant(req);
  const settings = await getOrCreateSettings(tenant.id);
  if (!settings.booking_enabled) throw new PetAgendaError(403, "O agendamento online está desativado no momento.");
  const b = v.body(req);
  const row = await createAppointment({
    tenantId: tenant.id,
    serviceId: v.id(b.service_id, "Serviço"),
    date: v.dateStr(b.date),
    time: v.timeStr(b.time),
    professionalId: v.optId(b.professional_id, "Profissional"),
    patient: v.patientFromBody(b),
    notes: v.str(b.notes, 1000, "A observação"),
    source: "public",
    force: false,
  });
  if (row.status === "confirmed") notifyAppointment(tenant.id, row.id, "confirmation");
  res.status(201).json({
    code: row.code, status: row.status, start_at: row.start_at, end_at: row.end_at, price: Number(row.price),
    service: { name: row.service.name }, professional: row.professional ? { name: row.professional.name } : null,
  });
});

async function findByCode(tenantId: number, rawCode: unknown) {
  const code = String(rawCode ?? "");
  if (!/^[A-Za-z0-9_-]{10}$/.test(code)) throw new PetAgendaError(404, "Agendamento não encontrado.");
  const a = await prisma.petAppointment.findFirst({
    where: { code, tenant_id: tenantId },
    include: { service: { select: { name: true } }, professional: { select: { name: true } }, patient: { select: { pet_name: true, tutor_name: true } } },
  });
  if (!a) throw new PetAgendaError(404, "Agendamento não encontrado.");
  return a;
}

export const getPublicAppointment = handle(async (req, res) => {
  const tenant = await resolveTenant(req);
  res.json(publicView(await findByCode(tenant.id, req.params.code)));
});

export const cancelPublicAppointment = handle(async (req, res) => {
  const tenant = await resolveTenant(req);
  const a = await findByCode(tenant.id, req.params.code);
  if (a.status === "cancelled") throw new PetAgendaError(409, "Este agendamento já foi cancelado.");
  if (a.status !== "pending" && a.status !== "confirmed") throw new PetAgendaError(409, "Este agendamento não pode mais ser cancelado.");
  const settings = await getOrCreateSettings(tenant.id);
  const limitMs = settings.cancel_limit_hours * 3_600_000;
  if (a.start_at.getTime() - Date.now() < limitMs) {
    throw new PetAgendaError(409, `O cancelamento online só é permitido com pelo menos ${settings.cancel_limit_hours}h de antecedência. Entre em contato com a loja.`);
  }
  const reason = req.body && typeof req.body === "object" ? v.str((req.body as Record<string, unknown>).reason, 191, "O motivo") : null;
  const r = await prisma.petAppointment.updateMany({
    where: { id: a.id, tenant_id: tenant.id, status: { in: ["pending", "confirmed"] } },
    data: { status: "cancelled", cancelled_at: new Date(), cancel_reason: reason },
  });
  if (r.count === 0) throw new PetAgendaError(409, "Este agendamento não pode mais ser cancelado.");
  notifyAppointment(tenant.id, a.id, "cancelled");
  res.json({ ...publicView({ ...a, status: "cancelled" }), when: `${dateToLocalDateStr(a.start_at)} ${dateToLocalTime(a.start_at)}` });
});

// ------------------------------------------------------------------ PWA

function isSubdomainHost(req: Request, subdomain: string) {
  const labels = req.hostname.toLowerCase().split(".");
  return labels.length >= 3 && labels[0] === subdomain.toLowerCase();
}

export const getManifest = handle(async (req, res) => {
  const tenant = await resolveTenant(req);
  const settings = await getOrCreateSettings(tenant.id);
  const base = `/api/public/pet-agenda/${encodeURIComponent(String(req.params.slug))}`;
  const start = isSubdomainHost(req, tenant.subdomain) ? "/agendar" : `/s/${tenant.slug}/agendar`;
  const color = settings.accent_color || tenant.primary_color || "#7c3aed";
  res.setHeader("Content-Type", "application/manifest+json; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=3600");
  res.send(JSON.stringify({
    name: settings.page_title || tenant.name,
    short_name: tenant.name.slice(0, 12).replace(/[^\p{L}\p{N}]+$/u, "").trim() || tenant.name.slice(0, 12),
    start_url: start,
    scope: start,
    id: start,
    display: "standalone",
    background_color: "#ffffff",
    theme_color: color,
    lang: "pt-BR",
    icons: [
      { src: `${base}/icon/192.png`, sizes: "192x192", type: "image/png", purpose: "any" },
      { src: `${base}/icon/512.png`, sizes: "512x512", type: "image/png", purpose: "any" },
      { src: `${base}/icon/512-maskable.png`, sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  }));
});

export const getIcon = handle(async (req, res) => {
  const tenant = await resolveTenant(req);
  const variant = String(req.params.size ?? "");
  if (!["192", "512", "512-maskable"].includes(variant)) throw new PetAgendaError(404, "Ícone não encontrado.");
  const settings = await getOrCreateSettings(tenant.id);
  const png = await renderIcon(variant as IconVariant, {
    name: tenant.name, logoUrl: tenant.logo_url, brandColor: settings.accent_color || tenant.primary_color,
  });
  res.setHeader("Content-Type", "image/png");
  res.setHeader("Cache-Control", "public, max-age=3600");
  res.send(png);
});
