/**
 * ═══════════════════════════════════════════════════════════════════════════
 * COMPOSER SERVICE - DAG Execution Engine with Cost-Aware Optimization
 * ═══════════════════════════════════════════════════════════════════════════
 */

import prisma from "../../db/prisma.js";
import { cacheGet, cacheSet } from "../../reddis/client.js";
import logger from "../../utils/logger.js";
import { sendEmail } from "../../utils/email.js";
import { composerDuration } from "../../utils/metrics.js";
import type { ServiceResult, ComposerDAG, ComposerFunctionDef, ExecutionLogEntry } from "../../types/index.js";
import * as ALL_COMPOSITIONS from "./map.js";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

const JWT_SECRET = process.env.JWT_SECRET || "your-secret-key";

// ──────────────────────────────────────────────────────────────────────────
// FUNCTION REGISTRY - All composable functions
// ──────────────────────────────────────────────────────────────────────────

const FUNCTION_REGISTRY: Record<string, ComposerFunctionDef> = {
  // ═══════════════════════════════════════════════════════════════════════
  // PRODUCT FUNCTIONS
  // ═══════════════════════════════════════════════════════════════════════

  getProduct: {
    description: "Fetch product by ID with category",
    args: ["productId"],
    cost: 1,
    handler: async ({ productId }) => {
      const cacheKey = `composer:product:${productId}`;
      const cached = await cacheGet(cacheKey);
      if (cached) return { source: "cache", data: cached };
      const product = await prisma.product.findUnique({
        where: { productId: Number(productId) },
        include: { category: true },
      });
      if (product) await cacheSet(cacheKey, product, 300);
      return { source: "db", data: product };
    },
  },

  getProductReviews: {
    description: "Fetch reviews for a product with average rating",
    args: ["productId"],
    cost: 1,
    handler: async ({ productId }) => {
      const cacheKey = `composer:reviews:${productId}`;
      const cached = await cacheGet(cacheKey);
      if (cached) return { source: "cache", data: cached };
      const reviews = await prisma.review.findMany({
        where: { productId: Number(productId) },
        include: { user: { select: { username: true } } },
        orderBy: { createdAt: "desc" },
      });
      const avgRating =
        reviews.length > 0
          ? (reviews.reduce((s, r) => s + r.rating, 0) / reviews.length).toFixed(1)
          : null;
      const result = { reviews, averageRating: avgRating, totalReviews: reviews.length };
      await cacheSet(cacheKey, result, 300);
      return { source: "db", data: result };
    },
  },

  getProductInventory: {
    description: "Fetch stock level for a product",
    args: ["productId"],
    cost: 0.5,
    handler: async ({ productId }) => {
      const cacheKey = `composer:inventory:${productId}`;
      const cached = await cacheGet(cacheKey);
      if (cached) return { source: "cache", data: cached };
      const product = await prisma.product.findUnique({
        where: { productId: Number(productId) },
        select: { stockQuantity: true },
      });
      const result = {
        stockQuantity: product?.stockQuantity ?? 0,
        inStock: (product?.stockQuantity ?? 0) > 0,
      };
      await cacheSet(cacheKey, result, 60);
      return { source: "db", data: result };
    },
  },

  getRelatedProducts: {
    description: "Fetch products in same category",
    args: ["categoryId", "excludeProductId"],
    cost: 1.5,
    handler: async ({ categoryId, excludeProductId }) => {
      const cacheKey = `composer:related:${categoryId}:${excludeProductId}`;
      const cached = await cacheGet(cacheKey);
      if (cached) return { source: "cache", data: cached };
      const products = await prisma.product.findMany({
        where: {
          categoryId: Number(categoryId),
          productId: { not: Number(excludeProductId) },
        },
        take: 5,
        orderBy: { createdAt: "desc" },
      });
      await cacheSet(cacheKey, products, 300);
      return { source: "db", data: products };
    },
  },

  getCategoryInfo: {
    description: "Fetch category details",
    args: ["categoryId"],
    cost: 0.5,
    handler: async ({ categoryId }) => {
      if (!categoryId) return { source: "cache", data: null };
      const cacheKey = `composer:category:${categoryId}`;
      const cached = await cacheGet(cacheKey);
      if (cached) return { source: "cache", data: cached };
      const category = await prisma.category.findUnique({
        where: { categoryId: Number(categoryId) },
      });
      if (category) await cacheSet(cacheKey, category, 600);
      return { source: "db", data: category };
    },
  },

  // ═══════════════════════════════════════════════════════════════════════
  // AUTH FUNCTIONS
  // ═══════════════════════════════════════════════════════════════════════

  validateEmailUniqueness: {
    description: "Check if email is already taken",
    args: ["email"],
    cost: 0.2,
    handler: async ({ email }) => {
      const existing = await prisma.user.findUnique({ where: { email: email as string } });
      if (existing) {
        return { source: "db", data: { unique: false, error: "Email already registered" } };
      }
      return { source: "db", data: { unique: true } };
    },
  },

  hashPassword: {
    description: "Hash password using bcrypt",
    args: ["password"],
    cost: 0.3,
    handler: async ({ password }) => {
      const salt = await bcrypt.genSalt(10);
      const hash = await bcrypt.hash(password as string, salt);
      return { source: "compute", data: { hash } };
    },
  },

  createUser: {
    description: "Create a new user in database",
    args: ["username", "email", "passwordHash"],
    cost: 0.5,
    handler: async ({ username, email, passwordHash, firstName, lastName }) => {
      const user = await prisma.user.create({
        data: {
          username: username as string,
          email: email as string,
          passwordHash: passwordHash as string,
          firstName: firstName as string | null,
          lastName: lastName as string | null,
          isVerified: false,
        },
      });
      return { source: "db", data: { userId: user.userId, username: user.username, email: user.email } };
    },
  },

  getUserByEmailOrUsername: {
    description: "Fetch user by email or username",
    args: ["email", "username"],
    cost: 0.5,
    handler: async ({ email, username }) => {
      const user = await prisma.user.findFirst({
        where: {
          OR: [
            { email: email as string },
            { username: username as string },
          ],
        },
      });
      if (!user) {
        return { source: "db", data: null };
      }
      return {
        source: "db",
        data: { userId: user.userId, username: user.username, email: user.email, passwordHash: user.passwordHash },
      };
    },
  },

  verifyPassword: {
    description: "Verify password against hash",
    args: ["password", "passwordHash"],
    cost: 0.3,
    handler: async ({ password, passwordHash }) => {
      const isValid = await bcrypt.compare(password as string, passwordHash as string);
      return { source: "compute", data: { valid: isValid } };
    },
  },

  generateJWT: {
    description: "Generate JWT token for user",
    args: ["userId", "username", "email"],
    cost: 0.1,
    handler: async ({ userId, username, email }) => {
      const token = jwt.sign(
        { userId: Number(userId), username, email },
        JWT_SECRET,
        { expiresIn: "7d" }
      );
      return { source: "compute", data: { token } };
    },
  },

  logUserEvent: {
    description: "Log user event for analytics",
    args: ["userId", "eventType"],
    cost: 0.1,
    handler: async ({ userId, eventType, metadata }) => {
      logger.info("User event", { userId, eventType, metadata });
      return { source: "compute", data: { logged: true } };
    },
  },

  sendEmail: {
    description: "Send email to user",
    args: ["email", "type"],
    cost: 0.3,
    handler: async ({ email, type, userId, orderId }) => {
      try {
        const subject = {
          WELCOME: "Welcome to E-Commerce!",
          ORDER_CONFIRMATION: `Order Confirmation #${orderId}`,
          PASSWORD_RESET: "Reset Your Password",
        }[type as string] || "Notification";

        await sendEmail(email as string, subject, `${type} email sent`);
        return { source: "external", data: { sent: true } };
      } catch (err) {
        logger.warn("Email send failed", { error: (err as Error).message });
        return { source: "external", data: { sent: false, error: (err as Error).message } };
      }
    },
  },

  // ═══════════════════════════════════════════════════════════════════════
  // CART FUNCTIONS
  // ═══════════════════════════════════════════════════════════════════════

  addToCart: {
    description: "Add item to user's cart",
    args: ["userId", "productId", "quantity"],
    cost: 0.5,
    handler: async ({ userId, productId, quantity, stockAvailable }) => {
      const qty = Math.min(Number(quantity) || 1, Number(stockAvailable) || 0);
      if (qty <= 0) {
        return { source: "db", data: { error: "Product not available" } };
      }

      const cartItem = await prisma.cartItem.upsert({
        where: { userId_productId: { userId: Number(userId), productId: Number(productId) } },
        create: { userId: Number(userId), productId: Number(productId), quantity: qty },
        update: { quantity: qty },
      });

      // Invalidate cart cache
      await cacheGet(`composer:cart:${userId}`).then(() => { });

      return { source: "db", data: { cartItemId: cartItem.cartItemId, quantity: qty } };
    },
  },

  getCart: {
    description: "Fetch user's cart with items",
    args: ["userId"],
    cost: 0.5,
    handler: async ({ userId }) => {
      const cacheKey = `composer:cart:${userId}`;
      const cached = await cacheGet(cacheKey);
      if (cached) return { source: "cache", data: cached };

      const items = await prisma.cartItem.findMany({
        where: { userId: Number(userId) },
        include: { product: { select: { productId: true, name: true, price: true } } },
      });

      const result = {
        userId,
        items,
        count: items.length,
        total: items.reduce((sum, item) => sum + Number(item.product.price) * item.quantity, 0),
      };

      await cacheSet(cacheKey, result, 300);
      return { source: "db", data: result };
    },
  },

  getCartSummary: {
    description: "Get quick cart summary",
    args: ["userId"],
    cost: 0.3,
    handler: async ({ userId }) => {
      const items = await prisma.cartItem.findMany({
        where: { userId: Number(userId) },
        select: { quantity: true, product: { select: { price: true } } },
      });

      return {
        source: "db",
        data: {
          itemCount: items.length,
          total: items.reduce((sum, item) => sum + Number(item.product.price) * item.quantity, 0),
        },
      };
    },
  },

  validateCartItems: {
    description: "Validate all items in cart are available",
    args: ["cartItems"],
    cost: 1.0,
    handler: async ({ cartItems }) => {
      const items = cartItems as Array<{
        productId: number;
        quantity: number;
      }>;

      const validation = await Promise.all(
        items.map(async (item) => {
          const product = await prisma.product.findUnique({
            where: { productId: item.productId },
            select: { productId: true, stockQuantity: true },
          });
          return {
            productId: item.productId,
            requested: item.quantity,
            available: product?.stockQuantity || 0,
            valid: item.quantity <= (product?.stockQuantity || 0),
          };
        })
      );

      return {
        source: "db",
        data: {
          valid: validation.every((v) => v.valid),
          items: validation,
          errors: validation.filter((v) => !v.valid).map((v) => `Product ${v.productId}: requested ${v.requested}, available ${v.available}`),
        },
      };
    },
  },

  clearUserCart: {
    description: "Clear all items from user's cart",
    args: ["userId"],
    cost: 0.2,
    handler: async ({ userId }) => {
      await prisma.cartItem.deleteMany({ where: { userId: Number(userId) } });
      return { source: "db", data: { cleared: true } };
    },
  },

  // ═══════════════════════════════════════════════════════════════════════
  // ORDER FUNCTIONS
  // ═══════════════════════════════════════════════════════════════════════

  calculateOrderAmount: {
    description: "Calculate total order amount from cart items",
    args: ["cartItems", "userId"],
    cost: 0.3,
    handler: async ({ cartItems, userId }) => {
      const items = cartItems as Array<{
        productId: number;
        quantity: number;
        product: { price: number };
      }>;

      const total = items.reduce(
        (sum, item) => sum + Number(item.product.price) * item.quantity,
        0
      );

      return { source: "compute", data: { total, itemCount: items.length } };
    },
  },

  createOrder: {
    description: "Create order from cart items",
    args: ["userId", "items", "total"],
    cost: 0.8,
    handler: async ({ userId, items, total }) => {
      const cartItems = items as Array<{
        productId: number;
        quantity: number;
        product: { price: number };
      }>;

      const order = await prisma.order.create({
        data: {
          userId: Number(userId),
          total: Number(total),
          status: "pending",
          items: {
            create: cartItems.map((item) => ({
              productId: item.productId,
              quantity: item.quantity,
              price: item.product.price,
            })),
          },
        },
      });

      return { source: "db", data: { orderId: order.orderId, status: order.status, total: order.total } };
    },
  },

  decreaseProductInventory: {
    description: "Decrease product inventory after order",
    args: ["items"],
    cost: 0.8,
    handler: async ({ items }) => {
      const cartItems = items as Array<{
        productId: number;
        quantity: number;
      }>;

      const updates = await Promise.all(
        cartItems.map((item) =>
          prisma.product.update({
            where: { productId: item.productId },
            data: { stockQuantity: { decrement: item.quantity } },
          })
        )
      );

      return { source: "db", data: { updated: updates.length, items: updates } };
    },
  },
};

