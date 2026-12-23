import type { Request, Response } from "express";

import { prisma } from "../config/prisma";
import type { AuthenticatedRequest } from "../types/auth";
import { localDateString } from "../utils/date";
import { issuerClause } from "../utils/issuers";
import { cancelarNfce } from "../services/nfce/cancelar";
import { cancelarNfe } from "../services/nfe/emitir";
import { emitToTenant } from "../services/realtime.service";
import { recalculateCashSessionSummary } from "./cash-sessions.controller";
import { adjustStoreCheckoutStock } from "../services/store-checkout-stock";
import { finalizeSaleOrder, SaleError } from "./sales.controller";
import { restoreFractionStock } from "../utils/fraction-stock";
import { cpfCnpjError } from "../../shared/cpfCnpj";
import { returnProductStock } from "../utils/stock-adjust";
import { paidFactor, paidUnitPrice } from "../../shared/returnPricing";

function getTenantId(req: Request) {
  return (req as AuthenticatedRequest).user.tenantId;
}

function getActor(req: Request): string {
  const u = (req as AuthenticatedRequest).user;
  return (u as any).name ?? (u as any).email ?? "Sistema";
}

// ── helpers ──────────────────────────────────────────────────────────────────

async function logAction(
  tenantId: number,
  orderId: number,
  action: string,
  actor?: string,
  note?: string,
  meta?: object,
) {
  await (prisma as any).orderAction.create({
    data: {
      tenant_id: tenantId,
      order_id: orderId,
      action,
      actor: actor ?? null,
      note: note ?? null,
      meta: meta ?? null,
    },
  });
}

// Reverts stock for all items of a completed order (cancel or delete).
// Also handles SKU/variation stock for items that carried selectedOptions in meta.
async function revertStock(
  items: {
    product_id: number | null;
    quantity: number;
    selected_options?: any;
    fraction?: any;
  }[],
  tenantId?: number,
) {
  for (const item of items) {
    // Item avulso (sem produto no catálogo) nunca debitou estoque — nada a reverter.
    if (!item.product_id) continue;
    // Venda de fração (meia barra): devolve a fração à sobra / ao estoque inteiro.
    if (item.fraction && Number(item.fraction) > 0 && tenantId) {
      await restoreFractionStock(item.product_id, tenantId, Number(item.fraction) * item.quantity);
      continue;
    }
    await prisma.product.update({
      where: { id: item.product_id },
      data: { stock_quantity: { increment: item.quantity } },
    });

    // Revert SKU-level stock if the item had specific variation options stored in meta
    const opts = item.selected_options as
      Record<string, string> | null | undefined;
    if (opts && Object.keys(opts).length > 0) {
      const product = await prisma.product.findUnique({
        where: { id: item.product_id },
        select: { skus: true, variations: true },
      });
      if (product?.skus) {
        type SkuEntry = { combo: Record<string, string>; stock: number };
        const skus = product.skus as SkuEntry[];
        const updated = skus.map((sku) => {
          const matches = Object.entries(opts).every(
            ([k, v]) => sku.combo[k] === v,
          );
          return matches ? { ...sku, stock: sku.stock + item.quantity } : sku;
        });
        await prisma.product.update({
          where: { id: item.product_id },
          data: { skus: updated },
        });
      } else if (product?.variations) {
        type LegacyVariation = {
          name: string;
          options: { value: string; stock: number }[];
        };
        const variations = product.variations as LegacyVariation[];
        const updated = variations.map((v) => ({
          ...v,
          options: v.options.map((o) => {
            const matches = opts[v.name] === o.value;
            return matches ? { ...o, stock: o.stock + item.quantity } : o;
          }),
        }));
        await prisma.product.update({
          where: { id: item.product_id },
          data: { variations: updated },
        });
      }
    }
  }
}

// ── Controllers ───────────────────────────────────────────────────────────────

export async function listOrders(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const limit = req.query.limit ? Number(req.query.limit) : undefined;
    const orders = await prisma.order.findMany({
      // pedido interno da NF-e avulsa não é venda; respeita o CNPJ escolhido no topo (Todos / um CNPJ)
      where: { tenant_id: tenantId, status: { not: "nfe_avulsa" }, AND: (await issuerClause(req, tenantId)) as any },
      orderBy: { created_at: "desc" },
      take: limit,
      include: {
        items: {
          include: { product: { select: { name: true, image_url: true, barcode: true, sku: true } } },
        },
        services: true,
        nfce_invoice: { select: { status: true, access_key: true, environment: true, rejection_code: true, rejection_reason: true } },
        nfe_invoice: { select: { status: true, access_key: true, environment: true } },
      },
    });

    // Para pedidos sem documento avulso digitado na venda, completa com o CPF/CNPJ do
    // cliente cadastrado vinculado — usado para decidir se o pedido é elegível a NFC-e.
    const customerIds = [
      ...new Set(
        orders
          .filter((o) => o.customer_id && !o.customer_document)
          .map((o) => o.customer_id as number),
      ),
    ];
    const customers = customerIds.length
      ? await prisma.customer.findMany({
          where: { id: { in: customerIds }, tenant_id: tenantId },
          select: { id: true, document: true },
        })
      : [];
    const docByCustomerId = new Map(customers.map((c) => [c.id, c.document]));

    res.json(
      orders.map((order) => ({
        ...order,
        customer_document:
          order.customer_document ??
          (order.customer_id
            ? (docByCustomerId.get(order.customer_id) ?? null)
            : null),
        items: order.items.map((item) => ({
          id: item.id,
          product_name: item.product?.name ?? item.name,
          image_url: item.product?.image_url ?? null,
          quantity: item.quantity,
          unit_price: item.unit_price,
        })),
        services: order.services.map((svc) => ({
          id: svc.id,
          service_id: svc.service_id,
          name: svc.name,
          unit_price: svc.unit_price,
          quantity: svc.quantity,
          dimensions_label: svc.dimensions_label,
          piece_spec: svc.piece_spec,
        })),
      })),
    );
  } catch {
    res.status(500).json({ error: "Failed to fetch orders" });
  }
}

