/**
 * ═══════════════════════════════════════════════════════════════════════════
 * USER SERVICE LAMBDA - Handles user authentication and profile operations
 * ═══════════════════════════════════════════════════════════════════════════
 */

import 'dotenv/config';
import express, { Application, Request, Response } from 'express';
import type { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from 'aws-lambda';
import serverless from 'serverless-http';
import logger from '../utils/logger.js';

// Import feature routes
import userRoutes from '../features/user/routes.js';

// Create Express app for this Lambda
const app: Application = express();

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Health check
app.get('/health', (req: Request, res: Response) => {
    res.json({ status: 'ok', service: 'user-lambda' });
});

// Mount routes
app.use('/', userRoutes);

// Error handler
app.use((err: Error, req: Request, res: Response) => {
    logger.error('User Lambda error', { error: err.message, stack: err.stack });
    res.status(500).json({
        error: err.message,
        source: 'user-lambda',
    });
});

// Convert to Lambda handler
export const handler = serverless(app);

export default handler;
