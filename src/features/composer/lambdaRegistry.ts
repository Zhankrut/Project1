/**
 * ═══════════════════════════════════════════════════════════════════════════
 * LAMBDA REGISTRY - Maps function names to Lambda endpoints
 * ═══════════════════════════════════════════════════════════════════════════
 * 
 * ARCHITECTURE:
 * 
 * All Lambdas are PEER SERVICES (equal, independent):
 * ┌─────────────┐  ┌──────────────┐  ┌─────────────┐
 * │ User Lambda │  │Product Lambda│  │ Cart Lambda │
 * └─────────────┘  └──────────────┘  └─────────────┘
 *        │                 │                │
 *        └─────────┬───────┴────────┬──────┘
 *                  │                │
 *           ┌──────▼───┐      ┌────▼──────┐
 *           │ Registry │      │  Other    │
 *           │ (inside  │      │  Lambdas  │
 *           │Composer) │      │           │
 *           └──────────┘      └───────────┘
 * 
 * COMPOSER LAMBDA (Orchestrator, peer to others):
 * - Holds this registry
 * - Holds DAG definitions
 * - Knows endpoint/ARN of every other Lambda
 * - When client calls /compose endpoint:
 *   - Looks up DAG for the function
 *   - Invokes sequence of User/Product/Order Lambdas
 *   - Returns orchestrated result
 * 
 * How it's NOT:
 * ✗ Composer is NOT a wrapper around all requests
 * ✗ All traffic does NOT flow through Composer
 * ✗ Composer is NOT a dispatcher for regular API calls
 * 
 * How it IS:
 * ✓ Composer is ONE Lambda among many (peer)
 * ✓ Composer specializes in orchestration/coordination
 * ✓ Other Lambdas handle their own direct API calls
 * ✓ Composer invokes other Lambdas only for orchestrated workflows
 */

export interface LambdaEndpoint {
    /** Lambda service name (e.g., "user-lambda") */
    name: string;

    /** Lambda ARN for InvokeFunction calls */
    arn?: string;

    /** HTTP endpoint for direct calls (dev mode) */
    httpUrl?: string;

    /** Environment where this Lambda exists */
    environment: 'dev' | 'prod';
}

export interface LambdaFunctionDef {
    /** Name of the function (e.g., "loginUser", "getProduct") */
    functionName: string;

    /** Which Lambda handles this function */
    lambdaName: string;

    /** Execution type: 'sequential' or 'parallel' */
    executionType: 'sequential' | 'parallel';

    /** Timeout in milliseconds */
    timeout: number;

    /** Function cost units (for metrics) */
    cost: number;

    /** Whether this is a critical path function */
    critical: boolean;

    /** Description */
    description: string;
}

/**
 * Lambda Endpoints - All Peer Services
 * This lives INSIDE Composer Lambda
 * When Composer needs to call another Lambda, it uses this registry
 */
export const LAMBDA_ENDPOINTS: Record<string, LambdaEndpoint> = {
    'user-lambda': {
        name: 'user-lambda',
        environment: process.env.NODE_ENV === 'prod' ? 'prod' : 'dev',
        arn: process.env.USER_LAMBDA_ARN,
        httpUrl: process.env.USER_LAMBDA_URL || 'http://localhost:3001/user',
    },
    'product-lambda': {
        name: 'product-lambda',
        environment: process.env.NODE_ENV === 'prod' ? 'prod' : 'dev',
        arn: process.env.PRODUCT_LAMBDA_ARN,
        httpUrl: process.env.PRODUCT_LAMBDA_URL || 'http://localhost:3002/products',
    },
    'cart-lambda': {
        name: 'cart-lambda',
        environment: process.env.NODE_ENV === 'prod' ? 'prod' : 'dev',
        arn: process.env.CART_LAMBDA_ARN,
        httpUrl: process.env.CART_LAMBDA_URL || 'http://localhost:3003/cart',
    },
    'order-lambda': {
        name: 'order-lambda',
        environment: process.env.NODE_ENV === 'prod' ? 'prod' : 'dev',
        arn: process.env.ORDER_LAMBDA_ARN,
        httpUrl: process.env.ORDER_LAMBDA_URL || 'http://localhost:3004/orders',
    },
    'payment-lambda': {
        name: 'payment-lambda',
        environment: process.env.NODE_ENV === 'prod' ? 'prod' : 'dev',
        arn: process.env.PAYMENT_LAMBDA_ARN,
        httpUrl: process.env.PAYMENT_LAMBDA_URL || 'http://localhost:3005/payment',
    },
    'admin-lambda': {
        name: 'admin-lambda',
        environment: process.env.NODE_ENV === 'prod' ? 'prod' : 'dev',
        arn: process.env.ADMIN_LAMBDA_ARN,
        httpUrl: process.env.ADMIN_LAMBDA_URL || 'http://localhost:3006/admin',
    },
};

