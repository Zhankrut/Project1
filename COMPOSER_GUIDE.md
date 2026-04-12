# Composer Execution Guide - Cost-Aware Serverless API Composition

## Overview

The **Composer** is a cost-aware serverless API composition engine that uses **Directed Acyclic Graphs (DAGs)** and **Depth-First Search (DFS)** to determine the most efficient execution path for user requests.

### Key Features

✅ **Cost-Aware Execution** - Skip unnecessary functions to minimize cloud costs  
✅ **Parallel Execution** - Execute independent functions concurrently  
✅ **Intelligent Caching** - Reduce database queries using Redis caching  
✅ **Conditional Logic** - Execute functions based on intermediate results  
✅ **Detailed Cost Analysis** - Track cost savings for every request  
✅ **Dependency Resolution** - Automatic topological sorting of operations

---

## Execution Flows

### 1. USER AUTHENTICATION FLOWS

#### Flow: User Registration

```
start -> validateEmail -> hashPassword -> createUser -> generateToken -> sendWelcomeEmail
```

**Cost**: ~1.5 units  
**Endpoints**:

- `POST /compose/auth/register`

**Request Body**:

```json
{
    "username": "zhankrut",
    "email": "user@example.com",
    "password": "secure-password",
    "firstname": "John",
    "lastname": "Doe"
}
```

**DAG Graph**:

```
validateEmail (0.2 units)
    |
    +-> hashPassword (0.3 units)
            |
            +-> createUser (0.5 units)
                    |
                    +-> generateToken (0.1 units)
                    |
                    +-> sendWelcomeEmail (0.3 units, non-critical)
```

---

#### Flow: User Login

```
start -> fetchUser -> verifyPassword -> generateToken -> logLoginEvent
```

**Cost**: ~1.0 units  
**Endpoints**:

- `POST /compose/auth/login`

**Request Body**:

```json
{
    "email": "user@example.com",
    "password": "secure-password"
}
```

**DAG Graph**:

```
fetchUser (0.5 units)
    |
    +-> verifyPassword (0.3 units, requires passwordHash)
    |
    +-> generateToken (0.1 units)
            |
            +-> logLoginEvent (0.1 units, non-critical)
```

**Response Includes**:

- JWT Token
- User ID, username, email
- Login timestamp
- Cost analysis

---

### 2. SHOPPING FLOWS

#### Flow: Browse Product & Add to Cart

```
start -> authMiddleware -> [getProduct, getInventory, getReviews (parallel)] -> addToCart -> getCartSummary
```

**Cost**: ~2.5 units (parallelization saves ~0.5-1.0 units)  
**Endpoints**:

- `GET /compose/browse/product/{product_id}?quantity=1`

**Headers**: `Authorization: Bearer {token}`

**DAG Graph**:

```
Level 0 (Parallel):
  ├── getProduct (1.0 unit)
  ├── getInventory (0.5 units)
  └── getReviews (1.0 unit, non-critical)

Level 1 (Sequential, waits for Level 0):
  └── addToCart (0.5 units)
        |
        +-> getCartSummary (0.3 units)
```

**Key Logic**:

- All product info fetched in parallel (saves time & cost)
- Reviews skill can be skipped if needed
- Inventory validation before adding to cart
- Updates cart cache

**Response Includes**:

- Product details (name, price, description, category)
- Stock availability
- Reviews & ratings (if available)
- Updated cart summary
- Cost breakdown showing cache hits

---

#### Flow: Checkout (Cart → Order → Inventory Update)

```
start -> authMiddleware -> getCart -> validateCartItems -> calculateOrderTotal -> createOrder -> updateInventory + clearCart + sendConfirmationEmail
```

**Cost**: ~4.0 units (with conditional execution)  
**Endpoints**:

- `POST /compose/checkout`

**Headers**: `Authorization: Bearer {token}`

**Request Body**:

```json
{
    "email": "user@example.com"
}
```

**DAG Graph**:

```
Level 0:
  └── getCart (0.5 units)

Level 1:
  └── validateCartItems (1.0 unit)

Level 2:
  └── calculateOrderTotal (0.3 units)

Level 3:
  └── createOrder (0.8 units)

Level 4 (Parallel):
  ├── updateInventory (0.8 units)
  ├── clearCart (0.2 units, non-critical)
  └── sendConfirmationEmail (0.3 units, non-critical)
```

**Conditional Execution**:

- If `validateCartItems.valid === false` → Skip order creation
- If any item is out of stock → Return error with details
- Non-critical tasks (email, cache clear) don't block response

**Response Includes**:

