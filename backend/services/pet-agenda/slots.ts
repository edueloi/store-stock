// Motor de horários da Agenda Pet (ver docs/agenda-pet.md).
// Fuso fixo America/Sao_Paulo (UTC-03:00, sem horário de verão). As funções "puras" (computeSlots,
// parseWeeklyHours, helpers de data) não tocam no banco; as demais usam o Prisma sempre filtrando por tenant_id.
import crypto from "crypto";

import type { Prisma } from "@prisma/client";

import { prisma } from "../../config/prisma";

// ---------------------------------------------------------------- erros

export class PetAgendaError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "PetAgendaError";
    this.status = status;
  }
}

// ---------------------------------------------------------------- constantes e tipos

export const TZ_OFFSET_HOURS = -3;
export const OCCUPYING_STATUSES = ["pending", "confirmed", "checked_in", "in_progress", "ready", "done"] as const;
export const ALL_STATUSES = ["pending", "confirmed", "checked_in", "in_progress", "ready", "done", "cancelled", "no_show"] as const;
export const SPECIES = ["dog", "cat", "other"] as const;
export const SIZES = ["small", "medium", "large"] as const;
const HOUR_MS = 3_600_000;
const MIN_MS = 60_000;
const DAY_MS = 86_400_000;

export interface TimeBlock { start: string; end: string }
export type WeeklyHours = Record<string, TimeBlock[]>;

export const DEFAULT_WEEKLY_HOURS: WeeklyHours = {
  "0": [],
  "1": [{ start: "09:00", end: "12:00" }, { start: "13:00", end: "18:00" }],
  "2": [{ start: "09:00", end: "12:00" }, { start: "13:00", end: "18:00" }],
  "3": [{ start: "09:00", end: "12:00" }, { start: "13:00", end: "18:00" }],
  "4": [{ start: "09:00", end: "12:00" }, { start: "13:00", end: "18:00" }],
  "5": [{ start: "09:00", end: "12:00" }, { start: "13:00", end: "18:00" }],
  "6": [{ start: "09:00", end: "13:00" }],
};

export interface SlotSettings {
  slot_step_min: number;
  min_notice_hours: number;
  max_advance_days: number;
  capacity: number;
  weekly_hours: unknown;
}
export interface BusyInterval { professional_id: number | null; start: Date; end: Date }
export interface SlotResult { time: string; professional_ids: number[] }

export interface ComputeSlotsInput {
  date: string; // YYYY-MM-DD
  durationMin: number;
  settings: SlotSettings;
  professionals: Array<{ id: number }>; // ativos e aptos ao serviço (vazio = agenda da loja, usa capacity)
  appointments: BusyInterval[]; // só os que ocupam horário
  timeOff: BusyInterval[]; // professional_id null = loja toda
  now: Date;
  professionalId?: number | null;
  ignoreRules?: boolean; // encaixe: ignora antecedência/limite (usado só em checagens administrativas)
}

