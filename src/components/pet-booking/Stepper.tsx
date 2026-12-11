import { ArrowLeft } from "lucide-react";

export default function Stepper({
  labels,
  current,
  onBack,
}: {
  labels: string[];
  current: number;
  onBack?: () => void;
}) {
  const total = labels.length;
  const pct = ((current + 1) / total) * 100;
  return (
    <div className="px-5 pt-3">
      <div className="flex min-h-11 items-center gap-2">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label="Voltar"
            className="-ml-2 flex h-11 w-11 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-[var(--pb-ring)]"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Passo {current + 1} de {total}
          </p>
          <p className="truncate text-lg font-extrabold text-slate-900">{labels[current]}</p>
        </div>
      </div>
      <div
        className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100"
        role="progressbar"
        aria-valuemin={1}
        aria-valuemax={total}
        aria-valuenow={current + 1}
        aria-label={`Passo ${current + 1} de ${total}`}
      >
        <div
          className="h-full rounded-full bg-[var(--pb-accent)] transition-[width] duration-500 ease-out"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
