import { issuerClause, issuerForNew } from "../utils/issuers";
import type { Request, Response } from "express";

import { prisma } from "../config/prisma";
import type { AuthenticatedRequest } from "../types/auth";
import { localDateString } from "../utils/date";
import { computeMeasuredPrice } from "../utils/measurePricing";
import { decrementProductStock, returnProductStock } from "../utils/stock-adjust";
import { resolveVariationSelection, VariationError } from "../utils/variation-selection";
import { glassTablePrice, pieceCut, pieceExtrasTotal, pieceSummary, resolveExtrasFromCatalog, sanitizePieceSpec, type GlassExtra, type GlassPriceRow } from "../utils/glassPieces";
import { getOwnScope, ownOrderWhere } from "../utils/own-scope";
import { canMoveToStage, syncLinkedStatus } from "../utils/stage-permissions";
import { getWorkflowStagesForTenant } from "../utils/workflow-stages";
import { cancelarNfce } from "../services/nfce/cancelar";
import { emitToTenant } from "../services/realtime.service";
import { buildMethodSummary } from "../utils/payment-method";
import { computeSalePaymentTotals, assertCrediarioAllowed, assertBoletoAllowed, createCrediarioDebt, SalePaymentError } from "../utils/sale-payment";

function getTenantId(req: Request) {
  return (req as AuthenticatedRequest).user.tenantId;
}

function getRole(req: Request): string {
  return (req as AuthenticatedRequest).user.role;
}

function getUserId(req: Request): number {
  return (req as AuthenticatedRequest).user.userId;
}

function getActor(req: Request): string {
  const u = (req as AuthenticatedRequest).user;
  return (u as any).name ?? (u as any).email ?? "Sistema";
}

const ALLOWED_PRIORITIES = ["normal", "urgente"];

async function logAction(
  tenantId: number,
  serviceOrderId: number,
  action: string,
  opts?: { fromStatus?: string; toStatus?: string; actor?: string; note?: string; meta?: object },
) {
  await prisma.serviceOrderAction.create({
    data: {
      tenant_id: tenantId,
      service_order_id: serviceOrderId,
      action,
      from_status: opts?.fromStatus ?? null,
      to_status: opts?.toStatus ?? null,
      actor: opts?.actor ?? null,
      note: opts?.note ?? null,
      meta: opts?.meta ?? undefined,
    },
  });
}

// Efeitos colaterais de cancelar uma OS (devolver estoque das peças, ou — se já
// faturada — cancelar o pedido/NFC-e gerados) — extraído de updateServiceOrderStatus
// pra ser reaproveitado também pelo cancelamento em cascata vindo do Orçamento vinculado
// (ver syncLinkedStatus em utils/stage-permissions.ts), sem duplicar a lógica.
export async function applyServiceOrderCancellation(
  tenantId: number,
  order: { id: number; invoiced_order_id: number | null; parts: { product_id: number | null; quantity: number; selected_options?: unknown }[] },
  actor: string,
  cancelReason?: string | null,
): Promise<{ data: Record<string, any>; warnings: string[] }> {
  const data: Record<string, any> = { status: "cancelada" };
  const warnings: string[] = [];

  if (order.invoiced_order_id) {
    // OS já faturada: as peças viraram itens do pedido gerado — cancela esse
    // pedido (devolve estoque, remove financeiro, cancela a NFC-e se houver)
    // em vez de reverter o estoque das peças de novo aqui.
    const linkedOrder = await prisma.order.findFirst({
      where: { id: order.invoiced_order_id, tenant_id: tenantId },
      include: { items: true },
    });

    if (linkedOrder && linkedOrder.status !== "cancelled") {
      for (const item of linkedOrder.items) {
        if (!item.product_id) continue;
        await returnProductStock(item.product_id, item.quantity, item.selected_options as Record<string, string> | null);
      }

      await prisma.order.update({
        where: { id: linkedOrder.id },
        data: {
          status:        "cancelled",
          cancelled_by:  actor,
          cancel_reason: cancelReason || "Ordem de serviço cancelada",
          cancelled_at:  new Date(),
        },
      });

      const deletedFinance = await (prisma.finance as any).deleteMany({
        where: { tenant_id: tenantId, order_id: linkedOrder.id },
      });
      if (deletedFinance.count === 0) {
        await prisma.finance.deleteMany({
          where: { tenant_id: tenantId, description: { contains: `#${linkedOrder.id}` }, type: "income" },
        });
      }

      const nfceInvoice = await prisma.nfceInvoice.findUnique({ where: { order_id: linkedOrder.id } });
      if (nfceInvoice && nfceInvoice.status === "authorized") {
        const result = await cancelarNfce(linkedOrder.id, cancelReason || "Cancelamento da ordem de serviço");
        if (!result.success) {
          warnings.push(`Não foi possível cancelar a NFC-e das peças automaticamente: ${result.error}`);
        }
      }
    }

    const nfseInvoice = await prisma.nfseInvoice.findUnique({ where: { service_order_id: order.id } });
    if (nfseInvoice && nfseInvoice.status === "authorized") {
      warnings.push(
        "Esta OS tem uma NFS-e autorizada. O cancelamento automático da NFS-e ainda não é suportado pelo sistema — " +
        "cancele-a manualmente no portal da prefeitura/gov.br/nfse, se necessário.",
      );
    }
  } else {
    // Ainda não faturada: reverte estoque das peças anexadas normalmente.
    for (const p of order.parts) {
      if (p.product_id) {
        await returnProductStock(p.product_id, p.quantity, p.selected_options as Record<string, string> | null);
      }
    }
  }

  data.cancelled_by = actor;
  data.cancel_reason = cancelReason || null;
  data.cancelled_at = new Date();

  return { data, warnings };
}

// Aplica desconto percentual ou fixo sobre um valor, nunca deixando o resultado negativo
// (mesmo princípio usado em recomputeQuoteTotals, quotes.controller.ts).
function applyDiscount(amount: number, discountType: string, discountValue: number): number {
  const discountAmt = discountType === "percent" ? (amount * discountValue) / 100 : Math.min(discountValue, amount);
  return Math.max(0, Math.round((amount - discountAmt) * 100) / 100);
}

export async function recomputeTotals(serviceOrderId: number) {
  const parts = await prisma.serviceOrderPart.findMany({ where: { service_order_id: serviceOrderId } });
  const partsTotal = parts.reduce((sum, p) => sum + Number(p.total), 0);
  const so = await prisma.serviceOrder.findUnique({
    where: { id: serviceOrderId },
    select: {
      service_value: true,
      discount_type: true,
      discount_value: true,
      quote: { select: { total_amount: true } },
    },
  });
  const serviceValue = Number(so?.service_value ?? 0);
  // Em OS vinculada, os itens do orçamento compõem o valor-base. Peças e mão de
  // obra lançadas diretamente na OS são adicionais e não podem apagar esse valor.
  const linkedQuoteTotal = Number(so?.quote?.total_amount ?? 0);
  const subtotal = Math.round((linkedQuoteTotal + serviceValue + partsTotal) * 100) / 100;
  const totalAmount = applyDiscount(subtotal, so?.discount_type ?? "percent", Number(so?.discount_value ?? 0));
  await prisma.serviceOrder.update({
    where: { id: serviceOrderId },
    data: { parts_total: partsTotal, subtotal, total_amount: totalAmount },
  });
  return { partsTotal, subtotal, totalAmount };
}

const SERVICE_ORDER_INCLUDE = {
  checklist_items: { orderBy: { position: "asc" as const } },
  parts: true,
  photos: { orderBy: { created_at: "asc" as const } },
  quote: {
    select: {
      id: true,
      number: true,
      total_amount: true,
      discount_type: true,
      discount_value: true,
      items: { select: { id: true, name: true, quantity: true, unit_price: true, total: true, dimensions_label: true } },
      services: { select: { id: true, name: true, quantity: true, unit_price: true, total: true, dimensions_label: true } },
    },
  },
  technician: { select: { id: true, name: true } },
  accounts_receivable: { select: { id: true, status: true, due_date: true }, take: 1 },
};

