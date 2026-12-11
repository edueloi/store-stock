// Folgas e bloqueios: lista em cards, atalhos (feriado, almoço, curso, férias) e modal de cadastro. Usado por SchedulePage.
import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarOff, GraduationCap, PartyPopper, Plane, Plus, RotateCcw, Trash2, UtensilsCrossed, type LucideIcon } from "lucide-react";
import { Alert, Badge, Button, ConfirmModal, DatePicker, EmptyState, FilterLineSegmented, IconButton, Input, Modal, ModalFooter, PanelCard, Select, useToast } from "../ui";
import { addDays, api, dowOf, errMsg, fmtLong, fmtShort, spDate, spLocalToIso, spTime, todayStr } from "./api";
import { TimeSelect, getDay } from "./ScheduleWeeklyHours";
import { ConfigLoadError } from "./ConfigShared";
import type { PetAppointment, PetProfessional, TimeOff, WeeklyHours } from "./types";

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const FREE_STATUSES = ["cancelled", "no_show"];

type Kind = "days" | "hours";
interface Preset { key: string; label: string; icon: LucideIcon; reason: string; kind: Kind; days?: number; from?: string; to?: string }

const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);

function describe(o: TimeOff) {
  const startDate = spDate(o.start_at);
  const startT = spTime(o.start_at);
  let endDate = spDate(o.end_at);
  const endT = spTime(o.end_at);
  const endsAtMidnight = endT === "00:00" && endDate > startDate;
  if (endsAtMidnight) endDate = addDays(endDate, -1);
  const allDay = startT === "00:00" && (endT >= "23:59" || endsAtMidnight);
  const sameDay = endDate === startDate;
  const [, m, d] = startDate.split("-").map(Number);
  const dateText = sameDay ? fmtLong(startDate) : `${fmtShort(startDate)} a ${fmtShort(endDate)} · ${daysBetween(startDate, endDate) + 1} dias`;
  const timeText = allDay ? "Dia inteiro" : sameDay ? `Das ${startT} às ${endT}` : `De ${fmtShort(startDate)} ${startT} até ${fmtShort(endDate)} ${endT}`;
  return { startDate, endDate, allDay, sameDay, month: MONTHS[m - 1], day: d, dateText, timeText };
}

function relative(o: TimeOff, startDate: string) {
  const now = Date.now();
  const s = Date.parse(o.start_at), e = Date.parse(o.end_at);
  if (e <= now) return { past: true, label: "Encerrada", color: "default" as const };
  if (s <= now) return { past: false, label: "Em andamento", color: "success" as const, dot: true };
  const n = daysBetween(todayStr(), startDate);
  if (n <= 0) return { past: false, label: "Hoje", color: "primary" as const };
  if (n === 1) return { past: false, label: "Amanhã", color: "primary" as const };
  return { past: false, label: `Em ${n} dias`, color: "default" as const };
}

// ---------------------------------------------------------------- modal

interface Draft { who: string; kind: Kind; from: string | null; to: string | null; day: string | null; tStart: string; tEnd: string; reason: string }

