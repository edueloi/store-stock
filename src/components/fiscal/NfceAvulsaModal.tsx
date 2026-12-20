import { useEffect, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";

import { Alert, Button, Input, ModalFooter, Select } from "../ui";
import Combobox from "../ui/Combobox";
import Modal from "../ui/Modal";
import ConsignmentImport, { type ImportedLine } from "./ConsignmentImport";
import CrediarioImport, { type ImportedCustomer } from "./CrediarioImport";
import { cpfCnpjError, formatCpfCnpj, onlyDigits } from "../../../shared/cpfCnpj";

const authHeader = () => ({ Authorization: `Bearer ${localStorage.getItem("token")}` });
const fmtMoney = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const toNum = (v: string) => Number(String(v).replace(/\./g, "").replace(",", ".")) || 0;

interface ProductOpt { id: number; name: string; sku?: string | null; price: string | number; ncm?: string | null; is_active?: boolean }
interface Row { key: number; productId: string; name: string; ncm: string; quantity: string; unitPrice: string }

let rowKey = 0;
const newRow = (): Row => ({ key: ++rowKey, productId: "", name: "", ncm: "", quantity: "1", unitPrice: "" });

/**
 * NFC-e avulsa: só emite a nota. Monta os itens direto na tela de Notas Fiscais (do catálogo ou item avulso com NCM),
 * sem vender, sem faturar, sem registrar recebimento, sem baixar estoque e sem mexer no caixa.
 * O servidor cria um pedido interno apenas como vínculo da nota e já inicia a emissão.
 */
export default function NfceAvulsaModal({ open, onClose, onEmitted }: { open: boolean; onClose: () => void; onEmitted: () => void }) {
  const [rows, setRows] = useState<Row[]>([newRow()]);
  const [products, setProducts] = useState<ProductOpt[]>([]);
  const [document, setDocument] = useState("");
  const [customer, setCustomer] = useState<ImportedCustomer | null>(null);
  const [payment, setPayment] = useState("money");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setRows([newRow()]); setDocument(""); setCustomer(null); setPayment("money"); setError(""); setSaving(false);
    let alive = true;
    fetch("/api/products", { headers: authHeader() })
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => { if (alive && Array.isArray(d)) setProducts(d); })
      .catch(() => {});
    return () => { alive = false; };
  }, [open]);

  const options = useMemo(
    () => products.filter((p) => p.is_active !== false).map((p) => ({ value: String(p.id), label: p.name, description: [p.sku, fmtMoney(Number(p.price))].filter(Boolean).join(" · ") })),
    [products],
  );

  const importLines = (lines: ImportedLine[], c?: ImportedCustomer) => {
    // o cliente do crediário vira o destinatário da nota: sem isso ela sairia como "consumidor não identificado"
    if (c) { setCustomer(c); if (c.document) setDocument(formatCpfCnpj(c.document.slice(0, 14))); }
    addRows(lines);
  };
  const addRows = (lines: ImportedLine[]) => setRows((rs) => [
    ...rs.filter((r) => r.productId || r.name.trim() || r.unitPrice),
    ...lines.map((l) => ({ ...newRow(), productId: l.productId ? String(l.productId) : "", name: l.productId ? "" : (l.name ?? ""), ncm: l.productId ? "" : (l.ncm ?? ""), quantity: String(l.quantity), unitPrice: l.unitPrice.toFixed(2).replace(".", ",") })),
  ]);
  const patch = (key: number, p: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...p } : r)));
  const pick = (key: number, id: string) => {
    const prod = products.find((p) => String(p.id) === id);
    patch(key, { productId: id, ...(prod ? { unitPrice: Number(prod.price).toFixed(2).replace(".", ","), name: "", ncm: "" } : {}) });
  };
  const missingNcm = (r: Row) => {
    const prod = products.find((p) => String(p.id) === r.productId);
    return !!prod && onlyDigits(prod.ncm).length !== 8;
  };

  const total = rows.reduce((s, r) => s + Math.floor(toNum(r.quantity)) * toNum(r.unitPrice), 0);
  const documentError = document && cpfCnpjError(document);
  const blocked = total <= 0 || !!documentError || rows.some(missingNcm) || rows.some((r) => !r.productId && (!r.name.trim() || onlyDigits(r.ncm).length !== 8));

  const submit = async () => {
    setError("");
    setSaving(true);
    try {
      const items = rows.map((r) => ({
        ...(r.productId ? { product_id: Number(r.productId) } : { name: r.name.trim(), ncm: onlyDigits(r.ncm) }),
        quantity: Math.floor(toNum(r.quantity)), unit_price: toNum(r.unitPrice),
      }));
      const res = await fetch("/api/nfce/avulsa", {
        method: "POST", headers: { ...authHeader(), "Content-Type": "application/json" },
        body: JSON.stringify({ items, customer_document: onlyDigits(document) || undefined, customer_id: customer?.id, payment_method: payment }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setError(d?.error || "Não foi possível emitir a NFC-e."); return; }
      onEmitted();
    } catch { setError("Sem conexão com o servidor."); }
    finally { setSaving(false); }
  };

  return (
    <Modal
      open={open}
      onClose={() => { if (!saving) onClose(); }}
      size="lg"
      title="Emitir NFC-e"
      subtitle="Informe os itens da nota. Ela é emitida na hora, sem registrar venda."
      footer={
        <ModalFooter>
          <span className="mr-auto text-sm font-semibold text-slate-700">Total: {fmtMoney(total)}</span>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancelar</Button>
          <Button variant="primary" onClick={submit} loading={saving} disabled={blocked}>Emitir NFC-e</Button>
        </ModalFooter>
      }
    >
      <div className="space-y-3">
        <CrediarioImport onImport={importLines} />
        <ConsignmentImport onImport={addRows} />
        {customer && (
          <div className="flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-[13px] text-blue-900">
            <span className="min-w-0 flex-1 truncate"><b>Destinatário da nota:</b> {customer.name}{customer.document ? ` · ${formatCpfCnpj(customer.document)}` : ""}</span>
            <button type="button" className="text-[12px] font-medium underline" onClick={() => setCustomer(null)}>Remover</button>
          </div>
        )}
        {customer && onlyDigits(customer.document).length === 0 && !onlyDigits(document) && (
          <Alert variant="warning">O cadastro de {customer.name} está sem CPF/CNPJ, então a nota sairia como "consumidor não identificado". Informe o documento abaixo ou complete o cadastro do cliente.</Alert>
        )}
        {onlyDigits(document).length === 14 && (
          <Alert variant="warning">A NFC-e é nota de consumidor final. Empresas (como a Unimed) costumam exigir NF-e: se for o caso, use <b>Nova NF-e</b> na aba NF-e, que já traz o cliente e os mesmos itens do crediário.</Alert>
        )}
        {rows.map((r, i) => (
          <div key={r.key} className="rounded-xl border border-slate-200 p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-400">Item {i + 1}</span>
              {rows.length > 1 && (
                <button type="button" className="text-slate-400 hover:text-red-500" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} title="Remover item" aria-label="Remover item"><Trash2 size={14} /></button>
              )}
            </div>
            <div className="grid gap-3 sm:grid-cols-6">
              <div className="sm:col-span-6">
                <Combobox label="Produto do catálogo (ou deixe vazio para um item avulso)" options={options} value={r.productId} onChange={(v) => pick(r.key, v)} clearable placeholder="Buscar produto…" />
              </div>
              {missingNcm(r) && (
                <div className="sm:col-span-6"><Alert variant="warning">Este produto está sem NCM. Cadastre o NCM (8 dígitos) no produto antes de emitir, senão a SEFAZ recusa a nota.</Alert></div>
              )}
              {!r.productId && (
                <>
                  <div className="sm:col-span-4"><Input label="Descrição do item" value={r.name} maxLength={120} onChange={(e) => patch(r.key, { name: e.target.value })} placeholder="Ex.: Cabo de rede Cat6" /></div>
                  <div className="sm:col-span-2"><Input label="NCM (8 dígitos)" value={r.ncm} onChange={(e) => patch(r.key, { ncm: onlyDigits(e.target.value).slice(0, 8) })} placeholder="00000000" inputMode="numeric" /></div>
                </>
              )}
              <div className="sm:col-span-3"><Input label="Quantidade" value={r.quantity} onChange={(e) => patch(r.key, { quantity: e.target.value.replace(/\D/g, "") })} inputMode="numeric" /></div>
              <div className="sm:col-span-3"><Input label="Valor unitário (R$)" value={r.unitPrice} onChange={(e) => patch(r.key, { unitPrice: e.target.value.replace(/[^\d,.]/g, "") })} placeholder="0,00" inputMode="decimal" /></div>
            </div>
          </div>
        ))}
        <Button variant="outline" size="sm" iconLeft={<Plus size={13} />} onClick={() => setRows((rs) => [...rs, newRow()])}>Adicionar item</Button>

        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label="CPF/CNPJ na nota (opcional)" value={document} inputMode="numeric"
            onChange={(e) => setDocument(formatCpfCnpj(e.target.value.replace(/\D/g, "").slice(0, 14)))}
            error={documentError || undefined} placeholder="Deixe vazio para consumidor não identificado"
          />
          <Select label="Forma de pagamento na nota" value={payment} onChange={(e) => setPayment(e.target.value)}>
            <option value="money">Dinheiro</option>
            <option value="pix">PIX</option>
            <option value="debit">Cartão de débito</option>
            <option value="credit">Cartão de crédito</option>
            <option value="crediario">Crediário (venda a prazo)</option>
          </Select>
        </div>

        <Alert variant="info">
          Só emite a nota: não registra venda nem recebimento, não fatura, não baixa estoque e não mexe no caixa. A forma de pagamento (inclusive "Crediário") vai apenas no XML da nota, porque a NFC-e exige esse campo: nada é lançado no crediário do cliente.
          Se você lançar a venda depois, não emita a nota de novo para ela, senão o mesmo valor sai em duas notas.
        </Alert>
        {error && <Alert variant="error">{error}</Alert>}
      </div>
    </Modal>
  );
}