export async function listServiceOrders(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const status = req.query.status as string | undefined;
    const scope = await getOwnScope(req);
    const orders = await prisma.serviceOrder.findMany({
      where: { tenant_id: tenantId, ...(status ? { status } : {}), ...(scope ? ownOrderWhere(scope) : {}), AND: await issuerClause(req, tenantId) },
      include: SERVICE_ORDER_INCLUDE,
      orderBy: { created_at: "desc" },
    });
    res.json(orders);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Falha ao listar ordens de serviço" });
  }
}

export async function getServiceOrderById(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const order = await prisma.serviceOrder.findFirst({
      where: { id: Number(req.params.id), tenant_id: tenantId },
      include: {
        ...SERVICE_ORDER_INCLUDE,
        actions: { orderBy: { created_at: "desc" } },
      },
    });
    if (!order) return res.status(404).json({ error: "Ordem de serviço não encontrada" });
    res.json(order);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Falha ao buscar ordem de serviço" });
  }
}

export async function createServiceOrder(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);

    const last = await prisma.serviceOrder.findFirst({
      where: { tenant_id: tenantId },
      orderBy: { number: "desc" },
      select: { number: true },
    });
    const nextNumber = (last?.number ?? 0) + 1;

    const {
      customer_id,
      customer_name,
      customer_phone,
      has_equipment,
      equipment_category,
      equipment_type,
      equipment_brand,
      equipment_model,
      equipment_serial,
      equipment_accessories,
      reported_issue,
      seller_id,
      technician_name,
      priority,
      promised_at,
      service_value,
      warranty_days,
      warranty_terms,
      observations,
      parts,
    } = req.body as {
      customer_id?: number;
      customer_name?: string;
      customer_phone?: string;
      has_equipment?: boolean;
      equipment_category?: string;
      equipment_type?: string;
      equipment_brand?: string;
      equipment_model?: string;
      equipment_serial?: string;
      equipment_accessories?: string;
      reported_issue?: string;
      seller_id?: number;
      technician_name?: string;
      priority?: string;
      promised_at?: string;
      service_value?: number;
      warranty_days?: number;
      warranty_terms?: string;
      observations?: string;
      parts?: Array<{ product_id: number; quantity: number }>;
    };

    // Padrão: sem equipamento. Só exige categoria de equipamento quando o cliente da API pede explicitamente.
    const requiresEquipment = has_equipment === true;

    // Criar/preencher uma OS não confirma o envio do orçamento ao cliente.
    // Ela só sai de rascunho após envio confirmado por e-mail ou manualmente.

    // Server-side checklist instantiation — never trust client-submitted labels
    const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { policies: true } });
    const policies = (tenant?.policies ?? {}) as { service_order_checklists?: Record<string, { label: string }[]> };
    const template = equipment_category ? (policies.service_order_checklists?.[equipment_category] ?? []) : [];

    // Resolve and validate parts (stock check) before creating anything
    const partRows: { product_id: number; name: string; quantity: number; unit_price: number; total_before_discount: number; total: number }[] = [];
    const createStockCfg = parts && parts.length > 0
      ? await prisma.tenant.findUnique({ where: { id: tenantId }, select: { sell_without_stock_control: true } })
      : null;
    if (parts && parts.length > 0) {
      for (const p of parts) {
        const product = await prisma.product.findFirst({ where: { id: p.product_id, tenant_id: tenantId } });
        if (!product) return res.status(400).json({ error: `Produto ${p.product_id} não encontrado` });
        if (!createStockCfg?.sell_without_stock_control && product.stock_quantity < p.quantity) {
          return res.status(400).json({ error: `Estoque insuficiente para "${product.name}"` });
        }
        const unitPrice = Number(product.price);
        const total = Math.round(unitPrice * p.quantity * 100) / 100;
        // Peças informadas na criação da OS nascem sem desconto — desconto por item
        // é aplicado depois, editando o item já criado na tela de detalhe.
        partRows.push({
          product_id: product.id,
          name: product.name,
          quantity: p.quantity,
          unit_price: unitPrice,
          total_before_discount: total,
          total,
        });
      }
    }

    const serviceValueNum = Number(service_value) || 0;
    const partsTotal = partRows.reduce((sum, p) => sum + p.total, 0);
    const totalAmount = Math.round((serviceValueNum + partsTotal) * 100) / 100;

    const order = await prisma.serviceOrder.create({
      data: {
        tenant_id: tenantId, issuer_id: await issuerForNew(req, tenantId),
        number: nextNumber,
        status: "rascunho",
        customer_id: customer_id || null,
        customer_name: customer_name || "",
        customer_phone: customer_phone || null,
        has_equipment: requiresEquipment,
        equipment_category: equipment_category || "",
        equipment_type: equipment_type || null,
        equipment_brand: equipment_brand || null,
        equipment_model: equipment_model || null,
        equipment_serial: equipment_serial || null,
        equipment_accessories: equipment_accessories || null,
        reported_issue: reported_issue || null,
        seller_id: seller_id || null,
        technician_name: technician_name || null,
        priority: ALLOWED_PRIORITIES.includes(priority ?? "") ? priority! : "normal",
        promised_at: promised_at ? new Date(promised_at) : null,
        service_value: serviceValueNum,
        parts_total: partsTotal,
        subtotal: totalAmount,
        total_amount: totalAmount,
        warranty_days: warranty_days ? Number(warranty_days) : null,
        warranty_terms: warranty_terms || null,
        observations: observations || null,
        checklist_items: {
          create: template.map((item, idx) => ({
            tenant_id: tenantId,
            label: item.label,
            position: idx,
          })),
        },
        ...(partRows.length > 0 ? { parts: { create: partRows } } : {}),
      },
      include: SERVICE_ORDER_INCLUDE,
    });

    // Decrement stock immediately for parts used at creation
    for (const p of partRows) {
      await prisma.product.update({
        where: { id: p.product_id },
        data: { stock_quantity: { decrement: p.quantity } },
      });
    }

    await logAction(tenantId, order.id, "created", { toStatus: order.status, actor: getActor(req) });

    res.json(order);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Falha ao criar ordem de serviço" });
  }
}

