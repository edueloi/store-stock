import type { NextFunction, Request, Response } from "express";
import { Prisma } from "@prisma/client";

import { prisma } from "../config/prisma";
import type { AuthenticatedRequest } from "../types/auth";

/**
 * Visitas e cliques da vitrine publica.
 * - POST /api/public/track  (anonimo): grava um evento. Sempre responde 204, para nunca atrapalhar a loja.
 * - GET  /api/store-dashboard/traffic (lojista): resumo do periodo.
 */

const EVENT_TYPES = new Set(["view", "product_view", "whatsapp_click", "add_to_cart"]);
const SOURCES = new Set(["direto", "google", "instagram", "facebook", "whatsapp", "tiktok", "outros"]);
const BOT_AGENT = /bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|whatsapp\/|curl|wget|python-requests|monitor/i;

// Limite simples por IP: evita que um script encha a tabela.
const hits = new Map<string, { count: number; until: number }>();
export function limitStoreTrack(req: Request, res: Response, next: NextFunction) {
  const now = Date.now();
  const entry = hits.get(req.ip || "");
  if (entry && entry.until > now) {
    if (entry.count >= 120) { res.status(204).end(); return; }
    entry.count++;
  } else {
    if (hits.size >= 10000) hits.delete(hits.keys().next().value!);
    hits.set(req.ip || "", { count: 1, until: now + 60_000 });
  }
  next();
}

// Evita uma consulta ao banco por evento: lembra por 5 min quais lojas existem.
const knownTenants = new Map<number, number>();
async function tenantExists(id: number) {
  const until = knownTenants.get(id);
  if (until && until > Date.now()) return true;
  const found = await prisma.tenant.findUnique({ where: { id }, select: { id: true } });
  if (!found) return false;
  if (knownTenants.size >= 2000) knownTenants.delete(knownTenants.keys().next().value!);
  knownTenants.set(id, Date.now() + 5 * 60_000);
  return true;
}

