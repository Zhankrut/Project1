import Redis from "ioredis";

const REDIS_URL = process.env.REDIS_URL || "redis://localhost:6379";

const redis = new Redis(REDIS_URL, {
  maxRetriesPerRequest: 3,
  retryStrategy(times: number): number {
    return Math.min(times * 200, 2000);
  },
  lazyConnect: true,
});

redis.on("connect", () => console.log("✅ Redis connected"));
redis.on("error", (err: Error) => console.error("❌ Redis error:", err.message));

// ────────── Cache Helpers ──────────

export async function cacheGet<T = unknown>(key: string): Promise<T | null> {
  try {
    const data = await redis.get(key);
    return data ? (JSON.parse(data) as T) : null;
  } catch {
    return null;
  }
}

export async function cacheSet(key: string, value: unknown, ttl = 300): Promise<void> {
  try {
    await redis.set(key, JSON.stringify(value), "EX", ttl);
  } catch {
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
    const keys = await redis.keys(pattern);
    if (keys.length > 0) await redis.del(...keys);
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
  await redis.set(`session:${token}`, JSON.stringify(data), "EX", ttlSec);
}

export async function sessionGet<T = Record<string, unknown>>(token: string): Promise<T | null> {
  const raw = await redis.get(`session:${token}`);
  return raw ? (JSON.parse(raw) as T) : null;
}

export async function sessionDel(token: string): Promise<void> {
  await redis.del(`session:${token}`);
}

// ────────── Distributed Lock ──────────

export async function acquireLock(resource: string, ttlMs = 5000): Promise<string | null> {
  const lockKey = `lock:${resource}`;
  const token = Date.now().toString();
  const result = await redis.set(lockKey, token, "PX", ttlMs, "NX");
  return result === "OK" ? token : null;
}

export async function releaseLock(resource: string, token: string): Promise<void> {
  const lockKey = `lock:${resource}`;
  const current = await redis.get(lockKey);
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
  const raw = await redis.get(`otp:attempts:${email}`);
  return raw ? parseInt(raw) : 0;
}

export default redis;
