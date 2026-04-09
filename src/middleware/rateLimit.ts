import type { Request, Response, NextFunction } from "express";
import { rateLimiter } from "../reddis/client.js";
import type { AuthRequest } from "../types/index.js";

export function rateLimit(maxRequests = 60, windowSec = 60) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const authReq = req as AuthRequest;
    const identifier = String(authReq.user?.userId || req.ip);
    const { allowed, remaining } = await rateLimiter(identifier, maxRequests, windowSec);

    res.set("X-RateLimit-Limit", String(maxRequests));
    res.set("X-RateLimit-Remaining", String(remaining));

    if (!allowed) {
      res.status(429).json({ error: "Too many requests. Please try again later." });
      return;
    }
    next();
  };
}
