import { CheckCircle2, CircleDot, Clock, DoorOpen, PlayCircle, Sparkles, UserX, XCircle } from "lucide-react";
import type { ApptStatus, PetAppointment, Size, Species } from "./types";

const headers = () => ({ Authorization: `Bearer ${localStorage.getItem("token")}`, "Content-Type": "application/json" });

export async function api<T = any>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`/api/pet-agenda${path}`, {
    method: init.method || "GET", headers: headers(),
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  let data: any = null;
  try { data = await res.json(); } catch { /* sem corpo */ }
  if (!res.ok) throw new Error(data?.error || data?.message || "Não foi possível concluir a operação.");
  return data as T;
}
export const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Erro inesperado.");

// ---- Datas (fuso fixo America/Sao_Paulo, UTC-3) ----
const SP = 3 * 3600_000;
const p2 = (n: number) => String(n).padStart(2, "0");
export function spParts(iso: string | Date) {
  const d = new Date((typeof iso === "string" ? new Date(iso) : iso).getTime() - SP);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), min: d.getUTCMinutes(), dow: d.getUTCDay() };
}
export const spDate = (iso: string | Date) => { const t = spParts(iso); return `${t.y}-${p2(t.m)}-${p2(t.d)}`; };
export const spTime = (iso: string | Date) => { const t = spParts(iso); return `${p2(t.h)}:${p2(t.min)}`; };
export const spMinutes = (iso: string | Date) => { const t = spParts(iso); return t.h * 60 + t.min; };
export const todayStr = () => spDate(new Date());
export function addDays(date: string, n: number) {
  const [y, m, d] = date.split("-").map(Number);
  const x = new Date(Date.UTC(y, m - 1, d + n));
  return `${x.getUTCFullYear()}-${p2(x.getUTCMonth() + 1)}-${p2(x.getUTCDate())}`;
}
export const dowOf = (date: string) => { const [y, m, d] = date.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); };
export const weekStart = (date: string) => addDays(date, -dowOf(date));
const DOW = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
export const dowName = (i: number) => DOW[i];
export const dowShort = (i: number) => DOW[i].slice(0, 3);
const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export function fmtLong(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  return `${DOW[dowOf(date)]}, ${d} de ${MONTHS[m - 1]}${y !== new Date().getFullYear() ? ` de ${y}` : ""}`;
}
export const fmtShort = (date: string) => { const [, m, d] = date.split("-"); return `${d}/${m}`; };
export const fmtDateBR = (date: string) => { const [y, m, d] = date.split("-"); return `${d}/${m}/${y}`; };
export const toMin = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };
export const fromMin = (n: number) => `${p2(Math.floor(n / 60))}:${p2(n % 60)}`;
/** "YYYY-MM-DDTHH:mm" (horário de Brasília) -> ISO UTC */
export const spLocalToIso = (local: string) => new Date(`${local}:00-03:00`).toISOString();
export const isoToSpLocal = (iso: string) => `${spDate(iso)}T${spTime(iso)}`;

export const money = (v: number | string | null | undefined) =>
  Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const digits = (s: string) => (s || "").replace(/\D/g, "");
export function fmtPhone(s: string) {
  const d = digits(s).replace(/^55(?=\d{10,11}$)/, "");
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return s;
}
export const waLink = (phone: string, text?: string) => {
  const d = digits(phone);
  const n = d.startsWith("55") && d.length >= 12 ? d : `55${d}`;
  return `https://wa.me/${n}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
};
export const SPECIES_LABEL: Record<Species | "all", string> = { dog: "Cachorro", cat: "Gato", other: "Outro", all: "Todos" };
export const SPECIES_EMOJI: Record<Species | "all", string> = { dog: "🐶", cat: "🐱", other: "🐾", all: "🐾" };
export const SIZE_LABEL: Record<Size, string> = { small: "Pequeno", medium: "Médio", large: "Grande" };

export interface StatusMeta { label: string; card: string; dot: string; chip: string; icon: any }
export const STATUS: Record<ApptStatus, StatusMeta> = {
  pending: { label: "Pendente", card: "bg-amber-50 border-amber-300 text-amber-900", dot: "bg-amber-500", chip: "bg-amber-100 text-amber-800", icon: Clock },
  confirmed: { label: "Confirmado", card: "bg-sky-50 border-sky-300 text-sky-900", dot: "bg-sky-500", chip: "bg-sky-100 text-sky-800", icon: CircleDot },
  checked_in: { label: "Chegou", card: "bg-indigo-50 border-indigo-300 text-indigo-900", dot: "bg-indigo-500", chip: "bg-indigo-100 text-indigo-800", icon: DoorOpen },
  in_progress: { label: "Em atendimento", card: "bg-violet-50 border-violet-300 text-violet-900", dot: "bg-violet-500", chip: "bg-violet-100 text-violet-800", icon: PlayCircle },
  ready: { label: "Pronto", card: "bg-teal-50 border-teal-300 text-teal-900", dot: "bg-teal-500", chip: "bg-teal-100 text-teal-800", icon: Sparkles },
  done: { label: "Concluído", card: "bg-emerald-50 border-emerald-300 text-emerald-900", dot: "bg-emerald-500", chip: "bg-emerald-100 text-emerald-800", icon: CheckCircle2 },
  cancelled: { label: "Cancelado", card: "bg-slate-100 border-slate-300 text-slate-500", dot: "bg-slate-400", chip: "bg-slate-200 text-slate-600", icon: XCircle },
  no_show: { label: "Faltou", card: "bg-rose-50 border-rose-300 text-rose-900", dot: "bg-rose-500", chip: "bg-rose-100 text-rose-800", icon: UserX },
};
export const apptDuration = (a: PetAppointment) => Math.round((new Date(a.end_at).getTime() - new Date(a.start_at).getTime()) / 60000);

export interface QuickAction { key: string; label: string; status: ApptStatus; tone: "primary" | "success" | "danger" | "outline" }
/** Fluxo: pending → confirmed → checked_in → in_progress → ready → done. */
export function quickActions(s: ApptStatus): QuickAction[] {
  const x: QuickAction = { key: "x", label: "Cancelar", status: "cancelled", tone: "danger" };
  const f: QuickAction = { key: "f", label: "Faltou", status: "no_show", tone: "outline" };
  switch (s) {
    case "pending": return [{ key: "c", label: "Confirmar", status: "confirmed", tone: "primary" }, x];
    case "confirmed": return [{ key: "h", label: "Chegou", status: "checked_in", tone: "primary" }, f, x];
    case "checked_in": return [{ key: "i", label: "Iniciar", status: "in_progress", tone: "primary" }, x];
    case "in_progress": return [{ key: "r", label: "Pronto", status: "ready", tone: "success" }];
    case "ready": return [{ key: "d", label: "Entregue", status: "done", tone: "success" }];
    default: return [];
  }
}
