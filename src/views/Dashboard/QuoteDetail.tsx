import { useState, useEffect, useCallback, useRef } from "react";
import { useTenantForDocuments } from "../../lib/issuerIdentity";
import GlassDrawing from "../../components/GlassDrawing";
import GlassPieceFields, { draftForService, draftToSpec, emptyPieceDraft, rememberTechnicalDefaults, specToDraft, type GlassExtra, type PieceDraft } from "../../components/GlassPieceFields";
import type { GlassPriceRow } from "../../lib/glassPieces";
import { glassTablePrice, pieceBilledAreaM2, pieceCut, pieceExtrasTotal, pieceLabel, pieceSummary, type GlassDefaults, type GlassOptions, type PieceSpec } from "../../lib/glassPieces";
import { glassSpecFromOptions } from "../../lib/glassQuote";
import GlassProjectTable, { type ProjectPiece } from "../../components/GlassProjectTable";
import { printCutSheet } from "../../lib/cutSheet";
import { useParams, useNavigate } from "react-router-dom";
import {
  ChevronLeft,
  FileText,
  Search,
  Download,
  CheckCircle2,
  Clock,
  XCircle,
  ArrowRight,
  X,
  ChevronDown,
  Package,
  User,
  UserPlus,
  Percent,
  DollarSign,
  CreditCard,
  Banknote,
  QrCode,
  PlusCircle,
  Loader2,
  Wrench,
  Wallet,
  AlertTriangle,
  Trash2,
  Link2,
  Pencil,
  Palette,
  PenTool,
  Mail,
  Send,
  History,
  ClipboardList,
} from "lucide-react";
import {
  Button, IconButton, Badge, Input, Textarea, Select, Modal, ModalFooter, Tabs,
  ContentCard, PanelCard, DetailField, EmptyState,
} from "../../components/ui";
import { describeDownPayment } from "../../lib/quoteTerms";
import SalePaymentForm, { SalePaymentFormState, newSalePaymentFormState, parseSalePaymentSettings, computeSalePayment, buildSalePayload } from "../../components/SalePaymentForm";
import Combobox from "../../components/ui/Combobox";
import ConfirmDialog from "../../components/ui/ConfirmDialog";
import { useToast } from "../../components/ui/Toast";
import { cn } from "../../lib/utils";
import { computeMeasuredPrice, measureUnitAbbr, sideUnitOf, defaultMeasureUnit } from "../../utils/measurePricing";
import MeasureUnitPicker from "../../components/MeasureUnitPicker";
import { generateQuotePDF, getIncludeDrawingPref, quoteHasGlassPieces, setIncludeDrawingPref } from "../../lib/quotePdf";
import { getHideValuesPref, setHideValuesPref } from "../../lib/documentPrefs";
import { QUOTE_DOCUMENT_TYPES, normalizeQuoteDocumentType, quoteDocumentLabel, type QuoteDocumentType } from "../../../shared/quoteDocument";
import { getStoredUser } from "../../lib/session";
import ProductVariationModal, { productHasVariations, type VariationOptions } from "../../components/pdv/ProductVariationModal";
import NfceOrderPanel from "../../components/fiscal/NfceOrderPanel";

// ─── Types ────────────────────────────────────────────────────────────────────

interface QuoteItem {
  id?: number;
  product_id?: number;
  name: string;
  quantity: number;
  unit_price: number;
  total: number;
  dimensions_label?: string | null;
  /** Variação escolhida (ex.: {"Tamanho":"M"}). */
  selected_options?: Record<string, string> | null;
  /** Peça de vidraçaria (produto por m² marcado como peça): vira o desenho e a ficha de corte. */
  piece_spec?: PieceSpec | null;
}

interface QuoteServiceRow {
  id: number;
  service_id: number;
  name: string;
  unit_price: number;
  quantity: number;
  total: number;
  dimensions_label?: string | null;
  piece_spec?: PieceSpec | null;
}

interface QuoteActionLog {
  id: number;
  action: string;
  from_status: string | null;
  to_status: string | null;
  actor: string | null;
  note: string | null;
  meta?: { changes?: { field: string; label: string; before: string; after: string }[] } | null;
  created_at: string;
}

interface QuoteFileRow {
  id: number;
  url: string;
  caption: string | null;
  kind: "referencia" | "arte" | "prova";
  created_at: string;
}

interface Quote {
  id: number;
  number: number;
  issuer_id?: number | null;
  customer_id?: number | null;
  customer_name: string;
  customer_phone?: string;
  customer_email?: string;
  subtotal: number;
  discount_type: "percent" | "fixed";
  discount_value: number;
  total_amount: number;
  validity_days: number;
  notes?: string;
  document_type?: string | null;
  delivery_deadline?: string | null;
  payment_terms?: string | null;
  down_payment_type?: "none" | "percent" | "fixed" | null;
  down_payment_value?: number | null;
  status: "rascunho" | "orcamento_enviado" | "aguardando_aprovacao" | "aprovado" | "aguardando_arte" | "arte_finalizada" | "converted" | "cancelled" | "expired";
  converted_order_id?: number | null;
  deposit_amount?: number | null;
  deposit_payment_method?: string | null;
  deposit_paid_at?: string | null;
  /** OS criada a partir deste orçamento (se já foi convertida). */
  service_order?: { id: number; number: number; status: string } | null;
  created_at: string;
  items: QuoteItem[];
  services: QuoteServiceRow[];
  actions?: QuoteActionLog[];
  files?: QuoteFileRow[];
}

interface EmailDeliveryStatus { sent: boolean; recipient: string | null; sent_at: string | null; attempts: number; }

interface Product {
  id: number;
  name: string;
  price: number;
  discount_price?: number;
  cost_price?: number;
  stock_quantity: number;
  sku?: string | null;
  barcode?: string | null;
  image_url?: string;
  is_active?: boolean;
  sale_unit?: "unidade" | "m2" | "linear";
  price_per_measure?: number;
  min_billable_quantity?: number;
  attributes?: { name: string; values: string[] }[];
  variations?: { name: string; options: { value: string; stock: number }[] }[];
  skus?: { combo: Record<string, string>; stock: number }[];
}

interface ServiceCatalog {
  id: number;
  name: string;
  description?: string;
  price: number;
  is_active: boolean;
  sale_unit?: "unidade" | "m2" | "linear";
  price_per_measure?: number | null;
  min_billable_quantity?: number | null;
  /** Valor mínimo (R$) por item cobrado por medida. */
  min_charge?: number | null;
  /** Serviço marcado como peça de vidraçaria (Serviços): abre o desenho já com tipo, vidro e perfil. */
  piece_kind?: string | null;
  piece_defaults?: { glass?: string; thickness_mm?: number; finish?: string } | null;
}

interface Customer {
  id: number;
  name: string;
  phone?: string;
  email?: string;
  document?: string;
  address?: string;
  address_street?: string;
  address_number?: string;
  address_complement?: string;
  address_district?: string;
  address_city?: string;
  address_state?: string;
}

interface Tenant {
  name: string;
  /** Padrões da loja; aqui só importa o corte de vidro (sangria e margem). */
  policies?: { glass_defaults?: GlassDefaults; glass_options?: GlassOptions; glass_extras?: GlassExtra[]; glass_prices?: GlassPriceRow[] };
  document?: string;
  logo_url?: string;
  whatsapp?: string;
  address_street?: string;
  address_number?: string;
  address_complement?: string;
  address_district?: string;
  address_city?: string;
  address_state?: string;
  address_zip?: string;
  address?: string;
  primary_color?: string;
  razao_social?: string;
  inscricao_estadual?: string;
  inscricao_municipal?: string;
  card_fees?: Record<string, number[]>;
  grafica_enabled?: boolean;
}

// ─── Payment types (same engine as PDV) ──────────────────────────────────────

type ConvertMethod = "money" | "debit" | "credit" | "pix";
type ConvertBrand  = "visa" | "master" | "elo" | "amex" | "hiper" | "other";

const CONVERT_PM_LABEL: Record<ConvertMethod, string> = {
  money: "Dinheiro", debit: "Débito", credit: "Crédito", pix: "PIX",
};

