import { friendlyA3Error } from "../services/nfce/a3-errors";
import fs from "fs";
import { activeIssuerId, issuerClause, issuerForNote, fiscalTenant, bumpNextNumber } from "../utils/issuers";
import path from "path";
import archiver from "archiver";
import type { Request, Response } from "express";

import { prisma } from "../config/prisma";
import { loadFiscalOrder } from "../services/fiscal-order.service";
import type { AuthenticatedRequest } from "../types/auth";
import { emitirNfce, paymentsFromOrder } from "../services/nfce/emitir";
import { cancelarNfce } from "../services/nfce/cancelar";
import { generateDanfeA4Pdf, generateDanfePdf, formatCpfCnpjDanfe, buildCupomText, type DanfeInput } from "../services/nfce/danfe";
import { emitToTenant } from "../services/realtime.service";
import { tokenStatus, warmupToken } from "../services/token-warmup.service";
import { sendWhatsappDocument } from "../services/whatsapp.service";
import { loadEmailSignature, sendTenantEmail } from "../services/store-email.service";
import { buildNfceEmail } from "../utils/document-email-text";
import { getReceiptFooter, isReceiptLogoEnabled } from "../../shared/receiptFooter";
import { cpfCnpjError, formatCpfCnpj, isValidCpfCnpj, onlyDigits } from "../../shared/cpfCnpj";

const PAYMENT_LABELS: Record<string, string> = { money: "Dinheiro", pix: "PIX", debit: "Débito", credit: "Crédito", crediario: "Crediário" };

/** Reconstrói o PDF do DANFE A4 a partir dos dados já salvos (sem precisar do arquivo em disco) —
 * usado quando a nota foi autorizada em outro ambiente (ex.: produção) e este servidor não tem
 * o arquivo localmente. */
type DanfeInvoiceRef = { access_key: string | null; number: number; series: number; authorized_at: Date | null; protocol: string | null; qrcode_url: string | null };

async function buildDanfeInput(orderId: number, tenantId: number, invoice: DanfeInvoiceRef): Promise<DanfeInput | null> {
  if (!invoice.access_key || !invoice.qrcode_url) return null;
  const { order, itemError } = await loadFiscalOrder(orderId, tenantId);
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
  if (!order || itemError || !tenant) return null;

  const environment = tenant.nfce_environment === "producao" ? "producao" : "homologacao";
  const payments = paymentsFromOrder(order.payment_method, Number(order.total_amount), Number(order.change_amount) || 0);
  const paymentSummary = payments.map((p) => `${PAYMENT_LABELS[p.method] ?? p.method}: R$ ${p.amount.toFixed(2)}`).join(" + ");

  // Mesma prioridade usada em emitir.ts: documento avulso da venda primeiro, com
  // fallback pro documento cadastrado no cliente vinculado — sem isso, um pedido
  // com CNPJ só no Customer (não digitado avulso na venda) exibia "CONSUMIDOR NÃO
  // IDENTIFICADO" no PDF reconstruído mesmo o XML já enviado à SEFAZ tendo o CNPJ
  // certo (ele vem do mesmo fallback em emitir.ts, então diverge só aqui).
  let customerName: string | undefined;
  let customerDocument = order.customer_document ?? undefined;
  if (order.customer_id) {
    const customer = await prisma.customer.findUnique({ where: { id: order.customer_id }, select: { name: true, legal_name: true, document: true } });
    // Preferir a razão social (preenchida ao buscar o CNPJ na Receita) sobre o
    // nome/apelido cadastrado manualmente, que pode estar incompleto.
    customerName = customer?.legal_name || customer?.name || undefined;
    if (!customerDocument) customerDocument = customer?.document ?? undefined;
  }
  const customerLabel = customerDocument
    ? `CONSUMIDOR: ${customerName ?? ""} ${formatCpfCnpjDanfe(customerDocument)}`.trim()
    : "CONSUMIDOR NÃO IDENTIFICADO";

  let logoBuffer: Buffer | null = null;
  if (tenant.logo_url?.startsWith("/uploads/")) {
    try {
      logoBuffer = fs.readFileSync(path.join(process.cwd(), "public", tenant.logo_url));
    } catch {
      logoBuffer = null;
    }
  }

  return {
    receiptFooter: getReceiptFooter(tenant.policies),
    storeName: tenant.razao_social || tenant.name,
    storeDocument: `CNPJ: ${tenant.document ?? ""}`,
    storeStateRegistration: tenant.inscricao_estadual,
    logoBuffer,
    receiptLogo: isReceiptLogoEnabled(tenant.policies),
    storeAddress: [tenant.address_street, tenant.address_number, tenant.address_city, tenant.address_state].filter(Boolean).join(", "),
    chaveAcesso: invoice.access_key,
    numero: invoice.number,
    serie: invoice.series,
    emittedAt: invoice.authorized_at ?? new Date(),
    environment,
    protocol: invoice.protocol,
    // Item avulso (venda rápida sem cadastro no catálogo) não tem Product real — mesmo
    // fallback sintético usado na emissão original (ver emitir.ts).
    items: order.items.map((item) => {
      const product = item.product ?? {
        name: item.name || "Item avulso", sku: null, barcode: null, unidade_comercial: "UN",
      };
      return {
        code: product.barcode || product.sku || null,
        name: product.name,
        quantity: item.quantity,
        unit: product.unidade_comercial,
        unitPrice: Number(item.unit_price),
        total: Number(item.unit_price) * item.quantity,
      };
    }),
    totalAmount: Number(order.total_amount),
    // Mesma lógica de fallback usada em emitir.ts.
    surchargeAmount: order.surcharge_amount != null
      ? Number(order.surcharge_amount)
      : Math.max(0, Math.round((Number(order.total_amount) - (Number(order.gross_amount ?? order.total_amount) - Number(order.discount_amount ?? 0))) * 100) / 100),
    // Recalculado da diferença real entre pagamentos e total — mesma lógica de
    // emitir.ts, não depende só de order.change_amount (pode estar null).
    changeAmount: (() => {
      const paidTotal = payments.reduce((sum, p) => sum + p.amount, 0);
      const change = Math.round((paidTotal - Number(order.total_amount)) * 100) / 100;
      return change > 0 ? change : (order.change_amount ? Number(order.change_amount) : null);
    })(),
    qrCodeUrl: invoice.qrcode_url,
    paymentSummary,
    customerLabel,
  };
}

