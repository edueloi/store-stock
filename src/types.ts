import type { ReceiptFooterConfig } from "../shared/receiptFooter";

export interface BusinessHours {
  [day: string]: { open: string; close: string; closed: boolean };
}

export interface PaymentMethods {
  pix: boolean;
  credit_card: boolean;
  debit_card: boolean;
  cash: boolean;
  boleto: boolean;
  /** Boleto (à vista ou parcelado) como forma de pagamento do PDV/OS/orçamento: registra a venda como Boleto e lança a dívida do cliente como crediário. Desligado por padrão. */
  boleto_avista?: boolean;
  /** Formas de pagamento DESLIGADAS no PDV (money, pix, debit, credit, crediario). Vazio/ausente = todas ligadas. */
  pdv_disabled?: string[];
}

// card_fees[brand][installmentIndex] = rate%
// ex: { visa: [2.5, 3.0, 3.5, ...12 slots] }
export type CardFees = Record<string, number[]>;

export interface StorePolicies {
  receipt_footer?: ReceiptFooterConfig;
  receipt_logo?: boolean;
  returns: string;
  shipping: string;
  exchange: string;
  warranty_days?: number;
  warranty_resolution_days?: number;
  warranty_title?: string;
  warranty_clauses?: string[];
  service_order_checklists?: Record<string, { label: string }[]>;
  /** Vidraçaria: sangria e margem de segurança padrão da loja (e por tipo de peça). */
  glass_defaults?: { gap_mm?: number; waste_pct?: number; by_kind?: Record<string, { gap_mm?: number; waste_pct?: number }> };
  /** Vidraçaria: listas editáveis do formulário da peça (vidros, espessuras, perfis e tipos habilitados). */
  glass_options?: { glass_types?: string[]; thicknesses?: number[]; finishes?: string[]; kinds?: string[] };
  /** Vidraçaria: adicionais cobrados na peça (furos, lapidação, instalação…), com preço e modo de cobrança. */
  glass_extras?: { id: string; name: string; mode: "fixed" | "per_unit" | "per_m2" | "per_meter"; price: number }[];
  /** Vidraçaria: tabela de preços do m² por tipo de vidro e espessura. */
  glass_prices?: { glass: string; thickness_mm?: number | null; price_m2: number }[];
  storefront?: {
    /** Identidade aplicada somente à loja que selecionou este perfil de marca. */
    brand_identity?: 'ferraro' | 'mm-glass' | 'mvs';
    checkout_mode?: "whatsapp" | "reservation" | "online" | "order_request";
    reservation_minutes?: number;
    shipping_status?: "disabled" | "coming_soon" | "enabled";
    payment_status?: "disabled" | "coming_soon" | "enabled";
    catalog_title?: string;
    catalog_description?: string;
    home_categories_title?: string;
    home_featured_title?: string;
    glass_hero_title?: string;
    glass_hero_description?: string;
    /** Fotos de ambientes e projetos da vidraçaria, editadas pela loja. */
    glass_gallery?: HeroSlide[];
    glass_quote_enabled?: boolean;
    glass_content?: VitraContent;
    segment_label?: string;
    hero_button_label?: string;
    /** Banners do carrossel da home (se vazio, o tema usa o hero padrão). */
    hero_slides?: HeroSlide[];
    /** Segundos entre slides; 0 desliga a troca automática. */
    hero_autoplay_seconds?: number;
    about_title?: string;
    cart_title?: string;
    show_whatsapp_widget?: boolean;
    /** Mantém os preços internos no sistema, mas os oculta na vitrine pública. */
    hide_prices?: boolean;
    /** Vitrine lista só os produtos com saldo em estoque; os esgotados somem do site. */
    hide_out_of_stock?: boolean;
    /** Desconto (%) para pagar no Pix: a vitrine mostra "R$ X no Pix" no produto. 0/vazio = não mostra. */
    pix_discount_pct?: number;
    /** Parcelamento sem juros no cartão: até quantas vezes. 0/1/vazio = não mostra. */
    max_installments?: number;
    /** Valor mínimo de cada parcela (R$), para não oferecer "10x de R$ 2,00". Padrão 5. */
    min_installment_value?: number;
    /** Faixa de benefícios no fim da home (até 4). Vazio = não mostra. */
    benefits?: StoreBenefit[];
    /** E-mails da fábrica/equipe que recebem o PDF das solicitações de encomenda. */
    order_notification_emails?: string;
    /** Instruções publicadas pela loja, exibidas antes de confirmar a compra. */
    checkout_payment_instructions?: string;
    /** Meios manuais e provedores habilitados na vitrine; nenhum token fica aqui. */
    checkout_payment_methods?: {
      pix?: boolean;
      cash_on_delivery?: boolean;
      card_on_delivery?: boolean;
      mercadopago?: boolean;
      asaas?: boolean;
    };
    /** Entrega por faixas de CEP. Distância real em km exige um provedor de rotas. */
    delivery?: {
      pickup_enabled?: boolean;
      delivery_enabled?: boolean;
      cep_zones?: Array<{ name: string; from: string; to: string; fee?: number }>;
    };
  };
}

