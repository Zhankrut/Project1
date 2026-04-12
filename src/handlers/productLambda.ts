/**
 * ═══════════════════════════════════════════════════════════════════════════
 * PRODUCT SERVICE LAMBDA - Handles products, categories, and reviews
 * ═══════════════════════════════════════════════════════════════════════════
 */

import 'dotenv/config';
import express, { Application, Request, Response } from 'express';
import type { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from 'aws-lambda';
import serverless from 'serverless-http';
import logger from '../utils/logger.js';

// Import feature routes
import productRoutes from '../features/products/routes.js';
import categoryRoutes from '../features/categories/routes.js';
import reviewRoutes from '../features/reviews/routes.js';

// Create Express app for this Lambda
const app: Application = express();

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Health check
app.get('/health', (req: Request, res: Response) => {
    res.json({ status: 'ok', service: 'product-lambda' });
});

// Mount routes
app.use('/products', productRoutes);
app.use('/categories', categoryRoutes);
app.use('/reviews', reviewRoutes);

// Error handler
app.use((err: Error, req: Request, res: Response) => {
    logger.error('Product Lambda error', { error: err.message, stack: err.stack });
    res.status(500).json({
        error: err.message,
        source: 'product-lambda',
    });
});

// Convert to Lambda handler
export const handler = serverless(app);

export default handler;
