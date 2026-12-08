import { issuerClause } from "../utils/issuers";
import { issuerForNew } from "../utils/issuers";
import type { Request, Response } from "express";

import { prisma } from "../config/prisma";
import type { AuthenticatedRequest } from "../types/auth";
import { parsePaymentMethod, reconcileSegmentsToTotal } from "../utils/payment-method";
import { emitToTenant } from "../services/realtime.service";
import { sendDailySalesReport } from "../services/whatsapp.service";

function getTenantId(req: Request) {
  return (req as AuthenticatedRequest).user.tenantId;
}

function getUserId(req: Request) {
  return (req as AuthenticatedRequest).user.userId;
}

// Recalcula o resumo financeiro (esperado/contado/diferença por forma de pagamento)
// de uma sessão de caixa a partir dos pedidos e pagamentos de dívida vinculados a ela
// — usado tanto ao fechar o caixa quanto para RE-calcular uma sessão já fechada depois
// que um pedido dela é cancelado/excluído (sem isso, cancelar uma venda em dinheiro
// não tira o valor do "esperado" de uma sessão que já foi fechada, deixando a
// diferença do fechamento desatualizada/errada para sempre).
export async function recalculateCashSessionSummary(tenantId: number, sessionId: number) {
  const session = await prisma.cashSession.findFirst({ where: { id: sessionId, tenant_id: tenantId } });
  if (!session) return null;

  const orders = await prisma.order.findMany({
    where: { tenant_id: tenantId, cash_session_id: sessionId, status: "completed" },
    select: { payment_method: true, fee_amount: true, change_amount: true, total_amount: true },
  });
  const debtPayments = await prisma.customerDebtPayment.findMany({
    where: { tenant_id: tenantId, cash_session_id: sessionId },
    select: { payment_method: true, amount: true, fee_amount: true },
  });

  const totals: Record<string, number> = {};
  const fees: Record<string, number> = {};
  let moneySales = 0;
  let moneyDebtPayments = 0;
  for (const order of orders) {
    // reconcileSegmentsToTotal: corrige formas com valor desatualizado (desconto dado depois de preencher).
    const segs = reconcileSegmentsToTotal(
      parsePaymentMethod(order.payment_method ?? "money", Number(order.total_amount), Number(order.change_amount) || 0).filter((seg) => seg.amount > 0),
      Number(order.total_amount), Number(order.change_amount) || 0,
    );
    const orderGross = segs.reduce((sum, seg) => sum + seg.amount, 0);
    const orderFee = Number(order.fee_amount) || 0;
    const changeAmount = Number(order.change_amount) || 0;
    let changeToApply = changeAmount;
    for (const seg of segs) {
      let segAmount = seg.amount;
      if (seg.method === "money" && changeToApply > 0) {
        const applied = Math.min(changeToApply, segAmount);
        segAmount -= applied;
        changeToApply -= applied;
      }
      totals[seg.method] = (totals[seg.method] ?? 0) + segAmount;
      if (seg.method === "money") moneySales += segAmount;
      if (seg.method !== "money" && orderFee > 0 && orderGross > 0) {
        fees[seg.method] = (fees[seg.method] ?? 0) + orderFee * (seg.amount / orderGross);
      }
    }
  }
  for (const dp of debtPayments) {
    const method = dp.payment_method || "money";
    const amount = Number(dp.amount) || 0;
    const fee = Number(dp.fee_amount) || 0;
    totals[method] = (totals[method] ?? 0) + amount;
    if (method === "money") moneyDebtPayments += amount;
    if (method !== "money" && fee > 0) {
      fees[method] = (fees[method] ?? 0) + fee;
    }
  }

  const openingAmount = Number(session.opening_amount);
  const moneyExpected = Math.round((openingAmount + (totals.money ?? 0)) * 100) / 100;
  // Sessão ainda aberta não tem "contado" definido ainda — mantém null (só existe
  // depois que o operador fecha o caixa e informa o valor contado na gaveta).
  const counted = session.counted_amount !== null ? Number(session.counted_amount) : null;
  const difference = counted !== null ? Math.round((counted - moneyExpected) * 100) / 100 : null;

  const existingBreakdown = (session.payment_breakdown as Record<string, any>) ?? {};
  const paymentBreakdown: Record<string, { expected: number; counted?: number; difference?: number; fee?: number; net?: number; sales_amount?: number; debt_payment_amount?: number }> = {
    money: {
      expected: moneyExpected,
      sales_amount: Math.round(moneySales * 100) / 100,
      debt_payment_amount: Math.round(moneyDebtPayments * 100) / 100,
      ...(counted !== null ? { counted, difference: difference! } : {}),
    },
  };
  for (const method of Object.keys(totals)) {
    if (method === "money") continue;
    const expected = Math.round(totals[method] * 100) / 100;
    const fee = Math.round((fees[method] ?? 0) * 100) / 100;
    const countedForMethod = existingBreakdown[method]?.counted;
    paymentBreakdown[method] = {
      expected,
      fee: fee > 0 ? fee : undefined,
      net: fee > 0 ? Math.round((expected - fee) * 100) / 100 : undefined,
      ...(countedForMethod !== undefined
        ? { counted: countedForMethod, difference: Math.round((countedForMethod - expected) * 100) / 100 }
        : {}),
    };
  }

  const updated = await prisma.cashSession.update({
    where: { id: sessionId },
    data: {
      expected_amount: moneyExpected,
      ...(session.status === "closed" ? { difference_amount: difference } : {}),
      payment_breakdown: paymentBreakdown,
    },
  });

  emitToTenant(tenantId, "cash-session:changed", { cashSessionId: sessionId });
  return updated;
}

