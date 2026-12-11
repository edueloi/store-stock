import { useCallback, useEffect, useState } from "react";
import { MessageCircle, Pencil, PawPrint, Plus, Search, Trash2 } from "lucide-react";
import { Button, ConfirmModal, EmptyState, Input, Modal, ModalFooter, Select, Switch, Textarea, useToast } from "../ui";
import { api, digits, errMsg, fmtDateBR, fmtPhone, money, SIZE_LABEL, SPECIES_EMOJI, SPECIES_LABEL, spDate, spTime, STATUS, waLink } from "./api";
import { CardsSkeleton, Chip, PageHead } from "./shared";
import RecordSummary from "./RecordSummary";
import type { PetPatient, Size, Species } from "./types";

function PetModal({ pet, onClose, onSaved }: { pet: PetPatient | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({
    tutor_name: pet?.tutor_name ?? "", tutor_phone: pet?.tutor_phone ? fmtPhone(pet.tutor_phone) : "", tutor_email: pet?.tutor_email ?? "",
    pet_name: pet?.pet_name ?? "", species: (pet?.species ?? "dog") as Species, breed: pet?.breed ?? "", size: (pet?.size ?? "medium") as Size,
    birth_date: pet?.birth_date ? pet.birth_date.slice(0, 10) : "", notes: pet?.notes ?? "",
    allergies: pet?.allergies ?? "", weight_kg: pet?.weight_kg != null ? String(pet.weight_kg).replace(".", ",") : "", coat_type: pet?.coat_type ?? "",
    grooming_preferences: pet?.grooming_preferences ?? "", vaccines_ok: !!pet?.vaccines_ok, vet_notes: pet?.vet_notes ?? "",
  });
  const [saving, setSaving] = useState(false);
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const valid = f.tutor_name.trim() && digits(f.tutor_phone).length >= 10 && f.pet_name.trim();

  const save = async () => {
    setSaving(true);
    try {
      await api(pet ? `/pets/${pet.id}` : "/pets", { method: pet ? "PUT" : "POST", body: { ...f, tutor_phone: digits(f.tutor_phone), tutor_email: f.tutor_email || null, breed: f.breed || null, birth_date: f.birth_date || null, notes: f.notes || null, vaccines_ok: f.vaccines_ok, allergies: f.allergies || null, weight_kg: f.weight_kg ? Number(f.weight_kg.replace(",", ".")) || null : null, coat_type: f.coat_type || null, grooming_preferences: f.grooming_preferences || null, vet_notes: f.vet_notes || null } });
      toast.success("Pet salvo."); onSaved();
    } catch (e) { toast.error(errMsg(e)); } finally { setSaving(false); }
  };

  return (
    <Modal isOpen onClose={onClose} size="lg" mobileStyle="bottom-sheet" title={pet ? "Editar pet e tutor" : "Novo pet"}
      footer={<ModalFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button onClick={save} loading={saving} disabled={!valid}>Salvar</Button></ModalFooter>}>
      <div className="space-y-5">
        <fieldset className="space-y-3"><legend className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-400">Tutor</legend>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input label="Nome" value={f.tutor_name} onChange={(e) => set({ tutor_name: e.target.value })} />
            <Input label="WhatsApp" inputMode="tel" placeholder="(11) 99999-9999" value={f.tutor_phone} onChange={(e) => set({ tutor_phone: e.target.value })} />
            <Input label="E-mail (opcional)" type="email" wrapperClassName="sm:col-span-2" value={f.tutor_email} onChange={(e) => set({ tutor_email: e.target.value })} />
          </div>
        </fieldset>
        <fieldset className="space-y-3"><legend className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-400">Pet</legend>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input label="Nome do pet" value={f.pet_name} onChange={(e) => set({ pet_name: e.target.value })} />
            <Input label="Raça" value={f.breed} onChange={(e) => set({ breed: e.target.value })} />
            <Select label="Espécie" value={f.species} onChange={(e) => set({ species: e.target.value as Species })} options={(["dog", "cat", "other"] as Species[]).map((s) => ({ value: s, label: SPECIES_LABEL[s] }))} />
            <Select label="Porte" value={f.size} onChange={(e) => set({ size: e.target.value as Size })} options={(["small", "medium", "large"] as Size[]).map((s) => ({ value: s, label: SIZE_LABEL[s] }))} />
            <Input label="Nascimento" type="date" value={f.birth_date} onChange={(e) => set({ birth_date: e.target.value })} />
            <Input label="Peso (kg)" inputMode="decimal" value={f.weight_kg} onChange={(e) => set({ weight_kg: e.target.value })} />
            <Select label="Tipo de pelo" value={f.coat_type} placeholder="Não informado" onChange={(e) => set({ coat_type: e.target.value })} options={["curto", "médio", "longo", "duplo", "cacheado"].map((c) => ({ value: c, label: c.charAt(0).toUpperCase() + c.slice(1) }))} />
          </div>
          <Input label="Alergias" placeholder="Shampoo, perfume, medicamentos…" value={f.allergies} onChange={(e) => set({ allergies: e.target.value })} />
          <Input label="Preferências de tosa" placeholder="Tosa bebê, sem perfume…" value={f.grooming_preferences} onChange={(e) => set({ grooming_preferences: e.target.value })} />
          <Switch checked={f.vaccines_ok} onCheckedChange={(v) => set({ vaccines_ok: v })} label="Vacinas em dia" />
          <Textarea label="Observações do veterinário" rows={2} value={f.vet_notes} onChange={(e) => set({ vet_notes: e.target.value })} />
          <Textarea label="Observações / alergias" rows={3} placeholder="Alergias, comportamento, cuidados…" value={f.notes} onChange={(e) => set({ notes: e.target.value })} />
        </fieldset>
      </div>
    </Modal>
  );
}

function PetDrawer({ id, onClose, onEdit }: { id: number; onClose: () => void; onEdit: (p: PetPatient) => void }) {
  const [pet, setPet] = useState<PetPatient | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { api<PetPatient>(`/pets/${id}`).then(setPet).catch((e) => setError(errMsg(e))); }, [id]);
  return (
    <Modal isOpen onClose={onClose} position="right" size="md" mobileStyle="fullscreen" title={pet ? `${SPECIES_EMOJI[pet.species]} ${pet.pet_name}` : "Ficha do pet"}
      subtitle={pet ? `${pet.breed ? pet.breed + " · " : ""}${SPECIES_LABEL[pet.species]} · porte ${SIZE_LABEL[pet.size].toLowerCase()}` : undefined}>
      {error ? <p className="text-sm text-rose-600">{error}</p> : !pet ? <div className="h-40 animate-pulse rounded-2xl bg-slate-100" /> : (
        <div className="space-y-5">
          <div className="space-y-1 rounded-2xl bg-slate-50 p-4 text-sm">
            <p className="font-bold text-slate-900">{pet.tutor_name}</p>
            <p className="text-slate-600">{fmtPhone(pet.tutor_phone)}{pet.tutor_email ? ` · ${pet.tutor_email}` : ""}</p>
            {pet.birth_date && <p className="text-slate-500">Nascimento: {fmtDateBR(pet.birth_date.slice(0, 10))}</p>}
            <div className="flex flex-wrap gap-1.5 pt-1">
              {pet.weight_kg ? <Chip>{String(pet.weight_kg).replace(".", ",")} kg</Chip> : null}
              {pet.coat_type && <Chip>Pelo {pet.coat_type}</Chip>}
              {pet.vaccines_ok != null && <Chip className={pet.vaccines_ok ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700"}>{pet.vaccines_ok ? "Vacinas em dia" : "Vacinas pendentes"}</Chip>}
            </div>
            {pet.allergies && <p className="mt-2 rounded-lg bg-rose-50 p-2 text-rose-800"><strong>Alergias:</strong> {pet.allergies}</p>}
            {pet.grooming_preferences && <p className="rounded-lg bg-blue-50 p-2 text-blue-800"><strong>Preferências:</strong> {pet.grooming_preferences}</p>}
            {pet.vet_notes && <p className="rounded-lg bg-slate-100 p-2 text-slate-700"><strong>Veterinário:</strong> {pet.vet_notes}</p>}
            {pet.notes && <p className="mt-2 rounded-lg bg-amber-50 p-2 text-amber-800">{pet.notes}</p>}
            {(pet.last_visit_at || pet.next_suggested_at) && <p className="pt-1 text-xs text-slate-500">{pet.last_visit_at && <>Última visita: <strong>{fmtDateBR(spDate(pet.last_visit_at))}</strong></>}{pet.next_suggested_at && <> · Retorno sugerido: <strong>{fmtDateBR(spDate(pet.next_suggested_at))}</strong></>}</p>}
            <div className="flex gap-2 pt-2">
              <Button size="sm" variant="outline" iconLeft={<Pencil size={14} />} onClick={() => onEdit(pet)}>Editar</Button>
              <a href={waLink(pet.tutor_phone)} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 text-sm font-semibold text-emerald-700"><MessageCircle size={14} /> WhatsApp</a>
            </div>
          </div>
          <div>
            <h3 className="mb-2 text-sm font-bold text-slate-800">Histórico de atendimentos</h3>
            {!pet.appointments?.length ? <p className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-sm text-slate-500">Nenhum atendimento ainda.</p> : (
              <ol className="relative ml-2 space-y-4 border-l-2 border-slate-200 pl-5">
                {pet.appointments.map((a) => (
                  <li key={a.id} className="relative">
                    <span className={`absolute -left-[27px] top-1 h-3 w-3 rounded-full ring-4 ring-white ${STATUS[a.status].dot}`} />
                    <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0"><p className="truncate text-sm font-bold text-slate-900">{a.service?.name ?? "Serviço"}</p><p className="text-xs text-slate-500">{fmtDateBR(spDate(a.start_at))} às {spTime(a.start_at)} · {money(a.price)}{a.professional ? ` · ${a.professional.name}` : ""}</p></div>
                        <Chip className={STATUS[a.status].chip}>{STATUS[a.status].label}</Chip>
                      </div>
                      {(a.before_photo_url || a.after_photo_url) && <div className="mt-2 grid grid-cols-2 gap-2">{[a.before_photo_url, a.after_photo_url].map((u, i) => u ? <img key={i} src={u} alt={i ? "Depois" : "Antes"} className="aspect-[4/3] w-full rounded-lg object-cover" /> : null)}</div>}
                      <RecordSummary r={a.record} />
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}

export default function PetsPage() {
  const toast = useToast();
  const [search, setSearch] = useState("");
  const [list, setList] = useState<PetPatient[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [edit, setEdit] = useState<PetPatient | null | "new">(null);
  const [open, setOpen] = useState<number | null>(null);
  const [del, setDel] = useState<PetPatient | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { const d = await api<PetPatient[]>(`/pets?search=${encodeURIComponent(search)}`); setList(Array.isArray(d) ? d : []); } catch (e) { setError(errMsg(e)); } finally { setLoading(false); }
  }, [search]);
  useEffect(() => { const t = setTimeout(() => void load(), 250); return () => clearTimeout(t); }, [load]);

  const remove = async () => {
    if (!del) return; setDeleting(true);
    try { await api(`/pets/${del.id}`, { method: "DELETE" }); toast.success("Pet removido."); setDel(null); void load(); } catch (e) { toast.error(errMsg(e)); } finally { setDeleting(false); }
  };

  return (
    <div>
      <PageHead title="Pets & Tutores" subtitle="Fichas dos clientes e histórico de atendimentos" action={<Button iconLeft={<Plus size={16} />} onClick={() => setEdit("new")}>Novo pet</Button>} />
      <Input aria-label="Buscar" iconLeft={<Search size={16} />} placeholder="Buscar por pet, tutor ou telefone…" value={search} onChange={(e) => setSearch(e.target.value)} wrapperClassName="mb-4 max-w-xl" />
      {loading && list.length === 0 ? <CardsSkeleton /> : error ? <EmptyState title="Erro ao carregar" description={error} action={<Button onClick={load}>Tentar novamente</Button>} />
        : list.length === 0 ? <EmptyState icon={PawPrint} title={search ? "Nenhum resultado" : "Nenhum pet cadastrado"} description={search ? "Tente outro termo de busca." : "Os pets aparecem aqui quando agendam pela página pública ou quando você cadastra."} action={!search && <Button onClick={() => setEdit("new")}>Cadastrar pet</Button>} />
        : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {list.map((p) => (
              <article key={p.id} className="group flex flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:shadow-md">
                <button type="button" onClick={() => setOpen(p.id)} className="flex min-w-0 items-center gap-3 text-left">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-50 to-violet-100 text-2xl">{SPECIES_EMOJI[p.species]}</span>
                  <div className="min-w-0"><h3 className="truncate font-bold text-slate-900">{p.pet_name}</h3><p className="truncate text-sm text-slate-500">{p.breed || SPECIES_LABEL[p.species]} · {SIZE_LABEL[p.size]}</p></div>
                </button>
                <div className="mt-3 min-w-0 border-t border-slate-100 pt-3 text-sm"><p className="truncate font-semibold text-slate-700">{p.tutor_name}</p><p className="text-slate-500">{fmtPhone(p.tutor_phone)}</p></div>
                {p.notes && <p className="mt-2 line-clamp-2 rounded-lg bg-amber-50 px-2 py-1 text-xs text-amber-800">{p.notes}</p>}
                <div className="mt-3 flex items-center gap-1.5">
                  <Button size="sm" variant="outline" onClick={() => setOpen(p.id)}>Ver ficha</Button>
                  <button aria-label={`Editar ${p.pet_name}`} onClick={() => setEdit(p)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><Pencil size={16} /></button>
                  <button aria-label={`Excluir ${p.pet_name}`} onClick={() => setDel(p)} className="rounded-lg p-2 text-rose-500 hover:bg-rose-50"><Trash2 size={16} /></button>
                </div>
              </article>
            ))}
          </div>
        )}
      {open !== null && <PetDrawer id={open} onClose={() => setOpen(null)} onEdit={(p) => { setOpen(null); setEdit(p); }} />}
      {edit && <PetModal pet={edit === "new" ? null : edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); void load(); }} />}
      <ConfirmModal isOpen={!!del} onClose={() => setDel(null)} onConfirm={remove} loading={deleting} title="Excluir pet?" message={`A ficha de "${del?.pet_name}" será removida.`} confirmLabel="Excluir" />
    </div>
  );
}
