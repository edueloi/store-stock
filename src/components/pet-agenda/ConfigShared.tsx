// Peças compartilhadas das telas de configuração da Agenda Pet (Horários, Página, Mensagens).
// Tudo montado com o kit `src/components/ui`; aqui ficam só os pedaços de domínio (rascunho + barra de salvar,
// linha de configuração, stepper). Não depende de shared.tsx.
import { useCallback, useEffect, useMemo, useState, type ComponentProps, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Minus, Plus, RotateCcw, Save } from "lucide-react";
import { Alert, Button, IconButton, Switch, useToast } from "../ui";
import { cn } from "@/src/lib/utils";
import { api, errMsg } from "./api";
import type { MsgType, ScheduleSettings } from "./types";

/** Resposta de GET/PUT /settings (campos extras do v2 que types.ts ainda não descreve). */
export type SettingsView = ScheduleSettings & {
  default_messages?: Partial<Record<MsgType, string>>;
  message_variables?: string[];
  whatsapp_connected?: boolean;
};
type SettingsKey = keyof SettingsView;

const stable = (v: unknown): string =>
  JSON.stringify(v ?? null, (_k, val) =>
    val && typeof val === "object" && !Array.isArray(val)
      ? Object.fromEntries(Object.entries(val as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)))
      : val);

/**
 * Carrega /settings e mantém um rascunho. `dirty` compara só as chaves de `keys`; `save` envia só elas.
 * Sem alterações pendentes nada é enviado, e sair da página com alterações pendentes avisa o navegador.
 */
