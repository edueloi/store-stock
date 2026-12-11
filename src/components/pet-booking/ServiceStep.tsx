import { Cat, Clock, Dog, PawPrint, Scissors } from "lucide-react";
import type { PetServiceItem } from "./types";
import { fmtBRL, fmtDuration, hasSizePricing, minPrice, normalizeHex } from "./utils";

const speciesHint = (s: PetServiceItem["species"]) =>
  s === "dog" ? { Icon: Dog, label: "Para cães" } : s === "cat" ? { Icon: Cat, label: "Para gatos" } : s === "other" ? { Icon: PawPrint, label: "Outros pets" } : null;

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
      <p className="rounded-2xl bg-slate-50 p-6 text-center text-sm text-slate-600">
        Nenhum serviço disponível para agendamento no momento.
      </p>
    );
  }
  return (
    <ul className="space-y-3" role="radiogroup" aria-label="Escolha o serviço">
      {services.map((s) => {
        const color = normalizeHex(s.color);
        const hint = speciesHint(s.species);
        const selected = selectedId === s.id;
        return (
          <li key={s.id}>
            <button
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onSelect(s)}
              className={`group flex w-full items-stretch gap-3 rounded-2xl border-2 bg-white p-3 text-left shadow-sm transition active:scale-[0.99] focus:outline-none focus-visible:ring-4 focus-visible:ring-[var(--pb-ring)] ${
                selected ? "border-[var(--pb-accent)] bg-[var(--pb-soft)]" : "border-slate-100 hover:border-slate-300"
              }`}
            >
              <span
                className="flex h-16 w-16 shrink-0 items-center justify-center self-center overflow-hidden rounded-2xl"
                style={{ background: `${color}22`, color }}
              >
                {s.image_url ? (
                  <img src={s.image_url} alt="" loading="lazy" className="h-full w-full object-cover" />
                ) : (
                  <Scissors className="h-7 w-7" aria-hidden="true" />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block break-words text-base font-bold leading-snug text-slate-900">{s.name}</span>
                {s.description && <span className="mt-0.5 line-clamp-2 block text-xs leading-snug text-slate-500">{s.description}</span>}
                <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" /> {fmtDuration(s.duration_min)}
                  </span>
                  {hint && (
                    <span className="inline-flex items-center gap-1">
                      <hint.Icon className="h-3.5 w-3.5" aria-hidden="true" /> {hint.label}
                    </span>
                  )}
                </span>
              </span>
              <span className="flex shrink-0 flex-col items-end justify-center text-right">
                {hasSizePricing(s) && <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">a partir de</span>}
                <span className="text-base font-extrabold text-[var(--pb-ink)]">{fmtBRL(minPrice(s))}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
