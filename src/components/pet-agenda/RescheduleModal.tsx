import { useState } from "react";
import { Modal, ModalFooter, Button, useToast } from "../ui";
import SlotPicker from "./SlotPicker";
import { api, errMsg, spDate } from "./api";
import type { PetAppointment } from "./types";

export default function RescheduleModal({ appt, onClose, onDone }: { appt: PetAppointment; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [date, setDate] = useState(spDate(appt.start_at));
  const [time, setTime] = useState("");
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      await api(`/appointments/${appt.id}`, { method: "PATCH", body: { date, time } });
      toast.success("Agendamento remarcado.");
      onDone();
    } catch (e) { toast.error(errMsg(e)); } finally { setSaving(false); }
  };

  return (
    <Modal isOpen onClose={onClose} size="md" mobileStyle="bottom-sheet" title="Remarcar agendamento"
      subtitle={`${appt.patient?.pet_name ?? "Pet"} · ${appt.service?.name ?? ""}`}
      footer={<ModalFooter><Button variant="outline" onClick={onClose}>Voltar</Button><Button onClick={save} loading={saving} disabled={!time}>Remarcar</Button></ModalFooter>}>
      <SlotPicker serviceId={appt.service_id} professionalId={appt.professional_id ?? null} date={date}
        onDate={(d) => { setDate(d); setTime(""); }} time={time} onPick={(s) => setTime(s.time)} />
    </Modal>
  );
}
