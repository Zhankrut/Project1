# Composer API - Practical Examples & cURL Commands

## Quick Start - Test the Composer

### 1. Register a New User

```bash
curl -X POST http://localhost:3000/compose/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "username": "zhankrut",
    "email": "zhankrut@example.com",
    "password": "SecurePass123!",
    "firstname": "Zhankrut",
    "lastname": "Verma"
  }'
```

**Response** (200 OK):

```json
{
  "success": true,
  "status": 200,
  "data": {
    "results": {
      "validateEmail": { "source": "db", "data": { "unique": true } },
      "hashPassword": { "source": "compute", "data": { "hash": "$2b$10$..." } },
      "createUser": { "source": "db", "data": { "userId": 1, "username": "zhankrut", "email": "zhankrut@example.com" } },
      "generateToken": { "source": "compute", "data": { "token": "eyJhbGc..." } },
      "sendWelcomeEmail": { "source": "external", "data": { "sent": true } }
    },
    "composition": {
      "type": "Register new user",
      "nodesExecuted": 5,
      "executionLog": [...],
      "costAnalysis": {
        "totalPossibleCostUnits": 1.5,
        "actualCostUnits": 1.5,
        "savedCostUnits": 0.0,
        "savingsPercent": "0%"
      }
    }
  }
}
```

---

### 2. Login User

```bash
curl -X POST http://localhost:3000/compose/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "zhankrut@example.com",
    "password": "SecurePass123!"
  }'
```

**Response** (200 OK):

```json
{
    "success": true,
    "status": 200,
    "data": {
        "results": {
            "fetchUser": {
                "source": "db",
                "data": {
                    "userId": 1,
                    "username": "zhankrut",
                    "email": "zhankrut@example.com",
                    "passwordHash": "$2b$10$..."
                }
            },
            "verifyPassword": {
                "source": "compute",
                "data": { "valid": true }
            },
            "generateToken": {
                "source": "compute",
                "data": { "token": "eyJhbGc..." }
            },
            "logLoginEvent": { "source": "compute", "data": { "logged": true } }
        },
        "composition": {
            "costAnalysis": {
                "totalPossibleCostUnits": 1.0,
                "actualCostUnits": 1.0,
                "savedCostUnits": 0.0,
                "savingsPercent": "0%"
            }
        }
    }
}
```

**Extract Token for Next Requests**:

```bash
TOKEN=$(curl -s -X POST http://localhost:3000/compose/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"zhankrut@example.com","password":"SecurePass123!"}' | \
  jq -r '.data.results.generateToken.data.token')

echo "Token: $TOKEN"
```

---

### 3. Browse Product & Add to Cart

```bash
TOKEN="eyJhbGc..."

curl -X GET "http://localhost:3000/compose/browse/product/1?quantity=2" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json"
```

**Response** (200 OK):

```json
{
  "success": true,
  "status": 200,
  "data": {
    "results": {
      "product": { "source": "db", "data": { "productId": 1, "name": "Laptop", "price": 49999, "description": "High-performance laptop", "categoryId": 5, "stockQuantity": 50 } },
      "inventory": { "source": "cache", "data": { "stockQuantity": 50, "inStock": true } },
      "reviews": { "source": "cache", "data": { "reviews": [...], "averageRating": "4.5", "totalReviews": 12 } },
      "addToCart": { "source": "db", "data": { "cartItemId": 5, "quantity": 2 } },
      "cartSummary": { "source": "db", "data": { "itemCount": 3, "total": 149997 } }
    },
    "composition": {
      "type": "View product details and add to cart in single request",
      "nodesExecuted": 5,
      "executionLog": [
        { "node": "product", "fn": "getProduct", "status": "executed", "source": "db", "costUnit": 1.0, "durationMs": "45.23" },
        { "node": "inventory", "fn": "getProductInventory", "status": "executed", "source": "cache", "costUnit": 0.0, "durationMs": "2.15" },
        { "node": "reviews", "fn": "getProductReviews", "status": "executed", "source": "cache", "costUnit": 0.0, "durationMs": "1.87" },
        { "node": "addToCart", "fn": "addToCart", "status": "executed", "source": "db", "costUnit": 0.5, "durationMs": "12.34" },
        { "node": "cartSummary", "fn": "getCartSummary", "status": "executed", "source": "db", "costUnit": 0.3, "durationMs": "8.45" }
      ],
      "costAnalysis": {
        "totalPossibleCostUnits": 2.8,
        "actualCostUnits": 1.8,
        "savedCostUnits": 1.0,
        "savingsPercent": "36%"
      }
    }
  }
}
```