function TimeOffModal({ pros, preset, onClose, onSaved }: { pros: PetProfessional[]; preset: Preset | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const today = todayStr();
  const [d, setD] = useState<Draft>(() => {
    const from = preset?.from && preset.kind === "days" ? preset.from : today;
    return {
      who: "", kind: preset?.kind ?? "days", from, to: preset?.days ? addDays(from, preset.days - 1) : from, day: today,
      tStart: preset?.kind === "hours" && preset.from ? preset.from : "12:00", tEnd: preset?.kind === "hours" && preset.to ? preset.to : "13:00", reason: preset?.reason ?? "",
    };
  });
  const [saving, setSaving] = useState(false);
  const [conflicts, setConflicts] = useState(0);
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));

  const range = useMemo(() => {
    if (d.kind === "days") return d.from && d.to && d.to >= d.from ? { s: `${d.from}T00:00`, e: `${d.to}T23:59`, from: d.from, to: d.to } : null;
    return d.day && d.tEnd > d.tStart ? { s: `${d.day}T${d.tStart}`, e: `${d.day}T${d.tEnd}`, from: d.day, to: d.day } : null;
  }, [d.kind, d.from, d.to, d.day, d.tStart, d.tEnd]);

  // Avisa quando já existem agendamentos no período (eles não são cancelados sozinhos).
  useEffect(() => {
    setConflicts(0);
    if (!range) return;
    let alive = true;
    const t = setTimeout(() => {
      api<PetAppointment[]>(`/appointments?from=${range.from}&to=${range.to}`).then((list) => {
        if (!alive || !Array.isArray(list)) return;
        const a = Date.parse(spLocalToIso(range.s)), b = Date.parse(spLocalToIso(range.e));
        setConflicts(list.filter((x) =>
          !FREE_STATUSES.includes(x.status) && (!d.who || String(x.professional_id ?? "") === d.who) &&
          Date.parse(x.start_at) < b && Date.parse(x.end_at) > a).length);
      }).catch(() => {});
    }, 350);
    return () => { alive = false; clearTimeout(t); };
  }, [range, d.who]);

  const save = async () => {
    if (!range) return;
    setSaving(true);
    try {
      await api("/time-off", { method: "POST", body: { professional_id: d.who ? Number(d.who) : null, start_at: spLocalToIso(range.s), end_at: spLocalToIso(range.e), reason: d.reason.trim() || null } });
      toast.success("Folga registrada. Esses horários saem da página de agendamento.");
      onSaved();
    } catch (e) { toast.error(errMsg(e)); } finally { setSaving(false); }
  };

  const dateError = d.kind === "days" ? (d.from && d.to && d.to < d.from ? "A data final deve ser igual ou depois da inicial." : undefined) : (d.tEnd <= d.tStart ? "O horário final deve ser depois do inicial." : undefined);

  return (
    <Modal isOpen onClose={onClose} size="md" mobileStyle="fullscreen" title="Nova folga ou bloqueio" subtitle="Nesse período ninguém consegue agendar."
      footer={<ModalFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button onClick={save} loading={saving} disabled={!range}>Salvar folga</Button></ModalFooter>}>
      <div className="space-y-4">
        {pros.length > 0 && (
          <Select label="Quem fica indisponível?" value={d.who} onChange={(e) => set({ who: e.target.value })}
            options={[{ value: "", label: "A loja toda" }, ...pros.map((p) => ({ value: String(p.id), label: p.name }))]} />
        )}
        <div className="space-y-1">
          <span className="ds-label block">Quanto tempo?</span>
          <FilterLineSegmented<Kind> className="max-sm:[&_button]:min-h-11" value={d.kind} onChange={(kind) => set({ kind })} options={[{ value: "days", label: "Dia(s) inteiro(s)" }, { value: "hours", label: "Só algumas horas" }]} />
        </div>
        {d.kind === "days" ? (
          <div className="grid grid-cols-2 gap-3">
            <DatePicker label="De" value={d.from} onChange={(v) => set({ from: v, to: v && d.to && d.to < v ? v : d.to })} min={today} />
            <DatePicker label="Até (inclusive)" value={d.to} onChange={(v) => set({ to: v })} min={d.from || today} error={dateError} />
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
            <DatePicker label="Dia" value={d.day} onChange={(v) => set({ day: v })} min={today} />
            <div className="grid grid-cols-2 gap-3 sm:contents">
              <div className="space-y-1"><span className="ds-label">Das</span><TimeSelect label="Início do bloqueio" value={d.tStart} onChange={(v) => set({ tStart: v })} invalid={!!dateError} /></div>
              <div className="space-y-1"><span className="ds-label">Às</span><TimeSelect label="Fim do bloqueio" value={d.tEnd} onChange={(v) => set({ tEnd: v })} invalid={!!dateError} /></div>
            </div>
            {dateError && <p role="alert" className="text-[11px] font-medium text-red-500 sm:col-span-3">{dateError}</p>}
          </div>
        )}
        <Input label="Motivo (aparece só para você)" placeholder="Ex.: Feriado, férias, curso, consulta" maxLength={120} value={d.reason} onChange={(e) => set({ reason: e.target.value })} />
        {conflicts > 0 && (
          <Alert variant="warning" title={`${conflicts === 1 ? "Já existe 1 agendamento" : `Já existem ${conflicts} agendamentos`} nesse período`}>
            Eles continuam na agenda: avise os tutores ou remarque os horários depois de salvar.
          </Alert>
        )}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- lista

function TimeOffItem({ o, proName, onDelete }: { o: TimeOff; proName?: string; onDelete: () => void }) {
  const info = describe(o);
  const rel = relative(o, info.startDate);
  const whole = !o.professional_id;
  return (
    <li className={`flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-3 ${rel.past ? "opacity-70" : ""}`}>
      <div className={`flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-lg border leading-none ${whole ? "border-rose-100 bg-rose-50 text-rose-700" : "border-blue-100 bg-blue-50 text-blue-700"}`} aria-hidden="true">
        <span className="text-[11px] font-medium">{info.month}</span>
        <span className="mt-0.5 text-base font-semibold tabular-nums">{info.day}</span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="min-w-0 truncate text-[13px] font-medium text-slate-900">{o.reason || "Bloqueio"}</p>
          <Badge color={rel.color} dot={"dot" in rel && rel.dot}>{rel.label}</Badge>
        </div>
        <p className="mt-0.5 text-xs text-slate-600">{info.dateText}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] text-slate-500">
          <span>{info.timeText}</span><span aria-hidden="true">·</span><span>{whole ? "Loja toda" : proName ?? "Profissional"}</span>
        </p>
      </div>
      <IconButton variant="ghost" size="lg" className="text-slate-400 hover:text-red-600 max-sm:h-11 max-sm:w-11" aria-label={`Remover folga${o.reason ? `: ${o.reason}` : ""}`} onClick={onDelete}><Trash2 size={16} /></IconButton>
    </li>
  );
}

