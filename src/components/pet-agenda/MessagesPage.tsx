// Mensagens de WhatsApp: status da conexão, aviso mestre e um cartão por evento (confirmação, lembrete, pronto, etc.).
import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { BellRing, CalendarClock, CheckCircle2, Heart, MessageCircle, Sparkles, Wifi, WifiOff, XCircle, type LucideIcon } from "lucide-react";
import { Alert, Badge, Button, ContentCard, Divider, SectionTitle } from "../ui";
import { addDays, fmtDateBR, todayStr } from "./api";
import { ConfigLoadError, ConfigSaveBar, ConfigSkeleton, SettingRow, TouchSwitch, useSettingsForm, useTenantInfo } from "./ConfigShared";
import MessagesTemplateCard, { VAR_INFO } from "./MessagesTemplateCard";
import type { MsgType } from "./types";

const KEYS = ["messages", "msg_enabled", "reminder_hours_before", "notify_whatsapp"] as const;

const EVENTS: { type: MsgType; title: string; when: string; icon: LucideIcon; def: string; defOn: boolean }[] = [
  { type: "confirmation", title: "Confirmação", when: "Quando o agendamento é confirmado", icon: CheckCircle2, defOn: true,
    def: "Oi {tutor}! 🐶 Agendamento confirmado na {loja}: {pet} - {servico} em {data} às {hora}{profissional}. Para consultar ou cancelar: {link}. Até lá! 🐾" },
  { type: "reminder", title: "Lembrete", when: "Antes do horário marcado", icon: BellRing, defOn: true,
    def: "Oi {tutor}! 🐾 Lembrete: {pet} tem {servico} em {data} às {hora}, na {loja}. Se precisar remarcar ou cancelar: {link}" },
  { type: "ready", title: "Pet pronto para buscar", when: "Quando o atendimento fica Pronto", icon: Sparkles, defOn: true,
    def: "Oi {tutor}! 🐾 O(a) {pet} já está prontinho(a) e cheirosinho(a)! Pode vir buscar. {loja}" },
  { type: "cancelled", title: "Cancelamento", when: "Quando o agendamento é cancelado", icon: XCircle, defOn: true,
    def: "Oi {tutor}. O agendamento de {pet} ({servico}) em {data} às {hora} na {loja} foi cancelado. Quando quiser, agende um novo horário: {link}" },
  { type: "rescheduled", title: "Remarcação", when: "Quando o horário é alterado", icon: CalendarClock, defOn: true,
    def: "Oi {tutor}! Seu agendamento foi remarcado: {pet} - {servico} agora em {data} às {hora}{profissional}. {loja} 🐱" },
  { type: "thanks", title: "Agradecimento", when: "Depois que o pet é retirado", icon: Heart, defOn: false,
    def: "Obrigado pela visita, {tutor}! 🐶 Foi um prazer cuidar do(a) {pet}. Esperamos vocês de novo em breve! {loja}" },
];
const FALLBACK_VARS = Object.keys(VAR_INFO);