---

### 4. Complete Checkout

```bash
TOKEN="eyJhbGc..."

curl -X POST http://localhost:3000/compose/checkout \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "email": "zhankrut@example.com"
  }'
```

**Response** (200 OK):

```json
{
  "success": true,
  "status": 200,
  "data": {
    "results": {
      "getCart": {
        "source": "cache",
        "data": {
          "userId": 1,
          "items": [
            { "cartItemId": 5, "productId": 1, "quantity": 2, "product": { "productId": 1, "name": "Laptop", "price": 49999 } }
          ],
          "count": 1,
          "total": 99998
        }
      },
      "validateCartItems": {
        "source": "db",
        "data": {
          "valid": true,
          "items": [
            { "productId": 1, "requested": 2, "available": 50, "valid": true }
          ]
        }
      },
      "calculateOrderTotal": { "source": "compute", "data": { "total": 99998, "itemCount": 1 } },
      "createOrder": { "source": "db", "data": { "orderId": 42, "status": "pending", "total": 99998 } },
      "updateInventory": { "source": "db", "data": { "updated": 1, "items": [{ "productId": 1, "stockQuantity": 48 }] } },
      "clearCart": { "source": "db", "data": { "cleared": true } },
      "sendOrderEmail": { "source": "external", "data": { "sent": true } }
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

### 5. Get Full Product Detail Page

```bash
# First request - all data from DB
curl -X GET http://localhost:3000/compose/product/1 \
  -H "Content-Type: application/json"
```

**Response** (First request - DB hits):

```json
{
  "success": true,
  "status": 200,
  "data": {
    "results": {
      "product": { "source": "db", "data": { "productId": 1, "name": "Laptop", "price": 49999 } },
      "reviews": { "source": "db", "data": { "reviews": [...], "averageRating": "4.5" } },
      "inventory": { "source": "db", "data": { "stockQuantity": 50, "inStock": true } },
      "category": { "source": "db", "data": { "categoryId": 5, "name": "Electronics" } },
      "relatedProducts": { "source": "db", "data": [{ "productId": 2, "name": "Desktop" }] }
    },
    "composition": {
      "costAnalysis": {
        "totalPossibleCostUnits": 5.0,
        "actualCostUnits": 5.0,
        "savedCostUnits": 0.0,
        "savingsPercent": "0%"
      }
    }
  }
}
```

**Second request (5 seconds later) - Cache hits**:

```json
{
  "success": true,
  "status": 200,
  "data": {
    "results": {
      "product": { "source": "cache", "data": { "productId": 1, "name": "Laptop", "price": 49999 } },
      "reviews": { "source": "cache", "data": { "reviews": [...], "averageRating": "4.5" } },
      "inventory": { "source": "cache", "data": { "stockQuantity": 50, "inStock": true } },
      "category": { "source": "cache", "data": { "categoryId": 5, "name": "Electronics" } },
      "relatedProducts": { "source": "cache", "data": [{ "productId": 2, "name": "Desktop" }] }
    },
    "composition": {
      "costAnalysis": {
        "totalPossibleCostUnits": 5.0,
        "actualCostUnits": 0.0,
        "savedCostUnits": 5.0,
        "savingsPercent": "100%"
      }
    }
  }
}
```

---

### 6. Get Fast Product Page (Minimal Cost)

```bash
curl -X GET http://localhost:3000/compose/product-fast/1 \
  -H "Content-Type: application/json"
```

**Response** (Only product + inventory, ~40% of full page cost):

```json
{
    "success": true,
    "status": 200,
    "data": {
        "results": {
            "product": {
                "source": "db",
                "data": { "productId": 1, "name": "Laptop", "price": 49999 }
            },
            "inventory": {
                "source": "db",
                "data": { "stockQuantity": 50, "inStock": true }
            }
        },
        "composition": {
            "type": "Fast product page (product + inventory only)",
            "costAnalysis": {
                "totalPossibleCostUnits": 1.5,
                "actualCostUnits": 1.5,
                "savedCostUnits": 0.0,
                "savingsPercent": "0%"
            }
        }
    }
}
```

---

### 7. Get Registry - All Available Compositions

```bash
curl -X GET http://localhost:3000/compose/registry \
  -H "Content-Type: application/json" | jq '.'
