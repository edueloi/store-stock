import { useState } from "react";
import { Bell, CalendarClock, ClipboardList, MessageCircle } from "lucide-react";
import { Button, ConfirmModal, useToast } from "../ui";
import { api, errMsg, quickActions, waLink, fmtShort, spDate, spTime } from "./api";
import type { ApptStatus, MsgType, PetAppointment } from "./types";

type Tone = "primary" | "success" | "danger" | "outline";

const NOTIFY: Partial<Record<ApptStatus, { type: MsgType; label: string }[]>> = {
  pending: [{ type: "confirmation", label: "Enviar confirmação" }],
  confirmed: [{ type: "confirmation", label: "Enviar confirmação" }, { type: "reminder", label: "Enviar lembrete" }],
  ready: [{ type: "ready", label: "Avisar que está pronto" }],
  done: [{ type: "thanks", label: "Agradecer" }],
};

/** Botões do fluxo de status, registro, avisos por WhatsApp e remarcar. */
export default function ApptActions({ appt, onChanged, onReschedule, onRecord, compact = false }: {
  appt: PetAppointment; onChanged: () => void; onReschedule: (a: PetAppointment) => void; onRecord?: (a: PetAppointment) => void; compact?: boolean;
}) {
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

  const actions = quickActions(appt.status);
  const open = appt.status === "pending" || appt.status === "confirmed";
  const size = compact ? "xs" : "sm";
  const canRecord = onRecord && ["checked_in", "in_progress", "ready", "done"].includes(appt.status);
  const notifs = (NOTIFY[appt.status] ?? []).filter((n) => !compact || n.type === "ready");
  const msg = `Olá, ${appt.patient?.tutor_name?.split(" ")[0] ?? ""}! Sobre o agendamento de ${appt.patient?.pet_name ?? "seu pet"} (${appt.service?.name ?? ""}) em ${fmtShort(spDate(appt.start_at))} às ${spTime(appt.start_at)}.`;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {actions.map((a) => (
          <Button key={a.key} size={size} variant={a.tone as Tone} loading={busy === a.status}
            onClick={() => (a.status === "cancelled" || a.status === "no_show" ? setConfirm(a.status) : setStatus(a.status))}>{a.label}</Button>
        ))}
        {canRecord && <Button size={size} variant="outline" iconLeft={<ClipboardList size={14} />} onClick={() => onRecord!(appt)}>Registro</Button>}
        {open && <Button size={size} variant="outline" iconLeft={<CalendarClock size={14} />} onClick={() => onReschedule(appt)}>Remarcar</Button>}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {notifs.map((n) => (
          <Button key={n.type} size={size} variant="outline" iconLeft={<Bell size={14} />} loading={busy === n.type} onClick={() => notify(n.type)}>{n.label}</Button>
        ))}
        {appt.patient?.tutor_phone && (
          <a href={waLink(appt.patient.tutor_phone, msg)} target="_blank" rel="noreferrer" aria-label="Chamar tutor no WhatsApp"
            className={`inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 font-semibold text-emerald-700 hover:bg-emerald-100 ${compact ? "h-7 px-2 text-xs" : "h-9 px-3 text-sm"}`}>
            <MessageCircle size={14} /> WhatsApp
          </a>
        )}
      </div>
      <ConfirmModal isOpen={confirm !== null} onClose={() => setConfirm(null)} loading={busy !== null}
        title={confirm === "no_show" ? "Registrar falta?" : "Cancelar agendamento?"}
        message={confirm === "no_show" ? "O tutor não compareceu. O horário permanece registrado como falta." : "O horário será liberado para novos agendamentos."}
        confirmLabel={confirm === "no_show" ? "Registrar falta" : "Cancelar agendamento"} cancelLabel="Voltar"
        onConfirm={() => confirm && setStatus(confirm)} />
    </div>
  );
}
