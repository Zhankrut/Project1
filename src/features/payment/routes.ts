import { Router } from "express";
import type { Response } from "express";
import { authMiddleware } from "../../middleware/auth.js";
import type { AuthRequest } from "../../types/index.js";
import * as paymentService from "./services.js";
import logger from "@/utils/logger.js";
const router = Router();

/** @swagger
 * /payments/initiate:
 *   post:
 *     tags: [Payment]
 *     summary: Initiate payment
 *     security: [{ BearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [order_id, payment_method]
 *             properties:
 *               order_id: { type: integer }
 *               payment_method: { type: string, enum: [credit_card, debit_card, upi, net_banking, cod] }
 *     responses:
 *       200: { description: Initiated }
 */
router.post("/initiate", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const result = await paymentService.initiatePayment(req.user!.userId, req.body);
    res.status(result.status).json(result);
  } catch (error) {
    logger.error("Error in initiatePayment", error);
    res.status(500).json({ message: "Internal server error" });
  }
});

/** @swagger
 * /payments/confirm:
 *   post:
 *     tags: [Payment]
 *     summary: Confirm payment
 *     security: [{ BearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [payment_id]
 *             properties:
 *               payment_id: { type: integer }
 *     responses:
 *       200: { description: Confirmed }
 */
router.post("/confirm", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const result = await paymentService.confirmPayment(req.user!.userId, req.body.payment_id);
    res.status(result.status).json(result);
  } catch (error) {
    logger.error("Error in confirmPayment", error);
    res.status(500).json({ message: "Internal server error" });
  }
});

/** @swagger
 * /payments/{payment_id}:
 *   get:
 *     tags: [Payment]
 *     summary: Get payment by ID
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: payment_id
 *         required: true
 *         schema: { type: integer }
 *     responses:
 *       200: { description: Payment details }
 */
router.get("/:payment_id", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const result = await paymentService.getPaymentById(req.user!.userId, parseInt(req.params.payment_id as string));
    res.status(result.status).json(result);
  } catch (error) {
    logger.error("Error in getPaymentById", error);
    res.status(500).json({ message: "Internal server error" });
  }
});

/** @swagger
 * /payments/order/{order_id}:
 *   get:
 *     tags: [Payment]
 *     summary: Get payment for order
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: order_id
 *         required: true
 *         schema: { type: integer }
 *     responses:
 *       200: { description: Payments }
 */
router.get("/order/:order_id", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const result = await paymentService.getPaymentByOrder(req.user!.userId, parseInt(req.params.order_id as string));
    res.status(result.status).json(result);
  } catch (error) {
    logger.error("Error in getPaymentByOrder", error);
    res.status(500).json({ message: "Internal server error" });
  }
});

export default router;
