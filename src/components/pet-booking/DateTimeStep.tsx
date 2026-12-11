import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, CalendarSearch, Moon, RefreshCw, Sun, Sunrise } from "lucide-react";
import { Alert, EmptyState } from "../ui";
import { petApi } from "./api";
import BookingCalendar from "./BookingCalendar";
import type { PetServiceItem, SlotItem } from "./types";
import { Card, PbButton } from "./ui";
import { PERIOD_LABEL, fmtDateLong, fmtDateShort, monthKey, parseYmd, periodOf, todaySP, ymd } from "./utils";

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
  const [retry, setRetry] = useState(0);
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
  }, [slug, service.id, professionalId, month, refreshKey, retry]);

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
  }, [slug, service.id, professionalId, date, refreshKey, retry]);

  const availSet = useMemo(() => new Set(avail || []), [avail]);
  const nextAvailable = useMemo(() => {
    const from = date || ymd(today);
    return (avail || []).filter((d) => d > from).sort()[0] || null;
  }, [avail, date, today]);

  const goMonth = (delta: number) => {
    userNav.current = true;
    setMonth(new Date(month.getFullYear(), month.getMonth() + delta, 1));
  };

  const pickDate = (d: string) => {
    onChange(d, "");
    // No celular a lista de horários fica abaixo do calendário: leva o olhar até ela.
    setTimeout(() => {
      if (window.matchMedia?.("(min-width: 768px)").matches) return;
      timesRef.current?.scrollIntoView({ behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    }, 120);
  };

  const grouped = useMemo(() => {
    const g: Record<"morning" | "afternoon" | "evening", SlotItem[]> = { morning: [], afternoon: [], evening: [] };
    (slots || []).forEach((s) => g[periodOf(s.time)].push(s));
    return g;
  }, [slots]);

  const status = !date
    ? ""
    : slots === null
      ? "Carregando horários…"
      : slotsError
        ? ""
        : slots.length === 0
          ? `Sem horários em ${fmtDateLong(date)}.`
          : `${slots.length} ${slots.length === 1 ? "horário disponível" : "horários disponíveis"} em ${fmtDateLong(date)}.`;

  return (
    <div className="space-y-4">
      {notice && (
        <Alert variant="warning" className="rounded-2xl p-3.5 text-sm">
          {notice}
        </Alert>
      )}

      {/* md: duas colunas; lg (com o resumo ao lado a coluna fica estreita): empilha; xl: duas colunas de novo */}
      <div className="grid gap-4 md:grid-cols-2 md:items-start md:gap-5 lg:grid-cols-1 xl:grid-cols-2">
        <div className="min-w-0 space-y-3">
          <BookingCalendar month={month} today={today} availSet={availSet} loading={avail === null} selected={date} canPrev={canPrev} canNext={canNext} onMonth={goMonth} onPick={pickDate} />
          {availError && (
            <Alert
              variant="error"
              className="rounded-2xl p-3.5 text-sm"
              action={
                <PbButton variant="secondary" size="sm" iconLeft={<RefreshCw />} onClick={() => setRetry((n) => n + 1)}>
                  Tentar de novo
                </PbButton>
              }
            >
              {availError}
            </Alert>
          )}
          {avail !== null && avail.length === 0 && !availError && (
            <EmptyState
              icon={CalendarSearch}
              title="Sem horários neste mês"
              description="Os dias com vaga aparecem destacados no calendário."
              className="rounded-2xl border-stone-200 bg-white py-5"
              action={
                canNext ? (
                  <PbButton variant="secondary" size="sm" onClick={() => goMonth(1)}>
                    Ver o próximo mês
                  </PbButton>
                ) : undefined
              }
            />
          )}
        </div>

        <section ref={timesRef} aria-labelledby="pb-times-title" className="min-w-0 scroll-mt-[88px] lg:max-w-md xl:max-w-none">
          <p role="status" className="sr-only">
            {status}
          </p>
          {!date ? (
            <Card className="flex flex-col items-center px-5 py-9 text-center md:py-14">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--pb-soft)] text-[color:var(--pb-ink)]">
                <CalendarDays className="h-6 w-6" aria-hidden="true" />
              </span>
              <h3 id="pb-times-title" className="mt-3 font-display text-base font-semibold text-stone-900">
                Escolha um dia
              </h3>
              <p className="mt-1 max-w-[16rem] text-sm leading-relaxed text-stone-600">Toque em um dia destacado no calendário para ver os horários livres.</p>
            </Card>
          ) : (
            <Card className="p-4 sm:p-5">
              <h3 id="pb-times-title" className="font-display text-base font-semibold text-stone-900">
                {fmtDateLong(date)}
              </h3>
              <p className="mb-3 text-sm text-stone-600">Escolha o horário de chegada</p>
              {slots === null ? (
                <div className="grid animate-pulse grid-cols-3 gap-2 motion-reduce:animate-none sm:grid-cols-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-3" aria-hidden="true">
                  {Array.from({ length: 9 }).map((_, i) => (
                    <div key={i} className="h-12 rounded-xl bg-stone-100" />
                  ))}
                </div>
              ) : slotsError ? (
                <Alert
                  variant="error"
                  className="rounded-2xl p-3.5 text-sm"
                  action={
                    <PbButton variant="secondary" size="sm" iconLeft={<RefreshCw />} onClick={() => setRetry((n) => n + 1)}>
                      Tentar de novo
                    </PbButton>
                  }
                >
                  {slotsError}
                </Alert>
              ) : slots.length === 0 ? (
                <EmptyState
                  icon={CalendarSearch}
                  title="Sem horários neste dia"
                  description={nextAvailable ? undefined : "Tente outro dia do calendário."}
                  className="rounded-2xl border-stone-200 bg-stone-50/70 py-6"
                  action={
                    nextAvailable ? (
                      <PbButton variant="primary" size="md" wrap onClick={() => pickDate(nextAvailable)}>
                        Próximo dia livre: {fmtDateShort(nextAvailable)}
                      </PbButton>
                    ) : undefined
                  }
                />
              ) : (
                <div className="space-y-4">
                  {(Object.keys(grouped) as (keyof typeof grouped)[]).map((p) => {
                    if (grouped[p].length === 0) return null;
                    const Icon = PERIOD_ICON[p];
                    return (
                      <div key={p} role="group" aria-label={PERIOD_LABEL[p]}>
                        <p className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold text-stone-700">
                          <Icon className="h-4 w-4 text-[color:var(--pb-ink)]" aria-hidden="true" /> {PERIOD_LABEL[p]}
                        </p>
                        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-3">
                          {grouped[p].map((s) => (
                            <PbButton key={s.time} variant="chip" size="lg" selected={time === s.time} aria-pressed={time === s.time} onClick={() => onChange(date, s.time, s)} className="w-full px-0">
                              {s.time}
                            </PbButton>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          )}
        </section>
      </div>
    </div>
  );
}
