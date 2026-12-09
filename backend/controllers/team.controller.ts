import type { Request, Response } from "express";
import bcrypt from "bcryptjs";
import { prisma } from "../config/prisma";
import type { AuthenticatedRequest } from "../types/auth";
import { isMenuKey, MENU_KEYS, MENU_LABELS } from "../utils/menu-permissions";
import { isWorkflowStage, STAGE_LABELS, WORKFLOW_STAGES, getWorkflowStagesForTenant } from "../utils/workflow-stages";

export async function listTeam(req: Request, res: Response) {
  const authReq = req as AuthenticatedRequest;
  const tenantId = authReq.user?.tenantId;

  if (!tenantId) { res.sendStatus(403); return; }

  try {
    const users = await prisma.user.findMany({
      where: { tenant_id: tenantId },
      select: { id: true, name: true, email: true, phone: true, nickname: true, role: true, created_at: true },
      orderBy: { created_at: "asc" },
    });
    res.json(users);
  } catch {
    res.status(500).json({ error: "Erro ao listar equipe." });
  }
}

export async function createTeamMember(req: Request, res: Response) {
  const authReq = req as AuthenticatedRequest;
  const tenantId = authReq.user?.tenantId;

  if (!tenantId) { res.sendStatus(403); return; }

  // Only admin can create team members
  if (authReq.user?.role !== "admin") {
    res.status(403).json({ error: "Apenas administradores podem convidar membros." });
    return;
  }

  const { name, email, password, role, phone, nickname } = req.body;

  const ALLOWED_ROLES = ["admin", "staff", "pdv"];
  if (!ALLOWED_ROLES.includes(role)) {
    res.status(400).json({ error: "Perfil inválido." });
    return;
  }

  const nick = typeof nickname === "string" ? nickname.trim() : "";
  const rawEmail = typeof email === "string" ? email.trim().toLowerCase() : "";

  if (!name || !password) {
    res.status(400).json({ error: "Nome e senha são obrigatórios." });
    return;
  }
  // E-mail é opcional: sem ele, o login é pelo nick. O banco exige um e-mail único, então guardamos um endereço interno (nunca recebe mensagens).
  if (!rawEmail && !nick) {
    res.status(400).json({ error: "Informe o e-mail ou um nick para o login." });
    return;
  }
  const finalEmail = rawEmail || `${nick.toLowerCase().replace(/[^a-z0-9._-]/g, "")}@sem-email.boxsys.invalid`;

  try {
    const existing = await prisma.user.findUnique({ where: { email: finalEmail }, select: { id: true } });
    if (existing) {
      res.status(400).json({ error: rawEmail ? "Já existe um usuário com este e-mail." : "Já existe um usuário com este nick." });
      return;
    }

    if (nick) {
      // Nick é único em TODO o sistema (não só nesta loja) — mesma regra do e-mail.
      const nickTaken = await prisma.user.findUnique({ where: { nickname: nick }, select: { id: true } });
      if (nickTaken) {
        res.status(400).json({ error: "Esse nick já está em uso por outro usuário." });
        return;
      }
    }

    const hashed = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: {
        tenant_id: tenantId,
        name: name.trim(),
        email: finalEmail,
        password: hashed,
        role,
        phone: typeof phone === "string" && phone.trim() ? phone.trim() : null,
        nickname: nick || null,
      },
      select: { id: true, name: true, email: true, phone: true, nickname: true, role: true, created_at: true },
    });

    res.status(201).json(user);
  } catch {
    res.status(500).json({ error: "Erro ao criar membro." });
  }
}

export async function updateTeamMember(req: Request, res: Response) {
  const authReq = req as AuthenticatedRequest;
  const tenantId = authReq.user?.tenantId;
  const memberId = Number(req.params.id);

  if (!tenantId) { res.sendStatus(403); return; }

  if (authReq.user?.role !== "admin") {
    res.status(403).json({ error: "Apenas administradores podem editar membros." });
    return;
  }

  try {
    // Ensure member belongs to this tenant
    const existing = await prisma.user.findFirst({
      where: { id: memberId, tenant_id: tenantId },
      select: { id: true, role: true },
    });

    if (!existing) {
      res.status(404).json({ error: "Membro não encontrado." });
      return;
    }

    const { name, email, password, role, phone, nickname } = req.body;
    const ALLOWED_ROLES = ["admin", "staff", "pdv"];

    if (typeof nickname === "string" && nickname.trim()) {
      const nick = nickname.trim();
      const nickTaken = await prisma.user.findFirst({ where: { nickname: nick, id: { not: memberId } }, select: { id: true } });
      if (nickTaken) {
        res.status(400).json({ error: "Esse nick já está em uso por outro usuário." });
        return;
      }
    }

    const data: Record<string, unknown> = {};
    if (name) data.name = name.trim();
    if (email) data.email = email.trim().toLowerCase();
    if (role && ALLOWED_ROLES.includes(role)) data.role = role;
    if (password) data.password = await bcrypt.hash(password, 10);
    if (phone !== undefined) data.phone = typeof phone === "string" && phone.trim() ? phone.trim() : null;
    if (nickname !== undefined) data.nickname = typeof nickname === "string" && nickname.trim() ? nickname.trim() : null;

    const updated = await prisma.user.update({
      where: { id: memberId },
      data,
      select: { id: true, name: true, email: true, phone: true, nickname: true, role: true, created_at: true },
    });

    res.json(updated);
  } catch {
    res.status(500).json({ error: "Erro ao atualizar membro." });
  }
}

