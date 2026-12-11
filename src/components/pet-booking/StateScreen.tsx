import type { ReactNode } from "react";
import { CalendarX2, MessageCircle, PawPrint, RefreshCw, SearchX, WifiOff } from "lucide-react";

export function BookingSkeleton() {
  return (
    <div className="animate-pulse" aria-busy="true" aria-label="Carregando">
      <div className="h-32 bg-slate-200 sm:h-44 sm:rounded-t-[28px]" />
      <div className="space-y-3 px-5 pb-6">
        <div className="-mt-10 h-20 w-20 rounded-3xl border-4 border-white bg-slate-300" />
        <div className="h-6 w-2/3 rounded-lg bg-slate-200" />
        <div className="h-4 w-1/2 rounded-lg bg-slate-200" />
        <div className="h-2 w-full rounded-full bg-slate-200" />
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-24 rounded-2xl bg-slate-100" />
        ))}
      </div>
    </div>
  );
}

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
    <div className="flex flex-col items-center px-6 py-14 text-center" role="alert">
      <div className="mb-5 flex h-20 w-20 items-center justify-center rounded-full bg-[var(--pb-soft)] text-[var(--pb-ink)]">
        <Icon className="h-10 w-10" aria-hidden="true" />
      </div>
      <h2 className="text-xl font-extrabold text-slate-900">{title}</h2>
      <p className="mt-2 max-w-sm text-sm leading-relaxed text-slate-600">{text}</p>
      <div className="mt-6 flex w-full max-w-xs flex-col gap-3">
        {whatsappHref && (
          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-5 text-base font-bold text-white focus:outline-none focus-visible:ring-4 focus-visible:ring-emerald-300"
          >
            <MessageCircle className="h-5 w-5" aria-hidden="true" /> Falar no WhatsApp
          </a>
        )}
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-[var(--pb-accent)] px-5 text-base font-bold text-[var(--pb-on)] focus:outline-none focus-visible:ring-4 focus-visible:ring-[var(--pb-ring)]"
          >
            <RefreshCw className="h-5 w-5" aria-hidden="true" /> Tentar novamente
          </button>
        )}
        {children}
      </div>
      {kind === "notfound" && <PawPrint className="mt-10 h-8 w-8 text-slate-200" aria-hidden="true" />}
    </div>
  );
}
