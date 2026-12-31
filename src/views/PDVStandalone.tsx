import { buildReceiptFooterText, buildReceiptFooterHtml } from "../../shared/receiptFooter";
import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { downloadAuthenticatedFile } from "../lib/downloadFile";
import { createPortal } from "react-dom";
import {
  Search, ShoppingCart, Plus, Minus, Trash2, User, CreditCard,
  Banknote, Percent, CheckCircle2, Package, X, QrCode, Tag,
  Loader2, Lock, Mail, LogOut, Eye, EyeOff,
  Printer, FileText, MessageCircle, Phone, ChevronRight, ChevronDown,
  PlusCircle, Barcode, Users, Scan, Star, Gift, UserPlus, Download,
  Maximize2, Minimize2, Wrench, WifiOff, RefreshCw, Terminal,
  LayoutGrid, List, ChevronLeft, Clock, Wallet, ShoppingBag, Ruler,
  Settings, Pencil,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { Product, Category, NfceInvoice } from "../types";
import { cn } from "../lib/utils";
import Combobox from "../components/ui/Combobox";
import VariationPicker from "../components/pdv/VariationPicker";
import { SERVICE_UNITS, getCategoryIcon, UNCATEGORIZED_SERVICE_CATEGORY } from "./Dashboard/Services";
import {
  cacheSet, cacheGet, queueSale, getPendingSales,
  removePendingSale, countPendingSales, PendingSale,
  queueCashOp, getPendingCashOps, removePendingCashOp, countPendingCashOps, PendingCashOp,
} from "../lib/offlineDb";
import { forgetLogin, rememberLogin, renewLogin, verifyOfflineLogin } from "../lib/offlineLogin";
import { computeMeasuredPrice, measureUnitAbbr, measureUnitLabel, parseMeasureInput, sideUnitOf, defaultMeasureUnit } from "../utils/measurePricing";
import MeasureUnitPicker from "../components/MeasureUnitPicker";
import { productHasStock } from "../utils/productStock";
import { usePdvPayments, defaultPdvMethod } from "../lib/pdvPayments";
import { fetchCurrentCashSession, openCashSession as apiOpenCashSession, closeCashSession as apiCloseCashSession, CashSessionInfo, ClosedCashSession } from "../lib/cashSession";
import PaymentSegmentsEditor, { PaymentSegment, newPaymentSegment } from "../components/PaymentSegmentsEditor";
import { buildInstallmentBookletText, printThermalText, buildCashCloseFullReceiptText, buildPdvDebtPaymentReceipt, type DebtPaymentReceipt } from "../lib/thermalReceipt";
import { htmlToPdfBase64 } from "../lib/pdf";
import { buildWarrantyDocumentHtml, type WarrantyPolicy } from "../lib/warrantyDocument";
import OpenCashSessionScreen from "../components/pdv/OpenCashSessionScreen";
import CloseCashSessionModal from "../components/pdv/CloseCashSessionModal";
import DebtPaymentReceiptModal from "../components/pdv/DebtPaymentReceiptModal";
import CrediarioBulkPay from "../components/pdv/CrediarioBulkPay";
import HeldSalesDrawer from "../components/pdv/HeldSalesDrawer";
import SaleHistoryDrawer from "../components/pdv/SaleHistoryDrawer";
import { cancelHeldSale, createHeldSale, getOpenHeldSalesCount, type HeldSale } from "../lib/heldSales";
import { ToastProvider } from "../components/ui/Toast";
import { Button, IconButton } from "../components/ui/Button";
import { Input, Textarea, Select } from "../components/ui/Input";
import { Modal, ModalFooter } from "../components/ui/Modal";
import NfceDocumentModal, { isNfceDocumentProblem } from "../components/fiscal/NfceDocumentModal";
import { cpfCnpjError } from "../../shared/cpfCnpj";
import { Badge } from "../components/ui/Badge";
import { Tabs } from "../components/ui/Tabs";
import { Alert } from "../components/ui/Alert";
import FiscalCodeLookup from "../components/fiscal/FiscalCodeLookup";
import { CategoryGlyph } from "../components/categories/CategoryGlyph";
import { maskBrWhatsapp, WHATSAPP_PLACEHOLDER } from "../lib/phoneBr";

import { printReceiptFitted, printReceiptCopies, setTenantReceiptCopies } from "../lib/receiptWidth";
import { isFeePassedToCustomer } from "../../shared/passFee";
import { openSystemWindow } from "../lib/systemWindows";
type PaymentMethod = "money" | "debit" | "credit" | "pix" | "crediario" | "boleto";
type CardBrand = "visa" | "master" | "elo" | "amex" | "hiper" | "other";

const CARD_BRANDS: { key: CardBrand; label: string; color: string }[] = [
  { key: "visa",   label: "Visa",       color: "#1A1F71" },
  { key: "master", label: "Mastercard", color: "#EB001B" },
  { key: "elo",    label: "Elo",        color: "#00A4E0" },
  { key: "amex",   label: "Amex",       color: "#2E77BC" },
  { key: "hiper",  label: "Hipercard",  color: "#B22222" },
  { key: "other",  label: "Outra",      color: "#64748b" },
];

const PM_LABEL: Record<PaymentMethod, string> = {
  money: "Dinheiro", debit: "Débito", credit: "Crédito", pix: "PIX", crediario: "Crediário", boleto: "Boleto",
};

// Sugestão de juros pro-rata sobre o valor restante da parcela — sempre calculada na
// hora pra exibir, nunca acumulada automaticamente. `rate` é % ao mês.
function suggestedInterest(remaining: number, due_date: string, rate: number, graceDays: number): number {
  if (rate <= 0) return 0;
  const daysLate = Math.floor((Date.now() - new Date(due_date).getTime()) / 86400000);
  const billableDays = Math.max(0, daysLate - graceDays);
  if (billableDays <= 0) return 0;
  return Math.round(remaining * (rate / 100) * (billableDays / 30) * 100) / 100;
}

const PM_ICON: Record<PaymentMethod, React.ReactNode> = {
  money:     <Banknote  size={16} />,
  debit:     <CreditCard size={16} />,
  credit:    <CreditCard size={16} />,
  pix:       <QrCode    size={16} />,
  crediario: <Clock     size={16} />,
  boleto:    <FileText  size={16} />,
};

interface CartItem extends Product {
  price: number;
  quantity: number;
  cartItemId: string;
  variationLabel: string;
  selectedOptions?: Record<string, string>;
  dimensionsLabel?: string;
  /** Medida física baixada do estoque (m ou m²). */
  measuredQuantity?: number;
  // id da HeldSaleItem de origem, quando esta linha veio de uma venda em espera retomada —
  // enviado ao finalizar pra não debitar de novo um estoque já reservado no hold.
  heldSaleItemId?: number;
  // venda avulsa: item digitado na hora (nome + valor), sem cadastro no catálogo — não
  // baixa estoque, mas entra na NFC-e normalmente com os fallbacks fiscais padrão.
  isAvulso?: boolean;
}

interface PaymentEntry {
  id: string;
  method: PaymentMethod;
  cardBrand: CardBrand;
  installments: number;
  amount: string;
  crediarioInstallments: number;
  crediarioFirstDueDate: string;
}

interface CompletedSale {
  orderId: number;
  customerId?: number | null;
  customerName: string;
  sellerName: string;
  payments: PaymentEntry[];
  items: { name: string; quantity: number; price: number; image_url?: string; dimensionsLabel?: string }[];
  subtotal: number;
  discountValue: number;
  surchargeValue: number;
  feeAmount: number;
  total: number;
  change: number;
  tenantName: string;
  tenantAddress: string;
  tenantDocument?: string;
  tenantLogo: string;
  tenantColor: string;
  tenantWhatsapp: string;
  cardFees: Record<string, number[]>;
  pointsEarned?: number;
  rewardApplied?: string;
  offline?: boolean;
}

interface SellerEntry { id: number; name: string; commission_rate: number; user_id?: number | null }
interface ServiceItem  {
  id: number; name: string; price: number; description?: string; unit?: string;
  min_charge?: number | null;
  category_id?: number | null;
  category_ref?: { id: number; name: string; icon: string | null; color: string | null } | null;
  quantity?: number;
  sale_unit?: "unidade" | "m2" | "linear"; price_per_measure?: number | null; min_billable_quantity?: number | null;
  dimensionsLabel?: string;
}

function defaultCrediarioFirstDueDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 30);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function newPayment(): PaymentEntry {
  return {
    id: Math.random().toString(36).slice(2), method: defaultPdvMethod(), cardBrand: "visa", installments: 1, amount: "",
    crediarioInstallments: 1, crediarioFirstDueDate: defaultCrediarioFirstDueDate(),
  };
}

// ─── Masks ────────────────────────────────────────────────────────────────────
function maskPhone(v: string) {
  const d = v.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 10) return d.replace(/(\d{2})(\d{4})(\d{0,4})/, "($1) $2-$3").replace(/-$/, "");
  return d.replace(/(\d{2})(\d{5})(\d{0,4})/, "($1) $2-$3").replace(/-$/, "");
}
function maskDoc(v: string) {
  const d = v.replace(/\D/g, "");
  if (d.length <= 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{0,2})/, "$1.$2.$3-$4").replace(/-$/, "").replace(/\.{1,}$/, "");
  return d.slice(0, 14).replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{0,2})/, "$1.$2.$3/$4-$5").replace(/-$/, "").replace(/\/$/, "");
}

// ─── LOGIN ────────────────────────────────────────────────────────────────────
export function PDVLogin({ onLogin }: { onLogin: (token: string) => void }) {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState("");
  const [isOnline, setIsOnline] = useState(navigator.onLine);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      let res: Response;
      try {
        res = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ identifier: identifier.trim(), password }),
          signal: AbortSignal.timeout(8000),
        });
      } catch {
        // Sem servidor/internet: entra com a verificação guardada deste computador.
        const offline = await verifyOfflineLogin(identifier, password);
        if (offline === "unknown") setError("Sem conexão com o servidor. Este usuário ainda não entrou neste computador — conecte à internet uma vez para liberar o acesso offline.");
        else if (offline === "wrong") setError("Senha incorreta.");
        else {
          localStorage.setItem("token", offline.token);
          localStorage.setItem("user", JSON.stringify(offline.user));
          onLogin(offline.token);
        }
        return;
      }
      const data = await res.json();
      if (res.ok) {
        void rememberLogin(identifier, password, data.token, data.user);
        localStorage.setItem("token", data.token);
        localStorage.setItem("user", JSON.stringify(data.user));
        if (data.user?.role === "super_admin") {
          window.location.href = "/super-admin";
          return;
        }
        onLogin(data.token);
      } else {
        if (res.status === 400 || res.status === 401) void forgetLogin(identifier);
        setError(data.error || "Credenciais inválidas.");
      }
    } catch {
      setError("Erro ao conectar com o servidor.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#09161f] p-6 font-sans text-slate-200">
      <div className="pointer-events-none absolute inset-0 opacity-[0.09]" style={{ backgroundImage: "linear-gradient(rgba(147,197,253,.5) 1px,transparent 1px),linear-gradient(90deg,rgba(147,197,253,.5) 1px,transparent 1px)", backgroundSize: "42px 42px" }} />
      <div className="pointer-events-none absolute left-0 top-0 h-[520px] w-[520px] rounded-full bg-[#297ed1]/15 blur-[130px]" />
      <div className="pointer-events-none absolute bottom-0 right-0 h-[420px] w-[420px] rounded-full bg-[#ed670e]/10 blur-[130px]" />
      <div className="relative mx-auto grid min-h-[calc(100vh-3rem)] w-full max-w-5xl items-center gap-12 lg:grid-cols-[1fr_420px]">
        <section className="hidden lg:flex flex-col justify-center">
          <div className="mb-12 flex items-center gap-3">
            <div className="flex h-14 w-14 items-center justify-center rounded-lg bg-white/10 ring-1 ring-white/10">
              <img src="/system/favicon.png" alt="Store BoxSys" className="h-11 w-11 object-contain" />
            </div>
            <p className="text-2xl font-semibold"><span className="text-[#f58d0a]">Store</span><span className="text-[#5ba9ee]"> BoxSys</span></p>
          </div>
          <p className="mb-4 text-[11px] font-semibold text-[#f7920c]">Ponto de venda</p>
          <h1 className="max-w-md text-5xl font-semibold leading-[1.04] text-white">Venda rápida.<br /><span className="text-[#5ba9ee]">Atendimento fluido.</span></h1>
          <p className="mt-6 max-w-sm text-base leading-7 text-slate-400">Entre no terminal para abrir o caixa, consultar produtos e concluir suas vendas.</p>
          <div className="mt-10 flex items-center gap-3 text-xs font-semibold text-slate-500"><span className="h-px w-10 bg-[#f7920c]" /> Ambiente protegido para operadores autorizados</div>
        </section>
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-[420px] justify-self-center lg:justify-self-end">
        {/* Barra de status — reflete a conexão real do terminal, não decorativa */}
        <div className="mb-3 flex items-center justify-between px-1">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
            Servidor:
            <span className={cn("font-semibold", isOnline ? "text-emerald-600" : "text-rose-500")}>
              {isOnline ? "conectado" : "offline"}
            </span>
          </span>
          <span className="text-[11px] font-semibold text-slate-500">Terminal PDV</span>
        </div>

        <div className="overflow-hidden rounded-lg border border-white/10 bg-[#0d1d2b]/90 shadow-[0_24px_60px_rgba(0,0,0,.28)] backdrop-blur-xl">
          <div className="flex items-center gap-3 border-b border-white/10 px-6 py-5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-white/10 ring-1 ring-white/10">
              <img src="/system/favicon.png" alt="Store BoxSys" className="h-9 w-9 object-contain" />
            </div>
            <div>
              <h1 className="text-[15px] font-semibold leading-tight"><span className="text-[#f58d0a]">Store</span><span className="text-[#5ba9ee]"> BoxSys</span></h1>
              <p className="mt-0.5 text-[11px] font-medium text-slate-400">Terminal de Vendas</p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 px-6 py-6">
            <div>
              <label className="mb-1.5 block text-[11px] font-semibold text-slate-400">E-mail ou usuário</label>
              <input type="text" value={identifier} onChange={(e) => setIdentifier(e.target.value)} required autoFocus
                placeholder="ex: joyce.antunes"
                className="auth-input h-11 w-full rounded-lg border border-white/10 bg-white/[0.06] px-3.5 text-[13px] font-medium text-white placeholder:text-slate-500 transition-all focus:border-[#297ed1] focus:bg-white/[0.09] focus:outline-none focus:ring-2 focus:ring-[#297ed1]/20" />
            </div>
            <div>
              <label className="mb-1.5 block text-[11px] font-semibold text-slate-400">Senha</label>
              <div className="relative">
                <input type={showPassword ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} required
                  placeholder="••••••••"
                  className="auth-input h-11 w-full rounded-lg border border-white/10 bg-white/[0.06] pl-3.5 pr-10 text-[13px] font-medium text-white placeholder:text-slate-500 transition-all focus:border-[#297ed1] focus:bg-white/[0.09] focus:outline-none focus:ring-2 focus:ring-[#297ed1]/20" />
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 transition-colors hover:text-white"
                  title={showPassword ? "Ocultar senha" : "Mostrar senha"}
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            {error && (
              <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }}
                className="bg-rose-50 border border-rose-100 px-3 py-2.5 rounded-lg flex items-center gap-2.5">
                <div className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" />
                <p className="text-[11px] font-semibold text-rose-600">{error}</p>
              </motion.div>
            )}

            <button type="submit" disabled={loading}
              className="mt-2 flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#297ed1] text-[12px] font-semibold text-white shadow-[0_10px_22px_rgba(41,126,209,.25)] transition-all hover:bg-[#1f6ebd] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40">
              {loading ? <Loader2 size={15} className="animate-spin" /> : null}
              {loading ? "Entrando..." : "Entrar no sistema"}
            </button>

            <div className="mt-1 flex justify-center border-t border-white/10 pt-4">
              <p className="text-[9.5px] text-slate-500">Acesso exclusivo para operadores autorizados</p>
            </div>
          </form>
        </div>
      </motion.div>
    </div>
    </div>
  );
}

