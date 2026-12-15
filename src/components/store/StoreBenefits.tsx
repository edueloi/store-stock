import { Clock, Gift, Percent, RefreshCw, ShieldCheck, Truck } from "lucide-react";
import type { ComponentType, CSSProperties } from "react";
import type { StoreBenefitIcon, Tenant } from "../../types";
import "./store-benefits.css";

export const BENEFIT_ICONS: Record<StoreBenefitIcon, ComponentType<{ size?: number; strokeWidth?: number }>> = {
  truck: Truck, percent: Percent, shield: ShieldCheck, refresh: RefreshCw, gift: Gift, clock: Clock,
};

export const MAX_BENEFITS = 4;

/**
 * Faixa de benefícios da home ("Enviamos para todo o Brasil", "5% off no Pix", "Troca facilitada"…).
 * Os itens são do lojista (Configurações > Loja online); sem itens não renderiza nada.
 * `className` recebe o fundo/cor do tema (preset do layout) para combinar com claro e escuro.
 */
export default function StoreBenefits({ tenant, className = "" }: { tenant: Tenant; className?: string }) {
  const items = (tenant.policies?.storefront?.benefits ?? [])
    .filter((b) => b && typeof b.title === "string" && b.title.trim())
    .slice(0, MAX_BENEFITS);
  if (!items.length) return null;

  return (
    <section className={`sbn ${className}`.trim()} aria-label="Vantagens da loja">
      <ul className="sbn-in" style={{ "--sbn-cols": items.length } as CSSProperties}>
        {items.map((b, i) => {
          const Icon = BENEFIT_ICONS[b.icon ?? "shield"] ?? ShieldCheck;
          return (
            <li key={i} className="sbn-item">
              <span className="sbn-ico" aria-hidden="true"><Icon size={20} strokeWidth={1.75} /></span>
              <span className="sbn-txt">
                <strong>{b.title}</strong>
                {b.text?.trim() && <small>{b.text}</small>}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
