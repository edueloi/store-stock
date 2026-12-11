import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Check, Copy, MessageCircle, PawPrint } from "lucide-react";
import { DetailField, useToast } from "../ui";
import BookingActions from "./BookingActions";
import type { BookingResult, PetTenantInfo } from "./types";
import { Card, PbButton } from "./ui";
import { fmtBRL, fmtInstant } from "./utils";
import { cn } from "../../lib/utils";

const CONFETTI = Array.from({ length: 16 }, (_, i) => {
  const angle = (i / 16) * Math.PI * 2 + (i % 2) * 0.2;
  const dist = 78 + (i % 3) * 26;
  return { x: Math.cos(angle) * dist, y: Math.sin(angle) * dist, size: 7 + (i % 4) * 2, rot: (i * 47) % 180, paw: i % 5 === 0, tone: i % 4 };
});
const TONES = ["bg-[var(--pb-solid)]", "bg-amber-400", "bg-emerald-500", "bg-[var(--pb-softer)] ring-1 ring-inset ring-[var(--pb-ink)]/30"];

/** Confete leve ao redor do selo: some com prefers-reduced-motion e nunca captura toques. */
function ConfettiBurst() {
  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center">
      {CONFETTI.map((c, i) => (
        <motion.span
          key={i}
          className={cn("absolute", c.paw ? "text-[color:var(--pb-ink)]" : cn("rounded-full", TONES[c.tone]))}
          style={c.paw ? undefined : { width: c.size, height: c.size * (i % 3 === 0 ? 1.8 : 1) }}
          initial={{ opacity: 0, x: 0, y: 0, scale: 0.4, rotate: 0 }}
          animate={{ opacity: [0, 1, 1, 0], x: c.x, y: c.y + 22, scale: 1, rotate: c.rot }}
          transition={{ duration: 1.5, ease: "easeOut", delay: 0.15 + (i % 4) * 0.04, times: [0, 0.15, 0.7, 1] }}
        >
          {c.paw && <PawPrint className="h-5 w-5" />}
        </motion.span>
      ))}
    </span>
  );
}

const FIELD = "border-b-0 py-0 [&_dt]:text-xs [&_dt]:text-stone-600 [&_dd]:mt-0.5 [&_dd]:text-[15px] [&_dd]:font-semibold [&_dd]:leading-snug [&_dd]:text-stone-900";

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
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  const pending = booking.status === "pending";
  const when = fmtInstant(booking.start_at);

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(booking.code);
      setCopied(true);
      toast.success("Código copiado");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Não consegui copiar. Anote o código acima.");
    }
  };

  return (
    <div className="mx-auto w-full max-w-xl px-4 pb-10 pt-8 text-center sm:px-6 sm:pt-12">
      <div className="relative mx-auto flex h-28 w-28 items-center justify-center">
        {!reduced && <ConfettiBurst />}
        <motion.div
          initial={reduced ? false : { scale: 0.3, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 260, damping: 16 }}
          className={cn("flex h-24 w-24 items-center justify-center rounded-full bg-[var(--pb-solid)] text-[color:var(--pb-on)] shadow-[0_16px_32px_-12px_var(--pb-shadow)]", !reduced && "pb-pulse-ring")}
        >
          <Check className="h-12 w-12" strokeWidth={3} aria-hidden="true" />
        </motion.div>
      </div>

      <div role="status" aria-live="polite">
        <h2 id="pb-step-title" tabIndex={-1} className="mt-5 font-display text-[26px] font-bold leading-tight text-stone-900 outline-none sm:text-3xl">{pending ? "Pedido enviado!" : "Agendamento confirmado!"}</h2>
        <p className="mx-auto mt-2 max-w-sm text-base leading-relaxed text-stone-700">
          {pending ? "A loja vai confirmar seu horário em breve. Avisaremos pelo WhatsApp." : `Tudo certo${petName ? `, ${petName} está agendado(a)` : ""}. Esperamos vocês!`}
        </p>
      </div>

      <Card className="relative mt-7 p-5 text-left sm:p-6">
        <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
          <DetailField label="Serviço" value={serviceName} className={FIELD} />
          <DetailField label="Quando" value={when} className={FIELD} />
          {petName && <DetailField label="Pet" value={petName} className={FIELD} />}
          {booking.professional?.name && <DetailField label="Profissional" value={booking.professional.name} className={FIELD} />}
        </dl>

        {/* Picote do "ingresso" */}
        <div className="relative -mx-5 my-5 border-t-2 border-dashed border-stone-200 sm:-mx-6" aria-hidden="true">
          <span className="absolute -left-3 -top-3 h-6 w-6 rounded-full bg-[var(--pb-page)] shadow-[inset_-2px_0_0_rgba(0,0,0,0.03)]" />
          <span className="absolute -right-3 -top-3 h-6 w-6 rounded-full bg-[var(--pb-page)] shadow-[inset_2px_0_0_rgba(0,0,0,0.03)]" />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-stone-600">Código do agendamento</p>
            <p className="flex items-center gap-1 font-mono text-lg font-bold tracking-wider text-stone-900">
              <span className="break-all">{booking.code}</span>
              <PbButton variant="ghost" size="sm" aria-label={copied ? "Código copiado" : "Copiar código"} onClick={copyCode} className="h-10 w-10 px-0 [&_svg]:size-4!">
                {copied ? <Check /> : <Copy />}
              </PbButton>
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs text-stone-600">Valor (pagamento na loja)</p>
            <p className="font-display text-2xl font-bold tabular-nums text-[color:var(--pb-ink)]">{fmtBRL(booking.price)}</p>
          </div>
        </div>
      </Card>

      <p className="mx-auto mt-4 flex max-w-sm items-start justify-center gap-2 text-left text-sm leading-snug text-stone-700">
        <MessageCircle className="mt-0.5 h-4 w-4 shrink-0 text-[color:var(--pb-ink)]" aria-hidden="true" />
        Você recebe a confirmação pelo WhatsApp, um lembrete antes do horário e um aviso quando o pet estiver pronto.
      </p>

      <div className="mt-6">
        <BookingActions
          tenant={tenant}
          booking={booking}
          serviceName={serviceName}
          petName={petName}
          whatsappText={`Olá! Acabei de agendar ${serviceName}${petName ? ` para ${petName}` : ""} - ${when}.`}
        />
      </div>

      <div className="mt-6 flex flex-col items-stretch gap-1 border-t border-stone-200 pt-4 sm:flex-row sm:justify-center sm:gap-3">
        <PbButton variant="ghost" size="md" onClick={onManage}>
          Ver ou cancelar este agendamento
        </PbButton>
        <PbButton variant="ghost" size="md" onClick={onNew}>
          Fazer outro agendamento
        </PbButton>
      </div>
    </div>
  );
}
