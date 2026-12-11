import fs from "fs";
import { emitToTenant } from "../realtime.service";
import { withIssuerAddress, fiscalTenant, bumpNextNumber } from "../../utils/issuers";
import path from "path";

import type { Product } from "@prisma/client";

import { prisma } from "../../config/prisma";
import { loadFiscalOrder } from "../fiscal-order.service";
import { env } from "../../config/env";
import { decryptSecret } from "../../utils/secretCrypto";
import { normalizePaymentMethodString } from "../../utils/payment-method";
import { buildNfceXml, type PaymentSegment } from "./xmlBuilder";
import { loadPfx, assinarNfceAsync } from "./signer";
import { callSefazSoap, extractProtTag } from "./soapClient";
import { buildQrCodeUrl, buildUrlChave } from "./qrcode";
import { generateDanfePdf, generateDanfeA4Pdf, formatCpfCnpjDanfe, type DanfeInput } from "./danfe";
import { getReceiptFooter, isReceiptLogoEnabled } from "../../../shared/receiptFooter";

// Traduz o "tPag" derivado do token de pagamento do PDV (ver sales.controller.ts)
export function paymentsFromOrder(paymentMethod: string | null, totalAmount?: number, changeAmount = 0): PaymentSegment[] {
  if (!paymentMethod) return [{ method: "money", amount: 0 }];
  // Com o total do pedido, ajusta formas desatualizadas (valor digitado antes de mudar o total),
  // senão a SEFAZ rejeita "Total dos pagamentos menor que o total da nota".
  const pm = totalAmount != null ? normalizePaymentMethodString(paymentMethod, totalAmount, changeAmount) : paymentMethod;
  return pm.split("|").map((seg) => {
    const [methodPart, amountStr] = seg.split(":");
    const method = methodPart.split("-")[0] ?? "money";
    return { method, amount: parseFloat(amountStr ?? "0") || 0 };
  });
}

export function ensureDir(dir: string) {
  fs.mkdirSync(dir, { recursive: true });
}

// A SEFAZ valida GTIN contra a tabela real de prefixos GS1 alocados, não só o dígito
// verificador — um EAN de fábrica legítimo (impresso na embalagem, dígito verificador
// correto) ainda pode cair nessa rejeição se o prefixo não constar na base dela. Como
// não há como validar isso antecipadamente sem essa mesma base, a saída é detectar essa
// rejeição específica e reemitir automaticamente uma vez tratando o item como sem GTIN.
function isGtinPrefixRejection(xMotivo: string | null): boolean {
  return !!xMotivo && /gtin.*prefixo|cean.*prefixo/i.test(xMotivo);
}

