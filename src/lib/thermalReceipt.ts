// Helpers de formatação de cupom térmico de 42 colunas — mesmo padrão usado em
// buildThermalText (recibo de venda) e buildCashCloseReceiptText (fechamento de
// caixa) em PDV.tsx/PDVStandalone.tsx, extraído aqui pra ser compartilhado sem
// duplicar em mais um lugar (carnê de pagamento).
import { parsePaymentSegments } from "../../shared/paymentSegments";
import { buildReceiptFooterText } from "../../shared/receiptFooter";
import { receiptLogoHtml } from "./receiptLogo";
import { printReceiptFitted, printReceiptCopies } from "./receiptWidth";

const W = 42;

export const thermalRule = "=".repeat(W);
export const thermalThin = "-".repeat(W);

export function thermalMoney(value: number): string {
  return value.toFixed(2).replace(".", ",");
}

function truncate(value: string, max = W): string {
  return String(value || "").slice(0, max);
}

export function thermalCenter(value: string): string {
  const text = truncate(value);
  return " ".repeat(Math.max(0, Math.floor((W - text.length) / 2))) + text;
}

export function thermalRow(left: string, right = ""): string {
  const rightText = truncate(right, 15);
  const leftText = truncate(left, W - rightText.length - 1);
  return `${leftText}${" ".repeat(Math.max(1, W - leftText.length - rightText.length))}${rightText}`;
}

export interface BookletInstallment {
  number: number;
  due_date: string;
  amount: number | string;
}

export interface DebtPaymentReceipt {
  customerName: string;
  debtDescription: string;
  installmentNumber: number;
  installmentsTotal: number;
  amount: number;
  discount?: number;
  paymentMethod: string;
  payments?: { method: string; amount: number }[];
  remainingBalance: number;
  paidAt?: Date;
}

// Comprovante de baixa de parcela. Mantém exatamente a largura, a hierarquia e
// o mecanismo de impressão do cupom de venda do PDV, mas deixa claro que se
// trata de um recebimento de crediário — não de uma nova venda.
export interface ReceiptTenantInfo {
  policies?: unknown;
  name?: string | null;
  document?: string | null;
  phone?: string | null;
  address_street?: string | null;
  address_number?: string | null;
  address_district?: string | null;
  address_city?: string | null;
  address_state?: string | null;
}

// Cabeçalho do estabelecimento: nome, endereço, CNPJ e telefone (só o que existir).
export function buildReceiptHeader(tenant: string | ReceiptTenantInfo | null | undefined): string {
  const info: ReceiptTenantInfo = typeof tenant === "string" ? { name: tenant } : tenant ?? {};
  let header = `${thermalCenter((info.name || "").toUpperCase())}\n`;
  const street = [info.address_street, info.address_number].filter(Boolean).join(", ");
  const city = [info.address_district, [info.address_city, info.address_state].filter(Boolean).join("/")].filter(Boolean).join(" - ");
  if (street) header += `${thermalCenter(street)}\n`;
  if (city) header += `${thermalCenter(city)}\n`;
  if (info.document) header += `${thermalCenter(`CNPJ: ${info.document}`)}\n`;
  if (info.phone) header += `${thermalCenter(`Tel: ${info.phone}`)}\n`;
  return header;
}

interface ConfirmedDebtPayment {
  debt: { description: string; amount: number | string; amount_paid: number | string };
  payments: { amount: number | string; payment_method: string; paid_at: string }[];
}

export function buildPdvDebtPaymentReceipt(
  result: ConfirmedDebtPayment,
  customerName: string,
  methodLabels: Record<string, string>,
  installmentNumber = 0,
  installmentsTotal = 0,
): DebtPaymentReceipt {
  const payments = result.payments.map((payment) => ({
    method: methodLabels[payment.payment_method] ?? payment.payment_method,
    amount: Number(payment.amount),
  }));
  return {
    customerName,
    debtDescription: result.debt.description,
    installmentNumber,
    installmentsTotal,
    payments,
    paymentMethod: payments[0]?.method ?? "Não informada",
    amount: payments.reduce((total, payment) => total + payment.amount, 0),
    remainingBalance: Math.max(0, Math.round((Number(result.debt.amount) - Number(result.debt.amount_paid)) * 100) / 100),
    paidAt: result.payments[0] ? new Date(result.payments[0].paid_at) : undefined,
  };
}