/** Configurações da vitrine (`tenant.policies.storefront`). */
export type TenantStorefrontSettings = NonNullable<NonNullable<Tenant["policies"]>["storefront"]>;

/** Ícones disponíveis na faixa de benefícios da vitrine. */
export type StoreBenefitIcon = "truck" | "percent" | "shield" | "refresh" | "gift" | "clock";

/** Um item da faixa de benefícios da vitrine (ex.: "Troca facilitada" / "Em até 7 dias"). */
export interface StoreBenefit {
  icon?: StoreBenefitIcon;
  title: string;
  text?: string;
}

/** Textos e visibilidade das seções do modelo Vitra, salvos por loja. */
export interface VitraContent {
  show_hero?: boolean;
  show_catalog_count?: boolean;
  hero_eyebrow?: string;
  hero_catalog_button?: string;
  hero_project_button?: string;
  show_intro?: boolean;
  intro_title?: string;
  intro_text?: string;
  intro_button?: string;
  show_categories?: boolean;
  categories_eyebrow?: string;
  show_featured?: boolean;
  featured_eyebrow?: string;
  show_process?: boolean;
  process_eyebrow?: string;
  process_title?: string;
  process_steps?: Array<{ title: string; text: string }>;
  show_gallery?: boolean;
  gallery_title?: string;
  gallery_eyebrow?: string;
  gallery_use_products?: boolean;
  show_closing?: boolean;
  closing_eyebrow?: string;
  closing_title?: string;
  closing_button?: string;
  closing_image?: string;
  footer_tagline?: string;
  footer_description?: string;
  footer_note?: string;
  footer_show_categories?: boolean;
  footer_show_contact?: boolean;
}

export interface HeroSlide {
  id: string;
  image: string;
  /** Composição opcional para telas pequenas. */
  mobile_image?: string;
  title?: string;
  subtitle?: string;
  button_label?: string;
  /** Caminho interno (/catalogo) ou link externo. */
  button_url?: string;
}

export interface Tenant {
  id: number;
  name: string;
  slug: string;
  subdomain: string;
  whatsapp: string;
  document?: string;
  logo_url?: string;
  banner_url?: string;
  instagram_url?: string;
  facebook_url?: string;
  address?: string;
  address_street?: string;
  address_number?: string;
  address_complement?: string;
  address_district?: string;
  address_city?: string;
  address_state?: string;
  address_zip?: string;
  show_address: boolean;
  template_id: string;
  about_text?: string;
  hero_tagline?: string;
  footer_text?: string;
  primary_color: string;
  featured_limit?: number;
  bestseller_limit?: number;
  business_hours?: BusinessHours;
  payment_methods?: PaymentMethods;
  policies?: StorePolicies;
  card_fees?: Record<string, number[]>;
  pass_fee_to_customer?: boolean;
  max_installments?: number;
  enabled_brands?: Record<string, boolean>;
  pass_fee_by_method?: Record<string, boolean>;
  interest_free_installments?: number;
  require_cash_session?: boolean;
  print_cash_close_receipt?: boolean;
  logout_on_cash_close?: boolean;
  sell_without_stock_control?: boolean;
  auto_print_receipt?: boolean;
  receipt_copies?: number;
  fluxo_producao_enabled?: boolean;
  pet_enabled?: boolean;
  grafica_enabled?: boolean;
  food_enabled?: boolean;
  grafica_system_enabled?: boolean;
  plan_features?: string[] | null;
  status?: 'pending_setup' | 'trial' | 'active' | 'suspended';
  trial_days?: number;
  trial_starts_at?: string;
  trial_ends_at?: string;
  subscription_amount?: number;
  plan_id?: number | null;
  plan?: { id: number; name: string; color: string } | null;
  setup_completed_at?: string;
  public_url?: string;
  created_at?: string;
  updated_at?: string;
  email_connection?: {
    configured: boolean;
    provider: string;
    email: string;
    host: string;
    port: number | string;
    secure: boolean;
    from_name: string;
  } | null;
  /** "own" = conta de e-mail própria da loja | "system" = SMTP do sistema (contato@boxsys.com.br). */
  email_sender_mode?: 'own' | 'system';
  // Dados fiscais
  razao_social?: string;
  inscricao_estadual?: string;
  inscricao_municipal?: string;
  cnae_fiscal?: string;
  tax_regime?: 'simples_nacional' | 'simples_excesso' | 'lucro_presumido' | 'lucro_real';
  crt?: number;
  // NFC-e
  nfce_environment?: 'homologacao' | 'producao';
  nfce_series?: number;
  nfce_next_number?: number;
  nfe_series?: number;
  nfe_next_number?: number;
  nfce_csc_id?: string;
  nfce_csc_token?: string;
  nfce_cert_configured?: boolean;
  nfce_csc_configured?: boolean;
  // NFS-e (Sistema Nacional NFS-e)
  nfse_environment?: 'homologacao' | 'producao';
  nfse_codigo_municipio?: string;
  nfse_inscricao_municipal?: string;
  nfse_serie?: number;
  nfse_next_number?: number;
}

