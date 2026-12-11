import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { BellRing, CalendarCheck, PawPrint, Plus, Search, UserRound } from "lucide-react";
import {
  Button, ConfirmModal, ContentCard, EmptyState, FilterLine, FilterLineSearch, FilterLineSection, FilterLineSegmented, FilterLineViewToggle,
  GridTable, Pagination, SectionTitle, Select, StatCard, StatGrid, useToast, type Column,
} from "../ui";
import { addDays, api, errMsg, fmtPhone, SIZE_LABEL, SPECIES_LABEL, todayStr } from "./api";
import { CadastrosLoadError, CadastrosSkeleton, relFuture, relPast } from "./CadastrosUi";
import PetCard, { PetMenu, PetVisitLine, PetWhatsAppButton, type PetCardActions } from "./PetCard";
import PetDetailDrawer from "./PetDetailDrawer";
import PetFormModal from "./PetFormModal";
import { buildVisits, hasCare, PetAvatar, PetFlags, type PetVisit } from "./PetsParts";
import { useMediaQuery } from "./shared";
import type { PetAppointment, PetPatient, Size, Species } from "./types";

type View = "grid" | "table";
type SpeciesFilter = "all" | Species;
type SizeFilter = "all" | Size;
type Show = "all" | "return" | "care" | "scheduled";

const VIEW_KEY = "agenda-pet.pets.view";
const SPECIES_OPTIONS: { value: SpeciesFilter; label: string }[] = [{ value: "all", label: "Todos" }, { value: "dog", label: "Cães" }, { value: "cat", label: "Gatos" }, { value: "other", label: "Outros" }];
const SIZE_OPTIONS: { value: SizeFilter; label: string }[] = [{ value: "all", label: "Todos" }, { value: "small", label: "P" }, { value: "medium", label: "M" }, { value: "large", label: "G" }];
const SHOW_OPTIONS: { value: Show; label: string }[] = [
  { value: "all", label: "Todos os pets" }, { value: "return", label: "Retorno vencido" }, { value: "scheduled", label: "Com agendamento" }, { value: "care", label: "Com alergia ou cuidados" },
];