function thermalReceiptField(label: string, value: string): string {
  if (value.length <= 15) return thermalRow(label, value);
  const lines = value.match(/.{1,42}(?:\s|$)|.{1,42}/g) ?? [];
  return [label + ":", ...lines.map((line) => line.trim())].join("\n");
}

export function buildDebtPaymentReceiptText(
  tenant: string | ReceiptTenantInfo,
  receipt: DebtPaymentReceipt,
): string {
  const paidAt = receipt.paidAt ?? new Date();
  let text = "\n";
  text += buildReceiptHeader(tenant);
  text += `${thermalRule}\n${thermalCenter("COMPROVANTE DE PAGAMENTO")}\n`;
  text += `${thermalCenter("RECEBIMENTO DE CREDIÁRIO")}\n${thermalThin}\n`;
  text += thermalRow("Data", dateTimeShort(paidAt)) + "\n";
  text += thermalReceiptField("Cliente", receipt.customerName) + "\n";
  text += thermalReceiptField("Referente a", receipt.debtDescription) + "\n";
  // Pagamentos avulsos (sem parcela específica) não mostram a linha de parcela.
  if (receipt.installmentNumber > 0) text += thermalRow("Parcela", `${receipt.installmentNumber}/${receipt.installmentsTotal}`) + "\n";
  text += `${thermalThin}\n`;
  if (receipt.payments && receipt.payments.length > 1) {
    text += "Formas de pagamento\n";
    for (const payment of receipt.payments) {
      text += thermalRow(payment.method, "R$ " + thermalMoney(payment.amount)) + "\n";
    }
  } else {
    text += thermalReceiptField("Forma de pagamento", receipt.paymentMethod) + "\n";
  }
  text += `${thermalRule}\n`;
  if (receipt.discount && receipt.discount > 0) {
    text += thermalRow("VALOR ORIGINAL", `R$ ${thermalMoney(receipt.amount + receipt.discount)}`) + "\n";
    text += thermalRow("DESCONTO CONCEDIDO", `- R$ ${thermalMoney(receipt.discount)}`) + "\n";
  }
  text += thermalRow("VALOR RECEBIDO", `R$ ${thermalMoney(receipt.amount)}`) + "\n";
  text += thermalRow("SALDO DO CREDIÁRIO", `R$ ${thermalMoney(Math.max(0, receipt.remainingBalance))}`) + "\n";
  text += `${thermalRule}\n`;
  text += `${thermalCenter("Pagamento registrado com sucesso")}\n`;
  text += `${thermalCenter("Obrigado pela preferência!")}\n\n\n`;
  return text;
}

// Formata uma data que pode chegar como "YYYY-MM-DD" pura ou como ISO completo
// (ex.: Prisma serializa DateTime como "2026-10-15T00:00:00.000Z") — pegar só os
// 10 primeiros chars antes de montar o Date evita concatenar um T00:00:00 extra
// numa string que já tinha hora, o que produzia "Invalid Date".
function formatDueDate(dueDate: string): string {
  const datePart = dueDate.slice(0, 10);
  return new Date(`${datePart}T00:00:00`).toLocaleDateString("pt-BR");
}

