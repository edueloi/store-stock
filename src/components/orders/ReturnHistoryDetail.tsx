import { useMemo, type ReactNode } from "react";
import { Badge, Button, Modal, ModalFooter } from "../ui";
import {
  buildCancellationReceiptText,
  buildReturnReceiptText,
  type CancellationReceiptData,
  type OrderReceiptTenant,
  type ReturnReceiptData,
} from "../../lib/thermalReceipt";
import OrderReceiptActions from "./OrderReceiptActions";

export interface HistoryLine { name: string; quantity: number; price: number; restock?: boolean }

export interface HistoryRow {
  key: string;
  id: number;
  order_id: number;
  created_at: string;
  created_by: string | null;
  purchased_at: string;
  reason: string;
  customer_name: string | null;
  customer_phone: string | null;
  kind: "exchange" | "return" | "cancellation";
  returned: HistoryLine[];
  returned_total: number;
  credit: { id: number; amount: number } | null;
  credit_amount: number;
  exchange: null | {
    order_id: number; items: HistoryLine[]; discount: number; difference: number; paid: number;
    payment_method: string | null; payment_text: string; change: number;
  };
  settlement: null | {
    offset: number; remainder: number; money_back: number;
    credit: { id: number; amount: number; balance: number; status: string } | null;
    cash_entry: { amount: number; date: string } | null;
  };
  cancellation: null | { payment_method: string | null; payment_text: string; total: number };
}

const money = (v: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v || 0);
const orderNo = (id: number) => `#${String(id).padStart(6, "0")}`;
const fullDate = (d: string) => new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" });
const dayOnly = (d: string) => new Date(d).toLocaleDateString("pt-BR");

export const kindLabel = (k: HistoryRow["kind"]) => (k === "exchange" ? "Troca" : k === "return" ? "Devolução" : "Cancelamento");

export function receiptTitle(row: HistoryRow): string {
  return row.kind === "exchange" ? "Comprovante de troca" : row.kind === "return" ? "Comprovante de devolução" : "Comprovante de cancelamento";
}

/** Texto do cupom térmico de um registro do histórico. */
export function receiptText(tenant: OrderReceiptTenant | null, row: HistoryRow): string {
  if (row.kind === "cancellation") {
    const data: CancellationReceiptData = {
      orderId: row.order_id,
      createdAt: row.purchased_at,
      cancelledAt: row.created_at,
      cancelledBy: row.created_by,
      reason: row.reason,
      customerName: row.customer_name,
      customerPhone: row.customer_phone,
      paymentMethod: row.cancellation?.payment_method ?? null,
      total: row.cancellation?.total ?? row.returned_total,
      items: row.returned.map((l) => ({ product_name: l.name, quantity: l.quantity, unit_price: l.price })),
    };
    return buildCancellationReceiptText(tenant, data);
  }
  const ex = row.exchange;
  const data: ReturnReceiptData = {
    orderId: row.order_id,
    createdAt: row.created_at,
    customerName: row.customer_name,
    reason: row.reason,
    returned: row.returned,
    refundMode: row.credit ? "credit" : "cash",
    exchange: ex?.items ?? [],
    exchangeDiscount: ex?.discount ?? 0,
    exchangeOrderId: ex?.order_id ?? null,
    difference: ex?.difference ?? 0,
    toPay: ex?.paid ?? 0,
    change: ex?.change ?? 0,
    payments: ex?.payment_method ?? null,
  };
  return buildReturnReceiptText(tenant, data);
}

export function receiptWhatsapp(row: HistoryRow) {
  return {
    orderId: row.order_id,
    kind: (row.kind === "cancellation" ? "cancellation" : "return") as "return" | "cancellation",
    returnId: row.kind === "cancellation" ? null : row.id,
    phone: row.customer_phone,
  };
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-1.5">
      <h3 className="text-[11px] font-bold uppercase tracking-wide text-slate-500">{title}</h3>
      {children}
    </section>
  );
}

function Fact({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{label}</p>
      <p className="break-words text-xs font-semibold text-slate-800">{value || <span className="text-slate-300">—</span>}</p>
    </div>
  );
}

function Row({ label, value, tone }: { label: string; value: ReactNode; tone?: "good" | "info" | "muted" }) {
  return (
    <div className="flex items-start justify-between gap-3 py-1.5 text-xs">
      <span className="text-slate-600">{label}</span>
      <span className={tone === "good" ? "text-right font-semibold text-emerald-700" : tone === "info" ? "text-right font-semibold text-purple-700" : "text-right font-semibold text-slate-800"}>{value}</span>
    </div>
  );
}

