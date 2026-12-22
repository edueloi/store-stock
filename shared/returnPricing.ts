// Quanto o cliente de fato pagou por item numa venda com desconto.
// O desconto da venda é do pedido inteiro (discount_amount), não de cada item: na devolução o valor de cada item
// é o preço de tabela vezes a fração paga. Servidor e tela usam estas mesmas funções para os números baterem.

const round2 = (v: number) => Math.round((v + 1e-9) * 100) / 100;

/** Fração do preço de tabela que foi paga (1 = sem desconto; 0,9 = 10% de desconto). */
export function paidFactor(gross: number, discount: number): number {
  if (!(gross > 0) || !(discount > 0)) return 1;
  return Math.min(1, Math.max(0, (gross - discount) / gross));
}

/** Preço unitário efetivamente pago, em reais com 2 casas. */
export function paidUnitPrice(unitPrice: number, factor: number): number {
  return round2(unitPrice * factor);
}
