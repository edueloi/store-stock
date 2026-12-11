// Cartão de um aviso de WhatsApp: liga/desliga, editor com variáveis, contagem e prévia em balão de WhatsApp.
import { Fragment, useRef, useState, type ReactNode } from "react";
import { CheckCheck, Pencil, RotateCcw, type LucideIcon } from "lucide-react";
import { Alert, Badge, Button, ContentCard, Textarea } from "../ui";
import { cn } from "@/src/lib/utils";
import { LadderStepper, TouchSwitch } from "./ConfigShared";
import { fmtHours } from "./ScheduleRules";

export const MSG_MAX = 1000;
export const REMINDER_LADDER = [0, 1, 2, 3, 6, 12, 24, 48, 72, 168] as const;

export const VAR_INFO: Record<string, [label: string, help: string]> = {
  tutor: ["Tutor", "Primeiro nome do tutor"],
  pet: ["Pet", "Nome do pet"],
  servico: ["Serviço", "Nome do serviço agendado"],
  data: ["Data", "Data do atendimento (dd/mm/aaaa)"],
  hora: ["Hora", "Horário do atendimento"],
  profissional: ["Profissional", "Vira “ com Ana”; some se não houver profissional"],
  loja: ["Loja", "Nome da sua loja"],
  endereco: ["Endereço", "Endereço da loja (se estiver visível)"],
  link: ["Link", "Link para o tutor consultar ou cancelar"],
};

/** Mesmo comportamento do servidor (renderPetTemplate): troca {variavel} e arruma espaços antes de pontuação. */
export function renderTemplate(tpl: string, vars: Record<string, string>) {
  return tpl
    .replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? vars[k] : m))
    .replace(/[ \t]+([.,!?])/g, "$1")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}
export const unknownVars = (tpl: string, known: string[]) =>
  [...new Set(Array.from(tpl.matchAll(/\{(\w+)\}/g), (m) => m[1]))].filter((k) => !known.includes(k));

