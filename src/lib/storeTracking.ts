/**
 * Rastreio anonimo da vitrine (visitas, produtos vistos, cliques no WhatsApp).
 * Nao guarda dado pessoal: so um codigo aleatorio do navegador e a origem do acesso.
 * Falhar aqui nunca pode afetar a loja, por isso tudo e silencioso.
 */
export type StoreEventType = "view" | "product_view" | "whatsapp_click" | "add_to_cart";

const VISITOR_KEY = "store_vid";
const SOURCE_KEY = "store_src";

function visitorId() {
  try {
    let id = localStorage.getItem(VISITOR_KEY);
    if (!id) {
      id = (crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`).slice(0, 40);
      localStorage.setItem(VISITOR_KEY, id);
    }
    return id;
  } catch {
    return undefined;
  }
}

function classify(value: string) {
  const v = value.toLowerCase();
  if (/google|bing|duckduckgo|yahoo/.test(v)) return "google";
  if (/instagram/.test(v)) return "instagram";
  if (/facebook|fb\.|meta/.test(v)) return "facebook";
  if (/whatsapp|wa\.me/.test(v)) return "whatsapp";
  if (/tiktok/.test(v)) return "tiktok";
  return "outros";
}

/** Origem do acesso, decidida uma vez por visita (utm_source ou site de onde veio). */
function visitSource() {
  try {
    const saved = sessionStorage.getItem(SOURCE_KEY);
    if (saved) return saved;
    const utm = new URLSearchParams(location.search).get("utm_source");
    let source = "direto";
    if (utm) source = classify(utm);
    else if (document.referrer) {
      const host = new URL(document.referrer).hostname;
      source = host === location.hostname ? "direto" : classify(host);
    }
    sessionStorage.setItem(SOURCE_KEY, source);
    return source;
  } catch {
    return "direto";
  }
}

function shouldSkip() {
  try {
    // O proprio lojista navegando na loja (ou testando um tema) nao conta como visita.
    if (localStorage.getItem("token")) return true;
    if (new URLSearchParams(location.search).has("previewTheme")) return true;
  } catch { /* sem acesso ao armazenamento: segue normalmente */ }
  return typeof navigator !== "undefined" && navigator.webdriver === true;
}

export function trackStoreEvent(tenantId: number, type: StoreEventType, extra: { productId?: number; path?: string } = {}) {
  if (!tenantId || shouldSkip()) return;
  const payload = JSON.stringify({
    tenant_id: tenantId,
    type,
    product_id: extra.productId,
    path: extra.path ?? location.pathname,
    visitor_id: visitorId(),
    source: visitSource(),
  });
  try {
    const blob = new Blob([payload], { type: "application/json" });
    if (navigator.sendBeacon?.("/api/public/track", blob)) return;
    void fetch("/api/public/track", { method: "POST", headers: { "Content-Type": "application/json" }, body: payload, keepalive: true }).catch(() => {});
  } catch { /* metrica nunca derruba a vitrine */ }
}
