import prisma from "../../db/prisma.js";
import { cacheGet, cacheSet } from "../../reddis/client.js";
import logger from "../../utils/logger.js";
import { composerDuration } from "../../utils/metrics.js";
import type { ServiceResult, ComposerDAG, ComposerFunctionDef, ExecutionLogEntry } from "../../types/index.js";

// ──────────────────────────────────────────────────────────────
// Function Registry
// ──────────────────────────────────────────────────────────────

const FUNCTION_REGISTRY: Record<string, ComposerFunctionDef> = {
  getProduct: {
    description: "Fetch product by ID",
    args: ["productId"],
    cost: 1,
    handler: async ({ productId }) => {
      const cacheKey = `composer:product:${productId}`;
      const cached = await cacheGet(cacheKey);
      if (cached) return { source: "cache", data: cached };
      const product = await prisma.product.findUnique({ where: { productId: Number(productId) }, include: { category: true } });
      if (product) await cacheSet(cacheKey, product, 300);
      return { source: "db", data: product };
    },
  },
  getProductReviews: {
    description: "Fetch reviews for a product",
    args: ["productId"],
    cost: 1,
    handler: async ({ productId }) => {
      const cacheKey = `composer:reviews:${productId}`;
      const cached = await cacheGet(cacheKey);
      if (cached) return { source: "cache", data: cached };
      const reviews = await prisma.review.findMany({ where: { productId: Number(productId) }, include: { user: { select: { username: true } } }, orderBy: { createdAt: "desc" } });
      const avgRating = reviews.length > 0 ? (reviews.reduce((s, r) => s + r.rating, 0) / reviews.length).toFixed(1) : null;
      const result = { reviews, averageRating: avgRating, totalReviews: reviews.length };
      await cacheSet(cacheKey, result, 300);
      return { source: "db", data: result };
    },
  },
  getProductInventory: {
    description: "Fetch stock level",
    args: ["productId"],
    cost: 0.5,
    handler: async ({ productId }) => {
      const cacheKey = `composer:inventory:${productId}`;
      const cached = await cacheGet(cacheKey);
      if (cached) return { source: "cache", data: cached };
      const product = await prisma.product.findUnique({ where: { productId: Number(productId) }, select: { stockQuantity: true } });
      const result = { stockQuantity: product?.stockQuantity ?? 0, inStock: (product?.stockQuantity ?? 0) > 0 };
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
      const products = await prisma.product.findMany({ where: { categoryId: Number(categoryId), productId: { not: Number(excludeProductId) } }, take: 5, orderBy: { createdAt: "desc" } });
      await cacheSet(cacheKey, products, 300);
      return { source: "db", data: products };
    },
  },
  getCategoryInfo: {
    description: "Fetch category details",
    args: ["categoryId"],
    cost: 0.5,
    handler: async ({ categoryId }) => {
      const cacheKey = `composer:category:${categoryId}`;
      const cached = await cacheGet(cacheKey);
      if (cached) return { source: "cache", data: cached };
      const category = await prisma.category.findUnique({ where: { categoryId: Number(categoryId) } });
      if (category) await cacheSet(cacheKey, category, 600);
      return { source: "db", data: category };
    },
  },
};

// ──────────────────────────────────────────────────────────────
// DAG Definitions
// ──────────────────────────────────────────────────────────────

const COMPOSITION_DAGS: Record<string, ComposerDAG> = {
  productDetail: {
    description: "Full product page – product, category, reviews, inventory, related",
    nodes: [
      { id: "product", fn: "getProduct", deps: [], argMap: (input) => ({ productId: input.productId }) },
      { id: "reviews", fn: "getProductReviews", deps: [], argMap: (input) => ({ productId: input.productId }) },
      { id: "inventory", fn: "getProductInventory", deps: [], argMap: (input) => ({ productId: input.productId }) },
      { id: "category", fn: "getCategoryInfo", deps: ["product"], argMap: (_input, results) => ({ categoryId: (results.product as Record<string, unknown>)?.categoryId }) },
      { id: "relatedProducts", fn: "getRelatedProducts", deps: ["product"], argMap: (input, results) => ({ categoryId: (results.product as Record<string, unknown>)?.categoryId, excludeProductId: input.productId }) },
    ],
  },
};

// ──────────────────────────────────────────────────────────────
// Topological Sort (DFS)
// ──────────────────────────────────────────────────────────────

function topologicalSort(nodes: ComposerDAG["nodes"]): ComposerDAG["nodes"] {
  const visited = new Set<string>();
  const order: ComposerDAG["nodes"] = [];
  const nodeMap = Object.fromEntries(nodes.map((n) => [n.id, n]));

  function dfs(nodeId: string): void {
    if (visited.has(nodeId)) return;
    visited.add(nodeId);
    const node = nodeMap[nodeId];
    if (!node) return;
    for (const dep of node.deps) dfs(dep);
    order.push(node);
  }

  for (const node of nodes) dfs(node.id);
  return order;
}

