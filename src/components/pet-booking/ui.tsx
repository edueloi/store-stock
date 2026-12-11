import React, { useEffect, useRef, useState } from "react";
import { PawPrint } from "lucide-react";
import { Button, ContentCard, IconButton, uiTheme } from "../ui";
import { cn } from "../../lib/utils";

/**
 * Peças da página pública de agendamento.
 *
 * A página usa os componentes do kit (`../ui`): Button, IconButton, Input, Textarea, Checkbox, Alert, Badge,
 * EmptyState, ContentCard/PanelCard, DetailField, Modal/ConfirmModal e useToast. O kit tem cores fixas (azul),
 * então aqui ficam só os "adaptadores" que repassam a cor da loja (variáveis --pb-* definidas na raiz da página,
 * ver `themeVars` em utils.ts) e o tamanho de toque grande via className. Não alteramos o kit.
 */

// ─── Botões (kit Button/IconButton com a cor da loja) ────────────────────────
type KitButtonProps = React.ComponentProps<typeof Button>;
export type PbVariant = "primary" | "secondary" | "ghost" | "whatsapp" | "danger" | "chip";
export type PbSize = "sm" | "md" | "lg";

const FOCUS = "focus-visible:ring-2 focus-visible:ring-[color:var(--pb-ink)] focus-visible:ring-offset-2";
const SIZES: Record<PbSize, string> = {
  sm: "h-10 min-w-0 rounded-xl px-3.5 text-sm",
  md: "h-11 min-w-0 rounded-xl px-4 text-[15px]",
  lg: "h-12 min-w-0 rounded-2xl px-5 text-base",
};
const VARIANTS: Record<PbVariant, { kit: KitButtonProps["variant"]; cls: string }> = {
  primary: {
    kit: "primary",
    cls: "border-[color:var(--pb-solid)] bg-[var(--pb-solid)] text-[color:var(--pb-on)] shadow-[0_8px_18px_-8px_var(--pb-shadow)] hover:border-[color:var(--pb-solid-hover)] hover:bg-[var(--pb-solid-hover)] hover:text-[color:var(--pb-on)]",
  },
  secondary: {
    kit: "outline",
    cls: "border-2 border-[color:var(--pb-ink)] bg-white text-[color:var(--pb-ink)] hover:border-[color:var(--pb-ink)] hover:bg-[var(--pb-soft)] hover:text-[color:var(--pb-ink)]",
  },
  ghost: {
    kit: "ghost",
    cls: "text-[color:var(--pb-ink)] hover:bg-[var(--pb-soft)] hover:text-[color:var(--pb-ink)]",
  },
  whatsapp: {
    kit: "success",
    cls: "border-[#047857] bg-[#047857] text-white shadow-[0_8px_18px_-8px_rgba(4,120,87,0.55)] hover:border-[#065f46] hover:bg-[#065f46]",
  },
  danger: {
    kit: "outline",
    cls: "border-2 border-red-300 bg-white text-red-700 hover:border-red-400 hover:bg-red-50 hover:text-red-800",
  },
  chip: {
    kit: "outline",
    cls: "border-2 border-stone-200 bg-white font-semibold tabular-nums text-stone-800 hover:border-[color:var(--pb-ink)] hover:bg-[var(--pb-soft)] hover:text-stone-900",
  },
};
const CHIP_ON =
  "border-[color:var(--pb-solid)] bg-[var(--pb-solid)] text-[color:var(--pb-on)] shadow-[0_8px_18px_-10px_var(--pb-shadow)] hover:border-[color:var(--pb-solid-hover)] hover:bg-[var(--pb-solid-hover)] hover:text-[color:var(--pb-on)]";

export function PbButton({
  variant = "primary",
  size = "lg",
  selected,
  wrap,
  className,
  ...props
}: Omit<KitButtonProps, "variant" | "size"> & { variant?: PbVariant; size?: PbSize; selected?: boolean; wrap?: boolean }) {
  const v = VARIANTS[variant];
  return (
    <Button
      variant={v.kit}
      className={cn(
        "font-semibold tracking-normal [&_svg]:size-5!",
        FOCUS,
        SIZES[size],
        v.cls,
        variant === "chip" && selected && CHIP_ON,
        // rótulo longo: quebra em duas linhas em vez de estourar a largura
        wrap && "h-auto min-h-12 py-2.5 [&>span]:whitespace-normal [&>span]:text-center [&>span]:leading-snug",
        className
      )}
      {...props}
    />
  );
}

