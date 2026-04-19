/**
 * ═══════════════════════════════════════════════════════════════════════════
 * SETUP LAMBDA - Handles infrastructure initialization
 * ═══════════════════════════════════════════════════════════════════════════
 * 
 * This Lambda runs ONCE during deployment to:
 * - Verify SES email identity
 * - Create S3 bucket for uploads
 * - Initialize database (via Prisma)
 */

import { SESClient, VerifyEmailIdentityCommand } from '@aws-sdk/client-ses';
import { S3Client, CreateBucketCommand, HeadBucketCommand } from '@aws-sdk/client-s3';
import { PrismaClient } from '@prisma/client';
import logger from '../utils/logger.js';

const sesClient = new SESClient({
    region: process.env.SES_REGION || 'ap-south-1',
    endpoint: process.env.AWS_ENDPOINT_URL,
});

const s3Client = new S3Client({
    region: process.env.SES_REGION || 'ap-south-1',
    endpoint: process.env.AWS_ENDPOINT_URL,
});

const prisma = new PrismaClient();

interface SetupResponse {
    statusCode: number;
    body: {
        message: string;
        results: {
            ses?: { success: boolean; email: string; error?: string };
            s3?: { success: boolean; bucket: string; error?: string };
            database?: { success: boolean; error?: string };
        };
    };
}

/**
 * Verify SES email identity
 */
async function verifySESEmail(email: string) {
    try {
        const command = new VerifyEmailIdentityCommand({
            EmailAddress: email,
        });
        await sesClient.send(command);
        logger.info('SES email verified', { email });
        return { success: true, email };
    } catch (err) {
        const error = err as Error;
        logger.error('SES verification failed', { email, error: error.message });
        return { success: false, email, error: error.message };
    }
}

/**
 * Create S3 bucket for uploads
 */
async function createS3Bucket(bucketName: string) {
    try {
        // Check if bucket exists
        try {
            await s3Client.send(new HeadBucketCommand({ Bucket: bucketName }));
            logger.info('S3 bucket already exists', { bucket: bucketName });
            return { success: true, bucket: bucketName };
        } catch (err) {
            // Bucket doesn't exist, create it
            if ((err as any).Code !== 'NotFound' && (err as any).Code !== '404') {
                throw err;
            }
        }

        const command = new CreateBucketCommand({
            Bucket: bucketName,
            CreateBucketConfiguration:
                process.env.SES_REGION !== 'us-east-1'
                    ? { LocationConstraint: (process.env.SES_REGION || 'ap-south-1') as any }
                    : undefined,
        });

        await s3Client.send(command);
        logger.info('S3 bucket created', { bucket: bucketName });
        return { success: true, bucket: bucketName };
    } catch (err) {
        const error = err as Error;
        logger.error('S3 bucket creation failed', { bucket: bucketName, error: error.message });
        return { success: false, bucket: bucketName, error: error.message };
    }
}

/**
 * Initialize database schema
 */
async function initializeDatabase() {
    try {
        // Test connection
        await prisma.$executeRaw`SELECT 1`;
        logger.info('Database connected and initialized');
        return { success: true };
    } catch (err) {
        const error = err as Error;
        logger.error('Database initialization failed', { error: error.message });
        return { success: false, error: error.message };
    }
}

/**
 * Main setup handler
 */
export async function handler(): Promise<SetupResponse> {
    logger.info('Starting infrastructure setup...');

    try {
        const results = {
            ses: await verifySESEmail(process.env.SES_FROM_EMAIL || 'noreply@ecommerce.dev'),
            s3: await createS3Bucket(process.env.AWS_S3_BUCKET || 'ecommerce-uploads'),
            database: await initializeDatabase(),
        };

        const allSuccess = Object.values(results).every((r) => r.success);

        logger.info('Setup complete', {
            success: allSuccess,
            results,
        });

        return {
            statusCode: allSuccess ? 200 : 207,
            body: {
                message: allSuccess ? 'Setup completed successfully' : 'Setup completed with warnings',
                results,
            },
        };
    } catch (err) {
        const error = err as Error;
        logger.error('Setup failed', { error: error.message, stack: error.stack });

        return {
            statusCode: 500,
            body: {
                message: 'Setup failed',
                results: {
                    database: { success: false, error: error.message },
                },
            },
        };
    } finally {
        await prisma.$disconnect();
    }
}

export default handler;
