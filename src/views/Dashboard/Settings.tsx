import { PDV_METHODS, setPdvDisabled } from "../../lib/pdvPayments";
import { getReceiptCols, setReceiptCols } from "../../lib/receiptWidth";
import { PercentInput } from "../../components/ui/PercentInput";
import { useCnpjLookup } from "../../lib/cnpjLookup";
import { fiscalDocsFromPolicies, refreshFiscalDocs, type FiscalDocs } from "../../lib/fiscalDocuments";
import PwaInstallCard from "../../components/PwaInstallCard";
import CnpjStatusNotice from "../../components/CnpjStatusNotice";
import GlassDefaultsSettings from "../../components/GlassDefaultsSettings";
import IssuersCard from "./IssuersCard";
import GlassOptionsSettings from "../../components/GlassOptionsSettings";
import GlassExtrasSettings from "../../components/GlassExtrasSettings";
import GlassPricesSettings from "../../components/GlassPricesSettings";
import type { GlassExtra, GlassPriceRow } from "../../lib/glassPieces";
import React, {
  useState,
  useEffect,
  useCallback,
  useRef,
  useMemo,
} from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { segmentModelCards, segmentThemes, isSegment } from '../Store/themes/segments/registry';
import {
  Store,
  Palette,
  Share2,
  Clock,
  CreditCard,
  Shield,
  Settings2,
  Users,
  Save,
  Loader2,
  Search,
  Check,
  ChevronRight,
  ChevronLeft,
  Globe,
  Bell,
  Sun,
  Moon,
  Package,
  AlertTriangle,
  Lock,
  Image,
  Upload,
  X,
  FileCheck,
  ShieldCheck,
  Smartphone,
  Zap,
  UserPlus,
  Trash2,
  Edit2,
  Eye,
  EyeOff,
  ShoppingCart,
  User,
  Monitor,
  Download,
  WifiOff,
  Terminal,
  CheckCircle2,
  XCircle,
  ClipboardList,
  Wallet,
  Percent,
  Landmark,
  MousePointer2,
  CheckSquare,
  Mail,
  Send,
  Ruler,
} from "lucide-react";
import DesktopTerminalsSection from "./DesktopTerminalsSection";
import A3CertificatePicker from "../../components/fiscal/A3CertificatePicker";
import { CameraScannerPreference } from "../../components/CameraScanButton";
import HeroSlidesEditor from "./HeroSlidesEditor";
import VitraContentEditor from "./VitraContentEditor";
import StorefrontPromoEditor from "./StorefrontPromoEditor";
import { sanitizeStorefrontHeadings } from "../../../shared/storefrontHeadings";
import { cn } from "../../lib/utils";
import { useToast } from "../../components/ui/Toast";
import AsaasAccountSetup from "../../components/settings/AsaasAccountSetup";
import ReceiptFooterSettings from "../../components/settings/ReceiptFooterSettings";
import { Switch as ReceiptLogoSwitch } from "../../components/ui/Switch";
import { resetReceiptLogoCache, syncReceiptLogoToDesktop } from "../../lib/receiptLogo";
import { readReceiptFooterConfig } from "../../../shared/receiptFooter";
import {
  Alert,
  Badge,
  Button,
  ConfirmModal,
  ContentCard,
  EmptyState,
  IconButton,
  Input,
  Select,
  Textarea,
  Modal,
  ModalFooter,
  PageWrapper,
  SectionTitle,
  Switch,
  Tabs,
} from "../../components/ui";
import type {
  Tenant,
  BusinessHours,
  PaymentMethods,
  StorePolicies,
  CardFees,
} from "../../types";
import {
  subscribeToPush,
  unsubscribeFromPush,
  isPushSupported,
} from "../../lib/push";

// ─── helpers ────────────────────────────────────────────────────────────────

const API_HEADERS = () => ({
  "Content-Type": "application/json",
  Authorization: `Bearer ${localStorage.getItem("token")}`,
});

const DAYS: { key: string; label: string }[] = [
  { key: "seg", label: "Segunda" },
  { key: "ter", label: "Terça" },
  { key: "qua", label: "Quarta" },
  { key: "qui", label: "Quinta" },
  { key: "sex", label: "Sexta" },
  { key: "sab", label: "Sábado" },
  { key: "dom", label: "Domingo" },
];

const DEFAULT_HOURS: BusinessHours = Object.fromEntries(
  DAYS.map(({ key }) => [
    key,
    { open: "09:00", close: "18:00", closed: key === "dom" },
  ]),
);

const DEFAULT_PAYMENTS: PaymentMethods = {
  pix: true,
  credit_card: true,
  debit_card: true,
  cash: true,
  boleto: false,
};

const DEFAULT_POLICIES: StorePolicies = {
  returns: "",
  shipping: "",
  exchange: "",
  warranty_days: 90,
  warranty_resolution_days: 30,
  warranty_title: "Termos e Condições de Garantia",
  warranty_clauses: [
    "A garantia cobre defeitos de fabricação pelo período estabelecido a partir da data de emissão deste termo, conforme art. 26 do Código de Defesa do Consumidor (Lei 8.078/90).",
    "Para acionar a garantia, o cliente deverá apresentar este documento juntamente com comprovante de compra e identificação pessoal.",
    "A garantia não cobre danos causados por uso inadequado, queda, umidade, mau uso, tentativa de conserto por terceiros não autorizados ou desgaste natural do produto.",
    "O produto defeituoso será reparado, substituído por outro de mesma espécie, ou o valor será devolvido, a critério do fornecedor e conforme disponibilidade de estoque.",
    "Esta garantia é intransferível e válida somente para o comprador original identificado neste documento.",
  ],
  storefront: {
    checkout_mode: "whatsapp",
    reservation_minutes: 20,
    shipping_status: "coming_soon",
    payment_status: "coming_soon",
    catalog_title: "Todos os produtos",
    catalog_description: "",
    home_categories_title: "Explore a loja.",
    home_featured_title: "Seleção da loja.",
    show_whatsapp_widget: true,
    checkout_payment_methods: {
      pix: true,
      cash_on_delivery: false,
      card_on_delivery: false,
      mercadopago: false,
      asaas: false,
    },
    delivery: {
      pickup_enabled: true,
      delivery_enabled: false,
      cep_zones: [],
    },
  },
};

// ─── sub-components ──────────────────────────────────────────────────────────

function SectionHeader({
  title,
  subtitle,
}: {
  title: string;
  subtitle?: string;
}) {
  return (
    <div className="pb-3 border-b border-slate-100 mb-4">
      <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      {subtitle && <p className="text-[11px] text-slate-500 mt-1">{subtitle}</p>}
    </div>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label className="ds-label">{label}</label>
      {children}
      {hint && <p className="text-[11px] text-slate-500">{hint}</p>}
    </div>
  );
}

function TextInput({
  value,
  onChange,
  placeholder,
  type = "text",
  mono = false,
  className = "",
  autoComplete = "off",
  name,
  readOnly = false,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
  mono?: boolean;
  className?: string;
  autoComplete?: string;
  name?: string;
  readOnly?: boolean;
}) {
  return (
    <Input
      readOnly={readOnly}
      type={type}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      autoComplete={autoComplete}
      name={name}
      autoCorrect="off"
      autoCapitalize="off"
      spellCheck={false}
      data-lpignore="true"
      data-1p-ignore="true"
      className={cn(mono && "font-mono", readOnly && "bg-slate-50 text-slate-500 cursor-not-allowed", className)}
    />
  );
}

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: string;
}) {
  return <Switch checked={checked} onCheckedChange={onChange} label={label} />;
}

function SaveButton({
  onClick,
  label = "Guardar Alterações",
  className = "",
}: {
  onClick: () => void;
  label?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "pt-4 border-t border-slate-100 flex flex-wrap justify-end gap-2",
        className,
      )}
    >
      <Button onClick={onClick} iconLeft={<Save size={14} />}>
        {label}
      </Button>
    </div>
  );
}

/** Aba por segmento: só envolve em Tabs quando `enabled` (modo Minha Loja). */
function StoreTabsFrame({
  enabled,
  items,
  value,
  onChange,
  children,
}: {
  enabled: boolean;
  items: readonly { id: string; icon: React.ElementType; label: string }[];
  value: string;
  onChange: (id: string) => void;
  children: React.ReactNode;
}) {
  if (!enabled) return <>{children}</>;
  return (
    <Tabs<string>
      items={items}
      value={value}
      onChange={onChange}
      label="Configuração da loja"
      className="space-y-4"
    >
      {children}
    </Tabs>
  );
}

// ─── nav groups ──────────────────────────────────────────────────────────────

const NAV = [
  {
    group: "Sistema",
    desc: "Configurações do painel admin",
    color: "text-slate-400",
    items: [
      { id: "terminal", icon: Terminal, label: "Maquininha (API)" },
      { id: "card_fees", icon: Landmark, label: "Maquininha & Taxas" },
      { id: "fiscal", icon: FileCheck, label: "Dados Fiscais" },
      { id: "crediario", icon: Percent, label: "Crediário & Juros" },
      {
        id: "service_checklists",
        icon: ClipboardList,
        label: "Checklists de OS",
      },
      { id: "glass_cutting", icon: Ruler, label: "Vidraçaria (peças e corte)" },
      { id: "cash_session", icon: Wallet, label: "Controle de Caixa" },
      { id: "receipts", icon: FileCheck, label: "Notinhas e Comprovantes" },
      { id: "preferences", icon: Settings2, label: "Preferências do Painel" },
      { id: "security", icon: Shield, label: "Segurança" },
      { id: "users", icon: Users, label: "Time & Acessos" },
      { id: "desktop", icon: Monitor, label: "App Desktop PDV" },
      { id: "email_connection", icon: Mail, label: "Conectar E-mail" },
      { id: "email_reports", icon: Mail, label: "Relatórios por Email" },
    ],
  },
];

const PAY_TYPE_TABS = [
  { id: "credit", label: "Crédito", icon: CreditCard },
  { id: "debit", label: "Débito", icon: Smartphone },
  { id: "pix", label: "PIX", icon: Zap },
] as const;
type PayType = (typeof PAY_TYPE_TABS)[number]["id"];

const STORE_CONFIGURATION_ITEMS = [
  { id: "identity", icon: Store, label: "Identidade & Dados" },
  { id: "design", icon: Palette, label: "Layout, Tema & Modelos" },
  {
    id: "storefront",
    icon: ShoppingCart,
    label: "Checkout, Entrega & Integrações",
  },
  { id: "social", icon: Share2, label: "Canais Sociais" },
  { id: "hours", icon: Clock, label: "Horários da Loja" },
  { id: "payments", icon: CreditCard, label: "Pagamentos & Políticas" },
  { id: "warranty", icon: FileCheck, label: "Termos de Garantia" },
  { id: "fiscal", icon: FileCheck, label: "Dados Fiscais" },
];

const SETTING_META: Record<
  string,
  { description: string; icon: string; iconBg: string; border: string }
> = {
  receipts: {
    description: "Avisos e mensagens no rodapé das vendas",
    icon: "text-violet-600",
    iconBg: "bg-violet-50",
    border: "hover:border-violet-200",
  },
  identity: {
    description: "Dados e apresentação da sua loja",
    icon: "text-[#ed670e]",
    iconBg: "bg-orange-50",
    border: "hover:border-orange-200",
  },
  design: {
    description: "Tema, cores e modelos da vitrine",
    icon: "text-violet-600",
    iconBg: "bg-violet-50",
    border: "hover:border-violet-200",
  },
  storefront: {
    description: "Carrinho, reserva de estoque e próximos passos de checkout",
    icon: "text-orange-600",
    iconBg: "bg-orange-50",
    border: "hover:border-orange-200",
  },
  social: {
    description: "Redes, contatos e canais de venda",
    icon: "text-cyan-600",
    iconBg: "bg-cyan-50",
    border: "hover:border-cyan-200",
  },
  hours: {
    description: "Horários exibidos para seus clientes",
    icon: "text-amber-600",
    iconBg: "bg-amber-50",
    border: "hover:border-amber-200",
  },
  payments: {
    description: "Formas de pagamento e políticas",
    icon: "text-emerald-600",
    iconBg: "bg-emerald-50",
    border: "hover:border-emerald-200",
  },
  card_fees: {
    description: "Taxas e regras da maquininha",
    icon: "text-indigo-600",
    iconBg: "bg-indigo-50",
    border: "hover:border-indigo-200",
  },
  crediario: {
    description: "Parcelas, prazos e juros",
    icon: "text-rose-600",
    iconBg: "bg-rose-50",
    border: "hover:border-rose-200",
  },
  warranty: {
    description: "Termos entregues com seus produtos",
    icon: "text-orange-600",
    iconBg: "bg-orange-50",
    border: "hover:border-orange-200",
  },
  glass_cutting: {
    description: "Vidros, espessuras, perfis e sangria padrão",
    icon: "text-cyan-600",
    iconBg: "bg-cyan-50",
    border: "hover:border-cyan-200",
  },
  service_checklists: {
    description: "Etapas padrão para ordens de serviço",
    icon: "text-sky-600",
    iconBg: "bg-sky-50",
    border: "hover:border-sky-200",
  },
  fiscal: {
    description: "Informações fiscais e emissão",
    icon: "text-blue-600",
    iconBg: "bg-blue-50",
    border: "hover:border-blue-200",
  },
  terminal: {
    description: "Integração e credenciais do terminal",
    icon: "text-orange-600",
    iconBg: "bg-orange-50",
    border: "hover:border-orange-200",
  },
  cash_session: {
    description: "Abertura, fechamento e regras de caixa",
    icon: "text-emerald-600",
    iconBg: "bg-emerald-50",
    border: "hover:border-emerald-200",
  },
  preferences: {
    description: "Preferências de uso do painel",
    icon: "text-blue-600",
    iconBg: "bg-blue-50",
    border: "hover:border-blue-200",
  },
  security: {
    description: "Proteção, acesso e senha",
    icon: "text-violet-600",
    iconBg: "bg-violet-50",
    border: "hover:border-violet-200",
  },
  users: {
    description: "Equipe, cargos e permissões",
    icon: "text-sky-600",
    iconBg: "bg-sky-50",
    border: "hover:border-sky-200",
  },
  desktop: {
    description: "Instalação e terminais do PDV",
    icon: "text-indigo-600",
    iconBg: "bg-indigo-50",
    border: "hover:border-indigo-200",
  },
  email_connection: {
    description: "E-mail da loja para documentos dos clientes",
    icon: "text-cyan-600",
    iconBg: "bg-cyan-50",
    border: "hover:border-cyan-200",
  },
  email_reports: {
    description: "Envio automático de relatórios",
    icon: "text-rose-600",
    iconBg: "bg-rose-50",
    border: "hover:border-rose-200",
  },
};

type EmailProvider =
  "gmail" | "outlook" | "hotmail" | "yahoo" | "icloud" | "custom";

const EMAIL_PROVIDERS: {
  id: EmailProvider;
  label: string;
  host: string;
  port: string;
  secure: boolean;
  guideUrl: string;
  guideLabel: string;
}[] = [
  {
    id: "gmail",
    label: "Gmail",
    host: "smtp.gmail.com",
    port: "465",
    secure: true,
    guideUrl: "https://myaccount.google.com/apppasswords",
    guideLabel: "Abrir senhas de app do Google",
  },
  {
    id: "outlook",
    label: "Outlook.com",
    host: "smtp-mail.outlook.com",
    port: "587",
    secure: false,
    guideUrl: "https://account.microsoft.com/security",
    guideLabel: "Abrir segurança da conta Microsoft",
  },
  {
    id: "hotmail",
    label: "Hotmail / Live",
    host: "smtp-mail.outlook.com",
    port: "587",
    secure: false,
    guideUrl: "https://account.microsoft.com/security",
    guideLabel: "Abrir segurança da conta Microsoft",
  },
  {
    id: "yahoo",
    label: "Yahoo Mail",
    host: "smtp.mail.yahoo.com",
    port: "465",
    secure: true,
    guideUrl: "https://login.yahoo.com/account/security",
    guideLabel: "Abrir segurança da conta Yahoo",
  },
  {
    id: "icloud",
    label: "iCloud Mail",
    host: "smtp.mail.me.com",
    port: "587",
    secure: false,
    guideUrl: "https://account.apple.com/",
    guideLabel: "Abrir conta Apple",
  },
  {
    id: "custom",
    label: "Outro / e-mail profissional",
    host: "",
    port: "587",
    secure: false,
    guideUrl: "",
    guideLabel: "",
  },
];

// ─── TeamSection ─────────────────────────────────────────────────────────────

type TeamMember = {
  id: number;
  name: string;
  email: string;
  phone?: string | null;
  nickname?: string | null;
  role: string;
  created_at: string;
};
type MemberForm = {
  name: string;
  email: string;
  password: string;
  role: string;
  phone: string;
  nickname: string;
  showPass: boolean;
};
type PermissionOption = { key: string; label: string };
type PermissionOptions = {
  menus: PermissionOption[];
  stages: PermissionOption[];
};

const ROLE_META: Record<
  string,
  {
    label: string;
    color: string;
    bg: string;
    icon: React.ReactNode;
    desc: string;
  }
> = {
  admin: {
    label: "Admin",
    color: "#2563eb",
    bg: "#eff6ff",
    icon: <Shield size={12} />,
    desc: "Acesso total ao painel",
  },
  staff: {
    label: "Atendente",
    color: "#059669",
    bg: "#ecfdf5",
    icon: <User size={12} />,
    desc: "Pedidos, clientes, catálogo, estoque e categorias",
  },
  pdv: {
    label: "Operador PDV",
    color: "#d97706",
    bg: "#fffbeb",
    icon: <ShoppingCart size={12} />,
    desc: "Acesso somente ao PDV",
  },
};

const TEAM_FORM_TABS = [
  { id: "dados", label: "Dados", icon: User },
  { id: "acesso", label: "Acesso", icon: Shield },
] as const;
type TeamFormTab = (typeof TEAM_FORM_TABS)[number]["id"];

