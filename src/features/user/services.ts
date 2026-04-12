import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import prisma from "../../db/prisma.js";
import { sessionSet, sessionDel, cacheGet, cacheSet, cacheDel, storeOtpAttempts } from "../../reddis/client.js";
import { generateOtp, sendOtpEmail } from "../../utils/email.js";
import { uploadToS3, deleteFromS3, generateS3Key } from "../../utils/s3.js";
import logger from "../../utils/logger.js";
import type {
  ServiceResult,
  RegisterInput,
  LoginInput,
  VerifyOtpInput,
  ChangePasswordInput,
  ResetPasswordInput,
  UpdateProfileInput,
} from "../../types/index.js";


const JWT_SECRET = process.env.JWT_SECRET || "super-secret-jwt-key-change-this";
const OTP_EXPIRY_MIN = 10;
const MAX_OTP_ATTEMPTS = 5;

// ─────────────────────────────────────────────
// Register – creates unverified user + sends OTP
// ─────────────────────────────────────────────

export async function registerUser(input: RegisterInput): Promise<ServiceResult> {
  const { username, email, password, firstname, lastname } = input;

  if (!username || !email || !password) {
    return { success: false, status: 400, error: "username, email and password are required" };
  }

  const existing = await prisma.user.findFirst({
    where: { OR: [{ username }, { email }] },
  });
  if (existing) {
    return { success: false, status: 403, error: "User with this username or email already exists" };
  }

  const passwordHash = await bcrypt.hash(password, 12);

  const user = await prisma.user.create({
    data: {
      username,
      passwordHash,
      email,
      firstName: firstname || null,
      lastName: lastname || null,
      isVerified: false,
    },
  });

  // Generate and store OTP in Redis (10 min TTL)
  const otp = generateOtp();
  const otpKey = `otp:${email}:REGISTER`;
  await cacheSet(otpKey, { code: otp, userId: user.userId, verified: false }, OTP_EXPIRY_MIN * 60);

  // Send OTP email
  const response = await sendOtpEmail(email, otp, "register");
  if (!response) {
    throw new Error("failed to sent the otp.")
  }

  logger.info("User registered – OTP sent", { userId: user.userId, email });

  return {
    success: true,
    status: 200,
    message: "Registration successful. Please verify your email with the OTP sent.",
    data: { userId: user.userId, email },
  };
}

// ─────────────────────────────────────────────
// Verify OTP
// ─────────────────────────────────────────────

export async function verifyOtp(input: VerifyOtpInput): Promise<ServiceResult> {
  const { email, code, type } = input;

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) return { success: false, status: 404, error: "User not found" };

  // Rate limit OTP attempts
  const attempts = await storeOtpAttempts(email);
  if (attempts > MAX_OTP_ATTEMPTS) {
    return { success: false, status: 429, error: "Too many OTP attempts. Try again later." };
  }

  // Retrieve OTP from Redis
  const otpKey = `otp:${email}:${type}`;
  const otpRecord = await cacheGet<{ code: string; userId: number; verified: boolean }>(otpKey);

  if (!otpRecord || otpRecord.code !== code || otpRecord.verified) {
    return { success: false, status: 400, error: "Invalid or expired OTP" };
  }

  // Mark OTP as verified in Redis
  await cacheSet(otpKey, { ...otpRecord, verified: true }, OTP_EXPIRY_MIN * 60);

  // If registration OTP, mark user as verified
  if (type === "REGISTER") {
    await prisma.user.update({
      where: { userId: user.userId },
      data: { isVerified: true },
    });
  }

  logger.info("OTP verified", { userId: user.userId, type });

  return {
    success: true,
    status: 200,
    message: type === "REGISTER"
      ? "Email verified successfully. You can now login."
      : "OTP verified successfully.",
  };
}

// ─────────────────────────────────────────────
// Resend OTP
// ─────────────────────────────────────────────

