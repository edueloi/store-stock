// Horário de funcionamento (editor semanal + resumo visual). Usado por SchedulePage.
import { useMemo } from "react";
import { Clock, Copy, Plus, Trash2, UtensilsCrossed } from "lucide-react";
import { Badge, Button, IconButton, PanelCard, Select, useToast } from "../ui";
import { DropdownMenu } from "../ui/Dropdown";
import { cn } from "@/src/lib/utils";
import { dowName, dowShort, fromMin, spParts, toMin } from "./api";
import { TouchSwitch } from "./ConfigShared";
import type { TimeRange, WeeklyHours } from "./types";

export const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;
const WEEKDAYS = [1, 2, 3, 4, 5];
const WEEKEND = [6, 0];
const DEFAULT_RANGE: TimeRange[] = [{ start: "09:00", end: "18:00" }];
const MAX_TIME = 23 * 60 + 45;

const TIME_OPTIONS: string[] = (() => {
  const out: string[] = [];
  for (let m = 5 * 60; m <= MAX_TIME; m += 15) out.push(fromMin(m));
  return out;
})();

export const getDay = (wh: WeeklyHours, i: number): TimeRange[] => wh?.[String(i)] || [];
const clone = (r: TimeRange[]) => r.map((x) => ({ ...x }));
const normalize = (wh: WeeklyHours): WeeklyHours => Object.fromEntries(Array.from({ length: 7 }, (_, i) => [String(i), getDay(wh, i)]));
const minutesOf = (r: TimeRange[]) => r.reduce((sum, x) => sum + Math.max(0, toMin(x.end) - toMin(x.start)), 0);

/** 90 -> "1h 30", 45 -> "45 min", 480 -> "8h". */
export function fmtDuration(min: number) {
  const h = Math.floor(min / 60), m = min % 60;
  if (h === 0) return `${m} min`;
  return m ? `${h}h ${String(m).padStart(2, "0")}` : `${h}h`;
}

export function rangeError(r: TimeRange[]) {
  const s = [...r].sort((a, b) => a.start.localeCompare(b.start));
  for (let i = 0; i < s.length; i++) {
    if (toMin(s[i].end) <= toMin(s[i].start)) return "O fim precisa ser depois do início.";
    if (i > 0 && toMin(s[i].start) < toMin(s[i - 1].end)) return "Os períodos do mesmo dia não podem se sobrepor.";
  }
  return "";
}

/** Dia da semana (0-6) -> mensagem de erro, só dos dias com problema. */
export function weeklyErrors(wh: WeeklyHours): Record<number, string> {
  const out: Record<number, string> = {};
  for (let i = 0; i < 7; i++) { const e = rangeError(getDay(wh, i)); if (e) out[i] = e; }
  return out;
}

/** Quanto tempo a loja fica aberta na semana e em quantos dias. */
export function weekTotals(wh: WeeklyHours) {
  let total = 0, days = 0;
  for (let i = 0; i < 7; i++) { const r = getDay(wh, i); if (r.length) days++; total += minutesOf(r); }
  return { total, days };
}

// ---------------------------------------------------------------- resumo visual da semana

