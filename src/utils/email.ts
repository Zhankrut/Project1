import { SESClient, SendEmailCommand } from "@aws-sdk/client-ses";
import logger from "./logger.js";

const SES_REGION = process.env.SES_REGION || process.env.AWS_REGION || "ap-south-1";
const SES_FROM_EMAIL = process.env.SES_FROM_EMAIL || "noreply@ecommerce.dev";
const AWS_ENDPOINT = process.env.AWS_ENDPOINT_URL;

const sesClient = new SESClient({
  region: SES_REGION,
  ...(AWS_ENDPOINT && {
    endpoint: AWS_ENDPOINT,
    credentials: {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID || "test",
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || "test",
    },
  }),
});

/**
 * Generate a cryptographically-ish random 6-digit OTP.
 */
export function generateOtp(): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

/**
 * Send an OTP email via AWS SES.
 */
export async function sendOtpEmail(
  to: string,
  otp: string,
  type: "register" | "reset-password" | "login-verify"
): Promise<boolean> {
  const subjects: Record<string, string> = {
    register: "Verify Your E-Commerce Account",
    "reset-password": "Password Reset OTP",
    "login-verify": "Login Verification Code",
  };

  const bodies: Record<string, string> = {
    register: `
      <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px;">
        <h2 style="color: #1a1a2e; border-bottom: 2px solid #e94560; padding-bottom: 12px;">Welcome to E-Commerce!</h2>
        <p>Thank you for registering. Please verify your email address using the OTP below:</p>
        <div style="background: #f8f9fa; border-radius: 8px; padding: 20px; text-align: center; margin: 20px 0;">
          <span style="font-size: 32px; font-weight: bold; letter-spacing: 8px; color: #e94560;">${otp}</span>
        </div>
        <p style="color: #666; font-size: 14px;">This code expires in <strong>10 minutes</strong>. Do not share it with anyone.</p>
      </div>
    `,
    "reset-password": `
      <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px;">
        <h2 style="color: #1a1a2e; border-bottom: 2px solid #e94560; padding-bottom: 12px;">Password Reset Request</h2>
        <p>You requested a password reset. Use the OTP below to reset your password:</p>
        <div style="background: #f8f9fa; border-radius: 8px; padding: 20px; text-align: center; margin: 20px 0;">
          <span style="font-size: 32px; font-weight: bold; letter-spacing: 8px; color: #e94560;">${otp}</span>
        </div>
        <p style="color: #666; font-size: 14px;">This code expires in <strong>10 minutes</strong>. If you didn't request this, ignore this email.</p>
      </div>
    `,
    "login-verify": `
      <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px;">
        <h2 style="color: #1a1a2e; border-bottom: 2px solid #e94560; padding-bottom: 12px;">Login Verification</h2>
        <p>Enter this code to complete your login:</p>
        <div style="background: #f8f9fa; border-radius: 8px; padding: 20px; text-align: center; margin: 20px 0;">
          <span style="font-size: 32px; font-weight: bold; letter-spacing: 8px; color: #e94560;">${otp}</span>
        </div>
        <p style="color: #666; font-size: 14px;">This code expires in <strong>10 minutes</strong>.</p>
      </div>
    `,
  };

  try {
    const command = new SendEmailCommand({
      Source: SES_FROM_EMAIL,
      Destination: { ToAddresses: [to] },
      Message: {
        Subject: { Data: subjects[type], Charset: "UTF-8" },
        Body: {
          Html: { Data: bodies[type], Charset: "UTF-8" },
        },
      },
    });

    const response = await sesClient.send(command);
    if (response.$metadata.httpStatusCode != 200) {
      return false;
    }

    return true; // ✅ added
  } catch (err) {
    logger.error("Failed to send OTP email", {
      to,
      type,
      error: (err as Error).message,
    });
    return false; // ✅ added
  }
}

/**
 * Send a generic email via AWS SES.
 */
export async function sendEmail(
  to: string,
  subject: string,
  body: string,
  isHtml: boolean = true
): Promise<boolean> {
  try {
    const command = new SendEmailCommand({
      Source: SES_FROM_EMAIL,
      Destination: { ToAddresses: [to] },
      Message: {
        Subject: { Data: subject, Charset: "UTF-8" },
        Body: isHtml
          ? { Html: { Data: body, Charset: "UTF-8" } }
          : { Text: { Data: body, Charset: "UTF-8" } },
      },
    });

    const response = await sesClient.send(command);
    if (response.$metadata.httpStatusCode !== 200) {
      return false;
    }

    logger.info("Email sent", { to, subject });
    return true;
  } catch (err) {
    logger.error("Failed to send email", {
      to,
      subject,
      error: (err as Error).message,
    });
    return false;
  }
}