async function rebuildDanfePdf(orderId: number, tenantId: number, invoice: DanfeInvoiceRef, format: "a4" | "cupom" = "a4") {
  const input = await buildDanfeInput(orderId, tenantId, invoice);
  if (!input) return null;
  return (format === "cupom" ? generateDanfePdf : generateDanfeA4Pdf)(input);
}

/** Lojas que configuraram o rodapé recebem a versão atual também nas reimpressões.
 * A configuração desativada continua exigindo reconstrução para remover avisos antigos. */
async function hasReceiptFooterSettings(tenantId: number): Promise<boolean> {
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { policies: true } });
  const policies = tenant?.policies as Record<string, unknown> | null | undefined;
  return Boolean(policies && typeof policies === "object" && policies.receipt_footer && typeof policies.receipt_footer === "object");
}

function getTenantId(req: Request) {
  return (req as AuthenticatedRequest).user.tenantId;
}

export async function getNfceByOrder(req: Request, res: Response) {
  try {
    const orderId = Number(req.params.orderId);
    const tenantId = getTenantId(req);
    const invoice = await prisma.nfceInvoice.findFirst({
      where: { order_id: orderId, tenant_id: tenantId },
    });
    if (!invoice) {
      res.status(404).json({ error: "Nota fiscal não encontrada para este pedido" });
      return;
    }
    res.json(invoice.rejection_reason ? { ...invoice, rejection_reason: friendlyA3Error(invoice.rejection_reason) } : invoice);
  } catch {
    res.status(500).json({ error: "Failed to fetch NFC-e" });
  }
}

/**
 * GET /api/nfce/:orderId/document — o CPF/CNPJ que vai na NFC-e do pedido, com a MESMA prioridade da emissão (emitir.ts):
 * o digitado na venda; se não houver, o do cadastro do cliente. Alimenta o modal "Corrigir CPF/CNPJ".
 */
export async function getNfceDocument(req: Request, res: Response) {
  try {
    const orderId = Number(req.params.orderId);
    const tenantId = getTenantId(req);
    const order = await prisma.order.findFirst({ where: { id: orderId, tenant_id: tenantId }, select: { customer_id: true, customer_document: true } });
    if (!order) { res.status(404).json({ error: "Venda não encontrada" }); return; }
    const customer = order.customer_id
      ? await prisma.customer.findFirst({ where: { id: order.customer_id, tenant_id: tenantId }, select: { id: true, name: true, legal_name: true, document: true } })
      : null;
    const sale = onlyDigits(order.customer_document);
    const registry = onlyDigits(customer?.document);
    const document = sale || registry;
    res.json({
      document,
      source: sale ? "venda" : registry ? "cadastro" : null,
      valid: isValidCpfCnpj(document),
      customer: customer ? { id: customer.id, name: customer.legal_name || customer.name, document: registry } : null,
    });
  } catch {
    res.status(500).json({ error: "Não foi possível carregar o CPF/CNPJ da nota." });
  }
}

/**
 * PUT /api/nfce/:orderId/document — corrige o CPF/CNPJ de uma NFC-e que NÃO foi autorizada (ex.: número digitado errado na venda,
 * bloqueado na emissão). Grava no pedido (que tem prioridade na emissão) e, se o operador pedir, também no cadastro do cliente.
 * Não reemite: a tela chama o "reemitir" que já usa depois de salvar.
 */
export async function updateNfceDocument(req: Request, res: Response) {
  try {
    const orderId = Number(req.params.orderId);
    const tenantId = getTenantId(req);
    const body = (req.body ?? {}) as { document?: string; updateCustomer?: boolean };
    const digits = onlyDigits(body.document);
    const docError = cpfCnpjError(digits);
    if (docError) { res.status(422).json({ error: docError }); return; }

    const order = await prisma.order.findFirst({ where: { id: orderId, tenant_id: tenantId }, select: { id: true, customer_id: true } });
    if (!order) { res.status(404).json({ error: "Venda não encontrada" }); return; }
    const invoice = await prisma.nfceInvoice.findFirst({ where: { order_id: orderId, tenant_id: tenantId }, select: { status: true } });
    if (invoice?.status === "authorized") { res.status(409).json({ error: "A NFC-e deste pedido já foi autorizada: o CPF/CNPJ não pode mais ser alterado." }); return; }
    if (invoice?.status === "pending" || invoice?.status === "processing") { res.status(409).json({ error: "A nota está sendo emitida agora. Aguarde o resultado para corrigir o CPF/CNPJ." }); return; }

    await prisma.order.update({ where: { id: orderId }, data: { customer_document: digits } });

    let customerUpdated = false;
    if (body.updateCustomer === true && order.customer_id) {
      // o cadastro guarda o documento como foi digitado (com máscara): mantém o mesmo jeito
      const done = await prisma.customer.updateMany({ where: { id: order.customer_id, tenant_id: tenantId }, data: { document: formatCpfCnpj(digits) } });
      customerUpdated = done.count > 0;
    }

    emitToTenant(tenantId, "order:updated", { orderId });
    res.json({ success: true, document: digits, customer_updated: customerUpdated });
  } catch {
    res.status(500).json({ error: "Não foi possível salvar o CPF/CNPJ da nota." });
  }
}

