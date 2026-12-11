import { Check, Sparkles } from "lucide-react";
import type { PetProfessionalItem } from "./types";

export default function ProfessionalStep({
  professionals,
  selectedId,
  onSelect,
}: {
  professionals: PetProfessionalItem[];
  selectedId: number | null;
  onSelect: (id: number | null) => void;
}) {
  const card = (selected: boolean) =>
    `relative flex w-full items-center gap-3 rounded-2xl border-2 bg-white p-3 text-left shadow-sm transition active:scale-[0.99] focus:outline-none focus-visible:ring-4 focus-visible:ring-[var(--pb-ring)] ${
      selected ? "border-[var(--pb-accent)] bg-[var(--pb-soft)]" : "border-slate-100 hover:border-slate-300"
    }`;
  return (
    <ul className="space-y-3" role="radiogroup" aria-label="Escolha o profissional">
      <li>
        <button type="button" role="radio" aria-checked={selectedId === null} onClick={() => onSelect(null)} className={card(selectedId === null)}>
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[var(--pb-soft)] text-[var(--pb-ink)]">
            <Sparkles className="h-6 w-6" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-base font-bold text-slate-900">Sem preferência</span>
            <span className="block text-xs text-slate-500">Mais horários disponíveis</span>
          </span>
          {selectedId === null && <Check className="h-5 w-5 text-[var(--pb-ink)]" aria-hidden="true" />}
        </button>
      </li>
      {professionals.map((p) => (
        <li key={p.id}>
          <button type="button" role="radio" aria-checked={selectedId === p.id} onClick={() => onSelect(p.id)} className={card(selectedId === p.id)}>
            <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-100 text-lg font-extrabold text-slate-500">
              {p.photo_url ? <img src={p.photo_url} alt="" loading="lazy" className="h-full w-full object-cover" /> : p.name.charAt(0).toUpperCase()}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block break-words text-base font-bold text-slate-900">{p.name}</span>
              {p.specialty && <span className="block text-xs text-slate-500">{p.specialty}</span>}
            </span>
            {selectedId === p.id && <Check className="h-5 w-5 text-[var(--pb-ink)]" aria-hidden="true" />}
          </button>
        </li>
      ))}
    </ul>
  );
}
