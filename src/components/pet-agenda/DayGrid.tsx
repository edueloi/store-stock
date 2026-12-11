import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CalendarOff, Lock, Plus } from "lucide-react";
import { Button, EmptyState, uiTheme } from "../ui";
import { cn } from "../../lib/utils";
import { spMinutes, spTime, SPECIES_EMOJI, todayStr } from "./api";
import { STATUS, apptDuration, fmtDuration, plural, useMediaQuery, useNow } from "./shared";
import DayAgenda from "./DayAgenda";
import { apptsOfColumn, buildColumns, complement, fmtHM, hoursToRanges, offSpan, offsOfColumn, type DayColumn, type DayProps } from "./dayUtils";

const PX = 1.4; // pixels por minuto
const TOP = 14; // folga acima do primeiro horário (para o rótulo não ser cortado)
const COL_MIN = 200;
const RAIL = 56;
const HATCH = "repeating-linear-gradient(135deg, transparent 0 6px, rgba(148,163,184,.16) 6px 7px)";
const HATCH_OFF = "repeating-linear-gradient(45deg, transparent 0 6px, rgba(100,116,139,.2) 6px 8px)";

/** Distribui agendamentos sobrepostos na mesma coluna em "raias". */
function layout<T extends { start_at: string; end_at: string }>(list: T[]) {
  const sorted = [...list].sort((a, b) => +new Date(a.start_at) - +new Date(b.start_at));
  const lanesEnd: number[] = [];
  const items = sorted.map((a) => {
    const s = +new Date(a.start_at), e = +new Date(a.end_at);
    let lane = lanesEnd.findIndex((end) => end <= s);
    if (lane === -1) { lane = lanesEnd.length; lanesEnd.push(e); } else lanesEnd[lane] = e;
    return { a, lane };
  });
  return { items, lanes: Math.max(1, lanesEnd.length) };
}

function ColumnHeader({ c, count }: { c: DayColumn; count: number }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5 border-l border-slate-100 px-3 py-2.5" style={{ minWidth: COL_MIN, flex: "1 1 0" }}>
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-white" style={{ background: c.color }} aria-hidden="true">{c.name.trim().charAt(0).toUpperCase()}</span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-medium text-slate-900">{c.name}</p>
        <p className="truncate text-[11px] text-slate-500">{c.sub ? `${c.sub} · ` : ""}{count === 0 ? "livre" : plural(count, "atendimento", "atendimentos")}</p>
      </div>
    </div>
  );
}