export async function getCurrentCashSession(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const userId = getUserId(req);

    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { require_cash_session: true },
    });

    const session = await prisma.cashSession.findFirst({
      where: { tenant_id: tenantId, opened_by_id: userId, status: "open" },
      orderBy: { opened_at: "desc" },
    });

    res.json({ requireCashSession: !!tenant?.require_cash_session, session });
  } catch (err) {
    console.error("[getCurrentCashSession] error:", err);
    res.status(500).json({ error: "Falha ao consultar sessão de caixa" });
  }
}

export async function openCashSession(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const userId = getUserId(req);
    const { openingAmount, openingNote } = req.body as { openingAmount: number; openingNote?: string };

    const existing = await prisma.cashSession.findFirst({
      where: { tenant_id: tenantId, opened_by_id: userId, status: "open" },
      select: { id: true },
    });
    if (existing) {
      res.status(409).json({ error: "Você já possui um caixa aberto." });
      return;
    }

    const user = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
    const issuerId = await issuerForNew(req, tenantId);

    // Um caixa por dia: se este operador já abriu e fechou o caixa HOJE, reabre a mesma sessão em vez de criar
    // outra — vendas, sangrias e recebimentos do dia ficam todos numa sessão só, e o histórico não duplica.
    // O fechamento recalcula esperado/diferença sobre TODOS os pedidos da sessão. O fundo inicial original é mantido.
    const todayYmd = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date());
    const startOfToday = new Date(`${todayYmd}T00:00:00-03:00`);
    const sameDay = await prisma.cashSession.findFirst({
      where: { tenant_id: tenantId, opened_by_id: userId, status: "closed", issuer_id: issuerId ?? null, opened_at: { gte: startOfToday } },
      orderBy: { opened_at: "asc" },
    });
    if (sameDay) {
      const hhmm = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(new Date());
      const reopened = await prisma.cashSession.update({
        where: { id: sameDay.id },
        data: {
          status: "open",
          closed_at: null, closed_by_id: null, closed_by_name: null,
          counted_amount: null, expected_amount: null, difference_amount: null,
          closing_note: null,
          opening_note: [sameDay.opening_note, `Caixa reaberto às ${hhmm} (mesmo dia)`].filter(Boolean).join(" · "),
        },
      });
      await prisma.$executeRaw`UPDATE cash_sessions SET payment_breakdown = NULL WHERE id = ${sameDay.id}`;
      emitToTenant(tenantId, "cash-session:changed", { cashSessionId: reopened.id });
      res.status(200).json({ session: { ...reopened, payment_breakdown: null }, reopened: true });
      return;
    }

    const session = await prisma.cashSession.create({
      data: {
        tenant_id: tenantId, issuer_id: issuerId,
        opened_by_id: userId,
        opened_by_name: user?.name ?? "Operador",
        opening_amount: Number(openingAmount) || 0,
        opening_note: openingNote ?? null,
        status: "open",
      },
    });

    emitToTenant(tenantId, "cash-session:changed", { cashSessionId: session.id });
    res.status(201).json({ session });
  } catch (err) {
    console.error("[openCashSession] error:", err);
    res.status(500).json({ error: "Falha ao abrir caixa" });
  }
}

