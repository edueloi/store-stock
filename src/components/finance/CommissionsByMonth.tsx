import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Wallet } from "lucide-react";
import { Badge, Button, ContentCard, EmptyState } from "../ui";

type Role = "technician" | "seller";

interface Row {
  id: number;
  date: string;
  person_id: number | null;
  person_name: string | null;
  commission: number;
  paid_at: string | null;
}

const authH = () => ({ Authorization: `Bearer ${localStorage.getItem("token")}` });
const money = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const MONTHS = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

interface Cell { total: number; paid: number }
const empty = (): Cell => ({ total: 0, paid: 0 });

/**
 * Comissões geradas por pessoa, mês a mês (técnicos ou vendedores) — visão para o Contas a Pagar.
 * Gerada = comissão das O.S. concluídas no mês; Paga = já marcada como paga; A pagar = diferença.
 */
export default function CommissionsByMonth({ onOpenDetail }: { onOpenDetail?: (role: Role) => void }) {
  const [role, setRole] = useState<Role>("technician");
  const [year, setYear] = useState(new Date().getFullYear());
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"total" | "pending">("total");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const q = new URLSearchParams({ role, from: `${year}-01-01`, to: `${year}-12-31`, person: "all" });
      const r = await fetch(`/api/service-commissions?${q}`, { headers: authH() });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Falha ao carregar");
      setRows(Array.isArray(d.rows) ? d.rows : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao carregar");
    } finally { setLoading(false); }
  }, [role, year]);
  useEffect(() => { load(); }, [load]);

  const { people, monthTotals, grand } = useMemo(() => {
    const map = new Map<string, { name: string; months: Cell[]; sum: Cell }>();
    const monthTotals = Array.from({ length: 12 }, empty);
    const grand = empty();
    for (const r of rows) {
      if (!r.person_id || !(r.commission > 0)) continue;
      const m = new Date(r.date).getMonth();
      const key = String(r.person_id);
      const p = map.get(key) ?? { name: r.person_name ?? "—", months: Array.from({ length: 12 }, empty), sum: empty() };
      const paid = r.paid_at ? r.commission : 0;
      p.months[m].total += r.commission; p.months[m].paid += paid;
      p.sum.total += r.commission; p.sum.paid += paid;
      monthTotals[m].total += r.commission; monthTotals[m].paid += paid;
      grand.total += r.commission; grand.paid += paid;
      map.set(key, p);
    }
    return { people: [...map.values()].sort((a, b) => b.sum.total - a.sum.total), monthTotals, grand };
  }, [rows]);

  const val = (c: Cell) => (mode === "pending" ? c.total - c.paid : c.total);
  const label = role === "technician" ? "Técnico" : "Vendedor";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="inline-flex overflow-hidden rounded-lg border border-slate-200 text-sm">
            {(["technician", "seller"] as Role[]).map((r) => (
              <button key={r} type="button" onClick={() => setRole(r)}
                className={`px-3 py-1.5 font-medium ${role === r ? "bg-slate-900 text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}>
                {r === "technician" ? "Técnicos" : "Vendedores"}
              </button>
            ))}
          </div>
          <div className="inline-flex overflow-hidden rounded-lg border border-slate-200 text-sm">
            {([["total", "Geradas"], ["pending", "A pagar"]] as const).map(([k, t]) => (
              <button key={k} type="button" onClick={() => setMode(k)}
                className={`px-3 py-1.5 font-medium ${mode === k ? "bg-slate-900 text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}>{t}</button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-1">
          <Button size="sm" variant="outline" onClick={() => setYear((y) => y - 1)} iconLeft={<ChevronLeft size={14} />} aria-label="Ano anterior" />
          <span className="min-w-[56px] text-center text-sm font-semibold tabular-nums">{year}</span>
          <Button size="sm" variant="outline" onClick={() => setYear((y) => y + 1)} iconLeft={<ChevronRight size={14} />} aria-label="Próximo ano" />
          {onOpenDetail && <Button size="sm" variant="outline" onClick={() => onOpenDetail(role)}>Pagar / detalhar</Button>}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          { t: "Comissões geradas", v: grand.total, c: "text-slate-900" },
          { t: "Já pagas", v: grand.paid, c: "text-emerald-600" },
          { t: "A pagar", v: grand.total - grand.paid, c: "text-amber-600" },
        ].map((k) => (
          <div key={k.t} className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs text-slate-500">{k.t} em {year}</p>
            <p className={`mt-1 text-xl font-bold tabular-nums ${k.c}`}>{money(k.v)}</p>
          </div>
        ))}
      </div>

      <ContentCard>
        {loading ? (
          <p className="p-6 text-center text-sm text-slate-500">Carregando…</p>
        ) : error ? (
          <p className="p-6 text-center text-sm text-red-600">{error}</p>
        ) : people.length === 0 ? (
          <EmptyState icon={Wallet} title="Nenhuma comissão gerada" description={`Não há comissão de ${label.toLowerCase()} em ${year}. Elas aparecem quando as O.S. são finalizadas.`} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                  <th className="sticky left-0 bg-white px-3 py-2">{label}</th>
                  {MONTHS.map((m) => <th key={m} className="px-2 py-2 text-right">{m}</th>)}
                  <th className="px-3 py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {people.map((p) => (
                  <tr key={p.name} className="border-b border-slate-100 hover:bg-slate-50/60">
                    <td className="sticky left-0 bg-white px-3 py-2 font-medium text-slate-800">{p.name}</td>
                    {p.months.map((c, i) => {
                      const v = val(c);
                      const settled = c.total > 0 && c.paid >= c.total;
                      return (
                        <td key={i} className={`px-2 py-2 text-right tabular-nums ${v > 0 ? (settled ? "text-emerald-700" : "text-slate-800") : "text-slate-300"}`}>
                          {v > 0 ? money(v) : "—"}
                        </td>
                      );
                    })}
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">
                      {money(val(p.sum))}
                      {p.sum.total > 0 && p.sum.paid >= p.sum.total && <> <Badge size="sm" color="success">Paga</Badge></>}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50 font-semibold">
                  <td className="sticky left-0 bg-slate-50 px-3 py-2">Total do mês</td>
                  {monthTotals.map((c, i) => <td key={i} className="px-2 py-2 text-right tabular-nums">{val(c) > 0 ? money(val(c)) : "—"}</td>)}
                  <td className="px-3 py-2 text-right tabular-nums">{money(val(grand))}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </ContentCard>
      <p className="text-xs text-slate-500">
        A comissão é calculada só sobre a mão de obra (peças e produtos não comissionam) e entra no mês em que a O.S. foi faturada/concluída. Para marcar como paga, use "Pagar / detalhar".
      </p>
    </div>
  );
}
