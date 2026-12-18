import { useMemo, useState } from "react";
import { ChevronDown, Loader2, PackageOpen } from "lucide-react";

import { Alert, Button, Input } from "../ui";

const authHeader = () => ({ Authorization: `Bearer ${localStorage.getItem("token")}` });
const fmtMoney = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Linha trazida para a nota: produto do catálogo (productId) ou item avulso (name + ncm). */
export interface ImportedLine { productId?: number; name?: string; ncm?: string; quantity: number; unitPrice: number }

interface ConsItem { product_id: number; quantity: number; unit_price: string | number; resolution: string }
interface Consignment { id: number; number: number; customer_name: string; status: string; created_at: string; items: ConsItem[] }

/** Itens que ainda contam para a nota: o que o cliente devolveu fica de fora. */
const billable = (c: Consignment) => c.items.filter((i) => i.resolution !== "returned");
const totalOf = (c: Consignment) => billable(c).reduce((s, i) => s + i.quantity * Number(i.unit_price), 0);

/**
 * Traz para a nota os itens de uma ou mais consignações (ex.: todas as vendas do mês de um mesmo cliente), somando o mesmo
 * produto com o mesmo preço numa linha só. Não altera as consignações: elas continuam como estão para a baixa depois.
 */
export default function ConsignmentImport({ onImport }: { onImport: (lines: ImportedLine[]) => void }) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<Consignment[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [onlyOpen, setOnlyOpen] = useState(true);
  const [picked, setPicked] = useState<Set<number>>(new Set());

  const toggleOpen = async () => {
    const next = !open;
    setOpen(next);
    if (!next || list) return;
    setLoading(true); setError("");
    try {
      const r = await fetch("/api/consignments", { headers: authHeader() });
      const d = await r.json().catch(() => []);
      if (!r.ok) throw new Error(d?.error || "Não foi possível carregar as consignações.");
      setList(Array.isArray(d) ? d : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sem conexão com o servidor.");
    } finally { setLoading(false); }
  };

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (list ?? [])
      .filter((c) => c.status !== "cancelada" && (!onlyOpen || c.status === "aberta") && billable(c).length > 0)
      .filter((c) => !q || c.customer_name.toLowerCase().includes(q) || String(c.number).includes(q));
  }, [list, search, onlyOpen]);

  const chosen = visible.filter((c) => picked.has(c.id));
  const chosenTotal = chosen.reduce((s, c) => s + totalOf(c), 0);
  const toggle = (id: number) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const add = () => {
    const merged = new Map<string, ImportedLine>();
    for (const c of chosen) {
      for (const i of billable(c)) {
        const price = Math.round(Number(i.unit_price) * 100) / 100;
        const key = `${i.product_id}|${price}`;
        const cur = merged.get(key);
        if (cur) cur.quantity += i.quantity;
        else merged.set(key, { productId: i.product_id, quantity: i.quantity, unitPrice: price });
      }
    }
    onImport([...merged.values()]);
    setPicked(new Set());
    setOpen(false);
  };

  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60">
      <button type="button" onClick={toggleOpen} className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-[13px] font-medium text-slate-700" aria-expanded={open}>
        <PackageOpen size={15} className="text-slate-500" />
        Trazer itens de consignações
        <ChevronDown size={14} className={`ml-auto text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="space-y-3 border-t border-slate-200 p-3">
          {loading && <div role="status" className="flex items-center gap-2 text-[13px] text-slate-500"><Loader2 size={14} className="animate-spin" />Carregando…</div>}
          {error && <Alert variant="error">{error}</Alert>}
          {list && (
            <>
              <div className="flex flex-wrap items-end gap-3">
                <div className="min-w-[200px] flex-1">
                  <Input label="Buscar por cliente ou nº" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Ex.: Unimed" />
                </div>
                <label className="flex items-center gap-2 pb-2 text-[12px] text-slate-600">
                  <input type="checkbox" checked={onlyOpen} onChange={(e) => setOnlyOpen(e.target.checked)} />
                  Só abertas
                </label>
              </div>
              {visible.length === 0 ? (
                <p className="py-3 text-center text-[13px] text-slate-500">Nenhuma consignação encontrada.</p>
              ) : (
                <ul className="max-h-56 space-y-1 overflow-y-auto">
                  {visible.map((c) => (
                    <li key={c.id}>
                      <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13px] hover:border-slate-300">
                        <input type="checkbox" checked={picked.has(c.id)} onChange={() => toggle(c.id)} />
                        <span className="min-w-0 flex-1 truncate"><b>#{c.number}</b> · {c.customer_name}</span>
                        <span className="hidden text-[11px] text-slate-500 sm:inline">{new Date(c.created_at).toLocaleDateString("pt-BR")} · {billable(c).length} {billable(c).length === 1 ? "item" : "itens"}</span>
                        <span className="tabular-nums font-medium text-slate-700">{fmtMoney(totalOf(c))}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex items-center gap-3">
                <span className="mr-auto text-[12px] text-slate-500">{chosen.length ? `${chosen.length} selecionada(s) · ${fmtMoney(chosenTotal)}` : "Marque as consignações que entram nesta nota."}</span>
                <Button size="sm" variant="primary" disabled={chosen.length === 0} onClick={add}>Adicionar à nota</Button>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-500">O mesmo produto com o mesmo preço vira uma linha só. Itens já devolvidos ficam de fora. As consignações não são alteradas.</p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