// ──────────────────────────────────────────────────────────────────────────
// DAG EXECUTOR - Topological Sort & Parallel Execution
// ──────────────────────────────────────────────────────────────────────────

/**
 * Topological Sort using DFS with dependency resolution
 * Ensures nodes execute only after their dependencies complete
 */
function topologicalSort(nodes: ComposerDAG["nodes"]): ComposerDAG["nodes"] {
  const visited = new Set<string>();
  const order: ComposerDAG["nodes"] = [];
  const nodeMap = Object.fromEntries(nodes.map((n) => [n.id, n]));

  function dfs(nodeId: string): void {
    if (visited.has(nodeId)) return;
    visited.add(nodeId);
    const node = nodeMap[nodeId];
    if (!node) return;
    for (const dep of node.deps || []) dfs(dep);
    order.push(node);
  }

  for (const node of nodes) dfs(node.id);
  return order;
}
// ──────────────────────────────────────────────────────────────

/**
 * Execute DAG with intelligent parallelism
 * Groups nodes by dependency level and executes levels in parallel
 * Handles conditional paths and cost optimization
 */
async function executeDAG(
  dagDef: ComposerDAG,
  input: Record<string, unknown>
): Promise<{
  results: Record<string, unknown>;
  composition: {
    type: string;
    nodesExecuted: number;
    executionLog: ExecutionLogEntry[];
    costAnalysis: {
      totalPossibleCostUnits: number;
      actualCostUnits: number;
      savedCostUnits: number;
      savingsPercent: string;
    };
  };
}> {
  const sorted = topologicalSort(dagDef.nodes);
  const results: Record<string, { source?: string; data: unknown } | null> = {};
  const executionLog: ExecutionLogEntry[] = [];

  // Group nodes by dependency level for parallel execution
  const levels: ComposerDAG["nodes"][] = [];
  for (const node of sorted) {
    let level = 0;
    for (const dep of node.deps || []) {
      const depLevel = levels.findIndex((l) => l.some((n) => n.id === dep));
      if (depLevel >= 0) level = Math.max(level, depLevel + 1);
    }
    while (levels.length <= level) levels.push([]);
    levels[level].push(node);
  }

  // Execute each level in parallel
  for (const level of levels) {
    const promises = level.map(async (node) => {
      const fn = FUNCTION_REGISTRY[node.fn];

      if (!fn) {
        results[node.id] = { data: null };
        executionLog.push({
          node: node.id,
          fn: node.fn,
          status: "skipped",
          reason: "Function not registered",
          costUnit: 0,
        });
        return;
      }

      // Resolve arguments from input and previous results
      const args = node.argMap(
        input,
        Object.fromEntries(
          Object.entries(results).map(([k, v]) => [k, v?.data])
        )
      );

      // Check for missing required arguments
      const missingArgs = fn.args.filter((a) => args[a] == null);
      if (missingArgs.length > 0) {
        logger.warn("Composer: skipping node - missing required args", {
          nodeId: node.id,
          missingArgs,
          providedArgs: Object.keys(args),
        });
        executionLog.push({
          node: node.id,
          fn: node.fn,
          status: "skipped",
          reason: `Missing: ${missingArgs.join(", ")}`,
          costUnit: 0,
        });
        results[node.id] = null;
        return;
      }

      // Execute function with timing
      const start = performance.now();
      try {
        const result = await fn.handler(args);
        const elapsed = performance.now() - start;

        results[node.id] = result;
        const costUnit = result.source === "cache" ? 0 : fn.cost;

        executionLog.push({
          node: node.id,
          fn: node.fn,
          status: "executed",
          source: result.source,
          costUnit,
          durationMs: elapsed.toFixed(2),
        });

        logger.debug("Composer: node executed", {
          nodeId: node.id,
          source: result.source,
          costUnit,
          durationMs: elapsed.toFixed(2),
        });
      } catch (err) {
        const elapsed = performance.now() - start;
        results[node.id] = null;
        executionLog.push({
          node: node.id,
          fn: node.fn,
          status: "failed",
          costUnit: fn.cost,
          durationMs: elapsed.toFixed(2),
          reason: (err as Error).message,
        });

        logger.error("Composer: node execution failed", {
          nodeId: node.id,
          error: (err as Error).message,
        });
      }
    });

    await Promise.all(promises);
  }

  // Calculate cost savings
  const totalPossibleCost = dagDef.nodes.reduce(
    (s, n) => s + (FUNCTION_REGISTRY[n.fn]?.cost ?? 0),
    0
  );
  const actualCost = executionLog.reduce((s, e) => s + (e.costUnit || 0), 0);

  return {
    results: Object.fromEntries(
      Object.entries(results).map(([k, v]) => [k, v?.data ?? null])
    ),
    composition: {
      type: dagDef.description,
      nodesExecuted: executionLog.length,
      executionLog,
      costAnalysis: {
        totalPossibleCostUnits: totalPossibleCost,
        actualCostUnits: actualCost,
        savedCostUnits: totalPossibleCost - actualCost,
        savingsPercent:
          totalPossibleCost > 0
            ? (((totalPossibleCost - actualCost) / totalPossibleCost) * 100).toFixed(1) + "%"
            : "0%",
      },
    },
  };
}

