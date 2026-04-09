import { Router } from "express";
import type { Response } from "express";
import { authMiddleware } from "../../middleware/auth.js";
import type { AuthRequest } from "../../types/index.js";
import * as categoryService from "./services.js";

const router = Router();

/**
 * @swagger
 * /categories:
 *   post:
 *     tags: [Category]
 *     summary: Create a new category
 *     security: [{ BearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               categoryName: { type: string, example: electronics }
 *     responses:
 *       200: { description: Category created }
 */
router.post("/", authMiddleware, async (req: AuthRequest, res: Response) => {
  const result = await categoryService.createCategory(req.body.categoryName);
  res.status(result.status).json(result);
});

/**
 * @swagger
 * /categories:
 *   get:
 *     tags: [Category]
 *     summary: Get all categories (cached)
 *     responses:
 *       200: { description: List of categories }
 */
router.get("/", async (_req, res) => {
  const result = await categoryService.getAllCategories();
  res.status(result.status).json(result);
});

/**
 * @swagger
 * /categories/{category_id}:
 *   get:
 *     tags: [Category]
 *     summary: Get category by ID (cached)
 *     parameters:
 *       - in: path
 *         name: category_id
 *         required: true
 *         schema: { type: integer }
 *     responses:
 *       200: { description: Category details }
 *       404: { description: Not found }
 */
router.get("/:category_id", async (req, res) => {
  const result = await categoryService.getCategoryById(parseInt(req.params.category_id as string));
  res.status(result.status).json(result);
});

/**
 * @swagger
 * /categories/{category_id}:
 *   put:
 *     tags: [Category]
 *     summary: Update category
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: category_id
 *         required: true
 *         schema: { type: integer }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               categoryName: { type: string }
 *     responses:
 *       200: { description: Updated }
 */
router.put("/:category_id", authMiddleware, async (req: AuthRequest, res: Response) => {
  const result = await categoryService.updateCategory(parseInt(req.params.category_id as string), req.body.categoryName);
  res.status(result.status).json(result);
});

/**
 * @swagger
 * /categories/{category_id}:
 *   delete:
 *     tags: [Category]
 *     summary: Delete category
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: category_id
 *         required: true
 *         schema: { type: integer }
 *     responses:
 *       200: { description: Deleted }
 */
router.delete("/:category_id", authMiddleware, async (req: AuthRequest, res: Response) => {
  const result = await categoryService.deleteCategory(parseInt(req.params.category_id as string));
  res.status(result.status).json(result);
});

export default router;
