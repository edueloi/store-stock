import { ArrowLeft, Check } from "lucide-react";
import { LogoMark, PbButton, PbIconButton } from "./ui";
import { cn } from "../../lib/utils";

/**
 * Barra fixa no topo: marca + etapa atual + progresso.
 * Celular/tablet: título da etapa e segmentos de progresso. A partir de md: lista de etapas (as já feitas voltam ao clicar).
 */
export default function Stepper({
  labels,
  shortLabels,
  current,
  storeName,
  logoUrl,
  onBack,
  onJump,
}: {
  labels: string[];
  shortLabels: string[];
  current: number;
  storeName: string;
  logoUrl?: string | null;
  onBack?: () => void;
  onJump?: (index: number) => void;
}) {
  const total = labels.length;
  return (
    <div className="sticky top-0 z-30 border-b border-stone-200/80 bg-white/90 shadow-[0_6px_16px_-14px_rgba(68,40,20,0.35)] backdrop-blur-md">
      {/* Celular e tablet pequeno */}
      <div className="md:hidden">
        <div className="mx-auto flex w-full max-w-[1120px] items-center gap-2 px-2 py-2 sm:px-4">
          {onBack ? (
            <PbIconButton aria-label="Voltar para a etapa anterior" onClick={onBack}>
              <ArrowLeft />
            </PbIconButton>
          ) : (
            <LogoMark name={storeName} src={logoUrl} className="ml-2 h-10 w-10 rounded-xl border border-stone-200" textClassName="text-lg" />
          )}
          <div className="min-w-0 flex-1 pl-1">
            <p className="truncate font-display text-base font-semibold leading-tight text-stone-900">{labels[current]}</p>
            <p className="truncate text-xs text-stone-600">
              Passo {current + 1} de {total} · {storeName}
            </p>
          </div>
        </div>
        <div
          className="mx-auto flex w-full max-w-[1120px] gap-1.5 px-4 pb-2.5 sm:px-6"
          role="progressbar"
          aria-valuemin={1}
          aria-valuemax={total}
          aria-valuenow={current + 1}
          aria-valuetext={`Passo ${current + 1} de ${total}: ${labels[current]}`}
        >
          {labels.map((l, i) => (
            <span key={l} className={cn("h-1.5 flex-1 rounded-full transition-colors duration-300", i <= current ? "bg-[var(--pb-ink)]" : "bg-stone-200")} />
          ))}
        </div>
      </div>

      {/* Tablet e computador */}
      <div className="mx-auto hidden w-full max-w-[1120px] items-center justify-between gap-6 px-6 py-2.5 md:flex">
        <div className="flex min-w-0 items-center gap-3">
          <LogoMark name={storeName} src={logoUrl} className="h-10 w-10 rounded-xl border border-stone-200" textClassName="text-lg" />
          <p className="max-w-[16rem] truncate font-display text-[15px] font-semibold text-stone-900">{storeName}</p>
        </div>
        <nav aria-label="Etapas do agendamento" className="min-w-0">
          <ol className="flex items-center gap-1">
            {shortLabels.map((l, i) => {
              const done = i < current;
              const active = i === current;
              const circle = (
                <span
                  className={cn(
                    "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                    active ? "bg-[var(--pb-solid)] text-[color:var(--pb-on)]" : done ? "bg-[var(--pb-softer)] text-[color:var(--pb-ink)]" : "bg-stone-100 text-stone-600"
                  )}
                  aria-hidden="true"
                >
                  {done ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : i + 1}
                </span>
              );
              const text = <span className={cn("whitespace-nowrap", !active && "hidden lg:inline")}>{l}</span>;
              return (
                <li key={l} className="flex items-center gap-1" aria-current={active ? "step" : undefined}>
                  {i > 0 && <span aria-hidden="true" className={cn("h-px w-3 lg:w-5", i <= current ? "bg-[var(--pb-ink)]/50" : "bg-stone-300")} />}
                  {done && onJump ? (
                    <PbButton variant="ghost" size="sm" aria-label={`Voltar para ${l}`} onClick={() => onJump(i)} className="gap-2 px-2 text-[13px] [&_svg]:size-4!">
                      {circle}
                      {text}
                    </PbButton>
                  ) : (
                    <span className={cn("flex h-10 items-center gap-2 rounded-xl px-2 text-[13px] font-semibold", active ? "bg-[var(--pb-soft)] text-[color:var(--pb-ink)]" : "text-stone-600")}>
                      {circle}
                      {text}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </nav>
      </div>
    </div>
  );
}