export function WeekSummary({ value }: { value: WeeklyHours }) {
  const today = spParts(new Date()).dow;
  const { total, days } = weekTotals(value);
  const { lo, hi, ticks } = useMemo(() => {
    const all = DAY_ORDER.flatMap((d) => getDay(value, d)).filter((r) => toMin(r.end) > toMin(r.start));
    const minStart = all.length ? Math.min(...all.map((r) => toMin(r.start))) : 8 * 60;
    const maxEnd = all.length ? Math.max(...all.map((r) => toMin(r.end))) : 18 * 60;
    const lo = Math.min(7 * 60, Math.floor(minStart / 60) * 60);
    const hi = Math.max(19 * 60, Math.ceil(maxEnd / 60) * 60);
    const ticks: number[] = [];
    for (let h = Math.ceil(lo / 180) * 3; h * 60 <= hi; h += 3) ticks.push(h * 60);
    return { lo, hi, ticks };
  }, [value]);
  const pos = (m: number) => `${((Math.min(Math.max(m, lo), hi) - lo) / (hi - lo)) * 100}%`;

  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3" aria-label="Resumo da semana">
      <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <p className="text-xs font-medium text-slate-800">Resumo da semana</p>
        <p className="text-[11px] tabular-nums text-slate-500">{days === 0 ? "Nenhum dia aberto" : `${days} ${days === 1 ? "dia aberto" : "dias abertos"} · ${fmtDuration(total)} por semana`}</p>
      </div>
      <div className="grid grid-cols-[2.25rem_minmax(0,1fr)_3rem] items-center gap-x-2 gap-y-1.5">
        <span />
        <div className="relative h-3.5" aria-hidden="true">
          {ticks.map((t) => <span key={t} className="absolute top-0 -translate-x-1/2 text-[10px] tabular-nums leading-none text-slate-400" style={{ left: pos(t) }}>{t / 60}h</span>)}
        </div>
        <span />
        {DAY_ORDER.map((d) => {
          const r = getDay(value, d);
          const mins = minutesOf(r);
          return (
            <div key={d} className="contents">
              <span className={cn("text-[11px] font-medium", d === today ? "text-blue-700" : "text-slate-600")}>{dowShort(d)}</span>
              <div className="relative h-2.5 overflow-hidden rounded-full bg-slate-200/70">
                {ticks.map((t) => <span key={t} className="absolute inset-y-0 w-px bg-white/80" style={{ left: pos(t) }} />)}
                {r.filter((x) => toMin(x.end) > toMin(x.start)).map((x, i) => (
                  <span key={i} title={`${x.start} às ${x.end}`} className="absolute inset-y-0 rounded-full bg-blue-500"
                    style={{ left: pos(toMin(x.start)), width: `calc(${pos(toMin(x.end))} - ${pos(toMin(x.start))})` }} />
                ))}
              </div>
              <span className={cn("text-right text-[11px] tabular-nums", mins ? "font-medium text-slate-700" : "text-slate-400")}>{mins ? fmtDuration(mins) : "Fechado"}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- editor

export function TimeSelect({ value, onChange, label, invalid }: { value: string; onChange: (v: string) => void; label: string; invalid?: boolean }) {
  const options = useMemo(() => {
    const list = TIME_OPTIONS.includes(value) ? TIME_OPTIONS : [...TIME_OPTIONS, value].sort();
    return list.map((t) => ({ value: t, label: t }));
  }, [value]);
  return (
    <Select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} options={options} wrapperClassName="min-w-0 flex-1 sm:w-[5.75rem] sm:flex-none"
      className={cn("max-sm:h-11! tabular-nums", invalid && "border-red-400! bg-red-50/40!")} />
  );
}

function DayRow({ dow, ranges, today, error, onChange, onCopy }: {
  dow: number; ranges: TimeRange[]; today: boolean; error?: string;
  onChange: (r: TimeRange[]) => void; onCopy: (targets: number[], label: string) => void;
}) {
  const open = ranges.length > 0;
  const name = dowName(dow);
  const setRange = (idx: number, p: Partial<TimeRange>) => onChange(ranges.map((x, j) => (j === idx ? { ...x, ...p } : x)));
  const addRange = () => {
    const last = ranges[ranges.length - 1];
    const start = Math.min(toMin(last.end) + 60, MAX_TIME - 30);
    onChange([...ranges, { start: fromMin(start), end: fromMin(Math.min(start + 300, MAX_TIME)) }]);
  };
  // Um único período que cobre o meio-dia vira "manhã + tarde" com pausa de 12h às 13h.
  const canLunch = ranges.length === 1 && toMin(ranges[0].start) <= 11 * 60 && toMin(ranges[0].end) >= 14 * 60;
  const makeLunch = () => onChange([{ start: ranges[0].start, end: "12:00" }, { start: "13:00", end: ranges[0].end }]);
  const copyItems = [
    { label: "Todos os dias", icon: <Copy size={14} />, onClick: () => onCopy(DAY_ORDER.filter((d) => d !== dow), "todos os dias") },
    { label: "Dias úteis (segunda a sexta)", icon: <Copy size={14} />, onClick: () => onCopy(WEEKDAYS.filter((d) => d !== dow), "os dias úteis") },
    { label: "Fim de semana (sábado e domingo)", icon: <Copy size={14} />, onClick: () => onCopy(WEEKEND.filter((d) => d !== dow), "o fim de semana") },
  ];

  const copyMenu = (
    <DropdownMenu items={copyItems} placement="bottom-end"
      trigger={<Button size="xs" variant="outline" className="max-sm:h-11" iconLeft={<Copy size={12} />}>Copiar para…</Button>} />
  );

  return (
    <div className="grid grid-cols-1 gap-x-4 gap-y-2.5 py-3.5 first:pt-0 last:pb-0 @xl:grid-cols-[10.5rem_minmax(0,1fr)_auto] @xl:items-start">
      <div className="flex min-h-[34px] items-center justify-between gap-3 max-sm:min-h-11 @xl:justify-start">
        <div className="flex min-w-0 items-center gap-3">
          <TouchSwitch checked={open} aria-label={`${name}: ${open ? "aberto" : "fechado"}`}
            onCheckedChange={(v) => onChange(v ? clone(DEFAULT_RANGE) : [])} />
          <span className={cn("text-[13px] font-medium", open ? "text-slate-900" : "text-slate-500")}>{name}</span>
          {today && <Badge color="primary" size="sm">Hoje</Badge>}
        </div>
        <div className="flex items-center gap-2 @xl:hidden">
          <span className="text-[11px] tabular-nums text-slate-500">{open ? fmtDuration(minutesOf(ranges)) : "Fechado"}</span>
          {open && copyMenu}
        </div>
      </div>

      <div className="min-w-0">
        {!open ? (
          <p className="flex min-h-[34px] items-center text-xs text-slate-400">Fechado — não recebe agendamentos neste dia.</p>
        ) : (
          <div className="space-y-2">
            {ranges.map((rg, idx) => {
              const bad = toMin(rg.end) <= toMin(rg.start);
              return (
                <div key={idx} className="flex items-center gap-2">
                  <TimeSelect label={`${name}, início do período ${idx + 1}`} value={rg.start} invalid={bad} onChange={(v) => setRange(idx, { start: v })} />
                  <span className="text-xs text-slate-400">até</span>
                  <TimeSelect label={`${name}, fim do período ${idx + 1}`} value={rg.end} invalid={bad} onChange={(v) => setRange(idx, { end: v })} />
                  <span className="hidden w-14 text-[11px] tabular-nums text-slate-400 sm:inline">{bad ? "" : fmtDuration(toMin(rg.end) - toMin(rg.start))}</span>
                  <IconButton variant="ghost" size="md" className="text-slate-500 hover:text-red-600 max-sm:h-11 max-sm:w-11" aria-label={`${name}: remover período ${idx + 1}`}
                    onClick={() => onChange(ranges.filter((_, j) => j !== idx))}><Trash2 size={15} /></IconButton>
                </div>
              );
            })}
            {error && <p role="alert" className="text-[11px] font-medium text-red-600">{error}</p>}
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              <Button size="xs" variant="ghost" className="max-sm:h-11" iconLeft={<Plus size={12} />} onClick={addRange} disabled={toMin(ranges[ranges.length - 1].end) >= MAX_TIME - 30}>Adicionar período</Button>
              {canLunch && <Button size="xs" variant="ghost" className="max-sm:h-11" iconLeft={<UtensilsCrossed size={12} />} onClick={makeLunch}>Pausa para almoço (12h às 13h)</Button>}
            </div>
          </div>
        )}
      </div>

      {open && <div className="hidden @xl:block @xl:pt-px">{copyMenu}</div>}
    </div>
  );
}

export function WeeklyHoursEditor({ value, onChange }: { value: WeeklyHours; onChange: (v: WeeklyHours) => void }) {
  const toast = useToast();
  const today = spParts(new Date()).dow;
  const errors = weeklyErrors(value);
  const setDay = (i: number, r: TimeRange[]) => {
    // Ao abrir um dia que estava fechado, parte do horário do primeiro dia aberto da semana.
    onChange(normalize({ ...value, [String(i)]: r }));
  };
  const openDay = (i: number, r: TimeRange[]) => {
    if (r.length && !getDay(value, i).length) {
      const ref = DAY_ORDER.map((d) => getDay(value, d)).find((x) => x.length && !rangeError(x));
      setDay(i, ref ? clone(ref) : r);
    } else setDay(i, r);
  };
  const copy = (from: number, targets: number[], label: string) => {
    const next = { ...value };
    for (const d of targets) next[String(d)] = clone(getDay(value, from));
    onChange(normalize(next));
    toast.success(`Horário de ${dowName(from).toLowerCase()} copiado para ${label}.`);
  };

  return (
    <PanelCard icon={Clock} title="Horário de funcionamento" description="Marque os dias em que a loja atende e escolha os períodos. O cliente só vê horários dentro destes períodos.">
      <div className="space-y-4">
        <WeekSummary value={value} />
        <div className="@container divide-y divide-slate-100">
          {DAY_ORDER.map((d) => (
            <DayRow key={d} dow={d} ranges={getDay(value, d)} today={d === today} error={errors[d]}
              onChange={(r) => openDay(d, r)} onCopy={(t, l) => copy(d, t, l)} />
          ))}
        </div>
      </div>
    </PanelCard>
  );
}
