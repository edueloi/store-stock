import { prisma } from "../config/prisma";
import { askAgent } from "./fiscal-agent.service";
import { isA3Path, parseA3 } from "./nfce/signer";
import { friendlyA3Error } from "./nfce/a3-errors";
import { emitirNfce } from "./nfce/emitir";
import { emitToTenant, isTerminalOnline } from "./realtime.service";

// Certificado A3: conecta o token (PIN) ANTES da venda e reenvia sozinho as NFC-e que falharam por causa do token.
// "Conectar" = pedir ao app desktop uma assinatura de 3 bytes: o app abre a janela do PIN se precisar e a sessão fica valendo o dia todo.

const TOKEN_ERR = /token|\bPIN\b|conjunto de chaves|keyset|GetRSAPrivateKey|certificado A3|n[ãa]o terminou a tempo|n[ãa]o respondeu a tempo|desconectado|sess[ãa]o do certificado|chave privada|smart ?card|cart[ãa]o/i;
const running = new Set<number>();
const lastAuto = new Map<string, number>();

export async function tokenStatus(tenantId: number) {
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { nfce_cert_path: true } });
  if (!isA3Path(tenant?.nfce_cert_path)) return { a3: false as const };
  const { terminalUid } = parseA3(tenant!.nfce_cert_path!);
  const terminal = await prisma.desktopTerminal.findFirst({ where: { terminal_uid: terminalUid, tenant_id: tenantId }, select: { name: true } });
  return { a3: true as const, online: isTerminalOnline(terminalUid), terminalName: terminal?.name ?? null };
}

/** Reenvia (uma por vez) as NFC-e dos últimos 3 dias que deram erro por causa do token/PIN. Roda em segundo plano. */
async function retryTokenFailedNfce(tenantId: number): Promise<number> {
  const since = Date.now() - 3 * 24 * 60 * 60 * 1000;
  const rows = await prisma.nfceInvoice.findMany({ where: { tenant_id: tenantId, status: "error" }, orderBy: { id: "asc" }, take: 60 });
  const targets = rows.filter((r) => TOKEN_ERR.test(r.rejection_reason ?? "") && (!r.last_attempt_at || r.last_attempt_at.getTime() >= since)).slice(0, 30);
  if (targets.length === 0) return 0;
  void (async () => {
    for (const inv of targets) {
      try {
        await prisma.nfceInvoice.update({ where: { id: inv.id }, data: { status: "pending" } });
        emitToTenant(tenantId, "nfce:changed", { orderId: inv.order_id });
        await emitirNfce(inv.order_id);
      } catch (e) { console.error("[token-warmup] reenvio falhou:", e instanceof Error ? e.message : e); }
    }
  })();
  return targets.length;
}

export async function warmupToken(tenantId: number): Promise<{ ok: boolean; a3: boolean; error?: string; retried?: number }> {
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { nfce_cert_path: true } });
  if (!isA3Path(tenant?.nfce_cert_path)) return { ok: true, a3: false };
  if (running.has(tenantId)) return { ok: false, a3: true, error: "Já há um pedido de PIN em andamento no computador do token." };
  const { terminalUid, thumbprint } = parseA3(tenant!.nfce_cert_path!);
  running.add(tenantId);
  try {
    const r = await askAgent(terminalUid, "sign", { thumbprint, dataBase64: Buffer.from([1, 2, 3]).toString("base64"), hash: "SHA1" }, 130_000);
    if (!r.ok) return { ok: false, a3: true, error: friendlyA3Error(String(r.error ?? "")) };
    return { ok: true, a3: true, retried: await retryTokenFailedNfce(tenantId) };
  } finally { running.delete(tenantId); }
}

/** Chamado quando o app desktop conecta: já pede o PIN (se a sessão do dia não estiver aberta) e reenvia as notas pendentes do token. */
export async function warmupForTerminal(terminalUid: string) {
  const now = Date.now();
  if (now - (lastAuto.get(terminalUid) ?? 0) < 60_000) return;
  lastAuto.set(terminalUid, now);
  const tenant = await prisma.tenant.findFirst({ where: { nfce_cert_path: { startsWith: `a3:${terminalUid}:` } }, select: { id: true } });
  if (!tenant) return;
  const r = await warmupToken(tenant.id);
  if (!r.ok) console.warn(`[token-warmup] terminal ${terminalUid}: ${r.error}`);
}
