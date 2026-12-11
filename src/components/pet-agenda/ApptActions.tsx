import { useState } from "react";
import { Bell, CalendarClock, CheckCircle2, ClipboardList, Eye, MessageCircle, MoreHorizontal, UserX, XCircle } from "lucide-react";
import { Button, ConfirmModal, IconButton, useToast } from "../ui";
import { DropdownMenu, type DropdownMenuItem } from "../ui/Dropdown";
import { api, errMsg, waLink, spDate, spTime } from "./api";
import { ACTIVE_STATUSES, NEXT_STEP, fmtDayMonth } from "./shared";
import type { ApptStatus, MsgType, PetAppointment } from "./types";

/** Avisos ao tutor disponíveis em cada status. */
export const NOTIFY_OPTIONS: Partial<Record<ApptStatus, { type: MsgType; label: string }[]>> = {
  pending: [{ type: "confirmation", label: "Enviar confirmação" }],
  confirmed: [{ type: "confirmation", label: "Enviar confirmação" }, { type: "reminder", label: "Enviar lembrete" }],
  ready: [{ type: "ready", label: "Avisar que está pronto" }],
  done: [{ type: "thanks", label: "Enviar agradecimento" }],
};
export const canRecordStatus = (s: ApptStatus) => ["checked_in", "in_progress", "ready", "done"].includes(s);
export const canRescheduleStatus = (s: ApptStatus) => s === "pending" || s === "confirmed";
export const tutorWaMessage = (a: PetAppointment) =>
  `Olá, ${a.patient?.tutor_name?.split(" ")[0] ?? ""}! Sobre o agendamento de ${a.patient?.pet_name ?? "seu pet"} (${a.service?.name ?? ""}) em ${fmtDayMonth(spDate(a.start_at))} às ${spTime(a.start_at)}.`;

interface Handlers { onChanged: () => void; onReschedule?: (a: PetAppointment) => void; onRecord?: (a: PetAppointment) => void; onOpen?: (a: PetAppointment) => void }

/** Ações de um agendamento (mudar status, avisar o tutor) + confirmação de cancelar/faltou. Renderize `confirmNode` no JSX. */
export function useApptActions(appt: PetAppointment, { onChanged }: Pick<Handlers, "onChanged">) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ApptStatus | null>(null);

  const setStatus = async (status: ApptStatus) => {
    setBusy(status);
    try {
      await api(`/appointments/${appt.id}`, { method: "PATCH", body: { status } });
      toast.success("Status atualizado.");
      setConfirm(null);
      onChanged();
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(null); }
  };
  const notify = async (type: MsgType) => {
    setBusy(type);
    try {
      const r = await api<{ sent: boolean; via: "whatsapp" | "link"; whatsapp_link?: string }>(`/appointments/${appt.id}/notify`, { method: "POST", body: { type } });
      if (r.via === "link" && r.whatsapp_link) { window.open(r.whatsapp_link, "_blank", "noopener"); toast.success("Mensagem pronta no WhatsApp."); }
      else toast.success("Mensagem enviada ao tutor.");
      onChanged();
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(null); }
  };
  const openWhatsapp = () => { if (appt.patient?.tutor_phone) window.open(waLink(appt.patient.tutor_phone, tutorWaMessage(appt)), "_blank", "noopener"); };
  const askStatus = (s: ApptStatus) => (s === "cancelled" || s === "no_show" ? setConfirm(s) : void setStatus(s));

  const confirmNode = (
    <ConfirmModal isOpen={confirm !== null} onClose={() => setConfirm(null)} loading={busy !== null}
      title={confirm === "no_show" ? "Registrar falta?" : "Cancelar agendamento?"}
      message={confirm === "no_show" ? "O tutor não compareceu. O horário permanece registrado como falta." : "O horário será liberado para novos agendamentos."}
      confirmLabel={confirm === "no_show" ? "Registrar falta" : "Cancelar agendamento"} cancelLabel="Voltar"
      onConfirm={() => confirm && setStatus(confirm)} />
  );
  return { busy, setStatus, notify, openWhatsapp, askStatus, confirmNode };
}