/** Produtos do pedido que ainda não têm dados fiscais completos (NCM de 8 dígitos, CFOP e CSOSN/CST) — a SEFAZ rejeita a nota sem eles. */
export async function fiscalCheckForOrder(req: Request, res: Response) {
  try {
    const orderId = Number(req.params.orderId);
    const tenantId = getTenantId(req);
    const { order, itemError } = await loadFiscalOrder(orderId, tenantId);
    if (!order) { res.status(404).json({ error: "Venda não encontrada" }); return; }
    if (itemError) { res.status(422).json({ error: itemError }); return; }
    // ?all=1: devolve TODOS os produtos do pedido (modal de confirmação fiscal da O.S.); sem isso, só os incompletos.
    const all = String(req.query.all ?? "") === "1";
    const seen = new Set<number>();
    const missing = [];
    const avulsos: { name: string | null; ncm: string | null; quantity: number; unit_price: unknown }[] = [];
    for (const it of order.items) {
      const p = it.product;
      if (!p) { avulsos.push({ name: it.name, ncm: it.ncm, quantity: it.quantity, unit_price: it.unit_price }); continue; }
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      const ncmOk = String(p.ncm ?? "").replace(/\D/g, "").length === 8;
      if (all || !ncmOk || !p.cfop || !p.csosn) {
        const { id, name, sku, ncm, cest, cfop, csosn, origem, unidade_comercial } = p;
        missing.push({ id, name, sku, ncm, cest, cfop, csosn, origem, unidade_comercial });
      }
    }
    res.json({ products: missing, ...(all ? { avulsos } : {}) });
  } catch {
    res.status(500).json({ error: "Não foi possível conferir os dados fiscais dos produtos" });
  }
}

/** Cria e emite a NFC-e somente quando o operador solicitar após a venda. */
export async function emitNfceForOrder(req: Request, res: Response) {
  try {
    const orderId = Number(req.params.orderId);
    const tenantId = getTenantId(req);
    const order = await prisma.order.findFirst({
      where: { id: orderId, tenant_id: tenantId },
      select: { id: true, customer_id: true, customer_document: true, issuer_id: true },
    });
    if (!order) { res.status(404).json({ error: "Venda não encontrada" }); return; }

    // CPF/CNPJ do cliente é opcional na NFC-e (SEFAZ aceita "consumidor não
    // identificado" normalmente) — não bloquear a emissão por falta de documento.

    let invoice = await prisma.nfceInvoice.findFirst({ where: { order_id: orderId, tenant_id: tenantId } });
    if (invoice?.status === "authorized") { res.status(409).json({ error: "NFC-e já autorizada" }); return; }

    if (!invoice) {
      const issuerPick = await issuerForNote(req, tenantId, order.issuer_id); // várias empresas: o CNPJ do pedido; sem ele, o do topo; sem nenhum, pergunta
      if (issuerPick.needChoice) { res.status(409).json({ error: "Escolha de qual CNPJ emitir a nota.", needIssuer: true, issuers: issuerPick.needChoice }); return; }
      const tenant = await fiscalTenant(tenantId, issuerPick.id);
      if (!tenant) { res.status(404).json({ error: "Loja não encontrada" }); return; }
      invoice = await prisma.$transaction(async (tx) => {
        const created = await tx.nfceInvoice.create({ data: {
          tenant_id: tenantId, order_id: orderId, status: "pending", environment: tenant.nfce_environment, issuer_id: issuerPick.id ?? (await activeIssuerId(tenantId)),
          series: tenant.nfce_series, number: tenant.nfce_next_number,
        }});
        await bumpNextNumber(tx as any, tenantId, issuerPick.id, "nfce_next_number");
        return created;
      });
      // a venda passa a ser do CNPJ que emitiu a nota (lucro e fluxo de caixa por CNPJ)
      if (issuerPick.id) {
        await prisma.order.update({ where: { id: orderId }, data: { issuer_id: issuerPick.id } });
        await prisma.finance.updateMany({ where: { order_id: orderId, tenant_id: tenantId }, data: { issuer_id: issuerPick.id } });
      }
    } else {
      invoice = await prisma.nfceInvoice.update({ where: { id: invoice.id }, data: { status: "pending" } });
    }
    emitToTenant(tenantId, "nfce:changed", { orderId });
    emitirNfce(orderId, { semDestinatario: req.body?.semDestinatario === true }).catch((error) => console.error("[emitNfceForOrder] erro:", error));
    res.json(invoice);
  } catch {
    res.status(500).json({ error: "Não foi possível iniciar a emissão da NFC-e" });
  }
}

const AVULSA_PAYMENTS = new Set(["money", "pix", "debit", "credit", "crediario"]);

/**
 * NFC-e "avulsa": emitida direto da tela de Notas Fiscais, sem passar pelo PDV e sem registrar venda (o cliente ainda
 * não pagou, ou a venda será lançada depois). Mesmo padrão da NF-e avulsa: cria um pedido interno mínimo (status
 * "nfe_avulsa": não é venda, não baixa estoque, não entra no caixa nem nos relatórios) só para servir de vínculo, e a
 * emissão reaproveita 100% o fluxo normal da NFC-e (/:orderId/emit). Cada item vem do catálogo (product_id) ou é avulso
 * (descrição + NCM). Se a emissão não puder nem começar, o pedido interno é desfeito.
 */