export async function trackStoreEvent(req: Request, res: Response) {
  try {
    if (BOT_AGENT.test(String(req.headers["user-agent"] || ""))) { res.status(204).end(); return; }
    const body = (req.body && typeof req.body === "object" ? req.body : {}) as Record<string, unknown>;
    const tenantId = Number(body.tenant_id);
    const type = String(body.type || "");
    if (!Number.isInteger(tenantId) || tenantId <= 0 || !EVENT_TYPES.has(type)) { res.status(204).end(); return; }
    if (!(await tenantExists(tenantId))) { res.status(204).end(); return; }

    const productId = Number(body.product_id);
    const visitor = String(body.visitor_id || "");
    const source = String(body.source || "");
    // O caminho entra sem query string: nada de e-mail, telefone ou token que alguem tenha colado na URL.
    const path = String(body.path || "").split(/[?#]/)[0].slice(0, 191);

    await prisma.storeEvent.create({
      data: {
        tenant_id: tenantId,
        type,
        product_id: Number.isInteger(productId) && productId > 0 ? productId : null,
        path: path || null,
        source: SOURCES.has(source) ? source : null,
        visitor_id: /^[a-zA-Z0-9-]{8,40}$/.test(visitor) ? visitor : null,
      },
    });
  } catch {
    // Metrica nunca pode derrubar a vitrine.
  }
  res.status(204).end();
}

type Totals = { views: number; visitors: number; product_views: number; whatsapp_clicks: number; add_to_cart: number };

async function totalsBetween(tenantId: number, from: Date, to: Date): Promise<Totals> {
  const [byType, visitors] = await Promise.all([
    prisma.storeEvent.groupBy({
      by: ["type"],
      where: { tenant_id: tenantId, created_at: { gte: from, lt: to } },
      _count: { _all: true },
    }),
    prisma.$queryRaw<Array<{ c: bigint }>>(Prisma.sql`
      SELECT COUNT(DISTINCT visitor_id) AS c FROM store_events
      WHERE tenant_id = ${tenantId} AND type = 'view' AND visitor_id IS NOT NULL
        AND created_at >= ${from} AND created_at < ${to}`),
  ]);
  const count = (type: string) => byType.find((row) => row.type === type)?._count._all ?? 0;
  return {
    views: count("view"),
    visitors: Number(visitors[0]?.c ?? 0),
    product_views: count("product_view"),
    whatsapp_clicks: count("whatsapp_click"),
    add_to_cart: count("add_to_cart"),
  };
}

export async function getStoreTraffic(req: Request, res: Response) {
  try {
    const tenantId = (req as AuthenticatedRequest).user.tenantId;
    const days = Math.min(90, Math.max(1, Number(req.query.days) || 30));
    const to = new Date();
    const from = new Date(to.getTime() - days * 86_400_000);
    const previousFrom = new Date(from.getTime() - days * 86_400_000);

    const [current, previous, daily, productRows, sourceRows, orders, firstEvent] = await Promise.all([
      totalsBetween(tenantId, from, to),
      totalsBetween(tenantId, previousFrom, from),
      // Dia no fuso de Brasilia (UTC-3), senao as visitas da noite caem no dia seguinte.
      prisma.$queryRaw<Array<{ d: string; type: string; c: bigint }>>(Prisma.sql`
        SELECT DATE_FORMAT(CONVERT_TZ(created_at, '+00:00', '-03:00'), '%Y-%m-%d') AS d, type, COUNT(*) AS c
        FROM store_events
        WHERE tenant_id = ${tenantId} AND type IN ('view', 'whatsapp_click') AND created_at >= ${from}
        GROUP BY d, type`),
      prisma.storeEvent.groupBy({
        by: ["product_id"],
        where: { tenant_id: tenantId, type: "product_view", product_id: { not: null }, created_at: { gte: from } },
        _count: { _all: true },
        orderBy: { _count: { product_id: "desc" } },
        take: 8,
      }),
      prisma.storeEvent.groupBy({
        by: ["source"],
        where: { tenant_id: tenantId, type: "view", created_at: { gte: from } },
        _count: { _all: true },
      }),
      prisma.order.count({
        where: { tenant_id: tenantId, sales_channel: "storefront", created_at: { gte: from }, status: { notIn: ["cancelled", "canceled"] } },
      }),
      prisma.storeEvent.findFirst({ where: { tenant_id: tenantId }, orderBy: { created_at: "asc" }, select: { created_at: true } }),
    ]);

    const ids = productRows.map((row) => row.product_id as number);
    const products = ids.length
      ? await prisma.product.findMany({ where: { tenant_id: tenantId, id: { in: ids } }, select: { id: true, name: true, sku: true, image_url: true } })
      : [];
    const cartRows = ids.length
      ? await prisma.storeEvent.groupBy({
          by: ["product_id"],
          where: { tenant_id: tenantId, type: "add_to_cart", product_id: { in: ids }, created_at: { gte: from } },
          _count: { _all: true },
        })
      : [];

    // Serie diaria completa (dias sem visita aparecem com zero).
    const series: Array<{ date: string; views: number; whatsapp_clicks: number }> = [];
    const byDay = new Map<string, { views: number; whatsapp_clicks: number }>();
    for (const row of daily) {
      const entry = byDay.get(row.d) || { views: 0, whatsapp_clicks: 0 };
      if (row.type === "view") entry.views = Number(row.c);
      else entry.whatsapp_clicks = Number(row.c);
      byDay.set(row.d, entry);
    }
    for (let i = days - 1; i >= 0; i--) {
      const date = new Date(to.getTime() - i * 86_400_000 - 3 * 3_600_000).toISOString().slice(0, 10);
      series.push({ date, ...(byDay.get(date) || { views: 0, whatsapp_clicks: 0 }) });
    }

    res.json({
      days,
      tracking_since: firstEvent?.created_at ?? null,
      current,
      previous,
      orders,
      series,
      top_products: productRows.map((row) => {
        const product = products.find((item) => item.id === row.product_id);
        return {
          product_id: row.product_id,
          name: product?.name || "Produto removido",
          sku: product?.sku || null,
          image_url: product?.image_url || null,
          views: row._count._all,
          add_to_cart: cartRows.find((item) => item.product_id === row.product_id)?._count._all ?? 0,
        };
      }),
      sources: sourceRows
        .map((row) => ({ source: row.source || "outros", views: row._count._all }))
        .sort((a, b) => b.views - a.views),
    });
  } catch (error) {
    console.error("[store-traffic]", error);
    res.status(500).json({ error: "Não foi possível carregar as visitas da loja." });
  }
}
