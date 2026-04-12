import { Router } from "express";
import type { Response } from "express";
import { authMiddleware } from "../../middleware/auth.js";
import type { AuthRequest } from "../../types/index.js";
import * as composerService from "./services.js";

const router = Router();

// ──────────────────────────────────────────────────────────────────────────
// AUTHENTICATION COMPOSITIONS
// ──────────────────────────────────────────────────────────────────────────

/**
 * @swagger
 * /compose/auth/register:
 *   post:
 *     tags: [Composer]
 *     summary: Register new user (DAG composition)
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [username, email, password]
 *             properties:
 *               username: { type: string }
 *               email: { type: string }
 *               password: { type: string }
 *               firstname: { type: string }
 *               lastname: { type: string }
 *     responses:
 *       200: { description: User registered successfully }
 *       400: { description: Registration failed }
 */
router.post("/auth/register", async (req, res) => {
  const result = await composerService.executeRegistration(req.body);
  res.status(result.status).json(result);
});

/**
 * @swagger
 * /compose/auth/login:
 *   post:
 *     tags: [Composer]
 *     summary: Login user (DAG composition)
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [password]
 *             properties:
 *               email: { type: string }
 *               username: { type: string }
 *               password: { type: string }
 *     responses:
 *       200: { description: Login successful }
 *       401: { description: Invalid credentials }
 */
router.post("/auth/login", async (req, res) => {
  const result = await composerService.executeLogin(req.body);
  res.status(result.status).json(result);
});

// ──────────────────────────────────────────────────────────────────────────
// SHOPPING COMPOSITIONS
// ──────────────────────────────────────────────────────────────────────────

/**
 * @swagger
 * /compose/browse/product/{product_id}:
 *   get:
 *     tags: [Composer]
 *     summary: Browse product & add to cart (DAG composition)
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: product_id
 *         required: true
 *         schema: { type: integer }
 *       - in: query
 *         name: quantity
 *         schema: { type: integer, default: 1 }
 *     responses:
 *       200: { description: Product browsed and added to cart }
 *       404: { description: Product not found }
 */
router.get("/browse/product/:product_id", authMiddleware, async (req: AuthRequest, res: Response) => {
  const result = await composerService.executeBrowseAndCart({
    userId: req.user?.userId || 0,
    productId: parseInt(req.params.product_id as string),
    quantity: req.query.quantity ? parseInt(req.query.quantity as string) : 1,
  });
  res.status(result.status).json(result);
});

/**
 * @swagger
 * /compose/checkout:
 *   post:
 *     tags: [Composer]
 *     summary: Complete checkout (DAG composition)
 *     security: [{ BearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email]
 *             properties:
 *               email: { type: string }
 *     responses:
 *       200: { description: Checkout completed }
 *       400: { description: Checkout failed }
 */
router.post("/checkout", authMiddleware, async (req: AuthRequest, res: Response) => {
  const result = await composerService.executeCheckout({
    userId: req.user?.userId || 0,
    email: req.body.email,
  });
  res.status(result.status).json(result);
});

// ──────────────────────────────────────────────────────────────────────────
// PRODUCT DISCOVERY COMPOSITIONS
// ──────────────────────────────────────────────────────────────────────────

/**
 * @swagger
 * /compose/product/{product_id}:
 *   get:
 *     tags: [Composer]
 *     summary: Composite product page (product, category, reviews, inventory, related)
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
  const result = await composerService.composeProductDetail(
    parseInt(req.params.product_id as string)
  );
  res.status(result.status).json(result);
});

/**
 * @swagger
 * /compose/product-fast/{product_id}:
 *   get:
 *     tags: [Composer]
 *     summary: Fast product page (minimal data - product + inventory)
 *     parameters:
 *       - in: path
 *         name: product_id
 *         required: true
 *         schema: { type: integer }
 *     responses:
 *       200: { description: Quick product data with minimal cost }
 *       404: { description: Product not found }
 */
router.get("/product-fast/:product_id", async (req, res) => {
  const result = await composerService.composeProductDetailFast(
    parseInt(req.params.product_id as string)
  );
  res.status(result.status).json(result);
});

