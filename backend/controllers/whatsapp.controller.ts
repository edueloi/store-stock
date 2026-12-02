import type { Request, Response } from "express";

import type { AuthenticatedRequest } from "../types/auth";
import { getWhatsappHistoryDetail, listWhatsappHistory } from "../services/whatsapp-history.service";
import {
  assignWhatsappConversation,
  closeWhatsappConversation,
  createWhatsappAgent,
  createWhatsappSector,
  deleteWhatsappAgent,
  deleteWhatsappSector,
  getWhatsappConnectionStatus,
  getWhatsappConversationMessages,
  getWhatsappOverview,
  logoutBaileysSession,
  pingWhatsappEvolution,
  processWhatsappWebhook,
  sendWhatsappDocument,
  sendWhatsappManualMessage,
  startWhatsappConversation,
  sendWhatsappTestMenu,
  sendFinanceAlertsNow,
  sendDailySalesReport,
  testWhatsappAi,
  transferWhatsappConversation,
  updateWhatsappAgent,
  updateWhatsappSector,
  updateWhatsappWorkspace,
} from "../services/whatsapp.service";

function getTenantId(req: Request) {
  return (req as AuthenticatedRequest).user?.tenantId;
}

export async function getWhatsappHistoryHandler(req: Request, res: Response) {
  const tenantId = getTenantId(req);
  if (!tenantId) { res.sendStatus(403); return; }
  try { res.json(await listWhatsappHistory(tenantId, req.query)); }
  catch (error) { res.status(400).json({ error: getErrorMessage(error) }); }
}

export async function getWhatsappHistoryDetailHandler(req: Request, res: Response) {
  const tenantId = getTenantId(req);
  if (!tenantId) { res.sendStatus(403); return; }
  try { res.json(await getWhatsappHistoryDetail(tenantId, Number(req.params.id), req.query.after)); }
  catch (error) { res.status(404).json({ error: getErrorMessage(error) }); }
}

function getErrorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  return "Erro interno no módulo de WhatsApp.";
}

export async function getWhatsappModuleOverview(req: Request, res: Response) {
  const tenantId = getTenantId(req);

  if (!tenantId) {
    res.sendStatus(403);
    return;
  }

  try {
    const overview = await getWhatsappOverview(tenantId);
    res.json(overview);
  } catch (error) {
    res.status(500).json({ error: getErrorMessage(error) });
  }
}

export async function saveWhatsappWorkspace(req: Request, res: Response) {
  const tenantId = getTenantId(req);

  if (!tenantId) {
    res.sendStatus(403);
    return;
  }

  try {
    const workspace = await updateWhatsappWorkspace(tenantId, req.body ?? {});
    // Não devolve as configurações completas: elas podem conter a chave privada
    // da IA configurada pela loja.
    res.json({ ok: true, webhook_secret: workspace.webhook_secret });
  } catch (error) {
    res.status(400).json({ error: getErrorMessage(error) });
  }
}

export async function pingWhatsappProvider(req: Request, res: Response) {
  const tenantId = getTenantId(req);

  if (!tenantId) {
    res.sendStatus(403);
    return;
  }

  try {
    const data = await pingWhatsappEvolution(tenantId);
    res.json({ ok: true, data });
  } catch (error) {
    res.status(400).json({ ok: false, error: getErrorMessage(error) });
  }
}

export async function testWhatsappAiHandler(req: Request, res: Response) {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    res.sendStatus(403);
    return;
  }

  try {
    res.json(await testWhatsappAi(tenantId, typeof req.body?.message === "string" ? req.body.message : undefined));
  } catch (error) {
    res.status(400).json({ error: getErrorMessage(error) });
  }
}

export async function connectWhatsappHandler(req: Request, res: Response) {
  const tenantId = getTenantId(req);

  if (!tenantId) {
    res.sendStatus(403);
    return;
  }

  try {
    const status = await getWhatsappConnectionStatus(tenantId);
    res.json(status);
  } catch (error) {
    res.status(400).json({ error: getErrorMessage(error) });
  }
}

export async function getWhatsappConnectionStatusHandler(req: Request, res: Response) {
  const tenantId = getTenantId(req);

  if (!tenantId) {
    res.sendStatus(403);
    return;
  }

  try {
    const status = await getWhatsappConnectionStatus(tenantId);
    res.json(status);
  } catch (error) {
    res.status(400).json({ error: getErrorMessage(error) });
  }
}

