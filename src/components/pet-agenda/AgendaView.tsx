import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, CalendarPlus, CalendarRange, ChevronDown, ChevronLeft, ChevronRight, Clock3, Hourglass, List, Lock, LockOpen, TrendingUp } from "lucide-react";
import { Badge, Button, ConfirmModal, DatePicker, FilterLine, FilterLineSection, FilterLineSegmented, IconButton, SectionTitle, StatCard, StatGrid, useToast } from "../ui";
import { api, addDays, dowOf, errMsg, spDate, spTime, todayStr, weekStart } from "./api";
import { useSearchParams } from "react-router-dom";
import type { PetAppointment, PetPatient, PetProfessional, PetService, ScheduleSettings, Summary, TimeOff, TimeRange } from "./types";
import DayGrid from "./DayGrid";
import WeekGrid from "./WeekGrid";
import ListView from "./ListView";
import ApptDetailModal from "./ApptDetailModal";
import RescheduleModal from "./RescheduleModal";
import NewAppointmentModal from "./NewAppointmentModal";
import RecordModal from "./RecordModal";
import BlockModal from "./BlockModal";
import SlotActionModal from "./SlotActionModal";
import GettingStarted from "./GettingStarted";
import { PageError, Skeleton, fmtDayLong, fmtDayMonth, fmtMoney, fmtMonthName, fmtRelDay, fmtWeekRange, fmtMinutes, plural } from "./shared";

type View = "day" | "week" | "list";
const VIEWS = [
  { value: "day" as View, label: "Dia", icon: <CalendarDays size={14} /> },
  { value: "week" as View, label: "Semana", icon: <CalendarRange size={14} /> },
  { value: "list" as View, label: "Lista", icon: <List size={14} /> },
];
const FALLBACK_HOURS: TimeRange[] = [{ start: "08:00", end: "18:00" }];

