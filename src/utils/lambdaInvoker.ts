/**
 * ═══════════════════════════════════════════════════════════════════════════
 * LAMBDA INVOKER - AWS SDK wrapper for cross-Lambda invocation
 * ═══════════════════════════════════════════════════════════════════════════
 * 
 * Handles:
 * - Invoking Lambda functions by name
 * - Retrying failed invocations
 * - Error handling and logging
 * - Response parsing and validation
 * - Local vs. production invocation modes
 */

import { Lambda } from '@aws-sdk/client-lambda';
import logger from './logger.js';
import { cacheGet, cacheSet } from '../reddis/client.js';
import { getLambdaConfig, getLambdaEndpoint } from '../features/composer/lambdaRegistry.js';

// ──────────────────────────────────────────────────────────────────────────
// CONFIGURATION
// ──────────────────────────────────────────────────────────────────────────

const NODE_ENV = process.env.NODE_ENV || 'dev';
const AWS_REGION = process.env.AWS_REGION || 'ap-south-1';
const ENABLE_LAMBDA_INVOKER = process.env.ENABLE_LAMBDA_INVOKER !== 'false';

// Initialize AWS Lambda client (only in non-dev environments)
let lambdaClient: Lambda | null = null;

if (NODE_ENV !== 'dev' && ENABLE_LAMBDA_INVOKER) {
    lambdaClient = new Lambda({
        region: AWS_REGION,
        endpoint: process.env.LAMBDA_ENDPOINT_URL,
    });
}

// ──────────────────────────────────────────────────────────────────────────
// TYPES
// ──────────────────────────────────────────────────────────────────────────

export interface InvokeOptions {
    /** Invocation type: 'RequestResponse' (sync) or 'Event' (async) */
    invocationType?: 'RequestResponse' | 'Event' | 'DryRun';

    /** Retry count on failure */
    retries?: number;

    /** Retry delay in ms */
    retryDelay?: number;

    /** Cache response for this duration (seconds) */
    cacheTTL?: number;

    /** Request ID for tracing */
    requestId?: string;
}

export interface InvokeResult {
    success: boolean;
    data?: unknown;
    source: 'cache' | 'lambda' | 'error';
    error?: string;
    metadata?: {
        duration: number;
        coldStart?: boolean;
        invocationId?: string;
    };
}

// ──────────────────────────────────────────────────────────────────────────
// CACHE KEY GENERATORS
// ──────────────────────────────────────────────────────────────────────────

/**
 * Generate cache key for Lambda invocation
 */
function getCacheKey(functionName: string, payload: Record<string, unknown>): string {
    const payloadHash = JSON.stringify(payload)
        .split('')
        .reduce((a, b) => {
            a = (a << 5) - a + b.charCodeAt(0);
            return a & a;
        }, 0);
    return `lambda:invoke:${functionName}:${Math.abs(payloadHash)}`;
}

// ──────────────────────────────────────────────────────────────────────────
// RETRY LOGIC
// ──────────────────────────────────────────────────────────────────────────

/**
 * Exponential backoff retry
 */
async function delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

async function invokeWithRetry<T>(
    fn: () => Promise<T>,
    retries: number = 3,
    baseDelay: number = 100
): Promise<T> {
    let lastError: Error | null = null;

    for (let attempt = 0; attempt <= retries; attempt++) {
        try {
            return await fn();
        } catch (err) {
            lastError = err as Error;
            if (attempt < retries) {
                const waitTime = baseDelay * Math.pow(2, attempt);
                logger.warn(`Lambda invocation failed (attempt ${attempt + 1}/${retries + 1}), retrying in ${waitTime}ms`, {
                    error: lastError.message,
                });
                await delay(waitTime);
            }
        }
    }

    throw lastError || new Error('Max retries exceeded');
}

// ──────────────────────────────────────────────────────────────────────────
// MAIN INVOKER
// ──────────────────────────────────────────────────────────────────────────

/**
 * Invoke a Lambda function by name with intelligent routing
 * 
 * In development: returns mock response
 * In production: invokes actual Lambda via AWS SDK
 * 
 * @param functionName - Name of function in registry
 * @param payload - Input payload for the function
 * @param options - Invocation options (retries, cache, etc)
 * @returns Result with data and metadata
 */
