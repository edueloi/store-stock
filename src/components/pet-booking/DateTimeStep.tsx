import { useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, CalendarSearch, ChevronLeft, ChevronRight, Moon, Sun, Sunrise } from "lucide-react";
import { petApi } from "./api";
import type { PetServiceItem, SlotItem } from "./types";
import { PERIOD_LABEL, fmtDateLong, fmtDateShort, monthKey, parseYmd, periodOf, todaySP, ymd } from "./utils";

const WEEKDAYS = ["D", "S", "T", "Q", "Q", "S", "S"];
const WEEKDAYS_FULL = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const PERIOD_ICON = { morning: Sunrise, afternoon: Sun, evening: Moon } as const;

interface Props {
  slug: string;
  service: PetServiceItem;
  professionalId: number | null;
  maxAdvanceDays: number;
  date: string;
  time: string;
  refreshKey: number;
  notice: string;
  onChange: (date: string, time: string, slot?: SlotItem) => void;
}

export default function DateTimeStep({ slug, service, professionalId, maxAdvanceDays, date, time, refreshKey, notice, onChange }: Props) {
  const today = useMemo(() => todaySP(), []);
  const [month, setMonth] = useState(() => {
    const base = date ? parseYmd(date) : today;
    return new Date(base.getFullYear(), base.getMonth(), 1);
  });
  const [avail, setAvail] = useState<string[] | null>(null);
  const [availError, setAvailError] = useState("");
  const [slots, setSlots] = useState<SlotItem[] | null>(null);
  const [slotsError, setSlotsError] = useState("");
  const userNav = useRef(false);
  const autoCount = useRef(0);
  const timesRef = useRef<HTMLDivElement>(null);

  const lastAllowed = useMemo(() => new Date(today.getFullYear(), today.getMonth(), today.getDate() + (maxAdvanceDays || 60)), [today, maxAdvanceDays]);
  const canPrev = monthKey(month) > monthKey(today);
  const nextMonth = new Date(month.getFullYear(), month.getMonth() + 1, 1);
  const canNext = nextMonth <= lastAllowed;

  // Disponibilidade do mês
  useEffect(() => {
    let cancelled = false;
    setAvail(null);
    setAvailError("");
    petApi
      .availability(slug, service.id, monthKey(month), professionalId)
      .then((r) => {
        if (cancelled) return;
        const days = (r.days || []).filter((d) => d.available).map((d) => d.date);
        setAvail(days);
        // Primeiro acesso: se este mês não tem vaga, pula para o próximo com vaga.
        if (days.length === 0 && !userNav.current && !date && autoCount.current < 3 && canNext) {
          autoCount.current += 1;
          setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1));
        }
      })
      .catch((e) => !cancelled && (setAvail([]), setAvailError(e.message)));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, service.id, professionalId, month, refreshKey]);

  // Horários do dia
  useEffect(() => {
    if (!date) {
      setSlots(null);
      return;
    }
    let cancelled = false;
    setSlots(null);
    setSlotsError("");
    petApi
      .slots(slug, service.id, date, professionalId)
      .then((r) => {
        if (cancelled) return;
        setSlots(r.slots || []);
        if (time && !(r.slots || []).some((s) => s.time === time)) onChange(date, "");
      })
      .catch((e) => !cancelled && (setSlots([]), setSlotsError(e.message)));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, service.id, professionalId, date, refreshKey]);

  const availSet = useMemo(() => new Set(avail || []), [avail]);
  const nextAvailable = useMemo(() => {
    const from = date || ymd(today);
    return (avail || []).filter((d) => d > from).sort()[0] || null;
  }, [avail, date, today]);

  const cells = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    const out: (string | null)[] = Array(first.getDay()).fill(null);
    for (let d = 1; d <= count; d++) out.push(ymd(new Date(month.getFullYear(), month.getMonth(), d)));
    return out;
  }, [month]);

  const goMonth = (delta: number) => {
    userNav.current = true;
    setMonth(new Date(month.getFullYear(), month.getMonth() + delta, 1));
  };

  const pickDate = (d: string) => {
    onChange(d, "");
    setTimeout(() => timesRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 150);
  };

  const monthLabel = month.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  const grouped = useMemo(() => {
    const g: Record<"morning" | "afternoon" | "evening", SlotItem[]> = { morning: [], afternoon: [], evening: [] };
    (slots || []).forEach((s) => g[periodOf(s.time)].push(s));
    return g;
  }, [slots]);

  return (
    <div className="space-y-5">
      {notice && (
        <div role="alert" className="flex items-start gap-2 rounded-2xl bg-amber-50 p-3 text-sm font-medium text-amber-900">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> {notice}
        </div>
      )}

      <section aria-label="Calendário" className="rounded-3xl border border-slate-100 bg-white p-3 shadow-sm sm:p-4">
        <div className="mb-2 flex items-center justify-between">
          <button
            type="button"
            onClick={() => goMonth(-1)}
            disabled={!canPrev}
            aria-label="Mês anterior"
            className="flex h-11 w-11 items-center justify-center rounded-full text-slate-700 hover:bg-slate-100 disabled:opacity-30 focus:outline-none focus-visible:ring-4 focus-visible:ring-[var(--pb-ring)]"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <h3 className="text-base font-extrabold capitalize text-slate-900" aria-live="polite">
            {monthLabel}
          </h3>
          <button
            type="button"
            onClick={() => goMonth(1)}
            disabled={!canNext}
            aria-label="Próximo mês"
            className="flex h-11 w-11 items-center justify-center rounded-full text-slate-700 hover:bg-slate-100 disabled:opacity-30 focus:outline-none focus-visible:ring-4 focus-visible:ring-[var(--pb-ring)]"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-bold uppercase text-slate-400" aria-hidden="true">
          {WEEKDAYS.map((w, i) => (
            <span key={i} className="py-1">{w}</span>
          ))}
        </div>
        <div className={`mt-1 grid grid-cols-7 gap-1 ${avail === null ? "animate-pulse" : ""}`}>
          {cells.map((d, i) => {
            if (!d) return <span key={`e${i}`} />;
            const isAvail = availSet.has(d);
            const selected = d === date;
            const isToday = d === ymd(today);
            const dayNum = Number(d.slice(8));
            return (
              <button
                key={d}
                type="button"
                disabled={!isAvail}
                onClick={() => pickDate(d)}
                aria-pressed={selected}
                aria-label={`${dayNum} de ${monthLabel}, ${WEEKDAYS_FULL[parseYmd(d).getDay()]}${isAvail ? ", com horários" : ", indisponível"}`}
                className={`relative flex aspect-square min-h-10 items-center justify-center rounded-xl text-sm font-bold transition focus:outline-none focus-visible:ring-4 focus-visible:ring-[var(--pb-ring)] ${
                  selected
                    ? "bg-[var(--pb-accent)] text-[var(--pb-on)] shadow-md"
                    : isAvail
                    ? "bg-[var(--pb-soft)] text-[var(--pb-ink)] hover:bg-[var(--pb-softer)]"
                    : "text-slate-300"
                } ${isToday && !selected ? "ring-2 ring-inset ring-slate-200" : ""}`}
              >
                {dayNum}
              </button>
            );
          })}
        </div>
        {availError && (
          <p role="alert" className="mt-3 text-center text-sm text-red-600">{availError}</p>
        )}
        {avail !== null && avail.length === 0 && !availError && (
          <div className="mt-3 rounded-2xl bg-slate-50 p-3 text-center text-sm text-slate-600">
            Sem horários neste mês.
            {canNext && (
              <button type="button" onClick={() => goMonth(1)} className="ml-1 font-bold text-[var(--pb-ink)] underline">
                Ver próximo mês
              </button>
            )}
          </div>
        )}
      </section>

      <section ref={timesRef} aria-label="Horários" aria-live="polite" className="scroll-mt-4">
        {!date ? (
          <p className="rounded-2xl bg-slate-50 p-4 text-center text-sm text-slate-600">Escolha um dia destacado para ver os horários.</p>
        ) : (
          <>
            <h3 className="mb-3 text-sm font-bold text-slate-700">{fmtDateLong(date)}</h3>
            {slots === null ? (
              <div className="grid animate-pulse grid-cols-3 gap-2 sm:grid-cols-4">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="h-12 rounded-xl bg-slate-100" />
                ))}
              </div>
            ) : slotsError ? (
              <p role="alert" className="rounded-2xl bg-red-50 p-4 text-sm text-red-700">{slotsError}</p>
            ) : slots.length === 0 ? (
              <div className="rounded-2xl bg-slate-50 p-5 text-center">
                <CalendarSearch className="mx-auto h-8 w-8 text-slate-400" aria-hidden="true" />
                <p className="mt-2 text-sm font-bold text-slate-800">Sem horários neste dia</p>
                {nextAvailable ? (
                  <button
                    type="button"
                    onClick={() => pickDate(nextAvailable)}
                    className="mt-3 min-h-11 rounded-xl bg-[var(--pb-accent)] px-4 text-sm font-bold text-[var(--pb-on)] focus:outline-none focus-visible:ring-4 focus-visible:ring-[var(--pb-ring)]"
                  >
                    Próximo dia disponível: {fmtDateShort(nextAvailable)}
                  </button>
                ) : (
                  <p className="mt-1 text-xs text-slate-500">Tente outro dia do calendário.</p>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                {(Object.keys(grouped) as (keyof typeof grouped)[]).map((p) => {
                  if (grouped[p].length === 0) return null;
                  const Icon = PERIOD_ICON[p];
                  return (
                    <div key={p}>
                      <p className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
                        <Icon className="h-4 w-4" aria-hidden="true" /> {PERIOD_LABEL[p]}
                      </p>
                      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                        {grouped[p].map((s) => (
                          <button
                            key={s.time}
                            type="button"
                            aria-pressed={time === s.time}
                            onClick={() => onChange(date, s.time, s)}
                            className={`min-h-12 rounded-xl border-2 text-sm font-bold transition active:scale-95 focus:outline-none focus-visible:ring-4 focus-visible:ring-[var(--pb-ring)] ${
                              time === s.time
                                ? "border-[var(--pb-accent)] bg-[var(--pb-accent)] text-[var(--pb-on)] shadow-md"
                                : "border-slate-200 bg-white text-slate-800 hover:border-[var(--pb-accent)]"
                            }`}
                          >
                            {s.time}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