export interface User {
  id: number;
  tenant_id: number;
  name: string;
  email: string;
  role: 'admin' | 'seller' | 'staff' | 'super_admin' | 'pdv';
  superAdmin?: boolean;
  // Permissões individuais (ausentes/vazias para role "admin", que já vê/move tudo).
  menus?: string[];
  stages?: string[];
  // Módulo habilitado pelo Super Admin para o tenant deste usuário (não é permissão
  // individual — é feature flag da loja inteira, ver Tenant.fluxo_producao_enabled).
  fluxo_producao_enabled?: boolean;
  pet_enabled?: boolean;
  // Idem, para as etapas "Aguardando arte"/"Arte finalizada" da Ordem de Serviço —
  // ver Tenant.grafica_enabled.
  grafica_enabled?: boolean;
  // Módulo de estabelecimento alimentício (comandas + cardápio QR) — ver Tenant.food_enabled.
  food_enabled?: boolean;
  // Sistema Gráfica (módulo pago à parte), liberado pelo Super Admin.
  grafica_system_enabled?: boolean;
  plan_features?: string[] | null;
}

export interface Category {
  id: number;
  tenant_id: number;
  name: string;
  icon?: string | null;
  color?: string | null;
  cover_url?: string | null;
  _count?: { products: number };
}

