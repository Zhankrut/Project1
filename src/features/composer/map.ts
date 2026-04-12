/**
 * ═══════════════════════════════════════════════════════════════════════════
 * COMPOSER EXECUTION MAP - DAG (Directed Acyclic Graph) Definitions
 * ═══════════════════════════════════════════════════════════════════════════
 * 
 * This file defines all execution paths using DAG (Directed Acyclic Graph).
 * Each DAG represents a user flow, with nodes representing functions and edges
 * representing dependencies. The composer uses DFS + topological sort to:
 * 1. Determine execution order
 * 2. Skip unnecessary functions (cost-aware)
 * 3. Parallelize independent functions
 * 4. Handle conditional execution
 */

import type { ComposerDAG } from "../../types/index.js";

// ──────────────────────────────────────────────────────────────────────────
// USER AUTHENTICATION FLOWS
// ──────────────────────────────────────────────────────────────────────────

/**
 * FLOW 1: User Registration Flow
 * start -> register
 * Cost: ~0.5 units
 */
export const REGISTRATION_DAG: ComposerDAG = {
    name: "userRegistration",
    description: "Register new user",
    nodes: [
        {
            id: "validateEmail",
            fn: "validateEmailUniqueness",
            deps: [],
            cost: 0.2,
            argMap: (input) => ({ email: input.email }),
            critical: true, // Must succeed before proceeding
        },
        {
            id: "hashPassword",
            fn: "hashPassword",
            deps: [],
            cost: 0.3,
            argMap: (input) => ({ password: input.password }),
            critical: true,
        },
        {
            id: "createUser",
            fn: "createUser",
            deps: ["validateEmail", "hashPassword"],
            cost: 0.5,
            argMap: (input, results) => ({
                username: input.username,
                email: input.email,
                passwordHash: (results.hashPassword as Record<string, unknown>)?.hash,
                firstName: input.firstname,
                lastName: input.lastname,
            }),
            critical: true,
        },
        {
            id: "sendWelcomeEmail",
            fn: "sendEmail",
            deps: ["createUser"],
            cost: 0.3,
            argMap: (input, results) => ({
                email: input.email,
                type: "WELCOME",
                userId: (results.createUser as Record<string, unknown>)?.userId,
            }),
            critical: false, // Nice to have, but don't fail if email fails
        },
        {
            id: "generateToken",
            fn: "generateJWT",
            deps: ["createUser"],
            cost: 0.1,
            argMap: (input, results) => ({
                userId: (results.createUser as Record<string, unknown>)?.userId,
                username: input.username,
                email: input.email,
            }),
            critical: true,
        },
    ],
};

/**
 * FLOW 2: User Login Flow
 * start -> login
 * Cost: ~1.0 units
 */
export const LOGIN_DAG: ComposerDAG = {
    name: "userLogin",
    description: "Authenticate user and create session",
    nodes: [
        {
            id: "fetchUser",
            fn: "getUserByEmailOrUsername",
            deps: [],
            cost: 0.5,
            argMap: (input) => ({
                email: input.email,
                username: input.username,
            }),
            critical: true,
        },
        {
            id: "verifyPassword",
            fn: "verifyPassword",
            deps: ["fetchUser"],
            cost: 0.3,
            argMap: (input, results) => ({
                password: input.password,
                passwordHash: (results.fetchUser as Record<string, unknown>)?.passwordHash,
            }),
            critical: true,
        },
        {
            id: "generateToken",
            fn: "generateJWT",
            deps: ["fetchUser"],
            cost: 0.1,
            argMap: (input, results) => ({
                userId: (results.fetchUser as Record<string, unknown>)?.userId,
                username: (results.fetchUser as Record<string, unknown>)?.username,
                email: (results.fetchUser as Record<string, unknown>)?.email,
            }),
            critical: true,
        },
        {
            id: "logLoginEvent",
            fn: "logUserEvent",
            deps: ["generateToken"],
            cost: 0.1,
            argMap: (input, results) => ({
                userId: (results.fetchUser as Record<string, unknown>)?.userId,
                eventType: "LOGIN",
                metadata: { timestamp: new Date().toISOString() },
            }),
            critical: false,
        },
    ],
};

// ──────────────────────────────────────────────────────────────────────────
// SHOPPING FLOWS
// ──────────────────────────────────────────────────────────────────────────