// ──────────────────────────────────────────────────────────────────────────
// EXPORTED SERVICE FUNCTIONS - Composer API Endpoints
// ──────────────────────────────────────────────────────────────────────────

/**
 * USER REGISTRATION FLOW
 */
export async function executeRegistration(input: {
  username: string;
  email: string;
  password: string;
  firstname?: string;
  lastname?: string;
}): Promise<ServiceResult> {
  const end = composerDuration.startTimer({ composition_type: "userRegistration" });
  try {
    const dag = ALL_COMPOSITIONS.default.userRegistration;
    const output = await executeDAG(dag, input);

    if (!output.results.createUser || (output.results.createUser as Record<string, unknown>)?.error) {
      end();
      return { success: false, status: 400, error: "Registration failed" };
    }

    end();
    logger.info("User registration completed", { email: input.email });
    return { success: true, status: 200, data: output };
  } catch (err) {
    end();
    logger.error("Registration error", { error: (err as Error).message });
    return { success: false, status: 500, error: (err as Error).message };
  }
}

/**
 * USER LOGIN FLOW
 */
export async function executeLogin(input: {
  email?: string;
  username?: string;
  password: string;
}): Promise<ServiceResult> {
  const end = composerDuration.startTimer({ composition_type: "userLogin" });
  try {
    const dag = ALL_COMPOSITIONS.default.userLogin;
    const output = await executeDAG(dag, input);

    if (!output.results.fetchUser || !output.results.verifyPassword || !(output.results.verifyPassword as Record<string, unknown>)?.valid) {
      end();
      return { success: false, status: 401, error: "Invalid credentials" };
    }

    end();
    logger.info("User login successful");
    return { success: true, status: 200, data: output };
  } catch (err) {
    end();
    logger.error("Login error", { error: (err as Error).message });
    return { success: false, status: 500, error: (err as Error).message };
  }
}

