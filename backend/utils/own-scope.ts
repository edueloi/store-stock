import type { NextFunction, Request, Response } from "express";
import { prisma } from "../config/prisma";
import type { AuthenticatedRequest } from "../types/auth";

// Escopo "ver só o meu": usuário que NÃO é admin, vinculado a um técnico/vendedor com
// restrict_to_own ligado, só enxerga as próprias O.S. e comissões. Admin e quem não
// está vinculado (ou com a opção desligada) continuam vendo tudo, como sempre foi.
export type OwnScope = { kind: "technician" | "seller"; id: number; name: string };

export async function getOwnScope(req: Request): Promise<OwnScope | null> {
  const user = (req as AuthenticatedRequest).user;
  if (!user || user.role === "admin" || user.superAdmin) return null;
  const [tech, seller] = await Promise.all([
    prisma.technician.findFirst({ where: { user_id: user.userId, restrict_to_own: true, is_active: true }, select: { id: true, name: true } }),
    prisma.seller.findFirst({ where: { user_id: user.userId, restrict_to_own: true, is_active: true }, select: { id: true, name: true } }),
  ]);
  if (tech) return { kind: "technician", id: tech.id, name: tech.name };
  if (seller) return { kind: "seller", id: seller.id, name: seller.name };
  return null;
}

export function ownOrderWhere(scope: OwnScope) {
  return scope.kind === "technician" ? { technician_id: scope.id } : { seller_id: scope.id };
}

// O.S.: quem está restrito só mexe nas próprias e só no que faz parte de executar o serviço
// (andamento, checklist, fotos, observação). Valores, faturamento, exclusão e criação ficam com o admin.
const BLOCKED = [
  { method: "POST", re: /^\/$/ },
  { method: "PUT", re: /^\/\d+$/ },
  { method: "DELETE", re: /.*/ },
  { method: "POST", re: /^\/\d+\/(faturar|deposit|receivable|send-email|parts)$/ },
  { method: "PUT", re: /^\/\d+\/parts\/\d+$/ },
  { method: "GET", re: /^\/\d+\/email-status$/ },
];

export async function restrictServiceOrdersToOwn(req: Request, res: Response, next: NextFunction) {
  try {
    const scope = await getOwnScope(req);
    if (!scope) return next();
    if (BLOCKED.some((b) => b.method === req.method && b.re.test(req.path))) {
      res.status(403).json({ error: "Seu acesso permite apenas acompanhar e executar as suas ordens de serviço." });
      return;
    }
    if (req.method === "PUT" && req.path.endsWith("/status") && req.body?.status === "cancelada") {
      res.status(403).json({ error: "Seu acesso não permite cancelar ordens de serviço." });
      return;
    }
    const idMatch = req.path.match(/^\/(\d+)/);
    if (idMatch) {
      const own = await prisma.serviceOrder.findFirst({
        where: { id: Number(idMatch[1]), tenant_id: (req as AuthenticatedRequest).user.tenantId, ...ownOrderWhere(scope) },
        select: { id: true },
      });
      if (!own) { res.status(404).json({ error: "Ordem de serviço não encontrada" }); return; }
    }
    next();
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Falha ao validar acesso" });
  }
}

// Cadastros (vendedores/técnicos/comissões): quem está restrito só consulta; criar, editar, apagar e pagar é do admin.
export async function blockWritesWhenRestricted(req: Request, res: Response, next: NextFunction) {
  try {
    if (req.method === "GET" || !(await getOwnScope(req))) return next();
    res.status(403).json({ error: "Seu acesso é somente para consulta." });
  } catch {
    res.status(500).json({ error: "Falha ao validar acesso" });
  }
}

// Ao vincular um login com "ver só o meu", libera o mínimo para ele trabalhar: as telas de O.S. e a sua ficha
// e, se ainda não tiver nenhuma etapa liberada, as de execução (em produção e finalizado). Só ACRESCENTA; nunca remove nada.
export async function grantOwnAccess(userId: number, kind: "technician" | "seller") {
  const menus = kind === "technician" ? ["ordens_servico", "tecnicos"] : ["ordens_servico", "vendedores"];
  for (const menu of menus) {
    await prisma.userMenuPermission.upsert({ where: { user_id_menu: { user_id: userId, menu } }, update: {}, create: { user_id: userId, menu } });
  }
  const hasStage = await prisma.userStagePermission.count({ where: { user_id: userId } });
  if (!hasStage) {
    for (const stage of ["em_producao", "finalizado"]) {
      await prisma.userStagePermission.upsert({ where: { user_id_stage: { user_id: userId, stage } }, update: {}, create: { user_id: userId, stage } });
    }
  }
}
