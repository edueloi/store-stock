import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { RotateCcw, XCircle, Search, Loader2, HelpCircle, Receipt } from "lucide-react";
import { Order } from "../../types";
import { useToast } from "../../components/ui/Toast";
import { Button, Input, Textarea, Modal, ModalFooter, Alert, Badge, SectionTitle } from "../../components/ui";
import OrderReturnModal, { type OrderReturnResult } from "./OrderReturnModal";
import OrdersHelpModal, { type OrdersHelpTopic } from "../../components/orders/OrdersHelpModal";
import { cn } from "../../lib/utils";

interface OrderDetail extends Order {
  items: Array<{
    id: number;
    product_name: string;
    quantity: number;
    unit_price: number;
    returned_quantity?: number;
    product_id?: number | null;
    barcode?: string | null;
    sku?: string | null;
  }>;
}

type Tab = "active" | "cancelled" | "all";

const PM_LABEL: Record<string, string> = {
  money: "Dinheiro", pix: "PIX", debit: "Débito", credit: "Crédito", crediario: "Crediário",
  to_confirm: "A combinar", cash_on_delivery: "Dinheiro na entrega", card_on_delivery: "Cartão na entrega",
};

const money = (v: number | string | null | undefined) =>
  Number(v ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const isoDay = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

const token = () => localStorage.getItem("token");

// Tela única para resolver pós-venda: achar o pedido e devolver/trocar ou cancelar a compra.
// Reaproveita o mesmo modal de devolução/troca e a mesma rota de cancelamento de Pedidos.
export default function ReturnsExchanges() {
  const notify = useToast();
  const navigate = useNavigate();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>("active");
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState(() => isoDay(new Date(Date.now() - 29 * 86400000)));
  const [dateTo, setDateTo] = useState(() => isoDay(new Date()));
  const [returnDeadlineDays, setReturnDeadlineDays] = useState<number | null>(null);

  const [loadingId, setLoadingId] = useState<number | null>(null);
  const [returnOrder, setReturnOrder] = useState<OrderDetail | null>(null);
  const [returnResult, setReturnResult] = useState<OrderReturnResult | null>(null);

  const [cancelOrder, setCancelOrder] = useState<Order | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelledBy, setCancelledBy] = useState("");
  const [cancelling, setCancelling] = useState(false);

  const [helpOpen, setHelpOpen] = useState(false);
  const [helpTopic, setHelpTopic] = useState<OrdersHelpTopic>("devolucao");

  const fetchOrders = async () => {
    try {
      const res = await fetch("/api/orders", { headers: { Authorization: `Bearer ${token()}` } });
      const data = await res.json();
      setOrders(Array.isArray(data) ? data : []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders();
    fetch("/api/tenant", { headers: { Authorization: `Bearer ${token()}` } })
      .then((r) => r.json())
      .then((d) => setReturnDeadlineDays(d?.return_deadline_days ?? null))
      .catch(() => {});
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders
      .filter((o) => {
        if (tab === "active" && o.status !== "completed") return false;
        if (tab === "cancelled" && o.status !== "cancelled") return false;
        const day = isoDay(new Date(o.created_at));
        if (dateFrom && day < dateFrom) return false;
        if (dateTo && day > dateTo) return false;
        if (!q) return true;
        const hay = [String(o.id), String(o.id).padStart(6, "0"), o.customer_name, o.customer_phone, o.customer_document, o.order_label]
          .filter(Boolean).join(" ").toLowerCase();
        return q.split(/\s+/).every((w) => hay.includes(w));
      })
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .slice(0, 200);
  }, [orders, tab, search, dateFrom, dateTo]);

  const openReturn = async (o: Order) => {
    setLoadingId(o.id);
    try {
      const res = await fetch(`/api/orders/${o.id}`, { headers: { Authorization: `Bearer ${token()}` } });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Não foi possível abrir o pedido.");
      if (!(data.items ?? []).some((i: OrderDetail["items"][number]) => i.quantity - (i.returned_quantity ?? 0) > 0)) {
        notify.info("Todos os itens deste pedido já foram devolvidos.");
        return;
      }
      setReturnResult(null);
      setReturnOrder(data);
    } catch (e) {
      notify.error(e instanceof Error ? e.message : "Não foi possível abrir o pedido.");
    } finally {
      setLoadingId(null);
    }
  };

  const confirmCancel = async () => {
    if (!cancelOrder) return;
    setCancelling(true);
    try {
      const res = await fetch(`/api/orders/${cancelOrder.id}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
        body: JSON.stringify({ cancel_reason: cancelReason, cancelled_by: cancelledBy }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d?.error || "Não foi possível cancelar o pedido.");
      }
      notify.success(`Pedido #${String(cancelOrder.id).padStart(6, "0")} cancelado. Estoque e caixa revertidos.`);
      setCancelOrder(null);
      setCancelReason("");
      setCancelledBy("");
      fetchOrders();
    } catch (e) {
      notify.error(e instanceof Error ? e.message : "Não foi possível cancelar o pedido.");
    } finally {
      setCancelling(false);
    }
  };

  const openHelp = (t: OrdersHelpTopic) => { setHelpTopic(t); setHelpOpen(true); };

  const TABS: { id: Tab; label: string }[] = [
    { id: "active", label: "Vendas pagas" },
    { id: "cancelled", label: "Canceladas" },
    { id: "all", label: "Todas" },
  ];

  return (
    <div className="min-w-0 w-full space-y-4">
      <SectionTitle
        title="Trocas e Devoluções"
        description="Encontre a venda e faça a devolução, a troca ou o cancelamento da compra"
        icon={RotateCcw}
        action={
          <>
            <Button variant="outline" size="sm" iconLeft={<Receipt size={14} />} onClick={() => navigate("/admin/orders")}>
              <span className="sr-only sm:not-sr-only">Pedidos</span>
            </Button>
            <Button variant="outline" size="sm" iconLeft={<HelpCircle size={14} />} onClick={() => openHelp("devolucao")}
              title="Como fazer devolução, troca e cancelamento">
              <span className="sr-only sm:not-sr-only">Ajuda</span>
            </Button>
          </>
        }
      />

      <div className="grid gap-2 sm:grid-cols-3">
        <div className="rounded-lg border border-amber-100 bg-amber-50 px-3 py-2.5">
          <p className="text-[11px] font-semibold text-amber-800">Devolver / Trocar</p>
          <p className="text-[11px] text-amber-700">O cliente volta com o produto: escolha os itens, o destino (estoque ou descarte) e, se quiser, o produto novo.</p>
        </div>
        <div className="rounded-lg border border-rose-100 bg-rose-50 px-3 py-2.5">
          <p className="text-[11px] font-semibold text-rose-800">Cancelar compra</p>
          <p className="text-[11px] text-rose-700">Desfaz a venda inteira: o estoque volta e o valor é estornado no caixa.</p>
        </div>
        <div className="rounded-lg border border-blue-100 bg-blue-50 px-3 py-2.5">
          <p className="text-[11px] font-semibold text-blue-800">Prazo de devolução</p>
          <p className="text-[11px] text-blue-700">{returnDeadlineDays ?? 30} dias (Configurações). Fora do prazo ainda dá para confirmar por exceção.</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-2.5 shadow-sm">
        <div className="relative min-w-[200px] flex-1">
          <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nº do pedido, cliente, telefone ou CPF/CNPJ"
            className="h-9 w-full rounded-lg border border-slate-200 pl-8 pr-3 text-xs outline-none focus:border-blue-400"
          />
        </div>
        <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)}
          className="h-9 rounded-lg border border-slate-200 px-2 text-xs outline-none focus:border-blue-400" aria-label="De" />
        <span className="text-[11px] text-slate-400">até</span>
        <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)}
          className="h-9 rounded-lg border border-slate-200 px-2 text-xs outline-none focus:border-blue-400" aria-label="Até" />
        <div className="flex rounded-lg bg-slate-100 p-0.5">
          {TABS.map((t) => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={cn("h-8 rounded-md px-3 text-[11px] font-semibold transition-colors",
                tab === t.id ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700")}>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-400">
            <Loader2 size={14} className="animate-spin" /> Carregando pedidos…
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-12 text-center text-[11px] font-semibold text-slate-400">Nenhum pedido encontrado neste período</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50 text-[10px] uppercase tracking-wide text-slate-400">
                <tr>
                  <th className="px-3 py-2 font-semibold">Pedido</th>
                  <th className="px-3 py-2 font-semibold">Cliente</th>
                  <th className="px-3 py-2 font-semibold">Pagamento</th>
                  <th className="px-3 py-2 font-semibold">Data</th>
                  <th className="px-3 py-2 text-right font-semibold">Total</th>
                  <th className="px-3 py-2 font-semibold">Status</th>
                  <th className="px-3 py-2 text-right font-semibold">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((o) => (
                  <tr key={o.id} className="hover:bg-slate-50/60">
                    <td className="px-3 py-2 font-mono text-[11px] font-semibold text-blue-700">#{String(o.id).padStart(6, "0")}</td>
                    <td className="px-3 py-2 text-slate-700">{o.customer_name || "Balcão"}</td>
                    <td className="px-3 py-2 text-slate-500">{PM_LABEL[o.payment_method ?? ""] ?? o.payment_method ?? "—"}</td>
                    <td className="px-3 py-2 text-slate-500">
                      {new Date(o.created_at).toLocaleDateString("pt-BR")}{" "}
                      <span className="text-slate-300">{new Date(o.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span>
                    </td>
                    <td className="px-3 py-2 text-right font-semibold text-slate-800">{money(o.total_amount)}</td>
                    <td className="px-3 py-2">
                      <Badge dot size="sm" color={o.status === "cancelled" ? "danger" : o.status === "completed" ? "success" : "warning"}>
                        {o.status === "cancelled" ? "Cancelado" : o.status === "completed" ? "Pago" : "Pendente"}
                      </Badge>
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex justify-end gap-1.5">
                        {o.status === "completed" && (
                          <Button size="xs" variant="outline" onClick={() => openReturn(o)} disabled={loadingId === o.id}
                            iconLeft={loadingId === o.id ? <Loader2 size={12} className="animate-spin" /> : <RotateCcw size={12} />}>
                            Devolver / Trocar
                          </Button>
                        )}
                        {o.status !== "cancelled" && (
                          <Button size="xs" variant="danger" onClick={() => { setCancelOrder(o); setCancelReason(""); setCancelledBy(""); }}
                            iconLeft={<XCircle size={12} />}>
                            Cancelar compra
                          </Button>
                        )}
                        {o.status === "cancelled" && <span className="text-[11px] text-slate-300">—</span>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {filtered.length === 200 && (
        <p className="text-center text-[11px] text-slate-400">Mostrando os 200 pedidos mais recentes. Use a busca ou o período para achar outros.</p>
      )}

      {/* Devolução / troca */}
      {returnOrder && !returnResult && (
        <OrderReturnModal
          orderId={returnOrder.id}
          orderCreatedAt={returnOrder.created_at}
          customerId={returnOrder.customer_id}
          customerName={returnOrder.customer_name}
          paymentMethod={returnOrder.payment_method}
          orderTotal={returnOrder.total_amount}
          items={returnOrder.items}
          returnDeadlineDays={returnDeadlineDays}
          onClose={() => setReturnOrder(null)}
          onSuccess={(r) => { setReturnResult(r); fetchOrders(); }}
        />
      )}

      <Modal
        open={!!(returnOrder && returnResult)}
        onClose={() => { setReturnOrder(null); setReturnResult(null); }}
        size="sm"
        title="Devolução registrada"
        subtitle={returnResult ? money(returnResult.creditAmount) : undefined}
        footer={
          <ModalFooter>
            <Button variant="outline" onClick={() => { setReturnOrder(null); setReturnResult(null); }}>Fechar</Button>
            {returnResult?.credit && returnOrder && (
              <Button onClick={() => navigate(`/admin/pdv?customerId=${returnOrder.customer_id}&creditId=${returnResult.credit!.id}`)}>
                Usar crédito agora
              </Button>
            )}
          </ModalFooter>
        }
      >
        {returnResult && returnOrder && (
          <div className="space-y-3">
            {returnResult.credit ? (
              <Alert variant="info">Crédito de {money(returnResult.credit.amount)} gerado para {returnOrder.customer_name || "o cliente"}.</Alert>
            ) : (
              <Alert variant="success">{money(returnResult.creditAmount)} devolvido em dinheiro/estorno ao cliente.</Alert>
            )}
            {returnResult.exchange.length > 0 && (
              <div className="rounded-lg border border-slate-200 p-3 text-xs text-slate-700">
                <p className="mb-1 font-semibold text-slate-800">Produtos da troca</p>
                {returnResult.exchange.map((e, i) => (
                  <p key={i}>{e.quantity}x {e.name} — {money(e.quantity * e.price)}</p>
                ))}
                <p className="mt-2 font-semibold">
                  {returnResult.difference > 0 ? `Cliente pagou a diferença: ${money(returnResult.toPay)}`
                    : returnResult.difference < 0 ? `Sobra para o cliente: ${money(Math.abs(returnResult.difference))}`
                    : "Troca equivalente, sem diferença"}
                </p>
                {returnResult.change > 0 && <p className="font-semibold text-emerald-700">Troco: {money(returnResult.change)}</p>}
                {returnResult.exchangeOrderId && (
                  <p className="mt-1 text-[11px] text-slate-500">Venda dos produtos novos lançada: #{String(returnResult.exchangeOrderId).padStart(6, "0")} (estoque já baixado).</p>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Cancelar compra */}
      <Modal
        open={!!cancelOrder}
        onClose={() => setCancelOrder(null)}
        size="sm"
        title="Cancelar compra"
        subtitle={cancelOrder ? `#${String(cancelOrder.id).padStart(6, "0")} · ${money(cancelOrder.total_amount)}` : undefined}
        footer={
          <ModalFooter>
            <Button variant="outline" onClick={() => setCancelOrder(null)}>Voltar</Button>
            <Button variant="danger" onClick={confirmCancel} loading={cancelling} iconLeft={<XCircle size={14} />}>Confirmar cancelamento</Button>
          </ModalFooter>
        }
      >
        <div className="space-y-3">
          <p className="text-xs leading-relaxed text-slate-500">
            Esta ação cancela o pedido inteiro, reverte o estoque dos produtos e registra o estorno no fluxo de caixa.
            Para devolver só alguns itens, use "Devolver / Trocar".
          </p>
          <Input label="Cancelado por" type="text" value={cancelledBy} onChange={(e) => setCancelledBy(e.target.value)} placeholder="Nome do responsável" />
          <Textarea label="Motivo do cancelamento" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Ex: Cliente desistiu da compra, produto com defeito..." />
        </div>
      </Modal>

      <OrdersHelpModal open={helpOpen} initialTopic={helpTopic} onClose={() => setHelpOpen(false)} />
    </div>
  );
}