// CPF/CNPJ com dígitos verificadores corretos? Documento inválido nem deve ir para a SEFAZ.
export function isValidCpfCnpj(raw: string | undefined | null): boolean {
  const d = (raw ?? "").replace(/\D/g, "");
  if (!/^\d+$/.test(d) || /^(\d)+$/.test(d)) return false;
  const check = (digits: number[], weights: number[]) => {
    const sum = digits.reduce((acc, n, i) => acc + n * weights[i], 0);
    const r = sum % 11;
    return r < 2 ? 0 : 11 - r;
  };
  const nums = d.split("").map(Number);
  if (d.length === 11) {
    const d1 = check(nums.slice(0, 9), [10, 9, 8, 7, 6, 5, 4, 3, 2]);
    const d2 = check(nums.slice(0, 9).concat(d1), [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
    return nums[9] === d1 && nums[10] === d2;
  }
  if (d.length === 14) {
    const d1 = check(nums.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
    const d2 = check(nums.slice(0, 12).concat(d1), [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
    return nums[12] === d1 && nums[13] === d2;
  }
  return false;
}

// Rejeição por causa do destinatário (ex.: cStat 181 "CNPJ do destinatário não cadastrado
// na Receita Federal"): a base da SEFAZ às vezes não reconhece um CPF/CNPJ real e válido.
// Na NFC-e o destinatário é opcional (só serve a programas como a Nota Fiscal Paulista),
// então a venda não pode ficar sem nota por causa dele.
function isDestinatarioRejection(xMotivo: string | null | undefined): boolean {
  return !!xMotivo && /destinat[aá]rio/i.test(xMotivo);
}

/**
 * Emite a NFC-e do pedido e, ao TERMINAR (autorizada, rejeitada ou com erro), avisa as telas abertas (evento "nfce:changed").
 * Antes o servidor só avisava quando a emissão COMEÇAVA: a tela ficava em "Processando" até recarregar a página.
 */
export type EmitirNfceOpts = {
  /** O operador aceitou, de forma explícita, emitir SEM o CPF/CNPJ do cliente como destinatário. */
  semDestinatario?: boolean;
};

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export async function emitirNfce(orderId: number, opts: EmitirNfceOpts = {}): Promise<void> {
  try {
    await emitirNfceCore(orderId, opts);
  } finally {
    try {
      const o = await prisma.order.findUnique({ where: { id: orderId }, select: { tenant_id: true } });
      if (o) emitToTenant(o.tenant_id, "nfce:changed", { orderId });
    } catch { /* aviso é opcional: nunca derruba a emissão */ }
  }
}

async function emitirNfceCore(orderId: number, opts: EmitirNfceOpts = {}): Promise<void> {
  const { order, itemError } = await loadFiscalOrder(orderId);
  if (!order) return;

  const issuerOfNote = (await prisma.nfceInvoice.findUnique({ where: { order_id: orderId }, select: { issuer_id: true } }))?.issuer_id ?? null;
  const tenantRaw = await fiscalTenant(order.tenant_id, issuerOfNote); // dados fiscais do CNPJ desta nota
  const tenant = tenantRaw ? await withIssuerAddress(tenantRaw, issuerOfNote) : tenantRaw; // endereço do emitente = o do CNPJ da nota, se tiver
  if (!tenant) return;
  tenant.nfce_cert_password = decryptSecret(tenant.nfce_cert_password);
  tenant.nfce_csc_token = decryptSecret(tenant.nfce_csc_token);
  tenant.nfce_csc_token_homologacao = decryptSecret(tenant.nfce_csc_token_homologacao);
  tenant.nfce_csc_token_producao = decryptSecret(tenant.nfce_csc_token_producao);

  const invoice = await prisma.nfceInvoice.findUnique({ where: { order_id: orderId } });
  if (!invoice) return;

  // NFC-e é nota de PRODUTO. Pedido só de serviços não tem nenhum item (<det>) e o XML seria
  // recusado pela SEFAZ com "Falha no Schema XML do lote de NFe" — sem explicar nada ao operador.
  // Não envia nada: grava um motivo claro (serviço vai na NFS-e).
  if (order.items.length === 0) {
    await prisma.nfceInvoice.update({
      where: { id: invoice.id },
      data: {
        status: "rejected",
        rejection_code: itemError ? "itens-orcamento" : "sem-itens",
        rejection_reason: itemError ??
          "Este pedido não tem produtos (é só de serviços). A NFC-e é para produtos — emita a NFS-e (aba NFS-e (Serviços)).",
        last_attempt_at: new Date(),
      },
    });
    return;
  }

  await prisma.nfceInvoice.update({
    where: { id: invoice.id },
    data: { status: "processing", attempts: { increment: 1 }, last_attempt_at: new Date() },
  });

  // Retorna o xMotivo quando a SEFAZ rejeitou a nota (para o chamador decidir se vale
  // tentar de novo), ou null quando autorizou. Lança em falha de infraestrutura/conexão.
  async function attemptEmission(forceNoGtin: boolean, forceNoDest = false): Promise<string | null> {
    if (!tenant.nfce_cert_path || !tenant.nfce_cert_password) {
      throw new Error("Certificado digital A1 não configurado para esta loja (Configurações > Dados Fiscais).");
    }
    // CSC não é mais exigido pra EMITIR — o QR Code agora é v3 (ver qrcode.ts), que não
    // usa CSC/hash em emissão normal (tpEmis=1, síncrona). Continua sendo útil ter um
    // CSC cadastrado por outros motivos administrativos da SEFAZ, mas a ausência dele
    // não bloqueia mais a nota.

    const payments = paymentsFromOrder(order.payment_method, Number(order.total_amount), Number(order.change_amount) || 0);
    const numero = invoice.number;
    const serie = invoice.series;

    // CPF/CNPJ do destinatário na nota (ex.: "Nota Fiscal Paulista" e programas estaduais
    // equivalentes) — prioriza o documento avulso digitado na venda; se não houver, usa o
    // documento do cliente cadastrado vinculado ao pedido.
    let customerDocument = order.customer_document ?? undefined;
    let customerName: string | undefined;
    if (order.customer_id) {
      const customer = await prisma.customer.findUnique({
        where: { id: order.customer_id },
        select: { document: true, name: true, legal_name: true },
      });
      if (!customerDocument) customerDocument = customer?.document ?? undefined;
      // Preferir a razão social (preenchida ao buscar o CNPJ na Receita) sobre o
      // nome/apelido cadastrado manualmente, que pode estar incompleto (ex.:
      // "UNIMED SEDE" em vez de "UNIMED DE TATUI COOPERATIVA DE TRABALHO MEDICO").
      customerName = customer?.legal_name || customer?.name || undefined;
    }

    // Documento inválido, ou reemissão depois de a SEFAZ recusar o destinatário: segue sem
    // identificar o consumidor (NFC-e permite), em vez de travar a nota.
    // Guarda o documento/nome originais: mesmo sem o grupo <dest>, o cliente continua
    // aparecendo no XML (informações complementares) e no cupom.
    const originalDocument = customerDocument;
    // Documento inválido: NÃO emite escondido. Só segue sem ele se o operador pediu isso de forma explícita.
    if (customerDocument && !forceNoDest && !isValidCpfCnpj(customerDocument)) {
      await prisma.nfceInvoice.update({
        where: { id: invoice.id },
        data: {
          status: "rejected",
          rejection_code: "destinatario-invalido",
          rejection_reason:
            `O CPF/CNPJ informado para o cliente (${formatCpfCnpjDanfe(customerDocument)}) é inválido, então a nota NÃO foi emitida. ` +
            "Corrija o documento no cadastro do cliente ou da venda, ou escolha \"Emitir sem identificar o cliente\".",
          last_attempt_at: new Date(),
        },
      });
      return "__bloqueada__";
    }
    if (customerDocument && forceNoDest) {
      console.warn(`[emitirNfce] emitindo sem destinatário (pedido do operador) — order=${orderId}`);
      customerDocument = undefined;
    }
    // Sem <dest> não há onde levar o nome do cliente no XML — vai em infAdic/infCpl.
    const customerInfo = !customerDocument && (customerName || originalDocument)
      ? `CONSUMIDOR: ${customerName ?? ""} ${originalDocument ? formatCpfCnpjDanfe(originalDocument) : ""}`.replace(/\s+/g, " ").trim()
      : undefined;

    // Item avulso (vendido sem produto no catálogo, ver sales.controller.ts) não tem
    // Product real — monta um "product-like" sintético com os mesmos fallbacks fiscais
    // já usados hoje para produtos com cadastro fiscal incompleto (NCM/CFOP/CSOSN/CST/
    // PIS/COFINS), aplicados de propósito aqui em vez de por ausência de cadastro.
    const itemsForXml = order.items.map((item) => ({
      ...item,
      product: item.product
        ? (forceNoGtin ? { ...item.product, barcode: null } : item.product)
        : ({
          name: item.name || "Item avulso",
          sku: null,
          barcode: null,
          ncm: item.ncm || "00000000",
          cest: null,
          cfop: "5102",
          unidade_comercial: "UN",
          unidade_tributavel: "UN",
          origem: 0,
          csosn: "102",
          cst_icms: "00",
          icms_aliquota: null,
          pis_cst: "07",
          cofins_cst: "07",
        } as Product),
    }));

    const { chaveAcesso, xml } = buildNfceXml({
      tenant,
      order,
      items: itemsForXml,
      payments,
      numero,
      serie,
      customerDocument,
      customerName,
      customerInfo,
    });

    const cert = loadPfx(tenant.nfce_cert_path, tenant.nfce_cert_password);
    const signedXmlWithDecl = await assinarNfceAsync(xml, chaveAcesso, cert);
    // assinarNfce (via xml-crypto) preserva a declaração XML ("<?xml version=...?>") do
    // documento original — válida como início de um XML "solto", mas ilegal no meio de
    // outro elemento. Embutir isso dentro de <enviNFe> quebra o parsing do envelope SOAP
    // inteiro (documento com 2 declarações XML), fazendo o IIS/ASP.NET da SEFAZ rejeitar
    // com HTTP 400 e corpo TOTALMENTE VAZIO — nem chega a gerar um retorno SOAP com
    // cStat/xMotivo, porque o parser XML falha antes disso.
    let signedXml = signedXmlWithDecl.replace(/^<\?xml[^?]*\?>/, "");

    const environment = tenant.nfce_environment === "producao" ? "producao" : "homologacao";

    // A SEFAZ exige a tag infNFeSupl (QR Code) dentro de <NFe>, como irmã de <infNFe> —
    // sem ela a nota é rejeitada com cStat 394 "Nota Fiscal sem a informação do QR-Code".
    // Inserida DEPOIS de assinar: infNFeSupl não faz parte do que a assinatura cobre
    // (a Reference da assinatura aponta só pro Id de infNFe), então isso não invalida a
    // assinatura — mesma abordagem usada no cardapio-delivery.
    const qrCodeUrlForXml = buildQrCodeUrl({ chaveAcesso, environment });
    const urlChave = buildUrlChave(environment);
    const infNFeSupl = `<infNFeSupl><qrCode><![CDATA[${qrCodeUrlForXml}]]></qrCode><urlChave>${urlChave}</urlChave></infNFeSupl>`;
    signedXml = signedXml.replace("</infNFe>", `</infNFe>${infNFeSupl}`);

    const soapBody =
      `<nfeDadosMsg xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeAutorizacao4">` +
      `<enviNFe versao="4.00" xmlns="http://www.portalfiscal.inf.br/nfe">` +
      `<idLote>${Date.now()}</idLote><indSinc>1</indSinc>${signedXml}</enviNFe>` +
      `</nfeDadosMsg>`;

    const result = await callSefazSoap({
      environment,
      service: "autorizacao",
      soapBody,
      pfxPath: tenant.nfce_cert_path,
      pfxPassword: tenant.nfce_cert_password,
      timeoutMs: env.nfceTimeoutMs,
    });

    if (!result.ok) {
      console.error(
        `[emitirNfce] SEFAZ rejeitou — status=${result.statusCode} tenant=${tenant.id} order=${orderId} env=${environment}`,
        result.error || result.rawResponse?.slice(0, 1000) || "(sem corpo)",
      );
      // Uma página de erro do IIS (em vez de um retorno SOAP com cStat/xMotivo) indica
      // rejeição de infraestrutura/credenciamento da SEFAZ, não um problema de dados da
      // nota — mensagem genérica de "falha de comunicação" seria enganosa aqui.
      const isInfraFailure = !result.error && result.rawResponse && /<html/i.test(result.rawResponse);
      throw new Error(
        isInfraFailure
          ? `A SEFAZ-SP recusou a conexão (HTTP ${result.statusCode}), sem retornar um erro de validação da nota. ` +
            "Causa mais comum: o CNPJ/certificado ainda não está credenciado para emissão de NFC-e junto à SEFAZ-SP " +
            "(credenciamento feito no Posto Fiscal ou no portal da Sefaz-SP, é anterior e separado do certificado digital)."
          : (result.error || `Falha na comunicação com a SEFAZ (HTTP ${result.statusCode})`),
      );
    }

    const cStat = extractProtTag(result.rawResponse, "cStat");
    const xMotivo = extractProtTag(result.rawResponse, "xMotivo");
    const protNFe = extractProtTag(result.rawResponse, "nProt");

    // cStat 100 = Autorizado o uso da NF-e
    if (cStat !== "100") {
      // Salva o XML mesmo rejeitado — antes ele só era gravado em disco quando
      // autorizado, então uma rejeição de schema/estrutura (ex.: cStat 225)
      // não deixava rastro nenhum pra diagnosticar depois (o log do console
      // some quando o PM2 gira os arquivos de log). Diretório separado de
      // "rejected" pra nunca ser confundido com XML autorizado de verdade.
      try {
        const monthDir = `${order.created_at.getFullYear()}${String(order.created_at.getMonth() + 1).padStart(2, "0")}`;
        const dir = path.join(env.nfceXmlDir, String(tenant.id), "rejected", monthDir);
        ensureDir(dir);
        const rejectedXmlPath = path.join(dir, `${chaveAcesso || `order-${orderId}-${Date.now()}`}-rejected.xml`);
        fs.writeFileSync(rejectedXmlPath, signedXmlWithDecl, "utf-8");
      } catch (writeErr) {
        console.error(`[emitirNfce] falha ao salvar XML rejeitado — order=${orderId}:`, writeErr);
      }

      await prisma.nfceInvoice.update({
        where: { id: invoice.id },
        data: {
          status: "rejected",
          rejection_code: cStat ?? "sem-retorno",
          rejection_reason: xMotivo ?? "SEFAZ não retornou motivo",
        },
      });
      return xMotivo;
    }

    // Autorizada — salva XML, gera QR Code e DANFE
    const monthDir = `${order.created_at.getFullYear()}${String(order.created_at.getMonth() + 1).padStart(2, "0")}`;
    const dir = path.join(env.nfceXmlDir, String(tenant.id), monthDir);
    ensureDir(dir);

    // Salva com a declaração XML (correta pra um arquivo .xml autônomo em disco) — só o
    // envelope SOAP precisa da versão sem declaração (ver comentário acima).
    const xmlPath = path.join(dir, `${chaveAcesso}-nfce.xml`);
    fs.writeFileSync(xmlPath, signedXmlWithDecl, "utf-8");

    const qrCodeUrl = qrCodeUrlForXml;

    const paymentLabels: Record<string, string> = { money: "Dinheiro", pix: "PIX", debit: "Débito", credit: "Crédito", crediario: "Crediário" };
    const paymentSummary = payments.map((p) => `${paymentLabels[p.method] ?? p.method}: R$ ${p.amount.toFixed(2)}`).join(" + ");

    // customerName já foi buscado acima (mesma prioridade de customerDocument, usada
    // também no XML) — se ausente, o cupom identifica como consumidor não identificado.
    const customerLabel = customerDocument
      ? `CONSUMIDOR: ${customerName ?? ""} ${formatCpfCnpjDanfe(customerDocument)}`.trim()
      : customerInfo ?? "CONSUMIDOR NÃO IDENTIFICADO";

    // logo_url é sempre um path relativo tipo "/uploads/logos/<tenant>/<arquivo>",
    // resolvido dentro de public/ — mesmo padrão de nfse/emitir.ts.
    let logoBuffer: Buffer | null = null;
    if (tenant.logo_url?.startsWith("/uploads/")) {
      try {
        logoBuffer = fs.readFileSync(path.join(process.cwd(), "public", tenant.logo_url));
      } catch {
        logoBuffer = null;
      }
    }

    const danfeInput: DanfeInput = {
      receiptFooter: getReceiptFooter(tenant.policies),
      storeName: tenant.razao_social || tenant.name,
      storeDocument: `CNPJ: ${tenant.document ?? ""}`,
      storeStateRegistration: tenant.inscricao_estadual,
      storeAddress: [tenant.address_street, tenant.address_number, tenant.address_city, tenant.address_state].filter(Boolean).join(", "),
      logoBuffer,
      receiptLogo: isReceiptLogoEnabled(tenant.policies),
      chaveAcesso,
      numero,
      serie,
      emittedAt: new Date(),
      environment: environment === "producao" ? "producao" : "homologacao",
      protocol: protNFe,
      items: itemsForXml.map((item, idx) => ({
        // mesmo código que vai no XML (cProd); item avulso usa AVULSO<n> em vez de "—"
        code: item.product.barcode || item.product.sku || (item.product.id != null ? String(item.product.id) : `AVULSO${idx + 1}`),
        name: item.product.name,
        quantity: item.quantity,
        unit: item.product.unidade_comercial,
        unitPrice: Number(item.unit_price),
        total: Number(item.unit_price) * item.quantity,
      })),
      totalAmount: Number(order.total_amount),
      // Igual ao rateio de vOutro no XML (xmlBuilder.ts) — se o pedido não tem
      // surcharge_amount salvo (vendas antigas, antes desse campo existir),
      // reconstitui pela diferença entre o total e a soma dos itens/desconto.
      surchargeAmount: order.surcharge_amount != null
        ? Number(order.surcharge_amount)
        : Math.max(0, Math.round((Number(order.total_amount) - (Number(order.gross_amount ?? order.total_amount) - Number(order.discount_amount ?? 0))) * 100) / 100),
      // Recalculado da diferença real entre pagamentos e total — não depende só de
      // order.change_amount (pode estar null se o payload da venda não trouxe esse
      // campo), mesma lógica usada em xmlBuilder.ts pro vTroco do XML.
      changeAmount: (() => {
        const paidTotal = payments.reduce((sum, p) => sum + p.amount, 0);
        const change = Math.round((paidTotal - Number(order.total_amount)) * 100) / 100;
        return change > 0 ? change : (order.change_amount ? Number(order.change_amount) : null);
      })(),
      qrCodeUrl,
      paymentSummary,
      customerLabel,
    };

    const danfeBuffer = await generateDanfePdf(danfeInput);
    const danfePath = path.join(dir, `${chaveAcesso}-danfe.pdf`);
    fs.writeFileSync(danfePath, danfeBuffer);

    // Documento A4 formal — o que o botão "DANFE" na tela e o envio por WhatsApp
    // de fato servem (ver nfce.controller.ts). O cupom 80mm acima continua
    // gerado e salvo, mas sem exposição na UI.
    const danfeA4Buffer = await generateDanfeA4Pdf(danfeInput);
    const danfeA4Path = path.join(dir, `${chaveAcesso}-danfe-a4.pdf`);
    fs.writeFileSync(danfeA4Path, danfeA4Buffer);

    await prisma.nfceInvoice.update({
      where: { id: invoice.id },
      data: {
        status: "authorized",
        access_key: chaveAcesso,
        protocol: protNFe,
        authorized_at: new Date(),
        xml_path: xmlPath,
        danfe_path: danfePath,
        danfe_a4_path: danfeA4Path,
        qrcode_url: qrCodeUrl,
        rejection_code: null,
        rejection_reason: null,
      },
    });
    return null;
  }

  try {
    const noDest = !!opts.semDestinatario;
    let xMotivo = await attemptEmission(false, noDest);
    let noGtin = false;
    if (xMotivo && isGtinPrefixRejection(xMotivo)) {
      console.warn(`[emitirNfce] retry sem GTIN — tenant=${tenant.id} order=${orderId} motivo="${xMotivo}"`);
      noGtin = true;
      xMotivo = await attemptEmission(true, noDest);
    }
    if (xMotivo && xMotivo !== "__bloqueada__" && !noDest && isDestinatarioRejection(xMotivo)) {
      // A base de cadastro da SEFAZ às vezes recusa um CNPJ válido de forma passageira (visto na
      // nota 39 da MVS). Tenta de novo COM o destinatário antes de desistir — nunca emite sem ele
      // por conta própria: se continuar recusando, avisa o operador e ele decide.
      for (const waitMs of [4000, 10000]) {
        console.warn(`[emitirNfce] SEFAZ recusou o destinatário — nova tentativa em ${waitMs / 1000}s — tenant=${tenant.id} order=${orderId} motivo="${xMotivo}"`);
        await sleep(waitMs);
        xMotivo = await attemptEmission(noGtin, false);
        if (!xMotivo || !isDestinatarioRejection(xMotivo)) break;
      }
      if (xMotivo && isDestinatarioRejection(xMotivo)) {
        await prisma.nfceInvoice.update({
          where: { id: invoice.id },
          data: {
            status: "rejected",
            rejection_code: "destinatario",
            rejection_reason:
              `A SEFAZ recusou o CPF/CNPJ do cliente (${xMotivo}). A nota NÃO foi emitida. ` +
              "Tente de novo em alguns minutos, ou escolha \"Emitir sem identificar o cliente\".",
          },
        });
      }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[emitirNfce] erro — tenant=${tenant.id} order=${orderId}:`, err);
    await prisma.nfceInvoice.update({
      where: { id: invoice.id },
      data: { status: "error", rejection_reason: message },
    });
  }
}