export async function invokeLambda(
    functionName: string,
    payload: Record<string, unknown>,
    options: InvokeOptions = {}
): Promise<InvokeResult> {
    const {
        invocationType = 'RequestResponse',
        retries = 3,
        retryDelay = 100,
        cacheTTL = 0,
        requestId = undefined,
    } = options;

    // Get Lambda config
    const config = getLambdaConfig(functionName);
    if (!config) {
        logger.error('Lambda invoker: function not found in registry', { functionName });
        return {
            success: false,
            source: 'error',
            error: `Function "${functionName}" not registered`,
        };
    }

    // Check cache if TTL is set
    if (cacheTTL > 0) {
        const cacheKey = getCacheKey(functionName, payload);
        try {
            const cached = await cacheGet(cacheKey);
            if (cached) {
                logger.debug('Lambda invoker: response from cache', { functionName, cacheKey });
                return {
                    success: true,
                    data: cached,
                    source: 'cache',
                };
            }
        } catch (err) {
            logger.warn('Lambda invoker: cache lookup failed', {
                functionName,
                error: (err as Error).message,
            });
        }
    }

    // Invoke Lambda
    const startTime = performance.now();
    try {
        const result = await invokeWithRetry(
            () => invokeLambdaInternal(config.lambdaName, payload, invocationType),
            retries,
            retryDelay
        );

        const duration = performance.now() - startTime;

        // Cache the result if TTL is set
        if (cacheTTL > 0) {
            const cacheKey = getCacheKey(functionName, payload);
            try {
                await cacheSet(cacheKey, result, cacheTTL);
            } catch (err) {
                logger.warn('Lambda invoker: cache set failed', {
                    functionName,
                    error: (err as Error).message,
                });
            }
        }

        logger.info('Lambda invoker: invocation succeeded', {
            functionName,
            lambdaName: config.lambdaName,
            durationMs: duration.toFixed(2),
        });

        return {
            success: true,
            data: result,
            source: 'lambda',
            metadata: {
                duration,
                invocationId: requestId,
            },
        };
    } catch (err) {
        const duration = performance.now() - startTime;
        const errorMsg = (err as Error).message;

        logger.error('Lambda invoker: invocation failed', {
            functionName,
            lambdaName: config.lambdaName,
            error: errorMsg,
            durationMs: duration.toFixed(2),
        });

        return {
            success: false,
            source: 'error',
            error: errorMsg,
            metadata: {
                duration,
                invocationId: requestId,
            },
        };
    }
}

// ──────────────────────────────────────────────────────────────────────────
// INTERNAL INVOCATION
// ──────────────────────────────────────────────────────────────────────────

/**
 * Internal Lambda invocation handler
 */
async function invokeLambdaInternal(
    lambdaName: string,
    payload: Record<string, unknown>,
    invocationType: string = 'RequestResponse'
): Promise<unknown> {
    if (NODE_ENV === 'dev') {
        // Development: mock invocation
        logger.debug('Lambda invoker: dev mode - returning mock response', {
            lambdaName,
            payloadKeys: Object.keys(payload),
        });

        return {
            statusCode: 200,
            body: {
                data: payload, // Echo the payload as response
                source: 'mock',
            },
        };
    }

    // Production: invoke via AWS SDK
    if (!lambdaClient) {
        throw new Error('Lambda client not initialized. Check NODE_ENV and credentials.');
    }

    try {
        const functionName = `ecommerce-api-${lambdaName}`;

        const response = await lambdaClient.invoke({
            FunctionName: functionName,
            InvocationType: invocationType as any,
            Payload: JSON.stringify({
                body: JSON.stringify(payload),
            }),
        });

        // Parse response
        if (!response.Payload) {
            throw new Error('No payload in Lambda response');
        }

        const payloadStr = typeof response.Payload === 'string'
            ? response.Payload
            : new TextDecoder().decode(response.Payload as Uint8Array);

        const parsedResponse = JSON.parse(payloadStr);

        // Extract actual response from Lambda
        if (parsedResponse.body && typeof parsedResponse.body === 'string') {
            return JSON.parse(parsedResponse.body);
        }

        return parsedResponse;
    } catch (err) {
        throw new Error(
            `Lambda invocation failed: ${(err as Error).message}`
        );
    }
}

// ──────────────────────────────────────────────────────────────────────────
// BATCH INVOCATION
// ──────────────────────────────────────────────────────────────────────────

/**
 * Invoke multiple Lambda functions in parallel
 */
export async function invokeLambdaBatch(
    requests: Array<{
        functionName: string;
        payload: Record<string, unknown>;
        options?: InvokeOptions;
    }>
): Promise<InvokeResult[]> {
    return Promise.all(
        requests.map((req) =>
            invokeLambda(req.functionName, req.payload, req.options)
        )
    );
}

// ──────────────────────────────────────────────────────────────────────────
// HEALTH CHECK
// ──────────────────────────────────────────────────────────────────────────

/**
 * Test Lambda connectivity
 */
export async function checkLambdaHealth(lambdaName: string): Promise<boolean> {
    try {
        if (NODE_ENV === 'dev') {
            return true; // Always healthy in dev
        }

        const result = await invokeLambda(
            'getSystemMetrics', // Use a lightweight function
            {},
            { retries: 1 }
        );

        return result.success;
    } catch (err) {
        logger.error('Lambda health check failed', {
            lambdaName,
            error: (err as Error).message,
        });
        return false;
    }
}

/**
 * Check health of all Lambdas
 */
export async function checkAllLambdasHealth(): Promise<Record<string, boolean>> {
    const lambdaNames = [
        'user-lambda',
        'product-lambda',
        'cart-lambda',
        'order-lambda',
        'payment-lambda',
        'admin-lambda',
    ];

    const results: Record<string, boolean> = {};

    for (const name of lambdaNames) {
        results[name] = await checkLambdaHealth(name);
    }

    return results;
}