export async function emitNfceAvulsa(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const body = (req.body ?? {}) as {
      items?: { product_id?: number; name?: string; ncm?: string; quantity?: number; unit_price?: number }[];
      customer_document?: string; customer_id?: number; payment_method?: string;
    };
    const raw = Array.isArray(body.items) ? body.items : [];
    if (raw.length === 0) { res.status(422).json({ error: "Adicione pelo menos um item à NFC-e." }); return; }
    if (raw.length > 100) { res.status(422).json({ error: "Máximo de 100 itens por NFC-e." }); return; }

    const document = onlyDigits(String(body.customer_document ?? ""));
    if (document) {
      const documentError = cpfCnpjError(document);
      if (documentError) { res.status(422).json({ error: documentError }); return; }
    }
    const payment = AVULSA_PAYMENTS.has(String(body.payment_method)) ? String(body.payment_method) : "money";

    // Cliente escolhido (ex.: a empresa do crediário): vai como destinatário da nota (nome no DANFE e, se o CPF/CNPJ não foi digitado, o do cadastro)
    let customer: { id: number; name: string; legal_name: string | null; document: string | null } | null = null;
    if (body.customer_id) {
      customer = await prisma.customer.findFirst({ where: { id: Number(body.customer_id), tenant_id: tenantId }, select: { id: true, name: true, legal_name: true, document: true } });
      if (!customer) { res.status(404).json({ error: "Cliente não encontrado." }); return; }
    }
    // sem CPF/CNPJ digitado, usa o do cadastro do cliente — e confere antes de emitir, para a SEFAZ não recusar a nota
    let orderDocument = document;
    if (!orderDocument && customer?.document) {
      const registry = onlyDigits(customer.document);
      const registryError = registry ? cpfCnpjError(registry) : null;
      if (registryError) { res.status(422).json({ error: `O CPF/CNPJ do cadastro de "${customer.legal_name || customer.name}" é inválido (${registryError}). Corrija o cadastro ou digite o documento na nota.` }); return; }
      orderDocument = registry;
    }

    const productIds = [...new Set(raw.map((i) => Number(i.product_id)).filter((n) => n > 0))];
    const products = productIds.length
      ? await prisma.product.findMany({ where: { id: { in: productIds }, tenant_id: tenantId }, select: { id: true, name: true, ncm: true } })
      : [];
    const byId = new Map(products.map((p) => [p.id, p]));

    const items: { product_id: number | null; name: string | null; ncm: string | null; quantity: number; unit_price: number }[] = [];
    for (const [idx, i] of raw.entries()) {
      const n = idx + 1;
      const quantity = Math.floor(Number(i.quantity));
      const unitPrice = Math.round(Number(i.unit_price) * 100) / 100;
      if (!(quantity >= 1)) { res.status(422).json({ error: `Item ${n}: informe a quantidade.` }); return; }
      if (!(unitPrice > 0)) { res.status(422).json({ error: `Item ${n}: informe o valor unitário.` }); return; }
      if (i.product_id) {
        const product = byId.get(Number(i.product_id));
        if (!product) { res.status(404).json({ error: `Item ${n}: produto não encontrado.` }); return; }
        // A SEFAZ recusa NCM inválido, e aqui não existe a etapa de conferência fiscal do PDV: avisa antes de emitir.
        if (onlyDigits(String(product.ncm ?? "")).length !== 8) { res.status(422).json({ error: `O produto "${product.name}" está sem NCM. Cadastre o NCM (8 dígitos) no produto e emita de novo.` }); return; }
        items.push({ product_id: product.id, name: null, ncm: null, quantity, unit_price: unitPrice });
      } else {
        const name = String(i.name ?? "").trim().slice(0, 120);
        const ncm = onlyDigits(String(i.ncm ?? ""));
        if (!name) { res.status(422).json({ error: `Item ${n}: informe a descrição do item.` }); return; }
        if (ncm.length !== 8) { res.status(422).json({ error: `Item ${n}: informe o NCM com 8 dígitos.` }); return; }
        items.push({ product_id: null, name, ncm, quantity, unit_price: unitPrice });
      }
    }

    // várias empresas: define o CNPJ antes de criar qualquer coisa (o cliente repete o pedido já com a escolha)
    const issuerPick = await issuerForNote(req, tenantId, null);
    if (issuerPick.needChoice) { res.status(409).json({ error: "Escolha de qual CNPJ emitir a nota.", needIssuer: true, issuers: issuerPick.needChoice }); return; }

    const total = Math.round(items.reduce((s, i) => s + i.quantity * i.unit_price, 0) * 100) / 100;
    const order = await prisma.order.create({
      data: {
        tenant_id: tenantId, customer_document: orderDocument || null, issuer_id: issuerPick.id ?? null,
        customer_id: customer?.id ?? null, customer_name: customer ? (customer.legal_name || customer.name) : null,
        // status próprio ("nfe_avulsa", não "completed"): não é venda — fica fora de Pedidos, caixa, metas e relatórios de vendas
        order_label: "NFC-e avulsa", status: "nfe_avulsa", order_type: "products", sales_channel: "nfce_avulsa",
        total_amount: total, gross_amount: total, payment_method: `${payment}:${total.toFixed(2)}`,
        items: { create: items },
      },
      select: { id: true },
    });

    req.params.orderId = String(order.id);
    await emitNfceForOrder(req, res);
    if (res.statusCode >= 400) {
      // a emissão nem começou: não deixa pedido interno solto
      await prisma.orderItem.deleteMany({ where: { order_id: order.id } }).catch(() => {});
      await prisma.order.delete({ where: { id: order.id } }).catch(() => {});
    }
  } catch (error) {
    console.error("[emitNfceAvulsa]", error);
    if (!res.headersSent) res.status(500).json({ error: "Não foi possível emitir a NFC-e avulsa." });
  }
}

/**
 * Antes de reemitir uma nota que NÃO foi autorizada, alinha ela ao CNPJ do pedido: se a primeira tentativa saiu por outro CNPJ
 * (ex.: escolhido no seletor do topo na hora), a nota passa para o CNPJ do pedido, com a série, a numeração e o ambiente dele.
 * Notas autorizadas nunca mudam.
 */
