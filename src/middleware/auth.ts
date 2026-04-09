import type { Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { sessionGet } from "../reddis/client.js";
import logger from "../utils/logger.js";
import type { AuthRequest, JwtPayload } from "../types/index.js";

const JWT_SECRET = process.env.JWT_SECRET || "super-secret-jwt-key-change-this";

export async function authMiddleware(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      res.status(401).json({ error: "Missing or invalid Authorization header" });
      return;
    }

    const token = authHeader.split(" ")[1];
    const decoded = jwt.verify(token, JWT_SECRET) as JwtPayload;

    const session = await sessionGet(token);
    if (!session) {
      res.status(401).json({ error: "Session expired or logged out" });
      return;
    }

    req.user = decoded;
    req.token = token;
    next();
  } catch (err) {
    logger.warn("Auth failed", { error: (err as Error).message });
    res.status(401).json({ error: "Invalid or expired token" });
  }
}
