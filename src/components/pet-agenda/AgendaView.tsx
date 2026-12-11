import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarDays, CalendarPlus, ChevronLeft, ChevronRight, Clock3, Hourglass, TrendingUp, PawPrint, Lock, LockOpen } from "lucide-react";
import { ConfirmModal, Button, EmptyState, IconButton, useToast } from "../ui";
import { api, addDays, dowOf, errMsg, fmtLong, fmtShort, money, spDate, spTime, todayStr, weekStart } from "./api";
import type { PetAppointment, PetProfessional, PetService, ScheduleSettings, Summary, TimeOff } from "./types";
import DayGrid from "./DayGrid";
import WeekGrid from "./WeekGrid";
import ListView from "./ListView";
import ApptDetailModal from "./ApptDetailModal";
import RescheduleModal from "./RescheduleModal";
import NewAppointmentModal from "./NewAppointmentModal";
import RecordModal from "./RecordModal";
import BlockModal from "./BlockModal";

type View = "day" | "week" | "list";
const VIEWS: { id: View; label: string }[] = [{ id: "day", label: "Dia" }, { id: "week", label: "Semana" }, { id: "list", label: "Lista" }];

function Kpi({ icon, label, value, sub, tone }: { icon: React.ReactNode; label: string; value: React.ReactNode; sub?: string; tone: string }) {
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
      <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${tone}`}>{icon}</span>
      <div className="min-w-0"><p className="truncate text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</p><p className="truncate text-xl font-extrabold leading-tight text-slate-900">{value}</p>{sub && <p className="truncate text-xs text-slate-500">{sub}</p>}</div>
    </div>
  );
}

export default function AgendaView() {
  const [view, setView] = useState<View>(() => (window.innerWidth < 640 ? "list" : "day"));
  const [date, setDate] = useState(todayStr());
  const [appts, setAppts] = useState<PetAppointment[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [services, setServices] = useState<PetService[]>([]);
  const [professionals, setProfessionals] = useState<PetProfessional[]>([]);
  const [settings, setSettings] = useState<ScheduleSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [detail, setDetail] = useState<PetAppointment | null>(null);
  const [resched, setResched] = useState<PetAppointment | null>(null);
  const [creating, setCreating] = useState(false);
  const toast = useToast();
  const [timeOffs, setTimeOffs] = useState<TimeOff[]>([]);
  const [recording, setRecording] = useState<PetAppointment | null>(null);
  const [blocking, setBlocking] = useState<{ minute: number; prof: number | null } | null>(null);
  const [freeing, setFreeing] = useState<TimeOff | null>(null);
  const [dayBusy, setDayBusy] = useState(false);

  const range = useMemo(() => {
    if (view === "day") return { from: date, to: date };
    if (view === "week") { const s = weekStart(date); return { from: s, to: addDays(s, 6) }; }
    return { from: date, to: addDays(date, 30) };
  }, [view, date]);

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const [list, sum, offs] = await Promise.all([
        api<PetAppointment[]>(`/appointments?from=${range.from}&to=${range.to}`),
        api<Summary>(`/summary?date=${todayStr()}`).catch(() => null),
        api<TimeOff[]>("/time-off").catch(() => [] as TimeOff[]),
      ]);
      setAppts(Array.isArray(list) ? list : []);
      setSummary(sum);
      setTimeOffs(Array.isArray(offs) ? offs.filter((o) => spDate(o.end_at) >= range.from && spDate(o.start_at) <= range.to) : []);
    } catch (e) { setError(errMsg(e)); } finally { setLoading(false); }
  }, [range.from, range.to]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    api<PetService[]>("/services").then((d) => setServices(Array.isArray(d) ? d : [])).catch(() => {});
    api<PetProfessional[]>("/professionals").then((d) => setProfessionals(Array.isArray(d) ? d : [])).catch(() => {});
    api<ScheduleSettings>("/settings").then(setSettings).catch(() => {});
  }, []);

  const step = view === "week" ? 7 : 1;
  const title = view === "week" ? `${fmtShort(range.from)} a ${fmtShort(range.to)}` : fmtLong(date);
  const next = summary?.next?.[0];
  const hours = settings?.weekly_hours?.[String(dowOf(date))] ?? [];
  const dayOffs = timeOffs.filter((o) => spDate(o.start_at) <= date && spDate(o.end_at) >= date);
  const dayClosed = hours.length > 0 && dayOffs.some((o) => !o.professional_id && spTime(o.start_at) <= hours[0].start && (spDate(o.end_at) > date || spTime(o.end_at) >= hours[hours.length - 1].end));
  const toggleDay = async () => {
    setDayBusy(true);
    try {
      if (dayClosed) await api(`/time-off/day?date=${date}`, { method: "DELETE" });
      else await api("/time-off/day", { method: "POST", body: { date, reason: "Loja fechada" } });
      toast.success(dayClosed ? "Dia reaberto." : "Dia fechado."); void load();
    } catch (e) { toast.error(errMsg(e)); } finally { setDayBusy(false); }
  };
  const free = async () => {
    if (!freeing) return;
    try { await api(`/time-off/${freeing.id}`, { method: "DELETE" }); toast.success("Horário liberado."); setFreeing(null); void load(); } catch (e) { toast.error(errMsg(e)); }
  };
  const afterChange = () => { setDetail(null); void load(); };
  const openResched = (a: PetAppointment) => { setDetail(null); setResched(a); };
  const visibleCount = appts.filter((a) => a.status !== "cancelled").length;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <Kpi icon={<CalendarDays size={20} />} tone="bg-blue-100 text-blue-700" label="Hoje" value={summary?.today.total ?? "–"} sub={summary ? `${summary.today.done} concluído(s)` : undefined} />
        <Kpi icon={<Hourglass size={20} />} tone="bg-amber-100 text-amber-700" label="Pendentes" value={summary?.today.pending ?? "–"} sub="aguardando confirmação" />
        <Kpi icon={<Clock3 size={20} />} tone="bg-violet-100 text-violet-700" label="Próximo" value={next ? spTime(next.start_at) : "–"} sub={next ? `${next.patient?.pet_name ?? ""}${spDate(next.start_at) !== todayStr() ? " · " + fmtShort(spDate(next.start_at)) : ""}` : "nenhum agendado"} />
        <Kpi icon={<TrendingUp size={20} />} tone="bg-emerald-100 text-emerald-700" label="Faturamento do mês" value={money(summary?.revenue_month)} />
      </div>

      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-2">
          <IconButton aria-label="Anterior" variant="outline" onClick={() => setDate(addDays(date, -step))}><ChevronLeft size={18} /></IconButton>
          <Button variant="outline" onClick={() => setDate(todayStr())} disabled={date === todayStr()}>Hoje</Button>
          <IconButton aria-label="Próximo" variant="outline" onClick={() => setDate(addDays(date, step))}><ChevronRight size={18} /></IconButton>
          <h2 className="ml-1 min-w-0 flex-1 truncate text-base font-bold capitalize text-slate-800 sm:text-lg">{view === "list" ? `A partir de ${fmtShort(date)}` : title}</h2>
        </div>
        <div className="flex items-center justify-between gap-2">
          <div role="tablist" aria-label="Visualização" className="inline-flex rounded-xl bg-slate-100 p-1">
            {VIEWS.map((v) => (
              <button key={v.id} role="tab" aria-selected={view === v.id} type="button" onClick={() => setView(v.id)}
                className={`rounded-lg px-4 py-1.5 text-sm font-semibold transition ${view === v.id ? "bg-white text-blue-700 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}>{v.label}</button>
            ))}
          </div>
          <div className="flex gap-2">
            {view === "day" && <Button variant="outline" iconLeft={dayClosed ? <LockOpen size={16} /> : <Lock size={16} />} loading={dayBusy} onClick={toggleDay}><span className="hidden sm:inline">{dayClosed ? "Reabrir o dia" : "Fechar o dia"}</span><span className="sm:hidden">{dayClosed ? "Reabrir" : "Fechar"}</span></Button>}
            <Button iconLeft={<CalendarPlus size={16} />} onClick={() => setCreating(true)}>Novo agendamento</Button>
          </div>
        </div>
      </div>

      {error ? (
        <EmptyState title="Não foi possível carregar a agenda" description={error} action={<Button onClick={load}>Tentar novamente</Button>} />
      ) : loading && appts.length === 0 ? (
        <div className="space-y-2" aria-busy="true">{[0, 1, 2, 3].map((i) => <div key={i} className="h-20 animate-pulse rounded-2xl bg-slate-100" />)}</div>
      ) : view === "day" ? (
        <DayGrid appts={appts} professionals={professionals} hours={hours} date={date} timeOffs={dayOffs} onOpen={setDetail} onSlot={(minute, prof) => setBlocking({ minute, prof })} onFree={setFreeing} />
      ) : view === "week" ? (
        <WeekGrid start={range.from} appts={appts} timeOffs={timeOffs} onFree={setFreeing} onOpen={setDetail} onDay={(d) => { setDate(d); setView("day"); }} />
      ) : visibleCount === 0 && appts.length === 0 ? (
        <EmptyState icon={PawPrint} title="Nenhum agendamento por aqui" description="Quando alguém agendar pela página pública ou você criar um horário, ele aparece nesta lista." action={<Button onClick={() => setCreating(true)}>Novo agendamento</Button>} />
      ) : (
        <ListView appts={appts} onOpen={setDetail} onChanged={load} onReschedule={setResched} onRecord={setRecording} />
      )}
      {view === "day" && !loading && !error && <p className="text-center text-xs text-slate-400">{visibleCount === 0 ? "Nenhum atendimento neste dia. " : ""}Toque em um espaço vazio da grade para ocupar o horário.</p>}

      {detail && <ApptDetailModal appt={detail} onClose={() => setDetail(null)} onChanged={afterChange} onReschedule={openResched} onRecord={(a) => { setDetail(null); setRecording(a); }} />}
      {resched && <RescheduleModal appt={resched} onClose={() => setResched(null)} onDone={() => { setResched(null); void load(); }} />}
      {recording && <RecordModal appt={recording} onClose={() => setRecording(null)} onSaved={() => { setRecording(null); void load(); }} />}
      {blocking && <BlockModal date={date} minute={blocking.minute} professionalId={blocking.prof} pros={professionals.filter((p) => p.is_active)} onClose={() => setBlocking(null)} onSaved={() => { setBlocking(null); void load(); }} />}
      <ConfirmModal isOpen={!!freeing} onClose={() => setFreeing(null)} onConfirm={free} variant="primary" title="Liberar horário?" message={freeing ? `${freeing.reason || "Bloqueio"}: ${spTime(freeing.start_at)} às ${spTime(freeing.end_at)}. O período volta a ficar disponível para agendamento.` : ""} confirmLabel="Liberar" />
      {creating && <NewAppointmentModal date={date < todayStr() ? todayStr() : date} services={services} professionals={professionals} onClose={() => setCreating(false)} onDone={(d) => { setCreating(false); setDate(d); void load(); }} />}
    </div>
  );
}