export async function closeCashSession(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const userId = getUserId(req);
    const id = Number(req.params.id);
    const { countedAmount, countedBreakdown, closingNote } = req.body as {
      countedAmount: number;
      countedBreakdown?: Record<string, number>;
      closingNote?: string;
    };

    const session = await prisma.cashSession.findFirst({
      where: { id, tenant_id: tenantId, opened_by_id: userId, status: "open" },
    });
    if (!session) {
      res.status(404).json({ error: "Sessão de caixa não encontrada ou já fechada." });
      return;
    }

    const orders = await prisma.order.findMany({
      where: { tenant_id: tenantId, cash_session_id: id, status: "completed" },
      select: { payment_method: true, fee_amount: true, change_amount: true, total_amount: true },
    });

    // Pagamentos de dívida (crediário) recebidos dentro desta sessão de caixa — cada
    // linha já é 1 segmento de forma de pagamento com sua própria taxa calculada (ver
    // customers.controller.ts registerDebtPaymentMulti), então soma direto, sem
    // precisar ratear como é feito abaixo para Order (que agrega N segmentos num único
    // fee_amount por pedido).
    const debtPayments = await prisma.customerDebtPayment.findMany({
      where: { tenant_id: tenantId, cash_session_id: id },
      select: { payment_method: true, amount: true, fee_amount: true },
    });

    const totals: Record<string, number> = {};
    const fees: Record<string, number> = {};
    let moneySales = 0;
    let moneyDebtPayments = 0;
    for (const order of orders) {
      // reconcileSegmentsToTotal: corrige formas com valor desatualizado (desconto dado depois de preencher).
      const segs = reconcileSegmentsToTotal(
        parsePaymentMethod(order.payment_method ?? "money", Number(order.total_amount), Number(order.change_amount) || 0).filter((seg) => seg.amount > 0),
        Number(order.total_amount), Number(order.change_amount) || 0,
      );
      const orderGross = segs.reduce((sum, seg) => sum + seg.amount, 0);
      const orderFee = Number(order.fee_amount) || 0;
      // O segmento "money" guarda o valor RECEBIDO do cliente (ex.: cliente paga R$20
      // numa compra de R$5,99), não o que fica na gaveta — sem subtrair o troco aqui,
      // o "esperado em dinheiro" do fechamento de caixa ficava inflado por todo troco
      // dado no dia, gerando uma diferença negativa gigante e falsa (bug real visto em
      // produção: sessão com 484,90 esperado vs 190,80 contado, quando o esperado
      // correto — descontando troco — era 420,38).
      const changeAmount = Number(order.change_amount) || 0;
      let changeToApply = changeAmount;
      for (const seg of segs) {
        let segAmount = seg.amount;
        if (seg.method === "money" && changeToApply > 0) {
          const applied = Math.min(changeToApply, segAmount);
          segAmount -= applied;
          changeToApply -= applied;
        }
        totals[seg.method] = (totals[seg.method] ?? 0) + segAmount;
        if (seg.method === "money") moneySales += segAmount;
        // fee_amount é gravado por pedido, não por forma de pagamento — em venda
        // com pagamento misto (ex.: metade PIX, metade crédito), rateia a taxa
        // do pedido proporcionalmente ao valor de cada segmento. Dinheiro nunca
        // tem taxa de maquininha, mesmo que aponte pra cá por engano. O rateio usa o
        // valor bruto original do segmento (orderGross), não o líquido pós-troco.
        if (seg.method !== "money" && orderFee > 0 && orderGross > 0) {
          fees[seg.method] = (fees[seg.method] ?? 0) + orderFee * (seg.amount / orderGross);
        }
      }
    }
    for (const dp of debtPayments) {
      const method = dp.payment_method || "money";
      const amount = Number(dp.amount) || 0;
      const fee = Number(dp.fee_amount) || 0;
      totals[method] = (totals[method] ?? 0) + amount;
      if (method === "money") moneyDebtPayments += amount;
      if (method !== "money" && fee > 0) {
        fees[method] = (fees[method] ?? 0) + fee;
      }
    }

    const openingAmount = Number(session.opening_amount);
    const moneyExpected = Math.round((openingAmount + (totals.money ?? 0)) * 100) / 100;
    const counted = Math.round((Number(countedAmount) || 0) * 100) / 100;
    const difference = Math.round((counted - moneyExpected) * 100) / 100;

    const paymentBreakdown: Record<string, { expected: number; counted?: number; difference?: number; fee?: number; net?: number; sales_amount?: number; debt_payment_amount?: number }> = {
      money: {
        expected: moneyExpected,
        counted,
        difference,
        sales_amount: Math.round(moneySales * 100) / 100,
        debt_payment_amount: Math.round(moneyDebtPayments * 100) / 100,
      },
    };
    for (const method of Object.keys(totals)) {
      if (method === "money") continue;
      const expected = Math.round(totals[method] * 100) / 100;
      const fee = Math.round((fees[method] ?? 0) * 100) / 100;
      const countedForMethod = countedBreakdown?.[method];
      paymentBreakdown[method] = {
        expected,
        fee: fee > 0 ? fee : undefined,
        net: fee > 0 ? Math.round((expected - fee) * 100) / 100 : undefined,
        ...(countedForMethod !== undefined
          ? { counted: countedForMethod, difference: Math.round((countedForMethod - expected) * 100) / 100 }
          : {}),
      };
    }

    const user = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } });

    const updated = await prisma.cashSession.update({
      where: { id },
      data: {
        status: "closed",
        closed_by_id: userId,
        closed_by_name: user?.name ?? "Operador",
        closed_at: new Date(),
        counted_amount: counted,
        expected_amount: moneyExpected,
        difference_amount: difference,
        payment_breakdown: paymentBreakdown,
        closing_note: closingNote ?? null,
      },
    });

    emitToTenant(tenantId, "cash-session:changed", { cashSessionId: updated.id });
    // Resumo de vendas do dia por WhatsApp (se a loja ligou) — nunca atrapalha o fechamento.
    sendDailySalesReport(tenantId).catch((e) => console.error("[dailySalesReport]", e instanceof Error ? e.message : e));
    res.json({ session: updated });
  } catch (err) {
    console.error("[closeCashSession] error:", err);
    res.status(500).json({ error: "Falha ao fechar caixa" });
  }
}

