import { useEffect, useState } from "react";
import { Loader2, Save } from "lucide-react";
import { Alert, Button, Input, Modal, ModalFooter } from "../ui";
import { Checkbox } from "../ui/Checkbox";
import { cpfCnpjError, formatCpfCnpj, onlyDigits } from "../../../shared/cpfCnpj";

/**
 * A nota foi barrada/recusada por causa do CPF/CNPJ do cliente? Cobre o bloqueio nosso ("destinatario-invalido"),
 * a recusa da SEFAZ depois das tentativas ("destinatario") e rejeições antigas, em que o código era o cStat e só o texto citava o destinatário.
 * (Não casa "CNPJ" solto: "certificado não configurado para este CNPJ" não é problema do documento do cliente.)
 */
export function isNfceDocumentProblem(inv: { rejection_code?: string | null; rejection_reason?: string | null } | null | undefined): boolean {
  if (!inv) return false;
  if (inv.rejection_code === "destinatario-invalido" || inv.rejection_code === "destinatario") return true;
  return /destinat[aá]rio|CPF\/CNPJ (informado|do cliente)/i.test(inv.rejection_reason ?? "");
}

const maskDoc = (v: string) => {
  const d = onlyDigits(v);
  if (d.length <= 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{0,2})/, "$1.$2.$3-$4").replace(/-$/, "").replace(/\.{1,}$/, "");
  return d.slice(0, 14).replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{0,2})/, "$1.$2.$3/$4-$5").replace(/-$/, "").replace(/\/$/, "");
};

interface DocInfo {
  document: string;
  source: "venda" | "cadastro" | null;
  valid: boolean;
  customer: { id: number; name: string; document: string } | null;
}

interface Props {
  open: boolean;
  orderId: number | null;
  /** Motivo da recusa, mostrado no topo para o operador ver o que aconteceu. */
  reason?: string | null;
  token?: string | null;
  onClose: () => void;
  /** Chamado depois de salvar: a tela reemite a nota pelo "reemitir" que ela já tem. */
  onSaved: (document: string) => void | Promise<void>;
  zIndex?: number;
}

/** "Corrigir CPF/CNPJ": troca o documento errado da nota (venda e, se quiser, cadastro do cliente) e reemite. */
export default function NfceDocumentModal({ open, orderId, reason, token, onClose, onSaved, zIndex }: Props) {
  const [loading, setLoading] = useState(false);
  const [info, setInfo] = useState<DocInfo | null>(null);
  const [value, setValue] = useState("");
  const [blurred, setBlurred] = useState(false);
  const [updateCustomer, setUpdateCustomer] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const auth = () => ({ Authorization: `Bearer ${token ?? localStorage.getItem("token")}` });

  useEffect(() => {
    if (!open || !orderId) return;
    let alive = true;
    setLoading(true); setInfo(null); setValue(""); setBlurred(false); setError(""); setSaving(false);
    fetch(`/api/nfce/${orderId}/document`, { headers: auth() })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d?.error || "Não foi possível carregar o CPF/CNPJ da nota.");
        return d as DocInfo;
      })
      .then((d) => {
        if (!alive) return;
        setInfo(d);
        setValue(maskDoc(d.document));
        // se o número errado vem do cadastro do cliente, o natural é corrigir lá também
        setUpdateCustomer(!!d.customer && onlyDigits(d.customer.document) === onlyDigits(d.document));
      })
      .catch((e) => { if (alive) setError(e instanceof Error ? e.message : "Erro ao carregar."); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, orderId]);

  const digits = onlyDigits(value);
  const docError = cpfCnpjError(digits);
  // só reclama depois de sair do campo (ou com 14 dígitos): um CNPJ em digitação passa por 11 dígitos
  const showError = !!docError && digits.length > 0 && (blurred || digits.length === 14);
  const unchanged = !!info && digits === info.document && info.valid;

  const save = async () => {
    if (!orderId || docError) return;
    setSaving(true); setError("");
    try {
      const res = await fetch(`/api/nfce/${orderId}/document`, {
        method: "PUT",
        headers: { ...auth(), "Content-Type": "application/json" },
        body: JSON.stringify({ document: digits, updateCustomer: updateCustomer && !!info?.customer }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(data?.error || "Não foi possível salvar o CPF/CNPJ."); return; }
      onClose();
      await onSaved(digits);
    } catch {
      setError("Erro de conexão ao salvar o CPF/CNPJ.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => { if (!saving) onClose(); }}
      size="sm"
      zIndex={zIndex}
      title="Corrigir CPF/CNPJ"
      subtitle={orderId ? `Pedido #${String(orderId).padStart(6, "0")}` : undefined}
      footer={
        <ModalFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancelar</Button>
          <Button onClick={() => void save()} loading={saving} disabled={loading || saving || !!docError} iconLeft={<Save size={14} />}>
            Salvar e reemitir nota
          </Button>
        </ModalFooter>
      }
    >
      <div className="space-y-3">
        {reason && <Alert variant="error">{reason}</Alert>}
        {loading ? (
          <p role="status" className="flex items-center gap-2 py-4 text-xs text-slate-500"><Loader2 size={14} className="animate-spin" />Carregando…</p>
        ) : (
          <>
            {info?.document && (
              <p className="text-xs text-slate-500">
                Número usado na nota: <span className="font-mono font-semibold text-slate-700">{formatCpfCnpj(info.document)}</span>
                {!info.valid && <span className="font-semibold text-red-600"> (inválido)</span>}
                {info.source === "cadastro" && " · vem do cadastro do cliente"}
              </p>
            )}
            <Input
              label="CPF ou CNPJ correto"
              value={value}
              autoFocus
              inputMode="numeric"
              autoComplete="off"
              placeholder="000.000.000-00 ou 00.000.000/0000-00"
              onChange={(e) => setValue(maskDoc(e.target.value))}
              onBlur={() => setBlurred(true)}
              onKeyDown={(e) => { if (e.key === "Enter" && !docError && !saving && !loading) void save(); }}
              error={showError ? docError ?? undefined : undefined}
              hint={!docError ? (digits.length === 11 ? (unchanged ? "CPF válido (é o mesmo da nota)" : "CPF válido") : "CNPJ válido") : undefined}
            />
            {info?.customer && (
              <Checkbox
                checked={updateCustomer}
                onChange={setUpdateCustomer}
                label={`Corrigir também no cadastro de ${info.customer.name}`}
                description={info.customer.document ? `Hoje no cadastro: ${formatCpfCnpj(info.customer.document)}` : "O cadastro está sem CPF/CNPJ."}
              />
            )}
          </>
        )}
        {error && <Alert variant="error">{error}</Alert>}
      </div>
    </Modal>
  );
}