export async function updateServiceOrder(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const id = Number(req.params.id);

    const existing = await prisma.serviceOrder.findFirst({ where: { id, tenant_id: tenantId } });
    if (!existing) return res.status(404).json({ error: "Ordem de serviço não encontrada" });

    const {
      customer_id,
      customer_name,
      customer_phone,
      has_equipment,
      equipment_category,
      equipment_type,
      equipment_brand,
      equipment_model,
      equipment_serial,
      equipment_accessories,
      reported_issue,
      seller_id,
      technician_id,
      technician_name,
      priority,
      promised_at,
      service_value,
      service_description,
      discount_type,
      discount_value,
      warranty_days,
      warranty_terms,
      observations,
    } = req.body as Record<string, any>;

    const data: Record<string, any> = {};
    if (customer_id !== undefined) data.customer_id = customer_id || null;
    if (customer_name !== undefined) data.customer_name = customer_name;
    if (customer_phone !== undefined) data.customer_phone = customer_phone || null;
    if (has_equipment !== undefined) data.has_equipment = !!has_equipment;
    if (equipment_category !== undefined) data.equipment_category = equipment_category || "";
    if (equipment_type !== undefined) data.equipment_type = equipment_type || null;
    if (equipment_brand !== undefined) data.equipment_brand = equipment_brand || null;
    if (equipment_model !== undefined) data.equipment_model = equipment_model || null;
    if (equipment_serial !== undefined) data.equipment_serial = equipment_serial || null;
    if (equipment_accessories !== undefined) data.equipment_accessories = equipment_accessories || null;
    if (reported_issue !== undefined) data.reported_issue = reported_issue || null;
    // Responsável é sempre um dos três: vendedor cadastrado, técnico cadastrado, ou
    // nome livre de técnico externo — selecionar um zera os outros dois.
    if (seller_id !== undefined) { data.seller_id = seller_id || null; if (seller_id) { data.technician_id = null; data.technician_name = null; } }
    if (technician_id !== undefined) { data.technician_id = technician_id || null; if (technician_id) { data.seller_id = null; data.technician_name = null; } }
    if (technician_name !== undefined) { data.technician_name = technician_name || null; if (technician_name) { data.seller_id = null; data.technician_id = null; } }
    if (priority !== undefined) data.priority = ALLOWED_PRIORITIES.includes(priority) ? priority : "normal";
    if (promised_at !== undefined) data.promised_at = promised_at ? new Date(promised_at) : null;
    if (warranty_days !== undefined) data.warranty_days = warranty_days ? Number(warranty_days) : null;
    if (warranty_terms !== undefined) data.warranty_terms = warranty_terms || null;
    if (observations !== undefined) data.observations = observations || null;

    // Depois de faturada, o valor/desconto/descrição do serviço não pode mais
    // mudar — a NFS-e já emitida reflete esses dados no momento da emissão, e
    // ela é imutável (só cancelar e reemitir). Sem essa trava, a OS ficava
    // mostrando um valor diferente do que está na nota já autorizada, mesma
    // proteção que já existe para peças (updateServiceOrderPart) e status.
    const changingFinancials = discount_type !== undefined || discount_value !== undefined
      || service_value !== undefined || service_description !== undefined;
    if (existing.invoiced_order_id && changingFinancials) {
      return res.status(400).json({ error: "Ordem de serviço já foi faturada — valor, desconto e descrição do serviço não podem mais ser alterados." });
    }

    if (discount_type !== undefined) data.discount_type = discount_type === "fixed" ? "fixed" : "percent";
    if (discount_value !== undefined) data.discount_value = Math.max(0, Number(discount_value) || 0);
    if (service_value !== undefined) data.service_value = Number(service_value) || 0;
    if (service_description !== undefined) data.service_description = service_description || null;

    await prisma.serviceOrder.update({ where: { id }, data });

    if (service_value !== undefined || discount_type !== undefined || discount_value !== undefined) {
      await recomputeTotals(id);
    }

    // Enquanto ainda é rascunho, trocar a categoria reinstancia o checklist a partir
    // do novo template — depois de iniciado o atendimento, respostas já preenchidas são preservadas.
    if (existing.status === "rascunho" && equipment_category !== undefined && equipment_category !== existing.equipment_category) {
      const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { policies: true } });
      const policies = (tenant?.policies ?? {}) as { service_order_checklists?: Record<string, { label: string }[]> };
      const template = equipment_category ? (policies.service_order_checklists?.[equipment_category] ?? []) : [];

      await prisma.serviceOrderChecklistItem.deleteMany({ where: { service_order_id: id } });
      if (template.length > 0) {
        await prisma.serviceOrderChecklistItem.createMany({
          data: template.map((item, idx) => ({
            tenant_id: tenantId,
            service_order_id: id,
            label: item.label,
            position: idx,
          })),
        });
      }
    }

    const updated = await prisma.serviceOrder.findFirst({
      where: { id, tenant_id: tenantId },
      include: SERVICE_ORDER_INCLUDE,
    });
    res.json(updated);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Falha ao atualizar ordem de serviço" });
  }
}

export async function updateChecklist(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const id = Number(req.params.id);

    const order = await prisma.serviceOrder.findFirst({ where: { id, tenant_id: tenantId } });
    if (!order) return res.status(404).json({ error: "Ordem de serviço não encontrada" });

    const { items } = req.body as { items: Array<{ id: number; answer?: string | null; observation?: string | null }> };
    if (!Array.isArray(items)) return res.status(400).json({ error: "Lista de itens inválida" });

    for (const item of items) {
      await prisma.serviceOrderChecklistItem.updateMany({
        where: { id: item.id, service_order_id: id, tenant_id: tenantId },
        data: {
          ...(item.answer !== undefined ? { answer: item.answer } : {}),
          ...(item.observation !== undefined ? { observation: item.observation } : {}),
        },
      });
    }

    const updated = await prisma.serviceOrder.findFirst({
      where: { id, tenant_id: tenantId },
      include: SERVICE_ORDER_INCLUDE,
    });
    res.json(updated);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Falha ao atualizar checklist" });
  }
}

export async function updateServiceOrderStatus(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const id = Number(req.params.id);
    const { status, note, cancel_reason } = req.body as { status: string; note?: string; cancel_reason?: string };

    const tenantForStages = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { grafica_enabled: true } });
    const stagesForTenant: string[] = getWorkflowStagesForTenant(!!tenantForStages?.grafica_enabled);
    const allowedStatuses: string[] = [...stagesForTenant, "cancelada"];

    // Loja sem o módulo Gráfica habilitado: "aguardando_arte"/"arte_finalizada" nem
    // existem pra ela — bloqueado pra qualquer papel, inclusive admin.
    if (!allowedStatuses.includes(status)) {
      return res.status(400).json({ error: "Status inválido" });
    }

    const order = await prisma.serviceOrder.findFirst({
      where: { id, tenant_id: tenantId },
      include: { parts: true },
    });
    if (!order) return res.status(404).json({ error: "Ordem de serviço não encontrada" });
    // Faturada: pode ser cancelada (o que cancela o pedido/nota gerados) ou AVANÇAR no fluxo, uma etapa por vez
    // (necessário porque agora dá para faturar antes de finalizar). Voltar etapa ou pular continua bloqueado.
    if (order.invoiced_order_id && status !== "cancelada") {
      const f = stagesForTenant.indexOf(order.status);
      const t = stagesForTenant.indexOf(status);
      const nextStep = f !== -1 && t === f + 1;
      const finalizadoToEntregue = order.status === "finalizado" && status === "entregue";
      if (!nextStep && !finalizadoToEntregue) {
        return res.status(400).json({ error: "Ordem de serviço já foi faturada: só pode avançar para a próxima etapa ou ser cancelada." });
      }
    }

    // Fluxo guiado: só avança uma etapa por vez (stepper na UI), exceto o
    // cancelamento, que continua acessível de qualquer estado não terminal.
    if (status !== "cancelada") {
      const fromIdx = stagesForTenant.indexOf(order.status);
      const toIdx = stagesForTenant.indexOf(status);
      // "Nota emitida" é opcional: finalizado pode ir direto para entregue (OS faturada sem nota fiscal).
      const skipsNote = order.status === "finalizado" && status === "entregue";
      if (fromIdx === -1 || (toIdx !== fromIdx + 1 && !skipsNote)) {
        return res.status(400).json({ error: "Só é possível avançar para a próxima etapa do fluxo" });
      }

      const allowed = await canMoveToStage(getUserId(req), getRole(req), status);
      if (!allowed) {
        return res.status(403).json({ error: "Seu papel não tem permissão para mover a ordem de serviço para esta etapa" });
      }
    }

    // Sair do rascunho exige os dados mínimos para iniciar o atendimento.
    if (order.status === "rascunho" && status === "orcamento_enviado") {
      const missingEquipment = order.has_equipment && !order.equipment_category;
      if (!order.customer_name || missingEquipment || !order.reported_issue) {
        return res.status(400).json({
          error: missingEquipment
            ? "Preencha cliente, categoria do equipamento e detalhes do atendimento antes de iniciar o atendimento"
            : "Preencha cliente e detalhes do atendimento antes de iniciar o atendimento",
        });
      }
    }

    const fromStatus = order.status;
    let data: Record<string, any> = { status };
    let warnings: string[] = [];

    if (status === "cancelada") {
      ({ data, warnings } = await applyServiceOrderCancellation(tenantId, order, getActor(req), cancel_reason));
    }

    await prisma.serviceOrder.update({ where: { id }, data });
    await logAction(tenantId, id, "status_changed", {
      fromStatus, toStatus: status, actor: getActor(req), note,
    });

    if (tenantForStages?.grafica_enabled) {
      await syncLinkedStatus(tenantId, "service_order", id, status, { actor: getActor(req), cancelReason: cancel_reason });
    }

    const updated = await prisma.serviceOrder.findFirst({
      where: { id, tenant_id: tenantId },
      include: SERVICE_ORDER_INCLUDE,
    });

    emitToTenant(tenantId, "service-order:changed", { id, status });
    if (status === "cancelada") {
      emitToTenant(tenantId, "stock:changed", { serviceOrderId: id });
      if (order.invoiced_order_id) {
        emitToTenant(tenantId, "order:cancelled", { orderId: order.invoiced_order_id });
        emitToTenant(tenantId, "finance:changed", { orderId: order.invoiced_order_id });
      }
    }

    res.json(warnings.length > 0 ? { ...updated, warnings } : updated);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Falha ao atualizar status" });
  }
}

