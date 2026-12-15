// Preço no Pix e parcelamento da vitrine — regra única para todos os temas.
// Só informa condições que o lojista configurou (Configurações > Loja online); sem configuração não mostra nada.

export interface PaymentSettings {
  pix_discount_pct?: number | null;
  max_installments?: number | null;
  min_installment_value?: number | null;
}

export interface PaymentOffers {
  /** Preço pagando no Pix e o desconto aplicado (%). */
  pix: { value: number; pct: number } | null;
  /** Parcelas sem juros no cartão. */
  installments: { count: number; value: number } | null;
}

/** Parcela mínima padrão (R$), para não oferecer "12x de R$ 1,50". */
export const DEFAULT_MIN_INSTALLMENT = 5;

const toCents = (v: number) => Math.round(v * 100) / 100;
const num = (v: unknown) => (v == null || v === "" ? 0 : Number(v));

/** Preço que o cliente paga hoje: o promocional (se for válido e menor) ou o normal. */
export function effectivePrice(product: { price: number | string; discount_price?: number | string | null }): number {
  const price = num(product.price);
  const promo = num(product.discount_price);
  return promo > 0 && promo < price ? promo : price;
}

/** Calcula o que mostrar para um preço. `null` em cada item = não oferecido. */
export function paymentOffers(price: number, settings: PaymentSettings | undefined | null): PaymentOffers {
  const none: PaymentOffers = { pix: null, installments: null };
  if (!settings || !Number.isFinite(price) || price <= 0) return none;

  const pct = Math.min(90, Math.max(0, num(settings.pix_discount_pct)));
  const pix = pct > 0 ? { value: toCents(price * (1 - pct / 100)), pct } : null;

  const max = Math.floor(num(settings.max_installments));
  const minPart = num(settings.min_installment_value) > 0 ? num(settings.min_installment_value) : DEFAULT_MIN_INSTALLMENT;
  const count = Math.min(max, Math.floor(price / minPart));
  const installments = count >= 2 ? { count, value: toCents(price / count) } : null;

  return { pix, installments };
}
