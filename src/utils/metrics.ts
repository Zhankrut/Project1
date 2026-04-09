import client from "prom-client";

const collectDefaultMetrics = client.collectDefaultMetrics;
collectDefaultMetrics({ prefix: "ecommerce_" });

export const httpRequestDuration = new client.Histogram({
  name: "ecommerce_http_request_duration_seconds",
  help: "Duration of HTTP requests in seconds",
  labelNames: ["method", "route", "status_code"] as const,
  buckets: [0.01, 0.05, 0.1, 0.3, 0.5, 1, 2, 5, 10],
});

export const composerDuration = new client.Histogram({
  name: "ecommerce_composer_duration_seconds",
  help: "Duration of the composer function execution",
  labelNames: ["composition_type"] as const,
  buckets: [0.01, 0.05, 0.1, 0.3, 0.5, 1, 2, 5],
});

export const httpRequestTotal = new client.Counter({
  name: "ecommerce_http_requests_total",
  help: "Total number of HTTP requests",
  labelNames: ["method", "route", "status_code"] as const,
});

export const cacheHitTotal = new client.Counter({
  name: "ecommerce_cache_hit_total",
  help: "Total number of Redis cache hits",
  labelNames: ["key_prefix"] as const,
});

export const cacheMissTotal = new client.Counter({
  name: "ecommerce_cache_miss_total",
  help: "Total number of Redis cache misses",
  labelNames: ["key_prefix"] as const,
});

export const dbQueryDuration = new client.Histogram({
  name: "ecommerce_db_query_duration_seconds",
  help: "Duration of database queries in seconds",
  labelNames: ["operation", "model"] as const,
  buckets: [0.005, 0.01, 0.05, 0.1, 0.3, 0.5, 1],
});

export const register = client.register;