/** *negrito*, _itálico_ e links, como o WhatsApp mostra. */
function formatWhats(text: string): ReactNode[] {
  return text.split(/(https?:\/\/\S+|\*[^*\n]+\*|_[^_\n]+_)/g).map((part, i) => {
    if (/^https?:\/\//.test(part)) return <span key={i} className="text-[#027eb5] underline decoration-[#027eb5]/40 [overflow-wrap:anywhere]">{part}</span>;
    if (/^\*[^*\n]+\*$/.test(part)) return <strong key={i}>{part.slice(1, -1)}</strong>;
    if (/^_[^_\n]+_$/.test(part)) return <em key={i}>{part.slice(1, -1)}</em>;
    return <Fragment key={i}>{part}</Fragment>;
  });
}

export function WhatsBubble({ text, time = "14:32", dim }: { text: string; time?: string; dim?: boolean }) {
  return (
    <div className={cn("rounded-lg bg-[#efeae2] p-3 transition-opacity", dim && "opacity-45")}>
      <div className="ml-auto w-fit max-w-[94%] rounded-lg rounded-tr-none bg-[#d9fdd3] px-2.5 pb-1.5 pt-1.5 text-[13px] leading-snug text-[#111b21] shadow-[0_1px_0.5px_rgba(11,20,26,0.13)]">
        <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{text ? formatWhats(text) : <span className="text-[#667781]">A mensagem está vazia.</span>}</p>
        <p className="mt-0.5 flex items-center justify-end gap-1 text-[11px] leading-none text-[#667781]"><span className="tabular-nums">{time}</span><CheckCheck size={14} className="text-[#53bdeb]" aria-hidden="true" /></p>
      </div>
    </div>
  );
}

export interface TemplateCardProps {
  type: string; title: string; when: string; icon: LucideIcon;
  value: string; defaultValue: string; enabled: boolean;
  variables: string[]; sample: Record<string, string>;
  reminderHours?: number; onReminderHours?: (h: number) => void;
  onChange: (v: string) => void; onToggle: (on: boolean) => void;
}

export default function MessagesTemplateCard({ type, title, when, icon, value, defaultValue, enabled, variables, sample, reminderHours, onReminderHours, onChange, onToggle }: TemplateCardProps) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const caret = useRef<{ a: number; b: number } | null>(null); // última posição do cursor; sem ela, insere no fim
  const remember = (el: HTMLTextAreaElement) => { caret.current = { a: el.selectionStart, b: el.selectionEnd }; };
  const insert = (name: string) => {
    const el = ref.current;
    const a = Math.min(caret.current?.a ?? value.length, value.length);
    const b = Math.min(caret.current?.b ?? a, value.length);
    const before = a > 0 && !/\s/.test(value[a - 1]) ? " " : "";
    const after = b < value.length && !/[\s.,!?)]/.test(value[b]) ? " " : "";
    const token = `${before}{${name}}${after}`;
    onChange(`${value.slice(0, a)}${token}${value.slice(b)}`.slice(0, MSG_MAX));
    const pos = a + token.length - after.length;
    caret.current = { a: pos, b: pos };
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(pos, pos); });
  };
  const [editing, setEditing] = useState(false); // abaixo de xl o editor fica recolhido para a lista não ficar enorme
  const empty = value.trim() === "";
  const showEditor = editing || empty;
  const unknown = unknownVars(value, variables);
  const isReminder = type === "reminder" && reminderHours !== undefined && onReminderHours;
  const off = !enabled || (isReminder && reminderHours === 0);

  const Icon = icon;
  return (
    <ContentCard padding="none" className={cn("flex h-full flex-col overflow-hidden", !enabled && "bg-slate-50/50")}>
      <div className="flex items-center gap-3 border-b border-slate-100 px-3 py-2.5">
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-blue-100 bg-blue-50"><Icon size={14} className="text-blue-600" /></div>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-medium text-slate-900">{title}</h3>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{isReminder ? (reminderHours ? `${fmtHours(reminderHours)} antes do horário` : "Desligado: defina quanto tempo antes") : when}</p>
        </div>
        <Badge color={enabled ? "success" : "default"} dot className="max-sm:hidden">{enabled ? "Ligado" : "Desligado"}</Badge>
        <TouchSwitch checked={enabled} aria-label={`Enviar aviso: ${title}`} onCheckedChange={onToggle} />
      </div>
      <div className="flex-1 p-3">
      <div className="flex h-full flex-col gap-3">
        {isReminder && (
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
            <p className="mb-2 text-xs font-medium text-slate-700">Enviar com quanto tempo de antecedência?</p>
            <LadderStepper label="Antecedência do lembrete" value={reminderHours!} ladder={REMINDER_LADDER} onChange={onReminderHours!} disabled={!enabled}
              format={(v) => (v === 0 ? "Desligado" : `${fmtHours(v)} antes`)} mutedAt={0} />
            <p className="mt-2 text-[11px] leading-relaxed text-slate-500">{reminderHours ? `O tutor recebe o lembrete ${fmtHours(reminderHours)} antes do horário marcado.` : "Com “Desligado” nenhum lembrete automático é enviado."}</p>
          </div>
        )}

        <Button variant="outline" size="sm" className="xl:hidden max-sm:h-11" iconLeft={<Pencil size={14} />} aria-expanded={showEditor} disabled={!enabled || empty}
          onClick={() => setEditing((v) => !v)}>{showEditor ? "Fechar edição" : "Editar texto da mensagem"}</Button>

        <div className={cn("flex flex-col gap-3", !showEditor && "max-xl:hidden")}>
        <div>
          <p className="mb-1.5 text-[11px] font-medium text-slate-500">Toque para inserir no texto</p>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Variáveis do aviso ${title}`}>
            {variables.map((v) => (
              <Button key={v} size="xs" variant="outline" className="max-sm:h-10" disabled={!enabled} title={VAR_INFO[v]?.[1] ?? `{${v}}`} onClick={() => insert(v)}>
                {VAR_INFO[v]?.[0] ?? v}
              </Button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <Textarea ref={ref} aria-label={`Texto do aviso: ${title}`} rows={4} value={value} maxLength={MSG_MAX} disabled={!enabled}
            error={empty ? "Escreva a mensagem ou restaure o modelo padrão." : undefined} onChange={(e) => { remember(e.target); onChange(e.target.value); }} onSelect={(e) => remember(e.currentTarget)} className="text-[13px]" />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className={cn("text-[11px] tabular-nums", value.length >= MSG_MAX ? "font-medium text-red-500" : value.length > MSG_MAX * 0.85 ? "text-amber-600" : "text-slate-400")}>{value.length}/{MSG_MAX} caracteres</span>
            <Button size="xs" variant="ghost" className="max-sm:h-11" iconLeft={<RotateCcw size={12} />} disabled={!enabled || value === defaultValue} onClick={() => onChange(defaultValue)}>Restaurar modelo padrão</Button>
          </div>
          {unknown.length > 0 && (
            <Alert variant="warning">
              {unknown.length === 1 ? "A variável" : "As variáveis"} {unknown.map((u) => `{${u}}`).join(", ")} não {unknown.length === 1 ? "existe" : "existem"} e {unknown.length === 1 ? "vai aparecer" : "vão aparecer"} do jeito que está escrito. Use os botões acima.
            </Alert>
          )}
        </div>
        </div>

        <div className="mt-auto">
          <p className="mb-1.5 flex items-center justify-between gap-2 text-[11px] font-medium text-slate-500"><span>Como o tutor recebe (dados de exemplo)</span>{off && <span className="text-amber-600">Aviso desligado</span>}</p>
          <WhatsBubble text={renderTemplate(value, sample)} dim={!!off} />
        </div>
      </div>
      </div>
    </ContentCard>
  );
}
