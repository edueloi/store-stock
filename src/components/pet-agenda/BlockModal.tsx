import { useState } from "react";
import { Button, Input, Modal, ModalFooter, Select, useToast } from "../ui";
import { api, errMsg, fromMin, spLocalToIso, toMin } from "./api";
import type { PetProfessional } from "./types";

const REASONS = ["Almoço", "Curso", "Folga", "Manutenção", "Compromisso"];

/** Ocupar horário: cria PetTimeOff (loja toda ou um profissional). */
export default function BlockModal({ date, minute, professionalId, pros, onClose, onSaved }: {
  date: string; minute: number; professionalId: number | null; pros: PetProfessional[]; onClose: () => void; onSaved: () => void;
}) {
  const toast = useToast();
  const [prof, setProf] = useState(professionalId ? String(professionalId) : "");
  const [start, setStart] = useState(fromMin(minute));
  const [dur, setDur] = useState("60");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const endMin = Math.min(toMin(start) + Number(dur), 24 * 60 - 1);

  const save = async () => {
    setSaving(true);
    try {
      await api("/time-off", { method: "POST", body: { professional_id: prof ? Number(prof) : null, start_at: spLocalToIso(`${date}T${start}`), end_at: spLocalToIso(`${date}T${fromMin(endMin)}`), reason: reason || null } });
      toast.success("Horário ocupado."); onSaved();
    } catch (e) { toast.error(errMsg(e)); } finally { setSaving(false); }
  };

  return (
    <Modal isOpen onClose={onClose} size="sm" mobileStyle="bottom-sheet" title="Ocupar horário" subtitle="O período some dos horários disponíveis para agendamento"
      footer={<ModalFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button onClick={save} loading={saving}>Ocupar</Button></ModalFooter>}>
      <div className="space-y-4">
        <Select label="Quem" value={prof} onChange={(e) => setProf(e.target.value)} options={[{ value: "", label: "Loja toda" }, ...pros.map((p) => ({ value: p.id, label: p.name }))]} />
        <div className="grid grid-cols-2 gap-3">
          <Input label="Início" type="time" value={start} onChange={(e) => setStart(e.target.value)} />
          <Select label="Duração" value={dur} onChange={(e) => setDur(e.target.value)} options={[30, 60, 90, 120, 180, 240].map((n) => ({ value: n, label: n >= 60 ? `${n / 60 % 1 ? (n / 60).toFixed(1).replace(".", ",") : n / 60} h` : `${n} min` }))} />
        </div>
        <p className="text-xs text-slate-500">Das {start} às {fromMin(endMin)}</p>
        <div>
          <Input label="Motivo" placeholder="Opcional" value={reason} onChange={(e) => setReason(e.target.value)} />
          <div className="mt-2 flex flex-wrap gap-1.5">{REASONS.map((r) => <button key={r} type="button" onClick={() => setReason(r)} className="rounded-full border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:border-blue-300">{r}</button>)}</div>
        </div>
      </div>
    </Modal>
  );
}
