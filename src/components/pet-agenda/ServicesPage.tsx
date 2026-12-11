import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, Clock, Plus, Ruler, Scissors, Search, Wallet } from "lucide-react";
import {
  Button, ConfirmModal, EmptyState, FilterLine, FilterLineSearch, FilterLineSection, FilterLineSegmented, PanelCard, SectionTitle, Select, StatCard, StatGrid, useToast,
} from "../ui";
import { api, errMsg, money } from "./api";
import { CadastrosLoadError, CadastrosSkeleton, fmtDuration } from "./CadastrosUi";
import ServiceCard from "./ServiceCard";
import ServiceFormModal from "./ServiceFormModal";
import { hasSizePricing, minPrice, SERVICE_TEMPLATES, ServiceTile, type ServiceTemplate } from "./ServicesParts";
import type { PetService } from "./types";

type Status = "all" | "active" | "inactive";
type Sp = "all" | PetService["species"];
const STATUS_OPTIONS: { value: Status; label: string }[] = [{ value: "all", label: "Todos" }, { value: "active", label: "Ativos" }, { value: "inactive", label: "Inativos" }];
const SPECIES_OPTIONS: { value: Sp; label: string }[] = [{ value: "all", label: "Todas" }, { value: "dog", label: "Cães" }, { value: "cat", label: "Gatos" }, { value: "other", label: "Outros" }];

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const byOrder = (a: PetService, b: PetService) => a.sort_order - b.sort_order || a.id - b.id;

