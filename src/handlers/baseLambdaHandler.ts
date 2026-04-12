/**
 * ═══════════════════════════════════════════════════════════════════════════
 * BASE LAMBDA HANDLER - Common utilities for all Lambda functions
 * ═══════════════════════════════════════════════════════════════════════════
 * 
 * Provides:
 * - Standard request/response handling
 * - Error handling and formatting
 * - Logging and correlation IDs
 * - Cold start detection
 */

import logger from '../utils/logger.js';
import type { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from 'aws-lambda';

// Track cold starts
let LAMBDA_WARM = false;

// ──────────────────────────────────────────────────────────────────────────
// TYPES
// ──────────────────────────────────────────────────────────────────────────

export interface LambdaRequest {
    functionName: string;
    payload: Record<string, unknown>;
    correlationId?: string;
}

export interface LambdaResponse {
    statusCode: number;
    body: {
        data?: unknown;
        error?: string;
        source: string;
    };
    metadata?: {
        duration: number;
        coldStart: boolean;
        correlationId?: string;
    };
}

// ──────────────────────────────────────────────────────────────────────────
// HANDLER WRAPPER
// ──────────────────────────────────────────────────────────────────────────

/**
 * Wrap Lambda handler with standard processing
 */
export function createLambdaHandler(
    functionImplementation: (
        payload: Record<string, unknown>,
        context: Context
    ) => Promise<unknown>
) {
    return async (
        event: APIGatewayProxyEvent,
        context: Context
    ): Promise<APIGatewayProxyResult> => {
        const startTime = performance.now();
        const coldStart = !LAMBDA_WARM;
        LAMBDA_WARM = true;

        try {
            // Parse request
            const payload = event.body ? JSON.parse(event.body) : {};
            const correlationId =
                event.headers['x-correlation-id'] ||
                context.requestId;

            logger.info('Lambda handler: request received', {
                functionName: context.functionName,
                correlationId,
                coldStart,
                payload: Object.keys(payload),
            });

            // Execute function
            const result = await functionImplementation(payload, context);

            const duration = performance.now() - startTime;

            logger.info('Lambda handler: request completed', {
                functionName: context.functionName,
                correlationId,
                durationMs: duration.toFixed(2),
            });

            // Format response
            const response: LambdaResponse = {
                statusCode: 200,
                body: {
                    data: result,
                    source: 'lambda',
                },
                metadata: {
                    duration,
                    coldStart,
                    correlationId,
                },
            };

            return {
                statusCode: 200,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(response),
            };
        } catch (err) {
            const duration = performance.now() - startTime;
            const error = err as Error;

            logger.error('Lambda handler: request failed', {
                functionName: context.functionName,
                error: error.message,
                stack: error.stack,
                durationMs: duration.toFixed(2),
            });

            const response: LambdaResponse = {
                statusCode: 500,
                body: {
                    error: error.message,
                    source: 'error',
                },
                metadata: {
                    duration,
                    coldStart,
                },
            };

            return {
                statusCode: 500,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(response),
            };
        }
    };
}

/**
 * Simple synchronous response formatter
 */
export function formatResponse(data: unknown, statusCode: number = 200): APIGatewayProxyResult {
    return {
        statusCode,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            statusCode,
            body: {
                data,
                source: 'lambda',
            },
        }),
    };
}

/**
 * Error response formatter
 */
export function formatErrorResponse(error: Error | string, statusCode: number = 500): APIGatewayProxyResult {
    const errorMsg = typeof error === 'string' ? error : error.message;
    return {
        statusCode,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            statusCode,
            body: {
                error: errorMsg,
                source: 'error',
            },
        }),
    };
}

// ──────────────────────────────────────────────────────────────────────────
// HEALTH CHECK
// ──────────────────────────────────────────────────────────────────────────

/**
 * Lambda warm-up / health check handler
 */
export function handleWarmUp(event: APIGatewayProxyEvent, context: Context): APIGatewayProxyResult {
    if (event.source === 'serverless-plugin-warmup') {
        return {
            statusCode: 200,
            body: JSON.stringify({
                statusCode: 200,
                message: 'lambda warmed up',
                function: context.functionName,
            }),
        };
    }
    return formatResponse({ status: 'ok' });
}