function ItemsTable({ lines, showDestination }: { lines: HistoryLine[]; showDestination?: boolean }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200">
      <table className="w-full min-w-[460px] text-left text-xs">
        <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-400">
          <tr>
            <th className="px-3 py-1.5 font-semibold">Produto</th>
            <th className="px-3 py-1.5 text-right font-semibold">Qtd</th>
            <th className="px-3 py-1.5 text-right font-semibold">Valor un.</th>
            <th className="px-3 py-1.5 text-right font-semibold">Total</th>
            {showDestination && <th className="px-3 py-1.5 font-semibold">Destino</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {lines.map((l, i) => (
            <tr key={i}>
              <td className="px-3 py-1.5 text-slate-800">{l.name}</td>
              <td className="px-3 py-1.5 text-right tabular-nums">{l.quantity}</td>
              <td className="px-3 py-1.5 text-right tabular-nums">{money(l.price)}</td>
              <td className="px-3 py-1.5 text-right font-semibold tabular-nums">{money(l.price * l.quantity)}</td>
              {showDestination && (
                <td className="px-3 py-1.5">
                  {l.restock === false
                    ? <Badge size="sm" color="danger">Descartado</Badge>
                    : <Badge size="sm" color="success">Voltou ao estoque</Badge>}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface Props { row: HistoryRow; tenant: OrderReceiptTenant | null; onClose: () => void }

/** Janela com tudo que aconteceu num registro do histórico: quem fez, quando, o que voltou, o que levou e como o dinheiro foi tratado. */
export default function ReturnHistoryDetail({ row, tenant, onClose }: Props) {
  const text = useMemo(() => receiptText(tenant, row), [tenant, row]);
  const ex = row.exchange;
  const st = row.settlement;
  const isCancel = row.kind === "cancellation";
  const discarded = row.returned.filter((l) => l.restock === false).reduce((s, l) => s + l.quantity, 0);
  const restocked = row.returned.filter((l) => l.restock !== false).reduce((s, l) => s + l.quantity, 0);
  const newNet = ex ? Math.max(0, ex.items.reduce((s, l) => s + l.price * l.quantity, 0) - ex.discount) : 0;

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={`${kindLabel(row.kind)} · Pedido ${orderNo(row.order_id)}`}
      subtitle={`${fullDate(row.created_at)} · por ${row.created_by || "usuário não identificado"}`}
      footer={<ModalFooter><Button variant="outline" onClick={onClose}>Fechar</Button></ModalFooter>}
    >
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-4">
          <Fact label="Data e hora" value={fullDate(row.created_at)} />
          <Fact label={isCancel ? "Cancelado por" : "Registrado por"} value={row.created_by} />
          <Fact label="Cliente" value={row.customer_name || "Balcão"} />
          <Fact label="Compra original" value={dayOnly(row.purchased_at)} />
        </div>

        {row.reason && (
          <Section title="Motivo">
            <p className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700">{row.reason}</p>
          </Section>
        )}

        <Section title={isCancel ? "Produtos da compra cancelada" : "O que voltou"}>
          <ItemsTable lines={row.returned} showDestination={!isCancel} />
          {!isCancel && (
            <p className="text-[11px] text-slate-500">
              {restocked > 0 && `${restocked} un. voltaram ao estoque`}{restocked > 0 && discarded > 0 && " · "}{discarded > 0 && `${discarded} un. descartadas (não voltam ao estoque)`}
            </p>
          )}
        </Section>

        {ex && (
          <Section title={`O que o cliente levou na troca · venda ${orderNo(ex.order_id)}`}>
            <ItemsTable lines={ex.items} />
          </Section>
        )}

        <Section title="Como ficou com o cliente">
          <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white px-3">
            {isCancel ? (
              <>
                <Row label="Valor cancelado" value={money(row.returned_total)} />
                <Row label="Forma de pagamento da compra" value={row.cancellation?.payment_text || "Não informada"} />
                <Row label="Estoque" value="Os produtos voltaram ao estoque" tone="muted" />
                <Row label="Caixa" value="Venda retirada do fluxo de caixa (estorno)" tone="muted" />
              </>
            ) : (
              <>
                <Row label="Valor devolvido (pelo preço pago)" value={money(row.returned_total)} />
                {ex && (
                  <>
                    {ex.discount > 0 && <Row label="Desconto dado nos produtos novos" value={`- ${money(ex.discount)}`} />}
                    <Row label="Valor dos produtos novos" value={money(newNet)} />
                    <Row label="Abatido da devolução" value={money(st?.offset ?? 0)} />
                    {ex.difference > 0.009 ? (
                      <>
                        <Row label="Cliente pagou a diferença" value={money(ex.paid || ex.difference)} tone="good" />
                        {ex.payment_text && <Row label="Forma de pagamento da diferença" value={ex.payment_text} />}
                        {ex.change > 0 && <Row label="Troco entregue ao cliente" value={money(ex.change)} />}
                      </>
                    ) : ex.difference < -0.009 ? null : (
                      <Row label="Resultado" value="Troca equivalente, sem diferença" />
                    )}
                  </>
                )}
                {st && st.remainder > 0.009 && (
                  st.credit ? (
                    <Row label={ex ? "Sobra para o cliente: virou crédito na loja" : "Virou crédito na loja"} value={money(st.credit.amount)} tone="info" />
                  ) : (
                    <Row label={ex ? "Sobra para o cliente: devolvida em dinheiro" : "Devolvido ao cliente em dinheiro"} value={money(st.money_back)} tone="good" />
                  )
                )}
                {st?.credit && (
                  <Row label="Saldo atual desse crédito" value={`${money(st.credit.balance)}${st.credit.status === "used" ? " (já utilizado)" : ""}`} />
                )}
                {st?.cash_entry && (
                  <Row label="Lançamento no financeiro" value={`Saída de ${money(st.cash_entry.amount)} em ${dayOnly(st.cash_entry.date)}`} tone="muted" />
                )}
              </>
            )}
          </div>
        </Section>

        <OrderReceiptActions text={text} title={receiptTitle(row)} whatsapp={receiptWhatsapp(row)} />
      </div>
    </Modal>
  );
}
