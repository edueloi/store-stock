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

// ─── Histórico de trocas e devoluções ────────────────────────────────────────

/** Dia "AAAA-MM-DD" no horário de Brasília (sem horário de verão desde 2019). */
function dayBoundary(value: unknown, end: boolean): Date | null {
  const v = String(value ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(`${v}T${end ? "23:59:59.999" : "00:00:00.000"}-03:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** O motivo gravado leva a anotação automática "Troca por: …" (sozinha ou depois de " | "): no histórico ela aparece à parte. */
function cleanReason(reason: string | null): string {
  return String(reason ?? "").split(/(?:^|\s*\|\s*)Troca por:/)[0].trim();
}

const round2 = (v: number) => Math.round(v * 100) / 100;

/**
 * Lista as trocas e devoluções do período (padrão: mês atual), mais recentes primeiro, já com tudo que o
 * comprovante precisa: produtos devolvidos (valor PAGO), produtos da troca, desconto, diferença e pagamento.
 */
export async function listReturnsHistory(req: Request, res: Response) {
  const tenantId = (req as AuthenticatedRequest).user.tenantId;
  try {
    const now = new Date();
    const from = dayBoundary(req.query.from, false) ?? new Date(now.getFullYear(), now.getMonth(), 1);
    const to = dayBoundary(req.query.to, true) ?? now;
    if (from.getTime() > to.getTime()) { res.status(422).json({ error: "A data inicial é maior que a final." }); return; }

    const returns = await prisma.orderReturn.findMany({
      where: { tenant_id: tenantId, created_at: { gte: from, lte: to } },
      orderBy: { created_at: "desc" },
      take: 1000,
      include: {
        items: true,
        credit: true,
        order: {
          select: {
            id: true, customer_name: true, customer_phone: true,
            items: { select: { id: true, name: true, product: { select: { name: true } } } },
          },
        },
      },
    });

    // Trocas: a venda dos produtos novos fica ligada à devolução pela ação "exchanged" do pedido original.
    const orderIds = [...new Set(returns.map((r) => r.order_id))];
    const actions = orderIds.length
      ? await prisma.orderAction.findMany({ where: { tenant_id: tenantId, action: "exchanged", order_id: { in: orderIds } } })
      : [];
    type ExchangeMeta = { order_return_id?: number; exchange_order_id?: number; extra_discount?: number; paid?: number };
    const metaByReturn = new Map<number, ExchangeMeta>();
    for (const a of actions) {
      const m = (a.meta ?? {}) as ExchangeMeta;
      if (m.order_return_id) metaByReturn.set(Number(m.order_return_id), m);
    }
    const exchangeIds = [...new Set([...metaByReturn.values()].map((m) => Number(m.exchange_order_id)).filter(Boolean))];
    const exchangeOrders = exchangeIds.length
      ? await prisma.order.findMany({
          where: { tenant_id: tenantId, id: { in: exchangeIds } },
          include: { items: { include: { product: { select: { name: true } } } } },
        })
      : [];
    const exchangeById = new Map(exchangeOrders.map((o) => [o.id, o]));

    const rows = returns.map((ret) => {
      const nameById = new Map(ret.order.items.map((i) => [i.id, itemName(i)]));
      const returned = ret.items.map((i) => ({ name: nameById.get(i.order_item_id) ?? "Produto", quantity: i.quantity, price: Number(i.unit_price) }));
      const returnedTotal = round2(returned.reduce((s, i) => s + i.price * i.quantity, 0));
      const meta = metaByReturn.get(ret.id);
      const exchangeOrder = meta?.exchange_order_id ? exchangeById.get(Number(meta.exchange_order_id)) : undefined;

      let exchange: null | {
        order_id: number;
        items: Array<{ name: string; quantity: number; price: number }>;
        discount: number; difference: number; paid: number; payment_method: string | null;
      } = null;
      if (exchangeOrder) {
        const items = exchangeOrder.items.map((i) => ({ name: itemName(i), quantity: i.quantity, price: Number(i.unit_price) }));
        const discount = Number(meta?.extra_discount) || 0;
        const newNet = Math.max(0, round2(items.reduce((s, i) => s + i.price * i.quantity, 0) - discount));
        exchange = {
          order_id: exchangeOrder.id,
          items,
          discount,
          difference: round2(newNet - returnedTotal),
          paid: Number(meta?.paid) || 0,
          payment_method: exchangeOrder.payment_method,
        };
      }
      return {
        id: ret.id,
        order_id: ret.order_id,
        created_at: ret.created_at,
        created_by: ret.created_by,
        reason: cleanReason(ret.reason),
        customer_name: ret.order.customer_name,
        customer_phone: ret.order.customer_phone,
        kind: exchange ? "exchange" : "return",
        returned,
        returned_total: returnedTotal,
        credit: ret.credit ? { id: ret.credit.id, amount: Number(ret.credit.amount) } : null,
        credit_amount: Number(ret.credit_amount),
        exchange,
      };
    });

    res.json({ from: from.toISOString(), to: to.toISOString(), truncated: returns.length >= 1000, rows });
  } catch (err) {
    console.error("listReturnsHistory error:", err);
    res.status(500).json({ error: "Não foi possível carregar o histórico." });
  }
}
