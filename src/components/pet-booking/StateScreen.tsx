import type { ReactNode } from "react";
import { CalendarX2, MessageCircle, RefreshCw, SearchX, WifiOff } from "lucide-react";
import { EmptyState } from "../ui";
import { PbButton, PbLink } from "./ui";

export function BookingSkeleton() {
  return (
    <div className="animate-pulse motion-reduce:animate-none" role="status" aria-busy="true" aria-label="Carregando a página de agendamento">
      <div className="mx-auto w-full max-w-[1120px] lg:px-6 lg:pt-5">
        <div className="h-36 bg-stone-200/80 sm:h-44 lg:h-56 lg:rounded-[28px]" />
      </div>
      <div className="mx-auto w-full max-w-[1120px] space-y-3 px-4 pb-6 sm:px-6">
        <div className="-mt-11 h-[88px] w-[88px] rounded-[28px] border-4 border-white bg-stone-300 sm:-mt-12" />
        <div className="h-7 w-2/3 rounded-lg bg-stone-200" />
        <div className="h-4 w-1/2 rounded-lg bg-stone-200" />
        <div className="h-4 w-5/6 rounded-lg bg-stone-200" />
        <div className="grid gap-3 pt-4 sm:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-36 rounded-2xl bg-white shadow-sm" />
          ))}
        </div>
      </div>
    </div>
  );
}

/** Telas de "não encontrada", "agenda desligada" e "erro de conexão". */
export function StateScreen({
  kind,
  title,
  text,
  whatsappHref,
  onRetry,
  children,
}: {
  kind: "notfound" | "disabled" | "error";
  title: string;
  text: string;
  whatsappHref?: string;
  onRetry?: () => void;
  children?: ReactNode;
}) {
  const Icon = kind === "notfound" ? SearchX : kind === "disabled" ? CalendarX2 : WifiOff;
  return (
    <div className="mx-auto w-full max-w-md px-4 py-10 sm:py-16" role="alert">
      <EmptyState
        icon={Icon}
        title={title}
        description={text}
        className="rounded-3xl border-stone-200 bg-white px-6 py-10 shadow-sm [&_.space-y-1>p:first-child]:font-display [&_.space-y-1>p:first-child]:text-xl [&_.space-y-1>p:first-child]:font-semibold [&_.space-y-1>p:last-child]:text-[15px] [&_.space-y-1>p:last-child]:text-stone-600 [&_.space-y-1]:space-y-2"
        iconWrapClassName="mb-2 h-16 w-16 rounded-full border-transparent bg-[var(--pb-soft)]"
        iconClassName="h-8 w-8 text-[color:var(--pb-ink)]"
        action={
          <div className="mt-3 flex w-full max-w-xs flex-col gap-2.5">
            {whatsappHref && (
              <PbLink variant="whatsapp" href={whatsappHref} iconLeft={<MessageCircle />}>
                Falar no WhatsApp
              </PbLink>
            )}
            {onRetry && (
              <PbButton iconLeft={<RefreshCw />} onClick={onRetry}>
                Tentar novamente
              </PbButton>
            )}
            {children}
          </div>
        }
      />
    </div>
  );
}
