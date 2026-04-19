/**
 * ═══════════════════════════════════════════════════════════════════════════
 * INVENTORY SERVICE LAMBDA - Handles product inventory and stock management
 * ═══════════════════════════════════════════════════════════════════════════
 */

import 'dotenv/config';
import express, { Application, Request, Response } from 'express';
import type { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from 'aws-lambda';
import serverless from 'serverless-http';
import logger from '../utils/logger.js';

// Import feature routes
import inventoryRoutes from '../features/inventory/routes.js';

// Create Express app for this Lambda
const app: Application = express();

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Health check
app.get('/health', (req: Request, res: Response) => {
    res.json({ status: 'ok', service: 'inventory-lambda' });
});

// Mount routes
app.use('/', inventoryRoutes);

// Error handler
app.use((err: Error, req: Request, res: Response) => {
    logger.error('Inventory Lambda error', { error: err.message, stack: err.stack });
    res.status(500).json({
        error: err.message,
        source: 'inventory-lambda',
    });
});

// Convert to Lambda handler
export const handler = serverless(app);

export default handler;
