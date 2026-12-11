import { useEffect, useMemo, useState } from "react";
import { CalendarDays, Lock } from "lucide-react";
import { Button, EmptyState, uiTheme } from "../ui";
import { cn } from "../../lib/utils";
import { addDays, spDate, spTime, SPECIES_EMOJI, todayStr } from "./api";
import ApptCard from "./ApptCard";
import { STATUS, fmtDayLong, fmtRelDay, fmtWeekdayShort, plural } from "./shared";
import type { PetAppointment, TimeOff } from "./types";

const HATCH_OFF = "repeating-linear-gradient(45deg, transparent 0 6px, rgba(100,116,139,.2) 6px 8px)";

interface Props {
  start: string; appts: PetAppointment[]; timeOffs: TimeOff[];
  onOpen: (a: PetAppointment) => void; onDay: (d: string) => void; onFree: (t: TimeOff) => void;
  onChanged?: () => void; onReschedule?: (a: PetAppointment) => void; onRecord?: (a: PetAppointment) => void; onNew?: () => void;
}

const byStart = (a: PetAppointment, b: PetAppointment) => +new Date(a.start_at) - +new Date(b.start_at);

function OffPill({ o, onFree }: { o: TimeOff; onFree: (t: TimeOff) => void }) {
  return (
    <button type="button" onClick={() => onFree(o)} title="Clique para liberar o horário" aria-label={`Liberar bloqueio${o.reason ? ": " + o.reason : ""}`}
      className={cn("flex w-full items-center gap-1.5 rounded-md border border-slate-300 bg-slate-100 px-2 py-1.5 text-left text-[11px] font-medium text-slate-600 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700", uiTheme.focus)} style={{ backgroundImage: HATCH_OFF }}>
      <Lock size={11} className="shrink-0" /><span className="min-w-0 flex-1 truncate">{o.reason || "Ocupado"}</span><span className="shrink-0 tabular-nums">{spTime(o.start_at)}–{spTime(o.end_at)}</span>
    </button>
  );
}