export async function resendOtp(email: string, type: "REGISTER" | "RESET_PASSWORD"): Promise<ServiceResult> {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) return { success: false, status: 404, error: "User not found" };

  const attempts = await storeOtpAttempts(`resend:${email}`);
  if (attempts > 3) {
    return { success: false, status: 429, error: "Too many resend attempts. Wait before trying again." };
  }

  // Generate and store new OTP in Redis
  const otp = generateOtp();
  const otpKey = `otp:${email}:${type}`;
  await cacheSet(otpKey, { code: otp, userId: user.userId, verified: false }, OTP_EXPIRY_MIN * 60);

  const emailType = type === "REGISTER" ? "register" : "reset-password";
  await sendOtpEmail(email, otp, emailType);

  return { success: true, status: 200, message: "OTP resent to your email" };
}

// ─────────────────────────────────────────────
// Login – only verified users
// ─────────────────────────────────────────────

export async function loginUser(input: LoginInput): Promise<ServiceResult> {
  const { username, email, password } = input;

  if (!password || (!username && !email)) {
    return { success: false, status: 400, error: "Provide (username or email) and password" };
  }

  const user = await prisma.user.findFirst({
    where: username ? { username } : { email },
  });
  if (!user) return { success: false, status: 404, error: "User not found" };

  if (!user.isVerified) {
    return { success: false, status: 403, error: "Email not verified. Please verify with OTP first." };
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) return { success: false, status: 401, error: "Invalid credentials" };

  const token = jwt.sign(
    { userId: user.userId, username: user.username, email: user.email },
    JWT_SECRET,
    { expiresIn: "24h" }
  );

  await sessionSet(token, { userId: user.userId, username: user.username }, 86400);

  logger.info("User logged in", { userId: user.userId });

  return {
    success: true,
    status: 200,
    message: "Login successful",
    data: {
      token,
      user: {
        userId: user.userId,
        username: user.username,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
      },
    },
  };
}

// ─────────────────────────────────────────────
// Logout
// ─────────────────────────────────────────────

export async function logoutUser(token: string, userId: number): Promise<ServiceResult> {
  await sessionDel(token);
  logger.info("User logged out", { userId });
  return { success: true, status: 200, message: "Logged out successfully" };
}

// ─────────────────────────────────────────────
// Forgot Password – sends OTP
// ─────────────────────────────────────────────

export async function forgotPassword(email: string): Promise<ServiceResult> {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) return { success: false, status: 404, error: "User not found" };

  // Generate and store OTP in Redis (10 min TTL)
  const otp = generateOtp();
  const otpKey = `otp:${email}:RESET_PASSWORD`;
  await cacheSet(otpKey, { code: otp, userId: user.userId, verified: false }, OTP_EXPIRY_MIN * 60);

  await sendOtpEmail(email, otp, "reset-password");

  return { success: true, status: 200, message: "Password reset OTP sent to your email" };
}

// ─────────────────────────────────────────────
// Reset Password (via OTP)
// ─────────────────────────────────────────────

export async function resetPassword(input: ResetPasswordInput): Promise<ServiceResult> {
  const { email, code, newPassword } = input;

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) return { success: false, status: 404, error: "User not found" };

  // Retrieve verified OTP from Redis
  const otpKey = `otp:${email}:RESET_PASSWORD`;
  const otpRecord = await cacheGet<{ code: string; userId: number; verified: boolean }>(otpKey);

  if (!otpRecord || otpRecord.code !== code || !otpRecord.verified) {
    return { success: false, status: 400, error: "Please verify OTP first" };
  }

  const newHash = await bcrypt.hash(newPassword, 12);
  await prisma.user.update({
    where: { userId: user.userId },
    data: { passwordHash: newHash },
  });

  // Clean up used OTP from Redis
  await cacheDel(otpKey);

  logger.info("Password reset", { userId: user.userId });
  return { success: true, status: 200, message: "Password reset successfully. Please login." };
}