// Carnê de pagamento — um canhoto por parcela (número, vencimento, valor, campo
// de assinatura), separados por linha de corte, no mesmo padrão de 42 colunas
// já usado no resto do sistema pra impressão térmica.
export function buildInstallmentBookletText(
  tenantName: string,
  customerName: string,
  debtDescription: string,
  installments: BookletInstallment[],
): string {
  const total = installments.length;
  let text = "";
  installments.forEach((inst, idx) => {
    text += "\n";
    text += `${thermalCenter(tenantName.toUpperCase())}\n`;
    text += `${thermalRule}\n${thermalCenter("CARNÊ DE PAGAMENTO")}\n${thermalThin}\n`;
    text += thermalRow("Cliente", customerName) + "\n";
    text += thermalRow("Referente a", debtDescription) + "\n";
    text += `${thermalThin}\n`;
    text += thermalRow("Parcela", `${inst.number}/${total}`) + "\n";
    text += thermalRow("Vencimento", formatDueDate(inst.due_date)) + "\n";
    text += `${thermalRule}\n`;
    // amount chega como string quando serializado a partir de um Decimal do
    // Prisma (ex.: "27.46") — Number() normaliza antes de formatar.
    text += thermalRow("VALOR", `R$ ${thermalMoney(Number(inst.amount))}`) + "\n";
    text += `${thermalRule}\n\n`;
    text += "Assinatura: ________________________\n";
    text += "\n";
    // Linha de corte entre canhotos — não corta depois do último.
    if (idx < installments.length - 1) {
      text += `${"- ".repeat(Math.floor(W / 2))}\n\n\n`;
    } else {
      text += "\n\n";
    }
  });
  return text;
}

