import { motion, useReducedMotion } from "motion/react";
import { CalendarDays, Check, PawPrint, Scissors, UserRound } from "lucide-react";
import BookingActions from "./BookingActions";
import type { BookingResult, PetTenantInfo } from "./types";
import { fmtBRL, fmtInstant } from "./utils";

export default function SuccessScreen({
  booking,
  tenant,
  petName,
  serviceName,
  onManage,
  onNew,
}: {
  booking: BookingResult;
  tenant: PetTenantInfo;
  petName?: string;
  serviceName: string;
  onManage: () => void;
  onNew: () => void;
}) {
  const reduced = useReducedMotion();
  const pending = booking.status === "pending";
  const when = fmtInstant(booking.start_at);
  return (
    <div className="px-5 pb-8 pt-8 text-center">
      <motion.div
        initial={reduced ? false : { scale: 0.4, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 260, damping: 18 }}
        className="mx-auto flex h-24 w-24 items-center justify-center rounded-full bg-[var(--pb-accent)] text-[var(--pb-on)] shadow-xl"
        style={{ boxShadow: "0 0 0 10px var(--pb-soft)" }}
      >
        <Check className="h-12 w-12" strokeWidth={3} aria-hidden="true" />
      </motion.div>
      <div role="status" aria-live="polite">
        <h2 className="mt-6 text-2xl font-extrabold text-slate-900">{pending ? "Pedido enviado!" : "Agendamento confirmado!"}</h2>
        <p className="mx-auto mt-2 max-w-xs text-sm text-slate-600">
          {pending ? "A loja vai confirmar seu horário em breve. Avisaremos pelo WhatsApp." : `Tudo certo${petName ? `, ${petName} está agendado(a)` : ""}. Esperamos vocês!`}
        </p>
        <p className="mx-auto mt-2 max-w-xs text-sm font-semibold text-[var(--pb-ink)]">
          Você receberá a confirmação pelo WhatsApp, além de um lembrete antes do horário e um aviso quando o pet estiver pronto.
        </p>
      </div>

      <dl className="mt-6 divide-y divide-slate-100 rounded-3xl border border-slate-100 bg-white px-4 text-left shadow-sm">
        {[
          { Icon: Scissors, k: "Serviço", v: serviceName },
          { Icon: CalendarDays, k: "Quando", v: when },
          ...(petName ? [{ Icon: PawPrint, k: "Pet", v: petName }] : []),
          ...(booking.professional?.name ? [{ Icon: UserRound, k: "Profissional", v: booking.professional.name }] : []),
        ].map(({ Icon, k, v }) => (
          <div key={k} className="flex items-start gap-3 py-3">
            <Icon className="mt-0.5 h-4 w-4 shrink-0 text-[var(--pb-ink)]" aria-hidden="true" />
            <div className="min-w-0">
              <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-500">{k}</dt>
              <dd className="break-words text-sm font-semibold text-slate-900">{v}</dd>
            </div>
          </div>
        ))}
        <div className="flex items-center justify-between py-3">
          <dt className="text-sm font-bold text-slate-700">Valor</dt>
          <dd className="text-lg font-extrabold text-[var(--pb-ink)]">{fmtBRL(booking.price)}</dd>
        </div>
      </dl>

      <div className="mt-5">
        <BookingActions
          tenant={tenant}
          booking={booking}
          serviceName={serviceName}
          petName={petName}
          whatsappText={`Olá! Acabei de agendar ${serviceName}${petName ? ` para ${petName}` : ""} - ${when}.`}
        />
      </div>

      <div className="mt-5 flex flex-col gap-1">
        <button type="button" onClick={onManage} className="min-h-12 rounded-xl text-sm font-bold text-[var(--pb-ink)] underline underline-offset-4 focus:outline-none focus-visible:ring-4 focus-visible:ring-[var(--pb-ring)]">
          Ver, remarcar ou cancelar este agendamento
        </button>
        <button type="button" onClick={onNew} className="min-h-12 rounded-xl text-sm font-bold text-slate-600 focus:outline-none focus-visible:ring-4 focus-visible:ring-[var(--pb-ring)]">
          Novo agendamento
        </button>
      </div>
      <p className="mt-2 text-xs text-slate-400">Código: {booking.code}</p>
    </div>
  );
}
