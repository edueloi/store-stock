import { useCallback, useEffect, useState } from "react";
import { Pencil, Plus, Trash2, Users } from "lucide-react";
import { Button, ConfirmModal, EmptyState, Input, Modal, ModalFooter, Switch, useToast } from "../ui";
import { api, errMsg } from "./api";
import { CardsSkeleton, Chip, ColorField, PageHead } from "./shared";
import type { PetProfessional, PetService } from "./types";

function ProfModal({ prof, services, onClose, onSaved }: { prof: PetProfessional | null; services: PetService[]; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ name: prof?.name ?? "", specialty: prof?.specialty ?? "", color: prof?.color ?? "#8b5cf6", is_active: prof?.is_active ?? true });
  const [all, setAll] = useState(!prof?.service_ids);
  const [ids, setIds] = useState<number[]>(prof?.service_ids ?? []);
  const [saving, setSaving] = useState(false);
  const toggle = (id: number) => setIds((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));

  const save = async () => {
    setSaving(true);
    try {
      await api(prof ? `/professionals/${prof.id}` : "/professionals", { method: prof ? "PUT" : "POST", body: { ...f, name: f.name.trim(), specialty: f.specialty.trim() || null, service_ids: all ? null : ids } });
      toast.success("Profissional salvo."); onSaved();
    } catch (e) { toast.error(errMsg(e)); } finally { setSaving(false); }
  };

  return (
    <Modal isOpen onClose={onClose} size="md" mobileStyle="bottom-sheet" title={prof ? "Editar profissional" : "Novo profissional"}
      footer={<ModalFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button onClick={save} loading={saving} disabled={!f.name.trim() || (!all && ids.length === 0)}>Salvar</Button></ModalFooter>}>
      <div className="space-y-4">
        <Input label="Nome" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <Input label="Especialidade" placeholder="Tosadora, banhista…" value={f.specialty} onChange={(e) => setF({ ...f, specialty: e.target.value })} />
        <ColorField label="Cor na agenda" value={f.color} onChange={(c) => setF({ ...f, color: c })} />
        <div>
          <Switch checked={all} onCheckedChange={setAll} label="Realiza todos os serviços" />
          {!all && (
            <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Serviços que realiza">
              {services.length === 0 && <p className="text-sm text-slate-500">Cadastre serviços primeiro.</p>}
              {services.map((s) => (
                <button key={s.id} type="button" aria-pressed={ids.includes(s.id)} onClick={() => toggle(s.id)}
                  className={`rounded-full border px-3 py-1.5 text-sm font-semibold transition ${ids.includes(s.id) ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-blue-300"}`}>{s.name}</button>
              ))}
            </div>
          )}
        </div>
        <Switch checked={f.is_active} onCheckedChange={(v) => setF({ ...f, is_active: v })} label="Ativo" description="Inativos não recebem agendamentos" />
      </div>
    </Modal>
  );
}

export default function ProfessionalsPage() {
  const toast = useToast();
  const [list, setList] = useState<PetProfessional[]>([]);
  const [services, setServices] = useState<PetService[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [edit, setEdit] = useState<PetProfessional | null | "new">(null);
  const [del, setDel] = useState<PetProfessional | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const [p, s] = await Promise.all([api<PetProfessional[]>("/professionals"), api<PetService[]>("/services")]);
      setList(Array.isArray(p) ? p : []); setServices(Array.isArray(s) ? s : []);
    } catch (e) { setError(errMsg(e)); } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const remove = async () => {
    if (!del) return; setDeleting(true);
    try { await api(`/professionals/${del.id}`, { method: "DELETE" }); toast.success("Profissional removido."); setDel(null); void load(); } catch (e) { toast.error(errMsg(e)); } finally { setDeleting(false); }
  };

  return (
    <div>
      <PageHead title="Profissionais" subtitle="Cada profissional tem sua própria coluna na agenda" action={<Button iconLeft={<Plus size={16} />} onClick={() => setEdit("new")}>Novo profissional</Button>} />
      {loading ? <CardsSkeleton n={3} /> : error ? <EmptyState title="Erro ao carregar profissionais" description={error} action={<Button onClick={load}>Tentar novamente</Button>} />
        : list.length === 0 ? <EmptyState icon={Users} title="Nenhum profissional cadastrado" description="Sem profissionais, a agenda usa a capacidade geral da loja. Cadastre para agendar por pessoa." action={<Button onClick={() => setEdit("new")}>Cadastrar profissional</Button>} />
        : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {[...list].sort((a, b) => a.sort_order - b.sort_order).map((p) => {
              const names = p.service_ids ? services.filter((s) => p.service_ids!.includes(s.id)).map((s) => s.name) : null;
              return (
                <article key={p.id} className={`rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:shadow-md ${p.is_active ? "" : "opacity-60"}`}>
                  <div className="flex items-center gap-3">
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-lg font-extrabold text-white" style={{ background: p.color || "#8b5cf6" }}>{p.name.charAt(0).toUpperCase()}</span>
                    <div className="min-w-0 flex-1"><h3 className="truncate font-bold text-slate-900">{p.name}</h3><p className="truncate text-sm text-slate-500">{p.specialty || "Profissional"}</p></div>
                    <button aria-label={`Editar ${p.name}`} onClick={() => setEdit(p)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><Pencil size={16} /></button>
                    <button aria-label={`Excluir ${p.name}`} onClick={() => setDel(p)} className="rounded-lg p-2 text-rose-500 hover:bg-rose-50"><Trash2 size={16} /></button>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {names === null ? <Chip className="bg-blue-50 text-blue-700">Todos os serviços</Chip> : names.length ? names.map((n) => <Chip key={n}>{n}</Chip>) : <Chip>Nenhum serviço</Chip>}
                    {!p.is_active && <Chip className="bg-slate-200">Inativo</Chip>}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      {edit && <ProfModal prof={edit === "new" ? null : edit} services={services} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); void load(); }} />}
      <ConfirmModal isOpen={!!del} onClose={() => setDel(null)} onConfirm={remove} loading={deleting} title="Excluir profissional?" message={`"${del?.name}" será removido (ou desativado se tiver histórico).`} confirmLabel="Excluir" />
    </div>
  );
}
