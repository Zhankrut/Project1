# Composer Architecture & Data Flow

## System Overview

```
┌──────────────────────────────────────────────────────────────────┐
│                        CLIENT REQUEST                            │
│  GET /compose/browse/product/123?quantity=1                     │
└──────────────────────────────────────────┬──────────────────────┘
                                           │
                                           ▼
                          ┌────────────────────────────┐
                          │   API GATEWAY / ROUTER     │
                          │  (/compose/*)              │
                          └────────────────┬───────────┘
                                           │
                                           ▼
                          ┌────────────────────────────┐
                          │  COMPOSER SERVICE          │
                          │  executeBrowseAndCart()    │
                          └────────────────┬───────────┘
                                           │
                                           ▼
                          ┌────────────────────────────┐
                          │  DAG EXECUTOR              │
                          │  executeDAG(dag, input)    │
                          └────────────────┬───────────┘
                                           │
                    ┌──────────────────────┼──────────────────────┐
                    │                      │                      │
                    ▼                      ▼                      ▼
        ┌─────────────────────┐  ┌──────────────────┐  ┌──────────────────┐
        │  TOPOLOGICAL SORT   │  │  DFS RESOLVER    │  │ DEPENDENCY GRAPH │
        │  (Determine Order)  │  │  (Check Dependencies)         │
        └──────────────────────┘  │  (Build Execution Levels)│
                    │                      │                      │
                    └──────────────────────┼──────────────────────┘
                                           │
                                           ▼
                    ┌──────────────────────────────────────────LEVEL 0 (PARALLEL)
                    │                  getProduct (1.0 units)
                    │                  getInventory (0.5 units)
                    │                  getReviews (1.0 units)
                    │
    ┌───────────────┼──────────────────────────────────────────LEVEL 1
    │               │                  addToCart (0.5 units)
    │               │
    │               ▼
    │  ┌────────────────────────────────────┐
    │  │  PARALLEL EXECUTION ENGINE         │
    │  │  Promise.all([{}, {}, {}])         │
    │  └────────────────────────────────────┘
    │               │
    ▼               ▼
┌──────────┐   ┌──────────┐   ┌──────────┐    │
│  REDIS   │   │PostgreSQL│   │ Compute  │    │
│  Cache   │   │    DB    │   │ Service  │    │
│ (.5ms)   │   │(.50ms)   │   │ (.30ms)  │    │
└──────────┘   └──────────┘   └──────────┘    │
    │              │              │            │
    └──────────────┴──────────────┴────────────┤
                    │                          │
                    ▼                          │
        ┌─────────────────────────┐            │
        │  RESULTS COLLECTION     │            │
        │  results = {            │            │
        │    product: {...},      │            │
        │    inventory: {...}     │            │
        │  }                      │            │
        └──────┬──────────────────┘            │
               │                               │
               ├───────────────────────────────┘
               │
               ▼ (LEVEL 1 execution)
        ┌─────────────────────────┐
        │  ADD TO CART FUNCTION   │
        │  Uses product + inv     │
        │  data from Level 0      │
        └──────┬──────────────────┘
               │
               ▼
        ┌─────────────────────────┐
        │  COST ANALYSIS          │
        │  Calculate savings      │
        │  Build execution log    │
        └──────┬──────────────────┘
               │
               ▼
        ┌─────────────────────────┐
        │  FORMAT RESPONSE        │
        │  {success, status, data}│
        └──────┬──────────────────┘
               │
               ▼
        ┌─────────────────────────┐
        │  RETURN RESPONSE        │
        │  HTTP 200              │
        └──────┬──────────────────┘
               │
               ▼
┌──────────────────────────────────────────┐
│  CLIENT RECEIVES OPTIMIZED DATA +       │
│  COST BREAKDOWN                         │
└──────────────────────────────────────────┘
```

---

## DAG Execution Levels (Browse & Add to Cart Example)

### Input

```json
{
    "userId": 1,
    "productId": 123,
    "quantity": 2
}
```

### Level 0: Parallel Fetch (Independent Operations)

