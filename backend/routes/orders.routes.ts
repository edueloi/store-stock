import { Router } from "express";

import {
  getOrderById,
  getOrderActions,
  listOrders,
  searchOrders,
  updateOrderStatus,
  updatePendingStorefrontOrder,
  updateOrderDocument,
  cancelOrder,
  deleteOrder,
  bulkDeleteOrders,
  createOrderReturn,
  listOrderReturns,
  getOrderReturnPricing,
} from "../controllers/orders.controller";
import { sendOrderReceiptWhatsapp, listReturnsHistory } from "../controllers/order-receipt.controller";
import { authenticateToken } from "../middlewares/auth.middleware";
import {getOrderShippingLabel,downloadOrderShippingLabel} from "../controllers/order-shipping-label.controller";

const router = Router();

router.use(authenticateToken);

router.get("/", listOrders);
router.get("/search", searchOrders);
router.get("/returns/history", listReturnsHistory);
router.delete("/bulk", bulkDeleteOrders);
router.get("/:id/actions", getOrderActions);
router.get("/:id", getOrderById);
router.get("/:id/shipping-label",getOrderShippingLabel);
router.post("/:id/shipping-label",downloadOrderShippingLabel);
router.put("/:id/status", updateOrderStatus);
router.put("/:id/pending-edit", updatePendingStorefrontOrder);
router.put("/:id/document", updateOrderDocument);
router.post("/:id/cancel", cancelOrder);
router.get("/:id/returns", listOrderReturns);
router.get("/:id/return-pricing", getOrderReturnPricing);
router.post("/:id/returns", createOrderReturn);
router.post("/:id/receipt-whatsapp", sendOrderReceiptWhatsapp);
router.delete("/:id", deleteOrder);

export default router;