/**
 * Fecha uma sessão de caixa ABERTA em nome do Sistema (caixa esquecido aberto, operador ausente…): o valor
 * contado é lançado igual ao esperado em dinheiro, então a diferença fecha em zero, e a nota do fechamento
 * registra quem pediu, quando e por quê. Devolve null se a sessão não existir/já estiver fechada.
 */
export async function closeCashSessionBySystem(tenantId: number, sessionId: number, opts: { requestedBy: string; reason: string }) {
  const session = await prisma.cashSession.findFirst({ where: { id: sessionId, tenant_id: tenantId, status: "open" } });
  if (!session) return null;

  // recalcula o esperado a partir das vendas da sessão (mesma regra do fechamento normal)
  const summary = await recalculateCashSessionSummary(tenantId, sessionId);
  const expected = Number(summary?.expected_amount ?? session.opening_amount);

  const when = new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const note = `[Fechado pelo Sistema em ${when} a pedido de ${opts.requestedBy}: valor contado lançado igual ao esperado em dinheiro (R$ ${expected.toFixed(2).replace(".", ",")}). Motivo: ${opts.reason.slice(0, 300)}]`;

  await prisma.cashSession.update({
    where: { id: sessionId },
    data: {
      status: "closed",
      closed_by_id: null,
      closed_by_name: "Sistema",
      closed_at: new Date(),
      counted_amount: expected,
      closing_note: [session.closing_note, note].filter(Boolean).join("\n"),
    },
  });
  // segunda passada: preenche a diferença (zero) e o "contado" de dinheiro no detalhamento por forma de pagamento
  return recalculateCashSessionSummary(tenantId, sessionId);
}