// Formato compacto (dd/mm HH:MM, 11 chars) — thermalRow corta o lado direito em
// 15 chars, e "12/09/2026, 16:42:33" (toLocaleString completo) tem 21 chars e
// sempre saía cortado no meio da hora ("16:").
function dateTimeShort(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export interface CashCloseReceiptPaymentEntry {
  expected: number;
  counted?: number;
  difference?: number;
  fee?: number;
  net?: number;
  sales_amount?: number;
  debt_payment_amount?: number;
}

export interface CashCloseReceiptSession {
  opening_amount: number | string;
  counted_amount: number | string;
  expected_amount: number | string;
  difference_amount: number | string;
  payment_breakdown: Record<string, CashCloseReceiptPaymentEntry> | null;
  opened_at: string;
  closed_at: string | null;
}

// Comprovante impresso ao fechar o caixa — resumo de entradas por forma de
// pagamento (esperado x contado x diferença). Usado tanto no fechamento ao
// vivo (PDV.tsx/PDVStandalone.tsx) quanto na reimpressão a partir do
// Histórico de Caixa — precisa ser o MESMO texto nos dois lugares, por isso
// vive aqui em vez de duplicado em cada tela.
export function buildCashCloseReceiptText(
  tenantName: string,
  operatorName: string,
  session: CashCloseReceiptSession,
  pmLabel: Record<string, string>,
): string {
  let receipt = "\n";
  receipt += `${thermalCenter(tenantName.toUpperCase())}\n`;
  receipt += `${thermalRule}\n${thermalCenter("FECHAMENTO DE CAIXA")}\n${thermalThin}\n`;
  receipt += thermalRow("Operador", operatorName || "-") + "\n";
  receipt += thermalRow("Abertura", dateTimeShort(new Date(session.opened_at))) + "\n";
  receipt += thermalRow("Fechamento", session.closed_at ? dateTimeShort(new Date(session.closed_at)) : "-") + "\n";
  receipt += `${thermalThin}\n`;
  let totalFee = 0;
  if (session.payment_breakdown) {
    receipt += `${thermalThin}\n${thermalCenter("POR FORMA DE PAGAMENTO")}\n${thermalThin}\n`;
    Object.entries(session.payment_breakdown).forEach(([method, entry], index) => {
      // Cada meio de pagamento é um bloco próprio no papel. Sem esse respiro,
      // PIX, débito, crédito e suas taxas parecem uma única lista contínua.
      if (index > 0) receipt += `\n${thermalThin}\n`;
      if (method === "money") {
        const openingAmount = Number(session.opening_amount);
        const salesAmount = entry.sales_amount ?? Math.round((entry.expected - openingAmount) * 100) / 100;
        receipt += `${thermalCenter("DINHEIRO NA GAVETA")}\n`;
        receipt += thermalRow("Fundo inicial (troco)", `R$ ${thermalMoney(openingAmount)}`) + "\n";
        receipt += thermalRow("+ Vendas em dinheiro", `R$ ${thermalMoney(salesAmount)}`) + "\n";
        if (entry.debt_payment_amount) {
          receipt += thermalRow("+ Receb. crediário", `R$ ${thermalMoney(entry.debt_payment_amount)}`) + "\n";
        }
        receipt += thermalRow("= TOTAL ESPERADO", `R$ ${thermalMoney(entry.expected)}`) + "\n";
      } else {
        receipt += thermalRow(pmLabel[method] ?? method, `R$ ${thermalMoney(entry.expected)}`) + "\n";
      }
      if (entry.fee) {
        totalFee += entry.fee;
        receipt += thermalRow("  Taxa maquininha", `-R$ ${thermalMoney(entry.fee)}`) + "\n";
        receipt += thermalRow("  Líquido", `R$ ${thermalMoney(entry.net ?? entry.expected - entry.fee)}`) + "\n";
      }
      if (entry.counted !== undefined) {
        receipt += thermalRow("  Contado", `R$ ${thermalMoney(entry.counted)}`) + "\n";
      }
      if (entry.difference !== undefined && entry.difference !== 0) {
        receipt += thermalRow("  Diferença", `${entry.difference > 0 ? "+" : ""}R$ ${thermalMoney(entry.difference)}`) + "\n";
      }
    });
  }
  receipt += `${thermalRule}\n`;
  receipt += thermalRow("TOTAL ESPERADO", `R$ ${thermalMoney(Number(session.expected_amount))}`) + "\n";
  if (totalFee > 0) {
    receipt += thermalRow("TOTAL TAXAS", `-R$ ${thermalMoney(totalFee)}`) + "\n";
    receipt += thermalRow("TOTAL LÍQUIDO", `R$ ${thermalMoney(Number(session.expected_amount) - totalFee)}`) + "\n";
  }
  receipt += thermalRow("TOTAL CONTADO", `R$ ${thermalMoney(Number(session.counted_amount))}`) + "\n";
  const diff = Number(session.difference_amount);
  receipt += thermalRow(diff === 0 ? "CAIXA CONFERE" : diff > 0 ? "SOBRA" : "FALTA", `R$ ${thermalMoney(Math.abs(diff))}`) + "\n";
  receipt += `${thermalRule}\n\n\n`;
  return receipt;
}

export interface CashCloseSalesOrder {
  status?: string | null;
  gross_amount?: string | number | null;
  total_amount: string | number;
  discount_amount?: string | number | null;
  fee_amount?: string | number | null;
  change_amount?: string | number | null;
  payment_method: string;
}

// Bloco de VENDAS do fechamento: quantidade e valor por forma de pagamento (todas as formas, mesmo zeradas),
// líquido de troco, e o TOTAL DAS VENDAS. É o que o operador confere no papel ao fechar o caixa.
export function buildCashCloseSalesText(orders: CashCloseSalesOrder[], pmLabel: Record<string, string>): string {
  const valid = orders.filter((o) => o.status !== "cancelled");
  const totalGross = valid.reduce((sum, o) => sum + Number(o.gross_amount ?? o.total_amount), 0);
  const totalDiscount = valid.reduce((sum, o) => sum + Number(o.discount_amount ?? 0), 0);
  const totalFee = valid.reduce((sum, o) => sum + Number(o.fee_amount ?? 0), 0);

  const byMethod: Record<string, { count: number; amount: number; brands: Record<string, number> }> = {};
  ["money", "pix", "debit", "credit", "crediario", "boleto"].forEach((m) => { byMethod[m] = { count: 0, amount: 0, brands: {} }; });
  valid.forEach((o) => {
    let change = Number(o.change_amount) || 0;
    const seen = new Set<string>();
    (o.payment_method ? parsePaymentSegments(o.payment_method, 0, 0) : []).forEach((seg) => {
      let amount = seg.amount;
      if (seg.method === "money" && change > 0) {
        const applied = Math.min(change, amount);
        amount -= applied;
        change -= applied;
      }
      const e = (byMethod[seg.method] ??= { count: 0, amount: 0, brands: {} });
      e.amount += amount;
      if (!seen.has(seg.method)) { e.count += 1; seen.add(seg.method); }
      if (seg.brand && seg.brand !== "other") e.brands[seg.brand] = (e.brands[seg.brand] ?? 0) + amount;
    });
  });

  let text = `${thermalThin}\n${thermalCenter("VENDAS POR FORMA DE PAGTO")}\n${thermalThin}\n`;
  Object.entries(byMethod).forEach(([m, e]) => {
    text += thermalRow(`${pmLabel[m] ?? m} (${e.count})`, `R$ ${thermalMoney(e.amount)}`) + "\n";
    Object.entries(e.brands).forEach(([br, v]) => { text += thermalRow(`  ${br.toUpperCase()}`, `R$ ${thermalMoney(v)}`) + "\n"; });
  });
  text += `${thermalRule}\n`;
  text += thermalRow(`TOTAL DAS VENDAS (${valid.length})`, `R$ ${thermalMoney(Object.values(byMethod).reduce((t, e) => t + e.amount, 0))}`) + "\n";
  if (totalDiscount > 0 || totalFee > 0) {
    text += `${thermalThin}\n${thermalCenter("VENDAS DO PERÍODO")}\n${thermalThin}\n`;
    text += thermalRow("Vendas (bruto)", `R$ ${thermalMoney(totalGross)}`) + "\n";
    if (totalDiscount > 0) text += thermalRow("(-) Descontos", `R$ ${thermalMoney(totalDiscount)}`) + "\n";
    if (totalFee > 0) text += thermalRow("(-) Taxa maquininha", `R$ ${thermalMoney(totalFee)}`) + "\n";
    text += thermalRow("= Vendas (líquido)", `R$ ${thermalMoney(totalGross - totalDiscount - totalFee)}`) + "\n";
  }
  return text + `${thermalRule}\n\n\n`;
}

// Comprovante COMPLETO do fechamento ao vivo: o resumo de caixa (esperado x contado) + o total das vendas da sessão.
// As vendas vêm do servidor; se não der para buscá-las (offline, falha), imprime só o resumo de caixa em vez de não imprimir.
export async function buildCashCloseFullReceiptText(
  tenantName: string,
  operatorName: string,
  session: CashCloseReceiptSession & { id?: number },
  pmLabel: Record<string, string>,
  token: string | null,
): Promise<string> {
  // Usa a MESMA fonte da reimpressão do Histórico (detalhe da sessão no servidor): o cupom do fechamento
  // e o reimpresso saem idênticos. Só cai no objeto do fechamento se o servidor não responder.
  if (session.id && token) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(`/api/cash-sessions/${session.id}`, { headers: { Authorization: `Bearer ${token}` } });
        if (res.ok) {
          const detail = await res.json();
          if (detail && typeof detail === "object") {
            return buildCashCloseReceiptFromDetail(tenantName, operatorName, { ...session, ...detail }, pmLabel);
          }
        }
      } catch { /* tenta de novo */ }
    }
  }
  return buildCashCloseReceiptText(tenantName, operatorName, session, pmLabel).replace(/\n+$/, "\n") + "\n\n";
}