// ─── MAIN ─────────────────────────────────────────────────────────────────────
export default function PDVStandalone() {
  const [token, setToken]           = useState<string | null>(() => localStorage.getItem("token"));
  const [products, setProducts]     = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<number | null>(null);
  const [viewMode, setViewMode] = useState<"grid" | "list">(() => (localStorage.getItem("pdv_view_mode") as "grid" | "list") || "list");
  const categoryScrollRef = useRef<HTMLDivElement>(null);

  const scrollCategories = (direction: -1 | 1) => {
    categoryScrollRef.current?.scrollBy({ left: direction * 180, behavior: "smooth" });
  };

  useEffect(() => {
    localStorage.setItem("pdv_view_mode", viewMode);
  }, [viewMode]);
  const [cart, setCart]             = useState<CartItem[]>([]);
  const [cardFees, setCardFees]     = useState<Record<string, number[]>>({});
  const [passFeeToCustomer, setPassFeeToCustomer] = useState(false);
  const [passFeeByMethod, setPassFeeByMethod]     = useState<Record<string, boolean>>({});
  const [interestFree, setInterestFree]               = useState(0);
  const [maxInstallments, setMaxInstallments]     = useState(12);
  const [enabledBrands, setEnabledBrands]         = useState<Record<string, boolean>>({ visa: true, master: true, elo: true, amex: true, hiper: true, other: true });
  // "Boleto à vista" só aparece se a loja ligou em Configurações > Pagamentos.
  const [boletoEnabled, setBoletoEnabled]           = useState(false);
  const [loading, setLoading]       = useState(false);
  const [finishing, setFinishing]   = useState(false);
  const [saleError, setSaleError]   = useState<string | null>(null);
  const [isOnline, setIsOnline]     = useState(navigator.onLine);
  const [pendingCount, setPendingCount] = useState(0);

  // caixa (abertura/fechamento)
  const [requireCashSession, setRequireCashSession] = useState(false);
  const [printCashCloseReceipt, setPrintCashCloseReceipt] = useState(false);
  const [logoutOnCashClose, setLogoutOnCashClose] = useState(false);
  const [sellWithoutStockControl, setSellWithoutStockControl] = useState(false);
  // Quando ligado e rodando no app desktop (Electron) com impressora configurada,
  // imprime o cupom não fiscal automaticamente ao concluir a venda — nunca afeta
  // a emissão de NFC-e, que continua manual. Em navegador comum não tem efeito.
  const [autoPrintReceipt, setAutoPrintReceipt] = useState(false);
  const [cashSession, setCashSession] = useState<CashSessionInfo | null>(null);
  const [cashSessionLoading, setCashSessionLoading] = useState(true);
  const [showCloseCashModal, setShowCloseCashModal] = useState(false);
  const [operatorName, setOperatorName] = useState<string>("");
  const [showUserMenu, setShowUserMenu] = useState(false);
  const userMenuButtonRef = useRef<HTMLButtonElement>(null);
  const [userMenuPos, setUserMenuPos] = useState<{ top: number; right: number } | null>(null);
  const [syncing, setSyncing]       = useState(false);
  const [syncToast, setSyncToast]   = useState<string | null>(null);
  const [showPendingModal, setShowPendingModal] = useState(false);
  const [pendingSalesList, setPendingSalesList] = useState<PendingSale[]>([]);
  const [discardTarget, setDiscardTarget] = useState<PendingSale | null>(null);
  const [showCartMobile, setShowCartMobile] = useState(false);
  const [showCheckoutModal, setShowCheckoutModal] = useState(false);
  const [showCancelSaleConfirm, setShowCancelSaleConfirm] = useState(false);
  // Etapa de tela cheia (substitui a área principal, sem overlay) em vez de
  // modal sobreposto — "cart" = grade de produtos/carrinho, "payment" = pagamento.
  const [pdvStep, setPdvStep] = useState<"cart" | "payment">("cart");
  const [showCrediarioModal, setShowCrediarioModal] = useState(false);
  const [showCustomerLookup, setShowCustomerLookup] = useState(false);
  const [showConsignmentLookup, setShowConsignmentLookup] = useState(false);
  // vendas em espera (comanda) — segurar o carrinho atual e retomar depois. Exige rede
  // (reserva estoque no servidor), por isso fica desabilitado quando offline.
  const [showHeldSalesDrawer, setShowHeldSalesDrawer] = useState(false);
  const [showSaleHistoryDrawer, setShowSaleHistoryDrawer] = useState(false);
  const [openHeldSalesCount, setOpenHeldSalesCount] = useState(0);
  const [activeHeldSaleId, setActiveHeldSaleId] = useState<number | null>(null);
  const [holdingSale, setHoldingSale] = useState(false);
  const [showAddProductModal, setShowAddProductModal] = useState(false);
  const [addProductSearch, setAddProductSearch] = useState("");
  const [morePaymentMenuFor, setMorePaymentMenuFor] = useState<string | null>(null);
  const [configProduct, setConfigProduct] = useState<Product | null>(null);
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>({});
  const [measureProduct, setMeasureProduct] = useState<Product | null>(null);
  const [measureHeight, setMeasureHeight] = useState("");
  const [measureWidth, setMeasureWidth] = useState("");
  const [measureService, setMeasureService] = useState<ServiceItem | null>(null);
  const [measureServiceHeight, setMeasureServiceHeight] = useState("");
  const [measureServiceWidth, setMeasureServiceWidth] = useState("");
  const [tenantName, setTenantName]   = useState("PDV");
  // Objeto bruto do tenant (address_street/address_number separados, como o
  // backend devolve) — necessário pra buildOrderReceiptText, que espera esses
  // campos crus, diferente de tenantAddress (já formatado como string única).
  const [tenantRaw, setTenantRaw] = useState<{ name?: string; address_street?: string; address_number?: string; document?: string } | null>(null);
  const [tenantAddress, setTenantAddress] = useState("");
  const [tenantDocument, setTenantDocument] = useState("");

  // checkout fields — customer
  interface CustomerOption { id: number; name: string; phone?: string; document?: string; }
  const [customers, setCustomers]           = useState<CustomerOption[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<number | null>(null);
  const [customerName, setCustomerName]     = useState("");
  const [customerDocument, setCustomerDocument] = useState("");
  const [customerPoints, setCustomerPoints] = useState<number>(0);
  const [loyaltyRewards, setLoyaltyRewards] = useState<{ id: number; name: string; points_cost: number; type: string; discount_value?: number; discount_type?: string }[]>([]);
  const [loyaltyProgram, setLoyaltyProgram] = useState<{ spend_per_point: number; is_active: boolean } | null>(null);
  const [appliedReward, setAppliedReward]   = useState<{ id: number; name: string; points_cost: number; type: string; discount_value?: number; discount_type?: string } | null>(null);

  // ── Crediário (consulta + pagamento parcial de dívidas) ─────────────────
  interface DebtOrder { id: number; number?: number; items: { id: number; product_id: number; quantity: number; unit_price: number; product?: { name: string } }[] }
  interface DebtInstallmentLite {
    id: number; number: number; due_date: string; amount: number; amount_paid: number; status: string; paid_at?: string | null;
  }
  interface CustomerDebtLite {
    id: number; description: string; amount: number; amount_paid: number; status: string; due_date?: string | null;
    created_at: string; order_id: number | null; order?: DebtOrder | null;
    payments?: { id: number; amount: number; payment_method?: string | null; paid_at: string }[];
    installments?: DebtInstallmentLite[];
  }
  const [crediarioSearch, setCrediarioSearch] = useState("");
  const [crediarioCustomer, setCrediarioCustomer] = useState<CustomerOption | null>(null);
  const [crediarioDebts, setCrediarioDebts] = useState<CustomerDebtLite[]>([]);
  const [crediarioLoading, setCrediarioLoading] = useState(false);
  const [crediarioReceipt, setCrediarioReceipt] = useState<DebtPaymentReceipt | null>(null);
  const [crediarioBulkOpen, setCrediarioBulkOpen] = useState(false); // "Receber várias dívidas de uma vez"
  const [crediarioBulkNotice, setCrediarioBulkNotice] = useState(""); // aviso quando o lote parou no meio (sobrevive à recarga)
  const crediarioPaymentInFlight = useRef(false);
  const [crediarioExpandedId, setCrediarioExpandedId] = useState<number | null>(null);
  const [crediarioPayAmount, setCrediarioPayAmount] = useState<Record<number, string>>({});
  const [crediarioPaySegments, setCrediarioPaySegments] = useState<Record<number, PaymentSegment[]>>({});
  const [crediarioPaying, setCrediarioPaying] = useState<number | null>(null);
  const [crediarioPayError, setCrediarioPayError] = useState<Record<number, string>>({});
  // Parcelas — chaveados por id de parcela (tabela diferente de debt, não reaproveitar os mapas acima)
  const [crediarioInstallmentPayAmount, setCrediarioInstallmentPayAmount] = useState<Record<number, string>>({});
  const [crediarioInstallmentPaySegments, setCrediarioInstallmentPaySegments] = useState<Record<number, PaymentSegment[]>>({});
  const [crediarioPayingInstallmentId, setCrediarioPayingInstallmentId] = useState<number | null>(null);
  const [crediarioInstallmentPayError, setCrediarioInstallmentPayError] = useState<Record<number, string>>({});
  // Juros de crediário (configurado em Settings, aplicado manualmente por parcela)
  const [crediarioInterestRate, setCrediarioInterestRate] = useState(0);
  const [crediarioGraceDays, setCrediarioGraceDays] = useState(0);
  const [crediarioApplyingInterestId, setCrediarioApplyingInterestId] = useState<number | null>(null);

  // ── Consultar Cliente ────────────────────────────────────────────────────
  const [customerLookupSearch, setCustomerLookupSearch] = useState("");

  // ── Consultar Consignado ─────────────────────────────────────────────────
  interface ConsignmentLite {
    id: number; number: number; customer_name: string; status: string; due_date: string;
    items: { id: number; name: string; quantity: number; unit_price: number; resolution: string }[];
  }
  const [consignmentSearch, setConsignmentSearch] = useState("");
  const [consignmentResults, setConsignmentResults] = useState<ConsignmentLite[]>([]);
  const [consignmentLoading, setConsignmentLoading] = useState(false);
  const [consignmentExpandedId, setConsignmentExpandedId] = useState<number | null>(null);

  // new customer full-form
  const [showNewCustomer, setShowNewCustomer] = useState(false);
  const [ncName, setNcName]       = useState("");
  const [ncPhone, setNcPhone]     = useState("");
  const [ncDoc, setNcDoc]         = useState("");
  const [ncEmail, setNcEmail]     = useState("");
  const [ncAddr, setNcAddr]       = useState("");
  const [ncBirth, setNcBirth]     = useState("");
  const [ncCredit, setNcCredit]   = useState("");
  const [ncNotes, setNcNotes]     = useState("");
  const [ncRisk, setNcRisk]       = useState(false);
  const [ncRiskReason, setNcRiskReason] = useState("");
  const [savingNC, setSavingNC]   = useState(false);
  const [sellers, setSellers]             = useState<SellerEntry[]>([]);
  const [selectedSellerId, setSelectedSellerId] = useState<number | null>(null);
  const [showNewSellerModal, setShowNewSellerModal] = useState(false);
  const [newSellerName, setNewSellerName] = useState("");
  const [savingNewSeller, setSavingNewSeller] = useState(false);
  const [teamMembers, setTeamMembers] = useState<{ id: number; name: string }[]>([]);
  const [discount, setDiscount]           = useState("");
  const [discountMode, setDiscountMode]   = useState<"R$" | "%">("R$");
  const [surcharge, setSurcharge]         = useState("");
  const [surchargeMode, setSurchargeMode] = useState<"R$" | "%">("R$");
  const [payments, setPayments]           = useState<PaymentEntry[]>([newPayment()]);

  const pdvPay = usePdvPayments();
  // forma de pagamento desligada em Configurações: troca por a primeira ligada
  useEffect(() => {
    setPayments((prev) => prev.some((p) => p.method !== "boleto" && !pdvPay.isEnabled(p.method))
      ? prev.map((p) => (p.method !== "boleto" && !pdvPay.isEnabled(p.method) ? { ...p, method: defaultPdvMethod() } : p))
      : prev);
  }, [pdvPay.disabled.join("|")]);
  const [tenantLogo, setTenantLogo]       = useState("");
  const [tenantColor, setTenantColor]     = useState("#2563eb");
  const [tenantWhatsapp, setTenantWhatsapp] = useState("");
  const [warrantyPolicies, setWarrantyPolicies] = useState<WarrantyPolicy>({});

  // services
  const [services, setServices]               = useState<ServiceItem[]>([]);
  const [cartServices, setCartServices]       = useState<ServiceItem[]>([]);
  // Edição do serviço só para esta venda: não altera o cadastro em Serviços.
  const [editSvc, setEditSvc] = useState<{ id: number; name: string; priceCents: string } | null>(null);
  const openEditSvc = (svc: ServiceItem) => setEditSvc({ id: svc.id, name: svc.name, priceCents: String(Math.round(Number(svc.price) * 100)) });
  const editSvcPrice = editSvc ? Number(editSvc.priceCents || 0) / 100 : 0;
  const saveEditSvc = () => {
    if (!editSvc || !editSvc.name.trim() || !(editSvcPrice > 0)) return;
    setCartServices((prev) => prev.map((s) => s.id === editSvc.id ? { ...s, name: editSvc.name.trim(), price: editSvcPrice } : s));
    setEditSvc(null);
  };
  const [showServicesModal, setShowServicesModal] = useState(false);
  const [showServicesTab, setShowServicesTab] = useState(false);

  // venda avulsa (item digitado na hora, sem cadastro no catálogo)
  const [showAvulsoModal, setShowAvulsoModal] = useState(false);
  const [avulsoName, setAvulsoName]         = useState("");
  // dígitos brutos em centavos (ex: "1550" = R$ 15,50) — mesmo padrão de digitação
  // "da direita pra esquerda" de caixa/maquininha, exibido formatado no input.
  const [avulsoPriceCents, setAvulsoPriceCents] = useState("");
  const [avulsoQuantity, setAvulsoQuantity] = useState("1");
  const [avulsoNcm, setAvulsoNcm]           = useState("");
  const avulsoPrice = avulsoPriceCents ? Number(avulsoPriceCents) / 100 : 0;
  const avulsoPriceDisplay = avulsoPrice.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  // terminal / maquininha
  const [terminalConfigured, setTerminalConfigured] = useState(false);
  const [terminalCharging, setTerminalCharging]     = useState(false);
  const [terminalResult, setTerminalResult]         = useState<{ status: string; brand?: string; authCode?: string } | null>(null);

  // receipt modal
  const [completedSale, setCompletedSale]   = useState<CompletedSale | null>(null);
  const [showReceipt, setShowReceipt]       = useState(false);
  const [whatsappPhone, setWhatsappPhone]   = useState("");
  const [showPhoneInput, setShowPhoneInput] = useState(false);
  const [waBotConnected, setWaBotConnected] = useState<boolean | null>(null);
  const [waSending, setWaSending]           = useState(false);
  const [waSendError, setWaSendError]       = useState<string | null>(null);
  const [waSent, setWaSent]                 = useState(false);
  const [waSentWarranty, setWaSentWarranty] = useState(false);
  const [sendWarrantyWithReceipt, setSendWarrantyWithReceipt] = useState(false);
  const [nfceInvoice, setNfceInvoice]       = useState<NfceInvoice | null>(null);
  const [nfceRetrying, setNfceRetrying]     = useState(false);
  const [fixDocOpen, setFixDocOpen]         = useState(false); // "Corrigir CPF/CNPJ" da NFC-e recusada
  const [customerDocTouched, setCustomerDocTouched] = useState(false); // só avisa "CPF inválido" depois de sair do campo
  const [printError, setPrintError]         = useState<string | null>(null);

  // barcode scanner
  const [scanCode, setScanCode]         = useState("");
  const [scanFeedback, setScanFeedback] = useState<"ok" | "err" | null>(null);
  const scanInputRef = useRef<HTMLInputElement>(null);

  // ── PWA install prompt ───────────────────────────────────────────────────────
  const [installPrompt, setInstallPrompt]   = useState<Event | null>(null);
  const [pwaInstalled, setPwaInstalled]     = useState(false);
  const [showInstallModal, setShowInstallModal] = useState(false);

  const isSafari = /^((?!chrome|android).)*safari/i.test(navigator.userAgent);
  const isIos    = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const isStandalone = window.matchMedia("(display-mode: standalone)").matches
    || ("standalone" in window.navigator && (window.navigator as { standalone?: boolean }).standalone === true);

  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    if (isStandalone) {
      setPwaInstalled(true);
      // auto fullscreen when running as installed PWA
      document.documentElement.requestFullscreen?.().catch(() => {});
      setIsFullscreen(true);
    }
    const handler = (e: Event) => { e.preventDefault(); setInstallPrompt(e); };
    window.addEventListener("beforeinstallprompt", handler);
    window.addEventListener("appinstalled", () => { setInstallPrompt(null); setPwaInstalled(true); });
    const onFsChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onFsChange);
    return () => {
      window.removeEventListener("beforeinstallprompt", handler);
      document.removeEventListener("fullscreenchange", onFsChange);
    };
  }, []);

  useEffect(() => {
    if (!showUserMenu) { setUserMenuPos(null); return; }
    const rect = userMenuButtonRef.current?.getBoundingClientRect();
    if (rect) setUserMenuPos({ top: rect.bottom + 6, right: window.innerWidth - rect.right });
  }, [showUserMenu]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.();
    }
  };

  // Opens our custom modal — NOT the browser prompt directly
  const handleInstallPwa = () => setShowInstallModal(true);

  // Called when user confirms inside our modal
  const confirmInstall = async () => {
    setShowInstallModal(false);
    if (isSafari || isIos) return; // Safari: modal already shows instructions
    if (!installPrompt) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (installPrompt as any).prompt();
    setInstallPrompt(null); setPwaInstalled(true);
  };

  const handleLogin  = (t: string) => setToken(t);
  const handleLogout = () => {
    localStorage.removeItem("token"); localStorage.removeItem("user");
    setToken(null); setCart([]);
  };

  // Sugestões de nome pra "+ Novo Vendedor" a partir dos usuários (login) já
  // cadastrados no tenant — Vendedor e Usuário continuam sendo dois cadastros
  // separados no banco (Vendedor não tem senha/login), isso só evita digitar de
  // novo um nome que já existe como usuário do sistema.
  const openNewSellerModal = () => {
    setShowNewSellerModal(true);
    fetch("/api/team", { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.ok ? r.json() : [])
      .then((d) => setTeamMembers(Array.isArray(d) ? d : []))
      .catch(() => {});
  };

  // Cadastro rápido de vendedor direto do PDV — sem precisar sair da venda pra
  // ir na tela de Vendedores. Vendedor aqui é só um nome pra atribuir a venda
  // (comissão/relatórios), não tem login/senha no sistema.
  const handleCreateSeller = async () => {
    const name = newSellerName.trim();
    if (!name || savingNewSeller) return;
    setSavingNewSeller(true);
    try {
      const res = await fetch("/api/sellers", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ name }),
      });
      if (!res.ok) throw new Error();
      const created: SellerEntry = await res.json();
      setSellers((prev) => [...prev, created]);
      setSelectedSellerId(created.id);
      setShowNewSellerModal(false);
      setNewSellerName("");
    } catch {
      alert("Erro ao cadastrar vendedor.");
    } finally {
      setSavingNewSeller(false);
    }
  };

  // ── offline sync ─────────────────────────────────────────────────────────────
  const refreshPendingCount = useCallback(() => {
    Promise.all([countPendingSales(), countPendingCashOps()]).then(([a, b]) => setPendingCount(a + b));
  }, []);

  // Local id (negative, cashSession.localId) → real server session id, resolved
  // as cash_open ops sync — lets a sale queued against an offline-opened
  // session find the real id once it exists.
  const resolveCashSessionId = useCallback(async (localId: string, token: string): Promise<number | null> => {
    try {
      const res = await fetch("/api/cash-sessions/current", { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) return null;
      const data = await res.json();
      return data?.session?.id ?? null;
    } catch {
      return null;
    }
  }, []);

  const syncPendingSales = useCallback(async () => {
    if (!token || !navigator.onLine) return;
    const [sales, cashOps] = await Promise.all([getPendingSales(), getPendingCashOps()]);
    if (sales.length === 0 && cashOps.length === 0) return;

    setSyncing(true);
    let syncedCount = 0;
    // maps a cash_open's localId to the real server session id once synced
    const sessionIdByLocalId = new Map<string, number>();
    try {
      // process every op (sale + cash open/close) oldest-first, so a sale
      // never syncs before the cash_open it depends on
      type Item = { kind: "sale"; data: PendingSale } | { kind: "cash"; data: PendingCashOp };
      const items: Item[] = [
        ...sales.map((data): Item => ({ kind: "sale", data })),
        ...cashOps.map((data): Item => ({ kind: "cash", data })),
      ].sort((a, b) => a.data.createdAt.localeCompare(b.data.createdAt));

      for (const item of items) {
        try {
          if (item.kind === "cash" && item.data.type === "cash_open") {
            const op = item.data;
            const res = await fetch("/api/cash-sessions/open", {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
              body: JSON.stringify({ openingAmount: op.openingAmount ?? 0, openingNote: op.openingNote }),
            });
            if (res.ok) {
              const data = await res.json();
              sessionIdByLocalId.set(op.localId, data.session.id);
              await removePendingCashOp(op.localId);
              syncedCount++;
            } else if (res.status === 401) {
              break;
            } else if (res.status === 409) {
              // another attempt already opened it (retry after a dropped response) — reuse it
              const serverId = await resolveCashSessionId(op.localId, token);
              if (serverId != null) sessionIdByLocalId.set(op.localId, serverId);
              await removePendingCashOp(op.localId);
            } else {
              let msg = `Erro ${res.status}`;
              try { const j = await res.json(); if (j?.error) msg = j.error; } catch { /* keep status */ }
              await queueCashOp({ ...op, attempts: (op.attempts ?? 0) + 1, lastError: msg });
            }
          } else if (item.kind === "cash" && item.data.type === "cash_close") {
            const op = item.data;
            const sessionId = op.sessionId ?? (op.sessionLocalId ? sessionIdByLocalId.get(op.sessionLocalId) : undefined);
            if (sessionId == null) {
              // the matching cash_open hasn't synced yet in this pass — try again next round
              await queueCashOp({ ...op, attempts: (op.attempts ?? 0) + 1, lastError: "Aguardando abertura de caixa sincronizar" });
              continue;
            }
            const res = await fetch(`/api/cash-sessions/${sessionId}/close`, {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
              body: JSON.stringify({ countedAmount: op.countedAmount ?? 0, countedBreakdown: op.countedBreakdown, closingNote: op.closingNote }),
            });
            if (res.ok || res.status === 404) {
              // 404 = already closed by a previous attempt whose response was lost — treat as done
              await removePendingCashOp(op.localId);
              syncedCount++;
            } else if (res.status === 401) {
              break;
            } else {
              let msg = `Erro ${res.status}`;
              try { const j = await res.json(); if (j?.error) msg = j.error; } catch { /* keep status */ }
              await queueCashOp({ ...op, attempts: (op.attempts ?? 0) + 1, lastError: msg });
            }
          } else if (item.kind === "sale") {
            const sale = item.data;
            const body: Record<string, unknown> = { ...sale.body, isOfflineSync: true };
            const localCashId = typeof body.cashSessionLocalId === "string" ? body.cashSessionLocalId : undefined;
            if (localCashId) {
              const resolved = sessionIdByLocalId.get(localCashId);
              if (resolved == null) {
                // cash_open for this sale hasn't synced yet — retry next round
                await queueSale({ ...sale, attempts: (sale.attempts ?? 0) + 1, lastError: "Aguardando abertura de caixa sincronizar" });
                continue;
              }
              body.cashSessionId = resolved;
              delete body.cashSessionLocalId;
            }
            const res = await fetch("/api/sales", {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
              body: JSON.stringify(body),
            });
            if (res.ok) {
              await removePendingSale(sale.localId);
              syncedCount++;
            } else if (res.status === 401) {
              break; // session expired — stop, retry after next login
            } else {
              // server rejected this sale — record the error and move on to the next
              let msg = `Erro ${res.status}`;
              try { const j = await res.json(); if (j?.error) msg = j.error; } catch { /* keep status */ }
              await queueSale({ ...sale, attempts: (sale.attempts ?? 0) + 1, lastError: msg });
            }
          }
        } catch {
          break; // network dropped mid-sync — remaining ops stay queued
        }
      }
    } finally {
      setSyncing(false);
      refreshPendingCount();
      setPendingSalesList(await getPendingSales());
      // the cash session shown on screen may now have a real server id
      if (cashSession?.localId && sessionIdByLocalId.has(cashSession.localId)) {
        const refreshed = { ...cashSession, id: sessionIdByLocalId.get(cashSession.localId)!, localId: undefined };
        setCashSession(refreshed);
        cacheSet("cashSession", refreshed);
      }
      if (syncedCount > 0) {
        setSyncToast(`${syncedCount} registro${syncedCount > 1 ? "s" : ""} sincronizado${syncedCount > 1 ? "s" : ""}!`);
        setTimeout(() => setSyncToast(null), 4000);
        // refresh stock after syncing
        fetch("/api/products", { headers: { Authorization: `Bearer ${token}` } })
          .then((r) => r.json())
          .then((d) => {
            if (Array.isArray(d)) { setProducts(d); cacheSet("products", d); }
          })
          .catch(() => {});
      }
    }
  }, [token, refreshPendingCount, resolveCashSessionId, cashSession]);

  // connection listeners + periodic sync
  useEffect(() => {
    const goOnline  = () => { setIsOnline(true); syncPendingSales(); };
    const goOffline = () => setIsOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    refreshPendingCount();
    syncPendingSales();
    const interval = setInterval(() => { if (navigator.onLine) syncPendingSales(); }, 60_000);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
      clearInterval(interval);
    };
  }, [syncPendingSales, refreshPendingCount]);

  useEffect(() => {
    if (!token) { setCashSessionLoading(false); return; }

    try {
      const stored = localStorage.getItem("user");
      if (stored) setOperatorName(JSON.parse(stored)?.name ?? "");
    } catch { /* ignore */ }

    fetchCurrentCashSession(token)
      .then(({ requireCashSession, session }) => {
        void renewLogin(JSON.parse(localStorage.getItem("user") || "null")?.id);
        setRequireCashSession(requireCashSession);
        setCashSession(session);
        if (session) cacheSet("cashSession", session);
      })
      .catch(() => {
        // offline — restore from cache; use cached tenant flag to decide if we must block
        Promise.all([
          cacheGet<CashSessionInfo>("cashSession"),
          cacheGet<Record<string, unknown>>("tenant"),
        ]).then(([session, tenant]) => {
          if (session) setCashSession(session);
          if (tenant && (tenant as Record<string, any>).require_cash_session !== undefined) { // eslint-disable-line @typescript-eslint/no-explicit-any
            setRequireCashSession(Boolean((tenant as Record<string, any>).require_cash_session)); // eslint-disable-line @typescript-eslint/no-explicit-any
          }
        });
      })
      .finally(() => setCashSessionLoading(false));

    setLoading(true);
    const headers = { Authorization: `Bearer ${token}` };
    const applyTenant = (tenant: Record<string, unknown> | null | undefined) => {
      if (!tenant) return;
      const t = tenant as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
      setTenantRaw({ name: t.name, address_street: t.address_street, address_number: t.address_number, document: t.document });
      if (t.name) setTenantName(t.name);
      if (t.document) setTenantDocument(t.document);
      if (t.address_street) {
        const parts = [
          `${t.address_street}${t.address_number ? ", " + t.address_number : ""}`,
          t.address_complement,
          t.address_district,
          t.address_city && t.address_state
            ? `${t.address_city} - ${t.address_state}`
            : (t.address_city ?? t.address_state ?? ""),
          t.address_zip,
        ].filter(Boolean);
        setTenantAddress(parts.join(" | "));
      } else if (t.address) {
        setTenantAddress(t.address);
      }
      if (t.card_fees) setCardFees(t.card_fees);
      if (t.pass_fee_to_customer !== undefined) setPassFeeToCustomer(Boolean(t.pass_fee_to_customer));
      if (t.pass_fee_by_method) setPassFeeByMethod(t.pass_fee_by_method as Record<string, boolean>);
      setInterestFree(Number(t.interest_free_installments) || 0);
      if (t.max_installments) setMaxInstallments(Number(t.max_installments));
      if (t.enabled_brands) setEnabledBrands(t.enabled_brands as Record<string, boolean>);
      setBoletoEnabled((t.payment_methods as Record<string, unknown> | null | undefined)?.boleto_avista === true);
      setCrediarioInterestRate(Number(t.crediario_interest_rate) || 0);
      setCrediarioGraceDays(Number(t.crediario_grace_days) || 0);
      if (t.logo_url) setTenantLogo(t.logo_url);
      if (t.primary_color) setTenantColor(t.primary_color);
      if (t.whatsapp) setTenantWhatsapp(t.whatsapp);
      if (t.policies) setWarrantyPolicies(t.policies as WarrantyPolicy);
      if (t.require_cash_session !== undefined) setRequireCashSession(Boolean(t.require_cash_session));
      if (t.print_cash_close_receipt !== undefined) setPrintCashCloseReceipt(Boolean(t.print_cash_close_receipt));
      if (t.logout_on_cash_close !== undefined) setLogoutOnCashClose(Boolean(t.logout_on_cash_close));
      if (t.sell_without_stock_control !== undefined) setSellWithoutStockControl(Boolean(t.sell_without_stock_control));
      if (t.auto_print_receipt !== undefined) setAutoPrintReceipt(Boolean(t.auto_print_receipt));
      if (t.receipt_copies !== undefined) setTenantReceiptCopies(Number(t.receipt_copies));
    };

    Promise.all([
      fetch("/api/products",   { headers }).then((r) => { if (r.status === 401) { handleLogout(); throw new Error("unauth"); } return r.json(); }),
      fetch("/api/categories", { headers }).then((r) => r.json()),
      fetch("/api/tenant",     { headers }).then((r) => r.json()),
    ])
      .then(([prods, cats, tenant]) => {
        setProducts(Array.isArray(prods) ? prods : []);
        setCategories(Array.isArray(cats) ? cats : []);
        applyTenant(tenant);
        // snapshot for offline use
        cacheSet("products", Array.isArray(prods) ? prods : []);
        cacheSet("categories", Array.isArray(cats) ? cats : []);
        cacheSet("tenant", tenant ?? null);
      })
      .catch((err) => {
        if (err?.message === "unauth") return;
        // offline — restore last snapshot
        Promise.all([
          cacheGet<Product[]>("products"),
          cacheGet<Category[]>("categories"),
          cacheGet<Record<string, unknown>>("tenant"),
        ]).then(([prods, cats, tenant]) => {
          if (prods) setProducts(prods);
          if (cats) setCategories(cats);
          applyTenant(tenant);
        });
      })
      .finally(() => setLoading(false));

    fetch("/api/sellers", { headers })
      .then((r) => r.json())
      .then((d) => {
        const list = Array.isArray(d) ? d.filter((s: SellerEntry & { is_active?: boolean }) => s.is_active !== false) : [];
        setSellers(list);
        cacheSet("sellers", list);
        try {
          const myUserId = JSON.parse(localStorage.getItem("user") || "null")?.id;
          const linked = myUserId != null ? list.find((s) => s.user_id === myUserId) : null;
          if (linked) setSelectedSellerId((prev) => prev ?? linked.id);
        } catch { /* ignore */ }
      })
      .catch(() => { cacheGet<SellerEntry[]>("sellers").then((d) => { if (d) setSellers(d); }); });

    fetch("/api/customers", { headers })
      .then((r) => r.json())
      .then((d) => {
        const list = Array.isArray(d) ? d : [];
        setCustomers(list);
        cacheSet("customers", list);
      })
      .catch(() => { cacheGet<CustomerOption[]>("customers").then((d) => { if (d) setCustomers(d); }); });

    getOpenHeldSalesCount(token).then(setOpenHeldSalesCount).catch(() => {});

    fetch("/api/services", { headers })
      .then((r) => r.json())
      .then((d) => {
        const list = Array.isArray(d) ? d.filter((s: ServiceItem & { is_active?: boolean }) => s.is_active !== false) : [];
        setServices(list);
        cacheSet("services", list);
      })
      .catch(() => { cacheGet<ServiceItem[]>("services").then((d) => { if (d) setServices(d); }); });

    Promise.all([
      fetch("/api/loyalty/program", { headers }).then((r) => r.json()),
      fetch("/api/loyalty/rewards", { headers }).then((r) => r.json()),
    ]).then(([pg, rw]) => {
      setLoyaltyProgram({ spend_per_point: Number(pg.spend_per_point ?? 10), is_active: pg.is_active ?? false });
      setLoyaltyRewards(Array.isArray(rw) ? rw.filter((r: { is_active: boolean }) => r.is_active) : []);
    }).catch(() => {});

    fetch("/api/terminals/config", { headers })
      .then((r) => r.json())
      .then((d) => setTerminalConfigured(!!d?.provider))
      .catch(() => {});
  }, [token]);

  // ── barcode scanner ──────────────────────────────────────────────────────────
  const addToCartDirect = useCallback((product: Product) => {
    // Produto com cor/tamanho: precisa escolher a variação, senão a venda baixa só o total
    // e a cor/tamanho vendidos não saem do estoque (ficava dessincronizado após bipar).
    const hasAttr = Array.isArray(product.attributes) && product.attributes.length > 0;
    const hasLeg = !hasAttr && Array.isArray(product.variations) && product.variations.length > 0;
    if (hasAttr || hasLeg) {
      const init: Record<string, string> = {};
      if (hasAttr) {
        product.attributes!.forEach((a) => (init[a.name] = a.values[0] ?? ""));
        const available = product.skus?.find((s) => s.stock > 0);
        if (available) Object.assign(init, available.combo);
      } else product.variations!.forEach((v) => (init[v.name] = (v.options.find((o) => o.stock > 0) ?? v.options[0])?.value ?? ""));
      setConfigProduct(product);
      setSelectedOptions(init);
      return;
    }
    const cartItemId = `${product.id}`;
    setCart((prev) => {
      const existing = prev.find((i) => i.cartItemId === cartItemId);
      if (existing) {
        return prev.map((i) => i.cartItemId === cartItemId ? { ...i, quantity: i.quantity + 1 } : i);
      }
      return [...prev, { ...product, price: Number(product.discount_price || product.price), quantity: 1, cartItemId, variationLabel: "", selectedOptions: undefined }];
    });
  }, []);

  // O mesmo Enter do leitor chega por dois caminhos (campo oculto de scan e listener global);
  // sem esta trava o produto entrava duas vezes. Mesma leitura repetida em <400ms = duplicata.
  const lastScanRef = useRef<{ code: string; at: number }>({ code: "", at: 0 });

  const handleScan = useCallback(async (code: string) => {
    const trimmed = code.trim();
    if (!trimmed) return;
    setScanCode("");
    const nowTs = Date.now();
    if (lastScanRef.current.code === trimmed && nowTs - lastScanRef.current.at < 400) return;
    lastScanRef.current = { code: trimmed, at: nowTs };

    const local = products.find((p) => p.barcode === trimmed);
    if (local) {
      addToCartDirect(local);
      setScanFeedback("ok");
      setTimeout(() => setScanFeedback(null), 1200);
      return;
    }

    try {
      const res = await fetch(`/api/products/by-barcode/${encodeURIComponent(trimmed)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const p = await res.json();
        setProducts((prev) => prev.some((x) => x.id === p.id) ? prev : [...prev, p]);
        addToCartDirect(p);
        setScanFeedback("ok");
        setTimeout(() => setScanFeedback(null), 1200);
      } else {
        setScanFeedback("err");
        // "Não encontrado" fica mais tempo que "Adicionado" — no sucesso o
        // carrinho muda visivelmente, no erro nada mais na tela indica o
        // problema, então o indicador precisa de mais tempo pra ser notado.
        setTimeout(() => setScanFeedback(null), 3500);
      }
    } catch {
      setScanFeedback("err");
      setTimeout(() => setScanFeedback(null), 3500);
    }
  }, [products, token, addToCartDirect]);

  // ── Polling do status da NFC-e (só quando a venda foi confirmada online) ────
  useEffect(() => {
    if (!showReceipt || completedSale?.offline || !completedSale?.orderId || !nfceInvoice) return;
    let cancelled = false;
    let attempts = 0;
    const orderId = completedSale.orderId;
    const authToken = localStorage.getItem("token");

    const poll = async () => {
      try {
        const res = await fetch(`/api/nfce/${orderId}`, { headers: { Authorization: `Bearer ${authToken}` } });
        if (res.ok) {
          const data = await res.json();
          if (!cancelled) setNfceInvoice(data);
          if (data.status === "authorized" || data.status === "rejected" || data.status === "error") return;
        }
      } catch { /* segue tentando */ }
      attempts++;
      if (!cancelled && attempts < 10) setTimeout(poll, 2000);
    };
    poll();

    return () => { cancelled = true; };
  }, [showReceipt, completedSale?.orderId, completedSale?.offline, nfceInvoice?.id]);

  // Coordena os DOIS gatilhos de auto-print do cupom não fiscal que podem disparar
  // pra uma mesma venda — "venda concluída" (autoPrintReceipt, abaixo em completeSale)
  // e "NFC-e autorizada" (useEffect logo abaixo). Guarda o orderId já impresso
  // automaticamente, independente de qual gatilho chegou primeiro, pra nunca
  // imprimir o mesmo cupom duas vezes quando o tenant tem os dois ativos ao mesmo tempo.
  const autoprintedSaleIdRef = useRef<number | null>(null);

  // Assim que a NFC-e é autorizada, aciona a impressora térmica automaticamente — sem
  // isso o operador precisava lembrar de clicar em "Nota Térmica" toda vez. O ref evita
  // reimprimir se o componente re-renderizar com o mesmo invoice já autorizado, e
  // também evita reimprimir se o gatilho "venda concluída" (autoPrintReceipt) já
  // imprimiu este mesmo cupom antes da NFC-e ser autorizada.
  useEffect(() => {
    if (nfceInvoice?.status !== "authorized" || !completedSale) return;
    if (autoprintedSaleIdRef.current === completedSale.orderId) return;
    autoprintedSaleIdRef.current = completedSale.orderId;
    printThermalReceipt(completedSale);
  }, [nfceInvoice?.status, nfceInvoice?.id, completedSale]);

  const handleEmitNfce = async () => {
    if (!completedSale?.orderId || nfceRetrying) return;
    setNfceRetrying(true);
    try {
      const res = await fetch(`/api/nfce/${completedSale.orderId}/emit`, {
        method: "POST", headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
      });
      const data = await res.json();
      if (!res.ok) { setPrintError(data?.error || "Não foi possível gerar a NFC-e."); return; }
      setNfceInvoice(data);
    } catch { setPrintError("Não foi possível gerar a NFC-e."); }
    finally { setNfceRetrying(false); }
  };

  const handleRetryNfce = async () => {
    if (!completedSale?.orderId || nfceRetrying) return;
    setNfceRetrying(true);
    const authToken = localStorage.getItem("token");
    try {
      await fetch(`/api/nfce/${completedSale.orderId}/retry`, {
        method: "POST",
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const res = await fetch(`/api/nfce/${completedSale.orderId}`, { headers: { Authorization: `Bearer ${authToken}` } });
      if (res.ok) setNfceInvoice(await res.json());
    } finally {
      setNfceRetrying(false);
    }
  };

  // Refs (não state) pra ler os valores mais recentes de dentro do efeito de
  // captura do scanner sem precisar deles no array de dependências — handleScan
  // é recriado (useCallback com deps [products, token, addToCartDirect]) toda
  // vez que um scan bem-sucedido muda `products`, e searchTerm/addProductSearch
  // mudam a cada tecla capturada. Se qualquer um estivesse nas dependências do
  // efeito, bipar rápido o suficiente pra um desses re-renders cair no meio da
  // digitação de uma bipada seguinte remontava o efeito inteiro, deixando o
  // timer de flush da montagem antiga pendente e disparando handleScan uma
  // segunda vez pro mesmo código — duplicando o produto no carrinho.
  const searchTermRef = useRef(searchTerm);
  searchTermRef.current = searchTerm;
  const addProductSearchRef = useRef(addProductSearch);
  addProductSearchRef.current = addProductSearch;
  const handleScanRef = useRef(handleScan);
  handleScanRef.current = handleScan;

  useEffect(() => {
    let lastKeyTime = 0;
    let fastRun = 0;
    let buffer = "";
    let timer: ReturnType<typeof setTimeout> | null = null;
    // Guarda em qual campo de busca de produto a sequência atual começou —
    // precisa limpar esse mesmo campo ao concluir o scan (Enter ou timeout),
    // senão o código digitado fica preso ali em vez do produto ir direto
    // pro carrinho (comportamento do leitor em qualquer outro contexto).
    // "pending" = ainda não decidiu pra onde vai a sequência atual (nenhuma
    // tecla capturada ainda); null = decidiu que vai pro buffer solto (campo
    // de scan oculto), não pra um campo de busca visível. Usar null pros dois
    // casos ao mesmo tempo foi o bug: a partir da 2ª tecla, o próprio
    // .focus() no campo de scan oculto (feito na 1ª tecla) faz
    // "active === scanInputRef.current" virar true, e sem diferenciar
    // "ainda não decidi" de "decidi que é o buffer solto" o código abaixo
    // devolvia o controle pro onChange nativo do input oculto no meio da
    // sequência — cortando a leitura ao vivo (só o Enter do próprio input
    // oculto, se chegasse a tempo, fechava o código, de forma frágil).
    let activeSearchField: "main" | "addModal" | null | "pending" = "pending";

    const clearActiveSearchField = () => {
      if (activeSearchField === "main") setSearchTerm("");
      else if (activeSearchField === "addModal") setAddProductSearch("");
      activeSearchField = "pending";
    };

    const flush = (code: string) => {
      buffer = "";
      if (timer) { clearTimeout(timer); timer = null; }
      clearActiveSearchField();
      if (code.trim().length >= 3) handleScanRef.current(code.trim());
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const active = document.activeElement;
      const tag = (active?.tagName ?? "").toLowerCase();
      const isEditable = tag === "input" || tag === "textarea" || tag === "select";
      const activeId = active instanceof HTMLElement ? active.id : "";
      const searchFieldKind = activeId === "pdv-product-search" ? "main"
        : activeId === "pdv-add-product-search" ? "addModal"
        : null;

      const now = Date.now();
      const gap = now - lastKeyTime;
      lastKeyTime = now;
      // Leitor físico dispara teclas coladas (poucos ms). Digitação humana rápida junta
      // 2 teclas a <80ms e antes isso fazia o campo ser sequestrado e apagado sozinho.
      // Agora exige 3 teclas seguidas a ≤50ms para tratar como leitor.
      fastRun = gap <= 50 ? fastRun + 1 : 0;

      if (e.key === "Enter") {
        if (buffer.length >= 3) { e.preventDefault(); flush(buffer); }
        return;
      }
      if (e.key.length !== 1) return;
      // Campo de scan já focado ANTES da sequência atual começar (não foi
      // este handler quem deu o .focus() nele) → deixa o onChange nativo dele
      // cuidar sozinho, como sempre foi.
      if (active === scanInputRef.current && activeSearchField === "pending") return;
      // Só intercepta teclas rápidas demais pra serem digitação humana
      // (leitor físico) — isso vale TANTO dentro quanto fora dos campos de
      // busca de produto. Sem essa checagem de velocidade, digitar
      // normalmente (devagar) no campo de busca era sequestrado tecla a
      // tecla por este handler (com preventDefault, então o onChange nativo
      // nunca rodava) e todo texto digitado sumia sozinho 300ms depois de
      // qualquer pausa — o timer de flush limpava o campo achando que era um
      // código de barras incompleto.
      //
      // Mas se não há nenhum campo editável em foco (clicou em botão, área
      // neutra da tela, ou nada mesmo) e ainda não decidimos o destino, não
      // existe digitação humana pra proteger ali — captura a sequência
      // inteira desde a 1ª tecla, senão o primeiro dígito bipado
      // (frequentemente "7", prefixo comum de EAN-13 brasileiro) vaza solto.
      //
      // Uma vez decidido o destino, essa checagem não pode mais barrar as
      // teclas seguintes, senão o foco mudando no meio (ex.: o .focus() do
      // campo de scan oculto, abaixo) corta a leitura pela metade.
      if (activeSearchField === "pending" && isEditable && fastRun < 2) return;

      // A PRIMEIRA tecla da sequência decide o destino e essa decisão fica
      // fixa até o flush — reavaliar "onde focar" tecla a tecla é frágil: o
      // .focus() programático do campo de scan oculto (usado quando não há
      // campo de busca) muda document.activeElement no meio da sequência,
      // fazendo o resto do código cair no branch errado e cortando a leitura.
      if (activeSearchField === "pending") activeSearchField = searchFieldKind;

      // Leitor detectado → captura e redireciona. Dentro de um campo de
      // busca, o buffer parte do valor atual do campo (não de ""), porque a
      // tecla anterior da mesma sequência pode já ter passado pelo onChange
      // nativo antes da velocidade ficar rápida o bastante pra ser
      // reconhecida como scanner.
      e.preventDefault();
      if (buffer === "") {
        // valor real do campo no DOM (já inclui as teclas digitadas nativamente antes)
        buffer = activeSearchField === "main" || activeSearchField === "addModal"
          ? (active instanceof HTMLInputElement ? active.value
            : activeSearchField === "main" ? searchTermRef.current : addProductSearchRef.current)
          : "";
      }
      buffer += e.key;
      if (activeSearchField === "main") setSearchTerm(buffer);
      else if (activeSearchField === "addModal") setAddProductSearch(buffer);
      else scanInputRef.current?.focus();
      setScanCode(buffer);

      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        const b = buffer; buffer = "";
        clearActiveSearchField();
        if (b.trim().length >= 3) handleScanRef.current(b.trim());
      }, 300);
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      // Cancela qualquer timer de flush pendente desta montagem — sem isso, se
      // o efeito remontar por qualquer outro motivo no meio de uma leitura, o
      // timer da montagem antiga ainda dispararia handleScan mais tarde,
      // duplicando o produto no carrinho.
      if (timer) clearTimeout(timer);
    };
    // Monta uma única vez — handleScan/searchTerm/addProductSearch são lidos
    // via ref (handleScanRef/searchTermRef/addProductSearchRef) de propósito,
    // pra nunca remontar este efeito no meio de uma leitura do scanner.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── cart helpers ─────────────────────────────────────────────────────────────
  const addToCart = (product: Product, options?: Record<string, string>) => {
    if (product.sale_unit && product.sale_unit !== "unidade") {
      setMeasureProduct(product);
      setMeasureHeight("");
      setMeasureWidth("");
      return;
    }
    const hasAttr = Array.isArray(product.attributes) && product.attributes.length > 0;
    const hasLeg  = !hasAttr && Array.isArray(product.variations) && product.variations.length > 0;
    if ((hasAttr || hasLeg) && !options) {
      setConfigProduct(product);
      const init: Record<string, string> = {};
      if (hasAttr) {
        product.attributes!.forEach((a) => (init[a.name] = a.values[0] ?? ""));
        // começa na primeira combinação com estoque (a primeira costuma estar esgotada e travava as outras opções)
        const available = product.skus?.find((s) => s.stock > 0);
        if (available) Object.assign(init, available.combo);
      } else {
        product.variations!.forEach((v) => (init[v.name] = (v.options.find((o) => o.stock > 0) ?? v.options[0])?.value ?? ""));
      }
      setSelectedOptions(init);
      return;
    }
    const variationLabel = options ? Object.entries(options).map(([k, v]) => `${k}: ${v}`).join(", ") : "";
    const cartItemId     = options ? `${product.id}-${variationLabel}` : `${product.id}`;
    const existing       = cart.find((i) => i.cartItemId === cartItemId);
    if (existing) {
      setCart(cart.map((i) => i.cartItemId === cartItemId ? { ...i, quantity: i.quantity + 1 } : i));
    } else {
      setCart([...cart, { ...product, price: Number(product.discount_price || product.price), quantity: 1, cartItemId, selectedOptions: options, variationLabel }]);
    }
    setConfigProduct(null); setSelectedOptions({});
  };

  // Venda avulsa: item digitado na hora (nome + valor + quantidade), sem produto no
  // catálogo — não baixa estoque, mas entra na venda e na NFC-e normalmente (fallbacks
  // fiscais padrão, ver sales.controller.ts/emitir.ts). Sem histórico reutilizável: cada
  // item avulso é uma linha nova do carrinho, digitada do zero.
  const addAvulsoToCart = () => {
    const price = avulsoPrice;
    const quantity = Math.max(1, Math.floor(Number(avulsoQuantity)) || 1);
    if (!avulsoName.trim() || !(price > 0)) return;
    const cartItemId = `avulso-${crypto.randomUUID()}`;
    setCart((prev) => [
      ...prev,
      {
        id: -Date.now(),
        tenant_id: 0,
        name: avulsoName.trim(),
        stock_quantity: 0,
        type: "sale",
        is_active: true,
        is_featured: false,
        ncm: avulsoNcm.trim() || undefined,
        price,
        quantity,
        cartItemId,
        variationLabel: "",
        isAvulso: true,
      } as CartItem,
    ]);
    setAvulsoName("");
    setAvulsoPriceCents("");
    setAvulsoQuantity("1");
    setAvulsoNcm("");
    setShowAvulsoModal(false);
  };

  const [measureInputUnit, setMeasureInputUnit] = useState<string | null>(null); // unidade em que a medida é digitada (null = a do produto)
  useEffect(() => { setMeasureInputUnit(null); }, [measureProduct?.id]);
  const measureTypedAbbr = measureProduct
    ? measureUnitAbbr(measureInputUnit ?? sideUnitOf((measureProduct.measure_unit || defaultMeasureUnit((measureProduct.sale_unit as "m2" | "linear") ?? "m2")).toLowerCase()), measureProduct.sale_unit ?? "linear")
    : "";
  const measurePreview = measureProduct
    ? computeMeasuredPrice(
        (measureProduct.sale_unit as "m2" | "linear") ?? "m2",
        Number(measureProduct.price_per_measure) || 0,
        measureProduct.min_billable_quantity,
        parseMeasureInput(measureHeight),
        parseMeasureInput(measureWidth),
        measureProduct.measure_unit,
        undefined,
        measureInputUnit,
      )
    : null;

  const addMeasuredToCart = () => {
    if (!measureProduct || !measurePreview) return;
    const available = Number(measureProduct.measure_stock_quantity ?? 0);
    if (!sellWithoutStockControl && measurePreview.rawQuantity > available + 0.0005) {
      setSaleError(`Estoque insuficiente: disponível ${available.toFixed(3)} ${measureProduct.sale_unit === "m2" ? "m²" : "m"}.`);
      return;
    }
    const cartItemId = `${measureProduct.id}-${Date.now()}`;
    setCart((prev) => [...prev, {
      ...measureProduct,
      price: measurePreview.total,
      quantity: 1,
      cartItemId,
      variationLabel: "",
      dimensionsLabel: measurePreview.label,
      measuredQuantity: measurePreview.rawQuantity,
    }]);
    setMeasureProduct(null);
    setMeasureHeight("");
    setMeasureWidth("");
  };

  // Mesmo mecanismo de venda por medida do Produto, aplicado a Serviço.
  const measureServicePreview = measureService
    ? computeMeasuredPrice(
        (measureService.sale_unit as "m2" | "linear") ?? "m2",
        Number(measureService.price_per_measure) || 0,
        measureService.min_billable_quantity ?? null,
        parseMeasureInput(measureServiceHeight),
        parseMeasureInput(measureServiceWidth),
        undefined,
        measureService.min_charge ?? null,
      )
    : null;

  const addMeasuredServiceToCart = () => {
    if (!measureService || !measureServicePreview) return;
    setCartServices((prev) => [...prev, {
      ...measureService,
      price: measureServicePreview.total,
      quantity: 1,
      dimensionsLabel: measureServicePreview.label,
    }]);
    setMeasureService(null);
    setMeasureServiceHeight("");
    setMeasureServiceWidth("");
  };

  const updateQuantity = (cartItemId: string, delta: number) => {
    setCart(cart.map((item) => {
      if (item.cartItemId !== cartItemId) return item;
      const nq = item.quantity + delta;
      if (nq <= 0) return null as unknown as CartItem;
      return { ...item, quantity: nq };
    }).filter(Boolean));
  };

  const setQuantityDirect = (cartItemId: string, value: number, maxStock?: number) => {
    const clamped = Math.max(1, maxStock !== undefined ? Math.min(value, maxStock) : value);
    setCart(cart.map((item) => item.cartItemId !== cartItemId ? item : { ...item, quantity: clamped }).filter(Boolean));
  };

  // Edição manual do preço unitário na tela de pagamento (ex.: negociar valor com o
  // cliente) — não altera o preço de tabela do produto, só o desta venda.
  const updateItemPrice = (cartItemId: string, value: number) => {
    const clamped = Math.max(0, value);
    setCart(cart.map((item) => item.cartItemId !== cartItemId ? item : { ...item, price: clamped }));
  };

  const removeFromCart = (id: string) => setCart(cart.filter((i) => i.cartItemId !== id));

  // ── totals ───────────────────────────────────────────────────────────────────
  const servicesTotal  = cartServices.reduce((a, s) => a + Number(s.price) * (s.quantity ?? 1), 0);
  const subtotal       = cart.reduce((a, b) => a + b.price * b.quantity, 0) + servicesTotal;
  // Teto de desconto do carrinho = o menor "Desconto Máximo no PDV" entre os itens
  // presentes (produtos sem limite cadastrado — max_discount_pct null/undefined —
  // não restringem nada). undefined aqui significa "sem limite algum no carrinho".
  // Mesma lógica de PDV.tsx (versão web/admin) — duplicada aqui porque este é o
  // app desktop standalone, uma tela separada, não reaproveita o mesmo componente.
  const cartMaxDiscountPct = cart.reduce<number | undefined>((min, item) => {
    const limit = item.max_discount_pct;
    if (limit == null) return min;
    return min == null ? limit : Math.min(min, limit);
  }, undefined);

  const discountRaw    = Number(discount) || 0;
  const discountValueRaw = discountMode === "%"
    ? Math.min(subtotal * discountRaw / 100, subtotal)
    : Math.min(discountRaw, subtotal);
  const discountPctEquivalent = subtotal > 0 ? (discountValueRaw / subtotal) * 100 : 0;
  const discountExceedsLimit = cartMaxDiscountPct != null && discountPctEquivalent > cartMaxDiscountPct + 0.001;
  const discountValue  = discountExceedsLimit && cartMaxDiscountPct != null
    ? Math.min(subtotal * cartMaxDiscountPct / 100, subtotal)
    : discountValueRaw;
  const surchargeRaw   = Number(surcharge) || 0;
  const surchargeValue = surchargeMode === "%"
    ? subtotal * surchargeRaw / 100
    : surchargeRaw;
  const baseTotal      = subtotal - discountValue + surchargeValue;
  const getFeeRate = (p: PaymentEntry) => {
    if (p.method === "credit") return cardFees[p.cardBrand]?.[p.installments - 1] ?? 0;
    if (p.method === "debit")  return cardFees[`debit_${p.cardBrand}`]?.[0] ?? 0;
    if (p.method === "pix")    return cardFees["pix"]?.[0] ?? 0;
    return 0;
  };
  // isPassFee: true se qualquer método ativo tem repasse configurado
  const isPassFee = (p: PaymentEntry) => isFeePassedToCustomer(p.method, p.installments, passFeeByMethod, passFeeToCustomer, interestFree);

  // feeAmount total (considerando repasse por método)
  const feeAmount = payments.reduce((sum, p) => {
    const rate = getFeeRate(p);
    if (!rate) return sum;
    const pAmt = Number(p.amount) || 0;
    const ref  = pAmt > 0 ? pAmt : baseTotal;
    return sum + ref * (rate / 100);
  }, 0);

  // Taxa que é repassada ao cliente (soma só dos métodos com repasse ativo)
  const passedFeeAmount = payments.reduce((sum, p) => {
    if (!isPassFee(p)) return sum;
    const rate = getFeeRate(p);
    if (!rate) return sum;
    const pAmt = Number(p.amount) || 0;
    const ref  = pAmt > 0 ? pAmt : baseTotal;
    return sum + ref * (rate / 100);
  }, 0);

  const total = Math.round((baseTotal + passedFeeAmount) * 100) / 100;
  const paidAmount  = payments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const remaining   = Math.max(0, total - paidAmount);
  const moneyPmt    = payments.find((p) => p.method === "money");
  const moneyAmt    = Number(moneyPmt?.amount) || 0;
  const change      = moneyAmt > 0 && paidAmount >= total ? moneyAmt - (total - (paidAmount - moneyAmt)) : 0;
  const terminalPayments = payments.filter((payment) => payment.method === "credit" || payment.method === "debit");
  const terminalPayment = terminalPayments.length === 1 ? terminalPayments[0] : null;
  const shouldSendToTerminal = terminalConfigured && !!terminalPayment;
  const cartQty     = cart.reduce((a, b) => a + b.quantity, 0) + cartServices.reduce((a, s) => a + (s.quantity ?? 1), 0);
  const canFinish   = (cart.length > 0 || cartServices.length > 0) && total > 0;

  // ── Crediário: busca cliente e carrega dívidas dele ─────────────────────
  const loadCrediarioCustomer = async (customer: CustomerOption) => {
    setCrediarioCustomer(customer);
    setCrediarioLoading(true);
    try {
      const res = await fetch(`/api/customers/${customer.id}`, { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) {
        const data = await res.json();
        setCrediarioDebts(Array.isArray(data.debts) ? data.debts : []);
      }
    } finally {
      setCrediarioLoading(false);
    }
  };

  const handlePayCrediarioDebt = async (debt: CustomerDebtLite) => {
    if (!crediarioCustomer || crediarioPaymentInFlight.current) return;
    const remaining = Number(debt.amount) - Number(debt.amount_paid);
    const segments = crediarioPaySegments[debt.id] ?? [newPaymentSegment()];
    const payments = segments
      .filter((s) => (Number(s.amount) || 0) > 0)
      .map((s) => ({ method: s.method, brand: s.cardBrand, installments: s.installments, amount: Number(s.amount) }));
    if (payments.length === 0) {
      setCrediarioPayError((prev) => ({ ...prev, [debt.id]: "Informe ao menos uma forma de pagamento" }));
      return;
    }
    crediarioPaymentInFlight.current = true;
    setCrediarioPaying(debt.id);
    setCrediarioPayError((prev) => { const next = { ...prev }; delete next[debt.id]; return next; });
    try {
      const res = await fetch(`/api/customers/${crediarioCustomer.id}/debts/${debt.id}/pay-multi`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ payments, expected_remaining: remaining }),
      });
      if (res.ok) {
        const result = await res.json();
        setCrediarioReceipt(buildPdvDebtPaymentReceipt(result, crediarioCustomer.name, PM_LABEL));
        setCrediarioPayAmount((prev) => { const next = { ...prev }; delete next[debt.id]; return next; });
        setCrediarioPaySegments((prev) => { const next = { ...prev }; delete next[debt.id]; return next; });
        await loadCrediarioCustomer(crediarioCustomer);
      } else {
        const errData = await res.json().catch(() => ({}));
        setCrediarioPayError((prev) => ({ ...prev, [debt.id]: errData.error || "Erro ao registrar pagamento" }));
      }
    } finally {
      crediarioPaymentInFlight.current = false;
      setCrediarioPaying(null);
    }
  };

  // Paga uma parcela específica (não a dívida em bloco), suportando múltiplas formas
  // numa única chamada atômica (dinheiro + cartão, por exemplo).
  const handlePayInstallment = async (debt: CustomerDebtLite, installment: DebtInstallmentLite) => {
    if (!crediarioCustomer || crediarioPaymentInFlight.current) return;
    const remaining = Number(installment.amount) - Number(installment.amount_paid);
    const segments = crediarioInstallmentPaySegments[installment.id] ?? [newPaymentSegment()];
    const payments = segments
      .filter((s) => (Number(s.amount) || 0) > 0)
      .map((s) => ({ method: s.method, brand: s.cardBrand, installments: s.installments, amount: Number(s.amount) }));
    if (payments.length === 0) {
      setCrediarioInstallmentPayError((prev) => ({ ...prev, [installment.id]: "Informe ao menos uma forma de pagamento" }));
      return;
    }
    crediarioPaymentInFlight.current = true;
    setCrediarioPayingInstallmentId(installment.id);
    setCrediarioInstallmentPayError((prev) => { const next = { ...prev }; delete next[installment.id]; return next; });
    try {
      const res = await fetch(`/api/customers/${crediarioCustomer.id}/debts/${debt.id}/pay-multi`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ payments, installment_id: installment.id, expected_remaining: remaining }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setCrediarioInstallmentPayError((prev) => ({ ...prev, [installment.id]: errData.error || "Erro ao pagar parcela." }));
        return;
      }
      const result = await res.json();
      setCrediarioReceipt(buildPdvDebtPaymentReceipt(
        result, crediarioCustomer.name, PM_LABEL, installment.number, debt.installments?.length ?? installment.number,
      ));
      setCrediarioInstallmentPayAmount((prev) => { const next = { ...prev }; delete next[installment.id]; return next; });
      setCrediarioInstallmentPaySegments((prev) => { const next = { ...prev }; delete next[installment.id]; return next; });
      await loadCrediarioCustomer(crediarioCustomer);
    } finally {
      crediarioPaymentInFlight.current = false;
      setCrediarioPayingInstallmentId(null);
    }
  };

  // Aplica juros a uma parcela vencida — ação manual e explícita, sempre com
  // confirmação (não tem "desfazer" nesta versão).
  const handleApplyInterest = async (debt: CustomerDebtLite, installment: DebtInstallmentLite, suggested: number) => {
    if (suggested <= 0) return;
    if (!window.confirm(`Aplicar R$ ${suggested.toFixed(2)} de juros a esta parcela? Isso não pode ser desfeito automaticamente.`)) return;
    setCrediarioApplyingInterestId(installment.id);
    try {
      await fetch(`/api/customers/${crediarioCustomer!.id}/debts/${debt.id}/installments/${installment.id}/apply-interest`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ interest_amount: suggested }),
      });
      if (crediarioCustomer) await loadCrediarioCustomer(crediarioCustomer);
    } finally {
      setCrediarioApplyingInterestId(null);
    }
  };

  const crediarioFilteredCustomers = crediarioSearch
    ? customers.filter((c) => c.name.toLowerCase().includes(crediarioSearch.toLowerCase()) || (c.phone ?? "").includes(crediarioSearch))
    : [];

  const customerLookupFiltered = customerLookupSearch
    ? customers.filter((c) => c.name.toLowerCase().includes(customerLookupSearch.toLowerCase()) || (c.phone ?? "").includes(customerLookupSearch))
    : customers;

  // ── Consultar Consignado ─────────────────────────────────────────────────
  const searchConsignments = async () => {
    setConsignmentLoading(true);
    try {
      const res = await fetch("/api/consignments", { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) {
        const data = await res.json();
        const all: ConsignmentLite[] = Array.isArray(data) ? data : [];
        const q = consignmentSearch.trim().toLowerCase();
        const filtered = q
          ? all.filter((c) => c.customer_name.toLowerCase().includes(q) || String(c.number).includes(q))
          : all;
        setConsignmentResults(filtered);
      }
    } finally {
      setConsignmentLoading(false);
    }
  };

  // Avança para a etapa de pagamento (substitui a área principal, sem overlay)
  const goToPayment = () => {
    if (!canFinish) return;
    setPayments((ps) => {
      if (ps.length === 1 && total > 0) return [{ ...ps[0], amount: total.toFixed(2) }];
      return ps;
    });
    setShowCheckoutModal(true);
    setPdvStep("payment");
    setSaleError(null);
  };

  // Cancela a venda em andamento: limpa carrinho/cliente/pagamentos e volta pra grade.
  // Se o carrinho veio de uma venda em espera retomada, cancela ela de verdade no
  // servidor (devolve o estoque reservado) — senão a reserva ficaria presa pra sempre.
  const cancelSale = () => {
    if (finishing) return;
    setShowCancelSaleConfirm(true);
  };

  const confirmCancelSale = async () => {
    if (finishing) return;
    setShowCancelSaleConfirm(false);
    if (activeHeldSaleId && token) {
      try { await cancelHeldSale(token, activeHeldSaleId); } catch (err) { console.error(err); }
      getOpenHeldSalesCount(token).then(setOpenHeldSalesCount).catch(() => {});
    }
    setCart([]);
    setCartServices([]);
    setPayments([newPayment()]);
    setSelectedCustomerId(null);
    setCustomerName("");
    setAppliedReward(null);
    setSaleError(null);
    setShowCheckoutModal(false);
    setPdvStep("cart");
    setActiveHeldSaleId(null);
  };

  // Segura a venda atual (comanda): reserva o estoque no servidor e libera o PDV pra
  // atender outro cliente, sem descartar o carrinho. Só disponível na etapa "cart" e
  // exige rede (a reserva é real, no servidor) — ver corte de escopo do plano da feature.
  const holdSale = async () => {
    if (holdingSale || !token || !isOnline || (cart.length === 0 && cartServices.length === 0)) return;
    setHoldingSale(true);
    try {
      await createHeldSale(token, {
        customer_id: selectedCustomerId ?? undefined,
        customer_name: customerName || undefined,
        seller_id: selectedSellerId ?? undefined,
        snapshot: {
          discount, discountMode, surcharge, surchargeMode,
          appliedReward, customerDocument, customerPoints, cartServices,
        },
        items: cart.map((i) => ({
          product_id: i.id,
          quantity: i.quantity,
          selectedOptions: i.selectedOptions ?? null,
          dimensionsLabel: i.dimensionsLabel ?? null,
          measuredQuantity: i.measuredQuantity ?? null,
        })),
      });
      setCart([]);
      setCartServices([]);
      setPayments([newPayment()]);
      setSelectedCustomerId(null);
      setCustomerName("");
      setDiscount("");
      setSurcharge("");
      setAppliedReward(null);
      setSelectedSellerId(null);
      setSaleError(null);
      setShowCheckoutModal(false);
      setPdvStep("cart");
      setActiveHeldSaleId(null);
      getOpenHeldSalesCount(token).then(setOpenHeldSalesCount).catch(() => {});
    } catch (err) {
      alert(err instanceof Error ? err.message : "Erro ao segurar a venda.");
    } finally {
      setHoldingSale(false);
    }
  };

  // Retoma uma venda em espera: reconstrói o carrinho a partir dos itens salvos
  // (o estoque continua reservado — só volta se a venda em espera for cancelada).
  const resumeFromHeldSale = (heldSale: HeldSale) => {
    const restoredCart: CartItem[] = [];
    const missing: string[] = [];
    for (const it of heldSale.items) {
      if (it.resolution !== "pending") continue;
      const product = products.find((p) => p.id === it.product_id);
      if (!product) { missing.push(it.name); continue; }
      const variationLabel = it.selected_options
        ? Object.entries(it.selected_options).map(([k, v]) => `${k}: ${v}`).join(", ")
        : "";
      restoredCart.push({
        ...product,
        price: Number(it.unit_price),
        quantity: it.quantity,
        cartItemId: `held-${it.id}`,
        selectedOptions: it.selected_options ?? undefined,
        variationLabel,
        dimensionsLabel: it.dimensions_label ?? undefined,
        heldSaleItemId: it.id,
      });
    }
    if (missing.length > 0) {
      alert(`Alguns produtos não foram encontrados e não puderam ser restaurados: ${missing.join(", ")}`);
    }
    setCart(restoredCart);
    // snapshot pode vir de uma venda em espera antiga (ou de uma fila offline
    // sincronizada) onde o preço do serviço não foi normalizado antes de salvar —
    // sempre forçar number aqui evita `.toFixed is not a function` no recibo depois.
    const restoredServices = (heldSale.snapshot?.cartServices as ServiceItem[] | undefined) ?? [];
    setCartServices(restoredServices.map((s) => ({
      ...s,
      price: Number(s.price) || 0,
      price_per_measure: s.price_per_measure != null ? Number(s.price_per_measure) : s.price_per_measure,
    })));
    setSelectedCustomerId(heldSale.customer_id);
    setCustomerName(heldSale.customer_name ?? "");
    setCustomerDocument(heldSale.snapshot?.customerDocument ?? "");
    setCustomerPoints(heldSale.snapshot?.customerPoints ?? 0);
    setAppliedReward((heldSale.snapshot?.appliedReward as typeof appliedReward) ?? null);
    setDiscount(heldSale.snapshot?.discount ?? "");
    setDiscountMode(heldSale.snapshot?.discountMode ?? "R$");
    setSurcharge(heldSale.snapshot?.surcharge ?? "");
    setSurchargeMode(heldSale.snapshot?.surchargeMode ?? "R$");
    setSelectedSellerId(heldSale.seller_id);
    setPayments([newPayment()]);
    setPdvStep("cart");
    setShowCheckoutModal(false);
    setActiveHeldSaleId(heldSale.id);
    if (token) getOpenHeldSalesCount(token).then(setOpenHeldSalesCount).catch(() => {});
  };

  // ── Atalhos rápidos do app desktop (F2/F4/F8/F9), disparados pelo menu nativo ──
  useEffect(() => {
    if (!window.boxsysDesktop?.onShortcut) return;
    const unsubscribe = window.boxsysDesktop.onShortcut((action) => {
      if (action === "focus-search") {
        scanInputRef.current?.focus();
      } else if (action === "open-drawer") {
        handleOpenCashDrawer();
      } else if (action === "checkout") {
        goToPayment();
      } else if (action === "new-sale") {
        setCart([]); setCartServices([]); setCustomerName(""); setSelectedCustomerId(null);
      }
    });
    return unsubscribe;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canFinish]);

  // ── Atalhos de teclado via DOM (funcionam em qualquer navegador/app desktop) ──
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable = !!target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);

      if (configProduct) {
        if (e.key === "Escape") {
          e.preventDefault();
          setConfigProduct(null);
          return;
        }
        if (e.key === "Enter" && !isEditable) {
          e.preventDefault();
          addToCart(configProduct, selectedOptions);
          return;
        }
      }

      if (e.key === "F9") {
        e.preventDefault();
        if (pdvStep === "payment") { if (canFinish && !finishing) handleFinishSale(); }
        else { goToPayment(); }
        return;
      }
      if (isEditable) return;

      if (e.key === "F2") {
        e.preventDefault();
        scanInputRef.current?.focus();
      } else if (e.key === "F3" && pdvStep === "payment") {
        e.preventDefault();
        setShowAddProductModal(true);
      } else if (e.key === "F6") {
        e.preventDefault();
        setShowCrediarioModal(true);
      } else if (e.key === "F7") {
        e.preventDefault();
        setShowCustomerLookup(true);
      } else if (e.key === "F8") {
        e.preventDefault();
        setShowConsignmentLookup(true);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdvStep, canFinish, finishing]);

  // Carrega a lista de consignações assim que o drawer de consulta abre
  useEffect(() => {
    if (showConsignmentLookup) searchConsignments();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showConsignmentLookup]);

  // Reset dos states de busca ao fechar o drawer de crediário
  useEffect(() => {
    if (!showCrediarioModal) {
      setCrediarioSearch(""); setCrediarioCustomer(null); setCrediarioDebts([]); setCrediarioBulkOpen(false);
      setCrediarioExpandedId(null); setCrediarioPayAmount({}); setCrediarioPaySegments({});
    }
  }, [showCrediarioModal]);

  // Fecha o popover "Mais" (crediário) ao clicar fora dele
  useEffect(() => {
    if (!morePaymentMenuFor) return;
    const handler = () => setMorePaymentMenuFor(null);
    window.addEventListener("click", handler);
    return () => window.removeEventListener("click", handler);
  }, [morePaymentMenuFor]);

  // ── payment helpers ──────────────────────────────────────────────────────────
  const updatePayment = useCallback((id: string, patch: Partial<PaymentEntry>) =>
    setPayments((ps) => ps.map((p) => p.id === id ? { ...p, ...patch } : p)), []);
  const removePayment = useCallback((id: string) =>
    setPayments((ps) => ps.length > 1 ? ps.filter((p) => p.id !== id) : ps), []);
  const addPayment = useCallback(() => {
    setPayments((ps) => {
      const rem = ps.reduce((s, p) => s - (Number(p.amount) || 0), Math.max(0, total - paidAmount + (ps.reduce((s,p)=>s+(Number(p.amount)||0),0))));
      return [...ps, { ...newPayment(), amount: rem > 0 ? rem.toFixed(2) : "" }];
    });
  }, [total, paidAmount]);

  const handleMethodChange = useCallback((id: string, method: PaymentMethod) => {
    setPayments((ps) => {
      const updated = ps.map((p) => p.id === id ? { ...p, method, installments: 1 } : p);
      if (updated.length === 1 && method !== "money" && total > 0) {
        return updated.map((p) => p.id === id ? { ...p, amount: total.toFixed(2) } : p);
      }
      if (updated.length > 1 && method !== "money") {
        const others = updated.filter((p) => p.id !== id).reduce((s, p) => s + (Number(p.amount) || 0), 0);
        const rem = Math.max(0, total - others);
        if (rem > 0) return updated.map((p) => p.id === id ? { ...p, amount: rem.toFixed(2) } : p);
      }
      return updated;
    });
  }, [total]);

  // ── receipt helpers ──────────────────────────────────────────────────────────
  // Layout de 80 mm compartilhado com o PDV interno e o aplicativo desktop.
  const buildThermalText = (sale: CompletedSale, invoice?: NfceInvoice | null) => {
    const now = new Date();
    const orderId = sale.offline ? "OFFLINE" : String(sale.orderId).padStart(6, "0");
    const W = 42;
    const rule = "=".repeat(W);
    const thin = "-".repeat(W);
    const money = (value: number) => value.toFixed(2).replace(".", ",");
    const truncate = (value: string, max = W) => String(value || "").slice(0, max);
    const center = (value: string) => {
      const text = truncate(value);
      return " ".repeat(Math.max(0, Math.floor((W - text.length) / 2))) + text;
    };
    const row = (left: string, right = "") => {
      const rightText = truncate(right, 15);
      const leftText = truncate(left, W - rightText.length - 1);
      return `${leftText}${" ".repeat(Math.max(1, W - leftText.length - rightText.length))}${rightText}`;
    };

    let receipt = "\n";
    receipt += `${center(sale.tenantName.toUpperCase())}\n`;
    if (sale.tenantAddress) receipt += `${center(sale.tenantAddress)}\n`;
    if (sale.tenantDocument) receipt += `${center(`CNPJ: ${sale.tenantDocument}`)}\n`;
    receipt += `${row(now.toLocaleString("pt-BR"), `COO: ${orderId}`)}\n${rule}\n`;
    receipt += `${center("CUPOM")}\n${thin}\n`;
    receipt += "ITEM  CÓDIGO  DESCRIÇÃO\n";
    receipt += "      QTD  X UNITÁRIO       VALOR (R$)\n";
    receipt += `${thin}\n`;
    sale.items.forEach((item, index) => {
      receipt += `${String(index + 1).padStart(3, "0")}   ---     ${truncate(item.name, 28)}\n`;
      receipt += row(`      ${item.quantity} UN x ${money(item.price)}`, money(item.price * item.quantity)) + "\n";
    });
    receipt += `${thin}\n`;
    receipt += row("Cliente", sale.customerName || "Consumidor final") + "\n";
    if (sale.sellerName) receipt += row("Vendedor", sale.sellerName) + "\n";
    receipt += row("Itens", String(sale.items.reduce((sum, item) => sum + item.quantity, 0))) + "\n";
    if (sale.discountValue > 0 || sale.surchargeValue > 0) receipt += row("Subtotal", `R$ ${money(sale.subtotal)}`) + "\n";
    if (sale.discountValue > 0) receipt += row("Desconto", `- R$ ${money(sale.discountValue)}`) + "\n";
    if (sale.surchargeValue > 0) receipt += row("Acréscimo", `+ R$ ${money(sale.surchargeValue)}`) + "\n";
    receipt += `${rule}\n${row("TOTAL", `R$ ${money(sale.total)}`)}\n${rule}\n`;
    sale.payments.forEach((payment) => {
      const installments = payment.method === "credit" && payment.installments > 1 ? ` ${payment.installments}x` : "";
      receipt += row(`Pagamento: ${PM_LABEL[payment.method]}${installments}`, `R$ ${money(Number(payment.amount))}`) + "\n";
    });
    if (sale.change > 0) receipt += row("Troco", `R$ ${money(sale.change)}`) + "\n";
    if (invoice?.status === "authorized" && invoice.access_key) {
      receipt += `${thin}\n${center("NFC-e AUTORIZADA")}\n`;
      receipt += row("Número", String(invoice.number)) + "\n";
      receipt += row("Série", String(invoice.series)) + "\n";
      if (invoice.protocol) receipt += row("Protocolo", invoice.protocol) + "\n";
      receipt += `${center("Chave de acesso:")}\n`;
      const key = invoice.access_key;
      receipt += `${center(key.replace(/(\d{4})(?=\d)/g, "$1 "))}\n`;
    }
    receipt += `${thin}\n${buildReceiptFooterText(warrantyPolicies)}${center("Obrigado pela preferência!")}\n${center("Volte sempre!")}\n\n\n`;
    return receipt;
  };


  const buildThermalHtml = (sale: CompletedSale) => {
    const now = new Date().toLocaleString("pt-BR");
    const orderId = sale.offline ? "OFFLINE" : String(sale.orderId).padStart(6, "0");
    const [datePart, timePart] = now.split(", ");
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Cupom #${orderId}</title>
<style>
  * { box-sizing:border-box; margin:0; padding:0; }
  body { font-family:'Courier New',Courier,monospace; font-size:12px; width:302px; margin:0 auto; padding:10px 14px; background:#fff; color:#000; line-height:1.4; }
  .center { text-align:center; }
  .bold { font-weight:bold; }
  .divider { border:none; border-top:1px dashed #000; margin:6px 0; }
  .divider-solid { border:none; border-top:2px solid #000; margin:5px 0; }
  .row { display:flex; justify-content:space-between; margin:2px 0; font-size:11px; }
  .row-total { display:flex; justify-content:space-between; font-size:15px; font-weight:bold; margin:5px 0; }
  .item-name { font-size:11px; font-weight:bold; }
  .item-sub { font-size:11px; color:#333; margin-top:1px; }
  .section-label { font-size:10px; font-weight:bold; letter-spacing:2px; text-transform:uppercase; margin:4px 0 2px; }
  .small { font-size:10px; color:#555; margin-top:10px; line-height:1.6; text-align:center; }
  @media print { @page { margin:0; size:80mm auto; } body { padding:6px 10px; } }
</style></head><body>
<div class="center bold" style="font-size:14px;letter-spacing:1px;text-transform:uppercase;margin-bottom:2px">${sale.tenantName}</div>
${sale.tenantAddress ? `<div class="center" style="font-size:10px;color:#444;margin-bottom:2px">${sale.tenantAddress}</div>` : ""}
<hr class="divider-solid"/>
<div class="center bold" style="font-size:11px;letter-spacing:3px">CUPOM</div>
<div class="center" style="font-size:11px">Nº ${orderId}</div>
<hr class="divider"/>
<div class="row"><span class="bold">Data:</span><span>${datePart}</span></div>
<div class="row"><span class="bold">Hora:</span><span>${(timePart || "").trim().substring(0, 8)}</span></div>
<hr class="divider"/>
<div class="section-label">Cliente</div>
<div style="font-size:11px;margin:1px 0">${sale.customerName || "Consumidor Final"}</div>
${sale.sellerName ? `<div style="font-size:11px;margin:1px 0">Vendedor: ${sale.sellerName}</div>` : ""}
<hr class="divider"/>
<div class="section-label">Itens</div>
${sale.items.map((item) => {
  const price = Number(item.price) || 0;
  return `
<div style="margin:4px 0">
  <div class="item-name">${item.name}</div>
  <div class="row item-sub"><span>${item.quantity} x R$ ${price.toFixed(2)}</span><span class="bold">R$ ${(price * item.quantity).toFixed(2)}</span></div>
</div>`;
}).join("")}
<hr class="divider"/>
<div class="row"><span class="bold">Qtd. de Itens:</span><span>${sale.items.reduce((a, b) => a + b.quantity, 0)}</span></div>
${(sale.discountValue > 0 || sale.surchargeValue > 0) ? `<div class="row"><span>Subtotal:</span><span>R$ ${sale.subtotal.toFixed(2)}</span></div>` : ""}
${sale.discountValue > 0 ? `<div class="row"><span>Desconto:</span><span>- R$ ${sale.discountValue.toFixed(2)}</span></div>` : ""}
${sale.surchargeValue > 0 ? `<div class="row"><span>Acréscimo:</span><span>+ R$ ${sale.surchargeValue.toFixed(2)}</span></div>` : ""}
${sale.feeAmount > 0 ? `<div class="row"><span>Juros máquina:</span><span>+ R$ ${sale.feeAmount.toFixed(2)}</span></div>` : ""}
<hr class="divider-solid"/>
<div class="row-total"><span>TOTAL:</span><span>R$ ${sale.total.toFixed(2)}</span></div>
<hr class="divider-solid"/>
<div class="section-label">Pagamento</div>
${sale.payments.map((p) => {
  const brand = (p.method === "debit" || p.method === "credit") && p.cardBrand !== "other"
    ? ` ${p.cardBrand.charAt(0).toUpperCase() + p.cardBrand.slice(1).toLowerCase()}` : "";
  const inst  = p.method === "credit" && p.installments > 1 ? ` ${p.installments}x` : "";
  const label = `${PM_LABEL[p.method]}${brand}${inst}`;
  return `<div class="row"><span>${label}</span><span class="bold">R$ ${Number(p.amount).toFixed(2)}</span></div>`;
}).join("")}
${sale.change > 0 ? `<hr class="divider"/><div class="row bold"><span>Troco:</span><span>R$ ${sale.change.toFixed(2)}</span></div>` : ""}
${nfceInvoice?.status === "authorized" && nfceInvoice.access_key ? `
<hr class="divider-solid"/>
<div class="center bold" style="font-size:11px;letter-spacing:1px">NFC-e AUTORIZADA</div>
<div class="row"><span class="bold">Número:</span><span>${nfceInvoice.number}</span></div>
<div class="row"><span class="bold">Série:</span><span>${nfceInvoice.series}</span></div>
${nfceInvoice.protocol ? `<div class="row"><span class="bold">Protocolo:</span><span>${nfceInvoice.protocol}</span></div>` : ""}
<div class="center" style="font-size:10px;margin-top:3px">Chave de acesso:</div>
<div class="center" style="font-size:10px;word-break:break-all">${nfceInvoice.access_key.replace(/(\d{4})(?=\d)/g, "$1 ")}</div>` : ""}
<hr class="divider-solid"/>
${buildReceiptFooterHtml(warrantyPolicies)}
<div class="center bold" style="font-size:12px;letter-spacing:1px;margin:6px 0">Obrigado pela preferência!</div>
<div class="center" style="font-size:11px">Volte sempre!</div>
<p class="small">Emitido em ${now}</p>
</body></html>`;
  };

  const buildPDFHtml = (sale: CompletedSale) => {
    const now = new Date().toLocaleString("pt-BR");
    const orderId = sale.offline ? "OFFLINE" : String(sale.orderId).padStart(5, "0");
    const accent = sale.tenantColor || "#2563eb";
    const payRows = sale.payments.map((p) => {
      const brand = (p.method === "debit" || p.method === "credit") && p.cardBrand !== "other" ? ` · ${p.cardBrand.toUpperCase()}` : "";
      const inst  = p.method === "credit" && p.installments > 1 ? ` em ${p.installments}×` : "";
      return `<tr><td>${PM_LABEL[p.method]}${brand}${inst}</td><td class="pay-amount">R$ ${Number(p.amount).toFixed(2)}</td></tr>`;
    }).join("");

    return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Comprovante #${orderId}</title>
<style>
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap');
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Inter', sans-serif; background: #fff; color: #0f172a; padding: 36px; max-width: 720px; margin: 0 auto; font-size: 13px; }
  .doc { border: 1.5px solid #cbd5e1; border-radius: 4px; overflow: hidden; }
  .doc-header { display: flex; align-items: center; justify-content: space-between; gap: 20px; padding: 22px 26px; border-bottom: 2px solid ${accent}; }
  .logo { max-height: 52px; max-width: 150px; object-fit: contain; margin-bottom: 6px; display: block; }
  .store-name { font-size: 19px; font-weight: 900; letter-spacing: 0.2px; }
  .store-meta { font-size: 11px; color: #64748b; margin-top: 3px; line-height: 1.5; }
  .doc-badge { text-align: right; flex-shrink: 0; }
  .doc-badge .kind { font-size: 9px; font-weight: 800; color: #fff; background: ${accent}; text-transform: uppercase; letter-spacing: 2px; padding: 4px 10px; border-radius: 3px; display: inline-block; }
  .doc-badge .num { font-size: 24px; font-weight: 900; margin-top: 8px; }
  .doc-badge .date { font-size: 11px; color: #64748b; margin-top: 2px; }
  .doc-body { padding: 22px 26px; }
  .field-row { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; padding: 12px 0; border-bottom: 1px solid #e2e8f0; }
  .field-row .field-label { font-size: 9px; font-weight: 800; color: #94a3b8; text-transform: uppercase; letter-spacing: 1.5px; margin-bottom: 3px; }
  .field-row .field-value { font-size: 13px; font-weight: 700; }
  .section-title { font-size: 10px; font-weight: 800; color: #94a3b8; text-transform: uppercase; letter-spacing: 2.5px; margin: 20px 0 10px; }
  table.items { width: 100%; border-collapse: collapse; }
  table.items thead th { font-size: 9px; font-weight: 800; text-transform: uppercase; letter-spacing: 1.5px; color: #94a3b8; padding: 0 0 8px; border-bottom: 1.5px solid #cbd5e1; text-align: left; }
  table.items thead th:not(:first-child) { text-align: right; }
  table.items tbody tr:nth-child(even) { background: #f8fafc; }
  table.items tbody td { padding: 9px 6px; font-size: 12.5px; border-bottom: 1px solid #f1f5f9; }
  table.items tbody td:first-child { padding-left: 4px; }
  table.items tbody td:not(:first-child) { text-align: right; color: #475569; }
  table.items tbody td.total-cell { font-weight: 700; color: #0f172a; }
  .item-dims { font-size: 10.5px; color: #94a3b8; margin-top: 1px; }
  table.pay { width: 100%; border-collapse: collapse; margin-top: 4px; }
  table.pay td { padding: 6px 0; font-size: 12.5px; border-bottom: 1px solid #f1f5f9; }
  table.pay .pay-amount { text-align: right; font-weight: 700; }
  .totals { margin-top: 18px; padding-top: 14px; border-top: 2px solid #0f172a; }
  .totals-row { display: flex; justify-content: space-between; font-size: 12.5px; padding: 3px 0; color: #64748b; }
  .totals-row.discount { color: #059669; }
  .totals-row.change { color: #059669; font-weight: 700; }
  .totals-row.main { font-size: 22px; font-weight: 900; color: #0f172a; padding-top: 10px; margin-top: 4px; }
  .doc-footer { text-align: center; font-size: 10px; color: #94a3b8; padding: 14px 26px; background: #f8fafc; border-top: 1px solid #e2e8f0; }
  @media print { @page { size: A4; margin: 18mm 14mm; } body { padding: 0; } }
</style></head><body>
<div class="doc">
  <div class="doc-header">
    <div>
      ${sale.tenantLogo ? `<img src="${sale.tenantLogo}" class="logo" alt="logo"/>` : ""}
      <div class="store-name">${sale.tenantName}</div>
      <div class="store-meta">
        ${sale.tenantDocument ? `CNPJ/CPF: ${sale.tenantDocument}<br/>` : ""}
        ${sale.tenantAddress ? `${sale.tenantAddress}<br/>` : ""}
        ${sale.tenantWhatsapp ? `Tel/WhatsApp: ${sale.tenantWhatsapp}` : ""}
      </div>
    </div>
    <div class="doc-badge">
      <span class="kind">Comprovante de Venda</span>
      <div class="num">#${orderId}</div>
      <div class="date">${now}</div>
    </div>
  </div>
  <div class="doc-body">
    <div class="field-row">
      <div>
        <div class="field-label">Cliente</div>
        <div class="field-value">${sale.customerName || "Consumidor Final"}</div>
      </div>
      <div>
        <div class="field-label">Forma de Pagamento</div>
        <div class="field-value">${sale.payments.map((p) => PM_LABEL[p.method]).join(" + ")}</div>
      </div>
    </div>
    ${sale.sellerName ? `
    <div class="field-row">
      <div>
        <div class="field-label">Vendedor</div>
        <div class="field-value">${sale.sellerName}</div>
      </div>
      <div></div>
    </div>` : ""}

    <div class="section-title">Itens da Venda</div>
    <table class="items">
      <thead><tr><th>Produto</th><th>Qtd</th><th>Unit.</th><th>Total</th></tr></thead>
      <tbody>${sale.items.map((item) => {
        const price = Number(item.price) || 0;
        return `
        <tr>
          <td>${item.name}${item.dimensionsLabel ? `<div class="item-dims">${item.dimensionsLabel}</div>` : ""}</td>
          <td>${item.dimensionsLabel ? "—" : item.quantity}</td>
          <td>R$ ${price.toFixed(2)}</td>
          <td class="total-cell">R$ ${(price * item.quantity).toFixed(2)}</td>
        </tr>`;
      }).join("")}
      </tbody>
    </table>

    <div class="section-title">Detalhamento do Pagamento</div>
    <table class="pay"><tbody>${payRows}</tbody></table>

    <div class="totals">
      ${(sale.discountValue > 0 || sale.surchargeValue > 0) ? `<div class="totals-row"><span>Subtotal</span><span>R$ ${sale.subtotal.toFixed(2)}</span></div>` : ""}
      ${sale.discountValue > 0 ? `<div class="totals-row discount"><span>Desconto</span><span>− R$ ${sale.discountValue.toFixed(2)}</span></div>` : ""}
      ${sale.surchargeValue > 0 ? `<div class="totals-row"><span>Acréscimo</span><span>+ R$ ${sale.surchargeValue.toFixed(2)}</span></div>` : ""}
      ${sale.feeAmount > 0 ? `<div class="totals-row"><span>Juros máquina</span><span>+ R$ ${sale.feeAmount.toFixed(2)}</span></div>` : ""}
      <div class="totals-row main"><span>TOTAL</span><span>R$ ${sale.total.toFixed(2)}</span></div>
      ${sale.change > 0 ? `<div class="totals-row change"><span>Troco devolvido</span><span>R$ ${sale.change.toFixed(2)}</span></div>` : ""}
    </div>
  </div>
  <div class="doc-footer">
    ${buildReceiptFooterHtml(warrantyPolicies)}
    Este documento é um comprovante de venda e não possui valor fiscal.<br/>
    Gerado por BoxSys Store em ${now}
  </div>
</div>
</body></html>`;
  };

  const buildWhatsAppText = (sale: CompletedSale) => {
    const now = new Date().toLocaleString("pt-BR");
    const payLines = sale.payments.map((p) => {
      const brand = (p.method==="debit"||p.method==="credit") && p.cardBrand!=="other" ? `/${p.cardBrand.toUpperCase()}` : "";
      const inst  = p.method==="credit" && p.installments>1 ? ` ${p.installments}x` : "";
      return `${PM_LABEL[p.method]}${brand}${inst}: R$ ${Number(p.amount).toFixed(2)}`;
    }).join(" | ");
    return [
      `*${sale.tenantName}*`,
      `Comprovante ${sale.offline ? "(offline)" : "#" + String(sale.orderId).padStart(5,"0")} — ${now}`,
      ``,
      `*Cliente:* ${sale.customerName || "Consumidor Final"}`,
      sale.sellerName ? `*Vendedor:* ${sale.sellerName}` : null,
      ``,
      `*Itens:*`,
      ...sale.items.map((i) => `• ${i.name} × ${i.quantity}  →  R$ ${((Number(i.price) || 0) * i.quantity).toFixed(2)}`),
      ``,
      sale.discountValue > 0 ? `Desconto: − R$ ${sale.discountValue.toFixed(2)}` : null,
      sale.feeAmount > 0 ? `Juros: + R$ ${sale.feeAmount.toFixed(2)}` : null,
      `*TOTAL: R$ ${sale.total.toFixed(2)}*`,
      `Pagamento: ${payLines}`,
      sale.change > 0 ? `Troco: R$ ${sale.change.toFixed(2)}` : null,
      ``,
      `Obrigado pela preferência! 🙏`,
    ].filter((l) => l !== null).join("\n");
  };

  const buildWarrantyPdfHtml = (sale: CompletedSale) => buildWarrantyDocumentHtml({
    name: tenantName,
    address: tenantAddress,
    document: tenantDocument,
    logo_url: tenantLogo,
    whatsapp: tenantWhatsapp,
    primary_color: tenantColor,
    policies: warrantyPolicies,
  }, {
    id: sale.orderId,
    created_at: new Date().toISOString(),
    customer_name: sale.customerName,
    customer_phone: whatsappPhone,
    payment_method: sale.payments.map((payment) => `${payment.method}-${payment.cardBrand}-${payment.installments}x:${payment.amount}`).join("|"),
    total_amount: sale.total,
    items: sale.items.map((item) => ({ product_name: item.name, quantity: item.quantity, unit_price: item.price })),
  });

  const handleSendWhatsappDocument = async () => {
    if (!completedSale || completedSale.offline || waSending) return;
    const cleaned = whatsappPhone.replace(/\D/g, "");
    const full = cleaned.startsWith("55") ? cleaned : `55${cleaned}`;
    setWaSending(true);
    setWaSendError(null);
    setWaSent(false);
    setWaSentWarranty(false);
    try {
      const sendDocument = async (base64: string, fileName: string, caption: string) => {
        const res = await fetch("/api/whatsapp/send-document", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ number: full, base64, fileName, caption }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error || "Não foi possível enviar pelo WhatsApp.");
      };

      await sendDocument(
        await htmlToPdfBase64(buildPDFHtml(completedSale)),
        `comprovante-${completedSale.orderId}.pdf`,
        `Comprovante da compra #${String(completedSale.orderId).padStart(5, "0")} — ${completedSale.tenantName}`,
      );
      if (sendWarrantyWithReceipt) {
        try {
          await sendDocument(
            await htmlToPdfBase64(buildWarrantyPdfHtml(completedSale)),
            `garantia-pedido-${String(completedSale.orderId).padStart(6, "0")}.pdf`,
            `Certificado de garantia do pedido #${String(completedSale.orderId).padStart(6, "0")} — ${completedSale.tenantName}`,
          );
          setWaSentWarranty(true);
        } catch (error) {
          setWaSendError(`Comprovante enviado, mas a garantia não foi enviada: ${error instanceof Error ? error.message : "erro desconhecido"}`);
          return;
        }
      }
      setWaSent(true);
    } catch (error) {
      setWaSendError(error instanceof Error ? error.message : "Erro de conexão ao enviar pelo WhatsApp.");
    } finally {
      setWaSending(false);
    }
  };

  const printViaIframe = (html: string, delay = 400) => {
    const iframe = document.createElement("iframe");
    Object.assign(iframe.style, { position:"fixed", right:"0", bottom:"0", width:"0", height:"0", border:"none" });
    document.body.appendChild(iframe);
    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc) return;
    doc.open(); doc.write(html); doc.close();
    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => document.body.removeChild(iframe), 1500);
    }, delay);
  };

  // Imprime na impressora térmica nativa (app desktop); cai no diálogo do
  // navegador quando não há app desktop ou nenhuma impressora configurada.
  const printThermalReceipt = async (sale: CompletedSale) => {
    if (window.boxsysDesktop?.printReceipt) {
      const result = await (nfceInvoice ? printReceiptFitted : printReceiptCopies)(buildThermalText(sale, nfceInvoice));
      if (result.ok) return;
      setPrintError(result.error || "Falha ao imprimir na impressora térmica.");
      return;
    }
    printViaIframe(buildThermalHtml(sale));
  };

  const [generatingBooklet, setGeneratingBooklet] = useState(false);

  // Busca a dívida de crediário recém-criada por esta venda (o POST /api/sales
  // não devolve isso, só orderId) e imprime o carnê — um canhoto por parcela —
  // na impressora térmica, mesmo mecanismo do cupom de venda.
  const handleGenerateBooklet = async (sale: CompletedSale) => {
    if (!sale.customerId) {
      setPrintError("Venda sem cliente vinculado — não é possível gerar o carnê.");
      return;
    }
    setGeneratingBooklet(true);
    setPrintError(null);
    try {
      const res = await fetch(`/api/customers/${sale.customerId}/debts`, { headers: { Authorization: `Bearer ${token}` } });
      const debts = await res.json();
      const debt = Array.isArray(debts) ? debts.find((d: { order_id: number | null }) => d.order_id === sale.orderId) : null;
      if (!debt?.installments?.length) {
        setPrintError("Não encontrei as parcelas desta venda para gerar o carnê.");
        return;
      }
      const text = buildInstallmentBookletText(sale.tenantName, sale.customerName, debt.description, debt.installments);
      const result = await printThermalText(text, "Carnê de Pagamento");
      if (!result.ok) setPrintError(result.error || "Falha ao imprimir o carnê.");
    } catch {
      setPrintError("Erro ao gerar o carnê.");
    } finally {
      setGeneratingBooklet(false);
    }
  };

  const handleOpenCashDrawer = async () => {
    if (!window.boxsysDesktop?.openCashDrawer) return;
    const result = await window.boxsysDesktop.openCashDrawer();
    if (!result.ok) setPrintError(result.error || "Falha ao abrir a gaveta.");
  };

  const handleChargeTerminal = async () => {
    if (!canFinish || terminalCharging) return;
    setTerminalCharging(true);
    setSaleError(null);
    try {
      const r = await fetch("/api/terminals/charge", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          amount: terminalPayment ? Number(terminalPayment.amount) || total : total,
          installments: terminalPayment?.installments ?? 1,
          mode: terminalPayment?.method === "debit" ? "debit" : "credit",
          description: "Venda PDV",
        }),
      });
      let tx = await r.json();

      // Mercado Pago Point é assíncrono: a cobrança fica "pending" até o
      // cliente aproximar o cartão no aparelho físico — faz polling curto
      // até sair do estado intermediário.
      if (tx?.status === "pending" && tx.id) {
        for (let attempt = 0; attempt < 30 && tx.status === "pending"; attempt++) {
          await new Promise((res) => setTimeout(res, 2000));
          const pollRes = await fetch(`/api/terminals/transactions/${tx.id}`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (pollRes.ok) tx = await pollRes.json();
        }
      }

      if (tx?.status === "approved") {
        setTerminalResult({ status: "approved", brand: tx.brand, authCode: tx.authCode ?? tx.authorizationCode });
        // Aprovado na maquininha: finaliza a venda automaticamente, sem exigir
        // um segundo clique em "Confirmar Venda" — mesmo comportamento do PDV.tsx.
        await handleFinishSale();
      } else {
        setSaleError(tx?.error ?? `Pagamento ${tx?.status === "denied" ? "negado" : tx?.status} pela maquininha.`);
      }
    } catch {
      setSaleError("Erro de conexão com o terminal.");
    } finally {
      setTerminalCharging(false);
    }
  };

  const handleFinishSale = async () => {
    if (!canFinish || finishing) return;
    if (payments.some((p) => p.method === "crediario") && !selectedCustomerId) {
      setSaleError("Selecione um cliente para vender no crediário");
      return;
    }
    if (payments.some((p) => p.method === "boleto") && !selectedCustomerId) {
      setSaleError("Selecione um cliente para vender no boleto");
      return;
    }
    setFinishing(true);

    const pmString = payments.map((p) => {
      const brand = (p.method === "debit" || p.method === "credit") ? `-${p.cardBrand}` : "";
      const inst  = p.method === "credit" && p.installments > 1 ? `-${p.installments}x` : "";
      return `${p.method}${brand}${inst}:${Number(p.amount).toFixed(2)}`;
    }).join("|");

    const selectedSeller = sellers.find((s) => s.id === selectedSellerId);
    const clientSaleId = crypto.randomUUID();
    const crediarioPayment = payments.find((p) => p.method === "crediario");
    const boletoPayment = payments.find((p) => p.method === "boleto");
    const saleBody = {
      items: cart.map((i) => ({
        id: i.isAvulso ? undefined : i.id,
        quantity: i.quantity,
        price: i.price,
        selectedOptions: i.selectedOptions ?? null,
        dimensionsLabel: i.dimensionsLabel ?? null,
        measuredQuantity: i.measuredQuantity ?? null,
        heldSaleItemId: i.heldSaleItemId ?? undefined,
        isAvulso: i.isAvulso ?? undefined,
        name: i.isAvulso ? i.name : undefined,
        ncm: i.isAvulso ? (i.ncm || undefined) : undefined,
      })),
      services: cartServices.map((s) => ({ id: s.id, name: s.name, price: s.price, quantity: s.quantity ?? 1, dimensionsLabel: s.dimensionsLabel ?? null })),
      customerName,
      customerId: selectedCustomerId ?? undefined,
      customerDocument: !selectedCustomerId && customerDocument ? customerDocument : undefined,
      sellerId: selectedSellerId,
      totalAmount: total,
      paymentMethod: pmString,
      discount: discountValue,
      surcharge: surchargeValue > 0 ? surchargeValue : undefined,
      // Sem isso, o fechamento de caixa contava o valor RECEBIDO em dinheiro (incluindo
      // o que vira troco) como se tivesse ficado na gaveta — o PDV do Dashboard já envia
      // esse campo (PDV.tsx), mas o Standalone nunca enviou, deixando change_amount
      // sempre null nas vendas feitas por aqui e inflando o "esperado em dinheiro" do
      // fechamento por todo troco dado no dia (bug real visto em produção).
      changeAmount: change > 0 ? change : undefined,
      passFeeToCustomer,
      passFeeByMethod,
      crediarioInstallments: crediarioPayment?.crediarioInstallments ?? undefined,
      crediarioFirstDueDate: crediarioPayment?.crediarioFirstDueDate ?? undefined,
      boletoInstallments: boletoPayment?.crediarioInstallments ?? undefined,
      boletoFirstDueDate: boletoPayment?.crediarioFirstDueDate ?? undefined,
      // when the open session itself was created offline, `id` is a placeholder —
      // cashSessionLocalId lets the sync worker swap in the real id once it exists
      cashSessionId: cashSession?.localId ? null : cashSession?.id ?? null,
      cashSessionLocalId: cashSession?.localId ?? undefined,
      heldSaleId: activeHeldSaleId ?? undefined,
      clientSaleId,
      // calendar day of the sale in the device's local timezone — keeps the
      // cash-flow date correct even if an offline sale syncs the next day
      soldAtDate: (() => {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      })(),
    };

    // builds receipt + resets the cart — shared by online and offline paths
    const completeSale = (orderId: number, offline: boolean, rewardApplied?: string) => {
      let pointsEarned: number | undefined;
      if (selectedCustomerId && loyaltyProgram?.is_active && loyaltyProgram.spend_per_point > 0) {
        pointsEarned = Math.floor(total / loyaltyProgram.spend_per_point);
        if (pointsEarned <= 0) pointsEarned = undefined;
      }
      const sale: CompletedSale = {
        orderId,
        customerId: selectedCustomerId,
        customerName,
        sellerName: selectedSeller?.name || "",
        payments: payments.map((p) => ({ ...p })),
        items: [
          ...cart.map((i) => ({ name: i.name, quantity: i.quantity, price: i.price, image_url: i.image_url, dimensionsLabel: i.dimensionsLabel })),
          ...cartServices.map((s) => ({ name: s.name, quantity: s.quantity ?? 1, price: s.price, dimensionsLabel: s.dimensionsLabel })),
        ],
        subtotal, discountValue, surchargeValue, feeAmount: passedFeeAmount, total,
        change: change > 0 ? change : 0,
        tenantName, tenantAddress, tenantDocument, tenantLogo, tenantColor, tenantWhatsapp,
        cardFees, pointsEarned, rewardApplied,
        offline,
      };
      setCompletedSale(sale);
      // Imprime o cupom não fiscal automaticamente ao concluir a venda, só quando
      // rodando no app desktop (Electron) com impressora configurada — em
      // navegador comum o toggle não tem efeito, nunca abre diálogo sozinho.
      // Marca o orderId como já impresso ANTES de chamar printThermalReceipt pra
      // coordenar com o outro gatilho (NFC-e autorizada, acima) — se a NFC-e for
      // autorizada logo em seguida pra essa mesma venda, aquele efeito vê o ref já
      // setado e não reimprime o cupom.
      if (autoPrintReceipt && window.boxsysDesktop?.printReceipt) {
        autoprintedSaleIdRef.current = orderId;
        printThermalReceipt(sale);
      }
      setNfceInvoice(null);
      setCart([]); setCartServices([]); setCustomerName(""); setSelectedCustomerId(null); setCustomerPoints(0); setAppliedReward(null);
      setDiscount(""); setSurcharge(""); setSelectedSellerId(null);
      setPayments([newPayment()]);
      setShowCartMobile(false);
      setShowCheckoutModal(false);
      setPdvStep("cart");
      setShowReceipt(true);
      setWhatsappPhone(""); setShowPhoneInput(false);
      setWaSending(false); setWaSendError(null); setWaSent(false); setWaSentWarranty(false); setSendWarrantyWithReceipt(false);
      if (activeHeldSaleId) {
        setActiveHeldSaleId(null);
        if (token) getOpenHeldSalesCount(token).then(setOpenHeldSalesCount).catch(() => {});
      }
    };

    // saves the sale locally and decrements cached stock — used when offline
    const finishOffline = async () => {
      const pending: PendingSale = {
        localId: clientSaleId,
        body: saleBody,
        createdAt: new Date().toISOString(),
        total,
        customerName,
      };
      await queueSale(pending);
      refreshPendingCount();
      // local stock decrement so the next sale sees the updated quantity
      setProducts((prev) => {
        const updated = prev.map((p) => {
          const inCart = cart.filter((i) => i.id === p.id).reduce((sum, i) => sum + i.quantity, 0);
          return inCart > 0 ? { ...p, stock_quantity: p.stock_quantity - inCart } : p;
        });
        cacheSet("products", updated);
        return updated;
      });
      completeSale(0, true);
    };

    try {
      // also queue offline while the current cash session was opened offline
      // and hasn't synced yet — the online path has no way to send a session
      // id the server doesn't know about
      if (!navigator.onLine || cashSession?.localId) {
        await finishOffline();
        return;
      }

      const res = await fetch("/api/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(saleBody),
      });
      if (res.ok) {
        const data = await res.json();

        // register redemption if reward was applied (await so stock/points are updated before receipt)
        let rewardApplied: string | undefined;
        if (selectedCustomerId && appliedReward) {
          try {
            await fetch(`/api/loyalty/customers/${selectedCustomerId}/redeem`, {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
              body: JSON.stringify({ reward_id: appliedReward.id, order_id: data.orderId }),
            });
            rewardApplied = appliedReward.name;
          } catch (e) { console.error(e); }
        }

        completeSale(data.orderId, false, rewardApplied);
        fetch("/api/products", { headers: { Authorization: `Bearer ${token}` } })
          .then((r) => r.json())
          .then((d) => {
            if (Array.isArray(d)) { setProducts(d); cacheSet("products", d); }
          })
          .catch(() => {});
      }
    } catch {
      // network failed mid-request — queue offline (idempotent clientSaleId prevents duplicates)
      await finishOffline();
    }
    finally { setFinishing(false); }
  };

  const filteredProducts = useMemo(() => products.filter((p) => {
    if (!sellWithoutStockControl && !productHasStock(p)) return false;
    if (searchTerm) {
      const q = searchTerm.toLowerCase();
      // Placeholder promete "nome, código ou código de barras" — sku/barcode
      // não entravam na busca, só o nome, então digitar o EAN manualmente
      // aqui nunca encontrava nada.
      return p.name.toLowerCase().includes(q)
        || (p.sku ?? "").toLowerCase().includes(q)
        || (p.barcode ?? "").toLowerCase().includes(q);
    }
    if (selectedCategory && p.category_id !== selectedCategory) return false;
    return true;
  }), [products, searchTerm, selectedCategory, sellWithoutStockControl]);

  // Renderiza o catálogo em lotes: com milhares de produtos, desenhar todos os cards (e
  // fotos) de uma vez travava o PDV. "Mostrar mais" libera o próximo lote.
  const PRODUCT_PAGE = 60;
  const [visibleCount, setVisibleCount] = useState(PRODUCT_PAGE);
  useEffect(() => { setVisibleCount(PRODUCT_PAGE); }, [searchTerm, selectedCategory, viewMode]);
  // Quantidade de cada produto no carrinho, calculada uma vez (antes era um cart.filter por card).
  const cartQtyById = useMemo(() => {
    const m = new Map<number, number>();
    for (const i of cart) m.set(i.id, (m.get(i.id) ?? 0) + i.quantity);
    return m;
  }, [cart]);

  if (!token) return <PDVLogin onLogin={handleLogin} />;

  if (!cashSessionLoading && requireCashSession && !cashSession) {
    return (
      <OpenCashSessionScreen
        operatorName={operatorName}
        onOpen={async (amount, note) => {
          if (!isOnline) {
            const localId = crypto.randomUUID();
            const openedAt = new Date().toISOString();
            const session: CashSessionInfo = {
              id: 0,
              localId,
              opened_at: openedAt,
              opening_amount: amount,
              opened_by_name: operatorName || "Operador",
            };
            await queueCashOp({ localId, type: "cash_open", createdAt: openedAt, openingAmount: amount, openingNote: note });
            setCashSession(session);
            cacheSet("cashSession", session);
            refreshPendingCount();
            return;
          }
          const session = await apiOpenCashSession(token, amount, note);
          setCashSession(session);
          cacheSet("cashSession", session);
        }}
      />
    );
  }

  return (
    <div className="h-screen flex flex-col overflow-hidden font-sans bg-slate-100 [&_button]:cursor-pointer [&_button:disabled]:cursor-not-allowed">

      {/* ── Top Bar ──────────────────────────────────────────────────────────── */}
      <header className="h-14 flex items-center justify-between gap-2 border-b border-[#1e3550] bg-[#0b1728] px-2.5 shadow-sm sm:px-4">

        {/* Logo + nome */}
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          {pdvStep === "payment" && showCheckoutModal && (
            <Button variant="outline" size="lg" onClick={() => setPdvStep("cart")} disabled={finishing}
              iconLeft={<ChevronLeft size={13} />} className="shrink-0 mr-1 border-white/10 bg-white/5 text-slate-300 hover:border-white/20 hover:bg-white/10 hover:text-white">
              <span className="hidden sm:inline">Voltar</span>
            </Button>
          )}
          {tenantName && tenantName !== "PDV" && (
            <div className="hidden min-w-0 items-center gap-2 sm:flex">
              {tenantLogo ? (
                <img src={tenantLogo} alt={tenantName} className="h-7 w-7 shrink-0 rounded-lg object-contain" />
              ) : (
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#297ed1] text-[11px] font-semibold text-white">{tenantName.charAt(0).toUpperCase()}</div>
              )}
              <div className="min-w-0">
                <p className="max-w-[130px] truncate text-[12px] font-semibold leading-none text-white">{tenantName}</p>
                <span className={cn("mt-1 flex items-center gap-1 text-[10px] font-semibold", isOnline ? "text-emerald-600" : "text-amber-600")}><i className={cn("h-1.5 w-1.5 rounded-full", isOnline ? "bg-emerald-500" : "bg-amber-500")} />{isOnline ? "Terminal online" : "Modo offline"}</span>
              </div>
            </div>
          )}

        </div>

        {/* Scanner status — centro (oculto só em telas muito estreitas ou durante o pagamento) */}
        {!(pdvStep === "payment" && showCheckoutModal) && (
          <div className="hidden md:flex flex-1 justify-center px-4">
            <div className={cn(
              "flex items-center gap-2 px-3.5 h-7 rounded-full border text-[11px] font-semibold transition-all duration-300",
              scanFeedback === "ok"
                ? "bg-emerald-50 border-emerald-300 text-emerald-600"
                : scanFeedback === "err"
                ? "bg-red-50 border-red-300 text-red-500"
                : "bg-blue-50 border-blue-200 text-blue-600"
            )}>
              <Scan size={12} />
              <span className={!scanFeedback ? "hidden 2xl:inline" : ""}>
                {scanFeedback === "ok" ? "Adicionado!" : scanFeedback === "err" ? "Não encontrado" : "Scanner Pronto"}
              </span>
            </div>
          </div>
        )}
        {/* Input do scanner permanece montado sempre (fora do bloco visual) para não perder o listener no mobile */}
        <input ref={scanInputRef} value={scanCode}
          onChange={(e) => setScanCode(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { handleScan(scanCode); e.preventDefault(); } }}
          className="absolute opacity-0 w-0 h-0 pointer-events-none" readOnly={false} />

        {/* Ações direita */}
        {pdvStep === "payment" && showCheckoutModal ? (
          <div className="flex items-center gap-3 shrink-0">
            <div className="text-right">
              <p className="text-[12px] font-medium text-slate-300">{cartQty} {cartQty === 1 ? "item" : "itens"}</p>
              <p className="text-[22px] font-mono font-bold text-white leading-none">R$ {total.toFixed(2)}</p>
            </div>
          </div>
        ) : (
        <div className="flex items-center gap-1 sm:gap-1.5 min-w-0 overflow-x-auto pdv-scroll-light shrink pr-2 pt-2 -mt-2">
          {/* Offline status / pending sales */}
          {!isOnline && (
            <span className="flex items-center gap-1.5 px-2 sm:px-3 h-8 rounded-full text-[11px] font-semibold text-amber-700 border border-amber-300 bg-amber-50">
              <WifiOff size={11} /> <span className="hidden sm:inline">Offline</span>
            </span>
          )}
          {pendingCount > 0 && (
            <Button variant="outline" size="lg"
              onClick={async () => { setPendingSalesList(await getPendingSales()); setShowPendingModal(true); }}
              title="Ver vendas aguardando sincronização" aria-label="Ver vendas aguardando sincronização"
              iconLeft={<RefreshCw size={11} className={syncing ? "animate-spin" : ""} />}
              className={cn("px-2 sm:px-3",
                isOnline
                  ? "text-blue-600 border-blue-200 bg-blue-50 hover:bg-blue-100 hover:text-blue-700"
                  : "text-amber-700 border-amber-300 bg-amber-50 hover:bg-amber-100 hover:text-amber-800"
              )}
            >
              <span className="hidden sm:inline">{syncing ? "Sincronizando..." : `${pendingCount} pendente${pendingCount > 1 ? "s" : ""}`}</span>
            </Button>
          )}
          {requireCashSession && cashSession && (
            (() => {
              const opened = new Date(cashSession.opened_at);
              // caixa aberto em dia anterior: avisa para fechar e abrir um novo (senão as vendas de vários dias caem na mesma sessão)
              const old = opened.toDateString() !== new Date().toDateString();
              const since = opened.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
              return (
                <Button variant="outline" size="lg" onClick={() => setShowCloseCashModal(true)}
                  title={old ? `Este caixa está aberto desde ${since}. Feche e abra um novo para hoje.` : "Fechar Caixa"}
                  aria-label="Fechar Caixa" iconLeft={<Wallet size={14} />}
                  className={cn("h-9 shrink-0 px-2.5", old
                    ? "border-amber-400/50 bg-amber-500/15 text-amber-300 hover:border-amber-400 hover:bg-amber-500/25 hover:text-amber-200"
                    : "border-emerald-500/20 bg-emerald-500/10 text-emerald-400 hover:border-emerald-500/40 hover:bg-emerald-500/20 hover:text-emerald-300")}>
                  <span className={old ? "block" : "hidden xl:block"}>{old ? `Aberto desde ${since} — fechar` : "Fechar caixa"}</span>
                </Button>
              );
            })()
          )}
          <Button variant="outline" size="lg" onClick={() => setShowCrediarioModal(true)} title="Crediário (F6)" aria-label="Crediário (F6)"
            iconLeft={<Wallet size={14} className="text-amber-400" />} className="h-9 shrink-0 px-2.5 border-white/10 bg-white/5 text-slate-200 hover:border-white/20 hover:bg-white/10 hover:text-white">
            <span className="hidden xl:block">Crediário</span>
          </Button>
          <Button variant="outline" size="lg" onClick={() => setShowCustomerLookup(true)} title="Consultar Cliente (F7)" aria-label="Consultar Cliente (F7)"
            iconLeft={<User size={14} className="text-blue-400" />} className="h-9 shrink-0 px-2.5 border-white/10 bg-white/5 text-slate-200 hover:border-white/20 hover:bg-white/10 hover:text-white">
            <span className="hidden xl:block">Cliente</span>
          </Button>
          <Button variant="outline" size="lg" onClick={() => setShowConsignmentLookup(true)} title="Consultar Consignado (F8)" aria-label="Consultar Consignado (F8)"
            iconLeft={<ShoppingBag size={14} className="text-violet-400" />} className="h-9 shrink-0 px-2.5 border-white/10 bg-white/5 text-slate-200 hover:border-white/20 hover:bg-white/10 hover:text-white">
            <span className="hidden xl:block">Consignado</span>
          </Button>
          <Button variant="outline" size="lg" onClick={() => setShowHeldSalesDrawer(true)} title="Vendas Abertas" aria-label="Vendas Abertas"
            iconLeft={<Clock size={14} className="text-orange-400" />} className="relative h-9 shrink-0 px-2.5 border-white/10 bg-white/5 text-slate-200 hover:border-white/20 hover:bg-white/10 hover:text-white">
            <span className="hidden xl:block">Abertas</span>
            {openHeldSalesCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 min-w-[16px] h-[16px] px-1 rounded-full bg-amber-500 text-white text-[10px] font-semibold flex items-center justify-center leading-none">
                {openHeldSalesCount > 99 ? "99+" : openHeldSalesCount}
              </span>
            )}
          </Button>
          <Button variant="outline" size="lg" onClick={() => setShowSaleHistoryDrawer(true)} title="Histórico de Vendas — buscar e reimprimir cupom" aria-label="Histórico de Vendas"
            iconLeft={<Printer size={14} className="text-sky-400" />} className="h-9 shrink-0 px-2.5 border-white/10 bg-white/5 text-slate-200 hover:border-white/20 hover:bg-white/10 hover:text-white">
            <span className="hidden xl:block">Reimprimir</span>
          </Button>
          <Button variant="outline" size="lg" onClick={() => openSystemWindow("orcamentos")} disabled={!isOnline}
            title={isOnline ? "Orçamentos — abre em outra janela" : "Orçamentos precisa de internet"} aria-label="Orçamentos"
            iconLeft={<FileText size={14} className="text-emerald-400" />} className="h-9 shrink-0 px-2.5 border-white/10 bg-white/5 text-slate-200 hover:border-white/20 hover:bg-white/10 hover:text-white">
            <span className="hidden xl:block">Orçamentos</span>
          </Button>
          <Button variant="outline" size="lg" onClick={() => openSystemWindow("os")} disabled={!isOnline}
            title={isOnline ? "Ordens de Serviço — abre em outra janela" : "Ordens de Serviço precisa de internet"} aria-label="Ordens de Serviço"
            iconLeft={<Wrench size={14} className="text-rose-400" />} className="h-9 shrink-0 px-2.5 border-white/10 bg-white/5 text-slate-200 hover:border-white/20 hover:bg-white/10 hover:text-white">
            <span className="hidden xl:block">O.S.</span>
          </Button>
          {/* Fullscreen toggle */}
          <Button variant="outline" size="lg" onClick={toggleFullscreen} title={isFullscreen ? "Sair de tela cheia" : "Tela cheia"} aria-label={isFullscreen ? "Sair de tela cheia" : "Tela cheia"}
            iconLeft={isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            className="hidden xl:inline-flex h-9 shrink-0 px-2.5 border-white/10 bg-white/5 text-slate-200 hover:border-white/20 hover:bg-white/10 hover:text-white">
            {isFullscreen ? "Sair" : "Tela Cheia"}
          </Button>

          {/* Instalar PWA */}
          {!pwaInstalled && (installPrompt || isSafari || isIos) && (
            <Button variant="outline" size="lg" onClick={handleInstallPwa} title="Instalar App" aria-label="Instalar App"
              iconLeft={<Download size={11} />} className="shrink-0 px-2 sm:px-2.5 border-blue-500/20 bg-blue-500/10 text-blue-400 hover:border-blue-500/40 hover:bg-blue-500/20 hover:text-blue-300">
              <span className="hidden 2xl:inline">Instalar App</span>
            </Button>
          )}
          {pwaInstalled && (
            <span className="hidden 2xl:flex items-center gap-1.5 px-3 h-8 rounded-lg text-[11px] font-semibold text-white bg-gradient-to-r from-blue-600 to-blue-700 shadow-sm shadow-blue-200">
              <CheckCircle2 size={11} /> Instalado
            </span>
          )}
          {/* Usuário logado */}
          <div className="relative shrink-0">
            <Button ref={userMenuButtonRef} variant="outline" size="lg" onClick={() => setShowUserMenu((v) => !v)} title={operatorName || "Usuário"} aria-label={operatorName || "Usuário"}
              iconLeft={<Settings size={11} />}
              className={cn("px-2 sm:px-3", showUserMenu ? "border-blue-500/20 bg-blue-500/10 text-blue-400 hover:border-blue-500/40 hover:bg-blue-500/20 hover:text-blue-300" : "border-white/10 bg-white/5 text-slate-300 hover:border-white/20 hover:bg-white/10 hover:text-white")}>
              <span className="hidden lg:inline max-w-[100px] truncate">{operatorName || "Usuário"}</span>
            </Button>
            {showUserMenu && userMenuPos && createPortal(
              <AnimatePresence>
                <div className="fixed inset-0 z-[190]" onClick={() => setShowUserMenu(false)} />
                <motion.div
                  initial={{ opacity: 0, y: -6, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.97 }}
                  transition={{ duration: 0.12 }}
                  style={{ position: "fixed", top: userMenuPos.top, right: userMenuPos.right }}
                  className="z-[191] w-56 bg-white border border-slate-200 rounded-lg shadow-sm overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-100">
                    <p className="text-[10px] font-semibold text-slate-400">Usuário logado</p>
                    <p className="text-[13px] font-semibold text-slate-800 truncate mt-0.5">{operatorName || "Operador"}</p>
                  </div>
                  <Button variant="ghost" size="lg" fullWidth className="h-11 justify-start px-4 text-red-500 hover:bg-red-50 hover:text-red-600"
                    onClick={() => { setShowUserMenu(false); handleLogout(); }} iconLeft={<LogOut size={14} />}>Sair</Button>
                </motion.div>
              </AnimatePresence>,
              document.body
            )}
          </div>
        </div>
        )}
      </header>

      {/* ── PWA Install Modal ─────────────────────────────────────────────────── */}
      <AnimatePresence>
        {showInstallModal && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              onClick={() => setShowInstallModal(false)}
              className="fixed inset-0 bg-slate-950/80 backdrop-blur-md z-[600]" />
            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 24 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 24 }}
              transition={{ type: "spring", damping: 26, stiffness: 300 }}
              className="fixed z-[601] left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-full max-w-md bg-white rounded-lg shadow-sm overflow-hidden">

              {/* Header */}
              <div className="relative bg-gradient-to-br from-slate-900 to-slate-800 px-7 pt-7 pb-8 overflow-hidden">
                <div className="absolute -top-6 -right-6 w-32 h-32 bg-blue-500/10 rounded-full" />
                <div className="absolute -bottom-8 -left-4 w-40 h-40 bg-blue-500/5 rounded-full" />
                <button onClick={() => setShowInstallModal(false)}
                  className="absolute top-4 right-4 w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-all">
                  <X size={14} className="text-white/60" />
                </button>
                <div className="relative flex items-center gap-4">
                  <div className="flex h-16 w-16 items-center justify-center rounded-lg border border-white/15 bg-white/10 shadow-sm">
                    <img src="/system/favicon.png" alt="Store BoxSys" className="h-12 w-12 object-contain" />
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold text-blue-400 mb-0.5">Terminal de Vendas</p>
                    <h2 className="text-[22px] font-semibold leading-none"><span className="text-[#f7920c]">Store</span><span className="text-[#5ba9ee]"> BoxSys</span> <span className="text-white">PDV</span></h2>
                    <p className="text-[11px] text-slate-400 font-medium mt-1">Instale na área de trabalho para acesso rápido</p>
                  </div>
                </div>
                {/* Vantagens */}
                <div className="relative mt-5 grid grid-cols-3 gap-2">
                  {[
                    { icon: "⚡", label: "Acesso rápido", sub: "1 clique na Dock" },
                    { icon: "📶", label: "Cache inteligente", sub: "Abre mesmo com net lenta" },
                    { icon: "🖥️", label: "Tela cheia", sub: "Sem barra do browser" },
                  ].map((v) => (
                    <div key={v.label} className="bg-white/5 border border-white/10 rounded-lg p-2.5 text-center">
                      <p className="text-lg mb-0.5">{v.icon}</p>
                      <p className="text-[11px] font-semibold text-white leading-tight">{v.label}</p>
                      <p className="text-[10px] text-slate-500 font-medium mt-0.5">{v.sub}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Body */}
              <div className="p-6">
                {(isSafari || isIos) ? (
                  /* Safari / iOS — instrução manual */
                  <div className="space-y-3">
                    <p className="text-[12px] font-semibold text-slate-500 mb-4">
                      {isIos ? "Como instalar no iPhone / iPad" : "Como instalar no Mac (Safari)"}
                    </p>
                    {(isIos
                      ? [
                          { n: 1, icon: "↑", text: "Toque no botão Compartilhar", sub: "Ícone □↑ na barra inferior do Safari" },
                          { n: 2, icon: "+", text: "\"Adicionar à Tela de Início\"", sub: "Role para baixo na lista de opções" },
                          { n: 3, icon: "✓", text: "Toque em \"Adicionar\"", sub: "O PDV aparece na tela de início" },
                        ]
                      : [
                          { n: 1, icon: "☰", text: "Menu \"Arquivo\" no Safari", sub: "Ou ícone de compartilhar na barra de endereço" },
                          { n: 2, icon: "+", text: "\"Adicionar à Dock…\"", sub: "Requer Safari 17+ / macOS Sonoma ou superior" },
                          { n: 3, icon: "✓", text: "Confirme clicando em \"Adicionar\"", sub: "O PDV abrirá como app independente na Dock" },
                        ]
                    ).map((s) => (
                      <div key={s.n} className="flex items-start gap-3 p-3 bg-slate-50 rounded-lg border border-slate-100">
                        <span className="w-7 h-7 rounded-lg bg-blue-600 text-white text-[11px] font-semibold flex items-center justify-center shrink-0">{s.n}</span>
                        <div>
                          <p className="text-[13px] font-semibold text-slate-800">{s.text}</p>
                          <p className="text-[11px] text-slate-400 font-medium mt-0.5">{s.sub}</p>
                        </div>
                      </div>
                    ))}
                    <button onClick={() => setShowInstallModal(false)}
                      className="w-full mt-2 h-12 bg-slate-900 text-white rounded-lg text-[12px] font-semibold hover:bg-slate-800 transition-all">
                      Entendido
                    </button>
                  </div>
                ) : (
                  /* Chrome / Edge — 1 clique */
                  <div className="space-y-3">
                    <p className="text-[12px] text-slate-500 font-medium text-center">
                      Clique em <strong className="text-slate-800">Instalar Agora</strong> para adicionar o PDV à área de trabalho.
                      Ele abrirá como um aplicativo independente, sem barra do navegador.
                    </p>
                    <div className="flex gap-3 mt-4">
                      <button onClick={() => setShowInstallModal(false)}
                        className="flex-1 h-12 border border-slate-200 rounded-lg text-[12px] font-semibold text-slate-500 hover:bg-slate-50 transition-all">
                        Agora não
                      </button>
                      <button onClick={confirmInstall}
                        className="flex-1 h-12 bg-gradient-to-r from-blue-600 to-blue-700 text-white rounded-lg text-[12px] font-semibold hover:from-blue-500 hover:to-blue-600 transition-all shadow-sm flex items-center justify-center gap-2">
                        <Download size={15} /> Instalar Agora
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* ── Body ─────────────────────────────────────────────────────────────── */}
      {pdvStep === "cart" && (
      <div className="flex-1 flex overflow-hidden">

        {/* ── Produtos ─────────────────────────────────────────────────────── */}
        <div className="flex-1 flex flex-col gap-2.5 overflow-hidden p-3 sm:p-4 bg-[#eef2f6]">

          {/* Barra de busca */}
          <div className="flex gap-2 items-center">
            <Input id="pdv-product-search" size="lg" type="text" placeholder="Buscar produto por nome, código ou código de barras..."
              aria-label="Buscar no PDV" iconLeft={<Search size={14} />}
              value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)}
              wrapperClassName="flex-1" />
            <Button variant="primary" size="lg" onClick={() => scanInputRef.current?.focus()} title="Ativar leitura por código de barras" aria-label="Ativar leitura por código de barras"
              iconLeft={<Barcode size={15} />} className="hidden sm:inline-flex h-10 w-10 shrink-0 px-0" />
            {/* Item avulso — venda rápida sem cadastro no catálogo */}
            <Button variant="outline" size="lg" onClick={() => setShowAvulsoModal(true)} title="Item Avulso" aria-label="Item Avulso"
              iconLeft={<PlusCircle size={14} />} className="shrink-0 h-10 border-emerald-200 text-emerald-600 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700">
              <span className="hidden sm:inline">Avulso</span>
            </Button>
            <Button variant="primary" size="lg" onClick={() => setShowCartMobile(true)} aria-label="Abrir carrinho"
              iconLeft={<ShoppingCart size={14} />} className="xl:hidden relative h-10 px-3 sm:px-4">
              {cartQty > 0 && (
                <span className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-white text-blue-600 border border-blue-200 rounded-full text-[10px] font-semibold flex items-center justify-center">{cartQty}</span>
              )}
            </Button>
          </div>

          {/* Categorias + aba Serviços */}
          <div className="flex min-w-0 items-center gap-1.5 shrink-0 rounded-lg border border-slate-200/80 bg-slate-50/80 p-1 shadow-sm">
            <button
              type="button"
              onClick={() => scrollCategories(-1)}
              title="Rolar categorias para a esquerda"
              aria-label="Ver categorias anteriores"
              className="shrink-0 h-7 w-7 rounded-lg bg-white border border-slate-200 text-slate-400 shadow-sm hover:bg-blue-50 hover:text-blue-600 hover:border-blue-300 flex items-center justify-center transition-all active:scale-95">
              <ChevronLeft size={13} />
            </button>
            <div ref={categoryScrollRef} className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto py-0.5 scrollbar-none scroll-smooth">
            {/* Serviços FIRST */}
            {services.length > 0 && (
              <button
                onClick={() => { setShowServicesTab(true); setSelectedCategory(null); }}
                className={cn(
                  "shrink-0 h-7 px-3 rounded-lg text-[11px] font-semibold transition-all border flex items-center gap-1.5",
                  showServicesTab
                    ? "text-white border-blue-500 shadow"
                    : "bg-white text-slate-500 border-slate-200 hover:border-blue-300 hover:text-blue-600"
                )}
                style={showServicesTab ? { background: "linear-gradient(135deg,#3b82f6,#1d4ed8)" } : {}}>
                <Wrench size={9} /> Serviços
                {cartServices.length > 0 && (
                  <span className={cn(
                    "ml-0.5 w-4 h-4 rounded-full text-[10px] font-semibold flex items-center justify-center",
                    showServicesTab ? "bg-white/20 text-white" : "bg-blue-100 text-blue-700"
                  )}>{cartServices.length}</span>
                )}
              </button>
            )}
              {categories.length > 0 && [{ id: null as number | null, name: "Todos" }, ...categories.map(c => ({ id: c.id as number | null, name: c.name, icon: c.icon, color: c.color }))].map((cat) => (
              <button key={cat.id ?? "all"}
                onClick={() => { setShowServicesTab(false); setSelectedCategory(cat.id); }}
                className={cn(
                  "shrink-0 h-7 px-3 rounded-lg text-[11px] font-semibold transition-all border flex items-center gap-1",
                  !showServicesTab && selectedCategory === cat.id
                    ? "text-white border-blue-500 shadow"
                    : "bg-white text-slate-500 border-slate-200 hover:border-blue-300 hover:text-blue-600"
                )}
                  style={!showServicesTab && selectedCategory === cat.id ? { background: cat.color || "linear-gradient(135deg,#3b82f6,#1d4ed8)" } : {}}>
                  {cat.id !== null && <CategoryGlyph icon={cat.icon} size={10} />} {cat.name}
              </button>
            ))}
            </div>
            <button
              type="button"
              onClick={() => scrollCategories(1)}
              title="Rolar categorias para a direita"
              aria-label="Ver próximas categorias"
              className="shrink-0 h-7 w-7 rounded-lg bg-white border border-slate-200 text-slate-400 shadow-sm hover:bg-blue-50 hover:text-blue-600 hover:border-blue-300 flex items-center justify-center transition-all active:scale-95">
              <ChevronRight size={13} />
            </button>
            {!showServicesTab && (
              <div className="ml-0.5 shrink-0 flex items-center gap-0.5 bg-white border border-slate-200 rounded-lg p-0.5 shadow-sm">
                <button
                  onClick={() => setViewMode("grid")}
                  title="Visualização em cards"
                  className={cn("h-6 w-6 rounded-md flex items-center justify-center transition-all",
                    viewMode === "grid" ? "bg-blue-600 text-white" : "text-slate-400 hover:text-blue-600")}>
                  <LayoutGrid size={12} />
                </button>
                <button
                  onClick={() => setViewMode("list")}
                  title="Visualização em lista"
                  className={cn("h-6 w-6 rounded-md flex items-center justify-center transition-all",
                    viewMode === "list" ? "bg-blue-600 text-white" : "text-slate-400 hover:text-blue-600")}>
                  <List size={12} />
                </button>
              </div>
            )}
          </div>

          {/* Grid de serviços */}
          {showServicesTab && (
            <div className="flex-1 overflow-y-auto pr-1 pt-1.5 pb-2 pdv-scroll-light">
              {services.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center gap-3">
                  <Wrench size={44} className="text-slate-300" strokeWidth={1} />
                  <p className="text-[11px] font-semibold text-slate-400">Nenhum serviço cadastrado</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5 gap-2 sm:gap-2.5">
                  {services.map((svc) => {
                    const inCart = cartServices.some((s) => s.id === svc.id);
                    const catMeta = svc.category_ref ?? UNCATEGORIZED_SERVICE_CATEGORY;
                    const catColor = catMeta.color || "#64748b";
                    const unitAbbr = SERVICE_UNITS.find((u) => u.value === svc.unit)?.abbr ?? svc.unit ?? "un";
                    const CatIcon = getCategoryIcon(catMeta.icon);
                    const cartEntry = cartServices.find((s) => s.id === svc.id);
                    return (
                      <motion.button layout key={svc.id}
                        onClick={() => {
                          if (svc.sale_unit && svc.sale_unit !== "unidade") {
                            setMeasureService(svc);
                            setMeasureServiceHeight("");
                            setMeasureServiceWidth("");
                            return;
                          }
                          if (cartEntry) setCartServices((prev) => prev.filter((s) => s.id !== svc.id));
                          else setCartServices((prev) => [...prev, { ...svc, price: Number(svc.price), quantity: 1 }]);
                        }}
                        whileTap={{ scale: 0.97 }}
                        className={cn(
                          "bg-white rounded-lg border flex flex-col items-start group relative text-left overflow-hidden transition-all duration-200 p-0",
                          cartEntry
                            ? "border-blue-400 shadow-sm shadow-blue-100"
                            : "border-slate-200 hover:border-blue-300 hover:shadow-sm hover:shadow-blue-50"
                        )}>
                        {/* Área ícone */}
                        <div className="w-full aspect-[4/3] flex items-center justify-center relative" style={{ background: `${catColor}1a`, color: catColor }}>
                          <CatIcon size={36} strokeWidth={1.5} />
                          {/* badge unidade */}
                          <div className="absolute top-2 right-2 px-1.5 py-0.5 rounded-md text-[10px] font-mono font-semibold bg-white/90 border border-slate-200 text-slate-500 shadow-sm">
                            {unitAbbr}
                          </div>
                          {/* badge qty no carrinho */}
                          {cartEntry && (
                            <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }}
                              className="absolute top-2 left-2 w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-semibold text-white shadow"
                              style={{ background: "linear-gradient(135deg,#3b82f6,#1d4ed8)" }}>
                              {cartEntry.quantity ?? 1}
                            </motion.div>
                          )}
                          {/* overlay */}
                          <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all duration-200 bg-blue-500/10">
                            <div className="w-9 h-9 rounded-full flex items-center justify-center text-white scale-75 group-hover:scale-100 transition-transform shadow-sm"
                              style={{ background: cartEntry ? "linear-gradient(135deg,#ef4444,#dc2626)" : "linear-gradient(135deg,#3b82f6,#1d4ed8)" }}>
                              {cartEntry ? <X size={16} strokeWidth={2.5} /> : <Plus size={16} strokeWidth={2.5} />}
                            </div>
                          </div>
                        </div>
                        {/* Info */}
                        <div className="w-full px-2.5 pt-2 pb-2.5">
                          <p className="text-[11px] font-semibold text-slate-800 leading-tight line-clamp-2">{svc.name}</p>
                          {svc.description && <p className="text-[10px] text-slate-400 mt-0.5 line-clamp-1">{svc.description}</p>}
                          <p className="text-[12px] font-mono font-semibold text-blue-700 mt-1">
                            R$ {(svc.sale_unit && svc.sale_unit !== "unidade" ? Number(svc.price_per_measure ?? 0) : Number(svc.price)).toFixed(2)}{" "}
                            <span className="text-[10px] text-slate-400 font-semibold flex items-center gap-0.5 inline-flex">
                              {svc.sale_unit && svc.sale_unit !== "unidade" && <Ruler size={7} />}
                              /{svc.sale_unit === "m2" ? "m²" : svc.sale_unit === "linear" ? "m" : unitAbbr}
                            </span>
                          </p>
                        </div>
                      </motion.button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Grid de produtos */}
          {!showServicesTab && (<div className="flex-1 overflow-y-auto pr-1 pt-1.5 pb-2 pdv-scroll-light">
            {loading ? (
              <div className="h-full flex items-center justify-center">
                <Loader2 size={28} className="animate-spin text-slate-300" />
              </div>
            ) : filteredProducts.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center gap-3">
                <Package size={44} className="text-slate-300" strokeWidth={1} />
                <p className="text-[11px] font-semibold text-slate-400">Nenhum produto encontrado</p>
              </div>
            ) : viewMode === "list" ? (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-1.5">
                {filteredProducts.slice(0, visibleCount).map((product) => {
                  const qtyInCart = cartQtyById.get(product.id) ?? 0;
                  const hasVariations = (Array.isArray(product.attributes) && product.attributes.length > 0) ||
                    (Array.isArray(product.variations) && product.variations.length > 0);
                  return (
                    <motion.button key={product.id}
                      onClick={() => addToCart(product)}
                      whileTap={{ scale: 0.98 }}
                      className={cn(
                        "bg-white rounded-lg border border-slate-100 flex items-center gap-3 group relative text-left overflow-visible transition-all duration-200 px-3 py-2 hover:bg-blue-50/40 hover:border-blue-200",
                        qtyInCart > 0
                          ? "cursor-pointer border-blue-400 shadow-sm shadow-blue-100"
                          : "cursor-pointer border-slate-200 hover:border-blue-300 hover:shadow-sm hover:shadow-blue-50"
                      )}>
                      {/* Miniatura */}
                      <div className="w-11 h-11 rounded-lg overflow-hidden relative flex items-center justify-center bg-slate-50 shrink-0">
                        {product.image_url
                          ? <img src={product.image_url} alt={product.name} loading="lazy" decoding="async" className="object-contain w-full h-full p-0.5" />
                          : <Package size={18} className="text-slate-300" />}
                        {qtyInCart > 0 && (
                          <span
                            title={`${qtyInCart} ${qtyInCart === 1 ? "unidade adicionada" : "unidades adicionadas"}`}
                            className="absolute top-1 left-1 w-4.5 h-4.5 min-w-[18px] rounded-md flex items-center justify-center text-[10px] leading-none font-semibold text-white shadow"
                            style={{ background: "linear-gradient(135deg,#3b82f6,#1d4ed8)" }}>
                            {qtyInCart}
                          </span>
                        )}
                      </div>

                      {/* Info */}
                      <div className="flex-1 min-w-0">
                        <p className="text-[12px] font-semibold text-slate-700 leading-snug">{product.name}</p>
                        {hasVariations && <p className="text-[10px] font-semibold text-blue-500">variações</p>}
                      </div>

                      {/* Estoque */}
                      <div className="shrink-0 px-1.5 py-0.5 rounded-md text-[10px] font-mono font-semibold bg-slate-50 border border-slate-200 text-slate-500">
                        {product.stock_quantity}
                      </div>

                      {/* Preço */}
                      {product.discount_price ? (
                        <div className="shrink-0 w-20 text-right">
                          <p className="text-[10px] font-mono text-slate-400 line-through leading-none">R$ {Number(product.price).toFixed(2)}</p>
                          <p className="text-[13px] font-mono font-semibold text-emerald-600 leading-tight flex items-center justify-end gap-1">
                            <Tag size={10} /> R$ {Number(product.discount_price).toFixed(2)}
                          </p>
                        </div>
                      ) : (
                        <p className="text-[13px] font-mono font-semibold text-blue-600 shrink-0 w-20 text-right">R$ {Number(product.price).toFixed(2)}</p>
                      )}

                      {/* Add */}
                      <div className="w-7 h-7 rounded-full flex items-center justify-center text-white shrink-0 opacity-0 group-hover:opacity-100 transition-opacity"
                        style={{ background: "linear-gradient(135deg,#3b82f6,#1d4ed8)" }}>
                        <Plus size={13} strokeWidth={2.5} />
                      </div>
                    </motion.button>
                  );
                })}
                  {filteredProducts.length > visibleCount && (
                    <button type="button" onClick={() => setVisibleCount((c) => c + PRODUCT_PAGE)}
                      className="col-span-full h-10 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:bg-slate-50">
                      Mostrar mais ({filteredProducts.length - visibleCount} restantes)
                    </button>
                  )}
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 3xl:grid-cols-7 gap-1.5 sm:gap-2">
                {filteredProducts.slice(0, visibleCount).map((product) => {
                  const qtyInCart = cartQtyById.get(product.id) ?? 0;
                  const hasVariations = (Array.isArray(product.attributes) && product.attributes.length > 0) ||
                    (Array.isArray(product.variations) && product.variations.length > 0);
                  return (
                    <motion.button key={product.id}
                      onClick={() => addToCart(product)}
                      whileTap={{ scale: 0.97 }}
                      className={cn(
                        "bg-white rounded-xl border flex flex-col items-start group relative text-left overflow-hidden transition-all duration-200 shadow-sm hover:shadow-md",
                        qtyInCart > 0
                          ? "cursor-pointer border-blue-400 shadow-sm shadow-blue-100"
                          : "cursor-pointer border-slate-200 hover:border-blue-300 hover:shadow-sm hover:shadow-blue-50"
                      )}>

                      {/* Imagem */}
                      <div className="w-full aspect-[3/2] overflow-hidden relative flex items-center justify-center bg-slate-50">
                        {product.image_url
                          ? <img src={product.image_url} alt={product.name} loading="lazy" decoding="async" className="object-contain w-full h-full group-hover:scale-105 transition-transform duration-500 p-1" />
                          : <div className="w-full h-full flex items-center justify-center"><Package size={24} className="text-slate-300" /></div>}

                        {/* Badge estoque */}
                        <div className="absolute top-2 right-2 px-1.5 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-white/90 border border-slate-200 text-slate-600 shadow-sm">
                          {product.stock_quantity} un.
                        </div>

                        {/* Badge carrinho */}
                        {qtyInCart > 0 && (
                          <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }}
                            className="absolute top-2 left-2 w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-semibold text-white shadow"
                            style={{ background: "linear-gradient(135deg,#3b82f6,#1d4ed8)" }}>
                            {qtyInCart}
                          </motion.div>
                        )}

                        {/* Badge promoção */}
                        {!!product.discount_price && (
                          <div className="absolute bottom-2 left-2 flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-500 text-white shadow-sm">
                            <Tag size={9} />
                            -{Math.round((1 - Number(product.discount_price) / Number(product.price)) * 100)}%
                          </div>
                        )}

                        {/* Overlay hover */}
                        {(
                          <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all duration-200 bg-blue-500/10">
                            <div className="w-9 h-9 rounded-full flex items-center justify-center text-white scale-75 group-hover:scale-100 transition-transform shadow-sm"
                              style={{ background: "linear-gradient(135deg,#3b82f6,#1d4ed8)" }}>
                              <Plus size={16} strokeWidth={2.5} />
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Info */}
                      <div className="w-full p-2.5">
                        <p className="mb-1.5 line-clamp-2 min-h-[2.5em] text-[13px] font-semibold leading-snug text-slate-800">{product.name}</p>
                        <div className="flex items-end justify-between gap-2">
                          {product.discount_price ? (
                            <div className="flex flex-col">
                              <span className="font-mono text-[11px] leading-none text-slate-400 line-through">R$ {Number(product.price).toFixed(2)}</span>
                              <span className="font-mono text-[15px] font-bold leading-tight text-emerald-600">R$ {Number(product.discount_price).toFixed(2)}</span>
                            </div>
                          ) : (
                            <p className="font-mono text-[15px] font-bold text-blue-700">R$ {Number(product.price).toFixed(2)}</p>
                          )}
                          {hasVariations && (
                            <span className="shrink-0 rounded-md bg-blue-50 px-1.5 py-0.5 text-[11px] font-semibold text-blue-600">Variações</span>
                          )}
                        </div>
                      </div>
                    </motion.button>
                  );
                })}
                  {filteredProducts.length > visibleCount && (
                    <button type="button" onClick={() => setVisibleCount((c) => c + PRODUCT_PAGE)}
                      className="col-span-full h-10 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:bg-slate-50">
                      Mostrar mais ({filteredProducts.length - visibleCount} restantes)
                    </button>
                  )}
              </div>
            )}
          </div>)}
        </div>

        {/* ── Carrinho Desktop ──────────────────────────────────────────────── */}
        <aside className="hidden xl:flex w-[380px] 2xl:w-[420px] flex-col overflow-hidden shrink-0 border-l border-slate-200 bg-white shadow-[-8px_0_24px_rgba(15,23,42,0.05)]">
          <CartPanel
            cart={cart}
            updateQuantity={updateQuantity}
            setQuantityDirect={setQuantityDirect}
            sellWithoutStockControl={sellWithoutStockControl}
            removeFromCart={removeFromCart}
            cartServices={cartServices}
            setCartServices={setCartServices}
            onEditService={openEditSvc}
            subtotal={subtotal}
            discountValue={discountValue}
            surchargeValue={surchargeValue}
            feeAmount={feeAmount}
            total={total}
            cartQty={cartQty}
            onCheckout={goToPayment}
            canFinish={canFinish}
            onHold={holdSale}
            holding={holdingSale}
            canHold={isOnline && (cart.length > 0 || cartServices.length > 0)}
            onClear={cancelSale}
          />
        </aside>
      </div>
      )}

      {/* ── Variation Modal ────────────────────────────────────────────────── */}
      <Modal
        open={!!configProduct}
        onClose={() => setConfigProduct(null)}
        title={configProduct?.name}
        subtitle={configProduct ? `Selecionar variação · R$ ${Number(configProduct.discount_price || configProduct.price).toFixed(2)}` : undefined}
        size="sm"
        footer={configProduct ? (
          <ModalFooter>
            <Button variant="outline" size="lg" onClick={() => setConfigProduct(null)}>Cancelar <span className="ml-1.5 hidden rounded border border-slate-200 px-1 text-[10px] font-medium text-slate-400 sm:inline">Esc</span></Button>
            <Button variant="primary" size="lg" iconLeft={<Plus size={16} />} onClick={() => addToCart(configProduct, selectedOptions)}>
              Adicionar ao Carrinho <span className="ml-1.5 hidden rounded border border-white/30 px-1 text-[10px] font-medium text-white/80 sm:inline">Enter</span>
            </Button>
          </ModalFooter>
        ) : undefined}
      >
        {configProduct && (
          <VariationPicker product={configProduct} selected={selectedOptions}
            onSelect={(name, value) => setSelectedOptions({ ...selectedOptions, [name]: value })} />
        )}
      </Modal>

      {/* ── MEASURE (m²/linear) MODAL ───────────────────────────────────────── */}
      <Modal
        open={!!measureProduct}
        onClose={() => setMeasureProduct(null)}
        title={measureProduct?.name}
        subtitle={measureProduct ? `Venda por ${measureUnitLabel(measureProduct.measure_unit, measureProduct.sale_unit ?? "linear")}` : undefined}
        size="sm"
        footer={measureProduct ? (
          <ModalFooter>
            <Button variant="outline" size="lg" onClick={() => setMeasureProduct(null)}>Cancelar</Button>
            <Button variant="primary" size="lg" iconLeft={<Plus size={16} />} onClick={addMeasuredToCart}
              disabled={!measurePreview || measurePreview.rawQuantity <= 0 || (!sellWithoutStockControl && measurePreview.rawQuantity > Number(measureProduct.measure_stock_quantity ?? 0) + 0.0005)}>
              Adicionar ao Carrinho
            </Button>
          </ModalFooter>
        ) : undefined}
      >
        {measureProduct && (
          <div className="space-y-3">
            <MeasureUnitPicker saleUnit={(measureProduct.sale_unit ?? "linear") as "m2" | "linear" | "peso" | "volume"} productUnit={measureProduct.measure_unit} value={measureInputUnit} onChange={setMeasureInputUnit} />
            {measureProduct.sale_unit === "m2" ? (
              <div className="grid grid-cols-2 gap-3">
              <Input size="lg" label={`Altura (${measureTypedAbbr})`} type="text" inputMode="decimal" autoFocus value={measureHeight}
                  onChange={(e) => setMeasureHeight(e.target.value)}
                  placeholder="0,00" className="text-center font-mono font-semibold" />
                <Input size="lg" label={`Largura (${measureTypedAbbr})`} type="text" inputMode="decimal" value={measureWidth}
                  onChange={(e) => setMeasureWidth(e.target.value)}
                  placeholder="0,00" className="text-center font-mono font-semibold" />
              </div>
            ) : (
              <Input size="lg" label={`Quantidade (${measureTypedAbbr})`} type="text" inputMode="decimal" autoFocus value={measureHeight}
                onChange={(e) => setMeasureHeight(e.target.value)}
                placeholder="0,00" className="text-center font-mono font-semibold" />
            )}

            {measurePreview && measurePreview.rawQuantity > 0 && (
              <div className="space-y-1.5 rounded-lg bg-slate-900 p-4">
                <div className="flex justify-between text-[11px] font-semibold text-slate-400">
                  <span>{measureProduct.sale_unit === "m2" ? "Área" : "Quantidade"}</span>
                  <span className="font-mono text-slate-200">{measurePreview.label}</span>
                </div>
                {measurePreview.minimumApplied && (
                  <p className="text-[11px] font-semibold text-amber-400">
                    Cobrando o mínimo de {Number(measureProduct.min_billable_quantity).toFixed(2)} {measureUnitAbbr(measureProduct.measure_unit, measureProduct.sale_unit ?? "linear")}
                  </p>
                )}
                <div className="flex justify-between border-t border-slate-700 pt-1.5 text-[15px] font-semibold text-white">
                  <span>Total</span>
                  <span className="font-mono">R$ {measurePreview.total.toFixed(2)}</span>
                </div>
              </div>
            )}
            <p className="text-[11px] font-medium text-slate-500">
              Saldo disponível: <span className="font-mono font-semibold">{Number(measureProduct.measure_stock_quantity ?? 0).toFixed(3)} {measureUnitAbbr(measureProduct.measure_unit, measureProduct.sale_unit ?? "linear")}</span>
            </p>
          </div>
        )}
      </Modal>

      {/* ── MEASURE (m²/linear) MODAL — Serviço ─────────────────────────────── */}
      <Modal
        open={!!measureService}
        onClose={() => setMeasureService(null)}
        title={measureService?.name}
        subtitle={measureService ? `Serviço por ${measureService.sale_unit === "m2" ? "m²" : "metro linear"}` : undefined}
        size="sm"
        footer={measureService ? (
          <ModalFooter>
            <Button variant="outline" size="lg" onClick={() => setMeasureService(null)}>Cancelar</Button>
            <Button variant="primary" size="lg" iconLeft={<Plus size={16} />} onClick={addMeasuredServiceToCart}
              disabled={!measureServicePreview || measureServicePreview.rawQuantity <= 0}>
              Adicionar ao Carrinho
            </Button>
          </ModalFooter>
        ) : undefined}
      >
        {measureService && (
          <div className="space-y-3">
            {measureService.sale_unit === "m2" ? (
              <div className="grid grid-cols-2 gap-3">
                <Input size="lg" label="Altura (m)" type="text" inputMode="decimal" autoFocus value={measureServiceHeight}
                  onChange={(e) => setMeasureServiceHeight(e.target.value)}
                  placeholder="0,00" className="text-center font-mono font-semibold" />
                <Input size="lg" label="Largura (m)" type="text" inputMode="decimal" value={measureServiceWidth}
                  onChange={(e) => setMeasureServiceWidth(e.target.value)}
                  placeholder="0,00" className="text-center font-mono font-semibold" />
              </div>
            ) : (
              <Input size="lg" label="Comprimento (m)" type="text" inputMode="decimal" autoFocus value={measureServiceHeight}
                onChange={(e) => setMeasureServiceHeight(e.target.value)}
                placeholder="0,00" className="text-center font-mono font-semibold" />
            )}

            {measureServicePreview && measureServicePreview.rawQuantity > 0 && (
              <div className="space-y-1.5 rounded-lg bg-slate-900 p-4">
                <div className="flex justify-between text-[11px] font-semibold text-slate-400">
                  <span>{measureService.sale_unit === "m2" ? "Área" : "Comprimento"}</span>
                  <span className="font-mono text-slate-200">{measureServicePreview.label}</span>
                </div>
                {measureServicePreview.minimumApplied && (
                  <p className="text-[11px] font-semibold text-amber-400">
                    Cobrando o mínimo de {Number(measureService.min_billable_quantity).toFixed(2)}{measureService.sale_unit === "m2" ? "m²" : "m"}
                  </p>
                )}
                <div className="flex justify-between border-t border-slate-700 pt-1.5 text-[15px] font-semibold text-white">
                  <span>Total</span>
                  <span className="font-mono">R$ {measureServicePreview.total.toFixed(2)}</span>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* ── EDITAR SERVIÇO NA VENDA ─────────────────────────────────────────── */}
      <Modal
        open={!!editSvc}
        onClose={() => setEditSvc(null)}
        title="Editar serviço"
        subtitle="Vale apenas para esta venda — o cadastro do serviço não muda"
        size="sm"
        footer={
          <ModalFooter>
            <Button variant="outline" size="lg" onClick={() => setEditSvc(null)}>Cancelar</Button>
            <Button size="lg" onClick={saveEditSvc} disabled={!editSvc?.name.trim() || !(editSvcPrice > 0)}>Aplicar</Button>
          </ModalFooter>
        }
      >
        {editSvc && (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveEditSvc(); }}>
            <Input size="lg" label="Nome" type="text" autoFocus value={editSvc.name}
              onChange={(e) => setEditSvc({ ...editSvc, name: e.target.value })} />
            <Input size="lg" label="Valor unitário" type="text" inputMode="numeric" addonLeft="R$"
              value={editSvcPrice.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              onChange={(e) => setEditSvc({ ...editSvc, priceCents: e.target.value.replace(/\D/g, "").replace(/^0+(?=\d)/, "") })}
              className="text-center font-mono font-semibold" />
          </form>
        )}
      </Modal>

      {/* ── ITEM AVULSO ─────────────────────────────────────────────────────── */}
      <Modal
        open={showAvulsoModal}
        onClose={() => setShowAvulsoModal(false)}
        title="Item Avulso"
        subtitle="Venda Rápida"
        size="sm"
        footer={
          <ModalFooter>
            <Button variant="outline" size="lg" onClick={() => setShowAvulsoModal(false)}>Cancelar</Button>
            <Button variant="success" size="lg" iconLeft={<Plus size={16} />} onClick={addAvulsoToCart}
              disabled={!avulsoName.trim() || !(avulsoPrice > 0)}>
              Adicionar ao Carrinho
            </Button>
          </ModalFooter>
        }
      >
        <div className="space-y-3">
          <Input size="lg" label="Nome do item" type="text" autoFocus value={avulsoName}
            onChange={(e) => setAvulsoName(e.target.value)}
            placeholder="Ex: Peça avulsa do cliente" />
          <div className="grid grid-cols-2 gap-3">
            <Input size="lg" label="Valor unitário" type="text" inputMode="numeric" value={avulsoPriceDisplay}
              onChange={(e) => setAvulsoPriceCents(e.target.value.replace(/\D/g, "").replace(/^0+(?=\d)/, ""))}
              placeholder="0,00" addonLeft="R$" className="text-center font-mono font-semibold" />
            <Input size="lg" label="Quantidade" type="number" min="1" step="1" value={avulsoQuantity}
              onChange={(e) => setAvulsoQuantity(e.target.value)}
              className="text-center font-mono font-semibold" />
          </div>
          <div>
            <Input size="lg" label="NCM (opcional)" type="text" value={avulsoNcm}
              onChange={(e) => setAvulsoNcm(e.target.value)}
              placeholder="Deixe em branco se não souber" className="font-mono" />
            {isOnline && token && <div className="mt-1.5"><FiscalCodeLookup kind="ncm" token={token} onSelect={(item) => setAvulsoNcm(item.code)} /></div>}
          </div>
        </div>
      </Modal>

      {/* Mobile Cart Drawer */}
      <AnimatePresence>
        {showCartMobile && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              onClick={() => setShowCartMobile(false)}
              className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-[150] xl:hidden" />
            <motion.div
              initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 200 }}
              className="fixed inset-x-0 bottom-0 h-[92vh] bg-white rounded-t-[24px] shadow-sm z-[151] xl:hidden flex flex-col overflow-hidden border-t border-slate-200">
              <div className="w-12 h-1.5 bg-slate-200 rounded-full mx-auto my-4 shrink-0" />
              <div className="flex-1 overflow-hidden flex flex-col">
                <CartPanel
                  cart={cart}
                  updateQuantity={updateQuantity}
                  setQuantityDirect={setQuantityDirect}
                  sellWithoutStockControl={sellWithoutStockControl}
                  removeFromCart={removeFromCart}
                  cartServices={cartServices}
                  setCartServices={setCartServices}
                  onEditService={openEditSvc}
                  subtotal={subtotal}
                  discountValue={discountValue}
                  surchargeValue={surchargeValue}
                  feeAmount={feeAmount}
                  total={total}
                  cartQty={cartQty}
                  onCheckout={() => { setShowCartMobile(false); goToPayment(); }}
                  canFinish={canFinish}
                  onClose={() => setShowCartMobile(false)}
                  onHold={() => { setShowCartMobile(false); holdSale(); }}
                  holding={holdingSale}
                  canHold={isOnline && (cart.length > 0 || cartServices.length > 0)}
                  onClear={() => { setShowCartMobile(false); cancelSale(); }}
                />
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* ── ETAPA DE PAGAMENTO (substitui a área principal, sem overlay) ────── */}
      {pdvStep === "payment" && showCheckoutModal && (
          <div className="flex-1 flex flex-col overflow-hidden bg-[#e9eef5]">

              {/* ── Corpo em duas colunas ──────────────────────────────────── */}
              {/* No celular vira uma única página rolável (mesma correção do PDV interno) —
                  antes cada coluna tinha seu próprio scroll interno, e empilhadas
                  verticalmente isso parecia duas telas presas uma embaixo da outra. */}
              <div className="flex-1 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">

                {/* COLUNA ESQUERDA */}
                <aside className="w-full lg:w-[400px] xl:w-[420px] 2xl:w-[440px] shrink-0 flex flex-col lg:overflow-y-auto pdv-scroll-light border-b lg:border-b-0 lg:border-r border-slate-200 bg-white shadow-[8px_0_24px_rgba(15,23,42,0.05)]">

                  {/* Itens do pedido — só esta área rola; Cliente/Vendedor/Desconto
                      abaixo fica sempre visível, fixo, sem precisar rolar a página
                      inteira pra achar o campo de cliente. */}
                  <div className="p-4 border-b border-slate-200 shrink-0">
                    <div className="flex items-center justify-between mb-3">
                      <div>
                        <p className="text-[12px] font-semibold text-slate-600">Pedido atual</p>
                        <p className="mt-1 text-[12px] font-semibold text-slate-800">{cartQty} {cartQty === 1 ? "item" : "itens"} na venda</p>
                      </div>
                      <button onClick={() => setShowAddProductModal(true)}
                        className="flex items-center gap-1 h-6 px-2 rounded-lg bg-blue-50 border border-blue-200 text-blue-600 hover:bg-blue-100 transition-colors">
                        <Plus size={10} />
                        <span className="text-[10px] font-semibold">Adicionar</span>
                      </button>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
                      <table className="w-full table-fixed text-left">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-100">
                            <th className="w-[46%] px-3 py-2 text-[12px] font-semibold text-slate-600">Produto</th>
                            <th className="hidden px-2 py-2 text-[12px] font-semibold text-slate-600 text-right 3xl:table-cell">Unit.</th>
                            <th className="w-[23%] px-1 py-2 text-[12px] font-semibold text-slate-600 text-center">Qtd.</th>
                            <th className="w-[22%] px-2 py-2 text-[12px] font-semibold text-slate-600 text-right">Subtotal</th>
                            <th className="w-7"></th>
                          </tr>
                        </thead>
                        <tbody>
                          {cart.map((item) => (
                            <tr key={item.cartItemId} className="border-b border-slate-50 last:border-0">
                              <td className="px-3 py-2">
                                <div className="flex items-center gap-1">
                                  <p className="text-[12px] font-semibold text-slate-700 truncate leading-tight">{item.name}</p>
                                  {item.isAvulso && (
                                    <span className="shrink-0 px-1 py-0.5 rounded text-[7px] font-semibold bg-emerald-100 text-emerald-700">Avulso</span>
                                  )}
                                </div>
                                {item.variationLabel && <p className="text-[10px] font-semibold text-blue-500 truncate">{item.variationLabel}</p>}
                              </td>
                              <td className="hidden px-2 py-2 text-right whitespace-nowrap 3xl:table-cell">
                                <div className="inline-flex items-center gap-0.5">
                                  <span className="text-[11px] font-mono text-slate-400">R$</span>
                                  <input
                                    type="number" min={0} step="0.01"
                                    value={item.price}
                                    onChange={(e) => updateItemPrice(item.cartItemId, parseFloat(e.target.value) || 0)}
                                    onFocus={(e) => e.target.select()}
                                    className="w-14 text-[11px] font-mono text-slate-700 text-right bg-transparent border-b border-dashed border-slate-300 focus:border-blue-500 focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                                  />
                                </div>
                              </td>
                              <td className="px-1 py-2">
                                <div className="mx-auto flex w-fit items-center justify-center gap-0.5 rounded-lg border border-slate-200 bg-slate-100 p-0.5">
                                  <button onClick={() => updateQuantity(item.cartItemId, -1)} className="p-1 hover:bg-white rounded text-slate-500"><Minus size={9} /></button>
                                  <span className="w-4 text-center font-mono font-semibold text-[11px] text-slate-700">{item.quantity}</span>
                                  <button onClick={() => updateQuantity(item.cartItemId, 1)} disabled={!sellWithoutStockControl && !item.isAvulso && item.quantity >= item.stock_quantity} className="p-1 hover:bg-white rounded text-slate-500 disabled:opacity-30"><Plus size={9} /></button>
                                </div>
                              </td>
                              <td className="px-2 py-2 text-right font-mono text-[11px] font-semibold text-slate-800 whitespace-nowrap"><span className="hidden 3xl:inline">R$ </span>{(item.price * item.quantity).toFixed(2)}</td>
                              <td className="pr-2">
                                <button onClick={() => removeFromCart(item.cartItemId)} className="text-slate-300 hover:text-red-500 transition-colors"><Trash2 size={12} /></button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {/* Mini totais */}
                    <div className="mt-3 pt-3 border-t border-slate-200 space-y-1">
                      {servicesTotal > 0 && (
                        <div className="flex justify-between text-[11px]">
                          <span className="flex items-center gap-1 text-slate-400"><Wrench size={9} /> Serviços</span>
                          <span className="font-mono font-semibold text-blue-600">+ R$ {servicesTotal.toFixed(2)}</span>
                        </div>
                      )}
                      {discountValue > 0 && (
                        <div className="flex justify-between text-[11px]">
                          <span className="text-slate-400">Desconto</span>
                          <span className="font-mono font-semibold text-emerald-600">− R$ {discountValue.toFixed(2)}</span>
                        </div>
                      )}
                      {surchargeValue > 0 && (
                        <div className="flex justify-between text-[11px]">
                          <span className="text-slate-400">Acréscimo</span>
                          <span className="font-mono font-semibold text-amber-500">+ R$ {surchargeValue.toFixed(2)}</span>
                        </div>
                      )}
                      {feeAmount > 0 && (
                        <div className="flex justify-between text-[11px]">
                          <span className="text-slate-400">Juros máquina</span>
                          <span className="font-mono font-semibold text-orange-500">+ R$ {feeAmount.toFixed(2)}</span>
                        </div>
                      )}
                      <div className="flex justify-between items-baseline pt-1 border-t border-slate-200">
                        <span className="text-[11px] font-semibold text-slate-400">Total</span>
                        <span className="text-[17px] font-mono font-semibold text-slate-800">R$ {total.toFixed(2)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Cliente + Vendedor + Descontos — fixo, nunca rola junto com os itens */}
                  <div className="p-4 space-y-3 shrink-0 bg-slate-50/70">
                    {/* Cliente */}
                    <div>
                      <label className="text-[12px] font-semibold text-slate-600 mb-1.5 block">Cliente</label>
                      <div className="flex gap-2">
                        <div className="flex-1 min-w-0">
                          <Combobox
                            placeholder="Buscar por nome, CPF ou telefone…"
                            searchPlaceholder="Nome, CPF/CNPJ ou telefone…"
                            clearable
                            freeInput
                            value={selectedCustomerId !== null ? String(selectedCustomerId) : customerName}
                            onChange={(v) => {
                              if (!v) {
                                setSelectedCustomerId(null);
                                setCustomerName("");
                                setCustomerPoints(0);
                                setAppliedReward(null);
                                setDiscount(""); setDiscountMode("R$");
                              } else {
                                const cust = customers.find((c) => String(c.id) === v);
                                if (cust) {
                                  setSelectedCustomerId(cust.id);
                                  setCustomerName(cust.name);
                                  fetch(`/api/loyalty/customers/${cust.id}/points`, { headers: { Authorization: `Bearer ${token}` } })
                                    .then((r) => r.json()).then((d) => setCustomerPoints(d.balance ?? 0)).catch(() => {});
                                } else {
                                  setSelectedCustomerId(null);
                                  setCustomerName(v);
                                  setCustomerPoints(0);
                                  setAppliedReward(null);
                                  setDiscount(""); setDiscountMode("R$");
                                }
                              }
                            }}
                            options={customers.map((c) => ({
                              value: String(c.id),
                              label: c.name,
                              description: [c.phone, c.document].filter(Boolean).join(" · "),
                            }))}
                            onAddNew={(q) => {
                              setNcName(q); setNcPhone(""); setNcDoc(""); setNcEmail(""); setNcAddr(""); setNcBirth(""); setNcCredit(""); setNcNotes(""); setNcRisk(false); setNcRiskReason("");
                              setShowNewCustomer(true);
                            }}
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => { setNcName(""); setNcPhone(""); setNcDoc(""); setNcEmail(""); setNcAddr(""); setNcBirth(""); setNcCredit(""); setNcNotes(""); setNcRisk(false); setNcRiskReason(""); setShowNewCustomer(true); }}
                          className="h-10 w-10 rounded-lg bg-blue-50 border border-blue-200 text-blue-600 hover:bg-blue-100 flex items-center justify-center shrink-0 transition-colors"
                          title="Cadastrar novo cliente"
                        >
                          <UserPlus size={15} />
                        </button>
                      </div>

                      {/* Points badge */}
                      {selectedCustomerId && loyaltyProgram?.is_active && (appliedReward || loyaltyRewards.some((reward) => customerPoints >= reward.points_cost)) && (
                        <div className="mt-2 bg-amber-50 border border-amber-200 rounded-lg p-3 space-y-2">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-1.5">
                              <Gift size={12} className="text-amber-500" />
                              <span className="text-[11px] font-semibold text-amber-700">Benefício disponível</span>
                            </div>
                            {appliedReward ? (
                              <button
                                onClick={() => {
                                  if (appliedReward.type === "discount") { setDiscount(""); setDiscountMode("R$"); }
                                  setAppliedReward(null);
                                }}
                                className="text-[11px] text-rose-500 font-semibold hover:underline"
                              >
                                Remover resgate
                              </button>
                            ) : loyaltyRewards.filter((r) => customerPoints >= r.points_cost).length > 0 ? (
                              <span className="text-[11px] text-amber-600 font-semibold">Pode resgatar!</span>
                            ) : null}
                          </div>

                          {/* Lista de recompensas disponíveis */}
                          {!appliedReward && loyaltyRewards.filter((r) => customerPoints >= r.points_cost).length > 0 && (
                            <div className="space-y-1 pt-1 border-t border-amber-200">
                              <p className="text-[10px] font-semibold text-amber-600 mb-1">Recompensas disponíveis</p>
                              {loyaltyRewards.filter((r) => customerPoints >= r.points_cost).map((r) => (
                                <button
                                  key={r.id}
                                  onClick={() => {
                                    setAppliedReward(r);
                                    if (r.type === "discount") {
                                      if (r.discount_type === "percent") {
                                        setDiscountMode("%");
                                        setDiscount(String(r.discount_value ?? 0));
                                      } else {
                                        setDiscountMode("R$");
                                        setDiscount(String(r.discount_value ?? 0));
                                      }
                                    }
                                    // product reward: no discount applied — handled on backend
                                  }}
                                  className="w-full flex items-center justify-between p-2 bg-white rounded-lg border border-amber-200 text-[11px] hover:bg-amber-50 transition-colors"
                                >
                                  <span className="flex items-center gap-1.5 font-semibold text-slate-700">
                                    {r.type === "product"
                                      ? <Gift size={11} className="text-violet-500" />
                                      : <Gift size={11} className="text-amber-500" />}
                                    <span>{r.name}</span>
                                    {r.type === "product" && (
                                      <span className="text-[10px] font-semibold text-violet-500 bg-violet-50 px-1.5 py-0.5 rounded-md border border-violet-200 ml-1">brinde</span>
                                    )}
                                    {r.type === "discount" && r.discount_value && (
                                      <span className="text-[10px] font-semibold text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded-md border border-emerald-200 ml-1">
                                        {r.discount_type === "percent" ? `${r.discount_value}% off` : `R$ ${r.discount_value} off`}
                                      </span>
                                    )}
                                  </span>
                                  <span className="text-amber-600 font-semibold shrink-0 ml-2">Resgatar</span>
                                </button>
                              ))}
                            </div>
                          )}

                          {/* Recompensa aplicada */}
                          {appliedReward && (
                            <div className={cn(
                              "flex items-center gap-2 p-2 rounded-lg border",
                              appliedReward.type === "product"
                                ? "bg-violet-50 border-violet-200"
                                : "bg-emerald-50 border-emerald-200"
                            )}>
                              <Gift size={12} className={appliedReward.type === "product" ? "text-violet-500" : "text-emerald-500"} />
                              <div className="flex-1 min-w-0">
                                <p className={cn("text-[11px] font-semibold", appliedReward.type === "product" ? "text-violet-700" : "text-emerald-700")}>
                                  {appliedReward.name} aplicado!
                                </p>
                                {appliedReward.type === "product" && (
                                  <p className="text-[11px] text-violet-500 font-medium">Brinde sairá do estoque ao confirmar</p>
                                )}
                              </div>
                              <span className="text-[11px] font-semibold text-rose-500 shrink-0">−{appliedReward.points_cost} pts</span>
                            </div>
                          )}

                        </div>
                      )}
                    </div>

                    {/* CPF/CNPJ na nota — só quando não há cliente cadastrado selecionado
                        (nesse caso o documento do cadastro já é usado automaticamente) */}
                    {!selectedCustomerId && (
                      <div>
                        <label className="text-[12px] font-semibold text-slate-600 mb-1.5 block">
                          CPF/CNPJ na Nota (opcional)
                        </label>
                        <input value={customerDocument} onChange={(e) => setCustomerDocument(maskDoc(e.target.value))}
                          onBlur={() => setCustomerDocTouched(true)}
                          inputMode="numeric" placeholder="000.000.000-00"
                          className={cn("w-full h-9 px-3 rounded-lg border text-[12px] font-mono focus:outline-none",
                            customerDocTouched && customerDocument.trim() && cpfCnpjError(customerDocument) ? "border-rose-300 bg-rose-50/40 focus:border-rose-400" : "border-slate-200 focus:border-blue-400")} />
                        {customerDocTouched && customerDocument.trim() && cpfCnpjError(customerDocument) && (
                          <p className="mt-1 text-[11px] font-medium text-rose-600">{cpfCnpjError(customerDocument)} A nota não sai com número inválido.</p>
                        )}
                      </div>
                    )}

                    {/* Vendedor */}
                    <div className="relative">
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-[12px] font-semibold text-slate-600">Vendedor</label>
                        <button type="button" onClick={openNewSellerModal}
                          className="text-[10px] font-semibold text-blue-600 hover:text-blue-700">
                          + Novo
                        </button>
                      </div>
                      <Combobox
                        placeholder="Sem vendedor"
                        searchPlaceholder="Buscar vendedor..."
                        clearable
                        value={selectedSellerId !== null ? String(selectedSellerId) : ""}
                        onChange={(v) => setSelectedSellerId(v ? Number(v) : null)}
                        options={sellers.map((s) => ({ value: String(s.id), label: s.name }))}
                      />
                    </div>

                    {/* Serviços */}
                    {services.length > 0 && (
                      <div>
                        <label className="text-[12px] font-semibold text-slate-600 mb-1.5 block">Serviços</label>
                        <button
                          type="button"
                          onClick={() => setShowServicesModal(true)}
                          className="w-full flex items-center justify-between h-10 bg-slate-50 border border-slate-200 rounded-lg px-3 hover:border-blue-400 hover:bg-blue-50 transition-all"
                        >
                          <span className="flex items-center gap-2 text-[11px] font-semibold text-slate-500">
                            <Wrench size={13} className="text-blue-500" />
                            {cartServices.length === 0
                              ? "Adicionar serviços"
                              : `${cartServices.length} serviço${cartServices.length > 1 ? "s" : ""} — R$ ${servicesTotal.toFixed(2)}`}
                          </span>
                          <ChevronRight size={12} className="text-slate-300" />
                        </button>
                        {cartServices.length > 0 && (
                          <div className="mt-1.5 space-y-1">
                            {cartServices.map((s) => {
                              const isMeasured = !!s.sale_unit && s.sale_unit !== "unidade";
                              return (
                              <div key={s.id} className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 gap-1.5">
                                <span className="flex items-center gap-1 text-[11px] font-semibold text-slate-700 min-w-0 flex-1">
                                  <Wrench size={10} className="text-slate-400 shrink-0" />
                                  <span className="truncate">{s.name}{isMeasured && s.dimensionsLabel ? ` (${s.dimensionsLabel})` : ""}</span>
                                </span>
                                <div className="flex items-center gap-1 shrink-0">
                                  {!isMeasured && (
                                    <>
                                      <button
                                        onClick={() => setCartServices(prev => (s.quantity ?? 1) <= 1 ? prev.filter(x => x.id !== s.id) : prev.map(x => x.id === s.id ? { ...x, quantity: (x.quantity ?? 1) - 1 } : x))}
                                        className="w-5 h-5 rounded border border-slate-200 bg-white flex items-center justify-center text-slate-500 hover:bg-slate-100 transition-colors text-[11px] font-semibold">
                                        −
                                      </button>
                                      <span className="w-5 text-center text-[11px] font-mono font-semibold text-slate-700">{s.quantity ?? 1}</span>
                                      <button
                                        onClick={() => setCartServices(prev => prev.map(x => x.id === s.id ? { ...x, quantity: (x.quantity ?? 1) + 1 } : x))}
                                        className="w-5 h-5 rounded border border-slate-200 bg-white flex items-center justify-center text-slate-500 hover:bg-slate-100 transition-colors text-[11px] font-semibold">
                                        +
                                      </button>
                                    </>
                                  )}
                                  <span className="text-[11px] font-mono font-semibold text-blue-700 ml-1">R$ {(Number(s.price) * (s.quantity ?? 1)).toFixed(2)}</span>
                                  <button onClick={() => openEditSvc(s)} aria-label="Editar nome e valor nesta venda" title="Editar nome e valor (só nesta venda)"
                                    className="text-slate-300 hover:text-blue-600 transition-colors ml-0.5">
                                    <Pencil size={11} />
                                  </button>
                                  <button onClick={() => setCartServices((prev) => prev.filter((x) => x.id !== s.id))}
                                    className="text-slate-300 hover:text-red-400 transition-colors ml-0.5">
                                    <X size={11} />
                                  </button>
                                </div>
                              </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}

                  </div>
                </aside>

                {/* COLUNA DIREITA — pagamentos */}
                <main className="flex-1 flex flex-col lg:overflow-hidden bg-[#e9eef5] min-h-0">
                  <div className="shrink-0 flex items-center justify-between px-4 lg:px-6 py-3 bg-slate-950 text-white shadow-sm">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-lg bg-blue-500/15 border border-blue-400/30 flex items-center justify-center text-blue-300"><Terminal size={17} /></div>
                      <div>
                        <p className="text-[10px] font-semibold text-blue-300">Terminal de pagamento</p>
                        <p className="mt-0.5 text-[12px] font-semibold text-white">Fechamento da venda</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-5">
                      <div className="hidden xl:flex items-center gap-1.5 text-[10px] font-semibold text-slate-300">
                        <span className="rounded-md border border-white/10 bg-white/5 px-2 py-1"><b className="text-white">F2</b> buscar</span>
                        <span className="rounded-md border border-white/10 bg-white/5 px-2 py-1"><b className="text-white">F3</b> item</span>
                        <span className="rounded-md border border-white/10 bg-white/5 px-2 py-1"><b className="text-white">F9</b> confirmar</span>
                      </div>
                      <div className="text-right">
                        <p className="text-[12px] font-medium text-slate-300">Total da venda</p>
                        <p className="mt-0.5 text-[26px] leading-none font-mono font-bold text-white">R$ {total.toFixed(2)}</p>
                      </div>
                    </div>
                  </div>
                  <div className="flex-1 lg:overflow-y-auto pdv-scroll-light p-3 sm:p-4 lg:p-5">
                   <div className="w-full max-w-[1120px] mx-auto space-y-3">

                    {/* Label + adicionar */}
                    <div className="flex items-center justify-between mb-1">
                      <p className="text-[13px] font-semibold text-slate-600">Formas de pagamento</p>
                      <Button variant="outline" size="lg" onClick={addPayment} iconLeft={<PlusCircle size={11} />}>
                        Adicionar forma
                      </Button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
                      <div>
                        <label className="text-[12px] font-semibold text-slate-600 mb-1.5 block">Desconto</label>
                        <div className="flex gap-1.5">
                          <div className="flex bg-slate-100 border border-slate-200 rounded-lg p-0.5 gap-0.5 shrink-0">
                            {(["R$", "%"] as const).map((m) => <button key={m} onClick={() => setDiscountMode(m)} className="h-7 px-2 rounded-lg text-[10px] font-semibold transition-all" style={discountMode === m ? { background: "#2563eb", color: "white" } : { color: "#94a3b8" }}>{m}</button>)}
                          </div>
                          <input type="number" min="0" step="0.01" placeholder="0,00" value={discount} onChange={(e) => setDiscount(e.target.value)} className="flex-1 min-w-0 h-8 px-2 rounded-lg text-[12px] font-mono font-semibold text-slate-700 placeholder:text-slate-300 bg-slate-50 border border-slate-200 focus:outline-none focus:border-emerald-400 text-center [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none" />
                        </div>
                        {discountExceedsLimit && (
                          <p className="text-[10px] font-semibold text-rose-500 mt-1">
                            Limitado a {cartMaxDiscountPct?.toFixed(0)}% (teto de um item no carrinho) — aplicado R$ {discountValue.toFixed(2)}
                          </p>
                        )}
                      </div>
                      <div>
                        <label className="text-[12px] font-semibold text-slate-600 mb-1.5 block">Acréscimo</label>
                        <div className="flex gap-1.5">
                          <div className="flex bg-slate-100 border border-slate-200 rounded-lg p-0.5 gap-0.5 shrink-0">
                            {(["R$", "%"] as const).map((m) => <button key={m} onClick={() => setSurchargeMode(m)} className="h-7 px-2 rounded-lg text-[10px] font-semibold transition-all" style={surchargeMode === m ? { background: "#d97706", color: "white" } : { color: "#94a3b8" }}>{m}</button>)}
                          </div>
                          <input type="number" min="0" step="0.01" placeholder="0,00" value={surcharge} onChange={(e) => setSurcharge(e.target.value)} className="flex-1 min-w-0 h-8 px-2 rounded-lg text-[12px] font-mono font-semibold text-slate-700 placeholder:text-slate-300 bg-slate-50 border border-slate-200 focus:outline-none focus:border-amber-400 text-center [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none" />
                        </div>
                      </div>
                    </div>

                    <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_260px] xl:items-start">
                      <div className="space-y-3 min-w-0">
                        {payments.map((p, idx) => (
                          <PaymentRow
                            key={p.id}
                            payment={p}
                            idx={idx}
                            total={total}
                            paidAmount={paidAmount}
                            showRemove={payments.length > 1}
                            cardFees={cardFees}
                            maxInstallments={maxInstallments}
                            passFeeByMethod={passFeeByMethod}
                            interestFree={interestFree}
                            enabledBrands={enabledBrands}
                            isOnline={isOnline}
                            onMethodChange={handleMethodChange}
                            onUpdate={updatePayment}
                            onRemove={removePayment}
                            crediarioEnabled={!!selectedCustomerId}
                            boletoEnabled={boletoEnabled}
                            onCrediarioBlocked={() => setSaleError("Selecione um cliente para vender no crediário")}
                            onBoletoBlocked={() => setSaleError("Selecione um cliente para vender no boleto")}
                            morePaymentMenuFor={morePaymentMenuFor}
                            onToggleMoreMenu={(id) => setMorePaymentMenuFor(morePaymentMenuFor === id ? null : id)}
                          />
                        ))}
                      </div>

                      <div className="space-y-3 xl:sticky xl:top-0">
                    {/* Resumo financeiro */}
                    <div className="rounded-xl px-4 py-3.5 bg-white border border-slate-200 shadow-sm space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[13px] font-medium text-slate-600">Subtotal</span>
                        <span className="text-[13px] font-mono font-semibold text-slate-700">R$ {subtotal.toFixed(2)}</span>
                      </div>
                      {discountValue > 0 && (
                        <div className="flex items-center justify-between">
                          <span className="text-[13px] font-medium text-slate-600">Desconto</span>
                          <span className="text-[13px] font-mono font-semibold text-emerald-600">− R$ {discountValue.toFixed(2)}</span>
                        </div>
                      )}
                      {surchargeValue > 0 && (
                        <div className="flex items-center justify-between">
                          <span className="text-[13px] font-medium text-slate-600">Acréscimo</span>
                          <span className="text-[13px] font-mono font-semibold text-amber-600">+ R$ {surchargeValue.toFixed(2)}</span>
                        </div>
                      )}
                      {feeAmount > 0 && (
                        <div className="flex items-center justify-between">
                          <span className="text-[13px] font-medium text-slate-600">Juros máquina</span>
                          <span className="text-[13px] font-mono font-semibold text-orange-600">+ R$ {feeAmount.toFixed(2)}</span>
                        </div>
                      )}
                      <div className="pt-1.5 mt-1 border-t border-slate-200 flex items-center justify-between">
                        <div>
                          <p className="mb-0.5 text-[15px] font-bold text-slate-700">Total</p>
                          {remaining > 0.009 && (
                            <p className="text-[12px] font-semibold text-amber-600">⚠ Faltam R$ {remaining.toFixed(2)}</p>
                          )}
                          {change > 0 && (
                            <p className="text-[12px] font-semibold text-emerald-600">Troco R$ {change.toFixed(2)}</p>
                          )}
                        </div>
                        <span className="text-[32px] leading-none font-mono font-extrabold tracking-tight text-slate-900">R$ {total.toFixed(2)}</span>
                      </div>
                    </div>

                    {/* Botões de ação */}
                    {saleError && (
                      <div className="px-3 py-2.5 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2">
                        <span className="text-red-500 shrink-0 mt-0.5">⚠</span>
                        <p className="text-[11px] font-semibold text-red-700 leading-snug">{saleError}</p>
                      </div>
                    )}
                    {terminalResult?.status === "approved" && (
                      <div className="px-3 py-2.5 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center gap-2">
                        <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                        <p className="text-[11px] font-semibold text-emerald-700">
                          Aprovado{terminalResult.brand ? ` · ${terminalResult.brand.toUpperCase()}` : ""}{terminalResult.authCode ? ` · Auth ${terminalResult.authCode}` : ""}
                        </p>
                      </div>
                    )}
                      </div>
                    </div>
                   </div>
                  </div>

                  {/* Ações da venda ficam fora da rolagem para não sumirem. */}
                  <div className="shrink-0 border-t border-slate-200 bg-white/95 px-3 py-3 sm:px-4 lg:px-5 shadow-[0_-8px_24px_rgba(15,23,42,0.06)]">
                    <div className="w-full max-w-[1120px] mx-auto flex items-center gap-3">
                      <Button variant="outline" size="lg" onClick={cancelSale} disabled={finishing} iconLeft={<Trash2 size={14} />}
                        className="h-11 shrink-0 border-red-200 text-red-600 hover:border-red-300 hover:bg-red-50 hover:text-red-700">
                        Cancelar venda
                      </Button>
                      <Button variant="primary" size="lg" onClick={(shouldSendToTerminal && isOnline) ? handleChargeTerminal : handleFinishSale}
                        disabled={!canFinish || finishing || terminalCharging}
                        loading={finishing || terminalCharging}
                        iconLeft={<CheckCircle2 size={14} />}
                        title={shouldSendToTerminal && !isOnline ? "Sem conexão — a venda será registrada sem enviar para a maquininha" : undefined}
                        className={cn("h-11 flex-1", remaining > 0.009 && "border-amber-600 bg-amber-500 hover:border-amber-700 hover:bg-amber-600")}>
                        {finishing || terminalCharging
                          ? (terminalCharging ? "Aguardando maquininha…" : "Finalizando…")
                          : `Confirmar venda · R$ ${total.toFixed(2)}`}
                      </Button>
                    </div>
                  </div>
                </main>
              </div>
          </div>
      )}

      {/* Confirmação de cancelamento — evita apagar uma venda por toque acidental. */}
      <AnimatePresence>
        {showCancelSaleConfirm && (
          <>
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              onClick={() => setShowCancelSaleConfirm(false)}
              className="fixed inset-0 z-[500] bg-slate-950/70 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 16 }}
              transition={{ type: "spring", damping: 26, stiffness: 320 }}
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="cancel-sale-title"
              className="fixed z-[501] left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[calc(100%-2rem)] max-w-sm overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm"
            >
              <div className="p-5">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-lg bg-red-50 border border-red-100 flex items-center justify-center text-red-500 shrink-0">
                    <Trash2 size={17} />
                  </div>
                  <div className="min-w-0">
                    <h2 id="cancel-sale-title" className="text-[14px] font-semibold text-slate-900">Cancelar esta venda?</h2>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                      Os {cartQty} {cartQty === 1 ? "item" : "itens"}, pagamentos e dados do cliente serão removidos. Esta ação não pode ser desfeita.
                    </p>
                    {activeHeldSaleId && (
                      <p className="mt-2 text-[11px] font-semibold leading-relaxed text-amber-600">
                        O estoque reservado desta venda em espera será devolvido.
                      </p>
                    )}
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 border-t border-slate-100 bg-slate-50 p-3">
                <Button variant="outline" size="lg" onClick={() => setShowCancelSaleConfirm(false)}>
                  Continuar venda
                </Button>
                <Button variant="danger" size="lg" onClick={confirmCancelSale} iconLeft={<Trash2 size={13} />}>
                  Sim, cancelar
                </Button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* ── SERVICES MODAL ─────────────────────────────────────────────────── */}
      <AnimatePresence>
        {showServicesModal && (
          <>
            <motion.div
              key="svc-backdrop-sa"
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[310]"
              onClick={() => setShowServicesModal(false)}
            />
            <motion.div
              key="svc-panel-sa"
              initial={{ x: "100%" }} animate={{ x: 0 }} exit={{ x: "100%" }}
              transition={{ type: "spring", damping: 28, stiffness: 300 }}
              className="fixed right-0 top-0 h-full w-full max-w-sm bg-white shadow-sm z-[320] flex flex-col"
            >
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50 shrink-0">
                <div className="flex items-center gap-2">
                  <Wrench size={15} className="text-blue-600" />
                  <span className="text-[11px] font-semibold text-slate-900">Serviços</span>
                </div>
                <IconButton variant="outline" onClick={() => setShowServicesModal(false)} aria-label="Fechar" className="h-9 w-9">
                  <X size={14} />
                </IconButton>
              </div>

              <div className="flex-1 overflow-y-auto admin-scroll">
                {(() => {
                  // agrupa os serviços por categoria
                  const catMap = new Map<number, typeof services>();
                  services.forEach((svc) => {
                    const key = svc.category_id ?? 0;
                    if (!catMap.has(key)) catMap.set(key, []);
                    catMap.get(key)!.push(svc);
                  });
                  const unitAbbr = (v?: string) => SERVICE_UNITS.find((u) => u.value === (v ?? "unidade"))?.abbr ?? (v ?? "un");
                  return [...catMap.entries()].map(([catId, items]) => {
                    const meta = items[0]?.category_ref ?? UNCATEGORIZED_SERVICE_CATEGORY;
                    const color = meta.color || "#64748b";
                    const Icon = getCategoryIcon(meta.icon);
                    return (
                      <div key={catId}>
                        {/* category header */}
                        <div className="px-4 py-2 flex items-center gap-2 border-b border-slate-100" style={{ background: `${color}14`, color }}>
                          <Icon size={11} />
                          <span className="text-[10px] font-semibold">{meta.name}</span>
                          <span className="text-[10px] opacity-60">{items.length}</span>
                        </div>
                        {items.map((svc) => {
                          const inCart = cartServices.some((s) => s.id === svc.id);
                          return (
                            <div key={svc.id} className={cn("px-4 py-3 flex items-center gap-3 border-b border-slate-50 hover:bg-slate-50/70 transition-colors", inCart && "bg-blue-50/40")}>
                              <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0" style={{ background: `${color}1a`, color }}>
                                <Icon size={13} />
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className="text-[11px] font-semibold text-slate-900 truncate">{svc.name}</p>
                                {svc.description && <p className="text-[10px] text-slate-400 truncate leading-tight">{svc.description}</p>}
                                <div className="flex items-center gap-2 mt-0.5">
                                  <p className="text-[11px] font-mono font-semibold text-blue-600">
                                    {svc.sale_unit && svc.sale_unit !== "unidade"
                                      ? Number(svc.price_per_measure ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
                                      : Number(svc.price).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                                  </p>
                                  <span className="text-[10px] text-slate-400 font-semibold flex items-center gap-0.5">
                                    <Ruler size={7} />/{svc.sale_unit === "m2" ? "m²" : svc.sale_unit === "linear" ? "m" : unitAbbr(svc.unit)}
                                  </span>
                                </div>
                              </div>
                              <IconButton
                                variant={inCart ? "danger" : "primary"}
                                aria-label={inCart ? "Remover serviço" : "Adicionar serviço"}
                                className="h-9 w-9"
                                onClick={() => {
                                  if (svc.sale_unit && svc.sale_unit !== "unidade") {
                                    setMeasureService(svc);
                                    setMeasureServiceHeight("");
                                    setMeasureServiceWidth("");
                                    return;
                                  }
                                  if (inCart) setCartServices((prev) => prev.filter((s) => s.id !== svc.id));
                                  else setCartServices((prev) => [...prev, { ...svc, price: Number(svc.price) }]);
                                }}
                              >
                                {inCart ? <X size={12} /> : <Plus size={12} />}
                              </IconButton>
                            </div>
                          );
                        })}
                      </div>
                    );
                  });
                })()}
              </div>

              <div className="px-5 py-4 border-t border-slate-100 space-y-2 shrink-0">
                {cartServices.length > 0 && (
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
                    <span>{cartServices.length} serviço{cartServices.length > 1 ? "s" : ""} selecionado{cartServices.length > 1 ? "s" : ""}</span>
                    <span className="font-mono text-blue-600 font-semibold">R$ {servicesTotal.toFixed(2)}</span>
                  </div>
                )}
                <Button variant="primary" size="lg" fullWidth className="h-11" onClick={() => setShowServicesModal(false)}>
                  Confirmar
                </Button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* New Customer Full-Form Drawer */}
      <AnimatePresence>
        {showNewCustomer && (
          <>
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              onClick={() => setShowNewCustomer(false)}
              className="fixed inset-0 bg-slate-900/60 z-[400] backdrop-blur-sm"
            />
            <motion.div
              initial={{ x: "100%" }} animate={{ x: 0 }} exit={{ x: "100%" }}
              transition={{ type: "spring", damping: 26, stiffness: 200 }}
              className="fixed inset-y-0 right-0 w-full max-w-sm bg-white z-[410] shadow-sm flex flex-col"
            >
              {/* Header */}
              <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 shrink-0">
                <div>
                  <h2 className="font-semibold text-slate-900 text-[15px]">Novo Cliente</h2>
                  <p className="text-[11px] text-slate-500">Cadastro CRM</p>
                </div>
                <IconButton variant="ghost" onClick={() => setShowNewCustomer(false)} aria-label="Fechar" className="h-9 w-9">
                  <X size={18} />
                </IconButton>
              </div>

              {/* Body — scrollable */}
              <div className="flex-1 overflow-y-auto p-5 space-y-3">
                {/* Nome */}
                <Input size="lg" label="Nome *" value={ncName} onChange={(e) => setNcName(e.target.value)} placeholder="Nome completo" />

                {/* Telefone + CPF/CNPJ */}
                <div className="grid grid-cols-2 gap-2">
                  <Input size="lg" label="Telefone" value={ncPhone} onChange={(e) => setNcPhone(maskPhone(e.target.value))} inputMode="numeric" placeholder="(11) 99999-9999" />
                  <Input size="lg" label="CPF/CNPJ" value={ncDoc} onChange={(e) => setNcDoc(maskDoc(e.target.value))} inputMode="numeric" placeholder="000.000.000-00" />
                </div>

                {/* E-mail */}
                <Input size="lg" label="E-mail" type="email" value={ncEmail} onChange={(e) => setNcEmail(e.target.value)} placeholder="email@exemplo.com" />

                {/* Endereço */}
                <Input size="lg" label="Endereço" value={ncAddr} onChange={(e) => setNcAddr(e.target.value)} placeholder="Rua, Cidade - UF" />

                {/* Data de Aniversário */}
                <Input size="lg" label="Data de Aniversário" type="date" value={ncBirth} onChange={(e) => setNcBirth(e.target.value)} />

                {/* Limite de Crédito */}
                <Input size="lg" label="Limite de Crédito (R$)" type="number" min={0} value={ncCredit} onChange={(e) => setNcCredit(e.target.value)} placeholder="0,00" />

                {/* Observações */}
                <Textarea label="Observações" value={ncNotes} onChange={(e) => setNcNotes(e.target.value)} rows={2}
                  placeholder="Preferências, anotações gerais…" className="resize-none" />

                {/* Cliente de Risco */}
                <div className={cn("rounded-lg border p-3 space-y-2 transition-colors", ncRisk ? "bg-rose-50 border-rose-200" : "bg-slate-50 border-slate-200")}>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={ncRisk} onChange={(e) => setNcRisk(e.target.checked)} className="w-4 h-4 accent-rose-500" />
                    <span className={cn("text-[12px] font-semibold", ncRisk ? "text-rose-600" : "text-slate-600")}>
                      ⚠ Marcar como Cliente de Risco
                    </span>
                  </label>
                  {ncRisk && (
                    <Textarea value={ncRiskReason} onChange={(e) => setNcRiskReason(e.target.value)} rows={2}
                      placeholder="Motivo do risco…" aria-label="Motivo do risco" className="resize-none bg-white" />
                  )}
                </div>
              </div>

              {/* Footer */}
              <div className="border-t border-slate-200 px-5 py-4 shrink-0 bg-slate-50 flex gap-2">
                <Button variant="outline" size="lg" className="flex-1" onClick={() => setShowNewCustomer(false)}>
                  Cancelar
                </Button>
                <Button variant="primary" size="lg" className="flex-1"
                  disabled={savingNC || !ncName.trim()} loading={savingNC}
                  onClick={async () => {
                    if (!ncName.trim()) return;
                    setSavingNC(true);
                    try {
                      const res = await fetch("/api/customers", {
                        method: "POST",
                        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                        body: JSON.stringify({
                          name: ncName,
                          phone: ncPhone.replace(/\D/g, "") || null,
                          document: ncDoc.replace(/\D/g, "") || null,
                          email: ncEmail || null,
                          address: ncAddr || null,
                          birth_date: ncBirth || null,
                          credit_limit: ncCredit ? Number(ncCredit) : null,
                          notes: ncNotes || null,
                          risk_flag: ncRisk,
                          risk_reason: ncRiskReason || null,
                        }),
                      });
                      const newCust = await res.json();
                      fetch("/api/customers", { headers: { Authorization: `Bearer ${token}` } })
                        .then((r) => r.json()).then((d) => setCustomers(Array.isArray(d) ? d : [])).catch(() => {});
                      setSelectedCustomerId(newCust.id);
                      setCustomerName(newCust.name);
                      setCustomerPoints(0);
                      setShowNewCustomer(false);
                    } finally { setSavingNC(false); }
                  }}
                >
                  {savingNC ? "Cadastrando…" : "Criar Cliente"}
                </Button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Sync toast */}
      <AnimatePresence>
        {syncToast && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[70] flex items-center gap-2 px-4 h-11 bg-emerald-600 text-white rounded-lg shadow-sm text-[11px] font-semibold"
          >
            <CheckCircle2 size={15} /> {syncToast}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Pending sales modal */}
      <AnimatePresence>
        {showPendingModal && (
          <>
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[60]"
              onClick={() => { setShowPendingModal(false); setDiscardTarget(null); }}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              transition={{ type: "spring", damping: 25, stiffness: 350 }}
              className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-[61] w-full max-w-md bg-white rounded-lg shadow-sm overflow-hidden flex flex-col max-h-[80vh]"
            >
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-blue-100 flex items-center justify-center">
                    <RefreshCw size={16} className={cn("text-blue-600", syncing && "animate-spin")} />
                  </div>
                  <div>
                    <p className="text-[12px] font-semibold text-slate-900">Vendas Pendentes</p>
                    <p className="text-[11px] text-slate-400 font-semibold">
                      {isOnline ? "Aguardando sincronização" : "Serão enviadas quando a internet voltar"}
                    </p>
                  </div>
                </div>
                <IconButton variant="outline" onClick={() => { setShowPendingModal(false); setDiscardTarget(null); }} aria-label="Fechar" className="h-9 w-9">
                  <X size={14} />
                </IconButton>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-slate-50">
                {pendingSalesList.length === 0 ? (
                  <div className="px-6 py-10 text-center text-[11px] font-semibold text-slate-300">
                    Nenhuma venda pendente
                  </div>
                ) : (
                  pendingSalesList.map((sale) => (
                    <div key={sale.localId} className="px-6 py-3.5 flex items-center gap-3">
                      <div className="flex-1 min-w-0">
                        <p className="text-[11px] font-semibold text-slate-800 truncate">
                          {sale.customerName || "Consumidor Final"}
                        </p>
                        <p className="text-[10px] text-slate-400 font-semibold mt-0.5">
                          {new Date(sale.createdAt).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
                        </p>
                        {sale.lastError && (
                          <p className="text-[10px] text-rose-500 font-semibold mt-0.5">
                            ⚠ {sale.lastError} ({sale.attempts}x)
                          </p>
                        )}
                      </div>
                      <span className="text-sm font-mono font-semibold text-slate-800 shrink-0">
                        R$ {sale.total.toFixed(2)}
                      </span>
                      <IconButton variant="ghost" size="sm" onClick={() => setDiscardTarget(sale)} title="Descartar venda" aria-label="Descartar venda"
                        className="border-transparent text-slate-400 hover:bg-rose-50 hover:text-rose-600">
                        <Trash2 size={13} />
                      </IconButton>
                    </div>
                  ))
                )}
              </div>

              {/* Discard confirmation */}
              {discardTarget && (
                <div className="px-6 py-4 bg-rose-50 border-t border-rose-200 shrink-0">
                  <p className="text-[11px] font-semibold text-rose-700 mb-2">
                    Descartar venda de R$ {discardTarget.total.toFixed(2)}? Ela NÃO será enviada ao servidor.
                  </p>
                  <div className="flex gap-2">
                    <Button variant="outline" size="lg" className="flex-1" onClick={() => setDiscardTarget(null)}>
                      Cancelar
                    </Button>
                    <Button variant="danger" size="lg" className="flex-1"
                      onClick={async () => {
                        await removePendingSale(discardTarget.localId);
                        setDiscardTarget(null);
                        refreshPendingCount();
                        setPendingSalesList(await getPendingSales());
                      }}>
                      Descartar
                    </Button>
                  </div>
                </div>
              )}

              <div className="px-6 py-4 border-t border-slate-100 shrink-0">
                <Button variant="primary" size="lg" fullWidth className="h-11"
                  onClick={() => syncPendingSales()}
                  disabled={syncing || !isOnline || pendingSalesList.length === 0}
                  iconLeft={<RefreshCw size={13} className={syncing ? "animate-spin" : ""} />}>
                  {syncing ? "Sincronizando..." : isOnline ? "Sincronizar Agora" : "Sem Conexão"}
                </Button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Receipt Modal */}
      <AnimatePresence>
        {showReceipt && completedSale && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 bg-slate-900/70 backdrop-blur-sm z-[300]"
              onClick={() => setShowReceipt(false)} />
            <motion.div
              initial={{ y: "100%", opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: "100%", opacity: 0 }}
              transition={{ type: "spring", damping: 32, stiffness: 300 }}
              className="fixed inset-x-0 bottom-0 sm:inset-auto sm:top-1/2 sm:left-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 z-[301] w-full sm:w-[440px] bg-white sm:rounded-lg rounded-t-lg shadow-sm flex flex-col overflow-hidden max-h-[92dvh] sm:max-h-[90vh]">

              {/* drag handle */}
              <div className="shrink-0 flex justify-center pt-3 pb-0 sm:hidden">
                <div className="w-10 h-1 rounded-full bg-emerald-300/60" />
              </div>

              {/* Success header */}
              <div className="shrink-0 bg-gradient-to-br from-emerald-500 to-emerald-700 px-5 pt-4 pb-5 text-white relative overflow-hidden">
                <div className="absolute inset-0 opacity-[0.07]">
                  <div className="absolute -top-6 -right-6 w-40 h-40 bg-white rounded-full" />
                  <div className="absolute -bottom-10 -left-6 w-56 h-56 bg-white rounded-full" />
                </div>
                <div className="relative flex items-start justify-between">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1.5">
                      <div className="w-5 h-5 rounded-full bg-white/20 flex items-center justify-center">
                        <CheckCircle2 size={14} className="text-white" />
                      </div>
                      <span className="text-[11px] font-semibold text-emerald-100">
                        {completedSale.offline ? "Venda Salva — Offline" : "Venda Confirmada"}
                      </span>
                    </div>
                    <p className="text-3xl font-mono font-semibold leading-none">R$ {completedSale.total.toFixed(2)}</p>
                    <p className="text-[11px] text-emerald-200 font-semibold mt-1.5">
                      {completedSale.offline ? "Sincroniza ao reconectar" : `#${String(completedSale.orderId).padStart(5, "0")}`} · {completedSale.customerName || "Consumidor Final"}
                    </p>
                    {completedSale.sellerName && (
                      <p className="text-[11px] text-emerald-300 font-medium mt-0.5">Vendedor: {completedSale.sellerName}</p>
                    )}
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {completedSale.change > 0 && (
                        <div className="inline-flex items-center gap-1 bg-white/20 rounded-lg px-2.5 py-1">
                          <Banknote size={11} className="text-emerald-200" />
                          <span className="text-[11px] font-semibold text-white">Troco R$ {completedSale.change.toFixed(2)}</span>
                        </div>
                      )}
                      {completedSale.rewardApplied && (
                        <div className="inline-flex items-center gap-1 bg-violet-400/20 rounded-lg px-2.5 py-1">
                          <Gift size={11} className="text-violet-300" />
                          <span className="text-[11px] font-semibold text-violet-200">{completedSale.rewardApplied}</span>
                        </div>
                      )}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {completedSale.payments.map((p, i) => {
                        const brand = (p.method === "debit" || p.method === "credit") && p.cardBrand !== "other" ? ` ${p.cardBrand.toUpperCase()}` : "";
                        const inst  = p.method === "credit" && p.installments > 1 ? ` ${p.installments}×` : "";
                        return (
                          <div key={i} className="inline-flex items-center gap-1 bg-white/15 rounded-lg px-2 py-1">
                            <span className="text-[10px] font-semibold text-emerald-100">{PM_LABEL[p.method]}{brand}{inst}</span>
                            <span className="text-[10px] font-mono font-semibold text-white">R$ {Number(p.amount).toFixed(2)}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  <IconButton onClick={() => setShowReceipt(false)} aria-label="Fechar"
                    className="ml-3 h-9 w-9 border-transparent bg-white/15 text-white hover:bg-white/25 hover:text-white">
                    <X size={16} />
                  </IconButton>
                </div>
                <div className="relative mt-3 flex gap-2 overflow-x-auto scrollbar-none pb-0.5 -mx-1 px-1">
                  {completedSale.items.map((item, idx) => (
                    <div key={idx} className="shrink-0 flex items-center gap-1.5 bg-white/15 rounded-lg px-2.5 py-1.5">
                      {item.image_url ? <img src={item.image_url} className="w-5 h-5 rounded object-cover shrink-0" alt={item.name} /> : <Package size={12} className="text-emerald-200 shrink-0" />}
                      <span className="text-[11px] font-semibold text-white truncate max-w-[80px]">{item.name}</span>
                      <span className="text-[11px] font-semibold text-emerald-200">×{item.quantity}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Receipt actions */}
              <div className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-2">
                <p className="text-[10px] font-semibold text-slate-400 pb-1">Emitir Comprovante</p>

                <button onClick={() => { setPrintError(null); printThermalReceipt(completedSale); }}
                  className="w-full flex items-center gap-3.5 h-16 bg-slate-50 hover:bg-slate-100 active:scale-[0.98] border border-slate-200 rounded-lg px-4 transition-all group">
                  <div className="w-10 h-10 bg-slate-900 rounded-lg flex items-center justify-center shrink-0 group-hover:bg-blue-600 transition-colors">
                    <Printer size={17} className="text-white" />
                  </div>
                  <div className="text-left flex-1 min-w-0">
                    <p className="text-[12px] font-semibold text-slate-900">Nota Térmica</p>
                    <p className="text-[11px] text-slate-400 font-medium">Impressão 80mm para bobina</p>
                  </div>
                  <ChevronRight size={15} className="text-slate-300 group-hover:text-slate-500 shrink-0" />
                </button>

                {completedSale.payments.some((p) => p.method === "crediario") && (
                  <button onClick={() => handleGenerateBooklet(completedSale)} disabled={generatingBooklet}
                    className="w-full flex items-center gap-3.5 h-16 bg-slate-50 hover:bg-slate-100 active:scale-[0.98] disabled:opacity-60 border border-slate-200 rounded-lg px-4 transition-all group">
                    <div className="w-10 h-10 bg-amber-600 rounded-lg flex items-center justify-center shrink-0 group-hover:bg-amber-700 transition-colors">
                      {generatingBooklet ? <Loader2 size={17} className="text-white animate-spin" /> : <FileText size={17} className="text-white" />}
                    </div>
                    <div className="text-left flex-1 min-w-0">
                      <p className="text-[12px] font-semibold text-slate-900">Gerar Carnê</p>
                      <p className="text-[11px] text-slate-400 font-medium">Imprime um canhoto por parcela</p>
                    </div>
                    <ChevronRight size={15} className="text-slate-300 group-hover:text-slate-500 shrink-0" />
                  </button>
                )}

                {window.boxsysDesktop?.openCashDrawer && (
                  <button onClick={handleOpenCashDrawer}
                    className="w-full flex items-center gap-3.5 h-16 bg-slate-50 hover:bg-slate-100 active:scale-[0.98] border border-slate-200 rounded-lg px-4 transition-all group">
                    <div className="w-10 h-10 bg-amber-500 rounded-lg flex items-center justify-center shrink-0 group-hover:bg-amber-600 transition-colors">
                      <Banknote size={17} className="text-white" />
                    </div>
                    <div className="text-left flex-1 min-w-0">
                      <p className="text-[12px] font-semibold text-slate-900">Abrir Gaveta</p>
                      <p className="text-[11px] text-slate-400 font-medium">Acionar gaveta de dinheiro (F4)</p>
                    </div>
                    <ChevronRight size={15} className="text-slate-300 group-hover:text-slate-500 shrink-0" />
                  </button>
                )}

                {printError && (
                  <div className="bg-rose-50 border border-rose-200 rounded-lg px-4 py-3 text-[11px] font-semibold text-rose-600">
                    {printError}
                  </div>
                )}

                <button onClick={() => printViaIframe(buildPDFHtml(completedSale), 600)}
                  className="w-full flex items-center gap-3.5 h-16 bg-slate-50 hover:bg-slate-100 active:scale-[0.98] border border-slate-200 rounded-lg px-4 transition-all group">
                  <div className="w-10 h-10 bg-blue-600 rounded-lg flex items-center justify-center shrink-0 group-hover:bg-blue-700 transition-colors">
                    <FileText size={17} className="text-white" />
                  </div>
                  <div className="text-left flex-1 min-w-0">
                    <p className="text-[12px] font-semibold text-slate-900">PDF Completo</p>
                    <p className="text-[11px] text-slate-400 font-medium">Nota detalhada em A4</p>
                  </div>
                  <ChevronRight size={15} className="text-slate-300 group-hover:text-slate-500 shrink-0" />
                </button>

                <button onClick={() => {
                  const next = !showPhoneInput;
                  setShowPhoneInput(next);
                  if (next && waBotConnected === null) {
                    fetch("/api/whatsapp/connection-status", { headers: { Authorization: `Bearer ${token}` } })
                      .then((r) => r.json())
                      .then((d) => setWaBotConnected(Boolean(d?.connected)))
                      .catch(() => setWaBotConnected(false));
                  }
                }}
                  className={cn(
                    "w-full flex items-center gap-3.5 h-16 border rounded-lg px-4 transition-all group",
                    showPhoneInput ? "bg-emerald-50 border-emerald-200" : "bg-slate-50 hover:bg-slate-100 active:scale-[0.98] border-slate-200"
                  )}>
                  <div className={cn("w-10 h-10 rounded-lg flex items-center justify-center shrink-0 transition-colors", showPhoneInput ? "bg-emerald-600" : "bg-emerald-500 group-hover:bg-emerald-600")}>
                    <MessageCircle size={17} className="text-white" />
                  </div>
                  <div className="text-left flex-1 min-w-0">
                    <p className="text-[12px] font-semibold text-slate-900">Enviar WhatsApp</p>
                    <p className="text-[11px] text-slate-400 font-medium">Abre WhatsApp Web com comprovante</p>
                  </div>
                  <ChevronDown size={15} className={cn("shrink-0 transition-transform text-slate-300", showPhoneInput ? "rotate-180 text-emerald-500" : "group-hover:text-slate-500")} />
                </button>
                <AnimatePresence>
                  {showPhoneInput && (
                    <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                      {waBotConnected && !completedSale.offline && (
                        <label className="mt-2 flex items-center gap-3 rounded-lg border border-emerald-100 bg-emerald-50/70 px-3 py-2.5 cursor-pointer select-none">
                          <input type="checkbox" checked={sendWarrantyWithReceipt}
                            onChange={(e) => { setSendWarrantyWithReceipt(e.target.checked); setWaSent(false); setWaSentWarranty(false); setWaSendError(null); }}
                            className="h-4 w-4 rounded border-emerald-300 text-emerald-600 focus:ring-emerald-500" />
                          <span className="min-w-0">
                            <span className="block text-[11px] font-semibold text-emerald-800">Enviar garantia junto</span>
                            <span className="block text-[10px] font-medium text-emerald-700">Envia comprovante e certificado de garantia em PDFs separados.</span>
                          </span>
                        </label>
                      )}
                      <div className="flex gap-2 pt-1">
                        <div className="relative flex-1">
                          <Phone className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                          <input type="tel" placeholder={WHATSAPP_PLACEHOLDER}
                            className="w-full pl-9 pr-4 h-11 bg-white border border-emerald-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 text-[13px] font-medium text-slate-700 placeholder:text-slate-400 transition-all"
                            value={whatsappPhone} onChange={(e) => { setWhatsappPhone(maskBrWhatsapp(e.target.value)); setWaSent(false); setWaSendError(null); }} />
                        </div>
                        {waBotConnected && !completedSale.offline ? (
                          <button onClick={handleSendWhatsappDocument}
                            disabled={whatsappPhone.replace(/\D/g, "").length < 10 || waSending}
                            className="h-11 px-4 bg-emerald-600 disabled:bg-slate-200 disabled:text-slate-400 text-white rounded-lg font-semibold text-[11px] flex items-center gap-2 transition-all hover:bg-emerald-700 disabled:cursor-not-allowed shrink-0">
                            {waSending ? <Loader2 size={14} className="animate-spin" /> : <MessageCircle size={14} />}
                            {waSending ? "Enviando..." : "Enviar PDF"}
                          </button>
                        ) : (
                          <button onClick={() => {
                            const cleaned = whatsappPhone.replace(/\D/g, "");
                            const full = cleaned.startsWith("55") ? cleaned : `55${cleaned}`;
                            window.open(`https://wa.me/${full}?text=${encodeURIComponent(buildWhatsAppText(completedSale))}`, "_blank", "noopener,noreferrer");
                          }}
                            disabled={whatsappPhone.replace(/\D/g, "").length < 10}
                            className="h-11 px-4 bg-emerald-600 disabled:bg-slate-200 disabled:text-slate-400 text-white rounded-lg font-semibold text-[11px] flex items-center gap-2 transition-all hover:bg-emerald-700 disabled:cursor-not-allowed shrink-0">
                            <MessageCircle size={14} /> Enviar
                          </button>
                        )}
                      </div>
                      {waBotConnected === false && (
                        <p className="text-[10px] text-slate-400 font-medium pt-1.5 px-1">
                          Bot do WhatsApp não conectado — abrindo link manual (só texto, sem o PDF anexado).
                        </p>
                      )}
                      {waSendError && (
                        <p className="text-[10px] text-rose-600 font-semibold pt-1.5 px-1">{waSendError}</p>
                      )}
                      {waSent && (
                        <p className="text-[10px] text-emerald-600 font-semibold pt-1.5 px-1">{waSentWarranty ? "Comprovante e garantia enviados pelo WhatsApp!" : "Comprovante enviado pelo WhatsApp!"}</p>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* NFC-e — opcional, por isso fica por último: a emissão fiscal não é parte
                    do fluxo principal de comprovante (cupom/PDF/WhatsApp acima) */}
                <div className="border-t border-slate-100 pt-3 mt-1">
                  {!completedSale.offline && !nfceInvoice && (
                    <Button variant="primary" size="lg" fullWidth onClick={handleEmitNfce} disabled={nfceRetrying} loading={nfceRetrying}
                      iconLeft={<FileText size={14} />}>
                      {nfceRetrying ? "Iniciando emissão..." : "Emitir Nota Fiscal (NFC-e)"}
                    </Button>
                  )}
                  {!completedSale.offline && nfceInvoice && (
                    <div className={cn(
                      "w-full flex items-center gap-3.5 rounded-lg px-4 py-3 border",
                      nfceInvoice?.status === "authorized" ? "bg-emerald-50 border-emerald-200"
                        : nfceInvoice?.status === "rejected" || nfceInvoice?.status === "error" ? "bg-rose-50 border-rose-200"
                        : "bg-blue-50 border-blue-200",
                    )}>
                      {(nfceInvoice.status === "pending" || nfceInvoice.status === "processing") && (
                        <>
                          <Loader2 size={18} className="text-blue-500 animate-spin shrink-0" />
                          <div className="flex-1 min-w-0">
                            <p className="text-[11px] font-semibold text-blue-700">Emitindo nota fiscal...</p>
                            <p className="text-[11px] text-blue-500 font-medium">Aguardando autorização da SEFAZ-SP</p>
                          </div>
                        </>
                      )}
                      {nfceInvoice?.status === "authorized" && (
                        <>
                          <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
                          <div className="flex-1 min-w-0">
                            <p className="text-[11px] font-semibold text-emerald-700">NFC-e autorizada</p>
                            <p className="text-[11px] text-emerald-600 font-medium truncate">Protocolo {nfceInvoice.protocol}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => { downloadAuthenticatedFile(`/api/nfce/${completedSale.orderId}/danfe`, `danfe-${nfceInvoice?.access_key ?? completedSale.orderId}.pdf`).catch((e) => window.alert(e instanceof Error ? e.message : "Não foi possível abrir o DANFE.")); }}
                            className="shrink-0 h-9 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-semibold flex items-center gap-1.5 transition-all"
                          >
                            <FileText size={13} /> DANFE
                          </button>
                        </>
                      )}
                      {(nfceInvoice?.status === "rejected" || nfceInvoice?.status === "error") && (
                        <>
                          <X size={18} className="text-rose-600 shrink-0" />
                          <div className="flex-1 min-w-0">
                            <p className="text-[11px] font-semibold text-rose-700">Falha na emissão</p>
                            <p className={cn("text-[11px] text-rose-500 font-medium", !isNfceDocumentProblem(nfceInvoice) && "truncate")}>{nfceInvoice.rejection_reason || "Erro desconhecido"}</p>
                            {isNfceDocumentProblem(nfceInvoice) && (
                              <Button variant="primary" size="sm" className="mt-2" onClick={() => setFixDocOpen(true)} iconLeft={<Pencil size={12} />}>
                                Corrigir CPF/CNPJ
                              </Button>
                            )}
                          </div>
                          <Button variant="danger" size="lg" className="shrink-0" onClick={handleRetryNfce} disabled={nfceRetrying} loading={nfceRetrying}
                            iconLeft={<RefreshCw size={13} />}>
                            Tentar de novo
                          </Button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className="shrink-0 p-4 pt-2 border-t border-slate-100">
                <Button variant="outline" size="lg" fullWidth className="h-12" onClick={() => setShowReceipt(false)}>
                  Fechar · Nova Venda
                </Button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* CPF/CNPJ da NFC-e recusada: corrige e reemite sem refazer a venda */}
      <NfceDocumentModal
        open={fixDocOpen}
        orderId={completedSale?.orderId ?? null}
        reason={nfceInvoice?.rejection_reason}
        zIndex={700}
        onClose={() => setFixDocOpen(false)}
        onSaved={() => handleRetryNfce()}
      />

      {crediarioReceipt && (
        <DebtPaymentReceiptModal receipt={crediarioReceipt} tenant={tenantRaw ?? { name: tenantName, document: tenantDocument }} onClose={() => setCrediarioReceipt(null)} />
      )}

      {/* ── CREDIÁRIO (consulta + pagamento parcial) ────────────────────────── */}
      <AnimatePresence>
        {showCrediarioModal && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              onClick={() => setShowCrediarioModal(false)}
              className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[500]" />
            <motion.div initial={{ x: "100%" }} animate={{ x: 0 }} exit={{ x: "100%" }}
              transition={{ type: "spring", damping: 26, stiffness: 200 }}
              className="fixed inset-y-0 right-0 w-full max-w-md bg-white z-[510] shadow-sm flex flex-col">
              <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 shrink-0">
                <div>
                  <h2 className="font-semibold text-slate-900 text-[15px]">Crediário</h2>
                  <p className="text-[11px] text-slate-500">Consultar e pagar dívidas de um cliente</p>
                </div>
                <IconButton variant="ghost" onClick={() => setShowCrediarioModal(false)} aria-label="Fechar" className="h-9 w-9"><X size={18} /></IconButton>
              </div>

              <div className="p-4 border-b border-slate-100 shrink-0">
                <Input value={crediarioSearch} onChange={(e) => setCrediarioSearch(e.target.value)}
                  placeholder="Buscar cliente por nome ou telefone..." aria-label="Buscar cliente" iconLeft={<Search size={13} />} />
                {crediarioFilteredCustomers.length > 0 && !crediarioCustomer && (
                  <div className="mt-2 border border-slate-200 rounded-lg overflow-hidden max-h-40 overflow-y-auto">
                    {crediarioFilteredCustomers.slice(0, 8).map((c) => (
                      <button key={c.id} onClick={() => { loadCrediarioCustomer(c); setCrediarioSearch(""); setCrediarioBulkOpen(false); }}
                        className="w-full text-left px-3 py-2 hover:bg-slate-50 text-[12px] font-semibold text-slate-700 border-b border-slate-50 last:border-0">
                        {c.name} {c.phone && <span className="text-slate-400 font-normal">· {c.phone}</span>}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
                {!crediarioCustomer ? (
                  <div className="h-full flex flex-col items-center justify-center text-slate-300 gap-3 py-16">
                    <Wallet size={36} strokeWidth={1} />
                    <p className="text-[11px] font-semibold text-slate-400">Busque um cliente para ver suas dívidas</p>
                  </div>
                ) : crediarioLoading ? (
                  <div className="flex items-center justify-center h-32"><Loader2 size={20} className="animate-spin text-slate-300" /></div>
                ) : (
                  <>
                    <div className="flex items-center justify-between bg-gradient-to-r from-blue-50 to-slate-50 rounded-lg px-4 py-3 border border-blue-100 shadow-sm">
                      <div>
                        <p className="text-[12px] font-semibold text-slate-800">{crediarioCustomer.name}</p>
                        <p className="text-[11px] text-slate-400">{crediarioCustomer.phone}</p>
                      </div>
                      <Button variant="ghost" size="lg" onClick={() => { setCrediarioCustomer(null); setCrediarioDebts([]); setCrediarioBulkOpen(false); }}>Trocar</Button>
                    </div>
                    {crediarioBulkOpen ? (
                      <CrediarioBulkPay
                        customer={crediarioCustomer}
                        debts={crediarioDebts}
                        token={localStorage.getItem("token") || ""}
                        cardFees={cardFees}
                        maxInstallments={maxInstallments}
                        enabledBrands={enabledBrands}
                        pmLabel={PM_LABEL}
                        busy={crediarioPaying !== null || crediarioPayingInstallmentId !== null}
                        onCancel={() => setCrediarioBulkOpen(false)}
                        notice={crediarioBulkNotice}
                        onPaid={(receipt, allPaid, notice) => { setCrediarioReceipt(receipt); setCrediarioBulkNotice(notice ?? ""); if (allPaid) setCrediarioBulkOpen(false); void loadCrediarioCustomer(crediarioCustomer); }}
                      />
                    ) : crediarioDebts.filter((d) => d.status === "open").length === 0 ? (
                      <div className="text-center py-10 text-[11px] font-semibold text-emerald-600">Sem dívidas em aberto ✓</div>
                    ) : (
                      <>
                      {crediarioDebts.filter((d) => d.status === "open").length >= 2 && (
                        <Button variant="outline" size="lg" fullWidth onClick={() => { setCrediarioBulkNotice(""); setCrediarioBulkOpen(true); }}>
                          Receber várias de uma vez ({crediarioDebts.filter((d) => d.status === "open").length} dívidas · R$ {crediarioDebts.filter((d) => d.status === "open").reduce((sum, d) => sum + Number(d.amount) - Number(d.amount_paid), 0).toFixed(2)})
                        </Button>
                      )}
                      {crediarioDebts.filter((d) => d.status === "open").map((d) => {
                        const remaining = Number(d.amount) - Number(d.amount_paid);
                        const isExpanded = crediarioExpandedId === d.id;
                        return (
                          <div key={d.id} className="rounded-lg border border-slate-200 overflow-hidden">
                            <div className="p-3">
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  {d.order && (
                                    <button onClick={() => setCrediarioExpandedId(isExpanded ? null : d.id)} className="text-slate-400 hover:text-slate-700 shrink-0">
                                      {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                                    </button>
                                  )}
                                  <p className="text-[12px] font-semibold text-slate-700 truncate">{d.description}</p>
                                </div>
                                <span className="text-[11px] font-mono font-semibold text-slate-800 shrink-0">R$ {remaining.toFixed(2)}</span>
                              </div>
                              {Number(d.amount_paid) > 0 && (
                                <p className="text-[11px] text-emerald-600 font-semibold mt-0.5">
                                  Pago: R$ {Number(d.amount_paid).toFixed(2)} de R$ {Number(d.amount).toFixed(2)}
                                </p>
                              )}
                              {d.due_date && (!d.installments || d.installments.length <= 1) && (
                                <p className="text-[11px] text-amber-600 font-semibold mt-0.5">Vencimento: {new Date(d.due_date).toLocaleDateString("pt-BR")}</p>
                              )}
                              {d.installments && d.installments.length > 1 ? (
                                <div className="mt-2 space-y-1.5">
                                  {d.installments.map((inst) => {
                                    const instRemaining = Number(inst.amount) - Number(inst.amount_paid);
                                    const instOverdue = inst.status === "open" && new Date(inst.due_date) < new Date();
                                    const instOpen = inst.status === "open";
                                    const instSuggestedInterest = instOverdue
                                      ? suggestedInterest(instRemaining, inst.due_date, crediarioInterestRate, crediarioGraceDays)
                                      : 0;
                                    return (
                                      <div key={inst.id} className={cn(
                                        "rounded-lg border p-3",
                                        inst.status === "paid" ? "bg-emerald-50 border-emerald-200" : instOverdue ? "bg-red-50 border-red-200" : "bg-slate-50 border-slate-200"
                                      )}>
                                        <div className="flex items-center justify-between gap-2">
                                          <div className="min-w-0">
                                            <p className="text-[11px] font-semibold text-slate-700">Parcela {inst.number}/{d.installments!.length}</p>
                                            <p className={cn("text-[10px] font-semibold", instOverdue ? "text-red-500" : "text-slate-400")}>
                                              Vence {new Date(inst.due_date).toLocaleDateString("pt-BR")}{instOverdue && " (vencida)"}
                                            </p>
                                          </div>
                                          {instOpen ? (
                                            <span className="text-[11px] font-mono font-semibold text-slate-700 shrink-0">R$ {instRemaining.toFixed(2)}</span>
                                          ) : (
                                            <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                                          )}
                                        </div>
                                        {instOpen && (
                                          <>
                                            <div className="mt-1.5">
                                              <PaymentSegmentsEditor
                                                segments={crediarioInstallmentPaySegments[inst.id] ?? [newPaymentSegment()]}
                                                onChange={(segs) => setCrediarioInstallmentPaySegments((prev) => ({ ...prev, [inst.id]: segs }))}
                                                cardFees={cardFees}
                                                maxInstallments={maxInstallments}
                                                enabledBrands={enabledBrands}
                                                totalToPay={instRemaining}
                                                allowPartial
                                              />
                                            </div>
                                            {crediarioInstallmentPayError[inst.id] && (
                                              <p className="text-[10px] font-semibold text-red-600 mt-1">{crediarioInstallmentPayError[inst.id]}</p>
                                            )}
                                            <Button variant="success" size="lg" fullWidth className="mt-2" onClick={() => handlePayInstallment(d, inst)}
                                              disabled={crediarioPaying !== null || crediarioPayingInstallmentId !== null} loading={crediarioPayingInstallmentId === inst.id}>
                                              Confirmar pagamento
                                            </Button>
                                            {instSuggestedInterest > 0 && (
                                              <div className="flex items-center justify-between gap-2 mt-1.5 pt-1.5 border-t border-red-200">
                                                <p className="text-[10px] text-red-600 font-semibold">Juros sugerido: R$ {instSuggestedInterest.toFixed(2)}</p>
                                                <Button variant="danger" size="lg" className="shrink-0" onClick={() => handleApplyInterest(d, inst, instSuggestedInterest)}
                                                  disabled={crediarioApplyingInterestId === inst.id} loading={crediarioApplyingInterestId === inst.id}>
                                                  Aplicar juros
                                                </Button>
                                              </div>
                                            )}
                                          </>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              ) : (
                                <>
                                  <div className="mt-2">
                                    <PaymentSegmentsEditor
                                      segments={crediarioPaySegments[d.id] ?? [newPaymentSegment()]}
                                      onChange={(segs) => setCrediarioPaySegments((prev) => ({ ...prev, [d.id]: segs }))}
                                      cardFees={cardFees}
                                      maxInstallments={maxInstallments}
                                      enabledBrands={enabledBrands}
                                      totalToPay={remaining}
                                      allowPartial
                                    />
                                  </div>
                                  {crediarioPayError[d.id] && (
                                    <p className="text-[10px] font-semibold text-red-600 mt-1">{crediarioPayError[d.id]}</p>
                                  )}
                                  <Button variant="success" size="lg" fullWidth className="mt-2" onClick={() => handlePayCrediarioDebt(d)}
                                    disabled={crediarioPaying !== null || crediarioPayingInstallmentId !== null} loading={crediarioPaying === d.id}>
                                    Confirmar pagamento
                                  </Button>
                                </>
                              )}
                            </div>
                            {isExpanded && d.order && (
                              <div className="px-3.5 pb-3.5 pt-2 space-y-1 bg-slate-50/80 border-t border-slate-100">
                                {d.order.items.map((it) => (
                                  <div key={it.id} className="flex justify-between text-[11px] text-slate-600 pt-2">
                                    <span>{it.product?.name ?? `Item #${it.id}`} × {it.quantity}</span>
                                    <span className="font-mono">R$ {(Number(it.unit_price) * it.quantity).toFixed(2)}</span>
                                  </div>
                                ))}
                                {(d.payments?.length ?? 0) > 0 && (
                                  <div className="pt-2 mt-2 border-t border-slate-200">
                                    <p className="text-[10px] font-semibold text-slate-400 mb-1">Pagamentos registrados</p>
                                    {d.payments!.map((payment) => <div key={payment.id} className="flex justify-between text-[11px] text-slate-600 py-0.5"><span>{PM_LABEL[(payment.payment_method as PaymentMethod) ?? "money"]} · {new Date(payment.paid_at).toLocaleDateString("pt-BR")}</span><span className="font-mono font-semibold text-emerald-600">R$ {Number(payment.amount).toFixed(2)}</span></div>)}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                      </>
                    )}
                  </>
                )}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* ── CONSULTAR CLIENTE ────────────────────────────────────────────────── */}
      <AnimatePresence>
        {showCustomerLookup && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              onClick={() => setShowCustomerLookup(false)}
              className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[500]" />
            <motion.div initial={{ x: "100%" }} animate={{ x: 0 }} exit={{ x: "100%" }}
              transition={{ type: "spring", damping: 26, stiffness: 200 }}
              className="fixed inset-y-0 right-0 w-full max-w-md bg-white z-[510] shadow-xl flex flex-col overflow-hidden">
              <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 shrink-0">
                <div>
                  <h2 className="font-semibold text-slate-900 text-[15px]">Consultar Cliente</h2>
                  <p className="text-[12px] text-slate-500">Buscar cadastro e usar nesta venda</p>
                </div>
                <div className="flex items-center gap-1">
                  <Button variant="primary" size="lg" iconLeft={<UserPlus size={12} />}
                    onClick={() => {
                      setNcName(customerLookupSearch); setNcPhone(""); setNcDoc(""); setNcEmail(""); setNcAddr(""); setNcBirth(""); setNcCredit(""); setNcNotes(""); setNcRisk(false); setNcRiskReason("");
                      setShowCustomerLookup(false); setShowNewCustomer(true);
                    }}>
                    Novo
                  </Button>
                  <IconButton variant="ghost" onClick={() => setShowCustomerLookup(false)} aria-label="Fechar" className="h-9 w-9"><X size={18} /></IconButton>
                </div>
              </div>
              <div className="p-4 border-b border-slate-100 shrink-0 space-y-2">
                <Input value={customerLookupSearch} onChange={(e) => setCustomerLookupSearch(e.target.value)}
                  placeholder="Buscar por nome ou telefone..." autoFocus aria-label="Buscar cliente" iconLeft={<Search size={13} />} />
                <Button variant="outline" size="lg" fullWidth iconLeft={<UserPlus size={13} />}
                  className="border-dashed border-blue-300 bg-blue-50 text-blue-600 hover:border-blue-400 hover:bg-blue-100 hover:text-blue-700"
                  onClick={() => {
                    setNcName(customerLookupSearch); setNcPhone(""); setNcDoc(""); setNcEmail(""); setNcAddr(""); setNcBirth(""); setNcCredit(""); setNcNotes(""); setNcRisk(false); setNcRiskReason("");
                    setShowCustomerLookup(false); setShowNewCustomer(true);
                  }}>
                  Cadastrar novo cliente
                </Button>
              </div>
              <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
                {customerLookupFiltered.length === 0 ? (
                  <div className="py-10 text-center text-[13px] font-medium text-slate-400">Nenhum cliente encontrado</div>
                ) : (
                  customerLookupFiltered.slice(0, 50).map((c) => (
                    <div key={c.id} className="flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2.5 transition-colors hover:border-blue-300 hover:bg-blue-50/40">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[13px] font-bold text-slate-600">
                        {(c.name || "?").trim().charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[14px] font-semibold text-slate-800">{c.name}</p>
                        {c.phone && <p className="truncate text-[12px] text-slate-500">{c.phone}</p>}
                      </div>
                      <Button variant="primary" size="lg" className="h-9 shrink-0 px-4"
                        onClick={() => { setSelectedCustomerId(c.id); setCustomerName(c.name); setShowCustomerLookup(false); }}>
                        Usar
                      </Button>
                    </div>
                  ))
                )}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* ── CONSULTAR CONSIGNADO ─────────────────────────────────────────────── */}
      <AnimatePresence>
        {showConsignmentLookup && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              onClick={() => setShowConsignmentLookup(false)}
              className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[500]" />
            <motion.div initial={{ x: "100%" }} animate={{ x: 0 }} exit={{ x: "100%" }}
              transition={{ type: "spring", damping: 26, stiffness: 200 }}
              className="fixed inset-y-0 right-0 w-full max-w-sm bg-white z-[510] shadow-sm flex flex-col">
              <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 shrink-0">
                <div>
                  <h2 className="font-semibold text-slate-900 text-[15px]">Consultar Consignado</h2>
                  <p className="text-[11px] text-slate-500">Buscar sacolas por cliente ou número</p>
                </div>
                <IconButton variant="ghost" onClick={() => setShowConsignmentLookup(false)} aria-label="Fechar" className="h-9 w-9"><X size={18} /></IconButton>
              </div>
              <div className="p-4 border-b border-slate-100 shrink-0">
                <Input value={consignmentSearch}
                  onChange={(e) => setConsignmentSearch(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") searchConsignments(); }}
                  placeholder="Buscar por cliente ou número..." autoFocus
                  aria-label="Buscar consignado"
                  iconLeft={<Search size={13} />} />
              </div>
              <div className="flex-1 overflow-y-auto p-3 space-y-2">
                {consignmentLoading ? (
                  <div className="flex items-center justify-center h-32"><Loader2 size={20} className="animate-spin text-slate-300" /></div>
                ) : consignmentResults.length === 0 ? (
                  <div className="text-center py-10 text-[11px] font-semibold text-slate-400">Nenhuma sacola encontrada</div>
                ) : (
                  consignmentResults.map((c) => {
                    const isExpanded = consignmentExpandedId === c.id;
                    const overdue = c.status === "aberta" && new Date(c.due_date).getTime() < Date.now();
                    return (
                      <div key={c.id} className="rounded-lg border border-slate-200 overflow-hidden">
                        <button onClick={() => setConsignmentExpandedId(isExpanded ? null : c.id)}
                          className="w-full flex items-center justify-between gap-2 px-3 py-2.5 hover:bg-slate-50 transition-colors text-left">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {isExpanded ? <ChevronDown size={13} className="text-slate-400 shrink-0" /> : <ChevronRight size={13} className="text-slate-400 shrink-0" />}
                            <div className="min-w-0">
                              <p className="text-[12px] font-semibold text-slate-700 truncate">#{String(c.number).padStart(4, "0")} · {c.customer_name}</p>
                              <p className="text-[11px] text-slate-400">{new Date(c.due_date).toLocaleDateString("pt-BR")}</p>
                            </div>
                          </div>
                          <Badge size="sm" className="shrink-0"
                            color={overdue ? "danger" : c.status === "aberta" ? "info" : c.status === "fechada" ? "success" : "default"}>
                            {overdue ? "Atrasada" : c.status}
                          </Badge>
                        </button>
                        {isExpanded && (
                          <div className="px-3 pb-3 pt-0 space-y-1 bg-slate-50 border-t border-slate-100">
                            {c.items.map((it) => (
                              <div key={it.id} className="flex justify-between text-[11px] text-slate-600 pt-2">
                                <span>{it.name} × {it.quantity} {it.resolution !== "pending" && `(${it.resolution === "kept" ? "ficou" : "voltou"})`}</span>
                                <span className="font-mono">R$ {(Number(it.unit_price) * it.quantity).toFixed(2)}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* ── VENDAS ABERTAS (segurar/retomar/cancelar) ───────────────────────── */}
      {/* HeldSalesDrawer usa toast (useToast) pra erros/confirmação — esta página
          não tem um <ToastProvider> global como o AdminDashboard, então envolve só
          aqui; o container do toast é fixed (independe de onde é montado). */}
      <ToastProvider>
        <HeldSalesDrawer
          open={showHeldSalesDrawer}
          onClose={() => setShowHeldSalesDrawer(false)}
          token={token || ""}
          onResume={resumeFromHeldSale}
        />
      </ToastProvider>

      {/* ── HISTÓRICO DE VENDAS (buscar e reimprimir cupom) ─────────────────── */}
      <ToastProvider>
        <SaleHistoryDrawer
          open={showSaleHistoryDrawer}
          onClose={() => setShowSaleHistoryDrawer(false)}
          token={token || ""}
          tenant={tenantRaw}
          isOnline={isOnline}
        />
      </ToastProvider>

      {/* ── ADICIONAR PRODUTO (dentro da etapa de pagamento) ────────────────── */}
      <AnimatePresence>
        {showAddProductModal && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              onClick={() => setShowAddProductModal(false)}
              className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[500]" />
            <motion.div initial={{ x: "100%" }} animate={{ x: 0 }} exit={{ x: "100%" }}
              transition={{ type: "spring", damping: 26, stiffness: 200 }}
              className="fixed inset-y-0 right-0 w-full max-w-sm bg-white z-[510] shadow-sm flex flex-col">
              <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 shrink-0">
                <div>
                  <h2 className="font-semibold text-slate-900 text-[15px]">Adicionar Produto</h2>
                  <p className="text-[11px] text-slate-500">Busque e adicione sem sair do pagamento</p>
                </div>
                <IconButton variant="ghost" onClick={() => setShowAddProductModal(false)} aria-label="Fechar" className="h-9 w-9"><X size={18} /></IconButton>
              </div>
              <div className="p-4 border-b border-slate-100 shrink-0">
                <Input id="pdv-add-product-search" value={addProductSearch} onChange={(e) => setAddProductSearch(e.target.value)}
                  placeholder="Buscar produto por nome, código ou código de barras..." autoFocus
                  aria-label="Buscar produto" iconLeft={<Search size={13} />} />
              </div>
              <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
                {(() => {
                  const q = addProductSearch.trim().toLowerCase();
                  const filtered = products
                    .filter((p) => sellWithoutStockControl || productHasStock(p))
                    .filter((p) => !q
                      || p.name.toLowerCase().includes(q)
                      || (p.sku ?? "").toLowerCase().includes(q)
                      || (p.barcode ?? "").toLowerCase().includes(q))
                    .slice(0, 50);
                  if (filtered.length === 0) {
                    return <div className="text-center py-10 text-[11px] font-semibold text-slate-400">Nenhum produto encontrado</div>;
                  }
                  return filtered.map((p) => (
                    <button key={p.id} onClick={() => { addToCart(p); setShowAddProductModal(false); setAddProductSearch(""); }}
                      className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg border border-slate-100 hover:border-blue-200 hover:bg-blue-50/40 transition-colors text-left">
                      {p.image_url ? (
                        <img src={p.image_url} alt={p.name} className="w-8 h-8 rounded-lg object-contain shrink-0 border border-slate-100 p-0.5 bg-slate-50" />
                      ) : (
                        <div className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
                          <Package size={13} className="text-slate-400" />
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="text-[12px] font-semibold text-slate-700 truncate">{p.name}</p>
                        <p className="text-[11px] text-slate-400">R$ {Number(p.price).toFixed(2)}</p>
                      </div>
                    </button>
                  ));
                })()}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {showCloseCashModal && cashSession && (
        <CloseCashSessionModal
          onCancel={() => setShowCloseCashModal(false)}
          onFinish={() => {
            setShowCloseCashModal(false);
            setCashSession(null);
            cacheSet("cashSession", null);
            if (logoutOnCashClose) handleLogout();
          }}
          onConfirm={async (counted, breakdown, note) => {
            if (!navigator.onLine || cashSession.localId) {
              const localId = crypto.randomUUID();
              await queueCashOp({
                localId,
                type: "cash_close",
                createdAt: new Date().toISOString(),
                sessionId: cashSession.localId ? undefined : cashSession.id,
                sessionLocalId: cashSession.localId,
                countedAmount: counted,
                countedBreakdown: breakdown,
                closingNote: note,
              });
              refreshPendingCount();
              return {
                id: cashSession.id,
                opening_amount: cashSession.opening_amount,
                counted_amount: counted,
                expected_amount: 0,
                difference_amount: 0,
                payment_breakdown: null,
                opened_at: cashSession.opened_at,
                closed_at: new Date().toISOString(),
                pendingSync: true,
              };
            }
            const closed = await apiCloseCashSession(token, cashSession.id, counted, breakdown, note);
            if (printCashCloseReceipt && !closed.pendingSync) {
              buildCashCloseFullReceiptText(tenantName, operatorName, closed, PM_LABEL, token)
                .then((receiptText) => printThermalText(receiptText, "Fechamento de Caixa"))
                .catch(() => {});
            }
            return closed;
          }}
        />
      )}

      <Modal
        open={showNewSellerModal}
        onClose={() => { setShowNewSellerModal(false); setNewSellerName(""); }}
        title="Novo Vendedor"
        size="sm"
        zIndex={600}
        footer={
          <ModalFooter>
            <Button variant="outline" size="lg" onClick={() => { setShowNewSellerModal(false); setNewSellerName(""); }}>Cancelar</Button>
            <Button variant="primary" size="lg" onClick={handleCreateSeller}
              disabled={!newSellerName.trim() || savingNewSeller} loading={savingNewSeller}>
              {savingNewSeller ? "Salvando..." : "Cadastrar"}
            </Button>
          </ModalFooter>
        }
      >
        <div className="space-y-4">
          <Input
            size="lg" label="Nome" type="text" autoFocus value={newSellerName}
            onChange={(e) => setNewSellerName(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") handleCreateSeller(); }}
            placeholder="Nome do vendedor"
          />
          {(() => {
            const suggestions = teamMembers.filter(
              (u) => !sellers.some((s) => s.name.trim().toLowerCase() === u.name.trim().toLowerCase()),
            );
            if (suggestions.length === 0) return null;
            return (
              <div>
                <p className="mb-1.5 text-[11px] text-slate-500">
                  Ou escolha um usuário já cadastrado
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {suggestions.map((u) => (
                    <Button key={u.id} variant="outline" size="lg" onClick={() => setNewSellerName(u.name)}>
                      {u.name}
                    </Button>
                  ))}
                </div>
              </div>
            );
          })()}
        </div>
      </Modal>
    </div>
  );
}

// ─── PAYMENT ROW (memoizado para não perder foco no input) ───────────────────
const PaymentRow = React.memo(function PaymentRow({
  payment: p, idx, total, paidAmount, showRemove, cardFees, maxInstallments, passFeeByMethod, interestFree, enabledBrands, isOnline, onMethodChange, onUpdate, onRemove,
  crediarioEnabled, boletoEnabled, onCrediarioBlocked, onBoletoBlocked, morePaymentMenuFor, onToggleMoreMenu,
}: {
  payment: PaymentEntry; idx: number; total: number; paidAmount: number;
  showRemove: boolean; cardFees: Record<string, number[]>;
  maxInstallments: number;
  passFeeByMethod: Record<string, boolean>;
  interestFree: number;
  enabledBrands: Record<string, boolean>;
  isOnline: boolean;
  onMethodChange: (id: string, m: PaymentMethod) => void;
  onUpdate: (id: string, patch: Partial<PaymentEntry>) => void;
  onRemove: (id: string) => void;
  crediarioEnabled: boolean;
  boletoEnabled: boolean;
  onCrediarioBlocked: () => void;
  onBoletoBlocked: () => void;
  morePaymentMenuFor: string | null;
  onToggleMoreMenu: (id: string) => void;
}) {
  const pdvPay = usePdvPayments();
  const passFeeToCustomer = !!(passFeeByMethod[p.method]);
  const feeRate = p.method === "credit" ? (cardFees[p.cardBrand]?.[p.installments - 1] ?? 0)
               : p.method === "debit"  ? (cardFees[`debit_${p.cardBrand}`]?.[0] ?? 0)
               : p.method === "pix"    ? (cardFees["pix"]?.[0] ?? 0)
               : 0;
  const pAmt    = Number(p.amount) || 0;
  const othersPaid = paidAmount - pAmt;
  const installmentOptions = Array.from({ length: maxInstallments }, (_, i) => i + 1);
  // Filtra bandeiras habilitadas
  const activeBrands = CARD_BRANDS.filter((b) => enabledBrands[b.key] !== false);

  return (
    <div className="rounded-lg p-3 space-y-2.5 bg-white border border-slate-200 shadow-sm">

      {/* Método */}
      <div className="flex items-center gap-2">
        {showRemove && (
          <span className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-semibold shrink-0 bg-slate-100 text-slate-400 border border-slate-200">{idx + 1}</span>
        )}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 flex-1">
          {pdvPay.cardEnabled && (
<button onClick={() => onMethodChange(p.id, p.method === "debit" || !pdvPay.isEnabled("credit") ? "debit" : "credit")}
            title={!isOnline ? "Registro manual — cobrar na maquininha física (sem integração enquanto offline)" : undefined}
            className="relative h-10 rounded-lg border text-[10px] font-semibold transition-all flex flex-col items-center justify-center gap-0.5"
            style={(p.method === "credit" || p.method === "debit")
              ? { background: "#059669", border: "1px solid #059669", color: "white", boxShadow: "0 3px 10px rgba(16,185,129,0.22)" }
              : { background: "#ffffff", border: "1px solid #dbe3ee", color: "#64748b" }}>
            {(p.method === "credit" || p.method === "debit") && <CheckCircle2 size={13} className="absolute top-1.5 right-1.5 text-white/90" />}
            <CreditCard size={13} />
            <span>Cartão</span>
          </button>
)}
          {pdvPay.isEnabled("pix") && (
<button onClick={() => onMethodChange(p.id, "pix")}
            title={!isOnline ? "Registro manual — cliente já pagou via PIX (chave/QR fora do sistema)" : undefined}
            className="relative h-10 rounded-lg border text-[10px] font-semibold transition-all flex flex-col items-center justify-center gap-0.5"
            style={p.method === "pix"
              ? { background: "#2563eb", border: "1px solid #2563eb", color: "white", boxShadow: "0 3px 10px rgba(59,130,246,0.22)" }
              : { background: "#ffffff", border: "1px solid #dbe3ee", color: "#64748b" }}>
            {p.method === "pix" && <CheckCircle2 size={13} className="absolute top-1.5 right-1.5 text-white/90" />}
            <QrCode size={13} />
            <span>{PM_LABEL.pix}</span>
          </button>
)}
          {pdvPay.isEnabled("money") && (
<button onClick={() => onMethodChange(p.id, "money")}
            className="relative h-10 rounded-lg border text-[10px] font-semibold transition-all flex flex-col items-center justify-center gap-0.5"
            style={p.method === "money"
              ? { background: "#2563eb", border: "1px solid #2563eb", color: "white", boxShadow: "0 3px 10px rgba(37,99,235,0.22)" }
              : { background: "#ffffff", border: "1px solid #dbe3ee", color: "#64748b" }}>
            {p.method === "money" && <CheckCircle2 size={13} className="absolute top-1.5 right-1.5 text-white/90" />}
            <Banknote size={13} />
            <span>{PM_LABEL.money}</span>
          </button>
)}
          <div className={cn("relative", !pdvPay.isEnabled("crediario") && !boletoEnabled && "hidden")}>
            <button onClick={(e) => { e.stopPropagation(); onToggleMoreMenu(p.id); }}
              className="relative h-10 w-full rounded-lg border text-[10px] font-semibold transition-all flex flex-col items-center justify-center gap-0.5"
              style={p.method === "crediario"
                ? { background: "#d97706", border: "1px solid #d97706", color: "white", boxShadow: "0 3px 10px rgba(217,119,6,0.22)" }
                : p.method === "boleto"
                ? { background: "#7c3aed", border: "1px solid #7c3aed", color: "white", boxShadow: "0 3px 10px rgba(124,58,237,0.22)" }
                : { background: "#ffffff", border: "1px solid #dbe3ee", color: "#64748b" }}>
              {(p.method === "crediario" || p.method === "boleto") && <CheckCircle2 size={13} className="absolute top-1.5 right-1.5 text-white/90" />}
              <PlusCircle size={13} />
              <span>{p.method === "boleto" ? "Boleto" : "Mais"}</span>
            </button>
            {morePaymentMenuFor === p.id && (
              <div className="absolute z-20 top-full mt-1 right-0 w-40 bg-white border border-slate-200 rounded-lg shadow-sm overflow-hidden">
                {pdvPay.isEnabled("crediario") && (
<button
                  onClick={() => {
                    if (!crediarioEnabled) { onCrediarioBlocked(); return; }
                    onMethodChange(p.id, "crediario");
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2.5 text-[11px] font-semibold text-slate-700 hover:bg-amber-50 transition-colors">
                  <Clock size={13} className="text-amber-600" /> Crediário
                </button>
)}
                {boletoEnabled && (
                  <button
                    onClick={() => {
                      if (!crediarioEnabled) { onBoletoBlocked(); return; }
                      onMethodChange(p.id, "boleto");
                      // à vista é o padrão: vence hoje (o operador ajusta se for parcelado)
                      const d = new Date();
                      const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
                      onUpdate(p.id, { crediarioFirstDueDate: today, crediarioInstallments: 1 });
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2.5 text-[11px] font-semibold text-slate-700 hover:bg-violet-50 transition-colors">
                    <FileText size={13} className="text-violet-600" /> Boleto (à vista ou parcelado)
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
        {showRemove && (
          <button onClick={() => onRemove(p.id)} className="p-1.5 rounded-lg transition-all shrink-0 text-slate-300 hover:text-red-500 hover:bg-red-50">
            <X size={14} />
          </button>
        )}
      </div>

      {/* Boleto (à vista ou parcelado) — funciona como crediário, cobrança por boleto */}
      {p.method === "boleto" && (
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-[10px] font-semibold text-slate-400 mb-1 block">Nº de parcelas (1 = à vista)</label>
            <input type="number" min="1" max="24" step="1"
              className="w-full h-9 px-2 bg-white border border-slate-200 rounded-lg text-[12px] font-mono font-semibold text-slate-800 focus:outline-none focus:border-violet-500"
              value={p.crediarioInstallments}
              onChange={(e) => onUpdate(p.id, { crediarioInstallments: Math.max(1, Number(e.target.value) || 1) })} />
          </div>
          <div>
            <label className="text-[10px] font-semibold text-slate-400 mb-1 block">Vencimento 1º boleto</label>
            <input type="date"
              className="w-full h-9 px-2 bg-white border border-slate-200 rounded-lg text-[12px] font-mono font-semibold text-slate-800 focus:outline-none focus:border-violet-500"
              value={p.crediarioFirstDueDate}
              onChange={(e) => onUpdate(p.id, { crediarioFirstDueDate: e.target.value })} />
          </div>
          {p.crediarioInstallments > 1 && pAmt > 0 && (
            <p className="col-span-2 text-[11px] font-semibold text-violet-600">
              {p.crediarioInstallments}x de R$ {(pAmt / p.crediarioInstallments).toFixed(2)}
            </p>
          )}
          <p className="col-span-2 rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-[11px] font-semibold text-violet-700">
            A venda fica registrada como Boleto e o valor entra na conta do cliente (como crediário), uma parcela por boleto. A receita só entra quando você der baixa em cada parcela.
          </p>
        </div>
      )}

      {/* toggle crédito/débito dentro de "Cartão" */}
      {(p.method === "debit" || p.method === "credit") && (
        <div className="flex bg-slate-100 border border-slate-200 rounded-lg p-0.5 gap-0.5 w-fit">
          {pdvPay.isEnabled("credit") && (
<button onClick={() => onMethodChange(p.id, "credit")}
            className="h-7 px-3 rounded-lg text-[10px] font-semibold transition-all"
            style={p.method === "credit" ? { background: "#059669", color: "white" } : { color: "#94a3b8" }}>
            Crédito
          </button>
)}
          {pdvPay.isEnabled("debit") && (
<button onClick={() => onMethodChange(p.id, "debit")}
            className="h-7 px-3 rounded-lg text-[10px] font-semibold transition-all"
            style={p.method === "debit" ? { background: "#059669", color: "white" } : { color: "#94a3b8" }}>
            Débito
          </button>
)}
        </div>
      )}

      {/* Bandeira */}
      {(p.method === "debit" || p.method === "credit") && activeBrands.length > 0 && (
        <div className={`grid gap-1.5 ${activeBrands.length <= 3 ? "grid-cols-3" : activeBrands.length <= 4 ? "grid-cols-4" : "grid-cols-6"}`}>
          {activeBrands.map(({ key, label, color }) => (
            <button key={key} onClick={() => onUpdate(p.id, { cardBrand: key })}
              className="h-8 rounded-lg text-[10px] font-semibold transition-all"
              style={p.cardBrand === key
                ? { backgroundColor: color, color: "white", border: "1px solid transparent", boxShadow: "0 2px 8px rgba(0,0,0,0.15)" }
                : { background: "#f8fafc", border: "1px solid #e2e8f0", color: "#94a3b8" }}>
              {label}
            </button>
          ))}
        </div>
      )}

      {/* Parcelamento */}
      {p.method === "credit" && (
        <div className={`grid gap-1.5 ${installmentOptions.length <= 4 ? "grid-cols-4" : installmentOptions.length <= 6 ? "grid-cols-6" : "grid-cols-4"}`}>
          {installmentOptions.map((n) => {
            const rate    = cardFees[p.cardBrand]?.[n - 1] ?? 0;
            const refAmt  = Number(p.amount) || total;
            // Se repassa taxa ao cliente: total com taxa / parcelas
            const passes  = isFeePassedToCustomer("credit", n, passFeeByMethod, false, interestFree);
            const semJuros = !passes && passFeeToCustomer && interestFree > 0 && n > 1 && n <= interestFree;
            const totalWithFee = passes && rate > 0 ? refAmt * (1 + rate / 100) : refAmt;
            const perInst = refAmt > 0 ? totalWithFee / n : 0;
            const isSel   = p.installments === n;
            return (
              <button key={n} onClick={() => onUpdate(p.id, { installments: n })}
                className="rounded-lg border transition-all flex flex-col items-center justify-center py-2 gap-0.5"
                style={isSel
                  ? { background: "#059669", border: "1px solid rgba(16,185,129,0.5)", color: "white", boxShadow: "0 3px 8px rgba(16,185,129,0.2)" }
                  : { background: "#f8fafc", border: "1px solid #e2e8f0", color: "#64748b" }}>
                <span className="text-[11px] font-semibold leading-none">{n === 1 ? "1×" : `${n}×`}</span>
                {perInst > 0 && <span className="text-[10px] font-semibold leading-none mt-0.5" style={{ color: isSel ? "rgba(167,243,208,0.95)" : "#94a3b8" }}>{perInst.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</span>}
                {semJuros ? <span className="text-[7px] font-semibold leading-none" style={{ color: isSel ? "rgba(167,243,208,0.9)" : "#059669" }}>sem juros</span> : rate > 0 && <span className="text-[7px] font-semibold leading-none" style={{ color: isSel ? "rgba(167,243,208,0.8)" : passes ? "#3b82f6" : "#cbd5e1" }}>{passes ? `c/ ${rate}%` : `+${rate}%`}</span>}
              </button>
            );
          })}
        </div>
      )}

      {/* Parcelamento do crediário */}
      {p.method === "crediario" && (
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-[10px] font-semibold text-slate-400 mb-1 block">Nº de parcelas</label>
            <input type="number" min="1" max="24" step="1"
              className="w-full h-9 px-2 bg-white border border-slate-200 rounded-lg text-[12px] font-mono font-semibold text-slate-800 focus:outline-none focus:border-amber-500"
              value={p.crediarioInstallments}
              onChange={(e) => onUpdate(p.id, { crediarioInstallments: Math.max(1, Number(e.target.value) || 1) })} />
          </div>
          <div>
            <label className="text-[10px] font-semibold text-slate-400 mb-1 block">Vencimento 1ª parcela</label>
            <input type="date"
              className="w-full h-9 px-2 bg-white border border-slate-200 rounded-lg text-[12px] font-mono font-semibold text-slate-800 focus:outline-none focus:border-amber-500"
              value={p.crediarioFirstDueDate}
              onChange={(e) => onUpdate(p.id, { crediarioFirstDueDate: e.target.value })} />
          </div>
          {p.crediarioInstallments > 1 && pAmt > 0 && (
            <p className="col-span-2 text-[11px] font-semibold text-amber-600">
              {p.crediarioInstallments}x de R$ {(pAmt / p.crediarioInstallments).toFixed(2)}
            </p>
          )}
        </div>
      )}

      {/* Valor recebido + indicadores */}
      {p.method === "money" && idx === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_240px] gap-3">
          <div>
            <label className="text-[12px] font-semibold text-slate-600 mb-1 block">Valor recebido</label>
            <div className="relative">
              <Banknote className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
              <input type="number" min="0" step="0.01" inputMode="decimal"
                placeholder={total > 0 ? total.toFixed(2) : "0,00"}
                className="w-full pl-10 pr-3 h-12 rounded-lg text-[20px] font-mono font-semibold text-slate-800 placeholder:text-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-100 transition-all [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                style={{ border: pAmt > 0 && pAmt < (total - othersPaid) ? "1px solid #fca5a5" : "1px solid #e2e8f0" }}
                value={p.amount}
                onChange={(e) => onUpdate(p.id, { amount: e.target.value })} />
            </div>
            <div className="mt-2 rounded-lg px-3 py-2 bg-emerald-50 border border-emerald-200 flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-600"><Banknote size={12} /> Troco</span>
              <span className={cn("text-[16px] font-mono font-semibold", pAmt > 0 && pAmt >= (total - othersPaid) ? "text-emerald-600" : "text-slate-400")}>
                R$ {(pAmt > 0 ? Math.max(0, pAmt - (total - othersPaid)) : 0).toFixed(2)}
              </span>
            </div>
          </div>
          {/* Teclado numérico — entrada rápida sem depender de teclado físico (uso em monitor pequeno) */}
          <div className="grid grid-cols-3 gap-1.5">
            {["7", "8", "9", "4", "5", "6", "1", "2", "3"].map((d) => (
              <button key={d} type="button"
                onClick={() => onUpdate(p.id, { amount: (p.amount || "") + d })}
                className="h-8 rounded-lg bg-slate-50 border border-slate-200 text-[12px] font-semibold text-slate-700 hover:bg-slate-100 active:scale-95 transition-all">
                {d}
              </button>
            ))}
            <button type="button" onClick={() => onUpdate(p.id, { amount: (p.amount || "").includes(".") ? p.amount : `${p.amount || "0"}.` })}
              className="h-8 rounded-lg bg-slate-50 border border-slate-200 text-[12px] font-semibold text-slate-700 hover:bg-slate-100 active:scale-95 transition-all">
              ,
            </button>
            <button type="button" onClick={() => onUpdate(p.id, { amount: (p.amount || "") + "0" })}
              className="h-8 rounded-lg bg-slate-50 border border-slate-200 text-[12px] font-semibold text-slate-700 hover:bg-slate-100 active:scale-95 transition-all">
              0
            </button>
            <button type="button" onClick={() => onUpdate(p.id, { amount: (p.amount || "").slice(0, -1) })}
              className="h-8 rounded-lg bg-slate-50 border border-slate-200 text-slate-500 hover:bg-red-50 hover:text-red-500 active:scale-95 transition-all flex items-center justify-center">
              <ChevronLeft size={13} />
            </button>
            <button type="button" onClick={() => onUpdate(p.id, { amount: "" })}
              className="h-8 rounded-lg bg-slate-50 border border-slate-200 text-[11px] font-semibold text-slate-500 hover:bg-red-50 hover:text-red-500 active:scale-95 transition-all col-span-1">
              CE
            </button>
            <button type="button" onClick={() => onUpdate(p.id, { amount: total > 0 ? total.toFixed(2) : p.amount })}
              className="h-8 rounded-lg text-[11px] font-semibold text-white active:scale-95 transition-all col-span-2"
              style={{ background: "linear-gradient(135deg,#3b82f6,#1d4ed8)" }}>
              OK
            </button>
          </div>
        </div>
      ) : (
        <div>
          <label className="text-[10px] font-semibold text-slate-400 mb-1 block">
            {p.method === "money" ? "Valor recebido" : "Valor"}
          </label>
          <div className="flex gap-2 items-center">
            <div className="relative flex-1">
              <Banknote className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
              <input type="number" min="0" step="0.01"
                placeholder="Valor"
                className="w-full pl-10 pr-3 h-11 rounded-lg text-[15px] font-mono font-semibold text-slate-800 placeholder:text-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-100 transition-all [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                style={{
                  border: p.method === "money" && pAmt > 0 && pAmt < (total - othersPaid)
                    ? "1px solid #fca5a5" : "1px solid #e2e8f0"
                }}
                value={p.amount}
                onChange={(e) => onUpdate(p.id, { amount: e.target.value })} />
            </div>
            {feeRate > 0 && pAmt > 0 && (
              <div className="rounded-lg px-3 py-2 shrink-0 text-center bg-amber-50 border border-amber-200">
                <p className="text-[10px] font-semibold text-amber-600">Taxa</p>
                <p className="text-[12px] font-mono font-semibold text-amber-700">+R$ {(pAmt * feeRate / 100).toFixed(2)}</p>
              </div>
            )}
            {p.method === "credit" && p.installments > 1 && pAmt > 0 && (
              <div className="rounded-lg px-3 py-2 shrink-0 text-center bg-blue-50 border border-blue-200">
                <p className="text-[10px] font-semibold text-blue-600">{p.installments}×</p>
                <p className="text-[12px] font-mono font-semibold text-blue-700">R$ {(pAmt / p.installments).toFixed(2)}</p>
              </div>
            )}
          </div>
          {p.method === "money" && (
            <div className="mt-1.5 flex items-center justify-between">
              <span className="text-[10px] font-semibold text-slate-400">Troco</span>
              <span className={cn("text-[12px] font-mono font-semibold", pAmt > 0 && pAmt >= (total - othersPaid) ? "text-emerald-600" : "text-slate-400")}>
                R$ {(pAmt > 0 ? Math.max(0, pAmt - (total - othersPaid)) : 0).toFixed(2)}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
});

// ─── CART PANEL (apenas lista + botão ir para pagamento) ──────────────────────
function CartPanel({
  cart, updateQuantity, setQuantityDirect, sellWithoutStockControl, removeFromCart,
  cartServices, setCartServices, onEditService,
  subtotal, discountValue, surchargeValue, feeAmount, total, cartQty,
  onCheckout, canFinish, onClose,
  onHold, holding, canHold, onClear,
}: {
  cart: CartItem[];
  updateQuantity: (id: string, delta: number) => void;
  setQuantityDirect: (id: string, value: number, maxStock?: number) => void;
  sellWithoutStockControl: boolean;
  removeFromCart: (id: string) => void;
  cartServices: ServiceItem[];
  setCartServices: React.Dispatch<React.SetStateAction<ServiceItem[]>>;
  onEditService: (svc: ServiceItem) => void;
  subtotal: number;
  discountValue: number;
  surchargeValue: number;
  feeAmount: number;
  total: number;
  cartQty: number;
  onCheckout: () => void;
  canFinish: boolean;
  onClose?: () => void;
  onHold?: () => void;
  holding?: boolean;
  canHold?: boolean;
  onClear?: () => void;
}) {
  const hasItems = cart.length > 0 || cartServices.length > 0;
  return (
    <>
      {/* Header */}
      <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between shrink-0 bg-slate-950 text-white">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 bg-blue-500/15 border border-blue-400/30 rounded-lg flex items-center justify-center">
            <ShoppingCart size={15} className="text-blue-300" />
          </div>
          <div className="flex items-baseline gap-2">
            <h3 className="text-[15px] font-bold text-white">Carrinho</h3>
            <span className="text-[12px] text-slate-400 font-medium">{cartQty} {cartQty === 1 ? "item" : "itens"}</span>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {onClear && hasItems && (
            <Button variant="outline" size="sm" onClick={onClear} title="Limpar Carrinho" aria-label="Limpar Carrinho"
              iconLeft={<Trash2 size={11} />}
              className="border-white/10 bg-transparent text-slate-300 hover:border-red-400/30 hover:bg-red-500/10 hover:text-red-400">
              <span className="hidden sm:inline">Limpar Carrinho</span>
            </Button>
          )}
          {onClose && (
            <IconButton variant="ghost" size="md" onClick={onClose} aria-label="Fechar carrinho" className="border-transparent text-slate-400 hover:bg-white/10 hover:text-white">
              <X size={18} />
            </IconButton>
          )}
        </div>
      </div>

      {/* Items — linhas compactas: miniatura, nome, variação, quantidade e total na mesma linha */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-2 bg-slate-50 pdv-scroll-light">
        <AnimatePresence initial={false}>
          {cart.map((item) => {
            const unit = Number(item.price) || 0;
            const maxStock = item.isAvulso || sellWithoutStockControl ? undefined : item.stock_quantity;
            return (
            <motion.div
              key={item.cartItemId}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20, height: 0 }}
              transition={{ duration: 0.18 }}>
              <div className="flex gap-3 rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm transition-colors hover:border-blue-300">
                {item.image_url ? (
                  <img src={item.image_url} alt="" loading="lazy" decoding="async" className="h-12 w-12 shrink-0 rounded-lg border border-slate-200 bg-slate-50 object-contain p-0.5" />
                ) : (
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-100">
                    <Package size={16} className="text-slate-400" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="line-clamp-2 break-words text-[13px] font-semibold leading-snug text-slate-800" title={item.name}>{item.name}</p>
                    <button type="button" onClick={() => removeFromCart(item.cartItemId)} aria-label="Remover item" title="Remover item"
                      className="-mr-1 -mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600">
                      <Trash2 size={14} />
                    </button>
                  </div>
                  {(item.isAvulso || item.variationLabel) && (
                    <div className="mt-1 flex flex-wrap items-center gap-1">
                      {item.isAvulso && <span className="rounded px-1.5 py-0.5 text-[11px] font-semibold bg-emerald-100 text-emerald-700">Avulso</span>}
                      {item.variationLabel && <span className="rounded px-1.5 py-0.5 text-[11px] font-semibold bg-blue-50 text-blue-600">{item.variationLabel}</span>}
                    </div>
                  )}
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <div className="flex h-8 items-center rounded-lg border border-slate-200 bg-slate-50">
                      <button type="button" onClick={() => updateQuantity(item.cartItemId, -1)} aria-label="Diminuir quantidade"
                        className="flex h-8 w-8 items-center justify-center rounded-l-lg text-slate-500 transition-colors hover:bg-slate-200"><Minus size={13} /></button>
                      <input
                        type="number"
                        min={1}
                        max={maxStock}
                        value={item.quantity}
                        onChange={(e) => setQuantityDirect(item.cartItemId, parseInt(e.target.value) || 1, maxStock)}
                        onFocus={(e) => e.target.select()}
                        className="w-10 border-none bg-transparent text-center font-mono text-[13px] font-semibold text-slate-800 outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                      />
                      <button type="button" onClick={() => updateQuantity(item.cartItemId, 1)}
                        disabled={!sellWithoutStockControl && !item.isAvulso && item.quantity >= item.stock_quantity} aria-label="Aumentar quantidade"
                        className="flex h-8 w-8 items-center justify-center rounded-r-lg text-slate-500 transition-colors hover:bg-slate-200 disabled:opacity-40 disabled:hover:bg-transparent"><Plus size={13} /></button>
                    </div>
                    <div className="min-w-0 text-right leading-tight">
                      {item.quantity > 1 && <div className="whitespace-nowrap font-mono text-[11px] text-slate-400">R$ {unit.toFixed(2)} × {item.quantity}</div>}
                      <div className="whitespace-nowrap font-mono text-[15px] font-bold text-slate-900">R$ {(unit * item.quantity).toFixed(2)}</div>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
            );
          })}
        </AnimatePresence>
        {/* Serviços no carrinho */}
        <AnimatePresence initial={false}>
          {cartServices.map((svc) => {
            const isMeasured = !!svc.sale_unit && svc.sale_unit !== "unidade";
            const svcQty = svc.quantity ?? 1;
            const svcPrice = Number(svc.price);
            const catMeta = svc.category_ref ?? UNCATEGORIZED_SERVICE_CATEGORY;
            const catColor = catMeta.color || "#64748b";
            const CatIcon = getCategoryIcon(catMeta.icon);
            return (
            <motion.div key={`svc-${svc.id}`}
              initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20, height: 0 }}
              transition={{ duration: 0.18 }}>
              <div className="flex gap-3 rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm transition-colors hover:border-blue-300">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-slate-200" style={{ background: `${catColor}1a`, color: catColor }}>
                  <CatIcon size={16} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="line-clamp-2 break-words text-[13px] font-semibold leading-snug text-slate-800" title={svc.name}>{svc.name}</p>
                    <div className="-mr-1 -mt-0.5 flex shrink-0 items-center">
                      <button type="button" aria-label="Editar nome e valor nesta venda" title="Editar nome e valor (só nesta venda)" onClick={() => onEditService(svc)}
                        className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-blue-50 hover:text-blue-600"><Pencil size={14} /></button>
                      <button type="button" aria-label="Remover serviço" title="Remover serviço" onClick={() => setCartServices(prev => prev.filter(x => x.id !== svc.id))}
                        className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600"><Trash2 size={14} /></button>
                    </div>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1">
                    <span className="rounded px-1.5 py-0.5 text-[11px] font-semibold bg-slate-100 text-slate-600">Serviço</span>
                    {isMeasured && svc.dimensionsLabel ? (
                      <span className="rounded px-1.5 py-0.5 text-[11px] font-semibold bg-blue-50 text-blue-600">{svc.dimensionsLabel}</span>
                    ) : null}
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    {/* qty controls — item por medida tem quantidade fixa em 1 */}
                    {isMeasured ? <span /> : (
                      <div className="flex h-8 items-center rounded-lg border border-slate-200 bg-slate-50">
                        <button type="button" aria-label="Diminuir quantidade"
                          className="flex h-8 w-8 items-center justify-center rounded-l-lg text-slate-500 transition-colors hover:bg-slate-200"
                          onClick={() => setCartServices(prev => (svc.quantity ?? 1) <= 1 ? prev.filter(x => x.id !== svc.id) : prev.map(x => x.id === svc.id ? { ...x, quantity: (x.quantity ?? 1) - 1 } : x))}>
                          <Minus size={13} />
                        </button>
                        <input
                          type="number"
                          min={1}
                          value={svcQty}
                          onChange={(e) => { const v = parseInt(e.target.value) || 1; setCartServices(prev => prev.map(x => x.id === svc.id ? { ...x, quantity: Math.max(1, v) } : x)); }}
                          onFocus={(e) => e.target.select()}
                          className="w-10 border-none bg-transparent text-center font-mono text-[13px] font-semibold text-slate-800 outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                        />
                        <button type="button" aria-label="Aumentar quantidade"
                          className="flex h-8 w-8 items-center justify-center rounded-r-lg text-slate-500 transition-colors hover:bg-slate-200"
                          onClick={() => setCartServices(prev => prev.map(x => x.id === svc.id ? { ...x, quantity: (x.quantity ?? 1) + 1 } : x))}>
                          <Plus size={13} />
                        </button>
                      </div>
                    )}
                    <div className="min-w-0 text-right leading-tight">
                      {svcQty > 1 && <div className="whitespace-nowrap font-mono text-[11px] text-slate-400">R$ {svcPrice.toFixed(2)} × {svcQty}</div>}
                      <div className="whitespace-nowrap font-mono text-[15px] font-bold text-slate-900">R$ {(svcPrice * svcQty).toFixed(2)}</div>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
            );
          })}
        </AnimatePresence>

        {cart.length === 0 && cartServices.length === 0 && (
          <div className="h-full flex flex-col items-center justify-center text-slate-300 gap-4 py-16">
            <div className="w-20 h-20 rounded-full bg-slate-100 flex items-center justify-center">
              <ShoppingCart size={32} strokeWidth={1.5} className="text-slate-300" />
            </div>
            <div className="text-center px-6">
              <p className="text-[13px] font-semibold mb-1 text-slate-500">Carrinho vazio</p>
              <p className="text-[11px] text-slate-400 leading-relaxed">Adicione produtos ao carrinho<br />para iniciar a venda.</p>
            </div>
          </div>
        )}
      </div>

      {/* Footer summary + checkout button */}
      <div className="shrink-0 border-t border-slate-200 p-3.5 space-y-3 bg-white shadow-[0_-6px_20px_rgba(15,23,42,0.04)]">
        <div className="space-y-1.5">
          <div className="flex justify-between text-[13px] font-medium text-slate-600">
            <span>Subtotal</span><span className="font-mono">R$ {subtotal.toFixed(2)}</span>
          </div>
          {discountValue > 0 && (
            <div className="flex justify-between text-[13px] font-medium text-emerald-600">
              <span>Descontos</span><span className="font-mono">− R$ {discountValue.toFixed(2)}</span>
            </div>
          )}
          {discountValue === 0 && (
            <div className="flex justify-between text-[13px] font-medium text-slate-600">
              <span>Descontos</span><span className="font-mono">R$ 0,00</span>
            </div>
          )}
          {surchargeValue > 0 && (
            <div className="flex justify-between text-[13px] font-medium text-amber-600">
              <span>Acréscimo</span><span className="font-mono">+ R$ {surchargeValue.toFixed(2)}</span>
            </div>
          )}
          {feeAmount > 0 && (
            <div className="flex justify-between text-[13px] font-medium text-orange-600">
              <span>Juros máquina</span><span className="font-mono">+ R$ {feeAmount.toFixed(2)}</span>
            </div>
          )}
          <div className="flex justify-between items-baseline pt-2 border-t border-slate-200">
            <span className="text-[15px] font-bold text-slate-700">Total</span>
            <span className="text-[28px] leading-none font-mono font-extrabold tracking-tight text-slate-900">R$ {total.toFixed(2)}</span>
          </div>
        </div>

        <div className="flex gap-2">
          {onHold && canHold && (
            <Button variant="outline" size="lg" onClick={onHold} disabled={holding} loading={holding}
              title="Segurar Venda" aria-label="Segurar Venda" iconLeft={<Clock size={14} />}
              className="h-12 shrink-0 border-amber-200 text-amber-600 hover:border-amber-300 hover:bg-amber-50 hover:text-amber-700">
              <span className="hidden sm:inline">Segurar</span>
            </Button>
          )}
          <Button variant="primary" size="lg" onClick={onCheckout} disabled={!canFinish}
            iconLeft={<CreditCard size={16} />} className="h-12 flex-1 text-[15px] font-bold">
            Ir para Pagamento
            {cartQty > 0 && (
              <span className="bg-white/20 rounded-md px-1.5 py-0.5 text-[10px] font-semibold">{cartQty}</span>
            )}
          </Button>
        </div>
      </div>
    </>
  );
}
