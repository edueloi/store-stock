import type { FormEvent, ReactNode } from "react";
import { Dog, Mail, PawPrint, Phone, UserRound } from "lucide-react";
import { Alert, Input, Textarea } from "../ui";
import { Checkbox } from "../ui/Checkbox";
import type { PetFormData, PetServiceItem, PetSize, PetSpecies } from "./types";
import { SIZE_INFO } from "./types";
import { Card, ChoiceCard, ChoiceGroup } from "./ui";
import { fmtBRL, hasSizePricing, isValidEmail, isValidPhone, maskPhone, priceFor } from "./utils";
import { cn } from "../../lib/utils";

export type FormErrors = Partial<Record<keyof PetFormData, string>>;

export function validateForm(f: PetFormData): FormErrors {
  const e: FormErrors = {};
  if (f.tutor_name.trim().length < 3) e.tutor_name = "Informe seu nome completo.";
  if (!isValidPhone(f.tutor_phone)) e.tutor_phone = "Informe um WhatsApp válido com DDD, por exemplo (11) 91234-5678.";
  if (f.tutor_email.trim() && !isValidEmail(f.tutor_email)) e.tutor_email = "Esse e-mail não parece válido. Confira e tente de novo.";
  if (!f.pet_name.trim()) e.pet_name = "Informe o nome do pet.";
  if (!f.species) e.species = "Escolha a espécie do pet.";
  if (!f.size) e.size = "Escolha o porte do pet.";
  return e;
}

const FIELD_LABELS: Record<keyof PetFormData, string> = {
  tutor_name: "Seu nome",
  tutor_phone: "WhatsApp",
  tutor_email: "E-mail",
  pet_name: "Nome do pet",
  species: "Espécie",
  breed: "Raça",
  size: "Porte",
  notes: "Observações",
};

// O kit (Input/Textarea) é compacto e azul; aqui entram campo grande (48px, 16px de fonte: o iPhone não dá zoom),
// borda legível, foco e mensagens na cor da loja. O CSS do rótulo do kit é global, por isso o "!".
const FIELD_WRAP =
  "[&_label]:text-sm! [&_label]:font-semibold! [&_label]:text-stone-800! " +
  "[&_.group]:rounded-xl [&_.group]:border-[#948b83] [&_.group]:focus-within:border-[color:var(--pb-ink)] [&_.group]:focus-within:ring-4 [&_.group]:focus-within:ring-[color:var(--pb-ring)] " +
  "[&_.group.border-red-400]:border-red-600 [&_.group.border-red-400]:bg-red-50/40 " +
  "[&_input]:placeholder:text-stone-500 [&_p]:text-[13px] [&_p]:leading-snug [&_p]:text-stone-600 [&_p.text-red-500]:text-red-700 [&_span.tabular-nums]:text-xs [&_span.tabular-nums]:text-stone-600";
const FIELD_INPUT = "h-12 text-base";
const TEXTAREA =
  "rounded-xl border-[#948b83] text-base placeholder:text-stone-500 focus:border-[color:var(--pb-ink)] focus:ring-4 focus:ring-[color:var(--pb-ring)]";

const BREEDS: Record<string, string[]> = {
  dog: ["SRD (sem raça definida)", "Shih-tzu", "Poodle", "Yorkshire", "Lhasa Apso", "Spitz Alemão", "Maltês", "Pinscher", "Golden Retriever", "Labrador", "Bulldog Francês", "Pug", "Schnauzer", "Border Collie", "Pastor Alemão", "Rottweiler"],
  cat: ["SRD (sem raça definida)", "Persa", "Siamês", "Angorá", "Maine Coon", "Ragdoll", "Bengal"],
};

const SPECIES: { v: PetSpecies; label: string; emoji: string }[] = [
  { v: "dog", label: "Cachorro", emoji: "🐶" },
  { v: "cat", label: "Gato", emoji: "🐱" },
  { v: "other", label: "Outro", emoji: "🐾" },
];
const SIZE_ICON: Record<PetSize, number> = { small: 22, medium: 30, large: 40 };

function Section({ icon, title, help, children }: { icon: ReactNode; title: string; help?: string; children: ReactNode }) {
  return (
    <Card className="p-4 sm:p-5">
      <div className="mb-4 flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--pb-soft)] text-[color:var(--pb-ink)] [&_svg]:h-5 [&_svg]:w-5" aria-hidden="true">
          {icon}
        </span>
        <div className="min-w-0">
          <h3 className="font-display text-base font-semibold leading-tight text-stone-900">{title}</h3>
          {help && <p className="text-[13px] leading-snug text-stone-600">{help}</p>}
        </div>
      </div>
      <div className="space-y-4">{children}</div>
    </Card>
  );
}

