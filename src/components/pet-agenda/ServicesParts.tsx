import type { ElementType } from "react";
import { Bath, Bed, Clock, PawPrint, Scissors, Sparkles, Stethoscope } from "lucide-react";
import { Badge } from "../ui";
import { cn } from "../../lib/utils";
import { money, SPECIES_LABEL } from "./api";
import { fmtDuration } from "./CadastrosUi";
import type { PetService } from "./types";

/* Peças privadas da tela "Serviços": ícone por nome, preço mínimo, modelos prontos e a prévia da página pública. */

export type SizeKey = "small" | "medium" | "large";
export const SIZE_KEYS: SizeKey[] = ["small", "medium", "large"];
export const SIZE_SHORT: Record<SizeKey, string> = { small: "P", medium: "M", large: "G" };
export const SIZE_FULL: Record<SizeKey, string> = { small: "Pequeno", medium: "Médio", large: "Grande" };
export const SIZE_RANGE: Record<SizeKey, string> = { small: "até 10 kg", medium: "10 a 25 kg", large: "acima de 25 kg" };

/** Mesmo critério de ícone usado na página pública de agendamento. */
export function serviceIcon(name: string): ElementType {
  const n = name.toLowerCase();
  if (/(tosa|corte|escov|aparar|unha)/.test(n) && !/banho/.test(n)) return Scissors;
  if (/(banho|ducha)/.test(n)) return Bath;
  if (/(hidrat|spa|ozon|perfum|cuidado|relax)/.test(n)) return Sparkles;
  if (/(vet|consult|vacina|exame|saude|saúde)/.test(n)) return Stethoscope;
  if (/(hotel|creche|hosped|day ?care|pernoite)/.test(n)) return Bed;
  return PawPrint;
}

export const hasSizePricing = (s: Pick<PetService, "price_by_size">) => !!s.price_by_size && Object.values(s.price_by_size).some((v) => v != null);
export function sizePrices(s: Pick<PetService, "price" | "price_by_size">): Record<SizeKey, number> {
  return { small: s.price_by_size?.small ?? s.price, medium: s.price_by_size?.medium ?? s.price, large: s.price_by_size?.large ?? s.price };
}
export const minPrice = (s: Pick<PetService, "price" | "price_by_size">) => (hasSizePricing(s) ? Math.min(...Object.values(sizePrices(s))) : s.price);

export const speciesText = (sp: PetService["species"]) => (sp === "all" ? "Todas as espécies" : sp === "dog" ? "Só cães" : sp === "cat" ? "Só gatos" : `Só ${SPECIES_LABEL[sp].toLowerCase()}`);

export interface ServiceTemplate {
  name: string; description: string; duration_min: number; price: number; price_by_size?: Record<SizeKey, number>; color: string; species?: PetService["species"];
}
/** Modelos para começar: os valores são de exemplo e o dono ajusta antes de salvar. */
export const SERVICE_TEMPLATES: ServiceTemplate[] = [
  { name: "Banho", description: "Banho com shampoo adequado, secagem e perfume.", duration_min: 45, price: 50, price_by_size: { small: 50, medium: 70, large: 90 }, color: "#3b82f6" },
  { name: "Tosa higiênica", description: "Patinhas, barriga e região íntima.", duration_min: 30, price: 40, color: "#14b8a6" },
  { name: "Tosa completa", description: "Tosa do corpo todo na máquina ou na tesoura.", duration_min: 60, price: 70, price_by_size: { small: 70, medium: 90, large: 120 }, color: "#8b5cf6" },
  { name: "Banho e tosa", description: "Banho completo e tosa na máquina ou na tesoura.", duration_min: 90, price: 80, price_by_size: { small: 80, medium: 100, large: 130 }, color: "#ec4899" },
  { name: "Hidratação", description: "Hidratação profunda do pelo.", duration_min: 30, price: 35, color: "#f97316" },
  { name: "Corte de unhas", description: "Corte e lixa das unhas.", duration_min: 15, price: 15, color: "#22c55e" },
];

/** Cor do serviço com texto legível (fundo suave + ícone na própria cor). */
export function ServiceTile({ name, color, className }: { name: string; color?: string | null; className?: string }) {
  const Icon = serviceIcon(name);
  const c = color || "#3b82f6";
  return (
    <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-lg", className)} style={{ background: `${c}1f`, color: c }} aria-hidden>
      <Icon size={18} />
    </span>
  );
}

/** Como o cliente vê este serviço na página de agendamento (versão compacta). */
export function ServicePreview({ name, description, duration, species, color, price, sizes }: {
  name: string; description?: string; duration: number; species: PetService["species"]; color: string; price: number; sizes?: Record<SizeKey, number> | null;
}) {
  const title = name.trim() || "Nome do serviço";
  return (
    <div className="rounded-lg border border-stone-200 bg-white p-3.5">
      <div className="flex items-start gap-3">
        <ServiceTile name={title} color={color} className="h-12 w-12 rounded-lg" />
        <div className="min-w-0 flex-1">
          <p className="break-words text-[15px] font-semibold leading-snug text-stone-900">{title}</p>
          <p className="mt-0.5 line-clamp-2 text-xs leading-snug text-stone-600">{description?.trim() || "A descrição do serviço aparece aqui."}</p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-x-3 gap-y-2 border-t border-black/5 pt-3">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <Badge pill icon={<Clock size={11} />}>{fmtDuration(duration)}</Badge>
          {species !== "all" && <Badge pill>{species === "dog" ? "Para cães" : species === "cat" ? "Para gatos" : "Outros pets"}</Badge>}
        </div>
        <div className="ml-auto flex shrink-0 flex-col items-end leading-tight">
          {sizes && <span className="text-[11px] font-medium text-stone-500">a partir de</span>}
          <span className="text-lg font-bold tabular-nums" style={{ color }}>{money(price)}</span>
        </div>
      </div>
      {sizes && (
        <div className="mt-2.5 grid grid-cols-3 gap-1.5">
          {SIZE_KEYS.map((k) => (
            <div key={k} className="rounded-md bg-stone-50 px-2 py-1 text-center">
              <p className="text-[11px] font-medium text-stone-500">{SIZE_FULL[k]}</p>
              <p className="text-[12px] font-semibold tabular-nums text-stone-800">{money(sizes[k])}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
