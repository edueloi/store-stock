import { useEffect, useRef, useState } from "react";
import { CheckCircle2, MessageCircle, RotateCcw, Save, WifiOff } from "lucide-react";
import { Button, EmptyState, Input, Switch, Textarea, useToast } from "../ui";
import { api, errMsg } from "./api";
import { PageHead } from "./shared";
import type { MsgType, ScheduleSettings } from "./types";

const EVENTS: { type: MsgType; title: string; when: string; def: string; on: boolean }[] = [
  { type: "confirmation", title: "Confirmação", when: "Ao confirmar o agendamento", on: true, def: "Oi {tutor}! 🐾 Agendamento confirmado: {pet} - {servico} em {data} às {hora}. Para consultar ou cancelar: {link}\n{loja}" },
  { type: "reminder", title: "Lembrete", when: "Antes do horário", on: true, def: "Oi {tutor}! 🐶 Lembrete: {pet} tem {servico} amanhã, {data} às {hora}. Te esperamos! {loja}" },
  { type: "ready", title: "Pet pronto", when: "Quando o status vira Pronto", on: true, def: "Oi {tutor}! 🐾 O(a) {pet} já está prontinho(a) e cheirosinho(a)! Pode vir buscar. {loja}" },
  { type: "cancelled", title: "Cancelamento", when: "Ao cancelar", on: true, def: "Oi {tutor}, o agendamento de {pet} ({servico}) em {data} às {hora} foi cancelado. Quando quiser, agende de novo: {link}" },
  { type: "rescheduled", title: "Remarcação", when: "Ao remarcar", on: true, def: "Oi {tutor}! O horário de {pet} foi remarcado para {data} às {hora}. Qualquer dúvida é só chamar! {loja}" },
  { type: "thanks", title: "Agradecimento", when: "Após retirar o pet", on: false, def: "Obrigado pela visita, {tutor}! 🐱 {pet} foi um charme. Até a próxima! {loja}" },
];
const VARS = ["tutor", "pet", "servico", "data", "hora", "profissional", "loja", "endereco", "link"];
const SAMPLE: Record<string, string> = { tutor: "Maria", pet: "Thor", servico: "Banho e tosa", data: "12/12", hora: "14:30", profissional: "Ana", loja: "Pet Shop Amigo", endereco: "Rua das Flores, 123", link: "https://…/consulta/AbC123" };
const preview = (tpl: string) => tpl.replace(/\{(\w+)\}/g, (m, k) => SAMPLE[k] ?? m);