// Busca vendas já concluídas por número do pedido, nome do cliente ou nome de
// produto vendido — usado pelo PDV (interno e standalone) para o operador
// localizar e reimprimir o cupom de uma venda antiga sem precisar abrir a
// tela de Pedidos do dashboard admin (o PDV standalone nem tem acesso a ela).
export async function searchOrders(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const q = String(req.query.q ?? "").trim();
    if (!q) {
      res.json([]);
      return;
    }

    const asNumber = Number(q.replace(/\D/g, ""));
    const orders = await prisma.order.findMany({
      where: {
        tenant_id: tenantId,
        status: "completed",
        OR: [
          ...(q.replace(/\D/g, "") && !Number.isNaN(asNumber)
            ? [{ id: asNumber }]
            : []),
          { customer_name: { contains: q } },
          { order_label: { contains: q } },
          { items: { some: { name: { contains: q } } } },
          { items: { some: { product: { name: { contains: q } } } } },
        ],
      },
      orderBy: { created_at: "desc" },
      take: 30,
      include: {
        items: { include: { product: { select: { name: true } } } },
      },
    });

    res.json(
      orders.map((order) => ({
        id: order.id,
        created_at: order.created_at,
        customer_name: order.customer_name,
        total_amount: order.total_amount,
        payment_method: order.payment_method,
        items: order.items.map((item) => ({
          product_name: item.product?.name ?? item.name,
          quantity: item.quantity,
        })),
      })),
    );
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Falha ao buscar vendas" });
  }
}

export async function getOrderById(req: Request, res: Response) {
  try {
    const order = await prisma.order.findFirst({
      where: { id: Number(req.params.id), tenant_id: getTenantId(req) },
      include: {
        items: {
          include: { product: { select: { name: true, image_url: true, barcode: true, sku: true } } },
        },
        services: true,
      },
    });

    if (!order) {
      res.status(404).json({ error: "Order not found" });
      return;
    }

    res.json({
      ...order,
      items: order.items.map((item) => ({
        ...item,
        product_name: item.product?.name ?? item.name,
        image_url: item.product?.image_url ?? null,
        barcode: item.product?.barcode ?? null,
        sku: item.product?.sku ?? null,
      })),
      services: order.services.map((svc) => ({
        id: svc.id,
        service_id: svc.service_id,
        name: svc.name,
        unit_price: svc.unit_price,
        quantity: svc.quantity,
        dimensions_label: svc.dimensions_label,
        piece_spec: svc.piece_spec,
      })),
    });
  } catch {
    res.status(500).json({ error: "Failed to fetch order details" });
  }
}

export async function getOrderActions(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const orderId = Number(req.params.id);

    const order = await prisma.order.findFirst({
      where: { id: orderId, tenant_id: tenantId },
      select: { id: true },
    });
    if (!order) {
      res.status(404).json({ error: "Pedido não encontrado" });
      return;
    }

    const actions = await (prisma as any).orderAction.findMany({
      where: { order_id: orderId, tenant_id: tenantId },
      orderBy: { created_at: "desc" },
    });

    res.json(actions);
  } catch {
    res.status(500).json({ error: "Falha ao buscar histórico" });
  }
}

export async function updateOrderStatus(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const orderId = Number(req.params.id);
    const newStatus: string = req.body.status;
    const requestedPaymentMethod =
      typeof req.body.payment_method === "string"
        ? req.body.payment_method.trim()
        : "";

    const order = await prisma.order.findFirst({
      where: { id: orderId, tenant_id: tenantId },
    });
    if (!order) {
      res.status(404).json({ error: "Order not found" });
      return;
    }

    const allowedPaymentMethods = new Set([
      "pix",
      "money",
      "debit",
      "credit",
      "cash_on_delivery",
      "card_on_delivery",
      "to_confirm",
    ]);
    const paymentMethod = allowedPaymentMethods.has(requestedPaymentMethod)
      ? requestedPaymentMethod
      : null;
    await prisma.order.update({
      where: { id: orderId },
      data: {
        status: newStatus,
        ...(paymentMethod ? { payment_method: paymentMethod } : {}),
      },
    });

    // Log the status change
    await logAction(
      tenantId,
      orderId,
      "status_change",
      getActor(req),
      `Status alterado: ${order.status} → ${newStatus}`,
    );

    // When a pending order is manually marked as completed, create the finance entry
    if (newStatus === "completed" && order.status !== "completed") {
      const total = Number(order.total_amount);
      const fee = Number(order.fee_amount ?? 0);
      const discount = Number(order.discount_amount ?? 0);
      const gross = Number(order.gross_amount ?? total);
      const net = Math.round((total - fee) * 100) / 100;

      const pm = paymentMethod ?? order.payment_method ?? "money";
      const methodLabel: Record<string, string> = {
        money: "Dinheiro",
        pix: "PIX",
        debit: "Débito",
        credit: "Crédito",
        cash_on_delivery: "Dinheiro na entrega",
        card_on_delivery: "Cartão na entrega",
        to_confirm: "A combinar",
      };
      // Pedido do cardápio digital: o lançamento diz de onde veio (Entrega / Retirada).
      const menuMode = order.sales_channel === "menu" ? String((order.storefront_details as any)?.mode || "") : "";
      const origin = menuMode === "delivery" ? "Cardápio · Entrega" : menuMode === "pickup" ? "Cardápio · Retirada" : order.sales_channel === "menu" ? "Cardápio" : "PDV";
      const methodSummary = pm
        .split("|")
        .map((seg) => {
          const method = seg.split(":")[0].split("-")[0];
          return methodLabel[method] ?? method;
        })
        .join(" + ");
      const discountNote =
        discount > 0 ? ` (desc. R$ ${discount.toFixed(2)})` : "";

      await prisma.finance.create({
        data: {
          tenant_id: tenantId,
          type: "income",
          description: `Venda ${origin} #${orderId} — ${methodSummary}${discountNote}`,
          amount: net,
          gross_amount: gross,
          fee_amount: fee > 0 ? fee : null,
          discount_amount: discount > 0 ? discount : null,
          payment_method: pm,
          date: localDateString(),
        },
      });

      await logAction(
        tenantId,
        orderId,
        "finance_created",
        getActor(req),
        `Entrada financeira criada: R$ ${net.toFixed(2)}`,
      );
      emitToTenant(tenantId, "finance:changed", { orderId });
    }

    emitToTenant(tenantId, "order:updated", { orderId, status: newStatus });
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: "Failed to update order status" });
  }
}

