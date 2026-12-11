// Ícones PWA (sharp) a partir da logo da loja, com busca segura (sem SSRF) e fallback com a inicial.
import dns from "dns/promises";
import fs from "fs/promises";
import net from "net";
import path from "path";

import sharp from "sharp";

const UPLOADS_ROOT = path.resolve(process.cwd(), "public", "uploads");
const MAX_LOGO_BYTES = 5 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 5000;

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  if (net.isIPv6(ip)) {
    const l = ip.toLowerCase();
    if (l === "::1" || l === "::") return true;
    if (l.startsWith("::ffff:")) return isPrivateIp(l.slice(7));
    return l.startsWith("fc") || l.startsWith("fd") || l.startsWith("fe8") || l.startsWith("fe9") || l.startsWith("fea") || l.startsWith("feb");
  }
  return true;
}

async function assertPublicHost(u: URL): Promise<void> {
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("protocolo");
  if (u.port && !["80", "443"].includes(u.port)) throw new Error("porta");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw new Error("ip privado");
    return;
  }
  const addrs = await dns.lookup(host, { all: true });
  if (addrs.length === 0 || addrs.some((a) => isPrivateIp(a.address))) throw new Error("host privado");
}

async function fetchRemote(rawUrl: string): Promise<Buffer> {
  let current = new URL(rawUrl);
  for (let hop = 0; hop < 3; hop++) {
    await assertPublicHost(current);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(current, { redirect: "manual", signal: ctrl.signal });
      if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
        current = new URL(res.headers.get("location")!, current);
        continue;
      }
      if (!res.ok) throw new Error(`status ${res.status}`);
      const len = Number(res.headers.get("content-length") || 0);
      if (len > MAX_LOGO_BYTES) throw new Error("grande");
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > MAX_LOGO_BYTES) throw new Error("grande");
      return buf;
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error("redirecionamentos");
}

async function readLocal(logoUrl: string): Promise<Buffer> {
  const clean = decodeURIComponent(logoUrl.split("?")[0]);
  const rel = clean.replace(/^\/?uploads\//, "");
  const full = path.resolve(UPLOADS_ROOT, rel);
  if (!full.startsWith(UPLOADS_ROOT + path.sep)) throw new Error("caminho");
  const stat = await fs.stat(full);
  if (!stat.isFile() || stat.size > MAX_LOGO_BYTES) throw new Error("arquivo");
  return fs.readFile(full);
}

async function loadLogo(logoUrl: string | null | undefined): Promise<Buffer | null> {
  if (!logoUrl) return null;
  try {
    if (/^https?:\/\//i.test(logoUrl)) return await fetchRemote(logoUrl);
    if (logoUrl.startsWith("/uploads/") || logoUrl.startsWith("uploads/")) return await readLocal(logoUrl);
  } catch {
    // cai no fallback
  }
  return null;
}

function escapeXml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);
}

function safeColor(c: string | null | undefined, fallback = "#7c3aed") {
  return c && /^#[0-9a-fA-F]{6}$/.test(c) ? c : fallback;
}

export type IconVariant = "192" | "512" | "512-maskable";

export async function renderIcon(variant: IconVariant, opts: { name: string; logoUrl?: string | null; brandColor?: string | null }): Promise<Buffer> {
  const size = variant === "192" ? 192 : 512;
  const maskable = variant === "512-maskable";
  const brand = safeColor(opts.brandColor);
  const logo = await loadLogo(opts.logoUrl);

  if (logo) {
    try {
      // maskable: zona segura de 80% (logo em ~60% do lado p/ folga); any: margem de ~12%
      const inner = Math.round(size * (maskable ? 0.6 : 0.76));
      const resized = await sharp(logo, { limitInputPixels: 40_000_000 })
        .resize(inner, inner, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .png()
        .toBuffer();
      return await sharp({ create: { width: size, height: size, channels: 4, background: "#ffffff" } })
        .composite([{ input: resized, gravity: "center" }])
        .png()
        .toBuffer();
    } catch {
      // logo ilegível: fallback
    }
  }

  const letter = escapeXml((opts.name.trim().charAt(0) || "P").toUpperCase());
  const fontSize = Math.round(size * (maskable ? 0.4 : 0.5));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="100%" height="100%" fill="${brand}"/><text x="50%" y="50%" dy=".35em" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="${fontSize}" fill="#ffffff">${letter}</text></svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}