// ──────────────────────────────────────────────────────────────
// DAG Executor
// ──────────────────────────────────────────────────────────────

async function executeDAG(dagDef: ComposerDAG, input: Record<string, unknown>) {
  const sorted = topologicalSort(dagDef.nodes);
  const results: Record<string, { source?: string; data: unknown } | null> = {};
  const executionLog: ExecutionLogEntry[] = [];

  // Group by dependency depth for parallelism
  const levels: ComposerDAG["nodes"][] = [];
  for (const node of sorted) {
    let level = 0;
    for (const dep of node.deps) {
      const depLevel = levels.findIndex((l) => l.some((n) => n.id === dep));
      if (depLevel >= 0) level = Math.max(level, depLevel + 1);
    }
    while (levels.length <= level) levels.push([]);
    levels[level].push(node);
  }

  for (const level of levels) {
    const promises = level.map(async (node) => {
      const fn = FUNCTION_REGISTRY[node.fn];
      if (!fn) { results[node.id] = { data: null }; return; }

      const args = node.argMap(input, Object.fromEntries(Object.entries(results).map(([k, v]) => [k, v?.data])));
      const missingArgs = fn.args.filter((a) => args[a] == null);
      if (missingArgs.length > 0) {
        logger.warn("Composer: skipping node", { nodeId: node.id, missingArgs });
        executionLog.push({ node: node.id, fn: node.fn, status: "skipped", reason: `Missing: ${missingArgs.join(", ")}`, costUnit: 0 });
        results[node.id] = null;
        return;
      }

      const start = performance.now();
      const result = await fn.handler(args);
      const elapsed = performance.now() - start;

      results[node.id] = result;
      executionLog.push({ node: node.id, fn: node.fn, status: "executed", source: result.source, costUnit: result.source === "cache" ? 0 : fn.cost, durationMs: elapsed.toFixed(2) });
    });
    await Promise.all(promises);
  }

  const totalPossibleCost = dagDef.nodes.reduce((s, n) => s + (FUNCTION_REGISTRY[n.fn]?.cost ?? 0), 0);
  const actualCost = executionLog.reduce((s, e) => s + (e.costUnit || 0), 0);

  return {
    results: Object.fromEntries(Object.entries(results).map(([k, v]) => [k, v?.data ?? null])),
    composition: {
      type: dagDef.description,
      nodesExecuted: executionLog.length,
      executionLog,
      costAnalysis: {
        totalPossibleCostUnits: totalPossibleCost,
        actualCostUnits: actualCost,
        savedCostUnits: totalPossibleCost - actualCost,
        savingsPercent: totalPossibleCost > 0 ? (((totalPossibleCost - actualCost) / totalPossibleCost) * 100).toFixed(1) + "%" : "0%",
      },
    },
  };
}

// ──────────────────────────────────────────────────────────────
// Exported Service Functions
// ──────────────────────────────────────────────────────────────

export async function composeProductDetail(productId: number): Promise<ServiceResult> {
  const end = composerDuration.startTimer({ composition_type: "productDetail" });
  try {
    const output = await executeDAG(COMPOSITION_DAGS.productDetail, { productId });
    end();
    if (!output.results.product) return { success: false, status: 404, error: "Product not found" };
    logger.info("Composer: productDetail", { productId, savings: output.composition.costAnalysis.savingsPercent });
    return { success: true, status: 200, data: output };
  } catch (err) {
    end();
    logger.error("Composer error", { error: (err as Error).message });
    return { success: false, status: 500, error: "Internal server error" };
  }
}

export async function executeComposition(composition: string, input: Record<string, unknown>): Promise<ServiceResult> {
  const dag = COMPOSITION_DAGS[composition];
  if (!dag) return { success: false, status: 400, error: `Unknown composition: "${composition}". Available: ${Object.keys(COMPOSITION_DAGS).join(", ")}` };

  const end = composerDuration.startTimer({ composition_type: composition });
  try {
    const output = await executeDAG(dag, input);
    end();
    return { success: true, status: 200, data: output };
  } catch (err) {
    end();
    return { success: false, status: 500, error: (err as Error).message };
  }
}

export function getRegistry() {
  return {
    functions: Object.entries(FUNCTION_REGISTRY).map(([k, v]) => ({ name: k, description: v.description, args: v.args, costUnit: v.cost })),
    compositions: Object.entries(COMPOSITION_DAGS).map(([k, v]) => ({ name: k, description: v.description, nodes: v.nodes.map((n) => ({ id: n.id, fn: n.fn, dependsOn: n.deps })) })),
  };
}