/** Edição comercial de uma solicitação da vitrine antes da confirmação/faturamento. */
export async function updatePendingStorefrontOrder(
  req: Request,
  res: Response,
) {
  try {
    const tenantId = getTenantId(req);
    const orderId = Number(req.params.id);
    const order = await prisma.order.findFirst({
      where: { id: orderId, tenant_id: tenantId, sales_channel: "storefront" },
      include: { items: true },
    });
    if (!order) {
      res.status(404).json({ error: "Pedido online não encontrado." });
      return;
    }
    if (order.status !== "pending") {
      res.status(409).json({
        error: "Somente pedidos aguardando confirmação podem ser editados.",
      });
      return;
    }

    const rawItems = Array.isArray(req.body.items) ? req.body.items : [];
    if (!rawItems.length) {
      res.status(400).json({ error: "Inclua ao menos um item no pedido." });
      return;
    }
    const productIds = rawItems
      .map((item: any) => Number(item.product_id))
      .filter((id: number) => Number.isInteger(id) && id > 0);
    const products = productIds.length
      ? await prisma.product.findMany({
          where: { tenant_id: tenantId, id: { in: productIds } },
          select: { id: true, name: true },
        })
      : [];
    const productById = new Map(
      products.map((product) => [product.id, product]),
    );
    const isReservedCheckout = (order.storefront_details as any)?.version === 2;
    const seenOriginals = new Set<number>();
    const items = rawItems.map((item: any, index:number) => {
      const productId = Number(item.product_id);
      const product = productById.get(productId);
      const quantity = Math.max(
        1,
        Math.min(9999, Math.floor(Number(item.quantity) || 0)),
      );
      const unitPrice = Math.max(
        0,
        Math.min(999999.99, Number(item.unit_price) || 0),
      );
      if (!product || !Number.isFinite(unitPrice))
        throw new Error("Há um produto inválido no pedido.");
      const original = isReservedCheckout ? order.items.find(previous=>previous.id === Number(item.order_item_id)) || (!item.order_item_id && order.items[index]?.product_id === product.id ? order.items[index] : undefined) : undefined;
      if(isReservedCheckout && (!original || original.product_id !== product.id || seenOriginals.has(original.id)))throw new Error("Confira os itens e suas opções antes de salvar.");
      if(original)seenOriginals.add(original.id);
      return {
        product_id: product.id,
        name: product.name,
        quantity,
        unit_price: unitPrice,
        ...(original ? {selected_options:original.selected_options || undefined,dimensions_label:original.dimensions_label} : {}),
      };
    });
    const shippingAmount = Math.max(
      0,
      Math.min(999999.99, Number(req.body.shipping_amount) || 0),
    );
    const grossAmount = items.reduce(
      (sum, item) => sum + item.quantity * item.unit_price,
      0,
    );
    const totalAmount = Math.round((grossAmount + shippingAmount) * 100) / 100;
    const fields = {
      customer_name: String(req.body.customer_name || "").trim() || null,
      customer_phone:
        String(req.body.customer_phone || "")
          .replace(/\D/g, "")
          .slice(0, 15) || null,
      customer_address: String(req.body.customer_address || "").trim() || null,
      customer_document:
        String(req.body.customer_document || "")
          .replace(/\D/g, "")
          .slice(0, 14) || null,
      delivery_method: ["pickup", "delivery", "to_confirm"].includes(
        req.body.delivery_method,
      )
        ? req.body.delivery_method
        : "to_confirm",
      payment_method: [
        "pix",
        "money",
        "debit",
        "credit",
        "cash_on_delivery",
        "card_on_delivery",
        "to_confirm",
      ].includes(req.body.payment_method)
        ? req.body.payment_method
        : "to_confirm",
    };
    await prisma.$transaction(async (tx) => {
      if(isReservedCheckout) {
        const current=await tx.order.findFirst({where:{id:orderId,tenant_id:tenantId,status:"pending",updated_at:order.updated_at}});
        if(!current)throw new Error("Este pedido foi alterado. Atualize a lista antes de editar novamente.");
        if((order.storefront_details as any)?.stock_tracked !== false)await adjustStoreCheckoutStock(tx,tenantId,orderId,order.items,items);
      }
      await tx.orderItem.deleteMany({ where: { order_id: orderId } });
      await tx.orderItem.createMany({
        data: items.map((item) => ({ order_id: orderId, ...item })),
      });
      await tx.order.update({
        where: { id: orderId },
        data: {
          ...fields,
          gross_amount: grossAmount,
          total_amount: totalAmount,
          shipping_amount: shippingAmount,
        },
      });
    },{isolationLevel:"Serializable"});
    await logAction(
      tenantId,
      orderId,
      "storefront_request_edited",
      getActor(req),
      "Solicitação online editada antes da confirmação.",
      { old_total: Number(order.total_amount), new_total: totalAmount },
    );
    emitToTenant(tenantId, "order:updated", { orderId, status: "pending" });
    res.json({ success: true, total_amount: totalAmount });
  } catch (error) {
    res.status(400).json({
      error:
        error instanceof Error
          ? error.message
          : "Não foi possível editar o pedido.",
    });
  }
}

// Permite informar/corrigir o CPF/CNPJ do pedido depois da venda — necessário
// pra emitir NFC-e/NFS-e de um pedido de balcão feito sem documento (comum
// no PDV) sem precisar refazer a venda. Endpoint dedicado (em vez de um PUT
// genérico de pedido) pra não abrir superfície de edição em campos sensíveis
// como valor/itens/pagamento depois que a venda já foi efetivada.
export async function updateOrderDocument(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const orderId = Number(req.params.id);
    const { customer_document } = req.body as {
      customer_document?: string | null;
    };

    const order = await prisma.order.findFirst({
      where: { id: orderId, tenant_id: tenantId },
    });
    if (!order) {
      res.status(404).json({ error: "Pedido não encontrado" });
      return;
    }

    const digits = (customer_document ?? "").replace(/\D/g, "");
    // Confere também os dígitos verificadores: antes só o tamanho era checado, e um CPF com um número
    // trocado era aceito aqui e só estourava na emissão da nota.
    const docError = digits ? cpfCnpjError(digits) : null;
    if (docError) {
      res.status(422).json({ error: docError });
      return;
    }

    await prisma.order.update({
      where: { id: orderId },
      data: { customer_document: digits || null },
    });

    emitToTenant(tenantId, "order:updated", { orderId });
    res.json({ success: true, customer_document: digits || null });
  } catch {
    res.status(500).json({ error: "Falha ao atualizar CPF/CNPJ do pedido" });
  }
}

