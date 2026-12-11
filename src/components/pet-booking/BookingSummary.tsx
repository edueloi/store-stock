import type { ReactNode } from "react";
import { CalendarDays, PawPrint, Scissors, UserRound, UsersRound } from "lucide-react";
import { DetailField, PanelCard } from "../ui";
import { SIZE_INFO, SPECIES_LABEL } from "./types";
import type { PetFormData, PetServiceItem } from "./types";
import { PbButton } from "./ui";
import { fmtBRL, fmtDateLong, fmtDuration } from "./utils";
import { cn } from "../../lib/utils";

export interface SummaryData {
  service: PetServiceItem | null;
  price: number;
  /** true quando o valor ainda depende do porte ("a partir de") */
  priceFrom: boolean;
  /** undefined = loja sem profissionais (linha escondida); null = "Sem preferência" */
  professionalName: string | null | undefined;
  date: string;
  time: string;
  form: PetFormData;
}

type EditTarget = "service" | "professional" | "datetime" | "details";

// O DetailField do kit é compacto (11/13px); aqui o texto sobe para 12/15px e o campo ganha ícone e botão "Alterar".
const FIELD = "border-b-0 py-0 [&_dt]:text-xs [&_dt]:text-stone-600 [&_dd]:mt-0.5 [&_dd]:text-[15px] [&_dd]:leading-snug [&_dd]:font-semibold";

function Row({ icon, label, value, filled, onEdit, last }: { icon: ReactNode; label: string; value: string; filled: boolean; onEdit?: () => void; last?: boolean }) {
  return (
    <div className={cn("flex items-start gap-3 py-3.5", !last && "border-b border-stone-100")}>
      <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--pb-soft)] text-[color:var(--pb-ink)] [&_svg]:h-[18px] [&_svg]:w-[18px]" aria-hidden="true">
        {icon}
      </span>
      <dl className="min-w-0 flex-1">
        <DetailField label={label} value={value} className={cn(FIELD, filled ? "[&_dd]:text-stone-900" : "[&_dd]:font-normal [&_dd]:text-stone-500")} />
      </dl>
      {onEdit && (
        <PbButton variant="ghost" size="sm" className="-mr-2 shrink-0 px-2.5" aria-label={`Alterar ${label.toLowerCase()}`} onClick={onEdit}>
          Alterar
        </PbButton>
      )}
    </div>
  );
}

/** Resumo do agendamento: coluna fixa à direita no computador; na revisão (variant "review") traz os botões "Alterar". */
export default function BookingSummary({ data, variant = "aside", onEdit, className }: { data: SummaryData; variant?: "aside" | "review"; onEdit?: (t: EditTarget) => void; className?: string }) {
  const { service, price, priceFrom, professionalName, date, time, form } = data;
  const review = variant === "review";
  const edit = (t: EditTarget) => (review && onEdit ? () => onEdit(t) : undefined);
  const when = date ? `${fmtDateLong(date)}${time ? ` às ${time}` : ""}` : "";
  const petFilled = !!form.pet_name.trim();
  const petDetail = [form.species && SPECIES_LABEL[form.species], form.breed.trim(), form.size && SIZE_INFO[form.size].label].filter(Boolean).join(" · ");
  const tutorFilled = !!form.tutor_name.trim();

  return (
    <PanelCard
      title={review ? "Resumo do agendamento" : "Seu agendamento"}
      icon={PawPrint}
      className={cn("rounded-3xl border-stone-200/80 shadow-[0_1px_2px_rgba(68,40,20,0.04),0_14px_32px_-16px_rgba(68,40,20,0.2)] [&_h3]:font-display [&_h3]:text-base [&_h3]:font-semibold", className)}
      headerClassName="px-5 py-4 bg-[var(--pb-soft)] border-b-0"
      iconWrapClassName="h-9 w-9 rounded-xl border-transparent bg-white"
      iconClassName="h-[18px] w-[18px] text-[color:var(--pb-ink)]"
      contentClassName="px-5 pb-0 pt-1"
    >
      <Row icon={<Scissors />} label="Serviço" filled={!!service} value={service ? `${service.name} · ${fmtDuration(service.duration_min)}` : "Escolha um serviço"} onEdit={edit("service")} />
      {professionalName !== undefined && (
        <Row icon={<UsersRound />} label="Profissional" filled value={professionalName || "Sem preferência"} onEdit={edit("professional")} />
      )}
      <Row
        icon={<CalendarDays />}
        label="Data e horário"
        filled={!!date}
        value={date ? when : "Escolha dia e horário"}
        onEdit={edit("datetime")}
        last={!review && !petFilled && !tutorFilled}
      />
      {(review || petFilled) && (
        <Row icon={<PawPrint />} label="Pet" filled={petFilled} value={petFilled ? [form.pet_name.trim(), petDetail].filter(Boolean).join(" · ") : "Conte sobre o pet"} onEdit={edit("details")} last={!review && !tutorFilled} />
      )}
      {(review || tutorFilled) && (
        <Row icon={<UserRound />} label="Tutor" filled={tutorFilled} value={tutorFilled ? [form.tutor_name.trim(), form.tutor_phone].filter(Boolean).join(" · ") : "Seus dados"} onEdit={edit("details")} last />
      )}

      <div className="-mx-5 mt-1 flex items-end justify-between gap-3 border-t border-dashed border-stone-300 bg-stone-50/70 px-5 py-4">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-stone-800">Total</p>
          <p className="text-xs text-stone-600">Pagamento na loja</p>
        </div>
        <p className="shrink-0 text-right leading-tight">
          {priceFrom && <span className="block text-xs font-medium text-stone-600">a partir de</span>}
          <span className="font-display text-2xl font-bold tabular-nums text-[color:var(--pb-ink)]">{service ? fmtBRL(price) : "—"}</span>
        </p>
      </div>
    </PanelCard>
  );
}
