import { Router } from "express";

import {
  closeDay, createAdminAppointment, notifyAppointmentNow, previewMessage, reopenDay, createPet, createProfessional, createService, createTimeOff, deleteAppointment, deletePet,
  deleteProfessional, deleteService, deleteTimeOff, getPet, getSettings, getSlots, getSummary, listAppointments,
  listPets, listProfessionals, listServices, listTimeOff, updateAppointment, updatePet, updateProfessional,
  updateService, updateSettings,
} from "../controllers/pet-agenda.controller";
import { authenticateToken } from "../middlewares/auth.middleware";
import { requireTenantFeature } from "../middlewares/feature-flag.middleware";
import { requireMenuPermission } from "../middlewares/menu-permission.middleware";

const router = Router();

router.use(authenticateToken);
router.use(requireTenantFeature("pet_enabled"));
router.use(requireMenuPermission("agenda_pet"));

router.get("/settings", getSettings);
router.put("/settings", updateSettings);

router.get("/services", listServices);
router.post("/services", createService);
router.put("/services/:id", updateService);
router.delete("/services/:id", deleteService);

router.get("/professionals", listProfessionals);
router.post("/professionals", createProfessional);
router.put("/professionals/:id", updateProfessional);
router.delete("/professionals/:id", deleteProfessional);

router.get("/time-off", listTimeOff);
router.post("/time-off/day", closeDay);
router.delete("/time-off/day", reopenDay);
router.post("/time-off", createTimeOff);
router.delete("/time-off/:id", deleteTimeOff);

router.get("/slots", getSlots);
router.get("/summary", getSummary);

router.get("/appointments", listAppointments);
router.post("/appointments", createAdminAppointment);
router.patch("/appointments/:id", updateAppointment);
router.delete("/appointments/:id", deleteAppointment);
router.post("/appointments/:id/notify", notifyAppointmentNow);
router.get("/messages/preview", previewMessage);

router.get("/pets", listPets);
router.post("/pets", createPet);
router.get("/pets/:id", getPet);
router.put("/pets/:id", updatePet);
router.delete("/pets/:id", deletePet);

export default router;
