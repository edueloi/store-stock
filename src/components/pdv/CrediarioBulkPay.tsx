import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import PaymentSegmentsEditor, { newPaymentSegment, type PaymentSegment } from "../PaymentSegmentsEditor";
import { Button } from "../ui/Button";
import { Checkbox } from "../ui/Checkbox";
import type { DebtPaymentReceipt } from "../../lib/thermalReceipt";

export interface BulkDebt {
  id: number;
  description: string;
  amount: number | string;
  amount_paid: number | string;
  status: string;
  created_at?: string;
}

interface Props {
  customer: { id: number; name: string };
  debts: BulkDebt[];
  token: string;
  cardFees: Record<string, number[]>;
  maxInstallments: number;
  enabledBrands: Record<string, boolean>;
  /** Rótulos das formas de pagamento para o comprovante (ex.: money → Dinheiro). */
  pmLabel: Record<string, string>;
  /** Chamado a cada baixa feita (inclusive parcial): o PDV mostra o comprovante e recarrega as dívidas.
   *  `notice` vem quando o lote parou no meio; a tela-mãe o guarda e devolve em `notice`, porque recarregar desmonta este painel. */
  onPaid: (receipt: DebtPaymentReceipt, allPaid: boolean, notice?: string) => void;
  notice?: string;
  onCancel: () => void;
  /** Outra baixa do crediário em andamento na tela (evita duas ao mesmo tempo). */
  busy?: boolean;
}

const cents = (value: number | string) => Math.round(Number(value) * 100);
const money = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const remainingCents = (debt: BulkDebt) => cents(debt.amount) - cents(debt.amount_paid);

/**
 * Receber várias dívidas do crediário de uma vez no PDV, como já existe na tela do cliente:
 * marca as dívidas, informa a(s) forma(s) de pagamento uma única vez e o valor recebido é
 * distribuído em ordem (da mais antiga para a mais nova). Cada dívida recebe a sua baixa pelo
 * mesmo endpoint da baixa individual, então financeiro, caixa e saldo seguem as mesmas regras.
 */