// ---------------------------------------------------------------- helpers de data/hora (UTC-03:00)

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isValidDateStr(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const m = DATE_RE.exec(value);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
}
export function isValidTimeStr(value: unknown): value is string {
  return typeof value === "string" && TIME_RE.test(value);
}
export function timeToMinutes(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}
export function minutesToTime(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}
/** Converte data local (YYYY-MM-DD) + hora local (HH:mm) em instante UTC. */
export function localToDate(date: string, time = "00:00"): Date {
  return new Date(`${date}T${time}:00-03:00`);
}
/** Data local (YYYY-MM-DD) de um instante. */
export function dateToLocalDateStr(d: Date): string {
  return new Date(d.getTime() + TZ_OFFSET_HOURS * HOUR_MS).toISOString().slice(0, 10);
}
/** Hora local (HH:mm) de um instante. */
export function dateToLocalTime(d: Date): string {
  return new Date(d.getTime() + TZ_OFFSET_HOURS * HOUR_MS).toISOString().slice(11, 16);
}
export function addDaysToDateStr(date: string, days: number): string {
  return new Date(Date.parse(`${date}T12:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}
/** 0 = domingo. */
export function weekdayOf(date: string): number {
  return new Date(`${date}T12:00:00Z`).getUTCDay();
}
export function todayLocalStr(now = new Date()): string {
  return dateToLocalDateStr(now);
}
export function daysInMonth(month: string): string[] {
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return [];
  const count = new Date(Date.UTC(Number(m[1]), Number(m[2]), 0)).getUTCDate();
  return Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
}

// ---------------------------------------------------------------- horários semanais

/** Valida e normaliza weekly_hours; lança PetAgendaError(422) se inválido. */
export function parseWeeklyHours(raw: unknown): WeeklyHours {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new PetAgendaError(422, "Horários semanais inválidos.");
  }
  const out: WeeklyHours = {};
  for (let d = 0; d <= 6; d++) {
    const list = (raw as Record<string, unknown>)[String(d)];
    if (list === undefined || list === null) { out[String(d)] = []; continue; }
    if (!Array.isArray(list)) throw new PetAgendaError(422, "Horários semanais inválidos.");
    const blocks: TimeBlock[] = [];
    for (const b of list) {
      const start = (b as TimeBlock)?.start;
      const end = (b as TimeBlock)?.end;
      if (!isValidTimeStr(start) || !isValidTimeStr(end)) throw new PetAgendaError(422, "Use horários no formato HH:mm (ex.: 09:00).");
      if (timeToMinutes(start) >= timeToMinutes(end)) throw new PetAgendaError(422, "O início de cada período deve ser antes do fim.");
      blocks.push({ start, end });
    }
    blocks.sort((a, b) => timeToMinutes(a.start) - timeToMinutes(b.start));
    for (let i = 1; i < blocks.length; i++) {
      if (timeToMinutes(blocks[i].start) < timeToMinutes(blocks[i - 1].end)) {
        throw new PetAgendaError(422, "Os períodos de um mesmo dia não podem se sobrepor.");
      }
    }
    out[String(d)] = blocks;
  }
  return out;
}

/** Versão tolerante (dados antigos/corrompidos viram dia fechado). */
export function safeWeeklyHours(raw: unknown): WeeklyHours {
  try { return parseWeeklyHours(raw); } catch { return parseWeeklyHours({}); }
}

// ---------------------------------------------------------------- motor puro

function overlaps(aStart: number, aEnd: number, b: BusyInterval): boolean {
  return aStart < b.end.getTime() && aEnd > b.start.getTime();
}

/** Todos os horários de início possíveis no dia (antes de checar ocupação). */
export function candidateStarts(date: string, durationMin: number, stepMin: number, weekly: WeeklyHours): string[] {
  const blocks = weekly[String(weekdayOf(date))] ?? [];
  const step = Math.max(5, stepMin);
  const out: string[] = [];
  for (const b of blocks) {
    const end = timeToMinutes(b.end);
    for (let s = timeToMinutes(b.start); s + durationMin <= end; s += step) out.push(minutesToTime(s));
  }
  return out;
}

/** Quem está livre para [startMs, endMs). Retorna null se o horário é inviável para a loja toda (folga geral). */
export function freeProfessionalsFor(
  startMs: number,
  endMs: number,
  input: Pick<ComputeSlotsInput, "professionals" | "appointments" | "timeOff" | "settings" | "professionalId">,
): { free: number[]; ok: boolean } {
  if (input.timeOff.some((t) => t.professional_id === null && overlaps(startMs, endMs, t))) return { free: [], ok: false };

  const busyAppts = input.appointments.filter((a) => overlaps(startMs, endMs, a));

  if (input.professionals.length === 0) {
    const cap = Math.max(1, input.settings.capacity || 1);
    return { free: [], ok: busyAppts.length < cap };
  }

  let pros = input.professionals;
  if (input.professionalId) pros = pros.filter((p) => p.id === input.professionalId);
  const free = pros
    .filter((p) => !busyAppts.some((a) => a.professional_id === p.id))
    .filter((p) => !input.timeOff.some((t) => t.professional_id === p.id && overlaps(startMs, endMs, t)))
    .map((p) => p.id);
  // Agendamentos sem profissional (ex.: encaixes antigos) consomem uma vaga anônima.
  const unassigned = busyAppts.filter((a) => a.professional_id === null || !input.professionals.some((p) => p.id === a.professional_id)).length;
  if (input.professionalId) {
    return { free, ok: free.length > 0 };
  }
  return { free, ok: free.length > unassigned };
}

export function computeSlots(input: ComputeSlotsInput): SlotResult[] {
  if (!isValidDateStr(input.date) || input.durationMin <= 0) return [];
  const { settings, now } = input;
  const today = todayLocalStr(now);
  if (input.date < today) return [];
  if (!input.ignoreRules && input.date > addDaysToDateStr(today, Math.max(0, settings.max_advance_days))) return [];

  const weekly = safeWeeklyHours(settings.weekly_hours);
  const minStartMs = input.ignoreRules ? 0 : now.getTime() + Math.max(0, settings.min_notice_hours) * HOUR_MS;
  const results: SlotResult[] = [];

  for (const time of candidateStarts(input.date, input.durationMin, settings.slot_step_min, weekly)) {
    const startMs = localToDate(input.date, time).getTime();
    if (startMs < minStartMs || startMs < now.getTime()) continue;
    const endMs = startMs + input.durationMin * MIN_MS;
    const { free, ok } = freeProfessionalsFor(startMs, endMs, input);
    if (!ok) continue;
    if (input.professionals.length > 0 && free.length === 0) continue;
    results.push({ time, professional_ids: free });
  }
  return results;
}

/** Escolhe o profissional menos ocupado no dia (empate: menor posição na lista). */
export function pickLeastBusy(freeIds: number[], dayAppointments: BusyInterval[]): number | null {
  if (freeIds.length === 0) return null;
  let best = freeIds[0];
  let bestCount = Infinity;
  for (const id of freeIds) {
    const count = dayAppointments.filter((a) => a.professional_id === id).length;
    if (count < bestCount) { best = id; bestCount = count; }
  }
  return best;
}

// ---------------------------------------------------------------- preço

export function priceForSize(service: { price: Prisma.Decimal | number | string; price_by_size?: unknown }, size: string): number {
  const bySize = service.price_by_size;
  if (bySize && typeof bySize === "object" && !Array.isArray(bySize)) {
    const v = Number((bySize as Record<string, unknown>)[size]);
    if (Number.isFinite(v) && v >= 0 && (bySize as Record<string, unknown>)[size] !== null && (bySize as Record<string, unknown>)[size] !== "") return v;
  }
  return Number(service.price);
}

export function serviceAcceptsSpecies(serviceSpecies: string, species: string): boolean {
  return serviceSpecies === "all" || serviceSpecies === species;
}

export function professionalDoesService(pro: { service_ids: unknown }, serviceId: number): boolean {
  const ids = pro.service_ids;
  if (ids === null || ids === undefined) return true;
  if (!Array.isArray(ids)) return true;
  return ids.map(Number).includes(serviceId);
}

export function generateCode(): string {
  return crypto.randomBytes(9).toString("base64url").slice(0, 10);
}

// ---------------------------------------------------------------- acesso a dados

type Db = Prisma.TransactionClient | typeof prisma;

export async function getOrCreateSettings(tenantId: number, db: Db = prisma) {
  const existing = await db.petScheduleSettings.findUnique({ where: { tenant_id: tenantId } });
  if (existing) return existing;
  try {
    return await db.petScheduleSettings.create({
      data: { tenant_id: tenantId, weekly_hours: DEFAULT_WEEKLY_HOURS as unknown as Prisma.InputJsonValue },
    });
  } catch {
    // corrida: outro request criou primeiro
    const again = await db.petScheduleSettings.findUnique({ where: { tenant_id: tenantId } });
    if (again) return again;
    throw new PetAgendaError(500, "Não foi possível carregar as configurações da agenda.");
  }
}

async function loadWindow(db: Db, tenantId: number, from: Date, to: Date, excludeAppointmentId?: number) {
  const [appts, off] = await Promise.all([
    db.petAppointment.findMany({
      where: {
        tenant_id: tenantId,
        status: { in: [...OCCUPYING_STATUSES] },
        start_at: { lt: to },
        end_at: { gt: from },
        ...(excludeAppointmentId ? { id: { not: excludeAppointmentId } } : {}),
      },
      select: { professional_id: true, start_at: true, end_at: true },
    }),
    db.petTimeOff.findMany({
      where: { tenant_id: tenantId, start_at: { lt: to }, end_at: { gt: from } },
      select: { professional_id: true, start_at: true, end_at: true },
    }),
  ]);
  return {
    appointments: appts.map((a) => ({ professional_id: a.professional_id, start: a.start_at, end: a.end_at })),
    timeOff: off.map((a) => ({ professional_id: a.professional_id, start: a.start_at, end: a.end_at })),
  };
}

export async function getEligibleProfessionals(db: Db, tenantId: number, serviceId: number) {
  const pros = await db.petProfessional.findMany({
    where: { tenant_id: tenantId, is_active: true },
    orderBy: [{ sort_order: "asc" }, { id: "asc" }],
    select: { id: true, service_ids: true },
  });
  // Se há profissionais ativos mas nenhum faz o serviço, a lista fica vazia e o chamador trata (sem horários).
  return { all: pros, eligible: pros.filter((p) => professionalDoesService(p, serviceId)) };
}

export async function getActiveService(db: Db, tenantId: number, serviceId: number) {
  const service = await db.petService.findFirst({ where: { id: serviceId, tenant_id: tenantId } });
  if (!service) throw new PetAgendaError(404, "Serviço não encontrado.");
  return service;
}

/** Horários livres de um dia para um serviço. */
export async function getSlotsForDate(
  tenantId: number,
  serviceId: number,
  date: string,
  professionalId?: number | null,
  now = new Date(),
): Promise<SlotResult[]> {
  const service = await prisma.petService.findFirst({ where: { id: serviceId, tenant_id: tenantId, is_active: true } });
  if (!service) throw new PetAgendaError(404, "Serviço não encontrado.");
  const settings = await getOrCreateSettings(tenantId);
  const { all, eligible } = await getEligibleProfessionals(prisma, tenantId, serviceId);
  if (all.length > 0 && eligible.length === 0) return [];
  if (professionalId && !eligible.some((p) => p.id === professionalId)) return [];
  const from = localToDate(date, "00:00");
  const win = await loadWindow(prisma, tenantId, from, new Date(from.getTime() + DAY_MS));
  return computeSlots({
    date, durationMin: service.duration_min, settings, professionals: eligible,
    appointments: win.appointments, timeOff: win.timeOff, now, professionalId,
  });
}

/** Marca, para cada dia do mês (YYYY-MM), se há ao menos um horário livre. */
export async function getMonthAvailability(
  tenantId: number,
  serviceId: number,
  month: string,
  professionalId?: number | null,
  now = new Date(),
): Promise<Array<{ date: string; available: boolean }>> {
  const days = daysInMonth(month);
  if (days.length === 0) throw new PetAgendaError(422, "Mês inválido. Use o formato AAAA-MM.");
  const service = await prisma.petService.findFirst({ where: { id: serviceId, tenant_id: tenantId, is_active: true } });
  if (!service) throw new PetAgendaError(404, "Serviço não encontrado.");
  const settings = await getOrCreateSettings(tenantId);
  const { all, eligible } = await getEligibleProfessionals(prisma, tenantId, serviceId);
  const unavailable = (all.length > 0 && eligible.length === 0) || (professionalId ? !eligible.some((p) => p.id === professionalId) : false);
  const from = localToDate(days[0], "00:00");
  const to = new Date(localToDate(days[days.length - 1], "00:00").getTime() + DAY_MS);
  const win = unavailable ? { appointments: [], timeOff: [] } : await loadWindow(prisma, tenantId, from, to);
  return days.map((date) => ({
    date,
    available: !unavailable && computeSlots({
      date, durationMin: service.duration_min, settings, professionals: eligible,
      appointments: win.appointments, timeOff: win.timeOff, now, professionalId,
    }).length > 0,
  }));
}

// ---------------------------------------------------------------- reserva transacional

export interface ReserveOptions {
  tenantId: number;
  serviceId: number;
  date: string;
  time: string;
  professionalId?: number | null;
  excludeAppointmentId?: number; // remarcação
  force?: boolean; // encaixe fora do horário (admin)
  now?: Date;
}
export interface ReserveResult { start: Date; end: Date; professionalId: number | null }

/**
 * Revalida disponibilidade DENTRO de uma transação (que já deve ter o lock da agenda: ver withScheduleLock)
 * e escolhe o profissional (o informado, ou o menos ocupado do dia).
 */
export async function reserveSlot(tx: Prisma.TransactionClient, opts: ReserveOptions): Promise<ReserveResult & { service: Awaited<ReturnType<typeof getActiveService>> }> {
  const { tenantId, serviceId, date, time } = opts;
  if (!isValidDateStr(date)) throw new PetAgendaError(422, "Data inválida. Use o formato AAAA-MM-DD.");
  if (!isValidTimeStr(time)) throw new PetAgendaError(422, "Horário inválido. Use o formato HH:mm.");
  const service = await getActiveService(tx, tenantId, serviceId);
  if (!service.is_active && !opts.force) throw new PetAgendaError(422, "Este serviço não está disponível.");
  const settings = await getOrCreateSettings(tenantId, tx);
  const { all, eligible } = await getEligibleProfessionals(tx, tenantId, serviceId);
  const professionalId = opts.professionalId ?? null;
  if (professionalId) {
    const pro = await tx.petProfessional.findFirst({ where: { id: professionalId, tenant_id: tenantId, is_active: true }, select: { id: true, service_ids: true } });
    if (!pro) throw new PetAgendaError(422, "Profissional não encontrado.");
    if (!professionalDoesService(pro, serviceId)) throw new PetAgendaError(422, "Este profissional não realiza o serviço escolhido.");
  }
  const start = localToDate(date, time);
  const end = new Date(start.getTime() + service.duration_min * MIN_MS);
  const dayFrom = localToDate(date, "00:00");
  const win = await loadWindow(tx, tenantId, dayFrom, new Date(dayFrom.getTime() + DAY_MS), opts.excludeAppointmentId);
  const now = opts.now ?? new Date();

  if (opts.force) {
    // Encaixe: ignora horário de funcionamento/folgas/ocupação; só escolhe o profissional.
    if (professionalId) return { start, end, professionalId, service };
    const freeIds = eligible
      .filter((p) => !win.appointments.some((a) => a.professional_id === p.id && start.getTime() < a.end.getTime() && end.getTime() > a.start.getTime()))
      .map((p) => p.id);
    const pick = pickLeastBusy(freeIds.length ? freeIds : eligible.map((p) => p.id), win.appointments);
    return { start, end, professionalId: pick, service };
  }

  if (all.length > 0 && eligible.length === 0) throw new PetAgendaError(409, "Horário indisponível. Nenhum profissional realiza este serviço.");
  const slots = computeSlots({
    date, durationMin: service.duration_min, settings, professionals: eligible,
    appointments: win.appointments, timeOff: win.timeOff, now, professionalId,
  });
  const slot = slots.find((s) => s.time === time);
  if (!slot) throw new PetAgendaError(409, "Horário indisponível. Alguém acabou de reservar este horário, escolha outro.");
  const chosen = professionalId ?? (eligible.length > 0 ? pickLeastBusy(slot.professional_ids, win.appointments) : null);
  return { start, end, professionalId: chosen, service };
}

/** Executa fn numa transação com lock da agenda do tenant (serializa reservas concorrentes). */
export async function withScheduleLock<T>(tenantId: number, fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  await getOrCreateSettings(tenantId); // garante a linha a ser travada
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM pet_schedule_settings WHERE tenant_id = ${tenantId} FOR UPDATE`;
    return fn(tx);
  }, { isolationLevel: "ReadCommitted", timeout: 15000 });
}

