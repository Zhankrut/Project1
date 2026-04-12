import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import logger from "./logger.js";

const S3_BUCKET = process.env.AWS_S3_BUCKET || "ecommerce-uploads";
const AWS_ENDPOINT = process.env.AWS_ENDPOINT_URL;
const AWS_REGION = process.env.AWS_REGION || "ap-south-1";

const s3Client = new S3Client({
    region: AWS_REGION,
    ...(AWS_ENDPOINT && { endpoint: AWS_ENDPOINT }),
    forcePathStyle: true,
    credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID || "test",
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || "test",
    },
});

// ────────── Upload File to S3 ──────────

export async function uploadToS3(
    key: string,
    buffer: Buffer,
    contentType: string
): Promise<{ success: boolean; url?: string; error?: string }> {
    try {
        const command = new PutObjectCommand({
            Bucket: S3_BUCKET,
            Key: key,
            Body: buffer,
            ContentType: contentType,
        });

        await s3Client.send(command);
        const url = `${AWS_ENDPOINT || `https://${S3_BUCKET}.s3.${AWS_REGION}.amazonaws.com`}/${key}`;

        logger.info("File uploaded to S3", { key, size: buffer.length });
        return { success: true, url };
    } catch (error) {
        const errorMsg = error instanceof Error ? error.message : "Unknown error";
        logger.error("S3 upload failed", { key, error: errorMsg });
        return { success: false, error: errorMsg };
    }
}

// ────────── Delete File from S3 ──────────

export async function deleteFromS3(key: string): Promise<{ success: boolean; error?: string }> {
    try {
        const command = new DeleteObjectCommand({
            Bucket: S3_BUCKET,
            Key: key,
        });

        await s3Client.send(command);

        logger.info("File deleted from S3", { key });
        return { success: true };
    } catch (error) {
        const errorMsg = error instanceof Error ? error.message : "Unknown error";
        logger.error("S3 delete failed", { key, error: errorMsg });
        return { success: false, error: errorMsg };
    }
}

// ────────── Get Signed URL (for private access) ──────────

export async function getSignedS3Url(
    key: string,
    expirationSeconds = 3600
): Promise<{ success: boolean; url?: string; error?: string }> {
    try {
        const command = new GetObjectCommand({
            Bucket: S3_BUCKET,
            Key: key,
        });

        const url = await getSignedUrl(s3Client, command, { expiresIn: expirationSeconds });

        logger.info("Signed URL generated", { key });
        return { success: true, url };
    } catch (error) {
        const errorMsg = error instanceof Error ? error.message : "Unknown error";
        logger.error("Failed to generate signed URL", { key, error: errorMsg });
        return { success: false, error: errorMsg };
    }
}

// ────────── Generate S3 Key ──────────

export function generateS3Key(folder: string, fileName: string, userId?: number): string {
    const timestamp = Date.now();
    const uniqueName = `${timestamp}-${fileName}`;
    return userId ? `${folder}/user-${userId}/${uniqueName}` : `${folder}/${uniqueName}`;
}

// ────────── Validate Image ──────────

export function isValidImageType(contentType: string): boolean {
    const validTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];
    return validTypes.includes(contentType);
}

// ────────── Extract file name from S3 key ──────────

export function extractFileNameFromKey(key: string): string {
    return key.split("/").pop() || key;
}
