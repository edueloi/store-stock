import { useMemo, useRef, useState } from "react";
import { HeartPulse, PawPrint, Scissors, UserRound } from "lucide-react";
import { Button, FilterLineSegmented, Input, Modal, ModalFooter, PanelCard, Select, Textarea, useToast } from "../ui";
import { api, digits, errMsg, fmtPhone, spDate } from "./api";
import { FieldGroup, maskPhoneInput, QuickText, SPECIES_ICON } from "./CadastrosUi";
import { COAT_LABEL, COAT_OPTIONS, SIZE_HINT } from "./PetsParts";
import type { PetPatient, Size, Species } from "./types";

const SPECIES_OPTIONS = (["dog", "cat", "other"] as Species[]).map((s) => ({ value: s, label: s === "dog" ? "Cachorro" : s === "cat" ? "Gato" : "Outro", icon: <span aria-hidden>{SPECIES_ICON[s]}</span> }));
const SIZE_OPTIONS = [{ value: "small", label: "Pequeno" }, { value: "medium", label: "Médio" }, { value: "large", label: "Grande" }] as { value: Size; label: string }[];
const VACCINE_OPTIONS = [{ value: "unknown", label: "Não informado" }, { value: "yes", label: "Em dia" }, { value: "no", label: "Pendentes" }];
const CARE_TAGS = ["Medroso", "Agitado", "Não gosta de secador", "Morde", "Idoso", "Pele sensível"];
const GROOMING_TAGS = ["Tosa bebê", "Tosa higiênica", "Na máquina", "Na tesoura", "Sem perfume", "Com laço", "Hidratação"];