export async function cancelOrder(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const orderId = Number(req.params.id);
    const { cancel_reason, cancelled_by } = req.body as {
      cancel_reason?: string;
      cancelled_by?: string;
    };

    const order = await prisma.order.findFirst({
      where: { id: orderId, tenant_id: tenantId },
      include: { items: { include: { product: { select: { name: true } } } } },
    });

    if (!order) {
      res.status(404).json({ error: "Pedido não encontrado" });
      return;
    }
    if (order.status === "cancelled") {
      res.status(400).json({ error: "Pedido já cancelado" });
      return;
    }

    // Mark as cancelled
    await prisma.order.update({
      where: { id: orderId },
      data: {
        status: "cancelled",
        cancelled_by: cancelled_by || "Sistema",
        cancel_reason: cancel_reason || null,
        cancelled_at: new Date(),
      },
    });

    // Revert stock (total + SKU/variation level)
    const itemsWithOptions = order.items.map((item) => ({
      product_id: item.product_id,
      quantity: item.quantity,
      selected_options: (item as any).selected_options ?? null,
      fraction: (item as any).fraction ?? null,
    }));
    if ((order.storefront_details as any)?.stock_tracked !== false) await revertStock(itemsWithOptions, tenantId);

    // Build stock revert summary for the log
    const stockNote = order.items
      .map((i) => `#${i.product_id} +${i.quantity}`)
      .join(", ");

    // Remove the original finance entry linked to this order (instead of creating a counter-entry)
    // This cleanly removes the sale from cash flow and the overview, as if it never happened.
    const deleted = await (prisma.finance as any).deleteMany({
      where: { tenant_id: tenantId, order_id: orderId },
    });

    // Fallback: if no order_id link found, try matching by description (legacy entries)
    if (deleted.count === 0) {
      await prisma.finance.deleteMany({
        where: {
          tenant_id: tenantId,
          description: { contains: `#${orderId}` },
          type: "income",
        },
      });
    }

    // Se este pedido pertencia a uma sessão de caixa (aberta ou já fechada), recalcula
    // o resumo dela agora — sem isso, cancelar uma venda em dinheiro de uma sessão já
    // fechada não tira o valor do "esperado", deixando a diferença do fechamento
    // desatualizada/errada para sempre (bug real visto em produção).
    if (order.cash_session_id) {
      await recalculateCashSessionSummary(tenantId, order.cash_session_id);
    }

    // Log the cancellation action
    await logAction(
      tenantId,
      orderId,
      "cancelled",
      cancelled_by || getActor(req),
      cancel_reason || undefined,
      { stock_reverted: stockNote, finance_entries_removed: deleted.count },
    );

    // Se houver NFC-e autorizada para este pedido, tenta cancelar o evento fiscal.
    // Não bloqueia o cancelamento do pedido em si — estoque/financeiro já revertidos acima
    // independentemente do resultado fiscal, que fica registrado no NfceInvoice.
    let nfceCancel: { attempted: boolean; success?: boolean; error?: string } =
      { attempted: false };
    const invoice = await prisma.nfceInvoice.findUnique({
      where: { order_id: orderId },
    });
    if (invoice && invoice.status === "authorized") {
      nfceCancel.attempted = true;
      const result = await cancelarNfce(
        orderId,
        cancel_reason || "Cancelamento do pedido pelo operador",
      );
      nfceCancel.success = result.success;
      if (!result.success) nfceCancel.error = result.error;
      emitToTenant(tenantId, "nfce:changed", { orderId });
    }

    // NF-e autorizada do pedido: tenta cancelar o evento fiscal (mesma regra da NFC-e; o prazo da NF-e é de 24 h).
    let nfeCancel: { attempted: boolean; success?: boolean; error?: string } = { attempted: false };
    const nfeInvoice = await prisma.nfeInvoice.findUnique({ where: { order_id: orderId } });
    if (nfeInvoice && nfeInvoice.status === "authorized") {
      nfeCancel.attempted = true;
      const r = await cancelarNfe(orderId, cancel_reason || "Cancelamento do pedido pelo operador");
      nfeCancel.success = r.success;
      if (!r.success) nfeCancel.error = r.error;
      emitToTenant(tenantId, "nfe:changed", { orderId });
    }

    emitToTenant(tenantId, "order:cancelled", { orderId });
    emitToTenant(tenantId, "stock:changed", { orderId });
    emitToTenant(tenantId, "finance:changed", { orderId });

    // Dados para o comprovante de cancelamento (impressão/WhatsApp) — o pedido já foi carregado acima.
    res.json({
      success: true,
      nfce: nfceCancel,
      nfe: nfeCancel,
      receipt: {
        order_id: orderId,
        created_at: order.created_at,
        cancelled_at: new Date().toISOString(),
        cancelled_by: cancelled_by || "Sistema",
        cancel_reason: cancel_reason || null,
        customer_name: order.customer_name,
        customer_phone: order.customer_phone,
        payment_method: order.payment_method,
        total_amount: Number(order.total_amount),
        items: order.items.map((i) => ({ product_name: i.product?.name ?? i.name, quantity: i.quantity, unit_price: Number(i.unit_price) })),
      },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Falha ao cancelar pedido" });
  }
}

interface OrderReturnLineInput {
  order_item_id: number;
  quantity: number;
  restock: boolean;
}

// Devolução/troca de item(ns) de um pedido — granularidade por item e quantidade
// parcial (diferente de cancelOrder, que só reverte o pedido inteiro). Uma
// operação = um OrderReturn com N OrderReturnItem, um único crédito resultante,
// um único lançamento de estorno no financeiro (não apaga a venda original,
// diferente de cancelOrder — mesmo padrão auditável de reverseDebtPayment em
// customers.controller.ts).
/**
 * Quanto do preço de tabela o cliente pagou nesta venda. O desconto é do pedido todo (discount_amount): a fração paga vale
 * para cada item devolvido. A base é o valor bruto GRAVADO na venda (gross_amount = itens sem desconto nem acréscimo), o mesmo que o PDV usou
 * para calcular o desconto — assim também funciona com item por medida e com pedido editado, onde somar os itens não fecha.
 * Numa venda de TROCA, parte do "desconto" é o valor da devolução anterior que abateu os produtos novos (não é desconto de
 * verdade), então esse abatimento sai da conta — só o desconto dado na troca conta.
 */
type ReturnPricingOrder = {
  id: number;
  total_amount: unknown;
  gross_amount?: unknown;
  discount_amount: unknown;
  surcharge_amount?: unknown;
  passed_fee_amount?: unknown;
};
async function loadReturnPricing(tenantId: number, order: ReturnPricingOrder) {
  const discountTotal = Number(order.discount_amount ?? 0);
  const passedFee = Number(order.passed_fee_amount ?? 0);
  const surcharge = Number(order.surcharge_amount ?? 0);
  const storedGross = Number(order.gross_amount ?? 0);
  // gross_amount inclui a taxa repassada ao cliente (vem dentro do total); a base dos itens é sem ela
  const gross = (storedGross > 0 ? storedGross : Number(order.total_amount ?? 0) + discountTotal - surcharge) - passedFee;
  let exchangeOffset = 0;
  if (discountTotal > 0) {
    try {
      const action = await prisma.orderAction.findFirst({
        where: { tenant_id: tenantId, action: "exchanged", meta: { path: "$.exchange_order_id", equals: order.id } },
        select: { meta: true },
      });
      exchangeOffset = Number((action?.meta as { offset?: unknown } | null)?.offset) || 0;
    } catch {
      // filtro JSON indisponível: segue sem separar o abatimento da troca
    }
  }
  const discount = Math.max(0, Math.round((discountTotal - exchangeOffset) * 100) / 100);
  return { gross: Math.round(Math.max(0, gross) * 100) / 100, discount, factor: paidFactor(gross, discount) };
}

// GET /api/orders/:id/return-pricing — a tela de devolução mostra o valor PAGO de cada item (com o desconto da venda).
export async function getOrderReturnPricing(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const order = await prisma.order.findFirst({
      where: { id: Number(req.params.id), tenant_id: tenantId },
      select: { id: true, total_amount: true, gross_amount: true, discount_amount: true, surcharge_amount: true, passed_fee_amount: true },
    });
    if (!order) {
      res.status(404).json({ error: "Pedido não encontrado" });
      return;
    }
    res.json(await loadReturnPricing(tenantId, order));
  } catch {
    res.status(500).json({ error: "Falha ao calcular o valor da devolução" });
  }
}

