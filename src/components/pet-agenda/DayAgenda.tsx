import { useMemo, useState } from "react";
import { CalendarPlus, Lock, PawPrint, Plus } from "lucide-react";
import { Button, EmptyState, FilterLineSegmented, Select, uiTheme } from "../ui";
import { cn } from "../../lib/utils";
import { spMinutes, todayStr } from "./api";
import ApptCard from "./ApptCard";
import { STATUS, fmtDuration, useNow } from "./shared";
import { apptsOfColumn, buildColumns, complement, fmtHM, hoursToRanges, offSpan, offsOfColumn, type DayProps, type MinRange } from "./dayUtils";
import type { PetAppointment, TimeOff } from "./types";

const HATCH = "repeating-linear-gradient(135deg, transparent 0 6px, rgba(148,163,184,.18) 6px 7px)";
const HATCH_OFF = "repeating-linear-gradient(45deg, transparent 0 6px, rgba(100,116,139,.2) 6px 8px)";

type Row =
  | { kind: "appt"; at: number; a: PetAppointment }
  | { kind: "off"; at: number; o: TimeOff; r: MinRange; who?: string }
  | { kind: "free"; at: number; r: MinRange }
  | { kind: "closed"; at: number; r: MinRange }
  | { kind: "now"; at: number };

