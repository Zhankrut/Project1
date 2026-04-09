import winston from "winston";

const { combine, timestamp, printf, colorize, json } = winston.format;

const LOKI_HOST = process.env.LOKI_HOST || "http://localhost:3100";

const consoleFormat = printf(({ level, message, timestamp: ts, ...meta }) => {
  const metaStr = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : "";
  return `${ts} [${level}] ${message}${metaStr}`;
});

const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || "info",
  defaultMeta: { service: "ecommerce-api" },
  format: combine(timestamp({ format: "YYYY-MM-DD HH:mm:ss.SSS" }), json()),
  transports: [
    new winston.transports.Console({
      format: combine(
        colorize(),
        timestamp({ format: "HH:mm:ss.SSS" }),
        consoleFormat
      ),
    }),
  ],
});

// Connect Loki transport (non-blocking)
async function initLoki(): Promise<void> {
  try {
    const { default: LokiTransport } = await import("winston-loki");
    const lokiTransport = new LokiTransport({
      host: LOKI_HOST,
      labels: { app: "ecommerce-api" },
      json: true,
      format: json(),
      replaceTimestamp: true,
      onConnectionError: (err: Error) =>
        console.error("Loki connection error:", err.message),
    });
    logger.add(lokiTransport);
    console.log(`✅ Loki transport connected → ${LOKI_HOST}`);
  } catch {
    console.warn("⚠️  winston-loki not available – logging only to console");
  }
}

initLoki();

export default logger;