export interface Product {
  id: number;
  tenant_id: number;
  category_id?: number;
  category_name?: string;
  supplier_id?: number | null;
  supplier_name?: string | null;
  sku?: string;
  barcode?: string;
  name: string;
  description?: string;
  price: number;
  cost_price?: number;
  discount_price?: number;
  max_discount_pct?: number;
  stock_quantity: number;
  min_stock?: number;
  image_url?: string;
  images?: string[];
  expiry_date?: string;
  purchase_date?: string;
  type: 'sale' | 'internal';
  is_active: boolean;
  is_featured: boolean;
  /** Só vem da API pública: unidades vendidas em pedidos concluídos (ranking de "mais vendidos"). */
  sold_count?: number;
  /** false = sob encomenda: vende sem estoque, não baixa saldo e não gera alerta de esgotado. */
  track_stock?: boolean;
  /** true = permite vender fração da unidade (ex.: meia barra). Estoque em unidades inteiras + sobra de unidades abertas. */
  allow_fraction?: boolean;
  /** Sobra (0 a <1) de unidade aberta, resultado de vendas fracionadas. Controlada só pelo estoque. */
  fraction_leftover?: number | string;
  /** true = preço visível no catálogo/PDV, mas escondido na vitrine (venda por orçamento). */
  hide_price_on_site?: boolean;
  /** Só vem da API pública: o preço deste produto não é divulgado (price = -1). */
  price_hidden?: boolean;
  storefront_details?: {
    specifications?: string;
    delivery_installation?: string;
    measurements?: { enabled?: boolean; kind?: string; allow_measure_later?: boolean };
  } | null;
  // attribute groups (ex: [{name:"Tamanho", values:["P","M","G"]}, {name:"Cor", values:["Preto","Branco"]}])
  attributes?: { name: string; values: string[]; colors?: Record<string, string> }[];
  // SKU combinations (ex: [{combo:{"Tamanho":"G","Cor":"Preto"}, stock:3}])
  // Cada combinação pode ter a própria galeria. Ex.: Cor "Azul" + Tamanho "M"
  // exibe as fotos azuis ao cliente sem alterar as imagens principais do produto.
  skus?: { combo: Record<string, string>; stock: number; images?: string[] }[];
  /** @deprecated use attributes+skus */
  variations?: { name: string; options: { value: string; stock: number }[] }[];
  // Venda por medida (m²/metro linear) — vidraçaria/marcenaria/gráfica
  sale_unit?: 'unidade' | 'm2' | 'linear' | 'peso' | 'volume';
  /** Vidraçaria: produto por m² marcado como peça (tipo padrão e vidro/espessura/perfil padrão). */
  piece_kind?: string | null;
  piece_defaults?: { glass?: string; thickness_mm?: number; finish?: string } | null;
  price_per_measure?: number;
  min_billable_quantity?: number;
  /** Saldo físico em metros ou m² para produtos vendidos por medida. */
  measure_stock_quantity?: number | null;
  measure_min_stock?: number | null;
  /** Unidade configurada para a venda por medida: m, cm, mm, km, m2, cm2... */
  measure_unit?: string | null;
  // Envio / embalagem (vendas online)
  weight_grams?: number | null;
  package_length_cm?: number | null;
  package_width_cm?: number | null;
  package_height_cm?: number | null;
  // Dados fiscais
  ncm?: string;
  cest?: string;
  cfop?: string;
  origem?: number;
  unidade_comercial?: string;
  unidade_tributavel?: string;
  csosn?: string;
  cst_icms?: string;
  icms_aliquota?: number;
  pis_cst?: string;
  pis_aliquota?: number;
  cofins_cst?: string;
  cofins_aliquota?: number;
}

export interface Supplier {
  id: number;
  tenant_id: number;
  name: string;
  category: string;
  contact_person?: string;
  phone?: string;
  whatsapp?: string;
  email?: string;
  website?: string;
  cnpj?: string;
  address?: string;
  city?: string;
  state?: string;
  payment_terms?: string;
  notes?: string;
  created_at: string;
}

export interface Order {
  sales_channel?: string;
  id: number;
  tenant_id: number;
  seller_id?: number | null;
  seller_name?: string | null;
  customer_id?: number | null;
  customer_name?: string;
  customer_phone?: string;
  customer_email?: string | null;
  customer_address?: string;
  customer_document?: string | null;
  order_label?: string | null;
  total_amount: number;
  gross_amount?: number | null;
  discount_amount?: number | null;
  fee_amount?: number | null;
  passed_fee_amount?: number | null;
  surcharge_amount?: number | null;
  status: 'pending' | 'completed' | 'cancelled';
  payment_method?: string;
  cancelled_by?: string | null;
  cancel_reason?: string | null;
  cancelled_at?: string | null;
  created_at: string;
  nfce_invoice?: { status: string; access_key?: string | null; environment?: string; rejection_code?: string | null; rejection_reason?: string | null } | null;
  nfe_invoice?: { status: string; access_key?: string | null; environment?: string } | null;
}

export interface FinanceEntry {
  id: number;
  tenant_id: number;
  type: 'income' | 'expense' | 'withdrawal';
  description: string;
  amount: number;
  gross_amount?: number | null;
  fee_amount?: number | null;
  discount_amount?: number | null;
  date: string;
  category?: string;
  payment_method?: string | null;
  cost_type?: "fixed" | "variable" | null;
}

export type AccountStatus = 'pending' | 'received' | 'paid' | 'overdue' | 'cancelled';

export interface FinanceSeriesRef {
  description?: string;
  category?: string | null;
  party_name?: string | null;
  notes?: string | null;
  interval_unit?: "day" | "week" | "month";
  interval_count?: number;
  value_mode?: "per_installment" | "fixed" | "variable";
  installments_count: number;
  total_amount: number;
  interest_rate: number;
  interest_period: "day" | "month";
  interest_grace_days: number;
}