/** Agenda do dia em lista vertical (celular): trilho de horários à esquerda, cartões à direita, vagas livres tocáveis. */
export default function DayAgenda({ appts, professionals, hours, date, timeOffs, onOpen, onSlot, onFree, onChanged, onReschedule, onRecord, onNew }: DayProps) {
  const visible = useMemo(() => appts.filter((a) => a.status !== "cancelled"), [appts]);
  const cols = useMemo(() => buildColumns(professionals, visible), [professionals, visible]);
  const ranges = useMemo(() => hoursToRanges(hours), [hours]);
  const [sel, setSel] = useState<string>("all");
  const now = useNow();
  const isToday = date === todayStr();
  const nowMin = spMinutes(now);
  const col = cols.length > 1 ? cols.find((c) => c.key === sel) : cols[0];

  const rows = useMemo(() => {
    const out: Row[] = [];
    const listAppts = col ? apptsOfColumn(col, visible, cols) : visible;
    listAppts.forEach((a) => out.push({ kind: "appt", at: spMinutes(a.start_at), a }));
    const offs = col ? offsOfColumn(col, timeOffs) : timeOffs;
    offs.forEach((o) => {
      const r = offSpan(o, date);
      const who = !col && o.professional_id ? professionals.find((p) => p.id === o.professional_id)?.name : undefined;
      out.push({ kind: "off", at: r.s, o, r, who });
    });
    // Intervalos entre faixas de expediente (ex.: almoço).
    for (let i = 0; i + 1 < ranges.length; i++) out.push({ kind: "closed", at: ranges[i].e, r: { s: ranges[i].e, e: ranges[i + 1].s } });
    // Vagas livres: só quando há uma agenda específica (profissional ou loja).
    if (col) {
      const busy: MinRange[] = [
        ...listAppts.map((a) => ({ s: spMinutes(a.start_at), e: spMinutes(a.end_at) || 24 * 60 })),
        ...offs.map((o) => offSpan(o, date)),
      ].sort((x, y) => x.s - y.s);
      ranges.forEach((rg) => {
        complement(busy, rg.s, rg.e).forEach((g) => {
          const s = isToday ? Math.max(g.s, Math.ceil(nowMin / 15) * 15) : g.s;
          if (g.e - s >= 30) out.push({ kind: "free", at: s, r: { s, e: g.e } });
        });
      });
    }
    if (isToday && ranges.length && nowMin >= ranges[0].s - 60 && nowMin <= ranges[ranges.length - 1].e + 60) out.push({ kind: "now", at: nowMin });
    const order = { now: 0, closed: 1, free: 2, off: 3, appt: 4 } as const;
    return out.sort((a, b) => a.at - b.at || order[a.kind] - order[b.kind]);
  }, [col, cols, visible, timeOffs, ranges, date, isToday, nowMin, professionals]);

  const hasContent = rows.some((r) => r.kind === "appt" || r.kind === "off");

  return (
    <div className="space-y-3">
      {cols.length > 1 && (
        cols.length <= 3 ? (
          <FilterLineSegmented<string> value={sel} onChange={setSel} options={[{ value: "all", label: "Todos" }, ...cols.map((c) => ({ value: c.key, label: c.name }))]} />
        ) : (
          <Select aria-label="Profissional" value={sel} onChange={(e) => setSel(e.target.value)} options={[{ value: "all", label: "Todos os profissionais" }, ...cols.map((c) => ({ value: c.key, label: c.name }))]} />
        )
      )}

      {ranges.length === 0 && (
        <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-600" style={{ backgroundImage: HATCH }}>
          <Lock size={14} className="shrink-0 text-slate-400" /><span>Sem horário de atendimento neste dia.</span>
        </div>
      )}

      {!hasContent && ranges.length > 0 && (
        <EmptyState icon={PawPrint} title="Dia livre por enquanto" description={col ? "Toque em um horário livre abaixo para agendar ou ocupar." : "Nenhum atendimento agendado neste dia."}
          action={<Button size="sm" iconLeft={<CalendarPlus size={14} />} onClick={onNew}>Novo agendamento</Button>} />
      )}

      <ol className="space-y-2.5">
        {rows.map((r, i) => (
          <li key={`${r.kind}-${i}`} className="grid grid-cols-[2.75rem_minmax(0,1fr)] gap-2">
            <p className={cn("pt-3 text-right text-[11px] font-medium tabular-nums", r.kind === "now" ? "font-semibold text-rose-600" : "text-slate-500")}>
              {fmtHM(r.at)}
            </p>
            <div className="relative min-w-0 border-l border-slate-200 pl-3">
              {r.kind === "appt" && (
                <>
                  <span aria-hidden="true" className={cn("absolute -left-[5px] top-4 h-2.5 w-2.5 rounded-full ring-2 ring-white", STATUS[r.a.status].bar)} />
                  <ApptCard appt={r.a} onOpen={onOpen} onChanged={onChanged} onReschedule={onReschedule} onRecord={onRecord} showProfessional={!col} />
                </>
              )}
              {r.kind === "off" && (
                <>
                  <span aria-hidden="true" className="absolute -left-[5px] top-4 h-2.5 w-2.5 rounded-full bg-slate-400 ring-2 ring-white" />
                  <div className="flex items-center gap-2 rounded-lg border border-slate-300 bg-slate-100 px-3 py-2 text-xs text-slate-600" style={{ backgroundImage: HATCH_OFF }}>
                    <Lock size={14} className="shrink-0" />
                    <span className="min-w-0 flex-1"><span className="block truncate font-medium">{r.o.reason || "Ocupado"}{r.who ? ` · ${r.who}` : ""}</span><span className="tabular-nums text-[11px]">{fmtHM(r.r.s)} – {fmtHM(r.r.e)}</span></span>
                    <Button size="xs" variant="outline" onClick={() => onFree(r.o)}>Liberar</Button>
                  </div>
                </>
              )}
              {r.kind === "closed" && (
                <>
                  <span aria-hidden="true" className="absolute -left-[3px] top-4 h-1.5 w-1.5 rounded-full bg-slate-300" />
                  <div className="rounded-lg border border-dashed border-slate-200 px-3 py-2 text-[11px] text-slate-500" style={{ backgroundImage: HATCH }}>Fora do expediente · {fmtHM(r.r.s)} – {fmtHM(r.r.e)}</div>
                </>
              )}
              {r.kind === "free" && (
                <>
                  <span aria-hidden="true" className="absolute -left-[4px] top-4 h-2 w-2 rounded-full border-2 border-blue-300 bg-white" />
                  <button type="button" onClick={() => onSlot(r.r.s, col && col.id !== null && col.id > 0 ? col.id : null)}
                    className={cn("flex min-h-11 w-full items-center gap-2 rounded-lg border border-dashed border-blue-200 bg-blue-50/40 px-3 py-2 text-left text-xs text-blue-700 transition-colors hover:bg-blue-50", uiTheme.focus)}>
                    <Plus size={14} className="shrink-0" />
                    <span className="min-w-0 flex-1 truncate font-medium">Livre · {fmtHM(r.r.s)} – {fmtHM(r.r.e)}</span>
                    <span className="shrink-0 text-[11px] text-blue-600/80">{fmtDuration(r.r.e - r.r.s)}</span>
                  </button>
                </>
              )}
              {r.kind === "now" && (
                <div aria-label="Agora" className="relative flex items-center pt-3.5"><span aria-hidden="true" className="absolute -left-[6px] top-[11px] h-3 w-3 rounded-full bg-rose-500 ring-2 ring-white" /><span className="h-0.5 flex-1 bg-rose-500" /><span className="ml-2 text-[11px] font-semibold text-rose-600">agora</span></div>
              )}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
