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

export interface AccentTheme {
  accent: string;
  onAccent: string;
  ink: string; // versão do destaque legível como texto sobre fundo claro
  soft: string;
  softer: string;
  ring: string;
}

export function buildAccentTheme(hex?: string | null): AccentTheme {
  const accent = normalizeHex(hex);
  const rgb = rgbOf(accent);
  const onAccent = contrast(rgb, [255, 255, 255]) >= contrast(rgb, [17, 24, 39]) ? "#ffffff" : "#111827";
  // escurece até ter contraste >= 4.5 com branco (texto de destaque)
  let ink = rgb.slice() as [number, number, number];
  for (let i = 0; i < 30 && contrast(ink, [255, 255, 255]) < 4.5; i++) {
    ink = [ink[0] * 0.92, ink[1] * 0.92, ink[2] * 0.92];
  }
  const [r, g, b] = rgb;
  return {
    accent,
    onAccent,
    ink: toHex(ink),
    soft: `rgba(${r},${g},${b},0.10)`,
    softer: `rgba(${r},${g},${b},0.18)`,
    ring: `rgba(${r},${g},${b},0.35)`,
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
const icsEscape = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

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
