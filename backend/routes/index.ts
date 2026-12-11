import path from "path";

import type { Express } from "express";
import express from "express";

import accountsPayableRoutes from "./accounts-payable.routes";
import accountsReceivableRoutes from "./accounts-receivable.routes";
import authRoutes from "./auth.routes";
import categoriesRoutes from "./categories.routes";
import customersRoutes from "./customers.routes";
import internalSyncRoutes from "./internal-sync.routes";
import { graficaSyncNotifier } from "../services/grafica-sync-notify";
import financeRoutes from "./finance.routes";
import ordersRoutes from "./orders.routes";
import productsRoutes from "./products.routes";
import publicRoutes from "./public.routes";
import salesRoutes from "./sales.routes";
import statsRoutes from "./stats.routes";
import suppliersRoutes from "./suppliers.routes";
import superAdminRoutes from "./super-admin.routes";
import tenantRoutes from "./tenant.routes";
import uploadRoutes from "./upload.routes";
import preferencesRoutes from "./preferences.routes";
import quotesRoutes from "./quotes.routes";
import { authenticateToken } from "../middlewares/auth.middleware";
import { getOwnScope } from "../utils/own-scope";
import sellersRoutes from "./sellers.routes";
import techniciansRoutes from "./technicians.routes";
import serviceCommissionsRoutes from "./service-commissions.routes";
import goalsRoutes from "./goals.routes";
import servicesRoutes from "./services.routes";
import teamRoutes from "./team.routes";
import loyaltyRoutes from "./loyalty.routes";
import terminalRoutes from "./terminal.routes";
import serviceOrdersRoutes from "./service-orders.routes";
import nfceRoutes from "./nfce.routes";
import nfeRoutes from "./nfe.routes";
import nfseRoutes from "./nfse.routes";
import whatsappRoutes from "./whatsapp.routes";
import consignmentsRoutes from "./consignments.routes";
import cashSessionsRoutes from "./cash-sessions.routes";
import heldSalesRoutes from "./held-sales.routes";
import workflowRoutes from "./workflow.routes";
import financialReportsRoutes from "./financial-reports.routes";
import profileRoutes from "./profile.routes";
import desktopTerminalsRoutes from "./desktop-terminals.routes";
import printRoutes from "./print.routes";
import pushRoutes from "./push.routes";
import billingWebhookRoutes from "./billing-webhook.routes";
import externalApiRoutes from "./external-api.routes";
import storeDashboardRoutes from "./store-dashboard.routes";
import fiscalCodesRoutes from "./fiscal-codes.routes";
import affiliatesRoutes from "./affiliates.routes";
import affiliatesAdminRoutes from "./affiliates-admin.routes";
import affiliatesExternalRoutes from "./affiliates-external.routes";
import storeSignupRoutes from "./store-signup.routes";
import petAgendaRoutes from "./pet-agenda.routes";
import petAgendaPublicRoutes from "./pet-agenda-public.routes";

export function registerRoutes(app: Express) {
  // Serve uploaded images
  app.use("/uploads", express.static(path.join(process.cwd(), "public", "uploads")));

  // Serve desktop app installers (uploaded manually to public/downloads on the server)
  app.use("/downloads", express.static(path.join(process.cwd(), "public", "downloads")));

  // Programa de afiliados: rotas mais específicas antes das genéricas (/api/super-admin e /api/external).
  app.use("/api/affiliates", affiliatesRoutes);
  app.use("/api/super-admin/affiliates-admin", affiliatesAdminRoutes);
  app.use("/api/external/affiliates", affiliatesExternalRoutes);
  app.use("/api/store-signup", storeSignupRoutes);

  app.use("/api", graficaSyncNotifier); // avisa o grafica quando a loja ligada a ele muda
  app.use("/api/internal/sync", internalSyncRoutes); // grafica-system (token próprio, desligado sem SYNC_TOKEN)
  app.use("/api/public/pet-agenda/:slug", petAgendaPublicRoutes); // antes de /api/public (genérico)
  app.use("/api/public", publicRoutes);
  app.use("/api/auth", authRoutes);
  // Diz ao painel se o usuário logado está restrito às próprias O.S./comissões (técnico/vendedor com "ver só o meu").
  app.get("/api/me/scope", authenticateToken, async (req, res) => { res.json(await getOwnScope(req)); });
  app.use("/api/products", productsRoutes);
  app.use("/api/categories", categoriesRoutes);
  app.use("/api/orders", ordersRoutes);
  app.use("/api/customers", customersRoutes);
  app.use("/api/stats", statsRoutes);
  app.use("/api/sales", salesRoutes);
  app.use("/api/suppliers", suppliersRoutes);
  app.use("/api/finance", financeRoutes);
  app.use("/api/accounts-receivable", accountsReceivableRoutes);
  app.use("/api/accounts-payable", accountsPayableRoutes);
  app.use("/api/financial-reports", financialReportsRoutes);
  app.use("/api/profile", profileRoutes);
  app.use("/api/tenant", tenantRoutes);
  app.use("/api/upload", uploadRoutes);
  app.use("/api/preferences", preferencesRoutes);
  app.use("/api/quotes",   quotesRoutes);
  app.use("/api/sellers",  sellersRoutes);
  app.use("/api/technicians", techniciansRoutes);
  app.use("/api/service-commissions", serviceCommissionsRoutes);
  app.use("/api/goals",    goalsRoutes);
  app.use("/api/services",    servicesRoutes);
  app.use("/api/super-admin", superAdminRoutes);
  app.use("/api/team", teamRoutes);
  app.use("/api/loyalty", loyaltyRoutes);
  app.use("/api/terminals", terminalRoutes);
  app.use("/api/service-orders", serviceOrdersRoutes);
  app.use("/api/nfce", nfceRoutes);
  app.use("/api/nfe", nfeRoutes);
  app.use("/api/nfse", nfseRoutes);
  app.use("/api/whatsapp", whatsappRoutes);
  app.use("/api/consignments", consignmentsRoutes);
  app.use("/api/cash-sessions", cashSessionsRoutes);
  app.use("/api/held-sales", heldSalesRoutes);
  app.use("/api/workflow", workflowRoutes);
  app.use("/api/desktop-terminals", desktopTerminalsRoutes);
  app.use("/api/print", printRoutes);
  app.use("/api/push", pushRoutes);
  app.use("/api/billing", billingWebhookRoutes);
  app.use("/api/external", externalApiRoutes);
  app.use("/api/store-dashboard", storeDashboardRoutes);
  app.use("/api/fiscal-codes", fiscalCodesRoutes);
  app.use("/api/pet-agenda", petAgendaRoutes);
}
