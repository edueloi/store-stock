import { spDate, spMinutes, toMin } from "./api";
import type { PetAppointment, PetProfessional, TimeOff, TimeRange } from "./types";

/** Propriedades comuns das duas visões do dia (grade no desktop, agenda vertical no celular). */
export interface DayProps {
  appts: PetAppointment[];
  professionals: PetProfessional[];
  hours: TimeRange[];
  date: string;
  timeOffs: TimeOff[];
  loading?: boolean;
  onOpen: (a: PetAppointment) => void;
  onSlot: (minute: number, professionalId: number | null) => void;
  onFree: (t: TimeOff) => void;
  onChanged: () => void;
  onReschedule: (a: PetAppointment) => void;
  onRecord: (a: PetAppointment) => void;
  onNew: () => void;
}

export interface DayColumn { id: number | null; key: string; name: string; color: string; sub: string }

export interface MinRange { s: number; e: number }
export const hoursToRanges = (hours: TimeRange[]): MinRange[] =>
  hours.map((h) => ({ s: toMin(h.start), e: toMin(h.end) })).filter((r) => r.e > r.s).sort((a, b) => a.s - b.s);

/** Colunas da agenda: uma por profissional ativo (ou "Loja" quando não há profissionais). */
export function buildColumns(professionals: PetProfessional[], visible: PetAppointment[]): DayColumn[] {
  const base: DayColumn[] = professionals.filter((p) => p.is_active).map((p) => ({ id: p.id, key: String(p.id), name: p.name, color: p.color || "#3b82f6", sub: p.specialty || "" }));
  if (base.length === 0) return [{ id: null, key: "store", name: "Agenda da loja", color: "#3b82f6", sub: "" }];
  const orphan = visible.some((a) => !a.professional_id || !base.some((c) => c.id === a.professional_id));
  return orphan ? [...base, { id: -1, key: "none", name: "Sem profissional", color: "#94a3b8", sub: "" }] : base;
}

export const apptsOfColumn = (c: DayColumn, visible: PetAppointment[], cols: DayColumn[]) =>
  visible.filter((a) => (c.id === null ? true : c.id === -1 ? !cols.some((x) => x.id === a.professional_id) : a.professional_id === c.id));

export const offsOfColumn = (c: DayColumn, offs: TimeOff[]) =>
  offs.filter((o) => (c.id === null || c.id === -1 ? !o.professional_id : !o.professional_id || o.professional_id === c.id));

/** Minutos [início, fim] de um bloqueio recortado ao dia `date`. */
export function offSpan(o: TimeOff, date: string): MinRange {
  return { s: spDate(o.start_at) < date ? 0 : spMinutes(o.start_at), e: spDate(o.end_at) > date ? 24 * 60 : spMinutes(o.end_at) || 24 * 60 };
}

/** Pedaços de [from,to] que NÃO estão dentro de nenhuma faixa de `ranges`. */
export function complement(ranges: MinRange[], from: number, to: number): MinRange[] {
  const out: MinRange[] = [];
  let cur = from;
  for (const r of ranges) {
    if (r.e <= cur) continue;
    if (r.s >= to) break;
    if (r.s > cur) out.push({ s: cur, e: Math.min(r.s, to) });
    cur = Math.max(cur, r.e);
  }
  if (cur < to) out.push({ s: cur, e: to });
  return out;
}

export const fmtHM = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