/** Observação interna do item (até 500 caracteres); vazio = sem observação. */
const partInternalNote = (req: Request): string | null => {
  const v = String((req.body as { internal_note?: unknown })?.internal_note ?? "").trim().slice(0, 500);
  return v || null;
};

export async function addServiceOrderPart(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const id = Number(req.params.id);
    const {
      product_id, service_id, quantity, height, width, no_charge, selected_options: selectedOptionsRaw, piece_spec: pieceSpecRaw,
      name: freeName, unit: freeUnit, unit_price: freeUnitPrice, ncm: freeNcm,
      discount_type: discountType, discount_value: discountValueRaw,
    } = req.body as {
      selected_options?: Record<string, string>;
      piece_spec?: unknown;
      product_id?: number; service_id?: number; quantity?: number; height?: number; width?: number; no_charge?: boolean;
      name?: string; unit?: string; unit_price?: number; ncm?: string;
      discount_type?: string; discount_value?: number;
    };

    const order = await prisma.serviceOrder.findFirst({ where: { id, tenant_id: tenantId } });
    if (!order) return res.status(404).json({ error: "Ordem de serviço não encontrada" });
    if (order.invoiced_order_id) return res.status(400).json({ error: "Ordem de serviço já foi faturada" });

    // Desconto por item nunca se aplica a itens de cortesia (no_charge já zera tudo).
    const itemDiscountType = discountType === "fixed" ? "fixed" : "percent";
    const itemDiscountValue = no_charge ? 0 : Math.max(0, Number(discountValueRaw) || 0);

    // Serviço do catálogo: mutuamente exclusivo com product_id (o client nunca
    // deveria mandar os dois, mas por segurança product_id tem precedência caso
    // venha preenchido junto). Nunca confia em nome/preço vindos do client —
    // mesma trilha de segurança já usada abaixo para product_id.
    if (service_id && !product_id) {
      const service = await prisma.service.findFirst({ where: { id: service_id, tenant_id: tenantId } });
      if (!service) return res.status(404).json({ error: "Serviço não encontrado" });

      const isMeasured = !!service.sale_unit && service.sale_unit !== "unidade";

      let qty = Number(quantity) || 1;
      let unitPrice = Number(service.price);
      let totalBeforeDiscount: number;
      let dimensionsLabel: string | null = null;
      let pieceForPart: ReturnType<typeof sanitizePieceSpec> = null;

      // Peça de vidraçaria (serviço por m²): o preço vem da medida de CORTE (vão menos a sangria)
      // com a margem de segurança — sempre recalculado aqui, nunca confiado ao cliente.
      const piece = isMeasured && service.sale_unit === "m2" ? sanitizePieceSpec(pieceSpecRaw) : null;
      let glassPrices: GlassPriceRow[] = [];
      if (piece) {
        // adicionais e preço do m² vêm sempre do cadastro da loja, nunca do que o navegador mandou
        const tenantRow = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { policies: true } });
        const policies = (tenantRow?.policies ?? {}) as { glass_extras?: GlassExtra[]; glass_prices?: GlassPriceRow[] };
        glassPrices = policies.glass_prices ?? [];
        if (piece.extras?.length) {
          const resolved = resolveExtrasFromCatalog(piece.extras, policies.glass_extras ?? []);
          if (resolved.length) piece.extras = resolved; else delete piece.extras;
        }
      }
      if (isMeasured) {
        const cut = piece ? pieceCut(piece) : null;
        const result = computeMeasuredPrice(
          service.sale_unit as "m2" | "linear",
          (piece ? glassTablePrice(piece, glassPrices) : null) ?? (Number(service.price_per_measure) || 0),
          service.min_billable_quantity ? Number(service.min_billable_quantity) : null,
          piece ? cut!.cutH / 1000 : Number(height) || 0,
          piece ? (cut!.cutW / 1000) * (1 + (piece.waste_pct ?? 0) / 100) : Number(width) || 0,
          service.min_charge ? Number(service.min_charge) : null,
        );
        qty = 1;
        const extrasTotal = piece ? pieceExtrasTotal(piece) : 0;
        unitPrice = Math.round((result.total + extrasTotal) * 100) / 100;
        totalBeforeDiscount = unitPrice;
        dimensionsLabel = piece ? `${pieceSummary(piece)} · ${cut!.areaBilled.toFixed(2)}m²` : result.label;
        pieceForPart = piece;
      } else {
        totalBeforeDiscount = Math.round(unitPrice * qty * 100) / 100;
      }

      let total = applyDiscount(totalBeforeDiscount, itemDiscountType, itemDiscountValue);
      if (no_charge) {
        unitPrice = 0;
        totalBeforeDiscount = 0;
        total = 0;
      }

      const unitLabel = service.sale_unit === "m2" ? "M²" : service.sale_unit === "linear" ? "M" : (service.unit || "UN").toUpperCase().slice(0, 10);

      await prisma.serviceOrderPart.create({
        data: {
          service_order_id: id,
          internal_note: partInternalNote(req),
          service_id: service.id,
          name: service.name,
          quantity: qty,
          unit: unitLabel,
          unit_price: unitPrice,
          total_before_discount: totalBeforeDiscount,
          discount_type: itemDiscountType,
          discount_value: itemDiscountValue,
          total,
          no_charge: !!no_charge,
          dimensions_label: dimensionsLabel,
          piece_spec: pieceForPart ? (pieceForPart as unknown as Record<string, string | number>) : undefined,
        },
      });

      await recomputeTotals(id);
      await logAction(tenantId, id, "part_added", {
        actor: getActor(req),
        note: dimensionsLabel ? `${service.name} (${dimensionsLabel})` : `${service.name} x${qty}${no_charge ? " (sem cobrança)" : ""}`,
        meta: { service_id: service.id, quantity: qty, no_charge: !!no_charge },
      });

      const updatedForService = await prisma.serviceOrder.findFirst({
        where: { id, tenant_id: tenantId },
        include: SERVICE_ORDER_INCLUDE,
      });
      res.json(updatedForService);
      return;
    }

    // Item livre: sem produto/serviço vinculado, nome/unidade/valor informados
    // manualmente (ex.: "Mão de obra extra", item de terceiro, cortesia) — sem
    // controle de estoque.
    if (!product_id) {
      if (!freeName || !freeName.trim()) {
        return res.status(422).json({ error: "Informe a descrição do item" });
      }
      const qty = Math.max(1, Number(quantity) || 1);
      const unitPrice = no_charge ? 0 : Math.max(0, Number(freeUnitPrice) || 0);
      const totalBeforeDiscount = Math.round(unitPrice * qty * 100) / 100;
      const total = applyDiscount(totalBeforeDiscount, itemDiscountType, itemDiscountValue);

      await prisma.serviceOrderPart.create({
        data: {
          service_order_id: id,
          internal_note: partInternalNote(req),
          product_id: null,
          name: freeName.trim(),
          ncm: String(freeNcm ?? "").replace(/\D/g, "").slice(0, 8) || null,
          quantity: qty,
          unit: (freeUnit || "UN").trim().slice(0, 10).toUpperCase(),
          unit_price: unitPrice,
          total_before_discount: totalBeforeDiscount,
          discount_type: itemDiscountType,
          discount_value: itemDiscountValue,
          total,
          no_charge: !!no_charge,
        },
      });

      await recomputeTotals(id);
      await logAction(tenantId, id, "part_added", {
        actor: getActor(req),
        note: `${freeName.trim()} x${qty}${no_charge ? " (sem cobrança)" : ""}`,
        meta: { product_id: null, quantity: qty, no_charge: !!no_charge },
      });

      const updated = await prisma.serviceOrder.findFirst({
        where: { id, tenant_id: tenantId },
        include: SERVICE_ORDER_INCLUDE,
      });
      res.json(updated);
      return;
    }

    const product = await prisma.product.findFirst({ where: { id: product_id, tenant_id: tenantId } });
    if (!product) return res.status(404).json({ error: "Produto não encontrado" });

    // Opção "Vender sem controle de estoque" (Configurações): não barra a O.S. por saldo insuficiente.
    const stockCfg = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { sell_without_stock_control: true } });
    const ignoreStockLimit = !!stockCfg?.sell_without_stock_control;

    const isMeasured = !!product.sale_unit && product.sale_unit !== "unidade";

    let qty = Number(quantity) || 1;
    let unitPrice = Number(product.price);
    let totalBeforeDiscount: number;
    let dimensionsLabel: string | null = null;
    let measuredQuantity: number | null = null;
    let variation: ReturnType<typeof resolveVariationSelection> | null = null;

    if (isMeasured) {
      // Nunca confia em preço mandado pelo cliente — recalcula a partir das
      // dimensões brutas recebidas, mesmo princípio de recomputeTotals/recomputeQuoteTotals.
      const result = computeMeasuredPrice(
        product.sale_unit as "m2" | "linear",
        Number(product.price_per_measure) || 0,
        product.min_billable_quantity ? Number(product.min_billable_quantity) : null,
        Number(height) || 0,
        Number(width) || 0,
      );
      qty = 1;
      unitPrice = result.total;
      totalBeforeDiscount = result.total;
      dimensionsLabel = result.label;
      measuredQuantity = result.rawQuantity;
      const available = Number(product.measure_stock_quantity ?? 0);
      if (!ignoreStockLimit && product.track_stock !== false && measuredQuantity > available + 0.0005) {
        return res.status(400).json({ error: `Estoque insuficiente para "${product.name}". Disponível: ${available.toFixed(3)} ${product.sale_unit === "m2" ? "m²" : "m"}.` });
      }
    } else {
      // Produto com variações (tamanho, cor...): exige a escolha e confere o estoque da combinação.
      try {
        variation = resolveVariationSelection(product, selectedOptionsRaw);
      } catch (err) {
        if (err instanceof VariationError) return res.status(400).json({ error: err.message });
        throw err;
      }
      const available = variation.available;
      if (!ignoreStockLimit && product.track_stock !== false && available < qty) {
        return res.status(400).json({ error: available > 0
          ? `Estoque insuficiente para "${product.name}"${variation.label ? ` (${variation.label})` : ""}. Disponível: ${available}.`
          : `"${product.name}"${variation.label ? ` (${variation.label})` : ""} está sem estoque.` });
      }
      totalBeforeDiscount = Math.round(unitPrice * qty * 100) / 100;
    }

    let total = applyDiscount(totalBeforeDiscount, itemDiscountType, itemDiscountValue);

    if (no_charge) {
      unitPrice = 0;
      totalBeforeDiscount = 0;
      total = 0;
    }

    const unitLabel = product.sale_unit === "m2" ? "M²" : product.sale_unit === "linear" ? "M" : "UN";

    const part = await prisma.serviceOrderPart.create({
      data: {
        service_order_id: id,
        internal_note: partInternalNote(req),
        product_id: product.id,
        name: product.name,
        quantity: qty,
        measured_quantity: measuredQuantity,
        unit: unitLabel,
        unit_price: unitPrice,
        total_before_discount: totalBeforeDiscount,
        discount_type: itemDiscountType,
        discount_value: itemDiscountValue,
        total,
        no_charge: !!no_charge,
        dimensions_label: dimensionsLabel ?? variation?.label ?? null,
        selected_options: variation?.options ?? undefined,
      },
    });

    // Produtos por medida (m²/linear) não têm controle de estoque.
    if (product.track_stock === false) {
      // produto sob encomenda: entra na OS sem baixar saldo
    } else if (isMeasured && measuredQuantity !== null) {
      await prisma.product.update({
        where: { id: product.id },
        data: { measure_stock_quantity: { decrement: measuredQuantity } },
      });
    } else {
      await decrementProductStock(product.id, qty, variation?.options);
    }

    await recomputeTotals(id);
    await logAction(tenantId, id, "part_added", {
      actor: getActor(req),
      note: dimensionsLabel ? `${product.name} (${dimensionsLabel})` : `${product.name} x${qty}${no_charge ? " (sem cobrança)" : ""}`,
      meta: { product_id: product.id, quantity: qty, no_charge: !!no_charge },
    });

    const updated = await prisma.serviceOrder.findFirst({
      where: { id, tenant_id: tenantId },
      include: SERVICE_ORDER_INCLUDE,
    });
    res.json(updated);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Falha ao adicionar peça" });
  }
}