export default function MessagesPage() {
  const toast = useToast();
  const [s, setS] = useState<ScheduleSettings | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [wa, setWa] = useState<boolean | null>(null);
  const [focus, setFocus] = useState<MsgType>("confirmation");
  const refs = useRef<Partial<Record<MsgType, HTMLTextAreaElement | null>>>({});

  useEffect(() => {
    api<ScheduleSettings>("/settings").then(setS).catch((e) => setError(errMsg(e)));
    fetch("/api/whatsapp/connection-status", { headers: { Authorization: `Bearer ${localStorage.getItem("token")}` } })
      .then((r) => r.json()).then((d) => setWa(Boolean(d?.connected))).catch(() => setWa(false));
  }, []);

  if (error) return <EmptyState title="Erro ao carregar mensagens" description={error} />;
  if (!s) return <div className="h-64 animate-pulse rounded-2xl bg-slate-100" aria-busy="true" />;

  const tpl = (e: (typeof EVENTS)[number]) => s.messages?.[e.type] ?? e.def;
  const enabled = (e: (typeof EVENTS)[number]) => s.msg_enabled?.[e.type] ?? e.on;
  const setTpl = (t: MsgType, v: string) => setS({ ...s, messages: { ...s.messages, [t]: v } });
  const insert = (v: string) => {
    const el = refs.current[focus]; const cur = EVENTS.find((e) => e.type === focus)!;
    const text = s.messages?.[focus] ?? cur.def; const a = el?.selectionStart ?? text.length; const b = el?.selectionEnd ?? a;
    setTpl(focus, `${text.slice(0, a)}{${v}}${text.slice(b)}`);
    requestAnimationFrame(() => { el?.focus(); const pos = a + v.length + 2; el?.setSelectionRange(pos, pos); });
  };
  const save = async () => {
    setSaving(true);
    try {
      const messages = Object.fromEntries(EVENTS.map((e) => [e.type, tpl(e)]));
      const msg_enabled = Object.fromEntries(EVENTS.map((e) => [e.type, enabled(e)]));
      await api("/settings", { method: "PUT", body: { ...s, messages, msg_enabled } });
      toast.success("Mensagens salvas.");
    } catch (e) { toast.error(errMsg(e)); } finally { setSaving(false); }
  };

  return (
    <div className="space-y-5">
      <PageHead title="Mensagens" subtitle="Avisos automáticos para os tutores pelo WhatsApp" action={<Button iconLeft={<Save size={16} />} onClick={save} loading={saving}>Salvar mensagens</Button>} />

      <div className={`flex items-start gap-3 rounded-2xl border p-4 ${wa ? "border-emerald-200 bg-emerald-50" : "border-amber-200 bg-amber-50"}`} role="status">
        {wa ? <CheckCircle2 className="mt-0.5 shrink-0 text-emerald-600" size={20} /> : <WifiOff className="mt-0.5 shrink-0 text-amber-600" size={20} />}
        <div className="text-sm"><p className="font-bold text-slate-900">{wa === null ? "Verificando WhatsApp…" : wa ? "WhatsApp conectado" : "WhatsApp não conectado"}</p>
          <p className="text-slate-600">{wa ? "As mensagens são enviadas automaticamente." : "Sem conexão, os botões abrem o WhatsApp com a mensagem pronta para você enviar com um clique. Conecte o número no menu WhatsApp."}</p></div>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Lembrete (horas antes)" type="number" min={0} value={s.reminder_hours_before ?? 24} onChange={(e) => setS({ ...s, reminder_hours_before: Number(e.target.value) })} hint="0 desliga o lembrete automático" />
          <div><span className="mb-1.5 block text-[13px] font-medium text-slate-700">Variáveis (toque para inserir)</span>
            <div className="flex flex-wrap gap-1.5">{VARS.map((v) => <button key={v} type="button" onClick={() => insert(v)} className="rounded-full bg-blue-50 px-2.5 py-1 font-mono text-xs font-semibold text-blue-700 hover:bg-blue-100">{`{${v}}`}</button>)}</div></div>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        {EVENTS.map((e) => (
          <article key={e.type} className={`rounded-2xl border bg-white p-4 shadow-sm ${focus === e.type ? "border-blue-300 ring-1 ring-blue-100" : "border-slate-200"}`}>
            <div className="mb-3 flex items-start justify-between gap-3">
              <div><h3 className="font-bold text-slate-900">{e.title}</h3><p className="text-xs text-slate-500">{e.when}</p></div>
              <Switch checked={enabled(e)} onCheckedChange={(v) => setS({ ...s, msg_enabled: { ...s.msg_enabled, [e.type]: v } })} aria-label={`Ativar ${e.title}`} />
            </div>
            <Textarea aria-label={`Modelo de ${e.title}`} rows={4} value={tpl(e)} ref={(el: HTMLTextAreaElement | null) => { refs.current[e.type] = el; }} onFocus={() => setFocus(e.type)} onChange={(ev) => setTpl(e.type, ev.target.value)} disabled={!enabled(e)} />
            <div className="mt-2 flex justify-end"><button type="button" onClick={() => setTpl(e.type, e.def)} className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-blue-600"><RotateCcw size={12} /> Restaurar padrão</button></div>
            <div className="mt-2 flex items-start gap-2 rounded-xl bg-[#dcf8c6]/60 p-3"><MessageCircle size={14} className="mt-0.5 shrink-0 text-emerald-600" /><p className="whitespace-pre-wrap break-words text-sm text-slate-800">{preview(tpl(e))}</p></div>
          </article>
        ))}
      </div>
    </div>
  );
}
