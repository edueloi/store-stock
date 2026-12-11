import { addDays, dowShort, dowOf, spDate, spTime, STATUS, todayStr, SPECIES_EMOJI } from "./api";
import { Lock } from "lucide-react";
import type { PetAppointment, TimeOff } from "./types";

export default function WeekGrid({ start, appts, timeOffs, onOpen, onDay, onFree }: { start: string; appts: PetAppointment[]; timeOffs: TimeOff[]; onOpen: (a: PetAppointment) => void; onDay: (d: string) => void; onFree: (t: TimeOff) => void }) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const today = todayStr();
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-7">
      {days.map((d) => {
        const list = appts.filter((a) => spDate(a.start_at) === d && a.status !== "cancelled").sort((a, b) => +new Date(a.start_at) - +new Date(b.start_at));
        return (
          <section key={d} aria-label={d} className={`flex min-h-[120px] min-w-0 flex-col rounded-2xl border bg-white p-2 shadow-sm ${d === today ? "border-blue-400 ring-1 ring-blue-200" : "border-slate-200"}`}>
            <button type="button" onClick={() => onDay(d)} className="mb-2 flex items-center justify-between rounded-lg px-1.5 py-1 text-left hover:bg-slate-50">
              <span><span className="block text-[10px] font-bold uppercase text-slate-400">{dowShort(dowOf(d))}</span><span className={`text-lg font-extrabold leading-none ${d === today ? "text-blue-600" : "text-slate-800"}`}>{d.slice(8)}</span></span>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">{list.length}</span>
            </button>
            <div className="space-y-1.5">
              {timeOffs.filter((o) => spDate(o.start_at) <= d && spDate(o.end_at) >= d).map((o) => (
                <button key={o.id} type="button" onClick={() => onFree(o)} title="Clique para liberar" className="flex w-full items-center gap-1 rounded-lg border border-slate-300 px-2 py-1 text-left text-[11px] font-semibold text-slate-600 hover:bg-rose-50 hover:text-rose-700" style={{ backgroundImage: "repeating-linear-gradient(45deg,transparent 0 6px,rgba(100,116,139,.15) 6px 8px)" }}>
                  <Lock size={10} className="shrink-0" /><span className="truncate">{o.reason || "Ocupado"}</span>
                </button>
              ))}
              {list.length === 0 && timeOffs.length === 0 && <p className="px-1 text-xs text-slate-300">Livre</p>}
              {list.map((a) => (
                <button key={a.id} type="button" onClick={() => onOpen(a)} className={`w-full rounded-lg border-l-4 border px-2 py-1 text-left text-xs transition hover:shadow ${STATUS[a.status].card}`}>
                  <span className="block truncate font-bold">{spTime(a.start_at)} {a.patient ? SPECIES_EMOJI[a.patient.species] : ""} {a.patient?.pet_name}</span>
                  <span className="block truncate opacity-75">{a.service?.name}</span>
                </button>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