/** Cupom completo (resumo de caixa + vendas) a partir do detalhe da sessão — usado no fechamento e na reimpressão. */
export interface CashCloseDebtPayment {
  amount: number | string;
  payment_method?: string | null;
  customer_name?: string | null;
  remaining?: number | string | null;
}

// Bloco de CREDIÁRIO RECEBIDO: quem pagou fiado nesta sessão, quanto, como e o que ainda resta.
// Fica separado das vendas (não é venda nova), mas dentro do mesmo cupom do fechamento.
export function buildCashCloseDebtText(payments: CashCloseDebtPayment[], pmLabel: Record<string, string>): string {
  if (!payments.length) return "";
  let text = `${thermalThin}\n${thermalCenter("CREDIARIO RECEBIDO")}\n${thermalThin}\n`;
  let total = 0;
  payments.forEach((p) => {
    const amount = Number(p.amount) || 0;
    total += amount;
    text += thermalRow(String(p.customer_name || "Cliente"), `R$ ${thermalMoney(amount)}`) + "\n";
    const remaining = Number(p.remaining) || 0;
    text += `  ${pmLabel[p.payment_method || "money"] ?? p.payment_method}${remaining > 0 ? ` - resta R$ ${thermalMoney(remaining)}` : " - quitado"}\n`;
  });
  text += `${thermalRule}\n`;
  text += thermalRow(`TOTAL CREDIARIO (${payments.length})`, `R$ ${thermalMoney(total)}`) + "\n";
  return text + `${thermalRule}\n\n\n`;
}