/** Itens do menu "⋯" (sem o próximo passo, que é o botão primário). */
export function buildMenuItems(appt: PetAppointment, a: ReturnType<typeof useApptActions>, h: Handlers): DropdownMenuItem[] {
  const s = appt.status;
  const items: DropdownMenuItem[] = [
    { label: "Ver detalhes", icon: <Eye size={14} />, onClick: () => h.onOpen?.(appt), hidden: !h.onOpen },
    { label: "Remarcar", icon: <CalendarClock size={14} />, onClick: () => h.onReschedule?.(appt), hidden: !h.onReschedule || !canRescheduleStatus(s) },
    { label: "Registro do atendimento", icon: <ClipboardList size={14} />, onClick: () => h.onRecord?.(appt), hidden: !h.onRecord || !canRecordStatus(s) },
    ...(NOTIFY_OPTIONS[s] ?? []).map((n) => ({ label: n.label, icon: <Bell size={14} />, onClick: () => void a.notify(n.type) })),
    { label: "Falar no WhatsApp", icon: <MessageCircle size={14} />, onClick: a.openWhatsapp, hidden: !appt.patient?.tutor_phone },
    { type: "divider", hidden: !ACTIVE_STATUSES.includes(s) },
    { label: "Marcar falta", icon: <UserX size={14} />, variant: "danger", onClick: () => a.askStatus("no_show"), hidden: s !== "confirmed" },
    { label: "Cancelar agendamento", icon: <XCircle size={14} />, variant: "danger", onClick: () => a.askStatus("cancelled"), hidden: !ACTIVE_STATUSES.includes(s) },
  ];
  return items;
}

/** Ação rápida dos cartões: botão do próximo passo + menu "⋯". */
export function ApptQuickActions({ appt, onChanged, onReschedule, onRecord, onOpen, className, stretch = false }: { appt: PetAppointment; className?: string; /** O botão do próximo passo ocupa a largura toda no celular. */ stretch?: boolean } & Handlers) {
  const a = useApptActions(appt, { onChanged });
  const next = NEXT_STEP[appt.status];
  return (
    <div className={`flex items-center gap-1.5 ${stretch ? "w-full sm:w-auto" : ""} ${className ?? ""}`} onClick={(e) => e.stopPropagation()}>
      {next && (
        <Button size="sm" variant={next.to === "ready" || next.to === "done" ? "success" : "primary"} loading={a.busy === next.to} className={stretch ? "flex-1 sm:flex-none" : undefined}
          iconLeft={next.to === "done" ? <CheckCircle2 size={14} /> : undefined} onClick={() => a.askStatus(next.to)}>{next.short}</Button>
      )}
      <DropdownMenu placement="bottom-end" items={buildMenuItems(appt, a, { onChanged, onReschedule, onRecord, onOpen })}
        trigger={<IconButton aria-label="Mais ações" variant="outline" size="sm"><MoreHorizontal size={15} /></IconButton>} />
      {a.confirmNode}
    </div>
  );
}

/** Painel completo de ações (compatível com o uso antigo): próximo passo, registro, remarcar, avisos e WhatsApp. */
export default function ApptActions({ appt, onChanged, onReschedule, onRecord, compact = false }: {
  appt: PetAppointment; onChanged: () => void; onReschedule: (a: PetAppointment) => void; onRecord?: (a: PetAppointment) => void; compact?: boolean;
}) {
  const a = useApptActions(appt, { onChanged });
  const next = NEXT_STEP[appt.status];
  const size = compact ? "xs" : "sm";
  const notifs = (NOTIFY_OPTIONS[appt.status] ?? []).filter((n) => !compact || n.type === "ready");
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {next && <Button size={size} variant={next.to === "ready" || next.to === "done" ? "success" : "primary"} loading={a.busy === next.to} onClick={() => a.askStatus(next.to)}>{next.short}</Button>}
        {onRecord && canRecordStatus(appt.status) && <Button size={size} variant="outline" iconLeft={<ClipboardList size={14} />} onClick={() => onRecord(appt)}>Registro</Button>}
        {canRescheduleStatus(appt.status) && <Button size={size} variant="outline" iconLeft={<CalendarClock size={14} />} onClick={() => onReschedule(appt)}>Remarcar</Button>}
        {appt.status === "confirmed" && <Button size={size} variant="outline" onClick={() => a.askStatus("no_show")}>Faltou</Button>}
        {ACTIVE_STATUSES.includes(appt.status) && <Button size={size} variant="danger" onClick={() => a.askStatus("cancelled")}>Cancelar</Button>}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {notifs.map((n) => <Button key={n.type} size={size} variant="outline" iconLeft={<Bell size={14} />} loading={a.busy === n.type} onClick={() => void a.notify(n.type)}>{n.label}</Button>)}
        {appt.patient?.tutor_phone && <Button size={size} variant="outline" iconLeft={<MessageCircle size={14} />} onClick={a.openWhatsapp}>WhatsApp</Button>}
      </div>
      {a.confirmNode}
    </div>
  );
}
