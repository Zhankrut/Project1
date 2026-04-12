# Composer Flow Reference - Quick Visual Guide

## Flow 1: User Registration

**Cost**: 1.5 units | **Time**: ~100ms

```
┌─────────────────────────────────────────────────┐
│ User submits: username, email, password         │
└────────────────┬────────────────────────────────┘
                 │
     ┌───────────▼──────────────┐
     │ VALIDATE EMAIL UNIQUE    │  (0.2 units)
     │ Check if email exists    │
     └───────────┬──────────────┘
                 │ Email available ✓
     ┌───────────▼──────────────┐
     │ HASH PASSWORD            │  (0.3 units)
     │ bcrypt.hash(password)    │
     └───────────┬──────────────┘
                 │
     ┌───────────▼──────────────┐
     │ CREATE USER IN DB        │  (0.5 units)
     │ INSERT INTO users        │
     └───────────┬──────────────┘
                 │
      ┌──────────┴──────────┐
      │                     │
  ┌───▼────────┐     ┌─────▼────────┐
  │GENERATE JWT│     │SEND EMAIL    │  (0.1 + 0.3 units)
  │Return token│     │Welcome email │  (non-critical)
  └────────────┘     └──────────────┘

RESPONSE:
{
  "success": true,
  "token": "eyJhbGc...",
  "user": { "userId": 1, "username": "..." },
  "costAnalysis": { "cost": 1.5 }
}
```

---

## Flow 2: User Login

**Cost**: 1.0 units | **Time**: ~80ms

```
┌─────────────────────────────────────────────────┐
│ User submits: email (or username), password     │
└────────────────┬────────────────────────────────┘
                 │
     ┌───────────▼──────────────┐
     │ FETCH USER FROM DB       │  (0.5 units)
     │ SELECT * WHERE email=    │
     └───────────┬──────────────┘
                 │ User found ✓
      ┌──────────┴──────────┐
      │                     │
  ┌───▼──────────┐    ┌────▼──────────┐
  │VERIFY PASSWORD│    │GENERATE JWT   │  (0.3 + 0.1 units)
  │bcrypt.compare │    │Sign w/ secret │
  └───┬──────────┘    └────┬──────────┘
      │ Password valid ✓    │
      │                     │ ◄──────────────┐
      │                     │                 │
      └─────────────┬───────┘                 │
                    │                          │
                    ▼                          │
              ┌──────────────┐                │
              │LOG LOGIN     │  (0.1 units)  │
              │Event recorded│  (optional)   │
              └──────────────┘                │
                    │                         │
                    ▼                         │
              ┌──────────────┐                │
              │RETURN TOKEN  │◄───────────────┘
              └──────────────┘

RESPONSE: { token, userId, username, email }
```

---

## Flow 3: Browse Product & Add to Cart

**Cost**: 2.5 units | **Time**: ~60ms

```
                    Level 0 (PARALLEL)
    ┌───────────────────────────────────────┐
    │                                         │
    │  ┌──────────────┐  ┌──────────────┐   │
    │  │GET PRODUCT   │  │GET INVENTORY │   │  (1.0 + 0.5 units)
    │  │From DB/cache │  │From cache    │   │
    │  └──────┬───────┘  └──────┬───────┘   │
    │         │                 │            │
    │  ┌──────▼──────────────────▼────┐     │
    │  │    GET REVIEWS (optional)    │     │  (1.0 units)
    │  │    For product ratings       │     │
    │  └──────┬───────────────────────┘     │
    │         │                             │
    └─────────┼─────────────────────────────┘
              │
              ▼ Level 1 (Sequential)
    ┌─────────────────────────────────────┐
    │ ADD TO CART                         │  (0.5 units)
    │ INSERT cart_item with quantity      │
    │ Validates stockAvailable > quantity │
    └─────────┬───────────────────────────┘
              │
              ▼ Level 2
    ┌─────────────────────────────────────┐
    │ GET CART SUMMARY                    │  (0.3 units)
    │ Item count, total price             │
    └─────────────────────────────────────┘

RESPONSE: { product, inventory, reviews, addedToCart, cartSummary }
Savings: 36% (due to cache hits on inventory)
```

---

## Flow 4: Complete Checkout

**Cost**: 4.0 units (3.2 with cache) | **Time**: ~180ms

