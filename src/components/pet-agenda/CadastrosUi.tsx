import { useState, type ReactNode } from "react";
import { Check } from "lucide-react";
import { Alert, Button, ContentCard } from "../ui";
import { cn } from "../../lib/utils";
import { uiTheme } from "../ui/theme";
import type { Species } from "./types";

/* Peças e utilitários privados das telas de cadastro da Agenda Pet (pets, serviços, profissionais).
   Tudo é montado com o kit `src/components/ui`; aqui ficam só composições pequenas e funções puras. */

// ---------------------------------------------------------------- formatação

/** 45 -> "45 min"; 60 -> "1h"; 90 -> "1h 30". */
export function fmtDuration(min: number) {
  if (!Number.isFinite(min) || min <= 0) return "—";
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h}h ${String(m).padStart(2, "0")}` : `${h}h`;
}

/** "1.234,56" / "50,5" / "50.5" -> número (NaN se vazio). */
export function parseMoney(raw: string) {
  const t = String(raw ?? "").trim().replace(/[^\d.,]/g, "");
  if (!t) return NaN;
  const norm = t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t;
  return Number(norm);
}
export const moneyStr = (n?: number | string | null) => (n == null || n === "" || !Number.isFinite(Number(n)) ? "" : Number(n).toFixed(2).replace(".", ","));
/** Aceita só dígitos, vírgula e ponto ao digitar. */
export const moneyTyping = (v: string) => v.replace(/[^\d.,]/g, "");

/** Máscara (11) 99999-9999 enquanto digita. */
export function maskPhoneInput(raw: string) {
  let d = raw.replace(/\D/g, "");
  if (d.startsWith("55") && d.length > 11) d = d.slice(2);
  d = d.slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

const dayNum = (ymd: string) => { const [y, m, d] = ymd.split("-").map(Number); return Date.UTC(y, m - 1, d) / 86_400_000; };
export const daysBetween = (fromYmd: string, toYmd: string) => Math.round(dayNum(toYmd) - dayNum(fromYmd));
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "hoje", "ontem", "há 5 dias", "há 3 semanas", "há 2 meses". */
export function relPast(ymd: string, today: string) {
  const n = daysBetween(ymd, today);
  if (n <= 0) return "hoje";
  if (n === 1) return "ontem";
  if (n < 14) return `há ${n} dias`;
  if (n < 60) return `há ${plural(Math.floor(n / 7), "semana", "semanas")}`;
  if (n < 365) return `há ${plural(Math.floor(n / 30), "mês", "meses")}`;
  return `há ${plural(Math.floor(n / 365), "ano", "anos")}`;
}
/** "hoje", "amanhã", "em 5 dias"; datas passadas viram "há N dias". */
export function relFuture(ymd: string, today: string) {
  const n = daysBetween(today, ymd);
  if (n < 0) return relPast(ymd, today);
  if (n === 0) return "hoje";
  if (n === 1) return "amanhã";
  if (n < 14) return `em ${n} dias`;
  if (n < 60) return `em ${plural(Math.floor(n / 7), "semana", "semanas")}`;
  return `em ${plural(Math.floor(n / 30), "mês", "meses")}`;
}

// ---------------------------------------------------------------- espécie

export const SPECIES_ICON: Record<Species | "all", string> = { dog: "🐶", cat: "🐱", other: "🐾", all: "🐾" };

// ---------------------------------------------------------------- campos e seções de formulário

/** Rótulo + controle que não é <input> (segmentos, cores, chips) com o mesmo visual do kit. */
export function FieldGroup({ label, hint, error, children, className }: { label: string; hint?: ReactNode; error?: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1", className)} role="group" aria-label={label}>
      <span className="ds-label">{label}</span>
      {children}
      {error ? <p className="text-[11px] font-medium text-red-500">{error}</p> : hint ? <p className="text-[11px] text-zinc-400">{hint}</p> : null}
    </div>
  );
}

export const SWATCHES: { hex: string; name: string }[] = [
  { hex: "#3b82f6", name: "Azul" }, { hex: "#8b5cf6", name: "Violeta" }, { hex: "#ec4899", name: "Rosa" }, { hex: "#f43f5e", name: "Vermelho" },
  { hex: "#f97316", name: "Laranja" }, { hex: "#eab308", name: "Amarelo" }, { hex: "#22c55e", name: "Verde" }, { hex: "#14b8a6", name: "Turquesa" },
  { hex: "#06b6d4", name: "Ciano" }, { hex: "#64748b", name: "Cinza" },
];

export function ColorSwatches({ label, value, onChange, hint }: { label: string; value: string; onChange: (hex: string) => void; hint?: string }) {
  return (
    <FieldGroup label={label} hint={hint}>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={label}>
        {SWATCHES.map((c) => {
          const active = value.toLowerCase() === c.hex;
          return (
            <button key={c.hex} type="button" role="radio" aria-checked={active} aria-label={c.name} title={c.name} onClick={() => onChange(c.hex)}
              className={cn("flex h-9 w-9 items-center justify-center rounded-lg border border-black/10 text-white transition-transform sm:h-8 sm:w-8", uiTheme.focus, active ? "scale-105 ring-2 ring-slate-900 ring-offset-2" : "hover:scale-105")}
              style={{ background: c.hex }}>
              {active && <Check size={14} strokeWidth={3} aria-hidden />}
            </button>
          );
        })}
      </div>
    </FieldGroup>
  );
}

/** Sugestões de texto: cada botão liga/desliga um trecho dentro de um campo de texto livre. */
export function QuickText({ options, text, onChange }: { options: string[]; text: string; onChange: (next: string) => void }) {
  const has = (opt: string) => text.toLowerCase().includes(opt.toLowerCase());
  const toggle = (opt: string) => {
    if (has(opt)) {
      const esc = opt.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      onChange(text.replace(new RegExp(`(\\s*[,;]\\s*)?${esc}(\\s*[,;]\\s*)?`, "i"), (_m, a, b) => (a && b ? ", " : "")).replace(/^[\s,;]+|[\s,;]+$/g, ""));
    } else {
      const base = text.trim().replace(/[,;]\s*$/, "");
      onChange(base ? `${base}, ${opt}` : opt);
    }
  };
  return (
    <div className="flex flex-wrap gap-1.5" aria-label="Sugestões rápidas">
      {options.map((o) => {
        const on = has(o);
        return <Button key={o} size="xs" variant={on ? "primary" : "outline"} aria-pressed={on} onClick={() => toggle(o)} className="h-8 sm:h-7">{o}</Button>;
      })}
    </div>
  );
}

// ---------------------------------------------------------------- estados da tela

export function CadastrosLoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Alert variant="error" title="Não foi possível carregar" action={<Button size="xs" variant="outline" onClick={onRetry}>Tentar de novo</Button>}>
      {message || "Confira a conexão e tente novamente."}
    </Alert>
  );
}

/** Esqueleto de grade de cards (usa a mesma superfície dos cards reais). */
export function CadastrosSkeleton({ n = 6, className }: { n?: number; className?: string }) {
  return (
    <div className={cn("grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3", className)} role="status" aria-label="Carregando" aria-busy="true">
      {Array.from({ length: n }, (_, i) => (
        <ContentCard key={i} className="animate-pulse space-y-3">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-slate-100" />
            <div className="flex-1 space-y-2"><div className="h-3 w-2/3 rounded bg-slate-100" /><div className="h-2.5 w-1/3 rounded bg-slate-100" /></div>
          </div>
          <div className="h-2.5 w-full rounded bg-slate-100" />
          <div className="h-8 w-full rounded-md bg-slate-100" />
        </ContentCard>
      ))}
    </div>
  );
}

/** Estado local "preciso de uma confirmação" sem repetir boilerplate. */
export function useConfirm<T>() {
  const [target, setTarget] = useState<T | null>(null);
  const [busy, setBusy] = useState(false);
  return { target, setTarget, busy, setBusy };
}
