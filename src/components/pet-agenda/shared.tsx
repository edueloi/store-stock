import { useEffect, useState, type ReactNode } from "react";
import { Check, Info, PawPrint, RefreshCw } from "lucide-react";
import { Alert, Badge, Button, SectionTitle } from "../ui";
import { cn } from "../../lib/utils";
import { STATUS, apptDuration, fromMin, money, spTime, todayStr, addDays } from "./api";
import type { ApptStatus, PetAppointment, PetPatient, Species } from "./types";

/**
 * Peças compartilhadas do módulo Agenda Pet (dono: agente AGENDA).
 * Os demais agentes IMPORTAM daqui: status, formatadores, StatusBadge, PetAvatar, skeletons, PageHead, PageError etc.
 * Regra: só ADICIONAR; nomes antigos (PALETTE, ColorField, PageHead, CardsSkeleton, Chip) continuam valendo.
 */

// ───────────────────────── Status (tabela única vive em ./api e é reexportada aqui) ─────────────────────────
export { STATUS };

/** Ordem do fluxo feliz do atendimento. */
export const STATUS_FLOW: ApptStatus[] = ["pending", "confirmed", "checked_in", "in_progress", "ready", "done"];
/** Rótulos curtos para o stepper do detalhe. */
export const STATUS_STEP_LABEL: Record<ApptStatus, string> = {
  pending: "Pendente", confirmed: "Confirmado", checked_in: "Chegou", in_progress: "Atendendo", ready: "Pronto", done: "Entregue",
  cancelled: "Cancelado", no_show: "Faltou",
};
/** Status que ainda "ocupam" a agenda e podem receber ação. */
export const ACTIVE_STATUSES: ApptStatus[] = ["pending", "confirmed", "checked_in", "in_progress", "ready"];
export const isClosedStatus = (s: ApptStatus) => s === "done" || s === "cancelled" || s === "no_show";

export interface NextStep { to: ApptStatus; label: string; short: string }
/** Próximo passo do fluxo (botão primário grande no detalhe, botão compacto nos cartões). */
export const NEXT_STEP: Partial<Record<ApptStatus, NextStep>> = {
  pending: { to: "confirmed", label: "Confirmar agendamento", short: "Confirmar" },
  confirmed: { to: "checked_in", label: "Pet chegou", short: "Chegou" },
  checked_in: { to: "in_progress", label: "Iniciar atendimento", short: "Iniciar" },
  in_progress: { to: "ready", label: "Marcar como pronto", short: "Pronto" },
  ready: { to: "done", label: "Entregar ao tutor", short: "Entregue" },
};

/** Selo de status no padrão do kit (Badge) com a cor da tabela única. */
export function StatusBadge({ status, size = "sm", dot = true, className }: { status: ApptStatus; size?: "sm" | "md"; dot?: boolean; className?: string }) {
  const st = STATUS[status];
  if (!st) return null;
  return <Badge size={size} className={cn(st.badge, className)} icon={dot ? <span className={cn("block h-1.5 w-1.5 rounded-full", st.dot)} /> : undefined}>{st.label}</Badge>;
}

// ───────────────────────── Formatadores pt-BR ─────────────────────────
const noon = (date: string) => { const [y, m, d] = date.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d, 12)); };
const dtf = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", ...o });
export const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const clean = (s: string) => s.replace(/\./g, "");

