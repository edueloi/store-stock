import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CalendarDays, CheckCircle2, Clock, Plus, Scissors, UserCheck, Users } from "lucide-react";
import { Alert, Button, ConfirmModal, EmptyState, PanelCard, SectionTitle, StatCard, StatGrid, useToast } from "../ui";
import { api, errMsg, todayStr } from "./api";
import { CadastrosLoadError, CadastrosSkeleton } from "./CadastrosUi";
import ProfessionalCard from "./ProfessionalCard";
import ProfessionalFormModal from "./ProfessionalFormModal";
import type { PetAppointment, PetProfessional, PetService } from "./types";

const byOrder = (a: { sort_order: number; id: number }, b: { sort_order: number; id: number }) => a.sort_order - b.sort_order || a.id - b.id;

export default function ProfessionalsPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [list, setList] = useState<PetProfessional[]>([]);
  const [services, setServices] = useState<PetService[]>([]);
  const [load_, setLoad] = useState<{ loading: boolean; error: string }>({ loading: true, error: "" });
  const [todayCount, setTodayCount] = useState<Map<number, number> | null>(null);
  const [edit, setEdit] = useState<PetProfessional | null | "new">(null);
  const [del, setDel] = useState<PetProfessional | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoad({ loading: true, error: "" });
    try {
      const [p, s] = await Promise.all([api<PetProfessional[]>("/professionals"), api<PetService[]>("/services")]);
      setList((Array.isArray(p) ? p : []).sort(byOrder)); setServices((Array.isArray(s) ? s : []).sort(byOrder));
      setLoad({ loading: false, error: "" });
    } catch (e) { setLoad({ loading: false, error: errMsg(e) }); }
    // Carga de hoje: opcional, não bloqueia a tela.
    try {
      const t = todayStr();
      const a = await api<PetAppointment[]>(`/appointments?from=${t}&to=${t}`);
      const m = new Map<number, number>();
      for (const x of Array.isArray(a) ? a : []) if (x.professional_id && x.status !== "cancelled" && x.status !== "no_show") m.set(x.professional_id, (m.get(x.professional_id) ?? 0) + 1);
      setTodayCount(m);
    } catch { setTodayCount(null); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const activeServices = useMemo(() => services.filter((s) => s.is_active), [services]);
  const activePros = useMemo(() => list.filter((p) => p.is_active), [list]);
  const uncovered = useMemo(
    () => (activePros.length ? activeServices.filter((s) => !activePros.some((p) => !p.service_ids || p.service_ids.includes(s.id))) : []),
    [activePros, activeServices],
  );
  const totalToday = todayCount ? [...todayCount.entries()].filter(([id]) => activePros.some((p) => p.id === id)).reduce((t, [, n]) => t + n, 0) : null;
  const freeToday = todayCount ? activePros.filter((p) => !todayCount.get(p.id)).length : null;

  const toggle = async (p: PetProfessional, active: boolean) => {
    setBusyId(p.id);
    setList((l) => l.map((x) => (x.id === p.id ? { ...x, is_active: active } : x)));
    try { await api(`/professionals/${p.id}`, { method: "PUT", body: { is_active: active } }); toast.success(active ? `${p.name} voltou para a agenda.` : `${p.name} foi desativado.`); }
    catch (e) { setList((l) => l.map((x) => (x.id === p.id ? { ...x, is_active: !active } : x))); toast.error(errMsg(e)); }
    finally { setBusyId(null); }
  };

  const remove = async () => {
    if (!del) return;
    setDeleting(true);
    try {
      const r = await api<{ deactivated?: boolean; message?: string }>(`/professionals/${del.id}`, { method: "DELETE" });
      if (r?.deactivated) toast.info(r.message || "O profissional tem atendimentos no histórico e foi desativado em vez de excluído.", 6000);
      else toast.success(`${del.name} foi excluído.`);
      setDel(null); void load();
    } catch (e) { toast.error(errMsg(e)); setDel(null); } finally { setDeleting(false); }
  };

  const { loading, error } = load_;

  return (
    <>
      <div className="min-w-0 space-y-4">
        <SectionTitle title="Profissionais" icon={Users} description="Quem atende na sua loja: cada pessoa tem a própria coluna na agenda e só recebe os serviços que realiza"
          action={<Button size="sm" className="h-10 w-full sm:h-8 sm:w-auto" iconLeft={<Plus size={14} />} onClick={() => setEdit("new")}>Novo profissional</Button>} />

        {error ? <CadastrosLoadError message={error} onRetry={load} /> : loading && list.length === 0 ? <CadastrosSkeleton n={3} /> : list.length === 0 ? (
          <EmptyState className="mx-auto w-full max-w-3xl" icon={Users} title="Nenhum profissional cadastrado"
            description="Sem profissionais, a loja usa uma agenda única: quantos pets podem ser atendidos ao mesmo tempo é definido pela capacidade, em Horários e folgas. Cadastre sua equipe para agendar por pessoa, com uma coluna para cada uma na agenda."
            action={<div className="flex flex-wrap items-center justify-center gap-2"><Button size="sm" iconLeft={<Plus size={14} />} onClick={() => setEdit("new")}>Cadastrar o primeiro profissional</Button><Button size="sm" variant="outline" iconLeft={<Clock size={14} />} onClick={() => navigate("/admin/agenda-pet/horarios")}>Ajustar a capacidade</Button></div>} />
        ) : (
          <>
            <StatGrid cols={4}>
              <StatCard title="Equipe ativa" value={`${activePros.length} de ${list.length}`} icon={UserCheck} color="success" />
              <StatCard title="Atendimentos hoje" value={totalToday ?? "—"} icon={CalendarDays} color="info" />
              <StatCard title="Serviços cobertos" value={`${activeServices.length - uncovered.length} de ${activeServices.length}`} icon={Scissors} color={uncovered.length ? "warning" : "default"} />
              <StatCard title="Livres hoje" value={freeToday ?? "—"} icon={CheckCircle2} color="purple" description="Sem atendimento" />
            </StatGrid>

            {uncovered.length > 0 && (
              <Alert variant="warning" title="Serviços sem profissional">
                Nenhum profissional ativo realiza {uncovered.length === 1 ? "este serviço" : "estes serviços"}, então não há horários para agendar: <strong>{uncovered.map((s) => s.name).join(", ")}</strong>.
              </Alert>
            )}

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              {list.map((p) => (
                <ProfessionalCard key={p.id} prof={p} services={services} today={todayCount ? todayCount.get(p.id) ?? 0 : undefined} busy={busyId === p.id}
                  onEdit={setEdit} onDelete={setDel} onToggle={toggle} />
              ))}
            </div>
            <PanelCard className="border-dashed bg-slate-50/60" contentClassName="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[11px] leading-relaxed text-slate-500">Dias, horários de atendimento e folgas são configurados na aba de horários. Para dar baixa de uma pessoa sem perder o histórico, basta desativá-la.</p>
              <Button size="xs" variant="outline" className="h-9 shrink-0 whitespace-nowrap sm:h-7" iconLeft={<Clock size={14} />} onClick={() => navigate("/admin/agenda-pet/horarios")}>Horários e folgas</Button>
            </PanelCard>
          </>
        )}
      </div>

      {edit && <ProfessionalFormModal prof={edit === "new" ? null : edit} services={services} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); void load(); }} />}
      <ConfirmModal isOpen={!!del} onClose={() => setDel(null)} onConfirm={remove} loading={deleting} title={`Excluir ${del?.name ?? "o profissional"}?`} confirmLabel="Excluir profissional"
        message={<><p>{del?.name} deixa de aparecer na agenda e na página de agendamento.</p><p className="mt-2 text-slate-500">Se já tiver atendimentos no histórico, não é apagado: fica apenas desativado, e o histórico continua correto.</p></>} />
    </>
  );
}