export interface AccountReceivable {
  id: number;
  tenant_id: number;
  description: string;
  amount: number;
  due_date: string;
  received_date?: string | null;
  status: AccountStatus;
  category?: string;
  customer_name?: string;
  notes?: string;
  series_id?: number | null;
  installment_number?: number | null;
  interest_amount?: number;
  interest_applied_at?: string | null;
  series?: FinanceSeriesRef | null;
  is_recurring?: boolean;
  recurrence_interval_unit?: "day" | "week" | "month" | null;
  recurrence_interval_count?: number | null;
  payment_method?: string | null;
  document_number?: string | null;
  cost_center?: string | null;
  payment_details?: string | null;
  recurrence_value_mode?: "fixed" | "variable" | null;
  created_at: string;
  updated_at: string;
}

export interface AccountPayable {
  id: number;
  tenant_id: number;
  description: string;
  amount: number;
  due_date: string;
  paid_date?: string | null;
  status: AccountStatus;
  category?: string;
  supplier_name?: string;
  notes?: string;
  series_id?: number | null;
  installment_number?: number | null;
  interest_amount?: number;
  interest_applied_at?: string | null;
  series?: FinanceSeriesRef | null;
  is_recurring?: boolean;
  recurrence_interval_unit?: "day" | "week" | "month" | null;
  recurrence_interval_count?: number | null;
  cost_type?: "fixed" | "variable" | null;
  payment_method?: string | null;
  document_number?: string | null;
  cost_center?: string | null;
  payment_details?: string | null;
  recurrence_value_mode?: "fixed" | "variable" | null;
  created_at: string;
  updated_at: string;
}

export interface SetupInvite {
  id: number;
  token: string;
  store_name: string;
  subdomain: string;
  whatsapp: string;
  owner_name?: string | null;
  owner_email?: string | null;
  trial_days: number;
  subscription_amount: number;
  plan_id?: number | null;
  invite_expires_at: string;
  used_at?: string | null;
  created_at: string;
  updated_at: string;
  invite_url: string;
  access_url: string;
  is_expired: boolean;
}

export interface SubscriptionPlan {
  id: number;
  name: string;
  description?: string | null;
  price: number;
  billing_cycle: "monthly" | "yearly";
  trial_days: number;
  features: string[];
  limits?: { users?: number; products?: number; storageGb?: number } | null;
  color: string;
  is_featured: boolean;
  is_active: boolean;
  sort_order: number;
  subscribers?: number;
  created_at: string;
  updated_at: string;
}

export type NfceStatus = 'pending' | 'processing' | 'authorized' | 'rejected' | 'error' | 'cancelled';

export interface NfceInvoice {
  id: number;
  tenant_id: number;
  order_id: number;
  status: NfceStatus;
  environment: 'homologacao' | 'producao';
  series: number;
  number: number;
  access_key?: string | null;
  protocol?: string | null;
  authorized_at?: string | null;
  rejection_code?: string | null;
  rejection_reason?: string | null;
  xml_path?: string | null;
  danfe_path?: string | null;
  qrcode_url?: string | null;
  attempts: number;
  last_attempt_at?: string | null;
  cancel_protocol?: string | null;
  cancel_reason?: string | null;
  cancelled_at?: string | null;
  created_at: string;
  updated_at: string;
  order?: { customer_name?: string | null; total_amount: number };
}

export type NfseStatus = 'pending' | 'processing' | 'authorized' | 'rejected' | 'error' | 'cancelled';

export interface NfseInvoice {
  id: number;
  tenant_id: number;
  service_order_id: number;
  status: NfseStatus;
  environment: 'homologacao' | 'producao';
  serie: number;
  numero: number;
  chave_acesso?: string | null;
  codigo_verificacao?: string | null;
  authorized_at?: string | null;
  rejection_code?: string | null;
  rejection_reason?: string | null;
  dps_xml_path?: string | null;
  nfse_xml_path?: string | null;
  nfse_pdf_path?: string | null;
  attempts: number;
  last_attempt_at?: string | null;
  cancel_reason?: string | null;
  cancelled_at?: string | null;
  created_at: string;
  updated_at: string;
  service_order?: { customer_name?: string | null; service_value: number; number?: number | null };
}

export interface ManagedTenant extends Tenant {
  users?: Array<{
    id: number;
    name: string;
    email: string;
    role: string;
  }>;
}
