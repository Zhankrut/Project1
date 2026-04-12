/**
 * ═══════════════════════════════════════════════════════════════════════════
 * COMPOSER ORCHESTRATOR LAMBDA
 * ═══════════════════════════════════════════════════════════════════════════
 * 
 * A standalone Lambda function that acts as an orchestrator.
 * 
 * Role:
 * - Knows the addresses/ARNs of all other Lambdas
 * - Holds DAG (Directed Acyclic Graph) definitions
 * - Manages execution order and dependencies between Lambdas
 * - Coordinates parallel and sequential Lambda invocations
 * - NOT a central dispatcher for all traffic, but a specialist for orchestration
 * 
 * Input:
 * - Function name (e.g., "loginUser", "processCheckout")
 * - Input payload
 * - Composer looks up the DAG for this function
 * - Composer executes the DAG in optimal order
 * 
 * Output:
 * - Result from the orchestrated execution
 * - Cost analysis
 * - Execution log showing which Lambdas were called
 */

import 'dotenv/config';
import express, { Application, Request, Response } from 'express';
import type { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from 'aws-lambda';
import serverless from 'serverless-http';
import logger from '../utils/logger.js';

// Import composer routes
import composerRoutes from '../features/composer/routes.js';

// Create Express app for Composer Lambda
const app: Application = express();

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ─── Composer Routes ───
// This Lambda handles orchestration endpoints
// /compose/execute - Execute a composition (local DAG)
// /compose/lambda/invoke - Invoke another Lambda directly
// /compose/lambda/dag - Execute multi-Lambda DAG
// /compose/registry - List all functions
app.use('/', composerRoutes);

// Health check
app.get('/health', (req: Request, res: Response) => {
    res.json({
        status: 'ok',
        service: 'composer-lambda',
        role: 'orchestrator',
        description: 'DAG-based Lambda orchestration'
    });
});

// Error handler
app.use((err: Error, req: Request, res: Response) => {
    logger.error('Composer Lambda error', { error: err.message, stack: err.stack });
    res.status(500).json({
        error: err.message,
        source: 'composer-lambda',
    });
});

// Convert to Lambda handler
export const handler = serverless(app);

export default handler;