```
┌─────────────────────────────────────────────────────────────┐
│                    LEVEL 0 (Executed Parallel)             │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐     │
│  │ getProduct   │  │getInventory  │  │ getReviews   │     │
│  ├──────────────┤  ├──────────────┤  ├──────────────┤     │
│  │ deps: []     │  │ deps: []     │  │ deps: []     │     │
│  │ cost: 1.0    │  │ cost: 0.5    │  │ cost: 1.0    │     │
│  │ args:        │  │ args:        │  │ args:        │     │
│  │  productId   │  │  productId   │  │  productId   │     │
│  └──────────────┘  └──────────────┘  └──────────────┘     │
│         │                  │                  │            │
│         └──────────────────┴──────────────────┘            │
│                      │                                     │
│                 Promise.all()                              │
│           Execute all 3 in parallel                        │
│                 ~50ms total                                │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

### Level 1: Sequential (Depends on Level 0)

```
┌──────────────────────────────────────────────────────┐
│          LEVEL 1 (Waits for Level 0)                │
├──────────────────────────────────────────────────────┤
│                                                      │
│    Results from Level 0:                           │
│    ├─ product.categoryId = 5                       │
│    ├─ inventory.stockQuantity = 100               │
│    └─ reviews.averageRating = 4.5                 │
│                                                      │
│    ┌───────────────────────────────────┐           │
│    │      addToCart                     │           │
│    ├───────────────────────────────────┤           │
│    │ deps: [product, inventory]        │           │
│    │ cost: 0.5                         │           │
│    │                                   │           │
│    │ args:                             │           │
│    │  userId: 1                        │           │
│    │  productId: 123                   │           │
│    │  quantity: 2                      │           │
│    │  stockAvailable: 100 ← (from L0)  │           │
│    │                                   │           │
│    │ Returns: cartItemId, quantity     │           │
│    └───────────────────────────────────┘           │
│                                                      │
└──────────────────────────────────────────────────────┘
```

---

## Dependency Resolution (DFS Algorithm)

### Login Flow DFS Traversal

```
Call DFS("generateToken")
  │
  ├─ Mark "generateToken" as visited
  │
  ├─ Check dependencies: ["fetchUser"]
  │  │
  │  └─ Call DFS("fetchUser")
  │      │
  │      ├─ Mark "fetchUser" as visited
  │      │
  │      ├─ Check dependencies: []
  │      │
  │      └─ Add "fetchUser" to order
  │
  ├─ Call DFS("verifyPassword")
  │  │
  │  ├─ Mark "verifyPassword" as visited
  │  │
  │  ├─ Check dependencies: ["fetchUser"]
  │  │  │
  │  │  └─ "fetchUser" already visited, skip
  │  │
  │  └─ Add "verifyPassword" to order
  │
  └─ Add "generateToken" to order

Final Execution Order:
  [fetchUser → verifyPassword → generateToken → logLoginEvent]
```

---

## Cost Calculation Process

### Example: Product Detail Page

```
INPUT: productId = 123

┌─────────────────────────────────────────────────────────┐
│ STEP 1: Execute All Nodes                             │
├─────────────────────────────────────────────────────────┤
│                                                         │
│ Node: "product"                                        │
│   Function: getProduct                                 │
│   Status: executed                                     │
│   Source: DB ✓ (DB hit)                               │
│   Cost: 1.0 unit ✓                                    │
│                                                         │
│ Node: "reviews"                                        │
│   Function: getProductReviews                          │
│   Status: executed                                     │
│   Source: CACHE ✓ (cached from earlier)               │
│   Cost: 0.0 units ✓ (cache = free)                   │
│                                                         │
│ Node: "inventory"                                      │
│   Function: getProductInventory                        │
│   Status: executed                                     │
│   Source: DB ✓ (only 1 min cache TTL)                 │
│   Cost: 0.5 units ✓                                   │
│                                                         │
│ Node: "category"                                       │
│   Function: getCategoryInfo                            │
│   Status: executed                                     │
│   Source: CACHE ✓ (10 min cache TTL)                  │
│   Cost: 0.0 units ✓                                   │
│                                                         │
│ Node: "relatedProducts"                                │
│   Function: getRelatedProducts                         │
│   Status: executed                                     │
│   Source: CACHE ✓                                     │
│   Cost: 0.0 units ✓                                   │
│                                                         │
└─────────────────────────────────────────────────────────┘
        │
        ▼