/**
 * BROWSE & ADD TO CART FLOW
 */
export async function executeBrowseAndCart(input: {
  userId: number;
  productId: number;
  quantity?: number;
}): Promise<ServiceResult> {
  const end = composerDuration.startTimer({ composition_type: "browseAndAddToCart" });
  try {
    const dag = ALL_COMPOSITIONS.default.browseAndAddToCart;
    const output = await executeDAG(dag, input);

    if (!output.results.product) {
      end();
      return { success: false, status: 404, error: "Product not found" };
    }

    if (!output.results.inventory || !(output.results.inventory as Record<string, unknown>)?.inStock) {
      end();
      return { success: false, status: 400, error: "Product out of stock" };
    }

    end();
    logger.info("Browse and cart completed", {
      userId: input.userId,
      productId: input.productId,
      savings: output.composition.costAnalysis.savingsPercent,
    });
    return { success: true, status: 200, data: output };
  } catch (err) {
    end();
    logger.error("Browse and cart error", { error: (err as Error).message });
    return { success: false, status: 500, error: (err as Error).message };
  }
}

/**
 * CHECKOUT FLOW - Cart -> Order -> Inventory Update
 */
export async function executeCheckout(input: {
  userId: number;
  email: string;
}): Promise<ServiceResult> {
  const end = composerDuration.startTimer({ composition_type: "checkoutFlow" });
  try {
    const dag = ALL_COMPOSITIONS.default.checkoutFlow;
    const output = await executeDAG(dag, input);

    // Validate checkout success
    if (!output.results.createOrder) {
      end();
      return { success: false, status: 400, error: "Order creation failed" };
    }

    if (
      output.results.validateCartItems &&
      !(output.results.validateCartItems as Record<string, unknown>)?.valid
    ) {
      end();
      return {
        success: false,
        status: 400,
        error: "Some cart items are unavailable",
        data: output.results.validateCartItems,
      };
    }

    end();
    logger.info("Checkout completed", {
      userId: input.userId,
      orderId: (output.results.createOrder as Record<string, unknown>)?.orderId,
      savings: output.composition.costAnalysis.savingsPercent,
    });

    return { success: true, status: 200, data: output };
  } catch (err) {
    end();
    logger.error("Checkout error", { error: (err as Error).message });
    return { success: false, status: 500, error: (err as Error).message };
  }
}