```

**Response Shows**:

```json
{
    "functions": [
        {
            "name": "getProduct",
            "description": "Fetch product by ID with category",
            "args": ["productId"],
            "costUnit": 1
        }
        // ... 20+ more functions
    ],
    "compositions": [
        {
            "name": "userRegistration",
            "description": "Register new user",
            "estimatedCost": 1.5,
            "nodes": [
                {
                    "id": "validateEmail",
                    "fn": "validateEmailUniqueness",
                    "dependsOn": []
                },
                {
                    "id": "hashPassword",
                    "fn": "hashPassword",
                    "dependsOn": [],
                    "critical": true
                }
                // ...
            ]
        }
        // ... 5+ more compositions
    ]
}
```

---

### 8. Dynamic Composition Execution

```bash
TOKEN="eyJhbGc..."

curl -X POST http://localhost:3000/compose/execute \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "composition": "productDetail",
    "input": { "productId": 1 }
  }'
```

---

## Batch Testing Script

```bash
#!/bin/bash

BASE_URL="http://localhost:3000"

echo "=== COMPOSER API TESTING ==="

# 1. Register
echo -e "\n1. Registering user..."
REGISTER_RESPONSE=$(curl -s -X POST $BASE_URL/compose/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "username": "testuser",
    "email": "test@example.com",
    "password": "TestPass123!",
    "firstname": "Test",
    "lastname": "User"
  }')

echo "$REGISTER_RESPONSE" | jq '.data.composition.costAnalysis'

# 2. Login
echo -e "\n2. Logging in..."
LOGIN_RESPONSE=$(curl -s -X POST $BASE_URL/compose/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "password": "TestPass123!"
  }')

TOKEN=$(echo "$LOGIN_RESPONSE" | jq -r '.data.results.generateToken.data.token')
echo "Token: ${TOKEN:0:20}..."
echo "$LOGIN_RESPONSE" | jq '.data.composition.costAnalysis'

# 3. Browse Product
echo -e "\n3. Browsing product (1st time - DB hit)..."
PRODUCT_RESPONSE=$(curl -s -X GET "$BASE_URL/compose/product/1" \
  -H "Content-Type: application/json")

echo "$PRODUCT_RESPONSE" | jq '.data.composition.costAnalysis'

# 4. Browse Same Product (2nd time - Cache hit)
echo -e "\n4. Browsing same product (2nd time - Cache hit)..."
sleep 1
PRODUCT_CACHED=$(curl -s -X GET "$BASE_URL/compose/product/1" \
  -H "Content-Type: application/json")

echo "$PRODUCT_CACHED" | jq '.data.composition.costAnalysis'

# 5. Add to Cart
echo -e "\n5. Adding product to cart..."
CART_RESPONSE=$(curl -s -X GET "$BASE_URL/compose/browse/product/1?quantity=2" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json")

echo "$CART_RESPONSE" | jq '.data.composition.costAnalysis'

# 6. Checkout
echo -e "\n6. Completing checkout..."
CHECKOUT_RESPONSE=$(curl -s -X POST $BASE_URL/compose/checkout \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com"}')

echo "$CHECKOUT_RESPONSE" | jq '.data.composition.costAnalysis'

echo -e "\n=== TESTING COMPLETE ==="
```

Save as `test_composer.sh` and run:

```bash
chmod +x test_composer.sh
./test_composer.sh
```

---

## Cost Comparison Examples

### Scenario A: Fast-Food Break Time (Mobile User)

- **Device**: Mobile phone
- **Network**: 4G (variable)
- **Requirement**: Quick response

**Recommendation**: Use `product-fast`

```bash
curl -X GET http://localhost:3000/compose/product-fast/1

# Cost: 1.5 units (~15ms)
# vs Full page: 5.0 units (~250ms)
# Savings: 70% faster, 70% cheaper
```

---

### Scenario B: Desktop Browsing (Full Details)

- **Device**: Desktop
- **Network**: WiFi
- **Requirement**: Complete information

**Recommendation**: Use `product` (full detail)

```bash
curl -X GET http://localhost:3000/compose/product/1

# Cost: 5.0 units on first hit, 0.0 on subsequent hits
# Time: ~250ms first hit, ~5ms cached
# After 10 requests: Average ~0.5 units (90% cached)
```

---

### Scenario C: Checkout During Sale

- **Users**: 10,000 simultaneous checkouts
- **Cache**: Shared across all users
- **Without composer**: Each checkout = 50 DB queries
- **With composer**: Parallel execution + cache = 15 DB queries

**Cost Savings**:

```
Without Composer: 10,000 × 50 queries = 500,000 queries
With Composer:    10,000 × 8 queries  = 80,000 queries
                                         ↓
                                      84% reduction!
```

---

## Monitoring Cost Over Time

```bash
# Get cost metrics for a specific composition
curl -s -X POST http://localhost:3000/compose/execute \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"composition":"browseAndAddToCart","input":{"userId":1,"productId":1}}' | \
  jq '.data.composition.costAnalysis'

# Output:
# {
#   "totalPossibleCostUnits": 2.8,
#   "actualCostUnits": 1.8,
#   "savedCostUnits": 1.0,
#   "savingsPercent": "36%"
# }
```

---

## Error Scenarios

### Registration - Email Already Exists

```bash
curl -X POST http://localhost:3000/compose/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "username": "testuser",
    "email": "existing@example.com",
    "password": "TestPass123!"
  }'
```

**Response** (400 Bad Request):

```json
{
    "success": false,
    "status": 400,
    "error": "Registration failed",
    "data": {
        "results": {
            "validateEmail": {
                "source": "db",
                "data": { "unique": false, "error": "Email already registered" }
            }
        }
    }
}
```

---

### Login - Invalid Password

```bash
curl -X POST http://localhost:3000/compose/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "user@example.com",
    "password": "WrongPassword123!"
  }'
