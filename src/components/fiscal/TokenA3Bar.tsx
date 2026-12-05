import { useCallback, useEffect, useState } from "react";
import { KeyRound, Loader2 } from "lucide-react";

import { Button } from "../ui";
import { useToast } from "../ui/Toast";

const authHeader = () => ({ Authorization: `Bearer ${localStorage.getItem("token")}` });

/** Faixa do certificado A3 (token): mostra se o computador do token está ligado e deixa conectar o token (PIN) antes da venda. */
export default function TokenA3Bar() {
  const toast = useToast();
  const [st, setSt] = useState<{ a3: boolean; online?: boolean; terminalName?: string | null } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    fetch("/api/nfce/token/status", { headers: authHeader() })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setSt(d))
      .catch(() => {});
  }, []);
  useEffect(() => { load(); const t = setInterval(load, 30_000); return () => clearInterval(t); }, [load]);

  if (!st?.a3) return null;

  const connect = async () => {
    setBusy(true);
    try {
      const r = await fetch("/api/nfce/token/warmup", { method: "POST", headers: authHeader() });
      const d = await r.json().catch(() => ({}));
      if (d?.ok) toast.success(d.retried ? `Token conectado! Reenviando ${d.retried} nota(s) que tinham falhado.` : "Token conectado! O PIN vale o dia todo.");
      else toast.error(d?.error || "Não foi possível conectar o token.");
    } catch { toast.error("Erro de conexão ao conectar o token."); }
    finally { setBusy(false); load(); }
  };

  return (
    <div className={`flex flex-wrap items-center gap-3 rounded-xl border px-4 py-3 text-xs ${st.online ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-800"}`}>
      <KeyRound size={16} className="shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">Certificado digital A3 (token){st.terminalName ? ` · ${st.terminalName}` : ""}</p>
        <p className="opacity-90">
          {st.online
            ? "Computador do token conectado. Se o PIN ainda não foi digitado hoje, clique em \"Conectar token\" e digite o PIN na janela do Windows."
            : "Computador do token desligado ou com o app fechado. Ligue-o, conecte o token e abra o app Store BoxSys."}
        </p>
      </div>
      <Button variant={st.online ? "outline" : "primary"} size="sm" onClick={connect} disabled={busy || !st.online} iconLeft={busy ? <Loader2 size={13} className="animate-spin" /> : <KeyRound size={13} />}>
        Conectar token
      </Button>
    </div>
  );
}