/**
 * Function Registry - Maps functions to which Lambda handles them
 * This is consumed by Composer when building DAGs
 */
export const LAMBDA_REGISTRY: Record<string, LambdaFunctionDef> = {
    // USER LAMBDA FUNCTIONS
    loginUser: {
        functionName: 'loginUser',
        lambdaName: 'user-lambda',
        executionType: 'sequential',
        timeout: 5000,
        cost: 0.5,
        critical: true,
        description: 'Authenticate user with email/password',
    },

    registerUser: {
        functionName: 'registerUser',
        lambdaName: 'user-lambda',
        executionType: 'sequential',
        timeout: 5000,
        cost: 1,
        critical: true,
        description: 'Create new user account',
    },

    getUserProfile: {
        functionName: 'getUserProfile',
        lambdaName: 'user-lambda',
        executionType: 'parallel',
        timeout: 3000,
        cost: 0.3,
        critical: true,
        description: 'Fetch user profile information',
    },

    // PRODUCT LAMBDA FUNCTIONS
    getProduct: {
        functionName: 'getProduct',
        lambdaName: 'product-lambda',
        executionType: 'parallel',
        timeout: 5000,
        cost: 1,
        critical: true,
        description: 'Fetch product details with category',
    },

    getProductReviews: {
        functionName: 'getProductReviews',
        lambdaName: 'product-lambda',
        executionType: 'parallel',
        timeout: 3000,
        cost: 1,
        critical: false,
        description: 'Fetch product reviews and ratings',
    },

    getProductInventory: {
        functionName: 'getProductInventory',
        lambdaName: 'product-lambda',
        executionType: 'parallel',
        timeout: 3000,
        cost: 0.5,
        critical: true,
        description: 'Check product stock availability',
    },

    // CART LAMBDA FUNCTIONS
    getCart: {
        functionName: 'getCart',
        lambdaName: 'cart-lambda',
        executionType: 'parallel',
        timeout: 3000,
        cost: 0.5,
        critical: true,
        description: 'Fetch user cart items',
    },

    addToCart: {
        functionName: 'addToCart',
        lambdaName: 'cart-lambda',
        executionType: 'sequential',
        timeout: 5000,
        cost: 0.5,
        critical: true,
        description: 'Add item to user cart',
    },

    // ORDER LAMBDA FUNCTIONS
    createOrder: {
        functionName: 'createOrder',
        lambdaName: 'order-lambda',
        executionType: 'sequential',
        timeout: 10000,
        cost: 2,
        critical: true,
        description: 'Create new order from cart',
    },

    calculateOrderAmount: {
        functionName: 'calculateOrderAmount',
        lambdaName: 'order-lambda',
        executionType: 'parallel',
        timeout: 3000,
        cost: 0.8,
        critical: true,
        description: 'Calculate order total with tax/discount',
    },

    // PAYMENT LAMBDA FUNCTIONS
    processPayment: {
        functionName: 'processPayment',
        lambdaName: 'payment-lambda',
        executionType: 'sequential',
        timeout: 15000,
        cost: 2,
        critical: true,
        description: 'Process payment with payment gateway',
    },
};

/**
 * Get Lambda endpoint configuration
 */
export function getLambdaEndpoint(lambdaName: string): LambdaEndpoint | null {
    return LAMBDA_ENDPOINTS[lambdaName] || null;
}

/**
 * Get Lambda config for a function
 */
export function getLambdaConfig(functionName: string): LambdaFunctionDef | null {
    return LAMBDA_REGISTRY[functionName] || null;
}

/**
 * Get all Lambda endpoints
 */
export function getAllLambdaEndpoints(): LambdaEndpoint[] {
    return Object.values(LAMBDA_ENDPOINTS);
}

/**
 * Get all Lambda names
 */
export function getLambdaNames(): string[] {
    return Object.keys(LAMBDA_ENDPOINTS);
}
