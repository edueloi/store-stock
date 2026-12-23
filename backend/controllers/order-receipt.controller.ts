import type { Request, Response } from "express";

import { prisma } from "../config/prisma";
import type { AuthenticatedRequest } from "../types/auth";
import { sendWhatsappPlainText } from "../services/whatsapp.service";

type NamedItem = { name: string; product?: { name: string } | null };
/** Mesmo nome que a tela mostra: o do cadastro do produto, ou o gravado no item da venda. */
const itemName = (i: NamedItem) => i.product?.name ?? i.name;

const brl = (v: unknown) => `R$ ${Number(v || 0).toFixed(2).replace(".", ",")}`;
const orderNo = (id: number) => `#${String(id).padStart(6, "0")}`;
const when = (d: Date | string) =>
  new Date(d).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

const PM_LABEL: Record<string, string> = {
  money: "Dinheiro", pix: "PIX", debit: "Débito", credit: "Crédito", crediario: "Crediário", boleto: "Boleto",
  cash_on_delivery: "Dinheiro na entrega", card_on_delivery: "Cartão na entrega", to_confirm: "A combinar", transfer: "Transferência",
};

/** "pix:8.00|credit-visa-2x:50" → "PIX R$ 8,00 · Crédito R$ 50,00". */
function paymentsText(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .split("|")
    .map((seg) => {
      const [methodPart, amount] = seg.trim().split(":");
      const method = (methodPart ?? "").split("-")[0]?.toLowerCase() ?? "";
      const label = PM_LABEL[method] ?? (method ? method.charAt(0).toUpperCase() + method.slice(1) : "");
      return label ? (amount ? `${label} ${brl(amount)}` : label) : "";
    })
    .filter(Boolean)
    .join(" · ");
}

/** Só dígitos, com DDI 55 quando o número veio sem (10 ou 11 dígitos = DDD + número). */
function toWhatsappNumber(raw: string | null | undefined) {
  const digits = (raw ?? "").replace(/\D/g, "");
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith("55")) return digits;
  return "";
}

type OrderWithItems = NonNullable<Awaited<ReturnType<typeof loadOrder>>>;

export function loadOrder(tenantId: number, orderId: number) {
  return prisma.order.findFirst({
    where: { id: orderId, tenant_id: tenantId },
    include: { items: { include: { product: { select: { name: true } } } } },
  });
}

export async function buildReturnMessage(tenantId: number, order: OrderWithItems, storeName: string, returnId: number | null): Promise<string | null> {
  const ret = await prisma.orderReturn.findFirst({
    where: { tenant_id: tenantId, order_id: order.id, ...(returnId ? { id: returnId } : {}) },
    orderBy: { id: "desc" },
    include: { items: true, credit: true },
  });
  if (!ret) return null;

  const nameById = new Map(order.items.map((i) => [i.id, itemName(i)]));
  const returnedTotal = ret.items.reduce((s, i) => s + Number(i.unit_price) * i.quantity, 0);

  // Troca: a venda dos produtos novos fica ligada à devolução pela ação "exchanged" do pedido original.
  const action = await prisma.orderAction.findFirst({
    where: { tenant_id: tenantId, order_id: order.id, action: "exchanged", meta: { path: "$.order_return_id", equals: ret.id } },
    orderBy: { id: "desc" },
  });
  const meta = (action?.meta ?? {}) as { exchange_order_id?: number; offset?: number; extra_discount?: number; paid?: number };
  const exchangeOrder = meta.exchange_order_id ? await loadOrder(tenantId, Number(meta.exchange_order_id)) : null;

  const lines: string[] = [];
  lines.push(`*${storeName}*`);
  lines.push(`*COMPROVANTE DE ${exchangeOrder ? "TROCA" : "DEVOLUÇÃO"}*`);
  lines.push(`Pedido ${orderNo(order.id)} · ${when(ret.created_at)}`);
  if (order.customer_name) lines.push(`Cliente: ${order.customer_name}`);
  lines.push("");
  lines.push("*Produtos devolvidos*");
  ret.items.forEach((i) => lines.push(`${i.quantity}x ${nameById.get(i.order_item_id) ?? "Produto"} — ${brl(Number(i.unit_price) * i.quantity)}`));
  lines.push(`Total devolvido: *${brl(returnedTotal)}*`);
  if (ret.reason) lines.push(`Motivo: ${ret.reason}`);

  if (exchangeOrder) {
    const newTotal = exchangeOrder.items.reduce((s, i) => s + Number(i.unit_price) * i.quantity, 0);
    lines.push("");
    lines.push(`*Produtos da troca* (${orderNo(exchangeOrder.id)})`);
    exchangeOrder.items.forEach((i) => lines.push(`${i.quantity}x ${itemName(i)} — ${brl(Number(i.unit_price) * i.quantity)}`));
    if (Number(meta.extra_discount) > 0) lines.push(`Desconto na troca: - ${brl(meta.extra_discount)}`);
    const paid = Number(meta.paid) || 0;
    const net = Math.max(0, newTotal - (Number(meta.extra_discount) || 0));
    const diff = Math.round((net - returnedTotal) * 100) / 100;
    if (diff > 0.009) {
      lines.push(`Diferença paga pelo cliente: *${brl(paid || diff)}*`);
      const pm = paymentsText(exchangeOrder.payment_method);
      if (pm) lines.push(`Forma de pagamento: ${pm}`);
    } else if (diff < -0.009) lines.push(`Sobra para o cliente: *${brl(Math.abs(diff))}*`);
    else lines.push("Troca equivalente, sem diferença.");
  } else if (ret.credit) {
    lines.push(`Crédito gerado na loja: *${brl(ret.credit.amount)}*`);
  } else {
    lines.push(`Valor devolvido ao cliente: *${brl(ret.credit_amount)}*`);
  }
  lines.push("");
  lines.push("Obrigado pela preferência!");
  return lines.join("\n");
}