// Rota do administrador: fechar pelo sistema o caixa aberto de qualquer operador da loja.
export async function systemCloseCashSession(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const user = (req as AuthenticatedRequest).user;
    if (user.role !== "admin") {
      res.status(403).json({ error: "Só o administrador pode fechar o caixa de outra pessoa." });
      return;
    }
    const author = await prisma.user.findUnique({ where: { id: user.userId }, select: { name: true } });
    const reason = String((req.body as { reason?: string })?.reason ?? "").trim() || "Caixa deixado aberto — fechado pelo administrador";
    const session = await closeCashSessionBySystem(tenantId, Number(req.params.id), { requestedBy: author?.name ?? "administrador", reason });
    if (!session) {
      res.status(404).json({ error: "Caixa aberto não encontrado (ele pode já ter sido fechado)." });
      return;
    }
    res.json({ session });
  } catch (err) {
    console.error("[systemCloseCashSession] error:", err);
    res.status(500).json({ error: "Falha ao fechar o caixa pelo sistema" });
  }
}

const METHOD_LABELS: Record<string, string> = { money: "Dinheiro", pix: "PIX", debit: "Débito", credit: "Crédito", crediario: "Crediário", boleto: "Boleto" };
const brl = (v: number) => `R$ ${v.toFixed(2).replace(".", ",")}`;

// Correção de um fechamento já feito (operador contou errado, digitou o valor errado…). Só o administrador
// pode: o esperado continua sendo calculado pelas vendas; o que muda é o valor CONTADO (dinheiro e, se
// quiser, as demais formas), com a diferença recalculada. O motivo é obrigatório e a correção fica
// registrada no próprio fechamento (quem, quando, de quanto para quanto), nunca em silêncio.
export async function editCashSessionClosing(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const user = (req as AuthenticatedRequest).user;
    if (user.role !== "admin") {
      res.status(403).json({ error: "Só o administrador pode corrigir um fechamento de caixa." });
      return;
    }
    const id = Number(req.params.id);
    const { countedAmount, countedBreakdown, reason } = req.body as {
      countedAmount?: number;
      countedBreakdown?: Record<string, number | null>;
      reason?: string;
    };

    const motivo = String(reason ?? "").trim();
    if (motivo.length < 3) {
      res.status(400).json({ error: "Informe o motivo da correção." });
      return;
    }
    const validMoney = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 10_000_000;
    if (countedAmount !== undefined && !validMoney(countedAmount)) {
      res.status(400).json({ error: "Valor contado inválido." });
      return;
    }

    const session = await prisma.cashSession.findFirst({ where: { id, tenant_id: tenantId, status: "closed" } });
    if (!session) {
      res.status(404).json({ error: "Fechamento não encontrado (a sessão precisa estar fechada)." });
      return;
    }

    const prevCounted = Number(session.counted_amount ?? 0);
    const nextCounted = countedAmount !== undefined ? Math.round(countedAmount * 100) / 100 : prevCounted;
    const breakdown = { ...((session.payment_breakdown as Record<string, Record<string, unknown>> | null) ?? {}) };

    const changes: string[] = [];
    if (Math.abs(nextCounted - prevCounted) > 0.004) changes.push(`dinheiro contado ${brl(prevCounted)} → ${brl(nextCounted)}`);

    for (const [method, value] of Object.entries(countedBreakdown ?? {})) {
      if (method === "money" || !breakdown[method]) continue; // dinheiro vai em countedAmount; só formas que existem no fechamento
      const before = breakdown[method].counted as number | undefined;
      if (value === null) {
        if (before !== undefined) { delete breakdown[method].counted; delete breakdown[method].difference; changes.push(`${METHOD_LABELS[method] ?? method} contado ${brl(before)} → removido`); }
        continue;
      }
      if (!validMoney(value)) { res.status(400).json({ error: `Valor contado inválido em ${METHOD_LABELS[method] ?? method}.` }); return; }
      const next = Math.round(value * 100) / 100;
      if (before === undefined || Math.abs(next - before) > 0.004) {
        breakdown[method].counted = next;
        changes.push(`${METHOD_LABELS[method] ?? method} contado ${before === undefined ? "—" : brl(before)} → ${brl(next)}`);
      }
    }

    if (changes.length === 0) {
      res.status(400).json({ error: "Nenhum valor foi alterado." });
      return;
    }

    const author = await prisma.user.findUnique({ where: { id: user.userId }, select: { name: true } });
    const when = new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
    const logLine = `[Correção em ${when} por ${author?.name ?? "administrador"}: ${changes.join("; ")}. Motivo: ${motivo.slice(0, 300)}]`;

    await prisma.cashSession.update({
      where: { id },
      data: {
        counted_amount: nextCounted,
        payment_breakdown: breakdown as object,
        closing_note: [session.closing_note, logLine].filter(Boolean).join("\n"),
      },
    });

    // recalcula esperado e diferenças (por forma de pagamento) a partir dos valores contados já corrigidos
    const updated = await recalculateCashSessionSummary(tenantId, id);
    res.json({ session: updated });
  } catch (err) {
    console.error("[editCashSessionClosing] error:", err);
    res.status(500).json({ error: "Falha ao corrigir o fechamento" });
  }
}

