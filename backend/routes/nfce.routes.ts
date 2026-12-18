import { Router } from "express";

import {
  getNfceByOrder,
  getNfceDocument,
  updateNfceDocument,
  fiscalCheckForOrder,
  emitNfceForOrder,
  emitNfceAvulsa,
  retryNfce,
  retryNfceBatch,
  deleteNfce,
  cancelNfce,
  downloadDanfe,
  downloadCupom,
  downloadNfceXml,
  downloadNfceXmlBatch,
  downloadDanfeBatch,
  listNfce,
  sendNfceWhatsapp,
  sendNfceEmail,
  emitNfceAsProduction,
  getCupomText,
  tokenStatusHandler,
  tokenWarmupHandler,
} from "../controllers/nfce.controller";
import { authenticateToken } from "../middlewares/auth.middleware";

const router = Router();

router.use(authenticateToken);

router.get("/", listNfce);
router.get("/token/status", tokenStatusHandler);
router.post("/token/warmup", tokenWarmupHandler);
router.post("/avulsa", emitNfceAvulsa);
router.post("/retry-batch", retryNfceBatch);
router.get("/xml-batch", downloadNfceXmlBatch);
router.get("/danfe-batch", downloadDanfeBatch);
router.get("/:orderId/fiscal-check", fiscalCheckForOrder);
router.get("/:orderId/document", getNfceDocument);
router.put("/:orderId/document", updateNfceDocument);
router.get("/:orderId", getNfceByOrder);
router.post("/:orderId/emit", emitNfceForOrder);
router.post("/:orderId/retry", retryNfce);
router.post("/:orderId/cancel", cancelNfce);
router.delete("/:orderId", deleteNfce);
router.get("/:orderId/danfe", downloadDanfe);
router.get("/:orderId/cupom", downloadCupom);
router.get("/:orderId/cupom-text", getCupomText);
router.get("/:orderId/xml", downloadNfceXml);
router.post("/:orderId/send-whatsapp", sendNfceWhatsapp);
router.post("/:orderId/send-email", sendNfceEmail);
router.post("/:orderId/emit-production", emitNfceAsProduction);

export default router;