export default function TimeOffSection({ pros, weekly }: { pros: PetProfessional[]; weekly: WeeklyHours }) {
  const toast = useToast();
  const [items, setItems] = useState<TimeOff[] | null>(null);
  const [error, setError] = useState("");
  const [modal, setModal] = useState<{ preset: Preset | null } | null>(null);
  const [del, setDel] = useState<TimeOff | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [showPast, setShowPast] = useState(false);

  const load = useCallback(() => {
    setError("");
    return api<TimeOff[]>("/time-off").then((d) => setItems(Array.isArray(d) ? d : [])).catch((e) => setError(errMsg(e)));
  }, []);
  useEffect(() => { void load(); }, [load]);

  const activePros = useMemo(() => pros.filter((p) => p.is_active), [pros]);
  const { upcoming, past } = useMemo(() => {
    const now = Date.now();
    const list = items ?? [];
    return {
      upcoming: list.filter((o) => Date.parse(o.end_at) > now).sort((a, b) => Date.parse(a.start_at) - Date.parse(b.start_at)),
      past: list.filter((o) => Date.parse(o.end_at) <= now).sort((a, b) => Date.parse(b.start_at) - Date.parse(a.start_at)),
    };
  }, [items]);

  // Almoço de hoje: usa a pausa entre os dois primeiros períodos de hoje; sem pausa cadastrada, 12h às 13h.
  const lunch = useMemo(() => {
    const r = getDay(weekly, dowOf(todayStr()));
    return r.length >= 2 ? { from: r[0].end, to: r[1].start } : { from: "12:00", to: "13:00" };
  }, [weekly]);
  const presets: Preset[] = [
    { key: "holiday", label: "Feriado", icon: PartyPopper, reason: "Feriado", kind: "days" },
    { key: "lunch", label: "Almoço de hoje", icon: UtensilsCrossed, reason: "Almoço", kind: "hours", from: lunch.from, to: lunch.to },
    { key: "course", label: "Curso", icon: GraduationCap, reason: "Curso", kind: "days" },
    { key: "vacation", label: "Férias", icon: Plane, reason: "Férias", kind: "days", days: 7 },
  ];

  const remove = async () => {
    if (!del) return;
    setDeleting(true);
    try { await api(`/time-off/${del.id}`, { method: "DELETE" }); toast.success("Folga removida. O período volta a ficar disponível."); setDel(null); await load(); }
    catch (e) { toast.error(errMsg(e)); } finally { setDeleting(false); }
  };
  const proName = (o: TimeOff) => pros.find((p) => p.id === o.professional_id)?.name;

  return (
    <PanelCard icon={CalendarOff} title="Folgas e bloqueios" description="Dias ou horários em que a loja (ou um profissional) não atende. Eles somem dos horários que o cliente vê.">
      <div className="space-y-3">
        <div>
          <p className="mb-2 text-[11px] font-medium text-slate-500">Bloquear a agenda</p>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            {presets.map((p) => (
              <Button key={p.key} variant="outline" size="sm" className="max-sm:h-11" iconLeft={<p.icon size={14} />} onClick={() => setModal({ preset: p })}>{p.label}</Button>
            ))}
            <Button size="sm" className="max-sm:h-11 max-sm:col-span-2" iconLeft={<Plus size={14} />} onClick={() => setModal({ preset: null })}>Outro bloqueio</Button>
          </div>
        </div>

        {error ? <ConfigLoadError title="Não foi possível carregar as folgas" message={error} onRetry={() => void load()} />
          : items === null ? (
            <div className="space-y-2" role="status" aria-busy="true" aria-label="Carregando folgas">{[0, 1].map((i) => <div key={i} className="h-[74px] animate-pulse rounded-lg bg-slate-100" />)}</div>
          ) : upcoming.length === 0 && past.length === 0 ? (
            <EmptyState icon={CalendarOff} className="py-8" title="Nenhuma folga cadastrada"
              description="A loja atende normalmente nos horários acima. Cadastre feriados, férias ou um compromisso para bloquear a agenda só naquele período."
              action={<Button size="sm" iconLeft={<Plus size={14} />} onClick={() => setModal({ preset: null })}>Cadastrar a primeira folga</Button>} />
          ) : (
            <>
              {upcoming.length === 0 ? (
                <EmptyState icon={CalendarOff} className="py-5" title="Nenhuma folga a caminho" description="Não há bloqueios futuros: a loja atende em todos os horários abertos." />
              ) : (
                <ul className="space-y-2" aria-label="Próximas folgas">{upcoming.map((o) => <TimeOffItem key={o.id} o={o} proName={proName(o)} onDelete={() => setDel(o)} />)}</ul>
              )}
              {past.length > 0 && (
                <div className="space-y-2">
                  <Button variant="ghost" size="xs" className="max-sm:h-11" iconLeft={<RotateCcw size={12} />} onClick={() => setShowPast((v) => !v)}>
                    {showPast ? "Esconder folgas anteriores" : `Ver folgas anteriores (${past.length})`}
                  </Button>
                  {showPast && <ul className="space-y-2" aria-label="Folgas anteriores">{past.map((o) => <TimeOffItem key={o.id} o={o} proName={proName(o)} onDelete={() => setDel(o)} />)}</ul>}
                </div>
              )}
            </>
          )}
      </div>

      {modal && <TimeOffModal pros={activePros} preset={modal.preset} onClose={() => setModal(null)} onSaved={() => { setModal(null); void load(); }} />}
      <ConfirmModal isOpen={!!del} onClose={() => setDel(null)} onConfirm={remove} loading={deleting} title="Remover esta folga?"
        message={<>{del?.reason ? <strong>{del.reason}</strong> : "Este bloqueio"}{del ? ` (${describe(del).dateText.toLowerCase()})` : ""} será removido e o período volta a ficar disponível para agendamento.</>} confirmLabel="Remover folga" />
    </PanelCard>
  );
}