function GroupError({ id, children }: { id: string; children?: string }) {
  return children ? (
    <p id={id} role="alert" className="mt-2 text-[13px] font-medium text-red-700">
      {children}
    </p>
  ) : null;
}

export default function DetailsStep({
  form,
  onChange,
  onBlurField,
  onSubmit,
  service,
  errors,
  attempted,
  remember,
  onRemember,
}: {
  form: PetFormData;
  onChange: (patch: Partial<PetFormData>) => void;
  onBlurField: (field: keyof PetFormData) => void;
  onSubmit: () => void;
  service: PetServiceItem;
  errors: FormErrors;
  attempted: boolean;
  remember: boolean;
  onRemember: (v: boolean) => void;
}) {
  const bySize = hasSizePricing(service);
  const mismatch = service.species !== "all" && form.species && form.species !== service.species;
  const bad = (k: keyof PetFormData) => ({ "aria-invalid": !!errors[k], onBlur: () => onBlurField(k) });
  const errorKeys = (Object.keys(errors) as (keyof PetFormData)[]).filter((k) => errors[k]);
  const breeds = form.species === "dog" || form.species === "cat" ? BREEDS[form.species] : [];

  return (
    <form
      id="pb-details-form"
      noValidate
      className="space-y-4"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      {attempted && errorKeys.length > 0 && (
        <Alert variant="error" title="Falta pouco! Confira estes campos:" className="rounded-2xl p-3.5 text-sm">
          <ul className="list-disc space-y-0.5 pl-4">
            {errorKeys.map((k) => (
              <li key={k}>
                <b>{FIELD_LABELS[k]}:</b> {errors[k]}
              </li>
            ))}
          </ul>
        </Alert>
      )}

      <Section icon={<UserRound />} title="Seus dados" help="Para confirmar e avisar sobre o atendimento">
        <Input
          label="Seu nome"
          size="lg"
          iconLeft={<UserRound className="h-4 w-4" />}
          className={FIELD_INPUT}
          wrapperClassName={FIELD_WRAP}
          showCount={false}
          maxLength={80}
          autoComplete="name"
          autoCapitalize="words"
          enterKeyHint="next"
          value={form.tutor_name}
          onChange={(e) => onChange({ tutor_name: e.target.value })}
          placeholder="Nome e sobrenome"
          error={errors.tutor_name}
          {...bad("tutor_name")}
        />
        <Input
          label="WhatsApp (com DDD)"
          size="lg"
          iconLeft={<Phone className="h-4 w-4" />}
          className={FIELD_INPUT}
          wrapperClassName={FIELD_WRAP}
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          enterKeyHint="next"
          value={form.tutor_phone}
          onChange={(e) => onChange({ tutor_phone: maskPhone(e.target.value) })}
          placeholder="(11) 91234-5678"
          hint="Enviaremos a confirmação e os avisos do atendimento por este número."
          error={errors.tutor_phone}
          {...bad("tutor_phone")}
        />
        <Input
          label="E-mail (opcional)"
          size="lg"
          iconLeft={<Mail className="h-4 w-4" />}
          className={FIELD_INPUT}
          wrapperClassName={FIELD_WRAP}
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          enterKeyHint="next"
          value={form.tutor_email}
          onChange={(e) => onChange({ tutor_email: e.target.value })}
          placeholder="voce@email.com"
          error={errors.tutor_email}
          {...bad("tutor_email")}
        />
      </Section>

      <Section icon={<PawPrint />} title="Sobre o pet" help="Quem vai ser paparicado no dia">
        <Input
          label="Nome do pet"
          size="lg"
          iconLeft={<PawPrint className="h-4 w-4" />}
          className={FIELD_INPUT}
          wrapperClassName={FIELD_WRAP}
          showCount={false}
          maxLength={40}
          autoComplete="off"
          autoCapitalize="words"
          enterKeyHint="next"
          value={form.pet_name}
          onChange={(e) => onChange({ pet_name: e.target.value })}
          placeholder="Ex.: Thor"
          error={errors.pet_name}
          {...bad("pet_name")}
        />

        <div>
          <p id="pb-species-label" className="mb-1.5 text-sm font-semibold text-stone-800">
            Espécie
          </p>
          <ChoiceGroup label="Espécie" aria-describedby={errors.species ? "pb-species-err" : undefined} aria-invalid={!!errors.species} className="grid grid-cols-3 gap-2.5 [&[aria-invalid=true]>[role=radio]]:border-red-600">
            {SPECIES.map(({ v, label, emoji }) => (
              <ChoiceCard key={v} selected={form.species === v} onClick={() => onChange({ species: v })} className="flex min-h-[96px] flex-col items-center justify-center gap-1 p-2 text-center">
                <span className="text-[34px] leading-none" aria-hidden="true">
                  {emoji}
                </span>
                <span className={cn("text-sm font-semibold", form.species === v ? "text-[color:var(--pb-ink)]" : "text-stone-800")}>{label}</span>
              </ChoiceCard>
            ))}
          </ChoiceGroup>
          <GroupError id="pb-species-err">{errors.species}</GroupError>
          {mismatch && (
            <Alert variant="warning" className="mt-2.5 rounded-2xl p-3 text-[13px]">
              Este serviço é indicado para {service.species === "dog" ? "cães" : service.species === "cat" ? "gatos" : "outros pets"}. Se tiver dúvida, confirme com a loja.
            </Alert>
          )}
        </div>

        <Input
          label="Raça (opcional)"
          size="lg"
          className={FIELD_INPUT}
          wrapperClassName={FIELD_WRAP}
          showCount={false}
          maxLength={60}
          autoComplete="off"
          autoCapitalize="words"
          enterKeyHint="next"
          list={breeds.length ? "pb-breeds" : undefined}
          value={form.breed}
          onChange={(e) => onChange({ breed: e.target.value })}
          placeholder="Ex.: Shih-tzu, SRD"
        />
        {breeds.length > 0 && (
          <datalist id="pb-breeds">
            {breeds.map((b) => (
              <option key={b} value={b} />
            ))}
          </datalist>
        )}

        <div>
          <p className="mb-1.5 text-sm font-semibold text-stone-800">Porte</p>
          <ChoiceGroup label="Porte" aria-describedby={errors.size ? "pb-size-err" : undefined} aria-invalid={!!errors.size} className="grid grid-cols-3 gap-2.5 [&[aria-invalid=true]>[role=radio]]:border-red-600">
            {(Object.keys(SIZE_INFO) as PetSize[]).map((s) => {
              const sel = form.size === s;
              return (
                <ChoiceCard key={s} selected={sel} onClick={() => onChange({ size: s })} className="flex min-h-[124px] flex-col items-center justify-end gap-0.5 px-1.5 pb-3 pt-2 text-center">
                  <span className={cn("flex h-11 items-end justify-center", sel ? "text-[color:var(--pb-ink)]" : "text-stone-500")} aria-hidden="true">
                    <Dog size={SIZE_ICON[s]} strokeWidth={1.8} />
                  </span>
                  <span className={cn("mt-1 text-sm font-semibold", sel ? "text-[color:var(--pb-ink)]" : "text-stone-900")}>{SIZE_INFO[s].label}</span>
                  <span className="text-xs leading-tight text-stone-600">{SIZE_INFO[s].hint}</span>
                  {bySize && <span className="mt-0.5 text-[13px] font-bold tabular-nums text-stone-900">{fmtBRL(priceFor(service, s))}</span>}
                </ChoiceCard>
              );
            })}
          </ChoiceGroup>
          <GroupError id="pb-size-err">{errors.size}</GroupError>
          <p className="mt-2 text-[13px] leading-snug text-stone-600">{bySize ? "O porte define o valor do serviço. Na dúvida, escolha o maior." : "Ajuda a equipe a se preparar para o atendimento."}</p>
        </div>

        <Textarea
          label="Observações (opcional)"
          rows={3}
          maxLength={400}
          wrapperClassName={FIELD_WRAP}
          className={TEXTAREA}
          value={form.notes}
          onChange={(e) => onChange({ notes: e.target.value })}
          placeholder="Alergias, comportamento, cuidados especiais…"
        />
      </Section>

      <Checkbox
        checked={remember}
        onChange={onRemember}
        label="Lembrar meus dados neste aparelho"
        description="Assim você agenda mais rápido da próxima vez."
        className={
          "min-h-11 items-center rounded-xl px-1 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[color:var(--pb-ink)] has-[:focus-visible]:ring-offset-2 " +
          "has-checked:[&_.w-4]:border-[color:var(--pb-ink)] has-checked:[&_.w-4]:bg-[var(--pb-solid)] has-checked:[&_.w-4_svg]:text-[color:var(--pb-on)] " +
          "[&_.w-4]:h-5 [&_.w-4]:w-5 [&_p]:text-sm [&_p]:leading-snug [&_p:last-child]:text-stone-600"
        }
      />
    </form>
  );
}
