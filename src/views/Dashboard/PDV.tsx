import { buildReceiptFooterText, buildReceiptFooterHtml } from "../../../shared/receiptFooter";
import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { downloadAuthenticatedFile } from "../../lib/downloadFile";
import { isFeePassedToCustomer } from "../../../shared/passFee";
import {
  Search, ShoppingCart, Plus, Minus, Trash2, User, CreditCard,
  Banknote, Percent, CheckCircle2, Package, X, QrCode, Tag,
  Loader2, ExternalLink, RefreshCw, ChevronRight, ChevronLeft,
  Printer, FileText, MessageCircle, Phone, Clock, Receipt,
  ChevronDown, PlusCircle, Users, Barcode, Wrench, ChevronUp,
  Star, Gift, UserPlus, Store, Terminal, Ruler,
  LayoutGrid, List, ShoppingBag, Wallet, MoreVertical, Pencil, Scissors,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { Product, Category, NfceInvoice } from "../../types";
import { cn } from "../../lib/utils";
import Combobox from "../../components/ui/Combobox";
import { Button, IconButton } from "../../components/ui/Button";
import { Input, Textarea, Select } from "../../components/ui/Input";
import { Modal, ModalFooter } from "../../components/ui/Modal";
import NfceDocumentModal, { isNfceDocumentProblem } from "../../components/fiscal/NfceDocumentModal";
import { cpfCnpjError } from "../../../shared/cpfCnpj";
import { Badge } from "../../components/ui/Badge";
import { Tabs } from "../../components/ui/Tabs";
import { Alert } from "../../components/ui/Alert";
import { SERVICE_UNITS, getCategoryIcon, UNCATEGORIZED_SERVICE_CATEGORY } from "./Services";
import { computeMeasuredPrice, measureUnitAbbr, measureUnitLabel, parseMeasureInput, sideUnitOf, defaultMeasureUnit } from "../../utils/measurePricing";
import MeasureUnitPicker from "../../components/MeasureUnitPicker";
import { productHasStock } from "../../utils/productStock";
import { usePdvPayments, defaultPdvMethod } from "../../lib/pdvPayments";
import { fetchCurrentCashSession, openCashSession as apiOpenCashSession, closeCashSession as apiCloseCashSession, CashSessionInfo, ClosedCashSession } from "../../lib/cashSession";
import PaymentSegmentsEditor, { PaymentSegment, newPaymentSegment } from "../../components/PaymentSegmentsEditor";
import { buildInstallmentBookletText, printThermalText, buildCashCloseFullReceiptText, buildPdvDebtPaymentReceipt, type DebtPaymentReceipt } from "../../lib/thermalReceipt";
import { htmlToPdfBase64 } from "../../lib/pdf";
import { buildWarrantyDocumentHtml, type WarrantyPolicy } from "../../lib/warrantyDocument";
import OpenCashSessionScreen from "../../components/pdv/OpenCashSessionScreen";
import CloseCashSessionModal from "../../components/pdv/CloseCashSessionModal";
import DebtPaymentReceiptModal from "../../components/pdv/DebtPaymentReceiptModal";
import CrediarioBulkPay from "../../components/pdv/CrediarioBulkPay";
import PaymentLinkModal from "../../components/pdv/PaymentLinkModal";
import HeldSalesDrawer from "../../components/pdv/HeldSalesDrawer";
import SaleHistoryDrawer from "../../components/pdv/SaleHistoryDrawer";
import { cancelHeldSale, createHeldSale, getOpenHeldSalesCount, type HeldSale } from "../../lib/heldSales";
import { onRealtimeAny } from "../../lib/realtime";
import { fetchRemotePrintTerminals, requestRemotePrint, type RemotePrintTerminal } from "../../lib/remotePrint";
import { getStoredUser } from "../../lib/session";
import { CategoryGlyph } from "../../components/categories/CategoryGlyph";
import FiscalCodeLookup from "../../components/fiscal/FiscalCodeLookup";
import { useBarcodeScanner } from "../../hooks/useBarcodeScanner";
import CameraScanButton from "../../components/CameraScanButton";
import { maskBrWhatsapp, WHATSAPP_PLACEHOLDER } from "../../lib/phoneBr";

import { printReceiptFitted, printReceiptCopies } from "../../lib/receiptWidth";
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


type PaymentMethod = "money" | "debit" | "credit" | "pix" | "crediario" | "boleto";
type CardBrand    = "visa" | "master" | "elo" | "amex" | "hiper" | "other";

const CARD_BRANDS = [
  { key: "visa"   as CardBrand, label: "Visa",       color: "#1A1F71" },
  { key: "master" as CardBrand, label: "Mastercard", color: "#EB001B" },
  { key: "elo"    as CardBrand, label: "Elo",        color: "#00A4E0" },
  { key: "amex"   as CardBrand, label: "Amex",       color: "#2E77BC" },
  { key: "hiper"  as CardBrand, label: "Hipercard",  color: "#B22222" },
  { key: "other"  as CardBrand, label: "Outra",      color: "#64748b" },
];

interface CartItem extends Product {
  price: number;
  quantity: number;
  cartItemId: string;
  variationLabel: string;
  selectedOptions?: Record<string, string>;
  dimensionsLabel?: string;
  /** Fração da unidade vendida (ex.: 0.5 = meia barra) — `price` já é o preço da porção; vale só para produto com allow_fraction. */
  fraction?: number;
  /** Medida física baixada do estoque (m ou m²). */
  measuredQuantity?: number;
  // id da HeldSaleItem de origem, quando esta linha veio de uma venda em espera retomada —
  // enviado ao finalizar pra não debitar de novo um estoque já reservado no hold.
  heldSaleItemId?: number;
  // venda avulsa: item digitado na hora (nome + valor), sem cadastro no catálogo — não
  // baixa estoque, mas entra na NFC-e normalmente com os fallbacks fiscais padrão.
  isAvulso?: boolean;
}

// Cada entrada de pagamento (pode ter múltiplos)
interface PaymentEntry {
  id: string;
  method: PaymentMethod;
  cardBrand: CardBrand;
  installments: number;
  amount: string; // valor digitado
  crediarioInstallments: number;   // nº de parcelas do crediário (não confundir com installments do cartão)
  crediarioFirstDueDate: string;   // vencimento da 1ª parcela do crediário (YYYY-MM-DD)
}

interface CompletedSale {
  orderId: number;
  customerId?: number | null;
  customerName: string;
  orderLabel?: string;
  payments: PaymentEntry[];
  items: { name: string; quantity: number; price: number; image_url?: string; dimensionsLabel?: string; code?: string }[];
  subtotal: number;
  discountValue: number;
  surchargeValue: number;
  feeAmount: number;
  total: number;
  change: number;
  tenantName: string;
  tenantAddress: string;
  tenantDocument?: string;
  tenantWhatsapp: string;
  tenantLogo: string;
  tenantColor: string;
  cardFees: Record<string, number[]>;
  pointsEarned?: number;
  rewardApplied?: string;
}

interface RecentOrder {
  id: number;
  customer_name: string;
  total_amount: number;
  payment_method: string;
  created_at: string;
  items?: { product_name: string; quantity: number; image_url?: string }[];
}

interface TenantInfo {
  name: string;
  address?: string;
  address_street?: string;
  address_number?: string;
  address_complement?: string;
  address_district?: string;
  address_city?: string;
  address_state?: string;
  address_zip?: string;
  whatsapp?: string;
  document?: string;
  logo_url?: string;
  primary_color?: string;
  policies?: WarrantyPolicy;
}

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

export default function PDV() {
  const [products, setProducts]     = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<number | null>(null);
  const [viewMode, setViewMode] = useState<"grid" | "list">(() => (localStorage.getItem("pdv_view_mode") as "grid" | "list") || "grid");

  useEffect(() => {
    localStorage.setItem("pdv_view_mode", viewMode);
  }, [viewMode]);
  const [cart, setCart]             = useState<CartItem[]>([]);
  const [loading, setLoading]       = useState(true);
  const [finishing, setFinishing]   = useState(false);
  // Trava síncrona contra clique duplo/Enter+clique quase simultâneos: `finishing`
  // (estado do React) só reflete depois de um re-render, então dois disparos podem
  // passar pelo `if (finishing) return` antes de qualquer um setar o estado — o que já
  // causou estoque virar negativo (venda registrada em dobro). O ref é síncrono, fecha
  // essa brecha. O clientSaleId reaproveita a idempotência que o backend já suporta
  // (usada hoje só no PDV offline) pra também proteger contra reenvio de rede.
  const finishingRef = useRef(false);
  const saleClientIdRef = useRef<string | null>(null);
  const [saleError, setSaleError]   = useState<string | null>(null);
  const [terminalConfigured, setTerminalConfigured] = useState(false);
  const [terminalCharging, setTerminalCharging] = useState(false);
  const [terminalResult, setTerminalResult] = useState<{ status: string; brand?: string; authCode?: string } | null>(null);
  const [configProduct, setConfigProduct] = useState<Product | null>(null);
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>({});
  const [measureProduct, setMeasureProduct] = useState<Product | null>(null);
  const [measureHeight, setMeasureHeight] = useState("");
  const [measureWidth, setMeasureWidth] = useState("");
  const [showCheckout, setShowCheckout] = useState(false);
  // Etapa de tela cheia (substitui a área principal do PDV, sem overlay) em vez
  // de modal sobreposto — "cart" = grade de produtos/carrinho, "payment" = pagamento.
  const [pdvStep, setPdvStep] = useState<"cart" | "payment">("cart");
  const [showCrediarioModal, setShowCrediarioModal] = useState(false);
  const [showCustomerLookup, setShowCustomerLookup] = useState(false);
  const [showConsignmentLookup, setShowConsignmentLookup] = useState(false);
  // vendas em espera (comanda) — segurar o carrinho atual e retomar depois
  const [showHeldSalesDrawer, setShowHeldSalesDrawer] = useState(false);
  const [showSaleHistoryDrawer, setShowSaleHistoryDrawer] = useState(false);
  const [openHeldSalesCount, setOpenHeldSalesCount] = useState(0);
  const [activeHeldSaleId, setActiveHeldSaleId] = useState<number | null>(null);
  const [holdingSale, setHoldingSale] = useState(false);
  const [creatingQuote, setCreatingQuote] = useState(false);
  const [showAddProductModal, setShowAddProductModal] = useState(false);
  const [addProductSearch, setAddProductSearch] = useState("");
  const [morePaymentMenuFor, setMorePaymentMenuFor] = useState<string | null>(null);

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

  // services
  interface ServiceItem {
    id: number; name: string; price: number; description?: string; unit?: string;
    min_charge?: number | null;
    category_id?: number | null;
    category_ref?: { id: number; name: string; icon: string | null; color: string | null } | null;
    quantity?: number;
    sale_unit?: "unidade" | "m2" | "linear"; price_per_measure?: number | null; min_billable_quantity?: number | null;
    dimensionsLabel?: string;
  }
  const [services, setServices]         = useState<ServiceItem[]>([]);
  const [showServicesModal, setShowServicesModal] = useState(false);
  const [cartServices, setCartServices] = useState<ServiceItem[]>([]);
  // Edição do serviço só para esta venda: não altera o cadastro em Serviços.
  const [editSvc, setEditSvc] = useState<{ id: number; name: string; priceCents: string } | null>(null);
  const openEditSvc = (svc: ServiceItem) => setEditSvc({ id: svc.id, name: svc.name, priceCents: String(Math.round(Number(svc.price) * 100)) });
  const editSvcPrice = editSvc ? Number(editSvc.priceCents || 0) / 100 : 0;
  const saveEditSvc = () => {
    if (!editSvc || !editSvc.name.trim() || !(editSvcPrice > 0)) return;
    setCartServices((prev) => prev.map((s) => s.id === editSvc.id ? { ...s, name: editSvc.name.trim(), price: editSvcPrice } : s));
    setEditSvc(null);
  };
  const [showServicesTab, setShowServicesTab] = useState(false);
  const [measureService, setMeasureService] = useState<ServiceItem | null>(null);
  const [measureServiceHeight, setMeasureServiceHeight] = useState("");
  const [measureServiceWidth, setMeasureServiceWidth] = useState("");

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

  // checkout fields — customer
  interface CustomerOption { id: number; name: string; phone?: string; document?: string }
  const [customers, setCustomers]                   = useState<CustomerOption[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<number | null>(null);
  const [customerName, setCustomerName]             = useState("");
  const [orderLabel, setOrderLabel]                 = useState(""); // nome da obra / cliente final deste pedido
  const [customerDocument, setCustomerDocument]     = useState("");
  // Gateways da loja prontos para cobrar — habilita "Gerar link" só com Asaas ou Mercado Pago conectado.
  const [gatewayState, setGatewayState]               = useState<{ asaas: boolean; mercadopago: boolean }>({ asaas: false, mercadopago: false });
  const [showPaymentLink, setShowPaymentLink]         = useState(false);
  const [customerPoints, setCustomerPoints]         = useState(0);
  const [loyaltyProgram, setLoyaltyProgram]         = useState<{ spend_per_point: number; is_active: boolean } | null>(null);
  const [loyaltyRewards, setLoyaltyRewards]         = useState<{ id: number; name: string; points_cost: number; type: string; discount_value?: number; discount_type?: string }[]>([]);
  const [appliedReward, setAppliedReward]           = useState<{ id: number; name: string; points_cost: number; type: string; discount_value?: number; discount_type?: string } | null>(null);
  // new customer quick-form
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
  const [cardFees, setCardFees]         = useState<Record<string, number[]>>({});
  const [passFeeToCustomer, setPassFeeToCustomer] = useState(false);
  const [passFeeByMethod, setPassFeeByMethod]     = useState<Record<string, boolean>>({});
  const [interestFree, setInterestFree]               = useState(0);
  const [maxInstallments, setMaxInstallments]     = useState(12);
  const [enabledBrands, setEnabledBrands]         = useState<Record<string, boolean>>({ visa: true, master: true, elo: true, amex: true, hiper: true, other: true });
  // "Boleto à vista" só aparece se a loja ligou em Configurações > Pagamentos.
  const [boletoEnabled, setBoletoEnabled]           = useState(false);
  // discount
  const [discountMode, setDiscountMode] = useState<"R$" | "%">("R$");
  const [discount, setDiscount]         = useState("");
  // surcharge (acréscimo)
  const [surchargeMode, setSurchargeMode] = useState<"R$" | "%">("R$");
  const [surcharge, setSurcharge]       = useState("");
  const [payments, setPayments]         = useState<PaymentEntry[]>([newPayment()]);

  const pdvPay = usePdvPayments();
  // forma de pagamento desligada em Configurações: troca por a primeira ligada
  useEffect(() => {
    setPayments((prev) => prev.some((p) => p.method !== "boleto" && !pdvPay.isEnabled(p.method))
      ? prev.map((p) => (p.method !== "boleto" && !pdvPay.isEnabled(p.method) ? { ...p, method: defaultPdvMethod() } : p))
      : prev);
  }, [pdvPay.disabled.join("|")]);

  // receipt modal
  const [completedSale, setCompletedSale] = useState<CompletedSale | null>(null);
  const [showReceipt, setShowReceipt]     = useState(false);
  const [nfceInvoice, setNfceInvoice]     = useState<NfceInvoice | null>(null);
  const [nfceRetrying, setNfceRetrying]   = useState(false);
  const [fixDocOpen, setFixDocOpen]       = useState(false); // "Corrigir CPF/CNPJ" da NFC-e recusada
  const [customerDocTouched, setCustomerDocTouched] = useState(false); // só avisa "CPF inválido" depois de sair do campo
  const [nfceRequested, setNfceRequested] = useState(false);
  const [nfceEmitting, setNfceEmitting]   = useState(false);
  const [nfceEmitError, setNfceEmitError] = useState<string | null>(null);
  const [printError, setPrintError]       = useState<string | null>(null);
  const [remoteTerminals, setRemoteTerminals] = useState<RemotePrintTerminal[]>([]);
  const [remotePrintSending, setRemotePrintSending] = useState<number | null>(null);
  const [whatsappPhone, setWhatsappPhone] = useState("");
  const [showPhoneInput, setShowPhoneInput] = useState(false);
  const [waBotConnected, setWaBotConnected] = useState<boolean | null>(null);
  const [waSending, setWaSending]         = useState(false);
  const [waSendError, setWaSendError]     = useState<string | null>(null);
  const [waSent, setWaSent]               = useState(false);
  const [waSentWarranty, setWaSentWarranty] = useState(false);
  const [sendWarrantyWithReceipt, setSendWarrantyWithReceipt] = useState(false);
  const [showMobileActionsMenu, setShowMobileActionsMenu] = useState(false);

  // right panel
  const [recentOrders, setRecentOrders]   = useState<RecentOrder[]>([]);
  const [showRightPanel, setShowRightPanel] = useState(false);
  const [loadingOrders, setLoadingOrders] = useState(false);

  // sellers
  const [sellers, setSellers]         = useState<{ id: number; name: string; commission_rate: number; user_id?: number | null }[]>([]);
  const [selectedSellerId, setSelectedSellerId] = useState<number | null>(null);
  const [showNewSellerModal, setShowNewSellerModal] = useState(false);
  const [newSellerName, setNewSellerName] = useState("");
  const [savingNewSeller, setSavingNewSeller] = useState(false);
  const [teamMembers, setTeamMembers] = useState<{ id: number; name: string }[]>([]);

  // barcode scanner
  const [scanCode, setScanCode]           = useState("");
  const [scanFeedback, setScanFeedback]   = useState<"ok" | "err" | null>(null);
  const scanInputRef = useRef<HTMLInputElement>(null);
  const categoryScrollRef = useRef<HTMLDivElement>(null);
  const scrollCategories = (dir: -1 | 1) => {
    categoryScrollRef.current?.scrollBy({ left: dir * 180, behavior: "smooth" });
  };

  // tenant
  const [tenant, setTenant] = useState<TenantInfo>({ name: "BoxSys Store" });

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

  const token = localStorage.getItem("token");

  useEffect(() => {
    try {
      const stored = localStorage.getItem("user");
      if (stored) setOperatorName(JSON.parse(stored)?.name ?? "");
    } catch { /* ignore */ }

    if (token) {
      fetchCurrentCashSession(token)
        .then(({ requireCashSession, session }) => {
          setRequireCashSession(requireCashSession);
          setCashSession(session);
        })
        .catch(() => {})
        .finally(() => setCashSessionLoading(false));
    } else {
      setCashSessionLoading(false);
    }

    const headers = { Authorization: `Bearer ${token}` };
    Promise.all([
      fetch("/api/products",   { headers }).then((r) => r.json()),
      fetch("/api/categories", { headers }).then((r) => r.json()),
    ]).then(([prods, cats]) => {
      setProducts(Array.isArray(prods) ? prods : []);
      setCategories(Array.isArray(cats) ? cats : []);
      setLoading(false);
    });
    fetch("/api/tenant", { headers })
      .then((r) => r.json())
      .then((d) => {
        if (d?.card_fees) setCardFees(d.card_fees);
        if (d?.pass_fee_to_customer !== undefined) setPassFeeToCustomer(Boolean(d.pass_fee_to_customer));
        if (d?.pass_fee_by_method) setPassFeeByMethod(d.pass_fee_by_method as Record<string, boolean>);
        setInterestFree(Number(d?.interest_free_installments) || 0);
        if (d?.max_installments) setMaxInstallments(Number(d.max_installments));
        if (d?.enabled_brands) setEnabledBrands(d.enabled_brands as Record<string, boolean>);
        setBoletoEnabled(d?.payment_methods?.boleto_avista === true);
        setCrediarioInterestRate(Number(d?.crediario_interest_rate) || 0);
        setCrediarioGraceDays(Number(d?.crediario_grace_days) || 0);
        if (d?.print_cash_close_receipt !== undefined) setPrintCashCloseReceipt(Boolean(d.print_cash_close_receipt));
        if (d?.logout_on_cash_close !== undefined) setLogoutOnCashClose(Boolean(d.logout_on_cash_close));
        if (d?.sell_without_stock_control !== undefined) setSellWithoutStockControl(Boolean(d.sell_without_stock_control));
        if (d?.auto_print_receipt !== undefined) setAutoPrintReceipt(Boolean(d.auto_print_receipt));
        setTenant({
          name:          d?.name          || "BoxSys Store",
          address:       d?.address       || "",
          document:      d?.document      || "",
          whatsapp:      d?.whatsapp      || "",
          logo_url:      d?.logo_url      || "",
          primary_color: d?.primary_color || "#2563eb",
          policies:      d?.policies       || {},
        });
      })
      .catch(() => {});
    fetch("/api/terminals/config", { headers })
      .then((r) => r.json())
      .then((cfg) => { if (cfg?.provider) setTerminalConfigured(true); })
      .catch(() => {});
    fetch("/api/sellers", { headers })
      .then((r) => r.json())
      .then((d) => {
        const active = Array.isArray(d) ? d.filter((s: any) => s.is_active) : [];
        setSellers(active);
        const myUserId = getStoredUser()?.id;
        const linked = myUserId != null ? active.find((s: any) => s.user_id === myUserId) : null;
        if (linked) setSelectedSellerId((prev) => prev ?? linked.id);
      })
      .catch(() => {});
    fetch("/api/services", { headers })
      .then((r) => r.json())
      .then((d) => setServices(Array.isArray(d) ? d.filter((s: any) => s.is_active !== false) : []))
      .catch(() => {});
    fetch("/api/customers", { headers })
      .then((r) => r.json())
      .then((d) => setCustomers(Array.isArray(d) ? d : []))
      .catch(() => {});
    if (token) {
      getOpenHeldSalesCount(token).then(setOpenHeldSalesCount).catch(() => {});
    }
    Promise.all([
      fetch("/api/loyalty/program", { headers }).then((r) => r.json()),
      fetch("/api/loyalty/rewards", { headers }).then((r) => r.json()),
    ]).then(([pg, rw]) => {
      setLoyaltyProgram({ spend_per_point: Number(pg.spend_per_point ?? 10), is_active: pg.is_active ?? false });
      setLoyaltyRewards(Array.isArray(rw) ? rw.filter((r: { is_active: boolean }) => r.is_active) : []);
    }).catch(() => {});
  }, []);

  // Mantém o grid de produtos e o contador de vendas em espera sincronizados com
  // outros terminais/telas, sem o "flash" de loading do refreshProducts() (o
  // caixa pode estar no meio de uma venda quando o evento chega).
  // Vários eventos seguidos (ex.: venda com muitos itens) viram uma única recarga, e o
  // catálogo só é rebaixado se a resposta mudou — evita refazer o grid inteiro à toa.
  useEffect(() => {
    let timer: number | undefined;
    const off = onRealtimeAny(["stock:changed", "product:changed", "category:changed"], () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const headers = { Authorization: `Bearer ${token}` };
        fetch("/api/products", { headers })
          .then((r) => r.json())
          .then((d) => { if (Array.isArray(d)) setProducts(d); })
          .catch(() => {});
      }, 1500);
    });
    return () => { window.clearTimeout(timer); off(); };
  }, [token]);

  useEffect(() => onRealtimeAny(["order:updated"], () => {
    if (token) getOpenHeldSalesCount(token).then(setOpenHeldSalesCount).catch(() => {});
  }), [token]);

  const fetchRecentOrders = useCallback(async () => {
    setLoadingOrders(true);
    try {
      const res = await fetch("/api/orders?limit=10", { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      setRecentOrders(Array.isArray(data) ? data.slice(0, 10) : []);
    } catch { /* ignore */ }
    setLoadingOrders(false);
  }, [token]);

  // ── barcode scanner ───────────────────────────────────────────────────────────
  // helper simples: adiciona 1 unidade sem modal de variação
  const addToCartDirect = useCallback((product: Product) => {
    // Produto com cor/tamanho: precisa escolher a variação, senão a venda baixa só o total
    // e a cor/tamanho vendidos não saem do estoque (ficava dessincronizado após bipar).
    const hasAttr = Array.isArray(product.attributes) && product.attributes.length > 0;
    const hasLeg = !hasAttr && Array.isArray(product.variations) && product.variations.length > 0;
    if (hasAttr || hasLeg) {
      const init: Record<string, string> = {};
      if (hasAttr) {
        product.attributes!.forEach((a) => (init[a.name] = a.values[0] ?? ""));
        // começa na primeira combinação com estoque (a primeira costuma estar esgotada)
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
        return prev.map((i) =>
          i.cartItemId === cartItemId ? { ...i, quantity: i.quantity + 1 } : i
        );
      }
      return [
        ...prev,
        { ...product, price: Number(product.discount_price || product.price), quantity: 1, cartItemId, variationLabel: "", selectedOptions: undefined },
      ];
    });
  }, []);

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

  // O mesmo Enter do leitor chega por dois caminhos (campo oculto de scan e hook global);
  // sem esta trava o produto entrava duas vezes. Mesma leitura repetida em <400ms = duplicata.
  const lastScanRef = useRef<{ code: string; at: number }>({ code: "", at: 0 });

  const handleScan = useCallback(async (code: string) => {
    const trimmed = code.trim();
    if (!trimmed) return;
    setScanCode("");
    const nowTs = Date.now();
    if (lastScanRef.current.code === trimmed && nowTs - lastScanRef.current.at < 400) return;
    lastScanRef.current = { code: trimmed, at: nowTs };

    // 1) tenta encontrar no cache local primeiro (instantâneo)
    const local = products.find((p) => p.barcode === trimmed);
    if (local) {
      addToCartDirect(local);
      setScanFeedback("ok");
      setTimeout(() => setScanFeedback(null), 1200);
      return;
    }

    // 2) busca na API (produto novo ou cache desatualizado)
    try {
      const res = await fetch(`/api/products/by-barcode/${encodeURIComponent(trimmed)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const p = await res.json();
        setProducts((prev) =>
          prev.some((x) => x.id === p.id) ? prev : [...prev, p]
        );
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

  // ── Polling do status da NFC-e emitida em segundo plano após a venda ──────────
  // Só roda depois que o operador escolhe explicitamente emitir (nfceRequested) —
  // nunca automático, senão fica "Emitindo nota fiscal..." pra sempre numa venda que
  // ninguém pediu nota fiscal nenhuma.
  useEffect(() => {
    if (!showReceipt || !completedSale?.orderId || !nfceRequested) return;
    let cancelled = false;
    let attempts = 0;

    const poll = async () => {
      try {
        const res = await fetch(`/api/nfce/${completedSale.orderId}`, { headers: { Authorization: `Bearer ${token}` } });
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
  }, [showReceipt, completedSale?.orderId, token, nfceRequested]);

  const handleEmitNfce = async () => {
    if (!completedSale?.orderId || nfceEmitting) return;
    setNfceEmitting(true);
    setNfceEmitError(null);
    try {
      const res = await fetch(`/api/nfce/${completedSale.orderId}/emit`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNfceEmitError(data?.error || "Não foi possível iniciar a emissão da NFC-e.");
        return;
      }
      setNfceInvoice(data);
      setNfceRequested(true);
    } catch {
      setNfceEmitError("Erro de conexão ao iniciar a emissão da NFC-e.");
    } finally {
      setNfceEmitting(false);
    }
  };

  const handleRetryNfce = async () => {
    if (!completedSale?.orderId || nfceRetrying) return;
    setNfceRetrying(true);
    try {
      await fetch(`/api/nfce/${completedSale.orderId}/retry`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const res = await fetch(`/api/nfce/${completedSale.orderId}`, { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) setNfceInvoice(await res.json());
    } finally {
      setNfceRetrying(false);
    }
  };

  // ── Captura global do leitor de código de barras ─────────────────────────────
  // Leitores USB HID simulam teclado: digitam os chars rápido + Enter. O hook
  // detecta essa digitação e redireciona pro campo de busca certo (principal
  // ou do modal de adicionar produto) quando um deles está em foco, ou pro
  // buffer solto (campo de scan oculto) quando nenhum está — assim funciona
  // "solto" na tela sem atrapalhar quem está digitando de propósito em outro
  // campo. Lógica de detecção/buffer vive em useBarcodeScanner (extraída daqui
  // pra ser reaproveitada em outras telas, ex. Catálogo).
  useBarcodeScanner({
    onScan: handleScan,
    searchFields: [
      { id: "pdv-search-input", getValue: () => searchTerm, setValue: setSearchTerm },
      { id: "pdv-add-product-search", getValue: () => addProductSearch, setValue: setAddProductSearch },
    ],
    hiddenInputRef: scanInputRef,
    setHiddenValue: setScanCode,
  });

  // ── cart helpers ──────────────────────────────────────────────────────────────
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
        // começa na primeira combinação com estoque (a primeira costuma estar esgotada)
        const available = product.skus?.find((s) => s.stock > 0);
        if (available) Object.assign(init, available.combo);
      } else product.variations!.forEach((v) => (init[v.name] = (v.options.find((o) => o.stock > 0) ?? v.options[0])?.value ?? ""));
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
    setConfigProduct(null);
    setSelectedOptions({});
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
    if (!sellWithoutStockControl && measureProduct.track_stock !== false && measurePreview.rawQuantity > available + 0.0005) {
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

  // ── Fracionar (meia barra etc.) ─────────────────────────────────────────────────
  const cartQtyByIdRef = useRef<Map<number, number>>(new Map()); // espelho de cartQtyById (que é declarado mais abaixo)
  const [fractionItem, setFractionItem] = useState<CartItem | null>(null);
  const [fracParts, setFracParts] = useState(2);   // dividir a unidade em N partes
  const [fracTake, setFracTake] = useState(1);     // levar K partes
  const [fracRound, setFracRound] = useState<"down" | "up">("down");
  const openFraction = (item: CartItem) => { setFractionItem(item); setFracParts(2); setFracTake(1); setFracRound("down"); };
  const fracExact = fractionItem ? (fractionItem.price * fracTake) / fracParts : 0;
  const fracDown = Math.floor(fracExact * 100 + 1e-7) / 100;
  const fracUp = Math.ceil(fracExact * 100 - 1e-7) / 100;
  const fracIsExact = Math.abs(fracUp - fracDown) < 0.0049; // já cai em centavos exatos
  const fracPrice = fracIsExact ? fracUp : (fracRound === "down" ? fracDown : fracUp);
  // quanto este valor foge do proporcional exato (+ acrescenta / − desconta), sobre a porção
  const fracDiff = Math.round((fracPrice - fracExact) * 10000) / 10000;
  const fracStockLeft = fractionItem
    ? Number(fractionItem.stock_quantity ?? 0) + Number(fractionItem.fraction_leftover ?? 0) - (cartQtyByIdRef.current.get(fractionItem.id) ?? 0)
    : 0;
  const confirmFraction = () => {
    if (!fractionItem || fracTake < 1 || fracTake >= fracParts) return;
    const base = fractionItem;
    const fraction = Math.round((fracTake / fracParts) * 10000) / 10000;
    const label = `${fracTake}/${fracParts} da unidade`;
    setCart((prev) => {
      const next = prev
        .map((i) => (i.cartItemId === base.cartItemId ? { ...i, quantity: i.quantity - 1 } : i))
        .filter((i) => i.quantity > 0);
      next.push({ ...base, cartItemId: `${base.id}-f${Date.now()}`, price: fracPrice, quantity: 1, fraction, dimensionsLabel: label });
      return next;
    });
    setFractionItem(null);
  };
  // volta uma linha fracionada para 1 unidade inteira (preço de tabela)
  const undoFraction = (item: CartItem) => {
    // o item do carrinho já carrega o preço da fração em `price` — o preço de tabela vem do cadastro do produto
    const original = products.find((p) => p.id === item.id);
    if (!original) { setSaleError("Não foi possível voltar para unidade inteira. Remova o item e adicione de novo."); return; }
    setCart((prev) => prev.filter((i) => i.cartItemId !== item.cartItemId));
    addToCartDirect(original);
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

  const removeFromCart = (cartItemId: string) => setCart(cart.filter((i) => i.cartItemId !== cartItemId));

  // ── totals ────────────────────────────────────────────────────────────────────
  const servicesTotal = cartServices.reduce((a, s) => a + s.price * (s.quantity ?? 1), 0);
  const subtotal      = cart.reduce((a, b) => a + b.price * b.quantity, 0) + servicesTotal;

  // Teto de desconto do carrinho = o menor "Desconto Máximo no PDV" entre os itens
  // presentes (produtos sem limite cadastrado — max_discount_pct null/undefined —
  // não restringem nada). undefined aqui significa "sem limite algum no carrinho".
  const cartMaxDiscountPct = cart.reduce<number | undefined>((min, item) => {
    const limit = item.max_discount_pct;
    if (limit == null) return min;
    return min == null ? limit : Math.min(min, limit);
  }, undefined);

  const discountRaw   = Number(discount) || 0;
  const discountValueRaw = discountMode === "%"
    ? Math.min(subtotal * discountRaw / 100, subtotal)
    : Math.min(discountRaw, subtotal);
  // O teto é sempre em % do subtotal, então convertemos o desconto (já em R$ nesse
  // ponto) de volta pra % pra comparar, independente do modo (R$ ou %) escolhido.
  const discountPctEquivalent = subtotal > 0 ? (discountValueRaw / subtotal) * 100 : 0;
  const discountExceedsLimit = cartMaxDiscountPct != null && discountPctEquivalent > cartMaxDiscountPct + 0.001;
  const discountValue = discountExceedsLimit && cartMaxDiscountPct != null
    ? Math.min(subtotal * cartMaxDiscountPct / 100, subtotal)
    : discountValueRaw;

  const surchargeRaw   = Number(surcharge) || 0;
  const surchargeValue = surchargeMode === "%"
    ? subtotal * surchargeRaw / 100
    : surchargeRaw;

  const baseTotal = subtotal - discountValue + surchargeValue;

  const getFeeRate = (p: PaymentEntry) => {
    if (p.method === "credit") return cardFees[p.cardBrand]?.[p.installments - 1] ?? 0;
    if (p.method === "debit")  return cardFees[`debit_${p.cardBrand}`]?.[0] ?? 0;
    if (p.method === "pix")    return cardFees["pix"]?.[0] ?? 0;
    return 0;
  };
  const isPassFee = (p: PaymentEntry) => isFeePassedToCustomer(p.method, p.installments, passFeeByMethod, passFeeToCustomer, interestFree);

  const feeAmount = payments.reduce((sum, p) => {
    const rate = getFeeRate(p);
    if (!rate) return sum;
    const pAmt = Number(p.amount) || 0;
    const ref  = pAmt > 0 ? pAmt : baseTotal;
    return sum + ref * (rate / 100);
  }, 0);

  const passedFeeAmount = payments.reduce((sum, p) => {
    if (!isPassFee(p)) return sum;
    const rate = getFeeRate(p);
    if (!rate) return sum;
    const pAmt = Number(p.amount) || 0;
    const ref  = pAmt > 0 ? pAmt : baseTotal;
    return sum + ref * (rate / 100);
  }, 0);

  const total = Math.round((baseTotal + passedFeeAmount) * 100) / 100;

  // quanto já foi preenchido nos pagamentos
  const paidAmount   = payments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const remaining    = Math.max(0, total - paidAmount);
  const moneyPayment = payments.find((p) => p.method === "money");
  const moneyAmt     = Number(moneyPayment?.amount) || 0;
  const change       = moneyAmt > 0 && paidAmount >= total ? moneyAmt - (total - (paidAmount - moneyAmt)) : 0;
  const terminalPayments = payments.filter((payment) => payment.method === "credit" || payment.method === "debit");
  const terminalPayment = terminalPayments.length === 1 ? terminalPayments[0] : null;
  const shouldSendToTerminal = terminalConfigured && !!terminalPayment;

  const cartQty = cart.reduce((a, b) => a + b.quantity, 0) + cartServices.length;

  // payment helpers
  const updatePayment = (id: string, patch: Partial<PaymentEntry>) =>
    setPayments((ps) => ps.map((p) => p.id === id ? { ...p, ...patch } : p));

  const removePayment = (id: string) =>
    setPayments((ps) => ps.length > 1 ? ps.filter((p) => p.id !== id) : ps);

  // ao adicionar, preenche automaticamente o restante no novo campo
  const addPayment = () => {
    const rem = Math.max(0, total - paidAmount);
    setPayments((ps) => [...ps, { ...newPayment(), amount: rem > 0 ? rem.toFixed(2) : "" }]);
  };

  // ao abrir checkout, preenche automaticamente o valor se só tiver 1 pagamento
  const autoFillFirst = () => {
    setPayments((ps) => {
      if (ps.length === 1 && total > 0) {
        return [{ ...ps[0], amount: total.toFixed(2) }];
      }
      return ps;
    });
  };

  // ao selecionar método, se só tem 1 pagamento, preenche valor automaticamente (exceto dinheiro que o operador digita)
  // Sugestões de valor "redondo" para pagamento em dinheiro (ex.: total R$23 →
  // sugere 25/30/50/100), agilizando o caixa sem precisar calcular troco de cabeça.
  const moneyQuickAmounts = (dueAmount: number): number[] => {
    if (dueAmount <= 0) return [];
    const roundUpTo = (v: number, step: number) => Math.ceil(v / step) * step;
    const candidates = [
      Math.round(dueAmount * 100) / 100, // valor exato
      roundUpTo(dueAmount, 5),
      roundUpTo(dueAmount, 10),
      roundUpTo(dueAmount, 50),
      roundUpTo(dueAmount, 100),
    ];
    return Array.from(new Set(candidates.map((v) => Math.round(v * 100) / 100))).filter((v) => v > 0).slice(0, 5);
  };

  const handleMethodChange = (id: string, method: PaymentMethod) => {
    setPayments((ps) => {
      const updated = ps.map((p) => p.id === id ? { ...p, method, installments: 1 } : p);
      if (updated.length === 1 && method !== "money" && total > 0) {
        return updated.map((p) => p.id === id ? { ...p, amount: total.toFixed(2) } : p);
      }
      // multi-payment: preenche com o restante ao mudar método
      if (updated.length > 1 && method !== "money") {
        const others = updated.filter((p) => p.id !== id).reduce((s, p) => s + (Number(p.amount) || 0), 0);
        const rem = Math.max(0, total - others);
        if (rem > 0) return updated.map((p) => p.id === id ? { ...p, amount: rem.toFixed(2) } : p);
      }
      return updated;
    });
  };

  // permite confirmar mesmo com valor menor (saldo devedor aceito)
  const canFinish = (cart.length > 0 || cartServices.length > 0) && total > 0;

  // Avança para a etapa de pagamento (substitui a área principal, sem overlay)
  const goToPayment = () => {
    if (!canFinish) return;
    setShowCheckout(true);
    setPdvStep("payment");
    setSaleError(null);
    autoFillFirst();
  };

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

  // Paga uma parcela específica (não a dívida em bloco), agora suportando múltiplas
  // formas numa única chamada atômica (dinheiro + cartão, por exemplo).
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

  // Cancela a venda em andamento: limpa carrinho/cliente/pagamentos e volta pra grade.
  // Se o carrinho veio de uma venda em espera retomada, cancela ela de verdade no
  // servidor (devolve o estoque reservado) — senão a reserva ficaria presa pra sempre.
  const cancelSale = async () => {
    if (finishing) return;
    const msg = activeHeldSaleId
      ? "Cancelar esta venda? Os itens do carrinho serão descartados e o estoque reservado na venda em espera será devolvido."
      : "Cancelar esta venda? Os itens do carrinho serão descartados.";
    if (!window.confirm(msg)) return;
    if (activeHeldSaleId && token) {
      try { await cancelHeldSale(token, activeHeldSaleId); } catch (err) { console.error(err); }
      getOpenHeldSalesCount(token).then(setOpenHeldSalesCount).catch(() => {});
    }
    setCart([]);
    setCartServices([]);
    setPayments([newPayment()]);
    setSelectedCustomerId(null);
    setCustomerName("");
    setOrderLabel("");
    setDiscount("");
    setSurcharge("");
    setAppliedReward(null);
    setSelectedSellerId(null);
    setTerminalResult(null);
    setSaleError(null);
    setShowCheckout(false);
    setPdvStep("cart");
    setActiveHeldSaleId(null);
    saleClientIdRef.current = null;
    refreshProducts();
  };

  // Segura a venda atual (comanda): reserva o estoque no servidor e libera o PDV pra
  // atender outro cliente, sem descartar o carrinho. Só disponível na etapa "cart" —
  // ver corte de escopo do plano da feature.
  useEffect(() => {
    fetch("/api/tenant/payment-gateways", { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : []))
      .then((rows: Array<{ provider: string; enabled: boolean; connected: boolean }>) => {
        const ready = (p: string) => Array.isArray(rows) && rows.some((g) => g.provider === p && g.enabled && g.connected);
        setGatewayState({ asaas: ready("asaas"), mercadopago: ready("mercadopago") });
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Orçamento direto do carrinho (não gera venda, não baixa estoque): cliente cadastrado é opcional.
  const createQuoteFromCart = async () => {
    if (creatingQuote || (cart.length === 0 && cartServices.length === 0)) return;
    setCreatingQuote(true);
    try {
      const qty = (i: CartItem) => (i.fraction ? 1 : Math.max(1, Math.round(i.quantity)));
      const res = await fetch("/api/quotes", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          customer_id: selectedCustomerId ?? undefined,
          customer_name: customerName || undefined,
          items: cart.map((i) => ({
            product_id: i.isAvulso ? undefined : i.id,
            name: i.name + (i.variationLabel ? ` - ${i.variationLabel}` : ""),
            quantity: qty(i),
            unit_price: i.price,
            total: i.price * qty(i),
            dimensions_label: i.dimensionsLabel ?? null,
            selected_options: i.selectedOptions ?? null,
          })),
          services: cartServices.map((sv) => ({
            id: sv.id, name: sv.name, price: sv.price, quantity: sv.quantity ?? 1,
            dimensions_label: sv.dimensionsLabel ?? null,
          })),
          discount_type: discountMode === "%" ? "percent" : "fixed",
          discount_value: Number(discount) || 0,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Falha ao criar orçamento");
      setCart([]); setCartServices([]); setDiscount(""); setSurcharge("");
      setSelectedCustomerId(null); setCustomerName("");
      window.location.assign(`/admin/orcamentos/${data.id}`);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Erro ao criar o orçamento.");
    } finally {
      setCreatingQuote(false);
    }
  };

  const holdSale = async () => {
    if (holdingSale || (cart.length === 0 && cartServices.length === 0)) return;
    if (cart.some((i) => i.fraction)) { setSaleError("Venda com item fracionado (meia barra etc.) não pode ficar em espera. Finalize a venda ou volte o item para unidade inteira."); return; }
    setHoldingSale(true);
    try {
      await createHeldSale(token!, {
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
      setTerminalResult(null);
      setSaleError(null);
      setShowCheckout(false);
      setPdvStep("cart");
      setActiveHeldSaleId(null);
      refreshProducts();
      if (token) getOpenHeldSalesCount(token).then(setOpenHeldSalesCount).catch(() => {});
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
    setCartServices((heldSale.snapshot?.cartServices as ServiceItem[] | undefined) ?? []);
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
    setShowCheckout(false);
    setActiveHeldSaleId(heldSale.id);
    if (token) getOpenHeldSalesCount(token).then(setOpenHeldSalesCount).catch(() => {});
  };

  // ── Atalhos rápidos do app desktop (F2/F4/F8/F9), disparados pelo menu nativo ──
  useEffect(() => {
    if (!window.boxsysDesktop?.onShortcut) return;
    const unsubscribe = window.boxsysDesktop.onShortcut((action) => {
      if (action === "focus-search") {
        document.getElementById("pdv-search-input")?.focus();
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

  // Carrega a lista de consignações assim que o drawer de consulta abre
  useEffect(() => {
    if (showConsignmentLookup) searchConsignments();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showConsignmentLookup]);

  // Fecha o popover "Mais" (crediário) ao clicar fora dele
  useEffect(() => {
    if (!morePaymentMenuFor) return;
    const handler = () => setMorePaymentMenuFor(null);
    window.addEventListener("click", handler);
    return () => window.removeEventListener("click", handler);
  }, [morePaymentMenuFor]);

  // Reset dos states de busca ao fechar o drawer de crediário
  useEffect(() => {
    if (!showCrediarioModal) {
      setCrediarioSearch(""); setCrediarioCustomer(null); setCrediarioDebts([]); setCrediarioBulkOpen(false);
      setCrediarioExpandedId(null); setCrediarioPayAmount({}); setCrediarioPaySegments({});
    }
  }, [showCrediarioModal]);

  // ── Atalhos de teclado via DOM (funcionam em qualquer navegador, não só no
  // app desktop). Ignorados quando o foco está em campo editável, exceto F9
  // (confirmar/avançar), que faz sentido mesmo digitando um valor.
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable = !!target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);

      if (e.key === "F9") {
        e.preventDefault();
        if (pdvStep === "payment") { if (canFinish && !finishing) handleFinishSale(); }
        else { goToPayment(); }
        return;
      }
      if (isEditable) return;

      if (e.key === "F2") {
        e.preventDefault();
        document.getElementById("pdv-search-input")?.focus();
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

  // ── receipt helpers ───────────────────────────────────────────────────────────
  const buildPaymentLines = (sale: CompletedSale) =>
    sale.payments.map((p) => {
      const brand = (p.method === "debit" || p.method === "credit") && p.cardBrand !== "other"
        ? `/${p.cardBrand.toUpperCase()}` : "";
      const inst  = p.method === "credit" && p.installments > 1 ? ` ${p.installments}X` : "";
      return `${PM_LABEL[p.method]}${brand}${inst}: R$ ${Number(p.amount).toFixed(2)}`;
    }).join(" | ");

  const buildThermalText = (sale: CompletedSale) => {
    const now = new Date();
    const dateTime = now.toLocaleString("pt-BR");
    const orderId = String(sale.orderId).padStart(6, "0");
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
    receipt += `${row(dateTime, `COO: ${orderId}`)}\n${rule}\n`;
    receipt += `${center("CUPOM")}\n${thin}\n`;
    receipt += "ITEM  CÓDIGO  DESCRIÇÃO / QTD x UNITÁRIO\n";
    receipt += `${thin}\n`;
    sale.items.forEach((item, index) => {
      // Item avulso (sem cadastro no catálogo) ou serviço não tem código de barras/SKU —
      // deixa em branco em vez de inventar um valor.
      const code = truncate(item.code || "", 7).padEnd(7, " ");
      receipt += `${String(index + 1).padStart(3, "0")}   ${code} ${truncate(item.name, 26)}\n`;
      receipt += row(`      ${item.quantity} UN x ${money(item.price)}`, money(item.price * item.quantity)) + "\n";
    });
    receipt += `${thin}\n`;
    receipt += row("Cliente", sale.customerName || "Consumidor final") + "\n";
    if (sale.orderLabel) receipt += row("Obra/Ref.", sale.orderLabel) + "\n";
    receipt += row("Qtde. Total Itens", String(sale.items.reduce((sum, item) => sum + item.quantity, 0))) + "\n";
    if (sale.discountValue > 0 || sale.surchargeValue > 0) receipt += row("Subtotal", `R$ ${money(sale.subtotal)}`) + "\n";
    if (sale.discountValue > 0) receipt += row("Desconto", `- R$ ${money(sale.discountValue)}`) + "\n";
    if (sale.surchargeValue > 0) receipt += row("Acréscimo", `+ R$ ${money(sale.surchargeValue)}`) + "\n";
    receipt += `${rule}\n${row("Valor Total R$", money(sale.total))}\n${rule}\n`;
    sale.payments.forEach((payment) => {
      const installments = payment.method === "credit" && payment.installments > 1 ? ` ${payment.installments}x` : "";
      receipt += row(`Forma Pagamento: ${PM_LABEL[payment.method]}${installments}`, `R$ ${money(Number(payment.amount))}`) + "\n";
    });
    if (sale.change > 0) receipt += row("Troco R$", money(sale.change)) + "\n";
    receipt += `${thin}\n${buildReceiptFooterText(tenant.policies)}${center("Obrigado pela preferência!")}\n${center("Volte sempre!")}\n\n\n`;
    return receipt;
  };

  const buildThermalHtml = (sale: CompletedSale) => {
    const orderId = String(sale.orderId).padStart(6, "0");
    const receipt = buildThermalText(sale);

    return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Cupom #${orderId}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { margin: 0; padding: 0; width: 80mm; }
    body {
      font-family: 'Courier New', Courier, monospace;
      font-size: 10px;
      line-height: 1.35;
      width: 80mm;
      padding: 2mm 4mm;
      margin: 0;
      white-space: pre;
      background: white;
      color: black;
    }
    @media print {
      @page { margin: 0; size: 80mm auto; }
      body { margin: 0; padding: 2mm 4mm; width: 80mm; }
    }
  </style>
</head>
<body>${receipt}</body>
</html>`;
  };

  const buildPDFHtml = (sale: CompletedSale) => {
    const now = new Date().toLocaleString("pt-BR");
    const orderId = String(sale.orderId).padStart(5, "0");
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
  .doc-badge .kind { font-size: 9px; font-weight: 800; color: #fff; background: ${accent}; text-transform: ; letter-spacing: 2px; padding: 4px 10px; border-radius: 3px; display: inline-block; }
  .doc-badge .num { font-size: 24px; font-weight: 900; margin-top: 8px; }
  .doc-badge .date { font-size: 11px; color: #64748b; margin-top: 2px; }
  .doc-body { padding: 22px 26px; }
  .field-row { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; padding: 12px 0; border-bottom: 1px solid #e2e8f0; }
  .field-row .field-label { font-size: 9px; font-weight: 800; color: #94a3b8; text-transform: ; letter-spacing: 1.5px; margin-bottom: 3px; }
  .field-row .field-value { font-size: 13px; font-weight: 700; }
  .section-title { font-size: 10px; font-weight: 800; color: #94a3b8; text-transform: ; letter-spacing: 2.5px; margin: 20px 0 10px; }
  table.items { width: 100%; border-collapse: collapse; }
  table.items thead th { font-size: 9px; font-weight: 800; text-transform: ; letter-spacing: 1.5px; color: #94a3b8; padding: 0 0 8px; border-bottom: 1.5px solid #cbd5e1; text-align: left; }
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

    <div class="section-title">Itens da Venda</div>
    <table class="items">
      <thead><tr><th>Produto</th><th>Qtd</th><th>Unit.</th><th>Total</th></tr></thead>
      <tbody>${sale.items.map((item) => `
        <tr>
          <td>${item.name}${item.dimensionsLabel ? `<div class="item-dims">${item.dimensionsLabel}</div>` : ""}</td>
          <td>${item.dimensionsLabel ? "—" : item.quantity}</td>
          <td>R$ ${item.price.toFixed(2)}</td>
          <td class="total-cell">R$ ${(item.price * item.quantity).toFixed(2)}</td>
        </tr>`).join("")}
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
    ${buildReceiptFooterHtml(tenant.policies)}
    Este documento é um comprovante de venda e não possui valor fiscal.<br/>
    Gerado por BoxSys Store em ${now}
  </div>
</div>
</body></html>`;
  };

  const buildWhatsAppText = (sale: CompletedSale) => {
    const now = new Date().toLocaleString("pt-BR");
    const payLines = buildPaymentLines(sale);
    return [
      `*${sale.tenantName}*`,
      `Comprovante #${String(sale.orderId).padStart(5, "0")} — ${now}`,
      ``,
      `*Cliente:* ${sale.customerName || "Consumidor Final"}`,
      ``,
      `*Itens:*`,
      ...sale.items.map((i) => `• ${i.name} × ${i.quantity}  →  R$ ${(i.price * i.quantity).toFixed(2)}`),
      ``,
      sale.discountValue > 0 ? `Desconto: − R$ ${sale.discountValue.toFixed(2)}` : null,
      `*TOTAL: R$ ${sale.total.toFixed(2)}*`,
      `Pagamento: ${payLines}`,
      sale.change > 0 ? `Troco: R$ ${sale.change.toFixed(2)}` : null,
      ``,
      `Obrigado pela preferência! 🙏`,
    ].filter((l) => l !== null).join("\n");
  };

  const buildWarrantyPdfHtml = (sale: CompletedSale) => buildWarrantyDocumentHtml(tenant, {
    id: sale.orderId,
    created_at: new Date().toISOString(),
    customer_name: sale.customerName,
    customer_phone: whatsappPhone,
    payment_method: sale.payments.map((payment) => `${payment.method}-${payment.cardBrand}-${payment.installments}x:${payment.amount}`).join("|"),
    total_amount: sale.total,
    items: sale.items.map((item) => ({ product_name: item.name, quantity: item.quantity, unit_price: item.price })),
  });

  const handleSendWhatsappDocument = async () => {
    if (!completedSale || waSending) return;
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
    Object.assign(iframe.style, { position: "fixed", right: "0", bottom: "0", width: "0", height: "0", border: "none" });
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
      const result = await printReceiptCopies(buildThermalText(sale));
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

  // Sugestões de nome pra "+ Novo Vendedor" a partir dos usuários (login) já
  // cadastrados no tenant — Vendedor e Usuário continuam sendo dois cadastros
  // separados no banco (Vendedor não tem senha/login), isso só evita digitar de
  // novo um nome que já existe como usuário do sistema.
  const openNewSellerModal = () => {
    setShowNewSellerModal(true);
    if (!token) return;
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
    if (!name || savingNewSeller || !token) return;
    setSavingNewSeller(true);
    try {
      const res = await fetch("/api/sellers", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ name }),
      });
      if (!res.ok) throw new Error();
      const created = await res.json();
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

  // Comprovante impresso ao fechar o caixa — resumo de entradas por forma de
  // pagamento (esperado x contado x diferença). Só chamado quando "Imprimir via
  // de fechamento de caixa" está ativo nas Configurações. Texto compartilhado
  // com o Histórico de Caixa (reimpressão) — precisa ser o MESMO cupom nos
  // dois lugares, ver buildCashCloseReceiptText em lib/thermalReceipt.ts.
  const printCashCloseReceiptText = async (session: ClosedCashSession) => {
    const receiptText = await buildCashCloseFullReceiptText(tenant.name, operatorName, session, PM_LABEL, token);
    await printThermalText(receiptText, "Fechamento de Caixa");
  };

  // Terminais desktop pareados que tenham uma impressora "receipt" — só faz
  // sentido oferecer quando este navegador/celular não tem impressora própria.
  useEffect(() => {
    if (window.boxsysDesktop || !token) return;
    fetchRemotePrintTerminals(token)
      .then((terminals) => setRemoteTerminals(terminals.filter((t) => t.printers.some((p) => p.role === "receipt"))))
      .catch(() => {});
  }, [token]);

  const handleRemotePrint = async (sale: CompletedSale, terminalId: number) => {
    if (!token) return;
    setRemotePrintSending(terminalId);
    setPrintError(null);
    try {
      const result = await requestRemotePrint(token, terminalId, "receipt", buildThermalText(sale));
      if (!result.ok) setPrintError(result.error || "Falha ao pedir impressão remota.");
    } catch {
      setPrintError("Falha ao pedir impressão remota. Verifique sua conexão.");
    } finally {
      setRemotePrintSending(null);
    }
  };

  // ── finish sale ───────────────────────────────────────────────────────────────
  const handleFinishSale = async () => {
    if (!canFinish || finishing || finishingRef.current) return;
    if (payments.some((p) => p.method === "crediario") && !selectedCustomerId) {
      setSaleError("Selecione um cliente para vender no crediário");
      return;
    }
    if (payments.some((p) => p.method === "boleto") && !selectedCustomerId) {
      setSaleError("Selecione um cliente para vender no boleto");
      return;
    }
    finishingRef.current = true;
    setFinishing(true);
    setSaleError(null);
    if (!saleClientIdRef.current) saleClientIdRef.current = crypto.randomUUID();
    try {
      const pmString = payments.map((p) => {
        const brand = (p.method === "debit" || p.method === "credit") ? `-${p.cardBrand}` : "";
        const inst  = p.method === "credit" && p.installments > 1 ? `-${p.installments}x` : "";
        return `${p.method}${brand}${inst}:${Number(p.amount).toFixed(2)}`;
      }).join("|");

      const crediarioPayment = payments.find((p) => p.method === "crediario");
      const boletoPayment = payments.find((p) => p.method === "boleto");

      const res = await fetch("/api/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          items: cart.map((i) => ({
            id: i.isAvulso ? undefined : i.id,
            quantity: i.quantity,
            price: i.price,
            selectedOptions: i.selectedOptions ?? null,
            dimensionsLabel: i.dimensionsLabel ?? null,
            measuredQuantity: i.measuredQuantity ?? null,
            fraction: i.fraction ?? null,
            heldSaleItemId: i.heldSaleItemId ?? undefined,
            isAvulso: i.isAvulso ?? undefined,
            name: i.isAvulso ? i.name : undefined,
            ncm: i.isAvulso ? (i.ncm || undefined) : undefined,
          })),
          services: cartServices.map((s) => ({ id: s.id, name: s.name, price: s.price, quantity: s.quantity ?? 1, dimensionsLabel: s.dimensionsLabel ?? null })),
          customerName,
          customerId: selectedCustomerId ?? undefined,
          customerDocument: !selectedCustomerId && customerDocument ? customerDocument : undefined,
          orderLabel: orderLabel.trim() || undefined,
          totalAmount: total,
          paymentMethod: pmString,
          discount: discountValue,
          surcharge: surchargeValue > 0 ? surchargeValue : undefined,
          sellerId: selectedSellerId ?? undefined,
          passFeeToCustomer,
          passFeeByMethod,
          crediarioInstallments: crediarioPayment?.crediarioInstallments ?? undefined,
          crediarioFirstDueDate: crediarioPayment?.crediarioFirstDueDate ?? undefined,
          boletoInstallments: boletoPayment?.crediarioInstallments ?? undefined,
          boletoFirstDueDate: boletoPayment?.crediarioFirstDueDate ?? undefined,
          cashSessionId: cashSession?.id ?? null,
          heldSaleId: activeHeldSaleId ?? undefined,
          clientSaleId: saleClientIdRef.current,
          changeAmount: change > 0 ? change : undefined,
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        const msg = errData.detail || errData.error || `Erro ${res.status} ao processar venda`;
        setSaleError(msg);
        return;
      }
      const data = await res.json();

        // redeem reward if applied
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

        let pointsEarned: number | undefined;
        if (selectedCustomerId && loyaltyProgram?.is_active && loyaltyProgram.spend_per_point > 0) {
          pointsEarned = Math.floor(total / loyaltyProgram.spend_per_point);
          if (pointsEarned <= 0) pointsEarned = undefined;
        }

        const sale: CompletedSale = {
          orderId: data.orderId,
          customerId: selectedCustomerId,
          customerName,
          orderLabel: orderLabel.trim() || undefined,
          payments: payments.map((p) => ({ ...p })),
          items: [
            ...cart.map((i) => ({ name: i.name, quantity: i.quantity, price: i.price, image_url: i.image_url, dimensionsLabel: i.dimensionsLabel, code: i.isAvulso ? undefined : (i.barcode || i.sku) })),
            ...cartServices.map((s) => ({ name: s.name, quantity: s.quantity ?? 1, price: s.price, dimensionsLabel: s.dimensionsLabel })),
          ],
          subtotal, discountValue, surchargeValue, feeAmount: passedFeeAmount, total,
          change: change > 0 ? change : 0,
          tenantName:     tenant.name,
          tenantAddress:  tenant.address_street
            ? [
                `${tenant.address_street}${tenant.address_number ? ", " + tenant.address_number : ""}`,
                tenant.address_complement,
                tenant.address_district,
                tenant.address_city && tenant.address_state
                  ? `${tenant.address_city} - ${tenant.address_state}`
                  : (tenant.address_city ?? tenant.address_state ?? ""),
                tenant.address_zip,
              ].filter(Boolean).join(" | ")
            : (tenant.address ?? ""),
          tenantWhatsapp: tenant.whatsapp ?? "",
          tenantDocument: tenant.document ?? "",
          tenantLogo:     tenant.logo_url ?? "",
          tenantColor:    tenant.primary_color ?? "#2563eb",
          cardFees, pointsEarned, rewardApplied,
        };
        saleClientIdRef.current = null;
        setCompletedSale(sale);
        // Imprime o cupom não fiscal automaticamente ao concluir a venda, só quando
        // rodando no app desktop (Electron) com impressora configurada — em
        // navegador comum o toggle não tem efeito, nunca abre diálogo sozinho.
        if (autoPrintReceipt && window.boxsysDesktop?.printReceipt) {
          printThermalReceipt(sale);
        }
        setNfceInvoice(null);
        setNfceRequested(false); setNfceEmitting(false); setNfceEmitError(null);
        setCart([]); setCartServices([]); setCustomerName(""); setSelectedCustomerId(null); setOrderLabel("");
        setCustomerPoints(0); setAppliedReward(null); setDiscount(""); setSurcharge("");
        setPayments([newPayment()]); setSelectedSellerId(null);
        setShowCheckout(false);
        setPdvStep("cart");
        setShowReceipt(true);
        setWhatsappPhone(""); setShowPhoneInput(false);
        setWaSending(false); setWaSendError(null); setWaSent(false); setWaSentWarranty(false); setSendWarrantyWithReceipt(false);
        if (activeHeldSaleId) {
          setActiveHeldSaleId(null);
          if (token) getOpenHeldSalesCount(token).then(setOpenHeldSalesCount).catch(() => {});
        }
        // Sem .catch(): se essa chamada falhar (ou devolver o corpo de erro em vez de um
        // array), Array.isArray(d) já cai em "[]" e apaga o catálogo inteiro da tela — o
        // usuário via isso como "o PDV sumiu" ao fechar o modal da venda. Mantém a lista
        // atual em caso de falha em vez de zerar o grid.
        fetch("/api/products", { headers: { Authorization: `Bearer ${token}` } })
          .then((r) => r.json())
          .then((d) => { if (Array.isArray(d)) setProducts(d); })
          .catch(() => {});
        fetchRecentOrders();
    } catch (e) {
      console.error("Sale failed", e);
      setSaleError("Erro inesperado ao processar venda. Tente novamente.");
    }
    finally { finishingRef.current = false; setFinishing(false); }
  };

  const handleChargeTerminal = async () => {
    if (!canFinish || terminalCharging) return;
    setTerminalCharging(true);
    setTerminalResult(null);
    setSaleError(null);
    try {
      const cardPayment = payments.find((p) => p.method === "credit" || p.method === "debit");
      const amount = cardPayment ? Number(cardPayment.amount) || total : total;
      const res = await fetch("/api/terminals/charge", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          amount,
          installments: cardPayment?.installments ?? 1,
          mode: cardPayment?.method === "debit" ? "debit" : "credit",
          description: `Venda PDV`,
        }),
      });
      let tx = await res.json();
      if (!res.ok) {
        setSaleError(tx?.error ?? "Erro ao cobrar na maquininha.");
        return;
      }

      // Mercado Pago Point é assíncrono: a cobrança fica "pending" até o
      // cliente aproximar o cartão no aparelho físico — faz polling curto
      // até sair do estado intermediário.
      if (tx.status === "pending" && tx.id) {
        for (let attempt = 0; attempt < 30 && tx.status === "pending"; attempt++) {
          await new Promise((r) => setTimeout(r, 2000));
          const pollRes = await fetch(`/api/terminals/transactions/${tx.id}`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (pollRes.ok) tx = await pollRes.json();
        }
      }

      if (tx.status === "approved") {
        setTerminalResult({ status: "approved", brand: tx.brand, authCode: tx.authorizationCode });
        // Finaliza a venda automaticamente após aprovação
        await handleFinishSale();
      } else {
        setSaleError(`Pagamento ${tx.status === "denied" ? "negado" : tx.status} pela maquininha.`);
      }
    } catch {
      setSaleError("Erro de conexão com o terminal.");
    } finally {
      setTerminalCharging(false);
    }
  };

  const refreshProducts = () => {
    setLoading(true);
    const headers = { Authorization: `Bearer ${token}` };
    Promise.all([
      fetch("/api/products",   { headers }).then((r) => r.json()),
      fetch("/api/categories", { headers }).then((r) => r.json()),
    ]).then(([prods, cats]) => {
      setProducts(Array.isArray(prods) ? prods : []);
      setCategories(Array.isArray(cats) ? cats : []);
      setLoading(false);
    });
  };

  const filteredProducts = useMemo(() => products.filter((p) => {
    if (selectedCategory && p.category_id !== selectedCategory) return false;
    if (searchTerm) {
      const q = searchTerm.toLowerCase();
      const matches = p.name.toLowerCase().includes(q)
        || (p.sku ?? "").toLowerCase().includes(q)
        || (p.barcode ?? "").toLowerCase().includes(q);
      if (!matches) return false;
    }
    if (!sellWithoutStockControl && !productHasStock(p)) return false;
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
    for (const i of cart) m.set(i.id, (m.get(i.id) ?? 0) + i.quantity * (i.fraction ?? 1));
    return m;
  }, [cart]);
  cartQtyByIdRef.current = cartQtyById;

  const pmLabel = (pm: string) => {
    const map: Record<string, string> = { money: "Dinheiro", pix: "PIX", debito: "Débito", credito: "Crédito" };
    return map[pm.split("-")[0].replace("é","e").replace("ó","o")] ?? pm;
  };

  // ── render ────────────────────────────────────────────────────────────────────
  if (!cashSessionLoading && requireCashSession && !cashSession) {
    return (
      <OpenCashSessionScreen
        operatorName={operatorName}
        onOpen={async (amount, note) => {
          const session = await apiOpenCashSession(token!, amount, note);
          setCashSession(session);
        }}
      />
    );
  }

  return (
    <div className="h-full flex flex-col overflow-hidden bg-slate-100 font-sans [&_button]:cursor-pointer [&_button:disabled]:cursor-not-allowed">

      {/* ── TOP BAR ─────────────────────────────────────────────────────────── */}
      <header className="flex items-center justify-between px-5 shrink-0 bg-white border-b border-slate-200 shadow-sm"
        style={{ paddingTop: "env(safe-area-inset-top, 0px)", height: "calc(3.5rem + env(safe-area-inset-top, 0px))" }}>

        {/* Logo + nome */}
        <div className="flex items-center gap-3">
          {pdvStep === "payment" && showCheckout && (
            <Button variant="outline" size="lg" onClick={() => setPdvStep("cart")} disabled={finishing}
              iconLeft={<ChevronLeft size={13} />} className="shrink-0 mr-1">
              <span className="hidden sm:inline">Voltar</span>
            </Button>
          )}
          {tenant.logo_url ? (
            <img src={tenant.logo_url} alt={tenant.name} className="h-8 w-auto max-w-[72px] object-contain rounded-lg" />
          ) : (
            <div className="w-9 h-9 rounded-lg flex items-center justify-center text-white font-semibold text-[13px] shadow"
              style={{ background: "linear-gradient(135deg, #3b82f6, #1d4ed8)" }}>
              {tenant.name.charAt(0).toUpperCase()}
            </div>
          )}
          <div>
            <p className="text-[13px] font-semibold text-slate-800 leading-none">{tenant.name}</p>
            <div className="flex items-center gap-1.5 mt-0.5">
              <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              <span className="text-[10px] font-semibold text-slate-400">PDV Interno</span>
            </div>
          </div>
        </div>

        {/* Câmera do celular (somente no app Android): botão flutuante, já que a barra do leitor some em tela pequena */}
        {!(pdvStep === "payment" && showCheckout) && (
          <div className="fixed bottom-4 right-3 z-30 opacity-80">
            <CameraScanButton variant="fab" onScan={(c) => handleScan(c)} />
          </div>
        )}

        {/* Scanner status — centro (some durante o pagamento e em telas pequenas, sem leitor físico) */}
        {!(pdvStep === "payment" && showCheckout) && (
          <div className="hidden md:flex flex-1 min-w-0 justify-center px-2 min-[1800px]:px-6 shrink">
            <div className={cn(
              "flex items-center gap-2 px-3 h-7 rounded-lg border text-[11px] font-semibold transition-all duration-300",
              scanFeedback === "ok"  ? "bg-emerald-50 border-emerald-300 text-emerald-600" :
              scanFeedback === "err" ? "bg-red-50 border-red-300 text-red-500" :
              "bg-slate-100 border-slate-200 text-slate-400"
            )}>
              <Barcode size={11} />
              {scanFeedback === "ok" ? "Adicionado!" : scanFeedback === "err" ? "Não encontrado" : "Scanner pronto"}
              <input
                ref={scanInputRef}
                value={scanCode}
                onChange={(e) => setScanCode(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { handleScan(scanCode); e.preventDefault(); } }}
                className="absolute opacity-0 w-0 h-0 pointer-events-none"
              />
            </div>
          </div>
        )}

        {/* Ações direita */}
        {pdvStep === "payment" && showCheckout ? (
          <div className="flex items-center gap-3">
            <div className="text-right">
              <p className="text-[10px] font-semibold text-slate-400">{cartQty} {cartQty === 1 ? "item" : "itens"}</p>
              <p className="text-[18px] font-mono font-semibold text-slate-800 leading-none">R$ {total.toFixed(2)}</p>
            </div>
          </div>
        ) : (
          <div className="hidden lg:flex items-center gap-1 min-[1800px]:gap-2 min-w-0 overflow-x-auto pdv-scroll-light shrink pr-2 pt-2 -mt-2">
            {requireCashSession && cashSession && (
              <Button variant="outline" size="lg" onClick={() => setShowCloseCashModal(true)} title="Fechar Caixa" aria-label="Fechar Caixa"
              iconLeft={<Wallet size={11}  />} className="shrink-0 px-2 min-[1800px]:px-3">
              <span className="hidden min-[1800px]:inline">Fechar Caixa</span>
            </Button>
            )}
            <Button variant="outline" size="lg" onClick={refreshProducts} title="Atualizar produtos" aria-label="Atualizar produtos"
              iconLeft={<RefreshCw size={11} className={loading ? "animate-spin" : ""} />} className="shrink-0 px-2 min-[1800px]:px-3">
              <span className="hidden min-[1800px]:inline">Atualizar</span>
            </Button>
            <Button variant={showRightPanel ? "primary" : "outline"} size="lg"
              onClick={() => { setShowRightPanel(!showRightPanel); if (!showRightPanel) fetchRecentOrders(); }}
              title="Pedidos Recentes" aria-label="Pedidos Recentes" aria-pressed={showRightPanel}
              iconLeft={<Receipt size={11} />} className="shrink-0 px-2 min-[1800px]:px-3">
              <span className="hidden min-[1800px]:inline">Recentes</span>
            </Button>
            <Button variant="primary" size="lg" onClick={() => window.open("/pdv", "_blank", "noopener,noreferrer")}
              title="Abrir PDV Externo" aria-label="Abrir PDV Externo"
              iconLeft={<ExternalLink size={11} />} className="shrink-0 px-2 min-[1800px]:px-3">
              <span className="hidden min-[1800px]:inline">PDV Externo</span>
            </Button>
            <div className="w-px h-5 bg-slate-200 mx-0.5 shrink-0" />
            <Button variant="outline" size="lg" onClick={() => setShowCrediarioModal(true)} title="Crediário (F6)" aria-label="Crediário (F6)"
              iconLeft={<Wallet size={11}  />} className="shrink-0 px-2 min-[1800px]:px-3">
              <span className="hidden min-[1800px]:inline">Crediário</span>
            </Button>
            <Button variant="outline" size="lg" onClick={() => setShowCustomerLookup(true)} title="Consultar Cliente (F7)" aria-label="Consultar Cliente (F7)"
              iconLeft={<User size={11}  />} className="shrink-0 px-2 min-[1800px]:px-3">
              <span className="hidden min-[1800px]:inline">Cliente</span>
            </Button>
            <Button variant="outline" size="lg" onClick={() => setShowConsignmentLookup(true)} title="Consultar Consignado (F8)" aria-label="Consultar Consignado (F8)"
              iconLeft={<ShoppingBag size={11}  />} className="shrink-0 px-2 min-[1800px]:px-3">
              <span className="hidden min-[1800px]:inline">Consignado</span>
            </Button>
            <Button variant="outline" size="lg" onClick={() => setShowHeldSalesDrawer(true)} title={getStoredUser()?.food_enabled ? "Comandas" : "Vendas Abertas"} aria-label={getStoredUser()?.food_enabled ? "Comandas" : "Vendas Abertas"}
              iconLeft={<Clock size={11} />} className="relative shrink-0 px-2 min-[1800px]:px-3">
              <span className="hidden min-[1800px]:inline">Vendas Abertas</span>
              {openHeldSalesCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-[16px] h-[16px] px-1 rounded-full bg-amber-500 text-white text-[10px] font-semibold flex items-center justify-center leading-none">
                  {openHeldSalesCount > 99 ? "99+" : openHeldSalesCount}
                </span>
              )}
            </Button>
            <Button variant="outline" size="lg" onClick={() => setShowSaleHistoryDrawer(true)} title="Histórico de Vendas" aria-label="Histórico de Vendas"
              iconLeft={<Printer size={11}  />} className="shrink-0 px-2 min-[1800px]:px-3">
              <span className="hidden min-[1800px]:inline">Reimprimir Venda</span>
            </Button>
          </div>
        )}

        {/* Ações direita — mobile: refresh + menu "mais" com o resto */}
        {!(pdvStep === "payment" && showCheckout) && (
          <div className="flex lg:hidden items-center gap-1.5 relative">
            <IconButton variant="outline" size="lg" onClick={refreshProducts} title="Atualizar produtos" aria-label="Atualizar produtos">
              <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
            </IconButton>
            <IconButton variant={showMobileActionsMenu ? "primary" : "outline"} size="lg" onClick={() => setShowMobileActionsMenu((v) => !v)} title="Mais ações" aria-label="Mais ações"
              className="relative">
              <MoreVertical size={16} />
              {openHeldSalesCount > 0 && !showMobileActionsMenu && (
                <span className="absolute -top-1 -right-1 min-w-[15px] h-[15px] px-1 rounded-full bg-amber-500 text-white text-[10px] font-semibold flex items-center justify-center leading-none">
                  {openHeldSalesCount > 99 ? "99+" : openHeldSalesCount}
                </span>
              )}
            </IconButton>
            <AnimatePresence>
              {showMobileActionsMenu && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setShowMobileActionsMenu(false)} />
                  <motion.div
                    initial={{ opacity: 0, y: -6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.98 }}
                    transition={{ duration: 0.12 }}
                    className="absolute right-0 top-11 w-60 bg-white rounded-lg border border-slate-200 shadow-sm z-50 p-1.5"
                  >
                    {requireCashSession && cashSession && (
                      <Button variant="ghost" size="lg" fullWidth className="h-10 justify-start px-3" onClick={() => { setShowCloseCashModal(true); setShowMobileActionsMenu(false); }} iconLeft={<Wallet size={14} />}>Fechar Caixa</Button>
                    )}
                    <Button variant="ghost" size="lg" fullWidth className="h-10 justify-start px-3" onClick={() => { setShowRightPanel(!showRightPanel); if (!showRightPanel) fetchRecentOrders(); setShowMobileActionsMenu(false); }} iconLeft={<Receipt size={14} />}>Recentes</Button>
                    <Button variant="ghost" size="lg" fullWidth className="h-10 justify-start px-3" onClick={() => { window.open("/pdv", "_blank", "noopener,noreferrer"); setShowMobileActionsMenu(false); }} iconLeft={<ExternalLink size={14} />}>PDV Externo</Button>
                    <div className="h-px bg-slate-100 my-1" />
                    <Button variant="ghost" size="lg" fullWidth className="h-10 justify-start px-3" onClick={() => { setShowCrediarioModal(true); setShowMobileActionsMenu(false); }} iconLeft={<Wallet size={14} />}>Crediário</Button>
                    <Button variant="ghost" size="lg" fullWidth className="h-10 justify-start px-3" onClick={() => { setShowCustomerLookup(true); setShowMobileActionsMenu(false); }} iconLeft={<User size={14} />}>Cliente</Button>
                    <Button variant="ghost" size="lg" fullWidth className="h-10 justify-start px-3" onClick={() => { setShowConsignmentLookup(true); setShowMobileActionsMenu(false); }} iconLeft={<ShoppingBag size={14} />}>Consignado</Button>
                    <Button variant="ghost" size="lg" fullWidth className="h-10 justify-between px-3" onClick={() => { setShowHeldSalesDrawer(true); setShowMobileActionsMenu(false); }}>
                      <span className="flex items-center gap-2.5"><Clock size={14} /> Vendas Abertas</span>
                      {openHeldSalesCount > 0 && (
                        <Badge size="sm" color="warning">{openHeldSalesCount > 99 ? "99+" : openHeldSalesCount}</Badge>
                      )}
                    </Button>
                    <Button variant="ghost" size="lg" fullWidth className="h-10 justify-start px-3" onClick={() => { setShowSaleHistoryDrawer(true); setShowMobileActionsMenu(false); }} iconLeft={<Printer size={14} />}>Reimprimir Venda</Button>
                  </motion.div>
                </>
              )}
            </AnimatePresence>
          </div>
        )}
      </header>

      {/* ── BODY ────────────────────────────────────────────────────────────── */}
      {pdvStep === "cart" && (
      <div className="flex-1 flex overflow-hidden">

        {/* ── PRODUTOS ────────────────────────────────────────────────────── */}
        <div className="flex-1 flex flex-col gap-2.5 overflow-hidden p-4">

          {/* Busca */}
          <div className="flex gap-2 items-center">
            <Input id="pdv-search-input" size="lg" type="text" placeholder={showServicesTab ? "Buscar serviço..." : "Buscar por nome, código ou código de barras..."}
              aria-label="Buscar no PDV" iconLeft={<Search size={14} />}
              value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)}
              wrapperClassName="flex-1" />
            {/* Item avulso — venda rápida sem cadastro no catálogo */}
            <Button variant="outline" size="lg" onClick={() => setShowAvulsoModal(true)} title="Item Avulso" aria-label="Item Avulso"
              iconLeft={<PlusCircle size={14} />} className="shrink-0 h-10 border-emerald-200 text-emerald-600 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700">
              <span className="hidden sm:inline">Avulso</span>
            </Button>
            {/* Botão carrinho mobile */}
            <Button variant="primary" size="lg" onClick={goToPayment} disabled={cartQty === 0} aria-label="Ir para o pagamento"
              iconLeft={<ShoppingCart size={14} />} className="lg:hidden relative h-10 px-4">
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
              {/* Aba Serviços — sempre visível se houver serviços */}
              {services.length > 0 && (
                <button
                  onClick={() => { setShowServicesTab(true); setSelectedCategory(null); }}
                  className={cn(
                    "shrink-0 h-7 px-3 rounded-lg text-[11px] font-semibold transition-all border flex items-center gap-1.5",
                    showServicesTab
                      ? "text-white border-blue-500 shadow"
                      : "bg-white text-slate-500 border-slate-200 hover:border-blue-300 hover:text-blue-600"
                  )}
                  style={showServicesTab ? { background: "linear-gradient(135deg,#3b82f6,#1d4ed8)" } : {}}
                >
                  <Wrench size={9} />
                  Serviços
                  {cartServices.length > 0 && (
                    <span className={cn("w-4 h-4 rounded-full text-[10px] font-semibold flex items-center justify-center",
                      showServicesTab ? "bg-white text-blue-700" : "bg-blue-600 text-white"
                    )}>{cartServices.length}</span>
                  )}
                </button>
              )}
              {/* Abas de produtos */}
              {categories.length > 0 && [{ id: null as number | null, name: "Todos" }, ...categories.map(c => ({ id: c.id as number | null, name: c.name, icon: c.icon, color: c.color }))].map((cat) => (
                <button key={cat.id ?? "all"}
                  onClick={() => { setSelectedCategory(cat.id); setShowServicesTab(false); }}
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

          {/* Grid de produtos OU grid de serviços */}
          <div className="flex-1 overflow-y-auto pr-1 pb-2 admin-scroll">
            {showServicesTab ? (
              /* ── ABA SERVIÇOS ── */
              services.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center gap-3">
                  <Wrench size={44} className="text-slate-300" strokeWidth={1} />
                  <p className="text-[11px] font-semibold text-slate-400">Nenhum serviço cadastrado</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-2.5">
                  {services.filter((s) => !searchTerm || s.name.toLowerCase().includes(searchTerm.toLowerCase()) || (s.category_ref?.name ?? "").toLowerCase().includes(searchTerm.toLowerCase())).map((svc) => {
                    const cartEntry = cartServices.find((s) => s.id === svc.id);
                    const catMeta = svc.category_ref ?? UNCATEGORIZED_SERVICE_CATEGORY;
                    const catColor = catMeta.color || "#64748b";
                    const CatIcon = getCategoryIcon(catMeta.icon);
                    const unitAbbr = SERVICE_UNITS.find((u) => u.value === svc.unit)?.abbr ?? (svc.unit ?? "un");
                    return (
                      <motion.button
                        layout
                        key={svc.id}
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
                          "bg-white rounded-lg border flex flex-col items-start group relative text-left overflow-hidden transition-all duration-200",
                          cartEntry
                            ? "border-blue-400 shadow-sm shadow-blue-100"
                            : "border-slate-200 hover:border-blue-300 hover:shadow-sm hover:shadow-blue-50"
                        )}
                      >
                        {/* Ícone categoria */}
                        <div className="w-full aspect-[4/3] flex items-center justify-center relative" style={{ background: `${catColor}14` }}>
                          <div className="w-14 h-14 rounded-lg flex items-center justify-center" style={{ background: `${catColor}26`, color: catColor }}>
                            <CatIcon size={26} strokeWidth={1.5} />
                          </div>
                          {/* badge categoria */}
                          <div className="absolute top-2 right-2">
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md" style={{ background: `${catColor}26`, color: catColor }}>
                              {catMeta.name}
                            </span>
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
                              {cartEntry ? <X size={14} /> : <Plus size={16} strokeWidth={2.5} />}
                            </div>
                          </div>
                        </div>

                        {/* Info */}
                        <div className="p-2.5 w-full">
                          <p className="text-[11px] font-semibold text-slate-700 leading-tight line-clamp-2 mb-1 min-h-[2.2em]">{svc.name}</p>
                          {svc.description && <p className="text-[10px] text-slate-400 truncate mb-1">{svc.description}</p>}
                          <div className="flex items-end justify-between gap-1">
                            <p className="text-[14px] font-mono font-semibold text-blue-700">
                              {svc.sale_unit && svc.sale_unit !== "unidade"
                                ? Number(svc.price_per_measure ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
                                : Number(svc.price).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                            </p>
                            <span className="text-[10px] font-semibold text-slate-400 flex items-center gap-0.5 pb-0.5">
                              <Ruler size={7} />/{svc.sale_unit === "m2" ? "m²" : svc.sale_unit === "linear" ? "m" : unitAbbr}
                            </span>
                          </div>
                        </div>
                      </motion.button>
                    );
                  })}
                </div>
              )
            ) : (
              /* ── ABA PRODUTOS ── */
              loading ? (
                <div className="h-full flex items-center justify-center">
                  <Loader2 size={28} className="animate-spin text-slate-300" />
                </div>
              ) : filteredProducts.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center gap-3">
                  <Package size={44} className="text-slate-300" strokeWidth={1} />
                  <p className="text-[11px] font-semibold text-slate-400">Nenhum produto encontrado</p>
                </div>
              ) : viewMode === "list" ? (
                <div className="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-1.5">
                  {filteredProducts.slice(0, visibleCount).map((product) => {
                    const qtyInCart   = cartQtyById.get(product.id) ?? 0;
                    const isMeasured  = !!product.sale_unit && product.sale_unit !== "unidade";
                    // Produto por medida (m², metro, kg, L) usa o saldo em medida — o estoque por unidade fica 0 e não pode bloquear a venda.
                    const atLimit     = !sellWithoutStockControl && product.track_stock !== false && (isMeasured ? Number(product.measure_stock_quantity ?? 0) <= 0 : qtyInCart + 0.0001 >= Number(product.stock_quantity) + Number(product.fraction_leftover ?? 0));
                    const stockBadge  = isMeasured ? `${Number(product.measure_stock_quantity ?? 0).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} ${measureUnitAbbr(product.measure_unit, product.sale_unit ?? "linear")}` : String(product.stock_quantity);
                    const hasVariations = (Array.isArray(product.attributes) && product.attributes.length > 0) ||
                      (Array.isArray(product.variations) && product.variations.length > 0);
                    return (
                      <motion.button key={product.id}
                        onClick={() => !atLimit && addToCart(product)}
                        whileTap={atLimit ? {} : { scale: 0.98 }}
                        className={cn(
                          "bg-white rounded-lg border flex items-center gap-3 group relative text-left overflow-hidden transition-all duration-200 px-2.5 py-2",
                          atLimit
                            ? "opacity-40 cursor-not-allowed border-slate-200"
                            : qtyInCart > 0
                            ? "cursor-pointer border-blue-400 shadow-sm shadow-blue-100"
                            : "cursor-pointer border-slate-200 hover:border-blue-300 hover:shadow-sm hover:shadow-blue-50"
                        )}>
                        {/* Miniatura */}
                        <div className="w-11 h-11 rounded-lg overflow-hidden relative flex items-center justify-center bg-slate-50 shrink-0">
                          {product.image_url
                            ? <img src={product.image_url} alt={product.name} loading="lazy" decoding="async" className="object-contain w-full h-full p-0.5" />
                            : <Package size={18} className="text-slate-300" />}
                          {qtyInCart > 0 && (
                            <span className="absolute -top-1 -left-1 w-4.5 h-4.5 min-w-[18px] rounded-full flex items-center justify-center text-[10px] font-semibold text-white shadow"
                              style={{ background: "linear-gradient(135deg,#3b82f6,#1d4ed8)" }}>
                              {qtyInCart}
                            </span>
                          )}
                        </div>

                        {/* Info */}
                        <div className="flex-1 min-w-0">
                          <p className="text-[12px] font-semibold text-slate-700 leading-tight truncate">{product.name}</p>
                          {hasVariations && <p className="text-[10px] font-semibold text-blue-500">variações</p>}
                        </div>

                        {/* Estoque */}
                        <div className="shrink-0 px-1.5 py-0.5 rounded-md text-[10px] font-mono font-semibold bg-slate-50 border border-slate-200 text-slate-500">
                          {stockBadge}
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
                        {!atLimit && (
                          <div className="w-7 h-7 rounded-full flex items-center justify-center text-white shrink-0 opacity-0 group-hover:opacity-100 transition-opacity"
                            style={{ background: "linear-gradient(135deg,#3b82f6,#1d4ed8)" }}>
                            <Plus size={13} strokeWidth={2.5} />
                          </div>
                        )}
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
                <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-2.5">
                  {filteredProducts.slice(0, visibleCount).map((product) => {
                    const qtyInCart   = cartQtyById.get(product.id) ?? 0;
                    const isMeasured  = !!product.sale_unit && product.sale_unit !== "unidade";
                    // Produto por medida (m², metro, kg, L) usa o saldo em medida — o estoque por unidade fica 0 e não pode bloquear a venda.
                    const atLimit     = !sellWithoutStockControl && product.track_stock !== false && (isMeasured ? Number(product.measure_stock_quantity ?? 0) <= 0 : qtyInCart + 0.0001 >= Number(product.stock_quantity) + Number(product.fraction_leftover ?? 0));
                    const stockBadge  = isMeasured ? `${Number(product.measure_stock_quantity ?? 0).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} ${measureUnitAbbr(product.measure_unit, product.sale_unit ?? "linear")}` : String(product.stock_quantity);
                    const hasVariations = (Array.isArray(product.attributes) && product.attributes.length > 0) ||
                      (Array.isArray(product.variations) && product.variations.length > 0);
                    return (
                      <motion.button key={product.id}
                        onClick={() => !atLimit && addToCart(product)}
                        whileTap={atLimit ? {} : { scale: 0.97 }}
                        className={cn(
                          "bg-white rounded-lg border flex flex-col items-start group relative text-left overflow-hidden transition-all duration-200",
                          atLimit
                            ? "opacity-40 cursor-not-allowed border-slate-200"
                            : qtyInCart > 0
                            ? "cursor-pointer border-blue-400 shadow-sm shadow-blue-100"
                            : "cursor-pointer border-slate-200 hover:border-blue-300 hover:shadow-sm hover:shadow-blue-50"
                        )}>

                        {/* Imagem */}
                        <div className="w-full aspect-[4/3] overflow-hidden relative flex items-center justify-center bg-slate-50">
                          {product.image_url
                            ? <img src={product.image_url} alt={product.name} loading="lazy" decoding="async" className="object-contain w-full h-full group-hover:scale-105 transition-transform duration-500 p-1" />
                            : <div className="w-full h-full flex items-center justify-center"><Package size={24} className="text-slate-300" /></div>}
                          {/* Badge estoque */}
                          <div className="absolute top-2 right-2 px-1.5 py-0.5 rounded-md text-[10px] font-mono font-semibold bg-white/90 border border-slate-200 text-slate-500 shadow-sm">
                            {stockBadge}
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
                          {!atLimit && (
                            <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all duration-200 bg-blue-500/10">
                              <div className="w-9 h-9 rounded-full flex items-center justify-center text-white scale-75 group-hover:scale-100 transition-transform shadow-sm"
                                style={{ background: "linear-gradient(135deg,#3b82f6,#1d4ed8)" }}>
                                <Plus size={16} strokeWidth={2.5} />
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Info */}
                        <div className="p-2 sm:p-2.5 w-full">
                          <p className="text-[11px] sm:text-[11px] font-semibold text-slate-700 leading-tight line-clamp-2 mb-1.5 min-h-[2.2em]">{product.name}</p>
                          {hasVariations && <p className="text-[10px] font-semibold text-blue-500 mb-1">variações</p>}
                          {product.discount_price ? (
                            <div className="flex flex-col">
                              <span className="text-[10px] sm:text-[11px] font-mono text-slate-400 line-through leading-none">R$ {Number(product.price).toFixed(2)}</span>
                              <span className="text-[12px] sm:text-[14px] font-mono font-semibold text-emerald-600 leading-tight">R$ {Number(product.discount_price).toFixed(2)}</span>
                            </div>
                          ) : (
                            <p className="text-[12px] sm:text-[14px] font-mono font-semibold text-blue-600">R$ {Number(product.price).toFixed(2)}</p>
                          )}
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
              )
            )}
          </div>
        </div>

        {/* ── CARRINHO DESKTOP ─────────────────────────────────────────────── */}
        <div className="hidden lg:flex w-[360px] flex-col overflow-hidden shrink-0 border-l border-slate-200 bg-white">
          {/* Header */}
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between shrink-0 bg-white">
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 bg-blue-50 border border-blue-100 rounded-lg flex items-center justify-center">
                <ShoppingCart size={14} className="text-blue-500" />
              </div>
              <div>
                <h3 className="text-[12px] font-semibold text-slate-800">Carrinho</h3>
                <span className="text-[10px] text-slate-400 font-semibold">{cartQty} {cartQty === 1 ? "item" : "itens"}</span>
              </div>
            </div>
          </div>

          {/* Itens */}
          <div className="flex-1 overflow-y-auto p-3 space-y-2 bg-slate-50 admin-scroll">
            <AnimatePresence initial={false}>
              {/* Itens de produto */}
              {cart.map((item) => (
                <motion.div key={item.cartItemId}
                  initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20, height: 0 }}
                  transition={{ duration: 0.18 }}>
                  <div className="p-3 rounded-lg border border-slate-200 bg-white hover:border-blue-200 transition-colors shadow-sm space-y-2.5">
                    <div className="flex items-start gap-2.5">
                      {item.image_url ? (
                        <img src={item.image_url} alt={item.name} className="w-9 h-9 rounded-lg object-contain shrink-0 border border-slate-200 p-0.5 bg-slate-50" />
                      ) : (
                        <div className="w-9 h-9 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
                          <Package size={14} className="text-slate-400" />
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-slate-700 leading-snug line-clamp-2 break-words" title={item.name}>{item.name}</p>
                        {(item.isAvulso || item.variationLabel || item.fraction) && (
                          <div className="flex flex-wrap items-center gap-1 mt-1">
                            {item.fraction && <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-100 text-amber-700">{item.dimensionsLabel}</span>}
                            {item.isAvulso && <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-100 text-emerald-700">Avulso</span>}
                            {item.variationLabel && <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-50 text-blue-600">{item.variationLabel}</span>}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center shrink-0 -mt-1 -mr-1">
                        <IconButton variant="ghost" size="sm" onClick={() => removeFromCart(item.cartItemId)} aria-label="Remover item" title="Remover item" className="border-transparent text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 size={14} /></IconButton>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      {item.fraction ? (
                        <button type="button" onClick={() => undoFraction(item)} className="text-[11px] font-semibold text-slate-500 hover:text-blue-600 underline underline-offset-2">Voltar para unidade inteira</button>
                      ) : (
                      <div className="flex items-center gap-1.5">
                      <div className="flex items-center bg-slate-50 border border-slate-200 rounded-lg">
                        <IconButton variant="ghost" size="sm" onClick={() => updateQuantity(item.cartItemId, -1)} aria-label="Diminuir quantidade" className="border-transparent"><Minus size={12} /></IconButton>
                        <input
                          type="number"
                          min={1}
                          max={item.isAvulso || sellWithoutStockControl || item.track_stock === false ? undefined : item.stock_quantity}
                          value={item.quantity}
                          onChange={(e) => item.isAvulso || sellWithoutStockControl || item.track_stock === false
                            ? setCart((prev) => prev.map((i) => i.cartItemId === item.cartItemId ? { ...i, quantity: Math.max(1, parseInt(e.target.value) || 1) } : i))
                            : setQuantityDirect(item.cartItemId, parseInt(e.target.value) || 1, item.stock_quantity)}
                          onFocus={(e) => e.target.select()}
                          className="w-9 text-center font-mono font-semibold text-xs text-slate-700 bg-transparent border-none outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                        />
                        <IconButton variant="ghost" size="sm" onClick={() => updateQuantity(item.cartItemId, 1)} disabled={!sellWithoutStockControl && item.track_stock !== false && !item.isAvulso && item.quantity >= item.stock_quantity} aria-label="Aumentar quantidade" className="border-transparent"><Plus size={12} /></IconButton>
                      </div>
                      {item.allow_fraction && !item.isAvulso && (
                        <button type="button" onClick={() => openFraction(item)} title="Vender só uma parte (meia barra etc.)"
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2 text-[11px] font-semibold text-amber-700 hover:bg-amber-100">
                          <Scissors size={12} /> Fracionar
                        </button>
                      )}
                      </div>
                      )}
                      <div className="flex flex-col items-end leading-tight min-w-0">
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-mono text-slate-400 whitespace-nowrap">
                          {item.fraction ? <>R$ {item.price.toFixed(2)} × {item.quantity}</> : (
                            <>
                              <input
                                type="number" min={0} step="0.01" value={item.price}
                                onChange={(e) => updateItemPrice(item.cartItemId, parseFloat(e.target.value) || 0)}
                                onFocus={(e) => e.target.select()}
                                title="Clique para mudar o preço desta venda (não altera o cadastro do produto)"
                                aria-label="Preço unitário"
                                className="w-16 text-right text-[11px] font-mono text-slate-600 bg-transparent border-b border-dashed border-slate-300 focus:border-blue-500 focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                              />
                              <span>× {item.quantity}</span>
                            </>
                          )}
                        </span>
                        <span className="text-sm font-mono font-semibold text-slate-800 whitespace-nowrap">R$ {(item.price * item.quantity).toFixed(2)}</span>
                      </div>
                    </div>
                  </div>
                </motion.div>
              ))}

              {/* Itens de serviço */}
              {cartServices.map((svc) => {
                const catMeta = svc.category_ref ?? UNCATEGORIZED_SERVICE_CATEGORY;
                const catColor = catMeta.color || "#64748b";
                const CatIcon = getCategoryIcon(catMeta.icon);
                const svcQty = svc.quantity ?? 1;
                const svcPrice = Number(svc.price);
                const isMeasuredSvc = !!svc.sale_unit && svc.sale_unit !== "unidade";
                return (
                  <motion.div key={`svc-${svc.id}`}
                    initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20, height: 0 }}
                    transition={{ duration: 0.18 }}>
                    <div className="p-3 rounded-lg border border-slate-200 bg-white hover:border-blue-200 transition-colors shadow-sm space-y-2.5">
                      <div className="flex items-start gap-2.5">
                        <div className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border border-slate-200" style={{ background: `${catColor}1a`, color: catColor }}>
                          <CatIcon size={14} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-semibold text-slate-700 leading-snug line-clamp-2 break-words" title={svc.name}>{svc.name}</p>
                          <div className="flex flex-wrap items-center gap-1 mt-1">
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-600">Serviço</span>
                            {svc.dimensionsLabel ? (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-50 text-blue-600">{svc.dimensionsLabel}</span>
                            ) : null}
                          </div>
                        </div>
                        <div className="flex items-center shrink-0 -mt-1 -mr-1">
                          <IconButton variant="ghost" size="sm" aria-label="Editar nome e valor nesta venda" title="Editar nome e valor (só nesta venda)"
                            onClick={() => openEditSvc(svc)}
                            className="border-transparent text-slate-400 hover:bg-blue-50 hover:text-blue-600">
                            <Pencil size={14} />
                          </IconButton>
                          <IconButton variant="ghost" size="sm" aria-label="Remover serviço" title="Remover serviço"
                            onClick={() => setCartServices((prev) => prev.filter((s) => s.id !== svc.id))}
                            className="border-transparent text-slate-400 hover:bg-red-50 hover:text-red-600">
                            <Trash2 size={14} />
                          </IconButton>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        {/* qty controls — item por medida tem quantidade fixa em 1 */}
                        {isMeasuredSvc ? <span /> : (
                          <div className="flex items-center bg-slate-50 border border-slate-200 rounded-lg">
                            <IconButton variant="ghost" size="sm" aria-label="Diminuir quantidade" className="border-transparent"
                              onClick={() => setCartServices(prev => (svc.quantity ?? 1) <= 1 ? prev.filter(s => s.id !== svc.id) : prev.map(s => s.id === svc.id ? { ...s, quantity: (s.quantity ?? 1) - 1 } : s))}>
                              <Minus size={12} />
                            </IconButton>
                            <input
                              type="number"
                              min={1}
                              value={svcQty}
                              onChange={(e) => { const v = parseInt(e.target.value) || 1; setCartServices(prev => prev.map(s => s.id === svc.id ? { ...s, quantity: Math.max(1, v) } : s)); }}
                              onFocus={(e) => e.target.select()}
                              className="w-9 text-center font-mono font-semibold text-xs text-slate-700 bg-transparent border-none outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                            />
                            <IconButton variant="ghost" size="sm" aria-label="Aumentar quantidade" className="border-transparent"
                              onClick={() => setCartServices(prev => prev.map(s => s.id === svc.id ? { ...s, quantity: (s.quantity ?? 1) + 1 } : s))}>
                              <Plus size={12} />
                            </IconButton>
                          </div>
                        )}
                        <div className="flex flex-col items-end leading-tight min-w-0">
                          <span className="text-[10px] font-mono text-slate-400 whitespace-nowrap">R$ {svcPrice.toFixed(2)} × {svcQty}</span>
                          <span className="text-sm font-mono font-semibold text-slate-800 whitespace-nowrap">R$ {(svcPrice * svcQty).toFixed(2)}</span>
                        </div>
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>

            {cart.length === 0 && cartServices.length === 0 && (
              <div className="h-full flex flex-col items-center justify-center text-slate-300 gap-4 py-16">
                <ShoppingCart size={40} strokeWidth={1} />
                <div className="text-center">
                  <p className="text-[11px] font-semibold mb-1 text-slate-400">Carrinho Vazio</p>
                  <p className="text-[11px] text-slate-400">Selecione produtos ou serviços</p>
                </div>
              </div>
            )}
          </div>

          {/* Footer do carrinho */}
          <div className="shrink-0 border-t border-slate-200 p-4 space-y-3 bg-white">
            {(cart.length > 0 || cartServices.length > 0) && (
              <div className="space-y-1.5">
                {(discountValue > 0 || surchargeValue > 0 || servicesTotal > 0) && (
                  <div className="flex justify-between text-[11px] font-medium text-slate-400">
                    <span>Subtotal</span><span className="font-mono">R$ {subtotal.toFixed(2)}</span>
                  </div>
                )}
                {discountValue > 0 && (
                  <div className="flex justify-between text-[11px] font-semibold text-emerald-600">
                    <span>Desconto</span><span className="font-mono">− R$ {discountValue.toFixed(2)}</span>
                  </div>
                )}
                {surchargeValue > 0 && (
                  <div className="flex justify-between text-[11px] font-semibold text-amber-500">
                    <span>Acréscimo</span><span className="font-mono">+ R$ {surchargeValue.toFixed(2)}</span>
                  </div>
                )}
                {feeAmount > 0 && (
                  <div className="flex justify-between text-[11px] font-semibold text-orange-500">
                    <span>Juros máquina</span><span className="font-mono">+ R$ {feeAmount.toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between items-baseline pt-1.5 border-t border-slate-100">
                  <span className="text-[11px] font-semibold text-slate-400">Total</span>
                  <span className="text-2xl font-mono font-semibold text-slate-800">R$ {total.toFixed(2)}</span>
                </div>
              </div>
            )}
            <div className="flex gap-2">
              {(cart.length > 0 || cartServices.length > 0) && (
                <Button variant="outline" size="lg" onClick={holdSale} disabled={holdingSale} loading={holdingSale}
                  title="Segurar Venda" aria-label="Segurar Venda" iconLeft={<Clock size={14} />}
                  className="h-11 shrink-0 border-amber-200 text-amber-600 hover:border-amber-300 hover:bg-amber-50 hover:text-amber-700">
                  <span className="hidden sm:inline">Segurar</span>
                </Button>
              )}
              {(cart.length > 0 || cartServices.length > 0) && (
                <Button variant="outline" size="lg" onClick={createQuoteFromCart} disabled={creatingQuote} loading={creatingQuote}
                  title="Criar orçamento (não gera venda)" aria-label="Criar orçamento" iconLeft={<FileText size={14} />}
                  className="h-11 shrink-0 border-violet-200 text-violet-600 hover:border-violet-300 hover:bg-violet-50 hover:text-violet-700">
                  <span className="hidden sm:inline">Orçamento</span>
                </Button>
              )}
              {(cart.length > 0 || cartServices.length > 0) && (gatewayState.asaas || gatewayState.mercadopago) && (
                <Button variant="outline" size="lg" onClick={() => setShowPaymentLink(true)}
                  title="Gerar link de pagamento" aria-label="Gerar link de pagamento" iconLeft={<ExternalLink size={14} />}
                  className="h-11 shrink-0 border-sky-200 text-sky-600 hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700">
                  <span className="hidden sm:inline">Link</span>
                </Button>
              )}
              <Button variant="primary" size="lg" onClick={goToPayment} disabled={!canFinish}
                iconLeft={<CreditCard size={14} />} className="h-11 flex-1">
                Ir para Pagamento
                {cartQty > 0 && <span className="bg-white/20 rounded-md px-1.5 py-0.5 text-[10px] font-semibold">{cartQty}</span>}
              </Button>
            </div>
          </div>
        </div>

        {/* ── PEDIDOS RECENTES (painel lateral) ───────────────────────────── */}
        <AnimatePresence>
          {showRightPanel && (
            <motion.div initial={{ width: 0, opacity: 0 }} animate={{ width: 280, opacity: 1 }} exit={{ width: 0, opacity: 0 }}
              transition={{ type: "spring", damping: 30, stiffness: 300 }}
              className="shrink-0 border-l border-slate-200 bg-white flex flex-col overflow-hidden">
              <div className="shrink-0 px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <p className="text-[11px] font-semibold text-slate-900">Pedidos Recentes</p>
                  <p className="text-[10px] text-slate-400 font-medium mt-0.5">Últimas 10 vendas</p>
                </div>
                <IconButton variant="ghost" size="md" onClick={fetchRecentOrders} disabled={loadingOrders} aria-label="Atualizar pedidos recentes">
                  <RefreshCw size={12} className={loadingOrders ? "animate-spin" : ""} />
                </IconButton>
              </div>
              <div className="flex-1 overflow-y-auto admin-scroll">
                {loadingOrders ? (
                  <div className="flex items-center justify-center h-32"><Loader2 size={20} className="animate-spin text-slate-300" /></div>
                ) : recentOrders.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-32 gap-2">
                    <Clock size={28} strokeWidth={1} className="text-slate-200" />
                    <p className="text-[10px] font-semibold text-slate-400">Sem pedidos</p>
                  </div>
                ) : (
                  <div className="p-3 space-y-2">
                    {recentOrders.map((order) => (
                      <div key={order.id} className="bg-slate-50 border border-slate-100 rounded-lg p-3 hover:border-slate-200 transition-all">
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-[10px] font-semibold text-blue-600">#{String(order.id).padStart(5,"0")}</span>
                          <span className="text-[11px] font-mono font-semibold text-slate-900">R$ {Number(order.total_amount).toFixed(2)}</span>
                        </div>
                        <p className="text-[11px] font-semibold text-slate-700 truncate mb-1">{order.customer_name || "Consumidor Final"}</p>
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] text-slate-400 font-medium">{pmLabel(order.payment_method || "")}</span>
                          <span className="text-[10px] text-slate-400 font-medium">{new Date(order.created_at).toLocaleTimeString("pt-BR", { hour:"2-digit", minute:"2-digit" })}</span>
                        </div>
                        {Array.isArray(order.items) && order.items.length > 0 && (
                          <div className="flex gap-1 mt-2 overflow-x-auto scrollbar-none">
                            {order.items.slice(0, 4).map((item, idx) => (
                              <div key={idx} className="shrink-0 w-8 h-8 rounded-lg bg-slate-200 border border-slate-100 overflow-hidden flex items-center justify-center relative">
                                {item.image_url ? <img src={item.image_url} alt={item.product_name} className="w-full h-full object-cover" /> : <Package size={12} className="text-slate-400" />}
                                {item.quantity > 1 && <div className="absolute bottom-0 right-0 bg-blue-600 text-white text-[7px] font-semibold rounded-tl px-0.5 leading-none py-0.5">{item.quantity}</div>}
                              </div>
                            ))}
                            {order.items.length > 4 && <div className="shrink-0 w-8 h-8 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-[10px] font-semibold text-slate-400">+{order.items.length - 4}</div>}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      )}

      {/* ── VARIATION MODAL ─────────────────────────────────────────────────── */}
      <Modal
        open={!!configProduct}
        onClose={() => setConfigProduct(null)}
        title={configProduct?.name}
        subtitle={configProduct ? `Selecionar variação · R$ ${Number(configProduct.discount_price || configProduct.price).toFixed(2)}` : undefined}
        size="md"
        footer={configProduct ? (
          <ModalFooter>
            <Button variant="outline" size="lg" onClick={() => setConfigProduct(null)}>Cancelar</Button>
            <Button variant="primary" size="lg" iconLeft={<Plus size={16} />} onClick={() => addToCart(configProduct, selectedOptions)}>
              Adicionar ao Carrinho
            </Button>
          </ModalFooter>
        ) : undefined}
      >
        {configProduct && (
          <div className="space-y-4">
            {Array.isArray(configProduct.attributes) && configProduct.attributes.length > 0
              ? configProduct.attributes.map((attr, aIdx) => (
                  <div key={aIdx}>
                    <p className="mb-2 text-xs font-medium text-slate-600">{attr.name}</p>
                    <div className="flex flex-wrap gap-2">
                      {attr.values.map((val, vIdx) => {
                        const currentOptions = { ...selectedOptions, [attr.name]: val };
                        const sku = configProduct.skus?.find((s) =>
                          Object.entries(s.combo).every(([k, v]) => currentOptions[k] === v));
                        const stockQty = sku ? sku.stock : null;
                        const hasStock = stockQty === null || stockQty > 0;
                        const isSelected = selectedOptions[attr.name] === val;
                        return (
                          <button key={vIdx} type="button" disabled={!hasStock}
                            onClick={() => setSelectedOptions({ ...selectedOptions, [attr.name]: val })}
                            className={cn("flex min-h-[44px] min-w-[64px] flex-col items-center justify-center rounded-lg border px-3 py-1.5 transition-colors",
                              !hasStock ? "cursor-not-allowed border-slate-200 bg-slate-50 opacity-50"
                                : isSelected ? "border-blue-600 bg-blue-50"
                                : "border-slate-200 bg-white hover:border-blue-300"
                            )}>
                            <span className={cn("text-xs font-medium", !hasStock && "line-through",
                              isSelected ? "text-blue-700" : "text-slate-700")}>
                              {val}
                            </span>
                            {stockQty !== null && (
                              <span className={cn("mt-0.5 text-[10px] font-medium",
                                stockQty === 0 ? "text-red-500"
                                : stockQty <= 3 ? "text-amber-600"
                                : "text-slate-400")}>
                                {stockQty === 0 ? "esgotado" : `${stockQty} un`}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))
              : configProduct.variations?.map((variation, vIdx) => (
                  <div key={vIdx}>
                    <p className="mb-2 text-xs font-medium text-slate-600">{variation.name}</p>
                    <div className="flex flex-wrap gap-2">
                      {variation.options.map((opt, oIdx) => {
                        const isSelected = selectedOptions[variation.name] === opt.value;
                        return (
                          <button key={oIdx} type="button" disabled={opt.stock === 0}
                            onClick={() => setSelectedOptions({ ...selectedOptions, [variation.name]: opt.value })}
                            className={cn("flex min-h-[44px] min-w-[64px] flex-col items-center justify-center rounded-lg border px-3 py-1.5 transition-colors",
                              opt.stock === 0 ? "cursor-not-allowed border-slate-200 bg-slate-50 opacity-50"
                                : isSelected ? "border-blue-600 bg-blue-50"
                                : "border-slate-200 bg-white hover:border-blue-300"
                            )}>
                            <span className={cn("text-xs font-medium", opt.stock === 0 && "line-through",
                              isSelected ? "text-blue-700" : "text-slate-700")}>
                              {opt.value}
                            </span>
                            <span className={cn("mt-0.5 text-[10px] font-medium",
                              opt.stock === 0 ? "text-red-500"
                              : opt.stock <= 3 ? "text-amber-600"
                              : "text-slate-400")}>
                              {opt.stock === 0 ? "esgotado" : `${opt.stock} un`}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}

            {/* Tabela resumo de estoque por SKU */}
            {configProduct.skus && configProduct.skus.length > 0 && (
              <div>
                <p className="mb-2 text-xs font-medium text-slate-600">Estoque disponível</p>
                <div className="overflow-hidden rounded-lg border border-slate-200">
                  {configProduct.skus.map((sku, sIdx) => {
                    const label = Object.values(sku.combo).join(" · ");
                    const isCurrentSelection = Object.entries(sku.combo).every(([k, v]) => selectedOptions[k] === v);
                    return (
                      <div key={sIdx}
                        className={cn("flex items-center justify-between px-3 py-2",
                          sIdx > 0 && "border-t border-slate-100",
                          isCurrentSelection ? "bg-blue-50" : "bg-white")}>
                        <div className="flex items-center gap-2">
                          {isCurrentSelection && <div className="h-4 w-1 rounded-full bg-blue-500" />}
                          <span className="text-[11px] font-medium text-slate-600">{label}</span>
                        </div>
                        <Badge size="sm" color={sku.stock === 0 ? "danger" : sku.stock <= 3 ? "warning" : "success"}>
                          {sku.stock === 0 ? "Esgotado" : `${sku.stock} un`}
                        </Badge>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* ── FRAÇÃO (meia barra etc.) MODAL ─────────────────────────────────── */}
      <Modal
        open={!!fractionItem}
        onClose={() => setFractionItem(null)}
        title={fractionItem?.name}
        subtitle="Vender só uma parte da unidade"
        size="sm"
        footer={fractionItem ? (
          <ModalFooter>
            <Button variant="outline" size="lg" onClick={() => setFractionItem(null)}>Cancelar</Button>
            <Button variant="primary" size="lg" iconLeft={<Scissors size={16} />} onClick={confirmFraction} disabled={fracTake < 1 || fracTake >= fracParts}>
              Vender {fracTake}/{fracParts} por R$ {fracPrice.toFixed(2).replace(".", ",")}
            </Button>
          </ModalFooter>
        ) : undefined}
      >
        {fractionItem && (
          <div className="space-y-4">
            <div>
              <p className="mb-1.5 text-[11px] font-semibold text-slate-500">Dividir a unidade em</p>
              <div className="flex flex-wrap items-center gap-1.5">
                {[2, 3, 4, 5, 6, 8, 10].map((n) => (
                  <button key={n} type="button" onClick={() => { setFracParts(n); setFracTake((t) => Math.min(t, n - 1)); }}
                    className={cn("h-9 min-w-[44px] rounded-lg border px-2 text-sm font-semibold", fracParts === n ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-blue-300")}>
                    {n === 2 ? "Meia" : n}
                  </button>
                ))}
                <input type="number" min={2} max={100} value={fracParts}
                  onChange={(e) => { const n = Math.max(2, Math.min(100, parseInt(e.target.value) || 2)); setFracParts(n); setFracTake((t) => Math.min(t, n - 1)); }}
                  className="h-9 w-16 rounded-lg border border-slate-200 px-2 text-center font-mono text-sm" aria-label="Número de partes" />
                <span className="text-[11px] text-slate-400">partes</span>
              </div>
            </div>
            <div>
              <p className="mb-1.5 text-[11px] font-semibold text-slate-500">O cliente leva</p>
              <div className="flex items-center gap-2">
                <IconButton variant="outline" size="sm" onClick={() => setFracTake((t) => Math.max(1, t - 1))} aria-label="Menos uma parte"><Minus size={12} /></IconButton>
                <span className="min-w-[88px] text-center text-sm font-semibold text-slate-800">{fracTake} de {fracParts} {fracTake === 1 ? "parte" : "partes"}</span>
                <IconButton variant="outline" size="sm" onClick={() => setFracTake((t) => Math.min(fracParts - 1, t + 1))} aria-label="Mais uma parte"><Plus size={12} /></IconButton>
              </div>
            </div>

            <div className="space-y-1.5 rounded-lg bg-slate-900 p-4">
              <div className="flex justify-between text-[11px] font-semibold text-slate-400"><span>Preço da unidade inteira</span><span className="font-mono text-slate-200">R$ {fractionItem.price.toFixed(2).replace(".", ",")}</span></div>
              <div className="flex justify-between text-[11px] font-semibold text-slate-400"><span>Proporcional ({fracTake}/{fracParts})</span><span className="font-mono text-slate-200">R$ {fracExact.toFixed(4).replace(".", ",")}</span></div>
              <div className="flex justify-between border-t border-slate-700 pt-1.5 text-[15px] font-semibold text-white"><span>Cobrar</span><span className="font-mono">R$ {fracPrice.toFixed(2).replace(".", ",")}</span></div>
            </div>

            {fracIsExact ? (
              <p className="text-[11px] font-medium text-emerald-600">Divisão exata: sem diferença de centavos.</p>
            ) : (
              <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
                <p className="text-[12px] font-semibold text-amber-800">
                  Essa divisão não fecha em centavos exatos (R$ {fracExact.toFixed(4).replace(".", ",")}). Como acertar a diferença?
                </p>
                <div className="grid gap-2">
                  <button type="button" onClick={() => setFracRound("down")}
                    className={cn("rounded-lg border px-3 py-2 text-left text-[12px]", fracRound === "down" ? "border-blue-600 bg-white ring-1 ring-blue-600" : "border-amber-200 bg-white hover:border-blue-300")}>
                    <b>Descontar a diferença</b> — cobrar R$ {fracDown.toFixed(2).replace(".", ",")}
                    <span className="block text-[11px] text-slate-500">desconta R$ {(fracExact - fracDown).toFixed(4).replace(".", ",")} do cliente</span>
                  </button>
                  <button type="button" onClick={() => setFracRound("up")}
                    className={cn("rounded-lg border px-3 py-2 text-left text-[12px]", fracRound === "up" ? "border-blue-600 bg-white ring-1 ring-blue-600" : "border-amber-200 bg-white hover:border-blue-300")}>
                    <b>Colocar a diferença</b> — cobrar R$ {fracUp.toFixed(2).replace(".", ",")}
                    <span className="block text-[11px] text-slate-500">acrescenta R$ {(fracUp - fracExact).toFixed(4).replace(".", ",")} ao cliente</span>
                  </button>
                </div>
                <p className="text-[11px] text-slate-500">Diferença aplicada nesta venda: {fracDiff >= 0 ? "+" : "−"} R$ {Math.abs(fracDiff).toFixed(4).replace(".", ",")}</p>
              </div>
            )}

            {!sellWithoutStockControl && fractionItem.track_stock !== false && (
              <p className="text-[11px] font-medium text-slate-500">
                Estoque disponível: <span className="font-mono font-semibold">{(Math.round(Math.max(0, fracStockLeft) * 100) / 100).toString().replace(".", ",")} un.</span>
                {Number(fractionItem.fraction_leftover ?? 0) > 0 && <> (inclui sobra de {Number(fractionItem.fraction_leftover).toString().replace(".", ",")} de unidade já aberta)</>}
              </p>
            )}
          </div>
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
              disabled={!measurePreview || measurePreview.rawQuantity <= 0 || (!sellWithoutStockControl && measureProduct.track_stock !== false && measurePreview.rawQuantity > Number(measureProduct.measure_stock_quantity ?? 0) + 0.0005)}>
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
            <div className="mt-1.5"><FiscalCodeLookup kind="ncm" token={token} onSelect={(item) => setAvulsoNcm(item.code)} /></div>
          </div>
        </div>
      </Modal>

      {/* ── ETAPA DE PAGAMENTO (substitui a área principal, sem overlay) ────── */}
      {pdvStep === "payment" && showCheckout && (
          <div className="flex-1 flex flex-col overflow-hidden bg-slate-100">

              {/* ── Corpo em duas colunas ────────────────────────────────── */}
              {/* No celular vira uma única página rolável (overflow-y-auto aqui, sem
                  scroll independente nas colunas abaixo) — antes cada coluna tinha seu
                  próprio scroll interno, e empilhadas verticalmente isso parecia duas
                  telas presas uma embaixo da outra em vez de uma rolagem contínua. */}
              <div className="flex-1 flex flex-col sm:flex-row overflow-y-auto sm:overflow-hidden">

                {/* COLUNA ESQUERDA — itens, cliente, serviços, descontos, vendedores */}
                <div className="w-full sm:w-[440px] xl:w-[min(42%,560px)] shrink-0 flex flex-col sm:overflow-y-auto admin-scroll border-b sm:border-b-0 sm:border-r border-slate-200 bg-slate-50 sm:max-h-none shadow-[8px_0_22px_rgba(15,23,42,0.03)]">

                  {/* Itens do pedido */}
                  <div className="p-4 sm:p-5 border-b border-slate-100">
                    <div className="flex items-center justify-between mb-2.5 sm:mb-3">
                      <p className="text-[10px] font-semibold text-slate-400">Itens do pedido</p>
                      <button onClick={() => setShowAddProductModal(true)}
                        className="flex items-center gap-1 h-6 px-2 rounded-lg bg-blue-50 border border-blue-200 text-blue-600 hover:bg-blue-100 transition-colors">
                        <Plus size={10} />
                        <span className="text-[10px] font-semibold">Adicionar</span>
                      </button>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
                      <table className="w-full text-left">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-100">
                            <th className="px-3 py-2 text-[10px] font-semibold text-slate-400">Produto</th>
                            <th className="px-2 py-2 text-[10px] font-semibold text-slate-400 text-right">Unit.</th>
                            <th className="px-2 py-2 text-[10px] font-semibold text-slate-400 text-center">Qtd.</th>
                            <th className="px-3 py-2 text-[10px] font-semibold text-slate-400 text-right">Subtotal</th>
                            <th className="w-7"></th>
                          </tr>
                        </thead>
                        <tbody>
                          {cart.map((item) => (
                            <tr key={item.cartItemId} className="border-b border-slate-50 last:border-0">
                              <td className="px-3 py-2 max-w-[140px]">
                                <div className="flex items-center gap-1">
                                  <p className="text-[12px] font-semibold text-slate-700 truncate leading-tight">{item.name}</p>
                                  {item.isAvulso && (
                                    <span className="shrink-0 px-1 py-0.5 rounded text-[7px] font-semibold bg-emerald-100 text-emerald-700">Avulso</span>
                                  )}
                                </div>
                                {item.variationLabel && <p className="text-[10px] font-semibold text-blue-500 truncate">{item.variationLabel}</p>}
                              </td>
                              <td className="px-2 py-2 text-right whitespace-nowrap">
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
                              <td className="px-2 py-2">
                                <div className="flex items-center justify-center gap-0.5 bg-slate-100 border border-slate-200 rounded-lg p-0.5 mx-auto w-fit">
                                  <button onClick={() => updateQuantity(item.cartItemId, -1)} className="p-1 hover:bg-white rounded text-slate-500"><Minus size={9} /></button>
                                  <span className="w-5 text-center font-mono font-semibold text-[11px] text-slate-700">{item.quantity}</span>
                                  <button onClick={() => updateQuantity(item.cartItemId, 1)} disabled={!sellWithoutStockControl && item.track_stock !== false && !item.isAvulso && item.quantity >= item.stock_quantity} className="p-1 hover:bg-white rounded text-slate-500 disabled:opacity-30"><Plus size={9} /></button>
                                </div>
                              </td>
                              <td className="px-3 py-2 text-[12px] font-mono font-semibold text-slate-800 text-right whitespace-nowrap">R$ {(item.price * item.quantity).toFixed(2)}</td>
                              <td className="pr-2">
                                <button onClick={() => removeFromCart(item.cartItemId)} className="text-slate-300 hover:text-red-500 transition-colors"><Trash2 size={12} /></button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Mini totais */}
                    <div className="mt-2.5 sm:mt-3 pt-2.5 sm:pt-3 border-t border-slate-200 space-y-1">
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

                  {/* Cliente, Serviços, Desconto, Vendedor */}
                  <div className="p-3 sm:p-4 space-y-2.5 sm:space-y-4 flex-1">

                    {/* Cliente */}
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-[10px] font-semibold text-slate-400">Cliente</label>
                        <button type="button"
                          onClick={() => { setNcName(""); setNcPhone(""); setNcDoc(""); setNcEmail(""); setNcAddr(""); setNcBirth(""); setNcCredit(""); setNcNotes(""); setNcRisk(false); setNcRiskReason(""); setShowNewCustomer(true); }}
                          className="h-6 px-2 rounded-lg bg-blue-50 border border-blue-200 text-blue-600 hover:bg-blue-100 flex items-center gap-1 transition-colors"
                          title="Cadastrar novo cliente">
                          <UserPlus size={11} />
                          <span className="text-[10px] font-semibold">Novo</span>
                        </button>
                      </div>
                      <Combobox
                        placeholder="Buscar por nome, CPF ou telefone…"
                        searchPlaceholder="Nome, CPF/CNPJ ou telefone…"
                        clearable
                        freeInput
                        value={selectedCustomerId !== null ? String(selectedCustomerId) : customerName}
                        onChange={(v) => {
                          if (!v) {
                            setSelectedCustomerId(null); setCustomerName(""); setCustomerPoints(0); setAppliedReward(null);
                            setDiscount(""); setDiscountMode("R$");
                          } else {
                            const cust = customers.find((c) => String(c.id) === v);
                            if (cust) {
                              setSelectedCustomerId(cust.id); setCustomerName(cust.name);
                              fetch(`/api/loyalty/customers/${cust.id}/points`, { headers: { Authorization: `Bearer ${token}` } })
                                .then((r) => r.json()).then((d) => setCustomerPoints(d.balance ?? 0)).catch(() => {});
                            } else {
                              setSelectedCustomerId(null); setCustomerName(v); setCustomerPoints(0); setAppliedReward(null);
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

                      {/* Loyalty panel */}
                      {selectedCustomerId && loyaltyProgram?.is_active && (
                        <div className="mt-2 bg-amber-50 border border-amber-200 rounded-lg p-2.5 sm:p-3 space-y-2">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-1.5">
                              <Star size={12} className="text-amber-500" fill="currentColor" />
                              <span className="text-[11px] font-semibold text-amber-700">{customerPoints.toLocaleString("pt-BR")} pontos</span>
                            </div>
                            {appliedReward ? (
                              <button onClick={() => { if (appliedReward.type === "discount") { setDiscount(""); setDiscountMode("R$"); } setAppliedReward(null); }}
                                className="text-[11px] text-rose-500 font-semibold hover:underline">Remover resgate</button>
                            ) : loyaltyRewards.filter((r) => customerPoints >= r.points_cost).length > 0 ? (
                              <span className="text-[11px] text-amber-600 font-semibold">Pode resgatar!</span>
                            ) : null}
                          </div>
                          {loyaltyProgram.spend_per_point > 0 && (() => {
                            const willEarn = Math.floor(total / loyaltyProgram.spend_per_point);
                            return willEarn > 0 ? (
                              <p className="text-[11px] text-amber-600 font-medium">+{willEarn} ponto{willEarn !== 1 ? "s" : ""} ao finalizar</p>
                            ) : null;
                          })()}
                          {!appliedReward && loyaltyRewards.filter((r) => customerPoints >= r.points_cost).length > 0 && (
                            <div className="space-y-1 pt-1 border-t border-amber-200">
                              <p className="text-[10px] font-semibold text-amber-600 mb-1">Recompensas disponíveis</p>
                              {loyaltyRewards.filter((r) => customerPoints >= r.points_cost).map((r) => (
                                <button key={r.id} onClick={() => {
                                  setAppliedReward(r);
                                  if (r.type === "discount") {
                                    if (r.discount_type === "percent") { setDiscountMode("%"); setDiscount(String(r.discount_value ?? 0)); }
                                    else { setDiscountMode("R$"); setDiscount(String(r.discount_value ?? 0)); }
                                  }
                                }}
                                  className="w-full flex items-center justify-between p-2 bg-white rounded-lg border border-amber-200 text-[11px] hover:bg-amber-50 transition-colors">
                                  <span className="flex items-center gap-1.5 font-semibold text-slate-700">
                                    {r.type === "product"
                                      ? <><Gift size={11} className="text-violet-500" /><span>{r.name}</span><span className="text-[10px] font-semibold text-violet-500 bg-violet-50 px-1.5 py-0.5 rounded-md border border-violet-200 ml-1">brinde</span></>
                                      : <><Gift size={11} className="text-amber-500" /><span>{r.name}</span>{r.discount_value && <span className="text-[10px] font-semibold text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded-md border border-emerald-200 ml-1">{r.discount_type === "percent" ? `${r.discount_value}% off` : `R$ ${r.discount_value} off`}</span>}</>
                                    }
                                  </span>
                                  <span className="text-amber-600 font-semibold shrink-0 ml-2">{r.points_cost} pts</span>
                                </button>
                              ))}
                            </div>
                          )}
                          {appliedReward && (
                            <div className={cn("flex items-center gap-2 p-2 rounded-lg border", appliedReward.type === "product" ? "bg-violet-50 border-violet-200" : "bg-emerald-50 border-emerald-200")}>
                              <Gift size={12} className={appliedReward.type === "product" ? "text-violet-500" : "text-emerald-500"} />
                              <div className="flex-1 min-w-0">
                                <p className={cn("text-[11px] font-semibold", appliedReward.type === "product" ? "text-violet-700" : "text-emerald-700")}>{appliedReward.name} aplicado!</p>
                                {appliedReward.type === "product" && <p className="text-[11px] text-violet-500 font-medium">Brinde sairá do estoque ao confirmar</p>}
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
                        <label className="text-[10px] font-semibold text-slate-400 mb-1.5 block">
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

                    {/* Nome da obra / cliente final — sai na lista de pedidos, no recibo e na etiqueta */}
                    <div>
                      <label className="text-[10px] font-semibold text-slate-400 mb-1.5 block">
                        Nome da obra / cliente final (opcional)
                      </label>
                      <input value={orderLabel} onChange={(e) => setOrderLabel(e.target.value.slice(0, 120))}
                        placeholder="Ex.: Obra Jardim das Flores"
                        className="w-full h-9 px-3 rounded-lg border border-slate-200 text-[12px] focus:outline-none focus:border-blue-400" />
                    </div>

                    {/* Vendedor */}
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-[10px] font-semibold text-slate-400">Vendedor</label>
                        <button type="button" onClick={openNewSellerModal}
                          className="text-[10px] font-semibold text-blue-600 hover:text-blue-700">
                          + Novo
                        </button>
                      </div>
                      <Combobox
                        value={selectedSellerId !== null ? String(selectedSellerId) : ""}
                        onChange={(value) => setSelectedSellerId(value ? Number(value) : null)}
                        placeholder="Selecionar vendedor"
                        searchPlaceholder="Buscar vendedor por nome..."
                        options={[
                          { value: "", label: "Sem vendedor", description: "Venda sem comissão", icon: <Users size={13} className="text-slate-400" /> },
                          ...sellers.map((seller) => ({
                            value: String(seller.id),
                            label: seller.name,
                            description: `Comissão de ${Number(seller.commission_rate).toFixed(1)}%`,
                            icon: <span className="w-6 h-6 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center text-[10px] font-semibold">{seller.name.charAt(0).toUpperCase()}</span>,
                          })),
                        ]}
                      />
                      {selectedSellerId && (
                        <p className="text-[10px] text-blue-500 font-semibold mt-1.5">
                          Comissão: {Number(sellers.find((s) => s.id === selectedSellerId)?.commission_rate ?? 0).toFixed(1)}% = R$ {(total * Number(sellers.find((s) => s.id === selectedSellerId)?.commission_rate ?? 0) / 100).toFixed(2)}
                        </p>
                      )}
                    </div>

                    {/* Serviços */}
                    {services.length > 0 && (
                      <div>
                        <label className="text-[10px] font-semibold text-slate-400 mb-1.5 block">Serviços</label>
                        <button type="button" onClick={() => setShowServicesModal(true)}
                          className="w-full flex items-center justify-between h-10 bg-white border border-slate-200 rounded-lg px-3 hover:border-blue-400 hover:bg-blue-50 transition-all">
                          <span className="flex items-center gap-2 text-[11px] font-semibold text-slate-500">
                            <Wrench size={13} className="text-blue-500" />
                            {cartServices.length === 0 ? "Adicionar serviços" : `${cartServices.length} serviço${cartServices.length > 1 ? "s" : ""} — R$ ${servicesTotal.toFixed(2)}`}
                          </span>
                          <ChevronRight size={12} className="text-slate-300" />
                        </button>
                        {cartServices.length > 0 && (
                          <div className="mt-1.5 space-y-1">
                            {cartServices.map((s) => {
                              const isMeasured = !!s.sale_unit && s.sale_unit !== "unidade";
                              return (
                                <div key={s.id} className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5">
                                  <span className="flex items-center gap-1 text-[11px] font-semibold text-slate-700 flex-1 min-w-0">
                                    <Wrench size={10} className="text-slate-400 shrink-0" />
                                    <span className="truncate">{s.name}{isMeasured && s.dimensionsLabel ? ` (${s.dimensionsLabel})` : ""}</span>
                                  </span>
                                  <div className="flex items-center gap-1 shrink-0">
                                    {!isMeasured && (
                                      <>
                                        <button onClick={() => setCartServices(prev => (s.quantity ?? 1) <= 1 ? prev.filter(x => x.id !== s.id) : prev.map(x => x.id === s.id ? { ...x, quantity: (x.quantity ?? 1) - 1 } : x))} className="w-4 h-4 rounded border border-slate-200 bg-white flex items-center justify-center text-slate-500 hover:bg-slate-100 text-[10px] font-semibold">−</button>
                                        <input
                                          type="number"
                                          min={1}
                                          value={s.quantity ?? 1}
                                          onChange={(e) => { const v = parseInt(e.target.value) || 1; setCartServices(prev => prev.map(x => x.id === s.id ? { ...x, quantity: Math.max(1, v) } : x)); }}
                                          onFocus={(e) => e.target.select()}
                                          className="w-6 text-center text-[10px] font-mono font-semibold text-slate-700 bg-transparent border-none outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                                        />
                                        <button onClick={() => setCartServices(prev => prev.map(x => x.id === s.id ? { ...x, quantity: (x.quantity ?? 1) + 1 } : x))} className="w-4 h-4 rounded bg-blue-600 text-white flex items-center justify-center text-[10px] font-semibold">+</button>
                                      </>
                                    )}
                                    <span className="text-[11px] font-mono font-semibold text-blue-700 ml-0.5">R$ {(Number(s.price) * (s.quantity ?? 1)).toFixed(2)}</span>
                                    <button onClick={() => openEditSvc(s)} aria-label="Editar nome e valor nesta venda" title="Editar nome e valor (só nesta venda)" className="text-slate-300 hover:text-blue-600 transition-colors ml-0.5"><Pencil size={11} /></button>
                                    <button onClick={() => setCartServices((prev) => prev.filter((x) => x.id !== s.id))} className="text-slate-300 hover:text-red-400 transition-colors ml-0.5"><X size={11} /></button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}

                  </div>
                </div>

                {/* COLUNA DIREITA — formas de pagamento + confirmar */}
                <div className="flex flex-1 flex-col sm:overflow-hidden bg-slate-100 min-h-0">
                  <div className="shrink-0 flex items-center justify-between px-4 sm:px-5 lg:px-8 py-2.5 sm:py-3 border-b border-slate-200 bg-white">
                    <div>
                      <p className="text-[11px] font-semibold text-slate-800">Finalizar venda</p>
                    </div>
                    <div className="hidden xl:flex items-center gap-1.5 text-[10px] font-semibold text-slate-500">
                      <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1"><b className="text-slate-700">F2</b> buscar</span>
                      <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1"><b className="text-slate-700">F3</b> item</span>
                      <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1"><b className="text-slate-700">F6</b> crediário</span>
                      <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1"><b className="text-slate-700">F9</b> confirmar</span>
                    </div>
                  </div>
                  <div className="flex-1 sm:overflow-y-auto admin-scroll p-3 sm:p-5 lg:px-8 lg:py-6">
                   <div className="w-full max-w-[760px] mx-auto space-y-2.5 sm:space-y-4">

                    {/* Label + adicionar */}
                    <div className="flex items-center justify-between mb-1">
                      <p className="text-[10px] font-semibold text-slate-400">Formas de pagamento</p>
                      <Button variant="outline" size="lg" onClick={addPayment} iconLeft={<PlusCircle size={11} />}>
                        Adicionar forma
                      </Button>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 sm:gap-3 rounded-lg border border-slate-200 bg-white p-2.5 sm:p-3">
                      <div>
                        <label className="text-[10px] font-semibold text-slate-400 mb-1.5 block">Desconto</label>
                        <div className="flex gap-1.5">
                          <div className="flex bg-slate-100 border border-slate-200 rounded-lg p-0.5 gap-0.5 shrink-0">
                            {(["R$", "%"] as const).map((m) => (
                              <button key={m} onClick={() => { setDiscountMode(m); setDiscount(""); }} className="h-7 px-2 rounded-lg text-[10px] font-semibold transition-all" style={discountMode === m ? { background: "#2563eb", color: "white" } : { color: "#94a3b8" }}>{m}</button>
                            ))}
                          </div>
                          <input type="number" min="0" step="0.01" placeholder="0,00" value={discount} onChange={(e) => setDiscount(e.target.value)} className="flex-1 min-w-0 h-8 px-2 rounded-lg text-[12px] font-mono font-semibold text-slate-700 placeholder:text-slate-300 bg-slate-50 border border-slate-200 focus:outline-none focus:border-emerald-400 text-center [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none transition-all" />
                        </div>
                        {discountExceedsLimit && (
                          <p className="text-[10px] font-semibold text-rose-500 mt-1">
                            Limitado a {cartMaxDiscountPct?.toFixed(0)}% (teto de um item no carrinho) — aplicado R$ {discountValue.toFixed(2)}
                          </p>
                        )}
                      </div>
                      <div>
                        <label className="text-[10px] font-semibold text-slate-400 mb-1.5 block">Acréscimo</label>
                        <div className="flex gap-1.5">
                          <div className="flex bg-slate-100 border border-slate-200 rounded-lg p-0.5 gap-0.5 shrink-0">
                            {(["R$", "%"] as const).map((m) => (
                              <button key={m} onClick={() => { setSurchargeMode(m); setSurcharge(""); }} className="h-7 px-2 rounded-lg text-[10px] font-semibold transition-all" style={surchargeMode === m ? { background: "#d97706", color: "white" } : { color: "#94a3b8" }}>{m}</button>
                            ))}
                          </div>
                          <input type="number" min="0" step="0.01" placeholder="0,00" value={surcharge} onChange={(e) => setSurcharge(e.target.value)} className="flex-1 min-w-0 h-8 px-2 rounded-lg text-[12px] font-mono font-semibold text-slate-700 placeholder:text-slate-300 bg-slate-50 border border-slate-200 focus:outline-none focus:border-amber-400 text-center [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none transition-all" />
                        </div>
                      </div>
                    </div>

                    {payments.map((p, idx) => {
                      const feeRate = getFeeRate(p);
                      const pAmt    = Number(p.amount) || 0;
                      const pFee    = feeRate > 0 && pAmt > 0 ? pAmt * (feeRate / 100) : 0;
                      const otherPayments = paidAmount - pAmt;
                      const thisMoneyChange = p.method === "money" && pAmt > 0 ? Math.max(0, pAmt - Math.max(0, total - otherPayments)) : 0;
                      return (
                        <div key={p.id} className="bg-slate-50 rounded-lg border border-slate-200 p-2.5 sm:p-3 space-y-2 sm:space-y-2.5">
                          {/* method row */}
                          <div className="flex items-center gap-2">
                            {payments.length > 1 && (
                              <span className="w-5 h-5 bg-slate-200 rounded-full flex items-center justify-center text-[10px] font-semibold text-slate-600 shrink-0">{idx + 1}</span>
                            )}
                            <div className="grid grid-cols-4 gap-1.5 flex-1">
                              {/* Cartão (Crédito/Débito agrupados) */}
                              {pdvPay.cardEnabled && (
<button
                                onClick={() => handleMethodChange(p.id, p.method === "debit" || !pdvPay.isEnabled("credit") ? "debit" : "credit")}
                                className={cn("h-10 rounded-lg border text-[10px] font-semibold transition-all flex flex-col items-center justify-center gap-0.5",
                                  (p.method === "credit" || p.method === "debit")
                                    ? "bg-emerald-600 border-emerald-500 text-white shadow-sm"
                                    : "bg-white border-slate-200 text-slate-500 hover:border-slate-400")}>
                                <CreditCard size={13} />
                                Cartão
                              </button>
)}
                              {pdvPay.isEnabled("pix") && (
<button onClick={() => handleMethodChange(p.id, "pix")}
                                className={cn("h-10 rounded-lg border text-[10px] font-semibold transition-all flex flex-col items-center justify-center gap-0.5",
                                  p.method === "pix" ? "bg-blue-600 border-blue-500 text-white shadow-sm" : "bg-white border-slate-200 text-slate-500 hover:border-slate-400")}>
                                <QrCode size={13} />
                                {PM_LABEL.pix}
                              </button>
)}
                              {pdvPay.isEnabled("money") && (
<button onClick={() => handleMethodChange(p.id, "money")}
                                className={cn("h-10 rounded-lg border text-[10px] font-semibold transition-all flex flex-col items-center justify-center gap-0.5",
                                  p.method === "money" ? "bg-blue-600 border-blue-500 text-white shadow-sm" : "bg-white border-slate-200 text-slate-500 hover:border-slate-400")}>
                                <Banknote size={13} />
                                {PM_LABEL.money}
                              </button>
)}
                              {/* "Mais" — crediário e métodos futuros */}
                              <div className={cn("relative", !pdvPay.isEnabled("crediario") && !boletoEnabled && "hidden")}>
                                <button onClick={(e) => { e.stopPropagation(); setMorePaymentMenuFor(morePaymentMenuFor === p.id ? null : p.id); }}
                                  className={cn("h-10 w-full rounded-lg border text-[10px] font-semibold transition-all flex flex-col items-center justify-center gap-0.5",
                                    p.method === "crediario" ? "bg-amber-600 border-amber-500 text-white shadow-sm"
                                      : p.method === "boleto" ? "bg-violet-600 border-violet-500 text-white shadow-sm"
                                      : "bg-white border-slate-200 text-slate-500 hover:border-slate-400")}>
                                  <PlusCircle size={13} />
                                  {p.method === "boleto" ? "Boleto" : "Mais"}
                                </button>
                                {morePaymentMenuFor === p.id && (
                                  <div className="absolute z-20 top-full mt-1 right-0 w-40 bg-white border border-slate-200 rounded-lg shadow-sm overflow-hidden">
                                    {pdvPay.isEnabled("crediario") && (
<button
                                      onClick={() => {
                                        if (!selectedCustomerId) { setSaleError("Selecione um cliente para vender no crediário"); setMorePaymentMenuFor(null); return; }
                                        handleMethodChange(p.id, "crediario");
                                        setMorePaymentMenuFor(null);
                                      }}
                                      className="w-full flex items-center gap-2 px-3 py-2.5 text-[11px] font-semibold text-slate-700 hover:bg-amber-50 transition-colors">
                                      <Clock size={13} className="text-amber-600" /> Crediário
                                    </button>
)}
                                    {boletoEnabled && (
                                      <button
                                        onClick={() => {
                                          if (!selectedCustomerId) { setSaleError("Selecione um cliente para vender no boleto"); setMorePaymentMenuFor(null); return; }
                                          handleMethodChange(p.id, "boleto");
                                          // à vista é o padrão: vence hoje (o operador ajusta se for parcelado)
                                          const d = new Date();
                                          const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
                                          updatePayment(p.id, { crediarioFirstDueDate: today, crediarioInstallments: 1 });
                                          setMorePaymentMenuFor(null);
                                        }}
                                        className="w-full flex items-center gap-2 px-3 py-2.5 text-[11px] font-semibold text-slate-700 hover:bg-violet-50 transition-colors">
                                        <FileText size={13} className="text-violet-600" /> Boleto (à vista ou parcelado)
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                            {payments.length > 1 && (
                              <button onClick={() => removePayment(p.id)} className="text-slate-300 hover:text-red-500 transition-colors shrink-0"><X size={14} /></button>
                            )}
                          </div>

                          {/* toggle crédito/débito dentro de "Cartão" */}
                          {(p.method === "debit" || p.method === "credit") && (
                            <div className="flex bg-slate-100 border border-slate-200 rounded-lg p-0.5 gap-0.5 w-fit">
                              {pdvPay.isEnabled("credit") && (
<button onClick={() => handleMethodChange(p.id, "credit")}
                                className={cn("h-7 px-3 rounded-lg text-[10px] font-semibold transition-all", p.method === "credit" ? "bg-emerald-600 text-white" : "text-slate-500")}>
                                Crédito
                              </button>
)}
                              {pdvPay.isEnabled("debit") && (
<button onClick={() => handleMethodChange(p.id, "debit")}
                                className={cn("h-7 px-3 rounded-lg text-[10px] font-semibold transition-all", p.method === "debit" ? "bg-emerald-600 text-white" : "text-slate-500")}>
                                Débito
                              </button>
)}
                            </div>
                          )}

                          {/* bandeira */}
                          {(p.method === "debit" || p.method === "credit") && (() => {
                            const activeB = CARD_BRANDS.filter((b) => enabledBrands[b.key] !== false);
                            const cols = activeB.length <= 3 ? "grid-cols-3" : activeB.length <= 4 ? "grid-cols-4" : "grid-cols-3";
                            return (
                              <div className={`grid ${cols} gap-1`}>
                                {activeB.map(({ key, label, color }) => (
                                  <button key={key} onClick={() => updatePayment(p.id, { cardBrand: key })}
                                    className={cn("h-9 sm:h-7 rounded-lg border text-[10px] font-semibold transition-all",
                                      p.cardBrand === key ? "text-white border-transparent shadow-sm" : "bg-white border-slate-200 text-slate-500 hover:border-slate-400")}
                                    style={p.cardBrand === key ? { backgroundColor: color } : {}}>
                                    {label}
                                  </button>
                                ))}
                              </div>
                            );
                          })()}

                          {/* parcelamento */}
                          {p.method === "credit" && (() => {
                            const installOpts = Array.from({ length: maxInstallments }, (_, i) => i + 1);
                            const cols = installOpts.length <= 4 ? "grid-cols-4" : installOpts.length <= 6 ? "grid-cols-3 sm:grid-cols-6" : "grid-cols-4";
                            return (
                              <div className={`grid ${cols} gap-1`}>
                                {installOpts.map((n) => {
                                  const rate      = cardFees[p.cardBrand]?.[n - 1] ?? 0;
                                  const pAmt2     = Number(p.amount) || 0;
                                  const passes    = isFeePassedToCustomer("credit", n, passFeeByMethod, passFeeToCustomer, interestFree);
                                  const semJuros  = !passes && interestFree > 0 && n > 1 && n <= interestFree && !!(passFeeByMethod["credit"] ?? passFeeToCustomer);
                                  const totalWFee = pAmt2 > 0 && rate > 0 ? (passes ? pAmt2 * (1 + rate / 100) : pAmt2) : pAmt2;
                                  const perInst   = n > 1 && pAmt2 > 0 ? totalWFee / n : 0;
                                  const isActive  = p.installments === n;
                                  return (
                                    <button key={n} onClick={() => updatePayment(p.id, { installments: n })}
                                      className={cn(
                                        "rounded-lg border transition-all flex flex-col items-center justify-center py-1.5 px-1 gap-0.5",
                                        isActive ? "bg-emerald-600 border-emerald-500 text-white shadow-sm" : "bg-white border-slate-200 text-slate-500 hover:border-slate-400"
                                      )}>
                                      <span className="text-[10px] font-semibold">{n === 1 ? "À vista" : `${n}×`}</span>
                                      {semJuros ? (
                                        <span className={cn("text-[7px] font-semibold", isActive ? "text-emerald-200" : "text-emerald-600")}>sem juros</span>
                                      ) : rate > 0 && (
                                        <span className={cn("text-[7px] font-semibold", isActive ? "text-emerald-200" : passes ? "text-blue-500" : "text-amber-500")}>
                                          {passes ? `c/ ${rate}%` : `+${rate}%`}
                                        </span>
                                      )}
                                      {perInst > 0 && (
                                        <span className={cn("text-[7px] font-mono", isActive ? "text-emerald-200" : "text-slate-400")}>
                                          {n}×R${perInst.toFixed(2)}
                                        </span>
                                      )}
                                    </button>
                                  );
                                })}
                              </div>
                            );
                          })()}

                          {/* boleto (à vista ou parcelado) — funciona como crediário, cobrança por boleto */}
                          {p.method === "boleto" && (
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className="text-[10px] font-semibold text-slate-400 mb-1 block">Nº de parcelas (1 = à vista)</label>
                                <input type="number" min="1" max="24" step="1"
                                  className="w-full h-9 px-2 bg-white border border-slate-200 rounded-lg text-[12px] font-mono font-semibold text-slate-800 focus:outline-none focus:border-violet-500"
                                  value={p.crediarioInstallments}
                                  onChange={(e) => updatePayment(p.id, { crediarioInstallments: Math.max(1, Number(e.target.value) || 1) })} />
                              </div>
                              <div>
                                <label className="text-[10px] font-semibold text-slate-400 mb-1 block">Vencimento 1º boleto</label>
                                <input type="date"
                                  className="w-full h-9 px-2 bg-white border border-slate-200 rounded-lg text-[12px] font-mono font-semibold text-slate-800 focus:outline-none focus:border-violet-500"
                                  value={p.crediarioFirstDueDate}
                                  onChange={(e) => updatePayment(p.id, { crediarioFirstDueDate: e.target.value })} />
                              </div>
                              {p.crediarioInstallments > 1 && Number(p.amount) > 0 && (
                                <p className="col-span-2 text-[11px] font-semibold text-violet-600">
                                  {p.crediarioInstallments}x de R$ {(Number(p.amount) / p.crediarioInstallments).toFixed(2)}
                                </p>
                              )}
                              <p className="col-span-2 rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-[11px] font-semibold text-violet-700">
                                A venda fica registrada como Boleto e o valor entra na conta do cliente (como crediário), uma parcela por boleto. A receita só entra quando você der baixa em cada parcela.
                              </p>
                            </div>
                          )}

                          {/* parcelamento do crediário */}
                          {p.method === "crediario" && (
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className="text-[10px] font-semibold text-slate-400 mb-1 block">Nº de parcelas</label>
                                <input type="number" min="1" max="24" step="1"
                                  className="w-full h-9 px-2 bg-white border border-slate-200 rounded-lg text-[12px] font-mono font-semibold text-slate-800 focus:outline-none focus:border-amber-500"
                                  value={p.crediarioInstallments}
                                  onChange={(e) => updatePayment(p.id, { crediarioInstallments: Math.max(1, Number(e.target.value) || 1) })} />
                              </div>
                              <div>
                                <label className="text-[10px] font-semibold text-slate-400 mb-1 block">Vencimento 1ª parcela</label>
                                <input type="date"
                                  className="w-full h-9 px-2 bg-white border border-slate-200 rounded-lg text-[12px] font-mono font-semibold text-slate-800 focus:outline-none focus:border-amber-500"
                                  value={p.crediarioFirstDueDate}
                                  onChange={(e) => updatePayment(p.id, { crediarioFirstDueDate: e.target.value })} />
                              </div>
                              {p.crediarioInstallments > 1 && Number(p.amount) > 0 && (
                                <p className="col-span-2 text-[11px] font-semibold text-amber-600">
                                  {p.crediarioInstallments}x de R$ {(Number(p.amount) / p.crediarioInstallments).toFixed(2)}
                                </p>
                              )}
                            </div>
                          )}

                          {/* valor recebido + troco */}
                          <div>
                            <label className="text-[10px] font-semibold text-slate-400 mb-1 flex items-center gap-1">
                              {p.method === "money" ? "Valor recebido" : "Valor"}
                            </label>
                            <div className="flex gap-2">
                              <div className="relative flex-1">
                                <Banknote className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={13} />
                                <input type="number" min="0" step="0.01"
                                  placeholder={idx === 0 ? `R$ ${total > 0 ? total.toFixed(2) : "0,00"}` : "Valor (R$)"}
                                  className={cn("w-full pl-9 pr-3 h-11 bg-white border rounded-lg focus:outline-none text-[13px] font-mono font-semibold text-slate-800 placeholder:text-slate-400 transition-all [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none",
                                    p.method === "money" && pAmt > 0 && pAmt < (total - (paidAmount - pAmt)) ? "border-red-400 bg-red-50" : "border-slate-200 focus:border-blue-500")}
                                  value={p.amount}
                                  onChange={(e) => updatePayment(p.id, { amount: e.target.value })} />
                              </div>
                              {pFee > 0.005 && (
                                <div className="flex flex-col items-end gap-0.5 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5 shrink-0">
                                  <span className="text-[10px] font-semibold text-amber-600">Taxa {feeRate}%</span>
                                  <span className="text-[11px] font-mono font-semibold text-amber-700">− R$ {pFee.toFixed(2)}</span>
                                  {p.installments > 1 && pAmt > 0 && (
                                    <span className="text-[7px] font-semibold text-amber-500">{p.installments}× R$ {((pAmt * (1 + feeRate/100)) / p.installments).toFixed(2)}/parc</span>
                                  )}
                                </div>
                              )}
                            </div>
                            {p.method === "money" && (
                              <div className="mt-1.5 flex items-center justify-between">
                                <span className="text-[10px] font-semibold text-slate-400">Troco</span>
                                <span className={cn("text-[12px] font-mono font-semibold", thisMoneyChange > 0.005 ? "text-emerald-600" : "text-slate-400")}>
                                  R$ {thisMoneyChange.toFixed(2)}
                                </span>
                              </div>
                            )}
                          </div>

                          {/* valores rápidos (dinheiro) */}
                          {p.method === "money" && (() => {
                            const dueAmount = Math.max(0, total - (paidAmount - pAmt));
                            const quick = moneyQuickAmounts(dueAmount);
                            if (quick.length === 0) return null;
                            return (
                              <div className="flex gap-1 flex-wrap">
                                {quick.map((v) => (
                                  <button key={v} onClick={() => updatePayment(p.id, { amount: v.toFixed(2) })}
                                    className="h-7 px-2.5 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-600 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-600 transition-all">
                                    R$ {v % 1 === 0 ? v.toFixed(0) : v.toFixed(2)}
                                  </button>
                                ))}
                              </div>
                            );
                          })()}
                        </div>
                      );
                    })}

                    {/* Resumo financeiro */}
                    <div className="rounded-lg px-3 sm:px-4 py-2.5 sm:py-3 bg-slate-50 border border-slate-200 shadow-sm space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-slate-400">Subtotal</span>
                        <span className="text-[11px] font-mono font-semibold text-slate-600">R$ {subtotal.toFixed(2)}</span>
                      </div>
                      {discountValue > 0 && (
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold text-slate-400">Desconto</span>
                          <span className="text-[11px] font-mono font-semibold text-emerald-600">− R$ {discountValue.toFixed(2)}</span>
                        </div>
                      )}
                      {surchargeValue > 0 && (
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold text-slate-400">Acréscimo</span>
                          <span className="text-[11px] font-mono font-semibold text-amber-500">+ R$ {surchargeValue.toFixed(2)}</span>
                        </div>
                      )}
                      {feeAmount > 0 && (
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold text-slate-400">Juros máquina</span>
                          <span className="text-[11px] font-mono font-semibold text-orange-500">+ R$ {feeAmount.toFixed(2)}</span>
                        </div>
                      )}
                      <div className="pt-1.5 mt-1 border-t border-slate-200 flex items-center justify-between">
                        <div>
                          <p className="text-[10px] font-semibold text-slate-400 mb-0.5">Total</p>
                          {remaining > 0.009 && <p className="text-[11px] font-semibold text-amber-500">⚠ Faltam R$ {remaining.toFixed(2)}</p>}
                          {change > 0 && <p className="text-[11px] font-semibold text-emerald-600">Troco R$ {change.toFixed(2)}</p>}
                        </div>
                        <span className="text-[28px] font-mono font-semibold text-slate-800">R$ {total.toFixed(2)}</span>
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
                    <div className="flex gap-2 sm:gap-2.5">
                      <Button variant="outline" size="lg" onClick={cancelSale} disabled={finishing} iconLeft={<Trash2 size={14} />}
                        className="h-11 shrink-0 border-red-200 text-red-600 hover:border-red-300 hover:bg-red-50 hover:text-red-700">
                        Cancelar
                      </Button>
                      <Button variant="primary" size="lg" onClick={shouldSendToTerminal ? handleChargeTerminal : handleFinishSale}
                        disabled={!canFinish || finishing || terminalCharging}
                        loading={finishing || terminalCharging}
                        iconLeft={<CheckCircle2 size={14} />}
                        className={cn("h-11 flex-1", remaining > 0.009 && "border-amber-600 bg-amber-500 hover:border-amber-700 hover:bg-amber-600")}>
                        {finishing || terminalCharging
                          ? (terminalCharging ? "Aguardando maquininha…" : "Finalizando…")
                          : "Confirmar Venda"}
                      </Button>
                    </div>
                   </div>
                  </div>
                </div>
              </div>

          </div>
      )}

      {/* ── RECEIPT MODAL ──────────────────────────────────────────────────── */}
      <AnimatePresence>
        {showReceipt && completedSale && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 bg-slate-900/70 backdrop-blur-sm z-[400]"
              onClick={() => setShowReceipt(false)} />
            <motion.div
              initial={{ y: "100%", opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: "100%", opacity: 0 }}
              transition={{ type: "spring", damping: 32, stiffness: 300 }}
              className="fixed inset-x-0 bottom-0 sm:inset-auto sm:top-1/2 sm:left-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 z-[401] w-full sm:w-[440px] bg-white sm:rounded-lg rounded-t-lg shadow-sm flex flex-col overflow-hidden max-h-[92dvh] sm:max-h-[90vh]">

              {/* drag handle */}
              <div className="shrink-0 flex justify-center pt-3 pb-0 sm:hidden">
                <div className="w-10 h-1 rounded-full bg-emerald-300/60" />
              </div>

              {/* success header */}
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
                      <span className="text-[11px] font-semibold text-emerald-100">Venda Confirmada</span>
                    </div>
                    <p className="text-3xl font-mono font-semibold leading-none">R$ {completedSale.total.toFixed(2)}</p>
                    <p className="text-[11px] text-emerald-200 font-semibold mt-1.5">
                      #{String(completedSale.orderId).padStart(5,"0")} · {completedSale.customerName || "Consumidor Final"}
                    </p>
                    {/* badges */}
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {completedSale.change > 0 && (
                        <div className="inline-flex items-center gap-1 bg-white/20 rounded-lg px-2.5 py-1">
                          <Banknote size={11} className="text-emerald-200" />
                          <span className="text-[11px] font-semibold text-white">Troco R$ {completedSale.change.toFixed(2)}</span>
                        </div>
                      )}
                      {completedSale.pointsEarned != null && completedSale.pointsEarned > 0 && (
                        <div className="inline-flex items-center gap-1 bg-amber-400/20 rounded-lg px-2.5 py-1">
                          <Star size={11} className="text-amber-300" fill="currentColor" />
                          <span className="text-[11px] font-semibold text-amber-200">+{completedSale.pointsEarned} pts</span>
                        </div>
                      )}
                      {completedSale.rewardApplied && (
                        <div className="inline-flex items-center gap-1 bg-violet-400/20 rounded-lg px-2.5 py-1">
                          <Gift size={11} className="text-violet-300" />
                          <span className="text-[11px] font-semibold text-violet-200">{completedSale.rewardApplied}</span>
                        </div>
                      )}
                    </div>
                    {/* payments */}
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {completedSale.payments.map((p, i) => {
                        const brand = (p.method==="debit"||p.method==="credit") && p.cardBrand!=="other" ? ` ${p.cardBrand.toUpperCase()}` : "";
                        const inst  = p.method==="credit" && p.installments>1 ? ` ${p.installments}×` : "";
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
                {/* items strip */}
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

              {/* actions */}
              <div className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-2">
                <p className="text-[10px] font-semibold text-slate-400 pb-1">Emitir Comprovante</p>

                <button onClick={() => { setPrintError(null); printThermalReceipt(completedSale); }}
                  className="w-full flex items-center gap-3.5 h-16 bg-slate-50 hover:bg-slate-100 active:scale-[0.98] border border-slate-200 rounded-lg px-4 transition-all group">
                  <div className="w-10 h-10 bg-slate-900 rounded-lg flex items-center justify-center shrink-0 group-hover:bg-blue-600 transition-colors">
                    <Printer size={17} className="text-white" />
                  </div>
                  <div className="text-left flex-1 min-w-0">
                    <p className="text-[12px] font-semibold text-slate-900">Nota Térmica</p>
                    <p className="text-[11px] text-slate-400 font-medium">Impressora 58mm · Cupom fiscal</p>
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

                {remoteTerminals.length > 0 && (
                  <>
                    <p className="text-[10px] font-semibold text-slate-400 pb-1 pt-1">Imprimir em Outro Terminal</p>
                    {remoteTerminals.map((terminal) => (
                      <button key={terminal.id}
                        onClick={() => handleRemotePrint(completedSale, terminal.id)}
                        disabled={remotePrintSending === terminal.id}
                        className="w-full flex items-center gap-3.5 h-16 bg-slate-50 hover:bg-slate-100 active:scale-[0.98] disabled:opacity-60 border border-slate-200 rounded-lg px-4 transition-all group">
                        <div className="w-10 h-10 bg-indigo-600 rounded-lg flex items-center justify-center shrink-0 group-hover:bg-indigo-700 transition-colors">
                          {remotePrintSending === terminal.id ? <Loader2 size={17} className="text-white animate-spin" /> : <Printer size={17} className="text-white" />}
                        </div>
                        <div className="text-left flex-1 min-w-0">
                          <p className="text-[12px] font-semibold text-slate-900">{terminal.name}</p>
                          <p className="text-[11px] text-slate-400 font-medium">Enviar cupom para este terminal</p>
                        </div>
                        <ChevronRight size={15} className="text-slate-300 group-hover:text-slate-500 shrink-0" />
                      </button>
                    ))}
                  </>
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
                    <p className="text-[11px] text-slate-400 font-medium">Nota detalhada A4 · Imprimir ou salvar</p>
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
                  className={cn("w-full flex items-center gap-3.5 h-16 border rounded-lg px-4 transition-all group active:scale-[0.98]",
                    showPhoneInput ? "bg-emerald-50 border-emerald-300" : "bg-slate-50 hover:bg-slate-100 border-slate-200 hover:border-slate-300")}>
                  <div className={cn("w-10 h-10 rounded-lg flex items-center justify-center shrink-0 transition-colors", showPhoneInput ? "bg-emerald-600" : "bg-emerald-500 group-hover:bg-emerald-600")}>
                    <MessageCircle size={17} className="text-white" />
                  </div>
                  <div className="text-left flex-1 min-w-0">
                    <p className="text-[12px] font-semibold text-slate-900">WhatsApp</p>
                    <p className="text-[11px] text-slate-400 font-medium">Enviar comprovante por mensagem</p>
                  </div>
                  <ChevronDown size={15} className={cn("transition-transform shrink-0", showPhoneInput ? "rotate-180 text-emerald-500" : "text-slate-300 group-hover:text-slate-500")} />
                </button>

                <AnimatePresence>
                  {showPhoneInput && (
                    <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                      {waBotConnected && (
                        <label className="mt-2 flex items-center gap-3 rounded-lg border border-emerald-100 bg-emerald-50/70 px-3 py-2.5 cursor-pointer select-none">
                          <input type="checkbox" checked={sendWarrantyWithReceipt}
                            onChange={(e) => { setSendWarrantyWithReceipt(e.target.checked); setWaSent(false); setWaSentWarranty(false); setWaSendError(null); }}
                            className="h-4 w-4 rounded border-emerald-300 text-emerald-600 focus:ring-emerald-500" />
                          <span className="min-w-0">
                            <span className="block text-[11px] font-semibold text-emerald-800">Enviar garantia junto</span>
                            <span className="block text-[10px] font-medium text-emerald-700">O cliente receberá o comprovante e o certificado de garantia em PDFs separados.</span>
                          </span>
                        </label>
                      )}
                      <div className="flex gap-2 pt-1">
                        <div className="relative flex-1">
                          <Phone className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                          <input type="tel" placeholder={WHATSAPP_PLACEHOLDER}
                            className="w-full pl-9 pr-4 h-12 bg-white border border-emerald-300 rounded-lg focus:outline-none focus:border-emerald-500 text-[13px] font-medium text-slate-800 placeholder:text-slate-400 transition-all"
                            value={whatsappPhone} onChange={(e) => { setWhatsappPhone(maskBrWhatsapp(e.target.value)); setWaSent(false); setWaSendError(null); }} />
                        </div>
                        {waBotConnected ? (
                          <button onClick={handleSendWhatsappDocument}
                            disabled={whatsappPhone.replace(/\D/g, "").length < 10 || waSending}
                            className="h-12 px-5 bg-emerald-600 disabled:bg-slate-200 disabled:text-slate-400 text-white rounded-lg font-semibold text-[11px] flex items-center gap-2 transition-all hover:bg-emerald-700 disabled:cursor-not-allowed shrink-0 shadow-sm active:scale-95">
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
                            className="h-12 px-5 bg-emerald-600 disabled:bg-slate-200 disabled:text-slate-400 text-white rounded-lg font-semibold text-[11px] flex items-center gap-2 transition-all hover:bg-emerald-700 disabled:cursor-not-allowed shrink-0 shadow-sm active:scale-95">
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
                        <p className="text-[10px] text-rose-500 font-semibold pt-1.5 px-1">{waSendError}</p>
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
                  {/* escolha: emitir NFC-e ou só cupom — nada é emitido sem essa decisão explícita */}
                  {!nfceRequested && !nfceInvoice && (
                    <div className="w-full rounded-lg px-4 py-3 border bg-slate-50 border-slate-200 space-y-2.5">
                      <div>
                        <p className="text-[11px] font-semibold text-slate-700">Emitir nota fiscal?</p>
                        <p className="text-[11px] text-slate-500 font-medium">Ou emita só o cupom não-fiscal acima.</p>
                      </div>
                      {nfceEmitError && (
                        <p className="text-[11px] text-rose-600 font-semibold">{nfceEmitError}</p>
                      )}
                      <Button variant="primary" size="lg" fullWidth onClick={handleEmitNfce} disabled={nfceEmitting} loading={nfceEmitting}
                        iconLeft={<FileText size={14} />}>
                        {nfceEmitting ? "Iniciando emissão..." : "Emitir Nota Fiscal (NFC-e)"}
                      </Button>
                    </div>
                  )}

                  {/* status da NFC-e — só depois que o operador pediu a emissão acima */}
                  {nfceRequested && (
                  <div className={cn(
                    "w-full flex items-center gap-3.5 rounded-lg px-4 py-3 border",
                    nfceInvoice?.status === "authorized" ? "bg-emerald-50 border-emerald-200"
                      : nfceInvoice?.status === "rejected" || nfceInvoice?.status === "error" ? "bg-rose-50 border-rose-200"
                      : "bg-blue-50 border-blue-200",
                  )}>
                    {(!nfceInvoice || nfceInvoice.status === "pending" || nfceInvoice.status === "processing") && (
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

              <div className="shrink-0 px-4 pb-5 pt-2">
                <Button variant="outline" size="lg" fullWidth className="h-12" onClick={() => setShowReceipt(false)}>
                  Fechar
                </Button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* CPF/CNPJ da NFC-e recusada: corrige e reemite sem refazer a venda (acima do recibo, que fica em z-[401]) */}
      <NfceDocumentModal
        open={fixDocOpen}
        orderId={completedSale?.orderId ?? null}
        reason={nfceInvoice?.rejection_reason}
        token={token}
        zIndex={700}
        onClose={() => setFixDocOpen(false)}
        onSaved={() => handleRetryNfce()}
      />

      {/* ── SERVICES MODAL ─────────────────────────────────────────────────── */}
      <AnimatePresence>
        {showServicesModal && (
          <>
            <motion.div
              key="svc-backdrop"
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[310]"
              onClick={() => setShowServicesModal(false)}
            />
            <motion.div
              key="svc-panel"
              initial={{ x: "100%" }} animate={{ x: 0 }} exit={{ x: "100%" }}
              transition={{ type: "spring", damping: 28, stiffness: 300 }}
              className="fixed right-0 top-0 h-full w-full max-w-sm bg-white shadow-sm z-[320] flex flex-col"
            >
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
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
                  // group services by category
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

              <div className="px-5 py-4 border-t border-slate-100 space-y-2">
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

      {/* New Customer Drawer */}
      <AnimatePresence>
        {showNewCustomer && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              onClick={() => setShowNewCustomer(false)}
              className="fixed inset-0 bg-slate-900/60 z-[500] backdrop-blur-sm" />
            <motion.div
              initial={{ x: "100%" }} animate={{ x: 0 }} exit={{ x: "100%" }}
              transition={{ type: "spring", damping: 26, stiffness: 200 }}
              className="fixed inset-y-0 right-0 w-full max-w-sm bg-white z-[510] shadow-sm flex flex-col">
              <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 shrink-0">
                <div>
                  <h2 className="font-semibold text-slate-900 text-[15px]">Novo Cliente</h2>
                  <p className="text-[11px] text-slate-500">Cadastro de Cliente</p>
                </div>
                <IconButton variant="ghost" onClick={() => setShowNewCustomer(false)} aria-label="Fechar" className="h-9 w-9"><X size={18} /></IconButton>
              </div>
              <div className="flex-1 overflow-y-auto p-5 space-y-3">
                <Input size="lg" label="Nome *" value={ncName} onChange={(e) => setNcName(e.target.value)} placeholder="Nome completo" />
                <div className="grid grid-cols-2 gap-2">
                  <Input size="lg" label="Telefone" value={ncPhone} onChange={(e) => setNcPhone(maskPhone(e.target.value))} inputMode="numeric" placeholder="(11) 99999-9999" />
                  <Input size="lg" label="CPF/CNPJ" value={ncDoc} onChange={(e) => setNcDoc(maskDoc(e.target.value))} inputMode="numeric" placeholder="000.000.000-00" />
                </div>
                <Input size="lg" label="E-mail" type="email" value={ncEmail} onChange={(e) => setNcEmail(e.target.value)} placeholder="email@exemplo.com" />
                <Input size="lg" label="Endereço" value={ncAddr} onChange={(e) => setNcAddr(e.target.value)} placeholder="Rua, Cidade - UF" />
                <Input size="lg" label="Data de Aniversário" type="date" value={ncBirth} onChange={(e) => setNcBirth(e.target.value)} />
                <Input size="lg" label="Limite de Crédito (R$)" type="number" min={0} value={ncCredit} onChange={(e) => setNcCredit(e.target.value)} placeholder="0,00" />
                <Textarea label="Observações" value={ncNotes} onChange={(e) => setNcNotes(e.target.value)} rows={2} placeholder="Preferências, anotações gerais…" className="resize-none" />
                <div className={cn("rounded-lg border p-3 space-y-2 transition-colors", ncRisk ? "bg-rose-50 border-rose-200" : "bg-slate-50 border-slate-200")}>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={ncRisk} onChange={(e) => setNcRisk(e.target.checked)} className="w-4 h-4 accent-rose-500" />
                    <span className={cn("text-[12px] font-semibold", ncRisk ? "text-rose-600" : "text-slate-600")}>⚠ Marcar como Cliente de Risco</span>
                  </label>
                  {ncRisk && (
                    <Textarea value={ncRiskReason} onChange={(e) => setNcRiskReason(e.target.value)} rows={2} placeholder="Motivo do risco…"
                      aria-label="Motivo do risco" className="resize-none bg-white" />
                  )}
                </div>
              </div>
              <div className="border-t border-slate-200 px-5 py-4 shrink-0 bg-slate-50 flex gap-2">
                <Button variant="outline" size="lg" className="flex-1" onClick={() => setShowNewCustomer(false)}>Cancelar</Button>
                <Button variant="primary" size="lg" className="flex-1" disabled={savingNC || !ncName.trim()} loading={savingNC} onClick={async () => {
                  if (!ncName.trim()) return;
                  setSavingNC(true);
                  try {
                    const res = await fetch("/api/customers", {
                      method: "POST",
                      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                      body: JSON.stringify({
                        name: ncName, phone: ncPhone.replace(/\D/g, "") || null, document: ncDoc.replace(/\D/g, "") || null,
                        email: ncEmail || null, address: ncAddr || null, birth_date: ncBirth || null,
                        credit_limit: ncCredit ? Number(ncCredit) : null, notes: ncNotes || null,
                        risk_flag: ncRisk, risk_reason: ncRiskReason || null,
                      }),
                    });
                    const newCust = await res.json();
                    fetch("/api/customers", { headers: { Authorization: `Bearer ${token}` } })
                      .then((r) => r.json()).then((d) => setCustomers(Array.isArray(d) ? d : [])).catch(() => {});
                    setSelectedCustomerId(newCust.id); setCustomerName(newCust.name); setCustomerPoints(0);
                    setShowNewCustomer(false);
                  } finally { setSavingNC(false); }
                }}>
                  {savingNC ? "Cadastrando…" : "Criar Cliente"}
                </Button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {crediarioReceipt && (
        <DebtPaymentReceiptModal receipt={crediarioReceipt} tenant={tenant} onClose={() => setCrediarioReceipt(null)} />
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
              className="fixed inset-y-0 right-0 w-full max-w-sm bg-white z-[510] shadow-sm flex flex-col">
              <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 shrink-0">
                <div>
                  <h2 className="font-semibold text-slate-900 text-[15px]">Crediário</h2>
                  <p className="text-[11px] text-slate-500">Consultar e pagar dívidas de um cliente</p>
                </div>
                <IconButton variant="ghost" onClick={() => setShowCrediarioModal(false)} aria-label="Fechar" className="h-9 w-9"><X size={18} /></IconButton>
              </div>

              <div className="p-4 border-b border-slate-100 shrink-0">
                <Input value={crediarioSearch} onChange={(e) => setCrediarioSearch(e.target.value)}
                    placeholder="Buscar cliente por nome ou telefone..." iconLeft={<Search size={13} />} />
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
                    <div className="flex items-center justify-between bg-slate-50 rounded-lg px-3 py-2.5 border border-slate-200">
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
                                        "rounded-lg border p-2",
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
                                            <Button variant="success" size="lg" fullWidth className="mt-1.5" onClick={() => handlePayInstallment(d, inst)}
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
                              <div className="px-3 pb-3 pt-0 space-y-1 bg-slate-50 border-t border-slate-100">
                                {d.order.items.map((it) => (
                                  <div key={it.id} className="flex justify-between text-[11px] text-slate-600 pt-2">
                                    <span>{it.product?.name ?? `Item #${it.id}`} × {it.quantity}</span>
                                    <span className="font-mono">R$ {(Number(it.unit_price) * it.quantity).toFixed(2)}</span>
                                  </div>
                                ))}
                                {(d.payments?.length ?? 0) > 0 && <div className="pt-2 mt-2 border-t border-slate-200"><p className="text-[10px] font-semibold text-slate-400 mb-1">Pagamentos registrados</p>{d.payments!.map((payment) => <div key={payment.id} className="flex justify-between text-[11px] text-slate-600 py-0.5"><span>{PM_LABEL[(payment.payment_method as PaymentMethod) ?? "money"]} · {new Date(payment.paid_at).toLocaleDateString("pt-BR")}</span><span className="font-mono font-semibold text-emerald-600">R$ {Number(payment.amount).toFixed(2)}</span></div>)}</div>}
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
              className="fixed inset-y-0 right-0 w-full max-w-sm bg-white z-[510] shadow-sm flex flex-col">
              <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 shrink-0">
                <div>
                  <h2 className="font-semibold text-slate-900 text-[15px]">Consultar Cliente</h2>
                  <p className="text-[11px] text-slate-500">Buscar cadastro e usar nesta venda</p>
                </div>
                <IconButton variant="ghost" onClick={() => setShowCustomerLookup(false)} aria-label="Fechar" className="h-9 w-9"><X size={18} /></IconButton>
              </div>
              <div className="p-4 border-b border-slate-100 shrink-0">
                <Input value={customerLookupSearch} onChange={(e) => setCustomerLookupSearch(e.target.value)}
                    placeholder="Buscar por nome ou telefone..." autoFocus iconLeft={<Search size={13} />} />
              </div>
              <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
                {customerLookupFiltered.length === 0 ? (
                  <div className="text-center py-10 text-[11px] font-semibold text-slate-400">Nenhum cliente encontrado</div>
                ) : (
                  customerLookupFiltered.slice(0, 50).map((c) => (
                    <div key={c.id} className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg border border-slate-100 hover:border-blue-200 transition-colors">
                      <div className="min-w-0">
                        <p className="text-[12px] font-semibold text-slate-700 truncate">{c.name}</p>
                        {c.phone && <p className="text-[11px] text-slate-400">{c.phone}</p>}
                      </div>
                      <Button variant="outline" size="lg" className="shrink-0"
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
      <PaymentLinkModal
        open={showPaymentLink}
        onClose={() => setShowPaymentLink(false)}
        asaasReady={gatewayState.asaas}
        initial={{
          value: total,
          name: customerName,
          document: customerDocument || customers.find((c) => c.id === selectedCustomerId)?.document || "",
          phone: customers.find((c) => c.id === selectedCustomerId)?.phone || "",
        }}
      />
      <HeldSalesDrawer
        open={showHeldSalesDrawer}
        onClose={() => setShowHeldSalesDrawer(false)}
        token={token || ""}
        onResume={resumeFromHeldSale}
      />

      {/* ── HISTÓRICO DE VENDAS (buscar e reimprimir cupom) ─────────────────── */}
      <SaleHistoryDrawer
        open={showSaleHistoryDrawer}
        onClose={() => setShowSaleHistoryDrawer(false)}
        token={token || ""}
        tenant={tenant}
      />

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
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={13} />
                  <input id="pdv-add-product-search" value={addProductSearch} onChange={(e) => setAddProductSearch(e.target.value)}
                    placeholder="Buscar produto por nome, código ou código de barras..." autoFocus
                    className="w-full pl-9 pr-3 h-10 rounded-lg border border-slate-200 text-[12px] font-medium focus:outline-none focus:border-blue-400" />
                </div>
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
            if (logoutOnCashClose) {
              localStorage.removeItem("token");
              localStorage.removeItem("user");
              window.location.href = "/login";
            }
          }}
          onConfirm={async (counted, breakdown, note) => {
            const closed = await apiCloseCashSession(token!, cashSession.id, counted, breakdown, note);
            if (printCashCloseReceipt) await printCashCloseReceiptText(closed);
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