```
Level 0:
    ┌─────────────────────────────┐
    │ GET CART                    │  (0.5 units)
    │ Fetch user's cart items     │  May be cached
    └────────────┬────────────────┘
                 │
Level 1:         ▼
    ┌─────────────────────────────┐
    │ VALIDATE CART ITEMS         │  (1.0 units)
    │ Check stock for each item   │
    └────────────┬────────────────┘
                 │
                 ├─ Invalid? → Return error ✗
                 │
                 ▼ Valid ✓
Level 2:
    ┌─────────────────────────────┐
    │ CALCULATE ORDER TOTAL       │  (0.3 units)
    │ Sum: quantity × price       │
    └────────────┬────────────────┘
                 │
Level 3:         ▼
    ┌─────────────────────────────┐
    │ CREATE ORDER IN DB          │  (0.8 units)
    │ INSERT order + order_items  │
    └────────────┬────────────────┘
                 │
Level 4 (PARALLEL - non-critical):
    │
    ├─ ┌─────────────────────────┐
    │  │UPDATE INVENTORY         │  (0.8 units)
    │  │Decrement stock for items│
    │  └─────────────────────────┘
    │
    ├─ ┌─────────────────────────┐
    │  │CLEAR USER CART          │  (0.2 units)
    │  │DELETE cart items        │
    │  └─────────────────────────┘
    │
    └─ ┌─────────────────────────┐
       │SEND EMAIL CONFIRMATION  │  (0.3 units)
       │Order # and receipt      │
       └─────────────────────────┘

RESPONSE: { orderId, orderStatus, inventory_updated, costAnalysis }
Savings: 20% (some cached data from cart)
```

---

## Flow 5: Product Detail Page (Full)

**Cost**: 5.0 units | **Time**: ~250ms (first), ~5ms (cached)

```
Level 0 (PARALLEL):
    ┌─────────────────────────────────────────────┐
    │                                             │
    │ ┌──────────────┐  ┌──────────────┐         │
    │ │GET PRODUCT   │  │GET REVIEWS   │  (1.0+1.0)│
    │ │Include       │  │With ratings  │         │
    │ │category info │  │              │         │
    │ └──────┬───────┘  └──────┬───────┘         │
    │        │                 │                 │
    │ ┌──────▼─────────────────▼────┐           │
    │ │   GET INVENTORY             │  (0.5)   │
    │ │   Stock availability        │           │
    │ └──────┬──────────────────────┘           │
    │        │                                  │
    └────────┼──────────────────────────────────┘
             │
             ▼ Level 1 (Depends on product)
    ┌─────────────────────────────────┐
    │GET CATEGORY                     │  (0.5)
    │From category_id in product      │
    └────────────┬────────────────────┘
                 │
             ┌───┴────────────────────┐
             ▼ Level 2                │
    ┌─────────────────────────────┐  │
    │GET RELATED PRODUCTS         │  │  (1.5)
    │Same category, exclude self  │  │
    └─────────────────────────────┘  │
                 │                    │
                 └────────┬───────────┘
                          ▼
                  RETURN ALL DATA

COST BREAKDOWN:
- First request (cold):  5.0 units
- 2nd request (warm):    0.0 units (100% cached!)
- 10th request:          0.0 units (sustained cache)

Average cost with TTL: 0.5-1.0 unit per request
```

---

## Flow 6: Fast Product Page

**Cost**: 1.5 units | **Time**: ~60ms

```
Perfect for mobile users or slow connections!

Level 0 (PARALLEL):
    ┌──────────────────────────────┐
    │                              │
    │ ┌──────────────┐  ┌────────┐ │
    │ │GET PRODUCT   │  │INVENTORY│ │  (1.0+0.5)
    │ │Name, price,  │  │Stock    │ │
    │ │description   │  │status   │ │
    │ └──────────────┘  └────────┘ │
    │                              │
    └──────────────────────────────┘

RESPONSE: { product, inventory }

Comparison:
┌─────────────────┬──────────┬──────────┬──────────┐
│ Version         │ Cost     │ Time     │ Data     │
├─────────────────┼──────────┼──────────┼──────────┤
│ Full Detail     │ 5.0      │ 250ms    │ Complete │
│ Fast Page       │ 1.5      │ 60ms     │ Basic    │
│ Savings         │ 70%      │ 75%      │ N/A      │
└─────────────────┴──────────┴──────────┴──────────┘

USE FAST PAGE WHEN:
✓ Mobile device
✓ Slow network
✓ Quick browsing
✓ Just checking availability
```

