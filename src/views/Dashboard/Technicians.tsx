import { useState, useEffect, useCallback, useRef } from "react";
import {
  Eye, Mail, Wrench, Plus, Search, Edit2, Trash2, Check,
  ToggleLeft, ToggleRight, Phone, FileText, HelpCircle,
} from "lucide-react";
import { motion } from "motion/react";
import { cn } from "../../lib/utils";
import { Button, Input, Textarea, Select, Switch, Modal, ModalFooter, Badge, EmptyState, IconButton, ContentCard, SectionTitle } from "../../components/ui";
import { useOwnScope } from "../../lib/useOwnScope";
import ServiceCommissions from "../../components/ServiceCommissions";
import TechnicianProfile from "../../components/TechnicianProfile";
import TechniciansPageTour, { TECHNICIANS_PAGE_TOUR_EVENTS, type TechniciansPageTourHandle } from "../../components/onboarding/TechniciansPageTour";

// ─── Types ────────────────────────────────────────────────────────────────────

interface Technician {
  id: number;
  name: string;
  phone?: string;
  document?: string;
  email?: string | null;
  specialty?: string | null;
  pix_key?: string | null;
  hired_at?: string | null;
  is_active: boolean;
  notes?: string;
  created_at: string;
  user_id?: number | null;
  restrict_to_own?: boolean;
  service_commission_type?: "percent" | "fixed";
  service_commission_value?: number;
}

interface TeamUser {
  id: number;
  name: string;
  email: string;
  role: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const authH = () => ({
  Authorization: `Bearer ${localStorage.getItem("token")}`,
  "Content-Type": "application/json",
});

const emptyForm = (): Omit<Technician, "id" | "created_at"> => ({
  name: "", phone: "", document: "", email: "", specialty: "", pix_key: "", hired_at: "", is_active: true, notes: "", user_id: null, restrict_to_own: false,
  service_commission_type: "percent", service_commission_value: 0,
});

// ─── Component ────────────────────────────────────────────────────────────────

export default function Technicians() {
  const ownScope = useOwnScope();
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [loading, setLoading]         = useState(true);
  const [search, setSearch]           = useState("");
  const [view, setView]               = useState<"cadastro" | "comissoes">("cadastro");

  const [profileId, setProfileId] = useState<number | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing]     = useState<Technician | null>(null);
  const [form, setForm]           = useState(emptyForm());
  const [saving, setSaving]       = useState(false);
  const [saved, setSaved]         = useState(false);

  const [teamUsers, setTeamUsers] = useState<TeamUser[]>([]);

  const techniciansPageTourRef = useRef<TechniciansPageTourHandle>(null);

  const fetchTechnicians = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch("/api/technicians", { headers: authH() });
      setTechnicians(await r.json());
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchTeamUsers = useCallback(async () => {
    const r = await fetch("/api/team", { headers: authH() });
    const d = await r.json();
    setTeamUsers(Array.isArray(d) ? d : []);
  }, []);

  useEffect(() => { fetchTechnicians(); fetchTeamUsers(); }, [fetchTechnicians, fetchTeamUsers]);

  const openNew = () => { setEditing(null); setForm(emptyForm()); setShowModal(true); };

  const openEdit = (t: Technician) => {
    setEditing(t);
    setForm({
      name: t.name, phone: t.phone ?? "", document: t.document ?? "", email: t.email ?? "", specialty: t.specialty ?? "", pix_key: t.pix_key ?? "", hired_at: t.hired_at ? String(t.hired_at).slice(0, 10) : "",
      is_active: t.is_active, notes: t.notes ?? "", user_id: t.user_id ?? null, restrict_to_own: !!t.restrict_to_own,
      service_commission_type: t.service_commission_type ?? "percent",
      service_commission_value: Number(t.service_commission_value ?? 0),
    });
    setShowModal(true);
  };

  const handleSave = async () => {
    if (!form.name.trim()) return;
    setSaving(true);
    try {
      const url    = editing ? `/api/technicians/${editing.id}` : "/api/technicians";
      const method = editing ? "PUT" : "POST";
      await fetch(url, { method, headers: authH(), body: JSON.stringify(form) });
      setSaved(true);
      setTimeout(() => setSaved(false), 1800);
      setShowModal(false);
      await fetchTechnicians();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm("Excluir este técnico? As ordens de serviço anteriores não serão afetadas.")) return;
    await fetch(`/api/technicians/${id}`, { method: "DELETE", headers: authH() });
    fetchTechnicians();
  };

