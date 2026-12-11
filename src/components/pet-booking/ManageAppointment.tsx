import { useCallback, useEffect, useState } from "react";
import { CalendarPlus, Check, PawPrint } from "lucide-react";
import { Alert, Badge, ConfirmModal, DetailField, Textarea, useToast } from "../ui";
import { petApi } from "./api";
import BookingActions from "./BookingActions";
import { BookingSkeleton, StateScreen } from "./StateScreen";
import type { BookingResult, PetTenantInfo } from "./types";
import { Card, PbButton } from "./ui";
import { STATUS_LABEL, fmtBRL, fmtInstant, whatsappLink } from "./utils";
import { cn } from "../../lib/utils";

const TIMELINE = [
  { k: "confirmed", label: "Agendado" },
  { k: "checked_in", label: "Chegou" },
  { k: "in_progress", label: "Em atendimento" },
  { k: "ready", label: "Pronto para buscar" },
  { k: "done", label: "Finalizado" },
];

const STATUS_COLOR: Record<string, "warning" | "success" | "info" | "primary" | "default" | "danger" | "orange"> = {
  pending: "warning",
  confirmed: "success",
  checked_in: "info",
  in_progress: "primary",
  ready: "success",
  done: "default",
  cancelled: "danger",
  no_show: "orange",
};

const FIELD = "border-b-0 py-0 [&_dt]:text-xs [&_dt]:text-stone-600 [&_dd]:mt-0.5 [&_dd]:text-[15px] [&_dd]:font-semibold [&_dd]:leading-snug [&_dd]:text-stone-900";