```

**Response** (401 Unauthorized):

```json
{
    "success": false,
    "status": 401,
    "error": "Invalid credentials"
}
```

---

### Add to Cart - Out of Stock

```bash
curl -X GET "http://localhost:3000/compose/browse/product/999?quantity=5" \
  -H "Authorization: Bearer $TOKEN"
```

**Response** (400 Bad Request):

```json
{
    "success": false,
    "status": 400,
    "error": "Product out of stock"
}
```

---

### Checkout - Insufficient Stock

```bash
# Try to checkout with items that have insufficient stock
curl -X POST http://localhost:3000/compose/checkout \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"email":"user@example.com"}'
```

**Response** (400 Bad Request):

```json
{
    "success": false,
    "status": 400,
    "error": "Some cart items are unavailable",
    "data": {
        "validateCartItems": {
            "valid": false,
            "items": [
                {
                    "productId": 1,
                    "requested": 100,
                    "available": 50,
                    "valid": false
                }
            ],
            "errors": ["Product 1: requested 100, available 50"]
        }
    }
}
```

---

## Performance Benchmarks

Run this to see real performance metrics:

```bash
#!/bin/bash

echo "=== COMPOSER PERFORMANCE BENCHMARKS ==="

for i in {1..5}; do
  echo -e "\nRequest $i:"

  time curl -s -X GET http://localhost:3000/compose/product/1 \
    -H "Content-Type: application/json" | \
    jq '{
      status: .status,
      cost: .data.composition.costAnalysis.actualCostUnits,
      time_per_function: (.data.composition.executionLog | map(.durationMs | tonumber) | add / length)
    }'

  sleep 1
done
```

**Expected Output**:

```
Request 1: actualCostUnits: 5.0, real 0.250s  (DB hits)
Request 2: actualCostUnits: 0.0, real 0.010s  (Cache hits)
Request 3: actualCostUnits: 0.5, real 0.060s  (Partial cache)
Request 4: actualCostUnits: 0.0, real 0.005s  (Cache hits)
Request 5: actualCostUnits: 0.0, real 0.009s  (Cache hits)
```

---

## Tips & Tricks

1. **Extract JWT Token for CLI Use**:

    ```bash
    TOKEN=$(curl -s -X POST http://localhost:3000/compose/auth/login \
      -H "Content-Type: application/json" \
      -d '{"email":"user@example.com","password":"pass"}' | \
      jq -r '.data.results.generateToken.data.token')
    ```

2. **Pretty Print Execution Log**:

    ```bash
    curl -s http://localhost:3000/compose/product/1 | \
      jq '.data.composition.executionLog[] | {node, fn, source, cost: .costUnit, time: .durationMs}'
    ```

3. **Calculate Average Cost**:

    ```bash
    curl -s http://localhost:3000/compose/product/1 | \
      jq '[.data.composition.executionLog[].costUnit] | add / length'
    ```

4. **Find Cache Hits**:
    ```bash
    curl -s http://localhost:3000/compose/product/1 | \
      jq '.data.composition.executionLog[] | select(.source == "cache")'
    ```

---

_Last Updated: 2026_  
_For more details, see COMPOSER_GUIDE.md and COMPOSER_ARCHITECTURE.md_