export default function PetsPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const today = useMemo(() => todayStr(), []);

  const [search, setSearch] = useState("");
  const [species, setSpecies] = useState<SpeciesFilter>("all");
  const [size, setSize] = useState<SizeFilter>("all");
  const [show, setShow] = useState<Show>("all");
  const [view, setView] = useState<View>(() => (typeof localStorage !== "undefined" && localStorage.getItem(VIEW_KEY) === "table" ? "table" : "grid"));
  // A tabela so cabe a partir de ~1280px; abaixo disso a lista e sempre em cartoes (com Agendar e WhatsApp a mao).
  const wide = useMediaQuery("(min-width: 1280px)");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  const [pets, setPets] = useState<PetPatient[]>([]);
  const [base, setBase] = useState<PetPatient[]>([]); // lista completa (sem busca), para os indicadores
  const [visits, setVisits] = useState<Map<number, PetVisit>>(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [openId, setOpenId] = useState<number | null>(null);
  const [edit, setEdit] = useState<PetPatient | "new" | null>(null);
  const [del, setDel] = useState<PetPatient | null>(null);
  const [deleting, setDeleting] = useState(false);
  const reqRef = useRef(0);

  const loadPets = useCallback(async (term: string) => {
    const id = ++reqRef.current;
    setLoading(true); setError("");
    try {
      const d = await api<PetPatient[]>(`/pets${term ? `?search=${encodeURIComponent(term)}` : ""}`);
      if (id !== reqRef.current) return;
      const list = Array.isArray(d) ? d : [];
      setPets(list);
      if (!term) setBase(list);
    } catch (e) { if (id === reqRef.current) setError(errMsg(e)); } finally { if (id === reqRef.current) setLoading(false); }
  }, []);

  // Última visita / próximo agendamento / retorno sugerido: uma única consulta aos agendamentos (opcional, não bloqueia a tela).
  const loadVisits = useCallback(async () => {
    try {
      const d = await api<PetAppointment[]>(`/appointments?from=${addDays(todayStr(), -330)}&to=${addDays(todayStr(), 60)}`);
      setVisits(buildVisits(Array.isArray(d) ? d : []));
    } catch { /* sem o resumo de visitas os cards continuam úteis */ }
  }, []);

  useEffect(() => { void loadVisits(); }, [loadVisits]);
  useEffect(() => {
    const t = setTimeout(() => void loadPets(search.trim()), search.trim() ? 300 : 0);
    return () => clearTimeout(t);
  }, [search, loadPets]);
  useEffect(() => { try { localStorage.setItem(VIEW_KEY, view); } catch { /* ignore */ } }, [view]);

  const reload = () => { void loadPets(search.trim()); if (search.trim()) void api<PetPatient[]>("/pets").then((d) => setBase(Array.isArray(d) ? d : [])).catch(() => {}); void loadVisits(); };

  const isOverdue = (p: PetPatient) => { const v = visits.get(p.id); return !!v?.suggested && v.suggested < today && !v.next; };
  const filtered = useMemo(() => pets.filter((p) => {
    if (species !== "all" && p.species !== species) return false;
    if (size !== "all" && p.size !== size) return false;
    if (show === "return" && !isOverdue(p)) return false;
    if (show === "scheduled" && !visits.get(p.id)?.next) return false;
    if (show === "care" && !hasCare(p)) return false;
    return true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [pets, species, size, show, visits, today]);

  useEffect(() => { setPage(1); }, [search, species, size, show, view, pageSize]);
  const safePage = Math.min(page, Math.max(1, Math.ceil(filtered.length / pageSize)));
  const paged = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const stats = useMemo(() => {
    const tutors = new Set(base.map((p) => p.tutor_phone));
    return {
      total: base.length, tutors: tutors.size,
      scheduled: base.filter((p) => visits.get(p.id)?.next).length,
      overdue: base.filter((p) => { const v = visits.get(p.id); return !!v?.suggested && v.suggested < today && !v.next; }).length,
    };
  }, [base, visits, today]);

  const filtersOn = !!search.trim() || species !== "all" || size !== "all" || show !== "all";
  const clearFilters = () => { setSearch(""); setSpecies("all"); setSize("all"); setShow("all"); };

  const actions: PetCardActions = {
    onOpen: (p) => setOpenId(p.id),
    onSchedule: (p) => navigate(`/admin/agenda-pet?novo=1&pet=${p.id}`),
    onEdit: (p) => setEdit(p),
    onDelete: (p) => setDel(p),
  };

  const remove = async () => {
    if (!del) return;
    setDeleting(true);
    try { await api(`/pets/${del.id}`, { method: "DELETE" }); toast.success(`A ficha de ${del.pet_name} foi excluída.`); setDel(null); reload(); }
    catch (e) { toast.error(errMsg(e)); setDel(null); } finally { setDeleting(false); }
  };

  const columns: Column<PetPatient>[] = [
    { header: "Pet", render: (p) => (
      <div className="flex min-w-0 items-center gap-2.5">
        <PetAvatar pet={p} size="sm" />
        <div className="min-w-0"><p className="truncate text-xs font-semibold text-slate-900">{p.pet_name}</p><p className="truncate text-[11px] text-slate-500">{p.breed || SPECIES_LABEL[p.species]} · {SIZE_LABEL[p.size]}</p></div>
      </div>) },
    { header: "Tutor", render: (p) => <div className="min-w-0"><p className="truncate text-xs font-medium text-slate-800">{p.tutor_name}</p><p className="text-[11px] tabular-nums text-slate-500">{fmtPhone(p.tutor_phone)}</p></div> },
    { header: "Atenção", render: (p) => { const has = hasCare(p); return has ? <div className="flex flex-wrap gap-1"><PetFlags pet={p} /></div> : <span className="text-xs text-slate-300">—</span>; } },
    { header: "Última visita", render: (p) => { const v = visits.get(p.id); return <span className="whitespace-nowrap text-xs text-slate-600">{v?.last ? relPast(v.last.date, today) : "—"}</span>; } },
    { header: "Próximo", render: (p) => { const v = visits.get(p.id); return v?.next || v?.suggested ? <PetVisitLine visit={v} today={today} /> : <span className="text-xs text-slate-300">—</span>; } },
    { header: "Ações", className: "text-right", headerClassName: "text-right", render: (p) => (
      <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
        <Button size="xs" variant="outline" onClick={() => actions.onSchedule(p)}>Agendar</Button>
        <PetWhatsAppButton pet={p} compact />
        <PetMenu pet={p} a={actions} />
      </div>) },
  ];

  const hasAny = base.length > 0 || pets.length > 0;
  const firstUse = !hasAny && !filtersOn && !loading; // loja vazia (ou erro sem dados): só o estado vazio, sem indicadores nem filtros

  return (
    <>
      <div className="min-w-0 space-y-4">
        <SectionTitle title="Pets e tutores" icon={PawPrint} description="Ficha de cada pet, histórico de banho e tosa e contato do tutor"
          action={<Button size="sm" className="h-10 w-full sm:h-8 sm:w-auto" iconLeft={<Plus size={14} />} onClick={() => setEdit("new")}>Novo pet</Button>} />

        {!firstUse && <StatGrid cols={4}>
          <StatCard title="Pets cadastrados" value={stats.total} icon={PawPrint} color="info" />
          <StatCard title="Tutores" value={stats.tutors} icon={UserRound} color="default" />
          <StatCard title="Com agendamento" value={stats.scheduled} icon={CalendarCheck} color="success" description="Próximos 60 dias" />
          <StatCard title="Retorno vencido" value={stats.overdue} icon={BellRing} color="warning" description="Hora de chamar de volta" />
        </StatGrid>}

        {!firstUse && <FilterLine>
          <FilterLineSection grow>
            <FilterLineSearch aria-label="Buscar pet, tutor ou telefone" value={search} onChange={setSearch} placeholder="Buscar por pet, tutor ou telefone…" />
          </FilterLineSection>
          <FilterLineSection align="right">
            <FilterLineSegmented<SpeciesFilter> size="sm" value={species} onChange={setSpecies} options={SPECIES_OPTIONS} />
            {/* celular: porte e "mostrar" viram dois campos lado a lado; a partir de sm, segmentos e seletor em linha */}
            <div className="grid w-full grid-cols-2 gap-2 sm:hidden">
              <Select aria-label="Porte" size="sm" value={size} onChange={(e) => setSize(e.target.value as SizeFilter)}
                options={[{ value: "all", label: "Todos os portes" }, { value: "small", label: "Pequeno" }, { value: "medium", label: "Médio" }, { value: "large", label: "Grande" }]} />
              <Select aria-label="Mostrar" size="sm" value={show} onChange={(e) => setShow(e.target.value as Show)} options={SHOW_OPTIONS} />
            </div>
            <div className="hidden sm:block"><FilterLineSegmented<SizeFilter> size="sm" value={size} onChange={setSize} options={SIZE_OPTIONS} /></div>
            <div className="hidden w-52 sm:block"><Select aria-label="Mostrar" size="sm" value={show} onChange={(e) => setShow(e.target.value as Show)} options={SHOW_OPTIONS} /></div>
            {wide && <FilterLineViewToggle<View> value={view} onChange={setView} gridValue="grid" listValue="table" />}
          </FilterLineSection>
        </FilterLine>}

        {error ? (
          <CadastrosLoadError message={error} onRetry={reload} />
        ) : loading && pets.length === 0 ? (
          <CadastrosSkeleton />
        ) : !hasAny && !filtersOn ? (
          <EmptyState className="mx-auto w-full max-w-3xl" icon={PawPrint} title="Nenhum pet ainda" description="Eles aparecem aqui quando alguém agenda pela página pública ou quando você cadastra. Cada ficha guarda o histórico de banho e tosa, alergias e as preferências do tutor."
            action={<Button size="sm" iconLeft={<Plus size={14} />} onClick={() => setEdit("new")}>Cadastrar o primeiro pet</Button>} />
        ) : filtered.length === 0 ? (
          <EmptyState icon={Search} title="Nenhum pet encontrado" description="Ajuste a busca ou os filtros para ver outros pets."
            action={<Button size="sm" variant="outline" onClick={clearFilters}>Limpar filtros</Button>} />
        ) : (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
              <p className="text-[11px] text-slate-500" aria-live="polite">{filtered.length} {filtered.length === 1 ? "pet" : "pets"}{filtersOn ? " com os filtros atuais" : ""}</p>
              {filtersOn && <Button size="xs" variant="ghost" onClick={clearFilters}>Limpar filtros</Button>}
            </div>
            {!wide || view === "grid" ? (
              <>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                  {paged.map((p) => <PetCard key={p.id} pet={p} visit={visits.get(p.id)} today={today} a={actions} />)}
                </div>
                <ContentCard padding="none" className="overflow-hidden">
                  <Pagination total={filtered.length} page={safePage} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={setPageSize} className="border-t-0" />
                </ContentCard>
              </>
            ) : (
              <ContentCard padding="none" className="overflow-hidden">
                <GridTable<PetPatient> noDesktopCard data={paged} columns={columns} keyExtractor={(p) => p.id} onRowClick={(p) => setOpenId(p.id)} disableMobileCards
                  pagination={{ total: filtered.length, page: safePage, pageSize, onPageChange: setPage, onPageSizeChange: setPageSize }} />
              </ContentCard>
            )}
          </div>
        )}
      </div>

      {openId !== null && <PetDetailDrawer id={openId} onClose={() => setOpenId(null)} onEdit={(p) => { setOpenId(null); setEdit(p); }} onSchedule={(p) => navigate(`/admin/agenda-pet?novo=1&pet=${p.id}`)} />}
      {edit && <PetFormModal pet={edit === "new" ? null : edit} onClose={() => setEdit(null)} onSaved={(saved) => { setEdit(null); reload(); if (edit !== "new") setOpenId(saved.id); }} />}
      <ConfirmModal isOpen={!!del} onClose={() => setDel(null)} onConfirm={remove} loading={deleting} title={`Excluir a ficha de ${del?.pet_name ?? "este pet"}?`} confirmLabel="Excluir ficha"
        message={<><p>A ficha do pet e do tutor será removida e não dá para desfazer.</p><p className="mt-2 text-slate-500">Pets que já têm atendimentos no histórico não podem ser excluídos, para não perder o registro de banho e tosa.</p></>} />
    </>
  );
}
