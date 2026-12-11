import type { CSSProperties, ElementType } from "react";
import { Bath, Bed, Cat, Clock, Dog, PawPrint, Scissors, Sparkles, Stethoscope } from "lucide-react";
import { Badge, EmptyState } from "../ui";
import type { PetServiceItem } from "./types";
import { CheckDot, ChoiceCard, ChoiceGroup } from "./ui";
import { buildAccentTheme, fmtBRL, fmtDuration, hasSizePricing, minPrice } from "./utils";

const speciesHint = (s: PetServiceItem["species"]) =>
  s === "dog" ? { Icon: Dog, label: "Para cães" } : s === "cat" ? { Icon: Cat, label: "Para gatos" } : s === "other" ? { Icon: PawPrint, label: "Outros pets" } : null;

/** Ícone do serviço pelo nome (banho, tosa, hidratação, consulta, hotel...). */
export function serviceIcon(name: string): ElementType {
  const n = name.toLowerCase();
  if (/(tosa|corte|escov|aparar|unha)/.test(n) && !/banho/.test(n)) return Scissors;
  if (/(banho|ducha)/.test(n)) return Bath;
  if (/(hidrat|spa|ozon|perfum|spa|cuidado|relax)/.test(n)) return Sparkles;
  if (/(vet|consult|vacina|exame|saude|saúde)/.test(n)) return Stethoscope;
  if (/(hotel|creche|hosped|day ?care|pernoite)/.test(n)) return Bed;
  return PawPrint;
}

const chip = "gap-1.5 border-stone-200 bg-stone-50 px-2.5 py-1 text-xs font-medium text-stone-700 [&_svg]:h-3.5 [&_svg]:w-3.5";

export default function ServiceStep({
  services,
  selectedId,
  onSelect,
}: {
  services: PetServiceItem[];
  selectedId: number | null;
  onSelect: (s: PetServiceItem) => void;
}) {
  if (services.length === 0) {
    return (
      <EmptyState
        icon={PawPrint}
        title="Nenhum serviço disponível agora"
        description="A loja ainda não liberou serviços para agendamento online. Fale com a gente pelo WhatsApp."
        className="rounded-3xl border-stone-200 bg-white py-10"
        iconWrapClassName="h-12 w-12 rounded-2xl border-transparent bg-[var(--pb-soft)]"
        iconClassName="h-6 w-6 text-[color:var(--pb-ink)]"
      />
    );
  }
  return (
    <ChoiceGroup label="Escolha o serviço" className="grid gap-3 sm:grid-cols-2">
      {services.map((s) => {
        const hint = speciesHint(s.species);
        const selected = selectedId === s.id;
        const Icon = serviceIcon(s.name);
        // Cor própria do serviço (se a loja definiu): fundo e ícone saem dela, sempre com texto legível.
        const own = s.color ? buildAccentTheme(s.color) : null;
        const tileStyle: CSSProperties | undefined = own ? { background: own.soft, color: own.ink } : undefined;
        return (
          <ChoiceCard key={s.id} selected={selected} onClick={() => onSelect(s)} className="flex flex-col p-4">
            <span className="flex items-start gap-3">
              <span
                className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-[var(--pb-softer)] text-[color:var(--pb-ink)]"
                style={tileStyle}
              >
                {s.image_url ? <img src={s.image_url} alt="" loading="lazy" className="h-full w-full object-cover" /> : <Icon className="h-7 w-7" aria-hidden="true" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-start justify-between gap-2">
                  <span className="min-w-0 break-words font-display text-[17px] font-semibold leading-snug text-stone-900">{s.name}</span>
                  <CheckDot selected={selected} />
                </span>
                {s.description && <span className="mt-1 line-clamp-2 block text-sm leading-snug text-stone-600">{s.description}</span>}
              </span>
            </span>
            <span className="mt-3.5 flex flex-wrap items-end justify-between gap-x-3 gap-y-2 border-t border-black/5 pt-3">
              <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                <Badge pill className={chip} icon={<Clock aria-hidden="true" />}>
                  {fmtDuration(s.duration_min)}
                </Badge>
                {hint && (
                  <Badge pill className={chip} icon={<hint.Icon aria-hidden="true" />}>
                    {hint.label}
                  </Badge>
                )}
              </span>
              <span className="ml-auto flex shrink-0 flex-col items-end leading-tight">
                {hasSizePricing(s) && <span className="text-[11px] font-medium text-stone-600">a partir de</span>}
                <span className="font-display text-lg font-bold tabular-nums text-[color:var(--pb-ink)]">{fmtBRL(minPrice(s))}</span>
              </span>
            </span>
          </ChoiceCard>
        );
      })}
    </ChoiceGroup>
  );
}
