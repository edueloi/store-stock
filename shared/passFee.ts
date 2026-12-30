// Quando a taxa da maquininha é repassada ao cliente.
// "Sem juros até N parcelas" (só no crédito): a loja absorve a taxa até N parcelas e, da parcela N+1 em diante,
// a taxa vai para o cliente. Com N = 0 não há corte e o comportamento é o de sempre (repassa em todas as parcelas).
// Servidor e telas de venda usam esta mesma função para os valores baterem.

export function isFeePassedToCustomer(
  method: string,
  installments: number | undefined,
  byMethod: Record<string, boolean> | null | undefined,
  general: boolean | undefined,
  freeInstallments: number | undefined,
): boolean {
  const on = byMethod && byMethod[method] !== undefined ? !!byMethod[method] : !!general;
  if (!on) return false;
  if (method !== "credit") return true;
  const free = Math.max(0, Math.floor(Number(freeInstallments) || 0));
  return free <= 0 || (Number(installments) || 1) > free;
}
