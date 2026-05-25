import { Request, Response, NextFunction } from "express";

export function correlationMiddleware(req: Request, res: Response, next: NextFunction) {
    const correlationId =
        req.headers["x-correlation-id"] as string ||
        req.headers["x-amzn-trace-id"] as string ||  // X-Ray passes this automatically
        crypto.randomUUID();

    // Attach to request so all handlers can log it
    (req as any).correlationId = correlationId;

    // Echo back in response header for client-side RTT logging
    res.setHeader("x-correlation-id", correlationId);
    next();
}