function TeamSection() {
  const toast = useToast();
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [formTab, setFormTab] = useState<TeamFormTab>("dados");
  const [saving, setSaving] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TeamMember | null>(null);
  const [form, setForm] = useState<MemberForm>({
    name: "",
    email: "",
    password: "",
    role: "staff",
    phone: "",
    nickname: "",
    showPass: false,
  });

  const [permOptions, setPermOptions] = useState<PermissionOptions>({
    menus: [],
    stages: [],
  });
  const [selectedMenus, setSelectedMenus] = useState<string[]>([]);
  const [selectedStages, setSelectedStages] = useState<string[]>([]);
  const [savingPerms, setSavingPerms] = useState(false);

  const token = localStorage.getItem("token");
  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/team", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) setMembers(await res.json());
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    fetch("/api/team/permission-options", {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) setPermOptions(data);
      });
  }, [token]);

  const openCreate = () => {
    setFormTab("dados");
    setEditId(null);
    setForm({
      name: "",
      email: "",
      password: "",
      role: "staff",
      phone: "",
      nickname: "",
      showPass: false,
    });
    setSelectedMenus([]);
    setSelectedStages([]);
    setShowForm(true);
  };

  const openEdit = async (m: TeamMember) => {
    setFormTab("dados");
    setEditId(m.id);
    setForm({
      name: m.name,
      email: m.email.endsWith("@sem-email.boxsys.invalid") ? "" : m.email,
      password: "",
      role: m.role,
      phone: m.phone || "",
      nickname: m.nickname || "",
      showPass: false,
    });
    setSelectedMenus([]);
    setSelectedStages([]);
    setShowForm(true);

    if (m.role !== "admin") {
      const res = await fetch(`/api/team/${m.id}/permissions`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setSelectedMenus(data.menus ?? []);
        setSelectedStages(data.stages ?? []);
      }
    }
  };

  const toggleMenu = (key: string) => {
    setSelectedMenus((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  };
  const toggleStage = (key: string) => {
    setSelectedStages((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  };

  const savePermissions = async (memberId: number) => {
    setSavingPerms(true);
    try {
      const res = await fetch(`/api/team/${memberId}/permissions`, {
        method: "PUT",
        headers,
        body: JSON.stringify({ menus: selectedMenus, stages: selectedStages }),
      });
      if (!res.ok) {
        const data = await res.json();
        toast.error(data.error || "Erro ao salvar permissões.");
      }
    } finally {
      setSavingPerms(false);
    }
  };

  const handleSave = async () => {
    if (!form.name.trim() || (!form.email.trim() && !form.nickname.trim())) {
      toast.error("Informe o nome e o e-mail ou o nick (login).");
      return;
    }
    if (!editId && !form.password) {
      toast.error("Senha é obrigatória para novo membro.");
      return;
    }

    setSaving(true);
    try {
      const body: Record<string, string> = {
        name: form.name,
        email: form.email,
        role: form.role,
        phone: form.phone,
        nickname: form.nickname,
      };
      if (form.password) body.password = form.password;

      const res = await fetch(editId ? `/api/team/${editId}` : "/api/team", {
        method: editId ? "PATCH" : "POST",
        headers,
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (res.ok) {
        if (form.role !== "admin") {
          await savePermissions(editId ?? data.id);
        }
        toast.success(
          editId ? "Membro atualizado!" : "Membro criado com sucesso!",
        );
        setShowForm(false);
        load();
      } else {
        toast.error(data.error || "Erro ao salvar.");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    setDeletingId(id);
    try {
      const res = await fetch(`/api/team/${id}`, { method: "DELETE", headers });
      if (res.ok) {
        toast.success("Membro removido.");
        setMembers((ms) => ms.filter((m) => m.id !== id));
        setDeleteTarget(null);
      } else {
        const data = await res.json();
        toast.error(data.error || "Erro ao remover.");
      }
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Time & Acessos"
        subtitle="Gerencie quem tem acesso ao painel e ao PDV"
      />

      {/* Role legend */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {Object.entries(ROLE_META).map(([key, meta]) => (
          <div
            key={key}
            className="flex items-start gap-3 p-3 rounded-lg border border-slate-200 bg-white"
          >
            <div
              className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
              style={{ backgroundColor: meta.bg, color: meta.color }}
            >
              {meta.icon}
            </div>
            <div>
              <p
                className="text-[11px] font-semibold"
                style={{ color: meta.color }}
              >
                {meta.label}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5 font-medium leading-relaxed">
                {meta.desc}
              </p>
            </div>
          </div>
        ))}
      </div>

      {/* Members list */}
      <ContentCard padding="none" className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-3 border-b border-slate-100">
          <div className="flex flex-wrap items-center gap-2">
            <Users size={15} className="text-slate-400" />
            <p className="text-[11px] font-semibold text-slate-700">
              Membros
            </p>
            <Badge size="sm">{members.length}</Badge>
          </div>
          <Button onClick={openCreate} size="sm" iconLeft={<UserPlus size={14} />}>
            Adicionar
          </Button>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 size={20} className="animate-spin text-slate-300" />
          </div>
        ) : members.length === 0 ? (
          <EmptyState icon={Users} title="Nenhum membro cadastrado" />
        ) : (
          <div className="divide-y divide-slate-50">
            {members.map((m) => {
              const meta = ROLE_META[m.role] ?? ROLE_META.staff;
              return (
                <div
                  key={m.id}
                  className="flex flex-wrap items-center gap-3 px-3 py-2.5 hover:bg-slate-50/60 transition-colors"
                >
                  <div
                    className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 text-sm font-semibold"
                    style={{ backgroundColor: meta.bg, color: meta.color }}
                  >
                    {m.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[12px] font-semibold text-slate-800 leading-tight truncate">
                      {m.name}
                    </p>
                    <p className="text-[11px] text-slate-400 font-medium truncate">
                      {m.email.endsWith("@sem-email.boxsys.invalid") ? (m.nickname ? `Login: ${m.nickname}` : "Sem e-mail") : m.email}
                    </p>
                  </div>
                  <span
                    className="shrink-0 inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full"
                    style={{ backgroundColor: meta.bg, color: meta.color }}
                  >
                    {meta.icon} {meta.label}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    <IconButton onClick={() => openEdit(m)} aria-label="Editar usuário" variant="ghost" size="xs">
                      <Edit2 size={13} />
                    </IconButton>
                    <IconButton onClick={() => setDeleteTarget(m)} disabled={deletingId === m.id} aria-label="Remover usuário" variant="danger" size="xs">
                      {deletingId === m.id ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <Trash2 size={13} />
                      )}
                    </IconButton>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </ContentCard>

      {/* PDV info banner */}
      <Alert variant="warning" title="Operadores PDV">
        Usuários com perfil <strong>Operador PDV</strong> são direcionados
        automaticamente para o terminal de vendas ao fazer login. Eles não têm
        acesso ao painel administrativo.
      </Alert>

      {/* Modal: criar/editar membro */}
      <Modal
        open={showForm}
        onClose={() => setShowForm(false)}
        title={editId ? "Editar membro" : "Novo membro"}
        subtitle={editId ? "Atualizar dados de acesso" : "Adicionar ao time"}
        size="md"
        footer={
          <ModalFooter>
            <Button variant="ghost" size="sm" onClick={() => setShowForm(false)}>
              Cancelar
            </Button>
            <Button
              size="sm"
              onClick={handleSave}
              loading={saving || savingPerms}
              iconLeft={<Save size={14} />}
            >
              {editId ? "Salvar" : "Criar"}
            </Button>
          </ModalFooter>
        }
      >
        <Tabs<TeamFormTab>
          items={TEAM_FORM_TABS}
          value={formTab}
          onChange={setFormTab}
          label="Cadastro do membro"
        >
          {formTab === "dados" && (
            <div className="space-y-3">
              <Input
                label="Nome"
                type="text"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="Nome completo"
              />
              <Input
                label="E-mail (opcional se tiver nick)"
                type="email"
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="email@exemplo.com"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  label="Telefone"
                  type="text"
                  value={form.phone}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, phone: e.target.value }))
                  }
                  placeholder="(00) 00000-0000"
                />
                <Input
                  label="Nick (login alternativo)"
                  type="text"
                  value={form.nickname}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, nickname: e.target.value }))
                  }
                  placeholder="Ex: eduardo"
                />
              </div>
              <Input
                label={editId ? "Senha (deixe em branco para manter)" : "Senha"}
                type={form.showPass ? "text" : "password"}
                value={form.password}
                onChange={(e) =>
                  setForm((f) => ({ ...f, password: e.target.value }))
                }
                placeholder={editId ? "Nova senha (opcional)" : "Senha de acesso"}
                iconRight={
                  <IconButton
                    type="button"
                    onClick={() =>
                      setForm((f) => ({ ...f, showPass: !f.showPass }))
                    }
                    aria-label="Mostrar ou ocultar senha"
                    variant="ghost"
                    size="xs"
                  >
                    {form.showPass ? <EyeOff size={14} /> : <Eye size={14} />}
                  </IconButton>
                }
              />
            </div>
          )}

          {formTab === "acesso" && (
            <div className="space-y-4">
              <div>
                <label className="ds-label block mb-2">Perfil de acesso</label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {Object.entries(ROLE_META).map(([key, meta]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, role: key }))}
                      className={cn(
                        "flex flex-col items-center gap-1.5 p-3 rounded-lg border transition-all text-center",
                        form.role === key
                          ? "border-current"
                          : "border-slate-200 hover:border-slate-300 bg-white",
                      )}
                      style={
                        form.role === key
                          ? { borderColor: meta.color, backgroundColor: meta.bg }
                          : {}
                      }
                    >
                      <div
                        className="w-7 h-7 rounded-lg flex items-center justify-center"
                        style={{ backgroundColor: meta.bg, color: meta.color }}
                      >
                        {meta.icon}
                      </div>
                      <p
                        className="text-[11px] font-medium leading-tight"
                        style={{
                          color: form.role === key ? meta.color : undefined,
                        }}
                      >
                        {meta.label}
                      </p>
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-slate-500 mt-2">
                  {ROLE_META[form.role]?.desc}
                </p>
              </div>

              {/* Permissões individuais — admin já tem acesso total, não precisa marcar nada */}
              {form.role !== "admin" ? (
                <div className="border-t border-slate-100 pt-3 space-y-4">
                  <div>
                    <label className="ds-label block mb-2">
                      Menus que este usuário pode acessar
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {permOptions.menus.map((opt) => (
                        <label
                          key={opt.key}
                          className="flex items-center gap-2 text-xs text-slate-600 px-2 py-1.5 rounded-lg hover:bg-slate-50 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={selectedMenus.includes(opt.key)}
                            onChange={() => toggleMenu(opt.key)}
                            className="h-4 w-4 accent-blue-600"
                          />
                          {opt.label}
                        </label>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="ds-label block mb-2">
                      Etapas de Orçamento/OS que pode mover
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {permOptions.stages.map((opt) => (
                        <label
                          key={opt.key}
                          className="flex items-center gap-2 text-xs text-slate-600 px-2 py-1.5 rounded-lg hover:bg-slate-50 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={selectedStages.includes(opt.key)}
                            onChange={() => toggleStage(opt.key)}
                            className="h-4 w-4 accent-blue-600"
                          />
                          {opt.label}
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <Alert variant="info">
                  Administradores têm acesso total ao painel.
                </Alert>
              )}
            </div>
          )}
        </Tabs>
      </Modal>

      {/* Modal: confirmar exclusão */}
      <ConfirmModal
        isOpen={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        variant="danger"
        loading={deletingId === deleteTarget?.id}
        title="Remover membro?"
        message={`Remover "${deleteTarget?.name ?? ""}" do time? Este usuário perderá o acesso ao painel imediatamente. Esta ação não pode ser desfeita.`}
        confirmLabel="Remover membro"
      />
    </div>
  );
}

// ─── main component ──────────────────────────────────────────────────────────

export default function Settings({
  storeMode = false,
}: {
  storeMode?: boolean;
}) {
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  // tab ativa sincronizada com ?tab=xxx na URL — ausente = mostra a grade de seções
  const requestedTab = searchParams.get("tab");
  const storeTabs = STORE_CONFIGURATION_ITEMS.map((item) => item.id);
  const active = storeMode
    ? storeTabs.includes(requestedTab || "")
      ? requestedTab
      : "storefront"
    : requestedTab;
  const setActive = useCallback(
    (id: string) => {
      setSearchParams(
        (prev) => {
          const n = new URLSearchParams(prev);
          n.set("tab", id);
          return n;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );
  const goToGrid = useCallback(() => {
    if (storeMode) {
      navigate("/admin/minha-loja");
      return;
    }
    setSearchParams(
      (prev) => {
        const n = new URLSearchParams(prev);
        n.delete("tab");
        return n;
      },
      { replace: true },
    );
  }, [navigate, setSearchParams, storeMode]);

  useEffect(() => {
    if (
      !storeMode &&
      STORE_CONFIGURATION_ITEMS.some((item) => item.id === requestedTab)
    ) {
      navigate(`/admin/minha-loja/configurar?tab=${requestedTab}`, {
        replace: true,
      });
    }
  }, [navigate, requestedTab, storeMode]);

  // sub-tab de maquininha sincronizada com ?payType=xxx
  const activePayType = (searchParams.get("payType") ?? "credit") as PayType;
  const setActivePayType = useCallback(
    (id: PayType) => {
      setSearchParams(
        (prev) => {
          const n = new URLSearchParams(prev);
          n.set("payType", id);
          return n;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const [tenant, setTenant] = useState<Partial<Tenant> | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [cepLoading, setCepLoading] = useState(false);
  const [logoUploading, setLogoUploading] = useState(false);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const [bannerUploading, setBannerUploading] = useState(false);
  const bannerInputRef = useRef<HTMLInputElement>(null);
  const [certUploading, setCertUploading] = useState(false);
  const [certPassword, setCertPassword] = useState("");
  const [certError, setCertError] = useState<string | null>(null);
  const [certInfo, setCertInfo] = useState<{
    subjectName: string;
    validUntil: string;
  } | null>(null);
  const [certFile, setCertFile] = useState<File | null>(null);
  const certInputRef = useRef<HTMLInputElement>(null);
  // Validade do certificado já configurado (o upload só devolvia isso na hora de enviar).
  const [certValidity, setCertValidity] = useState<{ validUntil: string; daysLeft: number; expired: boolean; subjectName: string | null } | null>(null);
  useEffect(() => {
    if (!tenant?.nfce_cert_configured) { setCertValidity(null); return; }
    fetch("/api/tenant/nfce-certificate", { headers: API_HEADERS() })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.configured && d.readable && d.validUntil) {
          setCertValidity({ validUntil: d.validUntil, daysLeft: d.daysLeft, expired: !!d.expired, subjectName: d.subjectName ?? null });
        } else setCertValidity(null);
      })
      .catch(() => setCertValidity(null));
  }, [tenant?.nfce_cert_configured]);
  const [testingNfse, setTestingNfse] = useState(false);
  const [numberingEdit, setNumberingEdit] = useState(false);
  const [ibgeLoading, setIbgeLoading] = useState(false);
  const [ibgeMsg, setIbgeMsg] = useState<string | null>(null);
  const [ibgeCity, setIbgeCity] = useState("");
  const [ibgeUf, setIbgeUf] = useState("");
  const [ibgeMatches, setIbgeMatches] = useState<{ nome: string; codigo: string; uf: string }[]>([]);
  const [nfseTestResult, setNfseTestResult] = useState<{
    success: boolean;
    status?: string;
    rejection_reason?: string | null;
    chave_acesso?: string | null;
  } | null>(null);
  // system prefs (stored in UserPreference)
  const [panelTheme, setPanelTheme] = useState<"light" | "dark">("light");
  const [modelCategory, setModelCategory] = useState("Todos");
  const [lowStockAlert, setLowStockAlert] = useState(5);
  const [panelLang, setPanelLang] = useState("pt-BR");
  const [printerSize, setPrinterSize] = useState<"58mm" | "80mm" | "A4">(
    "58mm",
  );
  const [thermalCols, setThermalColsState] = useState<"42" | "32">(() => String(getReceiptCols()) === "32" ? "32" : "42");
  const setThermalCols = (v: "42" | "32") => { setThermalColsState(v); setReceiptCols(Number(v)); };
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushSaving, setPushSaving] = useState(false);
  const [storePaymentGateways, setStorePaymentGateways] = useState<
    Array<{
      provider: "mercadopago" | "asaas";
      enabled: boolean;
      environment: "sandbox" | "production";
      connected: boolean;
      managed?: boolean;
      fee_percent?: number | null;
      rules?: { discount?: { value: number; type: "FIXED" | "PERCENTAGE"; days: number }; interest?: { percent: number }; fine?: { percent: number } } | null;
    }>
  >([]);
  const [gatewayTokens, setGatewayTokens] = useState<Record<string, string>>(
    {},
  );
  const [gatewaySaving, setGatewaySaving] = useState<string | null>(null);
  const [asaasOwnToken, setAsaasOwnToken] = useState(false);

  // password fields
  const [newPass, setNewPass] = useState("");
  const [confirmPass, setConfirmPass] = useState("");

  // card fees state
  const DEFAULT_CARD_FEES: CardFees = {
    visa: [2.5, 3.0, 3.5, 4.0, 4.5, 5.0, 0, 0, 0, 0, 0, 0],
    master: [2.5, 3.0, 3.5, 4.0, 4.5, 5.0, 0, 0, 0, 0, 0, 0],
    elo: [2.8, 3.3, 3.8, 4.3, 4.8, 5.3, 0, 0, 0, 0, 0, 0],
    amex: [3.0, 3.5, 4.0, 4.5, 5.0, 5.5, 0, 0, 0, 0, 0, 0],
    hiper: [2.7, 3.2, 3.7, 4.2, 4.7, 5.2, 0, 0, 0, 0, 0, 0],
    other: [2.5, 3.0, 3.5, 4.0, 4.5, 5.0, 0, 0, 0, 0, 0, 0],
  };
  const [cardFees, setCardFees] = useState<CardFees>(DEFAULT_CARD_FEES);
  const [passFeeToCustomer, setPassFeeToCustomer] = useState(false);
  const [maxInstallments, setMaxInstallments] = useState(12);
  // Bandeiras habilitadas: { visa: true, master: true, ... }
  const [enabledBrands, setEnabledBrands] = useState<Record<string, boolean>>({
    visa: true,
    master: true,
    elo: true,
    amex: true,
    hiper: true,
    other: true,
  });
  // Crédito sem juros até N parcelas (0 = sem corte): da parcela N+1 em diante a taxa da máquina vai para o cliente
  const [interestFreeInstallments, setInterestFreeInstallments] = useState(0);
  // Repasse de taxa por método: { credit: false, debit: false, pix: false }
  const [passFeeByMethod, setPassFeeByMethod] = useState<
    Record<string, boolean>
  >({
    credit: false,
    debit: false,
    pix: false,
  });

  // ── Crediário: juros configurável sobre parcela em atraso ───────────────────
  const [crediarioInterestRate, setCrediarioInterestRate] = useState(0);
  const [crediarioGraceDays, setCrediarioGraceDays] = useState(0);
  const [returnDeadlineDays, setReturnDeadlineDays] = useState(30);
  const [savingCrediario, setSavingCrediario] = useState(false);

  // ── Relatórios automáticos por email (semanal/mensal) ────────────────────────
  const [weeklyReportEnabled, setWeeklyReportEnabled] = useState(false);
  const [monthlyReportEnabled, setMonthlyReportEnabled] = useState(false);
  const [reportRecipientEmails, setReportRecipientEmails] = useState<string[]>(
    [],
  );
  const [savedReportRecipientEmails, setSavedReportRecipientEmails] = useState<
    string[]
  >([]);
  const [newReportEmail, setNewReportEmail] = useState("");
  const [savingReports, setSavingReports] = useState(false);
  const [sendingReportNow, setSendingReportNow] = useState<
    "weekly" | "monthly" | null
  >(null);
  const [adminEmails, setAdminEmails] = useState<string[]>([]);
  const hasUnsavedReportRecipients =
    JSON.stringify(reportRecipientEmails) !==
    JSON.stringify(savedReportRecipientEmails);

  // ── E-mail próprio da loja: usado nos documentos enviados aos clientes ──────
  const [emailProvider, setEmailProvider] = useState<EmailProvider>("gmail");
  const [storeEmail, setStoreEmail] = useState("");
  const [emailAppPassword, setEmailAppPassword] = useState("");
  const [emailFromName, setEmailFromName] = useState("");
  const [emailSmtpHost, setEmailSmtpHost] = useState("smtp.gmail.com");
  const [emailSmtpPort, setEmailSmtpPort] = useState("465");
  const [emailSmtpSecure, setEmailSmtpSecure] = useState(true);
  const [emailConnectionConfigured, setEmailConnectionConfigured] =
    useState(false);
  const [emailSenderMode, setEmailSenderMode] = useState<"own" | "system">("system");
  const [savingEmailSenderMode, setSavingEmailSenderMode] = useState(false);
  const [savingEmailConnection, setSavingEmailConnection] = useState(false);
  const [testingEmailConnection, setTestingEmailConnection] = useState(false);

  // ── Terminal (maquininha API) ────────────────────────────────────────────────
  type TerminalProvider =
    "rede" | "stone" | "mercadopago" | "cielo" | "pagseguro";
  const TERMINAL_PROVIDERS: {
    id: TerminalProvider;
    label: string;
    color: string;
  }[] = [
    { id: "rede", label: "Rede (Itaú)", color: "#FF6200" },
    { id: "stone", label: "Stone", color: "#00A868" },
    { id: "mercadopago", label: "Mercado Pago", color: "#009EE3" },
    { id: "cielo", label: "Cielo", color: "#00AEEF" },
    { id: "pagseguro", label: "PagBank", color: "#F7971C" },
  ];
  // Cada provider expõe um conjunto diferente de campos de credencial —
  // a chave é o nome salvo em terminal_config.credentials, lido pelo provider correspondente.
  const TERMINAL_CREDENTIAL_FIELDS: Record<
    TerminalProvider,
    { key: string; label: string; placeholder: string; secret: boolean }[]
  > = {
    rede: [
      {
        key: "clientId",
        label: "Client ID (PV)",
        placeholder: "Ex: 48152954",
        secret: false,
      },
      {
        key: "clientSecret",
        label: "Client Secret (Token)",
        placeholder: "Cole o token gerado no portal do desenvolvedor",
        secret: true,
      },
    ],
    stone: [
      {
        key: "secretKey",
        label: "Chave Secreta (SK)",
        placeholder: "sk_...",
        secret: true,
      },
      {
        key: "serviceRefererName",
        label: "ID do Parceiro (ServiceRefererName)",
        placeholder: "Fornecido pela Stone no credenciamento",
        secret: false,
      },
      {
        key: "deviceSerialNumber",
        label: "Número de Série da Maquininha",
        placeholder: "Ex: 6C568971",
        secret: false,
      },
    ],
    mercadopago: [
      {
        key: "accessToken",
        label: "Access Token",
        placeholder: "APP_USR-... (gerado no painel de desenvolvedores)",
        secret: true,
      },
      {
        key: "deviceId",
        label: "Device ID (Maquininha Point)",
        placeholder: "Ex: PAX_A910__SMART0000...",
        secret: false,
      },
    ],
    cielo: [
      {
        key: "merchantId",
        label: "Merchant ID",
        placeholder: "Merchant ID Cielo",
        secret: false,
      },
      {
        key: "merchantKey",
        label: "Merchant Key",
        placeholder: "Merchant Key Cielo",
        secret: true,
      },
    ],
    pagseguro: [
      {
        key: "token",
        label: "Token de API",
        placeholder: "Token gerado no painel PagBank",
        secret: true,
      },
    ],
  };
  const [terminalProvider, setTerminalProvider] =
    useState<TerminalProvider>("rede");
  const [terminalSandbox, setTerminalSandbox] = useState(true);
  const [terminalCredentials, setTerminalCredentials] = useState<
    Record<string, string>
  >({});
  const [terminalPingStatus, setTerminalPingStatus] = useState<
    "idle" | "loading" | "ok" | "fail"
  >("idle");
  const [terminalSaving, setTerminalSaving] = useState(false);

  useEffect(() => {
    fetch("/api/tenant", { headers: API_HEADERS() })
      .then((r) => r.json())
      .then((d) => {
        setTenant(d);
        if (d?.card_fees) setCardFees(d.card_fees);
        if (d?.pass_fee_to_customer !== undefined)
          setPassFeeToCustomer(Boolean(d.pass_fee_to_customer));
        if (d?.max_installments) setMaxInstallments(Number(d.max_installments));
        if (d?.enabled_brands)
          setEnabledBrands(d.enabled_brands as Record<string, boolean>);
        if (d?.pass_fee_by_method)
          setPassFeeByMethod(d.pass_fee_by_method as Record<string, boolean>);
        setInterestFreeInstallments(Number(d?.interest_free_installments) || 0);
        if (d?.crediario_interest_rate !== undefined)
          setCrediarioInterestRate(Number(d.crediario_interest_rate));
        if (d?.crediario_grace_days !== undefined)
          setCrediarioGraceDays(Number(d.crediario_grace_days));
        if (
          d?.return_deadline_days !== undefined &&
          d.return_deadline_days !== null
        )
          setReturnDeadlineDays(Number(d.return_deadline_days));
        if (d?.weekly_report_enabled !== undefined)
          setWeeklyReportEnabled(Boolean(d.weekly_report_enabled));
        if (d?.monthly_report_enabled !== undefined)
          setMonthlyReportEnabled(Boolean(d.monthly_report_enabled));
        if (Array.isArray(d?.report_recipient_emails)) {
          setReportRecipientEmails(d.report_recipient_emails);
          setSavedReportRecipientEmails(d.report_recipient_emails);
        }
        setEmailSenderMode(d?.email_sender_mode === "own" ? "own" : "system");
        if (d?.email_connection) {
          const connection = d.email_connection;
          const provider = EMAIL_PROVIDERS.some(
            (item) => item.id === connection.provider,
          )
            ? (connection.provider as EmailProvider)
            : "custom";
          setEmailProvider(provider);
          setStoreEmail(connection.email || "");
          setEmailFromName(connection.from_name || "");
          setEmailSmtpHost(connection.host || "");
          setEmailSmtpPort(String(connection.port || ""));
          setEmailSmtpSecure(Boolean(connection.secure));
          setEmailConnectionConfigured(Boolean(connection.configured));
        }
        setLoading(false);
      });

    fetch("/api/team", { headers: API_HEADERS() })
      .then((r) => r.json())
      .then((d) => {
        if (!Array.isArray(d)) return;
        setAdminEmails(
          d
            .filter((u: any) => u.role === "admin" && u.email)
            .map((u: any) => u.email),
        );
      })
      .catch(() => {
        /* lista de admins é só informativa */
      });

    fetch("/api/terminals/config", { headers: API_HEADERS() })
      .then((r) => r.json())
      .then((cfg) => {
        if (!cfg) return;
        if (cfg.provider) setTerminalProvider(cfg.provider as TerminalProvider);
        if (cfg.sandbox !== undefined) setTerminalSandbox(Boolean(cfg.sandbox));
        if (cfg.credentials)
          setTerminalCredentials(cfg.credentials as Record<string, string>);
      })
      .catch(() => {
        /* terminal config optional */
      });

    fetch("/api/tenant/payment-gateways", { headers: API_HEADERS() })
      .then((r) => (r.ok ? r.json() : []))
      .then((gateways) => {
        if (Array.isArray(gateways)) setStorePaymentGateways(gateways);
      })
      .catch(() => {
        /* checkout ainda pode funcionar com meios manuais */
      });

    // load panel prefs
    Promise.all([
      fetch("/api/preferences/panel_theme", { headers: API_HEADERS() }).then(
        (r) => r.json(),
      ),
      fetch("/api/preferences/low_stock_alert", {
        headers: API_HEADERS(),
      }).then((r) => r.json()),
      fetch("/api/preferences/panel_lang", { headers: API_HEADERS() }).then(
        (r) => r.json(),
      ),
      fetch("/api/preferences/receipt_printer_size", { headers: API_HEADERS() })
        .then((r) => r.json())
        .catch(() => null),
      fetch("/api/preferences/push_notifications_enabled", {
        headers: API_HEADERS(),
      })
        .then((r) => r.json())
        .catch(() => null),
    ])
      .then(([theme, alert, lang, printer, pushPref]) => {
        if (theme) setPanelTheme(theme as "light" | "dark");
        if (alert !== null) setLowStockAlert(Number(alert));
        if (lang) setPanelLang(lang as string);
        if (printer) setPrinterSize(printer as "58mm" | "80mm" | "A4");
        if (pushPref) setPushEnabled(Boolean(pushPref));
      })
      .catch(() => {
        /* prefs optional */
      });
  }, []);

  const setT = useCallback(
    (patch: Partial<Tenant>) => setTenant((prev) => ({ ...prev, ...patch })),
    [],
  );

  // Ao digitar um CNPJ (14 dígitos) consulta a Receita: traz razão social, CNAE e regime (Simples/MEI) e mostra a
  // situação cadastral. Empresa inativa só avisa — nada é bloqueado. A inscrição estadual não vem da Receita.
  const tenantCnpj = useCnpjLookup((d) => {
    const c = d.cnae_code.replace(/\D/g, "");
    setT({
      ...(d.legal_name ? { razao_social: d.legal_name } : {}),
      ...(c.length === 7 ? { cnae_fiscal: `${c.slice(0, 4)}-${c[4]}/${c.slice(5)}` } : {}),
      ...(d.suggested_tax_regime ? { tax_regime: d.suggested_tax_regime as Tenant["tax_regime"], crt: 1 } : {}),
    });
  });

  const hours = (tenant?.business_hours ?? DEFAULT_HOURS) as BusinessHours;
  const payments = (tenant?.payment_methods ??
    DEFAULT_PAYMENTS) as PaymentMethods;
  const policies = (tenant?.policies ?? DEFAULT_POLICIES) as StorePolicies;

  const showSaved = () => {
    refreshFiscalDocs(); // telas abertas (Pedidos, Notas Fiscais, O.S.) passam a refletir os documentos escolhidos
    setSaved(true);
    toast.success("Configurações salvas com sucesso!");
    setTimeout(() => setSaved(false), 2500);
  };

  const handleSaveTenant = async () => {
    setSaving(true);
    try {
      const nextTenant = { ...tenant, policies: sanitizeStorefrontHeadings(tenant?.policies) };
      const res = await fetch("/api/tenant", {
        method: "PUT",
        headers: API_HEADERS(),
        body: JSON.stringify(nextTenant),
      });
      if (res.ok) {
        setPdvDisabled((nextTenant.payment_methods as { pdv_disabled?: string[] } | null | undefined)?.pdv_disabled);
        setTenant(prev => prev?.policies === tenant?.policies ? { ...prev, policies: nextTenant.policies } : prev);
        showSaved();
      }
    } finally {
      setSaving(false);
    }
  };

  const reloadStorePaymentGateways = () => {
    fetch("/api/tenant/payment-gateways", { headers: API_HEADERS() })
      .then((r) => (r.ok ? r.json() : []))
      .then((gateways) => {
        if (Array.isArray(gateways)) setStorePaymentGateways(gateways);
      })
      .catch(() => {});
  };

  const saveStorePaymentGateway = async (
    provider: "mercadopago" | "asaas",
    enabled: boolean,
    environment: "sandbox" | "production",
  ) => {
    setGatewaySaving(provider);
    try {
      const response = await fetch(`/api/tenant/payment-gateways/${provider}`, {
        method: "PUT",
        headers: API_HEADERS(),
        body: JSON.stringify({
          enabled,
          environment,
          access_token: gatewayTokens[provider] || undefined,
        }),
      });
      const gateway = await response.json();
      if (!response.ok)
        throw new Error(gateway?.error || "Não foi possível conectar a conta.");
      setStorePaymentGateways((current) => [
        ...current.filter((item) => item.provider !== provider),
        gateway,
      ]);
      setGatewayTokens((current) => ({ ...current, [provider]: "" }));
      if (enabled && !gateway.connected) {
        toast.error(
          "Cole o token da conta da loja antes de ativar o checkout.",
        );
      } else {
        toast.success(
          gateway.connected
            ? "Conta de recebimento salva."
            : "Integração desativada.",
        );
      }
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Não foi possível salvar a integração.",
      );
    } finally {
      setGatewaySaving(null);
    }
  };

  // Descobre o código IBGE: sem parâmetros usa o CNPJ da loja; com cidade/UF faz a busca manual.
  const handleLookupIbge = async (manual = false) => {
    setIbgeLoading(true);
    setIbgeMsg(null);
    setIbgeMatches([]);
    try {
      const qs = manual ? `?cidade=${encodeURIComponent(ibgeCity)}&uf=${encodeURIComponent(ibgeUf)}` : "";
      const res = await fetch(`/api/nfse/municipio${qs}`, { headers: API_HEADERS() });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setIbgeMsg(data?.error || "Não foi possível descobrir o município.");
        return;
      }
      if (data.codigo) {
        setT({ nfse_codigo_municipio: String(data.codigo) });
        setIbgeMsg(`Preenchido: ${data.municipio ?? ""}${data.uf ? "/" + data.uf : ""} — ${data.codigo}. Confira e salve.`);
      } else if (Array.isArray(data.matches)) {
        setIbgeMatches(data.matches);
        setIbgeMsg("Escolha o município:");
      }
    } catch {
      setIbgeMsg("Erro de conexão ao consultar o município.");
    } finally {
      setIbgeLoading(false);
    }
  };

  const handleTestNfse = async () => {
    setTestingNfse(true);
    setNfseTestResult(null);
    try {
      const res = await fetch("/api/nfse/test", {
        method: "POST",
        headers: API_HEADERS(),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data?.error || "Erro ao testar emissão.");
        return;
      }
      setNfseTestResult(data);
      if (data.success)
        toast.success("Nota de teste autorizada em homologação!");
      else toast.error("Nota de teste rejeitada — veja o motivo abaixo.");
    } catch {
      toast.error("Erro de conexão ao testar emissão.");
    } finally {
      setTestingNfse(false);
    }
  };

  const handleSavePrefs = async () => {
    setSaving(true);
    try {
      await Promise.all([
        fetch("/api/preferences/panel_theme", {
          method: "PUT",
          headers: API_HEADERS(),
          body: JSON.stringify({ value: panelTheme }),
        }),
        fetch("/api/preferences/low_stock_alert", {
          method: "PUT",
          headers: API_HEADERS(),
          body: JSON.stringify({ value: lowStockAlert }),
        }),
        fetch("/api/preferences/panel_lang", {
          method: "PUT",
          headers: API_HEADERS(),
          body: JSON.stringify({ value: panelLang }),
        }),
        fetch("/api/preferences/receipt_printer_size", {
          method: "PUT",
          headers: API_HEADERS(),
          body: JSON.stringify({ value: printerSize }),
        }),
      ]);
      showSaved();
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async () => {
    if (!newPass || newPass !== confirmPass) {
      alert("As senhas não coincidem ou estão vazias.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: API_HEADERS(),
        body: JSON.stringify({ password: newPass }),
      });
      if (res.ok) {
        showSaved();
        setNewPass("");
        setConfirmPass("");
      } else alert("Erro ao alterar senha.");
    } finally {
      setSaving(false);
    }
  };

  const maskDocument = (raw: string) => {
    const d = raw.replace(/\D/g, "").slice(0, 14);
    if (d.length <= 11) {
      // CPF: 000.000.000-00
      return d
        .replace(/(\d{3})(\d)/, "$1.$2")
        .replace(/(\d{3})(\d)/, "$1.$2")
        .replace(/(\d{3})(\d{1,2})$/, "$1-$2");
    }
    // CNPJ: 00.000.000/0001-00
    return d
      .replace(/(\d{2})(\d)/, "$1.$2")
      .replace(/(\d{3})(\d)/, "$1.$2")
      .replace(/(\d{3})(\d)/, "$1/$2")
      .replace(/(\d{4})(\d{1,2})$/, "$1-$2");
  };

  const handleLogoUpload = async (file: File) => {
    setLogoUploading(true);
    try {
      const form = new FormData();
      form.append("image", file);
      const res = await fetch("/api/upload/logo", {
        method: "POST",
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
        body: form,
      });
      if (res.ok) {
        const { url } = await res.json();
        // Atualiza state e persiste imediatamente no banco
        setTenant((prev) => {
          const updated = { ...prev, logo_url: url };
          fetch("/api/tenant", {
            method: "PUT",
            headers: API_HEADERS(),
            body: JSON.stringify(updated),
          })
            .then(() => showSaved())
            .catch(() => {});
          return updated;
        });
      }
    } finally {
      setLogoUploading(false);
    }
  };

  const handleBannerUpload = async (file: File) => {
    setBannerUploading(true);
    try {
      const form = new FormData();
      form.append("image", file);
      const res = await fetch("/api/upload/banner", {
        method: "POST",
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
        body: form,
      });
      if (res.ok) {
        const { url } = await res.json();
        setTenant((prev) => {
          const updated = { ...prev, banner_url: url };
          fetch("/api/tenant", {
            method: "PUT",
            headers: API_HEADERS(),
            body: JSON.stringify(updated),
          })
            .then(() => showSaved())
            .catch(() => {});
          return updated;
        });
      }
    } finally {
      setBannerUploading(false);
    }
  };

  const handleTogglePush = async (next: boolean) => {
    setPushSaving(true);
    try {
      const token = localStorage.getItem("token") || "";
      if (next) {
        await subscribeToPush(token);
      } else {
        await unsubscribeFromPush(token);
      }
      await fetch("/api/preferences/push_notifications_enabled", {
        method: "PUT",
        headers: API_HEADERS(),
        body: JSON.stringify({ value: next }),
      });
      setPushEnabled(next);
      showSaved();
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Falha ao configurar notificações push",
      );
    } finally {
      setPushSaving(false);
    }
  };

  const handleCertUpload = async () => {
    if (!certFile) {
      setCertError("Selecione o arquivo .pfx/.p12 do certificado");
      return;
    }
    if (!certPassword) {
      setCertError("Informe a senha do certificado antes de enviar o arquivo");
      return;
    }
    setCertUploading(true);
    setCertError(null);
    try {
      const form = new FormData();
      form.append("certificate", certFile);
      form.append("password", certPassword);
      const res = await fetch("/api/tenant/nfce-certificate", {
        method: "POST",
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
        body: form,
      });
      const data = await res.json();
      if (!res.ok) {
        setCertError(data.error ?? "Falha ao enviar certificado");
        return;
      }
      setCertInfo({
        subjectName: data.subjectName,
        validUntil: data.validUntil,
      });
      setCertPassword("");
      setCertFile(null);
      setTenant((prev) =>
        prev ? { ...prev, nfce_cert_configured: true } : prev,
      );
      showSaved();
    } catch {
      setCertError("Falha de conexão ao enviar certificado");
    } finally {
      setCertUploading(false);
    }
  };

  const handleCertRemove = async () => {
    setCertUploading(true);
    setCertError(null);
    try {
      const res = await fetch("/api/tenant/nfce-certificate", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
      });
      if (res.ok) {
        setCertInfo(null);
        setTenant((prev) =>
          prev ? { ...prev, nfce_cert_configured: false } : prev,
        );
        showSaved();
      }
    } finally {
      setCertUploading(false);
    }
  };

  const handleLookupCEP = async () => {
    const raw = (tenant?.address_zip ?? "").replace(/\D/g, "");
    if (raw.length !== 8) return;
    setCepLoading(true);
    try {
      const res = await fetch(`https://viacep.com.br/ws/${raw}/json/`);
      const d = await res.json();
      if (!d.erro) {
        setT({
          address_street: d.logradouro ?? "",
          address_district: d.bairro ?? "",
          address_city: d.localidade ?? "",
          address_state: d.uf ?? "",
          address_zip: raw,
        });
      }
    } catch {
      // silent
    } finally {
      setCepLoading(false);
    }
  };

  const handleSaveCardFees = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/tenant", {
        method: "PUT",
        headers: API_HEADERS(),
        body: JSON.stringify({
          card_fees: cardFees,
          pass_fee_to_customer: passFeeToCustomer,
          max_installments: maxInstallments,
          enabled_brands: enabledBrands,
          pass_fee_by_method: passFeeByMethod,
          interest_free_installments: interestFreeInstallments,
        }),
      });
      if (res.ok) {
        toast.success("Taxas salvas com sucesso!");
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error("Erro ao salvar:" + (err?.error ?? res.status));
      }
    } catch {
      toast.error("Erro de conexão ao salvar taxas.");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCrediario = async () => {
    setSavingCrediario(true);
    try {
      const res = await fetch("/api/tenant", {
        method: "PUT",
        headers: API_HEADERS(),
        body: JSON.stringify({
          crediario_interest_rate: crediarioInterestRate,
          crediario_grace_days: crediarioGraceDays,
          return_deadline_days: returnDeadlineDays,
        }),
      });
      if (res.ok) {
        toast.success("Configurações de crediário salvas!");
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error("Erro ao salvar:" + (err?.error ?? res.status));
      }
    } catch {
      toast.error("Erro de conexão ao salvar configurações de crediário.");
    } finally {
      setSavingCrediario(false);
    }
  };

  const handleSaveReports = async () => {
    setSavingReports(true);
    try {
      const res = await fetch("/api/tenant", {
        method: "PUT",
        headers: API_HEADERS(),
        body: JSON.stringify({
          weekly_report_enabled: weeklyReportEnabled,
          monthly_report_enabled: monthlyReportEnabled,
          report_recipient_emails: reportRecipientEmails,
        }),
      });
      if (res.ok) {
        toast.success("Configurações de relatórios salvas!");
        setSavedReportRecipientEmails(reportRecipientEmails);
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error("Erro ao salvar:" + (err?.error ?? res.status));
      }
    } catch {
      toast.error("Erro de conexão ao salvar configurações de relatórios.");
    } finally {
      setSavingReports(false);
    }
  };

  const handleSendReportNow = async (kind: "weekly" | "monthly") => {
    if (reportRecipientEmails.length === 0) {
      toast.error("Adicione ao menos um email destinatário antes de enviar.");
      return;
    }
    setSendingReportNow(kind);
    try {
      const res = await fetch("/api/tenant/send-report-now", {
        method: "POST",
        headers: API_HEADERS(),
        body: JSON.stringify({ kind }),
      });
      if (res.ok) {
        toast.success(
          `Relatório ${kind === "weekly" ? "semanal" : "mensal"} enviado!`,
        );
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error("Erro ao enviar:" + (err?.error ?? res.status));
      }
    } catch {
      toast.error("Erro de conexão ao enviar relatório.");
    } finally {
      setSendingReportNow(null);
    }
  };

  const addReportEmail = () => {
    const trimmed = newReportEmail.trim();
    if (!trimmed || !/^\S+@\S+\.\S+$/.test(trimmed)) {
      toast.error("Informe um email válido.");
      return;
    }
    if (reportRecipientEmails.includes(trimmed)) {
      toast.error("Esse email já está na lista.");
      return;
    }
    setReportRecipientEmails((prev) => [...prev, trimmed]);
    setNewReportEmail("");
  };

  const removeReportEmail = (email: string) =>
    setReportRecipientEmails((prev) => prev.filter((e) => e !== email));

  const selectEmailProvider = (provider: EmailProvider) => {
    const option = EMAIL_PROVIDERS.find((item) => item.id === provider)!;
    setEmailProvider(provider);
    setEmailSmtpHost(option.host);
    setEmailSmtpPort(option.port);
    setEmailSmtpSecure(option.secure);
  };

  const handleSaveEmailConnection = async () => {
    if (!/^\S+@\S+\.\S+$/.test(storeEmail.trim())) {
      toast.error("Informe o e-mail que será usado para enviar os documentos.");
      return;
    }
    if (!emailConnectionConfigured && !emailAppPassword.trim()) {
      toast.error(
        "Informe a senha de aplicativo gerada pelo seu provedor de e-mail.",
      );
      return;
    }
    if (
      emailProvider === "custom" &&
      (!emailSmtpHost.trim() || !emailSmtpPort.trim())
    ) {
      toast.error(
        "Informe o servidor SMTP e a porta do seu e-mail profissional.",
      );
      return;
    }

    setSavingEmailConnection(true);
    try {
      const res = await fetch("/api/tenant", {
        method: "PUT",
        headers: API_HEADERS(),
        body: JSON.stringify({
          email_connection: {
            provider: emailProvider,
            email: storeEmail.trim(),
            password: emailAppPassword,
            from_name: emailFromName.trim(),
            host: emailSmtpHost.trim(),
            port: Number(emailSmtpPort),
            secure: emailSmtpSecure,
          },
          // Conta própria e envio pelo sistema são exclusivos: salvar a conta ativa o modo "own".
          email_sender_mode: "own",
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast.error(
          data?.error || "Não foi possível salvar a conexão de e-mail.",
        );
        return;
      }
      setEmailConnectionConfigured(true);
      setEmailSenderMode("own");
      setEmailAppPassword("");
      toast.success("E-mail da loja salvo. Agora faça o teste de envio.");
    } catch {
      toast.error("Erro de conexão ao salvar o e-mail da loja.");
    } finally {
      setSavingEmailConnection(false);
    }
  };

  const handleToggleSystemEmail = async (enabled: boolean) => {
    const mode = enabled ? "system" : "own";
    setSavingEmailSenderMode(true);
    try {
      const res = await fetch("/api/tenant", {
        method: "PUT",
        headers: API_HEADERS(),
        body: JSON.stringify({ email_sender_mode: mode }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast.error(data?.error || "Não foi possível alterar a forma de envio dos e-mails.");
        return;
      }
      setEmailSenderMode(mode);
      toast.success(
        enabled
          ? "Os e-mails passarão a ser enviados pelo sistema (contato@boxsys.com.br)."
          : emailConnectionConfigured
            ? "Os e-mails voltarão a ser enviados pela conta de e-mail da loja."
            : "Envio pelo sistema desativado. Conecte um e-mail da loja para continuar enviando documentos.",
      );
    } catch {
      toast.error("Erro de conexão ao alterar a forma de envio dos e-mails.");
    } finally {
      setSavingEmailSenderMode(false);
    }
  };

  const handleTestEmailConnection = async () => {
    setTestingEmailConnection(true);
    try {
      const res = await fetch("/api/tenant/email-connection/test", {
        method: "POST",
        headers: API_HEADERS(),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast.error(data?.error || "A conexão não pôde ser confirmada.");
        return;
      }
      toast.success(
        "Conexão confirmada! Enviamos um e-mail de teste para a conta da loja.",
      );
    } catch {
      toast.error("Erro de conexão ao testar o e-mail da loja.");
    } finally {
      setTestingEmailConnection(false);
    }
  };

  const handleDisconnectEmail = async () => {
    if (
      !window.confirm(
        "Desconectar este e-mail? Os próximos documentos não poderão ser enviados por esta conta.",
      )
    )
      return;
    setSavingEmailConnection(true);
    try {
      const res = await fetch("/api/tenant", {
        method: "PUT",
        headers: API_HEADERS(),
        body: JSON.stringify({ email_connection: null }),
      });
      if (!res.ok) throw new Error();
      setEmailConnectionConfigured(false);
      setEmailAppPassword("");
      toast.success("E-mail da loja desconectado.");
    } catch {
      toast.error("Não foi possível desconectar o e-mail da loja.");
    } finally {
      setSavingEmailConnection(false);
    }
  };

  const terminalFieldsMissing = () =>
    TERMINAL_CREDENTIAL_FIELDS[terminalProvider].some(
      (f) => !terminalCredentials[f.key],
    );

  const handleSaveTerminal = async () => {
    if (terminalFieldsMissing()) {
      toast.error("Preencha todas as credenciais do provedor selecionado.");
      return;
    }
    setTerminalSaving(true);
    try {
      const res = await fetch("/api/terminals/config", {
        method: "PUT",
        headers: API_HEADERS(),
        body: JSON.stringify({
          provider: terminalProvider,
          sandbox: terminalSandbox,
          credentials: terminalCredentials,
        }),
      });
      if (res.ok) toast.success("Configuração de maquininha salva!");
      else toast.error("Erro ao salvar configuração.");
    } catch {
      toast.error("Erro de conexão.");
    } finally {
      setTerminalSaving(false);
    }
  };

  const handlePingTerminal = async () => {
    setTerminalPingStatus("loading");
    try {
      const res = await fetch("/api/terminals/ping", {
        method: "POST",
        headers: API_HEADERS(),
        body: JSON.stringify({
          provider: terminalProvider,
          sandbox: terminalSandbox,
          credentials: terminalCredentials,
        }),
      });
      const data = await res.json();
      setTerminalPingStatus(data.ok ? "ok" : "fail");
    } catch {
      setTerminalPingStatus("fail");
    }
  };

  const setFeeRate = (brand: string, installmentIdx: number, value: number) => {
    setCardFees((prev) => {
      const existing = prev[brand] ?? [];
      // expande o array se necessário
      const arr = [...existing];
      while (arr.length <= installmentIdx) arr.push(0);
      arr[installmentIdx] = value;
      return { ...prev, [brand]: arr };
    });
  };

  const setDebitRate = (brand: string, value: number) => {
    setCardFees((prev) => ({ ...prev, [`debit_${brand}`]: [value] }));
  };

  const setPixRate = (value: number) => {
    setCardFees((prev) => ({ ...prev, pix: [value] }));
  };

  const setHours = (
    day: string,
    patch: Partial<{ open: string; close: string; closed: boolean }>,
  ) =>
    setT({ business_hours: { ...hours, [day]: { ...hours[day], ...patch } } });

  const setPayment = (key: keyof PaymentMethods, val: boolean) =>
    setT({ payment_methods: { ...payments, [key]: val } });

  const setPolicies = (patch: Partial<StorePolicies>) =>
    setT({ policies: { ...policies, ...patch } });

  const handleSaveReceiptFooter = async () => {
    const config = readReceiptFooterConfig(policies);
    if (config.enabled && !config.message) {
      toast.error("Preencha a mensagem antes de ativar o rodapé.");
      return;
    }
    const nextPolicies = { ...policies, receipt_footer: config };
    setSaving(true);
    try {
      const response = await fetch("/api/tenant", { method: "PUT", headers: API_HEADERS(), body: JSON.stringify({ policies: nextPolicies }) });
      if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error?.error || "Não foi possível salvar o rodapé das notinhas.");
      }
      setTenant(prev => prev?.policies === tenant?.policies ? { ...prev, policies: nextPolicies } : prev);
      resetReceiptLogoCache();
      void syncReceiptLogoToDesktop();
      showSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível salvar o rodapé das notinhas.");
    } finally { setSaving(false); }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="animate-spin text-slate-300" size={28} />
      </div>
    );
  }

  // find active item label
  const allItems = NAV.flatMap((g) => g.items);
  const activeItem =
    allItems.find((i) => i.id === active) ||
    STORE_CONFIGURATION_ITEMS.find((item) => item.id === active);

  return (
    <PageWrapper>
    <div className="space-y-4">
      <SectionTitle
        icon={storeMode ? Store : Settings2}
        title={storeMode ? "Minha Loja" : "Configurações"}
        description={
          storeMode
            ? "Vitrine, catálogo, checkout e canais de venda"
            : active
              ? activeItem?.label
              : "Loja pública e sistema interno"
        }
        action={
          <div className="flex flex-wrap items-center gap-2">
            {(active || storeMode) && (
              <Button
                variant="outline"
                size="sm"
                onClick={goToGrid}
                iconLeft={<ChevronLeft size={14} />}
              >
                Voltar
              </Button>
            )}
            {saved && (
              <Badge color="success" dot>
                Salvo com sucesso
              </Badge>
            )}
          </div>
        }
      />

      {!active && (
        <div className="space-y-4">
          {NAV.map((group) => (
            <div key={group.group}>
              <div className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-1">
                <div
                  className={cn(
                    "flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white",
                    group.color,
                  )}
                >
                  <Globe size={13} />
                </div>
                <span
                  className={cn(
                    "text-[11px] font-semibold",
                    group.color,
                  )}
                >
                  {group.group}
                </span>
                <span className="text-[11px] text-slate-400 font-medium normal-case tracking-normal">
                  · {group.desc}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-3 min-[460px]:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                {group.items.map((item) => {
                  const meta = SETTING_META[item.id] ?? {
                    description: "Personalize esta área do sistema",
                    icon: "text-slate-600",
                    iconBg: "bg-slate-50",
                    border: "hover:border-slate-300",
                  };
                  // "Dados Fiscais" mora dentro de Minha Loja (STORE_CONFIGURATION_ITEMS) —
                  // o card aqui em Configurações é só um atalho de navegação direto pra lá,
                  // em vez de usar setActive (que acionaria o redirect automático do
                  // useEffect acima de um jeito mais abrupto/indireto).
                  const isStoreShortcut = STORE_CONFIGURATION_ITEMS.some(
                    (s) => s.id === item.id,
                  );
                  return (
                    <button
                      key={item.id}
                      onClick={() =>
                        isStoreShortcut
                          ? navigate(
                              `/admin/minha-loja/configurar?tab=${item.id}`,
                            )
                          : setActive(item.id)
                      }
                      className={cn(
                        "group relative flex min-h-[88px] cursor-pointer items-center gap-3 rounded-lg border border-slate-200 bg-white p-3 text-left transition-all",
                        meta.border,
                      )}
                    >
                      <div
                        className={cn(
                          "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg",
                          meta.iconBg,
                        )}
                      >
                        <item.icon
                          size={22}
                          strokeWidth={2.15}
                          className={meta.icon}
                        />
                      </div>
                      <div className="min-w-0 pr-5">
                        <span className="block text-[13px] font-semibold leading-tight text-slate-800">
                          {item.label}
                        </span>
                        <span className="mt-1 block text-[11px] leading-relaxed text-slate-500">
                          {meta.description}
                        </span>
                      </div>
                      <ChevronRight
                        size={16}
                        className="absolute right-4 text-slate-300 transition-all group-hover:translate-x-0.5 group-hover:text-[#297ed1]"
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {active && (
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="p-3 sm:p-4">
            <StoreTabsFrame
              enabled={storeMode}
              items={STORE_CONFIGURATION_ITEMS}
              value={active || ""}
              onChange={setActive}
            >
            {/* ── Identidade & Dados ──────────────────────────────────── */}
            {active === "identity" && (
              <div className="space-y-8">
                <SectionHeader
                  title="Identidade & Dados"
                  subtitle="Informações básicas da sua loja exibidas para os clientes e usadas nas notas"
                />

                {/* Logo */}
                <div className="space-y-3">
                  <p className="text-[11px] font-semibold text-slate-700 border-l-4 border-blue-500 pl-3">
                    Logo do Estabelecimento
                  </p>
                  <div className="flex items-start gap-5">
                    {/* preview */}
                    <div
                      className="w-24 h-24 rounded-lg border border-dashed border-slate-200 bg-slate-50 flex items-center justify-center shrink-0 overflow-hidden cursor-pointer hover:border-blue-400 transition-colors relative group"
                      onClick={() => logoInputRef.current?.click()}
                    >
                      {tenant?.logo_url ? (
                        <>
                          <img
                            src={tenant.logo_url}
                            alt="Logo"
                            className="w-full h-full object-contain p-1"
                          />
                          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center rounded-lg">
                            <Upload size={20} className="text-white" />
                          </div>
                        </>
                      ) : (
                        <div className="flex flex-col items-center gap-1 text-slate-300">
                          {logoUploading ? (
                            <Loader2 size={24} className="animate-spin" />
                          ) : (
                            <>
                              <Image size={24} />
                              <span className="text-[11px] font-semibold">
                                Clique
                              </span>
                            </>
                          )}
                        </div>
                      )}
                    </div>

                    {/* ações */}
                    <div className="flex-1 space-y-3">
                      <div>
                        <p className="text-[11px] font-semibold text-slate-400 px-1 mb-2">
                          Arquivo de Imagem
                        </p>
                        <Button onClick={() => logoInputRef.current?.click()} disabled={logoUploading} variant="primary" size="sm">
                          {logoUploading ? (
                            <>
                              <Loader2 size={13} className="animate-spin" />{" "}
                              Enviando...
                            </>
                          ) : (
                            <>
                              <Upload size={13} strokeWidth={2.5} /> Selecionar
                              arquivo
                            </>
                          )}
                        </Button>
                        <p className="text-[11px] text-slate-400 font-medium px-1 mt-1.5">
                          PNG transparente recomendado · máx. 2 MB
                        </p>
                      </div>
                      {tenant?.logo_url && (
                        <Button onClick={() => setT({ logo_url: "" })} variant="ghost" size="xs" className="text-rose-600">
                          <X size={11} /> Remover logo
                        </Button>
                      )}
                    </div>

                    {/* input oculto */}
                    <input
                      ref={logoInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleLogoUpload(file);
                        e.target.value = "";
                      }}
                    />
                  </div>
                </div>

                {/* Dados básicos */}
                <div className="space-y-3">
                  <p className="text-[11px] font-semibold text-slate-700 border-l-4 border-blue-500 pl-3">
                    Dados da Empresa
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <Field label="Nome da Organização">
                      <TextInput
                        value={tenant?.name ?? ""}
                        onChange={(v) => setT({ name: v })}
                      />
                    </Field>
                    <Field
                      label="CPF / CNPJ"
                      hint="Será exibido nas notas fiscais"
                    >
                      <TextInput
                        value={tenant?.document ?? ""}
                        onChange={(v) => { const m = maskDocument(v); setT({ document: m }); void tenantCnpj.run(m); }}
                        placeholder="00.000.000/0001-00"
                        mono
                      />
                      <div className="mt-2"><CnpjStatusNotice loading={tenantCnpj.loading} info={tenantCnpj.info} error={tenantCnpj.error} /></div>
                    </Field>
                    <Field
                      label="WhatsApp de Vendas"
                      hint="Formato: 5511999999999"
                    >
                      <TextInput
                        value={tenant?.whatsapp ?? ""}
                        onChange={(v) => setT({ whatsapp: v })}
                        placeholder="5511999999999"
                        mono
                      />
                    </Field>
                    <Field label="Identificador Público (Slug)">
                      <Input
                        type="text"
                        addonLeft="/s/"
                        className="font-mono"
                        value={tenant?.slug ?? ""}
                        onChange={(e) => setT({ slug: e.target.value })}
                      />
                    </Field>
                  </div>
                </div>

                {/* Endereço estruturado */}
                <div className="space-y-3">
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
                    <p className="text-[11px] font-semibold text-slate-700 border-l-4 border-blue-500 pl-3">
                      Endereço / Sede
                    </p>
                    <div className="flex items-center gap-3 bg-slate-50 px-3 py-1.5 rounded-full border border-slate-100">
                      <span className="text-[11px] font-semibold text-slate-400">
                        Exibir no Site
                      </span>
                      <Toggle
                        checked={tenant?.show_address ?? true}
                        onChange={(v) => setT({ show_address: v })}
                      />
                    </div>
                  </div>

                  {/* CEP lookup */}
                  <div className="space-y-1.5">
                    <label className="ds-label">
                      CEP
                    </label>
                    <div className="flex gap-2">
                      <div className="flex-1">
                        <TextInput
                          value={tenant?.address_zip ?? ""}
                          onChange={(v) => setT({ address_zip: v })}
                          placeholder="00000-000"
                          mono
                        />
                      </div>
                      <Button onClick={handleLookupCEP} disabled={cepLoading} variant="primary" size="sm">
                        {cepLoading ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <Search size={13} strokeWidth={3} />
                        )}
                        Buscar CEP
                      </Button>
                    </div>
                    <p className="text-[11px] text-slate-400 font-medium px-1">
                      Digite o CEP para preencher o endereço automaticamente
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                    <div className="md:col-span-2">
                      <Field label="Logradouro (Rua / Av.)">
                        <TextInput
                          value={tenant?.address_street ?? ""}
                          onChange={(v) => setT({ address_street: v })}
                          placeholder="Rua das Flores"
                        />
                      </Field>
                    </div>
                    <Field label="Número">
                      <TextInput
                        value={tenant?.address_number ?? ""}
                        onChange={(v) => setT({ address_number: v })}
                        placeholder="123"
                      />
                    </Field>
                    <Field label="Complemento">
                      <TextInput
                        value={tenant?.address_complement ?? ""}
                        onChange={(v) => setT({ address_complement: v })}
                        placeholder="Sala 4, Bloco B..."
                      />
                    </Field>
                    <Field label="Bairro">
                      <TextInput
                        value={tenant?.address_district ?? ""}
                        onChange={(v) => setT({ address_district: v })}
                        placeholder="Centro"
                      />
                    </Field>
                    <Field label="Cidade">
                      <TextInput
                        value={tenant?.address_city ?? ""}
                        onChange={(v) => setT({ address_city: v })}
                        placeholder="São Paulo"
                      />
                    </Field>
                    <Field label="Estado (UF)">
                      <Select value={tenant?.address_state ?? ""} onChange={(e) =>
                          setT({ address_state: e.target.value })
                        }>
                        <option value="">UF</option>
                        {[
                          "AC",
                          "AL",
                          "AP",
                          "AM",
                          "BA",
                          "CE",
                          "DF",
                          "ES",
                          "GO",
                          "MA",
                          "MT",
                          "MS",
                          "MG",
                          "PA",
                          "PB",
                          "PR",
                          "PE",
                          "PI",
                          "RJ",
                          "RN",
                          "RS",
                          "RO",
                          "RR",
                          "SC",
                          "SP",
                          "SE",
                          "TO",
                        ].map((uf) => (
                          <option key={uf} value={uf}>
                            {uf}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  </div>
                </div>

                {/* Hero tagline */}
                <div>
                  <Field
                    label="Frase de Destaque (Home e Catálogo)"
                    hint="Título principal da loja pública. No modelo Essência, esta frase também aparece no topo do catálogo — preencha para a vitrine falar exatamente sobre o seu negócio."
                  >
                    <Textarea value={tenant?.hero_tagline ?? ""} onChange={(e) => setT({ hero_tagline: e.target.value })} placeholder="Ex: Peças e acessórios automotivos com entrega rápida e os melhores preços." className="h-20" />
                  </Field>
                </div>

                {/* About */}
                <div>
                  <Field
                    label="Manifesto da Marca (About)"
                    hint="Texto mais longo exibido na página Sobre da loja pública — diferente da Frase de Destaque, que aparece na Home"
                  >
                    <Textarea value={tenant?.about_text ?? ""} onChange={(e) => setT({ about_text: e.target.value })} placeholder="Descreva a essência do seu negócio..." className="h-36" />
                  </Field>
                </div>

                <SaveButton onClick={handleSaveTenant} />
              </div>
            )}

            {/* ── Dados Fiscais ───────────────────────────────────────── */}
            {active === "fiscal" && (
              <div className="space-y-8">
                <SectionHeader
                  title="Dados Fiscais"
                  subtitle="Informações usadas na emissão de NFC-e junto à SEFAZ-SP. Preencha com atenção — erros aqui geram rejeição das notas."
                />

                {/* documentos fiscais que a loja emite — as telas só mostram o que está ligado */}
                <div className="space-y-3">
                  <p className="text-[11px] font-semibold text-slate-700 border-l-4 border-blue-500 pl-3">Documentos fiscais que esta loja emite</p>
                  <p className="text-[11px] text-slate-400 font-medium -mt-1">
                    Ligue só o que a loja usa. O que estiver desligado some das telas de Pedidos, Notas Fiscais e Ordens de Serviço. Salve para valer.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {([
                      { key: "nfce", label: "NFC-e", hint: "Nota de balcão, para consumidor final (PDV)." },
                      { key: "nfe", label: "NF-e", hint: "Nota de mercadoria para empresa ou pessoa identificada (B2B)." },
                      { key: "nfse", label: "NFS-e", hint: "Nota de serviço, emitida pela prefeitura." },
                    ] as { key: keyof FiscalDocs; label: string; hint: string }[]).map(({ key, label, hint }) => {
                      const docs = fiscalDocsFromPolicies(policies);
                      const on = docs[key];
                      return (
                        <button
                          key={key}
                          type="button"
                          aria-pressed={on}
                          onClick={() => setT({ policies: { ...policies, fiscal_documents: { ...docs, [key]: !on } } as unknown as StorePolicies })}
                          className={cn(
                            "flex flex-col items-start gap-1 p-3 rounded-lg border text-left transition-all",
                            on ? "border-blue-500 bg-blue-50 text-blue-900" : "border-slate-200 bg-white text-slate-500 hover:border-slate-300",
                          )}
                        >
                          <span className="flex w-full items-center justify-between">
                            <span className="text-[13px] font-semibold">{label}</span>
                            <span className={cn("text-[10px] font-semibold rounded-full px-2 py-0.5", on ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-500")}>{on ? "Ligado" : "Desligado"}</span>
                          </span>
                          <span className="text-[11px] leading-snug font-medium opacity-80">{hint}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <IssuersCard />

                {/* Dados da empresa */}
                <div className="space-y-3">
                  <p className="text-[11px] font-semibold text-slate-700 border-l-4 border-blue-500 pl-3">
                    Dados da Empresa
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <Field
                      label="CPF / CNPJ"
                      hint="Identifica o emitente perante a SEFAZ — editável em Identidade & Dados"
                    >
                      <TextInput
                        value={tenant?.document ?? ""}
                        onChange={(v) => { const m = maskDocument(v); setT({ document: m }); void tenantCnpj.run(m); }}
                        placeholder="00.000.000/0001-00"
                        mono
                      />
                      <div className="mt-2"><CnpjStatusNotice loading={tenantCnpj.loading} info={tenantCnpj.info} error={tenantCnpj.error} /></div>
                    </Field>
                    <Field
                      label="Razão Social"
                      hint="Nome jurídico oficial, usado na tag xNome do XML"
                    >
                      <TextInput
                        value={tenant?.razao_social ?? ""}
                        onChange={(v) => setT({ razao_social: v })}
                        placeholder="Nome Empresarial Ltda"
                      />
                    </Field>
                    <Field label="CNAE Fiscal">
                      <TextInput
                        value={tenant?.cnae_fiscal ?? ""}
                        onChange={(v) => setT({ cnae_fiscal: v })}
                        placeholder="0000-0/00"
                        mono
                      />
                    </Field>
                    <Field label="Inscrição Estadual (IE)">
                      <TextInput
                        value={tenant?.inscricao_estadual ?? ""}
                        onChange={(v) => setT({ inscricao_estadual: v })}
                        placeholder="000.000.000.000"
                        mono
                      />
                    </Field>
                    <Field label="Inscrição Municipal (IM)" hint="Opcional">
                      <TextInput
                        value={tenant?.inscricao_municipal ?? ""}
                        onChange={(v) => setT({ inscricao_municipal: v })}
                        mono
                      />
                    </Field>
                  </div>
                </div>

                {/* Regime tributário */}
                <div className="space-y-3">
                  <p className="text-[11px] font-semibold text-slate-700 border-l-4 border-blue-500 pl-3">
                    Regime Tributário
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <Field
                      label="Regime"
                      hint="Define CRT no XML e se produtos usam CSOSN ou CST"
                    >
                      <Select value={tenant?.tax_regime ?? "simples_nacional"} onChange={(e) => {
                          const regime = e.target.value;
                          const crtByRegime: Record<string, number> = {
                            simples_nacional: 1,
                            simples_excesso: 2,
                            lucro_presumido: 3,
                            lucro_real: 3,
                          };
                          setT({
                            tax_regime: regime as Tenant["tax_regime"],
                            crt: crtByRegime[regime] ?? 1,
                          });
                        }}>
                        <option value="simples_nacional">
                          Simples Nacional
                        </option>
                        <option value="simples_excesso">
                          Simples Nacional – Excesso de Sublimite
                        </option>
                        <option value="lucro_presumido">Lucro Presumido</option>
                        <option value="lucro_real">Lucro Real</option>
                      </Select>
                    </Field>
                    <Field
                      label="CRT (Código de Regime Tributário)"
                      hint="Preenchido automaticamente pelo regime acima"
                    >
                      <TextInput
                        value={String(tenant?.crt ?? 1)}
                        onChange={() => {
                          /* derivado do regime */
                        }}
                        mono
                        className="opacity-60 pointer-events-none"
                      />
                    </Field>
                  </div>
                </div>

                {/* NFC-e */}
                <div className="space-y-3">
                  <p className="text-[11px] font-semibold text-slate-700 border-l-4 border-amber-500 pl-3">
                    NFC-e — Emissão
                  </p>
                  <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 flex items-start gap-2.5">
                    <AlertTriangle
                      size={15}
                      className="text-amber-500 shrink-0 mt-0.5"
                    />
                    <p className="text-[11px] font-semibold text-amber-700 leading-relaxed">
                      Ambiente "Homologação" emite notas de teste, sem validade
                      fiscal. Só troque para "Produção" quando tiver certificado
                      digital A1 e CSC de produção configurados.
                    </p>
                  </div>

                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3">
                    <p className="text-[11px] font-semibold text-slate-500">
                      Certificado Digital A1
                    </p>
                    {tenant?.nfce_cert_configured ? (
                      <>
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2 text-emerald-700">
                          <ShieldCheck size={15} />
                          <span className="text-[11px] font-semibold">
                            Certificado configurado
                            {certInfo ? ` — ${certInfo.subjectName}` : certValidity?.subjectName ? ` — ${certValidity.subjectName}` : ""}
                          </span>
                        </div>
                        <Button onClick={handleCertRemove} disabled={certUploading} variant="outline" size="sm" className="text-red-600 border-red-200 hover:bg-red-50">
                          {certUploading ? "Removendo…" : "Remover"}
                        </Button>
                      </div>
                      {certValidity && (
                        <p className={cn(
                          "rounded-lg border px-3 py-2 text-[11px] font-semibold",
                          certValidity.expired ? "border-red-200 bg-red-50 text-red-700"
                            : certValidity.daysLeft <= 30 ? "border-amber-200 bg-amber-50 text-amber-800"
                            : "border-emerald-200 bg-emerald-50 text-emerald-700",
                        )}>
                          {certValidity.expired
                            ? `Certificado VENCIDO em ${new Date(certValidity.validUntil).toLocaleDateString("pt-BR")}. Nenhuma nota fiscal será emitida até enviar um certificado novo.`
                            : certValidity.daysLeft <= 30
                              ? `Certificado vence em ${certValidity.daysLeft} dia(s), em ${new Date(certValidity.validUntil).toLocaleDateString("pt-BR")}. Providencie a renovação.`
                              : `Válido até ${new Date(certValidity.validUntil).toLocaleDateString("pt-BR")} (${certValidity.daysLeft} dias).`}
                        </p>
                      )}
                      </>
                    ) : (
                      <div className="space-y-2.5">
                        <p className="text-[11px] text-slate-500">
                          Envie o arquivo .pfx/.p12 do certificado A1 da loja e
                          a senha dele. É necessário para emitir NFC-e em
                          produção.
                        </p>

                        <div>
                          <label className="ds-label">
                            Arquivo do certificado
                          </label>
                          <input
                            ref={certInputRef}
                            type="file"
                            accept=".pfx,.p12"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) {
                                setCertFile(file);
                                setCertError(null);
                              }
                              e.target.value = "";
                            }}
                          />
                          <div className="flex items-center gap-2">
                            <Button onClick={() => certInputRef.current?.click()} disabled={certUploading} variant="outline" size="sm">
                              <Upload size={13} /> Selecionar Arquivo
                            </Button>
                            <span
                              className={cn(
                                "text-[11px] truncate",
                                certFile
                                  ? "text-slate-700 font-semibold"
                                  : "text-slate-400",
                              )}
                            >
                              {certFile
                                ? certFile.name
                                : "Nenhum arquivo selecionado"}
                            </span>
                          </div>
                        </div>

                        <div>
                          <label className="ds-label">
                            Senha do certificado
                          </label>
                          <div className="flex gap-2">
                            <Input type="password" value={certPassword} onChange={(e) => setCertPassword(e.target.value)} placeholder="Senha do certificado" wrapperClassName="flex-1" />
                            <Button onClick={handleCertUpload} disabled={
                                certUploading || !certPassword || !certFile
                              } variant="primary" size="md" className="shrink-0">
                              {certUploading
                                ? "Enviando…"
                                : "Enviar Certificado"}
                            </Button>
                          </div>
                        </div>

                        <A3CertificatePicker onDone={() => { setTenant((prev) => (prev ? { ...prev, nfce_cert_configured: true } : prev)); showSaved(); }} />

                        {certError && (
                          <p className="text-[11px] font-semibold text-red-600">
                            {certError}
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <Field label="Ambiente NFC-e">
                      <Select value={tenant?.nfce_environment ?? "homologacao"} onChange={(e) =>
                          setT({
                            nfce_environment: e.target
                              .value as Tenant["nfce_environment"],
                          })
                        }>
                        <option value="homologacao">Homologação (teste)</option>
                        <option value="producao">Produção</option>
                      </Select>
                    </Field>
                    <div />
                    <div className="md:col-span-2 flex justify-end">
                      <button
                        type="button"
                        onClick={() => setNumberingEdit((v) => !v)}
                        className="text-[11px] text-slate-400 hover:text-slate-600 hover:underline"
                      >
                        {numberingEdit ? "Ocultar numeração" : "Numeração das notas (avançado)"}
                      </button>
                    </div>
                    {numberingEdit && (
<Field label="Série">
                      <TextInput
                        value={String(tenant?.nfce_series ?? 1)}
                        onChange={(v) =>
                          setT({
                            nfce_series: Number(v.replace(/\D/g, "")) || 1,
                          })
                        }
                        mono
                      />
                    </Field>
)}
                    {numberingEdit && (
<Field
                      label="Próximo Número"
                      hint="Numeração sequencial da NFC-e — o sistema incrementa a cada nota"
                    >
                      <TextInput
                        value={String(tenant?.nfce_next_number ?? 1)}
                        onChange={(v) =>
                          setT({
                            nfce_next_number: Number(v.replace(/\D/g, "")) || 1,
                          })
                        }
                        mono
                      />
                    </Field>
)}
                    {numberingEdit && (
<Field label="NF-e · Série" hint="Série da NF-e (modelo 55), separada da NFC-e">
                      <TextInput
                        value={String(tenant?.nfe_series ?? 1)}
                        onChange={(v) => setT({ nfe_series: Number(v.replace(/\D/g, "")) || 1 })}
                        mono
                      />
                    </Field>
)}
                    {numberingEdit && (
<Field label="NF-e · Próximo Número" hint="Se a SEFAZ recusar com 'Duplicidade de NF-e' (539), coloque aqui o número seguinte ao da última NF-e emitida por outro sistema">
                      <TextInput
                        value={String(tenant?.nfe_next_number ?? 1)}
                        onChange={(v) => setT({ nfe_next_number: Number(v.replace(/\D/g, "")) || 1 })}
                        mono
                      />
                    </Field>
)}
                    <Field label="CSC ID">
                      <TextInput
                        value={tenant?.nfce_csc_id ?? ""}
                        onChange={(v) => setT({ nfce_csc_id: v })}
                        autoComplete="off"
                        mono
                      />
                    </Field>
                    <Field
                      label="CSC Token"
                      hint="Código de Segurança do Contribuinte"
                    >
                      <TextInput
                        value={tenant?.nfce_csc_token ?? ""}
                        onChange={(v) => setT({ nfce_csc_token: v })}
                        type="password"
                        autoComplete="new-password"
                        mono
                      />
                    </Field>
                  </div>
                </div>

                {/* NFS-e */}
                <div className="space-y-3">
                  <p className="text-[11px] font-semibold text-slate-700 border-l-4 border-violet-500 pl-3">
                    NFS-e — Emissão (Sistema Nacional)
                  </p>
                  <div className="bg-violet-50 border border-violet-200 rounded-lg px-4 py-3 flex items-start gap-2.5">
                    <AlertTriangle
                      size={15}
                      className="text-violet-500 shrink-0 mt-0.5"
                    />
                    <p className="text-[11px] font-semibold text-violet-700 leading-relaxed">
                      Emitida a partir da mão de obra/serviço de uma Ordem de
                      Serviço (peças continuam gerando NFC-e). Reaproveita o
                      mesmo certificado digital A1 configurado acima. Consulte o
                      código IBGE do seu município no site do IBGE.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <Field label="Ambiente NFS-e">
                      <Select value={tenant?.nfse_environment ?? "homologacao"} onChange={(e) =>
                          setT({
                            nfse_environment: e.target
                              .value as Tenant["nfse_environment"],
                          })
                        }>
                        <option value="homologacao">Homologação (teste)</option>
                        <option value="producao">Produção</option>
                      </Select>
                    </Field>
                    <div />
                    <Field
                      label="Código IBGE do Município"
                      hint="7 dígitos, ex: 3554003 (Tatuí/SP) — usado também na NFC-e"
                    >
                      <TextInput
                        value={tenant?.nfse_codigo_municipio ?? ""}
                        onChange={(v) =>
                          setT({
                            nfse_codigo_municipio: v
                              .replace(/\D/g, "")
                              .slice(0, 7),
                          })
                        }
                        mono
                      />
                      <div className="mt-2 space-y-2">
                        <button
                          type="button"
                          onClick={() => handleLookupIbge(false)}
                          disabled={ibgeLoading}
                          className="text-xs font-semibold text-blue-600 hover:underline disabled:opacity-50"
                        >
                          {ibgeLoading ? "Buscando…" : "Preencher automaticamente pelo CNPJ da loja"}
                        </button>
                        <div className="flex items-center gap-2">
                          <input
                            value={ibgeCity}
                            onChange={(e) => setIbgeCity(e.target.value)}
                            placeholder="Ou digite a cidade"
                            className="h-8 flex-1 rounded-lg border border-slate-200 px-2 text-xs outline-none focus:border-blue-400"
                          />
                          <input
                            value={ibgeUf}
                            onChange={(e) => setIbgeUf(e.target.value.toUpperCase().slice(0, 2))}
                            placeholder="UF"
                            className="h-8 w-12 rounded-lg border border-slate-200 px-2 text-center text-xs uppercase outline-none focus:border-blue-400"
                          />
                          <button
                            type="button"
                            onClick={() => handleLookupIbge(true)}
                            disabled={ibgeLoading || !ibgeCity.trim() || ibgeUf.length !== 2}
                            className="h-8 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                          >
                            Buscar
                          </button>
                        </div>
                        {ibgeMsg && <p className="text-xs text-slate-600">{ibgeMsg}</p>}
                        {ibgeMatches.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {ibgeMatches.map((m) => (
                              <button
                                key={m.codigo}
                                type="button"
                                onClick={() => {
                                  setT({ nfse_codigo_municipio: m.codigo });
                                  setIbgeMatches([]);
                                  setIbgeMsg(`Preenchido: ${m.nome}/${m.uf} — ${m.codigo}. Confira e salve.`);
                                }}
                                className="rounded-full border border-slate-200 px-3 py-1 text-xs hover:bg-slate-50"
                              >
                                {m.nome}/{m.uf} · {m.codigo}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </Field>
                    <Field
                      label="Inscrição Municipal (IM)"
                      hint="Opcional para alguns municípios"
                    >
                      <TextInput
                        value={tenant?.nfse_inscricao_municipal ?? ""}
                        onChange={(v) => setT({ nfse_inscricao_municipal: v })}
                        mono
                      />
                    </Field>
                    {numberingEdit && (
<Field label="Série">
                      <TextInput
                        value={String(tenant?.nfse_serie ?? 1)}
                        onChange={(v) =>
                          setT({
                            nfse_serie: Number(v.replace(/\D/g, "")) || 1,
                          })
                        }
                        mono
                      />
                    </Field>
)}
                    {numberingEdit && (
<Field
                      label="Próximo Número"
                      hint="Numeração sequencial da DPS/NFS-e"
                    >
                      <TextInput
                        value={String(tenant?.nfse_next_number ?? 1)}
                        onChange={(v) =>
                          setT({
                            nfse_next_number: Number(v.replace(/\D/g, "")) || 1,
                          })
                        }
                        mono
                      />
                    </Field>
)}
                  </div>

                  <div className="flex items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-lg px-4 py-3">
                    <div>
                      <p className="text-[11px] font-semibold text-slate-700">
                        Testar emissão em homologação
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Gera uma nota de teste de R$ 1,00 sempre em homologação
                        (nunca em produção), pra validar certificado, código do
                        município e comunicação com o governo sem precisar de
                        uma Ordem de Serviço real.
                      </p>
                    </div>
                    <Button onClick={handleTestNfse} disabled={testingNfse} variant="primary" size="sm">
                      {testingNfse ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : null}
                      {testingNfse ? "Testando..." : "Testar Emissão"}
                    </Button>
                  </div>

                  {nfseTestResult && (
                    <div
                      className={cn(
                        "rounded-lg border px-4 py-3",
                        nfseTestResult.success
                          ? "bg-emerald-50 border-emerald-200"
                          : "bg-red-50 border-red-200",
                      )}
                    >
                      <p
                        className={cn(
                          "text-[11px] font-semibold",
                          nfseTestResult.success
                            ? "text-emerald-700"
                            : "text-red-700",
                        )}
                      >
                        {nfseTestResult.success
                          ? "Autorizada ✓"
                          : `Falhou (${nfseTestResult.status ?? "erro"})`}
                      </p>
                      {nfseTestResult.chave_acesso && (
                        <p className="text-[11px] text-emerald-600 font-mono mt-1">
                          Chave: {nfseTestResult.chave_acesso}
                        </p>
                      )}
                      {nfseTestResult.rejection_reason && (
                        <p className="text-[11px] text-red-600 mt-1">
                          {nfseTestResult.rejection_reason}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                <SaveButton
                  onClick={handleSaveTenant}
                  label="Salvar Dados Fiscais"
                />
              </div>
            )}

            {/* ── Design e modelos ───────────────────────────────────── */}
            {active === "design" && (
              <div className="space-y-8">
                <SectionHeader
                  title="Design e Modelos"
                  subtitle="Escolha um visual pronto e personalize a aparência da sua loja pública"
                />

                {/* templates */}
                <div className="space-y-3">
                  <p className="text-[11px] font-semibold text-slate-700 border-l-4 border-blue-500 pl-3">
                    Aplicar Modelo Pronto
                  </p>
                  <p className="text-xs text-slate-500">
                    Selecione um modelo visual para definir o estilo da vitrine,
                    das cores e da sensação da sua loja.
                  </p>
                  <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
                    {["Todos", "Geral", "Óticas & Armações", "Moda", "Beleza", "Tecnologia", "Comércio", "Esportes & Fitness", "Casa & Construção", "Agro & Pet", "Auto & Ferramentas", "Infantil & Família", "Cultura & Lazer", "Sabores & Presentes", "Saúde & Hospitalar"].map((category) => (
                      <button key={category} type="button" onClick={() => setModelCategory(category)} className={cn("shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition-colors", modelCategory === category ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:text-blue-700")}>{category}</button>
                    ))}
                  </div>
                  <div className="flex gap-3 overflow-x-auto no-scrollbar pb-2 sm:grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 sm:overflow-visible sm:pb-0">
                    {(
                      [
                        {
                          id: "minimal",
                          name: "Minimalista",
                          tag: "Clean & Moderno",
                          desc: "Visual limpo para destacar seus produtos e imagens.",
                          color: "#2563eb",
                          bg: "#f8fafc",
                          cardBg: "#fff",
                          textColor: "#1e293b",
                          badge: { bg: "#eff6ff", text: "#2563eb" },
                        },
                        {
                          id: "cyber",
                          name: "Neon Escuro",
                          tag: "Bold & Contrastante",
                          desc: "Estilo marcante com alto contraste, ideal para tecnologia e games.",
                          color: "#00ff7f",
                          bg: "#000",
                          cardBg: "#0d1117",
                          textColor: "#e2e8f0",
                          badge: { bg: "#00ff7f22", text: "#00ff7f" },
                        },
                        {
                          id: "organic",
                          name: "Orgânico",
                          tag: "Natural & Artesanal",
                          desc: "Cores suaves e acolhedoras para marcas naturais, leves e artesanais.",
                          color: "#d97706",
                          bg: "#fefaf6",
                          cardBg: "#fff8f0",
                          textColor: "#78350f",
                          badge: { bg: "#fef3c7", text: "#b45309" },
                        },
                        {
                          id: "luxury",
                          name: "Luxo Dourado",
                          tag: "Premium & Exclusivo",
                          desc: "Aparência sofisticada para catálogos premium e produtos exclusivos.",
                          color: "#c5a059",
                          bg: "#0a0a0a",
                          cardBg: "#111",
                          textColor: "#e5c98a",
                          badge: { bg: "#c5a05922", text: "#c5a059" },
                        },
                        {
                          id: "tech",
                          name: "Tecnologia Pro",
                          tag: "Tecnologia & Design",
                          desc: "Hero de campanha em grafite, catálogo limpo e ficha técnica completa.",
                          color: "#27343a",
                          bg: "#f7f8f8",
                          cardBg: "#fff",
                          textColor: "#27343a",
                          badge: { bg: "#e9edef", text: "#27343a" },
                        },
                        {
                          id: "gadget",
                          name: "Gadget Store",
                          tag: "E-commerce de Tecnologia",
                          desc: "Loja completa de eletrônicos: hero de campanha, mais vendidos, ofertas, filtros no catálogo, ficha técnica e cor de destaque da sua marca.",
                          color: "#2f6bff",
                          bg: "#ffffff",
                          cardBg: "#f4f6f9",
                          textColor: "#0b0d12",
                          badge: { bg: "#e8efff", text: "#2f6bff" },
                        },
                        {
                          id: "nexus_tech",
                          name: "Nexus Tech",
                          tag: "Tecnologia & Design",
                          desc: "Campanha bento, navegação limpa, lançamentos em carrossel automático e rodapé em grafite.",
                          color: "#087a6f",
                          bg: "#f3f6f8",
                          cardBg: "#fff",
                          textColor: "#071426",
                          badge: { bg: "#d9f6f0", text: "#087a6f" },
                        },
                        {
                          id: "atelier",
                          name: "Ateliê Chic",
                          tag: "Editorial & Elegante",
                          desc: "Editorial claro e elegante para lojas de roupas, moda e acessórios.",
                          color: "#a26157",
                          bg: "#fff6ef",
                          cardBg: "#fff",
                          textColor: "#44201a",
                          badge: { bg: "#fde8e0", text: "#9f4132" },
                        },
                        {
                          id: "urban",
                          name: "Urban Edit",
                          tag: "Moda Editorial & Essencial",
                          desc: "Moda com visual sóbrio, hero editorial, catálogo limpo e tons neutros para roupas e acessórios.",
                          color: "#262622",
                          bg: "#faf9f6",
                          cardBg: "#ffffff",
                          textColor: "#262622",
                          badge: { bg: "#efeee9", text: "#4c4a43" },
                        },
                        {
                          id: "doceria",
                          name: "Doçura",
                          tag: "Doces & Confeitaria",
                          desc: "Vitrine leve e saborosa para bolos, doces, kits, presentes e encomendas.",
                          color: "#db2777",
                          bg: "#fff7fb",
                          cardBg: "#ffffff",
                          textColor: "#3b1d2c",
                          badge: { bg: "#fce7f3", text: "#be185d" },
                        },
                        {
                          id: "fragrance",
                          name: "Essência",
                          tag: "Perfumaria & Presentes",
                          desc: "Perfumaria editorial com hero de campanha, tons de areia e âmbar, catálogo limpo e visual sóbrio.",
                          color: "#3b3028",
                          bg: "#f8f5ef",
                          cardBg: "#ffffff",
                          textColor: "#3b3028",
                          badge: { bg: "#eee8df", text: "#5d4e40" },
                        },
                        {
                          id: "beauty",
                          name: "Beauty Studio",
                          tag: "Skincare & Cosméticos",
                          desc: "Skincare editorial com hero de campanha, marfim e verde-sálvia, catálogo organizado e visual sereno.",
                          color: "#354339",
                          bg: "#f8f8f3",
                          cardBg: "#ffffff",
                          textColor: "#354339",
                          badge: { bg: "#eceee7", text: "#53604e" },
                        },
                        {
                          id: "street",
                          name: "Street Drop",
                          tag: "Moda Urbana & Street",
                          desc: "Visual urbano de rua, hero de impacto, ticker animado e curadoria de vestuário e tênis.",
                          color: "#d8ff36",
                          bg: "#141414",
                          cardBg: "#fffefa",
                          textColor: "#141414",
                          badge: { bg: "#d8ff36", text: "#141414" },
                        },
                        {
                          id: "streetwear",
                          name: "RUA 013 (Streetwear & Skate)",
                          tag: "Streetwear & Skate Shop",
                          desc: "Design de rua autêntico com tipografia Archivo Black, contraste preto e acid yellow, ticker animado e curadoria de skate.",
                          color: "#d8ff36",
                          bg: "#141414",
                          cardBg: "#fffefa",
                          textColor: "#141414",
                          badge: { bg: "#d8ff36", text: "#141414" },
                        },
                        {
                          id: "aura",
                          name: "Aura Feminina",
                          tag: "Moda & Sofisticação",
                          desc: "Campanha de moda editorial, cabeçalho de boutique e coleção com imagens amplas em tons naturais.",
                          color: "#403b35",
                          bg: "#faf8f4",
                          cardBg: "#ffffff",
                          textColor: "#403b35",
                          badge: { bg: "#eeebe4", text: "#403b35" },
                        },
                        {
                          id: "vidracaria",
                          name: "Vitra (Vidraçaria)",
                          tag: "Vidros, Espelhos & Design",
                          desc: "Design sofisticado em tons petróleo e bronze com Manrope/DM Sans para vidraçarias, espelhos, boxes e esquadrias sob medida.",
                          color: "#ad7d51",
                          bg: "#f5f7f6",
                          cardBg: "#ffffff",
                          textColor: "#17313b",
                          badge: { bg: "#f0ebe5", text: "#8b623f" },
                        },
                        { id: "sport", name: "Sport Pulse", tag: "Esportes & Sneakers", desc: "Tema de alta energia para roupas esportivas, tênis, bolas e acessórios.", color: "#ff3b30", bg: "#ffffff", cardBg: "#f3f4f4", textColor: "#111111", badge: { bg: "#ffe2df", text: "#bf241c" } },
                        { id: "fitness", name: "Fit Lab", tag: "Academia & Suplementos", desc: "Tema intenso para academia, treino, suplementos e roupas fitness.", color: "#b6ff25", bg: "#f6f7f3", cardBg: "#ffffff", textColor: "#121612", badge: { bg: "#e4ffb6", text: "#294000" } },
                        { id: "pet", name: "Pet & Co", tag: "Pet Shop & Cuidados", desc: "Vitrine calorosa e divertida para rações, brinquedos, higiene e cuidados dos pets.", color: "#ff6b6b", bg: "#fffaf2", cardBg: "#ffffff", textColor: "#283044", badge: { bg: "#ffe0d2", text: "#c34242" } },
                        { id: "home", name: "Casa Viva", tag: "Casa & Decoração", desc: "Modelo editorial sereno para móveis, decoração, mesa posta e utilidades do lar.", color: "#b68b5e", bg: "#f5f2ec", cardBg: "#fffdf9", textColor: "#28362c", badge: { bg: "#e5ede2", text: "#49604d" } },
                        { id: "paper", name: "Papel & Festa", tag: "Papelaria & Presentes", desc: "Tema criativo para papelaria, festas, lembranças e presentes personalizados.", color: "#6d5dfc", bg: "#faf8ff", cardBg: "#ffffff", textColor: "#352b66", badge: { bg: "#e9e4ff", text: "#5748c7" } },
                        {
                          id: "variety",
                          name: "Vitrine Mix",
                          tag: "Loja de Variedades",
                          desc: "Vitrine de utilidades com grande título, fotografia de objetos e catálogo limpo de descobertas.",
                          color: "#2f3b36",
                          bg: "#f7f7f3",
                          cardBg: "#ffffff",
                          textColor: "#2f3b36",
                          badge: { bg: "#e9ede7", text: "#2f3b36" },
                        },
                        {
                          id: "toys",
                          name: "Mundo de Brincar",
                          tag: "Brinquedos & Presentes",
                          desc: "Brinquedoteca em tons suaves, campanha fotográfica e cartões acolhedores para brinquedos e presentes.",
                          color: "#4d5143",
                          bg: "#faf7f0",
                          cardBg: "#ffffff",
                          textColor: "#4d5143",
                          badge: { bg: "#edece2", text: "#4d5143" },
                        },
                        {
                          id: "marketplace",
                          name: "Marketplace Pro",
                          tag: "Eletrônicos & Catálogo Grande",
                          desc: "Experiência comercial com busca ampla, categorias, ofertas e página de compra detalhada.",
                          color: "#ffe600",
                          bg: "#f3f3f3",
                          cardBg: "#ffffff",
                          textColor: "#172033",
                          badge: { bg: "#fff1a8", text: "#1f3f8b" },
                        },
                        {
                          id: "electric",
                          name: "Elétrica Pro",
                          tag: "Claro & Robusto",
                          desc: "Campanha arquitetônica em grafite, lista técnica de materiais e ficha de produto detalhada.",
                          color: "#252d31",
                          bg: "#f5f6f5",
                          cardBg: "#fff",
                          textColor: "#252d31",
                          badge: { bg: "#e9ecec", text: "#252d31" },
                        },
                        ...segmentModelCards,
                      ] as const
                    ).map(t => isSegment(t.id) ? { ...t, name: segmentThemes[t.id].name, tag: segmentThemes[t.id].tag, desc: segmentThemes[t.id].desc, color: segmentThemes[t.id].accent, bg: segmentThemes[t.id].bg, cardBg: segmentThemes[t.id].surface, textColor: segmentThemes[t.id].ink } : t).filter((t) => modelCategory === "Todos" || (isSegment(t.id) && segmentThemes[t.id].group === modelCategory) || ({
                      minimal: "Geral", cyber: "Tecnologia", organic: "Geral", luxury: "Geral", tech: "Tecnologia", nexus_tech: "Tecnologia", gadget: "Tecnologia", atelier: "Moda", urban: "Moda", doceria: "Comércio", fragrance: "Beleza", beauty: "Beleza", street: "Moda", streetwear: "Moda", aura: "Moda", vidracaria: "Casa & Construção", sport: "Esportes & Fitness", fitness: "Esportes & Fitness", variety: "Comércio", toys: "Comércio", marketplace: "Comércio", electric: "Casa & Construção",
                    } as Record<string, string>)[t.id] === modelCategory || (modelCategory === "Comércio" && (t.id === "pet" || t.id === "paper")) || (modelCategory === "Casa & Construção" && t.id === "home")).map((t) => {
                      const isActive = tenant?.template_id === t.id;
                      const previewBase =
                        tenant?.public_url ||
                        `${window.location.origin}/s/${tenant?.slug || ""}`;
                      const previewUrl = `${previewBase}${previewBase.includes("?") ? "&" : "?"}previewTheme=${t.id}`;
                      return (
                        <div
                          key={t.id}
                          onClick={() => setT({ template_id: t.id, ...(isSegment(t.id) ? { primary_color: t.color } : {}) })}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ")
                              setT({ template_id: t.id, ...(isSegment(t.id) ? { primary_color: t.color } : {}) });
                          }}
                          className={cn(
                            "min-w-[200px] sm:min-w-0 rounded-lg border text-left transition-all relative overflow-hidden group shrink-0 flex flex-col cursor-pointer",
                            isActive
                              ? "border-blue-600 ring-2 ring-blue-200"
                              : "border-slate-100 hover:border-slate-300 bg-white",
                          )}
                        >
                          {/* Preview real: a mesma loja, com produtos e o tema aplicado temporariamente. */}
                          <div className="relative h-32 w-full overflow-hidden rounded-t-[14px] bg-slate-100">
                            <iframe
                              title={`Demonstração do modelo ${t.name}`}
                              src={previewUrl}
                              tabIndex={-1}
                              className="pointer-events-none absolute left-0 top-0 h-[400%] w-[400%] origin-top-left border-0"
                              style={{
                                transform: "scale(.25)",
                                backgroundColor: t.bg,
                              }}
                            />
                            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/30 via-transparent to-transparent" />
                            {isActive && (
                              <div className="absolute inset-0 ring-2 ring-inset ring-blue-400/40 rounded-t-[14px] pointer-events-none" />
                            )}
                          </div>

                          {/* Card footer */}
                          <div className="p-3 flex flex-col gap-1 bg-white flex-1">
                            <div className="flex items-center justify-between">
                              <p className="text-[11px] font-semibold text-slate-800 group-hover:text-blue-600 transition-colors leading-none">
                                {t.name}
                              </p>
                              {isActive && (
                                <Check
                                  size={12}
                                  strokeWidth={3}
                                  className="text-blue-600 shrink-0"
                                />
                              )}
                            </div>
                            <span
                              className="inline-block self-start text-[11px] font-semibold px-1.5 py-0.5 rounded-full"
                              style={{
                                backgroundColor: t.badge.bg,
                                color: t.badge.text,
                              }}
                            >
                              {t.tag}
                            </span>
                            <p className="text-[11px] text-slate-400 leading-relaxed mt-0.5">
                              {t.desc}
                            </p>
                            <Button type="button" onClick={(event) => {
                                event.stopPropagation();
                                window.open(
                                  previewUrl,
                                  "_blank",
                                  "noopener,noreferrer",
                                );
                              }} variant="ghost" size="xs" className="self-start text-blue-600">
                              Ver demonstração real ↗
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* color + urls */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <Field label="Cor Principal da Marca">
                    <div className="flex gap-3">
                      <input
                        type="color"
                        className="w-9 h-9 rounded-lg cursor-pointer border border-slate-200 shrink-0"
                        value={tenant?.primary_color ?? "#000000"}
                        onChange={(e) =>
                          setT({ primary_color: e.target.value })
                        }
                      />
                      <TextInput
                        value={tenant?.primary_color ?? ""}
                        onChange={(v) => setT({ primary_color: v })}
                        mono
                      />
                    </div>
                  </Field>
                  <Field label="Logo (PNG/SVG)">
                    <div className="flex items-center gap-3">
                      <div className="w-14 h-14 rounded-lg border border-dashed border-slate-200 bg-slate-50 flex items-center justify-center shrink-0 overflow-hidden">
                        {tenant?.logo_url ? (
                          <img
                            src={tenant.logo_url}
                            alt="Logo"
                            className="w-full h-full object-contain p-1"
                          />
                        ) : (
                          <Image size={18} className="text-slate-300" />
                        )}
                      </div>
                      <Button type="button" onClick={() => logoInputRef.current?.click()} disabled={logoUploading} variant="primary" size="sm">
                        {logoUploading ? (
                          <>
                            <Loader2 size={12} className="animate-spin" />{" "}
                            Enviando...
                          </>
                        ) : (
                          <>
                            <Upload size={12} strokeWidth={2.5} />{" "}
                            {tenant?.logo_url ? "Trocar" : "Selecionar"} imagem
                          </>
                        )}
                      </Button>
                    </div>
                  </Field>
                  <div className="md:col-span-2">
                    <Field label="Banner Principal (imagem do topo da vitrine)">
                      <div className="flex items-center gap-3">
                        <div className="w-24 h-14 rounded-lg border border-dashed border-slate-200 bg-slate-50 flex items-center justify-center shrink-0 overflow-hidden">
                          {tenant?.banner_url ? (
                            <img
                              src={tenant.banner_url}
                              alt="Banner"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Image size={18} className="text-slate-300" />
                          )}
                        </div>
                        <Button type="button" onClick={() => bannerInputRef.current?.click()} disabled={bannerUploading} variant="primary" size="sm">
                          {bannerUploading ? (
                            <>
                              <Loader2 size={12} className="animate-spin" />{" "}
                              Enviando...
                            </>
                          ) : (
                            <>
                              <Upload size={12} strokeWidth={2.5} />{" "}
                              {tenant?.banner_url ? "Trocar" : "Selecionar"}{" "}
                              imagem
                            </>
                          )}
                        </Button>
                        {tenant?.banner_url && (
                          <Button type="button" onClick={() => setT({ banner_url: "" })} variant="ghost" size="xs" className="text-rose-600">
                            <X size={11} /> Remover
                          </Button>
                        )}
                      </div>
                      <input
                        ref={bannerInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleBannerUpload(file);
                          e.target.value = "";
                        }}
                      />
                    </Field>
                  </div>
                  <div className="md:col-span-2">
                    <Field label="Texto do Rodapé">
                      <TextInput
                        value={tenant?.footer_text ?? ""}
                        onChange={(v) => setT({ footer_text: v })}
                        placeholder="© 2026 Minha Loja. Todos os direitos reservados."
                      />
                    </Field>
                  </div>
                </div>

                {/* vitrine sliders */}
                <div className="space-y-3">
                  <p className="text-[11px] font-semibold text-slate-700 border-l-4 border-blue-500 pl-3">
                    Vitrine — Limites de Exibição
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {[
                      {
                        key: "featured_limit" as const,
                        label: "Seção Destaques",
                        min: 1,
                        max: 12,
                        desc: "Produtos marcados como destaque",
                      },
                      {
                        key: "bestseller_limit" as const,
                        label: "Mais Vendidos",
                        min: 2,
                        max: 20,
                        desc: "Gerado automaticamente por popularidade",
                      },
                    ].map(({ key, label, min, max, desc }) => (
                      <div
                        key={key}
                        className="bg-slate-50 border border-slate-100 rounded-lg p-5 space-y-3"
                      >
                        <div>
                          <p className="text-[11px] font-semibold text-slate-700">
                            {label}
                          </p>
                          <p className="text-[11px] text-slate-400 mt-0.5 font-medium">
                            {desc}
                          </p>
                        </div>
                        <div className="flex items-center gap-4">
                          <input
                            type="range"
                            min={min}
                            max={max}
                            value={
                              (tenant?.[key] as number) ??
                              (key === "featured_limit" ? 4 : 8)
                            }
                            onChange={(e) =>
                              setT({ [key]: Number(e.target.value) })
                            }
                            className="flex-1 accent-blue-600"
                          />
                          <span className="text-xl font-semibold text-slate-900 w-8 text-center tabular-nums">
                            {(tenant?.[key] as number) ??
                              (key === "featured_limit" ? 4 : 8)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <SaveButton onClick={handleSaveTenant} label="Aplicar Design" />
              </div>
            )}

            {/* ── Canais Sociais ──────────────────────────────────────── */}
            {active === "social" && (
              <div className="space-y-6">
                <SectionHeader
                  title="Canais Sociais"
                  subtitle="Redes sociais exibidas na loja pública"
                />
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <Field label="Instagram (@usuario)">
                    <TextInput
                      value={tenant?.instagram_url ?? ""}
                      onChange={(v) => setT({ instagram_url: v })}
                      placeholder="@minhaloja"
                    />
                  </Field>
                  <Field label="Facebook (link ou @usuario)">
                    <TextInput
                      value={tenant?.facebook_url ?? ""}
                      onChange={(v) => setT({ facebook_url: v })}
                      placeholder="facebook.com/minhaloja"
                    />
                  </Field>
                </div>

                <div className="p-5 bg-blue-50 border border-blue-100 rounded-lg space-y-2">
                  <p className="text-[11px] font-semibold text-blue-600">
                    Integração WhatsApp
                  </p>
                  <p className="text-[11px] text-blue-800 leading-relaxed font-medium">
                    Pedidos realizados na loja pública disparam notificação
                    automática para o número configurado em{" "}
                    <Button onClick={() => setActive("identity")} variant="ghost" size="xs" className="underline px-0 h-auto">
                      Identidade &amp; Dados
                    </Button>
                    . Use o formato internacional:{" "}
                    <span className="font-mono font-semibold">
                      55 + DDD + Número
                    </span>
                    .
                  </p>
                </div>
                <SaveButton
                  onClick={handleSaveTenant}
                  label="Vincular Canais"
                />
              </div>
            )}

            {/* ── Horário de Funcionamento ────────────────────────────── */}
            {active === "hours" && (
              <div className="space-y-6">
                <SectionHeader
                  title="Horário de Funcionamento"
                  subtitle="Exibido na página da loja para os clientes"
                />
                <div className="space-y-2">
                  {DAYS.map(({ key, label }) => {
                    const day = hours[key] ?? {
                      open: "09:00",
                      close: "18:00",
                      closed: false,
                    };
                    return (
                      <div
                        key={key}
                        className={cn(
                          "flex flex-col sm:flex-row items-start sm:items-center gap-3 p-4 rounded-lg border transition-all",
                          day.closed
                            ? "bg-slate-50 border-slate-100"
                            : "bg-white border-slate-100",
                        )}
                      >
                        <span className="text-[11px] font-semibold text-slate-700 w-20 shrink-0">
                          {label}
                        </span>
                        {day.closed ? (
                          <span className="text-[11px] font-semibold text-slate-400 flex-1">
                            Fechado
                          </span>
                        ) : (
                          <div className="flex items-center gap-2 flex-1">
                            <Input type="time" value={day.open} onChange={(e) =>
                                setHours(key, { open: e.target.value })
                              } className="font-mono" />
                            <span className="text-[11px] text-slate-300 font-semibold">
                              até
                            </span>
                            <Input type="time" value={day.close} onChange={(e) =>
                                setHours(key, { close: e.target.value })
                              } className="font-mono" />
                          </div>
                        )}
                        <Toggle
                          checked={!day.closed}
                          onChange={(v) => setHours(key, { closed: !v })}
                          label={day.closed ? "Abrir" : "Aberto"}
                        />
                      </div>
                    );
                  })}
                </div>
                <SaveButton
                  onClick={handleSaveTenant}
                  label="Salvar Horários"
                />
              </div>
            )}

            {/* ── Pagamentos & Políticas ──────────────────────────────── */}
            {active === "payments" && (
              <div className="space-y-8">
                <SectionHeader
                  title="Pagamentos & Políticas"
                  subtitle="Métodos aceitos e textos de política exibidos no checkout"
                />

                {/* formas de pagamento do PDV (balcão) — todas ligadas por padrão */}
                <div className="space-y-3">
                  <p className="text-[11px] font-semibold text-slate-700 border-l-4 border-emerald-500 pl-3">
                    Formas de pagamento no PDV
                  </p>
                  <p className="text-[11px] text-slate-400 font-medium -mt-1">
                    Todas aparecem no PDV por padrão. Desligue as que a loja não aceita (por exemplo, Crediário) e salve.
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                    {PDV_METHODS.map(({ key, label }) => {
                      const offList = (((payments as unknown as { pdv_disabled?: string[] }).pdv_disabled) ?? []) as string[];
                      const on = !offList.includes(key);
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setT({ payment_methods: { ...payments, pdv_disabled: on ? [...offList, key] : offList.filter((x) => x !== key) } as PaymentMethods })}
                          className={cn(
                            "flex flex-col items-center justify-center gap-1.5 p-3 rounded-lg border transition-all",
                            on ? "border-emerald-500 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-white text-slate-400 hover:border-slate-300",
                          )}
                        >
                          <span className="text-[11px] font-semibold">{label}</span>
                          <span className="text-[10px] font-medium">{on ? "Aceita" : "Desligada"}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* payment methods */}
                <div className="space-y-3">
                  <p className="text-[11px] font-semibold text-slate-700 border-l-4 border-blue-500 pl-3">
                    Métodos de Pagamento Aceitos
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
                    {(
                      [
                        { key: "pix", label: "PIX", emoji: "⚡" },
                        { key: "credit_card", label: "Crédito", emoji: "💳" },
                        { key: "debit_card", label: "Débito", emoji: "🏧" },
                        { key: "cash", label: "Dinheiro", emoji: "💵" },
                        { key: "boleto", label: "Boleto", emoji: "📄" },
                        { key: "boleto_avista", label: "Boleto (à vista/parcelado)", emoji: "🧾" },
                      ] as {
                        key: keyof PaymentMethods;
                        label: string;
                        emoji: string;
                      }[]
                    ).map(({ key, label, emoji }) => (
                      <button
                        key={key}
                        onClick={() => setPayment(key, !payments[key])}
                        className={cn(
                          "flex flex-col items-center justify-center gap-2 p-4 rounded-lg border transition-all",
                          payments[key]
                            ? "border-emerald-500 bg-emerald-50 text-emerald-800"
                            : "border-slate-100 bg-white text-slate-400 hover:border-slate-200",
                        )}
                      >
                        <span className="text-xl">{emoji}</span>
                        <span className="text-[11px] font-semibold">
                          {label}
                        </span>
                        {payments[key] && (
                          <Check
                            size={12}
                            strokeWidth={3}
                            className="text-emerald-600"
                          />
                        )}
                      </button>
                    ))}
                  </div>
                  <p className="text-[11px] text-slate-500">
                    <b>Boleto (à vista ou parcelado)</b> liga essa forma de pagamento no PDV, na OS e no orçamento. Exige cliente: a venda fica
                    registrada como Boleto e o valor entra na conta do cliente (como crediário), uma parcela por boleto. A receita só entra no
                    financeiro quando cada parcela for paga.
                  </p>
                </div>

                {/* policies */}
                <div className="space-y-4">
                  <p className="text-[11px] font-semibold text-slate-700 border-l-4 border-blue-500 pl-3">
                    Políticas da Loja
                  </p>
                  {(
                    [
                      {
                        policyKey: "returns" as const,
                        label: "Política de Devolução",
                        placeholder:
                          "Ex: Devoluções aceitas em até 7 dias após a entrega...",
                      },
                      {
                        policyKey: "exchange" as const,
                        label: "Política de Troca",
                        placeholder:
                          "Ex: Trocas em até 30 dias mediante apresentação da nota...",
                      },
                      {
                        policyKey: "shipping" as const,
                        label: "Política de Frete",
                        placeholder:
                          "Ex: Frete grátis para compras acima de R$ 150...",
                      },
                    ] as {
                      policyKey: "returns" | "exchange" | "shipping";
                      label: string;
                      placeholder: string;
                    }[]
                  ).map(({ policyKey, label, placeholder }) => (
                    <div key={policyKey}>
                      <Field label={label}>
                        <Textarea value={policies[policyKey]} onChange={(e) =>
                            setPolicies({ [policyKey]: e.target.value })
                          } placeholder={placeholder} className="h-24" />
                      </Field>
                    </div>
                  ))}
                </div>

                <SaveButton
                  onClick={handleSaveTenant}
                  label="Salvar Políticas"
                />
              </div>
            )}

            {/* ── Maquininha & Taxas ──────────────────────────────────── */}
            {active === "storefront" &&
              (() => {
                const storefront = {
                  checkout_mode: "whatsapp" as const,
                  reservation_minutes: 20,
                  shipping_status: "coming_soon" as const,
                  payment_status: "coming_soon" as const,
                  hide_prices: false,
                  ...(policies.storefront || {}),
                };
                const setStorefront = (patch: Partial<typeof storefront>) =>
                  setPolicies({ storefront: { ...storefront, ...patch } });
                const checkoutPayments = {
                  pix: true,
                  cash_on_delivery: false,
                  card_on_delivery: false,
                  mercadopago: false,
                  asaas: false,
                  ...(storefront.checkout_payment_methods || {}),
                };
                const delivery = {
                  pickup_enabled: true,
                  delivery_enabled: false,
                  cep_zones: [] as Array<{
                    name: string;
                    from: string;
                    to: string;
                    fee?: number;
                  }>,
                  ...(storefront.delivery || {}),
                };
                const setCheckoutPayments = (
                  patch: Partial<typeof checkoutPayments>,
                ) =>
                  setStorefront({
                    checkout_payment_methods: { ...checkoutPayments, ...patch },
                  });
                const setDelivery = (patch: Partial<typeof delivery>) =>
                  setStorefront({ delivery: { ...delivery, ...patch } });
                const modes = [
                  {
                    id: "whatsapp" as const,
                    title: "Enviar para WhatsApp",
                    description:
                      "O cliente monta o carrinho e sua equipe fecha a venda no atendimento.",
                    badge: "Disponível agora",
                  },
                  {
                    id: "reservation" as const,
                    title: "Reservar estoque",
                    description:
                      "Bloqueia os itens por alguns minutos antes da confirmação com a equipe.",
                    badge: "Disponível agora",
                  },
                  {
                    id: "order_request" as const,
                    title: "Encomendas sem estoque",
                    description:
                      "Ideal para fábrica e doceria: registra a solicitação, gera PDF, avisa por e-mail e abre o WhatsApp para confirmação.",
                    badge: "Para produção sob demanda",
                  },
                  {
                    id: "online" as const,
                    title: "Pagamento online",
                    description:
                      "Exibe checkout com formas de pagamento e entrega configuradas para esta loja.",
                    badge: "Configure abaixo",
                  },
                ];
                return (
                  <div className="space-y-8">
                    <SectionHeader
                      title="Loja Online & Checkout"
                      subtitle="Defina como cada cliente conclui o pedido no carrinho da sua loja."
                    />
                    {tenant?.template_id === "vidracaria" && <div id="orcamento-online" className="space-y-4 rounded-lg border border-blue-200 bg-blue-50/50 p-5">
                      <div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-sm font-semibold text-slate-900">Orçamento online</p><p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-600">O cliente monta um projeto com produtos e medidas do catálogo. Você recebe a solicitação em Orçamentos → Rascunho para revisar.</p></div><Badge color={storefront.glass_quote_enabled === true ? "success" : "default"}>{storefront.glass_quote_enabled === true ? "Habilitado" : "Desabilitado"}</Badge></div>
                      <Toggle checked={storefront.glass_quote_enabled === true} onChange={glass_quote_enabled => setStorefront({ glass_quote_enabled })} label="Habilitar solicitação de orçamento online"/>
                      <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-[11px] text-slate-500">Ative e salve para mostrar “Meu projeto” e “Adicionar ao projeto” na sua loja.</p><Button type="button" onClick={handleSaveTenant} loading={saving} iconLeft={<Save size={13}/>}>Salvar configuração</Button></div>
                    </div>}
                    <div className="grid gap-3 lg:grid-cols-4">
                      {modes.map((mode) => (
                        <button
                          key={mode.id}
                          onClick={() =>
                            setStorefront({ checkout_mode: mode.id })
                          }
                          className={cn(
                            "min-h-44 rounded-lg border p-5 text-left transition-all",
                            storefront.checkout_mode === mode.id
                              ? "border-blue-600 bg-blue-50"
                              : "border-slate-100 bg-white hover:border-slate-300",
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold text-blue-600">
                              {mode.badge}
                            </span>
                            {storefront.checkout_mode === mode.id && (
                              <Check size={15} className="text-blue-600" />
                            )}
                          </div>
                          <p className="mt-5 text-sm font-semibold text-slate-900">
                            {mode.title}
                          </p>
                          <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
                            {mode.description}
                          </p>
                        </button>
                      ))}
                    </div>
                    {storefront.checkout_mode === "reservation" && (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 p-5">
                        <Field
                          label="Tempo da reserva (minutos)"
                          hint="Após esse período, a reserva fica disponível para a equipe cancelar e devolver os itens ao estoque."
                        >
                          <Input type="number" min="5" max="120" value={storefront.reservation_minutes} onChange={(e) =>
                              setStorefront({
                                reservation_minutes: Math.max(
                                  5,
                                  Math.min(120, Number(e.target.value) || 20),
                                ),
                              })
                            } wrapperClassName="w-32" />
                        </Field>
                        <div className="mt-4 max-w-xl">
                          <Field
                            label="E-mails que recebem cada reserva"
                            hint="Separe vários e-mails por vírgula. Cada reserva chega com itens, quantidade, SKU, código, PDF e link para abrir no sistema. A BoxSys faz o envio, sem SMTP da loja."
                          >
                            <TextInput
                              value={storefront.order_notification_emails || ""}
                              onChange={(value) =>
                                setStorefront({ order_notification_emails: value.toLowerCase() })
                              }
                              placeholder="producao@sualoja.com.br, pedidos@sualoja.com.br"
                            />
                          </Field>
                        </div>
                      </div>
                    )}
                    {storefront.checkout_mode === "order_request" && (
                      <div className="rounded-lg border border-pink-200 bg-pink-50 p-5">
                        <p className="text-xs font-semibold text-pink-950">
                          Automação da solicitação de encomenda
                        </p>
                        <p className="mt-1 text-[11px] leading-relaxed text-pink-800">
                          Não baixa nem exige estoque. Ao enviar, a fábrica
                          recebe um PDF com os itens e o cliente é levado ao
                          WhatsApp com o número do pedido para confirmar prazo e
                          produção.
                        </p>
                        <div className="mt-4 grid gap-4 md:grid-cols-2">
                          <Field
                            label="E-mails que recebem os pedidos em PDF"
                            hint="Separe vários e-mails por vírgula. A BoxSys faz o envio institucional, sem precisar conectar SMTP da loja."
                          >
                            <TextInput
                              value={storefront.order_notification_emails || ""}
                              onChange={(value) =>
                                setStorefront({
                                  order_notification_emails:
                                    value.toLowerCase(),
                                })
                              }
                              placeholder="producao@sualoja.com.br, pedidos@sualoja.com.br"
                            />
                          </Field>
                          <div className="rounded-lg border border-pink-100 bg-white p-4 text-[11px] leading-relaxed text-slate-600">
                            <strong className="block text-slate-800">
                              Fluxo automático
                            </strong>
                            <span className="mt-1 block">
                              1. Cliente seleciona os itens.
                              <br />
                              2. Pedido é registrado sem mexer no estoque.
                              <br />
                              3. PDF chega no e-mail da fábrica.
                              <br />
                              4. WhatsApp abre com o pedido numerado.
                            </span>
                          </div>
                        </div>
                      </div>
                    )}
                    {storefront.checkout_mode === "online" && tenant?.template_id === "stride" && <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-5">
                      <p className="text-xs font-semibold text-slate-800">Confirmações dos pedidos online</p>
                      <Field label="E-mails que recebem cada novo pedido" hint="Separe por vírgula. Se deixar vazio, o administrador mais antigo da loja recebe o aviso. O cliente recebe uma confirmação no e-mail informado na compra.">
                        <TextInput value={storefront.order_notification_emails || ""} onChange={value=>setStorefront({order_notification_emails:value.toLowerCase()})} placeholder="pedidos@sualoja.com.br"/>
                      </Field>
                      <Field label="Instruções de pagamento" hint="Informações que o cliente verá antes de confirmar, como a chave PIX e o nome do favorecido. O pedido continua pendente até a confirmação da loja.">
                        <Textarea rows={3} maxLength={2000} value={storefront.checkout_payment_instructions || ""} onChange={event=>setStorefront({checkout_payment_instructions:event.target.value})} placeholder="Ex.: Aguarde a conferência da loja antes de fazer o PIX."/>
                      </Field>
                      <p className="text-[11px] leading-relaxed text-slate-500">Na Stride Sports, o checkout inclui contato, consulta de endereço por CEP, revisão e confirmação do pedido. Os avisos por e-mail são reenviados automaticamente quando uma tentativa falha.</p>
                    </div>}
                    <HeroSlidesEditor
                      slides={storefront.hero_slides || []}
                      autoplaySeconds={storefront.hero_autoplay_seconds ?? 6}
                      onChange={(patch) => setStorefront(patch)}
                    />
                    {tenant?.template_id === "vidracaria" && <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-5">
                      <VitraContentEditor tenant={tenant as Tenant} onChange={setStorefront} onSave={handleSaveTenant} saving={saving}/>
                      <p className="text-xs text-slate-500">No Catálogo, edite cada produto → Catálogo virtual para definir descrição, especificações, entrega e instalação e se aceita medidas. As fotos ficam na galeria do produto; cores e espessuras ficam em Grades & Variações. As capas das categorias podem ser trocadas em Categorias.</p>
                      <HeroSlidesEditor title="Fotos de ambientes e projetos" description="Envie fotos reais da loja. O título e o subtítulo viram legendas na vitrine. Sem fotos aqui, a home destaca imagens dos produtos do catálogo." gallery slides={storefront.glass_gallery || []} autoplaySeconds={0} onChange={patch => setStorefront({ glass_gallery: patch.hero_slides || [] })}/>
                    </div>}
                    <StorefrontPromoEditor storefront={storefront} onChange={setStorefront} />
                    <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
                      <p className="text-xs font-semibold text-slate-800">
                        Textos da vitrine
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Personalize os títulos da vitrine, das categorias e do catálogo. Os modelos setoriais também usam estes textos.
                      </p>
                      <div className="grid gap-4 md:grid-cols-2">
                        <Field label="Título do catálogo">
                          <TextInput
                            value={storefront.catalog_title || ""}
                            onChange={(value) =>
                              setStorefront({ catalog_title: value })
                            }
                            placeholder="Todos os produtos"
                          />
                        </Field>
                        <Field label="Descrição curta do segmento">
                          <TextInput value={storefront.segment_label || ''} onChange={(value) => setStorefront({ segment_label: value })} placeholder="Ex.: Agropecuária & Cuidados" />
                        </Field>
                        <Field label="Botão principal da vitrine">
                          <TextInput value={storefront.hero_button_label || ''} onChange={(value) => setStorefront({ hero_button_label: value })} placeholder="Explorar catálogo" />
                        </Field>
                        <Field label="Título da página Sobre">
                          <TextInput value={storefront.about_title || ''} onChange={(value) => setStorefront({ about_title: value })} placeholder="Conheça a nossa história" />
                        </Field>
                        <Field label="Título do carrinho">
                          <TextInput value={storefront.cart_title || ''} onChange={(value) => setStorefront({ cart_title: value })} placeholder="Usar o título do modelo" />
                        </Field>
                        <Field label="Descrição do catálogo">
                          <TextInput
                            value={storefront.catalog_description || ""}
                            onChange={(value) =>
                              setStorefront({ catalog_description: value })
                            }
                            placeholder="Texto abaixo do título"
                          />
                        </Field>
                        <Field label="Título das categorias">
                          <TextInput
                            value={storefront.home_categories_title || ""}
                            onChange={(value) =>
                              setStorefront({ home_categories_title: value })
                            }
                            placeholder="Explore a loja."
                          />
                        </Field>
                        <Field label="Título dos destaques">
                          <TextInput
                            name="storefront-featured-heading"
                            value={storefront.home_featured_title || ""}
                            onChange={(value) =>
                              setStorefront({ home_featured_title: value })
                            }
                            placeholder="Seleção da loja."
                          />
                        </Field>
                      </div>
                      <div className="pt-2">
                        <Toggle
                          checked={storefront.show_whatsapp_widget !== false}
                          onChange={(value) =>
                            setStorefront({ show_whatsapp_widget: value })
                          }
                          label="Exibir botão flutuante do WhatsApp na loja"
                        />
                        <div className="mt-4 border-t border-slate-100 pt-4">
                          <Toggle
                            checked={storefront.hide_prices === true}
                            onChange={(value) => setStorefront({ hide_prices: value })}
                            label="Ocultar preços na vitrine pública"
                          />
                          <p className="ml-11 mt-1 text-[11px] leading-relaxed text-slate-500">
                            Os preços continuam cadastrados para o PDV e a gestão. No site, o cliente verá “Sob encomenda” e solicitará a confirmação com a equipe.
                          </p>
                        </div>
                        <div className="mt-4 border-t border-slate-100 pt-4">
                          <Toggle
                            checked={storefront.hide_out_of_stock === true}
                            onChange={(value) => setStorefront({ hide_out_of_stock: value })}
                            label="Mostrar no site só produtos com estoque"
                          />
                          <p className="ml-11 mt-1 text-[11px] leading-relaxed text-slate-500">
                            Os produtos ativos aparecem na vitrine enquanto houver saldo. Quando o estoque zera, o produto some do site e volta sozinho assim que entrar mais. Não vale para produto sem controle de estoque nem para loja que vende sob encomenda.
                          </p>
                        </div>
                      </div>
                    </div>
                    <div className="grid gap-5 xl:grid-cols-2">
                      <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
                        <div>
                          <p className="text-xs font-semibold text-slate-800">
                            Entrega e retirada
                          </p>
                          <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                            Defina se aceita retirada e em quais faixas de CEP a
                            loja entrega. O carrinho valida a faixa antes de
                            fechar o pedido.
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-5">
                          <Toggle
                            checked={delivery.pickup_enabled}
                            onChange={(value) =>
                              setDelivery({ pickup_enabled: value })
                            }
                            label="Permitir retirada na loja"
                          />
                          <Toggle
                            checked={delivery.delivery_enabled}
                            onChange={(value) =>
                              setDelivery({ delivery_enabled: value })
                            }
                            label="Permitir entrega por CEP"
                          />
                        </div>
                        {delivery.delivery_enabled && (
                          <div className="space-y-3 border-t border-slate-100 pt-4">
                            <p className="text-[11px] font-semibold text-slate-500">
                              Faixas atendidas
                            </p>
                            {delivery.cep_zones.map((zone, index) => (
                              <div
                                key={index}
                                className="grid grid-cols-[1.3fr_1fr_1fr_100px_32px] gap-2 items-center"
                              >
                                <Input value={zone.name} onChange={(e) =>
                                    setDelivery({
                                      cep_zones: delivery.cep_zones.map(
                                        (item, i) =>
                                          i === index
                                            ? { ...item, name: e.target.value }
                                            : item,
                                      ),
                                    })
                                  } placeholder="Nome da região" />
                                <Input value={zone.from} inputMode="numeric" onChange={(e) =>
                                    setDelivery({
                                      cep_zones: delivery.cep_zones.map(
                                        (item, i) =>
                                          i === index
                                            ? {
                                                ...item,
                                                from: e.target.value
                                                  .replace(/\D/g, "")
                                                  .slice(0, 8),
                                              }
                                            : item,
                                      ),
                                    })
                                  } placeholder="CEP inicial" />
                                <Input value={zone.to} inputMode="numeric" onChange={(e) =>
                                    setDelivery({
                                      cep_zones: delivery.cep_zones.map(
                                        (item, i) =>
                                          i === index
                                            ? {
                                                ...item,
                                                to: e.target.value
                                                  .replace(/\D/g, "")
                                                  .slice(0, 8),
                                              }
                                            : item,
                                      ),
                                    })
                                  } placeholder="CEP final" />
                                <Input type="number" min="0" step="0.01" value={zone.fee ?? ""} onChange={(e) =>
                                    setDelivery({
                                      cep_zones: delivery.cep_zones.map(
                                        (item, i) =>
                                          i === index
                                            ? {
                                                ...item,
                                                fee:
                                                  Number(e.target.value) || 0,
                                              }
                                            : item,
                                      ),
                                    })
                                  } placeholder="Frete R$" />
                                <IconButton type="button" onClick={() =>
                                    setDelivery({
                                      cep_zones: delivery.cep_zones.filter(
                                        (_, i) => i !== index,
                                      ),
                                    })
                                  } aria-label="Remover faixa de CEP" variant="ghost" size="xs" className="hover:text-red-600">
                                  <Trash2 size={16} />
                                </IconButton>
                              </div>
                            ))}
                            <Button type="button" onClick={() =>
                                setDelivery({
                                  cep_zones: [
                                    ...delivery.cep_zones,
                                    { name: "", from: "", to: "", fee: 0 },
                                  ],
                                })
                              } variant="ghost" size="sm" className="text-blue-600">
                              + Adicionar faixa de CEP
                            </Button>
                            <p className="text-[11px] leading-relaxed text-slate-400">
                              Para entrega por quilômetros, conectaremos um
                              provedor de rotas depois. CEP não informa
                              distância geográfica por si só.
                            </p>
                          </div>
                        )}
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
                        <div>
                          <p className="text-xs font-semibold text-slate-800">
                            Formas de pagamento do checkout
                          </p>
                          <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                            Cada loja recebe em sua própria conta. Tokens nunca
                            ficam visíveis depois de salvos. A ativação de
                            cobrança depende da homologação do webhook.
                          </p>
                        </div>
                        <div className="grid gap-3 sm:grid-cols-3">
                          {[
                            ["pix", "PIX combinado"],
                            ["cash_on_delivery", "Dinheiro na entrega"],
                            ["card_on_delivery", "Cartão na entrega"],
                          ].map(([key, label]) => (
                            <Toggle
                              key={key}
                              checked={Boolean(
                                checkoutPayments[
                                  key as keyof typeof checkoutPayments
                                ],
                              )}
                              onChange={(value) =>
                                setCheckoutPayments({ [key]: value })
                              }
                              label={label}
                            />
                          ))}
                        </div>
                        {(["mercadopago", "asaas"] as const).map((provider) => {
                          const gateway = storePaymentGateways.find(
                            (item) => item.provider === provider,
                          );
                          const active = Boolean(gateway?.enabled);
                          const environment = gateway?.environment || "sandbox";
                          return (
                            <div
                              key={provider}
                              className="rounded-lg border border-slate-200 bg-slate-50 p-4"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-3">
                                <div>
                                  <p className="text-xs font-semibold text-slate-900">
                                    {provider === "mercadopago"
                                      ? "Mercado Pago"
                                      : "Asaas"}
                                  </p>
                                  <p className="mt-1 text-[11px] text-slate-500">
                                    {gateway?.connected
                                      ? "Conta da loja conectada"
                                      : "Nenhuma conta conectada"}
                                  </p>
                                </div>
                                <Toggle
                                  checked={Boolean(checkoutPayments[provider])}
                                  onChange={(value) =>
                                    setCheckoutPayments({ [provider]: value })
                                  }
                                  label="Pronta para ativação"
                                />
                              </div>
                              <div className={`mt-3 grid gap-2 sm:grid-cols-[1fr_130px_auto] ${provider === "asaas" && !asaasOwnToken && !(gateway?.connected && !gateway?.managed) ? "hidden" : ""}`}>
                                <Input value={gatewayTokens[provider] || ""} onChange={(e) =>
                                    setGatewayTokens((current) => ({
                                      ...current,
                                      [provider]: e.target.value,
                                    }))
                                  } type="password" placeholder={
                                    gateway?.connected
                                      ? "Cole outro token para substituir"
                                      : "Access token da conta desta loja"
                                  } />
                                <Select value={environment} onChange={(e) =>
                                    setStorePaymentGateways((current) => [
                                      ...current.filter(
                                        (item) => item.provider !== provider,
                                      ),
                                      {
                                        provider,
                                        enabled: active,
                                        connected: Boolean(gateway?.connected),
                                        environment: e.target.value as
                                          "sandbox" | "production",
                                      },
                                    ])
                                  }>
                                  <option value="sandbox">Teste</option>
                                  <option value="production">Produção</option>
                                </Select>
                                <Button type="button" disabled={gatewaySaving === provider} onClick={() =>
                                    saveStorePaymentGateway(
                                      provider,
                                      true,
                                      (storePaymentGateways.find(
                                        (item) => item.provider === provider,
                                      )?.environment || "sandbox") as
                                        "sandbox" | "production",
                                    )
                                  } variant="primary" size="md">
                                  {gatewaySaving === provider
                                    ? "Salvando"
                                    : gateway?.connected
                                      ? "Atualizar"
                                      : "Conectar"}
                                </Button>
                              </div>
                              {provider === "asaas" && !gateway?.managed && !gateway?.connected && (
                                <button
                                  type="button"
                                  className="mt-2 text-[11px] font-semibold text-sky-700 underline"
                                  onClick={() => setAsaasOwnToken((v) => !v)}
                                >
                                  {asaasOwnToken ? "Voltar para abrir conta de recebimento" : "Já tenho conta Asaas própria (usar token)"}
                                </button>
                              )}
                              {provider === "asaas" && !asaasOwnToken && (
                                <AsaasAccountSetup
                                  key={gateway?.managed ? "managed" : "new"}
                                  gateway={gateway}
                                  headers={API_HEADERS}
                                  onChanged={reloadStorePaymentGateways}
                                  onMessage={(type, text) => toast[type](text)}
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                    <SaveButton
                      onClick={handleSaveTenant}
                      label="Salvar checkout da loja"
                    />
                  </div>
                );
              })()}

            {active === "card_fees" &&
              (() => {
                const BRANDS = [
                  { key: "visa", label: "Visa", color: "#1A1F71" },
                  { key: "master", label: "Mastercard", color: "#EB001B" },
                  { key: "elo", label: "Elo", color: "#00A4E0" },
                  { key: "amex", label: "American Express", color: "#2E77BC" },
                  { key: "hiper", label: "Hipercard", color: "#B22222" },
                  { key: "other", label: "Outras Bandeiras", color: "#64748b" },
                ] as { key: string; label: string; color: string }[];

                const activeBrands = BRANDS.filter(
                  (b) => enabledBrands[b.key] !== false,
                );

                const toggleBrand = (key: string) =>
                  setEnabledBrands((prev) => ({ ...prev, [key]: !prev[key] }));

                const togglePassFee = (method: string) =>
                  setPassFeeByMethod((prev) => ({
                    ...prev,
                    [method]: !prev[method],
                  }));

                // toggle component reutilizável
                const Toggle = ({
                  on,
                  onChange,
                }: {
                  on: boolean;
                  onChange: () => void;
                }) => <Switch checked={on} onCheckedChange={() => onChange()} />;

                return (
                  <div className="space-y-6">
                    <SectionHeader
                      title="Maquininha & Taxas"
                      subtitle="Configure as taxas, bandeiras e regras de repasse por modalidade de pagamento."
                    />

                    {/* ── Bandeiras ativas ── */}
                    <div className="border border-slate-100 rounded-lg overflow-hidden">
                      <div className="px-5 py-3 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-slate-600">
                          Bandeiras Ativas
                        </span>
                        <span className="text-[11px] text-slate-400 font-medium">
                          {activeBrands.length} de {BRANDS.length} ativas
                        </span>
                      </div>
                      <div className="p-4 grid grid-cols-2 sm:grid-cols-3 gap-3">
                        {BRANDS.map(({ key, label, color }) => {
                          const on = enabledBrands[key] !== false;
                          return (
                            <button
                              key={key}
                              onClick={() => toggleBrand(key)}
                              className={cn(
                                "flex items-center gap-3 px-4 py-3 rounded-lg border transition-all",
                                on
                                  ? "border-transparent"
                                  : "bg-slate-50 border-slate-200 opacity-50",
                              )}
                              style={
                                on
                                  ? {
                                      backgroundColor: color + "15",
                                      borderColor: color + "40",
                                    }
                                  : {}
                              }
                            >
                              <div
                                className="w-3 h-3 rounded-full shrink-0"
                                style={{
                                  backgroundColor: on ? color : "#cbd5e1",
                                }}
                              />
                              <span
                                className="text-[11px] font-semibold flex-1 text-left"
                                style={{ color: on ? color : "#94a3b8" }}
                              >
                                {label}
                              </span>
                              <div
                                className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-all ${on ? "bg-white border-white" : "bg-transparent border-slate-300"}`}
                                style={
                                  on
                                    ? { boxShadow: `0 0 0 3px ${color}40` }
                                    : {}
                                }
                              >
                                {on && (
                                  <div
                                    className="w-2 h-2 rounded-full"
                                    style={{ backgroundColor: color }}
                                  />
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Payment type tabs */}
                    <Tabs<PayType>
                      items={PAY_TYPE_TABS}
                      value={activePayType}
                      onChange={setActivePayType}
                      label="Tipo de pagamento"
                    >

                    {/* ── Crédito ── */}
                    {activePayType === "credit" && (
                      <div className="space-y-5">
                        {/* Repassar taxa — crédito */}
                        <div className="flex items-center justify-between gap-4 p-4 bg-amber-50 border border-amber-100 rounded-lg">
                          <div className="flex items-start gap-3">
                            <CreditCard
                              size={16}
                              className="text-amber-600 shrink-0 mt-0.5"
                            />
                            <div>
                              <p className="text-[11px] font-semibold text-amber-800">
                                Repassar taxa ao cliente — Crédito
                              </p>
                              <p className="text-[11px] text-amber-700 mt-0.5 leading-relaxed">
                                Ativo: taxa somada ao total cobrado. Ex: R$ 30 +
                                2,5% → R$ 30,75 para o cliente.
                              </p>
                            </div>
                          </div>
                          <Toggle
                            on={!!passFeeByMethod["credit"]}
                            onChange={() => togglePassFee("credit")}
                          />
                        </div>

                        {/* Sem juros até N parcelas — só faz sentido com o repasse ligado */}
                        {passFeeByMethod["credit"] && (
                          <div className="flex items-center justify-between gap-4 p-4 bg-white border border-slate-200 rounded-lg">
                            <div>
                              <p className="text-[12px] font-semibold text-slate-700">
                                Sem juros até
                              </p>
                              <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                                {interestFreeInstallments > 0
                                  ? `Até ${interestFreeInstallments}× a loja absorve a taxa da máquina. A partir de ${interestFreeInstallments + 1}× a taxa é somada ao total do cliente.`
                                  : "0 = repassa a taxa em todas as parcelas. Defina um número para a loja absorver a taxa até essa parcela."}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <Button onClick={() =>
                                  setInterestFreeInstallments((v) => Math.max(0, v - 1))
                                } variant="outline" size="sm" className="px-0 w-8">
                                −
                              </Button>
                              <span className="w-10 text-center font-mono font-semibold text-[16px] text-slate-800">
                                {interestFreeInstallments}×
                              </span>
                              <Button onClick={() =>
                                  setInterestFreeInstallments((v) => Math.min(maxInstallments, v + 1))
                                } variant="outline" size="sm" className="px-0 w-8">
                                +
                              </Button>
                            </div>
                          </div>
                        )}

                        {/* Máximo de parcelas */}
                        <div className="flex items-center justify-between gap-4 p-4 bg-white border border-slate-200 rounded-lg">
                          <div>
                            <p className="text-[12px] font-semibold text-slate-700">
                              Máximo de parcelas
                            </p>
                            <p className="text-[11px] text-slate-400 mt-0.5">
                              Quantas opções aparecem no PDV (1 a 12).
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <Button onClick={() =>
                                setMaxInstallments((v) => Math.max(1, v - 1))
                              } variant="outline" size="sm" className="px-0 w-8">
                              −
                            </Button>
                            <span className="w-10 text-center font-mono font-semibold text-[16px] text-slate-800">
                              {maxInstallments}×
                            </span>
                            <Button onClick={() =>
                                setMaxInstallments((v) => Math.min(24, v + 1))
                              } variant="outline" size="sm" className="px-0 w-8">
                              +
                            </Button>
                          </div>
                        </div>

                        {/* Preview das parcelas ativas */}
                        <div className="flex flex-wrap gap-2 px-1">
                          {Array.from({ length: 24 }, (_, i) => i + 1).map(
                            (n) => (
                              <span
                                key={n}
                                className={cn(
                                  "px-3 py-1 rounded-lg text-[11px] font-semibold border transition-all",
                                  n <= maxInstallments
                                    ? "bg-blue-50 border-blue-200 text-blue-700"
                                    : "bg-slate-50 border-slate-200 text-slate-300 line-through",
                                )}
                              >
                                {n === 1 ? "À vista" : `${n}×`}
                              </span>
                            ),
                          )}
                        </div>

                        {/* Taxas por bandeira */}
                        {activeBrands.map(({ key, label, color }) => {
                          const fees =
                            cardFees[key] ?? Array(maxInstallments).fill(0);
                          return (
                            <div
                              key={key}
                              className="border border-slate-100 rounded-lg overflow-hidden"
                            >
                              <div
                                className="flex items-center gap-3 px-5 py-3"
                                style={{
                                  backgroundColor: color + "15",
                                  borderBottom: `2px solid ${color}30`,
                                }}
                              >
                                <div
                                  className="w-3 h-3 rounded-full"
                                  style={{ backgroundColor: color }}
                                />
                                <span
                                  className="text-[11px] font-semibold"
                                  style={{ color }}
                                >
                                  {label}
                                </span>
                              </div>
                              <div className="p-4 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                                {Array.from(
                                  { length: maxInstallments },
                                  (_, i) => i + 1,
                                ).map((n) => {
                                  const idx = n - 1;
                                  return (
                                    <div key={n} className="space-y-1">
                                      <label className="ds-label">
                                        {n === 1 ? "À Vista" : `${n}× parcelas`}
                                      </label>
                                      <PercentInput value={fees[idx] ?? 0} onChange={(v) => setFeeRate(key, idx, v)} className="font-mono" />
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* ── Débito ── */}
                    {activePayType === "debit" && (
                      <div className="space-y-5">
                        {/* Repassar taxa — débito */}
                        <div className="flex items-center justify-between gap-4 p-4 bg-blue-50 border border-blue-100 rounded-lg">
                          <div className="flex items-start gap-3">
                            <Smartphone
                              size={16}
                              className="text-blue-600 shrink-0 mt-0.5"
                            />
                            <div>
                              <p className="text-[11px] font-semibold text-blue-800">
                                Repassar taxa ao cliente — Débito
                              </p>
                              <p className="text-[11px] text-blue-700 mt-0.5 leading-relaxed">
                                Ativo: taxa somada ao total cobrado no débito.
                              </p>
                            </div>
                          </div>
                          <Toggle
                            on={!!passFeeByMethod["debit"]}
                            onChange={() => togglePassFee("debit")}
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          {activeBrands.map(({ key, label, color }) => {
                            const rate = (cardFees[`debit_${key}`] ?? [0])[0];
                            return (
                              <div
                                key={key}
                                className="border border-slate-100 rounded-lg overflow-hidden"
                              >
                                <div
                                  className="flex items-center gap-3 px-5 py-3"
                                  style={{
                                    backgroundColor: color + "15",
                                    borderBottom: `2px solid ${color}30`,
                                  }}
                                >
                                  <div
                                    className="w-3 h-3 rounded-full"
                                    style={{ backgroundColor: color }}
                                  />
                                  <span
                                    className="text-[11px] font-semibold"
                                    style={{ color }}
                                  >
                                    {label}
                                  </span>
                                </div>
                                <div className="p-4">
                                  <label className="ds-label">
                                    Taxa Débito
                                  </label>
                                  <PercentInput value={rate} onChange={(v) => setDebitRate(key, v)} className="font-mono" />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* ── PIX ── */}
                    {activePayType === "pix" && (
                      <div className="space-y-5">
                        {/* Repassar taxa — PIX */}
                        <div className="flex items-center justify-between gap-4 p-4 bg-emerald-50 border border-emerald-100 rounded-lg">
                          <div className="flex items-start gap-3">
                            <Zap
                              size={16}
                              className="text-emerald-600 shrink-0 mt-0.5"
                            />
                            <div>
                              <p className="text-[11px] font-semibold text-emerald-800">
                                Repassar taxa ao cliente — PIX
                              </p>
                              <p className="text-[11px] text-emerald-700 mt-0.5 leading-relaxed">
                                Ativo: taxa PIX somada ao total cobrado. Muitas
                                maquininhas cobram 0% no PIX.
                              </p>
                            </div>
                          </div>
                          <Toggle
                            on={!!passFeeByMethod["pix"]}
                            onChange={() => togglePassFee("pix")}
                          />
                        </div>

                        <div className="border border-slate-100 rounded-lg overflow-hidden max-w-xs">
                          <div className="flex items-center gap-3 px-5 py-3 bg-emerald-50 border-b-2 border-emerald-100">
                            <Zap size={14} className="text-emerald-600" />
                            <span className="text-[11px] font-semibold text-emerald-700">
                              Taxa PIX
                            </span>
                          </div>
                          <div className="p-4">
                            <PercentInput value={(cardFees["pix"] ?? [0])[0]} onChange={(v) => setPixRate(v)} className="font-mono" />
                          </div>
                        </div>
                      </div>
                    )}
                    </Tabs>

                    <SaveButton
                      onClick={handleSaveCardFees}
                      label="Salvar Taxas"
                    />
                  </div>
                );
              })()}

            {/* ── Crediário & Juros ──────────────────────────────────── */}
            {active === "crediario" && (
              <div className="space-y-6">
                <SectionHeader
                  title="Crediário & Juros"
                  subtitle="Taxa de juros aplicável manualmente a parcelas em atraso — nunca cobrada automaticamente."
                />

                <div className="flex items-center justify-between gap-4 p-4 bg-white border border-slate-200 rounded-lg">
                  <div>
                    <p className="text-[12px] font-semibold text-slate-700">
                      Taxa de juros por atraso
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      % ao mês, aplicado pro-rata sobre os dias de atraso.
                    </p>
                  </div>
                  <Input type="number" min="0" max="30" step="0.1" value={crediarioInterestRate} onChange={(e) =>
                        setCrediarioInterestRate(
                          Math.min(
                            30,
                            Math.max(0, parseFloat(e.target.value) || 0),
                          ),
                        )
                      } className="font-mono" addonRight="%/mês" />
                </div>

                <div className="flex items-center justify-between gap-4 p-4 bg-white border border-slate-200 rounded-lg">
                  <div>
                    <p className="text-[12px] font-semibold text-slate-700">
                      Dias de carência
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Nº de dias após o vencimento antes de sugerir juros.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button onClick={() =>
                        setCrediarioGraceDays((v) => Math.max(0, v - 1))
                      } variant="outline" size="sm" className="px-0 w-8">
                      −
                    </Button>
                    <span className="w-10 text-center font-mono font-semibold text-[16px] text-slate-800">
                      {crediarioGraceDays}d
                    </span>
                    <Button onClick={() =>
                        setCrediarioGraceDays((v) => Math.min(90, v + 1))
                      } variant="outline" size="sm" className="px-0 w-8">
                      +
                    </Button>
                  </div>
                </div>

                <div className="flex items-start gap-3 p-4 bg-amber-50 border border-amber-100 rounded-lg">
                  <AlertTriangle
                    size={16}
                    className="text-amber-600 shrink-0 mt-0.5"
                  />
                  <p className="text-[11px] text-amber-700 leading-relaxed">
                    Juros nunca é cobrado sozinho: essa taxa só serve de
                    sugestão na tela de crediário (Cliente / PDV). Aplicar o
                    valor a uma parcela é sempre uma ação manual do operador.
                  </p>
                </div>

                <p className="text-[11px] font-semibold text-slate-700 border-l-4 border-blue-500 pl-3">
                  Devolução & Troca
                </p>

                <div className="flex items-center justify-between gap-4 p-4 bg-white border border-slate-200 rounded-lg">
                  <div>
                    <p className="text-[12px] font-semibold text-slate-700">
                      Prazo de devolução
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Dias desde a venda — só um aviso na tela de devolução,
                      nunca bloqueia.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button onClick={() =>
                        setReturnDeadlineDays((v) => Math.max(0, v - 1))
                      } variant="outline" size="sm" className="px-0 w-8">
                      −
                    </Button>
                    <span className="w-10 text-center font-mono font-semibold text-[16px] text-slate-800">
                      {returnDeadlineDays}d
                    </span>
                    <Button onClick={() =>
                        setReturnDeadlineDays((v) => Math.min(365, v + 1))
                      } variant="outline" size="sm" className="px-0 w-8">
                      +
                    </Button>
                  </div>
                </div>

                <SaveButton
                  onClick={handleSaveCrediario}
                  label={
                    savingCrediario ? "Salvando..." : "Salvar Configurações"
                  }
                />
              </div>
            )}

            {/* ── E-mail da loja ─────────────────────────────────────────── */}
            {active === "email_connection" &&
              (() => {
                const selectedProvider = EMAIL_PROVIDERS.find(
                  (item) => item.id === emailProvider,
                )!;
                return (
                  <div className="space-y-6">
                    <SectionHeader
                      title="Conectar E-mail da Loja"
                      subtitle="Use a conta da sua loja para enviar documentos aos clientes"
                    />

                    <div className="rounded-lg border border-cyan-100 bg-cyan-50 px-4 py-3.5">
                      <p className="text-[11px] font-semibold text-cyan-800">
                        E-mail dos clientes
                      </p>
                      <p className="mt-1 text-[11px] leading-relaxed text-cyan-800">
                        Esta conta será usada nos envios de orçamento, ordem de
                        serviço, nota fiscal e outros documentos para os seus
                        clientes. Os relatórios automáticos do sistema continuam
                        separados, na seção “Relatórios por Email”.
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-4 rounded-lg border border-slate-200 bg-white p-4">
                      <div className="min-w-0">
                        <p className="text-[12px] font-semibold text-slate-700">
                          Enviar e-mails pelo sistema (contato@boxsys.com.br)
                        </p>
                        <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                          Não precisa configurar nada: os documentos saem em nome da sua
                          loja pelo e-mail da BoxSys e as respostas dos clientes chegam
                          até você. Ao ativar, a conexão com o e-mail próprio da loja
                          fica desativada (só um modo pode ficar ativo por vez).
                        </p>
                      </div>
                      {savingEmailSenderMode ? (
                        <Loader2 size={18} className="shrink-0 animate-spin text-blue-600" />
                      ) : (
                        <Switch
                          checked={emailSenderMode === "system"}
                          onCheckedChange={handleToggleSystemEmail}
                          aria-label="Enviar e-mails pelo sistema"
                        />
                      )}
                    </div>

                    {emailSenderMode === "system" && (
                      <div className="rounded-lg border border-emerald-100 bg-emerald-50 px-4 py-3 text-[11px] leading-relaxed text-emerald-800">
                        Envio pelo sistema ativo. Para usar a conta de e-mail da sua loja,
                        desative a opção acima.
                      </div>
                    )}

                    <fieldset
                      disabled={emailSenderMode === "system"}
                      className={cn(
                        "m-0 min-w-0 space-y-6 border-0 p-0",
                        emailSenderMode === "system" && "pointer-events-none select-none opacity-50",
                      )}
                    >
                    <div
                      className={cn(
                        "flex items-center gap-3 rounded-lg border px-4 py-3",
                        emailConnectionConfigured
                          ? "border-emerald-100 bg-emerald-50"
                          : "border-amber-100 bg-amber-50",
                      )}
                    >
                      {emailConnectionConfigured ? (
                        <CheckCircle2
                          size={18}
                          className="shrink-0 text-emerald-600"
                        />
                      ) : (
                        <AlertTriangle
                          size={18}
                          className="shrink-0 text-amber-600"
                        />
                      )}
                      <div>
                        <p
                          className={cn(
                            "text-[11px] font-semibold",
                            emailConnectionConfigured
                              ? "text-emerald-800"
                              : "text-amber-800",
                          )}
                        >
                          {emailConnectionConfigured
                            ? `Conta conectada: ${storeEmail}`
                            : "Nenhuma conta de e-mail conectada"}
                        </p>
                        <p
                          className={cn(
                            "mt-0.5 text-[11px]",
                            emailConnectionConfigured
                              ? "text-emerald-700"
                              : "text-amber-700",
                          )}
                        >
                          {emailConnectionConfigured
                            ? "Você pode atualizar a senha de aplicativo a qualquer momento."
                            : "Conecte uma conta antes de enviar documentos por e-mail."}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-3">
                      <p className="border-l-4 border-cyan-500 pl-3 text-[11px] font-semibold text-slate-700">
                        1. Escolha seu provedor
                      </p>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {EMAIL_PROVIDERS.map((provider) => (
                          <button
                            key={provider.id}
                            onClick={() => selectEmailProvider(provider.id)}
                            className={cn(
                              "h-9 rounded-lg border px-3 text-[11px] font-semibold transition-all",
                              emailProvider === provider.id
                                ? "border-cyan-500 bg-cyan-50 text-cyan-700 ring-2 ring-cyan-500/10"
                                : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50",
                            )}
                          >
                            {provider.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <Field
                        label="2. E-mail que fará os envios"
                        hint="Ex.: contato@sualoja.com.br"
                      >
                        <TextInput
                          value={storeEmail}
                          onChange={setStoreEmail}
                          type="email"
                          placeholder="contato@sualoja.com.br"
                          autoComplete="email"
                        />
                      </Field>
                      <Field
                        label="Nome exibido para o cliente"
                        hint="Opcional. Se vazio, usamos o endereço de e-mail."
                      >
                        <TextInput
                          value={emailFromName}
                          onChange={setEmailFromName}
                          placeholder="Minha Loja"
                        />
                      </Field>
                    </div>

                    <Field
                      label="3. Senha de aplicativo"
                      hint={
                        emailConnectionConfigured
                          ? "Deixe em branco para manter a senha já salva. Nunca mostramos nem enviamos essa senha de volta ao painel."
                          : "Não use a senha normal do seu e-mail. Gere uma senha de aplicativo seguindo o passo a passo abaixo."
                      }
                    >
                      <TextInput
                        value={emailAppPassword}
                        onChange={setEmailAppPassword}
                        type="password"
                        placeholder="Cole aqui a senha de aplicativo"
                        autoComplete="new-password"
                      />
                    </Field>

                    {emailProvider === "gmail" && (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3.5 text-[11px] leading-relaxed text-amber-950">
                        <p className="font-semibold text-amber-800">
                          O Google informou que “Senhas de app” não está
                          disponível?
                        </p>
                        <p className="mt-1.5">
                          Isso é uma regra da própria conta Google, não um
                          bloqueio da BoxSys. Primeiro ative a verificação em
                          duas etapas. A opção também pode ficar indisponível em
                          contas com Proteção Avançada, somente chave de
                          segurança, conta supervisionada ou política do
                          administrador Google Workspace.
                        </p>
                        <p className="mt-2 font-semibold">
                          Nesses casos, não use a senha normal do Gmail. Escolha
                          “Outro / e-mail profissional” acima e informe o SMTP
                          da empresa, ou use uma conta de e-mail que permita
                          senha de aplicativo.
                        </p>
                      </div>
                    )}

                    {emailProvider === "custom" && (
                      <div className="space-y-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
                        <p className="text-[11px] font-semibold text-slate-600">
                          Dados SMTP do e-mail profissional
                        </p>
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                          <div className="sm:col-span-2">
                            <Field label="Servidor SMTP">
                              <TextInput
                                value={emailSmtpHost}
                                onChange={setEmailSmtpHost}
                                placeholder="smtp.seudominio.com"
                              />
                            </Field>
                          </div>
                          <Field label="Porta">
                            <TextInput
                              value={emailSmtpPort}
                              onChange={setEmailSmtpPort}
                              placeholder="587"
                              mono
                            />
                          </Field>
                        </div>
                        <Toggle
                          checked={emailSmtpSecure}
                          onChange={setEmailSmtpSecure}
                          label="Usar SSL/TLS direto"
                        />
                        <p className="text-[11px] leading-relaxed text-slate-500">
                          Peça esses dados ao suporte do seu provedor de
                          hospedagem. Em geral, a porta 465 usa SSL/TLS direto;
                          a 587 usa STARTTLS e deve ficar desmarcada aqui.
                        </p>
                      </div>
                    )}

                    <div className="rounded-lg border border-slate-200 bg-white p-4">
                      <p className="text-[11px] font-semibold text-slate-700">
                        Passo a passo atualizado para {selectedProvider.label}
                      </p>
                      <ol className="mt-3 list-decimal space-y-2 pl-4 text-[11px] leading-relaxed text-slate-600">
                        {emailProvider === "gmail" && (
                          <>
                            <li>
                              Ative a verificação em duas etapas na sua Conta
                              Google.
                            </li>
                            <li>
                              Abra “Senhas de app”, crie uma senha com o nome{" "}
                              <strong>BoxSys</strong> e copie o código gerado.
                            </li>
                            <li>
                              Cole o código no campo “Senha de aplicativo”,
                              salve e faça o teste.
                            </li>
                          </>
                        )}
                        {(emailProvider === "outlook" ||
                          emailProvider === "hotmail") && (
                          <>
                            <li>
                              Abra as opções avançadas de segurança da sua conta
                              Microsoft e ative a verificação em duas etapas, se
                              ela ainda não estiver ativa.
                            </li>
                            <li>
                              Em “Senhas de aplicativo”, crie uma nova senha e
                              copie o código.
                            </li>
                            <li>
                              Cole o código aqui, salve e envie o teste. Para
                              conta corporativa Microsoft 365, consulte o
                              administrador caso a opção não apareça.
                            </li>
                          </>
                        )}
                        {emailProvider === "yahoo" && (
                          <>
                            <li>
                              Abra a segurança da conta Yahoo e gere uma senha
                              de aplicativo para um app de e-mail.
                            </li>
                            <li>
                              Dê o nome <strong>BoxSys</strong>, copie a senha
                              criada e cole neste formulário.
                            </li>
                            <li>Salve a conexão e envie o teste.</li>
                          </>
                        )}
                        {emailProvider === "icloud" && (
                          <>
                            <li>
                              Entre na sua Conta Apple e confirme que a
                              autenticação de dois fatores está ativa.
                            </li>
                            <li>
                              Em “Senhas específicas de apps”, gere uma senha
                              para <strong>BoxSys</strong>.
                            </li>
                            <li>
                              Cole a senha gerada neste formulário, salve e faça
                              o teste.
                            </li>
                          </>
                        )}
                        {emailProvider === "custom" && (
                          <>
                            <li>
                              Peça ao provedor do seu domínio os dados de SMTP:
                              servidor, porta, tipo de segurança e senha de
                              aplicativo.
                            </li>
                            <li>
                              Preencha os dados acima. Prefira senha de
                              aplicativo em vez da senha principal da conta.
                            </li>
                            <li>
                              Salve e faça o teste para confirmar que o servidor
                              aceita os envios.
                            </li>
                          </>
                        )}
                      </ol>
                      {selectedProvider.guideUrl && (
                        <a
                          href={selectedProvider.guideUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-4 inline-flex text-[11px] font-semibold text-cyan-700 hover:text-cyan-900 hover:underline"
                        >
                          {selectedProvider.guideLabel} ↗
                        </a>
                      )}
                    </div>

                    <div className="flex flex-col gap-2 border-t border-slate-100 pt-6 sm:flex-row sm:justify-end">
                      {emailConnectionConfigured && (
                        <Button onClick={handleDisconnectEmail} disabled={savingEmailConnection} variant="ghost" size="md" className="text-rose-600">
                          Desconectar
                        </Button>
                      )}
                      <Button onClick={handleTestEmailConnection} disabled={
                          !emailConnectionConfigured ||
                          testingEmailConnection ||
                          savingEmailConnection
                        } variant="outline" size="md">
                        {testingEmailConnection ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <Send size={13} />
                        )}{" "}
                        Enviar teste
                      </Button>
                      <Button onClick={handleSaveEmailConnection} disabled={savingEmailConnection} variant="primary" size="md">
                        {savingEmailConnection ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <Save size={13} />
                        )}{" "}
                        Salvar conexão
                      </Button>
                    </div>
                    </fieldset>
                  </div>
                );
              })()}

            {/* ── Relatórios por Email ──────────────────────────────────── */}
            {active === "email_reports" && (
              <div className="space-y-6">
                <SectionHeader
                  title="Relatórios por Email"
                  subtitle="Resumo semanal e mensal de vendas, estoque, contas e crediário — enviado automaticamente"
                />

                <div className="flex items-center justify-between gap-4 p-4 bg-white border border-slate-200 rounded-lg">
                  <div>
                    <p className="text-[12px] font-semibold text-slate-700">
                      Relatório semanal
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Toda segunda-feira às 8h, referente à semana anterior.
                    </p>
                  </div>
                  <Toggle
                    checked={weeklyReportEnabled}
                    onChange={setWeeklyReportEnabled}
                  />
                </div>

                <div className="flex items-center justify-between gap-4 p-4 bg-white border border-slate-200 rounded-lg">
                  <div>
                    <p className="text-[12px] font-semibold text-slate-700">
                      Relatório mensal
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Todo dia 1º do mês, referente ao mês anterior (já
                      fechado).
                    </p>
                  </div>
                  <Toggle
                    checked={monthlyReportEnabled}
                    onChange={setMonthlyReportEnabled}
                  />
                </div>

                <div className="space-y-3">
                  <p className="text-[11px] font-semibold text-slate-700 border-l-4 border-blue-500 pl-3">
                    Destinatários
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Emails que recebem os relatórios. Se a lista estiver vazia,
                    é enviado para todos os usuários com acesso de
                    administrador.
                  </p>
                  {adminEmails.length > 0 && (
                    <div className="px-4 py-2.5 bg-blue-50 border border-blue-100 rounded-lg">
                      <p className="text-[11px] font-semibold text-blue-600 mb-1">
                        {reportRecipientEmails.length === 0
                          ? "Enviando por padrão para os administradores"
                          : "Administradores do sistema"}
                      </p>
                      <p className="text-[11px] text-blue-700 font-medium">
                        {adminEmails.join(", ")}
                      </p>
                    </div>
                  )}
                  <div className="flex gap-2">
                    <Input type="email" value={newReportEmail} onChange={(e) => setNewReportEmail(e.target.value)} onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addReportEmail();
                        }
                      }} placeholder="email@exemplo.com" wrapperClassName="flex-1" />
                    <Button onClick={addReportEmail} variant="primary" size="sm">
                      Adicionar
                    </Button>
                  </div>
                  {reportRecipientEmails.length > 0 && (
                    <div className="space-y-1.5">
                      {reportRecipientEmails.map((email) => (
                        <div
                          key={email}
                          className="flex items-center justify-between gap-3 px-4 py-2.5 bg-slate-50 border border-slate-100 rounded-lg"
                        >
                          <span className="text-[12px] font-semibold text-slate-700">
                            {email}
                          </span>
                          <IconButton onClick={() => removeReportEmail(email)} aria-label="Remover e-mail" variant="ghost" size="xs" className="hover:text-rose-500">
                            <X size={14} />
                          </IconButton>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {hasUnsavedReportRecipients && (
                  <p className="text-[11px] font-semibold text-amber-600 bg-amber-50 border border-amber-100 rounded-lg px-4 py-2">
                    Você tem alterações não salvas na lista de destinatários —
                    clique em "Salvar Configurações" pra confirmar.
                  </p>
                )}
                <SaveButton
                  onClick={handleSaveReports}
                  label={savingReports ? "Salvando..." : "Salvar Configurações"}
                />

                <div className="space-y-3 pt-2">
                  <p className="text-[11px] font-semibold text-slate-700 border-l-4 border-emerald-500 pl-3">
                    Testar envio
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Envia agora, pro período já fechado mais recente — útil pra
                    conferir o email antes de esperar o próximo disparo
                    automático. Salve os destinatários antes de testar.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Button onClick={() => handleSendReportNow("weekly")} disabled={sendingReportNow !== null} variant="outline" size="md" className="w-full">
                      {sendingReportNow === "weekly" ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <Send size={13} />
                      )}{" "}
                      Enviar Semanal Agora
                    </Button>
                    <Button onClick={() => handleSendReportNow("monthly")} disabled={sendingReportNow !== null} variant="outline" size="md" className="w-full">
                      {sendingReportNow === "monthly" ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <Send size={13} />
                      )}{" "}
                      Enviar Mensal Agora
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {/* ── Termos de Garantia ──────────────────────────────────── */}
            {active === "warranty" &&
              (() => {
                const wp = policies as StorePolicies;
                const clauses: string[] =
                  wp.warranty_clauses ?? DEFAULT_POLICIES.warranty_clauses!;

                const setWarranty = (patch: Partial<StorePolicies>) =>
                  setPolicies(patch);

                const updateClause = (idx: number, val: string) => {
                  const next = [...clauses];
                  next[idx] = val;
                  setWarranty({ warranty_clauses: next });
                };

                const addClause = () =>
                  setWarranty({ warranty_clauses: [...clauses, ""] });

                const removeClause = (idx: number) =>
                  setWarranty({
                    warranty_clauses: clauses.filter((_, i) => i !== idx),
                  });

                return (
                  <div className="space-y-8">
                    <SectionHeader
                      title="Termos de Garantia"
                      subtitle="Configure o texto do termo de garantia impresso nos pedidos"
                    />

                    {/* Prazos */}
                    <div className="space-y-3">
                      <p className="text-[11px] font-semibold text-slate-700 border-l-4 border-blue-500 pl-3">
                        Prazos
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                        <div className="bg-slate-50 border border-slate-100 rounded-lg p-5 space-y-3">
                          <div>
                            <p className="text-[11px] font-semibold text-slate-700">
                              Prazo de Garantia
                            </p>
                            <p className="text-[11px] text-slate-400 mt-0.5 font-medium">
                              Em dias a partir da emissão
                            </p>
                          </div>
                          <div className="flex items-center gap-4">
                            <input
                              type="range"
                              min={7}
                              max={365}
                              value={wp.warranty_days ?? 90}
                              onChange={(e) =>
                                setWarranty({
                                  warranty_days: Number(e.target.value),
                                })
                              }
                              className="flex-1 accent-blue-600"
                            />
                            <div className="flex items-center gap-1.5">
                              <span className="text-xl font-semibold text-slate-900 tabular-nums w-10 text-right">
                                {wp.warranty_days ?? 90}
                              </span>
                              <span className="text-[11px] font-semibold text-slate-400">
                                dias
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="bg-slate-50 border border-slate-100 rounded-lg p-5 space-y-3">
                          <div>
                            <p className="text-[11px] font-semibold text-slate-700">
                              Prazo de Atendimento
                            </p>
                            <p className="text-[11px] text-slate-400 mt-0.5 font-medium">
                              Dias corridos para resolução
                            </p>
                          </div>
                          <div className="flex items-center gap-4">
                            <input
                              type="range"
                              min={1}
                              max={90}
                              value={wp.warranty_resolution_days ?? 30}
                              onChange={(e) =>
                                setWarranty({
                                  warranty_resolution_days: Number(
                                    e.target.value,
                                  ),
                                })
                              }
                              className="flex-1 accent-blue-600"
                            />
                            <div className="flex items-center gap-1.5">
                              <span className="text-xl font-semibold text-slate-900 tabular-nums w-10 text-right">
                                {wp.warranty_resolution_days ?? 30}
                              </span>
                              <span className="text-[11px] font-semibold text-slate-400">
                                dias
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Título */}
                    <div className="space-y-3">
                      <p className="text-[11px] font-semibold text-slate-700 border-l-4 border-blue-500 pl-3">
                        Título do Termo
                      </p>
                      <TextInput
                        value={
                          wp.warranty_title ?? "Termos e Condições de Garantia"
                        }
                        onChange={(v) => setWarranty({ warranty_title: v })}
                        placeholder="Termos e Condições de Garantia"
                      />
                    </div>

                    {/* Cláusulas */}
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <p className="text-[11px] font-semibold text-slate-700 border-l-4 border-blue-500 pl-3">
                          Cláusulas
                        </p>
                        <Button onClick={addClause} variant="outline" size="sm">
                          + Adicionar Cláusula
                        </Button>
                      </div>
                      <p className="text-[11px] text-slate-400 font-medium">
                        Use{" "}
                        <strong className="text-slate-600">
                          {"{{warranty_days}}"}
                        </strong>{" "}
                        e{" "}
                        <strong className="text-slate-600">
                          {"{{resolution_days}}"}
                        </strong>{" "}
                        para inserir os prazos automaticamente no texto.
                      </p>
                      <div className="space-y-3">
                        {clauses.map((clause, idx) => (
                          <div key={idx} className="flex gap-3 items-start">
                            <div className="w-6 h-6 rounded-full bg-slate-900 text-white flex items-center justify-center text-[11px] font-semibold shrink-0 mt-3">
                              {idx + 1}
                            </div>
                            <Textarea value={clause} onChange={(e) =>
                                updateClause(idx, e.target.value)
                              } placeholder={`Cláusula ${idx + 1}...`} className="h-20" wrapperClassName="flex-1" />
                            <Button onClick={() => removeClause(idx)} variant="ghost" size="xs" className="text-rose-600">
                              <X size={11} strokeWidth={3} />
                            </Button>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Preview */}
                    <div className="space-y-3">
                      <p className="text-[11px] font-semibold text-slate-700 border-l-4 border-emerald-500 pl-3">
                        Pré-visualização
                      </p>
                      <div className="border border-slate-200 rounded-lg p-5 bg-slate-50 font-mono text-[11px] leading-relaxed text-slate-700 space-y-2">
                        <strong className="text-sm font-sans font-semibold text-slate-900 block mb-3">
                          {wp.warranty_title ??
                            "Termos e Condições de Garantia"}
                        </strong>
                        {clauses.map((c, i) => (
                          <div key={i} className="flex gap-2">
                            <span className="text-emerald-600 font-semibold shrink-0">
                              ✓
                            </span>
                            <span>
                              {c
                                .replace(
                                  /\{\{warranty_days\}\}/g,
                                  String(wp.warranty_days ?? 90),
                                )
                                .replace(
                                  /\{\{resolution_days\}\}/g,
                                  String(wp.warranty_resolution_days ?? 30),
                                )}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <SaveButton
                      onClick={handleSaveTenant}
                      label="Salvar Termos"
                    />
                  </div>
                );
              })()}

            {/* ── Corte de vidro (vidraçaria): sangria e margem padrão ──── */}
            {active === "glass_cutting" && (
              <div className="space-y-6">
                <GlassOptionsSettings
                  value={(policies as StorePolicies).glass_options ?? {}}
                  onChange={(next) => setPolicies({ glass_options: next })}
                />
                <div className="border-t border-slate-200" />
                <GlassPricesSettings
                  value={((policies as StorePolicies).glass_prices ?? []) as GlassPriceRow[]}
                  options={(policies as StorePolicies).glass_options}
                  onChange={(next) => setPolicies({ glass_prices: next as StorePolicies["glass_prices"] })}
                />
                <div className="border-t border-slate-200" />
                <GlassExtrasSettings
                  value={((policies as StorePolicies).glass_extras ?? []) as GlassExtra[]}
                  onChange={(next) => setPolicies({ glass_extras: next.filter((e) => e.name.trim()) as StorePolicies["glass_extras"] })}
                />
                <div className="border-t border-slate-200" />
                <GlassDefaultsSettings
                  value={(policies as StorePolicies).glass_defaults ?? {}}
                  onChange={(next) => setPolicies({ glass_defaults: next })}
                />
                <SaveButton onClick={handleSaveTenant} label="Salvar configurações da vidraçaria" />
              </div>
            )}

            {/* ── Checklists de Ordem de Serviço ────────────────────────── */}
            {active === "service_checklists" &&
              (() => {
                const sp = policies as StorePolicies;
                const checklists = sp.service_order_checklists ?? {};
                const categories = Object.keys(checklists);

                const setChecklists = (
                  next: Record<string, { label: string }[]>,
                ) => setPolicies({ service_order_checklists: next });

                const addCategory = () => {
                  const name = window.prompt(
                    "Nome da categoria (ex: Notebook, Som, Celular):",
                  );
                  if (!name || checklists[name]) return;
                  setChecklists({ ...checklists, [name]: [] });
                };

                const removeCategory = (cat: string) => {
                  if (
                    !window.confirm(
                      `Remover a categoria "${cat}" e seu checklist?`,
                    )
                  )
                    return;
                  const next = { ...checklists };
                  delete next[cat];
                  setChecklists(next);
                };

                const addItem = (cat: string) =>
                  setChecklists({
                    ...checklists,
                    [cat]: [...(checklists[cat] ?? []), { label: "" }],
                  });

                const updateItem = (
                  cat: string,
                  idx: number,
                  label: string,
                ) => {
                  const items = [...(checklists[cat] ?? [])];
                  items[idx] = { label };
                  setChecklists({ ...checklists, [cat]: items });
                };

                const removeItem = (cat: string, idx: number) => {
                  const items = (checklists[cat] ?? []).filter(
                    (_, i) => i !== idx,
                  );
                  setChecklists({ ...checklists, [cat]: items });
                };

                return (
                  <div className="space-y-8">
                    <SectionHeader
                      title="Checklists de Ordem de Serviço"
                      subtitle="Configure o checklist de entrada usado em cada categoria de equipamento (notebooks, sons, celulares, etc.)"
                    />

                    <div className="flex items-center justify-between">
                      <p className="text-[11px] font-semibold text-slate-700 border-l-4 border-blue-500 pl-3">
                        Categorias
                      </p>
                      <Button onClick={addCategory} variant="outline" size="sm">
                        + Nova Categoria
                      </Button>
                    </div>

                    {categories.length === 0 ? (
                      <p className="text-[11px] text-slate-400 font-medium">
                        Nenhuma categoria configurada ainda. Crie uma categoria
                        (ex: "Notebook") para poder montar o checklist de
                        entrada usado nas Ordens de Serviço.
                      </p>
                    ) : (
                      <div className="space-y-6">
                        {categories.map((cat) => (
                          <div
                            key={cat}
                            className="bg-slate-50 border border-slate-100 rounded-lg p-5 space-y-3"
                          >
                            <div className="flex items-center justify-between">
                              <p className="text-[12px] font-semibold text-slate-800">
                                {cat}
                              </p>
                              <div className="flex items-center gap-2">
                                <Button onClick={() => addItem(cat)} variant="outline" size="xs">
                                  + Item
                                </Button>
                                <Button onClick={() => removeCategory(cat)} variant="ghost" size="xs" className="text-rose-600">
                                  <X size={11} strokeWidth={3} />
                                </Button>
                              </div>
                            </div>
                            <div className="space-y-2">
                              {(checklists[cat] ?? []).length === 0 ? (
                                <p className="text-[11px] text-slate-400">
                                  Nenhum item — clique em "+ Item" para
                                  adicionar (ex: "Liga", "Tela sem trincos",
                                  "Carregador incluso").
                                </p>
                              ) : (
                                (checklists[cat] ?? []).map((item, idx) => (
                                  <div
                                    key={idx}
                                    className="flex gap-2 items-center"
                                  >
                                    <div className="w-5 h-5 rounded-full bg-slate-900 text-white flex items-center justify-center text-[11px] font-semibold shrink-0">
                                      {idx + 1}
                                    </div>
                                    <TextInput
                                      value={item.label}
                                      onChange={(v) => updateItem(cat, idx, v)}
                                      placeholder={`Item ${idx + 1} do checklist...`}
                                      className="h-9"
                                    />
                                    <Button onClick={() => removeItem(cat, idx)} variant="ghost" size="xs" className="text-rose-600">
                                      <X size={10} strokeWidth={3} />
                                    </Button>
                                  </div>
                                ))
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <SaveButton
                      onClick={handleSaveTenant}
                      label="Salvar Checklists"
                    />
                  </div>
                );
              })()}

            {/* ── Maquininha (API) ────────────────────────────────────── */}
            {active === "terminal" && (
              <div className="space-y-8">
                <SectionHeader
                  title="Maquininha (API)"
                  subtitle="Conecte sua maquininha via API para registrar vendas automaticamente no sistema"
                />

                {/* Provider */}
                <div className="space-y-3">
                  <Field label="Provedor / Adquirente">
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {TERMINAL_PROVIDERS.map((p) => (
                        <button
                          key={p.id}
                          onClick={() => {
                            setTerminalProvider(p.id);
                            setTerminalPingStatus("idle");
                          }}
                          className={`flex items-center gap-2 px-3 py-2.5 rounded-lg border text-[11px] font-semibold transition-all ${
                            terminalProvider === p.id
                              ? "border-current bg-slate-50"
                              : "border-slate-200 text-slate-400 hover:border-slate-300"
                          }`}
                          style={
                            terminalProvider === p.id
                              ? { color: p.color, borderColor: p.color }
                              : {}
                          }
                        >
                          <Terminal size={13} />
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </Field>
                </div>

                {/* Sandbox toggle */}
                <Field
                  label="Ambiente"
                  hint="Use Sandbox para testes; Produção para vendas reais"
                >
                  <div className="flex gap-2">
                    {[
                      { val: true, label: "Sandbox (testes)" },
                      { val: false, label: "Produção" },
                    ].map(({ val, label }) => (
                      <button
                        key={String(val)}
                        onClick={() => setTerminalSandbox(val)}
                        className={`flex-1 px-3 py-2 rounded-lg border text-[11px] font-semibold transition-all ${
                          terminalSandbox === val
                            ? val
                              ? "bg-amber-50 border-amber-400 text-amber-700"
                              : "bg-emerald-50 border-emerald-400 text-emerald-700"
                            : "border-slate-200 text-slate-400 hover:border-slate-300"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </Field>

                {/* Credentials — campos dinâmicos por provedor selecionado */}
                <div className="space-y-4">
                  {TERMINAL_CREDENTIAL_FIELDS[terminalProvider].map((f) => (
                    <Field key={f.key} label={f.label}>
                      <Input type={f.secret ? "password" : "text"} value={terminalCredentials[f.key] ?? ""} onChange={(e) =>
                          setTerminalCredentials((prev) => ({
                            ...prev,
                            [f.key]: e.target.value,
                          }))
                        } placeholder={f.placeholder} className="font-mono" />
                    </Field>
                  ))}
                </div>

                {/* Ping / Test */}
                <div className="flex items-center gap-3">
                  <Button onClick={handlePingTerminal} disabled={
                      terminalPingStatus === "loading" ||
                      terminalFieldsMissing()
                    } variant="outline" size="md">
                    {terminalPingStatus === "loading" ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Zap size={13} />
                    )}
                    Testar Conexão
                  </Button>
                  {terminalPingStatus === "ok" && (
                    <span className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-600">
                      <CheckCircle2 size={14} /> Conectado com sucesso
                    </span>
                  )}
                  {terminalPingStatus === "fail" && (
                    <span className="flex items-center gap-1.5 text-[11px] font-semibold text-red-500">
                      <XCircle size={14} /> Falha na conexão — verifique as
                      credenciais
                    </span>
                  )}
                </div>

                <SaveButton
                  onClick={handleSaveTerminal}
                  label={terminalSaving ? "Salvando..." : "Salvar Configuração"}
                />
              </div>
            )}

            {active === "receipts" && <div className="space-y-6">
              <SectionHeader title="Notinhas e Comprovantes" subtitle="Personalize o aviso que seus clientes recebem ao final da compra" />
              <section className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/50 p-4 sm:p-5">
                <div>
                  <h3 className="text-xs font-semibold text-slate-800">Logo da loja nas notinhas</h3>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-500">Imprime o logo da loja (Configurações → Dados da loja) no topo da notinha de venda, da reimpressão de recibo e do cupom fiscal (NFC-e). Funciona na impressora térmica do app desktop e nos PDFs.</p>
                </div>
                <ReceiptLogoSwitch checked={policies.receipt_logo === true} onCheckedChange={receipt_logo => setPolicies({ receipt_logo })} label="Exibir logo nas notinhas" />
                {policies.receipt_logo === true && !tenant?.logo_url && <p className="text-[11px] font-medium text-amber-700">A loja ainda não tem logo cadastrado — envie o logo em Dados da loja para ele aparecer.</p>}
              </section>
              <ReceiptFooterSettings value={policies.receipt_footer} onChange={receipt_footer => setPolicies({ receipt_footer })} />
              <SaveButton onClick={handleSaveReceiptFooter} label={saving ? "Salvando..." : "Salvar configuração das notinhas"} />
            </div>}

            {/* ── Controle de Caixa ──────────────────────────────────── */}
            {active === "cash_session" && (
              <div className="space-y-8">
                <SectionHeader
                  title="Controle de Caixa"
                  subtitle="Exija abertura e fechamento de caixa para operar o PDV"
                />

                <div className="bg-slate-50 border border-slate-100 rounded-lg p-5 space-y-4 max-w-lg">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-[11px] font-semibold text-slate-700">
                        Exigir abertura/fechamento de caixa
                      </p>
                      <p className="text-[11px] text-slate-400 font-medium mt-1 leading-relaxed">
                        Quando ativado, o PDV bloqueia novas vendas até o
                        operador abrir o caixa informando o valor inicial em
                        dinheiro. Ao final do expediente, o fechamento é feito
                        às cegas: o valor esperado só aparece depois de
                        confirmado o valor contado.
                      </p>
                    </div>
                    <Toggle
                      checked={!!tenant?.require_cash_session}
                      onChange={(v) => setT({ require_cash_session: v })}
                    />
                  </div>
                </div>

                <div className="bg-slate-50 border border-slate-100 rounded-lg p-5 space-y-4 max-w-lg">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-[11px] font-semibold text-slate-700">
                        Imprimir via de fechamento de caixa
                      </p>
                      <p className="text-[11px] text-slate-400 font-medium mt-1 leading-relaxed">
                        Ao confirmar o fechamento, imprime automaticamente um
                        comprovante com o resumo do que entrou e saiu no caixa,
                        detalhado por forma de pagamento (dinheiro, débito,
                        crédito, PIX).
                      </p>
                    </div>
                    <Toggle
                      checked={!!tenant?.print_cash_close_receipt}
                      onChange={(v) => setT({ print_cash_close_receipt: v })}
                    />
                  </div>
                </div>

                <div className="bg-slate-50 border border-slate-100 rounded-lg p-5 space-y-4 max-w-lg">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-[11px] font-semibold text-slate-700">
                        Deslogar ao fechar o caixa
                      </p>
                      <p className="text-[11px] text-slate-400 font-medium mt-1 leading-relaxed">
                        Ao confirmar o fechamento, encerra a sessão do operador
                        no PDV — útil quando vários operadores revezam o mesmo
                        terminal em turnos diferentes.
                      </p>
                    </div>
                    <Toggle
                      checked={!!tenant?.logout_on_cash_close}
                      onChange={(v) => setT({ logout_on_cash_close: v })}
                    />
                  </div>
                </div>

                <div className="bg-slate-50 border border-slate-100 rounded-lg p-5 space-y-4 max-w-lg">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-[11px] font-semibold text-slate-700">
                        Vender sem controle de estoque
                      </p>
                      <p className="text-[11px] text-slate-400 font-medium mt-1 leading-relaxed">
                        Permite finalizar vendas mesmo com estoque zerado ou
                        insuficiente. O estoque do produto não será alterado
                        pela venda.
                      </p>
                    </div>
                    <Toggle
                      checked={!!tenant?.sell_without_stock_control}
                      onChange={(v) => setT({ sell_without_stock_control: v })}
                    />
                  </div>
                </div>

                <div className="bg-slate-50 border border-slate-100 rounded-lg p-5 space-y-4 max-w-lg">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-[11px] font-semibold text-slate-700">
                        Imprimir cupom automaticamente
                      </p>
                      <p className="text-[11px] text-slate-400 font-medium mt-1 leading-relaxed">
                        Ao concluir a venda, imprime o cupom não fiscal sem
                        precisar clicar em nada — funciona apenas no
                        aplicativo desktop (Electron) com impressora térmica
                        configurada. Nunca afeta a emissão de NFC-e, que
                        continua manual.
                      </p>
                    </div>
                    <Toggle
                      checked={!!tenant?.auto_print_receipt}
                      onChange={(v) => setT({ auto_print_receipt: v })}
                    />
                  </div>
                  <div className="border-t border-slate-200 pt-4">
                    <p className="text-[11px] font-semibold text-slate-700">Vias do cupom de venda</p>
                    <p className="text-[11px] text-slate-400 font-medium mt-1 leading-relaxed">
                      Com 2 vias, o cupom sai duas vezes seguidas na térmica, marcado "VIA DO CLIENTE" e "VIA DA LOJA".
                      Vale para todos os computadores da loja. Fechamento de caixa e carnê saem em 1 via.
                    </p>
                    <select
                      value={String(tenant?.receipt_copies === 2 ? 2 : 1)}
                      onChange={(e) => setT({ receipt_copies: Number(e.target.value) })}
                      className="mt-2 w-full max-w-xs h-9 rounded-lg border border-slate-200 bg-white px-3 text-[12px] font-medium text-slate-700"
                    >
                      <option value="1">1 via</option>
                      <option value="2">2 vias (cliente e loja)</option>
                    </select>
                    <p className="text-[10px] text-slate-400 mt-1">Clique em "Salvar" no fim desta tela para aplicar.</p>
                  </div>
                </div>

                <SaveButton
                  onClick={handleSaveTenant}
                  label={saving ? "Salvando..." : "Salvar Configuração"}
                />
              </div>
            )}

            {/* ── Preferências do Painel ──────────────────────────────── */}
            {active === "preferences" && (
              <div className="space-y-8">
                <SectionHeader
                  title="Preferências do Painel"
                  subtitle="Configurações pessoais do painel administrativo"
                />

                {/* theme */}
                <div className="space-y-3">
                  <p className="text-[11px] font-semibold text-slate-700 border-l-4 border-blue-500 pl-3">
                    Tema do Painel
                  </p>
                  <div className="grid grid-cols-2 gap-3 max-w-xs">
                    {(["light", "dark"] as const).map((t) => (
                      <button
                        key={t}
                        onClick={() => setPanelTheme(t)}
                        className={cn(
                          "flex flex-col items-center gap-2 p-5 rounded-lg border transition-all",
                          panelTheme === t
                            ? "border-blue-600 bg-blue-50"
                            : "border-slate-100 hover:border-slate-200 bg-white",
                        )}
                      >
                        {t === "light" ? (
                          <Sun
                            size={22}
                            className={
                              panelTheme === t
                                ? "text-blue-600"
                                : "text-slate-300"
                            }
                          />
                        ) : (
                          <Moon
                            size={22}
                            className={
                              panelTheme === t
                                ? "text-blue-600"
                                : "text-slate-300"
                            }
                          />
                        )}
                        <span className="text-[11px] font-semibold text-slate-600">
                          {t === "light" ? "Claro" : "Escuro"}
                        </span>
                        {panelTheme === t && (
                          <Check
                            size={12}
                            strokeWidth={3}
                            className="text-blue-600"
                          />
                        )}
                      </button>
                    ))}
                  </div>
                  <p className="text-[11px] text-slate-400 font-medium px-1">
                    O tema escuro será aplicado no próximo login.
                  </p>
                </div>

                {/* low stock alert */}
                <div className="space-y-3">
                  <p className="text-[11px] font-semibold text-slate-700 border-l-4 border-amber-500 pl-3">
                    Alerta de Estoque Baixo
                  </p>
                  <div className="bg-slate-50 border border-slate-100 rounded-lg p-5 space-y-4 max-w-sm">
                    <div className="flex items-center gap-3">
                      <AlertTriangle
                        size={16}
                        className="text-amber-500 shrink-0"
                      />
                      <p className="text-[11px] text-slate-600 font-medium leading-relaxed">
                        Exibir alerta no painel quando o estoque de um produto
                        ficar abaixo de{" "}
                        <strong className="text-slate-900 font-semibold">
                          {lowStockAlert}
                        </strong>{" "}
                        unidades.
                      </p>
                    </div>
                    <div className="flex items-center gap-4">
                      <Package size={14} className="text-slate-400 shrink-0" />
                      <input
                        type="range"
                        min={1}
                        max={50}
                        value={lowStockAlert}
                        onChange={(e) =>
                          setLowStockAlert(Number(e.target.value))
                        }
                        className="flex-1 accent-amber-500"
                      />
                      <span className="text-xl font-semibold text-slate-900 w-10 text-center tabular-nums">
                        {lowStockAlert}
                      </span>
                    </div>
                  </div>
                </div>

                {/* push notifications */}
                <div className="space-y-3">
                  <p className="text-[11px] font-semibold text-slate-700 border-l-4 border-blue-500 pl-3">
                    Notificações Push
                  </p>
                  <div className="max-w-xl rounded-lg border border-slate-200 bg-white p-4 sm:p-5">
                    <div className="flex items-center gap-3">
                      <div className="flex shrink-0 -space-x-2">
                        <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-white bg-blue-50 text-[#297ed1]">
                          <Smartphone size={18} />
                        </div>
                        <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-white bg-orange-50 text-[#e88905]">
                          <Monitor size={18} />
                        </div>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-[11px] font-semibold text-slate-900">
                          Alertas em todos os dispositivos
                        </p>
                        <p className="text-[11px] text-slate-500 font-medium leading-relaxed mt-1">
                          Avisa sobre contas a pagar vencendo e estoque baixo,
                          mesmo com o app fechado.
                        </p>
                        {!isPushSupported() && (
                          <p className="text-[11px] text-amber-600 font-semibold mt-1">
                            Este navegador não suporta notificações push.
                          </p>
                        )}
                      </div>
                      {pushSaving ? (
                        <Loader2 size={18} className="animate-spin text-blue-600" />
                      ) : (
                        <Switch
                          checked={pushEnabled}
                          disabled={!isPushSupported()}
                          onCheckedChange={(checked) => handleTogglePush(checked)}
                          aria-label="Notificações push"
                        />
                      )}
                    </div>
                    <div className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-3 text-[11px] font-semibold text-slate-400">
                      <Bell size={13} className="text-[#297ed1]" /> Notificações
                      sincronizadas no celular e no desktop
                    </div>
                  </div>
                </div>

                {/* language */}
                <div className="space-y-3">
                  <p className="text-[11px] font-semibold text-slate-700 border-l-4 border-blue-500 pl-3">
                    Idioma do Painel
                  </p>
                  <div className="flex gap-3 flex-wrap">
                    {[
                      { code: "pt-BR", label: "Português (BR)" },
                      { code: "en-US", label: "English (US)" },
                      { code: "es-ES", label: "Español" },
                    ].map(({ code, label }) => (
                      <button
                        key={code}
                        onClick={() => setPanelLang(code)}
                        className={cn(
                          "px-5 h-10 rounded-lg text-[11px] font-semibold border transition-all",
                          panelLang === code
                            ? "border-blue-600 bg-blue-50 text-blue-700"
                            : "border-slate-100 text-slate-500 hover:border-slate-200 bg-white",
                        )}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <p className="text-[11px] text-slate-400 font-medium px-1">
                    Suporte multilíngue completo em breve.
                  </p>
                </div>

                {/* printer size */}
                <div className="space-y-3">
                  <p className="text-[11px] font-semibold text-slate-700 border-l-4 border-violet-500 pl-3">
                    Impressora de Comprovantes
                  </p>
                  <p className="text-[11px] text-slate-400 font-medium px-1">
                    Selecione o modelo da sua impressora para que o comprovante
                    seja gerado no tamanho correto.
                  </p>
                  <div className="grid grid-cols-3 gap-3 max-w-sm">
                    {(
                      [
                        {
                          value: "58mm",
                          label: "58mm",
                          desc: "Térmica pequena",
                          example: "KNUP, Bematech 55",
                        },
                        {
                          value: "80mm",
                          label: "80mm",
                          desc: "Térmica padrão",
                          example: "Epson TM, Elgin",
                        },
                        {
                          value: "A4",
                          label: "A4",
                          desc: "Laser / Jato",
                          example: "Impressora comum",
                        },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.value}
                        onClick={() => setPrinterSize(opt.value)}
                        className={cn(
                          "flex flex-col items-center gap-1.5 p-4 rounded-lg border transition-all text-center",
                          printerSize === opt.value
                            ? "border-violet-600 bg-violet-50"
                            : "border-slate-100 hover:border-slate-200 bg-white",
                        )}
                      >
                        {/* mini receipt icon */}
                        <div
                          className={cn(
                            "rounded flex items-end justify-center shrink-0 border",
                            opt.value === "58mm"
                              ? "w-5 h-7"
                              : opt.value === "80mm"
                                ? "w-6 h-7"
                                : "w-7 h-7",
                            printerSize === opt.value
                              ? "border-violet-400 bg-violet-100"
                              : "border-slate-200 bg-slate-50",
                          )}
                        >
                          <div className={cn("w-full mb-1 space-y-0.5 px-0.5")}>
                            <div
                              className={cn(
                                "h-px rounded",
                                printerSize === opt.value
                                  ? "bg-violet-400"
                                  : "bg-slate-300",
                              )}
                            />
                            <div
                              className={cn(
                                "h-px rounded",
                                printerSize === opt.value
                                  ? "bg-violet-400"
                                  : "bg-slate-300",
                              )}
                            />
                            <div
                              className={cn(
                                "h-px rounded w-2/3",
                                printerSize === opt.value
                                  ? "bg-violet-400"
                                  : "bg-slate-300",
                              )}
                            />
                          </div>
                        </div>
                        <span
                          className={cn(
                            "text-[11px] font-semibold",
                            printerSize === opt.value
                              ? "text-violet-700"
                              : "text-slate-700",
                          )}
                        >
                          {opt.label}
                        </span>
                        <span className="text-[11px] font-medium text-slate-400 leading-tight">
                          {opt.desc}
                        </span>
                        <span className="text-[7.5px] text-slate-300 leading-tight">
                          {opt.example}
                        </span>
                        {printerSize === opt.value && (
                          <Check
                            size={10}
                            strokeWidth={3}
                            className="text-violet-600"
                          />
                        )}
                      </button>
                    ))}
                  </div>
                  <div className="max-w-sm space-y-1 pt-1">
                    <p className="text-[11px] font-semibold text-slate-600 px-1">
                      Largura do cupom na impressora térmica
                    </p>
                    <select
                      value={thermalCols}
                      onChange={(e) => setThermalCols(e.target.value as "42" | "32")}
                      className="w-full h-9 rounded-lg border border-slate-200 bg-white px-3 text-[12px] font-medium text-slate-700"
                    >
                      <option value="42">Padrão (80mm / 42 colunas)</option>
                      <option value="32">Impressora pequena 58mm (32 colunas)</option>
                    </select>
                    <p className="text-[10px] text-slate-400 px-1">
                      Escolha 58mm se o cupom sai com linhas quebradas ou desalinhadas (ex.: Laranjinha, KNUP). Vale só para este computador (app desktop).
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 p-4 bg-amber-50 border border-amber-100 rounded-lg">
                  <Bell size={14} className="text-amber-600 shrink-0" />
                  <p className="text-[11px] text-amber-800 font-medium">
                    Notificações por email para alertas de estoque e novos
                    pedidos podem ser configuradas nas preferências avançadas.
                  </p>
                </div>

                <SaveButton
                  onClick={handleSavePrefs}
                  label="Salvar Preferências"
                />
              </div>
            )}

            {/* ── Segurança ───────────────────────────────────────────── */}
            {active === "security" && (
              <div className="space-y-6">
                <SectionHeader
                  title="Segurança"
                  subtitle="Credenciais de acesso ao painel administrativo"
                />
                <div className="max-w-sm space-y-4">
                  <Field label="Nova Senha">
                    <Input type="password" value={newPass} onChange={(e) => setNewPass(e.target.value)} placeholder="••••••••" />
                  </Field>
                  <Field label="Confirme a Nova Senha">
                    <Input
                      type="password"
                      value={confirmPass}
                      onChange={(e) => setConfirmPass(e.target.value)}
                      placeholder="••••••••"
                      error={
                        confirmPass && newPass !== confirmPass
                          ? "As senhas não coincidem"
                          : undefined
                      }
                    />
                  </Field>

                  <div className="p-4 bg-slate-50 border border-slate-100 rounded-lg space-y-1">
                    <p className="text-[11px] font-semibold text-slate-500">
                      Requisitos
                    </p>
                    {[
                      { ok: newPass.length >= 8, label: "Mínimo 8 caracteres" },
                      {
                        ok: /[A-Z]/.test(newPass),
                        label: "Uma letra maiúscula",
                      },
                      { ok: /\d/.test(newPass), label: "Um número" },
                    ].map(({ ok, label }) => (
                      <div key={label} className="flex items-center gap-2">
                        <div
                          className={cn(
                            "w-3 h-3 rounded-full shrink-0 transition-all",
                            ok ? "bg-emerald-500" : "bg-slate-200",
                          )}
                        />
                        <span
                          className={cn(
                            "text-[11px] font-semibold",
                            ok ? "text-emerald-700" : "text-slate-400",
                          )}
                        >
                          {label}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-6 border-t border-slate-100 flex justify-end">
                  <Button onClick={handleChangePassword} disabled={saving || !newPass || newPass !== confirmPass} variant="danger" size="md">
                    <Lock size={14} strokeWidth={2.5} />
                    {saving ? "Alterando..." : "Alterar Credenciais"}
                  </Button>
                </div>
              </div>
            )}

            {/* ── Time & Acessos ──────────────────────────────────────── */}
            {active === "users" && <TeamSection />}

            {/* ── App Desktop PDV ─────────────────────────────────────── */}
            {active === "desktop" && (
              <div className="space-y-6">
                <SectionHeader
                  title="App Desktop PDV"
                  subtitle="Instale o terminal de vendas no computador do caixa — funciona até sem internet"
                />

                {/* Offline highlight */}
                <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 flex items-start gap-3">
                  <div className="w-9 h-9 rounded-lg bg-amber-100 flex items-center justify-center shrink-0">
                    <WifiOff size={16} className="text-amber-600" />
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold text-amber-800">
                      Funciona Offline
                    </p>
                    <p className="text-[11px] text-amber-700 mt-1 leading-relaxed">
                      Se a internet cair, o PDV continua vendendo normalmente.
                      As vendas ficam salvas no computador e são sincronizadas
                      automaticamente quando a conexão voltar — sem perder
                      nenhuma venda e com a data correta no fluxo de caixa.
                    </p>
                  </div>
                </div>

                {/* Microsoft Store — recomendado: o Windows confia em apps da Store, então não há bloqueio
                    do "Controle inteligente de aplicativos" (Smart App Control), que barra o .exe sem assinatura. */}
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-5 max-w-sm">
                  <p className="text-[13px] font-semibold text-blue-900">Instalar pela Microsoft Store (recomendado)</p>
                  <p className="text-[11px] text-blue-800 mt-1 leading-relaxed">
                    Sem avisos de segurança do Windows e com atualização automática pela própria Store.
                    Ideal para computadores novos com Windows 11.
                  </p>
                  <a
                    href="https://apps.microsoft.com/detail/9P5KFS9P8FZ9?hl=pt-BR&gl=BR"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-3 inline-flex items-center gap-1.5 px-4 h-9 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold transition-colors"
                  >
                    <Download size={12} /> Abrir na Microsoft Store
                  </a>
                  <p className="text-[10px] text-blue-700 mt-2 leading-relaxed">
                    Use só uma versão por computador (Store ou .exe): os dados locais e o modo offline não são compartilhados entre elas.
                  </p>
                </div>

                {/* Download cards — sempre a versão mais recente publicada no GitHub Releases */}
                <div className="grid grid-cols-1 gap-4 max-w-sm">
                  {[
                    {
                      os: "Windows",
                      desc: "Windows 10 ou superior",
                      file: "https://github.com/edueloi/store-stock/releases/latest/download/StoreBoxSys-Setup.exe",
                      ext: ".exe",
                    },
                  ].map(({ os, desc, file, ext }) => (
                    <button
                      key={os}
                      type="button"
                      onClick={() => {
                        // Sem target="_blank": o navegador segue o redirect do GitHub e
                        // baixa direto, sem abrir/fechar uma aba visível no meio do caminho.
                        const link = document.createElement("a");
                        link.href = file;
                        link.rel = "noopener noreferrer";
                        document.body.appendChild(link);
                        link.click();
                        link.remove();
                        toast.info(`Baixando BoxSys PDV para ${os}...`);
                      }}
                      className="group bg-white border border-slate-200 rounded-lg p-5 flex flex-col items-center text-center hover:border-blue-300 hover:shadow-blue-50 transition-all"
                    >
                      <div className="w-12 h-12 rounded-lg bg-slate-100 group-hover:bg-blue-50 flex items-center justify-center mb-3 transition-colors">
                        <Monitor
                          size={22}
                          className="text-slate-400 group-hover:text-blue-600 transition-colors"
                        />
                      </div>
                      <p className="text-[13px] font-semibold text-slate-900">
                        {os}
                      </p>
                      <p className="text-[11px] text-slate-400 font-semibold mt-0.5">
                        {desc}
                      </p>
                      <span className="mt-4 inline-flex items-center gap-1.5 px-4 h-9 rounded-lg bg-slate-900 group-hover:bg-blue-600 text-white text-[11px] font-semibold transition-colors">
                        <Download size={12} /> Baixar {ext}
                      </span>
                    </button>
                  ))}
                </div>

                {/* App Android (APK) — para técnicos, vendedores e gestão pelo celular */}
                <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-5 max-w-sm">
                  <p className="text-[13px] font-semibold text-emerald-900 flex items-center gap-1.5">
                    <Smartphone size={14} /> App Android (celular)
                  </p>
                  <p className="text-[11px] text-emerald-800 mt-1 leading-relaxed">
                    Para técnicos e vendedores usarem pelo celular: cada um entra com o próprio usuário e vê só o que foi liberado
                    (O.S., serviços executados e comissão).
                  </p>
                  <a
                    href="/downloads/StoreBoxSys.apk"
                    download
                    className="mt-3 inline-flex items-center gap-1.5 px-4 h-9 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold transition-colors"
                  >
                    <Download size={12} /> Baixar para Android (.apk)
                  </a>
                  <p className="text-[10px] text-emerald-700 mt-2 leading-relaxed">
                    Ao instalar, o Android pode pedir para permitir "instalar apps desta fonte". É normal: autorize e conclua a instalação.
                  </p>
                </div>

                {/* Atalho/PWA para quem usa Chrome ou Edge no computador */}
                <PwaInstallCard />

                {/* Caixa Clássico — mesmo instalador, escolhido na configuração inicial */}
                <div className="bg-white border border-slate-200 rounded-lg p-5">
                  <p className="text-[13px] font-semibold text-slate-900">Caixa Clássico (modo offline)</p>
                  <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                    Tela de balcão tradicional, toda pelo teclado: código do produto, lista de itens, pagamento em tela própria
                    e atalhos F2, F3, F4, F6, F7, F8, F9 e F10. Roda sem internet: o app baixa sozinho os produtos (sem fotos),
                    vendedores, clientes e configurações, guarda as vendas no computador e sincroniza quando a conexão volta.
                  </p>
                  <ol className="mt-3 space-y-1 text-[11px] text-slate-600 list-decimal list-inside">
                    <li>Baixe e instale o aplicativo acima (é o mesmo instalador).</li>
                    <li>Na primeira abertura, escolha <span className="font-semibold">Caixa Clássico</span> em "Modo deste Terminal" e clique em Conectar.</li>
                    <li>Entre com seu usuário <span className="font-semibold">uma vez com internet</span> neste computador e vincule o terminal (PDV → Vincular Dispositivo) — daí ele também recebe impressões remotas.</li>
                  </ol>
                  <p className="text-[11px] text-slate-400 mt-3">Para trocar o modo depois: menu PDV → Reconfigurar Terminal.</p>
                </div>

                {/* Setup instructions */}
                <div className="bg-slate-50 border border-slate-100 rounded-lg p-5">
                  <p className="text-[11px] font-semibold text-slate-400 mb-3">
                    Como configurar
                  </p>
                  <ol className="space-y-2 text-[12px] text-slate-600 font-medium list-decimal list-inside">
                    <li>Baixe e instale o aplicativo no computador do caixa</li>
                    <li>
                      Na primeira abertura, escolha o modo do computador (Terminal PDV ou Caixa Clássico) e clique em Conectar
                    </li>
                    <li>Faça login com um usuário de acesso ao PDV</li>
                    <li>
                      Pronto — o terminal está conectado e preparado para vender
                    </li>
                  </ol>
                  <p className="text-[11px] text-slate-400 mt-4 leading-relaxed">
                    💡 No instalador .exe, o Windows pode avisar "aplicativo não reconhecido" — clique em
                    "Mais informações" e depois "Executar assim mesmo". Se o Windows 11 bloquear sem essa opção
                    ("Controle inteligente de aplicativos"), instale pela Microsoft Store acima ou, no arquivo baixado,
                    clique com o botão direito → Propriedades → Desbloquear.
                  </p>
                </div>

                {/* Guia visual: desbloquear o arquivo baixado (alternativa ao aviso do SmartScreen) */}
                <div className="bg-white border border-slate-200 rounded-lg p-5">
                  <p className="text-[11px] font-semibold text-slate-400 mb-1">
                    Se o Windows continuar bloqueando
                  </p>
                  <p className="text-[11px] text-slate-500 font-medium mb-4">
                    Desbloqueie o arquivo baixado antes de instalar — só precisa
                    fazer isso uma vez.
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {/* Passo 1 — clicar com o direito e abrir Propriedades */}
                    <div className="space-y-2">
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 h-32 flex items-center justify-center">
                        <div className="relative">
                          <div className="w-9 h-9 rounded-lg bg-blue-100 flex items-center justify-center">
                            <Monitor size={16} className="text-blue-600" />
                          </div>
                          <div className="absolute left-6 top-6 w-24 bg-white border border-slate-300 rounded-md overflow-hidden">
                            <div className="px-2 py-1 text-[7px] font-semibold text-slate-500 border-b border-slate-100">
                              Abrir
                            </div>
                            <div className="px-2 py-1 text-[7px] font-semibold text-blue-700 bg-blue-50 flex items-center gap-1">
                              <Settings2 size={8} /> Propriedades
                            </div>
                          </div>
                          <MousePointer2
                            size={14}
                            className="absolute -right-1 -bottom-1 text-slate-700"
                          />
                        </div>
                      </div>
                      <p className="text-[11px] font-semibold text-slate-700 text-center">
                        1. Clique com o botão direito no instalador e escolha{" "}
                        <span className="text-blue-600">Propriedades</span>
                      </p>
                    </div>

                    {/* Passo 2 — marcar Desbloquear */}
                    <div className="space-y-2">
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 h-32 flex items-center justify-center">
                        <div className="w-28 bg-white border border-slate-300 rounded-md px-2 py-2 space-y-1.5">
                          <p className="text-[7px] font-semibold text-slate-500 border-b border-slate-100 pb-1">
                            Segurança
                          </p>
                          <p className="text-[6.5px] text-slate-400 leading-tight">
                            Este arquivo veio de outro computador e pode estar
                            bloqueado.
                          </p>
                          <div className="flex items-center gap-1 bg-blue-50 border border-blue-200 rounded px-1.5 py-1">
                            <CheckSquare size={10} className="text-blue-600" />
                            <span className="text-[7px] font-semibold text-blue-700">
                              Desbloquear
                            </span>
                          </div>
                        </div>
                      </div>
                      <p className="text-[11px] font-semibold text-slate-700 text-center">
                        2. Na aba <span className="text-blue-600">Geral</span>,
                        marque a caixa{" "}
                        <span className="text-blue-600">Desbloquear</span>
                      </p>
                    </div>

                    {/* Passo 3 — confirmar em OK */}
                    <div className="space-y-2">
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 h-32 flex items-center justify-center">
                        <div className="w-24 bg-white border border-slate-300 rounded-md px-2 py-2 space-y-1.5">
                          <div className="flex items-center gap-1 bg-emerald-50 border border-emerald-200 rounded px-1.5 py-1">
                            <CheckSquare
                              size={10}
                              className="text-emerald-600"
                            />
                            <span className="text-[7px] font-semibold text-emerald-700">
                              Desbloquear
                            </span>
                          </div>
                          <div className="flex justify-end gap-1 pt-0.5">
                            <span className="text-[7px] font-semibold text-white bg-blue-600 rounded px-2 py-0.5">
                              OK
                            </span>
                            <span className="text-[7px] font-semibold text-slate-400 border border-slate-200 rounded px-2 py-0.5">
                              Cancelar
                            </span>
                          </div>
                        </div>
                      </div>
                      <p className="text-[11px] font-semibold text-slate-700 text-center">
                        3. Clique em <span className="text-blue-600">OK</span> e
                        instale o arquivo normalmente
                      </p>
                    </div>
                  </div>
                </div>

                <CameraScannerPreference />
                <DesktopTerminalsSection />
              </div>
            )}
            </StoreTabsFrame>
          </div>
        </div>
      )}
    </div>
    </PageWrapper>
  );
}
