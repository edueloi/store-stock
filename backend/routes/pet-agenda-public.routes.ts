import { Router } from "express";

import {
  appointmentRateLimit, cancelPublicAppointment, createPublicAppointment, getIcon, getManifest, getPublicAppointment,
  getPublicAvailability, getPublicInfo, getPublicSlots,
} from "../controllers/pet-agenda-public.controller";

// Montado em /api/public/pet-agenda/:slug (sem autenticação).
const router = Router({ mergeParams: true });

router.get("/", getPublicInfo);
router.get("/availability", getPublicAvailability);
router.get("/slots", getPublicSlots);
router.get("/manifest.webmanifest", getManifest);
router.get("/icon/:size.png", getIcon);
router.post("/appointments", appointmentRateLimit, createPublicAppointment);
router.get("/appointments/:code", getPublicAppointment);
router.post("/appointments/:code/cancel", cancelPublicAppointment);

export default router;