```json
{
  "success": true,
  "status": 200,
  "data": {
    "results": {
      "createOrder": { "orderId": 123, "status": "pending", "total": 4999 },
      "updateInventory": { "updated": 3 },
      "validateCartItems": { "valid": true, "items": [...] }
    },
    "composition": {
      "type": "Retrieve cart, validate items, create order, update inventory",
      "nodesExecuted": 7,
      "executionLog": [...],
      "costAnalysis": {
        "totalPossibleCostUnits": 4.0,
        "actualCostUnits": 3.2,
        "savedCostUnits": 0.8,
        "savingsPercent": "20%"
      }
    }
  }
}
```

---

### 3. PRODUCT DISCOVERY FLOWS

#### Flow: Full Product Detail Page

```
start -> [getProduct, getReviews, getInventory (parallel)] -> [getCategory, getRelatedProducts (depends on product)]
```

**Cost**: ~2.0-3.0 units (depending on cache hits)  
**Endpoints**:

- `GET /compose/product/{product_id}`

**DAG Graph**:

```
Level 0 (Parallel):
  ├── getProduct (1.0 unit)
  ├── getReviews (1.0 unit)
  └── getInventory (0.5 units)

Level 1 (Depends on product):
  ├── getCategory (0.5 units)
  └── getRelatedProducts (1.5 units)
```

**Cost Analysis Example**:

```json
{
    "totalPossibleCostUnits": 5.0,
    "actualCostUnits": 2.7,
    "savedCostUnits": 2.3,
    "savingsPercent": "46%",
    "reason": "High cache hit rate from recent requests"
}
```

---

#### Flow: Fast Product Page (Quick Response)

```
start -> [getProduct, getInventory] (parallel only)
```

**Cost**: ~1.5 units  
**Endpoints**:

- `GET /compose/product-fast/{product_id}`

**Use Case**: When user needs quick response (mobile app, slow network)

**DAG Graph**:

```
Level 0 (Parallel):
  ├── getProduct (1.0 unit)
  └── getInventory (0.5 units)
```

---

## Function Registry

### Product Functions

| Function              | Cost | Args                         | Source | Cache TTL |
| --------------------- | ---- | ---------------------------- | ------ | --------- |
| `getProduct`          | 1.0  | productId                    | DB     | 5min      |
| `getProductReviews`   | 1.0  | productId                    | DB     | 5min      |
| `getProductInventory` | 0.5  | productId                    | DB     | 1min      |
| `getRelatedProducts`  | 1.5  | categoryId, excludeProductId | DB     | 5min      |
| `getCategoryInfo`     | 0.5  | categoryId                   | DB     | 10min     |

### Authentication Functions

| Function                   | Cost | Args                          | Source  |
| -------------------------- | ---- | ----------------------------- | ------- |
| `validateEmailUniqueness`  | 0.2  | email                         | DB      |
| `hashPassword`             | 0.3  | password                      | Compute |
| `createUser`               | 0.5  | username, email, passwordHash | DB      |
| `getUserByEmailOrUsername` | 0.5  | email, username               | DB      |
| `verifyPassword`           | 0.3  | password, passwordHash        | Compute |
| `generateJWT`              | 0.1  | userId, username, email       | Compute |
| `logUserEvent`             | 0.1  | userId, eventType             | Log     |

### Cart Functions

| Function            | Cost | Args                                        | Source     |
| ------------------- | ---- | ------------------------------------------- | ---------- |
| `addToCart`         | 0.5  | userId, productId, quantity, stockAvailable | DB         |
| `getCart`           | 0.5  | userId                                      | DB + Cache |
| `getCartSummary`    | 0.3  | userId                                      | DB         |
| `validateCartItems` | 1.0  | cartItems                                   | DB         |
| `clearUserCart`     | 0.2  | userId                                      | DB         |

### Order & Inventory Functions

| Function                   | Cost | Args                 | Source  |
| -------------------------- | ---- | -------------------- | ------- |
| `calculateOrderAmount`     | 0.3  | cartItems, userId    | Compute |
| `createOrder`              | 0.8  | userId, items, total | DB      |
| `decreaseProductInventory` | 0.8  | items                | DB      |

---

## API Endpoints

### 1. Product Browsing

```
GET /compose/product/{productId}
GET /compose/product-fast/{productId}

GET /compose/browse/product/{productId}?quantity=1
  Authorization: Bearer {token}
```

### 2. Authentication

```
POST /compose/auth/register
POST /compose/auth/login
```

### 3. Checkout

```
POST /compose/checkout
  Authorization: Bearer {token}
```