/**
 * PRODUCT DETAIL PAGE (existing)
 */
export async function composeProductDetail(productId: number): Promise<ServiceResult> {
  const end = composerDuration.startTimer({ composition_type: "productDetail" });
  try {
    const dag = ALL_COMPOSITIONS.default.productDetail;
    const output = await executeDAG(dag, { productId });

    if (!output.results.product) {
      end();
      return { success: false, status: 404, error: "Product not found" };
    }

    end();
    logger.info("Product detail composed", {
      productId,
      savings: output.composition.costAnalysis.savingsPercent,
    });
    return { success: true, status: 200, data: output };
  } catch (err) {
    end();
    logger.error("Product detail error", { error: (err as Error).message });
    return { success: false, status: 500, error: (err as Error).message };
  }
}

/**
 * FAST MODE PRODUCT PAGE - Quick response, minimal cost
 */
export async function composeProductDetailFast(productId: number): Promise<ServiceResult> {
  const end = composerDuration.startTimer({ composition_type: "productDetailFast" });
  try {
    const dag = ALL_COMPOSITIONS.default.productDetailFast;
    const output = await executeDAG(dag, { productId });

    if (!output.results.product) {
      end();
      return { success: false, status: 404, error: "Product not found" };
    }

    end();
    logger.info("Fast product detail composed", {
      productId,
      savings: output.composition.costAnalysis.savingsPercent,
    });
    return { success: true, status: 200, data: output };
  } catch (err) {
    end();
    logger.error("Fast product detail error", { error: (err as Error).message });
    return { success: false, status: 500, error: (err as Error).message };
  }
}

