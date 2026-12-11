import { useMemo } from "react";
import { Lock } from "lucide-react";
import { apptDuration, spDate, fromMin, spMinutes, spTime, STATUS, SPECIES_EMOJI } from "./api";
import type { PetAppointment, PetProfessional, TimeOff, TimeRange } from "./types";

const PX = 1.15; // pixels por minuto
const COL_MIN = 168;

interface Props {
  appts: PetAppointment[]; professionals: PetProfessional[]; hours: TimeRange[]; date: string; timeOffs: TimeOff[];
  onOpen: (a: PetAppointment) => void; onSlot: (minute: number, professionalId: number | null) => void; onFree: (t: TimeOff) => void;
}

/** Distribui agendamentos sobrepostos na mesma coluna em "raias". */
function layout(list: PetAppointment[]) {
  const sorted = [...list].sort((a, b) => +new Date(a.start_at) - +new Date(b.start_at));
  const lanesEnd: number[] = [];
  const out = sorted.map((a) => {
    const s = +new Date(a.start_at), e = +new Date(a.end_at);
    let lane = lanesEnd.findIndex((end) => end <= s);
    if (lane === -1) { lane = lanesEnd.length; lanesEnd.push(e); } else lanesEnd[lane] = e;
    return { a, lane };
  });
  return { items: out, lanes: Math.max(1, lanesEnd.length) };
}