export async function createOrderReturn(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const orderId = Number(req.params.id);
    const { items, reason, refund_mode, exchange } = req.body as {
      items: OrderReturnLineInput[];
      reason?: string;
      // "cash": o valor é devolvido na hora (sem gerar crédito para o cliente)
      refund_mode?: "credit" | "cash";
      // Troca: produtos novos que o cliente leva. O valor devolvido abate o total deles e o
      // cliente paga só a diferença (payments); se sobrar, a sobra segue refund_mode.
      exchange?: {
        items: { product_id: number; quantity: number }[];
        payments?: { method: string; amount: number; brand?: string; installments?: number }[];
        crediario_installments?: number;
        crediario_first_due_date?: string;
        change_amount?: number;
        // desconto (R$) dado nos produtos novos da troca
        discount?: number;
      };
    };

    if (!Array.isArray(items) || items.length === 0) {
      res.status(422).json({ error: "Informe ao menos um item para devolver" });
      return;
    }

    const order = await prisma.order.findFirst({
      where: { id: orderId, tenant_id: tenantId },
    });
    if (!order) {
      res.status(404).json({ error: "Pedido não encontrado" });
      return;
    }
    if (order.status === "cancelled") {
      res.status(400).json({
        error:
          "Pedido já cancelado — estoque e financeiro já foram revertidos por inteiro",
      });
      return;
    }
    if (order.status !== "completed") {
      res.status(400).json({
        error: "Só é possível devolver itens de um pedido já efetivado",
      });
      return;
    }

    // Quanto o cliente realmente pagou por item (a venda pode ter tido desconto no pedido todo).
    const pricing = await loadReturnPricing(tenantId, order);

    // Troca: valida e precifica os produtos novos e o pagamento da diferença ANTES de
    // registrar a devolução, para não deixá-la pela metade se a venda nova não puder sair.
    const exchangeLines: { id: number; quantity: number; price: number; name: string }[] = [];
    let exchangeTotal = 0;
    let exchangeDiscount = 0;
    let exchangeNet = 0;
    let exchangeCashSessionId: number | null = null;
    let exchangePaymentString = "money";
    if (exchange && Array.isArray(exchange.items) && exchange.items.length > 0) {
      const wanted = exchange.items;
      if (wanted.some((l) => !Number.isInteger(l.quantity) || l.quantity <= 0 || !Number.isInteger(l.product_id))) {
        res.status(422).json({ error: "Produtos da troca com quantidade inválida" });
        return;
      }
      const products = await prisma.product.findMany({
        where: { id: { in: wanted.map((l) => l.product_id) }, tenant_id: tenantId },
        select: { id: true, name: true, price: true, sale_unit: true, stock_quantity: true, track_stock: true },
      });
      const productById = new Map(products.map((p) => [p.id, p]));
      const tenantCfg = await prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { require_cash_session: true, sell_without_stock_control: true },
      });
      for (const l of wanted) {
        const prod = productById.get(l.product_id);
        if (!prod) {
          res.status(422).json({ error: "Produto da troca não encontrado" });
          return;
        }
        if (prod.sale_unit && prod.sale_unit !== "unidade") {
          res.status(422).json({ error: `"${prod.name}" é vendido por medida — lance essa venda no PDV` });
          return;
        }
        if (!tenantCfg?.sell_without_stock_control && prod.track_stock !== false && l.quantity > prod.stock_quantity) {
          res.status(409).json({ error: `Estoque insuficiente para "${prod.name}" (disponível: ${prod.stock_quantity})` });
          return;
        }
        exchangeLines.push({ id: prod.id, quantity: l.quantity, price: Number(prod.price), name: prod.name });
      }
      exchangeTotal = Math.round(exchangeLines.reduce((sum, l) => sum + l.price * l.quantity, 0) * 100) / 100;
      const wantedDiscount = Math.round((Number(exchange.discount) || 0) * 100) / 100;
      if (wantedDiscount < 0 || wantedDiscount > exchangeTotal + 0.009) {
        res.status(422).json({ error: `Desconto da troca inválido: precisa ficar entre R$ 0,00 e R$ ${exchangeTotal.toFixed(2)}` });
        return;
      }
      exchangeDiscount = Math.min(wantedDiscount, exchangeTotal);
      exchangeNet = Math.round((exchangeTotal - exchangeDiscount) * 100) / 100;

      const openSession = await prisma.cashSession.findFirst({
        where: { tenant_id: tenantId, status: "open" },
        orderBy: { id: "desc" },
        select: { id: true },
      });
      exchangeCashSessionId = openSession?.id ?? null;
      if (tenantCfg?.require_cash_session && !exchangeCashSessionId) {
        res.status(409).json({ error: "Abra o caixa antes de registrar uma troca." });
        return;
      }

      // Quanto o cliente precisa pagar: total novo menos o valor devolvido (mesmo cálculo da transação).
      const previewItems = await prisma.orderItem.findMany({
        where: { id: { in: items.map((l) => l.order_item_id) }, order_id: orderId },
        select: { id: true, unit_price: true },
      });
      const returnedPreview = Math.round(
        previewItems.reduce((sum, oi) => sum + paidUnitPrice(Number(oi.unit_price), pricing.factor) * (items.find((l) => l.order_item_id === oi.id)?.quantity ?? 0), 0) * 100,
      ) / 100;
      const expectedToPay = Math.max(0, Math.round((exchangeNet - returnedPreview) * 100) / 100);
      if (expectedToPay > 0.009) {
        const allowed = ["money", "pix", "debit", "credit", "crediario"];
        const pays = (exchange.payments ?? []).filter((pm) => Number(pm.amount) > 0);
        if (pays.length === 0 || pays.some((pm) => !allowed.includes(pm.method))) {
          res.status(422).json({ error: "Informe como o cliente vai pagar a diferença da troca" });
          return;
        }
        const paidSum = Math.round(pays.reduce((sum, pm) => sum + Number(pm.amount), 0) * 100) / 100;
        if (Math.abs(paidSum - expectedToPay) > 0.01) {
          res.status(422).json({ error: `Os pagamentos somam R$ ${paidSum.toFixed(2)}, mas a diferença é R$ ${expectedToPay.toFixed(2)}` });
          return;
        }
        if (pays.some((pm) => pm.method === "crediario") && !order.customer_id) {
          res.status(422).json({ error: "Crediário exige cliente identificado nesta venda" });
          return;
        }
        exchangePaymentString = pays
          .map((pm) => {
            const brand = String(pm.brand || "other").replace(/[^a-z0-9]/gi, "").toLowerCase() || "other";
            const inst = Math.max(1, Math.floor(Number(pm.installments) || 1));
            const token = pm.method === "debit" ? `debit-${brand}` : pm.method === "credit" ? `credit-${brand}-${inst}` : pm.method;
            return `${token}:${Number(pm.amount).toFixed(2)}`;
          })
          .join("|");
      }
    }

    const actor = getActor(req);

    const result = await prisma.$transaction(async (tx) => {
      // Relê os OrderItem de dentro da transação — evita que duas devoluções
      // concorrentes do mesmo item validem contra o mesmo returned_quantity
      // desatualizado e juntas somem mais do que foi vendido.
      const orderItemIds = items.map((l) => l.order_item_id);
      const orderItems = await tx.orderItem.findMany({
        where: { id: { in: orderItemIds }, order_id: orderId },
      });
      const orderItemById = new Map(orderItems.map((oi) => [oi.id, oi]));

      for (const line of items) {
        const oi = orderItemById.get(line.order_item_id);
        if (!oi) throw new Error(`ITEM_NOT_FOUND:${line.order_item_id}`);
        const available = oi.quantity - oi.returned_quantity;
        if (
          !Number.isInteger(line.quantity) ||
          line.quantity <= 0 ||
          line.quantity > available
        ) {
          throw new Error(`INVALID_QUANTITY:${line.order_item_id}`);
        }
      }

      const orderReturn = await tx.orderReturn.create({
        data: {
          tenant_id: tenantId,
          order_id: orderId,
          reason: reason || null,
          created_by: actor,
        },
      });

      let creditAmount = 0;
      for (const line of items) {
        const oi = orderItemById.get(line.order_item_id)!;
        // valor PAGO (já com o desconto da venda), não o preço de tabela
        const unitPrice = paidUnitPrice(Number(oi.unit_price), pricing.factor);

        await tx.orderReturnItem.create({
          data: {
            order_return_id: orderReturn.id,
            order_item_id: oi.id,
            quantity: line.quantity,
            unit_price: unitPrice,
            restock: line.restock,
          },
        });

        await tx.orderItem.update({
          where: { id: oi.id },
          data: { returned_quantity: { increment: line.quantity } },
        });

        // Item avulso (product_id null) nunca debitou estoque — nunca reverte,
        // mesma regra de revertStock (linha 38). Descarte (restock false) também
        // não reverte: produto com defeito não deve voltar a ser vendável.
        if (line.restock && oi.product_id && oi.fraction && Number(oi.fraction) > 0) {
          await restoreFractionStock(oi.product_id, tenantId, Number(oi.fraction) * line.quantity, tx);
          await tx.stockMovement.create({
            data: {
              tenant_id: tenantId,
              product_id: oi.product_id,
              quantity: 0,
              measured_quantity: Number(oi.fraction) * line.quantity,
              type: "order_return",
              reason: `Devolução do pedido #${orderId} (fração)`,
            },
          });
        } else if (line.restock && oi.product_id) {
          if (oi.measured_quantity !== null) {
            await tx.product.update({
              where: { id: oi.product_id },
              data: { measure_stock_quantity: { increment: oi.measured_quantity } },
            });
          } else {
            // devolve o total e também a cor/tamanho vendidos (SKU), senão a cor segue zerada no catálogo
            await returnProductStock(oi.product_id, line.quantity, oi.selected_options as Record<string, string> | null, tx);
          }
          await tx.stockMovement.create({
            data: {
              tenant_id: tenantId,
              product_id: oi.product_id,
              quantity: oi.measured_quantity !== null ? 0 : line.quantity,
              measured_quantity: oi.measured_quantity,
              type: "order_return",
              reason: reason || `Devolução — Pedido #${orderId}`,
            },
          });
        }

        // Restock só controla se o item físico volta ao estoque vendável — o
        // valor sempre é reembolsado/vira crédito pra todo item devolvido,
        // independente da condição em que voltou.
        creditAmount += unitPrice * line.quantity;
      }
      creditAmount = Math.round(creditAmount * 100) / 100;

      // Troca: o valor devolvido que cobre os produtos novos não sai do caixa nem vira
      // crédito — é abatido da venda nova. Só a sobra (se houver) é estorno/crédito.
      const offset = exchangeLines.length > 0 ? Math.min(exchangeNet, creditAmount) : 0;
      const remainder = Math.round((creditAmount - offset) * 100) / 100;

      const finance =
        remainder > 0 || exchangeLines.length === 0
          ? await tx.finance.create({
              data: {
                tenant_id: tenantId,
                type: "expense",
                description: `Devolução — Pedido #${orderId}`,
                amount: remainder,
                source: "order_return",
                order_id: orderId,
                date: localDateString(),
              },
            })
          : null;

      let credit: { id: number; amount: number } | null = null;
      if (order.customer_id && remainder > 0 && refund_mode !== "cash") {
        const created = await tx.customerCredit.create({
          data: {
            tenant_id: tenantId,
            customer_id: order.customer_id,
            amount: remainder,
            balance: remainder,
            source: "order_return",
            order_return_id: orderReturn.id,
          },
        });
        credit = { id: created.id, amount: remainder };
      }

      await tx.orderReturn.update({
        where: { id: orderReturn.id },
        data: { credit_amount: creditAmount },
      });

      await tx.orderAction.create({
        data: {
          tenant_id: tenantId,
          order_id: orderId,
          action: "returned",
          actor,
          note: reason || null,
          meta: {
            order_return_id: orderReturn.id,
            credit_amount: creditAmount,
            discount_factor: pricing.factor,
            finance_id: finance?.id ?? null,
            credit_id: credit?.id ?? null,
            refund_mode: refund_mode === "cash" ? "cash" : "credit",
          },
        },
      });

      return { orderReturnId: orderReturn.id, creditAmount, credit, offset, remainder };
    });

    emitToTenant(tenantId, "order:returned", { orderId });
    emitToTenant(tenantId, "stock:changed", { orderId });
    emitToTenant(tenantId, "finance:changed", { orderId });
    if (result.credit)
      emitToTenant(tenantId, "customer-credit:changed", {
        customerId: order.customer_id,
      });

    // Troca: lança a venda dos produtos novos, com o valor devolvido como desconto e o
    // cliente pagando só a diferença nas formas informadas.
    let exchangeOrderId: number | null = null;
    let toPay = 0;
    if (exchangeLines.length > 0) {
      toPay = Math.round((exchangeNet - result.offset) * 100) / 100;
      try {
        const sale = await finalizeSaleOrder({
          tenantId,
          items: exchangeLines.map((l) => ({ id: l.id, quantity: l.quantity, price: l.price })),
          customerId: order.customer_id ?? undefined,
          customerName: order.customer_name || undefined,
          totalAmount: toPay,
          // desconto da venda nova = valor devolvido que abate + o desconto dado na troca (bruto = preço de tabela dos produtos novos)
          discount: Math.round((result.offset + exchangeDiscount) * 100) / 100,
          paymentMethod: toPay > 0.009 ? exchangePaymentString : "money",
          sellerId: order.seller_id ?? undefined,
          decrementStock: true,
          cashSessionId: exchangeCashSessionId,
          crediarioInstallments: exchange?.crediario_installments,
          crediarioFirstDueDate: exchange?.crediario_first_due_date,
          changeAmount: Number(exchange?.change_amount) > 0 ? Number(exchange?.change_amount) : undefined,
        });
        exchangeOrderId = sale.orderId;
        await prisma.orderAction.create({
          data: {
            tenant_id: tenantId,
            order_id: orderId,
            action: "exchanged",
            actor,
            note: `Troca — venda #${sale.orderId}`,
            meta: { exchange_order_id: sale.orderId, order_return_id: result.orderReturnId, offset: result.offset, extra_discount: exchangeDiscount, paid: toPay },
          },
        });
        emitToTenant(tenantId, "order:created", { orderId: sale.orderId });
        emitToTenant(tenantId, "stock:changed", { orderId: sale.orderId });
        emitToTenant(tenantId, "finance:changed", { orderId: sale.orderId });
      } catch (saleErr) {
        console.error("[createOrderReturn] venda da troca falhou:", saleErr);
        const detail = saleErr instanceof SaleError ? saleErr.message : "erro inesperado";
        res.status(500).json({
          error: `A devolução foi registrada, mas a venda dos produtos novos falhou (${detail}). Lance os produtos novos como venda no PDV.`,
          return_registered: true,
        });
        return;
      }
    }

    res.json({ success: true, ...result, exchange_order_id: exchangeOrderId, to_pay: toPay, exchange_discount: exchangeDiscount, discount_factor: pricing.factor });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.startsWith("ITEM_NOT_FOUND")) {
      res.status(404).json({ error: "Item do pedido não encontrado" });
      return;
    }
    if (msg.startsWith("INVALID_QUANTITY")) {
      res.status(422).json({
        error: "Quantidade a devolver inválida ou maior que a disponível",
      });
      return;
    }
    console.error(err);
    res.status(500).json({ error: "Falha ao registrar devolução" });
  }
}