export default function ServicesPage() {
  const toast = useToast();
  const [list, setList] = useState<PetService[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<Status>("all");
  const [species, setSpecies] = useState<Sp>("all");
  const [edit, setEdit] = useState<{ svc: PetService | null; draft?: ServiceTemplate | null } | null>(null);
  const [del, setDel] = useState<PetService | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { const d = await api<PetService[]>("/services"); setList((Array.isArray(d) ? d : []).sort(byOrder)); }
    catch (e) { setError(errMsg(e)); } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const filtersOn = !!search.trim() || status !== "all" || species !== "all";
  const visible = useMemo(() => list.filter((s) => {
    if (status === "active" && !s.is_active) return false;
    if (status === "inactive" && s.is_active) return false;
    if (species !== "all" && s.species !== species && s.species !== "all") return false;
    if (search.trim() && !norm(`${s.name} ${s.description ?? ""}`).includes(norm(search.trim()))) return false;
    return true;
  }), [list, search, status, species]);

  const stats = useMemo(() => {
    const active = list.filter((s) => s.is_active);
    const avgPrice = active.length ? active.reduce((t, s) => t + Number(minPrice(s)), 0) / active.length : 0;
    const avgDur = active.length ? Math.round(active.reduce((t, s) => t + s.duration_min, 0) / active.length / 5) * 5 : 0;
    return { active: active.length, total: list.length, avgPrice, avgDur, bySize: list.filter(hasSizePricing).length };
  }, [list]);

  const toggle = async (s: PetService, active: boolean) => {
    setBusyId(s.id);
    setList((l) => l.map((x) => (x.id === s.id ? { ...x, is_active: active } : x)));
    try { await api(`/services/${s.id}`, { method: "PUT", body: { is_active: active } }); toast.success(active ? `${s.name} voltou para o agendamento.` : `${s.name} foi desativado.`); }
    catch (e) { setList((l) => l.map((x) => (x.id === s.id ? { ...x, is_active: !active } : x))); toast.error(errMsg(e)); }
    finally { setBusyId(null); }
  };

  const move = async (s: PetService, dir: -1 | 1) => {
    const i = list.findIndex((x) => x.id === s.id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return;
    const next = [...list];
    [next[i], next[j]] = [next[j], next[i]];
    const renumbered = next.map((x, idx) => ({ ...x, sort_order: idx }));
    const changed = renumbered.filter((x) => list.find((o) => o.id === x.id)?.sort_order !== x.sort_order);
    const previous = list;
    setList(renumbered); setBusyId(s.id);
    try { await Promise.all(changed.map((x) => api(`/services/${x.id}`, { method: "PUT", body: { sort_order: x.sort_order } }))); }
    catch (e) { setList(previous); toast.error(errMsg(e)); void load(); }
    finally { setBusyId(null); }
  };

  const remove = async () => {
    if (!del) return;
    setDeleting(true);
    try {
      const r = await api<{ deactivated?: boolean; message?: string }>(`/services/${del.id}`, { method: "DELETE" });
      if (r?.deactivated) toast.info(r.message || "O serviço tem atendimentos no histórico e foi desativado em vez de excluído.", 6000);
      else toast.success(`${del.name} foi excluído.`);
      setDel(null); void load();
    } catch (e) { toast.error(errMsg(e)); setDel(null); } finally { setDeleting(false); }
  };

  const nextOrder = list.length ? Math.max(...list.map((s) => s.sort_order)) + 1 : 0;
  const clearFilters = () => { setSearch(""); setStatus("all"); setSpecies("all"); };
  const openNew = (draft?: ServiceTemplate) => setEdit({ svc: null, draft: draft ?? null });

  return (
    <>
      <div className="min-w-0 space-y-4">
        <SectionTitle title="Serviços" icon={Scissors} description="O catálogo que o cliente vê ao agendar: duração, preço e porte do pet"
          action={<Button size="sm" className="h-10 w-full sm:h-8 sm:w-auto" iconLeft={<Plus size={14} />} onClick={() => openNew()}>Novo serviço</Button>} />

        {error ? <CadastrosLoadError message={error} onRetry={load} /> : loading && list.length === 0 ? <CadastrosSkeleton /> : list.length === 0 ? (
          <PanelCard title="Comece pelos serviços" description="Escolha um modelo e ajuste o preço, ou crie do zero. Depois cadastre os profissionais e os horários." icon={Scissors}>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {SERVICE_TEMPLATES.map((t) => (
                <button key={t.name} type="button" onClick={() => openNew(t)}
                  className="flex min-w-0 items-center gap-3 rounded-lg border border-slate-200 bg-white p-3 text-left transition-colors hover:border-blue-300 hover:bg-blue-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300/60">
                  <ServiceTile name={t.name} color={t.color} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold text-slate-900">{t.name}</span>
                    <span className="block text-[11px] text-slate-500">{fmtDuration(t.duration_min)} · {t.price_by_size ? "a partir de " : ""}{money(Math.min(...Object.values(t.price_by_size ?? { x: t.price })))}</span>
                  </span>
                  <Plus size={14} className="shrink-0 text-blue-600" aria-hidden />
                </button>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
              <Button size="sm" variant="outline" iconLeft={<Plus size={14} />} onClick={() => openNew()}>Começar do zero</Button>
              <p className="text-[11px] text-slate-500">Os valores dos modelos são de exemplo: você ajusta antes de salvar.</p>
            </div>
          </PanelCard>
        ) : (
          <>
            <StatGrid cols={4}>
              <StatCard title="Serviços ativos" value={`${stats.active} de ${stats.total}`} icon={CheckCircle2} color="success" />
              <StatCard title="Preço médio" value={money(stats.avgPrice)} icon={Wallet} color="info" description="Dos serviços ativos" />
              <StatCard title="Duração média" value={stats.avgDur ? fmtDuration(stats.avgDur) : "—"} icon={Clock} color="default" />
              <StatCard title="Preço por porte" value={stats.bySize} icon={Ruler} color="purple" description={stats.bySize === 1 ? "serviço" : "serviços"} />
            </StatGrid>

            <FilterLine>
              <FilterLineSection grow>
                <FilterLineSearch aria-label="Buscar serviço" value={search} onChange={setSearch} placeholder="Buscar serviço…" />
              </FilterLineSection>
              <FilterLineSection align="right">
                <div className="grid w-full grid-cols-2 gap-2 sm:hidden">
                  <Select aria-label="Situação" size="sm" value={status} onChange={(e) => setStatus(e.target.value as Status)} options={STATUS_OPTIONS.map((o) => ({ value: o.value, label: o.value === "all" ? "Todos os serviços" : o.label }))} />
                  <Select aria-label="Espécie" size="sm" value={species} onChange={(e) => setSpecies(e.target.value as Sp)} options={SPECIES_OPTIONS.map((o) => ({ value: o.value, label: o.value === "all" ? "Todas as espécies" : o.label }))} />
                </div>
                <div className="hidden sm:block"><FilterLineSegmented<Status> size="sm" value={status} onChange={setStatus} options={STATUS_OPTIONS} /></div>
                <div className="hidden sm:block"><FilterLineSegmented<Sp> size="sm" value={species} onChange={setSpecies} options={SPECIES_OPTIONS} /></div>
              </FilterLineSection>
            </FilterLine>

            {visible.length === 0 ? (
              <EmptyState icon={Search} title="Nenhum serviço encontrado" description="Ajuste a busca ou os filtros para ver outros serviços." action={<Button size="sm" variant="outline" onClick={clearFilters}>Limpar filtros</Button>} />
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                {visible.map((s) => (
                  <ServiceCard key={s.id} svc={s} position={list.findIndex((x) => x.id === s.id)} total={list.length} canReorder={!filtersOn} busy={busyId === s.id}
                    onEdit={(x) => setEdit({ svc: x })} onDelete={setDel} onToggle={toggle} onMove={move} />
                ))}
              </div>
            )}
            <p className="px-0.5 text-[11px] text-slate-500">Use as setas para mudar a ordem em que os serviços aparecem na página de agendamento. Serviços desativados ficam escondidos do cliente.</p>
          </>
        )}
      </div>

      {edit && <ServiceFormModal svc={edit.svc} draft={edit.draft} nextOrder={nextOrder} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); void load(); }} />}
      <ConfirmModal isOpen={!!del} onClose={() => setDel(null)} onConfirm={remove} loading={deleting} title={`Excluir ${del?.name ?? "o serviço"}?`} confirmLabel="Excluir serviço"
        message={<><p>O serviço sai da página de agendamento.</p><p className="mt-2 text-slate-500">Se ele já tiver atendimentos no histórico, não é apagado: fica apenas desativado, para o histórico e os relatórios continuarem corretos.</p></>} />
    </>
  );
}
