import { useMemo } from "react";
import { Alert, Button, Modal, ModalFooter } from "../ui";
import { buildCancellationReceiptText, type CancellationReceiptData, type OrderReceiptTenant } from "../../lib/thermalReceipt";
import OrderReceiptActions from "./OrderReceiptActions";

const money = (v: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v);

/** Resposta do POST /api/orders/:id/cancel (campo `receipt`) → dados do comprovante. */
export function cancellationReceiptFromApi(r: any): CancellationReceiptData | null {
  if (!r || !Number.isFinite(Number(r.order_id))) return null;
  return {
    orderId: Number(r.order_id),
    createdAt: r.created_at,
    cancelledAt: r.cancelled_at,
    cancelledBy: r.cancelled_by,
    reason: r.cancel_reason,
    customerName: r.customer_name,
    customerPhone: r.customer_phone,
    paymentMethod: r.payment_method,
    total: Number(r.total_amount) || 0,
    items: Array.isArray(r.items) ? r.items : [],
  };
}

interface Props {
  data: CancellationReceiptData;
  tenant: OrderReceiptTenant | null;
  onClose: () => void;
}

export default function CancellationReceiptModal({ data, tenant, onClose }: Props) {
  const text = useMemo(() => buildCancellationReceiptText(tenant, data), [tenant, data]);
  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title="Cancelamento registrado"
      subtitle={`#${String(data.orderId).padStart(6, "0")} · ${money(data.total)}`}
      footer={<ModalFooter><Button onClick={onClose}>Fechar</Button></ModalFooter>}
    >
      <div className="space-y-3">
        <Alert variant="success">Compra cancelada. Estoque e caixa foram revertidos.</Alert>
        <OrderReceiptActions
          text={text}
          title="Comprovante de cancelamento"
          whatsapp={{ orderId: data.orderId, kind: "cancellation", phone: data.customerPhone }}
        />
      </div>
    </Modal>
  );
}
