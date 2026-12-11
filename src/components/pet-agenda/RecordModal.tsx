import { useRef, useState } from "react";
import { Camera, ClipboardList, Image as ImageIcon, Scissors, Trash2 } from "lucide-react";
import { Button, FormRow, IconButton, Input, Modal, ModalFooter, PanelCard, Select, Textarea, useToast } from "../ui";
import { api, errMsg } from "./api";
import { PetAvatar } from "./shared";
import type { ApptRecord, PetAppointment } from "./types";

const GROOMING = ["Tosa higiênica", "Tosa bebê", "Tosa na máquina", "Tosa na tesoura", "Tosa da raça", "Só banho", "Hidratação", "Corte de unhas", "Limpeza de ouvidos", "Escovação de dentes"];
const BEHAVIOR = [{ value: "", label: "Não informado" }, { value: "calm", label: "Calmo" }, { value: "agitated", label: "Agitado" }, { value: "aggressive", label: "Bravo / agressivo" }, { value: "fearful", label: "Medroso" }];

function Photo({ label, url, onChange }: { label: string; url?: string | null; onChange: (u: string | null) => void }) {
  const toast = useToast();
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const up = async (file: File) => {
    setBusy(true);
    try {
      const form = new FormData(); form.append("image", file);
      const res = await fetch("/api/upload/service-order-photo", { method: "POST", headers: { Authorization: `Bearer ${localStorage.getItem("token")}` }, body: form });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d?.error || "Falha no envio da foto");
      onChange(d.url);
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <div className="min-w-0">
      <span className="ds-label mb-1.5 block">{label}</span>
      <div className="relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-lg border border-dashed border-slate-300 bg-slate-50">
        {url ? (
          <>
            <img src={url} alt={label} className="h-full w-full object-cover" />
            <IconButton aria-label={`Remover ${label.toLowerCase()}`} variant="outline" size="sm" className="absolute right-1.5 top-1.5 bg-white" onClick={() => onChange(null)}><Trash2 size={14} /></IconButton>
          </>
        ) : (
          <div className="flex flex-col items-center gap-1.5 px-2 text-center">
            <ImageIcon size={22} className="text-slate-300" aria-hidden="true" />
            <Button size="sm" variant="outline" iconLeft={<Camera size={14} />} loading={busy} onClick={() => ref.current?.click()}>Adicionar</Button>
          </div>
        )}
      </div>
      <input ref={ref} type="file" accept="image/*" capture="environment" hidden aria-label={`Enviar ${label.toLowerCase()}`} onChange={(e) => { const f = e.target.files?.[0]; if (f) void up(f); e.target.value = ""; }} />
    </div>
  );
}

export default function RecordModal({ appt, onClose, onSaved }: { appt: PetAppointment; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const r0: ApptRecord = appt.record || {};
  const [r, setR] = useState<ApptRecord>({ ...r0, services_done: r0.services_done ?? [] });
  const [before, setBefore] = useState(appt.before_photo_url ?? null);
  const [after, setAfter] = useState(appt.after_photo_url ?? null);
  const [saving, setSaving] = useState(false);
  const [weight, setWeight] = useState(r0.weight_kg != null ? String(r0.weight_kg).replace(".", ",") : "");
  const set = (p: Partial<ApptRecord>) => setR((x) => ({ ...x, ...p }));
  const done = r.services_done ?? [];
  const toggle = (s: string) => set({ services_done: done.includes(s) ? done.filter((x) => x !== s) : [...done, s] });
  const numOrU = (v: string) => (v === "" ? undefined : Number(v.replace(",", ".")));

  const save = async () => {
    setSaving(true);
    try {
      await api(`/appointments/${appt.id}`, { method: "PATCH", body: { record: r, before_photo_url: before, after_photo_url: after } });
      toast.success("Registro salvo."); onSaved();
    } catch (e) { toast.error(errMsg(e)); } finally { setSaving(false); }
  };

  return (
    <Modal isOpen onClose={onClose} size="lg" mobileStyle="fullscreen" title="Registro do atendimento" subtitle={`${appt.patient?.pet_name ?? ""} · ${appt.service?.name ?? ""}`}
      footer={<ModalFooter><Button variant="outline" onClick={onClose} disabled={saving}>Cancelar</Button><Button onClick={save} loading={saving} iconLeft={<ClipboardList size={14} />}>Salvar registro</Button></ModalFooter>}>
      <div className="space-y-4">
        <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
          <PetAvatar patient={appt.patient} size="sm" />
          <p className="min-w-0 flex-1 truncate text-xs text-slate-600"><strong className="font-medium text-slate-900">{appt.patient?.pet_name}</strong> · {appt.patient?.tutor_name}</p>
        </div>

        <PanelCard title="Fotos" description="Antes e depois ficam no histórico do pet." icon={Camera}>
          <div className="grid grid-cols-2 gap-3"><Photo label="Foto antes" url={before} onChange={setBefore} /><Photo label="Foto depois" url={after} onChange={setAfter} /></div>
        </PanelCard>

        <PanelCard title="O que foi feito" description="Toque para marcar os serviços realizados." icon={Scissors}>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Serviços realizados">
            {[...new Set([...GROOMING, ...done])].map((g) => (
              <Button key={g} size="sm" variant={done.includes(g) ? "primary" : "outline"} aria-pressed={done.includes(g)} className="h-9" onClick={() => toggle(g)}>{g}</Button>
            ))}
          </div>
        </PanelCard>

        <PanelCard title="Detalhes" icon={ClipboardList}>
          <div className="space-y-3">
            <FormRow cols={2}>
              <Input label="Tipo de banho" placeholder="Hidratante, antipulgas…" value={r.bath_type ?? ""} onChange={(e) => set({ bath_type: e.target.value })} />
              <Input label="Estilo de tosa" placeholder="Máquina 7, tesoura…" value={r.grooming_style ?? ""} onChange={(e) => set({ grooming_style: e.target.value })} />
              <Input label="Condição do pelo" placeholder="Nós, sujo, pelos soltos…" value={r.coat_condition ?? ""} onChange={(e) => set({ coat_condition: e.target.value })} />
              <Select label="Comportamento" value={r.behavior ?? ""} onChange={(e) => set({ behavior: e.target.value || undefined })} options={BEHAVIOR} />
              <Input label="Produtos usados" value={r.products_used ?? ""} onChange={(e) => set({ products_used: e.target.value })} />
              <Input label="Pertences (laço, coleira…)" value={r.belongings ?? ""} onChange={(e) => set({ belongings: e.target.value })} />
              <Input label="Peso (kg)" inputMode="decimal" value={weight} onChange={(e) => { setWeight(e.target.value); set({ weight_kg: numOrU(e.target.value) }); }} />
              <Input label="Retorno sugerido (dias)" type="number" min={0} hint="O sistema usa para sugerir a próxima visita." value={r.next_visit_days ?? ""} onChange={(e) => set({ next_visit_days: numOrU(e.target.value) })} />
            </FormRow>
            <Textarea label="Pele / observações de saúde" rows={2} value={r.skin_notes ?? ""} onChange={(e) => set({ skin_notes: e.target.value })} />
            <Textarea label="Observações gerais" rows={3} value={r.observations ?? ""} onChange={(e) => set({ observations: e.target.value })} />
          </div>
        </PanelCard>
      </div>
    </Modal>
  );
}
