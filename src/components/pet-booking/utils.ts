import type { BookingResult, PetServiceItem, PetSize } from "./types";

// ─── Cores ───────────────────────────────────────────────────────────────────
const DEFAULT_ACCENT = "#7c3aed";

export function normalizeHex(input?: string | null): string {
  if (!input) return DEFAULT_ACCENT;
  let h = input.trim().replace(/^#/, "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  return /^[0-9a-fA-F]{6}$/.test(h) ? `#${h.toLowerCase()}` : DEFAULT_ACCENT;
}

function rgbOf(hex: string): [number, number, number] {
  const h = normalizeHex(hex).slice(1);
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function luminance([r, g, b]: [number, number, number]) {
  const f = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

const contrast = (a: [number, number, number], b: [number, number, number]) => {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};

const toHex = (rgb: number[]) => "#" + rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");

type RGB = [number, number, number];
const WHITE: RGB = [255, 255, 255];
const BLACK: RGB = [0, 0, 0];
const DARK_TEXT: RGB = [15, 23, 42];
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const scale = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

/**
 * Variáveis de cor da página (aplicadas como --pb-* na raiz). Funciona com qualquer cor de destaque:
 *  - solid/on: fundo e texto de botões, sempre com contraste >= 4.5:1;
 *  - ink: o destaque como TEXTO/borda sobre fundo claro (>= 5.6:1 sobre branco, sobra margem para as tintas);
 *  - accent: a cor pura da marca, só para elementos decorativos (capa, ícones grandes).
 */
export interface AccentTheme {
  accent: string;
  solid: string;
  solidHover: string;
  onAccent: string;
  ink: string;
  soft: string;
  softer: string;
  page: string;
  ring: string;
  shadow: string;
}

export function buildAccentTheme(hex?: string | null): AccentTheme {
  const accent = normalizeHex(hex);
  const rgb = rgbOf(accent);

  // Botão: texto branco, ou escuro, o que passar de 4.5:1. Nos tons médios (nenhum dos dois passa) escurece o fundo.
  let solid: RGB = rgb;
  let on: RGB = WHITE;
  if (contrast(solid, WHITE) < 4.5) {
    if (contrast(solid, DARK_TEXT) >= 4.5) on = DARK_TEXT;
    else for (let i = 0; i < 40 && contrast(solid, WHITE) < 4.5; i++) solid = scale(solid, 0.96);
  }
  // Hover: com texto branco escurece o fundo; com texto escuro clareia (assim o contraste nunca cai no hover).
  const solidHover = on === WHITE ? mix(solid, BLACK, 0.12) : mix(solid, WHITE, 0.16);

  // Destaque como texto: escurece até ter margem de contraste com o branco.
  let ink: RGB = rgb;
  for (let i = 0; i < 60 && contrast(ink, WHITE) < 5.6; i++) ink = scale(ink, 0.94);

  const [r, g, b] = rgb;
  return {
    accent,
    solid: toHex(solid),
    solidHover: toHex(solidHover),
    onAccent: toHex(on),
    ink: toHex(ink),
    soft: toHex(mix(WHITE, rgb, 0.1)),
    softer: toHex(mix(WHITE, rgb, 0.2)),
    page: toHex(mix([255, 250, 244], rgb, 0.05)),
    ring: `rgba(${r},${g},${b},0.35)`,
    shadow: `rgba(${Math.round(solid[0])},${Math.round(solid[1])},${Math.round(solid[2])},0.45)`,
  };
}

export function themeVars(theme: AccentTheme): Record<string, string> {
  return {
    "--pb-accent": theme.accent,
    "--pb-solid": theme.solid,
    "--pb-solid-hover": theme.solidHover,
    "--pb-on": theme.onAccent,
    "--pb-ink": theme.ink,
    "--pb-soft": theme.soft,
    "--pb-softer": theme.softer,
    "--pb-page": theme.page,
    "--pb-ring": theme.ring,
    "--pb-shadow": theme.shadow,
  };
}

// ─── Dinheiro / preço ────────────────────────────────────────────────────────
export const fmtBRL = (v: number | string | null | undefined) =>
  Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function priceFor(service: PetServiceItem, size?: PetSize | "" | null): number {
  const bySize = service.price_by_size;
  if (bySize && size && bySize[size] !== undefined && bySize[size] !== null) return Number(bySize[size]);
  return Number(service.price || 0);
}

export function hasSizePricing(service: PetServiceItem) {
  const v = service.price_by_size;
  return !!v && Object.values(v).some((x) => x !== undefined && x !== null && x !== "");
}

export function minPrice(service: PetServiceItem): number {
  if (!hasSizePricing(service)) return Number(service.price || 0);
  const vals = Object.values(service.price_by_size!).filter((x) => x !== undefined && x !== null && x !== "").map(Number);
  return Math.min(...vals);
}

export function fmtDuration(min: number) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h}h${String(m).padStart(2, "0")}` : `${h}h`;
}

// ─── Telefone BR ─────────────────────────────────────────────────────────────
export const phoneDigits = (v: string) => v.replace(/\D/g, "");

export function maskPhone(v: string) {
  let d = phoneDigits(v);
  if (d.startsWith("55") && d.length > 11) d = d.slice(2);
  d = d.slice(0, 11);
  if (d.length === 0) return "";
  if (d.length <= 2) return `(${d}`;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export function isValidPhone(v: string) {
  const d = phoneDigits(v);
  if (d.length !== 10 && d.length !== 11) return false;
  const ddd = Number(d.slice(0, 2));
  if (ddd < 11 || ddd > 99) return false;
  if (d.length === 11 && d[2] !== "9") return false;
  return true;
}

export const isValidEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());

export function whatsappLink(raw?: string | null, text?: string) {
  const d = phoneDigits(raw || "");
  if (!d) return "";
  const full = d.length <= 11 ? `55${d}` : d;
  return `https://wa.me/${full}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

// ─── Datas (sempre no fuso da loja, America/Sao_Paulo) ───────────────────────
const TZ = "America/Sao_Paulo";
const pad = (n: number) => String(n).padStart(2, "0");

export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const monthKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
export const parseYmd = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};

/** Data "hoje" no fuso de São Paulo, como Date local à meia-noite. */
export function todaySP(): Date {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  return parseYmd(parts);
}

export function fmtDateLong(date: string) {
  const s = parseYmd(date).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function fmtDateShort(date: string) {
  return parseYmd(date).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "short" }).replace(".", "");
}

/** "sáb., 13 de dez." para espaços curtos (barra inferior, resumo). */
export function fmtDateCompact(date: string) {
  const s = parseYmd(date).toLocaleDateString("pt-BR", { weekday: "short", day: "numeric", month: "short" });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Soma minutos a um horário "HH:mm" (sem passar da meia-noite). */
export function addMinutes(time: string, min: number) {
  const [h, m] = time.split(":").map(Number);
  const total = Math.min(24 * 60 - 1, (h || 0) * 60 + (m || 0) + min);
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

/** Horário de funcionamento de hoje, no fuso da loja: "09:00 às 12:00 e 13:00 às 18:00" ou null (fechado/sem dado). */
export function todayHoursLabel(weekly?: Record<string, { start: string; end: string }[]>): string | null {
  if (!weekly) return null;
  const blocks = weekly[String(todaySP().getDay())] || [];
  if (!blocks.length) return "Fechado hoje";
  return `Hoje ${blocks.map((b) => `${b.start.replace(":00", "h")}–${b.end.replace(":00", "h")}`).join(" · ")}`;
}

export function fmtInstant(iso: string) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const date = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" }).format(d);
  const time = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
  return `${date.charAt(0).toUpperCase()}${date.slice(1)} às ${time}`;
}

export function periodOf(time: string): "morning" | "afternoon" | "evening" {
  const h = Number(time.slice(0, 2));
  if (h < 12) return "morning";
  if (h < 18) return "afternoon";
  return "evening";
}

export const PERIOD_LABEL = { morning: "Manhã", afternoon: "Tarde", evening: "Noite" } as const;

// ─── Calendário (.ics) ───────────────────────────────────────────────────────
const icsDate = (d: Date) =>
  `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
const icsEscape = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

export function downloadIcs(opts: {
  storeName: string;
  address?: string;
  booking: Pick<BookingResult, "code" | "start_at" | "end_at">;
  serviceName: string;
  petName?: string;
}) {
  const start = new Date(opts.booking.start_at);
  let end = new Date(opts.booking.end_at);
  if (isNaN(start.getTime())) return;
  if (isNaN(end.getTime())) end = new Date(start.getTime() + 60 * 60 * 1000);
  const summary = `${opts.serviceName}${opts.petName ? ` - ${opts.petName}` : ""} (${opts.storeName})`;
  // Os instantes vêm do servidor já corretos (UTC-03:00); em UTC ("Z") o app de
  // calendário converte para o fuso do aparelho, que é o esperado.
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Agenda Pet//PT-BR//",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-TIMEZONE:America/Sao_Paulo",
    "BEGIN:VEVENT",
    `UID:${opts.booking.code}@agenda-pet`,
    `DTSTAMP:${icsDate(new Date())}`,
    `DTSTART:${icsDate(start)}`,
    `DTEND:${icsDate(end)}`,
    `SUMMARY:${icsEscape(summary)}`,
    `DESCRIPTION:${icsEscape(`Agendamento em ${opts.storeName}. Código: ${opts.booking.code}`)}`,
    ...(opts.address ? [`LOCATION:${icsEscape(opts.address)}`] : []),
    "STATUS:CONFIRMED",
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${icsEscape(`Lembrete: ${summary}`)}`,
    "TRIGGER:-PT1H",
    "END:VALARM",
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${icsEscape(`Amanhã: ${summary}`)}`,
    "TRIGGER:-P1D",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  const blob = new Blob([lines.join("\r\n")], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "agendamento.ics";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** Link "Adicionar ao Google Agenda" (alternativa ao .ics, que no Android costuma só baixar o arquivo). */
export function googleCalendarUrl(opts: { storeName: string; address?: string; booking: Pick<BookingResult, "code" | "start_at" | "end_at">; serviceName: string; petName?: string }) {
  const start = new Date(opts.booking.start_at);
  if (isNaN(start.getTime())) return "";
  let end = new Date(opts.booking.end_at);
  if (isNaN(end.getTime())) end = new Date(start.getTime() + 60 * 60 * 1000);
  const p = new URLSearchParams({
    action: "TEMPLATE",
    text: `${opts.serviceName}${opts.petName ? ` - ${opts.petName}` : ""} (${opts.storeName})`,
    dates: `${icsDate(start)}/${icsDate(end)}`,
    details: `Agendamento em ${opts.storeName}. Código: ${opts.booking.code}`,
  });
  if (opts.address) p.set("location", opts.address);
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
}

// ─── Persistência local ──────────────────────────────────────────────────────
const LS_KEY = "pet-booking:tutor";

export function loadSavedForm(): Partial<Record<string, string>> {
  try {
    return JSON.parse(localStorage.getItem(LS_KEY) || "{}") || {};
  } catch {
    return {};
  }
}

export function saveForm(data: Record<string, string>) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(data));
  } catch {
    /* modo privado / cheio */
  }
}

export function clearSavedForm() {
  try {
    localStorage.removeItem(LS_KEY);
  } catch {
    /* ignore */
  }
}

export const STATUS_LABEL: Record<string, string> = {
  pending: "Aguardando confirmação",
  confirmed: "Agendado e confirmado",
  checked_in: "Seu pet chegou",
  in_progress: "Em atendimento",
  ready: "Pronto para buscar",
  done: "Finalizado",
  cancelled: "Cancelado",
  no_show: "Não compareceu",
};
