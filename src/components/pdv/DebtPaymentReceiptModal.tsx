import { useState } from "react";
import { CheckCircle2, Printer } from "lucide-react";
import { buildDebtPaymentReceiptText, printThermalText, type DebtPaymentReceipt, type ReceiptTenantInfo } from "../../lib/thermalReceipt";
import { Button } from "../ui/Button";
import { Modal, ModalFooter } from "../ui/Modal";

const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

interface Props {
  receipt: DebtPaymentReceipt;
  tenant: ReceiptTenantInfo;
  onClose: () => void;
}

export default function DebtPaymentReceiptModal({ receipt, tenant, onClose }: Props) {
  const [printing, setPrinting] = useState(false);
  const [printError, setPrintError] = useState<string | null>(null);

  async function printReceipt() {
    setPrinting(true);
    setPrintError(null);
    try {
      const result = await printThermalText(buildDebtPaymentReceiptText(tenant, receipt), "Recibo de crediário");
      if (!result.ok) setPrintError(result.error || "Falha ao imprimir o comprovante.");
    } catch {
      setPrintError("Falha ao imprimir o comprovante.");
    } finally {
      setPrinting(false);
    }
  }

  return (
    <Modal isOpen onClose={onClose} title="Pagamento confirmado" size="sm" zIndex={530}>
      <div className="flex items-start gap-3">
        <CheckCircle2 aria-hidden="true" className="mt-0.5 shrink-0 text-emerald-600" size={22} />
        <div className="min-w-0 break-words">
          <p className="text-sm font-semibold text-slate-900">{receipt.customerName}</p>
          <p className="text-xs text-slate-600">
            {receipt.debtDescription}{receipt.installmentNumber > 0 && ` · Parcela ${receipt.installmentNumber}/${receipt.installmentsTotal}`}
          </p>
        </div>
      </div>
      <dl className="mt-4 space-y-2 rounded-lg bg-slate-50 p-3 text-sm">
        <div className="flex justify-between gap-2"><dt>Valor recebido</dt><dd className="font-semibold">{currency.format(receipt.amount)}</dd></div>
        <div className="flex justify-between gap-2">
          <dt>Saldo do crediário</dt>
          <dd className="font-semibold">{receipt.remainingBalance > 0 ? currency.format(receipt.remainingBalance) : "Quitado"}</dd>
        </div>
      </dl>
      {printError && <p role="alert" className="mt-3 text-sm text-red-700">{printError} O pagamento já foi registrado.</p>}
      <ModalFooter>
        <Button variant="outline" onClick={onClose}>Concluir</Button>
        <Button iconLeft={<Printer size={15} />} loading={printing} onClick={printReceipt}>Imprimir comprovante</Button>
      </ModalFooter>
    </Modal>
  );
}