export async function deleteTeamMember(req: Request, res: Response) {
  const authReq = req as AuthenticatedRequest;
  const tenantId = authReq.user?.tenantId;
  const memberId = Number(req.params.id);

  if (!tenantId) { res.sendStatus(403); return; }

  if (authReq.user?.role !== "admin") {
    res.status(403).json({ error: "Apenas administradores podem remover membros." });
    return;
  }

  // Prevent self-deletion
  if (authReq.user?.userId === memberId) {
    res.status(400).json({ error: "Você não pode remover sua própria conta." });
    return;
  }

  try {
    const existing = await prisma.user.findFirst({
      where: { id: memberId, tenant_id: tenantId },
      select: { id: true },
    });

    if (!existing) {
      res.status(404).json({ error: "Membro não encontrado." });
      return;
    }

    // Caixa ainda aberto por este usuário: precisa ser fechado antes.
    const openNow = await prisma.cashSession.count({ where: { opened_by_id: memberId, status: "open" } });
    if (openNow > 0) {
      res.status(409).json({ error: "Este usuário está com o caixa aberto. Feche o caixa antes de removê-lo." });
      return;
    }

    // opened_by_id é obrigatório: o histórico de caixas já fechados passa para o admin
    // que está removendo (o nome de quem abriu continua salvo em opened_by_name).
    // Preferências e tokens de senha não têm onDelete cascade no schema — limpa antes.
    await prisma.$transaction([
      prisma.cashSession.updateMany({ where: { opened_by_id: memberId }, data: { opened_by_id: authReq.user!.userId } }),
      prisma.userPreference.deleteMany({ where: { user_id: memberId } }),
      prisma.passwordResetToken.deleteMany({ where: { user_id: memberId } }),
      prisma.user.delete({ where: { id: memberId } }),
    ]);
    res.json({ success: true });
  } catch (err) {
    console.error("[team] erro ao remover membro:", err);
    res.status(500).json({ error: "Erro ao remover membro." });
  }
}

// Catálogo estático de menus/etapas disponíveis, para a tela de permissões montar os checkboxes.
export async function getPermissionOptions(req: Request, res: Response) {
  const tenantId = (req as AuthenticatedRequest).user?.tenantId;
  const tenant = tenantId
    ? await prisma.tenant.findUnique({ where: { id: tenantId }, select: { grafica_enabled: true } })
    : null;
  // Etapas de arte (aguardando_arte/arte_finalizada) só aparecem pra tenant com o
  // módulo Gráfica ligado — senão a tela de permissões mostraria checkbox de etapa
  // que nem existe no fluxo dessa loja (ver Tenant.grafica_enabled).
  const stages = getWorkflowStagesForTenant(!!tenant?.grafica_enabled);

  res.json({
    menus: MENU_KEYS.map((key) => ({ key, label: MENU_LABELS[key] })),
    stages: stages.map((key) => ({ key, label: STAGE_LABELS[key] })),
  });
}

// ── Permissões individuais (menus do sistema + etapas de Orçamento/OS) ──────────
// "admin" sempre tem acesso total e não guarda linhas aqui — estas permissões só
// se aplicam a membros com outro role (staff/pdv).

export async function getTeamMemberPermissions(req: Request, res: Response) {
  const authReq = req as AuthenticatedRequest;
  const tenantId = authReq.user?.tenantId;
  const memberId = Number(req.params.id);

  if (!tenantId) { res.sendStatus(403); return; }
  if (authReq.user?.role !== "admin") {
    res.status(403).json({ error: "Apenas administradores podem ver permissões." });
    return;
  }

  try {
    const member = await prisma.user.findFirst({ where: { id: memberId, tenant_id: tenantId }, select: { id: true } });
    if (!member) { res.status(404).json({ error: "Membro não encontrado." }); return; }

    const [menus, stages] = await Promise.all([
      prisma.userMenuPermission.findMany({ where: { user_id: memberId }, select: { menu: true } }),
      prisma.userStagePermission.findMany({ where: { user_id: memberId }, select: { stage: true } }),
    ]);

    res.json({ menus: menus.map((m) => m.menu), stages: stages.map((s) => s.stage) });
  } catch {
    res.status(500).json({ error: "Erro ao buscar permissões." });
  }
}

export async function updateTeamMemberPermissions(req: Request, res: Response) {
  const authReq = req as AuthenticatedRequest;
  const tenantId = authReq.user?.tenantId;
  const memberId = Number(req.params.id);

  if (!tenantId) { res.sendStatus(403); return; }
  if (authReq.user?.role !== "admin") {
    res.status(403).json({ error: "Apenas administradores podem editar permissões." });
    return;
  }

  const { menus, stages } = req.body as { menus?: string[]; stages?: string[] };
  if (!Array.isArray(menus) || !Array.isArray(stages)) {
    res.status(400).json({ error: "Lista de menus e etapas inválida." });
    return;
  }

  const validMenus = menus.filter(isMenuKey);
  const validStages = stages.filter(isWorkflowStage);

  try {
    const member = await prisma.user.findFirst({ where: { id: memberId, tenant_id: tenantId }, select: { id: true } });
    if (!member) { res.status(404).json({ error: "Membro não encontrado." }); return; }

    await prisma.$transaction([
      prisma.userMenuPermission.deleteMany({ where: { user_id: memberId } }),
      prisma.userMenuPermission.createMany({ data: validMenus.map((menu) => ({ user_id: memberId, menu })) }),
      prisma.userStagePermission.deleteMany({ where: { user_id: memberId } }),
      prisma.userStagePermission.createMany({ data: validStages.map((stage) => ({ user_id: memberId, stage })) }),
    ]);

    res.json({ menus: validMenus, stages: validStages });
  } catch {
    res.status(500).json({ error: "Erro ao salvar permissões." });
  }
}