// ──────────────────────────────────────────────────────────────────────────
// DYNAMIC COMPOSITION EXECUTOR
// ──────────────────────────────────────────────────────────────────────────

/**
 * @swagger
 * /compose/execute:
 *   post:
 *     tags: [Composer]
 *     summary: Execute any registered composition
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
 *       200: { description: Composition result with cost analysis }
 *       400: { description: Unknown composition }
 */
router.post("/execute", authMiddleware, async (req: AuthRequest, res: Response) => {
  const result = await composerService.executeComposition(
    req.body.composition,
    req.body.input || {}
  );
  res.status(result.status).json(result);
});

// ──────────────────────────────────────────────────────────────────────────
// REGISTRY & DISCOVERY
// ──────────────────────────────────────────────────────────────────────────

/**
 * @swagger
 * /compose/registry:
 *   get:
 *     tags: [Composer]
 *     summary: List all available functions and compositions
 *     responses:
 *       200:
 *         description: Registry information
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 functions:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       name: { type: string }
 *                       description: { type: string }
 *                       args: { type: array, items: { type: string } }
 *                       costUnit: { type: number }
 *                 compositions:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       name: { type: string }
 *                       description: { type: string }
 *                       estimatedCost: { type: number }
 *                       nodes: { type: array }
 */
router.get("/registry", (_req, res) => {
  res.status(200).json(composerService.getRegistry());
});

// ──────────────────────────────────────────────────────────────────────────
// LAMBDA DISPATCHER ROUTES - Multi-Lambda event-driven execution
// ──────────────────────────────────────────────────────────────────────────

/**
 * @swagger
 * /compose/lambda/invoke:
 *   post:
 *     tags: [Composer Lambda Dispatcher]
 *     summary: Invoke a single Lambda function by name
 *     description: |
 *       Dynamically invoke any registered Lambda function.
 *       
 *       Example request:
 *       ```json
 *       {
 *         "functionName": "loginUser",
 *         "payload": {
 *           "email": "user@example.com",
 *           "password": "secret"
 *         },
 *         "options": {
 *           "cacheTTL": 300,
 *           "requestId": "req-123"
 *         }
 *       }
 *       ```
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [functionName, payload]
 *             properties:
 *               functionName: { type: string, description: "Name of Lambda function to invoke" }
 *               payload: { type: object, description: "Input payload for the function" }
 *               options:
 *                 type: object
 *                 properties:
 *                   cacheTTL: { type: number, description: "Cache result for N seconds" }
 *                   requestId: { type: string, description: "Correlation ID for tracing" }
 *     responses:
 *       200:
 *         description: Lambda function executed successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean }
 *                 status: { type: number }
 *                 data: { type: object }
 *       404: { description: Lambda function not found in registry }
 *       500: { description: Lambda invocation failed }
 */
router.post("/lambda/invoke", authMiddleware, async (req: AuthRequest, res: Response) => {
  const { functionName, payload, options } = req.body;

  if (!functionName || !payload) {
    return res.status(400).json({
      success: false,
      error: "Missing required fields: functionName, payload",
    });
  }

  const result = await composerService.invokeLambdaFunction(functionName, payload, options);
  res.status(result.status).json(result);
});

