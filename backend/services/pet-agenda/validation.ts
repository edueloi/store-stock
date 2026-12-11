// Validação/normalização de entradas da Agenda Pet (mensagens em pt-BR).
import { PetAgendaError, SIZES, SPECIES, isValidDateStr, isValidTimeStr, type PatientInput } from "./slots";

export function onlyDigits(v: unknown): string {
  return String(v ?? "").replace(/\D/g, "");
}

export function str(v: unknown, max: number, field: string, required = false): string | null {
  if (v === undefined || v === null || (typeof v === "string" && v.trim() === "")) {
    if (required) throw new PetAgendaError(422, `Informe ${field}.`);
    return null;
  }
  if (typeof v !== "string" && typeof v !== "number") throw new PetAgendaError(422, `${field} inválido.`);
  const s = String(v).trim();
  if (s.length > max) throw new PetAgendaError(422, `${field} deve ter no máximo ${max} caracteres.`);
  return s;
}

export function int(v: unknown, field: string, min: number, max: number): number {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  if (typeof n !== "number" || !Number.isInteger(n) || n < min || n > max) {
    throw new PetAgendaError(422, `${field} deve ser um número inteiro entre ${min} e ${max}.`);
  }
  return n;
}

export function money(v: unknown, field: string): number {
  const n = typeof v === "string" ? Number(v.replace(",", ".")) : v;
  if (typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > 99999999) throw new PetAgendaError(422, `${field} inválido.`);
  return Math.round(n * 100) / 100;
}

export function bool(v: unknown, field: string): boolean {
  if (typeof v !== "boolean") throw new PetAgendaError(422, `${field} inválido.`);
  return v;
}

export function hexColor(v: unknown, field: string): string | null {
  if (v === undefined || v === null || v === "") return null;
  if (typeof v !== "string" || !/^#[0-9a-fA-F]{6}$/.test(v.trim())) throw new PetAgendaError(422, `${field} deve estar no formato #RRGGBB.`);
  return v.trim();
}

export function url(v: unknown, field: string): string | null {
  const s = str(v, 500, field);
  if (!s) return null;
  if (!/^(https?:\/\/|\/uploads\/)/i.test(s)) throw new PetAgendaError(422, `${field} inválido.`);
  return s;
}

export function durationMin(v: unknown): number {
  const n = int(v, "A duração", 5, 720);
  if (n % 5 !== 0) throw new PetAgendaError(422, "A duração deve ser múltipla de 5 minutos.");
  return n;
}

export function species(v: unknown, allowAll = false): string {
  if (allowAll && v === "all") return "all";
  if (typeof v !== "string" || !(SPECIES as readonly string[]).includes(v)) {
    throw new PetAgendaError(422, `Espécie inválida. Use: ${(allowAll ? ["all", ...SPECIES] : SPECIES).join(", ")}.`);
  }
  return v;
}

export function size(v: unknown): string {
  if (typeof v !== "string" || !(SIZES as readonly string[]).includes(v)) throw new PetAgendaError(422, "Porte inválido. Use: small, medium ou large.");
  return v;
}

export function priceBySize(v: unknown): Record<string, number> | null {
  if (v === undefined || v === null) return null;
  if (typeof v !== "object" || Array.isArray(v)) throw new PetAgendaError(422, "Preço por porte inválido.");
  const out: Record<string, number> = {};
  for (const s of SIZES) {
    const raw = (v as Record<string, unknown>)[s];
    if (raw === undefined || raw === null || raw === "") continue;
    out[s] = money(raw, `Preço do porte ${s}`);
  }
  return Object.keys(out).length ? out : null;
}

export function phone(v: unknown): string {
  const d = onlyDigits(v);
  const national = d.startsWith("55") && d.length > 11 ? d.slice(2) : d;
  if (national.length < 10 || national.length > 11) throw new PetAgendaError(422, "Informe um telefone válido com DDD.");
  return national;
}

export function email(v: unknown): string | null {
  const s = str(v, 191, "O e-mail");
  if (!s) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) throw new PetAgendaError(422, "E-mail inválido.");
  return s.toLowerCase();
}

export function dateStr(v: unknown, field = "A data"): string {
  if (!isValidDateStr(v)) throw new PetAgendaError(422, `${field} é inválida. Use o formato AAAA-MM-DD.`);
  return v;
}
export function timeStr(v: unknown, field = "O horário"): string {
  if (!isValidTimeStr(v)) throw new PetAgendaError(422, `${field} é inválido. Use o formato HH:mm.`);
  return v;
}

export function id(v: unknown, field: string): number {
  const n = typeof v === "string" ? Number(v) : v;
  if (typeof n !== "number" || !Number.isInteger(n) || n <= 0) throw new PetAgendaError(422, `${field} inválido.`);
  return n;
}
export function optId(v: unknown, field: string): number | null {
  if (v === undefined || v === null || v === "") return null;
  return id(v, field);
}

export function body(req: { body?: unknown }): Record<string, unknown> {
  const b = req.body;
  if (!b || typeof b !== "object" || Array.isArray(b)) throw new PetAgendaError(422, "Corpo da requisição inválido.");
  return b as Record<string, unknown>;
}

export function patientFromBody(b: Record<string, unknown>): PatientInput {
  return {
    tutor_name: str(b.tutor_name, 120, "o nome do tutor", true)!,
    tutor_phone: phone(b.tutor_phone),
    tutor_email: email(b.tutor_email),
    pet_name: str(b.pet_name, 80, "o nome do pet", true)!,
    species: species(b.species),
    breed: str(b.breed, 80, "A raça"),
    size: size(b.size),
    notes: str(b.notes, 1000, "A observação"),
  };
}