export default function CrediarioBulkPay({ customer, debts, token, cardFees, maxInstallments, enabledBrands, pmLabel, onPaid, notice, onCancel, busy = false }: Props) {
  const open = useMemo(
    () => debts
      .filter(d => d.status === "open" && remainingCents(d) > 0)
      .sort((a, b) => (a.created_at ?? "").localeCompare(b.created_at ?? "") || a.id - b.id),
    [debts],
  );
  const [selected, setSelected] = useState<Set<number>>(() => new Set(open.map(d => d.id)));
  const [segments, setSegments] = useState<PaymentSegment[]>(() => [newPaymentSegment((open.reduce((s, d) => s + remainingCents(d), 0) / 100).toFixed(2))]);
  const [paying, setPaying] = useState(false), [error, setError] = useState("");
  const inFlight = useRef(false);

  // Depois de uma baixa (ou recarga), some da seleção o que já foi quitado.
  useEffect(() => {
    setSelected(prev => {
      const ids = new Set(open.map(d => d.id));
      const next = new Set([...prev].filter(id => ids.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [open]);

  const chosen = open.filter(d => selected.has(d.id));
  const totalCents = chosen.reduce((sum, d) => sum + remainingCents(d), 0);
  const receivedCents = segments.reduce((sum, s) => sum + Math.round((Number(s.amount) || 0) * 100), 0);

  // Enquanto o operador não mexeu no valor (uma forma só, igual ao total anterior), ele acompanha a seleção.
  const lastAuto = useRef(totalCents);
  useEffect(() => {
    const previous = lastAuto.current; // lido agora: o updater abaixo roda depois, quando a ref já mudou
    setSegments(current => {
      if (current.length === 1 && (current[0].amount === "" || Math.round((Number(current[0].amount) || 0) * 100) === previous)) {
        return [{ ...current[0], amount: totalCents > 0 ? (totalCents / 100).toFixed(2) : "" }];
      }
      return current;
    });
    lastAuto.current = totalCents;
  }, [totalCents]);

  const toggle = (id: number, on: boolean) => { setSelected(prev => { const next = new Set(prev); if (on) next.add(id); else next.delete(id); return next; }); setError(""); };
  const toggleAll = (on: boolean) => { setSelected(on ? new Set(open.map(d => d.id)) : new Set()); setError(""); };

  async function pay() {
    if (inFlight.current || busy) return;
    if (!chosen.length) { setError("Marque ao menos uma dívida."); return; }
    const payments = segments
      .filter(s => (Number(s.amount) || 0) > 0)
      .map(s => ({ method: s.method, brand: s.cardBrand, installments: s.installments, cents: Math.round(Number(s.amount) * 100) }));
    if (!payments.length) { setError("Informe ao menos uma forma de pagamento."); return; }
    const received = payments.reduce((sum, p) => sum + p.cents, 0);
    if (received > totalCents) { setError(`O valor recebido (${money(received / 100)}) é maior que o total das dívidas marcadas (${money(totalCents / 100)}).`); return; }

    // Distribui o recebido em ordem pelas dívidas marcadas, consumindo as formas de pagamento na sequência.
    let left = received;
    const plan: { debt: BulkDebt; payments: { method: string; brand: string; installments: number; amount: number }[] }[] = [];
    for (const debt of chosen) {
      if (left <= 0) break;
      let need = Math.min(remainingCents(debt), left);
      const part: { method: string; brand: string; installments: number; amount: number }[] = [];
      for (const p of payments) {
        if (need <= 0) break;
        if (p.cents <= 0) continue;
        const take = Math.min(p.cents, need);
        part.push({ method: p.method, brand: p.brand, installments: p.installments, amount: take / 100 });
        p.cents -= take; need -= take; left -= take;
      }
      if (part.length) plan.push({ debt, payments: part });
    }

    inFlight.current = true; setPaying(true); setError("");
    const done: { debt: BulkDebt; result: { payments: { amount: number | string; payment_method: string }[] } }[] = [];
    let failure = "";
    try {
      for (const step of plan) {
        const res = await fetch(`/api/customers/${customer.id}/debts/${step.debt.id}/pay-multi`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ payments: step.payments, expected_remaining: remainingCents(step.debt) / 100 }),
        });
        if (!res.ok) { failure = ((await res.json().catch(() => ({}))) as { error?: string }).error || "Erro ao registrar pagamento."; break; }
        done.push({ debt: step.debt, result: await res.json() });
      }
    } catch { failure = "Sem conexão com o servidor. Confira o que já foi baixado antes de tentar de novo."; }
    finally { inFlight.current = false; setPaying(false); }

    if (done.length) {
      const byMethod = new Map<string, number>();
      for (const { result } of done) for (const p of result.payments) {
        if (p.payment_method === "discount") continue;
        const label = pmLabel[p.payment_method] ?? p.payment_method;
        byMethod.set(label, (byMethod.get(label) ?? 0) + Number(p.amount));
      }
      const list = [...byMethod].map(([method, amount]) => ({ method, amount }));
      const paidTotal = list.reduce((sum, p) => sum + p.amount, 0);
      const stopped = failure && `Foram baixadas ${done.length} de ${plan.length} dívidas. ${failure.replace(/\.?\s*$/, ".")} Confira o saldo atualizado antes de repetir.`;
      onPaid({
        customerName: customer.name,
        debtDescription: done.length === 1 ? done[0].debt.description : `${done.length} dívidas do crediário`,
        installmentNumber: 0, installmentsTotal: 0,
        payments: list, paymentMethod: list[0]?.method ?? "Não informada", amount: paidTotal,
        remainingBalance: Math.max(0, (totalCents - Math.round(paidTotal * 100)) / 100),
        paidAt: new Date(),
      }, !failure && done.length === plan.length, stopped || undefined);
    }
    if (failure && !done.length) setError(failure);
  }

  if (!open.length) return <div className="space-y-3"><Button variant="ghost" size="sm" iconLeft={<ArrowLeft size={14} />} onClick={onCancel}>Voltar</Button><p className="py-8 text-center text-[11px] font-semibold text-emerald-600">Sem dívidas em aberto ✓</p></div>;

  const allOn = selected.size === open.length;
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <Button variant="ghost" size="sm" iconLeft={<ArrowLeft size={14} />} onClick={onCancel}>Voltar</Button>
        <p className="text-[12px] font-semibold text-slate-800">Receber várias dívidas</p>
      </div>

      <div className="overflow-hidden rounded-lg border border-slate-200">
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2">
          <Checkbox checked={allOn} indeterminate={selected.size > 0 && !allOn} onChange={toggleAll} label={`Marcar todas (${open.length})`} />
          <span className="text-[11px] font-semibold text-slate-500">{selected.size} marcada{selected.size === 1 ? "" : "s"}</span>
        </div>
        <ul className="max-h-60 divide-y divide-slate-100 overflow-y-auto">
          {open.map(d => (
            <li key={d.id} className="flex items-center justify-between gap-2 px-3 py-2">
              <Checkbox checked={selected.has(d.id)} onChange={on => toggle(d.id, on)} label={d.description}
                description={d.created_at ? new Date(d.created_at).toLocaleDateString("pt-BR") : undefined} />
              <span className="shrink-0 font-mono text-[11px] font-semibold text-slate-800">{money(remainingCents(d) / 100)}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="flex items-center justify-between rounded-lg bg-slate-900 px-3 py-2.5 text-white">
        <span className="text-[11px] font-semibold">Total marcado</span>
        <span className="font-mono text-[14px] font-bold">{money(totalCents / 100)}</span>
      </div>

      <PaymentSegmentsEditor segments={segments} onChange={setSegments} cardFees={cardFees} maxInstallments={maxInstallments}
        enabledBrands={enabledBrands} totalToPay={totalCents / 100} allowPartial />

      {(error || notice) && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-2 text-[11px] font-semibold text-red-700">{error || notice}</p>}
      <Button variant="success" size="lg" fullWidth onClick={() => void pay()} loading={paying} disabled={busy || paying || !chosen.length || receivedCents <= 0}>
        Confirmar pagamento de {money(receivedCents / 100)}
      </Button>
      {receivedCents > 0 && receivedCents < totalCents && <p className="text-center text-[10px] text-slate-500">O que sobrar continua em aberto, começando pela dívida mais antiga.</p>}
    </div>
  );
}
