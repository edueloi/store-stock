import type { ReactNode } from "react";
import { Cat, Dog, PawPrint } from "lucide-react";
import type { PetFormData, PetServiceItem, PetSize, PetSpecies } from "./types";
import { SIZE_INFO } from "./types";
import { fmtBRL, hasSizePricing, isValidEmail, isValidPhone, maskPhone, minPrice, priceFor } from "./utils";

export type FormErrors = Partial<Record<keyof PetFormData, string>>;

export function validateForm(f: PetFormData): FormErrors {
  const e: FormErrors = {};
  if (f.tutor_name.trim().length < 3) e.tutor_name = "Informe seu nome completo.";
  if (!isValidPhone(f.tutor_phone)) e.tutor_phone = "Informe um WhatsApp válido com DDD.";
  if (f.tutor_email.trim() && !isValidEmail(f.tutor_email)) e.tutor_email = "E-mail inválido.";
  if (!f.pet_name.trim()) e.pet_name = "Informe o nome do pet.";
  if (!f.species) e.species = "Escolha a espécie.";
  if (!f.size) e.size = "Escolha o porte do pet.";
  return e;
}

const input =
  "block min-h-12 w-full rounded-xl border-2 border-slate-200 bg-white px-3.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-[var(--pb-accent)] focus:outline-none focus:ring-4 focus:ring-[var(--pb-ring)] aria-[invalid=true]:border-red-500";

