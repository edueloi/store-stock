import { useEffect, useRef, useState } from "react";
import { MessageCircle, Printer, Send } from "lucide-react";
import { Alert, Button, Input } from "../ui";
import { printThermalText } from "../../lib/thermalReceipt";
import { fetchRemotePrintTerminals, requestRemotePrint, type RemotePrintTerminal } from "../../lib/remotePrint";

interface Props {
  /** Texto do cupom (42 colunas) que vai para a térmica. */
  text: string;
  /** Título da impressão. "Comprovante…" sai nas vias configuradas para o cupom de venda. */
  title: string;
  whatsapp: {
    orderId: number;
    kind: "return" | "cancellation";
    returnId?: number | null;
    /** Telefone do cliente, quando conhecido (preenche o campo). */
    phone?: string | null;
  };
}

type Notice = { variant: "success" | "error"; text: string } | null;

const token = () => localStorage.getItem("token") || "";

/**
 * Ações do comprovante de troca/devolução/cancelamento: imprimir neste aparelho,
 * imprimir na térmica de outro terminal ou enviar para o WhatsApp do cliente.
 */
export default function OrderReceiptActions({ text, title, whatsapp }: Props) {
  const [terminals, setTerminals] = useState<RemotePrintTerminal[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [waOpen, setWaOpen] = useState(false);
  const [number, setNumber] = useState(whatsapp.phone ?? "");
  const lastPrint = useRef<{ key: string; at: number } | null>(null);

  useEffect(() => {
    fetchRemotePrintTerminals(token())
      .then((list) => setTerminals(list.filter((t) => t.printers.some((p) => p.role === "receipt"))))
      .catch(() => {});
  }, []);

  async function print(terminal: RemotePrintTerminal | null) {
    // trava de duplo clique: o mesmo comprovante para o mesmo destino não sai duas vezes em 4 s
    const key = `${terminal?.id ?? "local"}|${text.length}`;
    if (lastPrint.current && lastPrint.current.key === key && Date.now() - lastPrint.current.at < 4000) return;
    lastPrint.current = { key, at: Date.now() };
    setNotice(null);
    setBusy(terminal ? `t${terminal.id}` : "local");
    try {
      if (!terminal) {
        const r = await printThermalText(text, title);
        if (!r.ok) setNotice({ variant: "error", text: r.error || "Não foi possível imprimir. Verifique a impressora em Configurações." });
        return;
      }
      const r = await requestRemotePrint(token(), terminal.id, "receipt", text);
      setNotice(r.ok
        ? { variant: "success", text: `Enviado para a impressora de ${terminal.name}.` }
        : { variant: "error", text: r.error || "Falha ao pedir impressão remota." });
    } catch {
      setNotice({ variant: "error", text: "Falha ao imprimir. Verifique a conexão." });
    } finally {
      setBusy(null);
    }
  }

  async function sendWhatsapp() {
    setNotice(null);
    setBusy("wa");
    try {
      const res = await fetch(`/api/orders/${whatsapp.orderId}/receipt-whatsapp`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
        body: JSON.stringify({ kind: whatsapp.kind, return_id: whatsapp.returnId ?? undefined, number: number.trim() || undefined }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({ variant: "error", text: data?.error || "Não foi possível enviar pelo WhatsApp." });
        return;
      }
      setNotice({ variant: "success", text: "Comprovante enviado pelo WhatsApp." });
      setWaOpen(false);
    } catch {
      setNotice({ variant: "error", text: "Falha ao enviar. Verifique a conexão." });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/60 p-3">
      <p className="text-xs font-semibold text-slate-700">Comprovante para o cliente</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" iconLeft={<Printer size={14} />} loading={busy === "local"} disabled={busy !== null} onClick={() => print(null)}>
          Imprimir
        </Button>
        {terminals.map((t) => (
          <Button key={t.id} size="sm" variant="outline" iconLeft={<Printer size={14} />} loading={busy === `t${t.id}`} disabled={busy !== null} onClick={() => print(t)}>
            Imprimir em {t.name}
          </Button>
        ))}
        <Button size="sm" variant="outline" iconLeft={<MessageCircle size={14} />} disabled={busy !== null} onClick={() => setWaOpen((v) => !v)}>
          Enviar por WhatsApp
        </Button>
      </div>
      {waOpen && (
        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <Input label="WhatsApp do cliente" inputMode="tel" value={number} onChange={(e) => setNumber(e.target.value)} placeholder="(11) 91234-5678" />
          </div>
          <Button size="sm" iconLeft={<Send size={14} />} loading={busy === "wa"} disabled={busy !== null || !number.trim()} onClick={sendWhatsapp}>
            Enviar
          </Button>
        </div>
      )}
      {notice && <Alert variant={notice.variant}>{notice.text}</Alert>}
    </div>
  );
}