export default function ManageAppointment({
  slug,
  code,
  tenant,
  cancelLimitHours,
  onNew,
}: {
  slug: string;
  code: string;
  tenant: PetTenantInfo;
  cancelLimitHours?: number;
  onNew: () => void;
}) {
  const toast = useToast();
  const [data, setData] = useState<BookingResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ msg: string; status: number } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [cancelError, setCancelError] = useState("");

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    petApi
      .appointment(slug, code)
      .then(setData)
      .catch((e) => setError({ msg: e.message, status: e.status }))
      .finally(() => setLoading(false));
  }, [slug, code]);

  useEffect(load, [load]);

  if (loading) return <BookingSkeleton />;
  if (error || !data) {
    return (
      <StateScreen
        kind={error?.status === 404 ? "notfound" : "error"}
        title={error?.status === 404 ? "Agendamento não encontrado" : "Não foi possível carregar"}
        text={error?.msg || "Confira o link recebido e tente novamente."}
        onRetry={error?.status === 404 ? undefined : load}
        whatsappHref={whatsappLink(tenant.whatsapp)}
      >
        <PbButton variant="ghost" size="md" onClick={onNew}>
          Fazer novo agendamento
        </PbButton>
      </StateScreen>
    );
  }

  const status = data.status;
  const cancelled = status === "cancelled";
  const statusOk = status === "pending" || status === "confirmed";
  const hoursLeft = (new Date(data.start_at).getTime() - Date.now()) / 3600000;
  const withinLimit = !cancelLimitHours || hoursLeft >= cancelLimitHours;
  const canCancel = statusOk && withinLimit;
  const tlIndex = status === "pending" ? 0 : TIMELINE.findIndex((t) => t.k === status);
  const showTimeline = tlIndex >= 0 && !cancelled && status !== "no_show";
  const petName = data.patient?.pet_name || data.pet_name;
  const serviceName = data.service?.name || "Serviço";
  const when = fmtInstant(data.start_at);

  const doCancel = async () => {
    setBusy(true);
    setCancelError("");
    try {
      await petApi.cancel(slug, code, reason.trim());
      setConfirming(false);
      setData({ ...data, status: "cancelled" });
      toast.success("Agendamento cancelado.");
    } catch (e: any) {
      setCancelError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-xl px-4 pb-10 pt-6 sm:px-6 sm:pt-10">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 id="pb-step-title" tabIndex={-1} className="font-display text-2xl font-semibold leading-tight text-stone-900 outline-none">Seu agendamento</h2>
        <Badge color={STATUS_COLOR[status] || "default"} dot pill size="md" className="px-3 py-1.5 text-[13px]">
          <span role="status">{STATUS_LABEL[status] || status}</span>
        </Badge>
      </div>

      {status === "ready" && (
        <div role="status" className="mt-4 flex items-center gap-3 rounded-2xl bg-[var(--pb-solid)] p-4 text-[color:var(--pb-on)] shadow-[0_12px_24px_-12px_var(--pb-shadow)]">
          <PawPrint className="h-7 w-7 shrink-0" aria-hidden="true" />
          <p className="font-display text-base font-semibold leading-snug">{petName ? `${petName} está` : "Seu pet está"} pronto para ser buscado!</p>
        </div>
      )}

      {cancelled && (
        <Alert variant="error" className="mt-4 rounded-2xl p-3.5 text-sm" action={<PbButton size="md" onClick={onNew}>Agendar novamente</PbButton>}>
          Este agendamento foi cancelado. Se mudar de ideia, é só escolher um novo horário.
        </Alert>
      )}

      {showTimeline && (
        <Card className="mt-4 p-4 sm:p-5">
          <ol className="grid grid-cols-1 sm:grid-cols-5" aria-label="Andamento do atendimento">
            {TIMELINE.map((t, i) => {
              const done = i <= tlIndex && !(status === "pending" && i === 0);
              const current = i === tlIndex;
              return (
                <li
                  key={t.k}
                  aria-current={current ? "step" : undefined}
                  className={cn(
                    "relative flex items-center gap-3 pb-4 last:pb-0 sm:flex-col sm:gap-2 sm:pb-0 sm:text-center",
                    // linha que liga as etapas: vertical no celular, horizontal a partir de sm
                    "before:absolute before:left-[15px] before:top-9 before:h-[calc(100%-20px)] before:w-0.5 last:before:hidden sm:before:left-[calc(50%+22px)] sm:before:top-[15px] sm:before:h-0.5 sm:before:w-[calc(100%-44px)]",
                    i < tlIndex ? "before:bg-[var(--pb-ink)]" : "before:bg-stone-200"
                  )}
                >
                  <span
                    className={cn(
                      "relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold",
                      done ? "bg-[var(--pb-solid)] text-[color:var(--pb-on)]" : "bg-stone-100 text-stone-600",
                      current && "ring-4 ring-[var(--pb-ring)]"
                    )}
                  >
                    {done ? <Check className="h-4 w-4" strokeWidth={3} aria-hidden="true" /> : i + 1}
                  </span>
                  <span className={cn("min-w-0 text-sm leading-tight sm:px-1 sm:text-xs", current ? "font-bold text-stone-900" : "text-stone-600")}>{t.label}</span>
                </li>
              );
            })}
          </ol>
        </Card>
      )}

      <Card className="mt-4 p-5">
        <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
          <DetailField label="Serviço" value={serviceName} className={FIELD} />
          <DetailField label="Quando" value={when} className={FIELD} />
          {petName && <DetailField label="Pet" value={petName} className={FIELD} />}
          {data.professional?.name && <DetailField label="Profissional" value={data.professional.name} className={FIELD} />}
        </dl>
        <div className="-mx-5 -mb-5 mt-5 flex items-center justify-between gap-3 rounded-b-3xl border-t border-dashed border-stone-300 bg-stone-50/70 px-5 py-4">
          <div>
            <p className="text-sm font-semibold text-stone-800">Valor</p>
            <p className="text-xs text-stone-600">Pagamento na loja</p>
          </div>
          <p className="font-display text-2xl font-bold tabular-nums text-[color:var(--pb-ink)]">{fmtBRL(data.price)}</p>
        </div>
      </Card>

      {!cancelled && (
        <div className="mt-5">
          <BookingActions tenant={tenant} booking={data} serviceName={serviceName} petName={petName} whatsappText={`Olá! Sobre meu agendamento de ${serviceName} - ${when}.`} />
        </div>
      )}

      {statusOk && !withinLimit && (
        <Alert variant="info" className="mt-4 rounded-2xl border-[color:var(--pb-softer)] bg-[var(--pb-soft)] p-3.5 text-sm text-stone-800 [&_svg]:text-[color:var(--pb-ink)]">
          O cancelamento online vai até {cancelLimitHours}h antes do horário. Para alterar este agendamento, fale com a loja pelo WhatsApp.
        </Alert>
      )}
      {canCancel && (
        <PbButton variant="danger" className="mt-4 w-full" onClick={() => setConfirming(true)}>
          Cancelar agendamento
        </PbButton>
      )}

      <ConfirmModal
        isOpen={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={doCancel}
        loading={busy}
        variant="danger"
        title="Cancelar este agendamento?"
        confirmLabel="Sim, cancelar"
        cancelLabel="Manter agendamento"
        message={
          <div className="space-y-3">
            <p>
              {serviceName}
              {petName ? ` para ${petName}` : ""}, {when}. {cancelLimitHours ? `O cancelamento é gratuito até ${cancelLimitHours}h antes do horário.` : ""}
            </p>
            <Textarea
              label="Motivo (opcional)"
              rows={2}
              maxLength={200}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Conte para a loja, se quiser"
              className="text-base"
              wrapperClassName="[&_label]:text-sm! [&_label]:font-semibold! [&_label]:text-stone-800!"
            />
            {cancelError && (
              <Alert variant="error" className="rounded-xl p-3 text-[13px]">
                {cancelError}
              </Alert>
            )}
          </div>
        }
      />

      <PbButton variant="ghost" size="md" iconLeft={<CalendarPlus />} className="mt-3 w-full" onClick={onNew}>
        Fazer novo agendamento
      </PbButton>
    </div>
  );
}
