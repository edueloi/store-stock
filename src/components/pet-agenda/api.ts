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

/**
 * TABELA ÚNICA de status do módulo (cor + rótulo). Reexportada por ./shared (que também traz o StatusBadge).
 * pending=âmbar, confirmed=azul, checked_in=violeta, in_progress=índigo, ready=esmeralda, done=ardósia, cancelled=rosa, no_show=laranja.
 * card = fundo/borda/texto de cartões na agenda; bar = faixa de cor; dot = bolinha; chip = pílula (legado); badge = classes p/ o Badge do kit.
 */
export interface StatusMeta { label: string; card: string; dot: string; chip: string; icon: any; bar: string; badge: string; text: string }
export const STATUS: Record<ApptStatus, StatusMeta> = {
  pending: { label: "Pendente", card: "bg-amber-50 border-amber-200 text-amber-900", dot: "bg-amber-500", chip: "bg-amber-100 text-amber-800", icon: Clock, bar: "bg-amber-500", badge: "bg-amber-50 text-amber-800 border-amber-200", text: "text-amber-700" },
  confirmed: { label: "Confirmado", card: "bg-blue-50 border-blue-200 text-blue-900", dot: "bg-blue-500", chip: "bg-blue-100 text-blue-800", icon: CircleDot, bar: "bg-blue-500", badge: "bg-blue-50 text-blue-700 border-blue-200", text: "text-blue-700" },
  checked_in: { label: "Chegou", card: "bg-violet-50 border-violet-200 text-violet-900", dot: "bg-violet-500", chip: "bg-violet-100 text-violet-800", icon: DoorOpen, bar: "bg-violet-500", badge: "bg-violet-50 text-violet-700 border-violet-200", text: "text-violet-700" },
  in_progress: { label: "Em atendimento", card: "bg-indigo-50 border-indigo-200 text-indigo-900", dot: "bg-indigo-500", chip: "bg-indigo-100 text-indigo-800", icon: PlayCircle, bar: "bg-indigo-600", badge: "bg-indigo-50 text-indigo-700 border-indigo-200", text: "text-indigo-700" },
  ready: { label: "Pronto", card: "bg-emerald-50 border-emerald-300 text-emerald-900", dot: "bg-emerald-500", chip: "bg-emerald-100 text-emerald-800", icon: Sparkles, bar: "bg-emerald-500", badge: "bg-emerald-50 text-emerald-700 border-emerald-300", text: "text-emerald-700" },
  done: { label: "Concluído", card: "bg-slate-50 border-slate-200 text-slate-600", dot: "bg-slate-400", chip: "bg-slate-100 text-slate-600", icon: CheckCircle2, bar: "bg-slate-400", badge: "bg-slate-100 text-slate-600 border-slate-200", text: "text-slate-600" },
  cancelled: { label: "Cancelado", card: "bg-rose-50 border-rose-200 text-rose-800", dot: "bg-rose-400", chip: "bg-rose-100 text-rose-700", icon: XCircle, bar: "bg-rose-400", badge: "bg-rose-50 text-rose-700 border-rose-200", text: "text-rose-600" },
  no_show: { label: "Faltou", card: "bg-orange-50 border-orange-200 text-orange-900", dot: "bg-orange-500", chip: "bg-orange-100 text-orange-800", icon: UserX, bar: "bg-orange-500", badge: "bg-orange-50 text-orange-700 border-orange-200", text: "text-orange-700" },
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