/** Link com a cara do botão (WhatsApp abre em outra aba: precisa ser <a>, e o Button do kit só renderiza <button>). Mesmos tokens do kit. */
export function PbLink({
  variant = "whatsapp",
  size = "lg",
  iconLeft,
  className,
  children,
  ...props
}: Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "children"> & { variant?: PbVariant; size?: PbSize; iconLeft?: React.ReactNode; children: React.ReactNode }) {
  const v = VARIANTS[variant];
  return (
    <a
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        "ui-button inline-flex max-w-full items-center justify-center gap-2 border font-semibold leading-snug tracking-normal transition-all duration-150 active:scale-[.98] motion-reduce:transition-none [&_svg]:size-5! [&_svg]:shrink-0",
        "focus-visible:outline-none",
        uiTheme.button[v.kit as keyof typeof uiTheme.button],
        FOCUS,
        SIZES[size],
        v.cls,
        className
      )}
      {...props}
    >
      {iconLeft}
      <span className="min-w-0">{children}</span>
    </a>
  );
}

export function PbIconButton({ className, ...props }: React.ComponentProps<typeof IconButton>) {
  return (
    <IconButton
      variant="ghost"
      className={cn(
        "h-11 w-11 rounded-full text-stone-700 hover:bg-[var(--pb-soft)] hover:text-[color:var(--pb-ink)] [&_svg]:size-5!",
        FOCUS,
        "disabled:opacity-35",
        className
      )}
      {...props}
    />
  );
}

// ─── Cartões e seleção ───────────────────────────────────────────────────────
/** Cartão-base (kit ContentCard com cantos e sombra suaves). */
export function Card({ className, children, ...props }: React.ComponentProps<typeof ContentCard>) {
  return (
    <ContentCard
      padding="none"
      className={cn("rounded-3xl border-stone-200/80 bg-white shadow-[0_1px_2px_rgba(68,40,20,0.04),0_8px_24px_-12px_rgba(68,40,20,0.14)]", className)}
      {...props}
    >
      {children}
    </ContentCard>
  );
}

/** Grupo de opções únicas (role=radiogroup) com setas do teclado. */
export function ChoiceGroup({ label, className, children, ...props }: { label: string; className?: string; children: React.ReactNode } & Omit<React.HTMLAttributes<HTMLDivElement>, "children">) {
  const ref = useRef<HTMLDivElement>(null);
  // Tabulação "roving": só a opção marcada (ou a primeira, se nenhuma) entra na ordem de Tab; as demais, pelas setas.
  useEffect(() => {
    const items = Array.from(ref.current?.querySelectorAll<HTMLElement>('[role="radio"]:not([disabled])') || []);
    const current = items.find((el) => el.getAttribute("aria-checked") === "true") || items[0];
    items.forEach((el) => el.setAttribute("tabindex", el === current ? "0" : "-1"));
  });
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!["ArrowDown", "ArrowRight", "ArrowUp", "ArrowLeft"].includes(e.key)) return;
    const items = Array.from(ref.current?.querySelectorAll<HTMLElement>('[role="radio"]:not([disabled])') || []);
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (i < 0 || items.length < 2) return;
    e.preventDefault();
    const dir = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : -1;
    const next = items[(i + dir + items.length) % items.length];
    next.focus();
    next.click();
  };
  return (
    <div ref={ref} role="radiogroup" aria-label={label} onKeyDown={onKeyDown} className={className} {...props}>
      {children}
    </div>
  );
}

