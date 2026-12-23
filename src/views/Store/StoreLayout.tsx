import React, {
  useState,
  useEffect,
  createContext,
  useContext,
  useMemo,
  useRef,
} from "react";
import {
  Routes,
  Route,
  Navigate,
  Link,
  useParams,
  useNavigate,
  useLocation,
} from "react-router-dom";
import {
  ShoppingCart,
  ShoppingBasket,
  Menu,
  X,
  Search,
  Home,
  Grid3X3,
  Info,
  Phone,
  ChevronRight,
  Trash2,
  CheckCircle2,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { cn } from "../../lib/utils";
import { Tenant, Product, Category } from "../../types";
import WhatsAppWidget from "../../components/store/WhatsAppWidget";
import StoreBenefits from "../../components/store/StoreBenefits";
import SearchBar from "../../components/layout/SearchBar";
import { buildStorePath, parseProductIdFromRoute, resolveStoreSlug } from "./store-routing";
import { trackStoreEvent } from "../../lib/storeTracking";
import { getVariationImages } from "../../utils/variationImages";
import { availableUnits, storeTracksStock } from "../../utils/storeStock";
import { isPriceHidden } from "../../lib/storePrice";
import { isSegment, segmentThemes } from "./themes/segments/registry";
import { SegmentHeader, SegmentFooter } from "./themes/segments/Chrome";
import "./themes/segments/styles.css";
import "./themes/refined-carts.css";
import { ownPages, ownChrome } from "./themes/own";
import { restoreStoreCart, serializeStoreCart, storeCartKey } from "../../lib/store-cart";

// ── Store pages (lazy-loaded per theme)
import { lazy, Suspense } from "react";
import { useStoreFx } from "../../components/store/fx";
const AdegaCart = lazy(() => import("./themes/adega/Cart"));
const BrisaCart = lazy(() => import("./themes/adega-clara/Cart"));
const EloCart = lazy(() => import("./themes/elo/Cart"));
const OpticalCart = lazy(() => import("./themes/optical/Cart"));
const GadgetCart = lazy(() => import("./themes/gadget/Cart"));
const MvsCart = lazy(() => import("./themes/nexus-tech/MvsCart"));
const StoreQuoteRequest = lazy(() => import("./pages/StoreQuoteRequest"));
const VitraQuoteBuilder = lazy(() => import("./themes/vidracaria/QuoteBuilder"));
const StrideCheckout = lazy(() => import("./themes/stride/StoreCheckout"));
const StrideHelp = lazy(() => import("./themes/stride/StoreHelp"));

function themePages(templateId: string | undefined) {
  const base = legacyThemePages(templateId);
  const own = ownPages(templateId || "minimal");
  return { ...base, ...own };
}

function legacyThemePages(templateId: string | undefined) {
  const t = templateId || "minimal";
  if (isSegment(t)) return {
    Front: lazy(() => import('./themes/segments/Pages').then(m => ({ default: m.Front }))),
    Catalog: lazy(() => import('./themes/segments/Pages').then(m => ({ default: m.Catalog }))),
    Product: lazy(() => import('./themes/segments/Pages').then(m => ({ default: m.Product }))),
    About: lazy(() => import('./themes/segments/Pages').then(m => ({ default: m.About }))),
  };
  if (t === "minimal")
    return {
      Front: lazy(() => import("./themes/minimal/StoreFront")),
      Catalog: lazy(() => import("./themes/minimal/StoreCatalog")),
      Product: lazy(() => import("./themes/minimal/StoreProduct")),
      About: lazy(() => import("./themes/minimal/StoreAbout")),
    };
  if (t === "electronics")
    return {
      Front: lazy(() => import("./themes/electronics/StoreFront")),
      Catalog: lazy(() => import("./themes/electronics/StoreCatalog")),
      Product: lazy(() => import("./themes/electronics/StoreProduct")),
      About: lazy(() => import("./themes/electronics/StoreAbout")),
    };
  if (t === "atelier")
    return {
      Front: lazy(() => import("./themes/atelier/StoreFront")),
      Catalog: lazy(() => import("./themes/atelier/StoreCatalog")),
      Product: lazy(() => import("./themes/atelier/StoreProduct")),
      About: lazy(() => import("./themes/atelier/StoreAbout")),
    };
  if (t === "urban")
    return {
      Front: lazy(() => import("./themes/urban/StoreFront")),
      Catalog: lazy(() => import("./themes/urban/StoreCatalog")),
      Product: lazy(() => import("./themes/urban/StoreProduct")),
      About: lazy(() => import("./themes/urban/StoreAbout")),
    };
  if (t === "fragrance")
    return {
      Front: lazy(() => import("./themes/fragrance/StoreFront")),
      Catalog: lazy(() => import("./themes/fragrance/StoreCatalog")),
      Product: lazy(() => import("./themes/fragrance/StoreProduct")),
      About: lazy(() => import("./themes/fragrance/StoreAbout")),
    };
  if (t === "beauty")
    return {
      Front: lazy(() => import("./themes/beauty/StoreFront")),
      Catalog: lazy(() => import("./themes/beauty/StoreCatalog")),
      Product: lazy(() => import("./themes/beauty/StoreProduct")),
      About: lazy(() => import("./themes/beauty/StoreAbout")),
    };
  if (t === "street")
    return {
      Front: lazy(() => import("./themes/street/StoreFront")),
      Catalog: lazy(() => import("./themes/street/StoreCatalog")),
      Product: lazy(() => import("./themes/street/StoreProduct")),
      About: lazy(() => import("./themes/street/StoreAbout")),
    };
  if (t === "streetwear")
    return {
      Front: lazy(() => import("./themes/streetwear/StoreFront")),
      Catalog: lazy(() => import("./themes/streetwear/StoreCatalog")),
      Product: lazy(() => import("./themes/streetwear/StoreProduct")),
      About: lazy(() => import("./themes/streetwear/StoreAbout")),
    };
  if (t === "aura")
    return {
      Front: lazy(() => import("./themes/aura/StoreFront")),
      Catalog: lazy(() => import("./themes/aura/StoreCatalog")),
      Product: lazy(() => import("./themes/aura/StoreProduct")),
      About: lazy(() => import("./themes/aura/StoreAbout")),
    };
  if (t === "vidracaria")
    return {
      Front: lazy(() => import("./themes/vidracaria/StoreFront")),
      Catalog: lazy(() => import("./themes/vidracaria/StoreCatalog")),
      Product: lazy(() => import("./themes/vidracaria/StoreProduct")),
      About: lazy(() => import("./themes/vidracaria/StoreAbout")),
    };

  if (t === "sport")
    return { Front: lazy(() => import("./themes/sport/StoreFront")), Catalog: lazy(() => import("./themes/sport/StoreCatalog")), Product: lazy(() => import("./themes/sport/StoreProduct")), About: lazy(() => import("./themes/sport/StoreAbout")) };
  if (t === "fitness")
    return { Front: lazy(() => import("./themes/fitness/StoreFront")), Catalog: lazy(() => import("./themes/fitness/StoreCatalog")), Product: lazy(() => import("./themes/fitness/StoreProduct")), About: lazy(() => import("./themes/fitness/StoreAbout")) };
  if (t === "pet")
    return { Front: lazy(() => import("./themes/pet/StoreFront")), Catalog: lazy(() => import("./themes/pet/StoreCatalog")), Product: lazy(() => import("./themes/pet/StoreProduct")), About: lazy(() => import("./themes/pet/StoreAbout")) };
  if (t === "home")
    return { Front: lazy(() => import("./themes/home/StoreFront")), Catalog: lazy(() => import("./themes/home/StoreCatalog")), Product: lazy(() => import("./themes/home/StoreProduct")), About: lazy(() => import("./themes/home/StoreAbout")) };
  if (t === "paper")
    return { Front: lazy(() => import("./themes/paper/StoreFront")), Catalog: lazy(() => import("./themes/paper/StoreCatalog")), Product: lazy(() => import("./themes/paper/StoreProduct")), About: lazy(() => import("./themes/paper/StoreAbout")) };
  if (t === "variety")
    return {
      Front: lazy(() => import("./themes/variety/StoreFront")),
      Catalog: lazy(() => import("./themes/variety/StoreCatalog")),
      Product: lazy(() => import("./themes/variety/StoreProduct")),
      About: lazy(() => import("./themes/variety/StoreAbout")),
    };
  if (t === "toys")
    return {
      Front: lazy(() => import("./themes/toys/StoreFront")),
      Catalog: lazy(() => import("./themes/toys/StoreCatalog")),
      Product: lazy(() => import("./themes/toys/StoreProduct")),
      About: lazy(() => import("./themes/toys/StoreAbout")),
    };
  if (t === "marketplace")
    return {
      Front: lazy(() => import("./themes/marketplace/StoreFront")),
      Catalog: lazy(() => import("./themes/marketplace/StoreCatalog")),
      Product: lazy(() => import("./themes/marketplace/StoreProduct")),
      About: lazy(() => import("./themes/marketplace/StoreAbout")),
    };
  if (t === "doceria")
    return {
      Front: lazy(() => import("./themes/doceria/StoreFront")),
      Catalog: lazy(() => import("./themes/doceria/StoreCatalog")),
      Product: lazy(() => import("./themes/doceria/StoreProduct")),
      About: lazy(() => import("./themes/doceria/StoreAbout")),
    };
  if (t === "nexus_tech")
    return {
      Front: lazy(() => import("./themes/nexus-tech/StoreFront")),
      Catalog: lazy(() => import("./themes/nexus-tech/StoreCatalog")),
      Product: lazy(() => import("./themes/nexus-tech/StoreProduct")),
      About: lazy(() => import("./themes/nexus-tech/StoreAbout")),
    };
  if (t === "tech")
    return {
      Front: lazy(() => import("./themes/tech/StoreFront")),
      Catalog: lazy(() => import("./themes/tech/StoreCatalog")),
      Product: lazy(() => import("./themes/tech/StoreProduct")),
      About: lazy(() => import("./themes/tech/StoreAbout")),
    };
  if (t === "electric")
    return {
      Front: lazy(() => import("./themes/electric/StoreFront")),
      Catalog: lazy(() => import("./themes/electric/StoreCatalog")),
      Product: lazy(() => import("./themes/electric/StoreProduct")),
      About: lazy(() => import("./themes/electric/StoreAbout")),
    };
  return {
    Front: lazy(() => import("./themes/default/StoreFront")),
    Catalog: lazy(() => import("./themes/default/StoreCatalog")),
    Product: lazy(() => import("./themes/default/StoreProduct")),
    About: lazy(() => import("./themes/default/StoreAbout")),
  };
}

const PageLoader = () => (
  <div className="flex items-center justify-center py-24">
    <div className="w-7 h-7 border-2 border-current border-t-transparent rounded-full animate-spin opacity-30" />
  </div>
);

// ── Store Context ──────────────────────────────────────────────────────────

interface CartItem extends Product {
  quantity: number;
  cartItemId: string;
  selectedOptions?: Record<string, string>;
  variationLabel?: string;
}

interface StoreContextValue {
  tenant: Tenant;
  categories: Category[];
  products: Product[];
  templateId: string;
  cart: CartItem[];
  addToCart: (product: Product, options?: Record<string, string>) => void;
  updateQuantity: (cartItemId: string, delta: number) => void;
  removeFromCart: (cartItemId: string) => void;
  style: StoreStyle;
  openCart: () => void;
  closeCart: () => void;
  clearCart: () => void;
  isElectronics: boolean;
  wishlist: number[];
  toggleWishlist: (id: number) => void;
}

export interface StoreStyle {
  accent: string;
  bg: string;
  card: string;
  text: string;
  radius: string;
  font: string;
}

export const StoreContext = createContext<StoreContextValue | null>(null);
export const useStore = () => {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore must be inside StoreLayout");
  return ctx;
};

// ── Style presets ──────────────────────────────────────────────────────────

const templates: Record<string, StoreStyle> = {
  minimal: {
    bg: "bg-[#f8fafc]",
    card: "bg-white border-slate-100",
    accent: "#2563eb",
    text: "text-slate-900",
    font: "font-sans",
    radius: "rounded-2xl",
  },
  cyber: {
    bg: "bg-black",
    card: "bg-slate-900 border-slate-800",
    accent: "#00ff7f",
    text: "text-white",
    font: "font-mono",
    radius: "rounded-none",
  },
  organic: {
    bg: "bg-[#fefaf6]",
    card: "bg-white border-orange-100",
    accent: "#d97706",
    text: "text-stone-800",
    font: "font-sans",
    radius: "rounded-[2rem]",
  },
  luxury: {
    bg: "bg-[#0a0a0a]",
    card: "bg-[#111] border-yellow-500/10",
    accent: "#c5a059",
    text: "text-stone-200",
    font: "font-serif",
    radius: "rounded-lg",
  },
  tech: {
    bg: "bg-[#f7f8f8]",
    card: "bg-white border-slate-200",
    accent: "#27343a",
    text: "text-[#27343a]",
    font: "font-sans",
    radius: "rounded-none",
  },
  gadget: {
    bg: "bg-white",
    card: "bg-white border-[#e6e9ee]",
    accent: "#2f6bff",
    text: "text-[#0b0d12]",
    font: "font-sans",
    radius: "rounded-2xl",
  },
  nexus_tech: {
    bg: "bg-[#f3f6f8]",
    card: "bg-white border-[#dfe6ec]",
    accent: "#087a6f",
    text: "text-[#0d1b2a]",
    font: "font-tech",
    radius: "rounded-xl",
  },
  atelier: {
    bg: "fashion-shell bg-[#fffaf5]",
    card: "bg-white/90 border-[#eadbd0]",
    accent: "#a26157",
    text: "text-[#2d221f]",
    font: "font-editorial",
    radius: "rounded-[2rem]",
  },
  urban: {
    bg: "bg-[#faf9f6]",
    card: "bg-white border-slate-200",
    accent: "#262622",
    text: "text-[#262622]",
    font: "font-urban",
    radius: "rounded-sm",
  },
  fragrance: {
    bg: "bg-[#f8f5ef]",
    card: "bg-white border-[#deddd5]",
    accent: "#3b3028",
    text: "text-[#3b3028]",
    font: "font-sans",
    radius: "rounded-none",
  },
  beauty: {
    bg: "bg-[#f8f8f3]",
    card: "bg-white border-[#deddd5]",
    accent: "#354339",
    text: "text-[#354339]",
    font: "font-sans",
    radius: "rounded-none",
  },
  street: {
    bg: "bg-[#f7f7f5]",
    card: "bg-white border-[#deddd5]",
    accent: "#1d1f1c",
    text: "text-[#1d1f1c]",
    font: "font-sans",
    radius: "rounded-none",
  },
  streetwear: {
    bg: "bg-[#f5f2ec]",
    card: "bg-white border-[#deddd5]",
    accent: "#282723",
    text: "text-[#282723]",
    font: "font-sans",
    radius: "rounded-none",
  },
  aura: {
    bg: "bg-[#faf8f4]",
    card: "bg-white border-[#E5DBD0]",
    accent: "#403b35",
    text: "text-[#403b35]",
    font: "font-sans",
    radius: "rounded-2xl",
  },
  vidracaria: {
    bg: "bg-[#f5f7f6]",
    card: "bg-white border-[#e4e9e7]",
    accent: "#ad7d51",
    text: "text-[#17313b]",
    font: "font-sans",
    radius: "rounded-md",
  },

  sport: { bg: "bg-white", card: "bg-white border-slate-200", accent: "#ff3b30", text: "text-[#111111]", font: "font-sans", radius: "rounded-none" },
  fitness: { bg: "bg-[#f6f7f3]", card: "bg-white border-[#d8e0cf]", accent: "#b6ff25", text: "text-[#121612]", font: "font-sans", radius: "rounded-none" },
  pet: { bg: "bg-[#fffaf2]", card: "bg-white border-[#ffd8c8]", accent: "#ff6b6b", text: "text-[#283044]", font: "font-sans", radius: "rounded-[1.5rem]" },
  home: { bg: "bg-[#f5f2ec]", card: "bg-[#fffdf9] border-[#d9d4ca]", accent: "#b68b5e", text: "text-[#28362c]", font: "font-serif", radius: "rounded-none" },
  paper: { bg: "bg-[#faf8ff]", card: "bg-white border-[#ded8ff]", accent: "#6d5dfc", text: "text-[#352b66]", font: "font-sans", radius: "rounded-2xl" },
  variety: {
    bg: "bg-[#f7f7f3]",
    card: "bg-white border-[#dbe5f6]",
    accent: "#2f3b36",
    text: "text-[#2f3b36]",
    font: "font-sans",
    radius: "rounded-xl",
  },
  toys: {
    bg: "bg-[#faf7f0]",
    card: "bg-white border-[#ded4fb]",
    accent: "#4d5143",
    text: "text-[#4d5143]",
    font: "font-sans",
    radius: "rounded-2xl",
  },
  marketplace: {
    bg: "bg-[#f3f3f3]",
    card: "bg-white border-slate-200",
    accent: "#2563eb",
    text: "text-slate-900",
    font: "font-sans",
    radius: "rounded-md",
  },
  doceria: {
    bg: "candy-shell bg-[#f7f6ed]",
    card: "bg-white border-[#e5d9c1]",
    accent: "#bd3437",
    text: "text-[#4d371d]",
    font: "font-doceria",
    radius: "rounded-2xl",
  },
  electronics: {
    bg: "bg-[#080c14]",
    card: "bg-[#0e1525]/90 border-[#1e2d4a]",
    accent: "#3b82f6",
    text: "text-white",
    font: "font-sans",
    radius: "rounded-2xl",
  },
  electric: {
    bg: "bg-[#f5f6f5]",
    card: "bg-white border-slate-200",
    accent: "#252d31",
    text: "text-[#252d31]",
    font: "font-sans",
    radius: "rounded-xl",
  },
};

const formatStorePhone = (value: string) => {
  const digits = value.replace(/\D/g, "").slice(0, 11);
  return digits.replace(/(\d{2})(\d)/, "($1) $2").replace(/(\d{5})(\d{1,4})$/, "$1-$2");
};
const formatStoreDocument = (value: string) => {
  const digits = value.replace(/\D/g, "").slice(0, 14);
  return digits.length <= 11
    ? digits.replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, "$1-$2")
    : digits.replace(/(\d{2})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1/$2").replace(/(\d{4})(\d{1,2})$/, "$1-$2");
};
const formatStoreCep = (value: string) => value.replace(/\D/g, "").slice(0, 8).replace(/(\d{5})(\d)/, "$1-$2");

// ── Main Layout ────────────────────────────────────────────────────────────

function StoreLayoutInner() {
  const { slug: routeSlug } = useParams();
  const location = useLocation();
  const [storeData, setStoreData] = useState<{
    tenant: Tenant;
    categories: Category[];
    products: Product[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState<string | null>(null);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [wishlist, setWishlist] = useState<number[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("store_wishlist") || "[]");
    } catch {
      return [];
    }
  });
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [megaMenuOpen, setMegaMenuOpen] = useState(false);
  const [reservationState, setReservationState] = useState<{
    loading: boolean;
    message: string | null;
  }>({ loading: false, message: null });
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  // Reserva: o cliente informa nome e telefone para a loja saber quem reservou (lembrados para a próxima vez).
  const [reserveContact, setReserveContact] = useState<{ name: string; phone: string }>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("store_reserve_contact") || "{}");
      return { name: String(saved.name || ""), phone: String(saved.phone || "") };
    } catch { return { name: "", phone: "" }; }
  });
  const [reserveError, setReserveError] = useState<string | null>(null);
  // Confirmação da reserva: aviso fixo da própria loja (o carrinho de alguns temas some quando fica vazio).
  const [reservationDone, setReservationDone] = useState<string | null>(null);
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [checkoutMessage, setCheckoutMessage] = useState<string | null>(null);
  const [checkoutOptions, setCheckoutOptions] = useState<{
    payment_methods: Record<string, boolean>;
    delivery: { pickup_available: boolean; delivery_available: boolean; delivery_fee: number | null; delivery_zone: string | null };
  } | null>(null);
  const [checkoutForm, setCheckoutForm] = useState({ name: "", phone: "", email: "", document: "", cep: "", address: "", deliveryType: "pickup" as "pickup" | "delivery", paymentMethod: "pix" });
  const [customerRecognition, setCustomerRecognition] = useState<{
    status: "idle" | "loading" | "recognized" | "not_found" | "error";
    firstName?: string;
    rewards: Array<{ id: number; name: string; points_cost: number; discount_type: "fixed" | "percent"; discount_value: number }>;
  }>({ status: "idle", rewards: [] });
  const [selectedLoyaltyRewardId, setSelectedLoyaltyRewardId] = useState<number | null>(null);
  const megaMenuCloseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const navigate = useNavigate();
  const storeSlug = resolveStoreSlug(routeSlug);
  const storePath = (suffix = "") => buildStorePath(storeSlug, suffix);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  // O carrinho é uma camada modal. Sem este bloqueio, a roda do mouse/trackpad
  // atravessa o overlay e move a vitrine que está por trás dele.
  useEffect(() => {
    if (!isCartOpen) return;
    const bodyOverflow = document.body.style.overflow;
    const htmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = bodyOverflow;
      document.documentElement.style.overflow = htmlOverflow;
    };
  }, [isCartOpen]);

  useEffect(() => setMegaMenuOpen(false), [location.pathname]);

  const openMegaMenu = () => {
    if (megaMenuCloseTimer.current) clearTimeout(megaMenuCloseTimer.current);
    setMegaMenuOpen(true);
  };
  const scheduleCloseMegaMenu = () => {
    if (megaMenuCloseTimer.current) clearTimeout(megaMenuCloseTimer.current);
    megaMenuCloseTimer.current = setTimeout(() => setMegaMenuOpen(false), 180);
  };
  useEffect(
    () => () => {
      if (megaMenuCloseTimer.current) clearTimeout(megaMenuCloseTimer.current);
    },
    [],
  );

  const pagesRef = useRef<ReturnType<typeof themePages> | null>(null);
  const lastTemplateRef = useRef<string | undefined>(undefined);
  const requestedPreviewTemplate = new URLSearchParams(location.search).get(
    "previewTheme",
  );
  const templateId =
    requestedPreviewTemplate && (templates[requestedPreviewTemplate] || isSegment(requestedPreviewTemplate))
      ? requestedPreviewTemplate
      : storeData?.tenant.template_id;
  if (templateId !== lastTemplateRef.current || pagesRef.current === null) {
    pagesRef.current = themePages(templateId);
    lastTemplateRef.current = templateId;
  }
  const {
    Front: StoreFront,
    Catalog: StoreCatalog,
    Product: StoreProduct,
    About: StoreAbout,
  } = pagesRef.current;

  const chrome = useMemo(() => ownChrome(templateId || "minimal"), [templateId]);

  useEffect(() => {
    const endpoint = storeSlug
      ? `/api/public/store/${storeSlug}`
      : "/api/public/store";

    fetch(endpoint).then(async (r) => {
      const data = await r.json();
      if (r.status === 403) {
        setAccessDenied(data.error || "Loja indisponível.");
      } else if (data && !data.error) {
        setStoreData({
          tenant: data.tenant,
          categories: Array.isArray(data.categories) ? data.categories : [],
          products: Array.isArray(data.products) ? data.products : [],
        });
      }
      setLoading(false);
    });
  }, [storeSlug]);

  // Visitas e cliques da vitrine (painel "Visitas" em Minha Loja). Anonimo e silencioso.
  const trackedTenantId = storeData?.tenant.id;
  useEffect(() => {
    if (!trackedTenantId) return;
    trackStoreEvent(trackedTenantId, "view", { path: location.pathname });
    const productSegment = location.pathname.match(/\/produto\/([^/]+)/)?.[1];
    const productId = parseProductIdFromRoute(productSegment);
    if (productId) trackStoreEvent(trackedTenantId, "product_view", { productId, path: location.pathname });
  }, [trackedTenantId, location.pathname]);
  useEffect(() => {
    if (!trackedTenantId) return;
    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.("a[href]");
      const href = link?.getAttribute("href") || "";
      if (/^https?:\/\/(wa\.me|api\.whatsapp\.com|web\.whatsapp\.com)\//i.test(href)) {
        trackStoreEvent(trackedTenantId, "whatsapp_click");
      }
    };
    document.addEventListener("click", onClick, true);
    // O botao flutuante, o fechamento do carrinho e alguns temas abrem o WhatsApp por window.open (nao por link).
    const originalOpen = window.open;
    window.open = function (this: Window, url?: string | URL, ...rest: any[]) {
      if (/^https?:\/\/(wa\.me|api\.whatsapp\.com|web\.whatsapp\.com)\//i.test(String(url ?? ""))) {
        trackStoreEvent(trackedTenantId, "whatsapp_click");
      }
      return originalOpen.call(this, url as any, ...(rest as []));
    } as typeof window.open;
    return () => {
      document.removeEventListener("click", onClick, true);
      window.open = originalOpen;
    };
  }, [trackedTenantId]);

  const cartRef = useRef(cart);
  cartRef.current = cart;
  const [hydratedCartTenant, setHydratedCartTenant] = useState<number | null>(null);
  useEffect(() => {
    if (!storeData || !["stride", "adega", "adega_clara", "elo"].includes(templateId || "") || hydratedCartTenant === storeData.tenant.id) return;
    try {
      const restored = restoreStoreCart(localStorage.getItem(storeCartKey(storeData.tenant.id)),storeData.products,storeTracksStock(storeData.tenant));
      cartRef.current = restored;
      setCart(restored);
    } catch { /* Armazenamento desativado: a sacola continua funcionando nesta sessão. */ }
    setHydratedCartTenant(storeData.tenant.id);
  },[storeData?.tenant.id,templateId,hydratedCartTenant]);
  useEffect(() => {
    if (!["stride", "adega", "adega_clara", "elo"].includes(templateId || "") || !storeData || hydratedCartTenant !== storeData.tenant.id) return;
    try { localStorage.setItem(storeCartKey(storeData.tenant.id),serializeStoreCart(cart)); } catch { /* Sem espaço local. */ }
  },[cart,hydratedCartTenant,storeData?.tenant.id,templateId]);
  const pageFxRef = useRef<HTMLElement>(null);
  useStoreFx(pageFxRef, templateId || "", location.pathname);

  const [stockNotice, setStockNotice] = useState<string | null>(null);
  const showStockNotice = (message: string) => {
    setStockNotice(message);
    window.setTimeout(() => setStockNotice(null), 3500);
  };

  const addToCart = (product: Product, options?: Record<string, string>) => {
    if (isPriceHidden(product)) {
      showStockNotice("Este produto é vendido sob orçamento. Chame a loja no WhatsApp para combinar o valor.");
      return;
    }
    const variationLabel = options
      ? Object.entries(options)
          .map(([k, v]) => `${k}: ${v}`)
          .join(", ")
      : "";
    const cartItemId = options
      ? `${product.id}-${variationLabel}`
      : `${product.id}`;
    if (storeData && storeTracksStock(storeData.tenant)) {
      const units = availableUnits(product, options);
      const inCart = cartRef.current.find((i) => i.cartItemId === cartItemId)?.quantity || 0;
      if (units !== null && inCart + 1 > units) {
        showStockNotice(units === 0 ? "Produto esgotado no momento." : `Só há ${units} ${units === 1 ? "unidade disponível" : "unidades disponíveis"} deste item.`);
        return;
      }
    }
    const variationImages = getVariationImages(product, options || {});
    const editorialTheme = ['urban', 'fragrance', 'beauty', 'street', 'streetwear', 'tech', 'books', 'agro', 'feed', 'garden', 'electric', 'toys', 'variety', 'aura', 'coffee', 'nexus_tech', 'gadget', 'adega_clara', 'elo'].includes(templateId || '');
    const usesDiscountPrice = isSegment(templateId || '') || editorialTheme;
    const storefrontPrice = editorialTheme && Number(product.discount_price) <= 0
      ? product.price
      : (product.discount_price ?? product.price);
    const pricedProduct = usesDiscountPrice ? { ...product, price: Number(storefrontPrice) } : product;
    const productForCart = variationImages.length
      ? { ...pricedProduct, image_url: variationImages[0], images: variationImages }
      : pricedProduct;
    // O ref evita estourar o saldo quando a vitrine chama addToCart várias vezes no mesmo clique.
    const prev = cartRef.current;
    const existing = prev.find((i) => i.cartItemId === cartItemId);
    const nextCart = existing
      ? prev.map((i) => (i.cartItemId === cartItemId ? { ...i, quantity: i.quantity + 1 } : i))
      : [...prev, { ...productForCart, quantity: 1, cartItemId, selectedOptions: options, variationLabel }];
    cartRef.current = nextCart;
    setCart(nextCart);
    if (storeData) trackStoreEvent(storeData.tenant.id, "add_to_cart", { productId: product.id });
    setIsCartOpen(true);
  };

  const updateQuantity = (cartItemId: string, delta: number) => {
    setCart((prev) =>
      prev.map((i) => {
        if (i.cartItemId !== cartItemId) return i;
        let next = Math.max(1, i.quantity + delta);
        const units = storeData && storeTracksStock(storeData.tenant) ? availableUnits(i, i.selectedOptions) : null;
        if (units !== null && next > units && delta > 0) {
          showStockNotice(`Só há ${units} ${units === 1 ? "unidade disponível" : "unidades disponíveis"} deste item.`);
          next = Math.max(1, Math.min(i.quantity, units));
        }
        return { ...i, quantity: next };
      }),
    );
  };

  const removeFromCart = (cartItemId: string) => {
    setCart((prev) => prev.filter((i) => i.cartItemId !== cartItemId));
  };

  const toggleWishlist = (id: number) => {
    setWishlist((prev) => {
      const next = prev.includes(id)
        ? prev.filter((x) => x !== id)
        : [...prev, id];
      localStorage.setItem("store_wishlist", JSON.stringify(next));
      return next;
    });
  };

  const total = cart.reduce((acc, i) => acc + Number(i.price) * i.quantity, 0);
  const cartCount = cart.reduce((acc, i) => acc + i.quantity, 0);
  const storefront = storeData?.tenant.policies?.storefront || {};
  const isMvsStore = templateId === "nexus_tech" && storefront.brand_identity === "mvs";
  const checkoutMode = storefront.checkout_mode || "whatsapp";
  const isOrderRequest = checkoutMode === "order_request";
  const hideStorePrices = isOrderRequest || storefront.hide_prices === true;

  const handleWhatsAppCheckout = () => {
    const lines = cart.map((i) => {
      const skuPart = i.sku ? ` [Cód: ${i.sku}]` : "";
      const varPart = i.variationLabel ? ` (${i.variationLabel})` : "";
      const unitPrice = Number(i.price).toFixed(2);
      const lineTotal = (Number(i.price) * i.quantity).toFixed(2);
      return hideStorePrices ? `*${i.quantity}x* ${i.name}${skuPart}${varPart}` : `*${i.quantity}x* ${i.name}${skuPart}${varPart}%0A   Unitário: R$ ${unitPrice} · Total: R$ ${lineTotal}`;
    });
    const msg = `Olá! Gostaria de fazer um pedido:%0A%0A${lines.join("%0A%0A")}%0A%0A${hideStorePrices ? 'Valores a confirmar com a loja.' : `*Total do pedido: R$ ${total.toFixed(2)}*`}%0A%0AFavor confirmar disponibilidade.`;
    window.open(
      `https://wa.me/${storeData?.tenant.whatsapp?.replace(/\D/g, "")}?text=${msg}`,
      "_blank",
    );
  };

  // Botão "Reservar" dos carrinhos: antes de reservar pede nome e telefone (formulário dentro do carrinho).
  const handleReserveCart = () => {
    setReservationState({ loading: false, message: null });
    setReserveError(null);
    setCheckoutOpen(true);
  };

  const submitReservation = async (alsoWhatsapp: boolean) => {
    if (!storeData || reservationState.loading) return;
    const name = reserveContact.name.trim();
    const phoneDigits = reserveContact.phone.replace(/\D/g, "");
    if (name.length < 2) { setReserveError("Informe seu nome para a loja saber quem reservou."); return; }
    if (phoneDigits.length < 10 || phoneDigits.length > 13) { setReserveError("Informe um telefone com DDD, por exemplo (11) 91234-5678."); return; }
    setReserveError(null);

    const storeWhats = (storeData.tenant.whatsapp || "").replace(/\D/g, "");
    const whatsNumber = storeWhats.length === 10 || storeWhats.length === 11 ? `55${storeWhats}` : storeWhats;
    // A janela do WhatsApp é aberta já no clique (senão o navegador bloqueia) e preenchida depois da reserva.
    const popup = alsoWhatsapp && whatsNumber ? window.open("", "_blank") : null;
    setReservationState({ loading: true, message: null });
    try {
      const response = await fetch("/api/public/reservations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId: storeData.tenant.id,
          customer: { name, phone: reserveContact.phone.trim() },
          items: cart.map((item) => ({
            product_id: item.id,
            quantity: item.quantity,
            selected_options: item.selectedOptions,
          })),
        }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error || "Não foi possível reservar os itens.");
      const time = new Date(data.expires_at).toLocaleTimeString("pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
      });
      const code = `#${String(data.number).padStart(6, "0")}`;
      try { localStorage.setItem("store_reserve_contact", JSON.stringify({ name, phone: reserveContact.phone.trim() })); } catch { /* sem armazenamento */ }
      if (popup && whatsNumber) {
        const lines = cart.map((i) => `*${i.quantity}x* ${i.name}${i.variationLabel ? ` (${i.variationLabel})` : ""}${hideStorePrices ? "" : ` — R$ ${(Number(i.price) * i.quantity).toFixed(2).replace(".", ",")}`}`);
        const msg = [
          `Olá! Acabei de fazer a *reserva ${code}* na loja:`,
          "",
          ...lines,
          ...(hideStorePrices ? [] : ["", `*Total: R$ ${total.toFixed(2).replace(".", ",")}*`]),
          "",
          `*Nome:* ${name}`,
          `*Telefone:* ${reserveContact.phone.trim()}`,
          `Reserva válida até ${time}. Vou passar para retirar!`,
        ].join("\n");
        popup.location.href = `https://wa.me/${whatsNumber}?text=${encodeURIComponent(msg)}`;
      }
      setCart([]);
      setCheckoutOpen(false);
      setReservationState({ loading: false, message: null });
      setReservationDone(`Reserva ${code} em nome de ${name} confirmada. Seus itens ficam separados até ${time}. A loja vai falar com você pelo telefone informado.`);
    } catch (error) {
      popup?.close();
      setReservationState({ loading: false, message: null });
      setReserveError(error instanceof Error ? error.message : "Não foi possível reservar os itens.");
    }
  };

  const loadCheckoutOptions = async (cep = checkoutForm.cep) => {
    if (!storeData) return;
    const response = await fetch("/api/public/checkout-options", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tenantId: storeData.tenant.id, cep }),
    });
    const data = await response.json();
    if (response.ok) {
      setCheckoutOptions(data);
      if (!data.delivery.delivery_available && checkoutForm.deliveryType === "delivery") {
        setCheckoutForm((current) => ({ ...current, deliveryType: "pickup" }));
      }
    }
  };

  const openCheckout = async () => {
    if (templateId === "stride" && checkoutMode === "online") {
      setIsCartOpen(false);
      const preview = new URLSearchParams(location.search).get("previewTheme");
      navigate(storePath("/checkout")+(preview ? `?previewTheme=${encodeURIComponent(preview)}` : ""));
      return;
    }
    setCheckoutMessage(null);
    setCheckoutOpen(true);
    await loadCheckoutOptions();
  };

  const lookupCompanyDocument = async () => {
    const documentDigits = checkoutForm.document.replace(/\D/g, "");
    if (documentDigits.length !== 14) return;
    try {
      const response = await fetch("/api/public/company", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cnpj: documentDigits }),
      });
      const company = await response.json();
      if (response.ok) {
        setCheckoutForm((current) => ({
          ...current,
          name: current.name || company.trade_name || company.legal_name || "",
          cep: current.cep || formatStoreCep(company.cep || ""),
          address: current.address || company.address || "",
        }));
      }
    } catch {
      /* o cliente ainda pode preencher os dados manualmente */
    }
  };

  const lookupCustomerRecognition = async () => {
    if (!storeData || !isOrderRequest) return;
    const phone = checkoutForm.phone.replace(/\D/g, "");
    if (phone.length < 10) return;
    setCustomerRecognition({ status: "loading", rewards: [] });
    setSelectedLoyaltyRewardId(null);
    try {
      const response = await fetch("/api/public/customer-recognition", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenantId: storeData.tenant.id, phone }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Falha ao identificar cliente.");
      const rewards = Array.isArray(data.rewards) ? data.rewards : [];
      setCustomerRecognition({
        status: data.recognized ? "recognized" : "not_found",
        firstName: data.customer?.first_name,
        rewards,
      });
      if (rewards.length === 1) setSelectedLoyaltyRewardId(Number(rewards[0].id));
    } catch {
      setCustomerRecognition({ status: "error", rewards: [] });
    }
  };

  const handleOnlineCheckout = async () => {
    if (!storeData || checkoutLoading) return;
    setCheckoutLoading(true);
    setCheckoutMessage(null);
    try {
      const response = await fetch("/api/public/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId: storeData.tenant.id,
          items: cart.map((item) => ({ id: item.id, quantity: item.quantity, selected_options: item.selectedOptions })),
          customerInfo: checkoutForm,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Não foi possível criar o pedido.");
      setCart([]);
      setCheckoutOpen(false);
      setCheckoutMessage(`Pedido #${data.orderId} recebido. A loja confirmará o pagamento e a entrega.`);
    } catch (error) {
      setCheckoutMessage(error instanceof Error ? error.message : "Não foi possível criar o pedido.");
    } finally {
      setCheckoutLoading(false);
    }
  };

  const handleOrderRequest = async () => {
    if (!storeData || checkoutLoading) return;
    setCheckoutLoading(true);
    setCheckoutMessage(null);
    try {
      const response = await fetch("/api/public/order-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId: storeData.tenant.id,
          items: cart.map((item) => ({ id: item.id, quantity: item.quantity, selected_options: item.selectedOptions })),
          customerInfo: { name: checkoutForm.name, phone: checkoutForm.phone, email: checkoutForm.email },
          loyaltyRewardId: selectedLoyaltyRewardId || undefined,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Não foi possível enviar a solicitação.");
      setCart([]);
      setCheckoutOpen(false);
      setCheckoutMessage(`Solicitação #${String(data.orderId).padStart(6, "0")} registrada. Vamos abrir o WhatsApp para confirmar prazo e produção.`);
      if (data.whatsapp_url) window.open(data.whatsapp_url, "_blank", "noopener,noreferrer");
    } catch (error) {
      setCheckoutMessage(error instanceof Error ? error.message : "Não foi possível enviar a solicitação.");
    } finally {
      setCheckoutLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="h-screen flex flex-col items-center justify-center gap-4 bg-white">
        <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
        <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">
          Carregando loja...
        </p>
      </div>
    );
  }

  if (accessDenied) {
    return (
      <div className="h-screen flex flex-col items-center justify-center gap-6 bg-slate-50 px-6 text-center">
        <div className="w-16 h-16 rounded-2xl bg-slate-100 flex items-center justify-center text-3xl">
          🔒
        </div>
        <div>
          <p className="text-xl font-black text-slate-800 mb-1">
            Loja indisponível
          </p>
          <p className="text-sm text-slate-500 max-w-xs">{accessDenied}</p>
        </div>
        <p className="text-[10px] font-bold uppercase tracking-widest text-slate-300">
          Em breve por aqui
        </p>
      </div>
    );
  }

  if (!storeData) {
    return (
      <div className="h-screen flex flex-col items-center justify-center gap-3 bg-white">
        <p className="text-2xl font-black text-slate-800">404</p>
        <p className="text-sm text-slate-500">Loja não encontrada</p>
      </div>
    );
  }

  const segment = isSegment(templateId || '') ? segmentThemes[templateId as keyof typeof segmentThemes] : null;
  const style: StoreStyle = {
    ...(templates[templateId || "minimal"] || templates.minimal),
    accent:
      (requestedPreviewTemplate && segment ? segment.accent : storeData.tenant.primary_color) || segment?.accent ||
      templates[templateId || "minimal"]?.accent ||
      "#2563eb",
  };
  const isDark = ["cyber", "luxury", "adega"].includes(templateId || "");
  const isFashion = style.font === "font-editorial";
  const isTechNova = style.font === "font-tech";
  const isElectronics = templateId === "electronics";
  const isElectric = templateId === "electric";
  const isUrban = templateId === "urban";
  const isDoceria = templateId === "doceria";
  const isFragrance = templateId === "fragrance";
  const isBeauty = templateId === "beauty";
  const isStreet = templateId === "street";
  const isMarketplace = templateId === "marketplace";

  const navLinks = [
    { label: "Início", path: storePath(), icon: <Home size={15} /> },
    {
      label: isStreet ? "Drop" : isFragrance ? "Coleção" : isBeauty ? "Produtos" : "Catálogo",
      path: storePath("/catalogo"),
      icon: <Grid3X3 size={15} />,
    },
    { label: isStreet ? "Manifesto" : isFragrance ? "A loja" : isBeauty ? "Nossa essência" : "Sobre", path: storePath("/sobre"), icon: <Info size={15} /> },
  ];

  const isActive = (path: string) => {
    if (path === storePath()) return location.pathname === path;
    return location.pathname.startsWith(path);
  };

  const categoryImage = (cat: Category) => {
    if (cat.cover_url) return cat.cover_url;
    const firstProduct = storeData.products.find(
      (p) =>
        p.category_id === cat.id &&
        (p.image_url || (Array.isArray(p.images) && p.images.length > 0)),
    );
    if (!firstProduct) return null;
    return (
      (Array.isArray(firstProduct.images) &&
        (firstProduct.images as string[])[0]) ||
      firstProduct.image_url ||
      null
    );
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(
        storePath(`/catalogo?q=${encodeURIComponent(searchQuery.trim())}`),
      );
      setSearchOpen(false);
      setSearchQuery("");
    }
  };

  const storeWhatsDigits = (storeData?.tenant.whatsapp || "").replace(/\D/g, "");
  const reservationFormEl = (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs font-black text-slate-900">Quem está reservando?</p>
          <p className="text-[10px] leading-relaxed text-slate-500">
            Informe seu nome e telefone para a loja saber de quem é a reserva. Os produtos ficam separados por até {Math.max(5, Math.min(120, storefront.reservation_minutes || 20))} minutos.
          </p>
        </div>
        <button type="button" onClick={() => setCheckoutOpen(false)} aria-label="Fechar" className="text-slate-400 hover:text-slate-700"><X size={16} /></button>
      </div>
      <input value={reserveContact.name} onChange={(e) => setReserveContact((c) => ({ ...c, name: e.target.value }))} autoComplete="name" maxLength={80}
        className="h-10 w-full rounded-lg border border-slate-200 px-3 text-xs" placeholder="Seu nome" aria-label="Seu nome" />
      <input value={reserveContact.phone} onChange={(e) => setReserveContact((c) => ({ ...c, phone: formatStorePhone(e.target.value) }))} inputMode="tel" autoComplete="tel"
        className="h-10 w-full rounded-lg border border-slate-200 px-3 text-xs" placeholder="WhatsApp / telefone de contato" aria-label="Telefone de contato" />
      {reserveError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-[11px] font-semibold text-red-700">{reserveError}</p>}
      {storeWhatsDigits && (
        <button type="button" onClick={() => submitReservation(true)} disabled={reservationState.loading} style={{ backgroundColor: style.accent }}
          className="h-11 w-full rounded-xl text-xs font-black uppercase tracking-wider text-white disabled:opacity-60">
          {reservationState.loading ? "Reservando..." : "Reservar e enviar pedido no WhatsApp"}
        </button>
      )}
      <button type="button" onClick={() => submitReservation(false)} disabled={reservationState.loading}
        style={storeWhatsDigits ? undefined : { backgroundColor: style.accent }}
        className={cn("h-11 w-full rounded-xl text-xs font-black uppercase tracking-wider disabled:opacity-60",
          storeWhatsDigits ? "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50" : "text-white")}>
        {reservationState.loading ? "Reservando..." : "Só reservar"}
      </button>
    </div>
  );

  const cartCheckoutForm = checkoutOpen && cart.length > 0 && (checkoutMode === "reservation" ? reservationFormEl : (
                    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
                      <div className="flex items-center justify-between"><div><p className="text-xs font-black text-slate-900">{isOrderRequest ? "Dados da solicitação" : "Dados para fechar o pedido"}</p><p className="text-[10px] text-slate-500">{isOrderRequest ? "A fábrica confirmará prazo, produção e pagamento pelo WhatsApp." : "A loja confirmará pagamento e entrega."}</p></div><button onClick={() => setCheckoutOpen(false)} className="text-slate-400 hover:text-slate-700"><X size={16} /></button></div>
                      <div className="grid grid-cols-2 gap-2">
                        <input value={checkoutForm.name} onChange={(e) => setCheckoutForm((current) => ({ ...current, name: e.target.value }))} className="col-span-2 h-10 rounded-lg border border-slate-200 px-3 text-xs" placeholder="Seu nome *" />
                        <input value={checkoutForm.phone} onBlur={lookupCustomerRecognition} onChange={(e) => { setCheckoutForm((current) => ({ ...current, phone: formatStorePhone(e.target.value) })); setCustomerRecognition({ status: "idle", rewards: [] }); setSelectedLoyaltyRewardId(null); }} inputMode="tel" className="h-10 rounded-lg border border-slate-200 px-3 text-xs" placeholder="WhatsApp *" />
                        {isOrderRequest && <input value={checkoutForm.email} onChange={(e) => setCheckoutForm((current) => ({ ...current, email: e.target.value }))} type="email" className="h-10 rounded-lg border border-slate-200 px-3 text-xs" placeholder="E-mail (opcional)" />}
                        {!isOrderRequest && <>
                        <input value={checkoutForm.document} onBlur={lookupCompanyDocument} onChange={(e) => setCheckoutForm((current) => ({ ...current, document: formatStoreDocument(e.target.value) }))} inputMode="numeric" className="h-10 rounded-lg border border-slate-200 px-3 text-xs" placeholder="CPF ou CNPJ" />
                        <input value={checkoutForm.cep} onBlur={() => loadCheckoutOptions()} onChange={(e) => setCheckoutForm((current) => ({ ...current, cep: formatStoreCep(e.target.value) }))} inputMode="numeric" className="h-10 rounded-lg border border-slate-200 px-3 text-xs" placeholder="CEP para entrega" />
                        <input value={checkoutForm.address} onChange={(e) => setCheckoutForm((current) => ({ ...current, address: e.target.value }))} className="h-10 rounded-lg border border-slate-200 px-3 text-xs" placeholder="Endereço / referência" />
                        </>}
                      </div>
                      {isOrderRequest && customerRecognition.status !== "idle" && (
                        <div className={cn("rounded-xl border px-3 py-2.5", customerRecognition.status === "recognized" ? "border-emerald-200 bg-emerald-50" : customerRecognition.status === "loading" ? "border-amber-200 bg-amber-50" : "border-slate-200 bg-slate-50")}>
                          {customerRecognition.status === "loading" && <p className="text-[10px] font-bold text-amber-700">Consultando benefícios do seu cadastro...</p>}
                          {customerRecognition.status === "not_found" && <p className="text-[10px] font-medium text-slate-500">Ainda não encontramos um cadastro com este WhatsApp.</p>}
                          {customerRecognition.status === "error" && <p className="text-[10px] font-medium text-slate-500">Não foi possível consultar os benefícios agora. Você pode seguir com a solicitação.</p>}
                          {customerRecognition.status === "recognized" && <>
                            <p className="text-[11px] font-black text-emerald-800">Olá, {customerRecognition.firstName || "cliente"}! Cadastro reconhecido.</p>
                            {customerRecognition.rewards.length > 0 ? <>
                              <p className="mt-0.5 text-[10px] leading-relaxed text-emerald-700">Escolha um benefício para vincular à encomenda. A fábrica confere o resgate ao confirmar o pedido.</p>
                              <div className="mt-2 space-y-1.5">
                                {customerRecognition.rewards.map((reward) => {
                                  const selected = selectedLoyaltyRewardId === reward.id;
                                  const value = reward.discount_type === "percent" ? `${reward.discount_value}%` : `R$ ${reward.discount_value.toFixed(2).replace(".", ",")}`;
                                  return <button key={reward.id} type="button" onClick={() => setSelectedLoyaltyRewardId(selected ? null : reward.id)} className={cn("flex w-full items-center justify-between rounded-lg border px-2.5 py-2 text-left transition-colors", selected ? "border-emerald-600 bg-white text-emerald-900" : "border-emerald-200 bg-white/70 text-emerald-800")}>
                                    <span className="text-[10px] font-bold">{reward.name}</span>
                                    <span className="text-[10px] font-black">{value} de desconto</span>
                                  </button>;
                                })}
                              </div>
                            </> : <p className="mt-0.5 text-[10px] text-emerald-700">Seu cadastro foi reconhecido. Não há desconto disponível neste momento.</p>}
                          </>}
                        </div>
                      )}
                      {!isOrderRequest && <><div className="grid grid-cols-2 gap-2">
                        {checkoutOptions?.delivery.pickup_available && <button type="button" onClick={() => setCheckoutForm((current) => ({ ...current, deliveryType: "pickup" }))} className={cn("rounded-lg border px-3 py-2 text-[10px] font-bold", checkoutForm.deliveryType === "pickup" ? "border-blue-600 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-600")}>Retirar na loja</button>}
                        {checkoutOptions?.delivery.delivery_available && <button type="button" onClick={() => setCheckoutForm((current) => ({ ...current, deliveryType: "delivery" }))} className={cn("rounded-lg border px-3 py-2 text-[10px] font-bold", checkoutForm.deliveryType === "delivery" ? "border-blue-600 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-600")}>Entrega {checkoutOptions.delivery.delivery_fee ? `R$ ${Number(checkoutOptions.delivery.delivery_fee).toFixed(2)}` : "grátis"}</button>}
                      </div>
                      <select value={checkoutForm.paymentMethod} onChange={(e) => setCheckoutForm((current) => ({ ...current, paymentMethod: e.target.value }))} className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs">
                        {checkoutOptions?.payment_methods.pix && <option value="pix">PIX — confirmar com a loja</option>}
                        {checkoutOptions?.payment_methods.cash_on_delivery && <option value="cash_on_delivery">Dinheiro na entrega</option>}
                        {checkoutOptions?.payment_methods.card_on_delivery && <option value="card_on_delivery">Cartão na entrega</option>}
                      </select>
                      </>}<button onClick={isOrderRequest ? handleOrderRequest : handleOnlineCheckout} disabled={checkoutLoading} style={{ backgroundColor: style.accent }} className="h-11 w-full rounded-xl text-xs font-black uppercase tracking-wider text-white disabled:opacity-60">{checkoutLoading ? "Enviando solicitação..." : isOrderRequest ? "Enviar solicitação de encomenda" : "Confirmar pedido"}</button>
                    </div>
                  ));

  const ctx: StoreContextValue = {
    tenant: storeData.tenant,
    categories: storeData.categories,
    products: storeData.products,
    templateId: templateId || "minimal",
    cart,
    addToCart,
    updateQuantity,
    removeFromCart,
    style,
    openCart: () => setIsCartOpen(true),
    closeCart: () => setIsCartOpen(false),
    clearCart: () => { cartRef.current = []; setCart([]); },
    isElectronics,
    wishlist,
    toggleWishlist,
  };

  return (
    <StoreContext.Provider value={ctx}>
      <div
        className={cn("min-h-screen", ["lumiere", "orbita"].includes(templateId || "") && storefront.brand_identity === "ferraro" && "store-brand-ferraro", templateId === "vidracaria" && storefront.brand_identity === "mm-glass" && "store-brand-mm", isMvsStore && "store-brand-mvs", `store-theme-${templateId || "minimal"}`, segment && `segment-shell segment-${templateId} segment-layout-${segment.layout}`, style.bg, style.text, style.font)}
        style={{ '--theme-accent': style.accent, ...(segment ? { '--seg-accent': style.accent, '--seg-bg': segment.bg, '--seg-ink': segment.ink, '--seg-surface': segment.surface } : isDoceria ? { "--doceria-accent": style.accent } : {}) } as unknown as React.CSSProperties}
      >
        {/* ── NAVBAR ─────────────────────────────────────────────── */}
        {chrome ? <Suspense fallback={null}><chrome.Header /></Suspense> : segment ? <SegmentHeader /> : <header
          className={cn(
            "sticky top-0 z-50 border-b shadow-sm",
            isMarketplace
              ? "bg-[#ffe600] border-[#e6c800]"
              : isStreet
              ? "bg-[#0a0a0a]/95 backdrop-blur-xl border-[#303030]"
              : isBeauty
              ? "bg-[#3d3936]/95 backdrop-blur-xl border-[#514b46]"
              : isFragrance
                ? "bg-[#fffaf4]/95 backdrop-blur-xl border-[#e5d7c7]"
              : isElectronics || isElectric
              ? "bg-[#071426]/95 backdrop-blur-xl border-[#17325d]"
              : isDark
                ? "bg-black border-slate-800"
               : isDoceria
                 ? "bg-[#fff8fb]/95 backdrop-blur-xl border-pink-100"
               : isFashion
                  ? "bg-[#fffaf5]/92 backdrop-blur-xl border-[#ead7cc]"
                  : isTechNova
                    ? "bg-[#f7fbff]/88 backdrop-blur-xl border-[#d7e4ff]"
                    : "bg-white/95 backdrop-blur-md border-slate-200",
          )}
          style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
        >
          <div
            className={cn(
              "max-w-7xl mx-auto px-4 flex items-center justify-between gap-4",
               isFashion || isTechNova || isElectronics || isElectric || isDoceria || isFragrance || isBeauty
                ? "h-[4.5rem]"
                : "h-16",
            )}
          >
            {/* Logo */}
            <Link to={storePath()} className="flex items-center gap-3 shrink-0">
              <div
                style={{
                  backgroundColor: storeData.tenant.logo_url
                    ? "transparent"
                    : style.accent,
                }}
                className={cn(
                  "flex items-center justify-center text-white font-black text-base overflow-hidden shrink-0",
                  isStreet
                    ? "w-10 h-10 rounded-none border border-[#bcff00] text-[#bcff00] bg-black"
                    : isFragrance
                      ? "w-11 h-11 rounded-full shadow-[0_10px_24px_rgba(68,39,25,.16)]"
                    : isElectronics
                    ? "w-11 h-11 rounded-xl shadow-[0_0_24px_rgba(59,130,246,0.5)]"
                    : isElectric
                    ? "w-11 h-11 rounded-md border border-orange-300/35 shadow-[0_0_24px_rgba(249,115,22,.38)]"
                     : isDoceria
                       ? "w-11 h-11 rounded-full shadow-[0_10px_25px_rgba(219,39,119,0.22)]"
                     : isFashion
                      ? "w-11 h-11"
                      : isTechNova
                        ? "w-11 h-11 tech-pulse shadow-[0_16px_35px_rgba(37,99,235,0.24)]"
                        : "w-9 h-9",
                  style.radius,
                )}
              >
                {storeData.tenant.logo_url ? (
                  <img
                    src={storeData.tenant.logo_url}
                    className="w-full h-full object-contain"
                    alt={`Logo ${storeData.tenant.name}`}
                  />
                ) : (
                  storeData.tenant.name.charAt(0)
                )}
              </div>
              <div className="hidden sm:block">
                <p
                  className={cn(
                    "leading-none",
                    isStreet
                      ? "text-[#bcff00] font-black text-lg uppercase tracking-[-.06em]"
                      : isFragrance
                        ? "font-serif text-xl font-semibold tracking-[-.04em]"
                      : isElectronics || isElectric
                      ? "text-white font-black text-lg tracking-tight"
                     : isDoceria
                       ? "store-display text-2xl font-bold tracking-[-0.04em]"
                     : isFashion || isTechNova
                        ? "store-display text-2xl font-semibold tracking-[-0.04em]"
                        : "text-sm font-black uppercase tracking-wider",
                  )}
                  style={{
                    color:
                      isStreet
                        ? "#fff"
                        : isFragrance
                          ? "#3f281f"
                          : isDark || isElectronics || isElectric
                        ? "#fff"
                         : isDoceria
                           ? "#6e541e"
                         : isFashion
                          ? "#2d221f"
                          : isTechNova
                            ? "#071426"
                            : "#0f172a",
                  }}
                >
                  {storeData.tenant.name}
                </p>
                <div className="flex items-center gap-1 mt-0.5">
                  <span
                    className={cn(
                      "w-1.5 h-1.5 rounded-full",
                      isStreet
                        ? "bg-[#bcff00]"
                        : isFragrance
                          ? "bg-[#9c7252]"
                        : isElectronics || isElectric
                        ? "bg-emerald-400 animate-pulse"
                        : "bg-emerald-500",
                    )}
                  />
                  <span
                    className={cn(
                      "text-[9px] font-bold",
                      isStreet
                        ? "text-[#bcff00] uppercase tracking-[0.22em]"
                        : isFragrance
                          ? "text-[#9c7252] tracking-[0.18em] uppercase"
                        : isElectronics
                        ? "text-blue-200/80 uppercase tracking-[0.22em]"
                        : isElectric
                        ? "text-orange-200/90 uppercase tracking-[0.22em]"
                        : "text-slate-400",
                      isFashion || isTechNova
                        ? "store-kicker tracking-[0.28em]"
                        : "uppercase tracking-wider",
                    )}
                  >
                    {isStreet
                      ? "Drop online"
                      : isFragrance
                        ? "Coleção online"
                      : isElectronics || isElectric
                      ? "Loja Online"
                       : isDoceria
                         ? "Feito por encomenda"
                       : isFashion
                        ? "Curadoria ativa"
                        : isTechNova
                          ? "Lançamentos ativos"
                          : "Online"}
                  </span>
                </div>
              </div>
            </Link>

            {isMarketplace && (
              <form onSubmit={handleSearch} className="hidden min-w-0 flex-1 lg:block lg:max-w-xl">
                <SearchBar value={searchQuery} onChange={setSearchQuery} placeholder="Buscar produtos, marcas e muito mais..." className="store-marketplace-search" />
              </form>
            )}

            {/* Desktop nav */}
            <nav className={cn("hidden items-center gap-1", isMarketplace ? "xl:flex" : "md:flex")}>
              {navLinks.map((l) => {
                const linkClassName = cn(
                  "flex items-center gap-2 transition-all",
                  isStreet
                    ? "px-4 py-2 border text-[10px] font-black uppercase tracking-[.14em]"
                    : isFragrance
                      ? "px-4 py-2 rounded-full text-[11px] font-semibold tracking-[.05em]"
                    : isElectric
                    ? "px-4 py-2 rounded-md text-[11px] font-black uppercase tracking-wider border"
                    : isElectronics
                    ? "px-4 py-2 rounded-xl text-[11px] font-bold uppercase tracking-wider border"
                   : isDoceria
                     ? "px-4 py-2 rounded-full text-[11px] font-extrabold tracking-[0.08em]"
                   : isFashion
                      ? "px-4 py-2 rounded-full text-[12px] font-semibold tracking-[0.02em]"
                      : isTechNova
                        ? "px-4 py-2 rounded-full border text-[11px] font-semibold tracking-[0.14em] uppercase"
                        : "px-4 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider",
                  isActive(l.path)
                    ? "text-white shadow-sm"
                    : isStreet
                      ? "border-[#373737] text-[#d0d0d0] hover:border-[#bcff00] hover:text-[#bcff00]"
                      : isFragrance
                        ? "text-[#705343] hover:bg-[#f1e6da] hover:text-[#40251d]"
                    : isElectric
                      ? "border-[#394b5f] text-slate-200 hover:text-white hover:border-orange-400/70 hover:bg-orange-400/10"
                    : isElectronics
                      ? "border-[#1e2d4a] text-slate-400 hover:text-white hover:border-blue-500/50 hover:bg-blue-500/10"
                       : isDoceria
                         ? "text-[#795261] hover:text-pink-700 hover:bg-pink-50"
                       : isFashion
                        ? "text-[#6f4b43] hover:text-[#2d221f] hover:bg-white"
                        : isTechNova
                          ? "border-[#dbe6ff] bg-white/72 text-[#456186] hover:text-[#071426] hover:border-[#b9cdfd] hover:bg-white"
                          : "text-slate-500 hover:text-slate-900 hover:bg-slate-50",
                );
                const isCatalogLink = l.path === storePath("/catalogo");

                if (isCatalogLink && storeData.categories.length > 0) {
                  return (
                    <div
                      key={l.path}
                      className="relative"
                      onMouseEnter={openMegaMenu}
                      onMouseLeave={scheduleCloseMegaMenu}
                    >
                      <Link
                        to={l.path}
                        className={linkClassName}
                        style={
                          isActive(l.path)
                            ? { backgroundColor: style.accent }
                            : {}
                        }
                      >
                        {l.icon} {l.label}
                      </Link>

                      <AnimatePresence>
                        {megaMenuOpen && (
                          <motion.div
                            initial={{ opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: 8 }}
                            transition={{ duration: 0.15 }}
                            className={cn(
                              "absolute left-1/2 -translate-x-1/2 top-full mt-2 w-[min(90vw,640px)] rounded-2xl border shadow-xl overflow-hidden z-50",
                              isFragrance && "fragrance-mega-menu",
                              isStreet
                                ? "bg-[#111] border-[#383838]"
                                : isFragrance
                                  ? "bg-[#fffdfa] border-[#e6d7c7]"
                              : isElectric
                                ? "bg-[#0d1724] border-[#394b5f]"
                              : isElectronics
                                ? "bg-[#0b1220] border-[#1e2d4a]"
                     : isDoceria
                       ? "bg-[#fffdf8] border-[#e5d9c1]"
                     : isFashion
                                  ? "bg-white border-[#ead7cc]"
                                  : isTechNova
                                    ? "bg-white border-[#d7e4ff]"
                                    : "bg-white border-slate-200",
                            )}
                          >
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1 p-3 max-h-[70vh] overflow-y-auto">
                              {storeData.categories.map((cat) => {
                                const img = categoryImage(cat);
                                return (
                                  <Link
                                    key={cat.id}
                                    to={storePath(`/catalogo?cat=${cat.id}`)}
                                    className={cn(
                                      "flex items-center gap-3 p-2 rounded-xl transition-colors",
                                      isStreet
                                        ? "hover:bg-[#1d1d1d]"
                                        : isFragrance
                                          ? "hover:bg-[#f5ede5]"
                                      : isElectric
                                        ? "hover:bg-[#172433]"
                                      : isElectronics
                                        ? "hover:bg-[#131c30]"
                                        : "hover:bg-slate-50",
                                    )}
                                  >
                                    <div
                                      className={cn(
                                        "w-12 h-12 rounded-lg overflow-hidden shrink-0 flex items-center justify-center border",
                                        isStreet
                                          ? "bg-black border-[#383838]"
                                          : isFragrance
                                            ? "bg-[#f5ede5] border-[#eadccd]"
                                        : isElectric
                                          ? "bg-[#07101a] border-[#394b5f]"
                                        : isElectronics
                                          ? "bg-[#070b12] border-[#1e2d4a]"
                                          : "bg-slate-50 border-slate-100",
                                      )}
                                    >
                                      {img ? (
                                        <img
                                          src={img}
                                          alt=""
                                          className="w-full h-full object-cover"
                                        />
                                      ) : (
                                        <Grid3X3
                                          size={16}
                                          className={
                                            isStreet
                                              ? "text-[#777]"
                                              : isFragrance
                                                ? "text-[#a88060]"
                                            : isElectric
                                              ? "text-orange-200"
                                            : isElectronics
                                              ? "text-slate-600"
                                              : "text-slate-300"
                                          }
                                        />
                                      )}
                                    </div>
                                    <span
                                      className={cn(
                                        "text-[12px] font-semibold leading-snug line-clamp-2",
                                        isStreet
                                          ? "text-white"
                                          : isFragrance
                                            ? "text-[#56382a]"
                                        : isElectric
                                          ? "text-slate-100"
                                        : isElectronics
                                          ? "text-slate-200"
                     : isDoceria
                       ? "text-[#70541c]"
                     : isFashion
                                            ? "text-[#2d221f]"
                                            : isTechNova
                                              ? "text-[#071426]"
                                              : "text-slate-700",
                                      )}
                                    >
                                      {cat.name}
                                    </span>
                                  </Link>
                                );
                              })}
                            </div>
                            <Link
                              to={l.path}
                              className={cn(
                                "flex items-center justify-center gap-2 py-3 text-[10px] font-black uppercase tracking-widest border-t transition-colors",
                                isStreet
                                  ? "border-[#383838] text-[#bcff00] hover:bg-[#1c1c1c]"
                                  : isFragrance
                                    ? "border-[#eadccd] text-[#6e4935] hover:bg-[#f5ede5]"
                                : isElectric
                                  ? "border-[#394b5f] text-orange-300 hover:bg-[#172433]"
                                : isElectronics
                                  ? "border-[#1e2d4a] text-blue-400 hover:bg-[#131c30]"
                                  : "border-slate-100 hover:bg-slate-50",
                              )}
                              style={
                                !isElectronics && !isElectric && !isStreet ? { color: style.accent } : {}
                              }
                            >
                              Ver catálogo completo <ChevronRight size={12} />
                            </Link>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  );
                }

                return (
                  <Link
                    key={l.path}
                    to={l.path}
                    className={linkClassName}
                    style={
                      isActive(l.path) ? { backgroundColor: style.accent } : {}
                    }
                  >
                    {l.icon} {l.label}
                  </Link>
                );
              })}
            </nav>

            {/* Right actions */}
            <div className="flex items-center gap-2">
              {/* Search toggle */}
              <button
                onClick={() => setSearchOpen((v) => !v)}
                className={cn(
                  "flex items-center justify-center border transition-all",
                  isStreet
                    ? "w-10 h-10 rounded-none border-[#383838] bg-black text-[#bcff00] hover:border-[#bcff00]"
                    : isFragrance
                      ? "w-10 h-10 rounded-full border-[#ddcdbc] bg-white text-[#765a4a] hover:text-[#40251d]"
                    : isElectronics
                    ? "w-10 h-10 rounded-xl border-[#1e2d4a] bg-[#0e1525] text-slate-400 hover:text-white hover:border-blue-500/50"
                    : isFashion
                      ? "w-10 h-10 rounded-full border-[#e7d8ce] bg-white/80 text-[#7c5c54] hover:text-[#2d221f]"
                      : isTechNova
                        ? "w-10 h-10 rounded-full border-[#d7e4ff] bg-white/80 text-[#567298] hover:text-[#071426] hover:border-[#bfd0fb]"
                        : "w-9 h-9 rounded-xl border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-50",
                )}
              >
                <Search size={15} />
              </button>

              {/* Cart */}
              <button
                onClick={() => setIsCartOpen(true)}
                style={{ backgroundColor: style.accent }}
                className={cn(
                  "flex items-center gap-2 text-white transition-all active:scale-95 relative",
                  isStreet
                    ? "h-10 px-4 md:px-5 rounded-none shadow-[0_0_18px_rgba(188,255,0,.14)] text-black"
                    : isFragrance
                      ? "h-10 px-4 md:px-5 rounded-full shadow-[0_12px_25px_rgba(68,39,25,.18)]"
                    : isElectronics
                    ? "h-10 px-4 md:px-5 rounded-xl shadow-[0_0_20px_rgba(59,130,246,0.35)]"
                    : isFashion
                      ? "h-10 px-4 md:px-5 rounded-full shadow-md shadow-[#b5877d]/25"
                      : isTechNova
                        ? "h-10 px-4 md:px-5 rounded-full shadow-[0_18px_40px_rgba(37,99,235,0.26)]"
                        : "h-9 px-3 md:px-4",
                  style.radius,
                )}
              >
                <ShoppingCart size={15} />
                <span
                  className={cn(
                    "hidden sm:inline",
                     isFashion || isTechNova || isDoceria || isFragrance
                      ? "text-[11px] font-semibold tracking-[0.08em]"
                      : "text-[10px] font-black uppercase tracking-wider",
                  )}
                >
                  Carrinho
                </span>
                {cartCount > 0 && (
                  <span className="bg-white text-slate-900 text-[9px] font-black px-1.5 py-0.5 rounded-full">
                    {cartCount}
                  </span>
                )}
              </button>

              {/* Mobile menu */}
              <button
                onClick={() => setMobileMenuOpen((v) => !v)}
                className={cn(
                  "md:hidden flex items-center justify-center border",
                  isStreet
                    ? "w-10 h-10 rounded-none border-[#383838] bg-black text-[#bcff00]"
                    : isFragrance
                      ? "w-10 h-10 rounded-full border-[#ddcdbc] bg-white text-[#765a4a]"
                    : isElectronics
                    ? "w-10 h-10 rounded-xl border-[#1e2d4a] bg-[#0e1525] text-slate-400"
                     : isDoceria
                       ? "w-10 h-10 rounded-full border-pink-100 bg-white text-pink-500"
                     : isFashion
                      ? "w-10 h-10 rounded-full border-[#e7d8ce] bg-white/80 text-[#7c5c54]"
                      : isTechNova
                        ? "w-10 h-10 rounded-full border-[#d7e4ff] bg-white/80 text-[#567298]"
                        : "w-9 h-9 rounded-xl border-slate-200 text-slate-500",
                )}
              >
                {mobileMenuOpen ? <X size={16} /> : <Menu size={16} />}
              </button>
            </div>
          </div>

          {/* Search bar expand */}
          <AnimatePresence>
            {searchOpen && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className={cn(
                  "overflow-hidden border-t",
                  isStreet
                    ? "border-[#383838] bg-black"
                    : isFragrance
                      ? "border-[#e5d7c7] bg-[#fffaf4]"
                  : isElectronics
                    ? "border-[#1a2540] bg-[#070b12]"
                    : isFashion
                      ? "border-[#eeded4]"
                      : isTechNova
                        ? "border-[#dbe6ff]"
                        : "border-slate-100",
                )}
              >
                <form
                  onSubmit={handleSearch}
                  className="max-w-7xl mx-auto px-4 py-3 flex gap-2"
                >
                  <SearchBar
                    value={searchQuery}
                    onChange={setSearchQuery}
                    placeholder="Buscar produtos, categorias..."
                    className="store-search-input min-w-0 flex-1"
                  />
                  <button
                    type="submit"
                    style={{ backgroundColor: style.accent }}
                    className={cn(
                      "h-10 px-5 text-white text-xs font-black uppercase tracking-wider",
                      isStreet ? "rounded-none text-black" : isFashion || isTechNova || isFragrance ? "rounded-full" : "rounded-xl",
                    )}
                  >
                    Buscar
                  </button>
                  <button
                    type="button"
                    onClick={() => setSearchOpen(false)}
                    className={cn(
                      "h-10 w-10 flex items-center justify-center border text-slate-400",
                      isStreet
                        ? "border-[#383838] rounded-none text-[#bcff00]"
                        : isFragrance
                          ? "border-[#ddcdbc] rounded-full text-[#765a4a]"
                      : isFashion
                        ? "border-[#ead7cc] rounded-full"
                        : isTechNova
                          ? "border-[#d7e4ff] rounded-full"
                          : "border-slate-200 rounded-xl",
                    )}
                  >
                    <X size={15} />
                  </button>
                </form>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Mobile menu */}
          <AnimatePresence>
            {mobileMenuOpen && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className={cn(
                  "md:hidden overflow-hidden border-t",
                  isStreet
                    ? "border-[#383838] bg-[#0a0a0a]"
                    : isFragrance
                      ? "border-[#e5d7c7] bg-[#fffaf4]"
                  : isElectronics
                    ? "border-[#1a2540] bg-[#070b12]"
                    : isFashion
                      ? "border-[#eeded4] bg-[#fffaf5]"
                      : isTechNova
                        ? "border-[#dbe6ff] bg-[#f7fbff]"
                        : "border-slate-100 bg-white",
                )}
              >
                <nav className="px-4 py-3 space-y-1">
                  {navLinks.map((l) => (
                    <Link
                      key={l.path}
                      to={l.path}
                      onClick={() => setMobileMenuOpen(false)}
                      className={cn(
                        "flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-bold transition-all",
                        isActive(l.path)
                          ? "text-white"
                          : isStreet
                            ? "text-[#ddd] hover:bg-[#1b1b1b]"
                            : isFragrance
                              ? "text-[#65493a] hover:bg-white"
                          : isTechNova
                            ? "text-[#28466b] hover:bg-white"
                            : "text-slate-700 hover:bg-slate-50",
                      )}
                      style={
                        isActive(l.path)
                          ? { backgroundColor: style.accent }
                          : {}
                      }
                    >
                      {l.icon} {l.label}
                    </Link>
                  ))}
                  <div className="pt-2 border-t border-slate-100">
                    <p
                      className={cn(
                        "text-[10px] font-black uppercase tracking-widest px-4 mb-1",
                        isStreet ? "text-[#bcff00]" : isFragrance ? "text-[#9c7252]" : isTechNova ? "text-[#7690b3]" : "text-slate-400",
                      )}
                    >
                      Categorias
                    </p>
                    {storeData.categories.map((cat) => (
                      <Link
                        key={cat.id}
                        to={storePath(`/catalogo?cat=${cat.id}`)}
                        onClick={() => setMobileMenuOpen(false)}
                        className={cn(
                          "flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm transition-all",
                          isStreet
                            ? "text-[#cfcfcf] hover:bg-[#1b1b1b]"
                            : isFragrance
                              ? "text-[#705343] hover:bg-white"
                          : isTechNova
                            ? "text-[#466485] hover:bg-white"
                            : "text-slate-600 hover:bg-slate-50",
                        )}
                      >
                        {cat.name}
                      </Link>
                    ))}
                  </div>
                </nav>
              </motion.div>
            )}
          </AnimatePresence>
        </header>}

        {/* ── PAGES ──────────────────────────────────────────────── */}
        <main ref={pageFxRef}>
          <Suspense fallback={<PageLoader />}>
            <Routes>
              <Route index element={<><StoreFront /><StoreBenefits tenant={storeData.tenant} className={cn(style.bg, style.text)} /></>} />
              <Route path="catalogo" element={<StoreCatalog />} />
              <Route path="produto/:productId" element={<StoreProduct />} />
              <Route path="sobre" element={<StoreAbout />} />
              <Route path="orcamento" element={templateId === "vidracaria" ? storeData.tenant.policies?.storefront?.glass_quote_enabled === true ? <VitraQuoteBuilder /> : <Navigate to={storePath("/catalogo")} replace /> : <StoreQuoteRequest />} />
              {templateId === "stride" && <Route path="checkout" element={<StrideCheckout />} />}
              {templateId === "stride" && <Route path="ajuda" element={<StrideHelp />} />}
            </Routes>
          </Suspense>
        </main>

        {/* ── FOOTER ─────────────────────────────────────────────── */}
        {chrome ? <Suspense fallback={null}><chrome.Footer /></Suspense> : segment ? <SegmentFooter /> : <footer
          className={cn(
            "mt-20 border-t",
            isStreet
              ? "bg-[#050505] text-white border-[#303030]"
              : isFragrance
                ? "bg-[#38231b] text-[#fff7ed] border-[#b88a66]"
              : isUrban
              ? "bg-slate-950 text-slate-100 border-slate-800"
              : isDoceria
                ? "bg-[#54291f] text-[#fff9ec] border-[#d7ad57]"
              : isElectronics
                ? "bg-[#050810] text-slate-400 border-[#1a2540]"
                : isFashion
                  ? "bg-[#f7ede5] text-[#5e453d] border-[#e6d5ca]"
                  : isTechNova
                    ? "bg-[linear-gradient(180deg,#eef4ff_0%,#f8fbff_100%)] text-[#314b70] border-[#dbe6ff]"
                    : "bg-slate-900 text-slate-300 border-transparent",
          )}
        >
          <div
            className={cn(
              "max-w-7xl mx-auto px-6 py-11 grid grid-cols-1 gap-9",
               isUrban || isStreet ? "sm:grid-cols-[1.5fr_1fr_1fr]" : isDoceria || isFragrance ? "sm:grid-cols-[1.5fr_.8fr_1.2fr]" : "sm:grid-cols-3",
            )}
          >
            <div>
              <div className="flex items-center gap-3 mb-4">
                <div
                  style={{ backgroundColor: style.accent }}
                  className={cn(
                    "w-9 h-9 flex items-center justify-center text-white font-black",
                    style.radius,
                  )}
                >
                  {storeData.tenant.name.charAt(0)}
                </div>
                <h4
                  className={cn(
                    isStreet
                      ? "text-white font-black uppercase text-xl tracking-[-.06em]"
                      : isFragrance
                        ? "font-serif text-2xl font-semibold tracking-[-.04em] text-[#fff7ed]"
                      : isElectronics || isUrban
                      ? "text-white font-black text-xl tracking-tight"
                      : isDoceria
                        ? "store-display text-2xl font-bold tracking-[-0.04em] text-[#fff9ec]"
                      : isFashion || isTechNova
                        ? "store-display text-3xl font-semibold"
                        : "font-black uppercase tracking-wider text-white",
                    isFashion
                      ? "text-[#2d221f]"
                      : isTechNova
                        ? "text-[#071426]"
                        : "text-white",
                  )}
                >
                  {storeData.tenant.name}
                </h4>
              </div>
              <p
                className={cn(
                  "text-xs leading-relaxed max-w-sm",
                  isStreet
                    ? "text-[#9b9b9b]"
                    : isFragrance
                      ? "text-[#ead6c3]"
                    : isUrban
                    ? "text-slate-400"
                    : isElectronics
                      ? "text-slate-500"
                      : isFashion
                        ? "text-[#7d6259]"
                        : isDoceria
                          ? "text-[#fff0c2]"
                        : isTechNova
                          ? "text-[#5d7698]"
                          : "text-slate-500",
                )}
              >
                {storeData.tenant.footer_text ||
                  (isStreet
                    ? "Streetwear, drops e acessórios para vestir seu corre."
                    : isFragrance
                      ? "Produtos escolhidos para uma coleção que tem a identidade da sua loja."
                    : isDoceria
                    ? "Doces feitos por encomenda para adoçar celebrações, presentes e momentos especiais."
                    : isElectronics
                    ? "Os melhores eletrônicos com os melhores preços. Tecnologia de ponta ao seu alcance."
                    : isFashion
                      ? "Moda e acessórios apresentados com uma experiência elegante, leve e atual."
                      : isTechNova
                        ? "Tecnologia, desempenho e produtos conectados em uma vitrine clara, moderna e pronta para vender mais."
                        : "Excelência em catálogo digital.")}
              </p>
            </div>
            <div>
              <p
                className={cn(
                  "mb-4",
                  isStreet
                    ? "text-[10px] font-black uppercase tracking-widest text-[#bcff00]"
                    : isFragrance
                      ? "text-[10px] font-bold uppercase tracking-[.2em] text-[#e8be93]"
                    : isElectronics
                    ? "text-[10px] font-black uppercase tracking-widest text-blue-400/70"
                    : isDoceria
                      ? "text-[10px] font-extrabold uppercase tracking-[.2em] text-[#f2d68c]"
                    : isFashion
                      ? "store-kicker text-[10px] font-semibold text-[#9a7d73]"
                      : isTechNova
                        ? "store-kicker text-[10px] font-semibold text-[#6d89b0]"
                        : "text-[10px] font-black uppercase tracking-widest text-slate-400",
                )}
              >
                Navegação
              </p>
              <ul className="space-y-2">
                {navLinks.map((l) => (
                  <li key={l.path}>
                    <Link
                      to={l.path}
                      className={cn(
                        "text-xs transition-colors font-medium",
                        isStreet
                          ? "text-[#b4b4b4] hover:text-[#bcff00]"
                          : isFragrance
                            ? "text-[#ead6c3] hover:text-white"
                        : isUrban
                          ? "text-slate-400 hover:text-white"
                          : isElectronics
                            ? "text-slate-500 hover:text-blue-400"
                            : isDoceria
                              ? "text-[#fff0c2] hover:text-white"
                            : isFashion
                              ? "text-[#6b5149] hover:text-[#2d221f]"
                              : isTechNova
                                ? "text-[#5d7698] hover:text-[#071426]"
                                : "text-slate-500 hover:text-white",
                      )}
                    >
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p
                className={cn(
                  "mb-4",
                  isStreet
                    ? "text-[10px] font-black uppercase tracking-widest text-[#bcff00]"
                    : isFragrance
                      ? "text-[10px] font-bold uppercase tracking-[.2em] text-[#e8be93]"
                    : isElectronics
                    ? "text-[10px] font-black uppercase tracking-widest text-blue-400/70"
                    : isDoceria
                      ? "text-[10px] font-extrabold uppercase tracking-[.2em] text-[#f2d68c]"
                    : isFashion
                      ? "store-kicker text-[10px] font-semibold text-[#9a7d73]"
                      : isTechNova
                        ? "store-kicker text-[10px] font-semibold text-[#6d89b0]"
                        : "text-[10px] font-black uppercase tracking-widest text-slate-400",
                )}
              >
                Contato
              </p>
              {storeData.tenant.whatsapp && (
                <a
                  href={`https://wa.me/${storeData.tenant.whatsapp.replace(/\D/g, "")}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn(
                    "flex items-center gap-3 transition-colors",
                    isStreet
                      ? "text-[#e1e1e1] hover:text-[#bcff00]"
                      : isFragrance
                        ? "text-[#f4e4d5] hover:text-white"
                    : isUrban
                      ? "text-slate-200 hover:text-white"
                      : isElectronics
                        ? "text-slate-400 hover:text-white"
                        : isDoceria
                          ? "text-[#fff0c2] hover:text-white"
                        : isFashion
                          ? "text-[#6b5149] hover:text-[#2d221f]"
                          : isTechNova
                            ? "text-[#4f6c91] hover:text-[#071426]"
                            : "text-slate-400 hover:text-white",
                  )}
                >
                  <div
                    style={{ backgroundColor: "#25D366" }}
                    className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                  >
                    <Phone size={14} className="text-white" />
                  </div>
                  <div>
                    <p
                      className={cn(
                        "text-[9px] font-bold uppercase tracking-wider",
                        isFashion
                          ? "text-[#8d7068]"
                          : isTechNova
                            ? "text-[#7b95ba]"
                          : isDoceria
                            ? "text-[#fff0c2]"
                            : "text-slate-500",
                      )}
                    >
                      WhatsApp
                    </p>
                    <p
                      className={cn(
                        "text-sm font-mono font-bold",
                        isFashion
                          ? "text-[#2d221f]"
                          : isTechNova
                            ? "text-[#071426]"
                            : "text-white",
                      )}
                    >
                      +{storeData.tenant.whatsapp}
                    </p>
                  </div>
                </a>
              )}
              {storeData.tenant.address && (
                <p
                  className={cn(
                    "text-xs mt-4",
                    isFashion
                      ? "text-[#7d6259]"
                      : isDoceria
                        ? "text-[#fff0c2]"
                        : isTechNova
                          ? "text-[#5d7698]"
                          : "text-slate-500",
                  )}
                >
                  {storeData.tenant.address}
                </p>
              )}
            </div>
          </div>
          <div
            className={cn(
              "py-5",
              isElectronics
                ? "border-t border-[#1a2540]"
                : isFashion
                  ? "border-t border-[#e4cfc4]"
                  : isTechNova
                    ? "border-t border-[#dbe6ff]"
                    : isDoceria
                      ? "border-t border-[#7c3926] bg-[#482019]"
                      : "border-t border-slate-800",
            )}
          >
            <p
              className={cn(
                "text-center text-[10px] font-bold uppercase tracking-widest",
                isElectronics
                  ? "text-slate-600"
                  : isFashion
                    ? "text-[#9a7d73]"
                    : isDoceria
                      ? "text-[#f2dfaa]"
                    : isTechNova
                      ? "text-[#7b95ba]"
                      : "text-slate-600",
              )}
            >
              © {new Date().getFullYear()} {storeData.tenant.name} · Powered by{" "}
              <a href="https://boxsys.com.br" target="_blank" rel="noreferrer" className="font-bold underline-offset-4 hover:underline">BoxSys</a>
            </p>
          </div>
        </footer>}

        {stockNotice && (
          <div role="alert" className="fixed bottom-24 left-1/2 z-[120] -translate-x-1/2 rounded-full bg-slate-900 px-5 py-3 text-xs font-bold text-white shadow-xl">{stockNotice}</div>
        )}

        {reservationDone && (
          <div role="status" className="fixed inset-x-3 bottom-4 z-[400] mx-auto flex max-w-md items-start gap-3 rounded-2xl border border-emerald-200 bg-white p-4 shadow-2xl sm:bottom-6">
            <CheckCircle2 size={20} className="mt-0.5 shrink-0 text-emerald-600" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-black text-slate-900">Reserva confirmada</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600">{reservationDone}</p>
            </div>
            <button type="button" onClick={() => setReservationDone(null)} aria-label="Fechar aviso" className="text-slate-400 hover:text-slate-700"><X size={16} /></button>
          </div>
        )}

        {/* WhatsApp Widget */}
        {storefront.show_whatsapp_widget !== false && !["adega", "adega_clara", "elo", "lumiere", "orbita"].includes(templateId || "") && (
          <WhatsAppWidget
            whatsapp={storeData.tenant.whatsapp || ""}
            storeName={storeData.tenant.name}
            primaryColor={storeData.tenant.primary_color || "#25D366"}
          />
        )}

        {/* ── CART DRAWER ─────────────────────────────────────────── */}
        <AnimatePresence>
          {isCartOpen && !isMvsStore && !["adega", "adega_clara", "elo", "lumiere", "orbita", "gadget"].includes(templateId || "") && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setIsCartOpen(false)}
                className={cn("store-cart-backdrop fixed inset-0 backdrop-blur-sm z-[100]", isFragrance ? "bg-[#071426]/70" : "bg-slate-900/60")}
              />
              <motion.div
                initial={{ x: "100%" }}
                animate={{ x: 0 }}
                exit={{ x: "100%" }}
                transition={{ type: "spring", damping: 30, stiffness: 300 }}
                role={templateId === "vidracaria" || templateId === "gadget" ? "dialog" : undefined}
                aria-modal={templateId === "vidracaria" || templateId === "gadget" ? true : undefined}
                aria-label={templateId === "vidracaria" || templateId === "gadget" ? "Seu carrinho" : undefined}
                className={cn(
                  "fragrance-cart-drawer fixed top-0 right-0 h-full w-full max-w-md z-[101] shadow-2xl flex flex-col border-l",
                  isElectronics
                    ? "bg-[#08101e] border-[#1a2540]"
                    : isFragrance
                      ? "bg-[#f5f7fb] border-[#dbe5f3]"
                    : isUrban
                      ? "bg-slate-50 border-slate-200"
                      : isFashion
                        ? "bg-[#fffaf7] border-[#ead7cc]"
                        : isTechNova
                          ? "bg-[#f7fbff] border-[#d7e4ff]"
                          : "bg-white border-slate-200",
                )}
              >
                <div
                  className={cn(
                    "fragrance-cart-head px-5 h-20 border-b flex items-center justify-between shrink-0",
                    isUrban
                      ? "border-slate-200 bg-white"
                      : isElectronics
                        ? "border-[#1a2540]"
                        : isFragrance
                          ? "border-[#1d2a42] bg-[#071426]"
                        : "border-slate-100",
                  )}
                >
                  <div>
                    <h3
                      className={cn(
                        "text-xs font-black uppercase tracking-wider",
                        isElectronics || isFragrance ? "text-white" : "text-slate-900",
                      )}
                    >
                      {storefront.cart_title || (segment ? segment.cart : templateId === "vidracaria" || templateId === "gadget" || isUrban ? "Seu carrinho" : isFragrance ? "Sua sacola" : "Carrinho")}
                    </h3>
                    <p
                      className={cn(
                        "text-[10px] font-medium",
                        isUrban
                          ? "text-slate-400"
                      : isDoceria
                        ? "text-[#a56e1e]"
                          : isFragrance
                            ? "text-blue-200"
                          : isElectronics
                            ? "text-blue-400/70"
                            : "text-slate-400",
                      )}
                    >
                      {cartCount}{" "}
                      {cartCount === 1
                        ? "item selecionado"
                        : "itens selecionados"}
                    </p>
                  </div>
                  <button
                    aria-label={templateId === "coffee" ? "Fechar cesta" : "Fechar carrinho"}
                    onClick={() => setIsCartOpen(false)}
                    className={cn(
                      "p-2 rounded-xl",
                      isElectronics || isFragrance
                        ? "text-slate-500 hover:text-white hover:bg-[#0e1525]"
                        : "hover:bg-slate-50 text-slate-400",
                    )}
                  >
                    <X size={18} />
                  </button>
                </div>

                <div className="fragrance-cart-content flex-1 overflow-y-auto bg-slate-50 px-5 py-5 space-y-3">
                  {templateId === "gadget" && cart.length > 0 && <div className="gd-cart-note"><ShoppingCart size={21} /><div><strong>Seu próximo upgrade está aqui.</strong><p>Confira sua seleção antes de continuar.</p></div></div>}
                  {templateId === "coffee" && cart.length > 0 && <div className="cf-basket-note"><ShoppingBasket size={28} /><div><strong>Uma cesta de boas pausas.</strong><p>Confira os itens e as quantidades antes de continuar.</p></div></div>}
                  {cart.length === 0 ? (
                    <div
                      className={cn(
                        "h-full flex flex-col items-center justify-center gap-4 py-20",
                        isElectronics ? "text-slate-600" : "text-slate-400",
                      )}
                    >
                      {templateId === "coffee" ? <ShoppingBasket size={52} strokeWidth={1.25} className="cf-empty-basket" /> : <ShoppingCart
                        size={48}
                        strokeWidth={1}
                        className="opacity-20"
                      />}
                      <p className="text-xs font-black uppercase tracking-wider">
                        {templateId === "coffee" ? "Sua cesta está vazia" : "Carrinho vazio"}
                      </p>
                      <button
                        onClick={() => {
                          setIsCartOpen(false);
                          navigate(storePath("/catalogo"));
                        }}
                        style={{ backgroundColor: style.accent }}
                        className="text-white px-6 h-10 rounded-xl text-[10px] font-black uppercase tracking-wider"
                      >
                        Ver produtos
                      </button>
                    </div>
                  ) : (
                    cart.map((item) => (
                      <div
                        key={item.cartItemId}
                        className={cn(
                          "fragrance-cart-item flex gap-3 p-3 rounded-2xl border",
                          isUrban
                            ? "rounded-xl bg-slate-50 border-slate-200"
                            : isElectronics
                              ? "bg-[#0e1525] border-[#1e2d4a]"
                            : isFragrance
                              ? "rounded-none bg-white border-[#dbe5f3]"
                            : isDoceria
                                ? "rounded-xl bg-white border-[#ead8ba]"
                              : "bg-slate-50 border-slate-100",
                        )}
                      >
                        <div
                          className={cn(
                            "fragrance-cart-image w-20 h-20 rounded-xl overflow-hidden border shrink-0 flex items-center justify-center",
                            isElectronics
                              ? "bg-[#070b12] border-[#1e2d4a]"
                              : isFragrance
                                ? "rounded-none bg-[#edf4ff] border-[#dbe5f3]"
                              : isDoceria
                                ? "w-[72px] h-[72px] rounded-lg bg-[#fff8eb] border-[#ead8ba]"
                              : "bg-white border-slate-100",
                          )}
                        >
                          {item.image_url ? (
                            <img
                              src={item.image_url}
                              className={isDoceria ? "w-full h-full object-contain p-1" : "w-full h-full object-cover"}
                              alt={item.name}
                            />
                          ) : (
                            <ShoppingCart
                              size={18}
                              className="text-slate-600"
                            />
                          )}
                        </div>
                        <div className="fragrance-cart-item-info flex-1 min-w-0">
                          <h4
                            className={cn(
                              "text-xs font-bold leading-snug line-clamp-2",
                              isElectronics ? "text-white" : isFragrance ? "text-[#0f172a]" : isDoceria ? "text-[#59451f]" : "text-slate-800",
                            )}
                          >
                            {item.name}
                          </h4>
                          {item.sku && !isOrderRequest && (
                            <p
                              className={cn(
                                "fragrance-cart-sku text-[9px] mt-0.5 font-mono uppercase tracking-widest",
                                isElectronics
                                  ? "text-blue-400/60"
                                  : "text-slate-400",
                              )}
                            >
                              Cód: {item.sku}
                            </p>
                          )}
                          {item.variationLabel && (
                            <p
                              className={cn(
                                "text-[9px] mt-0.5 font-bold uppercase",
                                isElectronics
                                  ? "text-slate-500"
                                  : "text-slate-500",
                              )}
                            >
                              {item.variationLabel}
                            </p>
                          )}
                          {hideStorePrices ? (
                            <p className="mt-1 text-[9px] font-extrabold uppercase tracking-wide text-[#bd3437]">Valor a confirmar com a loja</p>
                          ) : <div className="fragrance-cart-prices flex items-center gap-2 mt-1">
                            <p
                              className={cn(
                                "text-[10px] font-mono",
                                isElectronics
                                  ? "text-slate-500"
                                  : "text-slate-400",
                              )}
                            >
                              {Number(item.price).toLocaleString('pt-BR', { style:'currency', currency:'BRL' })} un.
                            </p>
                            <span
                              className={
                                isElectronics
                                  ? "text-slate-700"
                                  : "text-slate-200"
                              }
                            >
                              ·
                            </span>
                            <p
                              className={cn(
                                "text-xs font-black font-mono",
                                isElectronics
                                  ? "text-blue-400"
                                  : "text-emerald-600",
                              )}
                            >
                              {(Number(item.price) * item.quantity).toLocaleString('pt-BR', { style:'currency', currency:'BRL' })}
                            </p>
                          </div>}
                          <div className="fragrance-cart-item-actions flex items-center gap-2 mt-2">
                            <div
                              className={cn(
                                "fragrance-cart-stepper flex items-center gap-2 border rounded-lg px-2 py-1",
                                isElectronics
                                  ? "bg-[#070b12] border-[#1e2d4a]"
                                  : isDoceria
                                    ? "bg-[#fff8eb] border-[#ead8ba]"
                                    : "bg-white border-slate-200",
                              )}
                            >
                              <button
                                aria-label="Diminuir quantidade no carrinho"
                                onClick={() =>
                                  updateQuantity(item.cartItemId, -1)
                                }
                                className={cn(
                                  isElectronics
                                    ? "text-slate-500 hover:text-white"
                                    : isDoceria
                                      ? "text-[#bd3437] hover:text-[#9f292d]"
                                      : "text-slate-400 hover:text-slate-700",
                                )}
                              >
                                <span className="text-sm font-black">−</span>
                              </button>
                              <span
                                className={cn(
                                  "text-xs font-black w-4 text-center",
                                  isElectronics ? "text-white" : "",
                                )}
                              >
                                {item.quantity}
                              </span>
                              <button
                                aria-label="Aumentar quantidade no carrinho"
                                onClick={() =>
                                  updateQuantity(item.cartItemId, 1)
                                }
                                className={cn(
                                  isElectronics
                                    ? "text-slate-500 hover:text-white"
                                    : isDoceria
                                      ? "text-[#bd3437] hover:text-[#9f292d]"
                                      : "text-slate-400 hover:text-slate-700",
                                )}
                              >
                                <span className="text-sm font-black">+</span>
                              </button>
                            </div>
                            <button
                              aria-label={`Remover ${item.name} do carrinho`}
                              onClick={() => removeFromCart(item.cartItemId)}
                              className={cn("fragrance-cart-remove", isDoceria ? "text-[#a56e1e] hover:text-red-600 transition-colors" : "text-slate-500 hover:text-red-500 transition-colors")}
                            >
                              {templateId === "vidracaria" || templateId === "gadget" ? <><Trash2 size={14}/><span>Remover</span></> : <X size={14} />}
                            </button>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                  {cartCheckoutForm}
                </div>

                {cart.length > 0 && (
                  <div
                    className={cn(
                      "fragrance-cart-total p-4 space-y-3",
                      isUrban
                        ? "bg-white border-t border-slate-200 p-5 shadow-[0_-12px_32px_rgba(15,23,42,.06)]"
                        : isElectronics
                          ? "bg-[#050810] border-t border-[#1a2540]"
                          : isFragrance
                            ? "bg-[#071426] border-t border-[#1d2a42] p-5"
                          : isDoceria
                            ? "bg-[#fff8eb] border-t border-[#ead8ba]"
                          : isFashion
                            ? "bg-[#2d221f] border-t border-[#4f3831]"
                            : isTechNova
                              ? "bg-white border-t border-[#d7e4ff]"
                              : "bg-slate-950 border-t border-white/5",
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <p
                        className={cn(
                          "text-xs font-bold uppercase tracking-wider",
                          isUrban
                            ? "text-slate-500"
                            : isFragrance
                              ? "text-blue-200"
                            : isElectronics
                              ? "text-blue-400/70"
                              : isDoceria
                                ? "text-[#70541c]"
                              : isTechNova
                                ? "text-[#7b95ba]"
                                : "text-slate-400",
                        )}
                      >
                        {isOrderRequest ? "Estimativa da encomenda" : templateId === "gadget" ? "Subtotal dos produtos" : isUrban ? "Resumo do pedido" : "Total"}
                      </p>
                      {hideStorePrices ? (
                        <p className="text-right text-[10px] font-bold leading-snug text-[#70541c]">Valores e prazo<br />confirmados pela loja</p>
                      ) : (
                        <p
                          className={cn(
                            "text-2xl font-black font-mono",
                            isElectronics
                              ? "text-white"
                              : isFragrance
                                ? "text-white"
                              : isUrban
                                ? "text-slate-950"
                                : isDoceria || isTechNova
                                  ? "text-[#70541c]"
                                  : "text-white",
                          )}
                        >
                          {total.toLocaleString('pt-BR', { style:'currency', currency:'BRL' })}
                        </p>
                      )}
                    </div>
                    {templateId === "gadget" && <p className="gd-cart-delivery-note">Entrega e pagamento conforme as opções da loja.</p>}
                    {checkoutMode === "reservation" && (
                      <p
                        className={cn(
                          "rounded-xl px-3 py-2 text-[10px] font-medium leading-relaxed",
                          isElectronics
                            ? "bg-blue-500/10 text-blue-200"
                            : "bg-white/10 text-slate-300",
                        )}
                      >
                        Ao reservar, o estoque destes itens fica separado por{" "}
                        {Math.max(
                          5,
                          Math.min(120, storefront.reservation_minutes || 20),
                        )}{" "}
                        minutos.
                      </p>
                    )}
                    <button
                      onClick={checkoutMode === "reservation" ? handleReserveCart : checkoutMode === "online" || isOrderRequest ? openCheckout : handleWhatsAppCheckout}
                      disabled={reservationState.loading}
                      style={
                        isUrban ? { backgroundColor: style.accent } : undefined
                      }
                      className={cn(
                        "w-full text-white h-12 font-black text-xs uppercase tracking-widest flex items-center justify-center gap-3 transition-all",
                        isUrban
                          ? "rounded-xl hover:brightness-110 shadow-lg shadow-slate-900/10"
                          : isFragrance
                            ? "rounded-none bg-[#2563eb] hover:bg-[#1d4ed8] shadow-[0_12px_24px_rgba(37,99,235,.28)]"
                          : isDoceria
                            ? "bg-[#bd3437] rounded-lg hover:bg-[#9f292d] shadow-sm"
                          : "bg-[#25D366] rounded-2xl hover:bg-[#1db954]",
                      )}
                    >
                      {templateId === "gadget" && checkoutMode !== "whatsapp" ? <ShoppingCart size={18} /> : <svg
                        viewBox="0 0 24 24"
                        fill="currentColor"
                        className="w-5 h-5"
                      >
                        <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
                      </svg>}
                      {reservationState.loading
                        ? "Reservando itens..."
                        : checkoutMode === "reservation"
                          ? "Reservar itens agora"
                          : checkoutMode === "online" ? "Continuar para checkout" : isOrderRequest ? "Enviar solicitação" : "Fechar pedido via WhatsApp"}
                    </button>
                    {templateId === "vidracaria" && <button type="button" className="vitra-cart-continue" onClick={() => setIsCartOpen(false)}>Continuar comprando</button>}
                    {templateId === "gadget" && <button type="button" className="gd-cart-continue" onClick={() => setIsCartOpen(false)}>Continuar comprando</button>}
                    <p
                      className={cn(
                        "text-center text-[9px] font-medium",
                        isUrban
                          ? "text-slate-500"
                          : isElectronics
                            ? "text-slate-500"
                            : isDoceria
                              ? "text-[#765e33]"
                              : "text-slate-400",
                      )}
                    >
                      {checkoutMode === "reservation"
                        ? "Reserva de estoque segura. Frete e pagamento serão definidos com a loja."
                        : checkoutMode === "online" ? "Informe entrega e pagamento para enviar o pedido à loja." : isOrderRequest ? "Não reservamos nem baixamos estoque: a fábrica confirma produção e prazo após receber sua solicitação." : "Você revisa tudo com a equipe antes de confirmar o pedido."}
                    </p>
                  </div>
                )}
                {reservationState.message && (
                  <div className="mx-4 mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-center text-[11px] font-semibold leading-relaxed text-emerald-800">
                    {reservationState.message}
                  </div>
                )}
                {checkoutMessage && <div className="mx-4 mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-center text-[11px] font-semibold leading-relaxed text-emerald-800">{checkoutMessage}</div>}
              </motion.div>
            </>
          )}
        </AnimatePresence>

        {templateId === "adega" && <Suspense fallback={null}><AdegaCart
          isOpen={isCartOpen}
          checkout={cartCheckoutForm}
          onCheckout={checkoutMode === "reservation" ? handleReserveCart : checkoutMode === "online" || isOrderRequest ? openCheckout : handleWhatsAppCheckout}
          busy={reservationState.loading}
          message={reservationState.message}
          checkoutMessage={checkoutMessage}
        /></Suspense>}

        {templateId === "adega_clara" && <Suspense fallback={null}><BrisaCart
          isOpen={isCartOpen}
          checkout={cartCheckoutForm}
          onCheckout={checkoutMode === "reservation" ? handleReserveCart : checkoutMode === "online" || isOrderRequest ? openCheckout : handleWhatsAppCheckout}
          busy={reservationState.loading}
          message={reservationState.message}
          checkoutMessage={checkoutMessage}
        /></Suspense>}

        {templateId === "elo" && <Suspense fallback={null}><EloCart
          isOpen={isCartOpen}
          checkout={cartCheckoutForm}
          onCheckout={checkoutMode === "reservation" ? handleReserveCart : checkoutMode === "online" || isOrderRequest ? openCheckout : handleWhatsAppCheckout}
          busy={reservationState.loading}
          message={reservationState.message}
          checkoutMessage={checkoutMessage}
        /></Suspense>}

        {["lumiere", "orbita"].includes(templateId || "") && <Suspense fallback={null}><OpticalCart
          isOpen={isCartOpen}
          checkout={cartCheckoutForm}
          onCheckout={checkoutMode === "reservation" ? handleReserveCart : checkoutMode === "online" || isOrderRequest ? openCheckout : handleWhatsAppCheckout}
          busy={reservationState.loading}
          message={reservationState.message}
          checkoutMessage={checkoutMessage}
        /></Suspense>}

        {templateId === "gadget" && <Suspense fallback={null}><GadgetCart
          isOpen={isCartOpen}
          checkout={cartCheckoutForm}
          onCheckout={checkoutMode === "reservation" ? handleReserveCart : checkoutMode === "online" || isOrderRequest ? openCheckout : handleWhatsAppCheckout}
          busy={reservationState.loading}
          message={reservationState.message}
          checkoutMessage={checkoutMessage}
        /></Suspense>}

        {isMvsStore && <Suspense fallback={null}><MvsCart
          isOpen={isCartOpen}
          checkout={cartCheckoutForm}
          onCheckout={checkoutMode === "reservation" ? handleReserveCart : checkoutMode === "online" || isOrderRequest ? openCheckout : handleWhatsAppCheckout}
          busy={reservationState.loading}
          message={reservationState.message}
          checkoutMessage={checkoutMessage}
        /></Suspense>}

        {/* Mobile floating cart */}
        {cart.length > 0 && !isCartOpen && !["adega", "adega_clara", "elo", "lumiere", "orbita"].includes(templateId || "") && (
          <motion.div
            initial={{ y: 100 }}
            animate={{ y: 0 }}
            className="fixed bottom-24 right-4 z-40 sm:hidden"
          >
            <button
              onClick={() => setIsCartOpen(true)}
              aria-label={templateId === "coffee" ? "Ver cesta de café" : undefined}
              style={{ backgroundColor: style.accent }}
              className={cn(
                "h-12 px-5 text-white shadow-2xl flex items-center gap-3 font-black text-xs uppercase tracking-wider",
                isFashion || isTechNova ? "rounded-full" : "rounded-2xl",
              )}
            >
              {templateId === "coffee" ? <ShoppingBasket size={18} /> : <ShoppingCart size={16} />}
              {cartCount} {cartCount === 1 ? "item" : "itens"}{hideStorePrices ? " no pedido" : ` · ${total.toLocaleString('pt-BR', { style:'currency', currency:'BRL' })}`}
            </button>
          </motion.div>
        )}
      </div>
    </StoreContext.Provider>
  );
}

export default function StoreLayout() {
  return <StoreLayoutInner />;
}
