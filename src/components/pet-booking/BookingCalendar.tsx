import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Card, PbIconButton } from "./ui";
import { cn } from "../../lib/utils";
import { parseYmd, ymd } from "./utils";

// O Calendar do kit é um seletor de dias bloqueados (sem navegação controlada, sem disponibilidade vinda da API),
// então a página tem este calendário próprio. Os botões de mês usam o IconButton do kit.
const WEEKDAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const WEEKDAYS_FULL = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];

interface Props {
  month: Date;
  today: Date;
  availSet: Set<string>;
  loading: boolean;
  selected: string;
  canPrev: boolean;
  canNext: boolean;
  onMonth: (delta: number) => void;
  onPick: (date: string) => void;
}

export default function BookingCalendar({ month, today, availSet, loading, selected, canPrev, canNext, onMonth, onPick }: Props) {
  const todayKey = ymd(today);
  const monthLabelRaw = month.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  const monthLabel = monthLabelRaw.charAt(0).toUpperCase() + monthLabelRaw.slice(1);

  const cells = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    const out: (string | null)[] = Array(first.getDay()).fill(null);
    for (let d = 1; d <= count; d++) out.push(ymd(new Date(month.getFullYear(), month.getMonth(), d)));
    return out;
  }, [month]);

  // Foco "roving": só um dia entra na ordem do Tab; as setas andam pelo calendário.
  const firstAvail = cells.find((d) => d && availSet.has(d)) || cells.find(Boolean) || "";
  const [focusDate, setFocusDate] = useState("");
  const pendingFocus = useRef(false);
  const tabDate = focusDate && cells.includes(focusDate) ? focusDate : selected && cells.includes(selected) ? selected : firstAvail;

  useEffect(() => {
    if (!pendingFocus.current) return;
    pendingFocus.current = false;
    document.getElementById(`pb-day-${tabDate}`)?.focus();
  }, [tabDate, month]);

  const onKeyDown = (e: React.KeyboardEvent, d: string) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : e.key === "ArrowDown" ? 7 : e.key === "ArrowUp" ? -7 : 0;
    if (e.key === "PageDown" || e.key === "PageUp") {
      e.preventDefault();
      const delta = e.key === "PageDown" ? 1 : -1;
      if (delta > 0 ? canNext : canPrev) {
        pendingFocus.current = true;
        const base = parseYmd(d);
        const moved = new Date(base.getFullYear(), base.getMonth() + delta, 1);
        const last = new Date(moved.getFullYear(), moved.getMonth() + 1, 0).getDate();
        setFocusDate(ymd(new Date(moved.getFullYear(), moved.getMonth(), Math.min(base.getDate(), last))));
        onMonth(delta);
      }
      return;
    }
    if (!step) return;
    e.preventDefault();
    const base = parseYmd(d);
    const target = new Date(base.getFullYear(), base.getMonth(), base.getDate() + step);
    const key = ymd(target);
    if (target < today) return;
    pendingFocus.current = true;
    if (target.getMonth() !== month.getMonth()) {
      const delta = target > base ? 1 : -1;
      if (delta > 0 ? !canNext : !canPrev) {
        pendingFocus.current = false;
        return;
      }
      setFocusDate(key);
      onMonth(delta);
    } else {
      setFocusDate(key);
    }
  };

  return (
    <Card className="mx-auto w-full max-w-md p-3 sm:p-4 md:max-w-none lg:mx-0 lg:max-w-md xl:max-w-none">
      <div className="mb-2 flex items-center justify-between">
        <PbIconButton aria-label="Mês anterior" onClick={() => onMonth(-1)} disabled={!canPrev}>
          <ChevronLeft />
        </PbIconButton>
        <h3 className="font-display text-base font-semibold text-stone-900" aria-live="polite">
          {monthLabel}
        </h3>
        <PbIconButton aria-label="Próximo mês" onClick={() => onMonth(1)} disabled={!canNext}>
          <ChevronRight />
        </PbIconButton>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold uppercase text-stone-600" aria-hidden="true">
        {WEEKDAYS.map((w) => (
          <span key={w} className="py-1.5">
            {w}
          </span>
        ))}
      </div>

      <div role="group" aria-label={`Dias de ${monthLabel}`} aria-busy={loading} className={cn("mt-1 grid grid-cols-7 gap-1", loading && "animate-pulse")}>
        {cells.map((d, i) => {
          if (!d) return <span key={`e${i}`} aria-hidden="true" />;
          const isAvail = !loading && availSet.has(d);
          const sel = d === selected;
          const isToday = d === todayKey;
          const n = Number(d.slice(8));
          return (
            <button
              key={d}
              id={`pb-day-${d}`}
              type="button"
              tabIndex={d === tabDate ? 0 : -1}
              aria-pressed={sel}
              aria-disabled={!isAvail}
              aria-current={isToday ? "date" : undefined}
              aria-label={`${n} de ${monthLabelRaw}, ${WEEKDAYS_FULL[parseYmd(d).getDay()]}${isToday ? ", hoje" : ""}${isAvail ? ", com horários disponíveis" : ", sem horários"}`}
              onClick={() => {
                setFocusDate(d);
                if (isAvail) onPick(d);
              }}
              onKeyDown={(e) => onKeyDown(e, d)}
              className={cn(
                "relative mx-auto flex aspect-square w-full max-w-[52px] items-center justify-center rounded-full text-[15px] tabular-nums transition duration-150 motion-reduce:transition-none",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--pb-ink)] focus-visible:ring-offset-2",
                sel
                  ? "bg-[var(--pb-solid)] font-bold text-[color:var(--pb-on)] shadow-[0_8px_16px_-8px_var(--pb-shadow)]"
                  : isAvail
                    ? "bg-[var(--pb-soft)] font-bold text-[color:var(--pb-ink)] hover:bg-[var(--pb-softer)] active:scale-95"
                    : "cursor-not-allowed font-medium text-stone-400",
                isToday && "after:absolute after:bottom-1.5 after:h-1 after:w-1 after:rounded-full after:bg-current"
              )}
            >
              {n}
            </button>
          );
        })}
      </div>

      <ul className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 border-t border-stone-100 pt-3 text-xs text-stone-600" aria-hidden="true">
        <li className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full bg-[var(--pb-softer)] ring-1 ring-inset ring-[var(--pb-ink)]/30" /> Com horários
        </li>
        <li className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full bg-[var(--pb-solid)]" /> Escolhido
        </li>
        <li className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full border border-stone-300 bg-white" /> Sem horários
        </li>
      </ul>
    </Card>
  );
}
