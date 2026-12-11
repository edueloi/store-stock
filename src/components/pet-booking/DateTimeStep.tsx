import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarCheck2, CalendarClock, CalendarSearch, MousePointerClick, Moon, RefreshCw, Sun, Sunrise, Zap } from "lucide-react";
import { Alert, EmptyState } from "../ui";
import { petApi } from "./api";
import BookingCalendar from "./BookingCalendar";
import type { PetServiceItem, SlotItem } from "./types";
import { Card, PbButton } from "./ui";
import { cn } from "../../lib/utils";
import { PERIOD_LABEL, addMinutes, fmtDateLong, fmtDateShort, fmtDuration, monthKey, parseYmd, periodOf, todaySP, ymd } from "./utils";

const PERIOD_ICON = { morning: Sunrise, afternoon: Sun, evening: Moon } as const;
// Dois painéis (calendário | horários) a partir de 640px de largura DA PRÓPRIA ETAPA (container query `@min-[640px]`),
// porque a coluna da etapa muda de largura quando o resumo aparece ao lado. As classes ficam escritas por extenso
// (o Tailwind não enxerga nomes montados por texto).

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

interface QuickPick {
  date: string;
  time: string;
  slot: SlotItem;
}

const dayDiff = (date: string, today: Date) => Math.round((parseYmd(date).getTime() - today.getTime()) / 86_400_000);

