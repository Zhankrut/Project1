# E-Commerce Serverless API – Walkthrough

## What Was Built

A complete **Cost-Aware Serverless API Composer** E-commerce backend with **46+ API endpoints**, a DAG/DFS-based Composer engine, full Redis utilization, Prometheus metrics, Loki logging, and Swagger documentation.

---

## Architecture

```mermaid
graph TD
    Client --> |HTTP| Express[Express App]
    Express --> RateLimit[Redis Rate Limiter]
    RateLimit --> Metrics[Prometheus + Loki Middleware]
    Metrics --> Router{Route Matching}

    Router --> User[User Auth]
    Router --> Products[Products]
    Router --> Categories[Categories]
    Router --> Cart[Cart]
    Router --> Orders[Orders]
    Router --> Payments[Payments]
    Router --> Reviews[Reviews]
    Router --> Inventory[Inventory]
    Router --> Admin[Admin]
    Router --> Composer[Composer DAG Engine]

    User & Products & Cart & Orders --> Redis[(Redis Cache)]
    User & Products & Cart & Orders --> DB[(PostgreSQL via Prisma)]
    Composer --> |DFS Topological Sort| FnRegistry[Function Registry]
    FnRegistry --> Redis
    FnRegistry --> DB

    Express --> SwaggerUI[Swagger /api-docs]
    Express --> PromMetrics[Prometheus /metrics]
    Express --> Handler[serverless-http → AWS Lambda]
```

---

## File Structure

```
Project1/
├── prisma/
│   └── schema.prisma          # 8 models: User, Product, Category, Order, OrderItem, CartItem, Review, Payment
├── src/
│   ├── app.js                 # Express app – wires middleware, routes, Swagger, /metrics
│   ├── index.js               # Local dev entry (port 4000)
│   ├── handler.js             # AWS Lambda handler via serverless-http
│   ├── db/
│   │   └── prisma.js          # Prisma client singleton
│   ├── reddis/
│   │   └── client.js          # Redis: cache, sessions, rate limiter, distributed locks
│   ├── middleware/
│   │   ├── auth.js            # JWT + Redis session validation
│   │   ├── rateLimit.js       # Redis-backed rate limiting
│   │   └── metricsMiddleware.js # Prometheus + Loki request duration logging
│   ├── utils/
│   │   ├── logger.js          # Winston + Loki transport
│   │   ├── metrics.js         # prom-client: HTTP latency, cache hit/miss, DB query, composer duration
│   │   └── swagger.js         # OpenAPI 3.0 spec config
│   └── features/
│       ├── user/routes.js     # 7 endpoints: register, login, logout, change-password, profile CRUD, delete
│       ├── categories/routes.js # 5 endpoints: CRUD (all cached)
│       ├── products/routes.js # 8 endpoints: CRUD + search, price-range, by-category (all cached)
│       ├── cart/routes.js     # 5 endpoints: add (upsert), get (cached), update, remove, clear
│       ├── orders/routes.js   # 4 endpoints: create (distributed lock + transaction), list, get, cancel
│       ├── payment/routes.js  # 4 endpoints: initiate, confirm, get, by-order
│       ├── reviews/routes.js  # 4 endpoints: create, get by product (avg rating), update, delete
│       ├── inventory/routes.js# 2 endpoints: get stock, update stock (distributed lock)
│       ├── admin/routes.js    # 4 endpoints: users, orders, payments, sales report
│       └── composer/routes.js # 3 endpoints: compose/product/:id, compose/execute, compose/registry
├── docker-compose.yml         # PostgreSQL, Redis, Loki, Prometheus, Grafana
├── prometheus.yml             # Scrape config
├── serverless.yml             # AWS Lambda config
├── package.json               # All dependencies + scripts
└── .env                       # Environment variables
```

---

## Redis Utilization (Full)

| Feature                | Redis Usage                                                                                 | Key Pattern                                                |
| ---------------------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| **Caching**            | GET endpoints cached (products, categories, cart, orders, reviews, inventory, admin)        | `products:*`, `categories:*`, `cart:{userId}`, etc.        |
| **Sessions**           | JWT sessions stored in Redis; logout actually invalidates token                             | `session:{jwt_token}`                                      |
| **Rate Limiting**      | Per-user/IP rate limiting via INCR + EXPIRE                                                 | `ratelimit:{identifier}`                                   |
| **Distributed Locks**  | Order creation and inventory updates use SET NX to prevent overselling                      | `lock:order:create:{userId}`, `lock:inventory:{productId}` |
| **Cache Invalidation** | Pattern-based invalidation on mutations (e.g., creating a product invalidates `products:*`) | Uses `KEYS` + `DEL`                                        |
| **Composer Caching**   | Composer skips function execution when cached data is fresh, saving cost                    | `composer:product:*`, `composer:reviews:*`, etc.           |

---

## Composer DAG Engine

The Composer is the **core** of the project. When `/compose/product/:id` is called:

1. **DAG lookup** – finds the `productDetail` composition definition
2. **Topological sort (DFS)** – determines execution order and parallelism levels
3. **Level-based parallel execution** – independent nodes run concurrently via `Promise.all`
4. **Cache-aware cost savings** – if data is already in Redis, the function reports `source: "cache"` with `costUnit: 0`
5. **Cost analysis** – response includes savings percentage (e.g., "60% cost saved")

---

## Prometheus & Loki

| Metric                                    | Type      | Description                              |
| ----------------------------------------- | --------- | ---------------------------------------- |
| `ecommerce_http_request_duration_seconds` | Histogram | Request latency by method, route, status |
| `ecommerce_http_requests_total`           | Counter   | Total requests by method, route, status  |
| `ecommerce_composer_duration_seconds`     | Histogram | Composer function execution time         |
| `ecommerce_cache_hit_total`               | Counter   | Redis cache hits                         |
| `ecommerce_cache_miss_total`              | Counter   | Redis cache misses                       |
| `ecommerce_db_query_duration_seconds`     | Histogram | Database query latency                   |

Every request is also logged to **Loki** (via Winston) with: method, path, status code, duration in ms, user agent, and IP.

docker exec -it <container_name> awslocal ses verify-email-identity --email-address noreply@ecommerce.dev
docker exec -it <container_name> awslocal s3 mb bucketname

---

## Setup Instructions

```bash
# 1. Start infrastructure (needs Docker)
docker compose up -d

# 2. Install dependencies
npm install

# 3. Generate Prisma client + push schema to DB
npm run setup

# 4. Start the dev server
npm run dev
```

Then open:

- **Swagger UI**: http://localhost:4000/api-docs
- **Prometheus metrics**: http://localhost:4000/metrics
- **Grafana**: http://localhost:3001 (admin/admin)
- **Prometheus UI**: http://localhost:9090
