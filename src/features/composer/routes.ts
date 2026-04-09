import { Router } from "express";
import type { Response } from "express";
import { authMiddleware } from "../../middleware/auth.js";
import type { AuthRequest } from "../../types/index.js";
import * as composerService from "./services.js";

const router = Router();

/**
 * @swagger
 * /compose/product/{product_id}:
 *   get:
 *     tags: [Composer]
 *     summary: Composite product page via DAG (product, category, reviews, inventory, related)
 *     parameters:
 *       - in: path
 *         name: product_id
 *         required: true
 *         schema: { type: integer }
 *     responses:
 *       200: { description: Composite data with cost analysis }
 *       404: { description: Product not found }
 */
router.get("/product/:product_id", async (req, res) => {
  const result = await composerService.composeProductDetail(parseInt(req.params.product_id as string));
  res.status(result.status).json(result);
});

/**
 * @swagger
 * /compose/execute:
 *   post:
 *     tags: [Composer]
 *     summary: Execute a named composition
 *     security: [{ BearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [composition, input]
 *             properties:
 *               composition: { type: string, example: productDetail }
 *               input: { type: object, example: { productId: 1 } }
 *     responses:
 *       200: { description: Composition result }
 *       400: { description: Unknown composition }
 */
router.post("/execute", authMiddleware, async (req: AuthRequest, res: Response) => {
  const result = await composerService.executeComposition(req.body.composition, req.body.input || {});
  res.status(result.status).json(result);
});

/**
 * @swagger
 * /compose/registry:
 *   get:
 *     tags: [Composer]
 *     summary: List available functions and compositions
 *     responses:
 *       200: { description: Registry info }
 */
router.get("/registry", (_req, res) => {
  res.status(200).json(composerService.getRegistry());
});

export default router;
