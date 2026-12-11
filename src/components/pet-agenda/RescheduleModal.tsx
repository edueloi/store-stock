import { useState } from "react";
import { CalendarClock } from "lucide-react";
import { Alert, Button, Modal, ModalFooter, useToast } from "../ui";
import SlotPicker from "./SlotPicker";
import { api, errMsg, spDate, spTime } from "./api";
import { PetAvatar, fmtDayMid } from "./shared";
import type { PetAppointment } from "./types";

export default function RescheduleModal({ appt, onClose, onDone }: { appt: PetAppointment; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [date, setDate] = useState(spDate(appt.start_at));
  const [time, setTime] = useState("");
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!time) return;
    setSaving(true);
    try {
      await api(`/appointments/${appt.id}`, { method: "PATCH", body: { date, time } });
      toast.success("Agendamento remarcado.");
      onDone();
    } catch (e) { toast.error(errMsg(e)); } finally { setSaving(false); }
  };

  return (
    <Modal isOpen onClose={onClose} size="md" mobileStyle="fullscreen" title="Remarcar agendamento"
      subtitle={`${appt.patient?.pet_name ?? "Pet"} · ${appt.service?.name ?? ""}`}
      footer={<ModalFooter><Button variant="outline" onClick={onClose} disabled={saving}>Voltar</Button><Button onClick={save} loading={saving} disabled={!time} iconLeft={<CalendarClock size={14} />} title={time ? undefined : "Escolha um horário livre"}>Remarcar</Button></ModalFooter>}>
      <div className="space-y-4">
        <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
          <PetAvatar patient={appt.patient} size="sm" />
          <p className="min-w-0 flex-1 text-xs text-slate-600">Horário atual: <strong className="font-medium tabular-nums text-slate-900">{fmtDayMid(spDate(appt.start_at))}, {spTime(appt.start_at)}</strong></p>
        </div>
        <SlotPicker serviceId={appt.service_id} professionalId={appt.professional_id ?? null} date={date} onDate={(d) => { setDate(d); setTime(""); }} time={time} onPick={(s) => setTime(s.time)} />
        {time && <Alert variant="success">Novo horário: <strong className="font-medium">{fmtDayMid(date)} às {time}</strong>.</Alert>}
      </div>
    </Modal>
  );
}
