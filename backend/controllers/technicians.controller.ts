import type { Request, Response } from "express";
import { prisma } from "../config/prisma";
import type { AuthenticatedRequest } from "../types/auth";
import { getOwnScope, grantOwnAccess } from "../utils/own-scope";
import { serviceBaseOf, commissionValueOf } from "./service-commissions.controller";

function getTenantId(req: Request) {
  return (req as AuthenticatedRequest).user.tenantId;
}

export async function listTechnicians(req: Request, res: Response) {
  try {
    const scope = await getOwnScope(req);
    const technicians = await prisma.technician.findMany({
      where: { tenant_id: getTenantId(req), ...(scope?.kind === "technician" ? { id: scope.id } : scope ? { id: -1 } : {}) },
      orderBy: { name: "asc" },
    });
    res.json(technicians);
  } catch {
    res.status(500).json({ error: "Falha ao listar técnicos" });
  }
}

// Mesma validação usada em sellers.controller.ts: user_id é @unique em
// Technician, então sem checar antes o Prisma rejeitaria com erro cru de
// constraint em vez de uma mensagem que o lojista entende.
async function validateTechnicianUserLink(tenantId: number, userId: number | null, excludeTechnicianId?: number) {
  if (userId == null) return null;
  const user = await prisma.user.findFirst({ where: { id: userId, tenant_id: tenantId } });
  if (!user) return "Usuário não encontrado.";
  const already = await prisma.technician.findFirst({ where: { user_id: userId, id: { not: excludeTechnicianId ?? -1 } } });
  if (already) return `Este usuário já está vinculado ao técnico "${already.name}".`;
  return null;
}

export async function createTechnician(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const userId = req.body.user_id ? Number(req.body.user_id) : null;
    const linkError = await validateTechnicianUserLink(tenantId, userId);
    if (linkError) { res.status(422).json({ error: linkError }); return; }

    const technician = await prisma.technician.create({
      data: {
        tenant_id: tenantId,
        name:      req.body.name,
        phone:     req.body.phone    || null,
        document:  req.body.document || null,
        is_active: req.body.is_active ?? true,
        notes:     req.body.notes    || null,
        email:     req.body.email     || null,
        specialty: req.body.specialty || null,
        pix_key:   req.body.pix_key   || null,
        hired_at:  req.body.hired_at ? new Date(`${String(req.body.hired_at).slice(0, 10)}T00:00:00`) : null,
        user_id:   userId,
        restrict_to_own: req.body.restrict_to_own === true,
        service_commission_type:  req.body.service_commission_type === "fixed" ? "fixed" : "percent",
        service_commission_value: Math.max(0, Number(req.body.service_commission_value) || 0),
      },
    });
    if (technician.user_id && technician.restrict_to_own) await grantOwnAccess(technician.user_id, "technician");
    res.json(technician);
  } catch {
    res.status(500).json({ error: "Falha ao criar técnico" });
  }
}

export async function updateTechnician(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const technicianId = Number(req.params.id);
    const existing = await prisma.technician.findFirst({
      where: { id: technicianId, tenant_id: tenantId },
    });
    if (!existing) return res.status(404).json({ error: "Técnico não encontrado" });

    const userId = req.body.user_id !== undefined
      ? (req.body.user_id ? Number(req.body.user_id) : null)
      : existing.user_id;
    const linkError = await validateTechnicianUserLink(tenantId, userId, technicianId);
    if (linkError) { res.status(422).json({ error: linkError }); return; }

    const technician = await prisma.technician.update({
      where: { id: technicianId },
      data: {
        name:      req.body.name,
        phone:     req.body.phone    || null,
        document:  req.body.document || null,
        is_active: req.body.is_active ?? existing.is_active,
        notes:     req.body.notes    || null,
        email:     req.body.email     || null,
        specialty: req.body.specialty || null,
        pix_key:   req.body.pix_key   || null,
        hired_at:  req.body.hired_at ? new Date(`${String(req.body.hired_at).slice(0, 10)}T00:00:00`) : null,
        user_id:   userId,
        restrict_to_own: req.body.restrict_to_own !== undefined ? req.body.restrict_to_own === true : existing.restrict_to_own,
        service_commission_type:  req.body.service_commission_type !== undefined ? (req.body.service_commission_type === "fixed" ? "fixed" : "percent") : existing.service_commission_type,
        service_commission_value: req.body.service_commission_value !== undefined ? Math.max(0, Number(req.body.service_commission_value) || 0) : existing.service_commission_value,
      },
    });
    if (technician.user_id && technician.restrict_to_own) await grantOwnAccess(technician.user_id, "technician");
    res.json(technician);
  } catch {
    res.status(500).json({ error: "Falha ao atualizar técnico" });
  }
}

