import { CalendarDays, Clock, Loader2, PawPrint, Pencil, Scissors, UserRound } from "lucide-react";
import type { ReactNode } from "react";
import { SIZE_INFO, SPECIES_LABEL } from "./types";
import type { PetFormData, PetServiceItem } from "./types";
import { fmtBRL, fmtDateLong, fmtDuration } from "./utils";

function Row({ icon, label, children, onEdit }: { icon: ReactNode; label: string; children: ReactNode; onEdit?: () => void }) {
  return (
    <div className="flex items-start gap-3 py-3">
      <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--pb-soft)] text-[var(--pb-ink)]">{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">{label}</p>
        <div className="break-words text-sm font-semibold text-slate-900">{children}</div>
      </div>
      {onEdit && (
        <button type="button" onClick={onEdit} aria-label={`Alterar ${label}`} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus-visible:ring-4 focus-visible:ring-[var(--pb-ring)]">
          <Pencil className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

export default function ReviewStep({
  service,
  professionalName,
  date,
  time,
  form,
  price,
  autoConfirm,
  cancelLimitHours,
  submitting,
  error,
  onConfirm,
  onEdit,
}: {
  service: PetServiceItem;
  professionalName: string | null | undefined;
  date: string;
  time: string;
  form: PetFormData;
  price: number;
  autoConfirm: boolean;
  cancelLimitHours?: number;
  submitting: boolean;
  error: string;
  onConfirm: () => void;
  onEdit: (step: "service" | "professional" | "datetime" | "details") => void;
}) {
  return (
    <div className="space-y-4">
      <div className="divide-y divide-slate-100 rounded-3xl border border-slate-100 bg-white px-4 shadow-sm">
        <Row icon={<Scissors className="h-4 w-4" />} label="Serviço" onEdit={() => onEdit("service")}>
          {service.name}
          <span className="block text-xs font-normal text-slate-500">{fmtDuration(service.duration_min)}</span>
        </Row>
        <Row icon={<CalendarDays className="h-4 w-4" />} label="Data" onEdit={() => onEdit("datetime")}>
          {fmtDateLong(date)}
        </Row>
        <Row icon={<Clock className="h-4 w-4" />} label="Horário" onEdit={() => onEdit("datetime")}>
          {time}
        </Row>
        {professionalName !== undefined && (
          <Row icon={<UserRound className="h-4 w-4" />} label="Profissional" onEdit={() => onEdit("professional")}>
            {professionalName || "Sem preferência"}
          </Row>
        )}
        <Row icon={<PawPrint className="h-4 w-4" />} label="Pet" onEdit={() => onEdit("details")}>
          {form.pet_name}
          <span className="block text-xs font-normal text-slate-500">
            {[form.species && SPECIES_LABEL[form.species], form.breed.trim(), form.size && SIZE_INFO[form.size].label].filter(Boolean).join(" · ")}
          </span>
        </Row>
        <Row icon={<UserRound className="h-4 w-4" />} label="Tutor" onEdit={() => onEdit("details")}>
          {form.tutor_name}
          <span className="block text-xs font-normal text-slate-500">{form.tutor_phone}</span>
        </Row>
        <div className="flex items-center justify-between py-4">
          <span className="text-sm font-bold text-slate-700">Total</span>
          <span className="text-2xl font-extrabold text-[var(--pb-ink)]">{fmtBRL(price)}</span>
        </div>
      </div>

      <p className="px-1 text-xs leading-relaxed text-slate-500">
        {autoConfirm ? "Seu horário será confirmado na hora." : "A loja vai confirmar seu horário em breve pelo WhatsApp."}
        {cancelLimitHours ? ` Cancelamentos gratuitos até ${cancelLimitHours}h antes do atendimento.` : ""} O pagamento é feito na loja.
      </p>

      <div aria-live="assertive">
        {error && <p role="alert" className="rounded-2xl bg-red-50 p-3 text-sm font-medium text-red-700">{error}</p>}
      </div>

      <button
        type="button"
        onClick={onConfirm}
        disabled={submitting}
        className="flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-[var(--pb-accent)] px-5 text-base font-extrabold text-[var(--pb-on)] shadow-lg transition active:scale-[0.98] disabled:opacity-70 focus:outline-none focus-visible:ring-4 focus-visible:ring-[var(--pb-ring)]"
      >
        {submitting ? <><Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> Agendando…</> : "Confirmar agendamento"}
      </button>
    </div>
  );
}
