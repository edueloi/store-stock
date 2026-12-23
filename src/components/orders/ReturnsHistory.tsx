import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeftRight, BadgeDollarSign, Ban, Eye, Loader2, RefreshCw, RotateCcw, Search } from "lucide-react";
import { Alert, Badge, Button, StatCard, StatGrid } from "../ui";
import type { OrderReceiptTenant } from "../../lib/thermalReceipt";
import { cn } from "../../lib/utils";
import ReturnHistoryDetail, { kindLabel, type HistoryLine, type HistoryRow } from "./ReturnHistoryDetail";

const token = () => localStorage.getItem("token") || "";
const money = (v: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v || 0);
const orderNo = (id: number) => `#${String(id).padStart(6, "0")}`;

export type { HistoryRow };

type Preset = "today" | "week" | "month" | "last_month" | "custom";
const PRESETS: { id: Exclude<Preset, "custom">; label: string }[] = [
  { id: "today", label: "Hoje" },
  { id: "week", label: "Esta semana" },
  { id: "month", label: "Este mês" },
  { id: "last_month", label: "Mês passado" },
];

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Período de cada atalho (semana de segunda a domingo). */
function presetRange(id: Exclude<Preset, "custom">): { from: string; to: string } {
  const now = new Date();
  if (id === "today") return { from: ymd(now), to: ymd(now) };
  if (id === "week") {
    const monday = new Date(now);
    monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    return { from: ymd(monday), to: ymd(sunday) };
  }
  const base = id === "month" ? new Date(now.getFullYear(), now.getMonth(), 1) : new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return { from: ymd(base), to: ymd(new Date(base.getFullYear(), base.getMonth() + 1, 0)) };
}

/** "2026-12" → primeiro e último dia do mês. */
function monthRange(value: string): { from: string; to: string } | null {
  const m = /^(\d{4})-(\d{2})$/.exec(value);
  if (!m) return null;
  const y = Number(m[1]); const mo = Number(m[2]) - 1;
  return { from: ymd(new Date(y, mo, 1)), to: ymd(new Date(y, mo + 1, 0)) };
}

const describe = (lines: HistoryLine[]) => lines.map((l) => `${l.quantity}x ${l.name}`).join(" · ");

interface Props { tenant: OrderReceiptTenant | null }

