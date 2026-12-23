import { createHeldSaleFromWhatsapp, expireWhatsappReservations, HoldRejected, type WhatsappHoldItemInput } from "./whatsapp-held-sale.service";
import { botTypingDelayMs, parseWhatsappAiReply, WHATSAPP_AI_STYLE } from "./whatsapp-ai-reply";
import { audioRetryMessage, prepareWhatsappIncomingAudio } from "./whatsapp-audio.service";
import { KeyedTaskQueue } from "../../shared/keyedTaskQueue";
import { unwrapWhatsappMessage } from "../../shared/whatsappAudio";
import { createWhatsappReservationPdf, reservationDate } from "./whatsapp-reservation-pdf.service";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { buildCatalogContext, buildStoreContext, loadActiveSectors, loadConversationHistory } from "./whatsapp-ai-context.service";
import { buildHumanAttendanceContext, loadHumanAttendance } from "./whatsapp-attendance.service";
import { agentAttendanceHours, validateAgentBusinessHours } from "../../shared/businessHours";
import { archiveWhatsappAttendance } from "./whatsapp-history.service";
import axios from "axios";
import { randomBytes } from "crypto";
import { Prisma } from "@prisma/client";

import { env } from "../config/env";
import { prisma } from "../config/prisma";

// A propriedade passa a existir no Prisma Client após a migration/generate no
// deploy. Mantemos esta referência isolada para a versão local do client não
// bloquear a compilação antes de a migration ser aplicada.
const whatsappSector = (prisma as any).whatsappSector;

type ConversationStatus = "bot" | "queued" | "assigned" | "closed";
type PendingChoiceKind = "menu" | "agent" | "action";

interface WhatsappWorkspaceSettings {
  inactivity_timeout_minutes: number;
  marketing_interval_seconds: number;
  prefer_buttons: boolean;
  allow_numeric_fallback: boolean;
  show_agent_list_before_transfer: boolean;
  auto_close_on_inactivity: boolean;
  smart_bot_enabled: boolean;
  bot_name: string;
  ai_provider: "rules" | "gemini" | "openai";
  ai_api_key: string;
  ai_model: string;
  ai_system_prompt: string;
}

interface WhatsappMenuOption {
  id: string;
  label: string;
  description: string;
  action: "orders" | "quotes" | "invoices" | "promotions" | "department" | "template";
  department?: string;
  template_key?: string;
  enabled: boolean;
  order: number;
}

export interface WhatsappTemplates {
  welcome: string;
  menu_intro: string;
  fallback: string;
  queue_wait: string;
  transferred: string;
  busy: string;
  closed_inactivity: string;
  no_orders: string;
  no_quotes: string;
  no_invoices: string;
  no_promotions: string;
  manual_takeover: string;
  points_earned: string;
  points_redeemed: string;
  points_reminder: string;
}

interface PendingChoice {
  key: string;
  label: string;
  kind: PendingChoiceKind;
}

interface ConversationMetadata {
  pending_choices?: PendingChoice[];
  agent_list_department?: string | null;
  registered_customer_id?: number | null;
  handoff?: {
    department: string;
    candidate_agent_ids: number[];
    declined_agent_ids?: number[];
    requested_at: string;
  } | null;
}

interface IncomingMessageContent {
  text: string;
  command: string;
}

const DEFAULT_SETTINGS: WhatsappWorkspaceSettings = {
  inactivity_timeout_minutes: 10,
  marketing_interval_seconds: 40,
  prefer_buttons: true,
  allow_numeric_fallback: true,
  show_agent_list_before_transfer: true,
  auto_close_on_inactivity: true,
  smart_bot_enabled: false,
  bot_name: "Assistente virtual",
  ai_provider: "rules",
  ai_api_key: "",
  ai_model: "",
  ai_system_prompt: "Seja cordial, objetivo e fale em português do Brasil. Nunca invente pedidos, preços, prazos, pagamentos ou políticas da loja. Quando faltar informação ou o cliente pedir uma pessoa, encaminhe para a equipe.",
};

const DEFAULT_MENUS: WhatsappMenuOption[] = [
  {
    id: "orders",
    label: "Meus pedidos",
    description: "Consultar andamento e últimos pedidos",
    action: "orders",
    enabled: true,
    order: 1,
  },
  {
    id: "quotes",
    label: "Orçamentos",
    description: "Solicitar ou revisar orçamentos",
    action: "quotes",
    enabled: true,
    order: 2,
  },
  {
    id: "invoices",
    label: "Notas e valores",
    description: "Ver NFC-e, totais e pagamentos",
    action: "invoices",
    enabled: true,
    order: 3,
  },
  {
    id: "promotions",
    label: "Promoções",
    description: "Receber itens em oferta e destaques",
    action: "promotions",
    enabled: true,
    order: 4,
  },
  {
    id: "department:sales",
    label: "Falar com vendas",
    description: "Transferir para a equipe comercial",
    action: "department",
    department: "sales",
    enabled: true,
    order: 5,
  },
  {
    id: "department:support",
    label: "Atendimento",
    description: "Dúvidas gerais e pós-venda",
    action: "department",
    department: "support",
    enabled: true,
    order: 6,
  },
  {
    id: "department:finance",
    label: "Financeiro",
    description: "Cobrança, boletos e pagamentos",
    action: "department",
    department: "finance",
    enabled: true,
    order: 7,
  },
];

const DEFAULT_SECTORS = [
  { key: "sales", name: "Vendas", description: "Comercial, pedidos e orçamentos", sort_order: 1 },
  { key: "support", name: "Atendimento", description: "Dúvidas, suporte e pós-venda", sort_order: 2 },
  { key: "finance", name: "Financeiro", description: "Boletos, crediário e pagamentos", sort_order: 3 },
] as const;

const DEFAULT_TEMPLATES: WhatsappTemplates = {
  welcome:
    "Olá, {{customerName}}. Eu sou o atendimento virtual da {{storeName}} e vou te ajudar por aqui.",
  menu_intro:
    "Escolha uma opção abaixo. Se preferir, envie MENU para voltar ou SAIR para encerrar o atendimento.",
  fallback:
    "Não consegui entender sua escolha. Use os botões, a lista interativa ou envie MENU para voltar ao início.",
  queue_wait:
    "No momento nossa equipe de {{departmentLabel}} está em atendimento. Você entrou na fila na posição {{position}}.",
  transferred:
    "Perfeito. Sua conversa foi encaminhada para {{agentName}} da equipe de {{departmentLabel}}.",
  busy:
    "Este atendente está ocupado agora. Sua solicitação entrou na fila e nós seguimos por aqui assim que liberar.",
  closed_inactivity:
    "Encerramos este atendimento por falta de interação. Quando quiser continuar, envie OI ou MENU.",
  no_orders:
    "Não encontrei pedidos vinculados a este número até agora. Se quiser, posso te colocar com o time de vendas.",
  no_quotes:
    "Ainda não encontrei orçamentos recentes para este número. Se quiser, eu já te passo para um vendedor.",
  no_invoices:
    "Não encontrei notas ou cobranças recentes para este número neste momento.",
  no_promotions:
    "No momento não há promoções ativas cadastradas. Posso te passar para vendas para um atendimento direto.",
  manual_takeover:
    "Atendimento assumido manualmente por {{agentName}}. Você pode seguir por aqui normalmente.",
  points_earned:
    "🎉 {{customerName}}, você ganhou {{points}} pontos na sua compra na {{storeName}}! Seu saldo agora é {{balance}} pontos.",
  points_redeemed:
    "✅ {{customerName}}, você resgatou {{points}} pontos na {{storeName}}. Saldo restante: {{balance}} pontos.",
  points_reminder:
    "👋 {{customerName}}, você tem {{balance}} pontos esperando na {{storeName}}! Que tal aproveitar em uma nova visita?",
};

const OPEN_STATUSES: ConversationStatus[] = ["bot", "queued", "assigned"];
const MAINTENANCE_INTERVAL_MS = 60_000;

let maintenanceStarted = false;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function deepCopy<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function normalizePhone(raw: string | null | undefined) {
  return (raw ?? "").replace(/\D/g, "");
}

function normalizeJid(raw: string) {
  return raw.includes("@") ? raw : `${normalizePhone(raw)}@s.whatsapp.net`;
}

function getDepartmentLabel(department?: string | null) {
  switch (department) {
    case "sales":
      return "vendas";
    case "support":
      return "atendimento";
    case "finance":
      return "financeiro";
    default:
      return department || "atendimento";
  }
}

