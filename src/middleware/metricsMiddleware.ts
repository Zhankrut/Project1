import type { Request, Response, NextFunction } from "express";
import { httpRequestDuration, httpRequestTotal } from "../utils/metrics.js";
import logger from "../utils/logger.js";

export function metricsMiddleware(req: Request, res: Response, next: NextFunction): void {
  const start = process.hrtime.bigint();

  res.on("finish", () => {
    const durationNs = Number(process.hrtime.bigint() - start);
    const durationSec = durationNs / 1e9;
    const durationMs = durationNs / 1e6;

    const route = req.route?.path || req.path || "unknown";

    httpRequestDuration
      .labels(req.method, route, String(res.statusCode))
      .observe(durationSec);

    httpRequestTotal
      .labels(req.method, route, String(res.statusCode))
      .inc();

    logger.info("request_completed", {
      method: req.method,
      path: req.originalUrl,
      route,
      statusCode: res.statusCode,
      durationMs: durationMs.toFixed(2),
      userAgent: req.headers["user-agent"],
      ip: req.ip,
    });
  });

  next();
}
