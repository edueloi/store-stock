import { Router } from "express";
import {
  listTechnicians,
  createTechnician,
  updateTechnician,
  deleteTechnician,
  getTechnicianOverview,
} from "../controllers/technicians.controller";
import { blockWritesWhenRestricted } from "../utils/own-scope";
import { authenticateToken } from "../middlewares/auth.middleware";

const router = Router();
router.use(authenticateToken);
router.use(blockWritesWhenRestricted);

router.get("/",       listTechnicians);
router.get("/:id/overview", getTechnicianOverview);
router.post("/",       createTechnician);
router.put("/:id",     updateTechnician);
router.delete("/:id",  deleteTechnician);

export default router;
