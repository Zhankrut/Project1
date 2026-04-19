import winston from "winston";
import LokiTransport from "winston-loki";

const { combine, timestamp, printf, colorize, json } = winston.format;

const LOKI_HOST = process.env.LOKI_HOST || "http://127.0.0.1:3100";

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

    new LokiTransport({
      host: LOKI_HOST,
      labels: {
        app: "ecommerce-api",
      },
      json: true,
      format: json(),
      replaceTimestamp: true,
      batching: true,
      interval: 5,

      onConnectionError: (err: Error) => {
        console.error("❌ Loki error:", err);
      },
    }),
  ],
});

export default logger;