export function useSettingsForm(keys: readonly SettingsKey[]) {
  const toast = useToast();
  const [server, setServer] = useState<SettingsView | null>(null);
  const [draft, setDraft] = useState<SettingsView | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setError("");
    api<SettingsView>("/settings")
      .then((d) => { if (alive) { setServer(d); setDraft(d); } })
      .catch((e) => { if (alive) setError(errMsg(e)); });
    return () => { alive = false; };
  }, [attempt]);

  const pick = (s: SettingsView | null) => stable(keys.map((k) => s?.[k] ?? null));
  const dirty = !!server && !!draft && pick(server) !== pick(draft);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const patch = useCallback((p: Partial<SettingsView>) => setDraft((d) => (d ? { ...d, ...p } : d)), []);
  const discard = useCallback(() => setDraft(server), [server]);
  const retry = useCallback(() => { setServer(null); setDraft(null); setAttempt((n) => n + 1); }, []);

  const save = useCallback(async (okMessage: string) => {
    if (!draft) return false;
    setSaving(true);
    try {
      const body = Object.fromEntries(keys.map((k) => [k, draft[k] ?? null]));
      const res = await api<SettingsView>("/settings", { method: "PUT", body });
      setServer(res); setDraft(res);
      toast.success(okMessage);
      return true;
    } catch (e) {
      toast.error(errMsg(e));
      return false;
    } finally { setSaving(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, toast]);

  return { s: draft, server, error, dirty, saving, patch, discard, retry, save };
}

/** Barra fixa no rodapé da área de rolagem: só aparece com alterações pendentes. */
export function ConfigSaveBar({ dirty, saving, onSave, onDiscard, blockedReason }: {
  dirty: boolean; saving: boolean; onSave: () => void; onDiscard: () => void; blockedReason?: string;
}) {
  return (
    <AnimatePresence>
      {dirty && (
        <motion.div key="save-bar" role="region" aria-label="Alterações não salvas"
          initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 16 }} transition={{ duration: 0.18 }}
          className="sticky bottom-3 z-30">
          <div className="flex flex-col gap-2.5 rounded-lg border border-blue-200 bg-white p-2.5 shadow-lg sm:flex-row sm:items-center sm:justify-between sm:px-3.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className={cn("h-2 w-2 shrink-0 rounded-full", blockedReason ? "bg-red-500" : "animate-pulse bg-amber-500")} aria-hidden="true" />
              <p className={cn("min-w-0 text-[13px] font-medium", blockedReason ? "text-red-600" : "text-slate-800")}>
                {blockedReason || "Você tem alterações que ainda não foram salvas"}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0">
              <Button variant="outline" className="max-sm:h-11" iconLeft={<RotateCcw size={14} />} onClick={onDiscard} disabled={saving}>Descartar</Button>
              <Button className="max-sm:h-11" iconLeft={<Save size={14} />} onClick={onSave} loading={saving} disabled={!!blockedReason}>Salvar alterações</Button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function ConfigSkeleton({ cards = 3 }: { cards?: number }) {
  return (
    <div className="space-y-4" role="status" aria-busy="true" aria-label="Carregando">
      <div className="flex items-center gap-3">
        <div className="h-8 w-8 animate-pulse rounded-lg bg-slate-100" />
        <div className="space-y-2"><div className="h-4 w-48 animate-pulse rounded bg-slate-100" /><div className="h-3 w-72 max-w-full animate-pulse rounded bg-slate-100" /></div>
      </div>
      {Array.from({ length: cards }, (_, i) => (
        <div key={i} className="space-y-3 rounded-lg border border-slate-200 bg-white p-3">
          <div className="h-4 w-40 animate-pulse rounded bg-slate-100" />
          <div className="h-16 animate-pulse rounded-lg bg-slate-100" />
          <div className="h-16 animate-pulse rounded-lg bg-slate-100" />
        </div>
      ))}
    </div>
  );
}

export function ConfigLoadError({ title, message, onRetry }: { title: string; message: string; onRetry: () => void }) {
  return (
    <Alert variant="error" title={title}
      action={<Button size="sm" variant="outline" iconLeft={<RotateCcw size={13} />} onClick={onRetry}>Tentar de novo</Button>}>
      {message || "Confira a conexão e tente novamente."}
    </Alert>
  );
}

/** Switch do kit com área de toque de 44px (a pastilha do kit é pequena demais para o dedo). */
export function TouchSwitch({ className, ...props }: ComponentProps<typeof Switch>) {
  return <Switch size="md" {...props} className={cn("before:absolute before:-inset-x-1.5 before:-inset-y-3 before:content-['']", className)} />;
}

/** Linha de configuração: título + ajuda em linguagem simples à esquerda, controle à direita (abaixo em cards estreitos). `inline` mantém o controle ao lado (chaves liga/desliga). */
export function SettingRow({ title, hint, children, className, inline }: { title: string; hint?: ReactNode; children: ReactNode; className?: string; inline?: boolean }) {
  return (
    <div className={cn("@container py-3.5 first:pt-0 last:pb-0", className)}>
      <div className={cn("flex gap-2.5", inline ? "items-center justify-between gap-4" : "flex-col @md:flex-row @md:items-center @md:justify-between @md:gap-6")}>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-medium text-slate-800">{title}</p>
          {hint && <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">{hint}</p>}
        </div>
        <div className={cn("min-w-0", inline ? "shrink-0" : "@md:shrink-0")}>{children}</div>
      </div>
    </div>
  );
}

/** Grupo de configurações com título pequeno (como as seções de Ajustes). */
export function SettingGroup({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div>
      {title && <p className="mb-2.5 border-l-4 border-blue-500 pl-3 text-[11px] font-semibold text-slate-700">{title}</p>}
      <div className="divide-y divide-slate-100">{children}</div>
    </div>
  );
}

/** [-] valor [+] com botões do kit. */
export function Stepper({ display, canDec, canInc, onDec, onInc, label, muted, disabled }: {
  display: string; canDec: boolean; canInc: boolean; onDec: () => void; onInc: () => void; label: string; muted?: boolean; disabled?: boolean;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex items-center gap-1.5">
      <IconButton variant="secondary" size="lg" className="max-sm:h-11 max-sm:w-11" aria-label={`Diminuir: ${label}`} onClick={onDec} disabled={disabled || !canDec}><Minus size={15} /></IconButton>
      <output aria-live="polite" className={cn("flex h-10 min-w-[8.5rem] items-center justify-center rounded-lg border border-slate-200 bg-slate-50 px-3 text-center text-[13px] font-medium tabular-nums max-sm:h-11", muted ? "text-slate-400" : "text-slate-800", disabled && "opacity-50")}>{display}</output>
      <IconButton variant="secondary" size="lg" className="max-sm:h-11 max-sm:w-11" aria-label={`Aumentar: ${label}`} onClick={onInc} disabled={disabled || !canInc}><Plus size={15} /></IconButton>
    </div>
  );
}

/** Stepper que anda por uma escada de valores (1, 2, 4, 12, 24…): mais natural que +1 em campos grandes. */
export function LadderStepper({ value, ladder, onChange, format, label, disabled, mutedAt }: {
  value: number; ladder: readonly number[]; onChange: (v: number) => void; format: (v: number) => string; label: string; disabled?: boolean; mutedAt?: number;
}) {
  const sorted = useMemo(() => [...ladder].sort((a, b) => a - b), [ladder]);
  const next = sorted.find((x) => x > value);
  const prev = [...sorted].reverse().find((x) => x < value);
  return (
    <Stepper label={label} display={format(value)} disabled={disabled} muted={mutedAt !== undefined && value === mutedAt}
      canDec={prev !== undefined} canInc={next !== undefined}
      onDec={() => prev !== undefined && onChange(prev)} onInc={() => next !== undefined && onChange(next)} />
  );
}

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export interface TenantInfo { name?: string; slug?: string; logo_url?: string | null; primary_color?: string | null }

/** Dados da loja (nome, slug, logo, cor): primeiro do usuário salvo, depois de /api/tenant. */
export function useTenantInfo(): TenantInfo {
  const [tenant, setTenant] = useState<TenantInfo>({});
  useEffect(() => {
    let stored: TenantInfo = {};
    try { const u = JSON.parse(localStorage.getItem("user") || "null"); if (u) stored = { slug: u.tenant_slug ?? u.slug ?? u.tenant?.slug, name: u.tenant_name ?? u.tenant?.name, logo_url: u.logo_url ?? u.tenant?.logo_url }; } catch { /* ignore */ }
    setTenant(stored);
    fetch("/api/tenant", { headers: { Authorization: `Bearer ${localStorage.getItem("token")}` } })
      .then((r) => r.json())
      .then((t) => setTenant((c) => ({ ...c, name: t.name ?? c.name, slug: t.slug ?? c.slug, logo_url: t.logo_url ?? c.logo_url, primary_color: t.primary_color ?? t.brand_color ?? c.primary_color })))
      .catch(() => {});
  }, []);
  return tenant;
}