// Edita o desconto de uma peça já adicionada — os demais dados do item (produto,
// quantidade, medida) não mudam aqui; para isso remove-se e adiciona-se de novo.
/** PUT /:id/parts/:partId/note — altera só a observação interna do item (não mexe em valores nem trava depois de faturar). */
// Marca (ou desmarca) um serviço da O.S. como executado. Técnico restrito só mexe nas próprias O.S. (garantido no middleware).
export async function setServiceOrderPartExecuted(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const id = Number(req.params.id);
    const partId = Number(req.params.partId);
    const order = await prisma.serviceOrder.findFirst({ where: { id, tenant_id: tenantId }, select: { id: true, technician_id: true } });
    if (!order) return res.status(404).json({ error: "Ordem de serviço não encontrada" });
    const part = await prisma.serviceOrderPart.findFirst({ where: { id: partId, service_order_id: id }, select: { id: true, service_id: true } });
    if (!part) return res.status(404).json({ error: "Item não encontrado" });
    if (!part.service_id) return res.status(422).json({ error: "Só serviços podem ser marcados como executados" });
    const executed = req.body?.executed !== false;
    const scope = await getOwnScope(req);
    await prisma.serviceOrderPart.update({
      where: { id: partId },
      data: { executed_at: executed ? new Date() : null, executed_by_technician_id: executed ? (scope?.kind === "technician" ? scope.id : order.technician_id) : null },
    });
    await prisma.serviceOrderAction.create({
      data: { tenant_id: tenantId, service_order_id: id, action: executed ? "service_executed" : "service_unexecuted", actor: String((req as AuthenticatedRequest).user.userId), note: String(req.body?.name ?? "") || null, meta: { part_id: partId } },
    }).catch(() => {});
    const updated = await prisma.serviceOrder.findFirst({ where: { id, tenant_id: tenantId }, include: SERVICE_ORDER_INCLUDE });
    res.json(updated);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Falha ao marcar o serviço" });
  }
}

export async function updateServiceOrderPartNote(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const id = Number(req.params.id);
    const partId = Number(req.params.partId);
    const order = await prisma.serviceOrder.findFirst({ where: { id, tenant_id: tenantId }, select: { id: true } });
    if (!order) return res.status(404).json({ error: "Ordem de serviço não encontrada" });
    const part = await prisma.serviceOrderPart.findFirst({ where: { id: partId, service_order_id: id }, select: { id: true } });
    if (!part) return res.status(404).json({ error: "Item não encontrado" });
    await prisma.serviceOrderPart.update({ where: { id: partId }, data: { internal_note: partInternalNote(req) } });
    const updated = await prisma.serviceOrder.findFirst({ where: { id, tenant_id: tenantId }, include: SERVICE_ORDER_INCLUDE });
    res.json(updated);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Falha ao salvar a observação do item" });
  }
}