function Field({ id, label, error, optional, children }: { id: string; label: string; error?: string; optional?: boolean; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-bold text-slate-800">
        {label} {optional && <span className="font-normal text-slate-400">(opcional)</span>}
      </label>
      {children}
      {error && (
        <p id={`${id}-err`} role="alert" className="mt-1 text-xs font-medium text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}

const SPECIES: { v: PetSpecies; label: string; Icon: typeof Dog }[] = [
  { v: "dog", label: "Cachorro", Icon: Dog },
  { v: "cat", label: "Gato", Icon: Cat },
  { v: "other", label: "Outro", Icon: PawPrint },
];

export default function DetailsStep({
  form,
  onChange,
  service,
  errors,
}: {
  form: PetFormData;
  onChange: (patch: Partial<PetFormData>) => void;
  service: PetServiceItem;
  errors: FormErrors;
}) {
  const bySize = hasSizePricing(service);
  const mismatch = service.species !== "all" && form.species && form.species !== service.species;
  const err = (k: keyof PetFormData) => ({ "aria-invalid": !!errors[k], "aria-describedby": errors[k] ? `pb-${k}-err` : undefined });

  return (
    <div className="space-y-6">
      <fieldset className="space-y-4">
        <legend className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-500">Tutor</legend>
        <Field id="pb-tutor_name" label="Seu nome" error={errors.tutor_name}>
          <input id="pb-tutor_name" className={input} autoComplete="name" value={form.tutor_name} onChange={(e) => onChange({ tutor_name: e.target.value })} placeholder="Nome e sobrenome" {...err("tutor_name")} />
        </Field>
        <Field id="pb-tutor_phone" label="Seu WhatsApp (com DDD)" error={errors.tutor_phone}>
          <input id="pb-tutor_phone" className={input} type="tel" inputMode="tel" autoComplete="tel-national" value={form.tutor_phone} onChange={(e) => onChange({ tutor_phone: maskPhone(e.target.value) })} placeholder="(11) 91234-5678" {...err("tutor_phone")} />
          <p className="mt-1 text-xs text-slate-500">Enviaremos a confirmação e os avisos do atendimento por este WhatsApp.</p>
        </Field>
        <Field id="pb-tutor_email" label="E-mail" optional error={errors.tutor_email}>
          <input id="pb-tutor_email" className={input} type="email" inputMode="email" autoComplete="email" value={form.tutor_email} onChange={(e) => onChange({ tutor_email: e.target.value })} placeholder="voce@email.com" {...err("tutor_email")} />
        </Field>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-500">Pet</legend>
        <Field id="pb-pet_name" label="Nome do pet" error={errors.pet_name}>
          <input id="pb-pet_name" className={input} autoComplete="off" value={form.pet_name} onChange={(e) => onChange({ pet_name: e.target.value })} placeholder="Ex.: Thor" {...err("pet_name")} />
        </Field>

        <div role="radiogroup" aria-label="Espécie" aria-describedby={errors.species ? "pb-species-err" : undefined}>
          <p className="mb-1.5 text-sm font-bold text-slate-800">Espécie</p>
          <div className="grid grid-cols-3 gap-2">
            {SPECIES.map(({ v, label, Icon }) => {
              const sel = form.species === v;
              return (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={sel}
                  onClick={() => onChange({ species: v })}
                  className={`flex min-h-20 flex-col items-center justify-center gap-1 rounded-2xl border-2 text-sm font-bold transition active:scale-95 focus:outline-none focus-visible:ring-4 focus-visible:ring-[var(--pb-ring)] ${
                    sel ? "border-[var(--pb-accent)] bg-[var(--pb-soft)] text-[var(--pb-ink)]" : "border-slate-200 bg-white text-slate-700"
                  }`}
                >
                  <Icon className="h-7 w-7" aria-hidden="true" /> {label}
                </button>
              );
            })}
          </div>
          {errors.species && <p id="pb-species-err" role="alert" className="mt-1 text-xs font-medium text-red-600">{errors.species}</p>}
          {mismatch && (
            <p className="mt-2 rounded-xl bg-amber-50 p-2.5 text-xs text-amber-900">
              Este serviço é indicado para {service.species === "dog" ? "cães" : service.species === "cat" ? "gatos" : "outros pets"}. Confirme com a loja se tiver dúvidas.
            </p>
          )}
        </div>

        <Field id="pb-breed" label="Raça" optional>
          <input id="pb-breed" className={input} autoComplete="off" value={form.breed} onChange={(e) => onChange({ breed: e.target.value })} placeholder="Ex.: Shih-tzu, SRD" />
        </Field>

        <div role="radiogroup" aria-label="Porte" aria-describedby={errors.size ? "pb-size-err" : undefined}>
          <p className="mb-1.5 text-sm font-bold text-slate-800">Porte</p>
          <div className="grid grid-cols-3 gap-2">
            {(Object.keys(SIZE_INFO) as PetSize[]).map((s) => {
              const sel = form.size === s;
              return (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={sel}
                  onClick={() => onChange({ size: s })}
                  className={`flex min-h-20 flex-col items-center justify-center rounded-2xl border-2 px-1 py-2 text-center transition active:scale-95 focus:outline-none focus-visible:ring-4 focus-visible:ring-[var(--pb-ring)] ${
                    sel ? "border-[var(--pb-accent)] bg-[var(--pb-soft)]" : "border-slate-200 bg-white"
                  }`}
                >
                  <span className={`text-sm font-bold ${sel ? "text-[var(--pb-ink)]" : "text-slate-800"}`}>{SIZE_INFO[s].label}</span>
                  <span className="text-[11px] text-slate-500">{SIZE_INFO[s].hint}</span>
                  {bySize && <span className="mt-0.5 text-xs font-extrabold text-slate-700">{fmtBRL(priceFor(service, s))}</span>}
                </button>
              );
            })}
          </div>
          {errors.size && <p id="pb-size-err" role="alert" className="mt-1 text-xs font-medium text-red-600">{errors.size}</p>}
        </div>

        <Field id="pb-notes" label="Observações" optional>
          <textarea id="pb-notes" rows={3} className={`${input} py-3`} value={form.notes} onChange={(e) => onChange({ notes: e.target.value })} placeholder="Alergias, comportamento, cuidados especiais…" />
        </Field>
      </fieldset>

      <div className="flex items-center justify-between rounded-2xl bg-[var(--pb-soft)] px-4 py-3" aria-live="polite">
        <span className="text-sm font-semibold text-slate-700">{bySize && !form.size ? "Valor (escolha o porte)" : "Valor do serviço"}</span>
        <span className="text-lg font-extrabold text-[var(--pb-ink)]">{bySize && !form.size ? `a partir de ${fmtBRL(minPrice(service))}` : fmtBRL(priceFor(service, form.size))}</span>
      </div>
    </div>
  );
}