export default function MessagesPage() {
  const navigate = useNavigate();
  const f = useSettingsForm(KEYS);
  const tenant = useTenantInfo();
  const s = f.s;

  const sample = useMemo<Record<string, string>>(() => ({
    tutor: "Maria", pet: "Thor", servico: "Banho e tosa", data: fmtDateBR(addDays(todayStr(), 1)), hora: "14:30", profissional: " com Ana",
    loja: tenant.name || "Sua loja", endereco: "Rua das Flores, 123 - Centro", link: `${window.location.origin}/agendar/consulta/AbC123xYz9`,
  }), [tenant.name]);

  if (f.error) return <ConfigLoadError title="Não foi possível carregar as mensagens" message={f.error} onRetry={f.retry} />;
  if (!s) return <ConfigSkeleton cards={4} />;

  const connected = s.whatsapp_connected === true;
  const variables = s.message_variables?.length ? s.message_variables : FALLBACK_VARS;
  const text = (e: (typeof EVENTS)[number]) => s.messages?.[e.type] ?? s.default_messages?.[e.type] ?? e.def;
  const defText = (e: (typeof EVENTS)[number]) => s.default_messages?.[e.type] ?? e.def;
  const enabled = (e: (typeof EVENTS)[number]) => s.msg_enabled?.[e.type] ?? e.defOn;
  const blocked = EVENTS.some((e) => text(e).trim() === "") ? "Preencha todas as mensagens (ou restaure o modelo padrão) para poder salvar." : undefined;

  return (
    <div className="space-y-4">
      <SectionTitle icon={MessageCircle} title="Mensagens de WhatsApp" description="Os avisos que o tutor recebe a cada etapa do atendimento. Edite o texto, veja a prévia e ligue só o que quiser enviar." />

      <ContentCard padding="none" aria-label="Conexão com o WhatsApp">
        <div className="flex flex-col gap-3 p-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${connected ? "border-emerald-100 bg-emerald-50 text-emerald-600" : "border-amber-100 bg-amber-50 text-amber-600"}`}>
              {connected ? <Wifi size={17} /> : <WifiOff size={17} />}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[13px] font-medium text-slate-900">{connected ? "WhatsApp conectado" : "WhatsApp ainda não conectado"}</p>
                <Badge color={connected ? "success" : "warning"} dot>{connected ? "Envio automático" : "Envio com um toque"}</Badge>
              </div>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                {connected ? "As mensagens saem sozinhas, pelo número da loja, no momento certo."
                  : "Sem conexão o sistema não envia sozinho. Em cada agendamento aparece o botão para avisar pelo WhatsApp: ele abre a conversa já com a mensagem pronta e você só toca em enviar."}
              </p>
            </div>
          </div>
          {!connected && <Button variant="outline" className="shrink-0 max-sm:h-11 max-sm:w-full" onClick={() => navigate("/admin/whatsapp")}>Conectar WhatsApp</Button>}
        </div>
        <Divider />
        <div className="p-3">
          <SettingRow inline title="Enviar avisos automaticamente"
            hint={connected ? "Desligue para pausar todos os avisos automáticos de uma vez. O botão manual na agenda continua funcionando."
              : "Vale quando o WhatsApp estiver conectado. Enquanto isso, o envio é pelo botão manual na agenda."}>
            <TouchSwitch checked={s.notify_whatsapp} aria-label="Enviar avisos automaticamente" onCheckedChange={(v) => f.patch({ notify_whatsapp: v })} />
          </SettingRow>
        </div>
      </ContentCard>

      {!s.notify_whatsapp && <Alert variant="warning" title="Avisos automáticos desligados">Nenhuma mensagem sai sozinha enquanto esta chave estiver desligada, mesmo com os avisos abaixo marcados como ligados.</Alert>}

      <div className="grid gap-4 xl:grid-cols-2">
        {EVENTS.map((e) => (
          <MessagesTemplateCard key={e.type} type={e.type} title={e.title} when={e.when} icon={e.icon}
            value={text(e)} defaultValue={defText(e)} enabled={enabled(e)} variables={variables} sample={sample}
            reminderHours={e.type === "reminder" ? s.reminder_hours_before ?? 24 : undefined}
            onReminderHours={e.type === "reminder" ? (h) => f.patch({ reminder_hours_before: h }) : undefined}
            onChange={(v) => f.patch({ messages: { ...s.messages, [e.type]: v } })}
            onToggle={(on) => f.patch({ msg_enabled: { ...s.msg_enabled, [e.type]: on } })} />
        ))}
      </div>

      <ConfigSaveBar dirty={f.dirty} saving={f.saving} blockedReason={blocked} onDiscard={f.discard} onSave={() => void f.save("Mensagens salvas.")} />
    </div>
  );
}