export async function updateServiceOrderPart(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const id = Number(req.params.id);
    const partId = Number(req.params.partId);
    const { discount_type: discountType, discount_value: discountValueRaw } = req.body as {
      discount_type?: string; discount_value?: number;
    };

    const order = await prisma.serviceOrder.findFirst({ where: { id, tenant_id: tenantId } });
    if (!order) return res.status(404).json({ error: "Ordem de serviço não encontrada" });
    if (order.invoiced_order_id) return res.status(400).json({ error: "Ordem de serviço já foi faturada" });

    const part = await prisma.serviceOrderPart.findFirst({ where: { id: partId, service_order_id: id } });
    if (!part) return res.status(404).json({ error: "Peça não encontrada" });
    if (part.no_charge) return res.status(400).json({ error: "Item sem cobrança não pode receber desconto" });

    const itemDiscountType = discountType === "fixed" ? "fixed" : "percent";
    const itemDiscountValue = Math.max(0, Number(discountValueRaw) || 0);
    const total = applyDiscount(Number(part.total_before_discount), itemDiscountType, itemDiscountValue);

    await prisma.serviceOrderPart.update({
      where: { id: partId },
      data: { discount_type: itemDiscountType, discount_value: itemDiscountValue, total },
    });

    await recomputeTotals(id);
    await logAction(tenantId, id, "part_discount_updated", {
      actor: getActor(req),
      note: `${part.name}: desconto ${itemDiscountType === "percent" ? `${itemDiscountValue}%` : `R$${itemDiscountValue.toFixed(2)}`}`,
    });

    const updated = await prisma.serviceOrder.findFirst({
      where: { id, tenant_id: tenantId },
      include: SERVICE_ORDER_INCLUDE,
    });
    res.json(updated);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Falha ao atualizar desconto da peça" });
  }
}

export async function removeServiceOrderPart(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const id = Number(req.params.id);
    const partId = Number(req.params.partId);

    const order = await prisma.serviceOrder.findFirst({ where: { id, tenant_id: tenantId } });
    if (!order) return res.status(404).json({ error: "Ordem de serviço não encontrada" });
    if (order.invoiced_order_id) return res.status(400).json({ error: "Ordem de serviço já foi faturada" });

    const part = await prisma.serviceOrderPart.findFirst({ where: { id: partId, service_order_id: id } });
    if (!part) return res.status(404).json({ error: "Peça não encontrada" });

    if (part.product_id) {
      if (part.measured_quantity !== null) {
        await prisma.product.update({
          where: { id: part.product_id },
          data: { measure_stock_quantity: { increment: part.measured_quantity } },
        });
      } else {
        await returnProductStock(part.product_id, part.quantity, part.selected_options as Record<string, string> | null);
      }
    }

    await prisma.serviceOrderPart.delete({ where: { id: partId } });
    await recomputeTotals(id);
    await logAction(tenantId, id, "part_removed", {
      actor: getActor(req),
      note: `${part.name} x${part.quantity}`,
      meta: { product_id: part.product_id, quantity: part.quantity },
    });

    const updated = await prisma.serviceOrder.findFirst({
      where: { id, tenant_id: tenantId },
      include: SERVICE_ORDER_INCLUDE,
    });
    res.json(updated);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Falha ao remover peça" });
  }
}

export async function attachServiceOrderPhoto(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const id = Number(req.params.id);
    const { url, caption, kind } = req.body as { url: string; caption?: string; kind?: string };

    const order = await prisma.serviceOrder.findFirst({ where: { id, tenant_id: tenantId } });
    if (!order) return res.status(404).json({ error: "Ordem de serviço não encontrada" });
    if (!url) return res.status(400).json({ error: "URL da foto é obrigatória" });

    const validKinds = ["intake", "damage", "arte", "prova"];
    const photo = await prisma.serviceOrderPhoto.create({
      data: {
        tenant_id: tenantId,
        service_order_id: id,
        url,
        caption: caption || null,
        kind: validKinds.includes(kind ?? "") ? (kind as string) : "intake",
      },
    });
    res.json(photo);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Falha ao anexar foto" });
  }
}

export async function deleteServiceOrderPhoto(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const id = Number(req.params.id);
    const photoId = Number(req.params.photoId);

    const photo = await prisma.serviceOrderPhoto.findFirst({
      where: { id: photoId, service_order_id: id, tenant_id: tenantId },
    });
    if (!photo) return res.status(404).json({ error: "Foto não encontrada" });

    await prisma.serviceOrderPhoto.delete({ where: { id: photoId } });

    const { deleteServiceOrderPhoto: deletePhotoFile } = await import("./upload.controller");
    deletePhotoFile(photo.url);

    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Falha ao remover foto" });
  }
}

export async function deleteServiceOrder(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const id = Number(req.params.id);

    const order = await prisma.serviceOrder.findFirst({
      where: { id, tenant_id: tenantId },
      include: { parts: true, nfse_invoice: true },
    });
    if (!order) return res.status(404).json({ error: "Ordem de serviço não encontrada" });
    if (order.invoiced_order_id) {
      return res.status(400).json({ error: "Não é possível excluir uma ordem de serviço já faturada" });
    }
    // NFS-e autorizada é documento fiscal válido — bloqueia a exclusão. Uma NFS-e
    // que só ficou registrada como tentativa (rejected/error/pending/cancelled,
    // nunca autorizada) não impede excluir a ordem; o registro é removido junto.
    if (order.nfse_invoice?.status === "authorized") {
      return res.status(400).json({ error: "Não é possível excluir uma ordem de serviço com NFS-e autorizada — cancele a nota antes" });
    }

    for (const p of order.parts) {
      if (p.product_id) {
        await prisma.product.update({
          where: { id: p.product_id },
          data: { stock_quantity: { increment: p.quantity } },
        });
      }
    }

    if (order.nfse_invoice) {
      await prisma.nfseInvoice.delete({ where: { id: order.nfse_invoice.id } });
    }
    await prisma.serviceOrder.delete({ where: { id } });
    emitToTenant(tenantId, "service-order:changed", { id });
    emitToTenant(tenantId, "stock:changed", { serviceOrderId: id });
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Falha ao excluir ordem de serviço" });
  }
}

export async function bulkDeleteServiceOrders(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const { ids } = req.body as { ids: number[] };

    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ error: "IDs inválidos" });
    }

    const orders = await prisma.serviceOrder.findMany({
      where: { id: { in: ids }, tenant_id: tenantId },
      include: { parts: true, nfse_invoice: true },
    });
    if (orders.length === 0) return res.status(404).json({ error: "Nenhuma ordem de serviço encontrada" });

    // Faturada é um documento fiscal/financeiro vivo — não entra no bulk-delete,
    // precisa ser cancelada primeiro (ver updateServiceOrderStatus). Mesma coisa
    // para ordens com NFS-e autorizada (FK RESTRICT em NfseInvoice.service_order_id).
    // Uma NFS-e que ficou só como tentativa (rejected/error/pending/cancelled,
    // nunca autorizada) não bloqueia — o registro é removido junto com a ordem.
    const isBlocked = (o: (typeof orders)[number]) =>
      Boolean(o.invoiced_order_id) || o.nfse_invoice?.status === "authorized";
    const blocked = orders.filter(isBlocked);
    const deletable = orders.filter((o) => !isBlocked(o));

    for (const order of deletable) {
      for (const p of order.parts) {
        if (p.product_id) {
          await prisma.product.update({
            where: { id: p.product_id },
            data: { stock_quantity: { increment: p.quantity } },
          });
        }
      }
    }

    const deletableIds = deletable.map((o) => o.id);
    const nfseIdsToDelete = deletable.filter((o) => o.nfse_invoice).map((o) => o.nfse_invoice!.id);
    if (nfseIdsToDelete.length > 0) {
      await prisma.nfseInvoice.deleteMany({ where: { id: { in: nfseIdsToDelete } } });
    }
    await prisma.serviceOrder.deleteMany({ where: { id: { in: deletableIds } } });

    if (deletableIds.length > 0) {
      emitToTenant(tenantId, "service-order:changed", { ids: deletableIds });
      emitToTenant(tenantId, "stock:changed", { serviceOrderIds: deletableIds });
    }

    res.json({
      success: true,
      deleted: deletableIds.length,
      blocked: blocked.map((o) => ({
        id: o.id,
        reason: o.invoiced_order_id
          ? "Ordem de serviço já faturada — cancele antes de excluir"
          : "Ordem de serviço com NFS-e autorizada — cancele a nota antes de excluir",
      })),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Falha ao excluir ordens de serviço" });
  }
}