export async function listOrderReturns(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const orderId = Number(req.params.id);
    const returns = await prisma.orderReturn.findMany({
      where: { order_id: orderId, tenant_id: tenantId },
      include: { items: true, credit: true },
      orderBy: { created_at: "desc" },
    });
    res.json(returns);
  } catch {
    res.status(500).json({ error: "Falha ao buscar devoluções" });
  }
}

export async function deleteOrder(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const orderId = Number(req.params.id);
    const shouldRevertStock = req.body?.revertStock !== false;
    const shouldRevertFinance = req.body?.revertFinance !== false;

    const order = await prisma.order.findFirst({
      where: { id: orderId, tenant_id: tenantId },
      include: { items: true, nfce_invoice: true, nfe_invoice: true },
    });

    if (!order) {
      res.status(404).json({ error: "Pedido não encontrado" });
      return;
    }

    // Uma NFC-e autorizada é um documento fiscal válido perante a SEFAZ — não dá
    // pra simplesmente apagar o pedido por baixo dela. É preciso cancelar a nota
    // primeiro (via "Cancelar pedido", que já faz esse evento fiscal).
    if (order.nfe_invoice && order.nfe_invoice.status === "authorized") {
      res.status(409).json({ error: "Este pedido tem uma NF-e autorizada. Cancele o pedido (o que também cancela a NF-e) antes de excluí-lo." });
      return;
    }
    if (order.nfce_invoice && order.nfce_invoice.status === "authorized") {
      res.status(409).json({
        error:
          "Este pedido tem uma NFC-e autorizada. Cancele o pedido (o que também cancela a nota fiscal) antes de excluí-lo.",
      });
      return;
    }

    // "completed" (venda no PDV) e "pending" (pedido da loja online, ainda não
    // confirmado) já debitam estoque na criação — precisam devolver ao excluir.
    // "cancelled" já teve o estoque revertido pelo cancelamento, não reverte de novo.
    if (order.status === "completed" || order.status === "pending") {
      if (shouldRevertStock && (order.storefront_details as any)?.stock_tracked !== false) {
        const itemsWithOptions = order.items.map((item) => ({
          product_id: item.product_id,
          quantity: item.quantity,
          selected_options: (item as any).selected_options ?? null,
      fraction: (item as any).fraction ?? null,
        }));
        await revertStock(itemsWithOptions, tenantId);
      }

      if (shouldRevertFinance) {
        const deleted = await (prisma.finance as any).deleteMany({
          where: { tenant_id: tenantId, order_id: orderId },
        });
        if (deleted.count === 0) {
          await prisma.finance.deleteMany({
            where: {
              tenant_id: tenantId,
              description: { contains: `#${orderId}` },
              type: "income",
            },
          });
        }
      }
    }

    // Nota não-autorizada (pending/rejected/error/cancelled) não tem validade fiscal —
    // pode ser removida junto com o pedido, senão a FK trava a exclusão do pedido.
    if (order.nfce_invoice) {
      await prisma.nfceInvoice.delete({ where: { id: order.nfce_invoice.id } });
    }
    if (order.nfe_invoice) {
      await prisma.nfeInvoice.delete({ where: { id: order.nfe_invoice.id } });
    }

    await prisma.orderItem.deleteMany({ where: { order_id: orderId } });
    await prisma.orderService.deleteMany({ where: { order_id: orderId } });
    await prisma.order.delete({ where: { id: orderId } });

    // Se este pedido pertencia a uma sessão de caixa (aberta ou já fechada), recalcula
    // o resumo dela agora que o pedido não existe mais — mesma razão do cancelamento:
    // sem isso, excluir uma venda em dinheiro de uma sessão já fechada não tira o valor
    // do "esperado", deixando a diferença do fechamento errada para sempre.
    if (order.cash_session_id) {
      await recalculateCashSessionSummary(tenantId, order.cash_session_id);
    }

    emitToTenant(tenantId, "order:deleted", { orderId });
    emitToTenant(tenantId, "stock:changed", { orderId });
    emitToTenant(tenantId, "finance:changed", { orderId });

    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Falha ao deletar pedido" });
  }
}