/** Semana: 7 colunas em telas largas; "faixa de dias + lista do dia" no celular/tablet. */
export default function WeekGrid({ start, appts, timeOffs, onOpen, onDay, onFree, onChanged = () => {}, onReschedule = () => {}, onRecord = () => {}, onNew }: Props) {
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(start, i)), [start]);
  const today = todayStr();
  const byDay = useMemo(() => {
    const m: Record<string, PetAppointment[]> = {};
    days.forEach((d) => { m[d] = appts.filter((a) => spDate(a.start_at) === d && a.status !== "cancelled").sort(byStart); });
    return m;
  }, [appts, days]);
  const offsOf = (d: string) => timeOffs.filter((o) => spDate(o.start_at) <= d && spDate(o.end_at) >= d);

  const [sel, setSel] = useState(() => (days.includes(today) ? today : days[0]));
  useEffect(() => { setSel(days.includes(today) ? today : days[0]); }, [start]); // eslint-disable-line react-hooks/exhaustive-deps

  const list = byDay[sel] ?? [];
  const selOffs = offsOf(sel);

  return (
    <>
      {/* Telas largas: 7 colunas */}
      <div className="hidden grid-cols-7 gap-2 xl:grid">
        {days.map((d) => {
          const l = byDay[d];
          const isToday = d === today;
          return (
            <section key={d} aria-label={fmtDayLong(d)} className={cn("flex min-h-[220px] min-w-0 flex-col overflow-hidden", uiTheme.surface, isToday && "border-blue-300 ring-1 ring-blue-100")}>
              <button type="button" onClick={() => onDay(d)} title="Abrir este dia" className={cn("flex items-center justify-between gap-2 border-b border-slate-100 px-3 py-2 text-left hover:bg-slate-50", uiTheme.focus, isToday && "bg-blue-50/60")}>
                <span><span className="block text-[11px] font-medium text-slate-500">{fmtWeekdayShort(d)}</span><span className={cn("text-lg font-medium leading-none tabular-nums", isToday ? "text-blue-600" : "text-slate-900")}>{d.slice(8)}</span></span>
                <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums", l.length ? "bg-slate-100 text-slate-700" : "text-slate-400")}>{l.length}</span>
              </button>
              <div className="flex-1 space-y-1.5 p-2">
                {offsOf(d).map((o) => <OffPill key={o.id} o={o} onFree={onFree} />)}
                {l.length === 0 && offsOf(d).length === 0 && <p className="px-1 pt-1 text-xs text-slate-400">Livre</p>}
                {l.map((a) => {
                  const st = STATUS[a.status];
                  return (
                    <button key={a.id} type="button" onClick={() => onOpen(a)} className={cn("relative block w-full overflow-hidden rounded-md border py-1.5 pl-3 pr-2 text-left transition hover:shadow-sm", st.card, uiTheme.focus)}>
                      <span aria-hidden="true" className={cn("absolute inset-y-0 left-0 w-1", st.bar)} />
                      <span className="flex items-center gap-1 text-xs font-semibold"><span className="tabular-nums">{spTime(a.start_at)}</span><span className="truncate">{a.patient ? SPECIES_EMOJI[a.patient.species] : ""} {a.patient?.pet_name}</span></span>
                      <span className="block truncate text-[11px] opacity-80">{a.service?.name}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      {/* Celular / tablet: faixa de dias + lista */}
      <div className="space-y-3 xl:hidden">
        <div role="group" aria-label="Dias da semana" className="grid grid-cols-7 gap-1.5">
          {days.map((d) => {
            const n = byDay[d].length, active = d === sel, isToday = d === today;
            return (
              <button key={d} type="button" aria-pressed={active} aria-label={`${fmtDayLong(d)}, ${plural(n, "atendimento", "atendimentos")}`} onClick={() => setSel(d)}
                className={cn("flex min-w-0 flex-col items-center gap-0.5 rounded-lg border py-2 transition-colors", uiTheme.focus,
                  active ? "border-blue-600 bg-blue-600 text-white" : isToday ? "border-blue-300 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-700 hover:border-blue-300")}>
                <span className={cn("text-[11px] font-medium", active ? "text-blue-100" : "text-slate-500")}>{fmtWeekdayShort(d)}</span>
                <span className="text-base font-medium leading-none tabular-nums">{d.slice(8)}</span>
                <span className={cn("mt-0.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[11px] font-medium leading-none tabular-nums", n === 0 ? (active ? "text-blue-200" : "text-slate-300") : active ? "bg-white text-blue-700" : "bg-blue-100 text-blue-700")}>{n === 0 ? "–" : n}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-[13px] font-medium text-slate-900">{fmtRelDay(sel) ? `${fmtRelDay(sel)} · ` : ""}{fmtDayLong(sel)}</p>
            <p className="text-[11px] text-slate-500">{list.length === 0 ? "Nenhum atendimento" : plural(list.length, "atendimento", "atendimentos")}</p>
          </div>
          <Button size="sm" variant="outline" iconLeft={<CalendarDays size={14} />} onClick={() => onDay(sel)}>Ver o dia</Button>
        </div>

        {selOffs.length > 0 && <div className="space-y-1.5">{selOffs.map((o) => <OffPill key={o.id} o={o} onFree={onFree} />)}</div>}
        {list.length === 0 ? (
          <EmptyState icon={CalendarDays} title="Dia livre" description="Nenhum atendimento neste dia." action={onNew ? <Button size="sm" onClick={onNew}>Novo agendamento</Button> : undefined} />
        ) : (
          <div className="space-y-2">
            {list.map((a) => (
              <div key={a.id} className="grid grid-cols-[2.75rem_minmax(0,1fr)] gap-2">
                <p className="pt-3 text-right text-[11px] font-medium tabular-nums text-slate-500">{spTime(a.start_at)}</p>
                <ApptCard appt={a} onOpen={onOpen} onChanged={onChanged} onReschedule={onReschedule} onRecord={onRecord} />
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
