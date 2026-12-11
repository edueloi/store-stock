import { BellRing, CalendarClock, CalendarPlus, History, MessageCircle, Pencil, Trash2, User } from "lucide-react";
import { Badge, Button, ContentCard } from "../ui";
import { DropdownMenu } from "../ui/Dropdown";
import { cn } from "../../lib/utils";
import { fmtPhone, fmtShort, SIZE_LABEL, SPECIES_LABEL, waLink } from "./api";
import { relFuture, relPast } from "./CadastrosUi";
import { PetAvatar, PetFlags, type PetVisit } from "./PetsParts";
import type { PetPatient } from "./types";

export interface PetCardActions {
  onOpen: (p: PetPatient) => void;
  onSchedule: (p: PetPatient) => void;
  onEdit: (p: PetPatient) => void;
  onDelete: (p: PetPatient) => void;
}

/** Linha de "o que acontece com este pet" (próximo agendamento, retorno sugerido ou última visita). */
export function PetVisitLine({ visit, today }: { visit?: PetVisit; today: string }) {
  if (visit?.next) {
    return (
      <p className="flex min-w-0 items-center gap-1.5 text-[11px] font-medium text-blue-700">
        <CalendarClock size={12} className="shrink-0" />
        <span className="truncate">Agendado {relFuture(visit.next.date, today)} · {fmtShort(visit.next.date)} às {visit.next.time}</span>
      </p>
    );
  }
  if (visit?.suggested) {
    const overdue = visit.suggested < today;
    return (
      <p className={cn("flex min-w-0 items-center gap-1.5 text-[11px] font-medium", overdue ? "text-amber-700" : "text-slate-500")}>
        <BellRing size={12} className="shrink-0" />
        <span className="truncate">{overdue ? `Retorno sugerido venceu ${relPast(visit.suggested, today)}` : `Retorno sugerido ${relFuture(visit.suggested, today)}`}</span>
      </p>
    );
  }
  return null;
}

export function PetLastVisit({ visit, today }: { visit?: PetVisit; today: string }) {
  return (
    <p className="flex min-w-0 items-center gap-1.5 text-[11px] text-slate-500">
      <History size={12} className="shrink-0 text-slate-400" />
      <span className="truncate">{visit?.last ? `Última visita ${relPast(visit.last.date, today)}${visit.last.service ? ` · ${visit.last.service}` : ""}` : "Ainda sem atendimento concluído"}</span>
    </p>
  );
}

export function PetMenu({ pet, a }: { pet: PetPatient; a: PetCardActions }) {
  return (
    <DropdownMenu
      items={[
        { label: "Editar cadastro", icon: <Pencil size={14} />, onClick: () => a.onEdit(pet) },
        { type: "divider" },
        { label: "Excluir ficha", icon: <Trash2 size={14} />, variant: "danger", onClick: () => a.onDelete(pet) },
      ]}
    />
  );
}

export function PetWhatsAppButton({ pet, compact }: { pet: PetPatient; compact?: boolean }) {
  return (
    <Button size="xs" variant="success" iconLeft={<MessageCircle size={14} />} aria-label={`Chamar ${pet.tutor_name} no WhatsApp`} title={`WhatsApp de ${pet.tutor_name}`}
      className={compact ? "h-9 w-9 min-w-0 px-0 sm:h-7 sm:w-7" : "h-9 sm:h-7"}
      onClick={(e) => { e.stopPropagation(); window.open(waLink(pet.tutor_phone), "_blank", "noopener"); }}>
      {compact ? null : "WhatsApp"}
    </Button>
  );
}

export default function PetCard({ pet, visit, today, a }: { pet: PetPatient; visit?: PetVisit; today: string; a: PetCardActions }) {
  const overdue = !visit?.next && !!visit?.suggested && visit.suggested < today;
  return (
    <ContentCard padding="none" className={cn("group flex min-w-0 flex-col overflow-hidden transition-colors hover:border-blue-200", overdue && "border-amber-200")}>
      <div className="flex items-start gap-1 p-3 pb-0">
        <button type="button" onClick={() => a.onOpen(pet)} aria-label={`Abrir ficha de ${pet.pet_name}`}
          className="flex min-w-0 flex-1 items-start gap-3 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300/60">
          <PetAvatar pet={pet} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-semibold text-slate-900 group-hover:text-blue-700">{pet.pet_name}</span>
            <span className="block truncate text-[11px] text-slate-500">{pet.breed || SPECIES_LABEL[pet.species]}{pet.weight_kg ? ` · ${String(pet.weight_kg).replace(".", ",")} kg` : ""}</span>
          </span>
        </button>
        <PetMenu pet={pet} a={a} />
      </div>

      <div className="flex flex-wrap items-center gap-1 px-3 pt-2">
        <Badge>{SIZE_LABEL[pet.size]}</Badge>
        <PetFlags pet={pet} />
      </div>

      <div className="mt-3 space-y-1.5 border-t border-slate-100 px-3 py-2.5">
        <p className="flex min-w-0 items-center gap-1.5 text-[11px] text-slate-600">
          <User size={12} className="shrink-0 text-slate-400" />
          <span className="truncate font-medium text-slate-800">{pet.tutor_name}</span>
          <span className="shrink-0 text-slate-400">·</span>
          <span className="shrink-0 tabular-nums">{fmtPhone(pet.tutor_phone)}</span>
        </p>
        <PetLastVisit visit={visit} today={today} />
        <PetVisitLine visit={visit} today={today} />
      </div>

      <div className="mt-auto flex items-center gap-2 border-t border-slate-100 bg-slate-50/50 p-2.5">
        <Button size="xs" className="h-9 flex-1 sm:h-7" iconLeft={<CalendarPlus size={14} />} onClick={() => a.onSchedule(pet)}>Agendar</Button>
        <Button size="xs" variant="outline" className="h-9 flex-1 sm:h-7" onClick={() => a.onOpen(pet)}>Ver ficha</Button>
        <PetWhatsAppButton pet={pet} compact />
      </div>
    </ContentCard>
  );
}