export async function deleteTechnician(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    await prisma.technician.deleteMany({
      where: { id: Number(req.params.id), tenant_id: tenantId },
    });
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: "Falha ao deletar técnico" });
  }
}


// Ficha do técnico: resumo do período, ordens atribuídas (com os serviços e se já foram executados) e comissão.
export async function getTechnicianOverview(req: Request, res: Response) {
  try {
    const tenantId = getTenantId(req);
    const id = Number(req.params.id);
    const scope = await getOwnScope(req);
    if (scope && !(scope.kind === "technician" && scope.id === id)) { res.status(404).json({ error: "Técnico não encontrado" }); return; }
    const technician = await prisma.technician.findFirst({ where: { id, tenant_id: tenantId } });
    if (!technician) { res.status(404).json({ error: "Técnico não encontrado" }); return; }

    const from = req.query.from ? new Date(`${String(req.query.from)}T00:00:00`) : null;
    const to = req.query.to ? new Date(`${String(req.query.to)}T23:59:59.999`) : null;
    const range = from || to ? { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } : null;

    const orders = await prisma.serviceOrder.findMany({
      where: { tenant_id: tenantId, technician_id: id, ...(range ? { created_at: range } : {}) },
      select: {
        id: true, number: true, customer_name: true, status: true, priority: true, promised_at: true, created_at: true, updated_at: true, invoiced_at: true,
        service_value: true, subtotal: true, total_amount: true, equipment_category: true, equipment_type: true, equipment_brand: true, equipment_model: true,
        commission_technician_type: true, commission_technician_value: true, technician_commission_paid_at: true,
        parts: { where: { service_id: { not: null } }, select: { id: true, name: true, quantity: true, unit: true, executed_at: true, total: true, no_charge: true }, orderBy: { id: "asc" } },
        checklist_items: { select: { id: true, label: true, answer: true }, orderBy: { position: "asc" } },
      },
      orderBy: { created_at: "desc" },
      take: 300,
    });

    const DONE = ["finalizado", "nota_emitida", "entregue"];
    let commissionTotal = 0, commissionPaid = 0, doneValue = 0, servicesExecuted = 0, servicesPending = 0;
    const rows = orders.map((o) => {
      const done = DONE.includes(o.status);
      const base = serviceBaseOf(o);
      const type = o.commission_technician_type ?? technician.service_commission_type;
      const value = o.commission_technician_type != null && o.commission_technician_value != null ? Number(o.commission_technician_value) : Number(technician.service_commission_value);
      const commission = done ? commissionValueOf(type, value, base) : 0;
      if (done) { commissionTotal += commission; doneValue += base; if (o.technician_commission_paid_at) commissionPaid += commission; }
      o.parts.forEach((p) => (p.executed_at ? servicesExecuted++ : servicesPending++));
      return {
        id: o.id, number: o.number, customer_name: o.customer_name, status: o.status, priority: o.priority,
        promised_at: o.promised_at, created_at: o.created_at, date: o.invoiced_at ?? o.updated_at,
        equipment: [o.equipment_category, o.equipment_type, o.equipment_brand, o.equipment_model].filter(Boolean).join(" · ") || null,
        service_base: base, total_amount: Number(o.total_amount), commission, commission_paid_at: o.technician_commission_paid_at,
        services: o.parts.map((p) => ({ id: p.id, name: p.name, quantity: p.quantity, unit: p.unit, executed_at: p.executed_at })),
        checklist: { total: o.checklist_items.length, answered: o.checklist_items.filter((c) => c.answer).length },
      };
    });

    res.json({
      technician,
      totals: {
        orders: rows.length,
        open: rows.filter((r) => !DONE.includes(r.status) && r.status !== "cancelada").length,
        done: rows.filter((r) => DONE.includes(r.status)).length,
        cancelled: rows.filter((r) => r.status === "cancelada").length,
        services_executed: servicesExecuted,
        services_pending: servicesPending,
        service_value_done: Math.round(doneValue * 100) / 100,
        commission_total: Math.round(commissionTotal * 100) / 100,
        commission_paid: Math.round(commissionPaid * 100) / 100,
        commission_pending: Math.round((commissionTotal - commissionPaid) * 100) / 100,
      },
      orders: rows,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Falha ao carregar a ficha do técnico" });
  }
}