/** Cupom completo (resumo de caixa + vendas + crediário recebido) a partir do detalhe da sessão. */
export function buildCashCloseReceiptFromDetail(
  tenantName: string,
  operatorName: string,
  detail: CashCloseReceiptSession & { orders?: CashCloseSalesOrder[]; debt_payments?: CashCloseDebtPayment[] },
  pmLabel: Record<string, string>,
): string {
  const base = buildCashCloseReceiptText(tenantName, operatorName, detail, pmLabel).replace(/\n+$/, "\n");
  const sales = buildCashCloseSalesText(Array.isArray(detail.orders) ? detail.orders : [], pmLabel);
  const debt = buildCashCloseDebtText(Array.isArray(detail.debt_payments) ? detail.debt_payments : [], pmLabel);
  return base + sales + debt;
}

export interface OrderReceiptTenant {
  policies?: unknown;
  name?: string | null;
  address_street?: string | null;
  address_number?: string | null;
  address_district?: string | null;
  address_city?: string | null;
  address_state?: string | null;
  document?: string | null;
  phone?: string | null;
}

export interface OrderReceiptItem {
  product_name: string;
  quantity: number;
  unit_price: number | string;
}

export interface OrderReceiptOrder {
  id: number;
  created_at: string;
  customer_name?: string | null;
  order_label?: string | null;
  seller_name?: string | null;
  items: OrderReceiptItem[];
  payment_method?: string | null;
  gross_amount?: number | string | null;
  discount_amount?: number | string | null;
  fee_amount?: number | string | null;
  /** Taxa que foi realmente repassada ao cliente. `fee_amount` é custo interno. */
  passed_fee_amount?: number | string | null;
  surcharge_amount?: number | string | null;
  total_amount: number | string;
}

const ORDER_RECEIPT_PM_LABEL: Record<string, string> = { money: "Dinheiro", pix: "PIX", debit: "Débito", credit: "Crédito", crediario: "Crediário", boleto: "Boleto", cash_on_delivery: "Dinheiro na entrega", card_on_delivery: "Cartão na entrega", to_confirm: "A combinar" };

function parseOrderReceiptPayments(raw?: string | null) {
  if (!raw) return [{ method: "", label: "Não informado", installments: 1, amount: 0 }];
  return raw.split("|").map((seg) => {
    const [methodPart, amountStr] = seg.trim().split(":");
    const tokens = (methodPart ?? "").split("-");
    const method = tokens[0]?.toLowerCase() ?? "";
    const installments = tokens[2] ? parseInt(tokens[2].replace("x", ""), 10) || 1 : 1;
    const amount = Number(amountStr) || 0;
    return { method, label: ORDER_RECEIPT_PM_LABEL[method] ?? (method ? method.charAt(0).toUpperCase() + method.slice(1) : "—"), installments, amount };
  });
}

