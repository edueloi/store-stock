import type { OrderReturnResult } from "../../views/Dashboard/OrderReturnModal";
import type { ReturnReceiptData } from "../../lib/thermalReceipt";

/** Resultado de uma troca/devolução recém-registrada → dados do comprovante. */
export function returnReceiptFromResult(orderId: number, customerName: string | null | undefined, r: OrderReturnResult): ReturnReceiptData {
  return {
    orderId,
    createdAt: r.createdAt,
    customerName,
    reason: r.reason,
    returned: r.returned,
    refundMode: r.refundMode,
    exchange: r.exchange,
    exchangeDiscount: r.exchangeDiscount,
    exchangeOrderId: r.exchangeOrderId,
    difference: r.difference,
    toPay: r.toPay,
    change: r.change,
    payments: r.payments,
  };
}