function formatMoney(value: unknown) {
  return Number(value ?? 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function asJson(value: unknown) {
  return value as Prisma.InputJsonValue;
}

function formatDate(value: Date | string | null | undefined) {
  if (!value) return "-";
  return new Date(value).toLocaleDateString("pt-BR");
}

function generateWebhookSecret() {
  return randomBytes(18).toString("hex");
}

function getDefaultSettings() {
  return { ...DEFAULT_SETTINGS };
}

function getDefaultMenus() {
  return deepCopy(DEFAULT_MENUS);
}

function getDefaultTemplates() {
  return { ...DEFAULT_TEMPLATES };
}

function parseSettings(value: unknown): WhatsappWorkspaceSettings {
  if (!isRecord(value)) return getDefaultSettings();

  return {
    inactivity_timeout_minutes: Number(value.inactivity_timeout_minutes ?? DEFAULT_SETTINGS.inactivity_timeout_minutes),
    marketing_interval_seconds: Number(value.marketing_interval_seconds ?? DEFAULT_SETTINGS.marketing_interval_seconds),
    prefer_buttons: Boolean(value.prefer_buttons ?? DEFAULT_SETTINGS.prefer_buttons),
    allow_numeric_fallback: Boolean(value.allow_numeric_fallback ?? DEFAULT_SETTINGS.allow_numeric_fallback),
    show_agent_list_before_transfer: Boolean(
      value.show_agent_list_before_transfer ?? DEFAULT_SETTINGS.show_agent_list_before_transfer,
    ),
    auto_close_on_inactivity: Boolean(
      value.auto_close_on_inactivity ?? DEFAULT_SETTINGS.auto_close_on_inactivity,
    ),
    smart_bot_enabled: Boolean(value.smart_bot_enabled ?? DEFAULT_SETTINGS.smart_bot_enabled),
    bot_name: String(value.bot_name ?? DEFAULT_SETTINGS.bot_name).trim().slice(0, 40) || DEFAULT_SETTINGS.bot_name,
    ai_provider:
      value.ai_provider === "gemini" || value.ai_provider === "openai"
        ? value.ai_provider
        : "rules",
    ai_api_key: String(value.ai_api_key ?? "").trim(),
    ai_model: String(value.ai_model ?? "").trim().slice(0, 120),
    ai_system_prompt: String(value.ai_system_prompt ?? DEFAULT_SETTINGS.ai_system_prompt).trim().slice(0, 4_000) || DEFAULT_SETTINGS.ai_system_prompt,
  };
}

function parseMenus(value: unknown): WhatsappMenuOption[] {
  if (!Array.isArray(value)) return getDefaultMenus();

  const parsed = value
    .filter(isRecord)
    .map((item, index) => ({
      id: String(item.id ?? `custom-${index + 1}`),
      label: String(item.label ?? `Opção ${index + 1}`),
      description: String(item.description ?? ""),
      action: (item.action === "orders" ||
      item.action === "quotes" ||
      item.action === "invoices" ||
      item.action === "promotions" ||
      item.action === "department" ||
      item.action === "template"
        ? item.action
        : "template") as WhatsappMenuOption["action"],
      department: item.department ? String(item.department) : undefined,
      template_key: item.template_key ? String(item.template_key) : undefined,
      enabled: Boolean(item.enabled ?? true),
      order: Number(item.order ?? index + 1),
    }))
    .sort((a, b) => a.order - b.order);

  return parsed.length > 0 ? parsed : getDefaultMenus();
}

export function parseTemplates(value: unknown): WhatsappTemplates {
  if (!isRecord(value)) return getDefaultTemplates();

  return {
    welcome: String(value.welcome ?? DEFAULT_TEMPLATES.welcome),
    menu_intro: String(value.menu_intro ?? DEFAULT_TEMPLATES.menu_intro),
    fallback: String(value.fallback ?? DEFAULT_TEMPLATES.fallback),
    queue_wait: String(value.queue_wait ?? DEFAULT_TEMPLATES.queue_wait),
    transferred: String(value.transferred ?? DEFAULT_TEMPLATES.transferred),
    busy: String(value.busy ?? DEFAULT_TEMPLATES.busy),
    closed_inactivity: String(value.closed_inactivity ?? DEFAULT_TEMPLATES.closed_inactivity),
    no_orders: String(value.no_orders ?? DEFAULT_TEMPLATES.no_orders),
    no_quotes: String(value.no_quotes ?? DEFAULT_TEMPLATES.no_quotes),
    no_invoices: String(value.no_invoices ?? DEFAULT_TEMPLATES.no_invoices),
    no_promotions: String(value.no_promotions ?? DEFAULT_TEMPLATES.no_promotions),
    manual_takeover: String(value.manual_takeover ?? DEFAULT_TEMPLATES.manual_takeover),
    points_earned: String(value.points_earned ?? DEFAULT_TEMPLATES.points_earned),
    points_redeemed: String(value.points_redeemed ?? DEFAULT_TEMPLATES.points_redeemed),
    points_reminder: String(value.points_reminder ?? DEFAULT_TEMPLATES.points_reminder),
  };
}

function parseMetadata(value: unknown): ConversationMetadata {
  if (!isRecord(value)) return {};

  const pendingChoices = Array.isArray(value.pending_choices)
    ? value.pending_choices
        .filter(isRecord)
        .map((choice) => {
          const kind: PendingChoiceKind =
            choice.kind === "menu" || choice.kind === "agent" || choice.kind === "action"
              ? choice.kind
              : "menu";

          return {
            key: String(choice.key ?? ""),
            label: String(choice.label ?? ""),
            kind,
          };
        })
        .filter((choice) => choice.key)
    : [];

  return {
    pending_choices: pendingChoices,
    agent_list_department: value.agent_list_department ? String(value.agent_list_department) : null,
    registered_customer_id: value.registered_customer_id ? Number(value.registered_customer_id) : null,
    handoff: isRecord(value.handoff) && value.handoff.department
      ? {
          department: String(value.handoff.department),
          candidate_agent_ids: Array.isArray(value.handoff.candidate_agent_ids)
            ? value.handoff.candidate_agent_ids.map(Number).filter(Number.isFinite)
            : [],
          declined_agent_ids: Array.isArray(value.handoff.declined_agent_ids)
            ? value.handoff.declined_agent_ids.map(Number).filter(Number.isFinite)
            : [],
          requested_at: String(value.handoff.requested_at ?? new Date().toISOString()),
        }
      : null,
  };
}

export function renderTemplate(template: string, values: Record<string, string | number | undefined | null>) {
  return template.replace(/\{\{(.*?)\}\}/g, (_, rawKey) => {
    const key = String(rawKey).trim();
    const value = values[key];
    return value === undefined || value === null ? "" : String(value);
  });
}

function extractIncomingMessageContent(data: Record<string, unknown>): IncomingMessageContent {
  const message = unwrapWhatsappMessage(data.message);
  const conversation = typeof message.conversation === "string" ? message.conversation.trim() : "";

  const extendedTextMessage = isRecord(message.extendedTextMessage) ? message.extendedTextMessage : {};
  const extendedText =
    typeof extendedTextMessage.text === "string" ? extendedTextMessage.text.trim() : "";

  const buttonsResponseMessage = isRecord(message.buttonsResponseMessage)
    ? message.buttonsResponseMessage
    : {};
  const selectedButtonId =
    typeof buttonsResponseMessage.selectedButtonId === "string"
      ? buttonsResponseMessage.selectedButtonId.trim()
      : "";

  const listResponseMessage = isRecord(message.listResponseMessage) ? message.listResponseMessage : {};
  const singleSelectReply = isRecord(listResponseMessage.singleSelectReply)
    ? listResponseMessage.singleSelectReply
    : {};
  const selectedRowId =
    typeof singleSelectReply.selectedRowId === "string" ? singleSelectReply.selectedRowId.trim() : "";

  const templateButtonReplyMessage = isRecord(message.templateButtonReplyMessage)
    ? message.templateButtonReplyMessage
    : {};
  const selectedTemplateId =
    typeof templateButtonReplyMessage.selectedId === "string"
      ? templateButtonReplyMessage.selectedId.trim()
      : "";

  const interactiveResponseMessage = isRecord(message.interactiveResponseMessage)
    ? message.interactiveResponseMessage
    : {};
  const nativeFlowResponseMessage = isRecord(interactiveResponseMessage.nativeFlowResponseMessage)
    ? interactiveResponseMessage.nativeFlowResponseMessage
    : {};
  const paramsJson =
    typeof nativeFlowResponseMessage.paramsJson === "string"
      ? nativeFlowResponseMessage.paramsJson
      : "";

  let interactiveId = "";

  if (paramsJson) {
    try {
      const parsed = JSON.parse(paramsJson) as Record<string, unknown>;
      interactiveId = String(
        parsed.id ??
          parsed.selectedId ??
          parsed.selectedRowId ??
          parsed.rowId ??
          "",
      ).trim();
    } catch {
      interactiveId = "";
    }
  }

  const command = selectedRowId || selectedButtonId || selectedTemplateId || interactiveId || conversation || extendedText;
  const text = conversation || extendedText || command;

  return {
    text,
    command,
  };
}

async function ensureWorkspace(tenantId: number) {
  const existing = await prisma.whatsappWorkspace.findUnique({
    where: { tenant_id: tenantId },
  });

  if (existing) return existing;

  return prisma.whatsappWorkspace.create({
    data: {
      tenant_id: tenantId,
      provider: "baileys",
      webhook_secret: generateWebhookSecret(),
      settings: asJson(getDefaultSettings()),
      menus: asJson(getDefaultMenus()),
      templates: asJson(getDefaultTemplates()),
    },
  });
}

function normalizeSectorKey(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

async function ensureDefaultSectors(workspaceId: number) {
  await whatsappSector.createMany({
    data: DEFAULT_SECTORS.map((sector) => ({ workspace_id: workspaceId, ...sector })),
    skipDuplicates: true,
  });
}

async function getSectorLabel(workspaceId: number, department?: string | null) {
  if (!department) return "atendimento";
  const sector = await whatsappSector.findFirst({
    where: { workspace_id: workspaceId, key: department },
    select: { name: true },
  });
  return sector?.name || getDepartmentLabel(department);
}

export async function getWorkspaceWithTenantByTenantId(tenantId: number) {
  const [tenant, workspace] = await Promise.all([
    prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { id: true, name: true, slug: true, whatsapp: true },
    }),
    ensureWorkspace(tenantId),
  ]);

  if (!tenant) {
    throw new Error("Loja não encontrada.");
  }

  return { tenant, workspace };
}

async function getWorkspaceBySlug(slug: string) {
  return prisma.whatsappWorkspace.findFirst({
    where: { tenant: { slug } },
    include: {
      tenant: {
        select: { id: true, name: true, slug: true, whatsapp: true },
      },
    },
  });
}

async function getAgentLoadMap(workspaceId: number) {
  const rows = await prisma.whatsappConversation.findMany({
    where: {
      workspace_id: workspaceId,
      status: "assigned",
      assigned_agent_id: { not: null },
    },
    select: { assigned_agent_id: true },
  });

  const loadMap = new Map<number, number>();

  for (const row of rows) {
    if (!row.assigned_agent_id) continue;
    loadMap.set(row.assigned_agent_id, (loadMap.get(row.assigned_agent_id) ?? 0) + 1);
  }

  return loadMap;
}

function getWebhookUrl(tenantSlug: string) {
  return `${env.appBaseUrl.replace(/\/$/, "")}/api/whatsapp/webhook/${tenantSlug}`;
}

async function getWorkspacePayload(tenantId: number) {
  const { tenant, workspace } = await getWorkspaceWithTenantByTenantId(tenantId);
  const privateSettings = parseSettings(workspace.settings);

  return {
    id: workspace.id,
    tenant_id: workspace.tenant_id,
    is_enabled: workspace.is_enabled,
    provider: workspace.provider,
    evolution_base_url: workspace.evolution_base_url ?? "",
    evolution_api_key: workspace.evolution_api_key ?? "",
    evolution_instance: workspace.evolution_instance ?? "",
    webhook_secret: workspace.webhook_secret ?? "",
    fallback_phone: workspace.fallback_phone ?? tenant.whatsapp ?? "",
    finance_alerts_phone: workspace.finance_alerts_phone ?? "",
    finance_alerts_enabled: workspace.finance_alerts_enabled,
    daily_report_phone: workspace.daily_report_phone ?? "",
    daily_report_enabled: workspace.daily_report_enabled,
    settings: {
      ...privateSettings,
      // A chave nunca volta para o navegador. O painel recebe só a indicação de
      // que há uma chave guardada e pode substituí-la por uma nova.
      ai_api_key: "",
      ai_api_key_configured: Boolean(privateSettings.ai_api_key),
    },
    menus: parseMenus(workspace.menus),
    templates: parseTemplates(workspace.templates),
    webhook_url: getWebhookUrl(tenant.slug),
    secret_header_name: "x-whatsapp-secret",
  };
}

function sanitizeStatus(status: unknown): ConversationStatus | undefined {
  if (status === "bot" || status === "queued" || status === "assigned" || status === "closed") {
    return status;
  }

  return undefined;
}

function mapConversationForUi(
  conversation: {
    id: number;
    phone: string;
    remote_jid: string;
    customer_name: string | null;
    status: string;
    current_menu: string;
    department: string | null;
    queue_position: number | null;
    last_message_preview: string | null;
    last_inbound_at: Date | null;
    last_outbound_at: Date | null;
    updated_at: Date;
    closed_reason: string | null;
    metadata: unknown;
    assigned_agent: { id: number; name: string; department: string } | null;
  },
) {
  const metadata = parseMetadata(conversation.metadata);

  return {
    id: conversation.id,
    phone: conversation.phone,
    remote_jid: conversation.remote_jid,
    customer_name: conversation.customer_name,
    status: conversation.status,
    current_menu: conversation.current_menu,
    department: conversation.department,
    department_label: getDepartmentLabel(conversation.department),
    queue_position: conversation.queue_position,
    last_message_preview: conversation.last_message_preview,
    last_inbound_at: conversation.last_inbound_at,
    last_outbound_at: conversation.last_outbound_at,
    updated_at: conversation.updated_at,
    closed_reason: conversation.closed_reason,
    assigned_agent: conversation.assigned_agent,
    pending_choices: metadata.pending_choices ?? [],
  };
}

export async function getWhatsappOverview(tenantId: number) {
  const [workspacePayload, workspace] = await Promise.all([
    getWorkspacePayload(tenantId),
    ensureWorkspace(tenantId),
  ]);

  const [agents, conversations, loadMap, tenant] = await Promise.all([
    prisma.whatsappAgent.findMany({
      where: { workspace_id: workspace.id },
      orderBy: [{ priority: "desc" }, { name: "asc" }],
    }),
    prisma.whatsappConversation.findMany({
      where: { workspace_id: workspace.id },
      include: {
        assigned_agent: {
          select: { id: true, name: true, department: true },
        },
      },
      orderBy: [{ status: "asc" }, { updated_at: "desc" }],
      take: 100,
    }),
    getAgentLoadMap(workspace.id),
    prisma.tenant.findUnique({ where: { id: tenantId }, select: { business_hours: true } }),
  ]);

  await ensureDefaultSectors(workspace.id);
  const sectors = await whatsappSector.findMany({
    where: { workspace_id: workspace.id },
    orderBy: [{ sort_order: "asc" }, { name: "asc" }],
  });
  const sectorLabels = new Map(sectors.map((sector) => [sector.key, sector.name]));

  const mappedAgents = agents.map((agent) => ({
    ...agent,
    attendance_hours: agentAttendanceHours(agent, tenant?.business_hours),
    current_load: loadMap.get(agent.id) ?? 0,
    is_available:
      agent.is_active &&
      agent.is_online &&
      agent.can_receive_transfer &&
      agentAttendanceHours(agent, tenant?.business_hours).openNow !== false &&
      (loadMap.get(agent.id) ?? 0) < agent.max_concurrent_chats,
  }));

  const mappedConversations = conversations.map((conversation) => ({
    ...mapConversationForUi(conversation),
    department_label: sectorLabels.get(conversation.department || "") || getDepartmentLabel(conversation.department),
  }));

  return {
    workspace: workspacePayload,
    stats: {
      online_agents: mappedAgents.filter((agent) => agent.is_online && agent.is_active && agent.attendance_hours.openNow !== false).length,
      open_conversations: mappedConversations.filter((item) =>
        OPEN_STATUSES.includes(item.status as ConversationStatus),
      ).length,
      bot_conversations: mappedConversations.filter((item) => item.status === "bot").length,
      queued_conversations: mappedConversations.filter((item) => item.status === "queued").length,
      assigned_conversations: mappedConversations.filter((item) => item.status === "assigned").length,
      closed_conversations: mappedConversations.filter((item) => item.status === "closed").length,
    },
    agents: mappedAgents,
    sectors,
    conversations: mappedConversations,
  };
}

export async function createWhatsappSector(tenantId: number, payload: Record<string, unknown>) {
  const workspace = await ensureWorkspace(tenantId);
  await ensureDefaultSectors(workspace.id);
  const name = String(payload.name ?? "").trim().slice(0, 80);
  const key = normalizeSectorKey(String(payload.key ?? name));

  if (!name || !key) throw new Error("Informe o nome do setor.");

  const exists = await whatsappSector.findFirst({ where: { workspace_id: workspace.id, key } });
  if (exists) throw new Error("Já existe um setor com este nome.");

  const sector = await whatsappSector.create({
    data: {
      workspace_id: workspace.id,
      key,
      name,
      description: String(payload.description ?? "").trim().slice(0, 500) || null,
      is_active: payload.is_active === undefined ? true : Boolean(payload.is_active),
      sort_order: Number(payload.sort_order ?? 99),
    },
  });

  const workspaceMenus = parseMenus(workspace.menus);
  if (!workspaceMenus.some((menu) => menu.action === "department" && menu.department === key)) {
    await prisma.whatsappWorkspace.update({
      where: { id: workspace.id },
      data: {
        menus: asJson([
          ...workspaceMenus,
          { id: `department:${key}`, label: `Falar com ${name}`, description: sector.description || `Atendimento ${name}`, action: "department", department: key, enabled: true, order: workspaceMenus.length + 1 },
        ]),
      },
    });
  }

  return sector;
}

export async function updateWhatsappSector(tenantId: number, sectorId: number, payload: Record<string, unknown>) {
  const workspace = await ensureWorkspace(tenantId);
  const existing = await whatsappSector.findFirst({ where: { id: sectorId, workspace_id: workspace.id } });
  if (!existing) throw new Error("Setor não encontrado.");

  const name = String(payload.name ?? existing.name).trim().slice(0, 80);
  if (!name) throw new Error("Informe o nome do setor.");

  return whatsappSector.update({
    where: { id: existing.id },
    data: {
      name,
      description: payload.description === undefined ? existing.description : String(payload.description ?? "").trim().slice(0, 500) || null,
      is_active: payload.is_active === undefined ? existing.is_active : Boolean(payload.is_active),
      sort_order: payload.sort_order === undefined ? existing.sort_order : Number(payload.sort_order),
    },
  });
}

export async function deleteWhatsappSector(tenantId: number, sectorId: number) {
  const workspace = await ensureWorkspace(tenantId);
  const existing = await whatsappSector.findFirst({ where: { id: sectorId, workspace_id: workspace.id } });
  if (!existing) throw new Error("Setor não encontrado.");

  const [agentCount, openCount] = await Promise.all([
    prisma.whatsappAgent.count({ where: { workspace_id: workspace.id, department: existing.key } }),
    prisma.whatsappConversation.count({ where: { workspace_id: workspace.id, department: existing.key, status: { not: "closed" } } }),
  ]);
  if (agentCount || openCount) throw new Error("Transfira ou finalize os atendimentos e atendentes deste setor antes de removê-lo.");

  await whatsappSector.delete({ where: { id: existing.id } });
  const menus = parseMenus(workspace.menus).filter((menu) => menu.department !== existing.key);
  await prisma.whatsappWorkspace.update({ where: { id: workspace.id }, data: { menus: asJson(menus) } });
}

export async function updateWhatsappWorkspace(
  tenantId: number,
  payload: Partial<{
    is_enabled: boolean;
    provider: string;
    evolution_base_url: string;
    evolution_api_key: string;
    evolution_instance: string;
    webhook_secret: string;
    fallback_phone: string;
    finance_alerts_phone: string;
    finance_alerts_enabled: boolean;
    daily_report_phone: string;
    daily_report_enabled: boolean;
    settings: Partial<WhatsappWorkspaceSettings>;
    menus: WhatsappMenuOption[];
    templates: Partial<WhatsappTemplates>;
    regenerate_secret: boolean;
  }>,
) {
  const workspace = await ensureWorkspace(tenantId);
  const currentSettings = parseSettings(workspace.settings);
  const requestedSettings = payload.settings ?? {};
  const requestedApiKey = String(requestedSettings.ai_api_key ?? "").trim();
  const nextSettings: WhatsappWorkspaceSettings = {
    ...currentSettings,
    ...requestedSettings,
    // Uma chave vazia é o estado normal do formulário depois que ela foi
    // mascarada na leitura. Só substitui a chave já salva quando o gestor digita outra.
    ai_api_key: requestedApiKey || currentSettings.ai_api_key,
  };
  const currentMenus = parseMenus(workspace.menus);
  const currentTemplates = parseTemplates(workspace.templates);

  const updated = await prisma.whatsappWorkspace.update({
    where: { id: workspace.id },
    data: {
      is_enabled:
        payload.is_enabled === undefined ? workspace.is_enabled : Boolean(payload.is_enabled),
      is_enabled_touched:
        payload.is_enabled === undefined ? workspace.is_enabled_touched : true,
      provider: payload.provider?.trim() || workspace.provider,
      evolution_base_url:
        payload.evolution_base_url === undefined
          ? workspace.evolution_base_url
          : payload.evolution_base_url.trim(),
      evolution_api_key:
        payload.evolution_api_key === undefined
          ? workspace.evolution_api_key
          : payload.evolution_api_key.trim(),
      evolution_instance:
        payload.evolution_instance === undefined
          ? workspace.evolution_instance
          : payload.evolution_instance.trim(),
      webhook_secret:
        payload.regenerate_secret
          ? generateWebhookSecret()
          : payload.webhook_secret === undefined
            ? workspace.webhook_secret
            : payload.webhook_secret.trim(),
      fallback_phone:
        payload.fallback_phone === undefined
          ? workspace.fallback_phone
          : payload.fallback_phone.trim(),
      finance_alerts_phone:
        payload.finance_alerts_phone === undefined
          ? workspace.finance_alerts_phone
          : payload.finance_alerts_phone.trim(),
      finance_alerts_enabled:
        payload.finance_alerts_enabled === undefined
          ? workspace.finance_alerts_enabled
          : Boolean(payload.finance_alerts_enabled),
      daily_report_phone:
        payload.daily_report_phone === undefined
          ? workspace.daily_report_phone
          : payload.daily_report_phone.trim(),
      daily_report_enabled:
        payload.daily_report_enabled === undefined
          ? workspace.daily_report_enabled
          : Boolean(payload.daily_report_enabled),
      settings: asJson(nextSettings),
      menus: payload.menus ? asJson(parseMenus(payload.menus)) : asJson(currentMenus),
      templates: payload.templates
        ? asJson({ ...currentTemplates, ...payload.templates })
        : asJson(currentTemplates),
    },
  });

  return updated;
}

function validateAgentPayload(payload: Record<string, unknown>) {
  const name = String(payload.name ?? "").trim();

  if (!name) {
    throw new Error("Nome do atendente é obrigatório.");
  }

  return {
    name,
    department: String(payload.department ?? "sales").trim() || "sales",
    role: String(payload.role ?? "agent").trim() || "agent",
    phone: String(payload.phone ?? "").trim() || null,
    email: String(payload.email ?? "").trim() || null,
    is_active: Boolean(payload.is_active ?? true),
    is_online: Boolean(payload.is_online ?? true),
    can_receive_transfer: Boolean(payload.can_receive_transfer ?? true),
    max_concurrent_chats: Math.max(1, Number(payload.max_concurrent_chats ?? 3)),
    priority: Number(payload.priority ?? 0),
    notes: String(payload.notes ?? "").trim() || null,
    ...(payload.business_hours !== undefined ? { business_hours: payload.business_hours === null ? Prisma.DbNull : asJson(validateAgentBusinessHours(payload.business_hours)) } : {}),
  };
}

export async function createWhatsappAgent(tenantId: number, payload: Record<string, unknown>) {
  const workspace = await ensureWorkspace(tenantId);
  await ensureDefaultSectors(workspace.id);
  const data = validateAgentPayload(payload);
  const sector = await whatsappSector.findFirst({
    where: { workspace_id: workspace.id, key: data.department, is_active: true },
  });
  if (!sector) throw new Error("Selecione um setor ativo para o atendente.");

  const created = await prisma.whatsappAgent.create({
    data: {
      workspace_id: workspace.id,
      ...data,
    },
  });

  await advanceQueueForWorkspace(workspace.id, data.department);

  return created;
}

export async function updateWhatsappAgent(
  tenantId: number,
  agentId: number,
  payload: Record<string, unknown>,
) {
  const workspace = await ensureWorkspace(tenantId);
  await ensureDefaultSectors(workspace.id);

  const existing = await prisma.whatsappAgent.findFirst({
    where: { id: agentId, workspace_id: workspace.id },
  });

  if (!existing) {
    throw new Error("Atendente não encontrado.");
  }

  const data = validateAgentPayload({ ...existing, ...payload });
  const sector = await whatsappSector.findFirst({
    where: { workspace_id: workspace.id, key: data.department, is_active: true },
  });
  if (!sector) throw new Error("Selecione um setor ativo para o atendente.");

  const updated = await prisma.whatsappAgent.update({
    where: { id: agentId },
    data,
  });

  await advanceQueueForWorkspace(workspace.id, updated.department);

  return updated;
}

export async function deleteWhatsappAgent(tenantId: number, agentId: number) {
  const workspace = await ensureWorkspace(tenantId);

  const existing = await prisma.whatsappAgent.findFirst({
    where: { id: agentId, workspace_id: workspace.id },
  });

  if (!existing) {
    throw new Error("Atendente não encontrado.");
  }

  await prisma.whatsappConversation.updateMany({
    where: {
      workspace_id: workspace.id,
      assigned_agent_id: agentId,
      status: "assigned",
    },
    data: {
      assigned_agent_id: null,
      status: "queued",
      queue_position: 1,
    },
  });

  await prisma.whatsappAgent.delete({ where: { id: agentId } });
  await normalizeQueuePositions(workspace.id, existing.department);
  await advanceQueueForWorkspace(workspace.id, existing.department);
}

async function findConversationOrThrow(tenantId: number, conversationId: number) {
  const workspace = await ensureWorkspace(tenantId);

  const conversation = await prisma.whatsappConversation.findFirst({
    where: { id: conversationId, workspace_id: workspace.id },
    include: {
      assigned_agent: {
        select: { id: true, name: true, department: true },
      },
    },
  });

  if (!conversation) {
    throw new Error("Conversa não encontrada.");
  }

  return { workspace, conversation };
}

async function logConversationMessage(
  conversationId: number,
  direction: string,
  messageType: string,
  body: string,
  payload?: unknown,
  externalMessageId?: string | null,
) {
  await prisma.whatsappMessageLog.create({
    data: {
      conversation_id: conversationId,
      direction,
      message_type: messageType,
      body,
      payload: payload ? (payload as object) : undefined,
      external_message_id: externalMessageId || null,
    },
  });
}

async function updateConversationState(
  conversationId: number,
  data: Record<string, unknown>,
) {
  return prisma.whatsappConversation.update({
    where: { id: conversationId },
    data,
  });
}

async function getEvolutionConfig(workspaceId: number) {
  const workspace = await prisma.whatsappWorkspace.findUnique({
    where: { id: workspaceId },
  });

  if (!workspace) {
    throw new Error("Workspace do WhatsApp não encontrado.");
  }

  if (!workspace.evolution_base_url || !workspace.evolution_api_key || !workspace.evolution_instance) {
    throw new Error("Preencha URL, API key e nome da instância do Evolution.");
  }

  return {
    baseUrl: workspace.evolution_base_url.replace(/\/$/, ""),
    apiKey: workspace.evolution_api_key,
    instance: workspace.evolution_instance,
  };
}

async function sendEvolutionRequest(
  workspaceId: number,
  endpoint: string,
  body: Record<string, unknown>,
) {
  const config = await getEvolutionConfig(workspaceId);

  const response = await axios.post(`${config.baseUrl}${endpoint}/${config.instance}`, body, {
    headers: {
      "Content-Type": "application/json",
      apikey: config.apiKey,
    },
    timeout: 15_000,
  });

  return response.data as Record<string, unknown>;
}

function baileysHeaders() {
  return {
    "Content-Type": "application/json",
    "x-internal-token": env.baileysInternalToken,
  };
}

async function sendBaileysRequest(tenantId: number, endpoint: string, body: Record<string, unknown>) {
  // Todo envio (nota, comprovante, orçamento, extrato…) passa por aqui: número brasileiro sem DDI (DDD + 8/9 dígitos = 10 ou 11
  // dígitos) ganha o 55. Sem ele o WhatsApp lê o "1" do DDD como código dos EUA e a mensagem some sem erro.
  if (endpoint.endsWith("/send") && typeof body.number === "string" && /^\d{10,11}$/.test(body.number)) {
    body = { ...body, number: `55${body.number}` };
  }
  const response = await axios.post(`${env.baileysServiceUrl}${endpoint}`, body, {
    headers: baileysHeaders(),
    // o serviço espera até ~12 s pela reconexão (e mais 12 s numa segunda tentativa) antes de responder
    timeout: endpoint.endsWith("/send") ? 40_000 : 15_000,
  });

  return response.data as Record<string, unknown>;
}

// Mapeia o formato de envio (endpoint Evolution) para o messageType genérico que o
// serviço Baileys entende — ambos os providers são chamados a partir do mesmo trio de
// funções sendTextMessage/sendButtonsMessage/sendListMessage.
const EVOLUTION_ENDPOINT_TO_BAILEYS_TYPE: Record<string, "text" | "buttons" | "list"> = {
  "/message/sendText": "text",
  "/message/sendButtons": "buttons",
  "/message/sendList": "list",
};

async function sendProviderRequest(
  workspaceId: number,
  endpoint: string,
  body: Record<string, unknown>,
) {
  const workspace = await prisma.whatsappWorkspace.findUnique({ where: { id: workspaceId } });
  if (!workspace) {
    throw new Error("Workspace do WhatsApp não encontrado.");
  }

  if (workspace.provider === "baileys") {
    const { number, ...payload } = body;
    return sendBaileysRequest(workspace.tenant_id, `/sessions/${workspace.tenant_id}/send`, {
      number,
      messageType: EVOLUTION_ENDPOINT_TO_BAILEYS_TYPE[endpoint] ?? "text",
      payload,
    });
  }

  return sendEvolutionRequest(workspaceId, endpoint, body);
}

export async function sendTextMessage(
  workspaceId: number,
  number: string,
  text: string,
  delay = 0,
) {
  return sendProviderRequest(workspaceId, "/message/sendText", {
    number,
    text,
    ...(delay > 0 ? { delay } : {}),
  });
}

async function sendButtonsMessage(
  workspaceId: number,
  number: string,
  title: string,
  description: string,
  footer: string,
  buttons: Array<Record<string, string>>,
) {
  return sendProviderRequest(workspaceId, "/message/sendButtons", {
    number,
    title,
    description,
    footer,
    buttons,
  });
}

async function sendListMessage(
  workspaceId: number,
  number: string,
  title: string,
  description: string,
  buttonText: string,
  footerText: string,
  sections: Array<Record<string, unknown>>,
) {
  return sendProviderRequest(workspaceId, "/message/sendList", {
    number,
    title,
    description,
    buttonText,
    footerText,
    sections,
  });
}

async function sendMessageAndTrack(
  workspaceId: number,
  conversationId: number | null,
  number: string,
  messageType: "text" | "buttons" | "list",
  payload: Record<string, unknown>,
  previewText: string,
  direction: "bot" | "agent" | "system" = "bot",
) {
  let response: Record<string, unknown>;

  if (messageType === "text") {
    const text = String(payload.text ?? "");
    response = await sendTextMessage(workspaceId, number, text, direction === "bot" ? botTypingDelayMs(text) : 0);
  } else if (messageType === "buttons") {
    response = await sendButtonsMessage(
      workspaceId,
      number,
      String(payload.title ?? ""),
      String(payload.description ?? ""),
      String(payload.footer ?? ""),
      Array.isArray(payload.buttons) ? (payload.buttons as Array<Record<string, string>>) : [],
    );
  } else {
    response = await sendListMessage(
      workspaceId,
      number,
      String(payload.title ?? ""),
      String(payload.description ?? ""),
      String(payload.buttonText ?? ""),
      String(payload.footerText ?? ""),
      Array.isArray(payload.sections) ? (payload.sections as Array<Record<string, unknown>>) : [],
    );
  }

  if (conversationId) {
    await logConversationMessage(
      conversationId,
      direction,
      messageType,
      previewText,
      payload,
      typeof response?.key === "object" && response.key && "id" in response.key
        ? String((response.key as Record<string, unknown>).id ?? "")
        : null,
    );

    await updateConversationState(conversationId, {
      last_message_preview: previewText,
      last_outbound_at: new Date(),
    });
  }

  return response;
}

async function sendMenuToConversation(
  workspace: { id: number; tenant_id: number; settings: unknown; menus: unknown; templates: unknown },
  tenantName: string,
  conversation: {
    id: number;
    phone: string;
    customer_name: string | null;
    metadata: unknown;
  },
) {
  const settings = parseSettings(workspace.settings);
  const menus = parseMenus(workspace.menus).filter((item) => item.enabled);
  const templates = parseTemplates(workspace.templates);
  const pendingChoices = menus.map((item) => ({
    key: item.id,
    label: item.label,
    kind: "menu" as PendingChoiceKind,
  }));

  const description = renderTemplate(templates.menu_intro, {
    storeName: tenantName,
    customerName: conversation.customer_name || "cliente",
  });

  if (settings.prefer_buttons && menus.length <= 3) {
    await sendMessageAndTrack(
      workspace.id,
      conversation.id,
      conversation.phone,
      "buttons",
      {
        title: tenantName,
        description,
        footer: "MENU para voltar • SAIR para encerrar",
        buttons: menus.map((item) => ({
          type: "reply",
          displayText: item.label,
          id: item.id,
        })),
      },
      description,
    );
  } else {
    await sendMessageAndTrack(
      workspace.id,
      conversation.id,
      conversation.phone,
      "list",
      {
        title: tenantName,
        description,
        buttonText: "Ver opções",
        footerText: "MENU para voltar • SAIR para encerrar",
        sections: [
          {
            title: "Atendimento",
            rows: menus.map((item) => ({
              title: item.label,
              description: item.description,
              rowId: item.id,
            })),
          },
        ],
      },
      description,
    );
  }

  const metadata = parseMetadata(conversation.metadata);

  await updateConversationState(conversation.id, {
    current_menu: "main",
    metadata: asJson({
      ...metadata,
      pending_choices: pendingChoices,
      agent_list_department: null,
    }),
  });
}

async function sendAgentDirectory(
  workspace: { id: number; settings: unknown; templates: unknown },
  conversation: {
    id: number;
    phone: string;
    customer_name: string | null;
    metadata: unknown;
  },
  department: string,
) {
  const attendance = await loadHumanAttendance(workspace.id, department);
  const agents = attendance.onlineAgents;

  const settings = parseSettings(workspace.settings);
  const loadMap = await getAgentLoadMap(workspace.id);

  if (agents.length === 0) {
    await queueConversation(workspace.id, conversation.id, department);
    return;
  }

  const options = agents.map((agent) => {
    const load = loadMap.get(agent.id) ?? 0;
    const statusLabel =
      agent.is_online && load < agent.max_concurrent_chats
        ? "Disponível agora"
        : "Em atendimento";

    return {
      key: `agent:${agent.id}`,
      label: agent.name,
      description: `${statusLabel} • ${load}/${agent.max_concurrent_chats} conversas`,
      kind: "agent" as PendingChoiceKind,
    };
  });

  const metadata = parseMetadata(conversation.metadata);
  const preview =
    "Escolha quem deve assumir seu atendimento. Se o atendente estiver ocupado, a fila anda automaticamente.";
  const departmentLabel = await getSectorLabel(workspace.id, department);

  if (settings.prefer_buttons && options.length <= 2) {
    await sendMessageAndTrack(
      workspace.id,
      conversation.id,
      conversation.phone,
      "buttons",
      {
        title: `Equipe de ${departmentLabel}`,
        description: preview,
        footer: "MENU para voltar",
        buttons: [
          ...options.map((option) => ({
            type: "reply",
            displayText: option.label,
            id: option.key,
          })),
          {
            type: "reply",
            displayText: "Voltar ao menu",
            id: "menu:back",
          },
        ],
      },
      preview,
    );
  } else {
    await sendMessageAndTrack(
      workspace.id,
      conversation.id,
      conversation.phone,
      "list",
      {
        title: `Equipe de ${departmentLabel}`,
        description: preview,
        buttonText: "Escolher atendente",
        footerText: "MENU para voltar",
        sections: [
          {
            title: "Equipe disponível",
            rows: options.map((option) => ({
              title: option.label,
              description: option.description,
              rowId: option.key,
            })),
          },
          {
            title: "Navegação",
            rows: [
              {
                title: "Voltar ao menu",
                description: "Retornar para as opções principais",
                rowId: "menu:back",
              },
            ],
          },
        ],
      },
      preview,
    );
  }

  await updateConversationState(conversation.id, {
    current_menu: `department:${department}`,
    metadata: asJson({
      ...metadata,
      pending_choices: [
        ...options,
        { key: "menu:back", label: "Voltar ao menu", kind: "action" as PendingChoiceKind },
      ],
      agent_list_department: department,
    }),
  });
}

async function getRecentOrdersForPhone(tenantId: number, phone: string) {
  const target = normalizePhone(phone);
  const orders = await prisma.order.findMany({
    where: {
      tenant_id: tenantId,
      customer_phone: { not: null },
    },
    orderBy: { created_at: "desc" },
    take: 80,
  });

  return orders
    .filter((order) => {
      const candidate = normalizePhone(order.customer_phone);
      return Boolean(candidate) && (candidate.endsWith(target.slice(-10)) || target.endsWith(candidate));
    })
    .slice(0, 3);
}

async function getRecentQuotesForPhone(tenantId: number, phone: string) {
  const target = normalizePhone(phone);
  const quotes = await prisma.quote.findMany({
    where: {
      tenant_id: tenantId,
      customer_phone: { not: null },
    },
    orderBy: { created_at: "desc" },
    take: 80,
  });

  return quotes
    .filter((quote) => {
      const candidate = normalizePhone(quote.customer_phone);
      return Boolean(candidate) && (candidate.endsWith(target.slice(-10)) || target.endsWith(candidate));
    })
    .slice(0, 3);
}

async function getRecentInvoicesForPhone(tenantId: number, phone: string) {
  const target = normalizePhone(phone);
  const invoices = await prisma.nfceInvoice.findMany({
    where: { tenant_id: tenantId },
    include: {
      order: {
        select: {
          customer_phone: true,
          customer_name: true,
          total_amount: true,
        },
      },
    },
    orderBy: { created_at: "desc" },
    take: 80,
  });

  return invoices
    .filter((invoice) => {
      const candidate = normalizePhone(invoice.order?.customer_phone);
      return Boolean(candidate) && (candidate.endsWith(target.slice(-10)) || target.endsWith(candidate));
    })
    .slice(0, 3);
}

async function sendOrdersSummary(
  workspace: { id: number; tenant_id: number; templates: unknown },
  conversation: { id: number; phone: string },
) {
  const templates = parseTemplates(workspace.templates);
  const orders = await getRecentOrdersForPhone(workspace.tenant_id, conversation.phone);

  const text =
    orders.length === 0
      ? templates.no_orders
      : [
          "Encontrei estes pedidos recentes para este número:",
          ...orders.map(
            (order) =>
              `• Pedido #${order.id} • ${formatMoney(order.total_amount)} • ${order.status} • ${formatDate(order.created_at)}`,
          ),
        ].join("\n");

  await sendMessageAndTrack(
    workspace.id,
    conversation.id,
    conversation.phone,
    "text",
    { text },
    text,
  );
}

async function sendQuotesSummary(
  workspace: { id: number; tenant_id: number; templates: unknown },
  conversation: { id: number; phone: string },
) {
  const templates = parseTemplates(workspace.templates);
  const quotes = await getRecentQuotesForPhone(workspace.tenant_id, conversation.phone);

  const text =
    quotes.length === 0
      ? templates.no_quotes
      : [
          "Encontrei estes orçamentos recentes:",
          ...quotes.map(
            (quote) =>
              `• Orçamento #${quote.number} • ${formatMoney(quote.total_amount)} • ${quote.status} • ${formatDate(quote.created_at)}`,
          ),
        ].join("\n");

  await sendMessageAndTrack(
    workspace.id,
    conversation.id,
    conversation.phone,
    "text",
    { text },
    text,
  );
}

async function sendInvoicesSummary(
  workspace: { id: number; tenant_id: number; templates: unknown },
  conversation: { id: number; phone: string },
) {
  const templates = parseTemplates(workspace.templates);
  const invoices = await getRecentInvoicesForPhone(workspace.tenant_id, conversation.phone);

  const text =
    invoices.length === 0
      ? templates.no_invoices
      : [
          "Localizei estas notas e valores recentes:",
          ...invoices.map(
            (invoice) =>
              `• NFC-e ${invoice.number}/${invoice.series} • ${invoice.status} • ${formatMoney(invoice.order?.total_amount)} • ${formatDate(invoice.created_at)}`,
          ),
        ].join("\n");

  await sendMessageAndTrack(
    workspace.id,
    conversation.id,
    conversation.phone,
    "text",
    { text },
    text,
  );
}

async function sendPromotionsSummary(
  workspace: { id: number; tenant_id: number; templates: unknown },
  conversation: { id: number; phone: string },
) {
  const templates = parseTemplates(workspace.templates);
  const products = await prisma.product.findMany({
    where: {
      tenant_id: workspace.tenant_id,
      is_active: true,
      OR: [{ discount_price: { not: null } }, { is_featured: true }],
    },
    orderBy: [{ is_featured: "desc" }, { updated_at: "desc" }],
    take: 5,
    select: {
      name: true,
      price: true,
      discount_price: true,
    },
  });

  const text =
    products.length === 0
      ? templates.no_promotions
      : [
          "Estas são as promoções e destaques do momento:",
          ...products.map((product) => {
            const price = formatMoney(product.price);
            const promo = product.discount_price ? formatMoney(product.discount_price) : null;
            return promo
              ? `• ${product.name} • de ${price} por ${promo}`
              : `• ${product.name} • ${price}`;
          }),
        ].join("\n");

  await sendMessageAndTrack(
    workspace.id,
    conversation.id,
    conversation.phone,
    "text",
    { text },
    text,
  );
}

type RegisteredCustomer = { id: number; name: string; phone: string | null };

function normalizeBotText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function findRegisteredCustomer(tenantId: number, phone: string): Promise<RegisteredCustomer | null> {
  const target = normalizePhone(phone);
  if (target.length < 8) return null;

  const customers = await prisma.customer.findMany({
    where: { tenant_id: tenantId, phone: { not: null }, status: "active" },
    select: { id: true, name: true, phone: true },
    take: 2_000,
  });

  return customers.find((customer) => {
    const candidate = normalizePhone(customer.phone);
    return candidate.length >= 8 && (candidate.endsWith(target.slice(-10)) || target.endsWith(candidate.slice(-10)));
  }) ?? null;
}

function buildZeWelcome(
  settings: WhatsappWorkspaceSettings,
  tenantName: string,
  customerName: string | null | undefined,
  registeredCustomer: RegisteredCustomer | null,
) {
  const name = registeredCustomer?.name || customerName || "cliente";
  const recognition = registeredCustomer ? " Encontrei seu cadastro por este número." : "";
  return `Olá, ${name}! Eu sou ${settings.bot_name}, assistente virtual da ${tenantName}.${recognition} Posso consultar pedidos, orçamentos, notas, promoções ou chamar nossa equipe.`;
}

function extractAiText(payload: unknown, provider: WhatsappWorkspaceSettings["ai_provider"]) {
  if (!isRecord(payload)) return "";

  if (provider === "openai") {
    if (typeof payload.output_text === "string") return payload.output_text.trim();
    const output = Array.isArray(payload.output) ? payload.output : [];
    return output
      .flatMap((item) => isRecord(item) && Array.isArray(item.content) ? item.content : [])
      .map((item) => isRecord(item) && typeof item.text === "string" ? item.text : "")
      .join("\n")
      .trim();
  }

  const candidates = Array.isArray(payload.candidates) ? payload.candidates : [];
  const content = candidates[0] && isRecord(candidates[0]) && isRecord(candidates[0].content)
    ? candidates[0].content
    : null;
  const parts = content && Array.isArray(content.parts) ? content.parts : [];
  return parts
    .map((part) => isRecord(part) && typeof part.text === "string" ? part.text : "")
    .join("\n")
    .trim();
}

// Modelo fixo: o lojista não escolhe. Aliases "-latest" acompanham o modelo atual do Google;
// um valor digitado errado (ou preenchido pelo navegador) derrubaria o atendimento.
// Ordem por velocidade medida (2-3s) com os aliases "-latest" por último: eles acompanham o modelo atual
// do Google, mas nem sempre o mais rápido. Modelo descontinuado (404) ou lento passa ao seguinte.
const AI_GEMINI_MODELS = ["gemini-3.5-flash", "gemini-3-flash-preview", "gemini-flash-lite-latest", "gemini-flash-latest"];

function aiErrorReason(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data;
    const apiMessage = isRecord(data) && isRecord(data.error) ? String(data.error.message ?? "") : "";
    return apiMessage || error.message;
  }
  return error instanceof Error ? error.message : "erro desconhecido";
}

