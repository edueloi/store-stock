import { CalendarPlus, Lock } from "lucide-react";
import { Button, Modal } from "../ui";
import { fromMin } from "./api";
import { fmtDayMid } from "./shared";

/** Toque num horário vazio da agenda: agendar um atendimento ou ocupar o horário. */
export default function SlotActionModal({ date, minute, professionalName, onNew, onBlock, onClose }: {
  date: string; minute: number; professionalName?: string; onNew: () => void; onBlock: () => void; onClose: () => void;
}) {
  return (
    <Modal isOpen onClose={onClose} size="xs" title={`${fmtDayMid(date)} · ${fromMin(minute)}`} subtitle={professionalName ?? "Agenda da loja"}>
      <div className="space-y-2">
        <Button fullWidth size="lg" className="h-11 justify-start" iconLeft={<CalendarPlus size={16} />} onClick={onNew}>Novo agendamento neste horário</Button>
        <Button fullWidth size="lg" variant="outline" className="h-11 justify-start" iconLeft={<Lock size={16} />} onClick={onBlock}>Ocupar horário (almoço, folga…)</Button>
        <p className="pt-1 text-[11px] leading-relaxed text-slate-500">Ocupar o horário esconde o período dos horários da página pública até você liberar.</p>
      </div>
    </Modal>
  );
}