export default function AgendaView() {
  const [view, setView] = useState<View>("day");
  const [date, setDate] = useState(todayStr());
  const [appts, setAppts] = useState<PetAppointment[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [services, setServices] = useState<PetService[] | null>(null);
  const [professionals, setProfessionals] = useState<PetProfessional[] | null>(null);
  const [settings, setSettings] = useState<ScheduleSettings | null>(null);
  const [settingsFailed, setSettingsFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [detail, setDetail] = useState<PetAppointment | null>(null);
  const [resched, setResched] = useState<PetAppointment | null>(null);
  const [creating, setCreating] = useState<{ time?: string; prof?: number | null; patient?: PetPatient | null } | null>(null);
  const [timeOffs, setTimeOffs] = useState<TimeOff[]>([]);
  const [recording, setRecording] = useState<PetAppointment | null>(null);
  const [slot, setSlot] = useState<{ minute: number; prof: number | null } | null>(null);
  const [blocking, setBlocking] = useState<{ minute: number; prof: number | null } | null>(null);
  const [freeing, setFreeing] = useState<TimeOff | null>(null);
  const [dayAsk, setDayAsk] = useState(false);
  const [dayBusy, setDayBusy] = useState(false);
  const toast = useToast();
  const reqId = useRef(0);

  const range = useMemo(() => {
    if (view === "day") return { from: date, to: date };
    if (view === "week") { const s = weekStart(date); return { from: s, to: addDays(s, 6) }; }
    return { from: date, to: addDays(date, 30) };
  }, [view, date]);

  const load = useCallback(async () => {
    const id = ++reqId.current;
    setLoading(true); setError("");
    try {
      const [list, sum, offs] = await Promise.all([
        api<PetAppointment[]>(`/appointments?from=${range.from}&to=${range.to}`),
        api<Summary>(`/summary?date=${todayStr()}`).catch(() => null),
        api<TimeOff[]>("/time-off").catch(() => [] as TimeOff[]),
      ]);
      if (id !== reqId.current) return;
      setAppts(Array.isArray(list) ? list : []);
      setSummary(sum);
      setTimeOffs(Array.isArray(offs) ? offs.filter((o) => spDate(o.end_at) >= range.from && spDate(o.start_at) <= range.to) : []);
    } catch (e) { if (id === reqId.current) setError(errMsg(e)); } finally { if (id === reqId.current) setLoading(false); }
  }, [range.from, range.to]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    api<PetService[]>("/services").then((d) => setServices(Array.isArray(d) ? d : [])).catch(() => setServices([]));
    api<PetProfessional[]>("/professionals").then((d) => setProfessionals(Array.isArray(d) ? d : [])).catch(() => setProfessionals([]));
    api<ScheduleSettings>("/settings").then(setSettings).catch(() => setSettingsFailed(true));
  }, []);
  // "Agendar" em Pets e tutores chega aqui com ?novo=1&pet=<id>: abre o novo agendamento já com o pet escolhido.
  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    if (searchParams.get("novo") !== "1") return;
    const petId = Number(searchParams.get("pet"));
    const clear = () => setSearchParams({}, { replace: true });
    if (!petId) { setCreating({}); clear(); return; }
    let alive = true;
    api<PetPatient>(`/pets/${petId}`)
      .then((p) => { if (alive) setCreating({ patient: p }); })
      .catch(() => { if (alive) setCreating({}); })
      .finally(() => { if (alive) clear(); });
    return () => { alive = false; };
  }, [searchParams, setSearchParams]);
  // Mantém o detalhe aberto sincronizado depois de uma ação (o stepper avança sozinho).
  useEffect(() => { setDetail((d) => (d ? appts.find((a) => a.id === d.id) ?? d : d)); }, [appts]);

  const step = view === "week" ? 7 : 1;
  const today = todayStr();
  const hours: TimeRange[] = settings ? settings.weekly_hours?.[String(dowOf(date))] ?? [] : settingsFailed ? FALLBACK_HOURS : [];
  const hoursReady = !!settings || settingsFailed;
  const dayOffs = timeOffs.filter((o) => spDate(o.start_at) <= date && spDate(o.end_at) >= date);
  const dayClosed = hours.length > 0 && dayOffs.some((o) => !o.professional_id && spTime(o.start_at) <= hours[0].start && (spDate(o.end_at) > date || spTime(o.end_at) >= hours[hours.length - 1].end));
  const activeProfs = (professionals ?? []).filter((p) => p.is_active);
  const next = summary?.next?.[0];
  const nextDay = next ? spDate(next.start_at) : "";
  const nextWhen = next ? `${next.patient?.pet_name ?? ""}${nextDay !== today ? ` · ${fmtRelDay(nextDay)?.toLowerCase() ?? fmtDayMonth(nextDay)}` : ""}` : "nenhum agendado";
  const firstLoad = loading && appts.length === 0 && !error;

  const toggleDay = async () => {
    setDayBusy(true);
    try {
      if (dayClosed) await api(`/time-off/day?date=${date}`, { method: "DELETE" });
      else await api("/time-off/day", { method: "POST", body: { date, reason: "Loja fechada" } });
      toast.success(dayClosed ? "Dia reaberto." : "Dia fechado."); setDayAsk(false); void load();
    } catch (e) { toast.error(errMsg(e)); } finally { setDayBusy(false); }
  };
  const free = async () => {
    if (!freeing) return;
    try { await api(`/time-off/${freeing.id}`, { method: "DELETE" }); toast.success("Horário liberado."); setFreeing(null); void load(); } catch (e) { toast.error(errMsg(e)); }
  };
  const openResched = (a: PetAppointment) => { setDetail(null); setResched(a); };
  const openRecord = (a: PetAppointment) => { setDetail(null); setRecording(a); };
  const slotProf = slot?.prof ? professionals?.find((p) => p.id === slot.prof)?.name : undefined;

  const label = view === "week" ? fmtWeekRange(range.from, range.to) : view === "list" ? `A partir de ${fmtDayMonth(date)}` : fmtDayLong(date);
  const isTodayView = view === "day" && date === today;

  return (
    <div className="space-y-4">
      <SectionTitle icon={CalendarDays} title="Agenda" description="Atendimentos, horários livres e bloqueios em um só lugar"
        action={
          <>
            {view === "day" && hours.length > 0 && (
              <Button size="sm" variant="outline" className="flex-1 sm:flex-none" iconLeft={dayClosed ? <LockOpen size={14} /> : <Lock size={14} />} loading={dayBusy} onClick={() => (dayClosed ? void toggleDay() : setDayAsk(true))}>{dayClosed ? "Reabrir o dia" : "Fechar o dia"}</Button>
            )}
            <Button size="sm" className="flex-1 sm:flex-none" iconLeft={<CalendarPlus size={14} />} onClick={() => setCreating({})}>Novo agendamento</Button>
          </>
        } />

      <GettingStarted services={services} professionals={professionals} settings={settings} />

      <StatGrid cols={4}>
        <StatCard title="Hoje" value={summary?.today.total ?? "–"} icon={CalendarDays} color="info" description={summary ? `${summary.today.done} concluído${summary.today.done === 1 ? "" : "s"}` : undefined} />
        <StatCard title="Pendentes" value={summary?.today.pending ?? "–"} icon={Hourglass} color="warning" description="a confirmar hoje" />
        <StatCard title="Próximo" value={next ? spTime(next.start_at) : "–"} icon={Clock3} color="purple" description={nextWhen} />
        <StatCard title="Faturamento do mês" value={fmtMoney(summary?.revenue_month)} icon={TrendingUp} color="success" description={`em ${fmtMonthName(today)}`} />
      </StatGrid>

      <FilterLine>
        <FilterLineSection wrap>
          <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-0.5">
            <IconButton size="sm" aria-label={view === "week" ? "Semana anterior" : "Dia anterior"} onClick={() => setDate(addDays(date, -step))}><ChevronLeft size={15} /></IconButton>
            {date !== today && <Button size="sm" variant="ghost" onClick={() => setDate(today)}>Hoje</Button>}
            <IconButton size="sm" aria-label={view === "week" ? "Próxima semana" : "Próximo dia"} onClick={() => setDate(addDays(date, step))}><ChevronRight size={15} /></IconButton>
          </div>
          <div className="min-w-0 flex-1 xl:flex-none">
            <DatePicker value={date} onChange={(v) => v && setDate(v)}
              renderTrigger={() => (
                <Button variant="ghost" size="sm" className="h-9 max-w-full px-2 text-[13px]" aria-label={`Escolher data. Mostrando ${label}`} iconRight={<ChevronDown size={14} className="text-slate-400" />}>
                  <span className="truncate">{label}</span>{isTodayView && <Badge color="primary" className="ml-1 hidden sm:inline-flex">Hoje</Badge>}
                </Button>
              )} />
          </div>
        </FilterLineSection>
        <FilterLineSection align="right">
          <FilterLineSegmented<View> value={view} onChange={setView} options={VIEWS} />
        </FilterLineSection>
      </FilterLine>

      {error ? (
        <PageError title="Não foi possível carregar a agenda" message={error} onRetry={load} />
      ) : firstLoad || (view === "day" && !hoursReady) ? (
        <div role="status" aria-label="Carregando a agenda" aria-busy="true" className="space-y-2"><Skeleton className="h-12 border border-slate-200" /><Skeleton className="h-24 border border-slate-200" /><Skeleton className="h-24 border border-slate-200" /><Skeleton className="h-24 border border-slate-200" /></div>
      ) : (
        <div aria-busy={loading} className={loading ? "opacity-60 transition-opacity" : "transition-opacity"}>
          {view === "day" ? (
            <DayGrid appts={appts} professionals={activeProfs} hours={hours} date={date} timeOffs={dayOffs} loading={loading}
              onOpen={setDetail} onSlot={(minute, prof) => setSlot({ minute, prof })} onFree={setFreeing} onChanged={load} onReschedule={openResched} onRecord={openRecord} onNew={() => setCreating({})} />
          ) : view === "week" ? (
            <WeekGrid start={range.from} appts={appts} timeOffs={timeOffs} onFree={setFreeing} onOpen={setDetail} onDay={(d) => { setDate(d); setView("day"); }}
              onChanged={load} onReschedule={openResched} onRecord={openRecord} onNew={() => setCreating({})} />
          ) : (
            <ListView appts={appts} onOpen={setDetail} onChanged={load} onReschedule={openResched} onRecord={openRecord} onNew={() => setCreating({})} />
          )}
        </div>
      )}
      {view === "day" && !loading && !error && appts.length > 0 && <p className="text-center text-xs text-slate-500">{plural(appts.filter((a) => a.status !== "cancelled").length, "atendimento", "atendimentos")} neste dia.</p>}

      {detail && <ApptDetailModal appt={detail} onClose={() => setDetail(null)} onChanged={load} onReschedule={openResched} onRecord={openRecord} />}
      {resched && <RescheduleModal appt={resched} onClose={() => setResched(null)} onDone={() => { setResched(null); void load(); }} />}
      {recording && <RecordModal appt={recording} onClose={() => setRecording(null)} onSaved={() => { setRecording(null); void load(); }} />}
      {slot && !blocking && !creating && (
        <SlotActionModal date={date} minute={slot.minute} professionalName={slotProf} onClose={() => setSlot(null)}
          onNew={() => { setCreating({ time: fmtMinutes(slot.minute), prof: slot.prof }); setSlot(null); }} onBlock={() => { setBlocking(slot); setSlot(null); }} />
      )}
      {blocking && <BlockModal date={date} minute={blocking.minute} professionalId={blocking.prof} pros={activeProfs} onClose={() => setBlocking(null)} onSaved={() => { setBlocking(null); void load(); }} />}
      {creating && <NewAppointmentModal date={date < today ? today : date} services={services ?? []} professionals={professionals ?? []} initialTime={creating.time} initialProfessionalId={creating.prof ?? null} initialPatient={creating.patient ?? null}
        onClose={() => setCreating(null)} onDone={(d) => { setCreating(null); setDate(d); void load(); }} />}
      <ConfirmModal isOpen={!!freeing} onClose={() => setFreeing(null)} onConfirm={free} variant="primary" title="Liberar horário?" confirmLabel="Liberar"
        message={freeing ? `${freeing.reason || "Bloqueio"}: ${spTime(freeing.start_at)} às ${spTime(freeing.end_at)}. O período volta a ficar disponível para agendamento.` : ""} />
      <ConfirmModal isOpen={dayAsk} onClose={() => setDayAsk(false)} onConfirm={() => void toggleDay()} loading={dayBusy} variant="danger" title="Fechar o dia?" confirmLabel="Fechar o dia"
        message={`Ninguém conseguirá agendar para ${fmtDayLong(date)}. Atendimentos já marcados continuam na agenda e você pode reabrir o dia quando quiser.`} />
    </div>
  );
}
