import { useCallback, useEffect, useState } from "react";
import { CalendarDays, Check, Loader2, PawPrint, Scissors, UserRound } from "lucide-react";
import { petApi } from "./api";
import BookingActions from "./BookingActions";
import { BookingSkeleton, StateScreen } from "./StateScreen";
import type { BookingResult, PetTenantInfo } from "./types";
import { STATUS_LABEL, fmtBRL, fmtInstant, whatsappLink } from "./utils";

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
        <button type="button" onClick={onNew} className="min-h-12 rounded-2xl text-sm font-bold text-[var(--pb-ink)] underline">
          Fazer novo agendamento
        </button>
      </StateScreen>
    );
  }

  const status = data.status;
  const cancelled = status === "cancelled";
  const statusOk = status === "pending" || status === "confirmed";
  const hoursLeft = (new Date(data.start_at).getTime() - Date.now()) / 3600000;
  const withinLimit = !cancelLimitHours || hoursLeft >= cancelLimitHours;
  const canCancel = statusOk && withinLimit;
  const TIMELINE = [
    { k: "confirmed", label: "Agendado" },
    { k: "checked_in", label: "Chegou" },
    { k: "in_progress", label: "Em atendimento" },
    { k: "ready", label: "Pronto para buscar" },
    { k: "done", label: "Finalizado" },
  ];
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
    } catch (e: any) {
      setCancelError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="px-5 pb-8 pt-6">
      <h2 className="text-xl font-extrabold text-slate-900">Seu agendamento</h2>
      <span
        className={`mt-2 inline-flex rounded-full px-3 py-1 text-xs font-bold ${
          cancelled || status === "no_show" ? "bg-red-50 text-red-700" : status === "pending" ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-700"
        }`}
        role="status"
      >
        {STATUS_LABEL[status] || status}
      </span>

      {status === "ready" && (
        <div role="status" className="mt-4 rounded-2xl bg-[var(--pb-accent)] p-4 text-center text-base font-extrabold text-[var(--pb-on)] shadow-lg">
          Seu pet está pronto para ser buscado 🐾
        </div>
      )}

      {showTimeline && (
        <ol className="mt-4 flex items-start justify-between gap-1" aria-label="Andamento do atendimento">
          {TIMELINE.map((t, i) => {
            const done = i <= tlIndex && !(status === "pending" && i === 0);
            return (
              <li key={t.k} className="flex min-w-0 flex-1 flex-col items-center text-center" aria-current={i === tlIndex ? "step" : undefined}>
                <span className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${done ? "bg-[var(--pb-accent)] text-[var(--pb-on)]" : "bg-slate-100 text-slate-400"} ${i === tlIndex ? "ring-4 ring-[var(--pb-ring)]" : ""}`}>
                  {done ? <Check className="h-4 w-4" aria-hidden="true" /> : i + 1}
                </span>
                <span className={`mt-1 text-[10px] leading-tight ${i === tlIndex ? "font-bold text-slate-900" : "text-slate-500"}`}>{t.label}</span>
              </li>
            );
          })}
        </ol>
      )}

      <dl className="mt-4 divide-y divide-slate-100 rounded-3xl border border-slate-100 bg-white px-4 shadow-sm">
        {[
          { Icon: Scissors, k: "Serviço", v: serviceName },
          { Icon: CalendarDays, k: "Quando", v: when },
          ...(petName ? [{ Icon: PawPrint, k: "Pet", v: petName }] : []),
          ...(data.professional?.name ? [{ Icon: UserRound, k: "Profissional", v: data.professional.name }] : []),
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
          <dd className="text-lg font-extrabold text-[var(--pb-ink)]">{fmtBRL(data.price)}</dd>
        </div>
      </dl>

      {!cancelled && (
        <div className="mt-5">
          <BookingActions tenant={tenant} booking={data} serviceName={serviceName} petName={petName} whatsappText={`Olá! Sobre meu agendamento de ${serviceName} - ${when}.`} />
        </div>
      )}

      {statusOk && !withinLimit && (
        <p className="mt-4 rounded-2xl bg-slate-50 p-3 text-center text-xs text-slate-600">
          O cancelamento online é permitido até {cancelLimitHours}h antes do horário. Para alterar, fale com a loja pelo WhatsApp.
        </p>
      )}
      {canCancel && !confirming && (
        <button type="button" onClick={() => setConfirming(true)} className="mt-4 min-h-12 w-full rounded-2xl border-2 border-red-200 text-sm font-bold text-red-600 focus:outline-none focus-visible:ring-4 focus-visible:ring-red-200">
          Cancelar agendamento
        </button>
      )}
      {canCancel && confirming && (
        <div className="mt-4 space-y-3 rounded-2xl bg-red-50 p-4">
          <p className="text-sm font-bold text-red-800">Deseja mesmo cancelar?</p>
          {cancelLimitHours ? <p className="text-xs text-red-700">O cancelamento é permitido até {cancelLimitHours}h antes do horário.</p> : null}
          <label htmlFor="pb-cancel-reason" className="sr-only">Motivo (opcional)</label>
          <textarea id="pb-cancel-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Motivo (opcional)" className="block w-full rounded-xl border-2 border-red-200 bg-white p-3 text-base focus:outline-none focus:ring-4 focus:ring-red-200" />
          <div aria-live="assertive">{cancelError && <p role="alert" className="text-sm font-medium text-red-700">{cancelError}</p>}</div>
          <div className="flex gap-2">
            <button type="button" onClick={() => setConfirming(false)} className="min-h-12 flex-1 rounded-xl bg-white text-sm font-bold text-slate-700">Voltar</button>
            <button type="button" onClick={doCancel} disabled={busy} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-red-600 text-sm font-bold text-white disabled:opacity-70">
              {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} Sim, cancelar
            </button>
          </div>
        </div>
      )}

      <button type="button" onClick={onNew} className="mt-4 min-h-12 w-full rounded-xl text-sm font-bold text-[var(--pb-ink)] underline underline-offset-4 focus:outline-none focus-visible:ring-4 focus-visible:ring-[var(--pb-ring)]">
        Novo agendamento
      </button>
    </div>
  );
}
