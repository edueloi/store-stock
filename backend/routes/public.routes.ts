import { Router } from "express";

import { checkout, getPublicCheckoutOptions, getPublicStore, lookupPublicCompany, lookupPublicCustomerRecognition, requestStoreOrder, reserveStoreCart, createTableOrder, createMenuOrder, quoteMenuDelivery, lookupMenuCustomer } from "../controllers/public.controller";
import { createQuoteRequest, getQuoteRequestCatalog } from "../controllers/quote-request.controller";
import { approveQuoteByToken, getQuoteByApprovalToken } from "../controllers/quote-approval.controller";
import { completeStoreCheckout, storeCheckoutDetails, storeCheckoutReceipt, storePostalAddress, limitStoreCheckout } from "../controllers/store-checkout.controller";
import { limitStoreTrack, trackStoreEvent } from "../controllers/store-traffic.controller";

const router = Router();

router.get("/store", getPublicStore);
router.get("/store/:slug", getPublicStore);
router.post("/track", limitStoreTrack, trackStoreEvent);
router.post("/checkout", checkout);
router.post("/store-checkout", limitStoreCheckout, completeStoreCheckout);
router.post("/store-checkout/details", limitStoreCheckout, storeCheckoutDetails);
router.post("/store-checkout/receipt", limitStoreCheckout, storeCheckoutReceipt);
router.get("/postal-address/:cep", limitStoreCheckout, storePostalAddress);
router.post("/checkout-options", getPublicCheckoutOptions);
router.post("/company", lookupPublicCompany);
router.post("/customer-recognition", lookupPublicCustomerRecognition);
router.post("/reservations", reserveStoreCart);
router.post("/table-order", limitStoreCheckout, createTableOrder);
router.post("/menu-order", limitStoreCheckout, createMenuOrder);
router.post("/menu-quote", limitStoreCheckout, quoteMenuDelivery);
router.post("/menu-customer", limitStoreCheckout, lookupMenuCustomer);
router.post("/order-request", requestStoreOrder);

router.get("/store/:slug/quote-catalog", getQuoteRequestCatalog);
router.post("/store/:slug/quote-request", createQuoteRequest);

router.get("/quotes/:token", getQuoteByApprovalToken);
router.post("/quotes/:token/approve", approveQuoteByToken);

export default router;