async function realignInvoiceToOrderIssuer(tenantId: number, invoice: { id: number; order_id: number; issuer_id: number | null; status: string }) {
  if (invoice.status === "authorized") return;
  const order = await prisma.order.findFirst({ where: { id: invoice.order_id, tenant_id: tenantId }, select: { issuer_id: true } });
  const target = order?.issuer_id ?? null;
  if (!target || target === invoice.issuer_id) return;
  if (!(await prisma.tenantIssuer.count({ where: { id: target, tenant_id: tenantId } }))) return;
  const t = await fiscalTenant(tenantId, target);
  if (!t) return;
  await prisma.$transaction(async (tx) => {
    await tx.nfceInvoice.update({
      where: { id: invoice.id },
      data: { issuer_id: target, environment: t.nfce_environment, series: t.nfce_series, number: t.nfce_next_number },
    });
    await bumpNextNumber(tx as any, tenantId, target, "nfce_next_number");
  });
}

export async function retryNfce(req: Request, res: Response) {
  try {
    const orderId = Number(req.params.orderId);
    const tenantId = getTenantId(req);
    const invoice = await prisma.nfceInvoice.findFirst({
      where: { order_id: orderId, tenant_id: tenantId },
    });
    if (!invoice) {
      res.status(404).json({ error: "Nota fiscal não encontrada para este pedido" });
      return;
    }
    if (invoice.status === "authorized") {
      res.status(409).json({ error: "Nota já autorizada" });
      return;
    }

    await realignInvoiceToOrderIssuer(tenantId, invoice);
    await prisma.nfceInvoice.update({
      where: { id: invoice.id },
      data: { status: "pending" },
    });
    emitToTenant(tenantId, "nfce:changed", { orderId });
    emitirNfce(orderId, { semDestinatario: req.body?.semDestinatario === true }).catch((e) => console.error("[retryNfce] erro:", e));

    res.json({ success: true });
  } catch {
    res.status(500).json({ error: "Failed to retry NFC-e" });
  }
}

/** Emite uma NFC-e de PRODUÇÃO (com valor fiscal real) pro mesmo pedido de uma nota que
 * hoje está autorizada em HOMOLOGAÇÃO (sem valor fiscal, por definição da própria SEFAZ).
 * Só age nesse caso específico — pra qualquer outro status, o fluxo normal (emit/retry)
 * já resolve. Guarda um snapshot da nota de homologação em `superseded_homologacao` antes
 * de sobrescrever o registro, preservando o rastro de que aquele teste existiu (o
 * `@unique` em order_id impede ter duas linhas — ver schema.prisma). Exige que o tenant já
 * esteja configurado para produção (não força a config por baixo dos panos numa ação tão
 * sensível — evita emitir em produção sem o certificado/CSC de produção estarem prontos). */
export async function emitNfceAsProduction(req: Request, res: Response) {
  try {
    const orderId = Number(req.params.orderId);
    const tenantId = getTenantId(req);

    const noteIssuer = (await prisma.nfceInvoice.findFirst({ where: { order_id: orderId, tenant_id: tenantId }, select: { issuer_id: true } }))?.issuer_id ?? null;
    const tenant = await fiscalTenant(tenantId, noteIssuer);
    if (!tenant) { res.status(404).json({ error: "Loja não encontrada" }); return; }
    if (tenant.nfce_environment !== "producao") {
      res.status(422).json({ error: "Configure o ambiente da loja para Produção (Configurações > Dados Fiscais) antes de emitir a nota de produção." });
      return;
    }

    const invoice = await prisma.nfceInvoice.findFirst({ where: { order_id: orderId, tenant_id: tenantId } });
    if (!invoice) { res.status(404).json({ error: "Nota fiscal não encontrada para este pedido" }); return; }
    if (invoice.status !== "authorized" || invoice.environment !== "homologacao") {
      res.status(409).json({ error: "Essa ação só se aplica a uma nota já autorizada em ambiente de Homologação." });
      return;
    }

    const homologacaoSnapshot = {
      access_key: invoice.access_key,
      protocol: invoice.protocol,
      authorized_at: invoice.authorized_at,
      series: invoice.series,
      number: invoice.number,
      xml_path: invoice.xml_path,
      danfe_path: invoice.danfe_path,
      qrcode_url: invoice.qrcode_url,
      superseded_at: new Date().toISOString(),
    };

    await prisma.$transaction(async (tx) => {
      await tx.nfceInvoice.update({
        where: { id: invoice.id },
        data: {
          status: "pending",
          environment: "producao",
          series: tenant.nfce_series,
          number: tenant.nfce_next_number,
          access_key: null,
          protocol: null,
          authorized_at: null,
          rejection_code: null,
          rejection_reason: null,
          xml_path: null,
          danfe_path: null,
          qrcode_url: null,
          attempts: 0,
          superseded_homologacao: homologacaoSnapshot,
        },
      });
      await bumpNextNumber(tx as any, tenantId, noteIssuer, "nfce_next_number");
    });

    emitToTenant(tenantId, "nfce:changed", { orderId });
    emitirNfce(orderId).catch((error) => console.error("[emitNfceAsProduction] erro:", error));
    res.json({ success: true });
  } catch (err) {
    console.error("emitNfceAsProduction error:", err);
    res.status(500).json({ error: "Falha ao emitir NFC-e de produção" });
  }
}

/** Remove a tentativa de NFC-e (rejeitada/com erro), mantendo a venda intacta — permite
 * reemitir do zero depois. Nunca permite excluir uma nota AUTORIZADA: essa tem valor
 * fiscal e só pode ser cancelada (rota /cancel), nunca apagada do banco. */
