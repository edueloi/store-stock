import { ArrowLeft, ArrowRight, Check, Loader2 } from "lucide-react";
import type { SummaryData } from "./BookingSummary";
import { PbButton } from "./ui";
import { fmtBRL, fmtDateCompact, fmtDuration } from "./utils";

/**
 * Barra de ação. Celular/tablet: fixa no rodapé, com o resumo (valor, serviço, data e hora) e o botão principal.
 * A partir de lg: linha comum embaixo da etapa ("Voltar" + "Continuar"); o resumo fica na coluna da direita.
 */
export default function ActionBar({
  summary,
  label,
  shortLabel,
  disabled,
  hint,
  submitting,
  confirm,
  formId,
  onNext,
  onBack,
}: {
  summary: SummaryData;
  label: string;
  /** rótulo curto para telas estreitas */
  shortLabel?: string;
  disabled?: boolean;
  /** frase curta que explica por que o botão ainda está desligado */
  hint?: string;
  submitting?: boolean;
  confirm?: boolean;
  formId?: string;
  onNext?: () => void;
  onBack?: () => void;
}) {
  const { service, price, priceFrom, date, time } = summary;
  const when = date ? `${fmtDateCompact(date)}${time ? ` · ${time}` : ""}` : "";
  const second = disabled && hint ? hint : when || (service ? `Duração ${fmtDuration(service.duration_min)}` : "");

  return (
    <div className="pb-safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-stone-200 bg-white/95 pt-3 shadow-[0_-10px_28px_-14px_rgba(40,25,10,0.28)] backdrop-blur-md lg:static lg:z-auto lg:mt-6 lg:border-0 lg:bg-transparent lg:pb-0 lg:pt-0 lg:shadow-none lg:backdrop-blur-none">
      <div className="mx-auto flex w-full max-w-[1120px] items-center gap-3 px-4 sm:px-6 lg:max-w-none lg:justify-between lg:px-0">
        {onBack && (
          <PbButton variant="secondary" size="lg" iconLeft={<ArrowLeft />} onClick={onBack} className="hidden lg:inline-flex" disabled={submitting}>
            Voltar
          </PbButton>
        )}
        <div className="min-w-0 flex-1 lg:hidden" aria-live="polite">
          {service ? (
            <>
              <p className="flex min-w-0 items-baseline gap-1 leading-tight">
                <span className="shrink-0 whitespace-nowrap font-display text-[17px] font-bold tabular-nums text-[color:var(--pb-ink)]">
                  {priceFrom && <span className="mr-1 hidden text-xs font-medium text-stone-600 min-[360px]:inline">a partir de</span>}
                  {fmtBRL(price)}
                </span>
                <span className="min-w-0 truncate text-sm text-stone-700">· {service.name}</span>
              </p>
              <p className="truncate text-[13px] leading-tight text-stone-600">{second}</p>
            </>
          ) : (
            <p className="text-sm font-medium leading-snug text-stone-700">{hint || "Escolha um serviço para continuar"}</p>
          )}
        </div>
        <PbButton
          size="lg"
          type={formId ? "submit" : "button"}
          form={formId}
          disabled={disabled || submitting}
          aria-busy={submitting || undefined}
          onClick={formId ? undefined : onNext}
          iconRight={submitting ? undefined : confirm ? <Check /> : <ArrowRight />}
          className="shrink-0 lg:min-w-[220px]"
        >
          {submitting ? (
            <>
              <Loader2 className="animate-spin" aria-hidden="true" /> Agendando…
            </>
          ) : shortLabel ? (
            <>
              <span className="lg:hidden">{shortLabel}</span>
              <span className="hidden lg:inline">{label}</span>
            </>
          ) : (
            label
          )}
        </PbButton>
      </div>
    </div>
  );
}
