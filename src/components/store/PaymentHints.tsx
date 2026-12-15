import type { Product, Tenant } from "../../types";
import { isPriceHidden } from "../../lib/storePrice";
import { effectivePrice, paymentOffers } from "../../utils/storePricing";
import "./payment-hints.css";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/**
 * Condições de pagamento do produto para qualquer tema: "R$ X no Pix" e "ou 3x de R$ Y sem juros".
 * Só aparece se a loja configurou desconto no Pix ou parcelamento (Configurações > Loja online) e o preço
 * está visível; herda fonte e cor do tema onde for colocado. Use `compact` em cartões de listagem.
 */
export default function PaymentHints({ product, tenant, compact = false, className = "" }: {
  product: Product;
  tenant: Tenant;
  compact?: boolean;
  className?: string;
}) {
  const sf = tenant.policies?.storefront;
  const hidden = sf?.hide_prices === true || sf?.checkout_mode === "order_request" || product.hide_price_on_site || isPriceHidden(product);
  // produto vendido por medida (m², metro…) não tem preço unitário para parcelar
  if (hidden || (product.sale_unit && product.sale_unit !== "unidade")) return null;

  const { pix, installments } = paymentOffers(effectivePrice(product), sf);
  if (!pix && !installments) return null;

  return (
    <div className={`sph ${compact ? "sph-compact" : ""} ${className}`.trim()}>
      {pix && (
        <p className="sph-pix">
          <strong>{brl(pix.value)}</strong> no Pix
          {!compact && <span className="sph-badge">{pix.pct.toLocaleString("pt-BR")}% OFF</span>}
        </p>
      )}
      {installments && !compact && (
        <p className="sph-card">ou <strong>{installments.count}x de {brl(installments.value)}</strong> sem juros no cartão</p>
      )}
    </div>
  );
}