export async function deleteNfce(req: Request, res: Response) {
  try {
    const orderId = Number(req.params.orderId);
    const tenantId = getTenantId(req);
    const invoice = await prisma.nfceInvoice.findFirst({
      where: { order_id: orderId, tenant_id: tenantId },
    });
    if (!invoice) {
      res.status(404).json({ error: "Nota fiscal não encontrada para este pedido" });
      return;
    }
    if (invoice.status === "authorized") {
      res.status(400).json({ error: "NFC-e autorizada não pode ser excluída — cancele-a em vez disso." });
      return;
    }

    await prisma.nfceInvoice.delete({ where: { id: invoice.id } });
    emitToTenant(tenantId, "nfce:changed", { orderId });

    res.json({ success: true });
  } catch {
    res.status(500).json({ error: "Failed to delete NFC-e" });
  }
}

export async function cancelNfce(req: Request, res: Response) {
  try {
    const orderId = Number(req.params.orderId);
    const tenantId = getTenantId(req);
    const { reason } = req.body as { reason?: string };

    const invoice = await prisma.nfceInvoice.findFirst({
      where: { order_id: orderId, tenant_id: tenantId },
    });
    if (!invoice) {
      res.status(404).json({ error: "Nota fiscal não encontrada para este pedido" });
      return;
    }

    const result = await cancelarNfce(orderId, reason || "");
    if (!result.success) {
      res.status(422).json({ error: result.error });
      return;
    }

    emitToTenant(tenantId, "nfce:changed", { orderId });
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: "Failed to cancel NFC-e" });
  }
}

function parseIdsParam(raw: unknown): number[] {
  const str = typeof raw === "string" ? raw : "";
  return str.split(",").map((s) => Number(s.trim())).filter((n) => Number.isInteger(n) && n > 0);
}

/** Estado do token A3 (se a loja usa A3 e se o computador do token está conectado). */
export async function tokenStatusHandler(req: Request, res: Response) {
  try { res.json(await tokenStatus(getTenantId(req))); } catch { res.status(500).json({ error: "Falha ao consultar o token" }); }
}

/** Conecta o token agora (pede o PIN no computador da loja) e reenvia as notas que falharam por causa dele. */
export async function tokenWarmupHandler(req: Request, res: Response) {
  try { res.json(await warmupToken(getTenantId(req))); } catch { res.status(500).json({ error: "Falha ao conectar o token" }); }
}

/** Reemite (ou emite pela primeira vez) várias NFC-e de uma vez — usado pelo botão "Reemitir selecionadas". */
export async function retryNfceBatch(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const { order_ids } = req.body as { order_ids?: number[] };
    const orderIds = Array.isArray(order_ids) ? order_ids.map(Number).filter((n) => Number.isInteger(n) && n > 0) : [];
    if (orderIds.length === 0) { res.status(422).json({ error: "Informe ao menos um pedido" }); return; }

    const invoices = await prisma.nfceInvoice.findMany({
      where: { order_id: { in: orderIds }, tenant_id: tenantId, status: { not: "authorized" } },
    });

    for (const invoice of invoices) await realignInvoiceToOrderIssuer(tenantId, invoice);
    await prisma.nfceInvoice.updateMany({
      where: { id: { in: invoices.map((i) => i.id) } },
      data: { status: "pending" },
    });

    for (const invoice of invoices) {
      emitToTenant(tenantId, "nfce:changed", { orderId: invoice.order_id });
      emitirNfce(invoice.order_id).catch((e) => console.error("[retryNfceBatch] erro:", e));
    }

    res.json({ success: true, count: invoices.length });
  } catch {
    res.status(500).json({ error: "Failed to retry NFC-e batch" });
  }
}

/** Baixa os XMLs autorizados de várias notas compactados em um único .zip. */
export async function downloadNfceXmlBatch(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const orderIds = parseIdsParam(req.query.ids);
    if (orderIds.length === 0) { res.status(422).json({ error: "Informe ao menos uma nota" }); return; }

    const invoices = await prisma.nfceInvoice.findMany({
      where: { order_id: { in: orderIds }, tenant_id: tenantId, status: "authorized" },
    });

    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", `attachment; filename="nfce-xml-${Date.now()}.zip"`);

    const archive = archiver("zip", { zlib: { level: 9 } });
    archive.on("error", (err) => { console.error("[downloadNfceXmlBatch] erro:", err); res.end(); });
    archive.pipe(res);
    for (const invoice of invoices) {
      if (invoice.xml_path && fs.existsSync(invoice.xml_path)) {
        archive.file(invoice.xml_path, { name: `nfce-${invoice.access_key ?? invoice.order_id}.xml` });
      }
    }

    await archive.finalize();
  } catch {
    res.status(500).json({ error: "Failed to build NFC-e XML batch" });
  }
}

/** Baixa os DANFEs (PDF) autorizados de várias notas compactados em um único .zip. */
export async function downloadDanfeBatch(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const orderIds = parseIdsParam(req.query.ids);
    if (orderIds.length === 0) { res.status(422).json({ error: "Informe ao menos uma nota" }); return; }

    const invoices = await prisma.nfceInvoice.findMany({
      where: { order_id: { in: orderIds }, tenant_id: tenantId, status: "authorized" },
    });

    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", `attachment; filename="danfe-${Date.now()}.zip"`);

    const archive = archiver("zip", { zlib: { level: 9 } });
    archive.on("error", (err) => { console.error("[downloadDanfeBatch] erro:", err); res.end(); });
    archive.pipe(res);
    const freshFooter = await hasReceiptFooterSettings(tenantId);

    for (const invoice of invoices) {
      if (freshFooter) {
        const rebuilt = await rebuildDanfePdf(invoice.order_id, tenantId, invoice, "cupom");
        if (rebuilt) archive.append(rebuilt, { name: `danfe-${invoice.access_key ?? invoice.order_id}.pdf` });
      } else if (invoice.danfe_path && fs.existsSync(invoice.danfe_path)) {
        archive.file(invoice.danfe_path, { name: `danfe-${invoice.access_key ?? invoice.order_id}.pdf` });
      }
    }

    await archive.finalize();
  } catch {
    res.status(500).json({ error: "Failed to build DANFE batch" });
  }
}