// Desconecta o WhatsApp da loja: encerra a sessão no aparelho e apaga as credenciais locais.
// A próxima consulta de status (/connection-status) abre uma sessão nova e devolve um QR Code
// para reconectar. Enquanto isso o bot e os envios por WhatsApp (notas, extratos) ficam parados.
export async function disconnectWhatsappHandler(req: Request, res: Response) {
  const tenantId = getTenantId(req);

  if (!tenantId) {
    res.sendStatus(403);
    return;
  }

  try {
    await logoutBaileysSession(tenantId);
    res.json({ ok: true });
  } catch (error) {
    res.status(400).json({ error: getErrorMessage(error) });
  }
}

export async function sendWhatsappMenuTest(req: Request, res: Response) {
  const tenantId = getTenantId(req);
  const phone = String(req.body?.phone ?? "");

  if (!tenantId) {
    res.sendStatus(403);
    return;
  }

  try {
    await sendWhatsappTestMenu(tenantId, phone);
    res.json({ ok: true });
  } catch (error) {
    res.status(400).json({ error: getErrorMessage(error) });
  }
}

// Envia um PDF (ex.: comprovante de venda do PDV) pelo bot próprio do WhatsApp.
export async function sendWhatsappDocumentHandler(req: Request, res: Response) {
  const tenantId = getTenantId(req);
  const { number, base64, fileName, caption } = req.body as {
    number?: string;
    base64?: string;
    fileName?: string;
    caption?: string;
  };

  if (!tenantId) {
    res.sendStatus(403);
    return;
  }
  if (!number || !base64 || !fileName) {
    res.status(422).json({ error: "Informe número, arquivo (base64) e nome do arquivo." });
    return;
  }

  try {
    await sendWhatsappDocument(tenantId, number, base64, fileName, caption);
    res.json({ ok: true });
  } catch (error) {
    res.status(400).json({ error: getErrorMessage(error) });
  }
}

export async function sendFinanceAlertsHandler(req: Request, res: Response) {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    res.sendStatus(403);
    return;
  }
  try {
    const result = await sendFinanceAlertsNow(tenantId);
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: getErrorMessage(error) });
  }
}

export async function sendDailyReportHandler(req: Request, res: Response) {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    res.sendStatus(403);
    return;
  }
  try {
    const result = await sendDailySalesReport(tenantId, new Date(), { force: true });
    res.json(result.sent ? result : { sent: false, reason: "Informe o número ou grupo e salve antes de enviar." });
  } catch (error) {
    res.status(400).json({ error: getErrorMessage(error) });
  }
}

export async function createWhatsappAgentHandler(req: Request, res: Response) {
  const tenantId = getTenantId(req);

  if (!tenantId) {
    res.sendStatus(403);
    return;
  }

  try {
    const agent = await createWhatsappAgent(tenantId, req.body ?? {});
    res.status(201).json(agent);
  } catch (error) {
    res.status(400).json({ error: getErrorMessage(error) });
  }
}

export async function updateWhatsappAgentHandler(req: Request, res: Response) {
  const tenantId = getTenantId(req);
  const agentId = Number(req.params.id);

  if (!tenantId) {
    res.sendStatus(403);
    return;
  }

  try {
    const agent = await updateWhatsappAgent(tenantId, agentId, req.body ?? {});
    res.json(agent);
  } catch (error) {
    res.status(400).json({ error: getErrorMessage(error) });
  }
}

export async function deleteWhatsappAgentHandler(req: Request, res: Response) {
  const tenantId = getTenantId(req);
  const agentId = Number(req.params.id);

  if (!tenantId) {
    res.sendStatus(403);
    return;
  }

  try {
    await deleteWhatsappAgent(tenantId, agentId);
    res.json({ ok: true });
  } catch (error) {
    res.status(400).json({ error: getErrorMessage(error) });
  }
}

export async function createWhatsappSectorHandler(req: Request, res: Response) {
  const tenantId = getTenantId(req);
  if (!tenantId) { res.sendStatus(403); return; }
  try {
    res.status(201).json(await createWhatsappSector(tenantId, req.body ?? {}));
  } catch (error) {
    res.status(400).json({ error: getErrorMessage(error) });
  }
}