/** Linha do tempo por profissional (a partir de md). */
function DayTimeline({ appts, professionals, hours, date, timeOffs, loading, onOpen, onSlot, onFree }: DayProps) {
  const visible = useMemo(() => appts.filter((a) => a.status !== "cancelled"), [appts]);
  const cols = useMemo(() => buildColumns(professionals, visible), [professionals, visible]);
  const ranges = useMemo(() => hoursToRanges(hours), [hours]);
  const now = useNow();
  const isToday = date === todayStr();
  const nowMin = spMinutes(now);
  const scroller = useRef<HTMLDivElement>(null);
  const scrolledFor = useRef("");
  const [hover, setHover] = useState<{ key: string; min: number } | null>(null);

  const [startMin, endMin] = useMemo(() => {
    let s = ranges.length ? Math.min(...ranges.map((r) => r.s)) : 8 * 60;
    let e = ranges.length ? Math.max(...ranges.map((r) => r.e)) : 18 * 60;
    visible.forEach((a) => { s = Math.min(s, spMinutes(a.start_at)); e = Math.max(e, spMinutes(a.end_at) || 24 * 60); });
    s = Math.max(5 * 60, Math.floor(s / 60) * 60);
    e = Math.min(24 * 60, Math.max(Math.ceil(e / 60) * 60, s + 4 * 60));
    return [s, e];
  }, [ranges, visible]);

  const height = (endMin - startMin) * PX;
  const y = (m: number) => TOP + (m - startMin) * PX;
  const hourMarks: number[] = [];
  for (let m = startMin; m <= endMin; m += 60) hourMarks.push(m);
  const closed = useMemo(() => complement(ranges, startMin, endMin), [ranges, startMin, endMin]);

  // Rola até "agora" (hoje) ou até o primeiro atendimento, uma vez por dia carregado.
  useEffect(() => {
    if (loading || scrolledFor.current === date || !scroller.current) return;
    scrolledFor.current = date;
    const first = visible.length ? Math.min(...visible.map((a) => spMinutes(a.start_at))) : startMin;
    const target = isToday && nowMin > startMin ? nowMin - 90 : first - 30;
    scroller.current.scrollTop = Math.max(0, y(Math.max(startMin, target)) - TOP);
  }, [date, loading, visible, startMin, isToday, nowMin]); // eslint-disable-line react-hooks/exhaustive-deps

  const showNow = isToday && nowMin >= startMin && nowMin <= endMin;

  return (
    <div className={cn("overflow-hidden", uiTheme.surface)}>
      {ranges.length === 0 && (
        <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50 px-3 py-2 text-xs text-slate-600"><Lock size={13} className="shrink-0 text-slate-400" />Sem horário de atendimento neste dia. Você ainda pode agendar um encaixe clicando na grade.</div>
      )}
      <div ref={scroller} className="max-h-[72vh] min-h-[360px] overflow-auto overscroll-contain">
        <div style={{ minWidth: RAIL + cols.length * COL_MIN }}>
          <div className="sticky top-0 z-30 flex border-b border-slate-200 bg-white/95 backdrop-blur">
            <div className="sticky left-0 z-40 shrink-0 bg-white" style={{ width: RAIL }} />
            {cols.map((c) => <ColumnHeader key={c.key} c={c} count={apptsOfColumn(c, visible, cols).length} />)}
          </div>
          <div className="relative flex" style={{ height: height + TOP * 2 }}>
            <div className="sticky left-0 z-20 shrink-0 border-r border-slate-100 bg-white" style={{ width: RAIL }}>
              {hourMarks.map((m) => (
                <span key={m} className="absolute right-2 -translate-y-1/2 text-[11px] font-medium tabular-nums text-slate-500" style={{ top: y(m) }}>{fmtHM(m)}</span>
              ))}
              {showNow && <span className="absolute right-1 z-10 -translate-y-1/2 rounded bg-rose-500 px-1 py-0.5 text-[11px] font-semibold tabular-nums leading-none text-white" style={{ top: y(nowMin) }}>{spTime(now)}</span>}
            </div>
            <div className="relative flex flex-1">
              {hourMarks.map((m) => (
                <div key={m}>
                  <div className="pointer-events-none absolute inset-x-0 border-t border-slate-200/80" style={{ top: y(m) }} />
                  {m < endMin && <div className="pointer-events-none absolute inset-x-0 border-t border-dashed border-slate-100" style={{ top: y(m + 30) }} />}
                </div>
              ))}
              {cols.map((c) => {
                const mine = layout(apptsOfColumn(c, visible, cols));
                const offs = offsOfColumn(c, timeOffs);
                return (
                  <div key={c.key} className="relative border-l border-slate-100" style={{ minWidth: COL_MIN, flex: "1 1 0" }}
                    onMouseLeave={() => setHover(null)}
                    onMouseMove={(e) => {
                      const t = e.target as HTMLElement;
                      if (t !== e.currentTarget && !t.dataset.bg) { if (hover) setHover(null); return; }
                      const yy = e.clientY - e.currentTarget.getBoundingClientRect().top - TOP;
                      const min = startMin + Math.max(0, Math.min(Math.floor(yy / PX / 30) * 30, endMin - startMin - 30));
                      if (!hover || hover.key !== c.key || hover.min !== min) setHover({ key: c.key, min });
                    }}
                    onClick={(e) => {
                      const t = e.target as HTMLElement;
                      if (t !== e.currentTarget && !t.dataset.bg) return;
                      const yy = e.clientY - e.currentTarget.getBoundingClientRect().top - TOP;
                      onSlot(startMin + Math.max(0, Math.floor(yy / PX / 30) * 30), c.id !== null && c.id > 0 ? c.id : null);
                    }}>
                    {closed.map((r) => <div key={r.s} data-bg="1" className="absolute inset-x-0 cursor-cell bg-slate-50" style={{ top: y(r.s), height: (r.e - r.s) * PX, backgroundImage: HATCH }} />)}
                    {hover?.key === c.key && (
                      <div className="pointer-events-none absolute inset-x-1 z-[1] flex items-center gap-1 rounded-md border border-dashed border-blue-300 bg-blue-50/70 px-2 text-[11px] font-medium text-blue-700" style={{ top: y(hover.min) + 1, height: 30 * PX - 2 }}>
                        <Plus size={12} />{fmtHM(hover.min)} · agendar ou ocupar
                      </div>
                    )}
                    {offs.map((o) => {
                      const { s, e } = offSpan(o, date);
                      const s2 = Math.max(startMin, s), e2 = Math.min(endMin, e);
                      if (e2 <= s2) return null;
                      return (
                        <button key={o.id} type="button" onClick={() => onFree(o)} title="Clique para liberar o horário" aria-label={`Liberar bloqueio${o.reason ? ": " + o.reason : ""}`}
                          className={cn("group absolute inset-x-1 z-[5] flex items-start gap-1.5 overflow-hidden rounded-md border border-slate-300 bg-slate-100 px-2 py-1 text-left text-[11px] font-medium text-slate-600 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700", uiTheme.focus)}
                          style={{ top: y(s2) + 1, height: (e2 - s2) * PX - 2, backgroundImage: HATCH_OFF }}>
                          <Lock size={12} className="mt-px shrink-0" /><span className="truncate">{o.reason || "Ocupado"}</span>
                          <span className="ml-auto hidden shrink-0 font-semibold group-hover:inline">Liberar</span>
                        </button>
                      );
                    })}
                    {mine.items.map(({ a, lane }) => {
                      const top = y(spMinutes(a.start_at));
                      const h = Math.max(apptDuration(a) * PX - 3, 36);
                      const st = STATUS[a.status];
                      const Icon = st.icon;
                      return (
                        <button key={a.id} type="button" onClick={() => onOpen(a)} aria-label={`${spTime(a.start_at)} ${a.patient?.pet_name ?? ""} ${a.service?.name ?? ""}, ${st.label}`}
                          className={cn("absolute z-[2] overflow-hidden rounded-md border py-1 pl-3 pr-2 text-left transition hover:z-10 hover:shadow-md", st.card, uiTheme.focus)}
                          style={{ top: top + 1, height: h, left: `calc(${(lane / mine.lanes) * 100}% + 3px)`, width: `calc(${100 / mine.lanes}% - 6px)` }}>
                          <span aria-hidden="true" className={cn("absolute inset-y-0 left-0 w-1", st.bar)} />
                          <span className="flex items-center gap-1.5 text-[12px] font-semibold leading-tight">
                            <span className="tabular-nums">{spTime(a.start_at)}</span>
                            <span className="min-w-0 flex-1 truncate">{a.patient ? SPECIES_EMOJI[a.patient.species] : ""} {a.patient?.pet_name}</span>
                            <Icon size={13} className="shrink-0 opacity-70" aria-hidden="true" />
                          </span>
                          {h > 46 && <span className="mt-0.5 block truncate text-[11px] leading-tight opacity-80">{a.service?.name}</span>}
                          {h > 66 && <span className="block truncate text-[11px] leading-tight opacity-70">{a.patient?.tutor_name} · {fmtDuration(apptDuration(a))}</span>}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
              {showNow && <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 z-20 border-t-2 border-rose-500" style={{ top: y(nowMin) }}><span className="absolute -left-1 -top-[5px] h-2 w-2 rounded-full bg-rose-500" /></div>}
            </div>
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-100 bg-slate-50/60 px-3 py-2 text-[11px] text-slate-500">
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-sm border border-slate-200 bg-slate-50" style={{ backgroundImage: HATCH }} />Fora do expediente</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-sm border border-slate-300 bg-slate-100" style={{ backgroundImage: HATCH_OFF }} />Ocupado / bloqueado</span>
        {isToday && <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 bg-rose-500" />Agora</span>}
        <span className="ml-auto hidden lg:inline">Clique em um espaço livre para agendar ou ocupar o horário.</span>
      </div>
    </div>
  );
}

export default function DayGrid(props: DayProps) {
  const desktop = useMediaQuery("(min-width: 768px)");
  const navigate = useNavigate();
  const nothing = props.hours.length === 0 && props.timeOffs.length === 0 && !props.appts.some((a) => a.status !== "cancelled");
  if (nothing) {
    return (
      <EmptyState icon={CalendarOff} className="py-12" title="Sem expediente neste dia"
        description="Não há horário de atendimento configurado para este dia da semana. Defina os horários da loja ou agende um encaixe."
        action={<div className="flex flex-wrap justify-center gap-2"><Button size="sm" onClick={() => navigate("/admin/agenda-pet/horarios")}>Definir horários</Button><Button size="sm" variant="outline" onClick={props.onNew}>Agendar encaixe</Button></div>} />
    );
  }
  return desktop ? <DayTimeline {...props} /> : <DayAgenda {...props} />;
}
