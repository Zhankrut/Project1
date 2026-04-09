import { Router } from "express";
import type { Response } from "express";
import { authMiddleware } from "../../middleware/auth.js";
import type { AuthRequest } from "../../types/index.js";
import * as adminService from "./services.js";

const router = Router();

/** @swagger
 * /admin/users:
 *   get:
 *     tags: [Admin]
 *     summary: Get all users
 *     security: [{ BearerAuth: [] }]
 *     responses:
 *       200: { description: Users }
 */
router.get("/users", authMiddleware, async (_req: AuthRequest, res: Response) => {
  const result = await adminService.getAllUsers();
  res.status(result.status).json(result);
});

/** @swagger
 * /admin/orders:
 *   get:
 *     tags: [Admin]
 *     summary: Get all orders
 *     security: [{ BearerAuth: [] }]
 *     responses:
 *       200: { description: Orders }
 */
router.get("/orders", authMiddleware, async (_req: AuthRequest, res: Response) => {
  const result = await adminService.getAllOrders();
  res.status(result.status).json(result);
});

/** @swagger
 * /admin/payments:
 *   get:
 *     tags: [Admin]
 *     summary: Get all payments
 *     security: [{ BearerAuth: [] }]
 *     responses:
 *       200: { description: Payments }
 */
router.get("/payments", authMiddleware, async (_req: AuthRequest, res: Response) => {
  const result = await adminService.getAllPayments();
  res.status(result.status).json(result);
});

/** @swagger
 * /admin/reports/sales:
 *   get:
 *     tags: [Admin]
 *     summary: Sales report
 *     security: [{ BearerAuth: [] }]
 *     responses:
 *       200: { description: Sales report }
 */
router.get("/reports/sales", authMiddleware, async (_req: AuthRequest, res: Response) => {
  const result = await adminService.getSalesReport();
  res.status(result.status).json(result);
});

export default router;