export async function listCashSessions(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const { from, to, userId, status } = req.query as { from?: string; to?: string; userId?: string; status?: string };

    const sessions = await prisma.cashSession.findMany({
      where: {
        tenant_id: tenantId,
        AND: (await issuerClause(req, tenantId)) as any,
        ...(status ? { status } : {}),
        ...(userId ? { opened_by_id: Number(userId) } : {}),
        ...(from || to ? {
          opened_at: {
            ...(from ? { gte: new Date(`${from}T00:00:00`) } : {}),
            ...(to ? { lte: new Date(`${to}T23:59:59`) } : {}),
          },
        } : {}),
      },
      orderBy: { opened_at: "desc" },
    });

    res.json(sessions);
  } catch (err) {
    console.error("[listCashSessions] error:", err);
    res.status(500).json({ error: "Falha ao listar sessões de caixa" });
  }
}

export async function getCashSessionDetail(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const id = Number(req.params.id);

    const session = await prisma.cashSession.findFirst({
      where: { id, tenant_id: tenantId },
      include: {
        orders: {
          select: {
            id: true, total_amount: true, gross_amount: true, discount_amount: true, fee_amount: true,
            payment_method: true, change_amount: true, created_at: true, status: true,
            customer_name: true, seller_name: true,
            items: {
              select: {
                quantity: true, unit_price: true, name: true,
                product: { select: { name: true } },
              },
            },
          },
          orderBy: { created_at: "desc" },
        },
      },
    });
    if (!session) {
      res.status(404).json({ error: "Sessão de caixa não encontrada" });
      return;
    }

    // Crediário (fiado) recebido durante esta sessão: não é venda, então não está em `orders`; vai à parte
    // pra lista do fechamento mostrar quem pagou, quanto, como e quanto ainda resta da dívida.
    const debtRows = await prisma.customerDebtPayment.findMany({
      where: { tenant_id: tenantId, cash_session_id: id, NOT: { payment_method: "discount" } },
      select: {
        id: true, amount: true, payment_method: true, paid_at: true,
        debt: { select: { amount: true, amount_paid: true, customer: { select: { name: true } } } },
      },
      orderBy: { paid_at: "asc" },
    });
    const debt_payments = debtRows.map((p) => ({
      id: p.id,
      amount: Number(p.amount),
      payment_method: p.payment_method || "money",
      paid_at: p.paid_at,
      customer_name: p.debt.customer?.name ?? "Cliente",
      remaining: Math.max(0, Math.round((Number(p.debt.amount) - Number(p.debt.amount_paid)) * 100) / 100),
    }));

    res.json({ ...session, debt_payments });
  } catch (err) {
    console.error("[getCashSessionDetail] error:", err);
    res.status(500).json({ error: "Falha ao buscar sessão de caixa" });
  }
}