export function buildCancellationMessage(order: OrderWithItems, storeName: string): string {
  const lines: string[] = [];
  lines.push(`*${storeName}*`);
  lines.push("*COMPROVANTE DE CANCELAMENTO*");
  lines.push(`Pedido ${orderNo(order.id)} · compra de ${when(order.created_at)}`);
  if (order.customer_name) lines.push(`Cliente: ${order.customer_name}`);
  lines.push("");
  lines.push("*Produtos*");
  order.items.forEach((i) => lines.push(`${i.quantity}x ${itemName(i)} — ${brl(Number(i.unit_price) * i.quantity)}`));
  lines.push(`Valor cancelado: *${brl(order.total_amount)}*`);
  const pm = paymentsText(order.payment_method);
  if (pm) lines.push(`Pago em: ${pm}`);
  lines.push("");
  if (order.cancelled_at) lines.push(`Cancelado em ${when(order.cancelled_at)}${order.cancelled_by ? ` por ${order.cancelled_by}` : ""}`);
  if (order.cancel_reason) lines.push(`Motivo: ${order.cancel_reason}`);
  return lines.join("\n");
}

/**
 * Envia ao cliente, pelo WhatsApp da loja, o comprovante de troca/devolução ou de cancelamento de um pedido.
 * O texto é montado aqui a partir do banco (não vem do navegador). O número pode vir em body.number
 * quando o cadastro do cliente não tiver telefone.
 */
export async function sendOrderReceiptWhatsapp(req: Request, res: Response) {
  const tenantId = (req as AuthenticatedRequest).user.tenantId;
  const orderId = Number(req.params.id);
  const kind = String(req.body?.kind ?? "");
  const returnId = Number(req.body?.return_id) || null;
  let recipient = "";

  try {
    if (kind !== "return" && kind !== "cancellation") { res.status(422).json({ error: "Tipo de comprovante inválido." }); return; }
    const order = await loadOrder(tenantId, orderId);
    if (!order) { res.status(404).json({ error: "Pedido não encontrado." }); return; }
    if (kind === "cancellation" && order.status !== "cancelled") {
      res.status(422).json({ error: "Este pedido não está cancelado." });
      return;
    }

    let phone: string | null = order.customer_phone;
    if (!phone && order.customer_id) {
      const customer = await prisma.customer.findFirst({ where: { id: order.customer_id, tenant_id: tenantId }, select: { phone: true } });
      phone = customer?.phone ?? null;
    }
    const requested = String(req.body?.number ?? "").trim();
    recipient = toWhatsappNumber(requested || phone);
    if (!recipient) {
      res.status(422).json({
        code: "recipient_required",
        error: requested || phone
          ? "O número de WhatsApp informado é inválido. Use DDD + número (ex.: 11 91234-5678)."
          : "Informe o número de WhatsApp do cliente para enviar.",
      });
      return;
    }

    const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true } });
    const storeName = tenant?.name || "Loja";
    const message = kind === "return"
      ? await buildReturnMessage(tenantId, order, storeName, returnId)
      : buildCancellationMessage(order, storeName);
    if (!message) { res.status(404).json({ error: "Devolução não encontrada neste pedido." }); return; }

    const summary = `Comprovante de ${kind === "return" ? "troca/devolução" : "cancelamento"} do pedido ${orderNo(order.id)}`;
    const log = (status: "sent" | "failed", error?: string) =>
      prisma.automatedMessageLog.create({ data: {
        tenant_id: tenantId, kind: "order_receipt_whatsapp", channel: "whatsapp", recipient, status, summary, error: error?.slice(0, 1000) || null,
      } }).catch(() => {});

    try {
      await sendWhatsappPlainText(tenantId, recipient, message);
      await log("sent");
      res.json({ success: true, recipient });
    } catch (err) {
      const text = err instanceof Error ? err.message : "Não foi possível enviar pelo WhatsApp.";
      await log("failed", text);
      res.status(422).json({ error: text });
    }
  } catch (err) {
    console.error("sendOrderReceiptWhatsapp error:", err);
    res.status(500).json({ error: "Não foi possível preparar o comprovante." });
  }
}