/** "Hoje", "Amanhã" ou "qui, 17/12". */
function quickLabel(date: string, today: Date) {
  const diff = dayDiff(date, today);
  if (diff === 0) return "Hoje";
  if (diff === 1) return "Amanhã";
  const d = parseYmd(date);
  const wd = d.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "");
  return `${wd}, ${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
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
  const [quick, setQuick] = useState<QuickPick[] | null>(null);
  const [retry, setRetry] = useState(0);
  const userNav = useRef(false);
  const autoCount = useRef(0);
  const calRef = useRef<HTMLDivElement>(null);
  const timesRef = useRef<HTMLElement>(null);
  const dateRef = useRef(date);
  dateRef.current = date;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const lastAllowed = useMemo(() => new Date(today.getFullYear(), today.getMonth(), today.getDate() + (maxAdvanceDays || 60)), [today, maxAdvanceDays]);
  const canPrev = monthKey(month) > monthKey(today);
  const nextMonth = new Date(month.getFullYear(), month.getMonth() + 1, 1);
  const canNext = nextMonth <= lastAllowed;

  // Disponibilidade do mês exibido. No primeiro acesso já deixa o primeiro dia livre selecionado,
  // para o painel de horários nunca ficar vazio esperando um clique.
  useEffect(() => {
    let cancelled = false;
    setAvail(null);
    setAvailError("");
    petApi
      .availability(slug, service.id, monthKey(month), professionalId)
      .then((r) => {
        if (cancelled) return;
        const days = (r.days || []).filter((d) => d.available).map((d) => d.date).sort();
        setAvail(days);
        if (days.length === 0 && !userNav.current && !dateRef.current && autoCount.current < 3 && canNext) {
          // Primeiro acesso: se este mês não tem vaga, pula para o próximo com vaga.
          autoCount.current += 1;
          setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1));
        } else if (days.length > 0 && !userNav.current && !dateRef.current) {
          onChangeRef.current(days[0], "");
        }
      })
      .catch((e) => !cancelled && (setAvail([]), setAvailError(e.message)));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, service.id, professionalId, month, refreshKey, retry]);

  // Horários do dia escolhido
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
        const list = [...(r.slots || [])].sort((a, b) => a.time.localeCompare(b.time));
        setSlots(list);
        if (time && !list.some((s) => s.time === time)) onChange(date, "");
      })
      .catch((e) => !cancelled && (setSlots([]), setSlotsError(e.message)));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, service.id, professionalId, date, refreshKey, retry]);

  // "Primeiros horários livres": os 2 primeiros horários de cada um dos 3 primeiros dias com vaga (independe do mês que o calendário mostra).
  useEffect(() => {
    let cancelled = false;
    setQuick(null);
    (async () => {
      try {
        const todayKey = ymd(today);
        const months = [monthKey(today)];
        const following = new Date(today.getFullYear(), today.getMonth() + 1, 1);
        if (following <= lastAllowed) months.push(monthKey(following));
        const days: string[] = [];
        for (const m of months) {
          const r = await petApi.availability(slug, service.id, m, professionalId);
          (r.days || []).filter((d) => d.available && d.date >= todayKey).forEach((d) => days.push(d.date));
          if (days.length >= 3) break;
        }
        const first = days.sort().slice(0, 3);
        const lists = await Promise.all(
          first.map((d) =>
            petApi
              .slots(slug, service.id, d, professionalId)
              .then((r) => ({ date: d, slots: [...(r.slots || [])].sort((a, b) => a.time.localeCompare(b.time)) }))
              .catch(() => ({ date: d, slots: [] as SlotItem[] }))
          )
        );
        const picks: QuickPick[] = [];
        lists.forEach((l) => l.slots.slice(0, 2).forEach((s) => picks.push({ date: l.date, time: s.time, slot: s })));
        if (!cancelled) setQuick(picks.slice(0, 6));
      } catch {
        if (!cancelled) setQuick([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [slug, service.id, professionalId, refreshKey, retry, today, lastAllowed]);

  const availSet = useMemo(() => new Set(avail || []), [avail]);
  const nextAvailable = useMemo(() => {
    const from = date || ymd(today);
    return (avail || []).filter((d) => d > from)[0] || null;
  }, [avail, date, today]);

  const goMonth = (delta: number) => {
    userNav.current = true;
    setMonth(new Date(month.getFullYear(), month.getMonth() + delta, 1));
  };

  const reducedMotion = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  const pickDate = (d: string) => {
    userNav.current = true;
    onChange(d, "");
    // Com os painéis empilhados (celular) a lista de horários fica abaixo do calendário: leva o olhar até ela.
    setTimeout(() => {
      const cal = calRef.current;
      const times = timesRef.current;
      if (!cal || !times) return;
      const stacked = times.getBoundingClientRect().top > cal.getBoundingClientRect().top + 40;
      if (stacked) times.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" });
    }, 120);
  };

  const pickQuick = (q: QuickPick) => {
    userNav.current = true;
    const d = parseYmd(q.date);
    setMonth(new Date(d.getFullYear(), d.getMonth(), 1));
    onChange(q.date, q.time, q.slot);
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

  const dayDate = date ? parseYmd(date) : null;
  const weekday = dayDate ? dayDate.toLocaleDateString("pt-BR", { weekday: "long" }) : "";
  const dayMonth = dayDate ? dayDate.toLocaleDateString("pt-BR", { day: "numeric", month: "long" }) : "";
  const rel = date ? (dayDiff(date, today) === 0 ? "Hoje" : dayDiff(date, today) === 1 ? "Amanhã" : "") : "";

  const retryAction = (
    <PbButton variant="secondary" size="sm" iconLeft={<RefreshCw />} onClick={() => setRetry((n) => n + 1)}>
      Tentar de novo
    </PbButton>
  );

  return (
    <div className="@container space-y-4">
      {notice && (
        <Alert variant="warning" className="rounded-2xl p-3.5 text-sm">
          {notice}
        </Alert>
      )}

      {/* Atalho: os primeiros horários livres, um toque escolhe dia e hora */}
      {(quick === null || quick.length > 0) && (
        <Card className="p-4 sm:p-5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--pb-soft)] text-[color:var(--pb-ink)]">
              <Zap className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h3 className="font-display text-[15px] font-semibold leading-tight text-stone-900">Primeiros horários livres</h3>
              <p className="text-xs text-stone-600">Quer o mais cedo possível? Toque e já fica escolhido.</p>
            </div>
          </div>
          {quick === null ? (
            <div className="mt-3 flex animate-pulse gap-2 motion-reduce:animate-none" aria-hidden="true">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-14 w-24 shrink-0 rounded-xl bg-stone-100" />
              ))}
            </div>
          ) : (
            <div
              role="group"
              aria-label="Primeiros horários livres"
              className={cn("-mx-1 mt-3 flex snap-x gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", "@min-[640px]:flex-wrap @min-[640px]:overflow-visible")}
            >
              {quick.map((q) => {
                const sel = date === q.date && time === q.time;
                return (
                  <PbButton
                    key={`${q.date}-${q.time}`}
                    variant="chip"
                    size="md"
                    wrap
                    selected={sel}
                    aria-pressed={sel}
                    aria-label={`${quickLabel(q.date, today)}, ${fmtDateLong(q.date)} às ${q.time}`}
                    onClick={() => pickQuick(q)}
                    className="min-h-14 min-w-[6.25rem] shrink-0 snap-start px-3"
                  >
                    <span className="flex flex-col items-center leading-tight">
                      <span className={cn("text-[11px] font-semibold uppercase tracking-wide", sel ? "opacity-90" : "text-stone-500")}>{quickLabel(q.date, today)}</span>
                      <span className="text-[17px] font-bold tabular-nums">{q.time}</span>
                    </span>
                  </PbButton>
                );
              })}
            </div>
          )}
        </Card>
      )}

      <Card className="overflow-hidden">
        <div className={cn("grid", "@min-[640px]:grid-cols-2")}>
          {/* Calendário */}
          <div ref={calRef} className="min-w-0 p-4 sm:p-5">
            <BookingCalendar month={month} today={today} availSet={availSet} loading={avail === null} selected={date} canPrev={canPrev} canNext={canNext} onMonth={goMonth} onPick={pickDate} />
            {availError && (
              <Alert variant="error" className="mt-3 rounded-2xl p-3.5 text-sm" action={retryAction}>
                {availError}
              </Alert>
            )}
            {avail !== null && avail.length === 0 && !availError && (
              <EmptyState
                icon={CalendarSearch}
                title="Sem horários neste mês"
                description="Os dias com vaga aparecem destacados no calendário."
                className="mt-3 rounded-2xl border-stone-200 bg-white py-5"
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

          {/* Horários do dia */}
          <section ref={timesRef} aria-labelledby="pb-times-title" className={cn("min-w-0 scroll-mt-[88px] border-t border-stone-200/80 bg-stone-50/70 p-4 sm:p-5", "@min-[640px]:border-l @min-[640px]:border-t-0")}>
            <p role="status" className="sr-only">
              {status}
            </p>
            {!date ? (
              avail === null ? (
                <div className="animate-pulse space-y-3 motion-reduce:animate-none" aria-hidden="true">
                  <div className="h-6 w-40 rounded-lg bg-stone-200/70" />
                  <div className="grid grid-cols-[repeat(auto-fill,minmax(84px,1fr))] gap-2">
                    {Array.from({ length: 6 }).map((_, i) => (
                      <div key={i} className="h-11 rounded-xl bg-stone-200/60" />
                    ))}
                  </div>
                </div>
              ) : (
                <div className="flex h-full min-h-48 flex-col items-center justify-center text-center">
                  <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--pb-soft)] text-[color:var(--pb-ink)]">
                    <MousePointerClick className="h-6 w-6" aria-hidden="true" />
                  </span>
                  <h3 id="pb-times-title" className="mt-3 font-display text-base font-semibold text-stone-900">
                    Escolha um dia
                  </h3>
                  <p className="mt-1 max-w-[16rem] text-sm leading-relaxed text-stone-600">Toque em um dia destacado no calendário para ver os horários livres.</p>
                </div>
              )
            ) : (
              <>
                <div className="mb-4 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">{weekday}</p>
                    <h3 id="pb-times-title" className="font-display text-xl font-semibold leading-tight tracking-tight text-stone-900">
                      {dayMonth}
                    </h3>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    {rel && <span className="rounded-full bg-[var(--pb-soft)] px-2.5 py-0.5 text-xs font-semibold text-[color:var(--pb-ink)]">{rel}</span>}
                    {slots && slots.length > 0 && (
                      <span className="text-xs text-stone-600">
                        {slots.length} {slots.length === 1 ? "horário livre" : "horários livres"}
                      </span>
                    )}
                  </div>
                </div>

                {slots === null ? (
                  <div className="grid animate-pulse grid-cols-[repeat(auto-fill,minmax(84px,1fr))] gap-2 motion-reduce:animate-none" aria-hidden="true">
                    {Array.from({ length: 9 }).map((_, i) => (
                      <div key={i} className="h-11 rounded-xl bg-stone-200/60" />
                    ))}
                  </div>
                ) : slotsError ? (
                  <Alert variant="error" className="rounded-2xl p-3.5 text-sm" action={retryAction}>
                    {slotsError}
                  </Alert>
                ) : slots.length === 0 ? (
                  <EmptyState
                    icon={CalendarSearch}
                    title="Sem horários neste dia"
                    description={nextAvailable ? undefined : "Tente outro dia do calendário."}
                    className="rounded-2xl border-stone-200 bg-white py-6"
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
                          <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-stone-600">
                            <Icon className="h-4 w-4 text-[color:var(--pb-ink)]" aria-hidden="true" /> {PERIOD_LABEL[p]}
                            <span className="font-medium normal-case tracking-normal text-stone-500">· {grouped[p].length}</span>
                          </p>
                          <div className="grid grid-cols-[repeat(auto-fill,minmax(84px,1fr))] gap-2">
                            {grouped[p].map((s) => (
                              <PbButton key={s.time} variant="chip" size="md" selected={time === s.time} aria-pressed={time === s.time} onClick={() => onChange(date, s.time, s)} className="w-full px-0 text-base">
                                {s.time}
                              </PbButton>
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

        {/* Resumo da escolha, dentro do cartão */}
        <div
          aria-live="polite"
          className={cn(
            "flex items-center gap-3 border-t px-4 py-3 sm:px-5",
            date && time ? "border-[var(--pb-softer)] bg-[var(--pb-soft)]" : "border-stone-200/80 bg-white"
          )}
        >
          <span
            className={cn(
              "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
              date && time ? "bg-[var(--pb-solid)] text-[color:var(--pb-on)]" : "bg-stone-100 text-stone-500"
            )}
          >
            {date && time ? <CalendarCheck2 className="h-5 w-5" aria-hidden="true" /> : <CalendarClock className="h-5 w-5" aria-hidden="true" />}
          </span>
          {date && time ? (
            <p className="min-w-0 text-sm leading-snug text-stone-700">
              <span className="font-semibold text-stone-900">{fmtDateLong(date)}</span> às <span className="font-semibold text-stone-900">{time}</span>
              <span className="block text-xs text-stone-600">
                Duração {fmtDuration(service.duration_min)} · termina por volta das {addMinutes(time, service.duration_min)}
              </span>
            </p>
          ) : (
            <p className="text-sm text-stone-600">{date ? "Agora escolha um horário para continuar." : "Escolha um dia e um horário para continuar."}</p>
          )}
        </div>
      </Card>
    </div>
  );
}