/** Cartão selecionável (o kit não tem um "radio em cartão" com cor/ícone/preço, então este é o único botão-tile da página). */
export function ChoiceCard({
  selected,
  className,
  children,
  ...props
}: { selected: boolean } & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "role" | "aria-checked">) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      className={cn(
        "group relative w-full min-w-0 rounded-2xl border-2 text-left transition duration-150 active:scale-[0.99] motion-reduce:transition-none motion-reduce:active:scale-100",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--pb-ink)] focus-visible:ring-offset-2",
        selected
          ? "border-[color:var(--pb-ink)] bg-[var(--pb-soft)] shadow-[0_10px_24px_-14px_var(--pb-shadow)]"
          : "border-stone-200 bg-white shadow-sm hover:border-stone-300 hover:shadow-md",
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}

/** Indicador de "marcado" (bolinha) do cartão selecionável. */
export function CheckDot({ selected }: { selected: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition",
        selected ? "border-[color:var(--pb-ink)] bg-[var(--pb-solid)] text-[color:var(--pb-on)]" : "border-stone-300 bg-white text-transparent group-hover:border-stone-400"
      )}
    >
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3.5 8.5l3 3 6-7" />
      </svg>
    </span>
  );
}

// ─── Marca ───────────────────────────────────────────────────────────────────
/** Logo da loja (ou a inicial sobre a cor da marca, também quando a imagem falha). */
export function LogoMark({ name, src, className, textClassName }: { name: string; src?: string | null; className?: string; textClassName?: string }) {
  const [failed, setFailed] = useState(false);
  const show = !!src && !failed;
  return (
    <span className={cn("flex shrink-0 items-center justify-center overflow-hidden bg-white", className)}>
      {show ? (
        <img src={src!} alt="" onError={() => setFailed(true)} className="h-full w-full object-contain p-[7%]" />
      ) : (
        <span className={cn("flex h-full w-full items-center justify-center bg-[var(--pb-soft)] font-display font-bold text-[color:var(--pb-ink)]", textClassName)}>
          {(name || "?").trim().charAt(0).toUpperCase()}
        </span>
      )}
    </span>
  );
}

/** Patinhas decorativas (usar com moderação: capa e fundo de estados vazios). */
export function PawScatter({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)}>
      <PawPrint className="absolute -right-5 -top-5 h-40 w-40 rotate-[18deg] text-white/15" />
      <PawPrint className="absolute bottom-3 left-[38%] h-12 w-12 -rotate-[14deg] text-white/15" />
      <PawPrint className="absolute -bottom-4 right-[22%] h-20 w-20 rotate-[8deg] text-white/10" />
    </span>
  );
}

/** Link em formato de pílula (endereço, WhatsApp, Instagram). */
export function InfoChip({ icon, children, href, className }: { icon: React.ReactNode; children: React.ReactNode; href?: string; className?: string }) {
  const cls = cn(
    "inline-flex min-h-9 max-w-full items-center gap-1.5 rounded-full border border-stone-200 bg-white px-3 text-[13px] font-medium text-stone-700 shadow-sm",
    href && "hover:border-[color:var(--pb-ink)] hover:text-[color:var(--pb-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--pb-ink)] focus-visible:ring-offset-2",
    className
  );
  const body = (
    <>
      <span className="shrink-0 text-[color:var(--pb-ink)] [&_svg]:h-4 [&_svg]:w-4" aria-hidden="true">{icon}</span>
      <span className="min-w-0 truncate">{children}</span>
    </>
  );
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cls}>
      {body}
    </a>
  ) : (
    <span className={cls}>{body}</span>
  );
}

/** Título + ajuda de cada etapa. */
export function StepHeading({ title, help, id }: { title: string; help?: string; id?: string }) {
  return (
    <div className="mb-4 sm:mb-5">
      <h2 id={id} tabIndex={-1} className="font-display text-[22px] font-semibold leading-tight tracking-tight text-stone-900 outline-none sm:text-2xl">
        {title}
      </h2>
      {help && <p className="mt-1 text-[15px] leading-relaxed text-stone-600">{help}</p>}
    </div>
  );
}

/** Texto só para leitores de tela. */
export function SrOnly({ children, ...props }: React.HTMLAttributes<HTMLSpanElement>) {
  return (
    <span className="sr-only" {...props}>
      {children}
    </span>
  );
}
