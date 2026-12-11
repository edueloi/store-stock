import { Clock, Scissors } from "lucide-react";
import { uiTheme } from "../ui";
import { cn } from "../../lib/utils";
import { spTime } from "./api";
import { ApptQuickActions } from "./ApptActions";
import { ACTIVE_STATUSES, PetAvatar, STATUS, StatusBadge, apptDuration, fmtDuration, fmtMoney, fmtTimeRange } from "./shared";
import type { PetAppointment } from "./types";

interface Props {
  appt: PetAppointment;
  onOpen: (a: PetAppointment) => void;
  onChanged: () => void;
  onReschedule: (a: PetAppointment) => void;
  onRecord: (a: PetAppointment) => void;
  /** Coluna de horário grande à esquerda (a partir de sm). Desligue quando o horário já está num trilho ao lado. */
  timeColumn?: boolean;
  showProfessional?: boolean;
  className?: string;
}

/**
 * Cartão de agendamento: faixa de cor do status, avatar do pet, serviço, horário e ação rápida
 * (próximo passo + menu "⋯"). Usado na Lista, no Dia (celular) e na Semana (celular).
 */
export default function ApptCard({ appt, onOpen, onChanged, onReschedule, onRecord, timeColumn = false, showProfessional = true, className }: Props) {
  const st = STATUS[appt.status];
  const p = appt.patient;
  const dur = apptDuration(appt);
  const actionable = ACTIVE_STATUSES.includes(appt.status);
  const muted = appt.status === "cancelled" || appt.status === "no_show";
  return (
    <article className={cn("overflow-hidden", uiTheme.surface, "transition-colors hover:border-slate-300", className)}>
      <div className="flex">
        <span aria-hidden="true" className={cn("w-1 shrink-0", st.bar)} />
        <div className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-center">
          <button type="button" onClick={() => onOpen(appt)} aria-label={`Abrir agendamento de ${p?.pet_name ?? "pet"}, ${spTime(appt.start_at)}`}
            className={cn("flex min-w-0 flex-1 items-start gap-3 p-3 text-left", uiTheme.focus, muted && "opacity-70")}>
            {timeColumn && (
              <div className="hidden w-14 shrink-0 text-center sm:block">
                <p className="text-sm font-semibold tabular-nums text-slate-900">{spTime(appt.start_at)}</p>
                <p className="text-[11px] text-slate-500">{fmtDuration(dur)}</p>
              </div>
            )}
            <PetAvatar patient={p} />
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <p className="min-w-0 truncate text-[13px] font-medium text-slate-900">{p?.pet_name ?? "Pet"}<span className="font-normal text-slate-500"> · {p?.tutor_name}</span></p>
                <StatusBadge status={appt.status} className="mt-px" />
              </div>
              <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-slate-600"><Scissors size={12} className="shrink-0 text-slate-400" /><span className="truncate">{appt.service?.name}{showProfessional && appt.professional ? ` · ${appt.professional.name}` : ""}</span></p>
              <p className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] tabular-nums text-slate-500">
                <span className={cn("inline-flex items-center gap-1", timeColumn && "sm:hidden")}><Clock size={12} />{fmtTimeRange(appt)}</span>
                <span>{fmtDuration(dur)}</span>
                <span className="font-medium text-slate-700">{fmtMoney(appt.price)}</span>
              </p>
            </div>
          </button>
          {actionable && (
            <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-3 py-1.5 sm:border-t-0 sm:bg-transparent sm:py-0 sm:pl-0 sm:pr-3">
              <ApptQuickActions appt={appt} onChanged={onChanged} onReschedule={onReschedule} onRecord={onRecord} onOpen={onOpen} stretch />
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