/**
 * @swagger
 * /compose/lambda/dag:
 *   post:
 *     tags: [Composer Lambda Dispatcher]
 *     summary: Execute multiple Lambda functions as a DAG
 *     description: |
 *       Execute multiple Lambda functions in parallel or sequential order.
 *       This is the core of the event-driven Lambda architecture.
 *       
 *       Example request:
 *       ```json
 *       {
 *         "functions": [
 *           {
 *             "name": "loginUser",
 *             "payload": { "email": "user@example.com", "password": "secret" }
 *           },
 *           {
 *             "name": "getCart",
 *             "payload": { "userId": 1 }
 *           }
 *         ],
 *         "parallel": true,
 *         "cacheTTL": 300
 *       }
 *       ```
 *     security: [{ BearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [functions]
 *             properties:
 *               functions:
 *                 type: array
 *                 minItems: 1
 *                 items:
 *                   type: object
 *                   required: [name, payload]
 *                   properties:
 *                     name: { type: string, description: "Lambda function name" }
 *                     payload: { type: object, description: "Function input" }
 *               parallel:
 *                 type: boolean
 *                 default: true
 *                 description: "Execute functions in parallel (true) or sequentially (false)"
 *               cacheTTL:
 *                 type: number
 *                 default: 0
 *                 description: "Cache results for N seconds"
 *               requestId:
 *                 type: string
 *                 description: "Correlation ID for request tracing"
 *     responses:
 *       200:
 *         description: DAG executed successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean }
 *                 status: { type: number }
 *                 data:
 *                   type: object
 *                   properties:
 *                     results: { type: object, description: "Results mapped by function name" }
 *                     composition:
 *                       type: object
 *                       properties:
 *                         type: { type: string }
 *                         nodesExecuted: { type: number }
 *                         executionMode: { type: string }
 *                         executingLambdas: { type: array, items: { type: string } }
 *       400: { description: Invalid DAG specification }
 *       500: { description: DAG execution failed }
 */
router.post("/lambda/dag", authMiddleware, async (req: AuthRequest, res: Response) => {
  const { functions, parallel, cacheTTL, requestId } = req.body;

  if (!functions || !Array.isArray(functions) || functions.length === 0) {
    return res.status(400).json({
      success: false,
      error: "Invalid request: functions must be a non-empty array",
    });
  }

  const result = await composerService.executeLambdaDAG({
    functions,
    parallel,
    cacheTTL,
    requestId,
  });
  res.status(result.status).json(result);
});

/**
 * @swagger
 * /compose/lambda/registry:
 *   get:
 *     tags: [Composer Lambda Dispatcher]
 *     summary: Get Lambda function registry
 *     description: |
 *       List all available Lambda functions and their metadata.
 *       Useful for client applications to discover available functions.
 *     security: [{ BearerAuth: [] }]
 *     responses:
 *       200:
 *         description: Lambda registry
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 lambdaNames:
 *                   type: array
 *                   items: { type: string }
 *                   description: "List of unique Lambda function names"
 *                 functions:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       functionName: { type: string }
 *                       lambdaName: { type: string }
 *                       executionType: { type: string }
 *                       timeout: { type: number }
 *                       cost: { type: number }
 *                       critical: { type: boolean }
 *                       description: { type: string }
 */
router.get("/lambda/registry", authMiddleware, (req: AuthRequest, res: Response) => {
  const { LAMBDA_REGISTRY, getLambdaNames } = require("./lambdaRegistry.js");

  const registry = {
    lambdaNames: getLambdaNames(),
    functions: Object.entries(LAMBDA_REGISTRY).map(([name, config]: [string, any]) => ({
      functionName: config.functionName,
      lambdaName: config.lambdaName,
      executionType: config.executionType,
      timeout: config.timeout,
      cost: config.cost,
      critical: config.critical,
      description: config.description,
    })),
  };

  res.status(200).json(registry);
});

/**
 * @swagger
 * /compose/lambda/health:
 *   get:
 *     tags: [Composer Lambda Dispatcher]
 *     summary: Check health of all Lambda functions
 *     description: |
 *       Test connectivity and responsiveness of all Lambda functions.
 *     security: [{ BearerAuth: [] }]
 *     responses:
 *       200:
 *         description: Lambda health status
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 timestamp: { type: string }
 *                 allHealthy: { type: boolean }
 *                 lambdas:
 *                   type: object
 *                   additionalProperties: { type: boolean }
 */
router.get("/lambda/health", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const { checkAllLambdasHealth } = require("../../utils/lambdaInvoker.js");
    const health = await checkAllLambdasHealth();

    const allHealthy = Object.values(health).every((h) => h === true);

    res.status(200).json({
      timestamp: new Date().toISOString(),
      allHealthy,
      lambdas: health,
    });
  } catch (err) {
    res.status(500).json({
      error: (err as Error).message,
      timestamp: new Date().toISOString(),
    });
  }
});

export default router;
