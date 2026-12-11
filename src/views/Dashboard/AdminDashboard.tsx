import { useState, useEffect, useRef, Suspense, RefObject, ComponentType } from "react";
import { createPortal } from "react-dom";
import { Routes, Route, Link, useLocation, useNavigate } from "react-router-dom";
import {
  BarChart3,
  FileBarChart,
  UserCircle,
  Package,
  ShoppingCart,
  Menu,
  X,
  LogOut,
  LayoutDashboard,
  Box,
  Tags,
  Users,
  Receipt,
  Printer,
  Wallet,
  UserCheck,
  Truck,
  FolderOpen,
  Settings as SettingsIcon,
  Bot,
  Clock3,
  CheckCircle2,
  LineChart,
  ArrowDownCircle,
  ArrowUpCircle,
  CalendarDays,
  FileText,
  Star,
  Target,
  Barcode,
  Calculator,
  Wrench,
  PawPrint,
  Scissors,
  CalendarCheck2,
  ClipboardList,
  FileCheck,
  Terminal,
  ShoppingBag,
  HardHat,
  History,
  Kanban,
  HelpCircle,
  Store,
  Send,
  Link2,
  SlidersHorizontal,
  QrCode as QrCodeIcon,
  RotateCcw,
  MessageCircle,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { useStatusBarStyle } from "../../lib/nativeChrome";
import { cn } from "../../lib/utils";
import { lazyRetry } from "../../lib/lazyRetry";
import { ToastProvider, useToast } from "../../components/ui/Toast";
import { Button, IconButton, PageWrapper } from "../../components/ui";
import { getStoredUser } from "../../lib/session";
import { onRealtime } from "../../lib/realtime";
const MenuSettingsPage = lazyRetry(() => import("./MenuSettingsPage"));
import { MENU_LAYOUT_PREF_KEY, MENU_PROFILES_PREF_KEY, activeLayout, emptyProfiles, isInternalUrl, isValidLayout, isValidProfiles, profilesFromLegacy, resolveMenu, type MenuGroupDef, type MenuItemDef, type MenuProfiles } from "./menuLayout";
import { listHeldSales, type HeldSale } from "../../lib/heldSales";
import OnboardingTour, { maybeAutoStartTour, type OnboardingTourHandle } from "../../components/onboarding/OnboardingTour";

// Sub-views
const Home = lazyRetry(() => import("./Home"));
const AgendaPet = lazyRetry(() => import("./AgendaPet"));
const Inventory = lazyRetry(() => import("./Inventory")); // This will be "Catálogo"
const Stock = lazyRetry(() => import("./Stock")); // This will be "Estoque"
const PDV = lazyRetry(() => import("./PDV"));
const Orders = lazyRetry(() => import("./Orders"));
const ReturnsExchanges = lazyRetry(() => import("./ReturnsExchanges"));
const CardapioQr = lazyRetry(() => import("./CardapioQr"));
const NfceInvoices = lazyRetry(() => import("./NfceInvoices"));
const TerminalTransactions = lazyRetry(() => import("./TerminalTransactions"));
const Finance = lazyRetry(() => import("./Finance"));
const ContasReceber = lazyRetry(() => import("./ContasReceber"));
const ContasPagar = lazyRetry(() => import("./ContasPagar"));
const CalendarioFinanceiro = lazyRetry(() => import("./CalendarioFinanceiro"));
const RelatorioFinanceiro = lazyRetry(() => import("./RelatorioFinanceiro"));
const CashSessionHistory = lazyRetry(() => import("./CashSessionHistory"));
const MeuPerfil = lazyRetry(() => import("./MeuPerfil"));
const Settings = lazyRetry(() => import("./Settings"));
const Customers = lazyRetry(() => import("./Customers"));
const CustomerDetail = lazyRetry(() => import("./CustomerDetail"));
const CustomerFormPage = lazyRetry(() => import("./CustomerFormPage"));
const Suppliers = lazyRetry(() => import("./Suppliers"));
const Categories = lazyRetry(() => import("./Categories"));
const Analytics = lazyRetry(() => import("./Analytics"));
const Loyalty = lazyRetry(() => import("./Loyalty"));
const Quotes = lazyRetry(() => import("./Quotes"));
const QuoteNew = lazyRetry(() => import("./QuoteNew"));
const QuoteDetail = lazyRetry(() => import("./QuoteDetail"));
const Sellers = lazyRetry(() => import("./Sellers"));
const Technicians = lazyRetry(() => import("./Technicians"));
const Goals = lazyRetry(() => import("./Goals"));
const Barcodes = lazyRetry(() => import("./Barcodes"));
const Markup = lazyRetry(() => import("./Markup"));
const Services = lazyRetry(() => import("./Services"));
const ServiceOrders = lazyRetry(() => import("./ServiceOrders"));
const ServiceOrderNew = lazyRetry(() => import("./ServiceOrderNew"));
const ServiceOrderDetail = lazyRetry(() => import("./ServiceOrderDetail"));
const WorkflowBoard = lazyRetry(() => import("./WorkflowBoard"));
const WhatsappChannelConfig = lazyRetry(() => import("./WhatsappChannelConfig"));
const WhatsappAtendimento = lazyRetry(() => import("./WhatsappAtendimento"));
const WhatsappHistory = lazyRetry(() => import("./WhatsappHistory"));
const Consignments = lazyRetry(() => import("./Consignments"));
const Assinatura = lazyRetry(() => import("./Assinatura"));
const SistemaGrafica = lazyRetry(() => import("./SistemaGrafica"));
import IssuerSwitcher from "./IssuerSwitcher";
const MinhaLoja = lazyRetry(() => import("./MinhaLoja"));

// ── Tooltip da sidebar recolhida (portal, foge do overflow do nav) ───────────
function SidebarTooltip({ anchorRef, label }: { anchorRef: RefObject<HTMLElement>; label: string }) {
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);

  const show = () => {
    const r = anchorRef.current?.getBoundingClientRect();
    if (r) setCoords({ top: r.top + r.height / 2, left: r.right + 10 });
  };
  const hide = () => setCoords(null);

  useEffect(() => {
    const el = anchorRef.current;
    if (!el) return;
    el.addEventListener("mouseenter", show);
    el.addEventListener("mouseleave", hide);
    return () => {
      el.removeEventListener("mouseenter", show);
      el.removeEventListener("mouseleave", hide);
    };
  }, [anchorRef]);

  if (!coords) return null;

  return createPortal(
    <div
      style={{ position: "fixed", top: coords.top, left: coords.left, transform: "translateY(-50%)", zIndex: 9999 }}
      className="whitespace-nowrap rounded-lg bg-slate-800 border border-slate-700 px-2.5 py-1.5 text-[11px] font-medium text-white pointer-events-none"
    >
      {label}
    </div>,
    document.body
  );
}

