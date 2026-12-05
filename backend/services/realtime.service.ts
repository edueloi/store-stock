import type { Server as HttpServer } from "http";

import jwt from "jsonwebtoken";
import { Server as SocketIOServer } from "socket.io";

import { env } from "../config/env";
import { prisma } from "../config/prisma";
import type { AuthTokenPayload } from "../types/auth";
import { verifyTerminalCredentials } from "../utils/terminal-auth";
import { resolveAgentResponse } from "./fiscal-agent.service";

// Eventos em tempo real que o front escuta para atualizar telas sozinho, sem
// precisar de F5 — cada tenant só recebe os próprios eventos (sala `tenant:<id>`).
export type RealtimeEvent =
  | "stock:changed"          // estoque de produto mudou (venda, cancelamento, ajuste, OS)
  | "product:changed"        // produto/catálogo criado, editado ou removido
  | "category:changed"       // categoria criada, editada ou removida
  | "quote:requested"        // cliente solicitou orçamento pela vitrine
  | "order:created"          // novo pedido/venda registrado
  | "order:updated"          // pedido teve status/dados alterados
  | "order:cancelled"        // pedido cancelado
  | "order:deleted"          // pedido excluído
  | "order:returned"         // devolução/troca registrada num pedido
  | "finance:changed"        // lançamento financeiro (contas a pagar/receber, caixa) criado/editado/removido
  | "cash-session:changed"   // sessão de caixa aberta ou fechada
  | "customer-credit:changed" // saldo de crédito de troca de um cliente mudou
  | "service-order:changed"  // ordem de serviço criada ou com status alterado
  | "service-category:changed" // categoria de serviço criada, editada ou removida
  | "consignment:changed"    // consignação criada, editada ou liquidada
  | "nfce:changed"           // NFC-e emitida, autorizada, rejeitada ou cancelada
  | "nfe:changed"            // NF-e (modelo 55) emitida, autorizada, rejeitada ou cancelada
  | "nfse:changed"           // NFS-e emitida, autorizada, rejeitada ou cancelada
  | "fiscal:requested"      // pedido ao app desktop do certificado A3 (assinar / falar com a SEFAZ)
  | "print:requested";       // pedido de impressão remota pra um terminal desktop específico

let io: SocketIOServer | null = null;

function terminalRoom(terminalUid: string) {
  return `desktop-terminal:${terminalUid}`;
}

export function initRealtime(httpServer: HttpServer) {
  io = new SocketIOServer(httpServer, {
    cors: { origin: true, credentials: true },
  });

  io.use((socket, next) => {
    // App desktop em segundo plano: autentica pela credencial do próprio terminal,
    // sem precisar de usuário logado.
    if (socket.handshake.auth?.terminal_token) {
      verifyTerminalCredentials(socket.handshake.auth.terminal_uid, socket.handshake.auth.terminal_token)
        .then((terminal) => {
          if (!terminal) { next(new Error("unauthorized")); return; }
          (socket.data as { terminal?: { id: number; uid: string } }).terminal = { id: terminal.id, uid: terminal.terminal_uid };
          next();
        })
        .catch(() => next(new Error("unauthorized")));
      return;
    }
    const token = socket.handshake.auth?.token;
    if (!token || typeof token !== "string") {
      next(new Error("unauthorized"));
      return;
    }
    try {
      const payload = jwt.verify(token, env.jwtSecret) as AuthTokenPayload;
      (socket.data as { user?: AuthTokenPayload }).user = payload;
      next();
    } catch {
      next(new Error("unauthorized"));
    }
  });

  io.on("connection", (socket) => {
    const nativeTerminal = (socket.data as { terminal?: { id: number; uid: string } }).terminal;
    if (nativeTerminal) {
      socket.join(terminalRoom(nativeTerminal.uid));
      const touch = () => {
        prisma.desktopTerminal
          .update({ where: { id: nativeTerminal.id }, data: { last_seen_at: new Date() } })
          .catch(() => {});
      };
      touch();
      socket.on("terminal:heartbeat", touch);
      socket.on("fiscal:response", (msg) => resolveAgentResponse(nativeTerminal.uid, msg)); // resposta do certificado A3
      // Se este PC guarda o token A3 da loja, já conecta o token (PIN) ao abrir o app e reenvia as notas que falharam por isso
      setTimeout(() => { import("./token-warmup.service").then((m) => m.warmupForTerminal(nativeTerminal.uid)).catch(() => {}); }, 6000);
      return;
    }

    const user = (socket.data as { user?: AuthTokenPayload }).user;
    if (user?.tenantId) {
      socket.join(`tenant:${user.tenantId}`);
    }

    // Um cliente web comum só entra na sala do tenant. O Electron pareado também
    // se identifica com seu UID local para receber apenas suas próprias impressões.
    // A posse é conferida no banco antes de entrar na sala.
    const identifyTerminal = async (terminalUid: unknown) => {
      if (!user?.tenantId || typeof terminalUid !== "string" || !terminalUid) return;
      try {
        const terminal = await prisma.desktopTerminal.findFirst({
          where: { terminal_uid: terminalUid, tenant_id: user.tenantId },
          select: { id: true },
        });
        if (!terminal) return;
        socket.join(terminalRoom(terminalUid));
        await prisma.desktopTerminal.update({
          where: { id: terminal.id },
          data: { last_seen_at: new Date() },
        });
      } catch {
        // A conexão em tempo real continua útil para os demais eventos mesmo se
        // não for possível atualizar o status do terminal neste momento.
      }
    };

    void identifyTerminal(socket.handshake.auth?.terminal_uid);
    socket.on("terminal:identify", (terminalUid) => { void identifyTerminal(terminalUid); });
  });

  return io;
}

// Dispara um evento só para os clientes conectados de um tenant específico.
// Chame depois que a alteração já foi persistida com sucesso no banco.
export function emitToTenant(tenantId: number | null | undefined, event: RealtimeEvent, payload: unknown = {}) {
  if (!io || !tenantId) return;
  io.to(`tenant:${tenantId}`).emit(event, payload);
}

// Retorna false quando o terminal pareado não está conectado. Assim a API não
// confirma uma impressão que seria inevitavelmente perdida.
/** true se o app desktop deste terminal está conectado agora. */
export function isTerminalOnline(terminalUid: string) {
  return !!io?.sockets.adapter.rooms.get(terminalRoom(terminalUid))?.size;
}

export function emitToTerminal(terminalUid: string, event: RealtimeEvent, payload: unknown = {}) {
  const ids = io?.sockets.adapter.rooms.get(terminalRoom(terminalUid));
  if (!io || !ids?.size) return false;
  // Entrega para UM só socket da sala: se o mesmo terminal tiver mais de uma conexão (processo do Electron +
  // tela web, app aberto duas vezes, reconexão antiga), todas receberiam o evento e a impressão sairia duplicada.
  // Prefere a conexão nativa do Electron; entre iguais, a mais recente.
  const sockets = Array.from(ids).map((id) => io!.sockets.sockets.get(id)).filter((s): s is NonNullable<typeof s> => !!s);
  if (!sockets.length) return false;
  const native = sockets.filter((s) => (s.data as { terminal?: unknown }).terminal);
  const pool = native.length ? native : sockets;
  pool.sort((a, b) => b.handshake.issued - a.handshake.issued);
  pool[0].emit(event, payload);
  return true;
}