/**
 * FLOW 3: Shopping Flow - Browse & Add to Cart
 * start -> authMiddleware -> getProduct -> addToCart
 * Cost: ~2.5 units (parallelize product fetching, then add to cart)
 */
export const BROWSE_AND_CART_DAG: ComposerDAG = {
    name: "browseAndAddToCart",
    description: "View product details and add to cart in single request",
    nodes: [
        // Get product info (parallelize these 3)
        {
            id: "product",
            fn: "getProduct",
            deps: [],
            cost: 1.0,
            argMap: (input) => ({ productId: input.productId }),
            critical: true,
        },
        {
            id: "inventory",
            fn: "getProductInventory",
            deps: [],
            cost: 0.5,
            argMap: (input) => ({ productId: input.productId }),
            critical: true,
        },
        {
            id: "reviews",
            fn: "getProductReviews",
            deps: [],
            cost: 1.0,
            argMap: (input) => ({ productId: input.productId }),
            critical: false, // Can skip if user is in hurry
        },
        // Add to cart after getting product
        {
            id: "addToCart",
            fn: "addToCart",
            deps: ["product", "inventory"],
            cost: 0.5,
            argMap: (input, results) => ({
                userId: input.userId,
                productId: input.productId,
                quantity: input.quantity || 1,
                stockAvailable: (results.inventory as Record<string, unknown>)?.stockQuantity,
            }),
            critical: true,
        },
        // Get updated cart summary
        {
            id: "cartSummary",
            fn: "getCartSummary",
            deps: ["addToCart"],
            cost: 0.3,
            argMap: (input) => ({ userId: input.userId }),
            critical: true,
        },
    ],
    conditionalPaths: [
        {
            condition: "!inventory.inStock",
            skip: ["addToCart"],
            reason: "Product out of stock",
        },
    ],
};

/**
 * FLOW 4: Checkout Flow - Get Cart & Create Order
 * start -> authMiddleware -> getCart -> if(product) : createOrder -> updateInventory
 * Cost: ~4.0 units (with conditional execution)
 */
export const CHECKOUT_DAG: ComposerDAG = {
    name: "checkoutFlow",
    description: "Retrieve cart, validate items, create order, update inventory",
    nodes: [
        // Step 1: Get cart items
        {
            id: "getCart",
            fn: "getCart",
            deps: [],
            cost: 0.5,
            argMap: (input) => ({ userId: input.userId }),
            critical: true,
        },
        // Step 2: Validate cart items (parallelize)
        {
            id: "validateCartItems",
            fn: "validateCartItems",
            deps: ["getCart"],
            cost: 1.0,
            argMap: (input, results) => ({
                cartItems: (results.getCart as Record<string, unknown>)?.items,
            }),
            critical: true,
        },
        // Step 3: Calculate totals
        {
            id: "calculateOrderTotal",
            fn: "calculateOrderAmount",
            deps: ["validateCartItems"],
            cost: 0.3,
            argMap: (input, results) => ({
                cartItems: (results.getCart as Record<string, unknown>)?.items,
                userId: input.userId,
            }),
            critical: true,
        },
        // Step 4: Create order (only if cart is valid)
        {
            id: "createOrder",
            fn: "createOrder",
            deps: ["validateCartItems", "calculateOrderTotal"],
            cost: 0.8,
            argMap: (input, results) => ({
                userId: input.userId,
                items: (results.getCart as Record<string, unknown>)?.items,
                total: (results.calculateOrderTotal as Record<string, unknown>)?.total,
            }),
            critical: true,
        },
        // Step 5: Update inventory (parallelize updates)
        {
            id: "updateInventory",
            fn: "decreaseProductInventory",
            deps: ["createOrder"],
            cost: 0.8,
            argMap: (input, results) => ({
                items: (results.getCart as Record<string, unknown>)?.items,
            }),
            critical: true,
        },
        // Step 6: Clear cart
        {
            id: "clearCart",
            fn: "clearUserCart",
            deps: ["createOrder"],
            cost: 0.2,
            argMap: (input) => ({ userId: input.userId }),
            critical: false,
        },
        // Step 7: Send order confirmation
        {
            id: "sendOrderEmail",
            fn: "sendEmail",
            deps: ["createOrder"],
            cost: 0.3,
            argMap: (input, results) => ({
                email: input.email,
                type: "ORDER_CONFIRMATION",
                orderId: (results.createOrder as Record<string, unknown>)?.orderId,
            }),
            critical: false,
        },
    ],
    conditionalPaths: [
        {
            condition: "!validateCartItems.valid",
            skip: ["createOrder", "updateInventory", "clearCart"],
            reason: "Cart validation failed",
        },
    ],
};