// ─────────────────────────────────────────────
// Change Password (authenticated)
// ─────────────────────────────────────────────

export async function changePassword(input: ChangePasswordInput, token: string): Promise<ServiceResult> {
  const { email, password, newPassword } = input;

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) return { success: false, status: 404, error: "User not found" };

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) return { success: false, status: 403, error: "Current password is incorrect" };

  const newHash = await bcrypt.hash(newPassword, 12);
  await prisma.user.update({
    where: { userId: user.userId },
    data: { passwordHash: newHash },
  });

  await sessionDel(token);

  logger.info("Password changed", { userId: user.userId });
  return { success: true, status: 200, message: "Password changed. Please login again." };
}

// ─────────────────────────────────────────────
// Get Profile (cached)
// ─────────────────────────────────────────────

export async function getProfile(userId: number): Promise<ServiceResult> {
  const cacheKey = `user:profile:${userId}`;
  const cached = await cacheGet(cacheKey);
  if (cached) return { success: true, status: 200, data: cached };

  const user = await prisma.user.findUnique({
    where: { userId },
    select: {
      userId: true,
      username: true,
      email: true,
      firstName: true,
      lastName: true,
      isVerified: true,
      createdAt: true,
    },
  });

  if (!user) return { success: false, status: 404, error: "User not found" };

  await cacheSet(cacheKey, user, 600);
  return { success: true, status: 200, data: user };
}

// ─────────────────────────────────────────────
// Update Profile
// ─────────────────────────────────────────────

export async function updateProfile(
  userId: number,
  input: UpdateProfileInput,
  profileImageBuffer?: Buffer,
  fileName?: string
): Promise<ServiceResult> {
  const { username, firstname, lastname } = input;

  if (username) {
    const dup = await prisma.user.findUnique({ where: { username } });
    if (dup && dup.userId !== userId) {
      return { success: false, status: 403, error: "Username already taken" };
    }
  }

  let profileImageUrl: string | undefined;

  // Handle profile image upload to S3
  if (profileImageBuffer && fileName) {
    const s3Key = generateS3Key("user-profiles", fileName, userId);
    const uploadResult = await uploadToS3(s3Key, profileImageBuffer, "image/jpeg");

    if (!uploadResult.success) {
      return { success: false, status: 500, error: "Failed to upload profile image" };
    }

    profileImageUrl = uploadResult.url;

    // Delete old profile image from S3 if exists
    const currentUser = await prisma.user.findUnique({ where: { userId } });
    if (currentUser?.profileImage) {
      await deleteFromS3(currentUser.profileImage.split("/").slice(-3).join("/"));
    }
  }

  const updated = await prisma.user.update({
    where: { userId },
    data: {
      ...(username && { username }),
      ...(firstname !== undefined && { firstName: firstname }),
      ...(lastname !== undefined && { lastName: lastname }),
      ...(profileImageUrl && { profileImage: profileImageUrl }),
    },
    select: { userId: true, username: true, email: true, firstName: true, lastName: true, profileImage: true },
  });

  await cacheDel(`user:profile:${userId}`);
  return { success: true, status: 200, message: "Profile updated", data: updated };
}

// ─────────────────────────────────────────────
// Delete Account
// ─────────────────────────────────────────────

export async function deleteAccount(
  userId: number,
  email: string,
  password: string,
  token: string
): Promise<ServiceResult> {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) return { success: false, status: 404, error: "User not found" };
  if (user.userId !== userId) {
    return { success: false, status: 403, error: "Cannot delete another user's account" };
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) return { success: false, status: 403, error: "Invalid password" };

  await prisma.user.delete({ where: { userId: user.userId } });
  await sessionDel(token);
  await cacheDel(`user:profile:${userId}`);

  logger.info("Account deleted", { userId });
  return { success: true, status: 200, message: "Account deleted successfully" };
}