┌─────────────────────────────────────────────────────────┐
│ STEP 2: Aggregate Costs                               │
├─────────────────────────────────────────────────────────┤
│                                                         │
│ Total Possible Cost (all DB):                          │
│   getProduct: 1.0                                      │
│   getReviews: 1.0                                      │
│   getInventory: 0.5                                    │
│   getCategory: 0.5                                     │
│   getRelatedProducts: 1.5                              │
│   ────────────────────                                 │
│   Total: 5.0 units                                     │
│                                                         │
│ Actual Cost (with cache):                              │
│   product (DB): 1.0                                    │
│   reviews (CACHE): 0.0                                 │
│   inventory (DB): 0.5                                  │
│   category (CACHE): 0.0                                │
│   relatedProducts (CACHE): 0.0                         │
│   ────────────────────                                 │
│   Total: 1.5 units                                     │
│                                                         │
│ SAVINGS = 5.0 - 1.5 = 3.5 units (70% saved!)         │
│                                                         │
└─────────────────────────────────────────────────────────┘
```

---

## Conditional Execution (Checkout Flow)

```
START
  │
  ▼
GET CART
  │
  ├─ No items → Return error ✗
  │
  ▼
VALIDATE CART ITEMS
  │
  ├─ InvalidResult: Some items out of stock
  │  │
  │  └─ Skip: [createOrder, updateInventory, clearCart]
  │     Return "Item not available" ✗
  │
  ├─ ValidResult: All items available ✓
  │
  ▼
CALCULATE ORDER TOTAL
  │
  ▼
CREATE ORDER ✓
  │
  ▼
┌─────┬─────────────┬──────────────┐
│     │             │              │
▼     ▼             ▼              ▼
Inv   Cart          Email       (parallel)
Update Clear      Confirmation
│     │             │
│     └─ Non-critical, doesn't block response
│
└─ Critical, must complete

Return Response {
  success: true,
  orderId: 123,
  costSavings: "15%"
}
```

---

## Authentication Flow (Registration)

```
INPUT:
  username: "zhankrut"
  email: "zhankrut@gmail.com"
  password: "secure123"

┌──────────────────────────────────────────┐
│ STEP 1: Validate Email Uniqueness       │
├──────────────────────────────────────────┤
│ Query: SELECT * FROM users WHERE email= │
│                                           │
│ Result: Email not found ✓                │
│ Cost: 0.2 units (DB query)              │
│ Continue to next step                    │
└──────────────────────────────────────────┘
         │
         ▼
┌──────────────────────────────────────────┐
│ STEP 2: Hash Password                   │
├──────────────────────────────────────────┤
│ Function: bcrypt.hash(password, salt)   │
│                                           │
│ Result: $2b$10$xxxxx...                 │
│ Cost: 0.3 units (compute)               │
└──────────────────────────────────────────┘
         │
         ▼
┌──────────────────────────────────────────┐
│ STEP 3: Create User                     │
├──────────────────────────────────────────┤
│ Query: INSERT INTO users VALUES (...)   │
│                                           │
│ Result: userId = 42                     │
│ Cost: 0.5 units (DB write)              │
└──────────────────────────────────────────┘
         │
         ▼