export async function bulkDeleteOrders(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const { ids } = req.body as { ids: number[] };
    const shouldRevertStock = req.body?.revertStock !== false;
    const shouldRevertFinance = req.body?.revertFinance !== false;

    if (!Array.isArray(ids) || ids.length === 0) {
      res.status(400).json({ error: "IDs inválidos" });
      return;
    }

    const orders = await prisma.order.findMany({
      where: { id: { in: ids }, tenant_id: tenantId },
      include: { items: true, nfce_invoice: true, nfe_invoice: true },
    });

    if (orders.length === 0) {
      res.status(404).json({ error: "Nenhum pedido encontrado" });
      return;
    }

    // Pedidos com NFC-e autorizada são documentos fiscais válidos — não entram no
    // hard-delete. Precisam ser cancelados primeiro (o que cancela a nota também).
    const blocked = orders.filter(
      (o) => (o.nfce_invoice && o.nfce_invoice.status === "authorized") || (o.nfe_invoice && o.nfe_invoice.status === "authorized"),
    );
    const deletable = orders.filter((o) => !blocked.includes(o));
    const validIds = deletable.map((o) => o.id);

    for (const order of deletable) {
      if (order.status === "completed" || order.status === "pending") {
        if (shouldRevertStock && (order.storefront_details as any)?.stock_tracked !== false) {
          const itemsWithOptions = order.items.map((item) => ({
            product_id: item.product_id,
            quantity: item.quantity,
            selected_options: (item as any).selected_options ?? null,
      fraction: (item as any).fraction ?? null,
          }));
          await revertStock(itemsWithOptions, tenantId);
        }

        if (shouldRevertFinance) {
          const deleted = await (prisma.finance as any).deleteMany({
            where: { tenant_id: tenantId, order_id: order.id },
          });
          if (deleted.count === 0) {
            await prisma.finance.deleteMany({
              where: {
                tenant_id: tenantId,
                description: { contains: `#${order.id}` },
                type: "income",
              },
            });
          }
        }
      }

      // Nota não-autorizada não tem validade fiscal — some junto com o pedido,
      // senão a FK do nfce_invoices trava o delete do pedido.
      if (order.nfce_invoice) {
        await prisma.nfceInvoice.delete({
          where: { id: order.nfce_invoice.id },
        });
      }
      if (order.nfe_invoice) {
        await prisma.nfeInvoice.delete({ where: { id: order.nfe_invoice.id } });
      }
    }

    await prisma.orderItem.deleteMany({
      where: { order_id: { in: validIds } },
    });
    await prisma.orderService.deleteMany({
      where: { order_id: { in: validIds } },
    });
    await prisma.order.deleteMany({ where: { id: { in: validIds } } });

    if (validIds.length > 0) {
      emitToTenant(tenantId, "order:deleted", { orderIds: validIds });
      emitToTenant(tenantId, "stock:changed", { orderIds: validIds });
      emitToTenant(tenantId, "finance:changed", { orderIds: validIds });
    }

    res.json({
      success: true,
      deleted: validIds.length,
      blocked: blocked.map((o) => ({
        id: o.id,
        reason: "NFC-e autorizada — cancele o pedido antes de excluir",
      })),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Falha ao deletar pedidos" });
  }
}