export async function updateWhatsappSectorHandler(req: Request, res: Response) {
  const tenantId = getTenantId(req);
  if (!tenantId) { res.sendStatus(403); return; }
  try {
    res.json(await updateWhatsappSector(tenantId, Number(req.params.id), req.body ?? {}));
  } catch (error) {
    res.status(400).json({ error: getErrorMessage(error) });
  }
}

export async function deleteWhatsappSectorHandler(req: Request, res: Response) {
  const tenantId = getTenantId(req);
  if (!tenantId) { res.sendStatus(403); return; }
  try {
    await deleteWhatsappSector(tenantId, Number(req.params.id));
    res.json({ ok: true });
  } catch (error) {
    res.status(400).json({ error: getErrorMessage(error) });
  }
}

export async function getWhatsappConversationMessagesHandler(req: Request, res: Response) {
  const tenantId = getTenantId(req);
  const conversationId = Number(req.params.id);

  if (!tenantId) {
    res.sendStatus(403);
    return;
  }

  try {
    const payload = await getWhatsappConversationMessages(tenantId, conversationId);
    res.json(payload);
  } catch (error) {
    res.status(404).json({ error: getErrorMessage(error) });
  }
}

export async function startWhatsappConversationHandler(req: Request, res: Response) {
  const tenantId = getTenantId(req);
  if (!tenantId) { res.sendStatus(403); return; }
  try {
    res.status(201).json(await startWhatsappConversation(tenantId, req.body ?? {}));
  } catch (error) {
    res.status(400).json({ error: getErrorMessage(error) });
  }
}

export async function assignWhatsappConversationHandler(req: Request, res: Response) {
  const tenantId = getTenantId(req);
  const conversationId = Number(req.params.id);
  const agentId = Number(req.body?.agent_id);

  if (!tenantId) {
    res.sendStatus(403);
    return;
  }

  try {
    const payload = await assignWhatsappConversation(tenantId, conversationId, agentId);
    res.json(payload);
  } catch (error) {
    res.status(400).json({ error: getErrorMessage(error) });
  }
}

export async function transferWhatsappConversationHandler(req: Request, res: Response) {
  const tenantId = getTenantId(req);
  const conversationId = Number(req.params.id);
  if (!tenantId) { res.sendStatus(403); return; }
  try {
    res.json(await transferWhatsappConversation(tenantId, conversationId, req.body ?? {}));
  } catch (error) {
    res.status(400).json({ error: getErrorMessage(error) });
  }
}

export async function closeWhatsappConversationHandler(req: Request, res: Response) {
  const tenantId = getTenantId(req);
  const conversationId = Number(req.params.id);
  const reason = String(req.body?.reason ?? "manual");

  if (!tenantId) {
    res.sendStatus(403);
    return;
  }

  try {
    await closeWhatsappConversation(tenantId, conversationId, reason);
    res.json({ ok: true });
  } catch (error) {
    res.status(400).json({ error: getErrorMessage(error) });
  }
}

export async function sendWhatsappConversationMessageHandler(req: Request, res: Response) {
  const tenantId = getTenantId(req);
  const conversationId = Number(req.params.id);
  const text = String(req.body?.text ?? "");
  const author = req.body?.author ? String(req.body.author) : undefined;

  if (!tenantId) {
    res.sendStatus(403);
    return;
  }

  try {
    const payload = await sendWhatsappManualMessage(tenantId, conversationId, text, author);
    res.json(payload);
  } catch (error) {
    res.status(400).json({ error: getErrorMessage(error) });
  }
}

export async function whatsappWebhookHandler(req: Request, res: Response) {
  const tenantSlug = String(req.params.tenantSlug ?? "");

  // Responde na hora e processa em segundo plano: a IA pode levar vários segundos e o serviço do
  // WhatsApp desiste do webhook em 10s (o que gerava erro de timeout mesmo com a resposta saindo).
  void processWhatsappWebhook(
    tenantSlug,
    (req.body ?? {}) as Record<string, unknown>,
    req.headers,
  ).catch((error) => console.error("whatsappWebhookHandler error:", error));
  res.json({ ok: true, accepted: true });
}