┌──────────────────────────────────────────┐
│ STEP 4: Generate JWT Token (parallel)   │
├──────────────────────────────────────────┤
│ Payload: { userId, username, email }    │
│ Sign with JWT_SECRET                    │
│                                           │
│ Result: eyJhbGciOiJIUzI1NiIs...         │
│ Cost: 0.1 units (compute)               │
│                                           │
│ Also: Send Welcome Email (async)        │
│ Cost: 0.3 units (external)              │
└──────────────────────────────────────────┘
         │
         ▼
    RETURN:
    {
      success: true,
      token: "eyJhbGc...",
      user: {
        userId: 42,
        username: "zhankrut",
        email: "zhankrut@gmail.com"
      },
      composition: {
        costAnalysis: {
          totalPossibleCostUnits: 1.5,
          actualCostUnits: 1.5,
          savedCostUnits: 0.0,
          savingsPercent: "0%"
        }
      }
    }
```

---

## Response Body Structure

```json
{
    "success": true,
    "status": 200,
    "data": {
        "results": {
            "nodeId_1": {
                "source": "cache",
                "data": {
                    /* node result */
                }
            },
            "nodeId_2": {
                "source": "db",
                "data": {
                    /* node result */
                }
            }
        },
        "composition": {
            "type": "Full product page – product, category, reviews, inventory, related",
            "nodesExecuted": 5,
            "executionLog": [
                {
                    "node": "product",
                    "fn": "getProduct",
                    "status": "executed",
                    "source": "db",
                    "costUnit": 1.0,
                    "durationMs": "47.32"
                },
                {
                    "node": "reviews",
                    "fn": "getProductReviews",
                    "status": "executed",
                    "source": "cache",
                    "costUnit": 0.0,
                    "durationMs": "2.15"
                }
            ],
            "costAnalysis": {
                "totalPossibleCostUnits": 5.0,
                "actualCostUnits": 1.5,
                "savedCostUnits": 3.5,
                "savingsPercent": "70%"
            }
        }
    }
}
```

---

## Execution Timeline (Visual)

### Sequential Execution (Wrong Way)

```
Request at t=0ms
├─ getProduct ────────────────────→ 50ms
├─ getReviews ──────────────────────────→ 100ms
├─ getInventory ─────────────────────────────→ 150ms
├─ getCategory ──────────────────────────────────→ 200ms
└─ getRelatedProducts ──────────────────────────────────→ 250ms

Total Time: 250ms ❌
Total Cost: 5.0 units ❌
```

### Parallel Execution (Correct Way)

```
Request at t=0ms
├─ getProduct ────────────→ 50ms
├─ getReviews ───────────────────→ 100ms
├─ getInventory ───────────────────────→ 120ms
│
├─ getCategory (waits for getProduct) ───────────────────→ 200ms
├─ getRelatedProducts (waits for getProduct) ─────────────→ 250ms

Total Time: 250ms (same, but better utilized) ✓
Total Cost: 1.5 units (with cache) ✓
Cache TTL: 5-10 min, so second request ≈ 2ms ✓✓
```

---

## Memory & Performance Optimization

### Cache Strategy

```
Redis Store:
├─ composer:product:{id}              TTL: 5 min
├─ composer:reviews:{id}              TTL: 5 min
├─ composer:inventory:{id}            TTL: 1 min (stock changes often)
├─ composer:category:{id}             TTL: 10 min
├─ composer:related:{catId}:{exclude} TTL: 5 min
└─ composer:cart:{userId}             TTL: 5 min

Cache Invalidation:
├─ Product update → Invalidate product + related cache
├─ Inventory change → Invalidate inventory cache
├─ Category update → Invalidate category cache
└─ Cart change → Invalidate cart + summary cache
```

---

## Error Handling

### Retry Strategy

```
If function fails:
  │
  ├─ If critical: Return error immediately ✗
  │
  └─ If non-critical:
      │
      ├─ Attempt 1 → Fail
      │
      ├─ Wait 100ms (exponential backoff)
      │
      ├─ Attempt 2 → Fail
      │
      ├─ Wait 200ms
      │
      └─ Attempt 3 → Fail / Success → Continue
         (Max 3 retries, then log & continue)
```

---

This architecture ensures:
✅ Minimal latency through parallelization
✅ Reduced costs through intelligent caching  
✅ Graceful degradation with non-critical tasks
✅ Complete observability through execution logs
✅ Easy debugging with detailed cost breakdowns
