import { useEffect, useState } from "react";
import { Layers } from "lucide-react";

import { Alert, Button, DetailField, Modal, ModalFooter, PanelCard, Select } from "../ui";

const authHeader = () => ({ Authorization: `Bearer ${localStorage.getItem("token")}`, "Content-Type": "application/json" });
const fmt = (v: number) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export interface TogetherConsignment {
  id: number; number: number; customer_name: string; seller_id: number | null;
  items: { quantity: number; unit_price: string | number; resolution: string }[];
}

const METHODS = [{ value: "money", label: "Dinheiro" }, { value: "pix", label: "PIX" }];
const pendingTotal = (c: TogetherConsignment) =>
  c.items.filter((i) => i.resolution === "pending").reduce((s, i) => s + i.quantity * Number(i.unit_price), 0);

/**
 * Fecha várias sacolas do MESMO cliente numa venda só. Todos os itens pendentes ficam; quem quiser devolver algum item
 * resolve a sacola individualmente antes. Pagamento simples (um valor, dinheiro ou PIX): parcelado e cartão seguem pelo
 * "Resolver Sacola" de cada sacola.
 */
export default function ConsignmentsTogetherModal({ open, onClose, consignments, sellers, onDone }: {
  open: boolean; onClose: () => void; consignments: TogetherConsignment[];
  sellers: { id: number; name: string }[]; onDone: (orderId: number) => void;
}) {
  const [method, setMethod] = useState("pix");
  const [sellerId, setSellerId] = useState<number | "">("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setMethod("pix"); setError(""); setSaving(false);
    setSellerId(consignments.find((c) => c.seller_id)?.seller_id ?? "");
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const total = consignments.reduce((s, c) => s + pendingTotal(c), 0);
  const customer = consignments[0]?.customer_name ?? "";

  const submit = async () => {
    setSaving(true); setError("");
    try {
      const res = await fetch("/api/consignments/resolve-together", {
        method: "POST", headers: authHeader(),
        body: JSON.stringify({ consignment_ids: consignments.map((c) => c.id), payment_method: `${method}:${total.toFixed(2)}`, seller_id: sellerId || undefined }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(data?.error || "Não foi possível juntar as sacolas."); return; }
      onDone(data.orderId);
    } catch { setError("Sem conexão com o servidor."); }
    finally { setSaving(false); }
  };

  return (
    <Modal
      open={open}
      onClose={() => { if (!saving) onClose(); }}
      size="md"
      title="Fechar em uma venda só"
      subtitle={`${consignments.length} sacolas de ${customer}`}
      footer={
        <ModalFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancelar</Button>
          <Button variant="success" iconLeft={<Layers size={14} />} onClick={submit} loading={saving} disabled={saving || total <= 0}>Criar a venda de {fmt(total)}</Button>
        </ModalFooter>
      }
    >
      <div className="space-y-3">
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-[13px]">
          {consignments.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-3 px-3 py-2">
              <span className="font-medium text-slate-700">Sacola #{String(c.number).padStart(4, "0")}</span>
              <span className="tabular-nums text-slate-600">{fmt(pendingTotal(c))}</span>
            </li>
          ))}
        </ul>
        <PanelCard title="Resumo">
          <dl className="grid grid-cols-2 gap-x-6">
            <DetailField label="Cliente" value={customer} />
            <DetailField label="Total da venda" value={fmt(total)} />
          </dl>
        </PanelCard>
        <div className="grid gap-3 sm:grid-cols-2">
          <Select label="Forma de pagamento" value={method} onChange={(e) => setMethod(e.target.value)}>
            {METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </Select>
          <Select label="Vendedor" value={sellerId} onChange={(e) => setSellerId(e.target.value === "" ? "" : Number(e.target.value))}>
            <option value="">Sem vendedor</option>
            {sellers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </div>
        <Alert variant="info">
          Todos os itens pendentes ficam com o cliente e viram uma venda única (o mesmo produto com o mesmo preço soma numa linha). A venda registra o recebimento no valor total.
          Para devolver algum item, resolva essa sacola individualmente antes.
        </Alert>
        <Alert variant="warning">
          Se você já emitiu a nota fiscal avulsa desses itens, não emita a nota desta venda de novo, senão o mesmo valor sai em duas notas.
        </Alert>
        {error && <Alert variant="error">{error}</Alert>}
      </div>
    </Modal>
  );
}
