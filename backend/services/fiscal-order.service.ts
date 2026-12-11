import { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma";

const toCents = (amount: Prisma.Decimal | null) => Math.round(Number(amount) * 100);

export async function loadFiscalOrder(orderId: number, tenantId?: number) {
  const order = await prisma.order.findFirst({
    where: { id: orderId, tenant_id: tenantId },
    include: { items: { include: { product: true } }, _count: { select: { services: true } } },
  });
  if (!order || order.items.length > 0 || order.order_type !== "service") {
    return { order, itemError: null };
  }

  // O faturamento da OS pode ter gravado o valor do orçamento sem copiar seus itens.
  // O documento fiscal usa os produtos do orçamento quando o vínculo e os valores
  // permitem recuperar a mesma venda. As linhas do pedido e o estoque não são alterados.
  const links = await prisma.serviceOrder.findMany({
    where: { tenant_id: order.tenant_id, invoiced_order_id: order.id },
    take: 2,
    select: {
      status: true,
      invoiced_at: true,
      total_amount: true,
      service_value: true,
      _count: { select: { parts: true } },
      nfse_invoice: { select: { status: true } },
      quote: {
        select: {
          tenant_id: true,
          updated_at: true,
          converted_order_id: true,
          subtotal: true,
          total_amount: true,
          items: { orderBy: { id: "asc" } },
          _count: { select: { services: true } },
        },
      },
    },
  });
  const serviceOrder = links[0];
  const quote = serviceOrder?.quote;
  if (!quote?.items.length) return { order, itemError: null };

  const reviewError = "Os produtos do orçamento vinculado não puderam ser conferidos com a venda faturada. Revise a composição do pedido antes de emitir.";
  if (
    links.length !== 1 || quote.tenant_id !== order.tenant_id ||
    !serviceOrder.invoiced_at || quote.updated_at > serviceOrder.invoiced_at ||
    (quote.converted_order_id != null && quote.converted_order_id !== order.id) ||
    order.status !== "completed" || serviceOrder.status === "cancelada"
  ) {
    return { order, itemError: reviewError };
  }

  if (
    order._count.services > 0 || serviceOrder._count.parts > 0 ||
    Number(serviceOrder.service_value) > 0 || quote._count.services > 0 ||
    ["authorized", "pending", "processing"].includes(serviceOrder.nfse_invoice?.status ?? "")
  ) {
    return { order, itemError: "Confira a separação entre produtos e serviços desta OS antes de emitir a nota de mercadorias." };
  }

  const subtotal = quote.items.reduce((sum, item) => sum + toCents(item.unit_price) * item.quantity, 0);
  const saleDiscount = toCents(order.discount_amount);
  const billedBase = toCents(order.total_amount) + saleDiscount - toCents(order.surcharge_amount) - toCents(order.passed_fee_amount);
  const quoteTotal = toCents(quote.total_amount);
  if (
    subtotal !== toCents(quote.subtotal) || quoteTotal > subtotal ||
    billedBase <= 0 || billedBase > quoteTotal || billedBase !== toCents(serviceOrder.total_amount) ||
    quote.items.some((item) => item.quantity <= 0 || Number(item.unit_price) < 0)
  ) {
    return { order, itemError: reviewError };
  }

  const productIds = [...new Set(quote.items.flatMap((item) => item.product_id == null ? [] : [item.product_id]))];
  const products = await prisma.product.findMany({ where: { id: { in: productIds }, tenant_id: order.tenant_id } });
  const productsById = new Map(products.map((product) => [product.id, product]));
  if (quote.items.some((item) => item.product_id == null || !productsById.has(item.product_id))) {
    return { order, itemError: "Há itens no orçamento faturado sem produto correspondente no catálogo. Confira os dados fiscais dos itens antes de emitir." };
  }

  const fiscalDiscount = subtotal - billedBase + saleDiscount;
  return {
    order: {
      ...order,
      discount_amount: fiscalDiscount > 0 ? new Prisma.Decimal(fiscalDiscount).div(100) : null,
      items: quote.items.map((item) => ({
        id: item.id,
        order_id: order.id,
        product_id: item.product_id,
        product: productsById.get(item.product_id!)!,
        name: item.name,
        ncm: null,
        quantity: item.quantity,
        unit_price: item.unit_price,
        dimensions_label: item.dimensions_label,
        selected_options: item.selected_options,
        fraction: null,
        measured_quantity: null,
        returned_quantity: 0,
      })),
    },
    itemError: null,
  };
}
