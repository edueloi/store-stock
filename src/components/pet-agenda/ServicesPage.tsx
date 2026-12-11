import { useCallback, useEffect, useState } from "react";
import { Clock, Pencil, Plus, Scissors, Trash2 } from "lucide-react";
import { Button, ConfirmModal, EmptyState, Input, Modal, ModalFooter, Select, Switch, Textarea, useToast } from "../ui";
import { api, errMsg, money, SPECIES_LABEL } from "./api";
import { CardsSkeleton, Chip, ColorField, PageHead } from "./shared";
import type { PetService } from "./types";

const parseNum = (s: string) => Number(String(s).replace(/\./g, "").replace(",", ".")) || 0;
const numStr = (n?: number | null) => (n == null ? "" : String(n).replace(".", ","));

function ServiceModal({ svc, onClose, onSaved }: { svc: PetService | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({
    name: svc?.name ?? "", description: svc?.description ?? "", duration_min: String(svc?.duration_min ?? 60), price: numStr(svc?.price ?? 0),
    bySize: !!svc?.price_by_size, small: numStr(svc?.price_by_size?.small), medium: numStr(svc?.price_by_size?.medium), large: numStr(svc?.price_by_size?.large),
    species: svc?.species ?? "all", color: svc?.color ?? "#3b82f6", is_active: svc?.is_active ?? true, sort_order: String(svc?.sort_order ?? 0),
  });
  const [saving, setSaving] = useState(false);
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const dur = Number(f.duration_min);
  const valid = f.name.trim() && dur >= 5 && dur % 5 === 0;

  const save = async () => {
    setSaving(true);
    try {
      const body = {
        name: f.name.trim(), description: f.description.trim() || null, duration_min: dur, price: parseNum(f.price), species: f.species, color: f.color, is_active: f.is_active, sort_order: Number(f.sort_order) || 0,
        price_by_size: f.bySize ? { small: parseNum(f.small), medium: parseNum(f.medium), large: parseNum(f.large) } : null,
      };
      await api(svc ? `/services/${svc.id}` : "/services", { method: svc ? "PUT" : "POST", body });
      toast.success("Serviço salvo."); onSaved();
    } catch (e) { toast.error(errMsg(e)); } finally { setSaving(false); }
  };

  return (
    <Modal isOpen onClose={onClose} size="md" mobileStyle="bottom-sheet" title={svc ? "Editar serviço" : "Novo serviço"}
      footer={<ModalFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button onClick={save} loading={saving} disabled={!valid}>Salvar</Button></ModalFooter>}>
      <div className="space-y-4">
        <Input label="Nome" placeholder="Banho e tosa" value={f.name} onChange={(e) => set({ name: e.target.value })} />
        <Textarea label="Descrição" rows={2} value={f.description} onChange={(e) => set({ description: e.target.value })} />
        <div className="grid grid-cols-2 gap-3">
          <Input label="Duração (min)" type="number" min={5} step={5} value={f.duration_min} onChange={(e) => set({ duration_min: e.target.value })} hint="Múltiplos de 5" error={f.duration_min && !valid && f.name ? "Use múltiplos de 5" : undefined} />
          <Input label="Preço base (R$)" inputMode="decimal" value={f.price} onChange={(e) => set({ price: e.target.value })} />
        </div>
        <Switch checked={f.bySize} onCheckedChange={(v) => set({ bySize: v })} label="Preço por porte" description="Valores diferentes para pets pequenos, médios e grandes" />
        {f.bySize && (
          <div className="grid grid-cols-3 gap-2">
            <Input label="Pequeno" inputMode="decimal" value={f.small} onChange={(e) => set({ small: e.target.value })} />
            <Input label="Médio" inputMode="decimal" value={f.medium} onChange={(e) => set({ medium: e.target.value })} />
            <Input label="Grande" inputMode="decimal" value={f.large} onChange={(e) => set({ large: e.target.value })} />
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Select label="Espécie" value={f.species} onChange={(e) => set({ species: e.target.value as PetService["species"] })} options={(["all", "dog", "cat", "other"] as const).map((s) => ({ value: s, label: s === "all" ? "Todas" : SPECIES_LABEL[s] }))} />
          <Input label="Ordem" type="number" value={f.sort_order} onChange={(e) => set({ sort_order: e.target.value })} />
        </div>
        <ColorField label="Cor" value={f.color} onChange={(c) => set({ color: c })} />
        <Switch checked={f.is_active} onCheckedChange={(v) => set({ is_active: v })} label="Serviço ativo" description="Inativos não aparecem para agendamento" />
      </div>
    </Modal>
  );
}

export default function ServicesPage() {
  const toast = useToast();
  const [list, setList] = useState<PetService[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [edit, setEdit] = useState<PetService | null | "new">(null);
  const [del, setDel] = useState<PetService | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { const d = await api<PetService[]>("/services"); setList(Array.isArray(d) ? d : []); } catch (e) { setError(errMsg(e)); } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const remove = async () => {
    if (!del) return; setDeleting(true);
    try { await api(`/services/${del.id}`, { method: "DELETE" }); toast.success("Serviço removido."); setDel(null); void load(); } catch (e) { toast.error(errMsg(e)); } finally { setDeleting(false); }
  };

  return (
    <div>
      <PageHead title="Serviços" subtitle="O que sua loja oferece para agendamento" action={<Button iconLeft={<Plus size={16} />} onClick={() => setEdit("new")}>Novo serviço</Button>} />
      {loading ? <CardsSkeleton /> : error ? <EmptyState title="Erro ao carregar serviços" description={error} action={<Button onClick={load}>Tentar novamente</Button>} />
        : list.length === 0 ? <EmptyState icon={Scissors} title="Nenhum serviço cadastrado" description="Cadastre banho, tosa, hidratação… com duração e preço." action={<Button onClick={() => setEdit("new")}>Cadastrar primeiro serviço</Button>} />
        : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {[...list].sort((a, b) => a.sort_order - b.sort_order).map((s) => (
              <article key={s.id} className={`relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:shadow-md ${s.is_active ? "" : "opacity-60"}`}>
                <span className="absolute inset-y-0 left-0 w-1.5" style={{ background: s.color || "#3b82f6" }} />
                <div className="flex items-start justify-between gap-2 pl-2">
                  <div className="min-w-0"><h3 className="truncate font-bold text-slate-900">{s.name}</h3>{s.description && <p className="mt-0.5 line-clamp-2 text-sm text-slate-500">{s.description}</p>}</div>
                  <div className="flex shrink-0"><button aria-label={`Editar ${s.name}`} onClick={() => setEdit(s)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><Pencil size={16} /></button><button aria-label={`Excluir ${s.name}`} onClick={() => setDel(s)} className="rounded-lg p-2 text-rose-500 hover:bg-rose-50"><Trash2 size={16} /></button></div>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-1.5 pl-2">
                  <Chip className="bg-blue-50 text-blue-700"><Clock size={11} className="mr-1" />{s.duration_min} min</Chip>
                  <Chip>{s.species === "all" ? "Todas as espécies" : SPECIES_LABEL[s.species]}</Chip>
                  {!s.is_active && <Chip className="bg-slate-200">Inativo</Chip>}
                </div>
                <div className="mt-3 pl-2">
                  {s.price_by_size ? (
                    <div className="flex gap-3 text-sm">{(["small", "medium", "large"] as const).map((k) => <div key={k}><p className="text-[10px] font-bold uppercase text-slate-400">{k === "small" ? "P" : k === "medium" ? "M" : "G"}</p><p className="font-bold text-slate-900">{money(s.price_by_size?.[k] ?? s.price)}</p></div>)}</div>
                  ) : <p className="text-xl font-extrabold text-slate-900">{money(s.price)}</p>}
                </div>
              </article>
            ))}
          </div>
        )}
      {edit && <ServiceModal svc={edit === "new" ? null : edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); void load(); }} />}
      <ConfirmModal isOpen={!!del} onClose={() => setDel(null)} onConfirm={remove} loading={deleting} title="Excluir serviço?" message={`"${del?.name}" será removido (ou desativado se já tiver agendamentos).`} confirmLabel="Excluir" />
    </div>
  );
}
