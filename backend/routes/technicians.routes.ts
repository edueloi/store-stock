import { Router } from "express";
import {
  listTechnicians,
  createTechnician,
  updateTechnician,
  deleteTechnician,
} from "../controllers/technicians.controller";
import { blockWritesWhenRestricted } from "../utils/own-scope";
import { authenticateToken } from "../middlewares/auth.middleware";

const router = Router();
router.use(authenticateToken);
router.use(blockWritesWhenRestricted);

router.get("/",       listTechnicians);
router.post("/",       createTechnician);
router.put("/:id",     updateTechnician);
router.delete("/:id",  deleteTechnician);

export default router;