// Cupom fiscal: a mesma NFC-e no formato estreito de impressora térmica (80 mm), gerado junto
// com o DANFE A4 na autorização. Se o arquivo não existir neste servidor, reconstrói do banco.
// Cupom fiscal em TEXTO (com marcador de QR Code) para o PDV imprimir direto na térmica. ?cols= = colunas do papel (padrão 42).
export async function getCupomText(req: Request, res: Response) {
  try {
    const orderId = Number(req.params.orderId);
    const tenantId = getTenantId(req);
    const invoice = await prisma.nfceInvoice.findFirst({ where: { order_id: orderId, tenant_id: tenantId } });
    if (!invoice) { res.status(404).json({ error: "Nota fiscal não encontrada para este pedido" }); return; }
    if (invoice.status !== "authorized") {
      res.status(409).json({ error: `Cupom indisponível — a NFC-e deste pedido ainda não foi autorizada (status atual: ${invoice.status}).` });
      return;
    }
    const input = await buildDanfeInput(orderId, tenantId, invoice);
    if (!input) { res.status(404).json({ error: "Não há dados suficientes para montar o cupom." }); return; }
    res.json({ text: buildCupomText(input, Number(req.query.cols) || 42) });
  } catch {
    res.status(500).json({ error: "Falha ao montar o cupom fiscal" });
  }
}

export async function downloadCupom(req: Request, res: Response) {
  try {
    const orderId = Number(req.params.orderId);
    const tenantId = getTenantId(req);
    const invoice = await prisma.nfceInvoice.findFirst({ where: { order_id: orderId, tenant_id: tenantId } });
    if (!invoice) {
      res.status(404).json({ error: "Nota fiscal não encontrada para este pedido" });
      return;
    }
    if (invoice.status !== "authorized") {
      res.status(409).json({ error: `Cupom indisponível — a NFC-e deste pedido ainda não foi autorizada (status atual: ${invoice.status}).` });
      return;
    }
    if (invoice.danfe_path && fs.existsSync(invoice.danfe_path) && !(await hasReceiptFooterSettings(tenantId))) {
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `inline; filename="cupom-${invoice.access_key ?? orderId}.pdf"`);
      fs.createReadStream(invoice.danfe_path).pipe(res);
      return;
    }
    const rebuilt = await rebuildDanfePdf(orderId, tenantId, invoice, "cupom");
    if (!rebuilt) {
      res.status(404).json({ error: "O cupom não está disponível neste servidor e não há dados suficientes para reconstruí-lo." });
      return;
    }
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="cupom-${invoice.access_key ?? orderId}.pdf"`);
    res.send(rebuilt);
  } catch {
    res.status(500).json({ error: "Falha ao gerar o cupom fiscal" });
  }
}

export async function downloadDanfe(req: Request, res: Response) {
  try {
    const orderId = Number(req.params.orderId);
    const tenantId = getTenantId(req);
    const invoice = await prisma.nfceInvoice.findFirst({
      where: { order_id: orderId, tenant_id: tenantId },
    });
    if (!invoice) {
      res.status(404).json({ error: "Nota fiscal não encontrada para este pedido" });
      return;
    }
    if (invoice.status !== "authorized") {
      res.status(409).json({ error: `DANFE indisponível — a NFC-e deste pedido ainda não foi autorizada (status atual: ${invoice.status}).` });
      return;
    }
    // O DANFE A4 é sempre refeito a partir dos dados da nota (chave, protocolo, itens): assim as notas já emitidas também saem
    // com o layout atual. O arquivo salvo na emissão fica só como reserva, se não houver dados para reconstruir.
    const rebuilt = await rebuildDanfePdf(orderId, tenantId, invoice);
    if (!rebuilt && invoice.danfe_a4_path && fs.existsSync(invoice.danfe_a4_path)) {
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `inline; filename="danfe-${invoice.access_key ?? orderId}.pdf"`);
      fs.createReadStream(invoice.danfe_a4_path).pipe(res);
      return;
    }
    if (!rebuilt) {
      res.status(404).json({ error: "O arquivo do DANFE não está disponível neste servidor e não há dados suficientes para reconstruí-lo." });
      return;
    }
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="danfe-${invoice.access_key ?? orderId}.pdf"`);
    res.send(rebuilt);
  } catch {
    res.status(500).json({ error: "Failed to fetch DANFE" });
  }
}

/** PDF do DANFE da NFC-e: do disco, ou reconstruído se o arquivo não estiver neste servidor. */
async function loadNfceDanfePdf(orderId: number, tenantId: number, invoice: Parameters<typeof rebuildDanfePdf>[2]): Promise<Buffer | null> {
  const rebuilt = await rebuildDanfePdf(orderId, tenantId, invoice);
  if (rebuilt) return rebuilt;
  const withPath = invoice as { danfe_a4_path?: string | null };
  return withPath.danfe_a4_path && fs.existsSync(withPath.danfe_a4_path) ? fs.readFileSync(withPath.danfe_a4_path) : null;
}