  const handleToggleActive = async (t: Technician) => {
    await fetch(`/api/technicians/${t.id}`, {
      method: "PUT", headers: authH(),
      body: JSON.stringify({ ...t, is_active: !t.is_active }),
    });
    fetchTechnicians();
  };

  const filtered = technicians.filter((t) =>
    !search || t.name.toLowerCase().includes(search.toLowerCase())
  );

  // ── Canal de comunicação do TOUR DE PÁGINA (TechniciansPageTour) ──────────
  // Abre o modal "Novo Técnico" de verdade via openNew (ou openEdit com o
  // primeiro técnico da lista, se houver) e preenche campos de exemplo via
  // setForm — nunca chama handleSave (POST/PUT real), handleDelete
  // (window.confirm) nem handleToggleActive (PUT real fora do modal). Fechar
  // sempre via setShowModal(false) (equivalente a clicar fora ou no X, que já
  // fazem isso na tela real).
  useEffect(() => {
    const onOpenNewTechnician = () => openNew();
    const onFillTechnician = (e: Event) => {
      const detail = (e as CustomEvent<Partial<typeof form>>).detail;
      if (detail) setForm((prev) => ({ ...prev, ...detail }));
    };
    const onCloseTechnicianModal = () => setShowModal(false);
    const onOpenEditTechnician = () => {
      const list = Array.isArray(technicians) ? technicians : [];
      if (list.length > 0) openEdit(list[0]);
    };

    window.addEventListener(TECHNICIANS_PAGE_TOUR_EVENTS.openNewTechnician, onOpenNewTechnician);
    window.addEventListener(TECHNICIANS_PAGE_TOUR_EVENTS.fillTechnician, onFillTechnician);
    window.addEventListener(TECHNICIANS_PAGE_TOUR_EVENTS.closeTechnicianModal, onCloseTechnicianModal);
    window.addEventListener(TECHNICIANS_PAGE_TOUR_EVENTS.openEditTechnician, onOpenEditTechnician);
    return () => {
      window.removeEventListener(TECHNICIANS_PAGE_TOUR_EVENTS.openNewTechnician, onOpenNewTechnician);
      window.removeEventListener(TECHNICIANS_PAGE_TOUR_EVENTS.fillTechnician, onFillTechnician);
      window.removeEventListener(TECHNICIANS_PAGE_TOUR_EVENTS.closeTechnicianModal, onCloseTechnicianModal);
      window.removeEventListener(TECHNICIANS_PAGE_TOUR_EVENTS.openEditTechnician, onOpenEditTechnician);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [technicians]);

  if (ownScope && ownScope.kind === "technician") {
    return (
      <div className="space-y-4">
        <SectionTitle title="Minha comissão" icon={Wrench} description={"Olá, " + ownScope.name + ". Acompanhe as suas ordens de serviço e as suas comissões."} />
        <TechnicianProfile technicianId={ownScope.id} self />
      </div>
    );
  }

  return (
    <div data-tour="technicians-page" className="space-y-4">
      <SectionTitle
        title="Técnicos"
        icon={Wrench}
        description="Cadastro de técnicos e prestadores de serviço para atribuir em Ordens de Serviço"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Button data-tour="technicians-new-btn" size="sm" iconLeft={<Plus size={14} />} onClick={openNew}>
              Novo Técnico
            </Button>
            <Button
              variant="outline"
              size="sm"
              iconLeft={<HelpCircle size={14} />}
              onClick={() => techniciansPageTourRef.current?.start()}
              title="Tour guiado desta página"
            >
              <span className="sr-only sm:not-sr-only">Ajuda</span>
            </Button>
          </div>
        }
      />

      <TechniciansPageTour ref={techniciansPageTourRef} />

      <div className="flex gap-1 border-b border-slate-200">
        {([["cadastro", "Cadastro"], ["comissoes", "Comissão de Serviços"]] as const).map(([id, text]) => (
          <button key={id} type="button" onClick={() => setView(id)}
            className={cn("-mb-px border-b-2 px-3 py-2 text-[13px] font-medium transition-colors",
              view === id ? "border-blue-600 text-blue-700" : "border-transparent text-slate-500 hover:text-slate-800")}>
            {text}
          </button>
        ))}
      </div>

      {view === "comissoes" && <ServiceCommissions role="technician" />}

      {view === "cadastro" && <>
      {/* Search */}
      <Input
        wrapperClassName="max-w-sm"
        iconLeft={<Search size={14} />}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Buscar técnico..."
        aria-label="Buscar técnico"
      />

      {loading ? (
        <div role="status" className="flex justify-center py-12 text-sm text-slate-500">Carregando…</div>
      ) : filtered.length === 0 ? (
        <ContentCard>
          <EmptyState
            icon={Wrench}
            title="Nenhum técnico cadastrado"
            action={<Button size="sm" onClick={openNew}>Cadastrar primeiro técnico</Button>}
          />
        </ContentCard>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((t) => (
            <motion.div key={t.id}
              initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }}
              className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-3 transition-all hover:border-blue-200"
            >
              <div className="flex items-start gap-3">
                <div className={cn(
                  "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-base font-semibold text-white",
                  t.is_active ? "bg-blue-600" : "bg-slate-300"
                )}>
                  {t.name.charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <button type="button" onClick={() => setProfileId(t.id)} className="block max-w-full truncate text-left text-[13px] font-semibold text-slate-900 hover:text-blue-700">{t.name}</button>
                  {t.specialty && <p className="truncate text-[11px] font-medium text-blue-700">{t.specialty}</p>}
                  <Badge size="sm" dot color={t.is_active ? "success" : "default"} className="mt-0.5">
                    {t.is_active ? "Ativo" : "Inativo"}
                  </Badge>
                </div>
                <div className="flex shrink-0 gap-1">
                  <IconButton size="xs" aria-label="Editar técnico" onClick={() => openEdit(t)}>
                    <Edit2 size={13} />
                  </IconButton>
                  <IconButton size="xs" variant="danger" aria-label="Excluir técnico" onClick={() => handleDelete(t.id)}>
                    <Trash2 size={13} />
                  </IconButton>
                </div>
              </div>

              <div className="space-y-1">
                {t.phone && (
                  <div className="flex items-center gap-2 text-[11px] text-slate-500">
                    <Phone size={11} className="shrink-0" /> {t.phone}
                  </div>
                )}
                {t.email && (
                  <div className="flex items-center gap-2 text-[11px] text-slate-500">
                    <Mail size={11} className="shrink-0" /> {t.email}
                  </div>
                )}
                {t.document && (
                  <div className="flex items-center gap-2 text-[11px] text-slate-500">
                    <FileText size={11} className="shrink-0" /> {t.document}
                  </div>
                )}
              </div>

              {t.notes && (
                <p className="line-clamp-2 break-words rounded-lg bg-slate-50 px-2.5 py-2 text-[11px] text-slate-500">{t.notes}</p>
              )}

              <div className="rounded-lg bg-blue-50 px-2.5 py-1.5 text-[11px] text-blue-800">
                Comissão de serviços:{" "}
                <strong>
                  {Number(t.service_commission_value ?? 0) > 0
                    ? t.service_commission_type === "fixed"
                      ? `R$ ${Number(t.service_commission_value).toFixed(2).replace(".", ",")} por O.S.`
                      : `${Number(t.service_commission_value)}% do serviço`
                    : "não definida"}
                </strong>
              </div>

              <Button variant="primary" size="xs" fullWidth iconLeft={<Eye size={14} />} onClick={() => setProfileId(t.id)}>
                Ver ficha completa
              </Button>
              <Button
                data-tour="technician-toggle-active-btn"
                variant={t.is_active ? "outline" : "success"}
                size="xs"
                fullWidth
                iconLeft={t.is_active ? <ToggleRight size={14} /> : <ToggleLeft size={14} />}
                onClick={() => handleToggleActive(t)}
              >
                {t.is_active ? "Desativar" : "Ativar"}
              </Button>
            </motion.div>
          ))}
        </div>
      )}

      </>}