// ── Entrada (sinal) ──────────────────────────────────────────────────────────
// Registra o valor recebido adiantado, com a forma de pagamento, e lança a receita no financeiro (igual ao orçamento).
// Ao faturar, o valor é abatido e só o saldo é cobrado.
export async function recordServiceOrderDeposit(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const id = Number(req.params.id);
    const order = await prisma.serviceOrder.findFirst({ where: { id, tenant_id: tenantId } });
    if (!order) { res.status(404).json({ error: "Ordem de serviço não encontrada" }); return; }
    if (order.invoiced_order_id) { res.status(400).json({ error: "Ordem de serviço já foi faturada" }); return; }
    if (order.status === "cancelada") { res.status(400).json({ error: "Ordem de serviço está cancelada" }); return; }
    if (order.status === "rascunho") { res.status(400).json({ error: "Avance a ordem de serviço (saia do rascunho) antes de registrar a entrada" }); return; }
    if (Number(order.deposit_amount ?? 0) > 0) { res.status(400).json({ error: "Esta ordem de serviço já tem uma entrada registrada" }); return; }

    const { amount, payment_method } = req.body as { amount?: number; payment_method?: string };
    const depositAmount = Math.round((Number(amount) || 0) * 100) / 100;
    if (depositAmount <= 0) { res.status(400).json({ error: "Valor da entrada inválido" }); return; }
    if (depositAmount >= Number(order.total_amount)) {
      res.status(400).json({ error: "A entrada precisa ser menor que o total da O.S. Para receber o valor todo, use Faturar." });
      return;
    }

    const pmString = payment_method || "money";
    const methodSummary = buildMethodSummary(pmString);
    await prisma.serviceOrder.update({
      where: { id },
      data: { deposit_amount: depositAmount, deposit_payment_method: pmString, deposit_paid_at: new Date() },
    });
    await prisma.finance.create({
      data: {
        tenant_id: tenantId,
        type: "income",
        description: `Entrada — OS #${order.number} — ${methodSummary}`,
        amount: depositAmount,
        gross_amount: depositAmount,
        payment_method: pmString,
        date: localDateString(),
      },
    });
    await logAction(tenantId, id, "deposit_recorded", {
      actor: getActor(req),
      meta: { amount: depositAmount, payment_method: pmString },
    });
    emitToTenant(tenantId, "service-order:changed", { id });
    emitToTenant(tenantId, "finance:changed", { serviceOrderId: id });
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Falha ao registrar entrada" });
  }
}

// ── Invoicing ("Faturar") ────────────────────────────────────────────────────
// Mirrors quotes.controller.ts convertToOrder

const LABOR_SERVICE_NAME = "Mão de obra técnica";

