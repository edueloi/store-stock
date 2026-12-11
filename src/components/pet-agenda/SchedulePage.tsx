import { useCallback, useEffect, useState } from "react";
import { CalendarOff, Copy, Plus, Save, Trash2 } from "lucide-react";
import { Button, ConfirmModal, EmptyState, Input, Modal, ModalFooter, Select, Switch, useToast } from "../ui";
import { api, dowName, errMsg, fmtDateBR, spDate, spLocalToIso, spTime, toMin } from "./api";
import { PageHead } from "./shared";
import type { PetProfessional, ScheduleSettings, TimeOff, TimeRange, WeeklyHours } from "./types";

const DEFAULT_RANGE: TimeRange[] = [{ start: "09:00", end: "18:00" }];
const ORDER = [1, 2, 3, 4, 5, 6, 0];

function rangeError(r: TimeRange[]) {
  const s = [...r].sort((a, b) => a.start.localeCompare(b.start));
  for (let i = 0; i < s.length; i++) {
    if (toMin(s[i].end) <= toMin(s[i].start)) return "Fim deve ser depois do início";
    if (i > 0 && toMin(s[i].start) < toMin(s[i - 1].end)) return "Faixas se sobrepõem";
  }
  return "";
}

function TimeOffModal({ pros, onClose, onSaved }: { pros: PetProfessional[]; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const d = spDate(new Date());
  const [prof, setProf] = useState("");
  const [start, setStart] = useState(`${d}T08:00`);
  const [end, setEnd] = useState(`${d}T18:00`);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const bad = !start || !end || end <= start;
  const save = async () => {
    setSaving(true);
    try {
      await api("/time-off", { method: "POST", body: { professional_id: prof ? Number(prof) : null, start_at: spLocalToIso(start), end_at: spLocalToIso(end), reason: reason || null } });
      toast.success("Folga registrada."); onSaved();
    } catch (e) { toast.error(errMsg(e)); } finally { setSaving(false); }
  };
  return (
    <Modal isOpen onClose={onClose} size="sm" mobileStyle="bottom-sheet" title="Nova folga ou bloqueio"
      footer={<ModalFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button onClick={save} loading={saving} disabled={bad}>Salvar</Button></ModalFooter>}>
      <div className="space-y-4">
        <Select label="Quem" value={prof} onChange={(e) => setProf(e.target.value)} options={[{ value: "", label: "Loja toda" }, ...pros.map((p) => ({ value: p.id, label: p.name }))]} />
        <Input label="Início" type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />
        <Input label="Fim" type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} error={end && end <= start ? "O fim deve ser depois do início" : undefined} />
        <Input label="Motivo (opcional)" placeholder="Feriado, férias, consulta…" value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
    </Modal>
  );
}

