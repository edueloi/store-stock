import { Sparkles } from "lucide-react";
import type { PetProfessionalItem } from "./types";
import { CheckDot, ChoiceCard, ChoiceGroup } from "./ui";

export default function ProfessionalStep({
  professionals,
  selectedId,
  onSelect,
}: {
  professionals: PetProfessionalItem[];
  selectedId: number | null;
  onSelect: (id: number | null) => void;
}) {
  return (
    <ChoiceGroup label="Escolha o profissional" className="grid gap-3 sm:grid-cols-2">
      <ChoiceCard selected={selectedId === null} onClick={() => onSelect(null)} className="flex items-center gap-3 p-4">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[var(--pb-softer)] text-[color:var(--pb-ink)]">
          <Sparkles className="h-6 w-6" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-display text-[17px] font-semibold leading-snug text-stone-900">Sem preferência</span>
          <span className="mt-0.5 block text-sm leading-snug text-stone-600">Mais horários disponíveis</span>
        </span>
        <CheckDot selected={selectedId === null} />
      </ChoiceCard>
      {professionals.map((p) => (
        <ChoiceCard key={p.id} selected={selectedId === p.id} onClick={() => onSelect(p.id)} className="flex items-center gap-3 p-4">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-stone-100 font-display text-xl font-bold text-stone-600 ring-2 ring-white">
            {p.photo_url ? <img src={p.photo_url} alt="" loading="lazy" className="h-full w-full object-cover" /> : p.name.charAt(0).toUpperCase()}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block break-words font-display text-[17px] font-semibold leading-snug text-stone-900">{p.name}</span>
            {p.specialty && <span className="mt-0.5 block break-words text-sm leading-snug text-stone-600">{p.specialty}</span>}
          </span>
          <CheckDot selected={selectedId === p.id} />
        </ChoiceCard>
      ))}
    </ChoiceGroup>
  );
}
