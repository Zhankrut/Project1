import { Redis } from "@upstash/redis";
import AWSXRay from "aws-xray-sdk-core";

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL || "http://localhost:8079",
  token: process.env.UPSTASH_REDIS_REST_TOKEN || "",
});

// ────────── Cache Helpers ──────────

export async function cacheGet<T = unknown>(key: string): Promise<T | null> {
  const segment = AWSXRay.getSegment();
  const subsegment = segment ? segment.addNewSubsegment('cache:get') : null;
  if (subsegment) subsegment.addAnnotation('key', key);

  try {
    const data = await redis.get<T>(key);
    if (subsegment) subsegment.close();
    return data ?? null;
  } catch (err) {
    if (subsegment) subsegment.close(err as Error);
    return null;
  }
}

export async function cacheSet(key: string, value: unknown, ttl = 300): Promise<void> {
  const segment = AWSXRay.getSegment();
  const subsegment = segment ? segment.addNewSubsegment('cache:set') : null;
  if (subsegment) subsegment.addAnnotation('key', key);

  try {
    await redis.set(key, JSON.stringify(value), { ex: ttl });
    if (subsegment) subsegment.close();
  } catch (err) {
    if (subsegment) subsegment.close(err as Error);
    /* best-effort */
  }
}

export async function cacheDel(key: string): Promise<void> {
  try {
    await redis.del(key);
  } catch {
    /* swallow */
  }
}

export async function cacheInvalidatePattern(pattern: string): Promise<void> {
  try {
    let cursor = 0;
    const allKeys: string[] = [];
    do {
      const result = await redis.scan(cursor, { match: pattern, count: 100 });
      allKeys.push(...result[1]);
      cursor = Number(result[0]);
    } while (cursor !== 0);
    if (allKeys.length > 0) await redis.del(...allKeys);
  } catch {
    /* swallow */
  }
}

// ────────── Rate Limiter ──────────

export async function rateLimiter(
  identifier: string,
  maxRequests = 60,
  windowSec = 60
): Promise<{ allowed: boolean; remaining: number }> {
  const key = `ratelimit:${identifier}`;
  const current = await redis.incr(key);
  if (current === 1) await redis.expire(key, windowSec);
  return {
    allowed: current <= maxRequests,
    remaining: Math.max(0, maxRequests - current),
  };
}

// ────────── Session Store ──────────

export async function sessionSet(token: string, data: Record<string, unknown>, ttlSec = 86400): Promise<void> {
  await redis.set(`session:${token}`, JSON.stringify(data), { ex: ttlSec });
}

export async function sessionGet<T = Record<string, unknown>>(token: string): Promise<T | null> {
  const raw = await redis.get<T>(`session:${token}`);
  return raw ?? null;
}

export async function sessionDel(token: string): Promise<void> {
  await redis.del(`session:${token}`);
}

// ────────── Distributed Lock ──────────

export async function acquireLock(resource: string, ttlMs = 5000): Promise<string | null> {
  const lockKey = `lock:${resource}`;
  const token = Date.now().toString();
  const result = await redis.set(lockKey, token, { nx: true, px: ttlMs });
  return result === "OK" ? token : null;
}

export async function releaseLock(resource: string, token: string): Promise<void> {
  const lockKey = `lock:${resource}`;
  const current = await redis.get<string>(lockKey);
  if (current === token) await redis.del(lockKey);
}

// ────────── OTP Store (Redis-backed) ──────────

export async function storeOtpAttempts(email: string): Promise<number> {
  const key = `otp:attempts:${email}`;
  const count = await redis.incr(key);
  if (count === 1) await redis.expire(key, 3600); // 1 hour window
  return count;
}

export async function getOtpAttempts(email: string): Promise<number> {
  const raw = await redis.get<number>(`otp:attempts:${email}`);
  return raw ?? 0;
}

export default redis;