/** "10 de dezembro" (e " de 2027" fora do ano corrente). */
export function fmtDayMonth(date: string) {
  const y = Number(date.slice(0, 4));
  return dtf({ day: "numeric", month: "long", ...(y !== new Date().getFullYear() ? { year: "numeric" } : {}) }).format(noon(date));
}
/** "Quinta-feira, 10 de dezembro". */
export function fmtDayLong(date: string) {
  return `${cap(dtf({ weekday: "long" }).format(noon(date)))}, ${fmtDayMonth(date)}`;
}
/** "Qui, 10 de dez". */
export function fmtDayMid(date: string) {
  const w = cap(clean(dtf({ weekday: "short" }).format(noon(date))));
  return `${w}, ${dtf({ day: "numeric" }).format(noon(date))} de ${clean(dtf({ month: "short" }).format(noon(date)))}`;
}
/** "Qui" / "Sex" … */
export const fmtWeekdayShort = (date: string) => cap(clean(dtf({ weekday: "short" }).format(noon(date))));
/** "Hoje" | "Amanhã" | "Ontem" | null. */
export function fmtRelDay(date: string): string | null {
  const t = todayStr();
  if (date === t) return "Hoje";
  if (date === addDays(t, 1)) return "Amanhã";
  if (date === addDays(t, -1)) return "Ontem";
  return null;
}
/** "7 a 13 de dezembro" ou "30 de nov a 5 de dez". */
export function fmtWeekRange(from: string, to: string) {
  const [, m1, d1] = from.split("-").map(Number); const [, m2, d2] = to.split("-").map(Number);
  if (m1 === m2) return `${d1} a ${d2} de ${dtf({ month: "long" }).format(noon(to))}`;
  return `${d1} de ${clean(dtf({ month: "short" }).format(noon(from)))} a ${d2} de ${clean(dtf({ month: "short" }).format(noon(to)))}`;
}
export const fmtMonthName = (date: string) => dtf({ month: "long" }).format(noon(date));
/** 45 -> "45 min"; 60 -> "1h"; 90 -> "1h 30". */
export function fmtDuration(min: number) {
  const m = Math.max(0, Math.round(min));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h}h ${String(r).padStart(2, "0")}` : `${h}h`;
}
/** "10:00 – 10:45". */
export const fmtTimeRange = (a: Pick<PetAppointment, "start_at" | "end_at">) => `${spTime(a.start_at)} – ${spTime(a.end_at)}`;
export const fmtMinutes = fromMin;
export const fmtMoney = money;
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
export { apptDuration };

// ───────────────────────── Hooks ─────────────────────────
export function useMediaQuery(query: string) {
  const get = () => (typeof window === "undefined" ? false : window.matchMedia(query).matches);
  const [matches, setMatches] = useState(get);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatches(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [query]);
  return matches;
}
/** Data/hora atual que se atualiza sozinha (linha do "agora"). */
export function useNow(intervalMs = 60_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), intervalMs); return () => clearInterval(t); }, [intervalMs]);
  return now;
}
/** Link público de agendamento da loja (`/s/:slug/agendar`); vazio enquanto carrega. */
export function useBookingLink() {
  const [slug, setSlug] = useState("");
  useEffect(() => {
    try { const u = JSON.parse(localStorage.getItem("user") || "null"); const s = u?.tenant_slug ?? u?.slug ?? u?.tenant?.slug; if (s) setSlug(s); } catch { /* ignore */ }
    fetch("/api/tenant", { headers: { Authorization: `Bearer ${localStorage.getItem("token")}` } }).then((r) => r.json()).then((t) => { if (t?.slug) setSlug(t.slug); }).catch(() => {});
  }, []);
  return slug ? `${window.location.origin}/s/${slug}/agendar` : "";
}

// ───────────────────────── Peças visuais ─────────────────────────
export const PALETTE = ["#3b82f6", "#8b5cf6", "#ec4899", "#f43f5e", "#f97316", "#eab308", "#22c55e", "#14b8a6", "#06b6d4", "#64748b"];

export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (c: string) => void }) {
  return (
    <div>
      <span className="ds-label mb-1.5 block">{label}</span>
      <div className="flex flex-wrap items-center gap-2">
        {PALETTE.map((c) => (
          <button key={c} type="button" aria-label={`Cor ${c}`} aria-pressed={value === c} onClick={() => onChange(c)}
            className={cn("h-7 w-7 rounded-full border-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300/60 focus-visible:ring-offset-1", value === c ? "scale-110 border-slate-900" : "border-white ring-1 ring-slate-200")} style={{ background: c }} />
        ))}
        <input type="color" aria-label="Cor personalizada" value={value || "#3b82f6"} onChange={(e) => onChange(e.target.value)} className="h-7 w-9 cursor-pointer rounded-md border border-slate-200 bg-white p-0.5" />
      </div>
    </div>
  );
}

/** Cabeçalho de página do módulo. Fina camada sobre o SectionTitle do kit (aceita `subtitle` legado). */
export function PageHead({ title, subtitle, description, icon, action }: { title: string; subtitle?: string; description?: string; icon?: React.ElementType; action?: ReactNode }) {
  return <SectionTitle title={title} description={description ?? subtitle} icon={icon ?? PawPrint} action={action} className="mb-4" />;
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn("animate-pulse rounded-lg bg-slate-100 motion-reduce:animate-none", className)} />;
}
export function CardsSkeleton({ n = 6 }: { n?: number }) {
  return (
    <div role="status" aria-label="Carregando" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true">
      {Array.from({ length: n }, (_, i) => <Skeleton key={i} className="h-28 border border-slate-200" />)}
    </div>
  );
}
export function ListSkeleton({ n = 4, className }: { n?: number; className?: string }) {
  return (
    <div role="status" aria-label="Carregando" aria-busy="true" className={cn("space-y-2", className)}>
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-3">
          <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-2"><Skeleton className="h-3.5 w-1/2" /><Skeleton className="h-3 w-3/4" /></div>
          <Skeleton className="hidden h-6 w-20 sm:block" />
        </div>
      ))}
    </div>
  );
}

export function Chip({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <Badge pill className={className}>{children}</Badge>;
}

/** Erro padrão: Alert do kit + "Tentar de novo". */
export function PageError({ title = "Não foi possível carregar", message, onRetry, className }: { title?: string; message?: string; onRetry?: () => void; className?: string }) {
  return (
    <Alert variant="error" title={title} className={className}
      action={onRetry ? <Button size="xs" variant="outline" iconLeft={<RefreshCw size={12} />} onClick={onRetry}>Tentar de novo</Button> : undefined}>
      {message || "Confira a conexão e tente novamente."}
    </Alert>
  );
}

const SPECIES_TONE: Record<Species, string> = { dog: "bg-amber-50 border-amber-200", cat: "bg-violet-50 border-violet-200", other: "bg-slate-50 border-slate-200" };
const EMOJI: Record<Species, string> = { dog: "🐶", cat: "🐱", other: "🐾" };
/** Avatar do pet: foto quando houver, senão emoji da espécie sobre fundo suave. */
export function PetAvatar({ patient, species, size = "md", className }: { patient?: Pick<PetPatient, "species" | "photo_url" | "pet_name"> | null; species?: Species; size?: "sm" | "md" | "lg"; className?: string }) {
  const sp: Species = patient?.species ?? species ?? "other";
  const dim = size === "sm" ? "h-8 w-8 text-base" : size === "lg" ? "h-14 w-14 text-3xl" : "h-10 w-10 text-xl";
  if (patient?.photo_url) return <img src={patient.photo_url} alt={`Foto de ${patient.pet_name}`} className={cn("shrink-0 rounded-full border border-slate-200 object-cover", dim, className)} />;
  return <span aria-hidden="true" className={cn("flex shrink-0 items-center justify-center rounded-full border leading-none", SPECIES_TONE[sp], dim, className)}>{EMOJI[sp]}</span>;
}

/** Linha "ícone + rótulo + valor" para detalhes. */
export function InfoRow({ icon, label, children, className }: { icon: ReactNode; label: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex min-w-0 items-start gap-3 border-b border-slate-100 py-2.5 last:border-b-0", className)}>
      <span className="mt-0.5 shrink-0 text-slate-400">{icon}</span>
      <div className="min-w-0 flex-1"><p className="text-[11px] text-slate-500">{label}</p><div className="mt-0.5 break-words text-[13px] leading-snug text-slate-800">{children}</div></div>
    </div>
  );
}

/** Barra de progresso fina (checklists, passos). */
export function ProgressBar({ value, max = 100, className, label }: { value: number; max?: number; className?: string; label?: string }) {
  const pct = Math.max(0, Math.min(100, max ? (value / max) * 100 : 0));
  return (
    <div role="progressbar" aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} aria-label={label} className={cn("h-1.5 w-full overflow-hidden rounded-full bg-slate-100", className)}>
      <div className="h-full rounded-full bg-blue-600 transition-all duration-300" style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Stepper do fluxo pending → … → done. Status de saída (cancelado/faltou) aparece como aviso. */
export function StatusStepper({ status }: { status: ApptStatus }) {
  const idx = STATUS_FLOW.indexOf(status);
  if (idx === -1) {
    const st = STATUS[status];
    return <div className={cn("flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium", st.card)}><st.icon size={15} />{status === "cancelled" ? "Este agendamento foi cancelado." : "O tutor não compareceu."}</div>;
  }
  return (
    <ol className="grid grid-cols-6" aria-label="Etapas do atendimento">
      {STATUS_FLOW.map((s, i) => {
        const done = i < idx, current = i === idx, st = STATUS[s];
        return (
          <li key={s} className="relative flex min-w-0 flex-col items-center gap-1.5 text-center" aria-current={current ? "step" : undefined}>
            {i > 0 && <span aria-hidden="true" className={cn("absolute right-1/2 top-3 h-0.5 w-full -translate-y-1/2", i <= idx ? STATUS[STATUS_FLOW[i - 1]].bar : "bg-slate-200")} />}
            <span className={cn("relative z-10 flex h-6 w-6 items-center justify-center rounded-full border-2 bg-white transition-colors",
              done ? "border-transparent text-white " + STATUS[s].bar : current ? cn("border-current ring-4 ring-slate-100", st.text) : "border-slate-200 text-slate-300")}>
              {done ? <Check size={12} strokeWidth={3} /> : <st.icon size={12} />}
            </span>
            <span className={cn("w-full whitespace-nowrap text-[11px] leading-none", current ? cn("font-semibold", st.text) : done ? "text-slate-600" : "text-slate-400")}>{STATUS_STEP_LABEL[s]}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** Pequena dica com ícone (fundo suave). */
export function Hint({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("flex items-start gap-2 text-xs leading-relaxed text-slate-500", className)}><Info size={14} className="mt-0.5 shrink-0 text-slate-400" />{children}</p>;
}