export async function invoiceServiceOrder(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const id = Number(req.params.id);

    const order = await prisma.serviceOrder.findFirst({
      where: { id, tenant_id: tenantId },
      include: { parts: true },
    });
    if (!order) return res.status(404).json({ error: "Ordem de serviço não encontrada" });
    if (order.invoiced_order_id) return res.status(400).json({ error: "Ordem de serviço já foi faturada" });
    if (order.status === "cancelada") return res.status(400).json({ error: "Ordem de serviço está cancelada" });
    // FATURAMENTO ANTECIPADO: a loja pode faturar (e emitir a nota) antes de finalizar e antes de receber, usando
    // crediário/boleto para receber depois. Libera da aprovação em diante; rascunho/orçamento sem aprovação não faturam.
    const INVOICE_ALLOWED = ["aprovado", "aguardando_arte", "arte_finalizada", "em_producao", "finalizado", "nota_emitida", "entregue"];
    if (!INVOICE_ALLOWED.includes(order.status)) {
      return res.status(400).json({ error: "Só é possível faturar uma ordem de serviço já aprovada (rascunho e orçamento sem aprovação não faturam)." });
    }

    const body = req.body as {
      payment_method?: string; seller_id?: number;
      discount?: number; surcharge?: number; change_amount?: number;
      crediario_installments?: number; crediario_first_due_date?: string;
      boleto_installments?: number; boleto_first_due_date?: string;
    };
    const { seller_id } = body;
    const pmString = body.payment_method || "money";

    const tenantData = await prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { card_fees: true, pass_fee_to_customer: true, pass_fee_by_method: true, interest_free_installments: true },
    });
    const cardFees = (tenantData?.card_fees ?? {}) as Record<string, number[]>;

    // Entrada já recebida: só o saldo é cobrado agora (o pedido guarda o total cheio, como na conversão do orçamento).
    const depositPaid = Math.round(Number(order.deposit_amount ?? 0) * 100) / 100;
    const orderBase = Math.round((Number(order.total_amount) - depositPaid) * 100) / 100;
    if (depositPaid > 0 && orderBase <= 0.009) {
      return res.status(400).json({ error: "A entrada já cobre o total da O.S. Ajuste os valores da O.S. antes de faturar." });
    }
    const calc = computeSalePaymentTotals({
      baseAmount: orderBase,
      pmString,
      cardFees,
      discount: body.discount,
      surcharge: body.surcharge,
      passFeeToCustomer: tenantData?.pass_fee_to_customer,
      passFeeByMethod: (tenantData?.pass_fee_by_method ?? null) as Record<string, boolean> | null,
      interestFreeInstallments: tenantData?.interest_free_installments,
    });
    const { crediarioAmount, boletoAmount, discountVal, surchargeVal, roundedFee, roundedPassedFee } = calc;
    await assertCrediarioAllowed(tenantId, order.customer_id, crediarioAmount);
    await assertBoletoAllowed(tenantId, boletoAmount, order.customer_id);

    const roundedFeeFinal = roundedFee;
    const totalAmount = Math.round((calc.payableTotal + depositPaid) * 100) / 100;
    const grossAmount = Math.round((totalAmount + discountVal - surchargeVal) * 100) / 100;
    const netAmount = calc.netAmount;
    const changeAmount = Number(body.change_amount) > 0 ? Number(body.change_amount) : 0;

    let sellerName: string | null = null;
    const effectiveSellerId = seller_id ?? order.seller_id ?? undefined;
    if (effectiveSellerId) {
      const seller = await prisma.seller.findUnique({ where: { id: effectiveSellerId }, select: { name: true } });
      sellerName = seller?.name ?? null;
    }

    // Find-or-create the generic labor service catalog entry
    let laborService = await prisma.service.findFirst({
      where: { tenant_id: tenantId, name: LABOR_SERVICE_NAME },
    });
    if (!laborService && Number(order.service_value) > 0) {
      // Find-or-create a categoria "Ordem de Serviço" pra este tenant — mesmo
      // nome usado antes da migração de category (string) para category_id (FK).
      let laborCategory = await prisma.serviceCategory.findFirst({
        where: { tenant_id: tenantId, name: "Ordem de Serviço" },
      });
      if (!laborCategory) {
        laborCategory = await prisma.serviceCategory.create({
          data: { tenant_id: tenantId, name: "Ordem de Serviço", icon: "wrench", color: "#2563eb" },
        });
      }
      laborService = await prisma.service.create({
        data: {
          tenant_id: tenantId,
          name: LABOR_SERVICE_NAME,
          price: order.service_value,
          unit: "unidade",
          category_id: laborCategory.id,
          is_active: true,
        },
      });
    }

    // Peças com service_id (serviço do catálogo vinculado a um item da OS — ver
    // 3ª aba "Serviços" no modal de adicionar item) viram OrderService também,
    // igual à mão de obra genérica — senão o cliente ficaria sem cobrar por esse
    // item no pedido faturado, mesmo ele já entrando no total_amount da OS.
    const linkedServiceParts = order.parts.filter((p) => p.service_id);
    const servicesToCreate = [
      ...(Number(order.service_value) > 0 && laborService ? [{
        service_id: laborService.id,
        name: LABOR_SERVICE_NAME,
        unit_price: order.service_value,
        quantity: 1,
      }] : []),
      ...linkedServiceParts.map((p) => ({
        service_id: p.service_id!,
        name: p.name,
        unit_price: p.unit_price,
        quantity: p.quantity,
        dimensions_label: p.dimensions_label,
        piece_spec: p.piece_spec ? (p.piece_spec as unknown as Record<string, string | number>) : undefined,
      })),
    ];

    const newOrder = await prisma.order.create({
      data: {
        tenant_id: tenantId,
        seller_id: effectiveSellerId ?? null,
        seller_name: sellerName,
        customer_id: order.customer_id ?? null,
        customer_name: order.customer_name,
        customer_phone: order.customer_phone || undefined,
        total_amount: totalAmount,
        gross_amount: grossAmount,
        discount_amount: discountVal > 0 ? discountVal : null,
        surcharge_amount: surchargeVal > 0 ? surchargeVal : null,
        passed_fee_amount: roundedPassedFee > 0 ? roundedPassedFee : null,
        change_amount: changeAmount > 0 ? changeAmount : null,
        fee_amount: roundedFeeFinal > 0 ? roundedFeeFinal : null,
        status: "completed",
        order_type: "service",
        payment_method: pmString,
        items: {
          create: [
            ...order.parts.filter((p) => p.product_id).map((p) => ({
              product_id: p.product_id!,
              quantity: p.quantity,
              unit_price: p.unit_price,
              dimensions_label: p.dimensions_label,
              selected_options: (p.selected_options as Record<string, string> | null) ?? undefined,
            })),
            // Item avulso COM NCM é produto digitado na hora: vira item avulso do pedido (entra na NFC-e com esse NCM).
            // Sem NCM continua como antes (mão de obra/serviço avulso não vira item de produto).
            ...order.parts.filter((p) => !p.product_id && !p.service_id && p.ncm).map((p) => ({
              product_id: null,
              name: p.name,
              ncm: p.ncm,
              quantity: p.quantity,
              unit_price: p.unit_price,
              dimensions_label: p.dimensions_label,
            })),
          ],
        },
        ...(servicesToCreate.length > 0 ? { services: { create: servicesToCreate } } : {}),
      },
    });

    // Stock for parts was already decremented when each part was added to the OS — no decrement here.

    const methodSummary = buildMethodSummary(pmString);
    const discountNote = discountVal > 0 ? ` (desc. R$ ${discountVal.toFixed(2)})` : "";
    const surchargeNote = surchargeVal > 0 ? ` (acrés. R$ ${surchargeVal.toFixed(2)})` : "";
    const feeNote = roundedPassedFee > 0 ? ` (taxa repassada R$ ${roundedPassedFee.toFixed(2)})` : "";
    const depositNote = depositPaid > 0 ? ` (saldo após entrada de R$ ${depositPaid.toFixed(2)})` : "";
    // A parte fiada (crediário) só vira receita quando o cliente pagar a dívida.
    // O boleto à vista também só vira receita ao ser recebido em Contas a Receber.
    const nonCrediarioNet = Math.round((netAmount - crediarioAmount - boletoAmount) * 100) / 100;
    const nonCrediarioGross = Math.round((grossAmount - depositPaid - crediarioAmount - boletoAmount) * 100) / 100;
    if (nonCrediarioNet > 0.009) {
      await prisma.finance.create({
        data: {
          tenant_id: tenantId,
          type: "income",
          description: `Faturamento OS #${order.number} — ${methodSummary}${discountNote}${surchargeNote}${feeNote}${depositNote}`,
          amount: nonCrediarioNet,
          gross_amount: nonCrediarioGross,
          fee_amount: roundedFeeFinal > 0 ? roundedFeeFinal : null,
          discount_amount: discountVal > 0 ? discountVal : null,
          payment_method: pmString,
          date: localDateString(),
          order_id: newOrder.id,
        },
      });
    }

    if (boletoAmount > 0 && order.customer_id) {
      const parcelas = Math.max(1, Math.floor(body.boleto_installments ?? 1));
      await createCrediarioDebt({
        tenantId,
        customerId: order.customer_id,
        orderId: newOrder.id,
        description: `Faturamento OS #${order.number} — Boleto${parcelas > 1 ? ` ${parcelas}x` : " à vista"}`,
        crediarioAmount: boletoAmount,
        installments: parcelas,
        firstDueDate: body.boleto_first_due_date || localDateString().toISOString().slice(0, 10),
        billingMethod: "boleto",
      });
    }

    if (crediarioAmount > 0 && order.customer_id) {
      await createCrediarioDebt({
        tenantId,
        customerId: order.customer_id,
        orderId: newOrder.id,
        description: `Faturamento OS #${order.number}`,
        crediarioAmount,
        installments: body.crediario_installments,
        firstDueDate: body.crediario_first_due_date,
      });
    }

    await prisma.serviceOrder.update({
      where: { id },
      data: { invoiced_order_id: newOrder.id, invoiced_at: new Date() },
    });
    await logAction(tenantId, id, "invoiced", {
      actor: getActor(req),
      meta: { order_id: newOrder.id },
    });

    // Faturar gera a venda/pedido, mas NÃO é nota fiscal: a etapa "nota_emitida" só avança quando a
    // nota é de fato emitida (NFS-e) ou quando alguém registra o avanço manualmente.

    // Se essa OS já tinha sido lançada em Contas a Receber (pagamento previsto pra
    // depois) e agora foi faturada (pagamento imediato capturado), a receivable
    // pendente precisa sumir — senão o mesmo dinheiro conta duas vezes (Finance +
    // Contas a Receber).
    await prisma.accountReceivable.deleteMany({
      where: { service_order_id: id, tenant_id: tenantId, status: "pending" },
    });

    emitToTenant(tenantId, "order:created", { orderId: newOrder.id, serviceOrderId: id });
    emitToTenant(tenantId, "service-order:changed", { id });
    emitToTenant(tenantId, "finance:changed", { orderId: newOrder.id });

    res.json({ success: true, orderId: newOrder.id });
  } catch (err) {
    if (err instanceof SalePaymentError) {
      return res.status(err.status).json({ error: err.message, ...(err.extra ?? {}) });
    }
    console.error(err);
    res.status(500).json({ error: "Falha ao faturar ordem de serviço" });
  }
}

// "Lançar a Receber" — quando a OS foi finalizada (às vezes já com NFS-e emitida) mas o
// cliente só paga depois de um prazo, registra o valor pendente em Contas a Receber sem
// exigir forma de pagamento imediata (isso é o que "Faturar" faz). Nunca automático —
// só quando o operador escolhe explicitamente essa ação.
export async function createServiceOrderReceivable(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const id = Number(req.params.id);
    const { due_date } = req.body as { due_date?: string };

    if (!due_date) {
      res.status(422).json({ error: "Informe a data prevista de recebimento" });
      return;
    }

    const order = await prisma.serviceOrder.findFirst({ where: { id, tenant_id: tenantId } });
    if (!order) { res.status(404).json({ error: "Ordem de serviço não encontrada" }); return; }
    if (order.status === "cancelada") { res.status(400).json({ error: "Ordem de serviço está cancelada" }); return; }
    if (order.status !== "finalizado" && order.status !== "nota_emitida") {
      res.status(400).json({ error: "Só é possível lançar a receber uma ordem de serviço finalizada" });
      return;
    }
    if (order.invoiced_order_id) {
      res.status(400).json({ error: "Esta ordem já foi faturada — não é preciso lançar a receber" });
      return;
    }

    const existingReceivable = await prisma.accountReceivable.findFirst({ where: { service_order_id: id, tenant_id: tenantId } });
    if (existingReceivable) {
      res.status(400).json({ error: "Esta ordem já foi lançada em Contas a Receber" });
      return;
    }

    const receivable = await prisma.accountReceivable.create({
      data: {
        tenant_id: tenantId, issuer_id: await issuerForNew(req, tenantId),
        description: `Serviço OS #${String(order.number).padStart(4, "0")} — ${order.customer_name}`,
        amount: order.total_amount,
        due_date: new Date(`${due_date}T12:00:00`),
        customer_name: order.customer_name,
        category: "Serviço",
        service_order_id: id,
      },
    });

    emitToTenant(tenantId, "finance:changed", { id: receivable.id });
    emitToTenant(tenantId, "service-order:changed", { id });

    res.json(receivable);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Falha ao lançar ordem de serviço em Contas a Receber" });
  }
}