// Cupom de venda — mesmo texto/formato de 42 colunas que sai impresso de
// verdade na hora da venda (PDV.tsx). Extraído aqui pra ser compartilhado
// entre a reimpressão em Pedidos (Orders.tsx) e o link "Imprimir Cupom" no
// Fluxo de Caixa (Finance.tsx), que antes não tinha esse botão — sem essa
// função única, os dois lugares divergiam do cupom real do PDV.
export function buildOrderReceiptText(tenant: OrderReceiptTenant | null | undefined, order: OrderReceiptOrder): string {
  const orderId = `#${String(order.id).padStart(6, "0")}`;
  const dateTime = new Date(order.created_at).toLocaleString("pt-BR");

  let receipt = "\n";
  receipt += buildReceiptHeader(tenant);
  receipt += `${thermalRow(dateTime, `COO: ${orderId}`)}\n${thermalRule}\n`;
  receipt += `${thermalCenter("CUPOM")}\n${thermalThin}\n`;
  receipt += "ITEM  DESCRIÇÃO\n";
  receipt += "      QTD  X UNITÁRIO       VALOR (R$)\n";
  receipt += `${thermalThin}\n`;
  order.items.forEach((item, idx) => {
    receipt += `${String(idx + 1).padStart(3, "0")}   ${truncate(item.product_name, 34)}\n`;
    receipt += thermalRow(`      ${item.quantity} UN x ${thermalMoney(Number(item.unit_price))}`, thermalMoney(Number(item.unit_price) * item.quantity)) + "\n";
  });
  receipt += `${thermalThin}\n`;
  receipt += thermalRow("Cliente", order.customer_name || "Consumidor final") + "\n";
  if (order.order_label) receipt += thermalRow("Obra/Ref.", order.order_label) + "\n";
  if (order.seller_name) receipt += thermalRow("Vendedor", order.seller_name) + "\n";
  receipt += thermalRow("Qtde. Total Itens", String(order.items.reduce((sum, i) => sum + i.quantity, 0))) + "\n";
  const grossAmount = order.gross_amount != null ? Number(order.gross_amount) : Number(order.total_amount);
  const discountAmount = order.discount_amount ? Number(order.discount_amount) : 0;
  // `fee_amount` é custo da loja. Nunca vai para o cupom do cliente: apenas a
  // taxa registrada explicitamente como repassada deve aparecer aqui.
  const passedFeeAmount = order.passed_fee_amount ? Number(order.passed_fee_amount) : 0;
  const surchargeAmount = order.surcharge_amount != null
    ? Number(order.surcharge_amount)
    : 0;
  const customerSubtotal = Math.max(0, grossAmount - passedFeeAmount);
  if (discountAmount > 0 || passedFeeAmount > 0 || surchargeAmount > 0.009) {
    receipt += thermalRow("Subtotal", `R$ ${thermalMoney(customerSubtotal)}`) + "\n";
  }
  if (discountAmount > 0) receipt += thermalRow("Desconto", `- R$ ${thermalMoney(discountAmount)}`) + "\n";
  if (surchargeAmount > 0.009) receipt += thermalRow("Acréscimo", `+ R$ ${thermalMoney(surchargeAmount)}`) + "\n";
  if (passedFeeAmount > 0) receipt += thermalRow("Taxa de pagamento", `+ R$ ${thermalMoney(passedFeeAmount)}`) + "\n";
  receipt += `${thermalRule}\n${thermalRow("Valor Total R$", thermalMoney(Number(order.total_amount)))}\n${thermalRule}\n`;
  const parsedPayments = parseOrderReceiptPayments(order.payment_method);
  parsedPayments.forEach((p) => {
    const installmentsLabel = p.method === "credit" && p.installments > 1 ? ` ${p.installments}x` : "";
    receipt += thermalRow(`Forma Pagamento: ${p.label}${installmentsLabel}`, `R$ ${thermalMoney(p.amount)}`) + "\n";
  });
  // Troco recalculado da diferença real — não depende de order.change_amount,
  // que pode estar null.
  const paidTotalThermal = parsedPayments.reduce((sum, p) => sum + p.amount, 0);
  const changeThermal = Math.round((paidTotalThermal - Number(order.total_amount)) * 100) / 100;
  if (changeThermal > 0) {
    receipt += thermalRow("Troco R$", thermalMoney(changeThermal)) + "\n";
  }
  receipt += `${thermalThin}\n${buildReceiptFooterText(tenant?.policies)}${thermalCenter("Obrigado pela preferência!")}\n${thermalCenter("Volte sempre!")}\n\n\n`;
  return receipt;
}

