import { useEffect, useMemo, useState } from "react";
import { ChevronDown, Loader2, ReceiptText } from "lucide-react";

import { Alert, Button } from "../ui";
import Combobox from "../ui/Combobox";
import type { ImportedLine } from "./ConsignmentImport";

const authHeader = () => ({ Authorization: `Bearer ${localStorage.getItem("token")}` });
const fmtMoney = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

interface CustomerOpt { id: number; name: string; legal_name?: string | null; document?: string | null }
/** Cliente escolhido no crediário: vai como destinatário da nota (nome e CPF/CNPJ do cadastro). */
export interface ImportedCustomer { id: number; name: string; document: string }
interface DebtItem { id: number | string; product_id: number | null; name: string | null; ncm?: string | null; quantity: number; unit_price: string | number }
interface Debt {
  id: number; description: string; amount: string | number; amount_paid: string | number; status: string; created_at: string;
  order: { status: string; items: DebtItem[] } | null;
}

/** Só produtos entram na nota de mercadorias: serviços da venda (id "service-…") ficam de fora. */
const goods = (d: Debt) => (d.order?.items ?? []).filter((i) => !String(i.id).startsWith("service-"));
const usable = (d: Debt) => d.order && d.order.status !== "cancelled" && d.order.status !== "canceled" && goods(d).length > 0;
const totalOf = (d: Debt) => goods(d).reduce((s, i) => s + i.quantity * Number(i.unit_price), 0);

/**
 * Traz para a nota os itens das vendas no crediário de um cliente (ex.: tudo que foi vendido no mês para a mesma empresa),
 * somando o mesmo item com o mesmo preço numa linha só. Não altera as vendas nem o crediário: é só para montar a nota.
 */
export default function CrediarioImport({ onImport }: { onImport: (lines: ImportedLine[], customer?: ImportedCustomer) => void }) {
  const [open, setOpen] = useState(false);
  const [customers, setCustomers] = useState<CustomerOpt[] | null>(null);
  const [customerId, setCustomerId] = useState("");
  const [debts, setDebts] = useState<Debt[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [picked, setPicked] = useState<Set<number>>(new Set());

  useEffect(() => {
    if (!open || customers) return;
    let alive = true;
    setLoading(true);
    fetch("/api/customers", { headers: authHeader() })
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => { if (alive) setCustomers(Array.isArray(d) ? d : []); })
      .catch(() => { if (alive) setError("Não foi possível carregar os clientes."); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [open, customers]);

  const chooseCustomer = async (id: string) => {
    setCustomerId(id); setDebts(null); setPicked(new Set()); setError("");
    if (!id) return;
    setLoading(true);
    try {
      const r = await fetch(`/api/customers/${id}/debts`, { headers: authHeader() });
      const d = await r.json().catch(() => []);
      if (!r.ok) throw new Error(d?.error || "Não foi possível carregar o crediário do cliente.");
      setDebts(Array.isArray(d) ? d : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sem conexão com o servidor.");
    } finally { setLoading(false); }
  };

  const options = useMemo(() => (customers ?? []).map((c) => ({ value: String(c.id), label: c.name })), [customers]);
  const visible = (debts ?? []).filter(usable);
  const withoutItems = (debts ?? []).length - visible.length;
  const chosen = visible.filter((d) => picked.has(d.id));
  const chosenTotal = chosen.reduce((s, d) => s + totalOf(d), 0);
  const toggle = (id: number) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const add = () => {
    const merged = new Map<string, ImportedLine>();
    for (const d of chosen) {
      for (const i of goods(d)) {
        const price = Math.round(Number(i.unit_price) * 100) / 100;
        const base = i.product_id ? { productId: i.product_id } : { name: (i.name ?? "").trim(), ncm: String(i.ncm ?? "").replace(/\D/g, "") };
        const key = `${i.product_id ?? `avulso:${(i.name ?? "").trim().toLowerCase()}:${base.ncm ?? ""}`}|${price}`;
        const cur = merged.get(key);
        if (cur) cur.quantity += i.quantity;
        else merged.set(key, { ...base, quantity: i.quantity, unitPrice: price });
      }
    }
    const c = (customers ?? []).find((x) => String(x.id) === customerId);
    onImport([...merged.values()], c ? { id: c.id, name: c.legal_name || c.name, document: String(c.document ?? "").replace(/\D/g, "") } : undefined);
    setPicked(new Set());
    setOpen(false);
  };

  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60">
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-[13px] font-medium text-slate-700" aria-expanded={open}>
        <ReceiptText size={15} className="text-slate-500" />
        Trazer itens das vendas no crediário de um cliente
        <ChevronDown size={14} className={`ml-auto text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="space-y-3 border-t border-slate-200 p-3">
          <Combobox label="Cliente" options={options} value={customerId} onChange={chooseCustomer} clearable placeholder="Buscar cliente…" />
          {loading && <div role="status" className="flex items-center gap-2 text-[13px] text-slate-500"><Loader2 size={14} className="animate-spin" />Carregando…</div>}
          {error && <Alert variant="error">{error}</Alert>}
          {debts && (
            <>
              {visible.length === 0 ? (
                <p className="py-3 text-center text-[13px] text-slate-500">Esse cliente não tem vendas no crediário com itens.</p>
              ) : (
                <ul className="max-h-56 space-y-1 overflow-y-auto">
                  {visible.map((d) => (
                    <li key={d.id}>
                      <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13px] hover:border-slate-300">
                        <input type="checkbox" checked={picked.has(d.id)} onChange={() => toggle(d.id)} />
                        <span className="min-w-0 flex-1 truncate">
                          {new Date(d.created_at).toLocaleDateString("pt-BR")} · {goods(d).length} {goods(d).length === 1 ? "item" : "itens"}
                          <span className="ml-2 text-[11px] text-slate-500">{d.status === "paid" ? "quitada" : "em aberto"}</span>
                        </span>
                        <span className="tabular-nums font-medium text-slate-700">{fmtMoney(totalOf(d))}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
              {withoutItems > 0 && <p className="text-[11px] text-slate-500">{withoutItems} lançamento(s) do crediário ficaram de fora: foram digitados direto no crediário, sem itens, ou são só de serviço.</p>}
              <div className="flex items-center gap-3">
                <span className="mr-auto text-[12px] text-slate-500">{chosen.length ? `${chosen.length} selecionada(s) · ${fmtMoney(chosenTotal)}` : "Marque as vendas que entram nesta nota."}</span>
                <Button size="sm" variant="primary" disabled={chosen.length === 0} onClick={add}>Adicionar à nota</Button>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-500">O mesmo item com o mesmo preço vira uma linha só. Nada é alterado no crediário nem nas vendas: é só para montar a nota.</p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