export default function SchedulePage() {
  const toast = useToast();
  const [s, setS] = useState<ScheduleSettings | null>(null);
  const [off, setOff] = useState<TimeOff[]>([]);
  const [pros, setPros] = useState<PetProfessional[]>([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [modal, setModal] = useState(false);
  const [del, setDel] = useState<TimeOff | null>(null);

  const loadOff = useCallback(() => api<TimeOff[]>("/time-off").then((d) => setOff(Array.isArray(d) ? d : [])).catch(() => {}), []);
  useEffect(() => {
    api<ScheduleSettings>("/settings").then(setS).catch((e) => setError(errMsg(e)));
    api<PetProfessional[]>("/professionals").then((d) => setPros(Array.isArray(d) ? d : [])).catch(() => {});
    void loadOff();
  }, [loadOff]);

  if (error) return <EmptyState title="Erro ao carregar horários" description={error} />;
  if (!s) return <div className="h-64 animate-pulse rounded-2xl bg-slate-100" aria-busy="true" />;

  const wh: WeeklyHours = s.weekly_hours || {};
  const day = (i: number) => wh[String(i)] || [];
  const setDay = (i: number, r: TimeRange[]) => setS({ ...s, weekly_hours: { ...wh, [String(i)]: r } });
  const copyAll = (from: number) => { const next: WeeklyHours = {}; for (let i = 0; i < 7; i++) next[String(i)] = day(from).map((r) => ({ ...r })); setS({ ...s, weekly_hours: next }); toast.success(`${dowName(from)} copiado para todos os dias.`); };
  const hasErr = ORDER.some((i) => rangeError(day(i)));
  const num = (k: keyof ScheduleSettings) => (e: React.ChangeEvent<HTMLInputElement>) => setS({ ...s, [k]: Number(e.target.value) });

  const save = async () => {
    setSaving(true);
    try { const d = await api<ScheduleSettings>("/settings", { method: "PUT", body: s }); if (d?.weekly_hours) setS(d); toast.success("Horários salvos."); } catch (e) { toast.error(errMsg(e)); } finally { setSaving(false); }
  };
  const removeOff = async () => { if (!del) return; try { await api(`/time-off/${del.id}`, { method: "DELETE" }); setDel(null); void loadOff(); } catch (e) { toast.error(errMsg(e)); } };

  return (
    <div className="space-y-6">
      <PageHead title="Horários & Folgas" subtitle="Quando sua loja atende e regras de agendamento" action={<Button iconLeft={<Save size={16} />} onClick={save} loading={saving} disabled={hasErr}>Salvar alterações</Button>} />

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5" aria-label="Horário semanal">
        <h3 className="mb-3 font-bold text-slate-900">Funcionamento semanal</h3>
        <div className="divide-y divide-slate-100">
          {ORDER.map((i) => {
            const r = day(i); const open = r.length > 0; const err = rangeError(r);
            return (
              <div key={i} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:gap-4">
                <div className="flex items-center justify-between sm:w-44 sm:shrink-0">
                  <Switch checked={open} onCheckedChange={(v) => setDay(i, v ? DEFAULT_RANGE.map((x) => ({ ...x })) : [])} label={dowName(i)} />
                </div>
                <div className="min-w-0 flex-1">
                  {!open ? <p className="py-1.5 text-sm text-slate-400">Fechado</p> : (
                    <div className="space-y-2">
                      {r.map((rg, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <input aria-label={`${dowName(i)} início ${idx + 1}`} type="time" value={rg.start} onChange={(e) => setDay(i, r.map((x, j) => (j === idx ? { ...x, start: e.target.value } : x)))} className="h-10 w-28 rounded-lg border border-slate-300 px-2 text-sm" />
                          <span className="text-slate-400">às</span>
                          <input aria-label={`${dowName(i)} fim ${idx + 1}`} type="time" value={rg.end} onChange={(e) => setDay(i, r.map((x, j) => (j === idx ? { ...x, end: e.target.value } : x)))} className="h-10 w-28 rounded-lg border border-slate-300 px-2 text-sm" />
                          <button type="button" aria-label="Remover faixa" onClick={() => setDay(i, r.filter((_, j) => j !== idx))} className="rounded-lg p-2 text-rose-500 hover:bg-rose-50"><Trash2 size={16} /></button>
                        </div>
                      ))}
                      {err && <p className="text-xs font-medium text-rose-600">{err}</p>}
                      <div className="flex flex-wrap gap-2">
                        <Button size="xs" variant="ghost" iconLeft={<Plus size={12} />} onClick={() => setDay(i, [...r, { start: r.length ? r[r.length - 1].end : "13:00", end: "18:00" }])}>Adicionar faixa</Button>
                        <Button size="xs" variant="ghost" iconLeft={<Copy size={12} />} onClick={() => copyAll(i)}>Copiar para todos os dias</Button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5" aria-label="Regras">
        <h3 className="mb-3 font-bold text-slate-900">Regras de agendamento</h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Select label="Intervalo entre horários" value={s.slot_step_min} onChange={(e) => setS({ ...s, slot_step_min: Number(e.target.value) })} options={[15, 20, 30, 60].map((n) => ({ value: n, label: `${n} minutos` }))} />
          <Input label="Antecedência mínima (horas)" type="number" min={0} value={s.min_notice_hours} onChange={num("min_notice_hours")} />
          <Input label="Agendar com até (dias)" type="number" min={1} value={s.max_advance_days} onChange={num("max_advance_days")} />
          <Input label="Atendimentos simultâneos" type="number" min={1} value={s.capacity} onChange={num("capacity")} hint="Usado quando não há profissionais" />
          <Input label="Cancelar até (horas antes)" type="number" min={0} value={s.cancel_limit_hours} onChange={num("cancel_limit_hours")} />
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Switch checked={s.auto_confirm} onCheckedChange={(v) => setS({ ...s, auto_confirm: v })} label="Confirmar automaticamente" description="Desligado: novos agendamentos ficam pendentes até você confirmar" />
          <Switch checked={s.notify_whatsapp} onCheckedChange={(v) => setS({ ...s, notify_whatsapp: v })} label="Avisar tutor por WhatsApp" description="Envia confirmação quando o WhatsApp da loja está conectado" />
        </div>
      </section>

      <section aria-label="Folgas e bloqueios">
        <PageHead title="Folgas e bloqueios" subtitle="Períodos em que não há atendimento" action={<Button variant="outline" iconLeft={<Plus size={16} />} onClick={() => setModal(true)}>Nova folga</Button>} />
        {off.length === 0 ? <EmptyState icon={CalendarOff} title="Nenhuma folga cadastrada" description="Bloqueie feriados, férias ou ausências de um profissional." /> : (
          <ul className="space-y-2">
            {off.map((o) => {
              const p = pros.find((x) => x.id === o.professional_id);
              return (
                <li key={o.id} className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600"><CalendarOff size={18} /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-slate-900">{o.professional_id ? p?.name ?? "Profissional" : "Loja toda"}{o.reason ? ` · ${o.reason}` : ""}</p>
                    <p className="text-xs text-slate-500">{fmtDateBR(spDate(o.start_at))} {spTime(o.start_at)} → {fmtDateBR(spDate(o.end_at))} {spTime(o.end_at)}</p>
                  </div>
                  <button aria-label="Remover folga" onClick={() => setDel(o)} className="rounded-lg p-2 text-rose-500 hover:bg-rose-50"><Trash2 size={16} /></button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {modal && <TimeOffModal pros={pros.filter((p) => p.is_active)} onClose={() => setModal(false)} onSaved={() => { setModal(false); void loadOff(); }} />}
      <ConfirmModal isOpen={!!del} onClose={() => setDel(null)} onConfirm={removeOff} title="Remover folga?" message="O período volta a ficar disponível para agendamento." confirmLabel="Remover" />
    </div>
  );
}