export function buildThermalHtml(text: string, title: string, logoHtml = ""): string {
  const escapeHtml = (value: string) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>${escapeHtml(title)}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { margin: 0; padding: 0; width: 80mm; }
    body {
      font-family: 'Courier New', Courier, monospace;
      font-size: 10px;
      line-height: 1.35;
      width: 80mm;
      padding: 2mm 4mm;
      margin: 0;
      white-space: pre;
      background: white;
      color: black;
    }
    @media print {
      @page { margin: 0; size: 80mm auto; }
      body { margin: 0; padding: 2mm 4mm; width: 80mm; }
    }
  </style>
</head>
<body>${logoHtml}${escapeHtml(text)}</body>
</html>`;
}

function printViaIframe(html: string, delay = 400) {
  const iframe = document.createElement("iframe");
  Object.assign(iframe.style, { position: "fixed", right: "0", bottom: "0", width: "0", height: "0", border: "none" });
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!doc) return;
  doc.open(); doc.write(html); doc.close();
  setTimeout(() => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => document.body.removeChild(iframe), 1500);
  }, delay);
}

// Imprime na impressora térmica nativa (app desktop); cai no diálogo do
// navegador (via iframe oculto) quando não há app desktop ou nenhuma
// impressora configurada — mesmo mecanismo de printThermalReceipt em PDV.tsx.
export async function printThermalText(text: string, title: string): Promise<{ ok: boolean; error?: string }> {
  if (window.boxsysDesktop?.printReceipt) {
    // Cupom de venda/comprovante sai em 1 ou 2 vias (config.); fechamento, carnê, recibos etc. saem em 1.
    // Nota fiscal (NFC-e) sempre em 1 via: pelo título ou pelo marcador de QR Code, que só o cupom fiscal tem (cobre reimpressões).
    const isFiscal = /fiscal/i.test(title) || text.includes("[[QR:");
    const isSale = !isFiscal && /^(Cupom|Comprovante)/i.test(title);
    return isSale ? printReceiptCopies(text) : printReceiptFitted(text);
  }
  // Sem o app desktop não há comando de QR Code: mostra o endereço da consulta no lugar do marcador [[QR:...]]
  printViaIframe(buildThermalHtml(text.replace(/\[\[QR:([^\]]+)\]\]/g, "Consulta: $1"), title, await receiptLogoHtml(text)));
  return { ok: true };
}

const authHeader = () => ({ Authorization: `Bearer ${localStorage.getItem("token")}` });

/** Cupom fiscal (NFC-e) em texto para a térmica, com o QR Code como marcador. Só existe depois de a nota ser autorizada. */
export async function fetchNfceCupomText(orderId: number, cols = 42): Promise<string> {
  const res = await fetch(`/api/nfce/${orderId}/cupom-text?cols=${cols}`, { headers: authHeader() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || typeof data?.text !== "string") throw new Error(data?.error || "Não foi possível montar o cupom fiscal.");
  return data.text;
}

/** Espera a SEFAZ responder (a emissão é assíncrona): devolve "authorized", "rejected"/"error" (com o motivo) ou "timeout". */
export async function waitNfceResult(orderId: number, timeoutMs = 30000): Promise<{ status: string; reason?: string }> {
  const limit = Date.now() + timeoutMs;
  while (Date.now() < limit) {
    try {
      const res = await fetch(`/api/nfce/${orderId}`, { headers: authHeader() });
      if (res.ok) {
        const inv = await res.json();
        if (inv?.status === "authorized") return { status: "authorized" };
        if (inv?.status === "rejected" || inv?.status === "error") return { status: inv.status, reason: inv.rejection_reason || undefined };
      }
    } catch { /* sem rede por um instante: tenta de novo */ }
    await new Promise((r) => setTimeout(r, 1500));
  }
  return { status: "timeout" };
}
