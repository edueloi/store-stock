import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { PbIconButton } from "./ui";
import { cn } from "../../lib/utils";
import { parseYmd, ymd } from "./utils";

// O Calendar do kit é um seletor de dias bloqueados (sem navegação controlada, sem disponibilidade vinda da API),
// então a página tem este calendário próprio. Os botões de mês usam o IconButton do kit.
// Não tem cartão próprio: quem usa (DateTimeStep) coloca dentro do painel da esquerda.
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
    const dow = parseYmd(d).getDay();
    // Padrão WAI-ARIA do calendário: Home/End vão ao começo e ao fim da semana.
    const step =
      e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : e.key === "ArrowDown" ? 7 : e.key === "ArrowUp" ? -7 : e.key === "Home" ? -dow : e.key === "End" ? 6 - dow : null;
    if (step === null) return;
    e.preventDefault();
    if (step === 0) return;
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
    // Largura máxima: com os painéis empilhados (coluna de 590 a 700 px) os dias não podem virar blocos gigantes.
    <div className="mx-auto w-full max-w-[23rem] @min-[640px]:max-w-none">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="font-display text-lg font-semibold tracking-tight text-stone-900" aria-live="polite">
          {monthLabel}
        </h3>
        <div className="-mr-2 flex items-center gap-0.5">
          <PbIconButton aria-label="Mês anterior" onClick={() => onMonth(-1)} disabled={!canPrev}>
            <ChevronLeft />
          </PbIconButton>
          <PbIconButton aria-label="Próximo mês" onClick={() => onMonth(1)} disabled={!canNext}>
            <ChevronRight />
          </PbIconButton>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold uppercase tracking-wide text-stone-500 sm:gap-1.5" aria-hidden="true">
        {WEEKDAYS.map((w) => (
          <span key={w} className="py-1">
            {w}
          </span>
        ))}
      </div>

      <div role="group" aria-label={`Dias de ${monthLabel}`} aria-busy={loading} className={cn("mt-1 grid grid-cols-7 gap-1 sm:gap-1.5", loading && "animate-pulse motion-reduce:animate-none")}>
        {cells.map((d, i) => {
          if (!d) return <span key={`e${i}`} aria-hidden="true" />;
          const isAvail = !loading && availSet.has(d);
          const sel = d === selected;
          const isToday = d === todayKey;
          const n = Number(d.slice(8));
          // Enquanto o mês carrega não se afirma nada sobre o dia (o leitor de tela não deve ouvir "sem horários" de tudo).
          const availText = loading ? "" : isAvail ? ", com horários disponíveis" : ", sem horários";
          return (
            <button
              key={d}
              id={`pb-day-${d}`}
              type="button"
              tabIndex={d === tabDate ? 0 : -1}
              aria-pressed={sel}
              aria-disabled={loading ? undefined : !isAvail}
              aria-current={isToday ? "date" : undefined}
              aria-label={`${n} de ${monthLabelRaw}, ${WEEKDAYS_FULL[parseYmd(d).getDay()]}${isToday ? ", hoje" : ""}${availText}`}
              onClick={() => {
                setFocusDate(d);
                if (isAvail) onPick(d);
              }}
              onKeyDown={(e) => onKeyDown(e, d)}
              className={cn(
                "relative flex h-11 w-full items-center justify-center rounded-xl text-[15px] tabular-nums transition duration-150 motion-reduce:transition-none",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--pb-ink)] focus-visible:ring-offset-2",
                sel
                  ? "bg-[var(--pb-solid)] font-bold text-[color:var(--pb-on)] shadow-[0_8px_16px_-8px_var(--pb-shadow)] inset-ring-2 inset-ring-[color:var(--pb-ink)]"
                  : isAvail
                    ? cn(
                        "bg-[var(--pb-soft)] font-semibold text-[color:var(--pb-ink)] hover:bg-[var(--pb-softer)] active:scale-95",
                        isToday ? "inset-ring-2 inset-ring-[color:var(--pb-ink)]/45" : "inset-ring-1 inset-ring-[color:var(--pb-ink)]/15"
                      )
                    : "cursor-not-allowed font-medium text-stone-400",
                isToday && "after:absolute after:bottom-1 after:h-1 after:w-1 after:rounded-full after:bg-current"
              )}
            >
              {n}
            </button>
          );
        })}
      </div>

      {/* Legenda: no celular some para a lista de horários aparecer mais cedo (as cores se explicam sozinhas) */}
      <ul className="mt-4 hidden flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-stone-600 sm:flex" aria-hidden="true">
        <li className="flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 rounded-md bg-[var(--pb-soft)] inset-ring-1 inset-ring-[color:var(--pb-ink)]/15" /> Com horários
        </li>
        <li className="flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 rounded-md bg-[var(--pb-solid)] inset-ring-2 inset-ring-[color:var(--pb-ink)]" /> Escolhido
        </li>
        <li className="flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 rounded-md border border-stone-300 bg-white" /> Sem horários
        </li>
      </ul>
    </div>
  );
}
