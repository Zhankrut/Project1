/**
 * ═══════════════════════════════════════════════════════════════════════════
 * SWAGGER SETUP UTILITY - Configure Swagger/OpenAPI documentation
 * ═══════════════════════════════════════════════════════════════════════════
 * 
 * Generates and serves Swagger UI for API documentation
 */

import swaggerJsdoc from 'swagger-jsdoc';
import swaggerUi from 'swagger-ui-express';
import { Application } from 'express';

const swaggerDefinition = {
    openapi: '3.0.0',
    info: {
        title: 'E-Commerce Serverless API',
        version: '1.0.0',
        description:
            'E-commerce backend with OTP email auth, Redis caching, Prometheus metrics, and Loki logging.',
        contact: {
            name: 'Zhankrut',
            email: 'zhankrutverma2802@gmail.com',
        },
        license: {
            name: 'ISC',
        },
    },
    servers: [
        {
            url: 'http://localhost:3000',
            description: 'Serverless Offline (Development)',
        },
        {
            url: 'https://api.ecommerce.dev',
            description: 'Production',
        },
    ],
    components: {
        securitySchemes: {
            BearerAuth: {
                type: 'http',
                scheme: 'bearer',
                bearerFormat: 'JWT',
                description: 'JWT Bearer token for authentication',
            },
        },
        schemas: {
            Error: {
                type: 'object',
                properties: {
                    error: { type: 'string', description: 'Error message' },
                    statusCode: { type: 'integer', description: 'HTTP status code' },
                },
            },
            User: {
                type: 'object',
                properties: {
                    id: { type: 'integer' },
                    email: { type: 'string' },
                    phone: { type: 'string' },
                    firstName: { type: 'string' },
                    lastName: { type: 'string' },
                    createdAt: { type: 'string', format: 'date-time' },
                },
            },
            Product: {
                type: 'object',
                properties: {
                    id: { type: 'integer' },
                    name: { type: 'string' },
                    description: { type: 'string' },
                    price: { type: 'number' },
                    stock_quantity: { type: 'integer' },
                    category_id: { type: 'integer' },
                    image_url: { type: 'string' },
                    createdAt: { type: 'string', format: 'date-time' },
                },
            },
            Cart: {
                type: 'object',
                properties: {
                    id: { type: 'integer' },
                    user_id: { type: 'integer' },
                    items: { type: 'array' },
                    total_price: { type: 'number' },
                    createdAt: { type: 'string', format: 'date-time' },
                },
            },
            Order: {
                type: 'object',
                properties: {
                    id: { type: 'integer' },
                    user_id: { type: 'integer' },
                    status: { type: 'string', enum: ['pending', 'processing', 'shipped', 'delivered'] },
                    total_price: { type: 'number' },
                    createdAt: { type: 'string', format: 'date-time' },
                },
            },
        },
    },
    tags: [
        { name: 'User', description: 'Auth, OTP verification & user profile' },
        { name: 'Category', description: 'Product category management' },
        { name: 'Product', description: 'Product CRUD & filters' },
        { name: 'Cart', description: 'Shopping cart operations' },
        { name: 'Order', description: 'Order management' },
        { name: 'Payment', description: 'Payment processing' },
        { name: 'Review', description: 'Product reviews' },
        { name: 'Inventory', description: 'Stock management' },
        { name: 'Admin', description: 'Administrative endpoints' },
    ],
};

/**
 * Setup Swagger UI on Express app
 */
export function setupSwagger(app: Application, serviceName: string = 'API') {
    try {
        const specs = swaggerJsdoc({
            definition: swaggerDefinition,
            apis: ['./src/features/**/*.ts'],
        });

        // Serve Swagger UI
        app.use('/docs', swaggerUi.serve);
        app.get('/docs', swaggerUi.setup(specs, { customCss: getCustomCss() }));

        // Serve OpenAPI JSON directly
        app.get('/docs.json', (req, res) => {
            res.setHeader('Content-Type', 'application/json');
            res.send(specs);
        });

        // Serve OpenAPI YAML
        app.get('/docs.yaml', (req, res) => {
            res.setHeader('Content-Type', 'text/yaml');
            const yaml = require('js-yaml');
            res.send(yaml.dump(specs));
        });

        console.log(`✅ Swagger UI available at: http://localhost:3000/docs`);
        console.log(`✅ OpenAPI JSON: http://localhost:3000/docs.json`);
        console.log(`✅ OpenAPI YAML: http://localhost:3000/docs.yaml`);
    } catch (err) {
        console.error('❌ Failed to setup Swagger:', err);
    }
}

/**
 * Custom CSS for Swagger UI
 */
function getCustomCss() {
    return `
        .topbar { display: none }
        .swagger-ui .topbar { display: none }
        body { margin: 0; padding: 0 }
        .swagger-container { max-width: 1200px; margin: 0 auto }
        .swagger-ui .scheme-container { background-color: #fafafa }
        .swagger-ui .btn { border-radius: 4px }
    `;
}

export default setupSwagger;