/** Histórico de trocas e devoluções com filtros de período e o comprovante de cada registro. */
export default function ReturnsHistory({ tenant }: Props) {
  const [preset, setPreset] = useState<Preset>("month");
  const [range, setRange] = useState(() => presetRange("month"));
  const [kind, setKind] = useState<"all" | "exchange" | "return" | "cancellation">("all");
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState<HistoryRow[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [detailKey, setDetailKey] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/orders/returns/history?from=${range.from}&to=${range.to}`, { headers: { Authorization: `Bearer ${token()}` } });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Não foi possível carregar o histórico.");
      setRows(Array.isArray(data.rows) ? data.rows : []);
      setTruncated(Boolean(data.truncated));
    } catch (e) {
      setRows([]);
      setError(e instanceof Error ? e.message : "Não foi possível carregar o histórico.");
    } finally {
      setLoading(false);
    }
  }, [range.from, range.to]);

  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (kind !== "all" && r.kind !== kind) return false;
      if (!q) return true;
      const hay = [String(r.order_id), String(r.order_id).padStart(6, "0"), r.customer_name, r.customer_phone, r.reason, r.created_by,
        ...r.returned.map((l) => l.name), ...(r.exchange?.items.map((l) => l.name) ?? [])].join(" ").toLowerCase();
      return hay.includes(q);
    });
  }, [rows, kind, search]);

  const totals = useMemo(() => {
    const exchanges = filtered.filter((r) => r.kind === "exchange");
    const returns = filtered.filter((r) => r.kind === "return");
    const cancels = filtered.filter((r) => r.kind === "cancellation");
    const refunded = [...exchanges, ...returns];
    return {
      total: filtered.length,
      exchanges: exchanges.length,
      returns: returns.length,
      cancels: cancels.length,
      returned: refunded.reduce((s, r) => s + r.returned_total, 0),
      cancelled: cancels.reduce((s, r) => s + r.returned_total, 0),
      paid: exchanges.reduce((s, r) => s + (r.exchange?.paid ?? 0), 0),
      credits: refunded.reduce((s, r) => s + (r.credit?.amount ?? 0), 0),
    };
  }, [filtered]);

  const detailRow = useMemo(() => rows.find((r) => r.key === detailKey) ?? null, [rows, detailKey]);

  const pickPreset = (id: Exclude<Preset, "custom">) => { setPreset(id); setRange(presetRange(id)); };
  // O campo de mês só mostra valor quando o período é exatamente um mês inteiro.
  const asMonth = monthRange(range.from.slice(0, 7));
  const monthValue = asMonth && asMonth.from === range.from && asMonth.to === range.to ? range.from.slice(0, 7) : "";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-2.5 shadow-sm">
        <div className="flex rounded-lg bg-slate-100 p-0.5" role="group" aria-label="Período">
          {PRESETS.map((p) => (
            <button key={p.id} type="button" onClick={() => pickPreset(p.id)}
              className={cn("h-8 rounded-md px-3 text-[11px] font-semibold transition-colors",
                preset === p.id ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700")}>
              {p.label}
            </button>
          ))}
        </div>
        <input type="month" value={monthValue} aria-label="Escolher mês"
          onChange={(e) => { const r = monthRange(e.target.value); if (r) { setPreset("custom"); setRange(r); } }}
          className="h-9 rounded-lg border border-slate-200 px-2 text-xs outline-none focus:border-blue-400" />
        <input type="date" value={range.from} aria-label="De" max={range.to}
          onChange={(e) => { if (e.target.value) { setPreset("custom"); setRange((r) => ({ ...r, from: e.target.value })); } }}
          className="h-9 rounded-lg border border-slate-200 px-2 text-xs outline-none focus:border-blue-400" />
        <span className="text-[11px] text-slate-400">até</span>
        <input type="date" value={range.to} aria-label="Até" min={range.from}
          onChange={(e) => { if (e.target.value) { setPreset("custom"); setRange((r) => ({ ...r, to: e.target.value })); } }}
          className="h-9 rounded-lg border border-slate-200 px-2 text-xs outline-none focus:border-blue-400" />
        <div className="flex rounded-lg bg-slate-100 p-0.5" role="group" aria-label="Tipo">
          {([["all", "Todos"], ["exchange", "Trocas"], ["return", "Devoluções"], ["cancellation", "Cancelamentos"]] as const).map(([id, label]) => (
            <button key={id} type="button" onClick={() => setKind(id)}
              className={cn("h-8 rounded-md px-3 text-[11px] font-semibold transition-colors",
                kind === id ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700")}>
              {label}
            </button>
          ))}
        </div>
        <div className="relative min-w-[180px] flex-1">
          <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar produto, cliente, pedido ou motivo"
            className="h-9 w-full rounded-lg border border-slate-200 pl-8 pr-3 text-xs outline-none focus:border-blue-400" />
        </div>
        <Button variant="outline" size="sm" iconLeft={<RefreshCw size={13} />} onClick={() => void load()} disabled={loading}>Atualizar</Button>
      </div>

      <StatGrid cols={4}>
        <StatCard title="Registros no período" value={totals.total} icon={RotateCcw} color="info"
          description={`${totals.exchanges} troca${totals.exchanges === 1 ? "" : "s"} · ${totals.returns} devolu${totals.returns === 1 ? "ção" : "ções"} · ${totals.cancels} cancelamento${totals.cancels === 1 ? "" : "s"}`} />
        <StatCard title="Valor devolvido" value={money(totals.returned)} icon={ArrowLeftRight} color="warning" description="Trocas e devoluções, pelo valor pago" />
        <StatCard title="Compras canceladas" value={money(totals.cancelled)} icon={Ban} color="danger" description={`${totals.cancels} pedido${totals.cancels === 1 ? "" : "s"} cancelado${totals.cancels === 1 ? "" : "s"}`} />
        <StatCard title="Diferenças recebidas" value={money(totals.paid)} icon={BadgeDollarSign} color="success"
          description={`Pagas nas trocas · créditos gerados ${money(totals.credits)}`} />
      </StatGrid>

      {error && <Alert variant="error">{error}</Alert>}
      {truncated && <Alert variant="warning">Mostrando os 1.000 registros mais recentes do período. Reduza o período para ver os anteriores.</Alert>}

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-400">
            <Loader2 size={14} className="animate-spin" /> Carregando histórico…
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-12 text-center text-[11px] font-semibold text-slate-400">Nenhuma troca, devolução ou cancelamento neste período</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50 text-[10px] uppercase tracking-wide text-slate-400">
                <tr>
                  <th className="px-3 py-2 font-semibold">Data</th>
                  <th className="px-3 py-2 font-semibold">Tipo</th>
                  <th className="px-3 py-2 font-semibold">Pedido</th>
                  <th className="px-3 py-2 font-semibold">Cliente</th>
                  <th className="px-3 py-2 font-semibold">Devolvido</th>
                  <th className="px-3 py-2 font-semibold">Levou na troca</th>
                  <th className="px-3 py-2 text-right font-semibold">Devolvido R$</th>
                  <th className="px-3 py-2 font-semibold">Resultado</th>
                  <th className="px-3 py-2 font-semibold">Feito por</th>
                  <th className="px-3 py-2 text-right font-semibold">Detalhes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((r) => (
                  <tr key={r.key} onClick={() => setDetailKey(r.key)} className="cursor-pointer align-top hover:bg-slate-50/60">
                    <td className="whitespace-nowrap px-3 py-2 text-slate-500">
                      {new Date(r.created_at).toLocaleDateString("pt-BR")}{" "}
                      <span className="text-slate-300">{new Date(r.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span>
                    </td>
                    <td className="px-3 py-2">
                      <Badge size="sm" color={r.kind === "exchange" ? "info" : r.kind === "return" ? "warning" : "danger"}>{kindLabel(r.kind)}</Badge>
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] font-semibold text-blue-700">{orderNo(r.order_id)}</td>
                    <td className="px-3 py-2 text-slate-700">{r.customer_name || "Balcão"}</td>
                    <td className="max-w-[240px] px-3 py-2 text-slate-700" title={describe(r.returned)}>
                      <p className="line-clamp-2">{describe(r.returned)}</p>
                      {r.reason && <p className="mt-0.5 line-clamp-1 text-[10px] text-slate-400">Motivo: {r.reason}</p>}
                    </td>
                    <td className="max-w-[220px] px-3 py-2 text-slate-700" title={r.exchange ? describe(r.exchange.items) : undefined}>
                      {r.exchange ? <p className="line-clamp-2">{describe(r.exchange.items)}</p> : <span className="text-slate-300">—</span>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-semibold text-slate-800">{money(r.returned_total)}</td>
                    <td className="px-3 py-2 text-[11px]">
                      {r.kind === "cancellation" ? <span className="font-semibold text-red-700">Compra cancelada</span> : r.exchange ? (
                        r.exchange.difference > 0.009 ? <span className="font-semibold text-emerald-700">Cliente pagou {money(r.exchange.paid || r.exchange.difference)}</span>
                          : r.exchange.difference < -0.009 ? <span className="font-semibold text-blue-700">Sobrou {money(Math.abs(r.exchange.difference))}</span>
                          : <span className="text-slate-500">Sem diferença</span>
                      ) : r.credit ? <span className="font-semibold text-purple-700">Crédito {money(r.credit.amount)}</span>
                        : <span className="text-slate-600">Devolvido {money(r.credit_amount)}</span>}
                      {r.exchange && r.exchange.discount > 0 && <p className="text-[10px] text-slate-400">Desconto na troca {money(r.exchange.discount)}</p>}
                    </td>
                    <td className="max-w-[120px] truncate px-3 py-2 text-[11px] text-slate-500" title={r.created_by || undefined}>{r.created_by || "—"}</td>
                    <td className="px-3 py-2 text-right">
                      <Button size="xs" variant="outline" iconLeft={<Eye size={12} />} onClick={(e) => { e.stopPropagation(); setDetailKey(r.key); }}>Detalhes</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {detailRow && <ReturnHistoryDetail row={detailRow} tenant={tenant} onClose={() => setDetailKey(null)} />}
    </div>
  );
}