/** Criar/editar pet e tutor. Em telas pequenas ocupa a tela toda, com rodapé fixo. */
export default function PetFormModal({ pet, onClose, onSaved }: { pet: PetPatient | null; onClose: () => void; onSaved: (saved: PetPatient) => void }) {
  const toast = useToast();
  const today = useMemo(() => spDate(new Date()), []);
  const [f, setF] = useState({
    tutor_name: pet?.tutor_name ?? "", tutor_phone: pet?.tutor_phone ? fmtPhone(pet.tutor_phone) : "", tutor_email: pet?.tutor_email ?? "",
    pet_name: pet?.pet_name ?? "", species: (pet?.species ?? "dog") as Species, breed: pet?.breed ?? "", size: (pet?.size ?? "medium") as Size,
    birth_date: pet?.birth_date ? pet.birth_date.slice(0, 10) : "", weight_kg: pet?.weight_kg != null && pet.weight_kg !== "" ? String(pet.weight_kg).replace(".", ",") : "",
    allergies: pet?.allergies ?? "", vaccines: pet?.vaccines_ok == null ? "unknown" : pet.vaccines_ok ? "yes" : "no", vet_notes: pet?.vet_notes ?? "", notes: pet?.notes ?? "",
    coat_type: (pet?.coat_type ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(), grooming_preferences: pet?.grooming_preferences ?? "",
  });
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const touch = (k: string) => setTouched((t) => ({ ...t, [k]: true }));

  const phoneDigits = digits(f.tutor_phone);
  const weight = f.weight_kg.trim() ? Number(f.weight_kg.replace(",", ".")) : null;
  const errors: Record<string, string> = {};
  if (!f.tutor_name.trim()) errors.tutor_name = "Informe o nome do tutor.";
  if (phoneDigits.length < 10) errors.tutor_phone = "Informe o WhatsApp com DDD.";
  if (f.tutor_email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.tutor_email.trim())) errors.tutor_email = "E-mail inválido.";
  if (!f.pet_name.trim()) errors.pet_name = "Informe o nome do pet.";
  if (weight != null && (!Number.isFinite(weight) || weight <= 0 || weight > 200)) errors.weight_kg = "Use um peso entre 0 e 200 kg.";
  if (f.birth_date && f.birth_date > today) errors.birth_date = "A data não pode ser futura.";
  const err = (k: string) => (submitted || touched[k] ? errors[k] : undefined);

  const save = async () => {
    if (savingRef.current) return;
    setSubmitted(true);
    if (Object.keys(errors).length) { toast.error("Revise os campos destacados."); return; }
    savingRef.current = true; setSaving(true);
    try {
      const body = {
        tutor_name: f.tutor_name.trim(), tutor_phone: phoneDigits, tutor_email: f.tutor_email.trim() || null,
        pet_name: f.pet_name.trim(), species: f.species, breed: f.breed.trim() || null, size: f.size,
        birth_date: f.birth_date || null, weight_kg: weight, allergies: f.allergies.trim() || null,
        vaccines_ok: f.vaccines === "unknown" ? null : f.vaccines === "yes", vet_notes: f.vet_notes.trim() || null, notes: f.notes.trim() || null,
        coat_type: f.coat_type || null, grooming_preferences: f.grooming_preferences.trim() || null,
      };
      const saved = await api<PetPatient>(pet ? `/pets/${pet.id}` : "/pets", { method: pet ? "PUT" : "POST", body });
      toast.success(pet ? "Cadastro atualizado." : `${f.pet_name.trim()} foi cadastrado.`);
      onSaved(saved);
    } catch (e) { toast.error(errMsg(e)); } finally { savingRef.current = false; setSaving(false); }
  };

  return (
    <Modal isOpen onClose={saving ? () => {} : onClose} size="xl" mobileStyle="fullscreen" title={pet ? `Editar ${pet.pet_name}` : "Novo pet"}
      subtitle="Tutor, dados do pet, saúde e preferências de tosa"
      footer={<ModalFooter><Button variant="outline" onClick={onClose} disabled={saving}>Cancelar</Button><Button onClick={save} loading={saving}>{pet ? "Salvar alterações" : "Cadastrar pet"}</Button></ModalFooter>}>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="min-w-0 space-y-3">
          <PanelCard title="Tutor" description="Quem recebe os avisos por WhatsApp" icon={UserRound}>
            <div className="space-y-3">
              <Input label="Nome do tutor" value={f.tutor_name} onChange={(e) => set({ tutor_name: e.target.value })} onBlur={() => touch("tutor_name")} error={err("tutor_name")} autoComplete="name" maxLength={120} showCount={false} />
              <Input label="WhatsApp" inputMode="tel" placeholder="(11) 99999-9999" value={f.tutor_phone} onChange={(e) => set({ tutor_phone: maskPhoneInput(e.target.value) })} onBlur={() => touch("tutor_phone")} error={err("tutor_phone")} autoComplete="tel" />
              <Input label="E-mail (opcional)" type="email" value={f.tutor_email} onChange={(e) => set({ tutor_email: e.target.value })} onBlur={() => touch("tutor_email")} error={err("tutor_email")} autoComplete="email" />
            </div>
          </PanelCard>

          <PanelCard title="Pet" description="Como ele é" icon={PawPrint}>
            <div className="space-y-3">
              <Input label="Nome do pet" value={f.pet_name} onChange={(e) => set({ pet_name: e.target.value })} onBlur={() => touch("pet_name")} error={err("pet_name")} maxLength={80} showCount={false} />
              <FieldGroup label="Espécie">
                <FilterLineSegmented<Species> value={f.species} onChange={(v) => set({ species: v })} options={SPECIES_OPTIONS} />
              </FieldGroup>
              <FieldGroup label="Porte" hint={`${f.size === "small" ? "Pequeno" : f.size === "medium" ? "Médio" : "Grande"}: ${SIZE_HINT[f.size]}. O preço de alguns serviços muda conforme o porte.`}>
                <FilterLineSegmented<Size> value={f.size} onChange={(v) => set({ size: v })} options={SIZE_OPTIONS} />
              </FieldGroup>
              <Input label="Raça" placeholder="Ex.: Shih-tzu, SRD, Siamês" value={f.breed} onChange={(e) => set({ breed: e.target.value })} maxLength={80} showCount={false} />
              <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
                <Input label="Nascimento" type="date" max={today} value={f.birth_date} onChange={(e) => set({ birth_date: e.target.value })} onBlur={() => touch("birth_date")} error={err("birth_date")} />
                <Input label="Peso" inputMode="decimal" placeholder="0,0" addonRight="kg" value={f.weight_kg} onChange={(e) => set({ weight_kg: e.target.value.replace(/[^\d.,]/g, "") })} onBlur={() => touch("weight_kg")} error={err("weight_kg")} />
              </div>
            </div>
          </PanelCard>
        </div>

        <div className="min-w-0 space-y-3">
          <PanelCard title="Saúde e cuidados" description="Aparece em destaque na ficha e na agenda" icon={HeartPulse}>
            <div className="space-y-3">
              <Input label="Alergias" placeholder="Shampoo, perfume, medicamentos…" value={f.allergies} onChange={(e) => set({ allergies: e.target.value })} />
              <FieldGroup label="Vacinas">
                <FilterLineSegmented value={f.vaccines} onChange={(v) => set({ vaccines: v })} options={VACCINE_OPTIONS} />
              </FieldGroup>
              <Textarea label="Comportamento e cuidados" rows={3} placeholder="Como ele reage no banho, o que precisa de atenção…" value={f.notes} onChange={(e) => set({ notes: e.target.value })} />
              <QuickText options={CARE_TAGS} text={f.notes} onChange={(notes) => set({ notes })} />
              <Textarea label="Observações do veterinário" rows={2} value={f.vet_notes} onChange={(e) => set({ vet_notes: e.target.value })} />
            </div>
          </PanelCard>

          <PanelCard title="Preferências de tosa" description="O tosador vê isso antes de começar" icon={Scissors}>
            <div className="space-y-3">
              <Select label="Tipo de pelo" value={f.coat_type} placeholder="Não informado" onChange={(e) => set({ coat_type: e.target.value })}
                options={COAT_OPTIONS.map((c) => ({ value: c, label: COAT_LABEL[c] }))} />
              <Textarea label="Como o tutor gosta" rows={3} placeholder="Estilo de tosa, produtos, acessórios…" value={f.grooming_preferences} onChange={(e) => set({ grooming_preferences: e.target.value })} />
              <QuickText options={GROOMING_TAGS} text={f.grooming_preferences} onChange={(grooming_preferences) => set({ grooming_preferences })} />
            </div>
          </PanelCard>
        </div>
      </div>
    </Modal>
  );
}