// ──────────────────────────────────────────────────────────────────────────
// PRODUCT DISCOVERY FLOWS
// ──────────────────────────────────────────────────────────────────────────

/**
 * FLOW 5: Product Page Composition (already exists, extended)
 * Parallelize: product info, reviews, inventory
 * Sequential: related products (needs category from product)
 */
export const PRODUCT_DETAIL_DAG: ComposerDAG = {
    name: "productDetail",
    description: "Full product page (product, category, reviews, inventory, related)",
    nodes: [
        {
            id: "product",
            fn: "getProduct",
            deps: [],
            cost: 1.0,
            argMap: (input) => ({ productId: input.productId }),
            critical: true,
        },
        {
            id: "reviews",
            fn: "getProductReviews",
            deps: [],
            cost: 1.0,
            argMap: (input) => ({ productId: input.productId }),
            critical: false,
        },
        {
            id: "inventory",
            fn: "getProductInventory",
            deps: [],
            cost: 0.5,
            argMap: (input) => ({ productId: input.productId }),
            critical: true,
        },
        {
            id: "category",
            fn: "getCategoryInfo",
            deps: ["product"],
            cost: 0.5,
            argMap: (input, results) => ({
                categoryId: (results.product as Record<string, unknown>)?.categoryId,
            }),
            critical: false,
        },
        {
            id: "relatedProducts",
            fn: "getRelatedProducts",
            deps: ["product"],
            cost: 1.5,
            argMap: (input, results) => ({
                categoryId: (results.product as Record<string, unknown>)?.categoryId,
                excludeProductId: input.productId,
            }),
            critical: false,
        },
    ],
};

// ──────────────────────────────────────────────────────────────────────────
// COST-AWARE COMPOSITION OPTIONS (user selects based on priority)
// ──────────────────────────────────────────────────────────────────────────

/**
 * Fast Mode DAG - Skip non-critical operations for speed
 * Used when user wants quick response
 * Total Cost: ~0.5 units (vs ~2.0 units for full)
 */
export const PRODUCT_DETAIL_FAST_DAG: ComposerDAG = {
    ...PRODUCT_DETAIL_DAG,
    name: "productDetailFast",
    description: "Fast product page (product + inventory only)",
    nodes: [
        {
            id: "product",
            fn: "getProduct",
            deps: [],
            cost: 1.0,
            argMap: (input) => ({ productId: input.productId }),
            critical: true,
        },
        {
            id: "inventory",
            fn: "getProductInventory",
            deps: [],
            cost: 0.5,
            argMap: (input) => ({ productId: input.productId }),
            critical: true,
        },
    ],
};

/**
 * Budget Mode DAG - Minimize cost
 * Prioritize cached data, skip expensive operations
 * Total Cost: ~1.0 units
 */
export const PRODUCT_DETAIL_BUDGET_DAG: ComposerDAG = {
    ...PRODUCT_DETAIL_DAG,
    name: "productDetailBudget",
    description: "Budget product page (product + basic info, cache-first)",
    nodes: [
        {
            id: "product",
            fn: "getProduct",
            deps: [],
            cost: 1.0,
            argMap: (input) => ({ productId: input.productId }),
            critical: true,
            cacheFirst: true,
            cacheTTL: 600,
        },
        {
            id: "inventory",
            fn: "getProductInventory",
            deps: [],
            cost: 0.5,
            argMap: (input) => ({ productId: input.productId }),
            critical: true,
            cacheFirst: true,
            cacheTTL: 120,
        },
    ],
};

// ──────────────────────────────────────────────────────────────────────────
// REGISTRY OF ALL COMPOSITIONS
// ──────────────────────────────────────────────────────────────────────────

export const ALL_COMPOSITIONS = {
    // Auth flows
    userRegistration: REGISTRATION_DAG,
    userLogin: LOGIN_DAG,

    // Shopping flows
    browseAndAddToCart: BROWSE_AND_CART_DAG,
    checkoutFlow: CHECKOUT_DAG,

    // Product discovery
    productDetail: PRODUCT_DETAIL_DAG,
    productDetailFast: PRODUCT_DETAIL_FAST_DAG,
    productDetailBudget: PRODUCT_DETAIL_BUDGET_DAG,
};

export default ALL_COMPOSITIONS;