/**
 * GENERIC COMPOSITION EXECUTOR
 * Allows dynamic execution of any defined composition
 */
export async function executeComposition(
  compositionName: string,
  input: Record<string, unknown>
): Promise<ServiceResult> {
  const dag = ALL_COMPOSITIONS.default[compositionName as keyof typeof ALL_COMPOSITIONS.default];
  if (!dag) {
    return {
      success: false,
      status: 400,
      error: `Unknown composition: "${compositionName}". Available: ${Object.keys(ALL_COMPOSITIONS.default).join(", ")}`,
    };
  }

  const end = composerDuration.startTimer({ composition_type: compositionName });
  try {
    const output = await executeDAG(dag as ComposerDAG, input);
    end();
    logger.info("Composition executed", {
      composition: compositionName,
      savings: output.composition.costAnalysis.savingsPercent,
    });
    return { success: true, status: 200, data: output };
  } catch (err) {
    end();
    logger.error("Composition execution error", {
      composition: compositionName,
      error: (err as Error).message,
    });
    return { success: false, status: 500, error: (err as Error).message };
  }
}

/**
 * GET REGISTRY - List all available functions and compositions
 */
export function getRegistry() {
  return {
    functions: Object.entries(FUNCTION_REGISTRY).map(([k, v]) => ({
      name: k,
      description: v.description,
      args: v.args,
      costUnit: v.cost,
    })),
    compositions: Object.entries(ALL_COMPOSITIONS.default).map(([k, v]) => ({
      name: k,
      description: (v as ComposerDAG).description,
      estimatedCost: (v as ComposerDAG).nodes.reduce(
        (s, n) => s + (FUNCTION_REGISTRY[n.fn]?.cost ?? 0),
        0
      ),
      nodes: (v as ComposerDAG).nodes.map((n) => ({
        id: n.id,
        fn: n.fn,
        dependsOn: n.deps || [],
        critical: (n as any).critical,
      })),
    })),
  };
}