export interface PatientInput {
  tutor_name: string;
  tutor_phone: string;
  tutor_email?: string | null;
  pet_name: string;
  species: string;
  breed?: string | null;
  size: string;
  notes?: string | null;
}

export interface CreateAppointmentInput {
  tenantId: number;
  serviceId: number;
  date: string;
  time: string;
  professionalId?: number | null;
  patient?: PatientInput;
  patientId?: number; // admin: pet já cadastrado
  notes?: string | null;
  source: "public" | "admin";
  status?: string;
  force?: boolean;
  price?: number;
  autoConfirm?: boolean;
}

export const APPOINTMENT_INCLUDE = {
  patient: true,
  service: { select: { id: true, name: true, duration_min: true, color: true, price: true } },
  professional: { select: { id: true, name: true, color: true, photo_url: true } },
} satisfies Prisma.PetAppointmentInclude;

/** Cria o agendamento (e faz upsert do pet/tutor) revalidando a disponibilidade numa transação. */
export async function createAppointment(input: CreateAppointmentInput) {
  const settings = await getOrCreateSettings(input.tenantId);
  const status = input.status ?? ((input.autoConfirm ?? settings.auto_confirm) ? "confirmed" : "pending");

  return withScheduleLock(input.tenantId, async (tx) => {
    const reserved = await reserveSlot(tx, {
      tenantId: input.tenantId, serviceId: input.serviceId, date: input.date, time: input.time,
      professionalId: input.professionalId, force: input.force,
    });

    let patient;
    if (input.patientId) {
      patient = await tx.petPatient.findFirst({ where: { id: input.patientId, tenant_id: input.tenantId } });
      if (!patient) throw new PetAgendaError(404, "Pet não encontrado.");
    } else if (input.patient) {
      const p = input.patient;
      patient = await tx.petPatient.upsert({
        where: { tenant_id_tutor_phone_pet_name: { tenant_id: input.tenantId, tutor_phone: p.tutor_phone, pet_name: p.pet_name } },
        create: {
          tenant_id: input.tenantId, tutor_name: p.tutor_name, tutor_phone: p.tutor_phone, tutor_email: p.tutor_email ?? null,
          pet_name: p.pet_name, species: p.species, breed: p.breed ?? null, size: p.size, notes: p.notes ?? null,
        },
        update: {
          tutor_name: p.tutor_name, species: p.species, size: p.size,
          ...(p.tutor_email ? { tutor_email: p.tutor_email } : {}),
          ...(p.breed ? { breed: p.breed } : {}),
        },
      });
    } else {
      throw new PetAgendaError(422, "Informe os dados do pet e do tutor.");
    }

    if (!input.force && !serviceAcceptsSpecies(reserved.service.species, patient.species)) {
      throw new PetAgendaError(422, "Este serviço não é oferecido para a espécie do pet.");
    }

    const price = input.price !== undefined ? input.price : priceForSize(reserved.service, patient.size);

    for (let attempt = 0; ; attempt++) {
      try {
        return await tx.petAppointment.create({
          data: {
            tenant_id: input.tenantId, code: generateCode(), patient_id: patient.id, service_id: reserved.service.id,
            professional_id: reserved.professionalId, start_at: reserved.start, end_at: reserved.end,
            status, source: input.source, price, notes: input.notes ?? null,
          },
          include: APPOINTMENT_INCLUDE,
        });
      } catch (e) {
        // colisão (muito improvável) do código aleatório: tenta outro; qualquer outro erro sobe
        if (attempt < 3 && (e as { code?: string })?.code === "P2002") continue;
        throw e;
      }
    }
  });
}