export default function DayGrid({ appts, professionals, hours, date, timeOffs, onOpen, onSlot, onFree }: Props) {
  const visible = appts.filter((a) => a.status !== "cancelled");
  const cols = useMemo(() => {
    const base = professionals.filter((p) => p.is_active).map((p) => ({ id: p.id as number | null, name: p.name, color: p.color || "#3b82f6", sub: p.specialty || "" }));
    const orphan = visible.some((a) => !a.professional_id || !base.some((c) => c.id === a.professional_id));
    if (base.length === 0) return [{ id: null, name: "Loja", color: "#3b82f6", sub: "Agenda geral" }];
    return orphan ? [...base, { id: -1 as number | null, name: "Sem profissional", color: "#94a3b8", sub: "" }] : base;
  }, [professionals, visible]);

  const [startMin, endMin] = useMemo(() => {
    let s = hours.length ? Math.min(...hours.map((h) => Number(h.start.slice(0, 2)) * 60 + Number(h.start.slice(3)))) : 8 * 60;
    let e = hours.length ? Math.max(...hours.map((h) => Number(h.end.slice(0, 2)) * 60 + Number(h.end.slice(3)))) : 18 * 60;
    visible.forEach((a) => { s = Math.min(s, spMinutes(a.start_at)); e = Math.max(e, spMinutes(a.end_at) || 24 * 60); });
    s = Math.max(6 * 60, Math.floor(s / 60) * 60);
    e = Math.min(22 * 60, Math.max(Math.ceil(e / 60) * 60, s + 4 * 60));
    return [s, e];
  }, [hours, visible]);

  const height = (endMin - startMin) * PX;
  const marks: number[] = [];
  for (let m = startMin; m <= endMin; m += 60) marks.push(m);
  const closed = (m: number) => hours.length === 0 || !hours.some((h) => m >= Number(h.start.slice(0, 2)) * 60 + Number(h.start.slice(3)) && m < Number(h.end.slice(0, 2)) * 60 + Number(h.end.slice(3)));

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="max-h-[70vh] overflow-auto overscroll-x-contain">
        <div style={{ minWidth: 56 + cols.length * COL_MIN }}>
          <div className="sticky top-0 z-30 flex border-b border-slate-200 bg-white/95 backdrop-blur">
            <div className="sticky left-0 z-40 w-14 shrink-0 bg-white" />
            {cols.map((c) => (
              <div key={String(c.id)} className="flex-1 border-l border-slate-100 px-3 py-2.5" style={{ minWidth: COL_MIN }}>
                <div className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: c.color }} /><span className="truncate text-sm font-bold text-slate-800">{c.name}</span></div>
                {c.sub && <p className="truncate pl-4 text-[11px] text-slate-400">{c.sub}</p>}
              </div>
            ))}
          </div>
          <div className="relative flex" style={{ height }}>
            <div className="sticky left-0 z-20 w-14 shrink-0 border-r border-slate-100 bg-white">
              {marks.slice(0, -1).map((m) => (
                <div key={m} className="absolute left-0 w-14 pr-2 text-right text-[11px] font-medium text-slate-400" style={{ top: (m - startMin) * PX - 6 }}>{fromMin(m)}</div>
              ))}
            </div>
            <div className="relative flex flex-1">
              {marks.map((m) => <div key={m} className="pointer-events-none absolute inset-x-0 border-t border-slate-100" style={{ top: (m - startMin) * PX }} />)}
              {cols.map((c) => {
                const mine = visible.filter((a) => c.id === null ? true : c.id === -1 ? !professionals.some((p) => p.id === a.professional_id) : a.professional_id === c.id);
                const { items, lanes } = layout(mine);
                return (
                  <div key={String(c.id)} className="relative flex-1 cursor-cell border-l border-slate-100" style={{ minWidth: COL_MIN }}
                    onClick={(e) => {
                      if (e.target !== e.currentTarget && !(e.target as HTMLElement).dataset.bg) return;
                      const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
                      onSlot(startMin + Math.floor(y / PX / 30) * 30, c.id !== null && c.id > 0 ? c.id : null);
                    }}>
                    {marks.slice(0, -1).map((m) => closed(m) && <div key={m} data-bg="1" className="absolute inset-x-0 bg-slate-50/80" style={{ top: (m - startMin) * PX, height: 60 * PX, backgroundImage: "repeating-linear-gradient(135deg,transparent 0 6px,rgba(148,163,184,.10) 6px 7px)" }} />)}
                    {timeOffs.filter((o) => c.id === null || c.id === -1 ? !o.professional_id : !o.professional_id || o.professional_id === c.id).map((o) => {
                      const s = Math.max(startMin, spDate(o.start_at) < date ? 0 : spMinutes(o.start_at));
                      const e = Math.min(endMin, spDate(o.end_at) > date ? 24 * 60 : spMinutes(o.end_at));
                      if (e <= s) return null;
                      return (
                        <button key={o.id} type="button" onClick={() => onFree(o)} title="Clique para liberar" aria-label={`Liberar bloqueio${o.reason ? ": " + o.reason : ""}`}
                          className="group absolute inset-x-0 z-[5] flex items-start gap-1 overflow-hidden border-y border-slate-300 bg-slate-200/70 px-2 py-1 text-left text-[11px] font-semibold text-slate-600 hover:bg-rose-100 hover:text-rose-700"
                          style={{ top: (s - startMin) * PX, height: (e - s) * PX, backgroundImage: "repeating-linear-gradient(45deg,transparent 0 6px,rgba(100,116,139,.18) 6px 8px)" }}>
                          <Lock size={11} className="mt-0.5 shrink-0" /><span className="truncate">{o.reason || "Ocupado"}</span><span className="ml-auto hidden shrink-0 group-hover:inline">Liberar</span>
                        </button>
                      );
                    })}
                    {items.map(({ a, lane }) => {
                      const top = (spMinutes(a.start_at) - startMin) * PX;
                      const h = Math.max(apptDuration(a) * PX - 2, 38);
                      const st = STATUS[a.status];
                      return (
                        <button key={a.id} type="button" onClick={() => onOpen(a)}
                          className={`absolute overflow-hidden rounded-lg border-l-4 border px-2 py-1 text-left shadow-sm transition hover:z-10 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-blue-500 ${st.card}`}
                          style={{ top, height: h, left: `calc(${(lane / lanes) * 100}% + 2px)`, width: `calc(${100 / lanes}% - 4px)`, borderLeftColor: c.color }}>
                          <span className="flex items-center gap-1 text-[11px] font-bold leading-tight">{spTime(a.start_at)} <span className="truncate">{a.patient ? SPECIES_EMOJI[a.patient.species] : ""} {a.patient?.pet_name}</span></span>
                          {h > 44 && <span className="block truncate text-[11px] leading-tight opacity-80">{a.service?.name}</span>}
                          {h > 62 && <span className="block truncate text-[11px] leading-tight opacity-70">{a.patient?.tutor_name} · {apptDuration(a)} min</span>}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
