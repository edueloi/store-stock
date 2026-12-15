import { Router } from "express";

import { getStorefrontDashboard } from "../controllers/store-dashboard.controller";
import { getStoreTraffic } from "../controllers/store-traffic.controller";
import { authenticateToken } from "../middlewares/auth.middleware";

const router = Router();
router.use(authenticateToken);
router.get("/", getStorefrontDashboard);
router.get("/traffic", getStoreTraffic);

export default router;