/** Texto amigável para o lojista a partir do motivo técnico devolvido pela API de IA. */
function friendlyAiReason(reason: string): string {
  const text = reason.toLowerCase();
  if (/high demand|overloaded|unavailable|quota|rate|exceeded|too many/.test(text)) return "O serviço de IA está com alto volume de uso agora. Tente de novo em alguns instantes.";
  if (/api key|api_key|permission|unauthenticated|invalid|forbidden|401|403/.test(text)) return "A chave da IA foi recusada. Confira se copiou a chave inteira e se ela está ativa no AI Studio.";
  if (/not found|404/.test(text)) return "O modelo de IA não está disponível para esta chave.";
  return `A IA não respondeu: ${reason.slice(0, 160)}`;
}

const AI_DEFAULT_MODEL = { gemini: "gemini-flash-latest", openai: "gpt-4o-mini" } as const;

async function generateZeAiReply(
  settings: WhatsappWorkspaceSettings,
  tenantName: string,
  message: string,
  registeredCustomer: RegisteredCustomer | null,
  context?: { tenantId: number; conversationId?: number; onError?: (reason: string) => void },
) {
  if (settings.ai_provider === "rules" || !settings.ai_api_key) return null;

  const customerContext = registeredCustomer
    ? `O telefone pertence ao cliente cadastrado ${registeredCustomer.name}.`
    : "Não há cliente cadastrado confirmado por este telefone.";

  // Dados reais da loja + produtos ligados à pergunta. Sem isso a IA só conseguiria "conversar".
  let storeContext = "";
  let catalogContext = "";
  let attendanceContext = "";
  let sectorsText = "sales (Vendas), support (Suporte), finance (Financeiro)";
  let history: Array<{ role: "customer" | "assistant"; text: string }> = [];
  if (context) {
    try {
      history = context.conversationId ? await loadConversationHistory(context.conversationId) : [];
      // a mensagem atual já foi gravada no log; evita repeti-la no histórico
      if (history.length && history[history.length - 1].role === "customer" && history[history.length - 1].text === message.slice(0, 500)) history.pop();
      const sectors = await loadActiveSectors(context.tenantId).catch(() => []);
      if (sectors.length) sectorsText = sectors.map((sec) => `${sec.key} (${sec.name}${sec.description ? `: ${sec.description}` : ""})`).join("; ");
      [storeContext, catalogContext, attendanceContext] = await Promise.all([
        buildStoreContext(context.tenantId),
        buildCatalogContext(context.tenantId, message, history.filter((h) => h.role === "customer").map((h) => h.text)),
        buildHumanAttendanceContext(context.tenantId),
      ]);
    } catch (error) {
      console.error("[whatsapp] contexto da IA indisponível:", error instanceof Error ? error.message : error);
    }
  }

  const instructions = [
    `Você é ${settings.bot_name}, assistente virtual da loja ${tenantName}, atendendo clientes pelo WhatsApp.`,
    settings.ai_system_prompt,
    "Converse de forma natural e simpática, como uma atendente de loja no WhatsApp: frases curtas, sem parecer robô e sem repetir saudações a cada mensagem. Use no máximo um emoji quando combinar.",
    "Responda SOMENTE o que o cliente perguntou, sem despejar informações da loja que ele não pediu (horário, endereço, formas de pagamento só quando perguntarem). Se ele apenas cumprimentar, cumprimente de volta pelo nome (se souber) e pergunte em uma frase como pode ajudar.",
    WHATSAPP_AI_STYLE,
    "Diferencie funcionamento da loja de atendimento HUMANO. Use o estado atual e os horários cadastrados (Brasília). Fora do expediente ou sem atendente disponível, informe o horário da equipe e continue ajudando pelo bot; não diga que transferiu, entrou na fila ou que alguém vai responder imediatamente. Horário ausente: diga que ainda não está cadastrado, sem inventar nem prometer retorno automático.",
    "Use SOMENTE os dados das seções DADOS DA LOJA, ATENDIMENTO HUMANO e PRODUTOS abaixo para falar de produtos, preços, estoque, variações (tamanho, cor etc.), horário, endereço, pagamento e prazos. Informe o preço exatamente como está nos dados; se houver promoção, cite o valor promocional e o original.",
    "Se o produto tiver opções (variações), diga quais estão disponíveis e quais estão sem estoque. Se faltar informação para responder (ex.: o cliente não disse o tamanho), pergunte de forma curta.",
    "A busca e a amostra do catálogo são PARCIAIS. Se o produto não aparecer, diga 'Não encontrei esse item no catálogo disponível agora' e ofereça consultar um atendente (dentro do expediente). NUNCA conclua 'não vendemos', 'não trabalhamos com isso', 'só vendemos X' ou 'não temos esse produto' apenas por não aparecer na busca. Mesmo ao explicar o ramo, não transforme as categorias em uma lista exclusiva. Estoque zero de um produto identificado pode ser informado como 'sem estoque no cadastro no momento'. Nunca invente produto, preço, estoque, prazo de entrega, frete, desconto ou política.",
    "Endereço, telefone, Instagram, Facebook e informações do negócio: responda com os dados oficiais quando perguntarem, incluindo o link cadastrado da rede solicitada. Se o dado estiver ausente ou não for público, diga que não consta no cadastro; nunca invente endereço, perfil, link ou área de atuação. Use a apresentação da loja e as categorias para explicar o que ela oferece, sem afirmar que são os únicos produtos vendidos.",
    "Depois de responder sobre um produto, envie também o link filtrado da loja para o cliente ver e comprar, montado com o padrão de links dos dados (ex.: .../catalogo?q=bolo+de+chocolate). Se o cliente falar de uma categoria, pode usar o link da categoria. Se pedir o site, envie o link da loja.",
    "Serviços: se perguntarem o que a loja presta, responda com os serviços listados nos dados e seus valores.",
    "Pedidos: você não fecha pedido sozinha. Quando o cliente decidir comprar, passe o link filtrado para finalizar no site ou ofereça chamar a equipe de vendas para fechar com ele. Oferecer ajuda NÃO é transferir: só emita o comando de transferência depois que o cliente aceitar ou solicitar atendimento humano. Nunca inclua comandos internos junto de uma oferta ou texto ao cliente.",
    "Não peça senha, dados de cartão ou códigos de confirmação. Pagamentos online acontecem no site da loja, nunca por mensagem.",
    `Setores de atendimento cadastrados: ${sectorsText}. Se houver atendentes disponíveis dentro do expediente e o cliente pedir uma pessoa (ou aceitar sua oferta para reclamação, troca, cobrança ou negociação), responda SOMENTE com [[TRANSFERIR:chave_do_setor]] escolhendo o setor adequado (ex.: [[TRANSFERIR:sales]]). Fora do expediente, responda com os horários e ofereça continuar ajudando pelo bot. Nunca transfira apenas por oferecer ajuda.`,
    "Segurar pedido: se o cliente quiser reservar/comprar, primeiro CONFIRME com ele, em uma mensagem, os itens (nome, opção como tamanho/cor, quantidade) e o total, e pergunte se pode segurar no nome dele para a equipe confirmar. SOMENTE depois de ele confirmar com clareza (ex.: 'sim', 'pode segurar'), responda exclusivamente com [[SEGURAR:{\"items\":[{\"id\":123,\"qty\":1,\"options\":{\"Tamanho\":\"M\"}}]}]]. Use o id do produto dos dados e, se o produto tiver opções, informe exatamente a opção escolhida em options (sem opções, deixe options vazio). Nunca segure produto sem estoque, sem opção definida ou que o cliente não confirmou.",
    "Produtos marcados como SÓ NA LOJA FÍSICA existem no PDV da loja mas não estão no site: informe preço e disponibilidade normalmente, diga que é para retirar/comprar na loja e NÃO envie link do site para eles.",
    "A reserva confirmada gera automaticamente um comprovante PDF válido por 24 horas; não é nota fiscal nem confirmação de pagamento. O comprovante é opcional: no balcão, basta informar nome, telefone ou número da reserva. Informe a validade ao pedir autorização para reservar. Não diga que reservou antes do comando ser processado.",
    "Responda em português do Brasil, em no máximo 900 caracteres.",
    storeContext ? `\n=== DADOS DA LOJA ===\n${storeContext}` : "",
    attendanceContext ? `\n=== ATENDIMENTO HUMANO ===\n${attendanceContext}` : "",
    catalogContext ? `\n=== PRODUTOS ===\n${catalogContext}` : "",
  ].filter(Boolean).join("\n");

  const input = `${customerContext}\n\nMensagem do cliente: ${message}`;

  try {
    if (settings.ai_provider === "openai") {
      const response = await axios.post(
        "https://api.openai.com/v1/responses",
        {
          model: AI_DEFAULT_MODEL.openai,
          instructions,
          input: [
            ...history.map((h) => ({ role: h.role === "customer" ? "user" : "assistant", content: h.text })),
            { role: "user", content: input },
          ],
          max_output_tokens: 600,
          store: false,
        },
        {
          headers: { Authorization: `Bearer ${settings.ai_api_key}`, "Content-Type": "application/json" },
          timeout: 25_000,
        },
      );
      return extractAiText(response.data, "openai").slice(0, 1_200) || null;
    }

    // Velocidade importa no WhatsApp: o cliente está esperando. Por isso: "thinking" desligado (o modelo
    // raciocina por vários segundos antes de responder), tempo curto por tentativa e, se um modelo
    // estiver lento ou sobrecarregado (503/429), passa logo para o modelo leve em vez de insistir.
    const body = {
      systemInstruction: { parts: [{ text: instructions }] },
      contents: [
        ...history.map((h) => ({ role: h.role === "customer" ? "user" : "model", parts: [{ text: h.text }] })),
        { role: "user", parts: [{ text: input }] },
      ],
      generationConfig: { temperature: 0.5, maxOutputTokens: 1_200 },
    };
    const callGemini = (modelName: string, thinkingOff: boolean) => axios.post(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent`,
      thinkingOff ? { ...body, generationConfig: { ...body.generationConfig, thinkingConfig: { thinkingBudget: 0 } } } : body,
      { headers: { "x-goog-api-key": settings.ai_api_key, "Content-Type": "application/json" }, timeout: 12_000 },
    );
    let lastReason = "";
    for (const modelName of AI_GEMINI_MODELS) {
      let thinkingOff = !modelName.includes("lite"); // o modelo leve já responde sem pensar
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const response = await callGemini(modelName, thinkingOff);
          const text = extractAiText(response.data, "gemini").slice(0, 1_200);
          if (text) return text;
          lastReason = "a IA devolveu uma resposta vazia";
          break;
        } catch (error) {
          lastReason = aiErrorReason(error);
          const status = axios.isAxiosError(error) ? error.response?.status : undefined;
          console.error(`[whatsapp] IA do Zé (${modelName}, tentativa ${attempt + 1}): ${lastReason}`);
          // modelo que não aceita desligar o "thinking": repete sem essa opção
          if (status === 400 && thinkingOff && /think/i.test(lastReason)) { thinkingOff = false; continue; }
          // sobrecarga momentânea: uma nova tentativa rápida; lentidão (timeout) vai direto ao próximo modelo
          if (status && [429, 503].includes(status) && attempt < 2) {
            await new Promise((resolve) => setTimeout(resolve, 800));
            continue;
          }
          break;
        }
      }
    }
    context?.onError?.(lastReason);
    return null;
  } catch (error) {
    const reason = aiErrorReason(error);
    console.error(`[whatsapp] IA do Zé indisponível: ${reason}`);
    context?.onError?.(reason);
    return null;
  }
}

async function tryHandleZeAiMessage(
  workspace: { id: number; tenant_id: number; settings: unknown; templates: unknown; menus: unknown },
  tenantName: string,
  conversation: { id: number; phone: string; customer_name: string | null; metadata: unknown },
  message: string,
  registeredCustomer: RegisteredCustomer | null,
) {
  const settings = parseSettings(workspace.settings);
  if (!settings.smart_bot_enabled) return false;

  const reply = await generateZeAiReply(settings, tenantName, message, registeredCustomer, { tenantId: workspace.tenant_id, conversationId: conversation.id });
  if (!reply) return false;

  const parsed = parseWhatsappAiReply(reply);
  if (parsed.transferDepartment) {
    // só setores ativos da loja; chave desconhecida cai em vendas
    const sectors = await loadActiveSectors(workspace.tenant_id).catch(() => []);
    const requested = parsed.transferDepartment;
    const department = sectors.some((sec) => sec.key === requested) || ["sales", "support", "finance"].includes(requested) ? requested : "sales";
    await handleDepartmentRequest(workspace, tenantName, conversation, department);
    return true;
  }

  if (parsed.holdJson) {
    const say = (text: string) => sendMessageAndTrack(workspace.id, conversation.id, conversation.phone, "text", { text }, text);
    const money = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
    let items: WhatsappHoldItemInput[] = [];
    let reservation: Awaited<ReturnType<typeof createHeldSaleFromWhatsapp>> | null = null;
    try { items = (JSON.parse(parsed.holdJson) as { items?: WhatsappHoldItemInput[] }).items ?? []; } catch { /* cai no aviso abaixo */ }
    try {
      const result = await createHeldSaleFromWhatsapp({
        tenantId: workspace.tenant_id,
        customerName: registeredCustomer?.name || conversation.customer_name || "Cliente WhatsApp",
        customerPhone: conversation.phone,
        customerId: registeredCustomer?.id ?? null,
        items,
      });
      reservation = result;
    } catch (error) {
      const why = error instanceof HoldRejected ? error.message : "Não consegui segurar agora.";
      console.error("[whatsapp] reserva pela IA não concluída:", error instanceof Error ? error.message : error);
      await say(`${why} Vou verificar a disponibilidade da equipe para te ajudar.`);
    }
    if (reservation) {
      const lines = reservation.items.map((i) => `• ${i.quantity}x *${i.name}*${i.selected_options ? ` (${Object.values(i.selected_options).join(", ")})` : ""}\n${money(i.unit_price * i.quantity)}`);
      await say([`Pronto! Sua reserva *nº ${reservation.number}* foi registrada.`, "", ...lines, "", `*Total: ${money(reservation.total)}*`, `Válida por 24 horas, até *${reservationDate(reservation.expiresAt)}* (Brasília).`, "", "No balcão, basta informar seu nome, telefone ou número da reserva. Não precisa apresentar o comprovante.", "", "A confirmação da compra é feita pela equipe no horário de atendimento."].join("\n"));
      try {
        const tenant = await prisma.tenant.findUniqueOrThrow({ where: { id: workspace.tenant_id } });
        let logoBuffer: Buffer | null = null;
        if (tenant.logo_url?.startsWith("/uploads/")) {
          const uploads = path.resolve(process.cwd(), "public", "uploads");
          const logoPath = path.resolve(process.cwd(), "public", `.${tenant.logo_url}`);
          if (logoPath.startsWith(`${uploads}${path.sep}`)) logoBuffer = await readFile(logoPath).catch(() => null);
        }
        const address = [
          [tenant.address_street, tenant.address_number, tenant.address_complement].filter(Boolean).join(", "),
          tenant.address_district, [tenant.address_city, tenant.address_state].filter(Boolean).join("/"),
          tenant.address_zip ? `CEP ${tenant.address_zip.replace(/\D/g, "").replace(/^(\d{5})(\d{3})$/, "$1-$2")}` : "",
        ].filter(Boolean).join(" - ") || tenant.address || "";
        const pdf = await createWhatsappReservationPdf({
          storeName: tenant.name, storePhone: tenant.whatsapp, storeDocument: tenant.document || "", storeAddress: address,
          logoBuffer, customerName: registeredCustomer?.name || conversation.customer_name || "Cliente WhatsApp",
          customerPhone: conversation.phone, ...reservation,
        });
        const fileName = `reserva-${String(reservation.number).padStart(6, "0")}.pdf`;
        const caption = `Comprovante da reserva nº ${reservation.number} • válido até ${reservationDate(reservation.expiresAt)} (Brasília).`;
        await sendWhatsappDocument(workspace.tenant_id, conversation.phone, pdf.toString("base64"), fileName, caption);
        await logConversationMessage(conversation.id, "bot", "document", caption, { fileName, mimetype: "application/pdf", heldSaleId: reservation.id });
      } catch (error) {
        console.error("[whatsapp] envio do comprovante de reserva falhou:", error instanceof Error ? error.message : error);
        await say(`Sua reserva nº ${reservation.number} continua registrada, mas não consegui enviar o PDF agora. A equipe vai te ajudar com o comprovante.`);
      }
    }
    await handleDepartmentRequest(workspace, tenantName, conversation, "sales");
    return true;
  }

  const text = parsed.text || "Não consegui concluir essa solicitação. Pode confirmar o que você precisa para eu te ajudar?";
  await sendMessageAndTrack(workspace.id, conversation.id, conversation.phone, "text", { text }, text);
  return true;
}

export async function testWhatsappAi(tenantId: number, question?: string) {
  const workspace = await ensureWorkspace(tenantId);
  const settings = parseSettings(workspace.settings);
  if (settings.ai_provider === "rules" || !settings.ai_api_key) {
    throw new Error("Escolha Gemini ou OpenAI e informe a chave da API antes de testar.");
  }
  const { tenant } = await getWorkspaceWithTenantByTenantId(tenantId);
  // Com pergunta do lojista, responde como responderia a um cliente (com loja e catálogo reais).
  const message = question?.trim() ? question.trim().slice(0, 300) : "Responda apenas: integração pronta.";
  let failure = "";
  const reply = await generateZeAiReply(settings, tenant.name, message, null, { tenantId, onError: (reason) => { failure = reason; } });
  if (!reply) throw new Error(failure ? friendlyAiReason(failure) : "A API não retornou uma resposta. Confira a chave e o acesso à API.");
  const parsed = parseWhatsappAiReply(reply);
  return { ok: true, reply: parsed.transferDepartment ? "Vou chamar a equipe para continuar seu atendimento." : parsed.holdJson ? "Após a confirmação, a reserva será registrada e o comprovante PDF será enviado com validade de 24 horas." : parsed.text || "Pode confirmar o que você precisa para eu te ajudar?" };
}

async function tryHandleZeMessage(
  workspace: { id: number; tenant_id: number; settings: unknown; templates: unknown; menus: unknown },
  tenantName: string,
  conversation: { id: number; phone: string; customer_name: string | null; metadata: unknown },
  message: string,
  registeredCustomer: RegisteredCustomer | null,
) {
  const settings = parseSettings(workspace.settings);
  if (!settings.smart_bot_enabled) return false;

  const text = normalizeBotText(message);
  const say = async (body: string) => {
    await sendMessageAndTrack(workspace.id, conversation.id, conversation.phone, "text", { text: body }, body);
  };
  const isAny = (...terms: string[]) => terms.some((term) => text.includes(term));
  // Com IA configurada, perguntas abertas (preço, entrega, pagamento) vão para ela, que tem o
  // catálogo e a loja; as regras abaixo só ficam com pedidos/orçamentos/notas explícitos.
  const aiReady = settings.ai_provider !== "rules" && Boolean(settings.ai_api_key);

  // Perguntar pelo horário de um vendedor não é pedir transferência.
  if (aiReady && /\b(horario|expediente|funcionamento|abre|abrem|fecha|fecham|endereco|instagram|facebook|rede social|redes sociais|ramo)\b/.test(text)) return false;

  if (isAny("quem e voce", "quem e vc", "seu nome", "voce e robo", "voce e bot")) {
    await say(`Eu sou ${settings.bot_name}, o assistente virtual da ${tenantName}. Posso resolver consultas rápidas e, quando precisar, encaminhar você para uma pessoa da equipe.`);
    return true;
  }

  if (aiReady
    ? isAny("meu pedido", "meus pedidos", "status do pedido", "rastreio", "rastrear", "minha compra", "minhas compras")
    : isAny("pedido", "entrega", "rastreio", "rastrear", "minha compra", "minhas compras")) {
    await sendOrdersSummary(workspace, conversation);
    return true;
  }

  if (aiReady ? isAny("orcamento", "cotacao", "proposta") : isAny("orcamento", "cotacao", "preco", "valor", "proposta")) {
    await sendQuotesSummary(workspace, conversation);
    return true;
  }

  if (aiReady ? isAny("nota fiscal", "nfce", "meu boleto", "segunda via", "cobranca", "financeiro") : isAny("nota", "nfce", "boleto", "pagamento", "pagar", "cobranca", "financeiro")) {
    await sendInvoicesSummary(workspace, conversation);
    return true;
  }

  if (isAny("promocao", "oferta", "desconto", "novidade")) {
    await sendPromotionsSummary(workspace, conversation);
    return true;
  }

  if (isAny("atendente", "humano", "pessoa", "vendedor", "vendedora", "falar com alguem", "falar com alguém", "suporte") && (!aiReady || /\b(falar|conversar|chamar|chame|transfere|transferir|quero|preciso|passa|passe)\b/.test(text))) {
    const department = isAny("vendedor", "vendedora", "comprar", "preco", "preço")
      ? "sales"
      : isAny("boleto", "pagamento", "cobranca", "cobrança", "financeiro")
        ? "finance"
        : "support";
    await handleDepartmentRequest(workspace, tenantName, conversation, department);
    return true;
  }

  if (isAny("cadastro", "sou cliente", "ja sou cliente", "já sou cliente")) {
    const response = registeredCustomer
      ? `Sim, ${registeredCustomer.name}! Encontrei seu cadastro vinculado a este número. Posso consultar seus pedidos, orçamentos e notas ou chamar um atendente.`
      : "Ainda não localizei um cadastro ativo por este número. Posso ajudar pelo menu ou chamar um atendente para você.";
    await say(response);
    await sendMenuToConversation(workspace, tenantName, conversation);
    return true;
  }

  if (!aiReady && /^(oi|ola|olá|bom dia|boa tarde|boa noite|tudo bem|obrigado|obrigada|valeu)/.test(text)) {
    const name = registeredCustomer?.name || conversation.customer_name || "";
    await say(`${name ? `${name}, ` : ""}como posso ajudar? Você pode escrever do seu jeito ou escolher uma opção do menu.`);
    await sendMenuToConversation(workspace, tenantName, conversation);
    return true;
  }

  return false;
}

async function normalizeQueuePositions(workspaceId: number, department: string) {
  const queued = await prisma.whatsappConversation.findMany({
    where: {
      workspace_id: workspaceId,
      status: "queued",
      department,
    },
    orderBy: [{ created_at: "asc" }, { id: "asc" }],
  });

  await Promise.all(
    queued.map((conversation, index) =>
      prisma.whatsappConversation.update({
        where: { id: conversation.id },
        data: { queue_position: index + 1 },
      }),
    ),
  );
}

async function queueConversation(workspaceId: number, conversationId: number, department: string) {
  const workspace = await prisma.whatsappWorkspace.findUnique({ where: { id: workspaceId } });
  const conversation = await prisma.whatsappConversation.findUnique({ where: { id: conversationId } });

  if (!workspace || !conversation) return false;

  const attendance = await loadHumanAttendance(workspaceId, department);
  if (!attendance.onlineAgents.length) {
    await respondHumanUnavailable(workspaceId, conversation, attendance.unavailableMessage);
    return false;
  }

  const templates = parseTemplates(workspace.templates);
  const currentQueuedCount = await prisma.whatsappConversation.count({
    where: {
      workspace_id: workspaceId,
      status: "queued",
      department,
      id: { not: conversationId },
    },
  });

  const position = currentQueuedCount + 1;

  await updateConversationState(conversationId, {
    status: "queued",
    department,
    assigned_agent_id: null,
    queue_position: position,
    current_menu: `queue:${department}`,
    metadata: asJson({
      ...parseMetadata(conversation.metadata),
      pending_choices: [],
      agent_list_department: null,
    }),
  });

  const text = renderTemplate(templates.queue_wait, {
    position,
    departmentLabel: await getSectorLabel(workspaceId, department),
  });

  await sendMessageAndTrack(workspaceId, conversationId, conversation.phone, "text", { text }, text, "system");
  await normalizeQueuePositions(workspaceId, department);
  return true;
}

async function respondHumanUnavailable(
  workspaceId: number,
  conversation: { id: number; phone: string; metadata: unknown; status: string; department?: string | null },
  text: string,
) {
  // Uma solicitação recusada pelo horário não cria fila nem deixa um aceite antigo pendente.
  // Uma conversa já assumida por uma pessoa continua com ela.
  if (conversation.status !== "assigned") {
    await updateConversationState(conversation.id, {
      status: "bot", assigned_agent_id: null, queue_position: null, current_menu: "main",
      metadata: asJson({ ...parseMetadata(conversation.metadata), pending_choices: [], agent_list_department: null, handoff: null }),
    });
    if (conversation.status === "queued" && conversation.department) await normalizeQueuePositions(workspaceId, conversation.department);
  }
  await sendMessageAndTrack(workspaceId, conversation.id, conversation.phone, "text", { text }, text, "bot");
}

async function assignConversationToAgent(
  workspaceId: number,
  conversationId: number,
  agentId: number,
  takeoverMessage?: string,
) {
  const [workspace, conversation, agent] = await Promise.all([
    prisma.whatsappWorkspace.findUnique({ where: { id: workspaceId } }),
    prisma.whatsappConversation.findUnique({ where: { id: conversationId } }),
    prisma.whatsappAgent.findUnique({ where: { id: agentId } }),
  ]);

  if (!workspace || !conversation || !agent || agent.workspace_id !== workspaceId || conversation.workspace_id !== workspaceId) return false;

  const attendance = await loadHumanAttendance(workspaceId, agent.department, agent.id);
  if (!attendance.onlineAgents.some(candidate => candidate.id === agent.id)) {
    await respondHumanUnavailable(workspaceId, conversation, attendance.unavailableMessage);
    return false;
  }

  const templates = parseTemplates(workspace.templates);
  const department = agent.department || conversation.department || "sales";

  await updateConversationState(conversationId, {
    status: "assigned",
    department,
    assigned_agent_id: agent.id,
    queue_position: null,
    current_menu: `agent:${agent.id}`,
    metadata: asJson({
      ...parseMetadata(conversation.metadata),
      pending_choices: [],
      agent_list_department: null,
      handoff: null,
    }),
  });

  const text =
    takeoverMessage ||
    renderTemplate(templates.transferred, {
      agentName: agent.name,
      departmentLabel: await getSectorLabel(workspaceId, department),
    });

  await sendMessageAndTrack(workspaceId, conversationId, conversation.phone, "text", { text }, text, "system");
  await normalizeQueuePositions(workspaceId, department);
  return true;
}

async function chooseBestAvailableAgent(workspaceId: number, department: string) {
  const [attendance, loadMap] = await Promise.all([
    loadHumanAttendance(workspaceId, department),
    getAgentLoadMap(workspaceId),
  ]);

  const candidates = attendance.onlineAgents
    .map((agent) => ({ agent, load: loadMap.get(agent.id) ?? 0 }))
    .filter(({ agent, load }) => load < agent.max_concurrent_chats)
    .sort((a, b) => {
      if (a.load !== b.load) return a.load - b.load;
      if (a.agent.priority !== b.agent.priority) return b.agent.priority - a.agent.priority;
      return a.agent.name.localeCompare(b.agent.name);
    });

  return candidates[0]?.agent ?? null;
}

async function tryAssignSpecificAgent(
  workspaceId: number,
  conversationId: number,
  agentId: number,
) {
  const [agent, loadMap] = await Promise.all([
    prisma.whatsappAgent.findFirst({
      where: { id: agentId, workspace_id: workspaceId, is_active: true },
    }),
    getAgentLoadMap(workspaceId),
  ]);

  if (!agent) {
    throw new Error("Atendente não encontrado.");
  }

  const attendance = await loadHumanAttendance(workspaceId, agent.department, agent.id);
  if (!attendance.onlineAgents.length) {
    const conversation = await prisma.whatsappConversation.findUnique({ where: { id: conversationId } });
    if (conversation) await respondHumanUnavailable(workspaceId, conversation, attendance.unavailableMessage);
    return { assigned: false, department: agent.department };
  }

  const load = loadMap.get(agent.id) ?? 0;

  if (agent.is_online && agent.can_receive_transfer && load < agent.max_concurrent_chats) {
    const assigned = await assignConversationToAgent(workspaceId, conversationId, agent.id);
    return { assigned, department: agent.department };
  }

  await queueConversation(workspaceId, conversationId, agent.department);
  return { assigned: false, department: agent.department };
}

async function requestHandoffAcceptance(
  workspaceId: number,
  conversationId: number,
  department: string,
  onlyAgentId?: number,
) {
  const [conversation, attendance] = await Promise.all([
    prisma.whatsappConversation.findUnique({ where: { id: conversationId } }),
    loadHumanAttendance(workspaceId, department, onlyAgentId),
  ]);
  if (!conversation) return;

  if (!attendance.onlineAgents.length) {
    await respondHumanUnavailable(workspaceId, conversation, attendance.unavailableMessage);
    return;
  }

  const candidates = attendance.onlineAgents.filter((agent) => normalizePhone(agent.phone).length >= 10);
  if (candidates.length === 0) {
    await queueConversation(workspaceId, conversationId, department);
    return;
  }

  if (!await queueConversation(workspaceId, conversationId, department)) return;
  const queued = await prisma.whatsappConversation.findUnique({ where: { id: conversationId } });
  if (!queued) return;
  await updateConversationState(conversationId, {
    metadata: asJson({
      ...parseMetadata(queued.metadata),
      handoff: {
        department,
        candidate_agent_ids: candidates.map((agent) => agent.id),
        declined_agent_ids: [],
        requested_at: new Date().toISOString(),
      },
    }),
  });

  const departmentLabel = await getSectorLabel(workspaceId, department);
  const customer = conversation.customer_name || conversation.phone;
  const notice = `Novo atendimento de ${customer} para ${departmentLabel}. Responda 1 para aceitar ou 2 para recusar.`;
  await Promise.all(candidates.map(async (agent) => {
    try {
      await sendTextMessage(workspaceId, normalizePhone(agent.phone), notice);
    } catch (error) {
      console.warn("Não foi possível avisar atendente do handoff:", agent.id, error instanceof Error ? error.message : error);
    }
  }));
}

async function tryHandleAgentHandoffReply(
  workspaceId: number,
  senderPhone: string,
  command: string,
) {
  const normalized = command.trim();
  if (normalized !== "1" && normalized !== "2") return false;

  const agents = await prisma.whatsappAgent.findMany({
    where: { workspace_id: workspaceId, is_active: true, phone: { not: null } },
  });
  const agent = agents.find((item) => {
    const candidate = normalizePhone(item.phone);
    return candidate.length >= 8 && (candidate.endsWith(senderPhone.slice(-10)) || senderPhone.endsWith(candidate.slice(-10)));
  });
  if (!agent) return false;

  const queued = await prisma.whatsappConversation.findMany({
    where: { workspace_id: workspaceId, status: "queued" },
    orderBy: [{ updated_at: "asc" }, { id: "asc" }],
    take: 100,
  });
  const conversation = queued.find((item) => {
    const handoff = parseMetadata(item.metadata).handoff;
    return handoff?.candidate_agent_ids.includes(agent.id) && !handoff.declined_agent_ids?.includes(agent.id);
  });
  if (!conversation) return false;

  if (normalized === "1") {
    const assigned = await assignConversationToAgent(workspaceId, conversation.id, agent.id);
    await sendTextMessage(workspaceId, senderPhone, assigned ? `Atendimento aceito: ${conversation.customer_name || conversation.phone}. A conversa já está atribuída a você no painel.` : "O atendimento não foi atribuído: você está indisponível ou fora do seu expediente cadastrado.");
    return true;
  }

  const metadata = parseMetadata(conversation.metadata);
  const declined = [...new Set([...(metadata.handoff?.declined_agent_ids ?? []), agent.id])];
  await updateConversationState(conversation.id, {
    metadata: asJson({
      ...metadata,
      handoff: metadata.handoff ? { ...metadata.handoff, declined_agent_ids: declined } : null,
    }),
  });
  await sendTextMessage(workspaceId, senderPhone, "Recusa registrada. Obrigado por avisar.");
  return true;
}

async function handleDepartmentRequest(
  workspace: { id: number; settings: unknown; templates: unknown },
  tenantName: string,
  conversation: {
    id: number;
    phone: string;
    customer_name: string | null;
  },
  department: string,
) {
  await requestHandoffAcceptance(workspace.id, conversation.id, department);
  void tenantName;
}

async function handleMenuSelection(
  workspace: { id: number; tenant_id: number; settings: unknown; menus: unknown; templates: unknown },
  tenantName: string,
  conversation: {
    id: number;
    phone: string;
    customer_name: string | null;
    metadata: unknown;
  },
  selection: string,
) {
  const menus = parseMenus(workspace.menus).filter((item) => item.enabled);
  const selectedMenu = menus.find((item) => item.id === selection);

  if (!selectedMenu) {
    const templates = parseTemplates(workspace.templates);
    await sendMessageAndTrack(
      workspace.id,
      conversation.id,
      conversation.phone,
      "text",
      { text: templates.fallback },
      templates.fallback,
    );
    await sendMenuToConversation(workspace, tenantName, conversation);
    return;
  }

  switch (selectedMenu.action) {
    case "orders":
      await sendOrdersSummary(workspace, conversation);
      await sendMenuToConversation(workspace, tenantName, conversation);
      return;
    case "quotes":
      await sendQuotesSummary(workspace, conversation);
      await sendMenuToConversation(workspace, tenantName, conversation);
      return;
    case "invoices":
      await sendInvoicesSummary(workspace, conversation);
      await sendMenuToConversation(workspace, tenantName, conversation);
      return;
    case "promotions":
      await sendPromotionsSummary(workspace, conversation);
      await sendMenuToConversation(workspace, tenantName, conversation);
      return;
    case "department":
      await handleDepartmentRequest(
        workspace,
        tenantName,
        conversation,
        selectedMenu.department || "sales",
      );
      return;
    case "template": {
      const templates = parseTemplates(workspace.templates);
      const key = selectedMenu.template_key as keyof WhatsappTemplates | undefined;
      const text = key ? templates[key] : templates.fallback;
      await sendMessageAndTrack(
        workspace.id,
        conversation.id,
        conversation.phone,
        "text",
        { text },
        text,
      );
      await sendMenuToConversation(workspace, tenantName, conversation);
      return;
    }
    default:
      await sendMenuToConversation(workspace, tenantName, conversation);
  }
}

function resolveChoiceFromMetadata(
  metadata: ConversationMetadata,
  command: string,
) {
  const normalized = command.trim().toLowerCase();
  const pendingChoices = metadata.pending_choices ?? [];

  if (/^\d+$/.test(normalized)) {
    const index = Number(normalized) - 1;
    if (index >= 0 && index < pendingChoices.length) {
      return pendingChoices[index];
    }
  }

  return (
    pendingChoices.find((choice) => choice.key.toLowerCase() === normalized) ||
    pendingChoices.find((choice) => choice.label.trim().toLowerCase() === normalized)
  );
}

function isMenuCommand(command: string) {
  const normalized = command.trim().toLowerCase();
  return normalized === "menu" || normalized === "0" || normalized === "voltar" || normalized === "oi";
}

function isCloseCommand(command: string) {
  const normalized = command.trim().toLowerCase();
  return normalized === "sair" || normalized === "encerrar" || normalized === "fim" || normalized === "9";
}

async function closeConversationInternal(
  workspaceId: number,
  conversationId: number,
  reason: string,
  notifyCustomer: boolean,
) {
  const workspace = await prisma.whatsappWorkspace.findUnique({ where: { id: workspaceId } });
  if (!workspace) return;
  const archived = await archiveWhatsappAttendance(workspaceId, conversationId, reason);
  if (!archived) return;
  const { conversation } = archived;

  const department = conversation.department || undefined;
  const templates = parseTemplates(workspace.templates);

  if (notifyCustomer) {
    const text = templates.closed_inactivity;
    await sendMessageAndTrack(
      workspaceId,
      conversationId,
      conversation.phone,
      "text",
      { text },
      text,
      "system",
    );
  }

  if (department) {
    await normalizeQueuePositions(workspaceId, department);
    await advanceQueueForWorkspace(workspaceId, department);
  }
}

async function advanceQueueForWorkspace(workspaceId: number, department?: string) {
  const departments = department
    ? [department]
    : (
        await prisma.whatsappAgent.findMany({
          where: { workspace_id: workspaceId },
          select: { department: true },
          distinct: ["department"],
        })
      ).map((item) => item.department);

  for (const currentDepartment of departments) {
    let nextConversation = await prisma.whatsappConversation.findFirst({
      where: {
        workspace_id: workspaceId,
        status: "queued",
        department: currentDepartment,
      },
      orderBy: [{ queue_position: "asc" }, { created_at: "asc" }],
    });

    while (nextConversation) {
      const availableAgent = await chooseBestAvailableAgent(workspaceId, currentDepartment);

      if (!availableAgent) break;

      await assignConversationToAgent(workspaceId, nextConversation.id, availableAgent.id);
      await normalizeQueuePositions(workspaceId, currentDepartment);

      nextConversation = await prisma.whatsappConversation.findFirst({
        where: {
          workspace_id: workspaceId,
          status: "queued",
          department: currentDepartment,
        },
        orderBy: [{ queue_position: "asc" }, { created_at: "asc" }],
      });
    }
  }
}

export async function getWhatsappConversationMessages(tenantId: number, conversationId: number) {
  const { conversation } = await findConversationOrThrow(tenantId, conversationId);

  const messages = await prisma.whatsappMessageLog.findMany({
    where: { conversation_id: conversation.id },
    orderBy: { created_at: "asc" },
  });

  return {
    conversation: mapConversationForUi(conversation),
    messages,
  };
}

// Permite que a loja inicie proativamente uma conversa já apresentando o Zé e
// seu menu. Não simula uma mensagem do cliente: o primeiro registro é sempre
// uma saída legítima do canal configurado.
export async function startWhatsappConversation(tenantId: number, payload: Record<string, unknown>) {
  const workspace = await ensureWorkspace(tenantId);
  const phone = normalizePhone(String(payload.phone ?? ""));
  if (phone.length < 10) throw new Error("Informe um WhatsApp válido com DDD.");
  if (!workspace.is_enabled) throw new Error("Ative o canal do WhatsApp antes de iniciar uma conversa.");

  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { name: true },
  });
  if (!tenant) throw new Error("Loja não encontrada.");

  const registeredCustomer = await findRegisteredCustomer(tenantId, phone);
  const suppliedName = String(payload.customer_name ?? payload.name ?? "").trim().slice(0, 120);
  const customerName = registeredCustomer?.name || suppliedName || null;
  const remoteJid = normalizeJid(phone);
  const existing = await prisma.whatsappConversation.findUnique({
    where: { workspace_id_remote_jid: { workspace_id: workspace.id, remote_jid: remoteJid } },
    include: { assigned_agent: { select: { id: true, name: true, department: true } } },
  });

  if (existing && existing.status !== "closed") {
    throw new Error("Já existe um atendimento aberto para este número.");
  }

  const metadata = {
    ...(existing ? parseMetadata(existing.metadata) : {}),
    registered_customer_id: registeredCustomer?.id ?? null,
  };
  const conversation = existing
    ? await prisma.whatsappConversation.update({
        where: { id: existing.id },
        data: {
          phone,
          customer_name: customerName,
          status: "bot",
          department: null,
          assigned_agent_id: null,
          queue_position: null,
          closed_reason: null,
          attendance_started_at: new Date(),
          current_menu: "main",
          metadata: asJson(metadata),
        },
      })
    : await prisma.whatsappConversation.create({
        data: {
          workspace_id: workspace.id,
          remote_jid: remoteJid,
          phone,
          customer_name: customerName,
          status: "bot",
          attendance_started_at: new Date(),
          current_menu: "main",
          metadata: asJson(metadata),
        },
      });

  const settings = parseSettings(workspace.settings);
  const templates = parseTemplates(workspace.templates);
  const welcome = settings.smart_bot_enabled
    ? buildZeWelcome(settings, tenant.name, customerName, registeredCustomer)
    : renderTemplate(templates.welcome, { customerName: customerName || "cliente", storeName: tenant.name });

  await sendMessageAndTrack(workspace.id, conversation.id, phone, "text", { text: welcome }, welcome, "bot");
  await sendMenuToConversation(workspace, tenant.name, conversation);

  return getWhatsappConversationMessages(tenantId, conversation.id);
}

export async function assignWhatsappConversation(
  tenantId: number,
  conversationId: number,
  agentId: number,
) {
  const { workspace, conversation } = await findConversationOrThrow(tenantId, conversationId);

  await tryAssignSpecificAgent(workspace.id, conversation.id, agentId);

  return getWhatsappConversationMessages(tenantId, conversationId);
}

// Transferência manual: o gestor pode escolher apenas o setor (distribuição
// automática) ou apontar uma pessoa específica do setor.
export async function transferWhatsappConversation(
  tenantId: number,
  conversationId: number,
  payload: { department?: string; agent_id?: number },
) {
  const { workspace, conversation } = await findConversationOrThrow(tenantId, conversationId);
  const department = String(payload.department ?? "").trim();
  const agentId = Number(payload.agent_id ?? 0);

  if (agentId) {
    const agent = await prisma.whatsappAgent.findFirst({ where: { id: agentId, workspace_id: workspace.id } });
    if (!agent) throw new Error("Atendente não encontrado.");
    if (department && agent.department !== department) throw new Error("O atendente não pertence ao setor escolhido.");
    await requestHandoffAcceptance(workspace.id, conversation.id, agent.department, agent.id);
  } else {
    if (!department) throw new Error("Selecione um setor ou um atendente.");
    const sector = await whatsappSector.findFirst({ where: { workspace_id: workspace.id, key: department, is_active: true } });
    if (!sector) throw new Error("Setor não encontrado ou inativo.");
    await requestHandoffAcceptance(workspace.id, conversation.id, department);
  }

  return getWhatsappConversationMessages(tenantId, conversationId);
}

export async function closeWhatsappConversation(
  tenantId: number,
  conversationId: number,
  reason = "manual",
) {
  const { workspace, conversation } = await findConversationOrThrow(tenantId, conversationId);
  await closeConversationInternal(workspace.id, conversation.id, reason, false);
}

export async function sendWhatsappManualMessage(
  tenantId: number,
  conversationId: number,
  text: string,
  author?: string,
) {
  const trimmed = text.trim();

  if (!trimmed) {
    throw new Error("Mensagem vazia.");
  }

  const { workspace, conversation } = await findConversationOrThrow(tenantId, conversationId);
  const payloadText = author ? `${author}: ${trimmed}` : trimmed;

  await sendMessageAndTrack(
    workspace.id,
    conversation.id,
    conversation.phone,
    "text",
    { text: payloadText },
    payloadText,
    "agent",
  );

  if (conversation.status !== "assigned" && conversation.assigned_agent?.name) {
    const templates = parseTemplates(workspace.templates);
    const message = renderTemplate(templates.manual_takeover, {
      agentName: conversation.assigned_agent.name,
    });
    await logConversationMessage(conversation.id, "system", "text", message);
  }

  return getWhatsappConversationMessages(tenantId, conversationId);
}

export async function pingWhatsappEvolution(tenantId: number) {
  const workspace = await ensureWorkspace(tenantId);
  const config = await getEvolutionConfig(workspace.id);

  const response = await axios.get(config.baseUrl, {
    headers: { apikey: config.apiKey },
    timeout: 10_000,
  });

  return response.data;
}

// O serviço Baileys é stateless do ponto de vista do backend: não fica sabendo de
// tenantSlug/webhookSecret até que o backend os informe. Por isso toda chamada de
// status/conexão já envia esses dois dados junto — o /connect do serviço é
// idempotente (se já existe sessão ativa, apenas atualiza os dados de encaminhamento
// e devolve o status atual).
async function getBaileysConnectionStatus(
  tenantId: number,
  tenantSlug: string,
  webhookSecret: string,
) {
  const data = await sendBaileysRequest(tenantId, `/sessions/${tenantId}/connect`, {
    tenantSlug,
    webhookSecret,
  });

  return {
    connected: Boolean(data.connected),
    state: String(data.state ?? "close"),
    qrCode: (data.qrCode as string | null) ?? null,
    pairingCode: (data.pairingCode as string | null) ?? null,
    phoneNumber: (data.phoneNumber as string | null) ?? null,
  };
}

export async function logoutBaileysSession(tenantId: number) {
  await sendBaileysRequest(tenantId, `/sessions/${tenantId}/logout`, {});
}

// Envia um PDF (ex.: comprovante de venda do PDV) direto pelo bot próprio — só faz
// sentido para Baileys (o único provider realmente em uso, ver comentário abaixo);
// não passa pelo `sendProviderRequest` genérico porque o payload de documento (base64)
// não tem equivalente no mapeamento de endpoints do Evolution.
export async function sendWhatsappDocument(
  tenantId: number,
  number: string,
  base64: string,
  fileName: string,
  caption?: string,
) {
  let normalizedPhone = normalizePhone(number);
  if (!normalizedPhone) {
    throw new Error("Informe um número de WhatsApp válido.");
  }
  // Número digitado sem o DDI (DDD + 8/9 dígitos = 10 ou 11 dígitos): sem o 55 o WhatsApp lê o "1" do DDD como código dos EUA
  // e a mensagem some sem erro. Quem já veio com 55 (12-13 dígitos) fica como está.
  if (normalizedPhone.length === 10 || normalizedPhone.length === 11) normalizedPhone = `55${normalizedPhone}`;
  if (!base64) {
    throw new Error("Conteúdo do PDF é obrigatório.");
  }

  await sendBaileysRequest(tenantId, `/sessions/${tenantId}/send`, {
    number: normalizedPhone,
    messageType: "document",
    payload: { base64, fileName, mimetype: "application/pdf", caption },
  });
}

// Envia uma mensagem de texto avulsa (ex.: comprovante de troca/cancelamento) pelo WhatsApp da loja.
// Mesmo caminho do envio de documento: só Baileys, e o 55 é completado quando o número vem só com DDD.
export async function sendWhatsappPlainText(tenantId: number, number: string, text: string) {
  let normalizedPhone = normalizePhone(number);
  if (!normalizedPhone) throw new Error("Informe um número de WhatsApp válido.");
  if (normalizedPhone.length === 10 || normalizedPhone.length === 11) normalizedPhone = `55${normalizedPhone}`;
  if (!text.trim()) throw new Error("Mensagem vazia.");
  await sendBaileysRequest(tenantId, `/sessions/${tenantId}/send`, {
    number: normalizedPhone,
    messageType: "text",
    payload: { text },
  });
}

// Baileys é o único caminho de conexão oferecido hoje — Evolution nunca chegou a ser
// configurado por nenhum tenant e fica só como fallback legado (acessível via
// pingWhatsappEvolution para quem ainda tiver credenciais salvas manualmente). Por
// isso o status de conexão do lojista sempre passa por Baileys, independente do
// valor de `workspace.provider` (que pode estar desatualizado em workspaces criados
// antes da migração para Baileys).
export async function getWhatsappConnectionStatus(tenantId: number) {
  const { tenant, workspace } = await getWorkspaceWithTenantByTenantId(tenantId);

  const status = await getBaileysConnectionStatus(tenantId, tenant.slug, workspace.webhook_secret ?? "");

  // A conexão só informa disponibilidade. Ela nunca ativa o assistente nem
  // altera a escolha da loja; ativação exige toggle e salvamento explícitos.
  return status;
}

export async function sendWhatsappTestMenu(tenantId: number, phone: string) {
  const normalizedPhone = normalizePhone(phone);

  if (!normalizedPhone) {
    throw new Error("Informe um número válido para teste.");
  }

  const { workspace, tenant } = await getWorkspaceWithTenantByTenantId(tenantId);
  if (!workspace.is_enabled) {
    throw new Error("Ative e salve o bot antes de enviar um menu de teste.");
  }
  const templates = parseTemplates(workspace.templates);
  const welcome = renderTemplate(templates.welcome, {
    customerName: "cliente teste",
    storeName: tenant.name,
  });
  const menus = parseMenus(workspace.menus).filter((item) => item.enabled);
  const settings = parseSettings(workspace.settings);
  const description = templates.menu_intro;

  await sendTextMessage(workspace.id, normalizedPhone, welcome);

  if (settings.prefer_buttons && menus.length <= 3) {
    await sendButtonsMessage(
      workspace.id,
      normalizedPhone,
      tenant.name,
      description,
      "MENU para voltar • SAIR para encerrar",
      menus.map((item) => ({
        type: "reply",
        displayText: item.label,
        id: item.id,
      })),
    );
    return;
  }

  await sendListMessage(
    workspace.id,
    normalizedPhone,
    tenant.name,
    description,
    "Ver opções",
    "MENU para voltar • SAIR para encerrar",
    [
      {
        title: "Atendimento",
        rows: menus.map((item) => ({
          title: item.label,
          description: item.description,
          rowId: item.id,
        })),
      },
    ],
  );
}

async function createOrUpdateConversationFromWebhook(
  workspaceId: number,
  remoteJid: string,
  phone: string,
  customerName: string | null,
  text: string,
  messageId: string | null,
  payload: unknown,
  messageType: "text" | "audio" = "text",
) {
  const existing = await prisma.whatsappConversation.findUnique({
    where: {
      workspace_id_remote_jid: {
        workspace_id: workspaceId,
        remote_jid: remoteJid,
      },
    },
  });

  const metadata = parseMetadata(existing?.metadata);
  const status: ConversationStatus =
    existing?.status === "closed" ? "bot" : (sanitizeStatus(existing?.status) ?? "bot");

  const conversation = existing
    ? await prisma.whatsappConversation.update({
        where: { id: existing.id },
      data: {
          phone,
          customer_name: customerName ?? existing.customer_name,
          status,
          ...(existing.status === "closed" ? { attendance_started_at: new Date(), department: null, assigned_agent_id: null, queue_position: null, current_menu: "main" } : {}),
          last_message_preview: text,
          last_inbound_at: new Date(),
          closed_reason: null,
          metadata: asJson(existing.status === "closed" ? { ...metadata, pending_choices: [], agent_list_department: null, handoff: null } : metadata),
        },
      })
    : await prisma.whatsappConversation.create({
        data: {
          workspace_id: workspaceId,
          remote_jid: remoteJid,
          phone,
          customer_name: customerName,
          status: "bot",
          attendance_started_at: new Date(),
          last_message_preview: text,
          last_inbound_at: new Date(),
          metadata: asJson(metadata),
        },
      });

  await logConversationMessage(
    conversation.id,
    "customer",
    messageType,
    text,
    payload,
    messageId,
  );

  return conversation;
}

const webhookQueue = new KeyedTaskQueue();

export async function processWhatsappWebhook(
  tenantSlug: string,
  body: Record<string, unknown>,
  headers: Record<string, string | string[] | undefined>,
) {
  const data = isRecord(body.data) ? body.data : {};
  const key = isRecord(data.key) ? data.key : {};
  const jid = String(key.remoteJid || "");
  return webhookQueue.run(`${tenantSlug}:${jid}`, () => processWhatsappWebhookMessage(tenantSlug, body, headers));
}

async function processWhatsappWebhookMessage(
  tenantSlug: string,
  body: Record<string, unknown>,
  headers: Record<string, string | string[] | undefined>,
) {
  const workspaceRecord = await getWorkspaceBySlug(tenantSlug);

  if (!workspaceRecord) {
    return { ok: false, ignored: true, reason: "workspace-not-found" };
  }

  if (workspaceRecord.webhook_secret) {
    const secretHeader = headers["x-whatsapp-secret"];
    const authHeader = headers.authorization;

    const providedSecret =
      (Array.isArray(secretHeader) ? secretHeader[0] : secretHeader) ||
      (typeof authHeader === "string" ? authHeader.replace(/^Bearer\s+/i, "") : "");

    if (providedSecret !== workspaceRecord.webhook_secret) {
      return { ok: false, ignored: true, reason: "invalid-secret" };
    }
  }

  if (!workspaceRecord.is_enabled) {
    return { ok: true, ignored: true, reason: "workspace-disabled" };
  }

  if (String(body.event ?? "") !== "MESSAGES_UPSERT") {
    return { ok: true, ignored: true, reason: "event-not-handled" };
  }

  const data = isRecord(body.data) ? body.data : {};
  const key = isRecord(data.key) ? data.key : {};
  const fromMe = Boolean(key.fromMe ?? false);

  if (fromMe) {
    return { ok: true, ignored: true, reason: "from-me" };
  }

  const remoteJid = String(key.remoteJid ?? body.sender ?? "");

  if (!remoteJid || remoteJid.endsWith("@g.us") || remoteJid.endsWith("@broadcast")) {
    return { ok: true, ignored: true, reason: "unsupported-chat" };
  }

  // Telefone real: o serviço resolve o ID interno (@lid) e manda em resolvedPhone; sem isso, usa o
  // endereço alternativo da mensagem e, por último, o próprio remoteJid (que pode ser um @lid).
  const altJid = typeof key.remoteJidAlt === "string" && key.remoteJidAlt.endsWith("@s.whatsapp.net") ? key.remoteJidAlt : "";
  const phone = normalizePhone(typeof data.resolvedPhone === "string" && data.resolvedPhone ? data.resolvedPhone : altJid || remoteJid);
  const customerName = typeof data.pushName === "string" ? data.pushName : null;
  const messageId = typeof key.id === "string" ? key.id : null;
  const incoming = extractIncomingMessageContent(data);

  if (messageId && await prisma.whatsappMessageLog.findFirst({
    where: { external_message_id: messageId, direction: "customer", conversation: { workspace_id: workspaceRecord.id, remote_jid: normalizeJid(remoteJid) } },
    select: { id: true },
  })) return { ok: true, ignored: true, reason: "duplicate-message" };

  const audio = await prepareWhatsappIncomingAudio(data);
  if (audio) {
    incoming.text = audio.text || "Áudio recebido — transcrição indisponível.";
    incoming.command = audio.text;
  }

  if (!incoming.text && !incoming.command) {
    return { ok: true, ignored: true, reason: "empty-message" };
  }

  // Atendentes recebem o aviso de handoff no próprio WhatsApp e podem aceitar
  // ou recusar sem criar uma conversa de cliente para o número deles.
  if ((!audio || audio.status === "transcribed") && await tryHandleAgentHandoffReply(workspaceRecord.id, phone, incoming.command || incoming.text)) {
    return { ok: true, handled: true, action: "agent-handoff-reply" };
  }

  let conversation = await createOrUpdateConversationFromWebhook(
    workspaceRecord.id,
    normalizeJid(remoteJid),
    phone,
    customerName,
    incoming.text || incoming.command,
    messageId,
    audio ? audio.logPayload : body,
    audio ? "audio" : "text",
  );

  if (audio && audio.status !== "transcribed") {
    if (conversation.status !== "assigned") {
      const text = audioRetryMessage(audio.status);
      await sendMessageAndTrack(workspaceRecord.id, conversation.id, phone, "text", { text }, text);
    }
    return { ok: true, handled: true, action: "audio-transcription-unavailable" };
  }

  const tenantName = workspaceRecord.tenant.name;
  const settings = parseSettings(workspaceRecord.settings);
  const registeredCustomer = settings.smart_bot_enabled
    ? await findRegisteredCustomer(workspaceRecord.tenant_id, phone)
    : null;

  if (registeredCustomer) {
    const metadata = parseMetadata(conversation.metadata);
    conversation = await prisma.whatsappConversation.update({
      where: { id: conversation.id },
      data: {
        customer_name: registeredCustomer.name,
        metadata: asJson({ ...metadata, registered_customer_id: registeredCustomer.id }),
      },
      include: {
        assigned_agent: { select: { id: true, name: true, department: true } },
      },
    });
  }

  const metadata = parseMetadata(conversation.metadata);
  const normalizedCommand = (incoming.command || incoming.text).trim();

  if (isCloseCommand(normalizedCommand)) {
    await closeConversationInternal(workspaceRecord.id, conversation.id, "customer-request", false);
    return { ok: true, handled: true, action: "closed" };
  }

  // Com IA configurada, "oi" e o primeiro contato são respondidos pela IA (com o nome e o contexto
  // da loja), não pelo texto de boas-vindas + menu. O menu só sai quando o cliente pede (MENU/0/voltar).
  const aiAnswers = settings.smart_bot_enabled && settings.ai_provider !== "rules" && Boolean(settings.ai_api_key);
  const asksMenu = isMenuCommand(normalizedCommand) && !(aiAnswers && normalizedCommand.trim().toLowerCase() === "oi");
  if (asksMenu || (!conversation.last_outbound_at && !aiAnswers)) {
    const templates = parseTemplates(workspaceRecord.templates);
    const welcome = settings.smart_bot_enabled
      ? buildZeWelcome(settings, tenantName, conversation.customer_name, registeredCustomer)
      : renderTemplate(templates.welcome, {
          customerName: conversation.customer_name || "cliente",
          storeName: tenantName,
        });

    await sendMessageAndTrack(
      workspaceRecord.id,
      conversation.id,
      conversation.phone,
      "text",
      { text: welcome },
      welcome,
    );
    await sendMenuToConversation(workspaceRecord, tenantName, conversation);
    return { ok: true, handled: true, action: "menu" };
  }

  if (conversation.status === "assigned") {
    return { ok: true, handled: true, action: "assigned-log-only" };
  }

  const resolvedChoice = resolveChoiceFromMetadata(metadata, normalizedCommand);
  const selection = resolvedChoice?.key || normalizedCommand;

  if (selection === "menu:back") {
    await sendMenuToConversation(workspaceRecord, tenantName, conversation);
    return { ok: true, handled: true, action: "menu-back" };
  }

  if (selection.startsWith("agent:")) {
    const agentId = Number(selection.replace("agent:", ""));
    await tryAssignSpecificAgent(workspaceRecord.id, conversation.id, agentId);
    return { ok: true, handled: true, action: "agent-selection" };
  }

  if (!resolvedChoice && await tryHandleZeMessage(
    workspaceRecord,
    tenantName,
    conversation,
    normalizedCommand,
    registeredCustomer,
  )) {
    return { ok: true, handled: true, action: "ze-smart-reply" };
  }

  if (!resolvedChoice && await tryHandleZeAiMessage(
    workspaceRecord,
    tenantName,
    conversation,
    normalizedCommand,
    registeredCustomer,
  )) {
    return { ok: true, handled: true, action: "ze-ai-reply" };
  }

  if (!resolvedChoice && aiAnswers) {
    const apology = "Desculpe, não consegui responder agora. Vou te mostrar as opções para continuar, ou é só tentar de novo em instantes.";
    await sendMessageAndTrack(workspaceRecord.id, conversation.id, conversation.phone, "text", { text: apology }, apology);
    await sendMenuToConversation(workspaceRecord, tenantName, conversation);
    return { ok: true, handled: true, action: "ze-ai-failed" };
  }

  await handleMenuSelection(workspaceRecord, tenantName, conversation, selection);
  return { ok: true, handled: true, action: "menu-selection" };
}

export async function runWhatsappMaintenance() {
  await expireWhatsappReservations();
  let workspaces;

  try {
    workspaces = await prisma.whatsappWorkspace.findMany({
      where: { is_enabled: true },
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2021"
    ) {
      return;
    }
    throw error;
  }

  for (const workspace of workspaces) {
    const settings = parseSettings(workspace.settings);

    if (!settings.auto_close_on_inactivity || settings.inactivity_timeout_minutes <= 0) {
      continue;
    }

    const limit = new Date(Date.now() - settings.inactivity_timeout_minutes * 60_000);

    const staleConversations = await prisma.whatsappConversation.findMany({
      where: {
        workspace_id: workspace.id,
        status: { in: OPEN_STATUSES },
        OR: [
          { last_inbound_at: { lt: limit } },
          { last_inbound_at: null, updated_at: { lt: limit } },
        ],
      },
      select: { id: true },
    });

    for (const conversation of staleConversations) {
      await closeConversationInternal(workspace.id, conversation.id, "inactivity-timeout", true);
    }
  }
}

export function startWhatsappMaintenanceLoop() {
  if (maintenanceStarted) return;
  maintenanceStarted = true;

  const timer = setInterval(() => {
    runWhatsappMaintenance().catch((error) => {
      console.error("WhatsApp maintenance failed:", error);
    });
  }, MAINTENANCE_INTERVAL_MS);

  timer.unref?.();
}

// ─── Avisos financeiros pelo bot (contas a pagar/receber/crediário vencendo) ───
// Mesmo horizonte de 3 dias já usado no badge "Vencendo em Breve" de Contas a
// Pagar/Receber (DUE_SOON_DAYS nas telas React) — aqui inclui também já vencidas,
// igual countDueSoonPayables já faz.
const FINANCE_ALERT_DAYS = 3;

async function buildFinanceAlertText(tenantId: number): Promise<string | null> {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() + FINANCE_ALERT_DAYS);
  cutoff.setHours(23, 59, 59, 999);

  const [payables, receivables, installments] = await Promise.all([
    prisma.accountPayable.findMany({
      where: { tenant_id: tenantId, status: "pending", due_date: { lte: cutoff } },
      select: { description: true, amount: true, due_date: true },
      orderBy: { due_date: "asc" },
    }),
    prisma.accountReceivable.findMany({
      where: { tenant_id: tenantId, status: "pending", due_date: { lte: cutoff } },
      select: { description: true, amount: true, due_date: true, customer_name: true },
      orderBy: { due_date: "asc" },
    }),
    prisma.customerDebtInstallment.findMany({
      where: { tenant_id: tenantId, status: "open", due_date: { lte: cutoff } },
      select: { amount: true, amount_paid: true, due_date: true, debt: { select: { customer: { select: { name: true } } } } },
      orderBy: { due_date: "asc" },
    }),
  ]);

  if (payables.length === 0 && receivables.length === 0 && installments.length === 0) return null;

  const now = new Date();
  const dueLabel = (d: Date) => (new Date(d) < now ? `VENCIDA ${formatDate(d)}` : `vence ${formatDate(d)}`);

  const lines: string[] = ["📋 *Resumo financeiro — próximos dias*", ""];

  if (payables.length > 0) {
    const total = payables.reduce((s, p) => s + Number(p.amount), 0);
    lines.push(`💸 *Contas a pagar* (${payables.length} • ${formatMoney(total)})`);
    payables.slice(0, 10).forEach((p) => lines.push(`• ${p.description} — ${formatMoney(p.amount)} — ${dueLabel(p.due_date)}`));
    if (payables.length > 10) lines.push(`… e mais ${payables.length - 10}`);
    lines.push("");
  }

  if (receivables.length > 0) {
    const total = receivables.reduce((s, r) => s + Number(r.amount), 0);
    lines.push(`💰 *Contas a receber* (${receivables.length} • ${formatMoney(total)})`);
    receivables.slice(0, 10).forEach((r) => lines.push(`• ${r.customer_name || r.description} — ${formatMoney(r.amount)} — ${dueLabel(r.due_date)}`));
    if (receivables.length > 10) lines.push(`… e mais ${receivables.length - 10}`);
    lines.push("");
  }

  if (installments.length > 0) {
    const total = installments.reduce((s, i) => s + (Number(i.amount) - Number(i.amount_paid)), 0);
    lines.push(`🧾 *Crediário* (${installments.length} parcela(s) • ${formatMoney(total)})`);
    installments.slice(0, 10).forEach((i) => {
      const remaining = Number(i.amount) - Number(i.amount_paid);
      lines.push(`• ${i.debt.customer.name} — ${formatMoney(remaining)} — ${dueLabel(i.due_date)}`);
    });
    if (installments.length > 10) lines.push(`… e mais ${installments.length - 10}`);
  }

  return lines.join("\n").trim();
}

// Dispara o aviso financeiro pro número configurado em WhatsApp > Instância e
// automação — usado tanto pelo cron diário quanto pelo botão "Enviar agora".
export async function sendFinanceAlertsNow(tenantId: number) {
  const workspace = await ensureWorkspace(tenantId);
  if (!workspace.finance_alerts_phone) {
    throw new Error("Configure o número de WhatsApp para alertas financeiros antes de enviar.");
  }
  const text = await buildFinanceAlertText(tenantId);
  if (!text) {
    await prisma.automatedMessageLog.create({
      data: {
        tenant_id: tenantId, kind: "finance_alert_whatsapp", channel: "whatsapp",
        recipient: workspace.finance_alerts_phone, status: "skipped",
        summary: "Nada vencendo ou vencido nos próximos dias.",
      },
    });
    return { sent: false, reason: "Nada vencendo ou vencido nos próximos dias." };
  }

  try {
    await sendTextMessage(workspace.id, workspace.finance_alerts_phone, text);
    await prisma.automatedMessageLog.create({
      data: {
        tenant_id: tenantId, kind: "finance_alert_whatsapp", channel: "whatsapp",
        recipient: workspace.finance_alerts_phone, status: "sent",
        summary: text.split("\n").slice(0, 3).join(" · ").slice(0, 500),
      },
    });
    return { sent: true };
  } catch (err) {
    await prisma.automatedMessageLog.create({
      data: {
        tenant_id: tenantId, kind: "finance_alert_whatsapp", channel: "whatsapp",
        recipient: workspace.finance_alerts_phone, status: "failed",
        error: err instanceof Error ? err.message : String(err),
      },
    });
    throw err;
  }
}

// Resumo de vendas do dia (só o valor), disparado ao fechar o caixa — pra sócio/dono acompanharem.
// "Dia" = dia civil de Brasília (UTC-3) do momento do fechamento; conta vendas concluídas de todos os caixas.
export async function sendDailySalesReport(tenantId: number, reference = new Date(), opts: { force?: boolean } = {}) {
  const workspace = await ensureWorkspace(tenantId);
  if (!workspace.daily_report_phone || (!workspace.daily_report_enabled && !opts.force)) return { sent: false };

  const BR = 3 * 60 * 60 * 1000;
  const local = new Date(reference.getTime() - BR);
  const dayStart = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) + BR);
  const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);

  const agg = await prisma.order.aggregate({
    where: { tenant_id: tenantId, status: "completed", created_at: { gte: dayStart, lt: dayEnd } },
    _sum: { total_amount: true },
    _count: true,
  });
  const total = Number(agg._sum.total_amount ?? 0);
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true } });
  const dateLabel = local.toLocaleDateString("pt-BR", { timeZone: "UTC" });
  // Crediário (fiado) recebido no dia: não é venda nova, então não entra no total acima — vai num
  // bloco separado, por cliente, com a forma de pagamento e o que ainda resta da dívida.
  const debtPayments = await prisma.customerDebtPayment.findMany({
    where: { tenant_id: tenantId, paid_at: { gte: dayStart, lt: dayEnd }, NOT: { payment_method: "discount" } },
    select: {
      amount: true, payment_method: true,
      debt: { select: { id: true, amount: true, amount_paid: true, customer: { select: { name: true } } } },
    },
    orderBy: { paid_at: "asc" },
  });
  const METHOD_LABEL: Record<string, string> = { money: "dinheiro", pix: "PIX", debit: "débito", credit: "crédito", boleto: "boleto", crediario: "crediário" };
  const byCustomer = new Map<string, { received: number; methods: Set<string>; debts: Map<number, number> }>();
  let debtTotal = 0;
  for (const p of debtPayments) {
    const amount = Number(p.amount) || 0;
    debtTotal += amount;
    const name = p.debt.customer?.name?.trim() || "Cliente";
    const entry = byCustomer.get(name) ?? { received: 0, methods: new Set<string>(), debts: new Map<number, number>() };
    entry.received += amount;
    entry.methods.add(METHOD_LABEL[p.payment_method ?? "money"] ?? (p.payment_method ?? "dinheiro"));
    entry.debts.set(p.debt.id, Math.max(0, Number(p.debt.amount) - Number(p.debt.amount_paid)));
    byCustomer.set(name, entry);
  }
  const debtLines: string[] = [];
  if (byCustomer.size > 0) {
    debtLines.push("", `🤝 *Crediário recebido: ${formatMoney(debtTotal)}*`);
    for (const [name, e] of byCustomer) {
      const remaining = [...e.debts.values()].reduce((s, v) => s + v, 0);
      debtLines.push(`• ${name}: ${formatMoney(e.received)} (${[...e.methods].join(" + ")})${remaining > 0 ? ` — resta ${formatMoney(remaining)}` : " — quitado"}`);
    }
  }
  const text = [
    `📊 *Vendas do dia — ${tenant?.name ?? "Loja"}*`,
    `📅 ${dateLabel}`,
    "",
    `💰 *${formatMoney(total)}*`,
    `🧾 ${agg._count} venda${agg._count === 1 ? "" : "s"}`,
    ...debtLines,
  ].join("\n");

  try {
    await sendTextMessage(workspace.id, workspace.daily_report_phone, text);
    await prisma.automatedMessageLog.create({
      data: { tenant_id: tenantId, kind: "daily_sales_whatsapp", channel: "whatsapp", recipient: workspace.daily_report_phone, status: "sent", summary: `${dateLabel}: ${formatMoney(total)} (${agg._count} vendas)` },
    });
    return { sent: true };
  } catch (err) {
    await prisma.automatedMessageLog.create({
      data: { tenant_id: tenantId, kind: "daily_sales_whatsapp", channel: "whatsapp", recipient: workspace.daily_report_phone, status: "failed", error: err instanceof Error ? err.message : String(err) },
    }).catch(() => {});
    throw err;
  }
}

let financeAlertsLoopStarted = false;
const FINANCE_ALERTS_INTERVAL_MS = 24 * 60 * 60 * 1000;

async function runFinanceAlertsJob() {
  const workspaces = await prisma.whatsappWorkspace.findMany({
    where: { finance_alerts_enabled: true, finance_alerts_phone: { not: null } },
    select: { tenant_id: true },
  });
  for (const w of workspaces) {
    await sendFinanceAlertsNow(w.tenant_id).catch((err) => {
      console.error(`Falha ao enviar aviso financeiro pro tenant ${w.tenant_id}:`, err);
    });
  }
}

// Mesmo padrão setInterval de 24h já usado pelos outros loops deste arquivo —
// diferente dos relatórios por email (que precisam de horário fixo tipo "toda
// segunda 8h"), aqui "uma vez por dia, mais ou menos de manhã" é suficiente.
export function startFinanceAlertsLoop() {
  if (financeAlertsLoopStarted) return;
  financeAlertsLoopStarted = true;

  const timer = setInterval(() => {
    runFinanceAlertsJob().catch((error) => {
      console.error("Finance alerts job failed:", error);
    });
  }, FINANCE_ALERTS_INTERVAL_MS);

  timer.unref?.();
}