const CONVERT_CARD_BRANDS: { key: ConvertBrand; label: string; color: string }[] = [
  { key: "visa",   label: "Visa",       color: "#1A1F71" },
  { key: "master", label: "Mastercard", color: "#EB001B" },
  { key: "elo",    label: "Elo",        color: "#00A4E0" },
  { key: "amex",   label: "Amex",       color: "#2E77BC" },
  { key: "hiper",  label: "Hipercard",  color: "#B22222" },
  { key: "other",  label: "Outra",      color: "#64748b" },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

const fmt = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function applyMoneyMask(raw: string) {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";
  const num = parseInt(digits, 10) / 100;
  return num.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function parseMaskedPrice(masked: string) {
  return parseFloat(masked.replace(/\./g, "").replace(",", ".")) || 0;
}
function centsToMasked(value: number) {
  return value.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const authHeader = () => ({
  Authorization: `Bearer ${localStorage.getItem("token")}`,
  "Content-Type": "application/json",
});
const authHeaderNoJson = () => ({ Authorization: `Bearer ${localStorage.getItem("token")}` });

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

type BadgeColor = "default" | "primary" | "success" | "warning" | "danger" | "info" | "purple" | "orange" | "teal";

function statusLabel(s: string): { label: string; color: BadgeColor; icon: React.ReactNode } {
  const map: Record<string, { label: string; color: BadgeColor; icon: React.ReactNode }> = {
    rascunho:  { label: "Rascunho",   color: "default", icon: <Clock size={12} /> },
    orcamento_enviado: { label: "Aberto", color: "info",    icon: <Clock size={12} /> },
    aguardando_aprovacao: { label: "Aguardando Aprovação", color: "warning", icon: <Clock size={12} /> },
    aprovado: { label: "Aprovado", color: "teal", icon: <CheckCircle2 size={12} /> },
    aguardando_arte: { label: "Aguardando Arte", color: "purple", icon: <Palette size={12} /> },
    arte_finalizada: { label: "Arte Finalizada", color: "purple", icon: <PenTool size={12} /> },
    converted: { label: "Convertido", color: "success", icon: <CheckCircle2 size={12} /> },
    cancelled: { label: "Cancelado",  color: "danger",      icon: <XCircle size={12} /> },
    expired:   { label: "Expirado",   color: "orange",icon: <Clock size={12} /> },
  };
  return map[s] ?? map.orcamento_enviado;
}

const QUOTE_TABS = [
  { id: "dados", label: "Dados", icon: User },
  { id: "itens", label: "Itens", icon: Package },
  { id: "arquivos", label: "Arquivos", icon: Palette },
  { id: "historico", label: "Histórico", icon: History },
] as const;
type QuoteTabId = typeof QUOTE_TABS[number]["id"];

function quoteActionLabel(action: QuoteActionLog) {
  if (action.action === "status_changed" && action.to_status) return `Status alterado para ${statusLabel(action.to_status).label}`;
  if (action.action === "status_synced" && action.to_status) return `Status sincronizado com a OS vinculada: ${statusLabel(action.to_status).label}`;
  if (action.action === "sent_by_email") return "Orçamento enviado por e-mail";
  if (action.action === "created") return "Orçamento criado";
  if (action.action === "edited") return "Alterações salvas";
  if (action.action === "converted") return "Convertido em venda";
  if (action.action === "converted_to_service_order") return "Convertido em OS";
  if (action.action === "deposit_recorded") return `Entrada registrada${action.note ? `: ${action.note}` : ""}`;
  if (action.action === "expired") return "Orçamento expirado";
  return action.action;
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function QuoteDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const toast = useToast();
  const quoteId = Number(id);

  const [quote, setQuote] = useState<Quote | null>(null);
  const referenciaInputRef = useRef<HTMLInputElement>(null);
  const arteInputRef = useRef<HTMLInputElement>(null);
  const provaInputRef = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [products, setProducts] = useState<Product[]>([]);
  const [services, setServices] = useState<ServiceCatalog[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [tenantRaw, setTenant] = useState<Tenant | null>(null);
  // dados da loja já com o CNPJ certo no cabeçalho dos documentos (o CNPJ do próprio registro)
  const tenant = useTenantForDocuments(tenantRaw, quote?.issuer_id);

  const [savingField, setSavingField] = useState<string | null>(null);
  const [savedPulse, setSavedPulse] = useState(false);

  // Form state (mirrors quote, editable inline)
  const [productSearch, setProductSearch] = useState("");
  // Item avulso: linha digitada na hora (nome, quantidade e preço), sem produto do catálogo.
  const [showAvulso, setShowAvulso] = useState(false);
  const [avulsoName, setAvulsoName] = useState("");
  const [avulsoQty, setAvulsoQty] = useState("1");
  const [avulsoPrice, setAvulsoPrice] = useState("");
  const [measureProduct, setMeasureProduct] = useState<Product | null>(null);
  // Produto por m² marcado como peça de vidraçaria: abre o mesmo formulário de peça dos serviços
  const [pieceProduct, setPieceProduct] = useState<Product | null>(null);
  const [editingItemPieceIdx, setEditingItemPieceIdx] = useState<number | null>(null);
  const [measureHeight, setMeasureHeight] = useState("");
  const [measureWidth, setMeasureWidth] = useState("");
  const [measureService, setMeasureService] = useState<ServiceCatalog | null>(null);
  const [measureServiceHeight, setMeasureServiceHeight] = useState("");
  const [measureServiceWidth, setMeasureServiceWidth] = useState("");
  const [pieceMode, setPieceMode] = useState(false);
  // Índice do serviço (peça) que está sendo editado; null = adicionando uma peça nova.
  const [editingPieceIdx, setEditingPieceIdx] = useState<number | null>(null);
  // Desenho ampliado de uma peça (clique na miniatura).
  const [zoomPiece, setZoomPiece] = useState<{ name: string; spec: PieceSpec } | null>(null);
  const [pieceDraft, setPieceDraft] = useState<PieceDraft>(emptyPieceDraft());
  const [serviceSearch, setServiceSearch] = useState("");
  const [formItems, setFormItems] = useState<QuoteItem[]>([]);
  const [formServices, setFormServices] = useState<{ service_id: number; name: string; price: number; quantity: number; dimensions_label?: string; piece_spec?: PieceSpec | null }[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [manualCustomer, setManualCustomer] = useState({ name: "", phone: "", email: "" });
  const [discountType, setDiscountType] = useState<"percent" | "fixed">("percent");
  const [discountValue, setDiscountValue] = useState(0);
  const [validityDays, setValidityDays] = useState(7);
  const [documentType, setDocumentType] = useState<QuoteDocumentType>("orcamento");
  const [notes, setNotes] = useState("");
  // Condições comerciais combinadas (prazo de entrega, forma de pagamento, entrada).
  const [deliveryDeadline, setDeliveryDeadline] = useState("");
  const [paymentTerms, setPaymentTerms] = useState("");
  const [downType, setDownType] = useState<"" | "none" | "percent" | "fixed">("");
  const [downValue, setDownValue] = useState("");
  const [starting, setStarting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);

  const [showNewCustomer, setShowNewCustomer] = useState(false);
  const [ncName, setNcName] = useState("");
  const [ncPhone, setNcPhone] = useState("");
  const [ncDoc, setNcDoc] = useState("");
  const [ncEmail, setNcEmail] = useState("");
  const [savingNC, setSavingNC] = useState(false);

  const [showDepositModal, setShowDepositModal] = useState(false);
  const [depositAmount, setDepositAmount] = useState("");
  const [depositMethod, setDepositMethod] = useState<ConvertMethod>("money");
  const [depositBrand, setDepositBrand] = useState<ConvertBrand>("visa");
  const [depositInstallments, setDepositInstallments] = useState(1);
  const [savingDeposit, setSavingDeposit] = useState(false);

  const [showConvertModal, setShowConvertModal] = useState(false);
  const [convertForm, setConvertForm] = useState<SalePaymentFormState>(() => newSalePaymentFormState());
  const [sellers, setSellers] = useState<{ id: number; name: string }[]>([]);
  const [converting, setConverting] = useState(false);
  const [emailDelivery, setEmailDelivery] = useState<EmailDeliveryStatus | null>(null);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [activeTab, setActiveTab] = useState<QuoteTabId>("dados");

  const [generatingLink, setGeneratingLink] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);

  const handleCopyApprovalLink = async () => {
    if (!quote) return;
    setGeneratingLink(true);
    setLinkCopied(false);
    try {
      const res = await fetch(`/api/quotes/${quote.id}/approval-link`, { method: "POST", headers: authHeader() });
      const data = await res.json();
      if (!res.ok) return;
      const url = `${window.location.origin}/orcamento/${data.token}`;
      await navigator.clipboard.writeText(url);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 3000);
    } finally {
      setGeneratingLink(false);
    }
  };

  // ── Load ────────────────────────────────────────────────────────────────
  const applyFormFields = useCallback((q: Quote) => {
    setFormItems(q.items.map((i) => ({ ...i, unit_price: Number(i.unit_price), total: Number(i.total) })));
    setFormServices(q.services.map((s) => ({ service_id: s.service_id, name: s.name, price: Number(s.unit_price), quantity: s.quantity, dimensions_label: s.dimensions_label ?? undefined, piece_spec: s.piece_spec ?? null })));
    if (q.customer_id) {
      setSelectedCustomer({ id: q.customer_id, name: q.customer_name, phone: q.customer_phone, email: q.customer_email });
    } else {
      setSelectedCustomer(null);
      setManualCustomer({ name: q.customer_name, phone: q.customer_phone ?? "", email: q.customer_email ?? "" });
    }
    setDiscountType(q.discount_type);
    setDiscountValue(Number(q.discount_value));
    setValidityDays(q.validity_days);
    setDocumentType(normalizeQuoteDocumentType(q.document_type));
    setNotes(q.notes ?? "");
    setDeliveryDeadline(q.delivery_deadline ?? "");
    setPaymentTerms(q.payment_terms ?? "");
    setDownType((q.down_payment_type as "none" | "percent" | "fixed" | null) ?? "");
    setDownValue(q.down_payment_value != null ? String(q.down_payment_value) : "");
  }, []);

  // Ao carregar (ou recarregar customers), troca o cliente reidratado (só nome/telefone/email,
  // vindos do próprio orçamento) pelo registro completo do cadastro — com documento e endereço,
  // usados no PDF.
  useEffect(() => {
    if (!quote?.customer_id || !customers.length) return;
    const full = customers.find((c) => c.id === quote.customer_id);
    if (full) setSelectedCustomer(full);
  }, [quote?.customer_id, customers]);

  const fetchQuote = useCallback(async (silent?: boolean) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch(`/api/quotes/${quoteId}`, { headers: authHeaderNoJson() });
      if (!res.ok) {
        setNotFound(true);
        return;
      }
      const q: Quote = await res.json();
      setQuote(q);
      if (!silent) applyFormFields(q);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [quoteId, applyFormFields]);

  // ── Arquivos (referência do cliente, arte final, prova de aprovação) ────────
  const [fileUploading, setFileUploading] = useState(false);
  const handleQuoteFile = async (file: File, kind: "referencia" | "arte" | "prova") => {
    if (!quote) return;
    setFileUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const upRes = await fetch("/api/upload/quote-file", { method: "POST", headers: authHeaderNoJson(), body: fd });
      if (!upRes.ok) return;
      const { url } = await upRes.json();
      await fetch(`/api/quotes/${quote.id}/files`, {
        method: "POST",
        headers: authHeader(),
        body: JSON.stringify({ url, kind }),
      });
      await fetchQuote(true);
    } finally {
      setFileUploading(false);
    }
  };

  const handleRemoveQuoteFile = async (fileId: number) => {
    if (!quote) return;
    await fetch(`/api/quotes/${quote.id}/files/${fileId}`, { method: "DELETE", headers: authHeaderNoJson() });
    await fetchQuote(true);
  };

  useEffect(() => {
    (async () => {
      const h = authHeaderNoJson();
      const [pRes, cRes, tRes, sRes, svRes] = await Promise.all([
        fetch("/api/products", { headers: h }),
        fetch("/api/customers", { headers: h }),
        fetch("/api/tenant", { headers: h }),
        fetch("/api/sellers", { headers: h }),
        fetch("/api/services", { headers: h }),
      ]);
      const [pData, cData, tData, sData, svData] = await Promise.all([pRes.json(), cRes.json(), tRes.json(), sRes.json(), svRes.json()]);
      setProducts(Array.isArray(pData) ? pData : []);
      setCustomers(Array.isArray(cData) ? cData : []);
      setTenant(tData ?? null);
      setSellers(Array.isArray(sData) ? sData.filter((s: any) => s.is_active !== false) : []);
      setServices(Array.isArray(svData) ? svData.filter((s: any) => s.is_active !== false) : []);
    })();
    fetchQuote();
  }, [fetchQuote]);

  const isDraft = quote?.status === "rascunho";
  const isEditable = quote?.status === "rascunho" || quote?.status === "orcamento_enviado";

  // ── Computed totals (live, from form state) ──────────────────────────────
  const itemsSubtotal    = formItems.reduce((s, i) => s + i.total, 0);
  const servicesSubtotal = formServices.reduce((s, sv) => s + sv.price * sv.quantity, 0);
  const subtotal         = itemsSubtotal + servicesSubtotal;
  const discountAmt =
    discountType === "percent"
      ? (subtotal * discountValue) / 100
      : Math.min(discountValue, subtotal);
  const total = Math.max(0, subtotal - discountAmt);

  // ── Autosave ──────────────────────────────────────────────────────────────
  const autosaveField = useCallback(async (patch: Record<string, unknown>, fieldKey: string) => {
    if (!quote) return;
    setSavingField(fieldKey);
    try {
      const res = await fetch(`/api/quotes/${quote.id}`, {
        method: "PUT",
        headers: authHeader(),
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        await fetchQuote(true);
        setSavedPulse(true);
        setTimeout(() => setSavedPulse(false), 1500);
      }
    } finally {
      setSavingField(null);
    }
  }, [quote, fetchQuote]);

  // Autosave da lista de itens/serviços — dispara sempre que o usuário adiciona,
  // remove ou altera qtd/preço, mandando o array completo (mesmo contrato do PUT).
  const autosaveItems = useCallback((items: QuoteItem[], svcs: typeof formServices) => {
    autosaveField({
      items: items.map((i) => ({
        product_id: i.product_id, name: i.name, quantity: i.quantity, unit_price: i.unit_price, dimensions_label: i.dimensions_label ?? null, selected_options: i.selected_options ?? null, piece_spec: i.piece_spec ?? null,
      })),
      services: svcs.map((s) => ({ id: s.service_id, name: s.name, price: s.price, quantity: s.quantity, dimensions_label: s.dimensions_label ?? null, piece_spec: s.piece_spec ?? null })),
    }, "items");
  }, [autosaveField]);

  // ── Add product to cart ──────────────────────────────────────────────────
  const [variationProduct, setVariationProduct] = useState<Product | null>(null);

  // Produto com variações: cada combinação (tamanho, cor...) é uma linha própria do orçamento.
  const addProductWithOptions = (p: Product, options: VariationOptions, label: string) => {
    setFormItems((prev) => {
      const same = (i: QuoteItem) => i.product_id === p.id && (i.dimensions_label ?? "") === label;
      const price = Number(p.discount_price ?? p.price);
      const next = prev.some(same)
        ? prev.map((i) => same(i) ? { ...i, quantity: i.quantity + 1, total: (i.quantity + 1) * i.unit_price } : i)
        : [...prev, { product_id: p.id, name: p.name, quantity: 1, unit_price: price, total: price, dimensions_label: label, selected_options: options }];
      autosaveItems(next, formServices);
      return next;
    });
    setVariationProduct(null);
    setProductSearch("");
  };

  const addProduct = (p: Product) => {
    if (productHasVariations(p) && !(p.sale_unit && p.sale_unit !== "unidade")) {
      setVariationProduct(p);
      return;
    }
    if (p.sale_unit === "m2" && p.piece_kind) {
      openProductPiece(p);
      return;
    }
    if (p.sale_unit && p.sale_unit !== "unidade") {
      setMeasureProduct(p);
      setMeasureHeight("");
      setMeasureWidth("");
      setProductSearch("");
      return;
    }
    setFormItems((prev) => {
      const existing = prev.find((i) => i.product_id === p.id);
      const next = existing
        ? prev.map((i) => i.product_id === p.id ? { ...i, quantity: i.quantity + 1, total: (i.quantity + 1) * i.unit_price } : i)
        : [...prev, { product_id: p.id, name: p.name, quantity: 1, unit_price: Number(p.discount_price ?? p.price), total: Number(p.discount_price ?? p.price) }];
      autosaveItems(next, formServices);
      return next;
    });
    setProductSearch("");
  };

  const [measureInputUnit, setMeasureInputUnit] = useState<string | null>(null); // unidade em que a medida é digitada (null = a do produto)
  useEffect(() => { setMeasureInputUnit(null); }, [measureProduct?.id]);
  const measureTypedAbbr = measureProduct
    ? measureUnitAbbr(measureInputUnit ?? sideUnitOf((measureProduct.measure_unit || defaultMeasureUnit((measureProduct.sale_unit as "m2" | "linear") ?? "m2")).toLowerCase()), (measureProduct.sale_unit as "m2" | "linear") ?? "m2")
    : "m";
  const measurePreview = measureProduct
    ? computeMeasuredPrice(
        (measureProduct.sale_unit as "m2" | "linear") ?? "m2",
        Number(measureProduct.price_per_measure) || 0,
        measureProduct.min_billable_quantity,
        Number(measureHeight.replace(",", ".")) || 0,
        Number(measureWidth.replace(",", ".")) || 0,
        measureProduct.measure_unit,
        undefined,
        measureInputUnit,
      )
    : null;

  const addMeasuredProduct = () => {
    if (!measureProduct || !measurePreview) return;
    const next = [...formItems, {
      product_id: measureProduct.id,
      name: measureProduct.name,
      quantity: 1,
      unit_price: measurePreview.total,
      total: measurePreview.total,
      dimensions_label: measurePreview.label,
    }];
    setFormItems(next);
    autosaveItems(next, formServices);
    setMeasureProduct(null);
    setMeasureHeight("");
    setMeasureWidth("");
  };

  const avulsoUnitPrice = parseMaskedPrice(avulsoPrice);
  // Quantidade inteira (QuoteItem.quantity é Int no banco).
  const avulsoQuantity = Math.max(0, Math.floor(Number(avulsoQty.replace(",", ".")) || 0));
  const canAddAvulso = avulsoName.trim().length >= 2 && avulsoQuantity > 0 && avulsoUnitPrice > 0;

  const addAvulsoItem = () => {
    if (!canAddAvulso) return;
    const next = [...formItems, {
      name: avulsoName.trim(),
      quantity: avulsoQuantity,
      unit_price: avulsoUnitPrice,
      total: Math.round(avulsoQuantity * avulsoUnitPrice * 100) / 100,
    }];
    setFormItems(next);
    autosaveItems(next, formServices);
    setAvulsoName("");
    setAvulsoQty("1");
    setAvulsoPrice("");
    setShowAvulso(false);
  };

  const updateItemQty = (idx: number, qty: number) => {
    const next = qty <= 0
      ? formItems.filter((_, i) => i !== idx)
      : formItems.map((item, i) => i === idx ? { ...item, quantity: qty, total: qty * item.unit_price } : item);
    setFormItems(next);
    autosaveItems(next, formServices);
  };

  const updateItemPrice = (idx: number, price: number) => {
    const next = formItems.map((item, i) => i === idx ? { ...item, unit_price: price, total: item.quantity * price } : item);
    setFormItems(next);
    autosaveItems(next, formServices);
  };

  const removeItem = (idx: number) => {
    const next = formItems.filter((_, i) => i !== idx);
    setFormItems(next);
    autosaveItems(next, formServices);
  };

  // ── Service helpers ───────────────────────────────────────────────────────
  const addService = (s: ServiceCatalog) => {
    if (s.sale_unit && s.sale_unit !== "unidade") {
      setMeasureService(s);
      setMeasureServiceHeight("");
      setMeasureServiceWidth("");
      // serviço marcado como peça de vidraçaria já abre o desenho; os demais por m² usam altura × largura
      setPieceMode(s.sale_unit === "m2" && !!s.piece_kind);
      setPieceDraft(draftForService(s, tenant?.policies?.glass_defaults));
      setServiceSearch("");
      return;
    }
    setFormServices((prev) => {
      const existing = prev.find((fs) => fs.service_id === s.id);
      const next = existing
        ? prev.map((fs) => fs.service_id === s.id ? { ...fs, quantity: fs.quantity + 1 } : fs)
        : [...prev, { service_id: s.id, name: s.name, price: Number(s.price), quantity: 1 }];
      autosaveItems(formItems, next);
      return next;
    });
    setServiceSearch("");
  };

  const pieceSpec = draftToSpec(pieceDraft);
  const pieceCutInfo = pieceCut(pieceSpec);
  // adicionais da peça (furos, lapidação…) entram no valor além do vidro cobrado por m²
  const pieceExtrasAmount = pieceMode ? pieceExtrasTotal(pieceSpec) : 0;
  // preço do m² da tabela da loja (vidro + espessura); sem linha correspondente vale o preço do serviço
  const glassPrices = tenant?.policies?.glass_prices;
  const tablePrice = pieceMode ? glassTablePrice(pieceSpec, glassPrices) : null;
  // Mesmo mecanismo de venda por medida do Produto, aplicado a Serviço.
  const measureServicePreview = measureService
    ? computeMeasuredPrice(
        (measureService.sale_unit as "m2" | "linear") ?? "m2",
        tablePrice ?? (Number(measureService.price_per_measure) || 0),
        measureService.min_billable_quantity ?? null,
        pieceMode ? pieceCutInfo.cutH / 1000 : Number(measureServiceHeight) || 0,
        // a margem de segurança aumenta a área cobrada; escalar a largura mantém o cálculo por m² exato
        pieceMode ? (pieceCutInfo.cutW / 1000) * (1 + (pieceSpec.waste_pct ?? 0) / 100) : Number(measureServiceWidth) || 0,
        undefined,
        measureService.min_charge ?? null,
      )
    : null;

  // Produto por m² como peça: preço do m² (tabela da loja ou do produto) × área de corte com a margem, mais os adicionais
  const productPiecePreview = pieceProduct
    ? computeMeasuredPrice(
        "m2",
        tablePrice ?? (Number(pieceProduct.price_per_measure) || 0),
        pieceProduct.min_billable_quantity ?? null,
        pieceCutInfo.cutH / 1000,
        (pieceCutInfo.cutW / 1000) * (1 + (pieceSpec.waste_pct ?? 0) / 100),
      )
    : null;
  const productPieceTotal = productPiecePreview ? Math.round((productPiecePreview.total + pieceExtrasAmount) * 100) / 100 : 0;

  const openProductPiece = (p: Product, itemIdx: number | null = null, spec?: PieceSpec | null) => {
    setMeasureProduct(null);
    setPieceProduct(p);
    setPieceMode(true);
    setPieceDraft(spec ? specToDraft(spec) : draftForService(p, tenant?.policies?.glass_defaults));
    setEditingItemPieceIdx(itemIdx);
    setProductSearch("");
  };

  const closeProductPiece = () => { setPieceProduct(null); setEditingItemPieceIdx(null); setPieceMode(false); };

  const addProductPiece = () => {
    if (!pieceProduct || !productPiecePreview) return;
    const row: QuoteItem = {
      product_id: pieceProduct.id, name: pieceProduct.name, quantity: 1, unit_price: productPieceTotal, total: productPieceTotal,
      dimensions_label: `${pieceSummary(pieceSpec)} · ${pieceBilledAreaM2(pieceSpec).toFixed(2)}m²`, piece_spec: pieceSpec,
    };
    const next = editingItemPieceIdx !== null
      // edição: mantém a quantidade e recalcula o valor pela nova medida
      ? formItems.map((it, i) => i === editingItemPieceIdx ? { ...row, quantity: it.quantity, total: Math.round(productPieceTotal * it.quantity * 100) / 100 } : it)
      : [...formItems, row];
    rememberTechnicalDefaults(pieceDraft);
    setFormItems(next);
    autosaveItems(next, formServices);
    closeProductPiece();
  };

  const addMeasuredService = () => {
    if (!measureService || !measureServicePreview) return;
    const dimensionsLabel = pieceMode ? `${pieceSummary(pieceSpec)} · ${pieceBilledAreaM2(pieceSpec).toFixed(2)}m²` : measureServicePreview.label;
    const next = editingPieceIdx !== null
      // edição: mantém a quantidade e recalcula o valor pela nova medida
      ? formServices.map((s, i) => i === editingPieceIdx
        ? { ...s, price: Math.round((measureServicePreview.total + pieceExtrasAmount) * 100) / 100, dimensions_label: dimensionsLabel, piece_spec: pieceMode ? pieceSpec : null }
        : s)
      : [...formServices, {
        service_id: measureService.id,
        name: measureService.name,
        price: Math.round((measureServicePreview.total + pieceExtrasAmount) * 100) / 100,
        quantity: 1,
        dimensions_label: dimensionsLabel,
        piece_spec: pieceMode ? pieceSpec : null,
      }];
    if (pieceMode) rememberTechnicalDefaults(pieceDraft);
    setFormServices(next);
    autosaveItems(formItems, next);
    setEditingPieceIdx(null);
    setMeasureService(null);
    setMeasureServiceHeight("");
    setMeasureServiceWidth("");
  };

  // Reabre o formulário da peça já lançada, com as medidas atuais, para corrigir tamanho, vidro ou sangria.
  const openEditPiece = (idx: number) => {
    const row = formServices[idx];
    const catalogService = services.find((s) => s.id === row?.service_id);
    if (!row?.piece_spec || !catalogService) return;
    setMeasureService(catalogService);
    setPieceMode(true);
    setPieceDraft(specToDraft(row.piece_spec));
    setEditingPieceIdx(idx);
  };

  const updateServiceQty = (idx: number, qty: number) => {
    const next = qty <= 0
      ? formServices.filter((_, i) => i !== idx)
      : formServices.map((s, i) => i === idx ? { ...s, quantity: qty } : s);
    setFormServices(next);
    autosaveItems(formItems, next);
  };

  const updateServicePrice = (idx: number, price: number) => {
    const next = formServices.map((s, i) => i === idx ? { ...s, price } : s);
    setFormServices(next);
    autosaveItems(formItems, next);
  };

  const removeService = (idx: number) => {
    const next = formServices.filter((_, i) => i !== idx);
    setFormServices(next);
    autosaveItems(formItems, next);
  };

  // ── Customer ──────────────────────────────────────────────────────────────
  const handleCustomerChange = (cust: Customer | null, manualName?: string) => {
    if (cust) {
      setSelectedCustomer(cust);
      autosaveField({ customer_id: cust.id, customer_name: cust.name, customer_phone: cust.phone, customer_email: cust.email }, "customer");
    } else {
      setSelectedCustomer(null);
      const name = manualName ?? "";
      setManualCustomer((m) => ({ ...m, name }));
      autosaveField({ customer_id: null, customer_name: name }, "customer");
    }
  };

  const handleStart = async () => {
    if (!quote) return;
    setStarting(true);
    try {
      await fetch(`/api/quotes/${quote.id}/status`, { method: "PUT", headers: authHeader(), body: JSON.stringify({ status: "orcamento_enviado" }) });
      await fetchQuote(true);
    } finally {
      setStarting(false);
    }
  };

  const handleDiscard = async () => {
    if (!quote) return;
    setDeleting(true);
    try {
      await fetch(`/api/quotes/${quote.id}`, { method: "DELETE", headers: authHeader() });
      navigate("/admin/orcamentos", { replace: true });
    } finally {
      setDeleting(false);
      setShowDiscardConfirm(false);
    }
  };

  const handleRecordDeposit = async () => {
    if (!quote) return;
    setSavingDeposit(true);
    try {
      const brand = (depositMethod === "credit" || depositMethod === "debit") ? `-${depositBrand}` : "";
      const inst = depositMethod === "credit" && depositInstallments > 1 ? `-${depositInstallments}x` : "";
      const pmString = `${depositMethod}${brand}${inst}`;
      const res = await fetch(`/api/quotes/${quote.id}/deposit`, {
        method: "POST",
        headers: authHeader(),
        body: JSON.stringify({ amount: parseMaskedPrice(depositAmount), payment_method: pmString }),
      });
      if (res.ok) {
        setShowDepositModal(false);
        setDepositAmount("");
        setDepositMethod("money");
        setDepositInstallments(1);
        await fetchQuote(true);
        toast.success("Entrada registrada com sucesso.");
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || "Falha ao registrar entrada");
      }
    } finally {
      setSavingDeposit(false);
    }
  };

  const [convertingOS, setConvertingOS] = useState(false);
  const [emitNfceAfter, setEmitNfceAfter] = useState(false);
  const [autoEmitNfce, setAutoEmitNfce] = useState(false);

  // "Converter em OS": cria a ordem de serviço do orçamento (ou abre a que já existe) e vai para ela.
  const handleConvertToOS = async () => {
    if (!quote) return;
    if (quote.service_order) { navigate(`/admin/ordens-servico/${quote.service_order.id}`); return; }
    setConvertingOS(true);
    try {
      const res = await fetch(`/api/quotes/${quote.id}/service-order`, { method: "POST", headers: authHeader() });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(data?.error || "Não foi possível converter o orçamento em OS."); return; }
      toast.success(data.existing ? `Abrindo a OS #${data.number}.` : `OS #${data.number} criada a partir do orçamento.`);
      navigate(`/admin/ordens-servico/${data.id}`);
    } finally {
      setConvertingOS(false);
    }
  };

  const handleConvert = async () => {
    if (!quote) return;
    setConverting(true);
    try {
      const res = await fetch(`/api/quotes/${quote.id}/convert`, {
        method: "POST",
        headers: authHeader(),
        body: JSON.stringify(buildSalePayload(amountDue, convertForm, convertSettings)),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(data?.error || "Não foi possível converter o orçamento em venda."); return; }
      setShowConvertModal(false);
      setConvertForm(newSalePaymentFormState());
      await fetchQuote(true);
      toast.success("Orçamento convertido em venda.");
      // a emissão em si fica a cargo do painel de NFC-e (autoEmit), que antes confere os dados fiscais dos produtos
      setAutoEmitNfce(!!emitNfceAfter);
      setEmitNfceAfter(false);
    } finally {
      setConverting(false);
    }
  };

  const [includeDrawing, setIncludeDrawing] = useState<boolean>(() => getIncludeDrawingPref());
  const [hideValues, setHideValues] = useState<boolean>(() => getHideValuesPref("quote"));

  const handleDownloadPDF = async () => {
    if (!quote || !tenant) return;
    const c = selectedCustomer;
    const address = c
      ? (c.address_street
          ? [`${c.address_street}${c.address_number ? ", " + c.address_number : ""}`, c.address_complement, c.address_district,
              c.address_city && c.address_state ? `${c.address_city} - ${c.address_state}` : (c.address_city ?? c.address_state ?? "")]
              .filter(Boolean).join(" - ")
          : (c.address ?? ""))
      : "";
    await generateQuotePDF(quote, tenant, {
      customer: c ? { name: c.name, phone: c.phone, email: c.email, document: c.document, address } : null,
      sellerName: getStoredUser()?.name,
      includeDrawing,
      hideValues,
    });
  };

  // Orçamentos devem poder usar qualquer item cadastrado no estoque, inclusive
  // produtos ocultos na vitrine/loja pública. O PDV já segue essa mesma regra.
  const filteredProducts = products.filter((p) => {
    const query = productSearch.trim().toLowerCase();
    if (!query) return true;
    // Várias palavras em qualquer ordem ("kit f4 6,00 1,20"): todas precisam aparecer no nome/SKU/código.
    const hay = `${p.name} ${p.sku ?? ""} ${p.barcode ?? ""}`.toLowerCase();
    return query.split(/\s+/).every((t) => hay.includes(t));
  });

  useEffect(() => {
    if (!quote?.id) return;
    fetch(`/api/quotes/${quote.id}/email-status`, { headers: authHeaderNoJson() })
      .then((res) => res.ok ? res.json() : null)
      .then((data) => setEmailDelivery(data))
      .catch(() => setEmailDelivery(null));
  }, [quote?.id]);

  const handleSendQuoteEmail = async () => {
    if (!quote) return;
    setSendingEmail(true);
    try {
      const res = await fetch(`/api/quotes/${quote.id}/send-email`, { method: "POST", headers: authHeader() });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(data?.error || "Não foi possível enviar o orçamento por e-mail."); return; }
      setEmailDelivery((current) => ({ sent: true, recipient: data.recipient, sent_at: data.sent_at, attempts: (current?.attempts || 0) + 1 }));
      await fetchQuote(true);
      toast.success(`Orçamento enviado para ${data.recipient}.`);
    } finally { setSendingEmail(false); }
  };

  // ── Render ────────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div role="status" className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
        <Loader2 size={18} className="animate-spin" />Carregando orçamento…
      </div>
    );
  }
  if (notFound || !quote) {
    return (
      <ContentCard>
        <EmptyState
          icon={AlertTriangle}
          title="Orçamento não encontrado"
          description="O orçamento pode ter sido removido."
          action={<Button variant="outline" onClick={() => navigate("/admin/orcamentos")}>Voltar para orçamentos</Button>}
        />
      </ContentCard>
    );
  }

  const st = statusLabel(quote.status);
  const depositAmt = Number(quote.deposit_amount ?? 0);
  const remaining = Math.max(0, total - depositAmt);
  const quoteTotal = Number(quote.total_amount);
  const depositAlready = Number(quote.deposit_amount ?? 0);
  const amountDue  = Math.max(0, quoteTotal - depositAlready);
  const convertSettings = parseSalePaymentSettings(tenant);
  const convertCalc = computeSalePayment(amountDue, convertForm, convertSettings);
  const convertHasCrediarioWithoutCustomer = convertForm.payments.some((p) => p.method === "crediario" || p.method === "boleto") && !quote.customer_id;

  return (
    <div className="space-y-4">
      {/* Barra superior */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" size="sm" iconLeft={<ChevronLeft size={14} />} onClick={() => navigate("/admin/orcamentos")}>
          Voltar para orçamentos
        </Button>
        <div className="text-[11px] text-slate-500" role="status">
          {savingField && <span>Salvando…</span>}
          {!savingField && savedPulse && (
            <span className="flex items-center gap-1 text-emerald-600"><CheckCircle2 size={12} /> Salvo</span>
          )}
        </div>
      </div>

      {/* Cabeçalho da entidade */}
      <ContentCard padding="md">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-blue-100 bg-blue-50 text-blue-700">
            <FileText size={22} />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-base font-semibold text-slate-900 sm:text-lg">
              {isDraft ? `Novo ${quoteDocumentLabel(documentType).toLowerCase()} (rascunho)` : `${quoteDocumentLabel(documentType)} #${String(quote.number).padStart(4, "0")}`}
            </h1>
            <p className="mt-0.5 text-xs text-slate-500">
              {[
                quote.customer_name || (selectedCustomer?.name ?? manualCustomer.name),
                new Date(quote.created_at).toLocaleDateString("pt-BR"),
                `Validade ${validityDays} dias`,
              ].filter(Boolean).join(" · ")}
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <Badge color={st.color} size="sm" dot>{st.label}</Badge>
              {quote.converted_order_id && (
                <span className="text-xs text-emerald-700">Convertido — Pedido #{quote.converted_order_id}</span>
              )}
              {isDraft && <span className="text-xs text-slate-500">Preencha os dados abaixo — tudo é salvo automaticamente</span>}
            </div>
          </div>
          <div className="text-right">
            <p className="text-[11px] text-slate-500">Total</p>
            <p className="text-base font-semibold tabular-nums text-slate-900">{fmt(total)}</p>
          </div>
        </div>
        {isDraft && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
            <Button
              size="sm"
              loading={starting}
              onClick={handleStart}
              disabled={!(selectedCustomer?.name ?? manualCustomer.name).trim() || (formItems.length === 0 && formServices.length === 0)}
              iconRight={<ArrowRight size={14} />}
            >
              Marcar como Enviado
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setShowDiscardConfirm(true)} disabled={deleting}>
              Descartar rascunho
            </Button>
            {!(selectedCustomer?.name ?? manualCustomer.name).trim() && (
              <span className="text-[11px] text-slate-500">Preencha cliente e adicione itens/serviços</span>
            )}
          </div>
        )}
      </ContentCard>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 lg:items-start">
        <div className="min-w-0 lg:col-span-2">
          <Tabs<QuoteTabId> items={QUOTE_TABS} value={activeTab} onChange={setActiveTab} label="Detalhes do orçamento">
            {activeTab === "dados" && (
              <div className="space-y-3">
                <PanelCard title="Cliente" icon={User}>
                  <div className="space-y-2 p-3">
                    <div className="flex gap-2">
                      <div className="min-w-0 flex-1">
                        <Combobox
                          placeholder="Buscar por nome ou telefone..."
                          searchPlaceholder="Nome ou telefone..."
                          clearable
                          freeInput
                          disabled={!isEditable}
                          value={selectedCustomer ? String(selectedCustomer.id) : manualCustomer.name}
                          onChange={(v) => {
                            if (!v) { handleCustomerChange(null, ""); return; }
                            const cust = customers.find((c) => String(c.id) === v);
                            handleCustomerChange(cust ?? null, cust ? undefined : v);
                          }}
                          options={customers.map((c) => ({ value: String(c.id), label: c.name, description: c.phone }))}
                          onAddNew={(q) => { setNcName(q); setNcPhone(""); setNcDoc(""); setNcEmail(""); setShowNewCustomer(true); }}
                        />
                      </div>
                      <IconButton
                        variant="outline"
                        disabled={!isEditable}
                        onClick={() => { setNcName(""); setNcPhone(""); setNcDoc(""); setNcEmail(""); setShowNewCustomer(true); }}
                        title="Cadastrar novo cliente"
                        aria-label="Cadastrar novo cliente"
                      >
                        <UserPlus size={15} />
                      </IconButton>
                    </div>
                    {selectedCustomer ? (
                      <dl className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
                        <DetailField label="Telefone" value={selectedCustomer.phone ? maskPhone(selectedCustomer.phone) : ""} />
                        <DetailField label="E-mail" value={selectedCustomer.email} />
                      </dl>
                    ) : (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <Input
                          label="Telefone"
                          value={manualCustomer.phone}
                          disabled={!isEditable}
                          onChange={(e) => setManualCustomer((m) => ({ ...m, phone: e.target.value }))}
                          onBlur={() => autosaveField({ customer_phone: manualCustomer.phone }, "customer_phone")}
                          placeholder="Telefone"
                        />
                        <Input
                          label="E-mail"
                          value={manualCustomer.email}
                          disabled={!isEditable}
                          onChange={(e) => setManualCustomer((m) => ({ ...m, email: e.target.value }))}
                          onBlur={() => autosaveField({ customer_email: manualCustomer.email }, "customer_email")}
                          placeholder="E-mail"
                        />
                      </div>
                    )}
                  </div>
                </PanelCard>

                <PanelCard title="Desconto, validade e observações">
                  <div className="space-y-3 p-3">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <span className="ds-label mb-1 block">Desconto</span>
                        <div className="flex gap-1">
                          <IconButton
                            size="md"
                            variant={discountType === "percent" ? "primary" : "outline"}
                            disabled={!isEditable}
                            aria-label="Desconto em porcentagem"
                            title="Desconto em porcentagem"
                            onClick={() => { setDiscountType("percent"); autosaveField({ discount_type: "percent" }, "discount"); }}
                          >
                            <Percent size={14} />
                          </IconButton>
                          <IconButton
                            size="md"
                            variant={discountType === "fixed" ? "primary" : "outline"}
                            disabled={!isEditable}
                            aria-label="Desconto em valor fixo"
                            title="Desconto em valor fixo"
                            onClick={() => { setDiscountType("fixed"); autosaveField({ discount_type: "fixed" }, "discount"); }}
                          >
                            <DollarSign size={14} />
                          </IconButton>
                          <Input
                            wrapperClassName="flex-1"
                            type="number" min={0} disabled={!isEditable} value={discountValue || ""}
                            onChange={(e) => setDiscountValue(Number(e.target.value))}
                            onBlur={() => autosaveField({ discount_value: discountValue }, "discount")}
                            placeholder={discountType === "percent" ? "%" : "R$"}
                            aria-label="Valor do desconto"
                          />
                        </div>
                      </div>
                      <Input
                        label="Validade (dias)"
                        type="number" min={1} disabled={!isEditable} value={validityDays}
                        onChange={(e) => setValidityDays(Number(e.target.value))}
                        onBlur={() => autosaveField({ validity_days: validityDays }, "validity_days")}
                      />
                    </div>
                    <Select
                      label="Tipo do documento" value={documentType} disabled={!isEditable}
                      onChange={(e) => {
                        const next = normalizeQuoteDocumentType(e.target.value);
                        setDocumentType(next);
                        autosaveField({ document_type: next }, "document_type");
                      }}
                    >
                      {QUOTE_DOCUMENT_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
                    </Select>
                    {documentType === "lista_materiais" && (
                      <p className="-mt-1 text-[11px] leading-relaxed text-slate-500">
                        O PDF, o e-mail e o link do cliente saem com o título &quot;Lista de materiais&quot;. Para o cliente ver só os itens, sem preços, marque &quot;Sem valores&quot; ao gerar o PDF.
                      </p>
                    )}
                    <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/60 p-3">
                      <p className="text-[11px] font-semibold text-slate-600">Condições comerciais</p>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Input
                          label="Prazo de entrega" value={deliveryDeadline} disabled={!isEditable} maxLength={191}
                          onChange={(e) => setDeliveryDeadline(e.target.value)}
                          onBlur={() => autosaveField({ delivery_deadline: deliveryDeadline }, "delivery_deadline")}
                          placeholder="Ex.: 15 dias úteis após a aprovação"
                        />
                        <Input
                          label="Forma de pagamento" value={paymentTerms} disabled={!isEditable} maxLength={255} list="quote-payment-terms"
                          onChange={(e) => setPaymentTerms(e.target.value)}
                          onBlur={() => autosaveField({ payment_terms: paymentTerms }, "payment_terms")}
                          placeholder="Ex.: PIX, boleto em 3x, cartão"
                        />
                        <datalist id="quote-payment-terms">
                          {["PIX", "Dinheiro", "Cartão de crédito", "Cartão de débito", "Boleto à vista", "Boleto parcelado", "Crediário", "PIX ou cartão"].map((o) => <option key={o} value={o} />)}
                        </datalist>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Select
                          label="Entrada" value={downType} disabled={!isEditable}
                          onChange={(e) => {
                            const t = e.target.value as "" | "none" | "percent" | "fixed";
                            setDownType(t);
                            const v = t === "percent" || t === "fixed" ? Number(downValue.replace(",", ".")) || 0 : 0;
                            if (t !== "percent" && t !== "fixed") setDownValue("");
                            autosaveField({ down_payment_type: t || null, down_payment_value: v > 0 ? v : null }, "down_payment");
                          }}
                        >
                          <option value="">Não informada</option>
                          <option value="none">Sem entrada</option>
                          <option value="percent">Com entrada — percentual (%)</option>
                          <option value="fixed">Com entrada — valor (R$)</option>
                        </Select>
                        {(downType === "percent" || downType === "fixed") && (
                          <Input
                            label={downType === "percent" ? "Entrada (%)" : "Entrada (R$)"} type="number" min={0} step="0.01"
                            value={downValue} disabled={!isEditable} onChange={(e) => setDownValue(e.target.value)}
                            onBlur={() => autosaveField({ down_payment_type: downType, down_payment_value: Number(downValue.replace(",", ".")) || null }, "down_payment")}
                            placeholder={downType === "percent" ? "Ex.: 30" : "Ex.: 500,00"}
                          />
                        )}
                      </div>
                      {describeDownPayment(downType || null, Number(downValue.replace(",", ".")) || null, Number(quote.total_amount)) && (
                        <p className="text-[11px] font-medium text-slate-500">
                          {describeDownPayment(downType || null, Number(downValue.replace(",", ".")) || null, Number(quote.total_amount))}
                        </p>
                      )}
                    </div>
                    <Textarea
                      label="Observações / Condições de pagamento"
                      value={notes} disabled={!isEditable} onChange={(e) => setNotes(e.target.value)}
                      onBlur={() => autosaveField({ notes }, "notes")}
                      rows={3} placeholder="Ex: Pagamento à vista com desconto. Entrega em 5 dias úteis."
                    />
                  </div>
                </PanelCard>
              </div>
            )}

            {activeTab === "itens" && (
              <div className="space-y-3">
                {isEditable && (
                  <PanelCard title="Adicionar produtos" icon={Package}>
                    <div className="space-y-2 p-3">
                      <Input
                        iconLeft={<Search size={13} />}
                        value={productSearch}
                        onChange={(e) => setProductSearch(e.target.value)}
                        placeholder="Buscar produto..."
                        aria-label="Buscar produto"
                      />
                      {productSearch && (
                        <div className="max-h-72 overflow-y-auto rounded-lg border border-slate-200 bg-white">
                          {filteredProducts.length === 0 ? (
                            <p className="px-3 py-2 text-xs text-slate-500">Nenhum produto encontrado</p>
                          ) : (
                            filteredProducts.slice(0, 200).map((p) => (
                              <button key={p.id} type="button" onClick={() => addProduct(p)} className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-slate-50">
                                <div className="min-w-0">
                                  <span className="font-medium text-slate-800">{p.name}</span>
                                  <span className="ml-2 text-[11px] text-slate-500">Estoque: {p.stock_quantity}</span>
                                </div>
                                {Number(p.discount_price ?? p.price) > 0
                                  ? <span className="shrink-0 font-semibold text-blue-700">{fmt(Number(p.discount_price ?? p.price))}</span>
                                  : <span className="shrink-0 text-[11px] font-medium text-amber-700">Sob encomenda · custo {fmt(Number(p.cost_price ?? 0))}</span>}
                              </button>
                            ))
                          )}
                        </div>
                      )}

                      {/* Item avulso — algo fora do catálogo (ex.: mão de obra, peça sob encomenda) */}
                      {!showAvulso ? (
                        <Button variant="outline" size="sm" iconLeft={<PlusCircle size={14} />} onClick={() => setShowAvulso(true)}>
                          Item avulso
                        </Button>
                      ) : (
                        <div className="space-y-2 rounded-lg border border-blue-100 bg-blue-50/50 p-3">
                          <p className="text-[11px] font-semibold text-blue-800">Item avulso (fora do catálogo)</p>
                          <Input
                            label="Descrição" value={avulsoName} onChange={(e) => setAvulsoName(e.target.value)}
                            placeholder="Ex.: Instalação de box" maxLength={120} autoFocus
                          />
                          <div className="flex flex-wrap items-end gap-2">
                            <Input
                              label="Qtd." wrapperClassName="w-24" className="text-center" inputMode="decimal"
                              value={avulsoQty} onChange={(e) => setAvulsoQty(e.target.value)}
                            />
                            <Input
                              label="Preço unitário" wrapperClassName="w-36" className="text-right font-mono" addonLeft="R$"
                              inputMode="numeric" placeholder="0,00" value={avulsoPrice}
                              onChange={(e) => setAvulsoPrice(applyMoneyMask(e.target.value))}
                            />
                            <span className="pb-2 text-xs font-semibold tabular-nums text-slate-700">
                              {fmt(Math.round(avulsoQuantity * avulsoUnitPrice * 100) / 100)}
                            </span>
                            <div className="ml-auto flex gap-2">
                              <Button variant="outline" size="sm" onClick={() => { setShowAvulso(false); setAvulsoName(""); setAvulsoQty("1"); setAvulsoPrice(""); }}>Cancelar</Button>
                              <Button variant="primary" size="sm" disabled={!canAddAvulso} onClick={addAvulsoItem}>Adicionar</Button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </PanelCard>
                )}

                {formItems.length > 0 && (
                  <PanelCard title="Produtos" icon={Package}>
                    <div className="space-y-2 p-3">
                      {formItems.map((item, idx) => (
                        <div key={idx} className="flex flex-wrap items-end gap-2 rounded-lg bg-slate-50 px-3 py-2">
                          <div className="min-w-[120px] flex-1 self-center">
                            <p className="truncate text-xs font-medium text-slate-800">{item.name}</p>
                            {item.dimensions_label && <p className="font-mono text-[11px] text-blue-600">{item.dimensions_label}</p>}
                            {item.selected_options && <p className="mt-1 text-[11px] text-slate-500">{Object.entries(item.selected_options).filter(([key]) => !["Modelo da peça", "Largura (mm)", "Altura (mm)", "Folhas"].includes(key)).map(([key,value]) => `${key}: ${value}`).join(" · ")}</p>}
                            {(item.piece_spec ?? glassSpecFromOptions(item.selected_options)) && <div className="mt-2 w-40 rounded border border-blue-100 bg-white"><GlassDrawing spec={(item.piece_spec ?? glassSpecFromOptions(item.selected_options))!}/></div>}
                          </div>
                          <div className="shrink-0">
                            <span className="ds-label mb-1 block">Qtd.</span>
                            <div className="flex items-center gap-1">
                              <IconButton size="xs" variant="outline" disabled={!isEditable} aria-label="Diminuir quantidade" onClick={() => updateItemQty(idx, item.quantity - 1)}>−</IconButton>
                              <Input
                                wrapperClassName="w-16" className="text-center"
                                type="number" min={0} step="any" disabled={!isEditable} value={item.quantity}
                                aria-label="Quantidade"
                                onChange={(e) => updateItemQty(idx, Number(e.target.value))}
                              />
                              <IconButton size="xs" variant="outline" disabled={!isEditable} aria-label="Aumentar quantidade" onClick={() => updateItemQty(idx, item.quantity + 1)}>+</IconButton>
                            </div>
                          </div>
                          <Input
                            label="Preço unitário"
                            wrapperClassName="w-32 shrink-0" className="text-right font-mono"
                            addonLeft="R$"
                            inputMode="numeric" disabled={!isEditable} placeholder="0,00" value={centsToMasked(item.unit_price)}
                            onChange={(e) => updateItemPrice(idx, parseMaskedPrice(applyMoneyMask(e.target.value)))}
                          />
                          <span className="w-20 shrink-0 self-center text-right text-xs font-semibold tabular-nums text-slate-800">{fmt(item.total)}</span>
                          {isEditable && item.piece_spec && (
                            <IconButton size="xs" variant="ghost" aria-label="Editar peça" title="Editar medidas da peça" onClick={() => {
                              const prod = products.find((p) => p.id === item.product_id);
                              if (prod) openProductPiece(prod, idx, item.piece_spec);
                            }}><Pencil size={14} /></IconButton>
                          )}
                          {isEditable && (
                            <IconButton size="xs" variant="ghost" aria-label="Remover produto" onClick={() => removeItem(idx)}><X size={14} /></IconButton>
                          )}
                        </div>
                      ))}
                    </div>
                  </PanelCard>
                )}

                {isEditable && services.length > 0 && (
                  <PanelCard title="Adicionar serviços" icon={Wrench}>
                    <div className="space-y-2 p-3">
                      <Input
                        iconLeft={<Search size={13} />}
                        value={serviceSearch}
                        onChange={(e) => setServiceSearch(e.target.value)}
                        placeholder="Buscar serviço..."
                        aria-label="Buscar serviço"
                      />
                      {serviceSearch && (
                        <div className="max-h-36 overflow-y-auto rounded-lg border border-slate-200 bg-white">
                          {services.filter((s) => s.name.toLowerCase().includes(serviceSearch.toLowerCase())).length === 0 ? (
                            <p className="px-3 py-2 text-xs text-slate-500">Nenhum serviço encontrado</p>
                          ) : (
                            services.filter((s) => s.name.toLowerCase().includes(serviceSearch.toLowerCase())).slice(0, 8).map((s) => (
                              <button key={s.id} type="button" onClick={() => addService(s)} className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-slate-50">
                                <div className="min-w-0">
                                  <span className="font-medium text-slate-800">{s.name}</span>
                                  {s.description && <span className="ml-2 text-[11px] text-slate-500">{s.description}</span>}
                                </div>
                                <span className="shrink-0 font-semibold text-blue-700">
                                  {s.sale_unit && s.sale_unit !== "unidade"
                                    ? `${fmt(Number(s.price_per_measure ?? 0))}/${s.sale_unit === "m2" ? "m²" : "m"}`
                                    : fmt(Number(s.price))}
                                </span>
                              </button>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  </PanelCard>
                )}

                {(() => {
                  // Projeto: todas as peças do orçamento (serviços por m² e produtos de vidro vindos da vitrine).
                  const pieces: ProjectPiece[] = [
                    ...formServices.filter((s) => s.piece_spec).map((s) => ({ name: s.name, spec: s.piece_spec as PieceSpec, qty: s.quantity })),
                    ...formItems.map((i) => ({ name: i.name, spec: i.piece_spec ?? glassSpecFromOptions(i.selected_options), qty: i.quantity })).filter((p): p is ProjectPiece => !!p.spec),
                  ];
                  if (pieces.length === 0) return null;
                  return (
                    <PanelCard title="Projeto — peças e medidas" icon={PenTool}>
                      <GlassProjectTable
                        pieces={pieces}
                        onPrint={() => printCutSheet({ heading: `Orçamento #${String(quote.number).padStart(4, "0")}`, customer: quote.customer_name, pieces })}
                      />
                    </PanelCard>
                  );
                })()}

                {formServices.length > 0 && (
                  <PanelCard title="Serviços" icon={Wrench}>
                    <div className="space-y-2 p-3">
                      {formServices.map((svc, svcIdx) => {
                        const spec = svc.piece_spec ?? null;
                        const controls = (
                          <div className="flex flex-wrap items-end gap-3">
                            <div className="shrink-0">
                              <span className="ds-label mb-1 block">Qtd.</span>
                              <div className="flex items-center gap-1">
                                <IconButton size="xs" variant="outline" disabled={!isEditable} aria-label="Diminuir quantidade" onClick={() => updateServiceQty(svcIdx, svc.quantity - 1)}>−</IconButton>
                                <Input
                                  wrapperClassName="w-16" className="text-center"
                                  type="number" min={0} step="any" disabled={!isEditable} value={svc.quantity}
                                  aria-label="Quantidade"
                                  onChange={(e) => updateServiceQty(svcIdx, Number(e.target.value))}
                                />
                                <IconButton size="xs" variant="outline" disabled={!isEditable} aria-label="Aumentar quantidade" onClick={() => updateServiceQty(svcIdx, svc.quantity + 1)}>+</IconButton>
                              </div>
                            </div>
                            <Input
                              label="Preço unitário"
                              wrapperClassName="w-32 shrink-0" className="text-right font-mono"
                              addonLeft="R$"
                              inputMode="numeric" disabled={!isEditable} placeholder="0,00" value={centsToMasked(svc.price)}
                              onChange={(e) => updateServicePrice(svcIdx, parseMaskedPrice(applyMoneyMask(e.target.value)))}
                            />
                            <div className="ml-auto text-right">
                              <span className="ds-label mb-1 block">Total</span>
                              <span className="text-sm font-bold tabular-nums text-blue-700">{fmt(svc.price * svc.quantity)}</span>
                            </div>
                            <div className="flex items-center gap-1 self-end">
                              {isEditable && spec && (
                                <IconButton size="xs" variant="ghost" aria-label="Editar peça" title="Editar medidas da peça" onClick={() => openEditPiece(svcIdx)}><Pencil size={14} /></IconButton>
                              )}
                              {isEditable && (
                                <IconButton size="xs" variant="ghost" aria-label="Remover serviço" onClick={() => removeService(svcIdx)}><X size={14} /></IconButton>
                              )}
                            </div>
                          </div>
                        );

                        if (!spec) {
                          return (
                            <div key={`${svc.service_id}-${svcIdx}`} className="space-y-2 rounded-lg border border-blue-100 bg-blue-50 px-3 py-2">
                              <div className="min-w-0 truncate">
                                <span className="text-xs font-medium text-slate-800">{svc.name}</span>
                                {svc.dimensions_label && <span className="ml-1.5 font-mono text-[11px] text-blue-600">{svc.dimensions_label}</span>}
                              </div>
                              {controls}
                            </div>
                          );
                        }

                        const cut = pieceCut(spec);
                        const chip = "rounded-full px-2 py-0.5 text-[11px] font-medium";
                        return (
                          <div key={`${svc.service_id}-${svcIdx}`} className="overflow-hidden rounded-xl border border-blue-100 bg-white shadow-sm sm:flex">
                            <button type="button" onClick={() => setZoomPiece({ name: svc.name, spec })} title="Ampliar desenho"
                              className="group relative block w-full shrink-0 bg-slate-50 p-2 sm:w-56">
                              <GlassDrawing spec={spec} showCut />
                              <span className="absolute right-2 top-2 rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-semibold text-slate-600 opacity-0 shadow-sm transition-opacity group-hover:opacity-100">Ampliar</span>
                            </button>
                            <div className="min-w-0 flex-1 space-y-3 p-3">
                              <div>
                                <p className="text-sm font-semibold text-slate-900">{pieceLabel(spec.kind)} <span className="font-normal text-slate-500">· {svc.name}</span></p>
                                <div className="mt-1.5 flex flex-wrap gap-1.5">
                                  <span className={`${chip} bg-blue-50 text-blue-700`}>Vão {spec.width_mm} × {spec.height_mm} mm</span>
                                  {spec.gap_mm ? <span className={`${chip} bg-amber-50 text-amber-800`}>Corte {cut.cutW} × {cut.cutH} mm · sangria {spec.gap_mm} mm</span> : null}
                                  {cut.leaves > 1 && <span className={`${chip} bg-slate-100 text-slate-700`}>{cut.leaves} folhas ≈ {cut.leafW} mm</span>}
                                  {(spec.glass || spec.thickness_mm) && <span className={`${chip} bg-slate-100 text-slate-700`}>{[spec.glass, spec.thickness_mm ? `${spec.thickness_mm} mm` : ""].filter(Boolean).join(" ")}</span>}
                                  {spec.finish && <span className={`${chip} bg-slate-100 text-slate-700`}>Perfil {spec.finish.toLowerCase()}</span>}
                                  <span className={`${chip} bg-emerald-50 text-emerald-700`}>{cut.areaBilled.toFixed(2)} m² cobrados{spec.waste_pct ? ` (+${spec.waste_pct}% margem)` : ""}</span>
                                </div>
                                {spec.notes && <p className="mt-1.5 text-[11px] italic text-slate-500">{spec.notes}</p>}
                              </div>
                              {controls}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </PanelCard>
                )}

                {!isEditable && formItems.length === 0 && formServices.length === 0 && (
                  <ContentCard><EmptyState icon={Package} title="Nenhum item neste orçamento" /></ContentCard>
                )}
              </div>
            )}

            {activeTab === "arquivos" && (
              <PanelCard
                title="Arquivos"
                description="Referência, arte final e prova de aprovação"
                action={
                  <div className="flex flex-wrap gap-1.5">
                    <Button size="xs" variant="outline" iconLeft={<Package size={12} />} onClick={() => referenciaInputRef.current?.click()} disabled={fileUploading}>Referência</Button>
                    {tenant?.grafica_enabled && (
                      <>
                        <Button size="xs" variant="outline" iconLeft={<Palette size={12} />} onClick={() => arteInputRef.current?.click()} disabled={fileUploading}>Arte final</Button>
                        <Button size="xs" variant="outline" iconLeft={<CheckCircle2 size={12} />} onClick={() => provaInputRef.current?.click()} disabled={fileUploading}>Prova</Button>
                      </>
                    )}
                  </div>
                }
              >
                <div className="p-3">
                  <input ref={referenciaInputRef} type="file" accept="image/*,application/pdf" multiple className="hidden" aria-label="Anexar arquivo de referência"
                    onChange={(e) => { const files = e.target.files; if (files) Array.from(files).forEach((f) => handleQuoteFile(f, "referencia")); e.target.value = ""; }} />
                  <input ref={arteInputRef} type="file" accept="image/*,application/pdf" multiple className="hidden" aria-label="Anexar arte final"
                    onChange={(e) => { const files = e.target.files; if (files) Array.from(files).forEach((f) => handleQuoteFile(f, "arte")); e.target.value = ""; }} />
                  <input ref={provaInputRef} type="file" accept="image/*,application/pdf" multiple className="hidden" aria-label="Anexar prova de aprovação"
                    onChange={(e) => { const files = e.target.files; if (files) Array.from(files).forEach((f) => handleQuoteFile(f, "prova")); e.target.value = ""; }} />
                  {fileUploading && <p className="mb-2 text-[11px] text-slate-500">Enviando arquivo...</p>}
                  {(!quote.files || quote.files.length === 0) ? (
                    <p className="py-2 text-xs text-slate-500">Nenhum arquivo anexado.</p>
                  ) : (
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                      {quote.files.map((file) => {
                        const isPdf = file.url.toLowerCase().endsWith(".pdf");
                        const kindMeta: Record<string, { label: string; color: "default" | "purple" | "success" }> = {
                          referencia: { label: "Referência", color: "default" },
                          arte: { label: "Arte", color: "purple" },
                          prova: { label: "Prova", color: "success" },
                        };
                        const meta = kindMeta[file.kind] ?? kindMeta.referencia;
                        return (
                          <a key={file.id} href={file.url} target="_blank" rel="noreferrer"
                            className="group relative block aspect-square overflow-hidden rounded-lg border border-slate-200">
                            {isPdf ? (
                              <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-slate-50 text-slate-400">
                                <Download size={22} />
                                <span className="text-[11px] font-medium">PDF</span>
                              </div>
                            ) : (
                              <img src={file.url} alt={file.caption ?? ""} className="h-full w-full object-cover" />
                            )}
                            <span className="absolute left-1 top-1"><Badge color={meta.color} size="sm">{meta.label}</Badge></span>
                            <button type="button" aria-label="Remover arquivo" onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleRemoveQuoteFile(file.id); }}
                              className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/60 text-white opacity-0 transition-opacity group-hover:opacity-100">
                              <X size={10} />
                            </button>
                          </a>
                        );
                      })}
                    </div>
                  )}
                </div>
              </PanelCard>
            )}

            {activeTab === "historico" && (
              <PanelCard title="Histórico de alterações" description="Auditoria do orçamento" icon={History}>
                <div className="space-y-2 p-3">
                  {!quote.actions?.length ? (
                    <p className="py-4 text-center text-xs text-slate-500">Nenhuma alteração registrada.</p>
                  ) : quote.actions.map((action) => (
                    <div key={action.id} className="rounded-lg border border-slate-200 p-3">
                      <p className="text-xs font-medium text-slate-800">{quoteActionLabel(action)}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500">{action.actor ?? "Sistema"} · {new Date(action.created_at).toLocaleString("pt-BR")}</p>
                      {action.meta?.changes?.length ? (
                        <div className="mt-2 space-y-2 border-t border-slate-100 pt-2">
                          {action.meta.changes.map((change, index) => (
                            <div key={`${action.id}-${change.field}-${index}`} className="rounded-lg bg-slate-50 px-3 py-2 text-[11px]">
                              <p className="font-medium text-slate-600">{change.label}</p>
                              <p className="mt-1 break-words text-red-600"><span className="font-medium">Antes:</span> {change.before}</p>
                              <p className="mt-0.5 break-words text-emerald-700"><span className="font-medium">Depois:</span> {change.after}</p>
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              </PanelCard>
            )}
          </Tabs>
        </div>

        {/* Lateral: totais + ações */}
        <div className="space-y-3">
          <PanelCard title="Resumo" className="lg:sticky lg:top-5">
            <div className="space-y-1.5 p-3 text-xs">
              {itemsSubtotal > 0 && servicesSubtotal > 0 && (
                <>
                  <div className="flex justify-between text-slate-500"><span>Produtos</span><span className="tabular-nums">{fmt(itemsSubtotal)}</span></div>
                  <div className="flex justify-between text-blue-700"><span>Serviços</span><span className="tabular-nums">{fmt(servicesSubtotal)}</span></div>
                </>
              )}
              <div className="flex justify-between text-slate-500"><span>Subtotal</span><span className="tabular-nums text-slate-800">{fmt(subtotal)}</span></div>
              {discountAmt > 0 && (
                <div className="flex justify-between text-red-600"><span>Desconto</span><span className="tabular-nums">− {fmt(discountAmt)}</span></div>
              )}
              <div className="flex justify-between border-t border-slate-100 pt-1.5 text-[13px] font-semibold text-slate-900">
                <span>Total</span><span className="tabular-nums">{fmt(total)}</span>
              </div>
              {depositAmt > 0 && (
                <>
                  <div className="flex justify-between border-t border-slate-100 pt-1.5 text-cyan-700"><span>Entrada</span><span className="tabular-nums">{fmt(depositAmt)}</span></div>
                  <div className="flex justify-between text-amber-700"><span>Resta</span><span className="tabular-nums">{fmt(remaining)}</span></div>
                </>
              )}
            </div>
            <div className="space-y-2 border-t border-slate-100 p-3">
              <p className="text-center text-[11px] text-emerald-700">Alterações salvas automaticamente</p>
              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[12px] font-medium text-slate-700">
                <input
                  type="checkbox" checked={hideValues}
                  onChange={(e) => { setHideValues(e.target.checked); setHideValuesPref("quote", e.target.checked); }}
                />
                Não incluir valores no PDF
              </label>
              {quote && quoteHasGlassPieces(quote) && (
                <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[12px] font-medium text-slate-700">
                  <input
                    type="checkbox" checked={includeDrawing}
                    onChange={(e) => { setIncludeDrawing(e.target.checked); setIncludeDrawingPref(e.target.checked); }}
                  />
                  Incluir desenho das peças no PDF
                </label>
              )}
              <Button fullWidth variant="outline" size="sm" iconLeft={<Download size={14} />} onClick={handleDownloadPDF} disabled={!formItems.length && !formServices.length}>
                Baixar PDF
              </Button>
              <Button fullWidth variant="outline" size="sm" iconLeft={<History size={14} />} onClick={() => setActiveTab("historico")}>
                Histórico
              </Button>
              {!["converted", "cancelled", "expired"].includes(quote.status) && (formItems.length > 0 || formServices.length > 0 || !!quote.service_order) && (
                <Button fullWidth variant="primary" size="sm" loading={convertingOS} onClick={handleConvertToOS} iconLeft={<ClipboardList size={14} />}>
                  {quote.service_order ? `Abrir OS #${quote.service_order.number}` : "Gerar OS"}
                </Button>
              )}
              {(quote.customer_email || selectedCustomer?.email) ? (
                <>
                  <Button fullWidth size="sm" loading={sendingEmail} onClick={handleSendQuoteEmail} iconLeft={emailDelivery?.sent ? <Send size={14} /> : <Mail size={14} />}>
                    {emailDelivery?.sent ? "Reenviar por E-mail" : "Enviar por E-mail"}
                  </Button>
                  {emailDelivery?.sent && emailDelivery.sent_at && (
                    <p className="text-center text-[11px] text-emerald-700">Enviado para {emailDelivery.recipient} em {new Date(emailDelivery.sent_at).toLocaleString("pt-BR")}</p>
                  )}
                </>
              ) : (
                <p className="text-center text-[11px] text-amber-700">Cadastre o e-mail do cliente para enviar este orçamento.</p>
              )}
              {quote.status === "orcamento_enviado" && (
                <Button fullWidth variant="outline" size="sm" iconLeft={<Wallet size={14} />}
                  onClick={() => { setDepositAmount(centsToMasked(remaining)); setShowDepositModal(true); }}>
                  Registrar Entrada
                </Button>
              )}
              {/* Depois que o cliente aprova (aprovado / etapas de arte) continua podendo virar venda,
                  inclusive em crediário — o formulário de pagamento é o mesmo do PDV. */}
              {["orcamento_enviado", "aprovado", "aguardando_arte", "arte_finalizada"].includes(quote.status) && (
                <Button fullWidth variant="success" size="sm" iconLeft={<ArrowRight size={14} />}
                  onClick={() => { setConvertForm(newSalePaymentFormState(amountDue > 0 ? amountDue.toFixed(2) : "")); setShowConvertModal(true); }}>
                  Converter em Venda
                </Button>
              )}
              {quote.converted_order_id && <NfceOrderPanel orderId={quote.converted_order_id} autoEmit={autoEmitNfce} />}
              {quote.status === "aguardando_aprovacao" && (
                <Button fullWidth variant="outline" size="sm" loading={generatingLink} onClick={handleCopyApprovalLink} iconLeft={<Link2 size={14} />}>
                  {linkCopied ? "Link copiado!" : "Copiar Link de Aprovação"}
                </Button>
              )}
              {!isDraft && (
                <Button fullWidth variant="danger" size="sm" iconLeft={<Trash2 size={14} />} onClick={handleDiscard} disabled={deleting}>
                  Excluir Orçamento
                </Button>
              )}
            </div>
          </PanelCard>
        </div>
      </div>

      <Modal
        open={!!zoomPiece}
        onClose={() => setZoomPiece(null)}
        size="lg"
        title={zoomPiece ? pieceLabel(zoomPiece.spec.kind) : ""}
        subtitle={zoomPiece ? pieceSummary(zoomPiece.spec) : undefined}
      >
        {zoomPiece && <div className="rounded-xl bg-white p-2 ring-1 ring-slate-100"><GlassDrawing spec={zoomPiece.spec} showCut /></div>}
      </Modal>

      <ProductVariationModal
        product={variationProduct}
        onClose={() => setVariationProduct(null)}
        onConfirm={(options, label) => variationProduct && addProductWithOptions(variationProduct, options, label)}
        confirmLabel="Adicionar ao orçamento"
      />

      {/* ── Medida (m²/linear) — Produto ─────────────────────────────────────── */}
      <Modal
        open={!!measureProduct}
        onClose={() => setMeasureProduct(null)}
        size="sm"
        title={measureProduct?.name}
        subtitle={measureProduct ? `Venda por ${measureProduct.sale_unit === "m2" ? "m²" : "metro linear"}` : undefined}
        footer={
          <ModalFooter>
            <Button variant="outline" onClick={() => setMeasureProduct(null)}>Cancelar</Button>
            <Button onClick={addMeasuredProduct} disabled={!measurePreview || measurePreview.rawQuantity <= 0} iconLeft={<PlusCircle size={14} />}>Adicionar</Button>
          </ModalFooter>
        }
      >
        {measureProduct && (
          <div className="space-y-3">
            <MeasureUnitPicker saleUnit={(measureProduct.sale_unit ?? "linear") as "m2" | "linear" | "peso" | "volume"} productUnit={measureProduct.measure_unit} value={measureInputUnit} onChange={setMeasureInputUnit} />
            {measureProduct.sale_unit === "m2" ? (
              <div className="grid grid-cols-2 gap-3">
                <Input label={`Altura (${measureTypedAbbr})`} type="number" min="0" step="any" autoFocus value={measureHeight} onChange={(e) => setMeasureHeight(e.target.value)} placeholder="0,00" className="text-center font-mono" />
                <Input label={`Largura (${measureTypedAbbr})`} type="number" min="0" step="any" value={measureWidth} onChange={(e) => setMeasureWidth(e.target.value)} placeholder="0,00" className="text-center font-mono" />
              </div>
            ) : (
              <Input label={`${measureProduct.sale_unit === "linear" ? "Comprimento" : "Quantidade"} (${measureTypedAbbr})`} type="number" min="0" step="any" autoFocus value={measureHeight} onChange={(e) => setMeasureHeight(e.target.value)} placeholder="0,00" className="text-center font-mono" />
            )}
            {measurePreview && measurePreview.rawQuantity > 0 && (
              <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                <div className="flex justify-between text-slate-500">
                  <span>{measureProduct.sale_unit === "m2" ? "Área" : "Comprimento"}</span>
                  <span className="font-mono text-slate-800">{measurePreview.label}</span>
                </div>
                {measurePreview.minimumApplied && (
                  <p className="text-[11px] text-amber-700">
                    Cobrando o mínimo de {Number(measureProduct.min_billable_quantity).toFixed(2)}{measureProduct.sale_unit === "m2" ? "m²" : "m"}
                  </p>
                )}
                <div className="flex justify-between border-t border-slate-200 pt-1.5 text-[13px] font-semibold text-slate-900">
                  <span>Total</span><span className="font-mono">R$ {measurePreview.total.toFixed(2)}</span>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* ── Peça de vidraçaria — Produto por m² ──────────────────────────────── */}
      <Modal
        open={!!pieceProduct}
        onClose={closeProductPiece}
        size="full"
        title={editingItemPieceIdx !== null ? `Editar peça · ${pieceProduct?.name ?? ""}` : pieceProduct?.name}
        subtitle={pieceProduct ? "Produto por m² · peça de vidraçaria" : undefined}
        footer={
          <ModalFooter>
            <Button variant="outline" onClick={closeProductPiece}>Cancelar</Button>
            <Button
              onClick={addProductPiece}
              disabled={!productPiecePreview || productPiecePreview.rawQuantity <= 0 || pieceSpec.width_mm < 50 || pieceSpec.height_mm < 50 || pieceCutInfo.cutW < 50 || pieceCutInfo.cutH < 50}
              iconLeft={<PlusCircle size={14} />}
            >{editingItemPieceIdx !== null ? "Salvar peça" : "Adicionar"}</Button>
          </ModalFooter>
        }
      >
        {pieceProduct && (
          <GlassPieceFields
            draft={pieceDraft}
            onChange={setPieceDraft}
            showTechnical
            defaults={tenant?.policies?.glass_defaults}
            options={tenant?.policies?.glass_options}
            extrasCatalog={tenant?.policies?.glass_extras}
            summary={productPiecePreview && productPiecePreview.rawQuantity > 0 ? (
              <div className="rounded-xl border border-blue-200 bg-blue-50 p-4">
                <div className="flex items-baseline justify-between text-xs text-blue-800">
                  <span>Área cobrada</span>
                  <span className="font-mono font-semibold">{pieceBilledAreaM2(pieceSpec).toFixed(2)} m²</span>
                </div>
                {tablePrice != null ? (
                  <div className="flex items-baseline justify-between text-xs text-blue-800">
                    <span>Preço do m² (tabela · {pieceSpec.glass} {pieceSpec.thickness_mm} mm)</span>
                    <span className="font-mono font-semibold">R$ {tablePrice.toFixed(2)}</span>
                  </div>
                ) : (
                  <div className="flex items-baseline justify-between text-xs text-blue-800">
                    <span>Preço do m² (produto)</span>
                    <span className="font-mono font-semibold">R$ {Number(pieceProduct.price_per_measure ?? 0).toFixed(2)}</span>
                  </div>
                )}
                {productPiecePreview.minimumApplied && (
                  <p className="mt-1 text-[11px] font-medium text-amber-700">Cobrando o mínimo de {Number(pieceProduct.min_billable_quantity).toFixed(2)} m²</p>
                )}
                {pieceExtrasAmount > 0 && (
                  <>
                    <div className="mt-1 flex items-baseline justify-between text-xs text-blue-800"><span>Vidro</span><span className="font-mono font-semibold">R$ {productPiecePreview.total.toFixed(2)}</span></div>
                    <div className="flex items-baseline justify-between text-xs text-blue-800"><span>Adicionais</span><span className="font-mono font-semibold">R$ {pieceExtrasAmount.toFixed(2)}</span></div>
                  </>
                )}
                <div className="mt-2 flex items-end justify-between border-t border-blue-200 pt-2">
                  <span className="text-xs font-semibold text-blue-900">Valor da peça</span>
                  <span className="font-mono text-2xl font-bold text-blue-900">R$ {productPieceTotal.toFixed(2)}</span>
                </div>
              </div>
            ) : null}
          />
        )}
      </Modal>

      {/* ── Medida (m²/linear) — Serviço ─────────────────────────────────────── */}
      <Modal
        open={!!measureService}
        onClose={() => { setMeasureService(null); setEditingPieceIdx(null); }}
        size={pieceMode ? "full" : "sm"}
        title={editingPieceIdx !== null ? `Editar peça · ${measureService?.name ?? ""}` : measureService?.name}
        subtitle={measureService ? `Serviço por ${measureService.sale_unit === "m2" ? "m²" : "metro linear"}` : undefined}
        footer={
          <ModalFooter>
            <Button variant="outline" onClick={() => { setMeasureService(null); setEditingPieceIdx(null); }}>Cancelar</Button>
            <Button onClick={addMeasuredService} disabled={!measureServicePreview || measureServicePreview.rawQuantity <= 0 || (pieceMode && (pieceSpec.width_mm < 50 || pieceSpec.height_mm < 50 || pieceCutInfo.cutW < 50 || pieceCutInfo.cutH < 50))} iconLeft={<PlusCircle size={14} />}>{editingPieceIdx !== null ? "Salvar peça" : "Adicionar"}</Button>
          </ModalFooter>
        }
      >
        {measureService && (
          <div className="space-y-3">
            {measureService.sale_unit === "m2" && (
              <label className="flex items-center gap-2 rounded-lg border border-blue-100 bg-blue-50 px-3 py-2 text-xs font-medium text-blue-800">
                <input type="checkbox" checked={pieceMode} onChange={(e) => setPieceMode(e.target.checked)} />
                Peça sob medida (vidraçaria) — com desenho e especificação
              </label>
            )}
            {pieceMode ? (
              <GlassPieceFields
                draft={pieceDraft}
                onChange={setPieceDraft}
                showTechnical
                defaults={tenant?.policies?.glass_defaults}
                options={tenant?.policies?.glass_options}
                extrasCatalog={tenant?.policies?.glass_extras}
                summary={measureServicePreview && measureServicePreview.rawQuantity > 0 ? (
                  <div className="rounded-xl border border-blue-200 bg-blue-50 p-4">
                    <div className="flex items-baseline justify-between text-xs text-blue-800">
                      <span>Área cobrada</span>
                      <span className="font-mono font-semibold">{pieceBilledAreaM2(pieceSpec).toFixed(2)} m²</span>
                    </div>
                    {tablePrice != null ? (
                      <div className="flex items-baseline justify-between text-xs text-blue-800">
                        <span>Preço do m² (tabela · {pieceSpec.glass} {pieceSpec.thickness_mm} mm)</span>
                        <span className="font-mono font-semibold">R$ {tablePrice.toFixed(2)}</span>
                      </div>
                    ) : (glassPrices?.length ?? 0) > 0 ? (
                      <p className="mt-1 text-[11px] font-medium text-amber-700">Sem preço na tabela para {pieceSpec.glass} {pieceSpec.thickness_mm} mm — usando o valor do serviço.</p>
                    ) : null}
                    {measureServicePreview.minimumApplied && (
                      <p className="mt-1 text-[11px] font-medium text-amber-700">
                        Cobrando o mínimo de {Number(measureService.min_billable_quantity).toFixed(2)} m²
                      </p>
                    )}
                    {measureServicePreview.minChargeApplied && (
                      <p className="mt-1 text-[11px] font-medium text-amber-700">
                        Cobrando o valor mínimo de R$ {Number(measureService.min_charge).toFixed(2)}
                      </p>
                    )}
                    {pieceExtrasAmount > 0 && (
                      <>
                        <div className="mt-1 flex items-baseline justify-between text-xs text-blue-800"><span>Vidro</span><span className="font-mono font-semibold">R$ {measureServicePreview.total.toFixed(2)}</span></div>
                        <div className="flex items-baseline justify-between text-xs text-blue-800"><span>Adicionais</span><span className="font-mono font-semibold">R$ {pieceExtrasAmount.toFixed(2)}</span></div>
                      </>
                    )}
                    <div className="mt-2 flex items-end justify-between border-t border-blue-200 pt-2">
                      <span className="text-xs font-semibold text-blue-900">Valor da peça</span>
                      <span className="font-mono text-2xl font-bold text-blue-900">R$ {(measureServicePreview.total + pieceExtrasAmount).toFixed(2)}</span>
                    </div>
                  </div>
                ) : null}
              />
            ) : measureService.sale_unit === "m2" ? (
              <div className="grid grid-cols-2 gap-3">
                <Input label="Altura (m)" type="number" min="0" step="0.01" autoFocus value={measureServiceHeight} onChange={(e) => setMeasureServiceHeight(e.target.value)} placeholder="0,00" className="text-center font-mono" />
                <Input label="Largura (m)" type="number" min="0" step="0.01" value={measureServiceWidth} onChange={(e) => setMeasureServiceWidth(e.target.value)} placeholder="0,00" className="text-center font-mono" />
              </div>
            ) : (
              <Input label="Comprimento (m)" type="number" min="0" step="0.01" autoFocus value={measureServiceHeight} onChange={(e) => setMeasureServiceHeight(e.target.value)} placeholder="0,00" className="text-center font-mono" />
            )}
            {!pieceMode && measureServicePreview && measureServicePreview.rawQuantity > 0 && (
              <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                <div className="flex justify-between text-slate-500">
                  <span>{measureService.sale_unit === "m2" ? "Área" : "Comprimento"}</span>
                  <span className="font-mono text-slate-800">{pieceMode ? `${pieceBilledAreaM2(pieceSpec).toFixed(2)} m² cobrados` : measureServicePreview.label}</span>
                </div>
                {measureServicePreview.minimumApplied && (
                  <p className="text-[11px] text-amber-700">
                    Cobrando o mínimo de {Number(measureService.min_billable_quantity).toFixed(2)}{measureService.sale_unit === "m2" ? "m²" : "m"}
                  </p>
                )}
                <div className="flex justify-between border-t border-slate-200 pt-1.5 text-[13px] font-semibold text-slate-900">
                  <span>Total</span><span className="font-mono">R$ {measureServicePreview.total.toFixed(2)}</span>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* ── Registrar Entrada ─────────────────────────────────────────────────── */}
      <Modal
        open={showDepositModal}
        onClose={() => { if (!savingDeposit) setShowDepositModal(false); }}
        size="sm"
        title="Registrar Entrada"
        footer={
          <ModalFooter>
            <Button variant="outline" onClick={() => setShowDepositModal(false)}>Cancelar</Button>
            <Button onClick={handleRecordDeposit} loading={savingDeposit} disabled={!(parseMaskedPrice(depositAmount) > 0)} iconLeft={<Wallet size={14} />}>
              Confirmar Entrada
            </Button>
          </ModalFooter>
        }
      >
        <div className="space-y-4">
          <Input
            label="Valor da entrada"
            iconLeft={<Banknote size={14} />}
            inputMode="numeric" value={depositAmount} onChange={(e) => setDepositAmount(applyMoneyMask(e.target.value))} placeholder="0,00"
            className="font-mono"
          />
          <div>
            <span className="ds-label mb-1 block">Forma de pagamento</span>
            <div className="grid grid-cols-4 gap-1.5">
              {(["money", "debit", "credit", "pix"] as ConvertMethod[]).map((key) => (
                <button key={key} type="button" onClick={() => setDepositMethod(key)}
                  className={cn("flex h-9 flex-col items-center justify-center gap-0.5 rounded-lg border text-[11px] font-medium transition-all",
                    depositMethod === key ? (key === "credit" ? "border-emerald-500 bg-emerald-600 text-white" : "border-blue-500 bg-blue-600 text-white") : "border-slate-200 bg-white text-slate-500 hover:border-slate-400")}>
                  {key === "money" && <Banknote size={12} />}
                  {key === "debit" && <CreditCard size={12} />}
                  {key === "credit" && <CreditCard size={12} />}
                  {key === "pix" && <QrCode size={12} />}
                  {CONVERT_PM_LABEL[key]}
                </button>
              ))}
            </div>
          </div>
          {(depositMethod === "debit" || depositMethod === "credit") && (
            <div className="grid grid-cols-3 gap-1">
              {CONVERT_CARD_BRANDS.map(({ key, label, color }) => (
                <button key={key} type="button" onClick={() => setDepositBrand(key)}
                  className={cn("h-7 rounded-lg border text-[11px] font-medium transition-all", depositBrand === key ? "border-transparent text-white" : "border-slate-200 bg-white text-slate-500 hover:border-slate-400")}
                  style={depositBrand === key ? { backgroundColor: color } : {}}>
                  {label}
                </button>
              ))}
            </div>
          )}
          {depositMethod === "credit" && (
            <div className="grid grid-cols-4 gap-1">
              {[1, 2, 3, 4, 5, 6, 10, 12].map((n) => (
                <button key={n} type="button" onClick={() => setDepositInstallments(n)}
                  className={cn("h-8 rounded-lg border text-[11px] font-medium transition-all", depositInstallments === n ? "border-emerald-500 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-500 hover:border-slate-400")}>
                  {n === 1 ? "Vista" : `${n}×`}
                </button>
              ))}
            </div>
          )}
        </div>
      </Modal>

      {/* ── Novo Cliente ──────────────────────────────────────────────────────── */}
      <Modal
        open={showNewCustomer}
        onClose={() => setShowNewCustomer(false)}
        position="right"
        size="sm"
        title="Novo Cliente"
        subtitle="Cadastro CRM"
        footer={
          <ModalFooter>
            <Button variant="outline" onClick={() => setShowNewCustomer(false)}>Cancelar</Button>
            <Button
              loading={savingNC}
              disabled={!ncName.trim()}
              onClick={async () => {
                if (!ncName.trim()) return;
                setSavingNC(true);
                try {
                  const res = await fetch("/api/customers", {
                    method: "POST",
                    headers: authHeader(),
                    body: JSON.stringify({ name: ncName, phone: ncPhone.replace(/\D/g, "") || null, document: ncDoc.replace(/\D/g, "") || null, email: ncEmail || null }),
                  });
                  const newCust = await res.json();
                  const cRes = await fetch("/api/customers", { headers: authHeaderNoJson() });
                  const cData = await cRes.json();
                  setCustomers(Array.isArray(cData) ? cData : []);
                  handleCustomerChange(newCust);
                  setShowNewCustomer(false);
                } finally {
                  setSavingNC(false);
                }
              }}
            >
              Criar Cliente
            </Button>
          </ModalFooter>
        }
      >
        <div className="space-y-3">
          <Input label="Nome *" value={ncName} onChange={(e) => setNcName(e.target.value)} placeholder="Nome completo" />
          <div className="grid grid-cols-2 gap-2">
            <Input label="Telefone" value={ncPhone} onChange={(e) => setNcPhone(maskPhone(e.target.value))} inputMode="numeric" placeholder="(11) 99999-9999" />
            <Input label="CPF/CNPJ" value={ncDoc} onChange={(e) => setNcDoc(maskDoc(e.target.value))} inputMode="numeric" placeholder="000.000.000-00" />
          </div>
          <Input label="E-mail" type="email" value={ncEmail} onChange={(e) => setNcEmail(e.target.value)} placeholder="email@exemplo.com" />
        </div>
      </Modal>

      {/* ── Converter em Venda ────────────────────────────────────────────────── */}
      <Modal
        open={showConvertModal}
        onClose={() => { if (!converting) setShowConvertModal(false); }}
        size="md"
        title="Converter em Venda"
        subtitle={`Orç. #${String(quote.number).padStart(4, "0")} · ${quote.customer_name}`}
        footer={
          <ModalFooter>
            <Button variant="outline" onClick={() => setShowConvertModal(false)}>Cancelar</Button>
            <Button variant="success" onClick={handleConvert} loading={converting} disabled={convertCalc.paidAmount <= 0 || convertHasCrediarioWithoutCustomer} iconLeft={<CheckCircle2 size={14} />}>
              Confirmar Venda
            </Button>
          </ModalFooter>
        }
      >
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <span className="text-[11px] text-slate-500">Total do orçamento</span>
            <span className="font-mono text-base font-semibold text-slate-900">{fmt(quoteTotal)}</span>
          </div>

          <SalePaymentForm
            state={convertForm}
            onChange={setConvertForm}
            settings={convertSettings}
            baseAmount={amountDue}
            baseLabel={depositAlready > 0 ? "Saldo do orçamento" : "Total do orçamento"}
            sellers={sellers}
            hasCustomer={!!quote.customer_id}
            summaryExtra={depositAlready > 0 ? (
              <div className="flex justify-between text-cyan-700">
                <span>Entrada já paga (total {fmt(quoteTotal)})</span><span className="font-mono">{fmt(depositAlready)}</span>
              </div>
            ) : undefined}
          />
          <label className="flex items-start gap-2 rounded-lg border border-blue-100 bg-blue-50/60 px-3 py-2 text-xs text-slate-700">
            <input type="checkbox" className="mt-0.5" checked={emitNfceAfter} onChange={(e) => setEmitNfceAfter(e.target.checked)} />
            <span><b>Emitir NFC-e dos produtos</b> assim que confirmar. Serviços saem pela NFS-e.</span>
          </label>
        </div>
      </Modal>

      <ConfirmDialog
        open={showDiscardConfirm}
        onClose={() => setShowDiscardConfirm(false)}
        onConfirm={handleDiscard}
        title="Descartar este rascunho?"
        description="O orçamento e a eventual OS vinculada serão excluídos. Esta ação não pode ser desfeita."
        confirmLabel="Descartar"
        variant="danger"
        loading={deleting}
      />
    </div>
  );
}