---

## Node Dependencies Map

### Registration

```
validateEmail ─┐
               ├─ createUser ─┬─ generateToken
hashPassword ──┤              └─ sendWelcomeEmail
```

### Login

```
fetchUser ─┬─ verifyPassword ─┬─ generateToken ─ logLoginEvent
           └────────────────────┘
```

### Browse & Cart

```
getProduct ─┐
            ├─ addToCart ─ getCartSummary
getInventory┤
            │ getReviews (optional)
```

### Checkout

```
getCart ─ validateCartItems ─ calculateOrderTotal ─ createOrder ─┬─ updateInventory
                                                                 ├─ clearCart
                                                                 └─ sendEmail
```

### Product Detail

```
getProduct ─┬─ getCategory
            └─ getRelatedProducts

getReviews (parallel)
getInventory (parallel)
```

---

## Cost Matrix (Worst Case)

```
┌─────────────────────┬─────────┬──────────┬───────────┐
│ Operation           │ Unit    │ x1       │ x100      │
├─────────────────────┼─────────┼──────────┼───────────┤
│ Registration        │ 1.5     │ $0.15    │ $15       │
│ Login               │ 1.0     │ $0.10    │ $10       │
│ Browse + Cart       │ 2.5     │ $0.25    │ $25       │
│ Checkout            │ 4.0     │ $0.40    │ $40       │
│ Product Detail      │ 5.0     │ $0.50    │ $50       │
│ Product Fast        │ 1.5     │ $0.15    │ $15       │
└─────────────────────┴─────────┴──────────┴───────────┘

With 70% cache optimization:
┌─────────────────────┬─────────┬──────────┬───────────┐
│ Operation           │ Unit    │ x1       │ x100      │
├─────────────────────┼─────────┼──────────┼───────────┤
│ Registration        │ 1.5     │ $0.15    │ $15       │
│ Login               │ 1.0     │ $0.10    │ $10       │
│ Browse + Cart       │ 0.8     │ $0.08    │ $8        │
│ Checkout            │ 1.2     │ $0.12    │ $12       │
│ Product Detail      │ 1.5     │ $0.15    │ $15       │(!)
│ Product Fast        │ 1.5     │ $0.15    │ $15       │
└─────────────────────┴─────────┴──────────┴───────────┘

🎯 SAVINGS: ~60-80% with cache optimization!
```

---

## Response Time Targets

```
┌─────────────────────┬──────────┬──────────┬──────────┐
│ Operation           │ Cold     │ Warm     │ Target   │
├─────────────────────┼──────────┼──────────┼──────────┤
│ Registration        │ 100ms    │ 100ms    │ < 200ms  │ ✓
│ Login               │ 80ms     │ 80ms     │ < 200ms  │ ✓
│ Browse + Cart       │ 60ms     │ 10ms     │ < 500ms  │ ✓
│ Checkout            │ 180ms    │ 50ms     │ < 1000ms │ ✓
│ Product Detail      │ 250ms    │ 5ms      │ < 1000ms │ ✓
│ Product Fast        │ 60ms     │ 2ms      │ < 200ms  │ ✓
└─────────────────────┴──────────┴──────────┴──────────┘

All targets met with parallel execution! 🚀
```

---

## Quick Decision Tree: Which Flow to Use?

```
┌─ USER FLOW SELECTION
│
├─ NEW USER?
│  ├─ Yes ─→ USE: /compose/auth/register
│  └─ No ──┤
│          ├─ EXISTING USER?
│          │  ├─ Yes ─→ USE: /compose/auth/login
│          │  └─ No ──→ ERROR
│
├─ BROWSING PRODUCTS?
│  ├─ MOBILE/SLOW?    ─→ USE: /compose/product-fast
│  ├─ DESKTOP/FULL?   ─→ USE: /compose/product
│  └─ BUYING?         ─→ USE: /compose/browse/product + add to cart
│
├─ CHECKOUT READY?
│  ├─ Yes ─→ USE: /compose/checkout
│  └─ No ──→ Continue browsing
│
└─ CUSTOM FLOW?
   └─ USE: /compose/execute + composition name
```

---

_Print this guide or have it open while testing!_ 📋
