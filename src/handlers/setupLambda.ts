/**
 * ═══════════════════════════════════════════════════════════════════════════
 * SETUP LAMBDA - Handles infrastructure initialization
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * This Lambda runs ONCE during deployment to:
 * - Create S3 bucket for uploads
 * - Verify database connectivity
 */

import { S3Client, CreateBucketCommand, HeadBucketCommand } from "@aws-sdk/client-s3";
import { dbQuery, closePool } from "../db/pg.js";
import logger from "../utils/logger.js";

const s3Client = new S3Client({
  region: process.env.AWS_REGION || "ap-south-1",
  endpoint: process.env.AWS_ENDPOINT_URL,
});

interface SetupResponse {
  statusCode: number;
  body: {
    message: string;
    results: {
      s3?: { success: boolean; bucket: string; error?: string };
      database?: { success: boolean; error?: string };
    };
  };
}

async function createS3Bucket(bucketName: string) {
  try {
    try {
      await s3Client.send(new HeadBucketCommand({ Bucket: bucketName }));
      logger.info("S3 bucket already exists", { bucket: bucketName });
      return { success: true, bucket: bucketName };
    } catch (err) {
      if ((err as { Code?: string }).Code !== "NotFound" && (err as { Code?: string }).Code !== "404") {
        throw err;
      }
    }

    const command = new CreateBucketCommand({
      Bucket: bucketName,
      CreateBucketConfiguration:
        process.env.AWS_REGION !== "us-east-1"
          ? { LocationConstraint: (process.env.AWS_REGION || "ap-south-1") as never }
          : undefined,
    });

    await s3Client.send(command);
    logger.info("S3 bucket created", { bucket: bucketName });
    return { success: true, bucket: bucketName };
  } catch (err) {
    const error = err as Error;
    logger.error("S3 bucket creation failed", { bucket: bucketName, error: error.message });
    return { success: false, bucket: bucketName, error: error.message };
  }
}

async function initializeDatabase() {
  try {
    await dbQuery("SELECT 1");
    logger.info("Database connected and initialized");
    return { success: true };
  } catch (err) {
    const error = err as Error;
    logger.error("Database initialization failed", { error: error.message });
    return { success: false, error: error.message };
  }
}

export async function handler(): Promise<SetupResponse> {
  logger.info("Starting infrastructure setup...");

  try {
    const results = {
      s3: await createS3Bucket(process.env.AWS_S3_BUCKET || `ecommerce-api-${process.env.NODE_ENV || "dev"}-uploads`),
      database: await initializeDatabase(),
    };

    const allSuccess = Object.values(results).every((result) => result.success);

    logger.info("Setup complete", {
      success: allSuccess,
      results,
    });

    return {
      statusCode: allSuccess ? 200 : 207,
      body: {
        message: allSuccess ? "Setup completed successfully" : "Setup completed with warnings",
        results,
      },
    };
  } catch (err) {
    const error = err as Error;
    logger.error("Setup failed", { error: error.message, stack: error.stack });

    return {
      statusCode: 500,
      body: {
        message: "Setup failed",
        results: {
          database: { success: false, error: error.message },
        },
      },
    };
  } finally {
    await closePool();
  }
}

export default handler;
