import { useEffect, useState } from "react";

export type OwnScope = { kind: "technician" | "seller"; id: number; name: string } | null;

// Escopo "ver só o meu": técnico/vendedor vinculado a este login com a opção ligada no cadastro.
// `undefined` enquanto carrega; `null` = sem restrição (admin ou não vinculado).
let cached: OwnScope | undefined;
let cachedToken: string | null = null;

export function useOwnScope(): OwnScope | undefined {
  const token = localStorage.getItem("token");
  const [scope, setScope] = useState<OwnScope | undefined>(cachedToken === token ? cached : undefined);
  useEffect(() => {
    if (cachedToken === token && cached !== undefined) { setScope(cached); return; }
    let live = true;
    fetch("/api/me/scope", { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { cached = d ?? null; cachedToken = token; if (live) setScope(cached); })
      .catch(() => { if (live) setScope(null); });
    return () => { live = false; };
  }, [token]);
  return scope;
}