// ──────────────────────────────────────────────────────────────────────────
// LAMBDA DISPATCHER - Route function calls to appropriate Lambda handlers
// ──────────────────────────────────────────────────────────────────────────

import { invokeLambda, invokeLambdaBatch } from '../../utils/lambdaInvoker.js';
import { getLambdaConfig, getLambdaNames } from './lambdaRegistry.js';

/**
 * LAMBDA-BASED DAG EXECUTOR
 * Routes function calls to appropriate Lambda functions instead of local execution
 * 
 * Enables:
 * - Multi-Lambda parallel execution
 * - Independent scaling per Lambda
 * - Loose coupling between services
 * 
 * Example:
 * ```
 * const result = await executeLambdaDAG({
 *   functions: [
 *     { name: 'loginUser', payload: { email, password } },
 *     { name: 'getCart', payload: { userId } },
 *   ],
 *   parallel: true
 * });
 * ```
 */
export async function executeLambdaDAG(input: {
  functions: Array<{
    name: string;
    payload: Record<string, unknown>;
  }>;
  parallel?: boolean;
  cacheTTL?: number;
  requestId?: string;
}): Promise<ServiceResult> {
  const { functions, parallel = true, cacheTTL = 0, requestId = undefined } = input;

  logger.info('Composer: executing Lambda DAG', {
    functionCount: functions.length,
    parallel,
    requestId,
  });

  try {
    let results: Record<string, unknown> = {};

    if (parallel) {
      // Execute all functions in parallel
      const invocationRequests = functions.map((fn) => ({
        functionName: fn.name,
        payload: fn.payload,
        options: {
          cacheTTL,
          requestId,
        },
      }));

      const lambdaResults = await invokeLambdaBatch(invocationRequests);

      // Collect results
      functions.forEach((fn, idx) => {
        results[fn.name] = lambdaResults[idx]?.data || null;
      });

      // Check for failures
      const failures = lambdaResults.filter((r) => !r.success);
      if (failures.length > 0) {
        logger.warn('Composer: some Lambda invocations failed', {
          failureCount: failures.length,
          errors: failures.map((f) => f.error),
        });
      }
    } else {
      // Execute functions sequentially
      for (const fn of functions) {
        const result = await invokeLambda(fn.name, fn.payload, {
          cacheTTL,
          requestId,
        });

        results[fn.name] = result.data || null;

        if (!result.success) {
          logger.warn('Composer: Lambda invocation failed', {
            functionName: fn.name,
            error: result.error,
          });
        }
      }
    }

    logger.info('Composer: Lambda DAG execution completed', {
      functionsExecuted: functions.length,
      executingLambdas: getUniqueLambdaNames(),
    });

    return {
      success: true,
      status: 200,
      data: {
        results,
        composition: {
          type: 'lambda-dispatcher',
          nodesExecuted: functions.length,
          executionMode: parallel ? 'parallel' : 'sequential',
          executingLambdas: getLambdaNames(),
        },
      },
    };
  } catch (err) {
    logger.error('Composer: Lambda DAG execution failed', {
      error: (err as Error).message,
    });

    return {
      success: false,
      status: 500,
      error: (err as Error).message,
    };
  }
}

