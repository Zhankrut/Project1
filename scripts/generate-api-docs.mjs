#!/usr/bin/env node
/**
 * Generate API definitions and export as JSON/YAML/HTML
 * Usage: node scripts/generate-api-docs.mjs
 */

import swaggerJsdoc from 'swagger-jsdoc';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const docsDir = path.join(__dirname, '../docs');

// Create docs directory if it doesn't exist
if (!fs.existsSync(docsDir)) {
    fs.mkdirSync(docsDir, { recursive: true });
}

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

const specs = swaggerJsdoc({
    definition: swaggerDefinition,
    apis: ['./src/features/**/*.ts'],
});

// Save as JSON
const jsonPath = path.join(docsDir, 'openapi.json');
fs.writeFileSync(jsonPath, JSON.stringify(specs, null, 2));
console.log(`✅ Saved: ${jsonPath}`);

// Save as YAML
try {
    const yaml = await import('js-yaml');
    const yamlPath = path.join(docsDir, 'openapi.yaml');
    fs.writeFileSync(yamlPath, yaml.default.dump(specs));
    console.log(`✅ Saved: ${yamlPath}`);
} catch (err) {
    console.warn('⚠️  js-yaml not installed, skipping YAML export');
}

// Generate Postman Collection
const postmanCollection = generatePostmanCollection(specs);
const postmanPath = path.join(docsDir, 'postman-collection.json');
fs.writeFileSync(postmanPath, JSON.stringify(postmanCollection, null, 2));
console.log(`✅ Saved: ${postmanPath}`);

// Generate Markdown documentation
const markdownPath = path.join(docsDir, 'API.md');
fs.writeFileSync(markdownPath, generateMarkdown(specs));
console.log(`✅ Saved: ${markdownPath}`);

console.log('\n📚 API documentation generated successfully!');
console.log(`📂 Location: ${docsDir}/`);
console.log('📋 Files:');
console.log('   - openapi.json (OpenAPI specification)');
console.log('   - openapi.yaml (OpenAPI YAML)');
console.log('   - postman-collection.json (For Postman import)');
console.log('   - API.md (Markdown documentation)');

/**
 * Generate Postman Collection from OpenAPI spec
 */
function generatePostmanCollection(spec) {
    const collection = {
        info: {
            name: spec.info.title,
            description: spec.info.description,
            version: spec.info.version,
        },
        item: [],
    };

    for (const [path, methods] of Object.entries(spec.paths || {})) {
        for (const [method, details] of Object.entries(methods)) {
            if (method === 'parameters') continue;

            const request = {
                name: details.summary || `${method.toUpperCase()} ${path}`,
                request: {
                    method: method.toUpperCase(),
                    url: `{{base_url}}${path}`,
                    description: details.description,
                },
            };

            collection.item.push(request);
        }
    }

    return {
        info: collection.info,
        item: collection.item,
        variable: [
            {
                key: 'base_url',
                value: 'http://localhost:3000',
            },
        ],
    };
}

/**
 * Generate Markdown documentation from OpenAPI spec
 */
function generateMarkdown(spec) {
    let md = `# ${spec.info.title}\n\n`;
    md += `**Version:** ${spec.info.version}\n\n`;
    md += `**Description:** ${spec.info.description}\n\n`;

    // Servers
    md += `## Servers\n\n`;
    for (const server of spec.servers || []) {
        md += `- **${server.description}**: \`${server.url}\`\n`;
    }

    // Endpoints by tag
    const endpointsByTag = {};
    for (const [path, methods] of Object.entries(spec.paths || {})) {
        for (const [method, details] of Object.entries(methods)) {
            if (method === 'parameters') continue;

            const tag = (details.tags?.[0]) || 'Other';
            if (!endpointsByTag[tag]) {
                endpointsByTag[tag] = [];
            }

            endpointsByTag[tag].push({
                method: method.toUpperCase(),
                path,
                summary: details.summary,
                description: details.description,
            });
        }
    }

    for (const [tag, endpoints] of Object.entries(endpointsByTag)) {
        md += `\n## ${tag}\n\n`;
        for (const endpoint of endpoints) {
            md += `### ${endpoint.method} ${endpoint.path}\n`;
            md += `**Summary:** ${endpoint.summary || 'N/A'}\n\n`;
            if (endpoint.description) {
                md += `**Description:** ${endpoint.description}\n\n`;
            }
        }
    }

    return md;
}