// Envia o DANFE da NFC-e por e-mail (texto simples + PDF anexado), igual ao da NFS-e.
export async function sendNfceEmail(req: Request, res: Response) {
  try {
    const orderId = Number(req.params.orderId);
    const tenantId = getTenantId(req);
    const requestedEmail = String(req.body?.email || "").trim().toLowerCase();

    const invoice = await prisma.nfceInvoice.findFirst({ where: { order_id: orderId, tenant_id: tenantId } });
    if (!invoice) { res.status(404).json({ error: "Nota fiscal não encontrada para este pedido" }); return; }
    if (invoice.status !== "authorized") { res.status(409).json({ error: `NFC-e ainda não autorizada (status atual: ${invoice.status}).` }); return; }

    const order = await prisma.order.findFirst({
      where: { id: orderId, tenant_id: tenantId },
      select: { customer_id: true, customer_name: true, total_amount: true },
    });
    const customer = order?.customer_id
      ? await prisma.customer.findFirst({ where: { id: order.customer_id, tenant_id: tenantId }, select: { email: true, nfe_email: true } })
      : null;
    const recipient = requestedEmail || customer?.nfe_email?.trim() || customer?.email?.trim() || "";
    if (!/^\S+@\S+\.\S+$/.test(recipient)) {
      res.status(422).json({ code: "recipient_required", error: "Informe um e-mail válido — este pedido não tem e-mail de cliente cadastrado." });
      return;
    }

    const pdfBuffer = await loadNfceDanfePdf(orderId, tenantId, invoice);
    if (!pdfBuffer) { res.status(404).json({ error: "O arquivo do DANFE não está disponível e não há dados suficientes para reconstruí-lo." }); return; }

    const { signature, replyTo } = await loadEmailSignature(tenantId, (req as AuthenticatedRequest).user.userId);
    const email = buildNfceEmail({ customerName: order?.customer_name, numero: invoice.number, serie: invoice.series, value: order?.total_amount, signature });
    await sendTenantEmail(tenantId, {
      to: recipient, subject: email.subject, text: email.text, replyTo,
      attachments: [{ filename: `danfe-${invoice.access_key ?? orderId}.pdf`, content: pdfBuffer, contentType: "application/pdf" }],
    });
    res.json({ success: true, recipient });
  } catch (err) {
    console.error("sendNfceEmail error:", err);
    res.status(422).json({ error: err instanceof Error ? err.message : "Falha ao enviar a NFC-e por e-mail" });
  }
}

// Manda o DANFE já autorizado pro cliente pelo bot WhatsApp — mesmo PDF do botão
// "DANFE" (do disco, ou reconstruído se o arquivo não estiver neste servidor),
// só que enviado como documento em vez de baixado. O frontend só mostra esse
// botão quando o bot está conectado (GET /api/whatsapp/connection-status).
export async function sendNfceWhatsapp(req: Request, res: Response) {
  try {
    const orderId = Number(req.params.orderId);
    const tenantId = getTenantId(req);
    const { number } = req.body as { number?: string };

    const invoice = await prisma.nfceInvoice.findFirst({
      where: { order_id: orderId, tenant_id: tenantId },
    });
    if (!invoice) {
      res.status(404).json({ error: "Nota fiscal não encontrada para este pedido" });
      return;
    }
    if (invoice.status !== "authorized") {
      res.status(409).json({ error: `NFC-e ainda não autorizada (status atual: ${invoice.status}).` });
      return;
    }

    const order = await prisma.order.findFirst({
      where: { id: orderId, tenant_id: tenantId },
      select: { customer_phone: true },
    });
    const targetNumber = number || order?.customer_phone;
    if (!targetNumber) {
      res.status(422).json({ error: "Informe um número de WhatsApp — este pedido não tem telefone de cliente cadastrado." });
      return;
    }

    const pdfBuffer = await loadNfceDanfePdf(orderId, tenantId, invoice);
    if (!pdfBuffer) {
      res.status(404).json({ error: "O arquivo do DANFE não está disponível e não há dados suficientes para reconstruí-lo." });
      return;
    }

    await sendWhatsappDocument(
      tenantId,
      targetNumber,
      pdfBuffer.toString("base64"),
      `danfe-${invoice.access_key ?? orderId}.pdf`,
      `Segue o DANFE da sua compra — NFC-e nº ${invoice.number}/${invoice.series}.`,
    );

    res.json({ success: true });
  } catch (err) {
    console.error("sendNfceWhatsapp error:", err);
    const message = err instanceof Error ? err.message : "Falha ao enviar NFC-e pelo WhatsApp";
    res.status(500).json({ error: message });
  }
}

export async function downloadNfceXml(req: Request, res: Response) {
  try {
    const orderId = Number(req.params.orderId);
    const tenantId = getTenantId(req);
    const invoice = await prisma.nfceInvoice.findFirst({
      where: { order_id: orderId, tenant_id: tenantId },
    });
    if (!invoice) {
      res.status(404).json({ error: "Nota fiscal não encontrada para este pedido" });
      return;
    }
    if (invoice.status !== "authorized") {
      res.status(409).json({ error: `XML indisponível — a NFC-e deste pedido ainda não foi autorizada (status atual: ${invoice.status}).` });
      return;
    }
    if (!invoice.xml_path || !fs.existsSync(invoice.xml_path)) {
      res.status(404).json({ error: "O arquivo XML não está disponível neste servidor (a nota pode ter sido autorizada em outro ambiente, ex.: produção) e não pode ser reconstruído — o XML assinado só existe onde foi originalmente salvo." });
      return;
    }
    res.setHeader("Content-Type", "application/xml");
    res.setHeader("Content-Disposition", `attachment; filename="nfce-${invoice.access_key ?? orderId}.xml"`);
    fs.createReadStream(invoice.xml_path).pipe(res);
  } catch {
    res.status(500).json({ error: "Failed to fetch NFC-e XML" });
  }
}

export async function listNfce(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(200, Math.max(1, Number(req.query.pageSize) || 50));

    const [invoices, total] = await Promise.all([
      prisma.nfceInvoice.findMany({
        where: { tenant_id: tenantId, AND: await issuerClause(req, tenantId) },
        include: { order: { select: { customer_name: true, total_amount: true } } },
        orderBy: { created_at: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.nfceInvoice.count({ where: { tenant_id: tenantId, AND: await issuerClause(req, tenantId) } }),
    ]);

    const shown = invoices.map((inv) => (inv.rejection_reason ? { ...inv, rejection_reason: friendlyA3Error(inv.rejection_reason) } : inv));
    res.json({ invoices: shown, total, page, pageSize });
  } catch {
    res.status(500).json({ error: "Failed to list NFC-e invoices" });
  }
}