      {/* ══════════ MODAL CADASTRO / EDIÇÃO ══════════ */}
      <Modal
        open={showModal}
        onClose={() => setShowModal(false)}
        title={editing ? "Editar Técnico" : "Novo Técnico"}
        size="2xl"
        footer={
          <ModalFooter>
            <Button variant="outline" onClick={() => setShowModal(false)}>Cancelar</Button>
            <Button
              onClick={handleSave}
              disabled={saving || !form.name.trim()}
              iconLeft={saved ? <Check size={14} /> : undefined}
            >
              {saved ? "Salvo!" : saving ? "Salvando…" : editing ? "Atualizar" : "Cadastrar"}
            </Button>
          </ModalFooter>
        }
      >
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Coluna 1: dados pessoais */}
          <div className="space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Dados do técnico</p>
            <div data-tour="technician-form-name">
              <Input label="Nome *" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="Nome completo" />
            </div>
            <Input label="Função / especialidade" value={form.specialty ?? ""} onChange={(e) => setForm((f) => ({ ...f, specialty: e.target.value }))} placeholder="Ex.: Eletricista, Instalador, Técnico de ar-condicionado" />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input label="Telefone / WhatsApp" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} placeholder="(11) 99999-9999" />
              <Input label="CPF / CNPJ" value={form.document} onChange={(e) => setForm((f) => ({ ...f, document: e.target.value }))} placeholder="000.000.000-00" />
            </div>
            <Input label="E-mail" type="email" value={form.email ?? ""} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} placeholder="tecnico@email.com" />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input label="No time desde" type="date" value={form.hired_at ?? ""} onChange={(e) => setForm((f) => ({ ...f, hired_at: e.target.value }))} />
              <Input label="Chave PIX (para pagar comissão)" value={form.pix_key ?? ""} onChange={(e) => setForm((f) => ({ ...f, pix_key: e.target.value }))} placeholder="CPF, e-mail, telefone ou aleatória" />
            </div>
            <Textarea label="Observações" value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} rows={3} placeholder="Região de atendimento, disponibilidade, equipamentos próprios..." />
          </div>

          {/* Coluna 2: comissão e acesso */}
          <div className="space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Comissão e acesso</p>
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="mb-2 text-[12px] font-semibold text-slate-700">Comissão sobre serviços (Ordens de Serviço)</p>
              <div className="grid grid-cols-2 gap-3">
                <Select label="Tipo" value={form.service_commission_type ?? "percent"} onChange={(e) => setForm((f) => ({ ...f, service_commission_type: e.target.value as "percent" | "fixed" }))}>
                  <option value="percent">Porcentagem do serviço (%)</option>
                  <option value="fixed">Valor fixo por O.S. (R$)</option>
                </Select>
                <Input label={form.service_commission_type === "fixed" ? "Valor (R$)" : "Porcentagem (%)"} type="number" min={0} step={0.01}
                  value={form.service_commission_value ?? 0} onChange={(e) => setForm((f) => ({ ...f, service_commission_value: Number(e.target.value) }))} />
              </div>
              <p className="mt-1.5 text-[11px] text-slate-500">Vale para as O.S. concluídas deste técnico. Na ficha dele, aba Comissões, dá para ajustar uma O.S. específica e marcar como paga.</p>
            </div>

            <div className="rounded-lg border border-slate-200 p-3">
              <p className="mb-2 text-[12px] font-semibold text-slate-700">Login no sistema</p>
              <Select label="Vincular a um usuário do sistema" value={form.user_id ?? ""} onChange={(e) => setForm((f) => ({ ...f, user_id: e.target.value ? Number(e.target.value) : null }))}>
                <option value="">Nenhum</option>
                {teamUsers.map((u) => (<option key={u.id} value={u.id}>{u.name} ({u.email.endsWith("@sem-email.boxsys.invalid") ? "sem e-mail" : u.email})</option>))}
              </Select>
              {form.user_id ? (
                <label className="mt-3 flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-[12px] text-slate-700">
                  <input type="checkbox" className="mt-0.5" checked={!!form.restrict_to_own} onChange={(e) => setForm((f) => ({ ...f, restrict_to_own: e.target.checked }))} />
                  <span><strong>Ver somente o que é meu</strong><br />Se este usuário não for administrador, ele vê só as O.S. atribuídas a ele e as próprias comissões, e só acompanha e executa (andamento, checklist, fotos, marcar serviço como executado). Os menus que ele pode abrir continuam em Configurações → Equipe.</span>
                </label>
              ) : <p className="mt-1.5 text-[11px] text-slate-500">Com um login, o técnico entra no sistema, vê as próprias ordens e marca os serviços executados.</p>}
            </div>

            <div className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 py-3">
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-slate-700">Técnico Ativo</p>
                <p className="text-[11px] text-slate-500">Pode ser selecionado na Ordem de Serviço</p>
              </div>
              <Switch checked={form.is_active} onCheckedChange={(v) => setForm((f) => ({ ...f, is_active: v }))} aria-label="Técnico ativo" />
            </div>
          </div>
        </div>
      </Modal>

      {/* ══════════ FICHA COMPLETA ══════════ */}
      <Modal open={profileId !== null} onClose={() => setProfileId(null)} title="Ficha do técnico" size="full">
        {profileId !== null && <TechnicianProfile technicianId={profileId} />}
      </Modal>
    </div>
  );
}
