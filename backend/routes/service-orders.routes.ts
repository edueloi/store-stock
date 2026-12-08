import { Router } from "express";
import {
  listServiceOrders,
  getServiceOrderById,
  createServiceOrder,
  updateServiceOrder,
  updateChecklist,
  updateServiceOrderStatus,
  addServiceOrderPart,
  updateServiceOrderPart,
  updateServiceOrderPartNote,
  removeServiceOrderPart,
  attachServiceOrderPhoto,
  deleteServiceOrderPhoto,
  invoiceServiceOrder,
  createServiceOrderReceivable,
  recordServiceOrderDeposit,
  deleteServiceOrder,
  bulkDeleteServiceOrders,
  setServiceOrderPartExecuted,
} from "../controllers/service-orders.controller";
import { authenticateToken } from "../middlewares/auth.middleware";
import { requireMenuPermission } from "../middlewares/menu-permission.middleware";
import { restrictServiceOrdersToOwn } from "../utils/own-scope";
import { serviceOrderEmailStatus, sendServiceOrderEmail } from "../controllers/document-email.controller";

const router = Router();

router.use(authenticateToken);
router.use(requireMenuPermission("ordens_servico"));
router.use(restrictServiceOrdersToOwn);

router.get("/", listServiceOrders);
router.get("/:id", getServiceOrderById);
router.get("/:id/email-status", serviceOrderEmailStatus);
router.post("/:id/send-email", sendServiceOrderEmail);
router.post("/", createServiceOrder);
router.put("/:id", updateServiceOrder);
router.put("/:id/checklist", updateChecklist);
router.put("/:id/status", updateServiceOrderStatus);
router.post("/:id/parts", addServiceOrderPart);
router.put("/:id/parts/:partId/executed", setServiceOrderPartExecuted);
router.put("/:id/parts/:partId/note", updateServiceOrderPartNote);
router.put("/:id/parts/:partId", updateServiceOrderPart);
router.delete("/:id/parts/:partId", removeServiceOrderPart);
router.post("/:id/photos", attachServiceOrderPhoto);
router.delete("/:id/photos/:photoId", deleteServiceOrderPhoto);
router.post("/:id/faturar", invoiceServiceOrder);
router.post("/:id/deposit", recordServiceOrderDeposit);
router.post("/:id/receivable", createServiceOrderReceivable);
router.delete("/bulk", bulkDeleteServiceOrders);
router.delete("/:id", deleteServiceOrder);

export default router;
