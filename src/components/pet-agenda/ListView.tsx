import { fmtLong, spDate, spTime, apptDuration, money, STATUS, SPECIES_EMOJI, todayStr } from "./api";
import ApptActions from "./ApptActions";
import type { PetAppointment } from "./types";

export default function ListView({ appts, onOpen, onChanged, onReschedule, onRecord }: {
  appts: PetAppointment[]; onOpen: (a: PetAppointment) => void; onChanged: () => void; onReschedule: (a: PetAppointment) => void; onRecord: (a: PetAppointment) => void;
}) {
  const groups = new Map<string, PetAppointment[]>();
  [...appts].sort((a, b) => +new Date(a.start_at) - +new Date(b.start_at)).forEach((a) => {
    const k = spDate(a.start_at); groups.set(k, [...(groups.get(k) || []), a]);
  });
  const today = todayStr();
  return (
    <div className="space-y-5">
      {[...groups.entries()].map(([day, list]) => (
        <section key={day} aria-label={fmtLong(day)}>
          <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-slate-700">
            {day === today && <span className="rounded-full bg-blue-600 px-2 py-0.5 text-[10px] uppercase text-white">Hoje</span>}
            <span className="capitalize">{fmtLong(day)}</span><span className="text-xs font-medium text-slate-400">{list.length} atendimento{list.length > 1 ? "s" : ""}</span>
          </h3>
          <div className="space-y-2">
            {list.map((a) => {
              const st = STATUS[a.status];
              return (
                <article key={a.id} className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:flex-row sm:items-center">
                  <button type="button" onClick={() => onOpen(a)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                    <div className="w-14 shrink-0 text-center"><p className="text-base font-extrabold text-slate-900">{spTime(a.start_at)}</p><p className="text-[11px] text-slate-400">{apptDuration(a)} min</p></div>
                    <span className={`h-10 w-1 shrink-0 rounded-full ${st.dot}`} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-bold text-slate-900">{a.patient ? SPECIES_EMOJI[a.patient.species] : "🐾"} {a.patient?.pet_name} <span className="font-normal text-slate-500">· {a.patient?.tutor_name}</span></p>
                      <p className="truncate text-sm text-slate-500">{a.service?.name}{a.professional ? ` · ${a.professional.name}` : ""} · {money(a.price)}</p>
                    </div>
                    <span className={`hidden shrink-0 rounded-full px-2.5 py-1 text-xs font-bold sm:inline-flex ${st.chip}`}>{st.label}</span>
                  </button>
                  <div className="flex items-center justify-between gap-2 sm:justify-end">
                    <span className={`rounded-full px-2.5 py-1 text-xs font-bold sm:hidden ${st.chip}`}>{st.label}</span>
                    <ApptActions appt={a} compact onChanged={onChanged} onReschedule={onReschedule} onRecord={onRecord} />
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