// ── Item de nav com tooltip quando a sidebar está recolhida ──────────────────
function SidebarNavItem({
  to, href, onClick, icon: Icon, label, isActive, isSidebarOpen, badge, badgeLabel, badgeTone, dataTour,
}: {
  /** Rota interna; sem `to`/`href` o item vira um botão de ação (ex.: Tour guiado). */
  to?: string;
  href?: string;
  onClick?: () => void;
  icon: ComponentType<{ size?: number; className?: string }>;
  label: string;
  isActive: boolean;
  isSidebarOpen: boolean;
  badge?: number;
  badgeLabel?: string;
  badgeTone?: "gold";
  dataTour?: string;
}) {
  const ref = useRef<HTMLElement>(null);
  const hasBadge = Boolean(badge);
  const badgeClass = badgeTone === "gold" ? "bg-[#d3a21a] text-slate-950" : "bg-red-500 text-white";
  const className = cn(
    "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[13px] font-medium transition-all duration-200 relative",
    isActive
      ? "bg-[#297ed1] text-white before:absolute before:left-0 before:top-2 before:bottom-2 before:w-1 before:rounded-r-full before:bg-[#f7920c]"
      : "text-slate-400 hover:bg-white/[0.06] hover:text-white"
  );
  const content = (
    <>
      <span className="relative shrink-0">
        <Icon size={16} />
        {hasBadge && !isSidebarOpen && (
          <span className={cn("absolute -top-1.5 -right-1.5 min-w-[14px] h-[14px] px-0.5 rounded-full text-[11px] font-semibold flex items-center justify-center leading-none", badgeClass)}>
            {badge! > 9 ? "9+" : badge}
          </span>
        )}
      </span>
      {isSidebarOpen && <span className="truncate flex-1">{label}</span>}
      {hasBadge && isSidebarOpen && (
        <span className={cn("shrink-0 min-w-[18px] h-[18px] px-1 rounded-full text-[11px] font-semibold flex items-center justify-center leading-none", badgeClass)}>
          {badge! > 99 ? "99+" : badge}
        </span>
      )}
    </>
  );
  return (
    <>
      {to ? (
        <Link ref={ref as RefObject<HTMLAnchorElement>} to={to} data-tour={dataTour} className={className}>{content}</Link>
      ) : href ? (
        <a ref={ref as RefObject<HTMLAnchorElement>} href={href} target="_blank" rel="noreferrer" data-tour={dataTour} className={className}>{content}</a>
      ) : (
        <button ref={ref as RefObject<HTMLButtonElement>} type="button" onClick={onClick} data-tour={dataTour} className={className}>{content}</button>
      )}
      {!isSidebarOpen && <SidebarTooltip anchorRef={ref as RefObject<HTMLElement>} label={hasBadge ? `${label} (${badge} ${badgeLabel ?? "em atraso"})` : label} />}
    </>
  );
}

// ── Botão de rodapé da sidebar com tooltip quando recolhida ──────────────────
function SidebarFooterButton({
  onClick, icon: Icon, label, isSidebarOpen, danger,
}: {
  onClick: () => void;
  icon: ComponentType<{ size?: number; className?: string }>;
  label: string;
  isSidebarOpen: boolean;
  danger?: boolean;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        ref={ref}
        onClick={onClick}
        className={cn(
          "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] font-medium text-slate-400 transition-all duration-200",
          danger ? "hover:bg-red-500/10 hover:text-red-400" : "hover:bg-white/[0.06] hover:text-white"
        )}
      >
        <Icon size={16} className="shrink-0" />
        {isSidebarOpen && <span>{label}</span>}
      </button>
      {!isSidebarOpen && <SidebarTooltip anchorRef={ref} label={label} />}
    </>
  );
}

// Item do drawer mobile: rota interna, link externo (atalho) ou ação (Tour guiado).
function MobileItemTag({
  item, target, onClose, onTour, className, children, ...rest
}: {
  item: MenuItemDef;
  target: { to?: string; href?: string };
  onClose: () => void;
  onTour: () => void;
  className: string;
  children: React.ReactNode;
  "data-tour"?: string;
}) {
  if (target.to) return <Link to={target.to} onClick={onClose} className={className} {...rest}>{children}</Link>;
  if (target.href) return <a href={target.href} target="_blank" rel="noreferrer" onClick={onClose} className={className} {...rest}>{children}</a>;
  return <button type="button" onClick={() => { onClose(); if (item.action === "tour") onTour(); }} className={cn(className, "w-full text-left")} {...rest}>{children}</button>;
}

const SIDEBAR_PREF_KEY = "sidebar_open";
// cache local só para evitar flash visual entre reloads, antes da preferência do backend chegar
const SIDEBAR_CACHE_KEY = "admin_sidebar_open_cache";

async function getPreference<T>(key: string, fallback: T): Promise<T> {
  try {
    const r = await fetch(`/api/preferences/${key}`, {
      headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
    });
    if (!r.ok) return fallback;
    const d = await r.json();
    return d ?? fallback;
  } catch { return fallback; }
}

async function setPreference(key: string, value: unknown) {
  try {
    await fetch(`/api/preferences/${key}`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${localStorage.getItem("token")}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ value }),
    });
  } catch { /* offline: cache local já foi atualizado */ }
}

// Os pollers de 60s abaixo (estoque baixo, vendas em espera, contas a pagar
// vencendo, crediário vencido) sempre criam um array novo a cada resposta,
// mesmo quando o conteúdo é idêntico ao ciclo anterior — isso força React a
// re-renderizar o AdminDashboard inteiro (sidebar + header + rota atual) a
// cada minuto, e como os ~6 pollers são armados quase no mesmo instante
// (todos no mount), a rajada de re-renders em sequência é percebida como uma
// "piscada" da tela. Comparar por id antes de trocar o estado faz React
// pular o re-render quando nada realmente mudou (mesma referência = bail-out).
function setIfChanged<T extends { id: number | string }>(
  setter: (updater: (prev: T[]) => T[]) => void,
  next: T[],
) {
  setter((prev) => {
    if (prev.length === next.length && prev.every((p, i) => p.id === next[i].id)) return prev;
    return next;
  });
}

// ── Toast de estoque crítico ──────────────────────────────────────────────
// Dispara um alerta apenas para produtos que ENTRARAM na lista de estoque
// baixo desde a última vez que o usuário foi avisado. Essa lista de "já
// avisados" fica em localStorage (não só em memória) — assim ela sobrevive a
// reload/HMR e o mesmo aviso não volta a aparecer a cada checagem só porque a
// página recarregou. Um produto só volta a avisar se sair da lista crítica
// (voltou a ter estoque) e cair de novo depois.
const LOW_STOCK_SEEN_KEY = "low_stock_seen_ids";