/**
 * DYNAMIC LAMBDA INVOKER
 * Invoke a single Lambda function dynamically
 * 
 * Example:
 * ```
 * const result = await invokeLambdaFunction('loginUser', {
 *   email: 'user@example.com',
 *   password: 'secret'
 * });
 * ```
 */
export async function invokeLambdaFunction(
  functionName: string,
  payload: Record<string, unknown>,
  options?: { cacheTTL?: number; requestId?: string }
): Promise<ServiceResult> {
  const lambdaConfig = getLambdaConfig(functionName);

  if (!lambdaConfig) {
    logger.error('Composer: Lambda function not found in registry', { functionName });
    return {
      success: false,
      status: 404,
      error: `Lambda function "${functionName}" not registered`,
    };
  }

  logger.info('Composer: invoking Lambda function', {
    functionName,
    lambdaName: lambdaConfig.lambdaName,
    critical: lambdaConfig.critical,
  });

  try {
    const result = await invokeLambda(functionName, payload, {
      cacheTTL: options?.cacheTTL || 0,
      requestId: options?.requestId,
      retries: lambdaConfig.critical ? 3 : 1,
      timeout: lambdaConfig.timeout,
    });

    if (result.success) {
      logger.info('Composer: Lambda invocation succeeded', {
        functionName,
        duration: result.metadata?.duration?.toFixed(2),
      });

      return {
        success: true,
        status: 200,
        data: result.data,
      };
    } else {
      logger.error('Composer: Lambda invocation failed', {
        functionName,
        error: result.error,
      });

      return {
        success: false,
        status: 500,
        error: result.error || 'Lambda invocation failed',
      };
    }
  } catch (err) {
    logger.error('Composer: Lambda invocation error', {
      functionName,
      error: (err as Error).message,
    });

    return {
      success: false,
      status: 500,
      error: (err as Error).message,
    };
  }
}