### 4. Dynamic Composition

```
POST /compose/execute
  Authorization: Bearer {token}

Body:
{
  "composition": "productDetail",
  "input": { "productId": 123 }
}
```

### 5. Registry & Discovery

```
GET /compose/registry
```

Returns all available functions and compositions with:

- Function descriptions
- Required arguments
- Cost units
- DAG structure

---

## Cost Analysis & Optimization

### How Cost Savings Happen

1. **Cache Hits**: Data from Redis costs 0 units (vs ~1 unit from DB)
2. **Parallel Execution**: Independent functions run at same time
3. **Conditional Skipping**: Non-critical tasks skipped if needed
4. **Smart Dependencies**: Avoids redundant queries

### Example Cost Breakdown

**Product Detail Full Page**:

```
Without Optimization:
├── getProduct (DB) = 1.0
├── getCategory (DB) = 0.5
├── getReviews (DB) = 1.0
├── getInventory (DB) = 0.5
└── getRelatedProducts (DB) = 1.5
Total: 5.0 units

With Optimization (50% cache hit):
├── getProduct (CACHE) = 0.0
├── getCategory (DB) = 0.5
├── getReviews (CACHE) = 0.0
├── getInventory (DB) = 0.5
└── getRelatedProducts (CACHE) = 0.0
Total: 1.0 units
Savings: 80%
```

---

## Response Format

Every composer response includes:

```json
{
  "success": boolean,
  "status": number,
  "data": {
    "results": {
      "nodeId": {
        "source": "cache|db|compute|external",
        "data": {}
      }
    },
    "composition": {
      "type": "description",
      "nodesExecuted": 5,
      "executionLog": [
        {
          "node": "nodeId",
          "fn": "functionName",
          "status": "executed|skipped|failed",
          "source": "cache|db|compute",
          "costUnit": 0.5,
          "durationMs": "12.5"
        }
      ],
      "costAnalysis": {
        "totalPossibleCostUnits": 5.0,
        "actualCostUnits": 2.3,
        "savedCostUnits": 2.7,
        "savingsPercent": "54%"
      }
    }
  }
}
```

---

## Debugging & Monitoring

### Get Registry

```bash
curl http://localhost:3000/compose/registry
```

Shows all available:

- 20+ composable functions
- 6+ pre-built compositions
- Dependency graphs
- Cost estimates

### Check Execution Log

Response includes detailed `executionLog` showing:

- Each node executed
- Data source (cache, db, compute)
- Execution time
- Cost consumed
- Skip reasons

### Monitor Cost Savings

- Real-time cost analysis in every response
- Percentage savings calculated
- Track cache effectiveness
- Optimize based on actual patterns

---

## Architecture Diagram

```
┌─────────────────────────────────────────────────────────┐
│                    API GATEWAY / LAMBDA                │
└────────────────┬────────────────────────────────────────┘
                 │
         ┌───────▼────────┐
         │    COMPOSER    │
         │  (DAG Executor)│
         └───────┬────────┘
                 │
    ┌────────────┼────────────┐
    │            │            │
┌───▼──────┐ ┌──▼────────┐ ┌─▼─────────┐
│ Function │ │  Redis    │ │ PostgreSQL│
│ Registry │ │  Cache    │ │    DB     │
└──────────┘ └───────────┘ └───────────┘

DFS Topological Sort → Parallel Execution → Cost Optimized Response
```

---

## Best Practices

1. **Use Fast Mode** for mobile/slow networks
2. **Leverage Cache TTL** - Set appropriate cache durations per use case
3. **Monitor Cost Savings** - Track optimization effectiveness
4. **Plan Dependencies** - Structure DAGs to maximize parallelization
5. **Handle Failures Gracefully** - Mark non-critical tasks appropriately
6. **Log Everything** - Use execution logs for debugging

---

## Performance Metrics

| Operation      | Time   | Cost          |
| -------------- | ------ | ------------- |
| Cache Hit      | ~5ms   | 0 units       |
| DB Query       | ~50ms  | 0.5-1.0 units |
| Compute (Hash) | ~30ms  | 0.3 units     |
| Email Send     | ~200ms | 0.3 units     |
| Parallel 3 ops | ~50ms  | var           |

---

## Future Enhancements

- [ ] Machine Learning cost prediction
- [ ] Dynamic DAG optimization
- [ ] Cross-function request batching
- [ ] Exponential backoff retry logic
- [ ] A/B testing DAG paths
- [ ] Cost budget enforcement
- [ ] Real-time cost alerts

---

_Last Updated: 2026_  
_For questions or updates, see project documentation_