function loadLowStockSeenIds(): Set<number> {
  try {
    const raw = localStorage.getItem(LOW_STOCK_SEEN_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

function saveLowStockSeenIds(ids: Set<number>) {
  try { localStorage.setItem(LOW_STOCK_SEEN_KEY, JSON.stringify([...ids])); } catch { /* localStorage indisponível */ }
}

function LowStockToastWatcher({ products }: { products: { id: number; name: string; stock_quantity: number }[] }) {
  const { warning } = useToast();
  const seenIds = useRef<Set<number> | null>(null);
  const gotFirstFetch = useRef(false);

  useEffect(() => {
    // Ignora o estado inicial (array vazio) até o primeiro fetch real responder,
    // para não tratar "ainda não carregou" como "loja sem nenhum item crítico".
    if (!gotFirstFetch.current) {
      if (products.length === 0) return;
      gotFirstFetch.current = true;
    }

    if (seenIds.current === null) {
      seenIds.current = loadLowStockSeenIds();
    }

    const currentIds = new Set(products.map((p) => p.id));
    const newlyCritical = products.filter((p) => !seenIds.current!.has(p.id));

    // Mantém só quem ainda está crítico + os novos — quem voltou a ter estoque
    // some da lista, então se cair de novo depois, avisa outra vez.
    const updated = new Set([...seenIds.current].filter((id) => currentIds.has(id)));
    newlyCritical.forEach((p) => updated.add(p.id));
    seenIds.current = updated;
    saveLowStockSeenIds(updated);

    if (newlyCritical.length === 0) return;

    const names = newlyCritical.slice(0, 3).map((p) => p.name).join(", ");
    const extra = newlyCritical.length > 3 ? ` e mais ${newlyCritical.length - 3}` : "";
    const zeroed = newlyCritical.some((p) => p.stock_quantity === 0);
    warning(
      `Estoque ${zeroed ? "esgotado" : "baixo"}: ${names}${extra}`,
      8000,
    );
  }, [products, warning]);

  return null;
}

// Mesma ideia do watcher de estoque baixo acima, mas para vendas em espera (comanda)
// esquecidas — o estoque delas fica reservado indefinidamente até alguém cancelar ou
// retomar, então uma comanda "esquecida" trava produto sem ninguém perceber.
const HELD_SALE_WARNED_KEY = "held_sale_warned_ids";
const HELD_SALE_ALERT_HOURS = 24;

function loadHeldSaleWarnedIds(): Set<number> {
  try {
    const raw = localStorage.getItem(HELD_SALE_WARNED_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

function saveHeldSaleWarnedIds(ids: Set<number>) {
  try { localStorage.setItem(HELD_SALE_WARNED_KEY, JSON.stringify([...ids])); } catch { /* localStorage indisponível */ }
}

function HeldSalesToastWatcher({ sales }: { sales: HeldSale[] }) {
  const { warning } = useToast();
  const warnedIds = useRef<Set<number> | null>(null);

  useEffect(() => {
    if (warnedIds.current === null) {
      warnedIds.current = loadHeldSaleWarnedIds();
    }

    const staleSales = sales.filter(
      (s) => (Date.now() - new Date(s.created_at).getTime()) / 3_600_000 >= HELD_SALE_ALERT_HOURS,
    );
    const currentIds = new Set(sales.map((s) => s.id));

    // Mantém só quem ainda está em espera — se cancelada/retomada some da lista de
    // avisos (não que vá reaparecer com o mesmo id, mas mantém o storage enxuto).
    const updated = new Set([...warnedIds.current].filter((id) => currentIds.has(id)));
    const newlyStale = staleSales.filter((s) => !updated.has(s.id));
    newlyStale.forEach((s) => updated.add(s.id));
    warnedIds.current = updated;
    saveHeldSaleWarnedIds(updated);

    if (newlyStale.length === 0) return;

    if (newlyStale.length === 1) {
      const s = newlyStale[0];
      warning(`Venda em espera #${String(s.number).padStart(4, "0")} está aberta há mais de ${HELD_SALE_ALERT_HOURS}h — o estoque reservado continua preso.`, 10000);
    } else {
      warning(`${newlyStale.length} vendas em espera estão abertas há mais de ${HELD_SALE_ALERT_HOURS}h — o estoque reservado continua preso.`, 10000);
    }
  }, [sales, warning]);

  return null;
}

// Mesmo padrão dos dois watchers acima, agora para contas a pagar vencendo em breve —
// evita a surpresa de só descobrir que uma conta vence hoje quando ela já está atrasada.
const DUE_SOON_BILLS_SEEN_KEY = "due_soon_bills_seen_ids";
const DUE_SOON_DAYS = 3;

function loadDueSoonSeenIds(): Set<number> {
  try {
    const raw = localStorage.getItem(DUE_SOON_BILLS_SEEN_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

function saveDueSoonSeenIds(ids: Set<number>) {
  try { localStorage.setItem(DUE_SOON_BILLS_SEEN_KEY, JSON.stringify([...ids])); } catch { /* localStorage indisponível */ }
}

interface DueSoonBill { id: number; description: string; due_date: string; amount: number }

function DueSoonBillsToastWatcher({ bills }: { bills: DueSoonBill[] }) {
  const { warning } = useToast();
  const seenIds = useRef<Set<number> | null>(null);

  useEffect(() => {
    if (seenIds.current === null) {
      seenIds.current = loadDueSoonSeenIds();
    }

    const currentIds = new Set(bills.map((b) => b.id));
    const newlyDueSoon = bills.filter((b) => !seenIds.current!.has(b.id));

    // Mantém só quem ainda está vencendo em breve — se foi paga ou já venceu (virou
    // "vencida", sai desta lista) some do storage, e pode avisar de novo se reaparecer.
    const updated = new Set([...seenIds.current].filter((id) => currentIds.has(id)));
    newlyDueSoon.forEach((b) => updated.add(b.id));
    seenIds.current = updated;
    saveDueSoonSeenIds(updated);

    if (newlyDueSoon.length === 0) return;

    if (newlyDueSoon.length === 1) {
      const b = newlyDueSoon[0];
      warning(`Conta a pagar vencendo em breve: ${b.description} — R$ ${Number(b.amount).toFixed(2)}`, 8000);
    } else {
      warning(`${newlyDueSoon.length} contas a pagar vencendo nos próximos ${DUE_SOON_DAYS} dias`, 8000);
    }
  }, [bills, warning]);

  return null;
}

// Mesmo padrão dos watchers acima, agora para parcelas de crediário já vencidas
// (não "vencendo em breve" como as contas a pagar — crediário já atrasado é o que
// mais importa avisar, já que é dinheiro de cliente parado).
const OVERDUE_INSTALLMENTS_SEEN_KEY = "overdue_installments_seen_ids";

function loadOverdueInstallmentsSeenIds(): Set<number> {
  try {
    const raw = localStorage.getItem(OVERDUE_INSTALLMENTS_SEEN_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

function saveOverdueInstallmentsSeenIds(ids: Set<number>) {
  try { localStorage.setItem(OVERDUE_INSTALLMENTS_SEEN_KEY, JSON.stringify([...ids])); } catch { /* localStorage indisponível */ }
}

interface OverdueInstallment { id: number; customer_name: string; due_date: string; remaining: number }

function OverdueInstallmentsToastWatcher({ installments }: { installments: OverdueInstallment[] }) {
  const { warning } = useToast();
  const seenIds = useRef<Set<number> | null>(null);

  useEffect(() => {
    if (seenIds.current === null) {
      seenIds.current = loadOverdueInstallmentsSeenIds();
    }

    const currentIds = new Set(installments.map((i) => i.id));
    const newlyOverdue = installments.filter((i) => !seenIds.current!.has(i.id));

    // Mantém só quem ainda está vencido — se foi paga sai desta lista, e pode
    // avisar de novo se o cliente atrasar outra parcela depois.
    const updated = new Set([...seenIds.current].filter((id) => currentIds.has(id)));
    newlyOverdue.forEach((i) => updated.add(i.id));
    seenIds.current = updated;
    saveOverdueInstallmentsSeenIds(updated);

    if (newlyOverdue.length === 0) return;

    if (newlyOverdue.length === 1) {
      const i = newlyOverdue[0];
      warning(`Parcela de crediário vencida: ${i.customer_name} — R$ ${i.remaining.toFixed(2)}`, 8000);
    } else {
      const total = newlyOverdue.reduce((sum, i) => sum + i.remaining, 0);
      warning(`${newlyOverdue.length} parcelas de crediário vencidas — R$ ${total.toFixed(2)} no total`, 8000);
    }
  }, [installments, warning]);

  return null;
}

// Mesmo padrão de dedupe-por-localStorage, agora para parcelas de crediário
// vencendo nos próximos DUE_SOON_DAYS dias (ainda não vencidas) — espelha
// DueSoonBillsToastWatcher, que já existe para contas a pagar.
const DUE_SOON_INSTALLMENTS_SEEN_KEY = "due_soon_installments_seen_ids";

function loadDueSoonInstallmentsSeenIds(): Set<number> {
  try {
    const raw = localStorage.getItem(DUE_SOON_INSTALLMENTS_SEEN_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

function saveDueSoonInstallmentsSeenIds(ids: Set<number>) {
  try { localStorage.setItem(DUE_SOON_INSTALLMENTS_SEEN_KEY, JSON.stringify([...ids])); } catch { /* localStorage indisponível */ }
}

function DueSoonInstallmentsToastWatcher({ installments }: { installments: OverdueInstallment[] }) {
  const { warning } = useToast();
  const seenIds = useRef<Set<number> | null>(null);

  useEffect(() => {
    if (seenIds.current === null) {
      seenIds.current = loadDueSoonInstallmentsSeenIds();
    }

    const currentIds = new Set(installments.map((i) => i.id));
    const newlyDueSoon = installments.filter((i) => !seenIds.current!.has(i.id));

    // Mantém só quem ainda está vencendo em breve — se foi paga ou já venceu
    // (virou "vencida", sai desta lista) some do storage, e pode avisar de novo
    // se reaparecer (ex: parcela nova entrando na janela dos próximos dias).
    const updated = new Set([...seenIds.current].filter((id) => currentIds.has(id)));
    newlyDueSoon.forEach((i) => updated.add(i.id));
    seenIds.current = updated;
    saveDueSoonInstallmentsSeenIds(updated);

    if (newlyDueSoon.length === 0) return;

    if (newlyDueSoon.length === 1) {
      const i = newlyDueSoon[0];
      warning(`Parcela de crediário vencendo em breve: ${i.customer_name} — R$ ${i.remaining.toFixed(2)}`, 8000);
    } else {
      const total = newlyDueSoon.reduce((sum, i) => sum + i.remaining, 0);
      warning(`${newlyDueSoon.length} parcelas de crediário vencendo nos próximos ${DUE_SOON_DAYS} dias — R$ ${total.toFixed(2)} no total`, 8000);
    }
  }, [installments, warning]);

  return null;
}

// PDV ocupa a tela toda; as demais telas recebem o espaçamento padrão uma única vez.
function AdminPage({ pdv, children }: { pdv: boolean; children: React.ReactNode }) {
  return pdv ? <>{children}</> : <PageWrapper>{children}</PageWrapper>;
}

export default function AdminDashboard() {
  const [isSidebarOpen, setIsSidebarOpen] = useState(() => {
    if (window.innerWidth <= 1024) return false;
    const cached = localStorage.getItem(SIDEBAR_CACHE_KEY);
    return cached !== null ? cached === "true" : true;
  });
  // O módulo Sistema Gráfica só aparece se o Super Admin liberou para esta loja. A cópia do login pode estar velha: o servidor confirma abaixo.
  const [graficaEnabled, setGraficaEnabled] = useState<boolean>(() => !!getStoredUser()?.grafica_system_enabled);
  const [tenantSlug, setTenantSlug] = useState<string>("");
  const [tenantPublicUrl, setTenantPublicUrl] = useState<string>("");
  const [tenantName, setTenantName] = useState<string>("Nexus ERP");
  const [menuProfiles, setMenuProfiles] = useState<MenuProfiles>(emptyProfiles);
  const [overdueConsignments, setOverdueConsignments] = useState(0);
  const [lowStockProducts, setLowStockProducts] = useState<{ id: number; name: string; stock_quantity: number }[]>([]);
  const lowStockCount = lowStockProducts.length;
  const [heldSales, setHeldSales] = useState<HeldSale[]>([]);
  const [dueSoonBills, setDueSoonBills] = useState<DueSoonBill[]>([]);
  const [overdueInstallments, setOverdueInstallments] = useState<OverdueInstallment[]>([]);
  const [dueSoonInstallments, setDueSoonInstallments] = useState<OverdueInstallment[]>([]);
  // Contas a receber lançadas manualmente (aba Administrativo) vencidas ou vencendo em breve.
  const [receivableAlertCount, setReceivableAlertCount] = useState(0);
  // App do celular: menu lateral é escuro (ícones claros na barra de status); telas do sistema são claras.
  useStatusBarStyle(isSidebarOpen && typeof window !== "undefined" && window.innerWidth < 1024);
  const [subscriptionOverdue, setSubscriptionOverdue] = useState(false);
  const [whatsappCounts, setWhatsappCounts] = useState({ bot: 0, queued: 0, assigned: 0, closed: 0 });
  const location = useLocation();
  const navigate = useNavigate();
  const onboardingTourRef = useRef<OnboardingTourHandle>(null);

  // Aviso visual (não bloqueante) de sacolas de consignação em atraso —
  // vem sempre do backend, então sobrevive a navegação/relogin sem precisar
  // de estado local: some sozinho quando a sacola for resolvida no banco.
  useEffect(() => {
    let cancelled = false;
    const fetchOverdue = async () => {
      try {
        const res = await fetch("/api/consignments/overdue-count", {
          headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
        });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!cancelled) setOverdueConsignments(Number(data?.count) || 0);
      } catch { /* silencioso — badge apenas não atualiza nesta rodada */ }
    };
    fetchOverdue();
    const interval = setInterval(fetchOverdue, 60000);
    return () => { cancelled = true; clearInterval(interval); };
  }, []);

  // Contadores do atendimento ficam no menu para que as quatro telas possam
  // focar apenas nas conversas, sem cartões repetidos no topo.
  useEffect(() => {
    let cancelled = false;
    const fetchWhatsappCounts = async () => {
      try {
        const res = await fetch("/api/whatsapp/overview", {
          headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
        });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        const stats = data?.stats ?? {};
        if (!cancelled) setWhatsappCounts({
          bot: Number(stats.bot_conversations) || 0,
          queued: Number(stats.queued_conversations) || 0,
          assigned: Number(stats.assigned_conversations) || 0,
          closed: Number(stats.closed_conversations) || 0,
        });
      } catch { /* silencioso — contador apenas não atualiza nesta rodada */ }
    };
    fetchWhatsappCounts();
    const interval = setInterval(fetchWhatsappCounts, 15_000);
    return () => { cancelled = true; clearInterval(interval); };
  }, []);

  // Aviso visual de estoque baixo/esgotado (abaixo do Estoque Mínimo de cada produto) — mesmo padrão do de consignação.
  useEffect(() => {
    let cancelled = false;
    const fetchLowStock = async () => {
      try {
        const res = await fetch("/api/products/low-stock-count", {
          headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
        });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!cancelled) setIfChanged(setLowStockProducts, Array.isArray(data?.products) ? data.products : []);
      } catch { /* silencioso — badge apenas não atualiza nesta rodada */ }
    };
    fetchLowStock();
    const interval = setInterval(fetchLowStock, 60000);
    return () => { cancelled = true; clearInterval(interval); };
  }, []);

  // Vendas em espera (comanda) esquecidas há muito tempo — mesmo padrão de polling.
  useEffect(() => {
    let cancelled = false;
    const fetchHeldSales = async () => {
      try {
        const data = await listHeldSales(localStorage.getItem("token") ?? "", "held");
        if (!cancelled) setIfChanged(setHeldSales, data);
      } catch { /* silencioso — nesta rodada só não atualiza */ }
    };
    fetchHeldSales();
    const interval = setInterval(fetchHeldSales, 60000);
    return () => { cancelled = true; clearInterval(interval); };
  }, []);

  // Contas a pagar vencendo nos próximos dias — filtra no cliente, sem endpoint dedicado
  // (a mesma lista que Contas a Pagar já busca no mount, aqui só reaproveitada).
  useEffect(() => {
    let cancelled = false;
    const fetchDueSoon = async () => {
      try {
        const res = await fetch("/api/accounts-payable", {
          headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
        });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!Array.isArray(data)) return;
        const now = Date.now();
        const soon = data.filter((b: { status: string; due_date: string }) => {
          if (b.status !== "pending") return false;
          const daysUntil = (new Date(b.due_date.substring(0, 10) + "T23:59:59").getTime() - now) / 86_400_000;
          return daysUntil >= 0 && daysUntil <= DUE_SOON_DAYS;
        });
        if (!cancelled) setIfChanged(setDueSoonBills, soon);
      } catch { /* silencioso — nesta rodada só não atualiza */ }
    };
    fetchDueSoon();
    const interval = setInterval(fetchDueSoon, 60000);
    // Excluir/baixar/editar uma conta atualiza o aviso na hora, sem esperar o ciclo de 60s.
    const stopRealtime = onRealtime("finance:changed", fetchDueSoon);
    return () => { cancelled = true; clearInterval(interval); stopRealtime(); };
  }, []);

  // Parcelas de crediário vencidas e vencendo em breve — mesmo endpoint (já
  // retorna com o saldo restante calculado), dividido client-side nas duas
  // janelas, mesmo padrão de polling dos demais badges.
  useEffect(() => {
    let cancelled = false;
    const fetchInstallments = async () => {
      try {
        const res = await fetch("/api/customers/debts/installments", {
          headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
        });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!Array.isArray(data)) return;
        const now = Date.now();
        const overdue = data.filter((i: { due_date: string }) => new Date(i.due_date).getTime() < now);
        const dueSoon = data.filter((i: { due_date: string }) => {
          const daysUntil = (new Date(i.due_date).getTime() - now) / 86_400_000;
          return daysUntil >= 0 && daysUntil <= DUE_SOON_DAYS;
        });
        if (!cancelled) {
          setIfChanged(setOverdueInstallments, overdue);
          setIfChanged(setDueSoonInstallments, dueSoon);
        }
      } catch { /* silencioso — badge apenas não atualiza nesta rodada */ }
    };
    fetchInstallments();
    const interval = setInterval(fetchInstallments, 60000);
    const stopRealtime = onRealtime("finance:changed", fetchInstallments);
    return () => { cancelled = true; clearInterval(interval); stopRealtime(); };
  }, []);

  // Contas a receber administrativas: o aviso do menu antes só contava parcelas de crediário,
  // por isso não batia com os cards da tela Contas a Receber.
  useEffect(() => {
    let cancelled = false;
    const fetchReceivables = async () => {
      try {
        const res = await fetch("/api/accounts-receivable", {
          headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
        });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!Array.isArray(data)) return;
        const now = Date.now();
        const alerts = data.filter((a: { status: string; due_date: string }) => {
          if (a.status !== "pending" && a.status !== "overdue") return false;
          const due = new Date(a.due_date.substring(0, 10) + "T23:59:59").getTime();
          return due < now || (due - now) / 86_400_000 <= DUE_SOON_DAYS;
        });
        if (!cancelled) setReceivableAlertCount(alerts.length);
      } catch { /* silencioso */ }
    };
    fetchReceivables();
    const interval = setInterval(fetchReceivables, 60000);
    const stopRealtime = onRealtime("finance:changed", fetchReceivables);
    return () => { cancelled = true; clearInterval(interval); stopRealtime(); };
  }, []);

  // Bolinha de aviso no menu "Assinatura" quando a mensalidade do Box Sys está em atraso
  // ou já suspensa por inadimplência — mesmo padrão de polling dos demais badges.
  useEffect(() => {
    let cancelled = false;
    const fetchBillingStatus = async () => {
      try {
        const res = await fetch("/api/tenant/billing", {
          headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
        });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!cancelled) setSubscriptionOverdue(!!data && (data.status === "overdue" || data.status === "suspended"));
      } catch { /* silencioso — badge apenas não atualiza nesta rodada */ }
    };
    fetchBillingStatus();
    const interval = setInterval(fetchBillingStatus, 60000);
    return () => { cancelled = true; clearInterval(interval); };
  }, []);

  const toggleSidebar = (value: boolean) => {
    setIsSidebarOpen(value);
    if (window.innerWidth > 1024) {
      localStorage.setItem(SIDEBAR_CACHE_KEY, String(value));
      setPreference(SIDEBAR_PREF_KEY, value);
    }
  };

  // Busca a preferência real do usuário no backend assim que o painel carrega
  useEffect(() => {
    if (window.innerWidth <= 1024) return;
    getPreference<boolean | null>(SIDEBAR_PREF_KEY, null).then((saved) => {
      if (saved !== null) {
        setIsSidebarOpen(saved);
        localStorage.setItem(SIDEBAR_CACHE_KEY, String(saved));
      }
    });
  }, []);

  useEffect(() => {
    const handleResize = () => {
      // Em telas pequenas o menu sempre fecha; em telas grandes volta à preferência em cache
      if (window.innerWidth <= 1024) {
        setIsSidebarOpen(false);
      } else {
        const cached = localStorage.getItem(SIDEBAR_CACHE_KEY);
        setIsSidebarOpen(cached !== null ? cached === "true" : true);
      }
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // Dispara o tour guiado automaticamente no primeiro acesso ao painel (ver
  // OnboardingTour.tsx — checa a preferência has_seen_onboarding_tour no
  // backend e só roda se o usuário ainda não viu).
  useEffect(() => {
    maybeAutoStartTour(() => onboardingTourRef.current?.start());
  }, []);

  // Layout do menu lateral escolhido pelo usuário (ordem, grupos, ocultos e atalhos).
  useEffect(() => {
    getPreference<unknown>(MENU_PROFILES_PREF_KEY, null).then(async (value) => {
      if (isValidProfiles(value)) return setMenuProfiles(value);
      // Migração: layout único salvo antes dos perfis de menu.
      const legacy = await getPreference<unknown>(MENU_LAYOUT_PREF_KEY, null);
      if (isValidLayout(legacy)) setMenuProfiles(profilesFromLegacy(legacy));
    });
  }, []);

  const allMenuGroups = [
    {
      // Só aparece nas lojas com a Agenda Pet liberada (banho, tosa e outros serviços pet).
      label: "Pet",
      items: [
        { icon: CalendarCheck2, label: "Agenda",              path: "/admin/agenda-pet",               key: "agenda_pet" },
        { icon: PawPrint,       label: "Pets & Tutores",      path: "/admin/agenda-pet/pets",          key: "agenda_pet" },
        { icon: Scissors,       label: "Serviços Pet",        path: "/admin/agenda-pet/servicos",      key: "agenda_pet" },
        { icon: Users,          label: "Profissionais",       path: "/admin/agenda-pet/profissionais", key: "agenda_pet" },
        { icon: Clock3,         label: "Horários & Folgas",   path: "/admin/agenda-pet/horarios",      key: "agenda_pet" },
        { icon: Link2,          label: "Página de agendamento", path: "/admin/agenda-pet/pagina",      key: "agenda_pet" },
        { icon: MessageCircle,  label: "Mensagens Pet",       path: "/admin/agenda-pet/mensagens",     key: "agenda_pet" },
      ],
    },
    {
      label: "Operação",
      items: [
        { icon: LayoutDashboard, label: "Visão Geral",   path: "/admin",                key: "dashboard" },
        { icon: ShoppingCart,    label: "PDV — Caixa",   path: "/admin/pdv",             key: "pdv" },
        { icon: Wallet,          label: "Fluxo de Caixa", path: "/admin/finance",        key: "finance" },
        { icon: Receipt,         label: "Pedidos",        path: "/admin/orders",         key: "orders" },
        { icon: RotateCcw,       label: "Trocas e Devoluções", path: "/admin/trocas-devolucoes", key: "orders" },
        { icon: QrCodeIcon,      label: "Cardápio digital", path: "/admin/cardapio-qr",    key: "cardapio_qr" },
        { icon: FileCheck,       label: "Notas Fiscais",  path: "/admin/notas-fiscais",  key: "notas_fiscais" },
        { icon: Terminal,        label: "Maquininhas",    path: "/admin/maquininhas",    key: "maquininhas" },
        { icon: FileText,        label: "Orçamentos",     path: "/admin/orcamentos",     key: "orcamentos" },
        { icon: ClipboardList,   label: "Ordens de Serviço", path: "/admin/ordens-servico", key: "ordens_servico" },
        { icon: Kanban,          label: "Fluxo de Produção", path: "/admin/fluxo-producao", key: "fluxo_producao" },
        { icon: ShoppingBag,     label: "Consignação",    path: "/admin/consignacoes",   key: "consignacoes" },
      ],
    },
    {
      label: "Catálogo & Estoque",
      items: [
        { icon: Tags,        label: "Catálogo",      path: "/admin/catalog",     key: "catalog" },
        { icon: Box,         label: "Estoque",        path: "/admin/stock",      key: "stock" },
        { icon: Calculator,  label: "Markup",         path: "/admin/markup",     key: "markup" },
        { icon: Barcode,     label: "Etiquetas",      path: "/admin/etiquetas",  key: "etiquetas" },
        { icon: FolderOpen,  label: "Categorias",     path: "/admin/categories", key: "categories" },
        { icon: Truck,       label: "Fornecedores",   path: "/admin/suppliers", key: "suppliers" },
      ],
    },
    {
      label: "Financeiro",
      items: [
        { icon: ArrowDownCircle,  label: "Contas a Receber",  path: "/admin/contas-receber", key: "contas_receber" },
        { icon: ArrowUpCircle,    label: "Contas a Pagar",    path: "/admin/contas-pagar",   key: "contas_pagar" },
        { icon: History,          label: "Histórico de Caixa", path: "/admin/historico-caixa", key: "historico_caixa" },
        { icon: CalendarDays,     label: "Calendário Financeiro", path: "/admin/calendario-financeiro", key: "calendario_financeiro" },
        { icon: FileBarChart,     label: "Relatório Financeiro", path: "/admin/relatorio-financeiro", key: "relatorio_financeiro" },
        { icon: Target,           label: "Metas",             path: "/admin/metas",          key: "metas" },
        { icon: LineChart,        label: "Relatórios",        path: "/admin/analytics",      key: "analytics" },
      ],
    },
    {
      label: "Clientes & Marketing",
      items: [
        { icon: Users,       label: "Clientes", path: "/admin/customers",  key: "customers" },
        { icon: Star,        label: "Vendedores",      path: "/admin/vendedores", key: "vendedores" },
        { icon: HardHat,     label: "Técnicos",        path: "/admin/tecnicos",   key: "tecnicos" },
        { icon: Wrench,      label: "Serviços",        path: "/admin/servicos",   key: "servicos" },
        { icon: UserCheck,   label: "Fidelidade",      path: "/admin/loyalty",    key: "loyalty" },
      ],
    },
    {
      label: "Atendimento WhatsApp",
      items: [
        { icon: Bot,           label: "Bot de atendimento",   path: "/admin/atendimento/bot",          key: "whatsapp" },
        { icon: Clock3,        label: "Fila de espera",       path: "/admin/atendimento/fila",         key: "whatsapp" },
        { icon: UserCheck,     label: "Em atendimento",       path: "/admin/atendimento/em-andamento", key: "whatsapp" },
        { icon: CheckCircle2,  label: "Finalizados",           path: "/admin/atendimento/finalizados",  key: "whatsapp" },
        { icon: Send,          label: "Iniciar conversa",      path: "/admin/whatsapp?acao=iniciar",   key: "whatsapp" },
        { icon: SettingsIcon,  label: "Configurar bot",         path: "/admin/whatsapp",                key: "whatsapp" },
      ],
    },
    {
      label: "Minha Loja",
      items: [
        { icon: Store, label: "Minha Loja", path: "/admin/minha-loja", key: "my_store" },
      ],
    },
    {
      label: "Sistema",
      items: [
        { icon: Printer,      label: "Sistema Gráfica", path: "/admin/sistema-grafica", key: "sistema_grafica" },
        { icon: Receipt,      label: "Assinatura",    path: "/admin/assinatura", key: "assinatura" },
        { icon: SettingsIcon, label: "Configurações", path: "/admin/settings", key: "settings" },
        { icon: HelpCircle,   label: "Tour guiado",   path: "action:tour",       key: "tour", action: "tour" as const },
        { icon: UserCircle,   label: "Meu Perfil",    path: "/admin/meu-perfil", key: "meu_perfil" },
      ],
    },
  ];

  // Usuários "admin" veem tudo; demais perfis só veem os menus liberados
  // explicitamente (user.menus, gravado no login — ver Settings > Time & Acessos).
  const currentUser = getStoredUser();
  const allowedMenus = currentUser?.menus ?? [];
  const planFeatures = currentUser?.plan_features;
  const alwaysAvailable = ["dashboard", "settings", "my_store", "tour", "meu_perfil", "cardapio_qr", "sistema_grafica"];
  const canSeeMenu = (key: string) => {
    const isIncludedInPlan = !Array.isArray(planFeatures) || alwaysAvailable.includes(key) || planFeatures.includes(key);
    return isIncludedInPlan && (currentUser?.role === "admin" || allowedMenus.includes(key) || key === "tour" || key === "meu_perfil");
  };

  // Módulos liberados pelo Super Admin por tenant (feature flag da loja inteira,
  // independente de role/permissão individual) — some do menu pra todo mundo se desligado.
  const tenantModuleGate: Record<string, boolean> = {
    fluxo_producao: !!currentUser?.fluxo_producao_enabled,
    agenda_pet: !!currentUser?.pet_enabled,
    cardapio_qr: !!currentUser?.food_enabled,
    sistema_grafica: graficaEnabled,
  };
  const isTenantModuleEnabled = (key: string) => tenantModuleGate[key] ?? true;
  // Loja de banho e tosa (Agenda Pet): menu mais limpo, sem o que é de oficina/indústria/fiscal.
  const PET_HIDDEN_PATHS = new Set([
    "/admin/notas-fiscais", "/admin/maquininhas", "/admin/orcamentos", "/admin/ordens-servico", "/admin/fluxo-producao",
    "/admin/consignacoes", "/admin/trocas-devolucoes", "/admin/vendedores", "/admin/tecnicos", "/admin/servicos",
    "/admin/markup", "/admin/etiquetas", "/admin/cardapio-qr", "/admin/sistema-grafica",
  ]);
  const isHiddenForPet = (path: string) => !!currentUser?.pet_enabled && PET_HIDDEN_PATHS.has(path);

  const slugify = (label: string) => label.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  // Grupos já filtrados por permissão/plano; o layout do usuário só reorganiza o que sobra daqui.
  const permittedGroups: MenuGroupDef[] = allMenuGroups.map((g) => ({
    id: slugify(g.label),
    label: g.label,
    items: g.items.filter((item) => canSeeMenu(item.key) && isTenantModuleEnabled(item.key) && !isHiddenForPet(item.path)),
  }));
  const menuGroups = resolveMenu(permittedGroups, activeLayout(menuProfiles), Link2).groups;

  const saveMenuProfiles = (next: MenuProfiles) => {
    setMenuProfiles(next);
    void setPreference(MENU_PROFILES_PREF_KEY, next);
  };

  // Renderiza um item de menu do usuário: rota interna, link externo ou ação (tour).
  const startTour = () => onboardingTourRef.current?.start();
  const itemTarget = (item: MenuItemDef) => {
    if (item.href) return { to: isInternalUrl(item.href) ? item.href : undefined, href: isInternalUrl(item.href) ? undefined : item.href };
    return { to: item.action ? undefined : item.path, href: undefined };
  };

  // flat list for header label lookup and mobile nav
  const menuItems = menuGroups.flatMap((g) => g.items);

  // Mapeia itens de menu específicos para os seletores que o OnboardingTour usa
  // para destacá-los (ver src/components/onboarding/OnboardingTour.tsx).
  const tourDataAttr: Record<string, string> = {
    catalog: "menu-catalog",
    categories: "menu-categories",
    pdv: "menu-pdv",
    settings: "menu-settings",
  };

  const viewPublicStore = () => {
    const isLocal = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
    window.open(isLocal ? `/s/${tenantSlug}` : (tenantPublicUrl || `/s/${tenantSlug}`), "_blank");
  };

  const handleLogout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    navigate("/login");
  };

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) { navigate("/login"); return; }

    // PDV-only users must not access the admin panel
    try {
      const stored = localStorage.getItem("user");
      if (stored) {
        const u = JSON.parse(stored);
        if (u?.role === "pdv") { navigate("/pdv", { replace: true }); return; }
      }
    } catch { /* ignore */ }

    // Fetch tenant info to get the real slug
    fetch("/api/tenant", {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => {
        if (r.status === 401 || r.status === 403) {
          localStorage.removeItem("token");
          localStorage.removeItem("user");
          navigate("/login");
          return null;
        }
        return r.json();
      })
      .then((data) => {
        if (!data) return;
        if (typeof data?.grafica_system_enabled === "boolean") setGraficaEnabled(data.grafica_system_enabled);
        if (data?.slug) setTenantSlug(data.slug);
        if (data?.name) setTenantName(data.name);
        if (data?.public_url) setTenantPublicUrl(data.public_url);
      })
      .catch(() => {});
  }, [navigate]);

  const isPDV = location.pathname === "/admin/pdv";

  return (
    <ToastProvider>
    <LowStockToastWatcher products={lowStockProducts} />
    <HeldSalesToastWatcher sales={heldSales} />
    <DueSoonBillsToastWatcher bills={dueSoonBills} />
    <OverdueInstallmentsToastWatcher installments={overdueInstallments} />
    <DueSoonInstallmentsToastWatcher installments={dueSoonInstallments} />
    <OnboardingTour
      ref={onboardingTourRef}
      isSidebarOpen={isSidebarOpen}
      setIsSidebarOpen={setIsSidebarOpen}
      isMobile={window.innerWidth <= 1024}
      navigate={navigate}
    />
    <div className="flex h-screen bg-[#f8fafc] overflow-hidden font-sans text-slate-800 relative">

      {/* ── SIDEBAR DESKTOP ─────────────────────────────────────────────── */}
      <aside data-tour="sidebar" className={cn(
        "bg-[#0b1327] text-slate-300 hidden lg:flex flex-col border-r border-white/10 transition-all duration-300 shrink-0",
        isSidebarOpen ? "w-64" : "w-[64px]"
      )}>
        {/* Logo */}
        <div className={cn(
          "flex items-center gap-3 border-b border-white/10 h-[72px] shrink-0",
          isSidebarOpen ? "px-4" : "px-0 justify-center"
        )}>
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/10 ring-1 ring-white/10">
            <img src="/system/favicon.png" alt="BoxSys" className="h-8 w-8 object-contain" />
          </div>
          {isSidebarOpen && (
            <div className="min-w-0">
              <p className="text-[11px] font-semibold leading-none">
                <span className="text-[#f58d0a]">Store</span><span className="text-[#297ed1]"> BoxSys</span>
              </p>
              <p className="text-[13px] font-medium text-white leading-tight truncate mt-1">{tenantName}</p>
            </div>
          )}
        </div>

        {/* Nav */}
        <nav className="flex-1 overflow-y-auto pdv-scroll-dark py-3 px-2.5 space-y-4">
          {menuGroups.map((group) => (
            <div key={group.label}>
              {isSidebarOpen && (
                <p className="mb-1.5 px-2.5 text-[11px] font-semibold text-slate-500">
                  {group.label}
                </p>
              )}
              {!isSidebarOpen && <div className="my-1 mx-2 border-t border-white/5" />}
              <div className="space-y-px">
                {group.items.map((item) => {
                  const isActive = location.pathname === item.path || (item.path === "/admin" && location.pathname === "/admin/");
                  return (
                    <SidebarNavItem
                      key={item.path}
                      {...itemTarget(item)}
                      onClick={item.action === "tour" ? startTour : undefined}
                      icon={item.icon}
                      label={item.label}
                      isActive={isActive}
                      isSidebarOpen={isSidebarOpen}
                      dataTour={tourDataAttr[item.key]}
                      badge={
                        item.path === "/admin/consignacoes" ? overdueConsignments
                          : item.path === "/admin/stock" ? lowStockCount
                          : item.path === "/admin/contas-pagar" ? dueSoonBills.length
                          : item.path === "/admin/contas-receber" ? overdueInstallments.length + dueSoonInstallments.length + receivableAlertCount
                          : item.path === "/admin/assinatura" ? (subscriptionOverdue ? 1 : 0)
                          : item.path === "/admin/atendimento/bot" ? whatsappCounts.bot
                          : item.path === "/admin/atendimento/fila" ? whatsappCounts.queued
                          : item.path === "/admin/atendimento/em-andamento" ? whatsappCounts.assigned
                          : undefined
                      }
                      badgeLabel={
                        item.path === "/admin/stock" ? "com estoque baixo"
                          : item.path === "/admin/contas-pagar" ? "vencendo em breve"
                          : item.path === "/admin/contas-receber" ? "contas e parcelas vencidas ou vencendo em breve"
                          : item.path === "/admin/assinatura" ? "em atraso"
                          : item.path.startsWith("/admin/atendimento/") ? "atendimentos"
                          : undefined
                      }
                      badgeTone={item.path.startsWith("/admin/atendimento/") ? "gold" : undefined}
                    />
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Footer */}
        <div className="border-t border-white/10 p-2.5 space-y-0.5">
          <SidebarFooterButton onClick={() => navigate("/admin/personalizar-menu")} icon={SlidersHorizontal} label="Personalizar menu" isSidebarOpen={isSidebarOpen} />
          <SidebarFooterButton onClick={viewPublicStore} icon={Package} label="Ver Loja" isSidebarOpen={isSidebarOpen} />
          <SidebarFooterButton onClick={handleLogout} icon={LogOut} label="Sair" isSidebarOpen={isSidebarOpen} danger />
        </div>
      </aside>

      {/* ── MOBILE OVERLAY ──────────────────────────────────────────────── */}
      <AnimatePresence>
        {isSidebarOpen && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={() => setIsSidebarOpen(false)}
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[100] lg:hidden"
          />
        )}
      </AnimatePresence>

      {/* ── MOBILE SIDEBAR DRAWER ───────────────────────────────────────── */}
      <AnimatePresence>
        {isSidebarOpen && (
          <motion.aside
            data-tour="sidebar"
            initial={{ x: "-100%" }} animate={{ x: 0 }} exit={{ x: "-100%" }}
            transition={{ type: "spring", damping: 28, stiffness: 220 }}
            className="fixed inset-y-0 left-0 w-[280px] bg-[#0b1327] text-slate-300 flex flex-col z-[101] lg:hidden border-r border-white/10"
            style={{ paddingTop: "env(safe-area-inset-top, 0px)", paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
          >
            {/* Logo mobile */}
            <div className="flex items-center justify-between border-b border-white/10 px-4 h-[72px] shrink-0">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/10 ring-1 ring-white/10">
                  <img src="/system/favicon.png" alt="BoxSys" className="h-8 w-8 object-contain" />
                </div>
                <div>
                  <p className="text-[11px] font-semibold leading-none">
                    <span className="text-[#f58d0a]">Store</span><span className="text-[#297ed1]"> BoxSys</span>
                  </p>
                  <p className="text-[13px] font-medium text-white leading-tight truncate mt-1">{tenantName}</p>
                </div>
              </div>
              <button onClick={() => setIsSidebarOpen(false)} className="p-1.5 text-slate-500 hover:text-white rounded-lg hover:bg-white/5">
                <X size={18} />
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto pdv-scroll-dark py-3 px-2.5 space-y-4">
              {menuGroups.map((group) => (
                <div key={group.label}>
                  <p className="mb-1.5 px-2.5 text-[11px] font-semibold text-slate-500">
                    {group.label}
                  </p>
                  <div className="space-y-px">
                    {group.items.map((item) => {
                      const isActive = location.pathname === item.path || (item.path === "/admin" && location.pathname === "/admin/");
                      const badge =
                        item.path === "/admin/consignacoes" ? overdueConsignments
                          : item.path === "/admin/stock" ? lowStockCount
                          : item.path === "/admin/contas-pagar" ? dueSoonBills.length
                          : item.path === "/admin/contas-receber" ? overdueInstallments.length + dueSoonInstallments.length + receivableAlertCount
                          : item.path === "/admin/assinatura" ? (subscriptionOverdue ? 1 : 0)
                          : item.path === "/admin/atendimento/bot" ? whatsappCounts.bot
                          : item.path === "/admin/atendimento/fila" ? whatsappCounts.queued
                          : item.path === "/admin/atendimento/em-andamento" ? whatsappCounts.assigned
                          : 0;
                      return (
                        <MobileItemTag key={item.path} item={item} target={itemTarget(item)} onClose={() => setIsSidebarOpen(false)} onTour={startTour}
                          data-tour={tourDataAttr[item.key]}
                          className={cn(
                            "relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] font-medium transition-all duration-200",
                            isActive
                              ? "bg-[#297ed1] text-white before:absolute before:left-0 before:top-2 before:bottom-2 before:w-1 before:rounded-r-full before:bg-[#f7920c]"
                              : "text-slate-400 hover:bg-white/[0.06] hover:text-white"
                          )}>
                          <item.icon size={16} />
                          <span className="flex-1">{item.label}</span>
                          {!!badge && (
                            <span className={cn("shrink-0 min-w-[18px] h-[18px] px-1 rounded-full text-[11px] font-semibold flex items-center justify-center leading-none", item.path.startsWith("/admin/atendimento/") ? "bg-[#d3a21a] text-slate-950" : "bg-red-500 text-white")}>
                              {badge > 99 ? "99+" : badge}
                            </span>
                          )}
                        </MobileItemTag>
                      );
                    })}
                  </div>
                </div>
              ))}
            </nav>

            <div className="border-t border-white/10 p-2.5 space-y-0.5">
              <button onClick={() => { setIsSidebarOpen(false); navigate("/admin/personalizar-menu"); }}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium text-slate-400 transition-all hover:bg-white/5 hover:text-white">
                <SlidersHorizontal size={16} /><span>Personalizar menu</span>
              </button>
              <button onClick={() => { setIsSidebarOpen(false); viewPublicStore(); }}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium text-slate-400 transition-all hover:bg-white/5 hover:text-white">
                <Package size={16} /><span>Ver Loja</span>
              </button>
              <button onClick={handleLogout}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium text-slate-400 transition-all hover:bg-red-500/10 hover:text-red-400">
                <LogOut size={16} /><span>Sair</span>
              </button>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* ── MAIN CONTENT ────────────────────────────────────────────────── */}
      <main className="flex-1 flex flex-col overflow-hidden w-full min-w-0">

        {/* Header */}
        {/* No iPhone (tela cheia/PWA) o conteúdo vai até a borda: reserva o espaço do entalhe e da barra de status. */}
        <header className="z-30 flex shrink-0 items-center justify-between border-b border-slate-200 bg-white px-3 sm:px-4"
          style={{ paddingTop: "env(safe-area-inset-top, 0px)", height: "calc(3rem + env(safe-area-inset-top, 0px))" }}>
          <div className="flex min-w-0 items-center gap-3">
            {/* Toggle sidebar desktop */}
            <IconButton variant="outline" size="sm" aria-label="Alternar menu lateral" onClick={() => toggleSidebar(!isSidebarOpen)}
              className="hidden lg:inline-flex !border-slate-200 !text-slate-500">
              <Menu size={16} />
            </IconButton>
            {/* Open drawer mobile */}
            <IconButton variant="ghost" size="sm" aria-label="Abrir menu" onClick={() => setIsSidebarOpen(true)}
              className="lg:hidden">
              <Menu size={16} />
            </IconButton>
            <h1 className="truncate text-sm font-medium leading-none text-slate-900">
              {menuItems.find(m => m.path === location.pathname)?.label || (location.pathname === "/admin/personalizar-menu" ? "Personalizar menu" : "Dashboard")}
            </h1>
            <span className="hidden items-center gap-1.5 text-[11px] font-medium leading-none text-blue-600 sm:flex">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-blue-500" />
              Produção Ativa
            </span>
          </div>

          <div className="flex items-center gap-2">
            <IssuerSwitcher />
            <Button variant="outline" size="sm" onClick={viewPublicStore} iconLeft={<BarChart3 size={14} />}>
              <span className="hidden sm:inline">Loja</span>
              <span className="sr-only sm:hidden">Loja</span>
            </Button>
            <Button size="sm" onClick={() => navigate("/admin/pdv")} iconLeft={<ShoppingCart size={14} />}>
              <span className="hidden sm:inline">Nova Venda</span>
              <span className="sr-only sm:hidden">Nova Venda</span>
            </Button>
          </div>
        </header>

        {/* Viewport */}
        <div className={cn(
          "flex-1 min-h-0",
          isPDV
            ? "overflow-hidden flex flex-col"
            : "overflow-y-auto overflow-x-hidden admin-scroll bg-[#f8fafc] min-w-0"
        )}>
          <div className={isPDV ? "flex-1 min-h-0 flex flex-col" : ""}>
            <AdminPage pdv={isPDV}>
            <Suspense fallback={<div role="status" className="flex items-center justify-center py-24 text-sm text-slate-400">Carregando…</div>}>
            <Routes>
              <Route index element={<Home />} />
              <Route path="catalog/*" element={<Inventory />} />
              <Route path="categories" element={<Categories />} />
              <Route path="stock" element={<Stock />} />
              <Route path="pdv" element={<PDV />} />
              <Route path="customers" element={<Customers />} />
              <Route path="customers/novo" element={<CustomerFormPage />} />
              <Route path="customers/:id/editar" element={<CustomerFormPage />} />
              <Route path="customers/:id" element={<CustomerDetail />} />
              <Route path="suppliers" element={<Suppliers />} />
              <Route path="orders" element={<Orders />} />
              <Route path="trocas-devolucoes" element={<ReturnsExchanges />} />
              <Route path="cardapio-qr" element={<CardapioQr />} />
              <Route path="notas-fiscais" element={<NfceInvoices />} />
              <Route path="maquininhas" element={<TerminalTransactions />} />
              <Route path="finance" element={<Finance />} />
              <Route path="contas-receber" element={<ContasReceber />} />
              <Route path="contas-pagar" element={<ContasPagar />} />
              <Route path="calendario-financeiro" element={<CalendarioFinanceiro />} />
              <Route path="historico-caixa" element={<CashSessionHistory />} />
              <Route path="relatorio-financeiro" element={<RelatorioFinanceiro />} />
              <Route path="meu-perfil" element={<MeuPerfil />} />
              <Route path="personalizar-menu" element={<MenuSettingsPage permittedGroups={permittedGroups} linkIcon={Link2} store={menuProfiles} onChange={saveMenuProfiles} />} />
              <Route path="analytics" element={<Analytics />} />
              <Route path="orcamentos" element={<Quotes />} />
              <Route path="orcamentos/novo" element={<QuoteNew />} />
              <Route path="orcamentos/:id" element={<QuoteDetail />} />
              <Route path="ordens-servico" element={<ServiceOrders />} />
              <Route path="ordens-servico/novo" element={<ServiceOrderNew />} />
              <Route path="ordens-servico/:id" element={<ServiceOrderDetail />} />
              <Route path="fluxo-producao" element={<WorkflowBoard />} />
              <Route path="consignacoes" element={<Consignments />} />
              <Route path="vendedores" element={<Sellers />} />
              <Route path="tecnicos" element={<Technicians />} />
              <Route path="servicos"   element={<Services />} />
              <Route path="agenda-pet/*" element={<AgendaPet />} />
              <Route path="whatsapp"   element={<WhatsappChannelConfig />} />
              <Route path="atendimento/bot" element={<WhatsappAtendimento view="bot" />} />
              <Route path="atendimento/fila" element={<WhatsappAtendimento view="queued" />} />
              <Route path="atendimento/em-andamento" element={<WhatsappAtendimento view="assigned" />} />
              <Route path="atendimento/finalizados" element={<WhatsappHistory />} />
              <Route path="metas"      element={<Goals />} />
              <Route path="markup"     element={<Markup />} />
              <Route path="etiquetas"  element={<Barcodes />} />
              <Route path="settings" element={<Settings />} />
              <Route path="minha-loja" element={<MinhaLoja />} />
              <Route path="minha-loja/configurar" element={<Settings storeMode />} />
              <Route path="assinatura" element={<Assinatura />} />
              <Route path="sistema-grafica" element={<SistemaGrafica />} />
              <Route path="loyalty" element={<Loyalty />} />
              <Route path="inventory" element={<Stock />} />
            </Routes>
            </Suspense>
            </AdminPage>
          </div>
        </div>

        {/* Status bar desktop */}
        <footer className="hidden lg:flex h-7 bg-slate-900 border-t border-slate-800 px-5 items-center justify-between shrink-0">
          <span className="text-[11px] text-slate-500 font-semibold truncate">
            BoxSys Store · Sistema de Gestão para Lojas
          </span>
          <div className="flex gap-4 shrink-0">
            <span className="text-[11px] text-emerald-400 font-semibold">Online</span>
            <span className="text-[11px] text-slate-600 font-semibold">v.BoxSys-1.0</span>
          </div>
        </footer>

        {/* Bottom nav mobile */}
        <nav className="lg:hidden shrink-0 bg-white border-t border-slate-200 flex items-stretch"
          style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}>
          {[
            { icon: LayoutDashboard, label: "Home",     path: "/admin" },
            { icon: Tags,            label: "Catálogo", path: "/admin/catalog" },
            { icon: ShoppingCart,    label: "PDV",      path: "/admin/pdv" },
            { icon: Receipt,         label: "Pedidos",  path: "/admin/orders" },
            { icon: LineChart,       label: "Métricas", path: "/admin/analytics" },
          ].map((item) => {
            const isActive = location.pathname === item.path || (item.path === "/admin" && location.pathname === "/admin/");
            return (
              <Link key={item.path} to={item.path}
                className={cn("flex-1 flex flex-col items-center justify-center gap-0.5 py-2 transition-colors",
                  isActive ? "text-blue-600" : "text-slate-400")}>
                <item.icon size={19} strokeWidth={isActive ? 2.5 : 1.5} />
                <span className="text-[11px] font-semibold leading-none">{item.label}</span>
              </Link>
            );
          })}
          <button onClick={() => setIsSidebarOpen(true)}
            className="flex-1 flex flex-col items-center justify-center gap-0.5 py-2 text-slate-400">
            <Menu size={19} strokeWidth={1.5} />
            <span className="text-[11px] font-semibold leading-none">Mais</span>
          </button>
        </nav>
      </main>
    </div>
    </ToastProvider>
  );
}
