import type { Request, Response } from "express";

import { PetAgendaError } from "./slots";

type AnyRec = Record<string, unknown>;

const num = (v: unknown) => (v === null || v === undefined ? v : Number(v));

export function serializeService<T extends AnyRec>(s: T): T {
  return { ...s, price: num(s.price) } as T;
}

export function serializeAppointment<T extends AnyRec>(a: T): T {
  const out: AnyRec = { ...a, price: num(a.price) };
  if (a.service && typeof a.service === "object") out.service = serializeService(a.service as AnyRec);
  return out as T;
}

/** Envolve um handler async: PetAgendaError vira resposta com o status/mensagem; o resto vira 500 genérico. */
export function handle(fn: (req: Request, res: Response) => Promise<unknown>) {
  return async (req: Request, res: Response) => {
    try {
      await fn(req, res);
    } catch (e) {
      if (e instanceof PetAgendaError) {
        res.status(e.status).json({ error: e.message });
        return;
      }
      console.error("[pet-agenda]", e);
      if (!res.headersSent) res.status(500).json({ error: "Erro interno. Tente novamente em instantes." });
    }
  };
}
