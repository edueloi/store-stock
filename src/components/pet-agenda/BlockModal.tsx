import { useState } from "react";
import { Lock } from "lucide-react";
import { Alert, Button, Input, Modal, ModalFooter, Select, useToast } from "../ui";
import { api, errMsg, fromMin, spLocalToIso, toMin } from "./api";
import { fmtDayMid, fmtDuration } from "./shared";
import type { PetProfessional } from "./types";

const REASONS = ["Almoço", "Curso", "Folga", "Manutenção", "Compromisso"];
const DURATIONS = [30, 60, 90, 120, 180, 240];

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
  const startOk = /^\d{2}:\d{2}$/.test(start);
  const endMin = Math.min((startOk ? toMin(start) : minute) + Number(dur), 24 * 60 - 1);

  const save = async () => {
    if (!startOk) { toast.error("Informe o horário de início."); return; }
    setSaving(true);
    try {
      await api("/time-off", { method: "POST", body: { professional_id: prof ? Number(prof) : null, start_at: spLocalToIso(`${date}T${start}`), end_at: spLocalToIso(`${date}T${fromMin(endMin)}`), reason: reason || null } });
      toast.success("Horário ocupado."); onSaved();
    } catch (e) { toast.error(errMsg(e)); } finally { setSaving(false); }
  };

  return (
    <Modal isOpen onClose={onClose} size="sm" title="Ocupar horário" subtitle={`${fmtDayMid(date)} · o período some dos horários disponíveis`}
      footer={<ModalFooter><Button variant="outline" onClick={onClose} disabled={saving}>Cancelar</Button><Button onClick={save} loading={saving} iconLeft={<Lock size={14} />}>Ocupar horário</Button></ModalFooter>}>
      <div className="space-y-4">
        <Select label="Quem fica ocupado" value={prof} onChange={(e) => setProf(e.target.value)} options={[{ value: "", label: "Loja toda" }, ...pros.map((p) => ({ value: p.id, label: p.name }))]} />
        <div className="grid grid-cols-2 gap-3">
          <Input label="Início" type="time" value={start} onChange={(e) => setStart(e.target.value)} />
          <Select label="Duração" value={dur} onChange={(e) => setDur(e.target.value)} options={DURATIONS.map((n) => ({ value: n, label: fmtDuration(n) }))} />
        </div>
        <Alert variant="info">Ocupado das <strong className="font-medium tabular-nums">{startOk ? start : "--:--"}</strong> às <strong className="font-medium tabular-nums">{fromMin(endMin)}</strong>.</Alert>
        <div className="space-y-2">
          <Input label="Motivo" placeholder="Opcional" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={60} />
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Motivos comuns">
            {REASONS.map((r) => <Button key={r} size="sm" variant={reason === r ? "primary" : "outline"} aria-pressed={reason === r} onClick={() => setReason(reason === r ? "" : r)}>{r}</Button>)}
          </div>
        </div>
      </div>
    </Modal>
  );
}
