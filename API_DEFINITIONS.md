# 📖 API Definitions Guide

Your project has **Swagger/OpenAPI** configuration already in place. Here are **3 ways** to access your API definitions:

---

## **Method 1: Generate API Docs to Files** (Recommended)

Generate static documentation files that can be shared or deployed:

```bash
npm run docs
```

This creates a `docs/` directory with:

- ✅ `openapi.json` - OpenAPI specification (for third-party tools)
- ✅ `openapi.yaml` - OpenAPI in YAML format
- ✅ `postman-collection.json` - Import directly into Postman
- ✅ `API.md` - Markdown documentation

### **Use Cases:**

- 📤 Upload to GitHub and auto-generate docs
- 📧 Share with frontend team
- 🔗 Host on static website
- 📱 Import into Postman/Insomnia

---

## **Method 2: View Swagger UI Locally** (During Development)

Start the Serverless offline environment:

```bash
npm run sls:offline
```

Then open your browser:

- 🔷 **Product Service Docs**: http://localhost:3000/docs
- 🔷 **OpenAPI JSON**: http://localhost:3000/docs.json
- 🔷 **OpenAPI YAML**: http://localhost:3000/docs.yaml

### **Optional: Set up Swagger UI in All Lambdas**

Update each Lambda handler to include Swagger UI (example: `productLambda.ts`):

```typescript
import setupSwagger from "../utils/swagger-setup.js";

const app = express();
app.use(express.json());

// Setup Swagger UI
setupSwagger(app, "Product Service");

// Mount routes
app.use("/", productRoutes);

export const handler = serverless(app);
```

---

## **Method 3: Access Raw OpenAPI Specification**

### **View in Browser:**

```
http://localhost:3000/docs.json
http://localhost:3000/docs.yaml
```

### **Using curl:**

```bash
# Get OpenAPI as JSON
curl http://localhost:3000/docs.json > api.json

# Get OpenAPI as YAML
curl http://localhost:3000/docs.yaml > api.yaml

# Pretty print
curl http://localhost:3000/docs.json | jq .
```

### **Using wget:**

```bash
wget http://localhost:3000/docs.json -O api.json
```

---

## **Method 4: Import into Third-Party Tools**

### **Postman:**

```bash
1. npm run docs
2. Open Postman
3. Import → File → Select docs/postman-collection.json
4. All endpoints automatically added with pre-configured requests
```

### **Swagger Editor (Online):**

```bash
1. npm run docs
2. Visit https://editor.swagger.io
3. File → Import File → Select docs/openapi.json
4. Full interactive API documentation
```

### **Insomnia:**

```bash
1. npm run docs
2. Import → From File → Select docs/openapi.json
3. All endpoints ready to test
```

### **ReDoc (Beautiful Docs):**

```bash
# Using Docker
docker run -p 8080:80 \
  -e SPEC_URL=http://localhost:3000/docs.json \
  redocly/redoc
```

Then open: http://localhost:8080

---

## **API Endpoints Reference**

| Service           | Routes          | Handler               |
| ----------------- | --------------- | --------------------- |
| 👤 **User**       | `/user/*`       | `userLambda.ts`       |
| 📦 **Product**    | `/products/*`   | `productLambda.ts`    |
| 🏷️ **Categories** | `/categories/*` | `categoriesLambda.ts` |
| ⭐ **Reviews**    | `/reviews/*`    | `reviewsLambda.ts`    |
| 🛒 **Cart**       | `/cart/*`       | `cartLambda.ts`       |
| 📋 **Orders**     | `/orders/*`     | `orderLambda.ts`      |
| 📦 **Inventory**  | `/inventory/*`  | `inventoryLambda.ts`  |
| 💳 **Payment**    | `/payment/*`    | `paymentLambda.ts`    |
| 👨‍💼 **Admin**      | `/admin/*`      | `adminLambda.ts`      |

---

## **Swagger Comment Structure in Routes**

All your route files have JSDoc comments. Example from `src/features/products/routes.ts`:

```typescript
/** @swagger
 * /products:
 *   post:
 *     tags: [Product]
 *     summary: Create product with optional image upload
 *     security: [{ BearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required: [name, price, stock_quantity]
 *             properties:
 *               name: { type: string }
 *               price: { type: number }
 *               stock_quantity: { type: integer }
 *     responses:
 *       200: { description: Created }
 */
router.post("/", authMiddleware, upload.single("image"), async (req, res) => {
    // ... handler
});
```

---

## **Share API Documentation**

### **GitHub Pages (Auto-generated):**

```bash
# Generate docs
npm run docs

# Commit to repository
git add docs/
git commit -m "Update API documentation"
git push origin main

# Enable GitHub Pages in Settings → Pages → Source: main → /docs
```

Then access at: `https://yourusername.github.io/Project1/docs/API.md`

### **Static Website:**

```bash
# Generate docs
npm run docs

# Upload docs/ directory to any static host (Vercel, Netlify, S3, etc.)
```

### **API Portal:**

Use tools like:

- 🌐 **Swagger Hub** - https://swagger.io/tools/swaggerhub/
- 🌐 **Stoplight** - https://stoplight.io/
- 🌐 **Readme.com** - https://readme.com/

Upload `docs/openapi.json` to any of these platforms.

---

## **Real Example: Get All Endpoints as JSON**

```bash
# 1. Generate docs
npm run docs

# 2. View all endpoints
cat docs/openapi.json | jq '.paths | keys'

# Output:
# [
#   "/user/register",
#   "/user/login",
#   "/products",
#   "/products/{id}",
#   ...
# ]
```

---

## **Quick Reference Commands**

```bash
# Generate all docs
npm run docs

# Watch for changes and regenerate
npm run docs:watch

# View OpenAPI JSON in terminal
curl http://localhost:3000/docs.json | jq .

# Count total endpoints
curl http://localhost:3000/docs.json | jq '.paths | length'

# List all methods per endpoint
curl http://localhost:3000/docs.json | jq '.paths[] | keys'
```

---

## ✅ You Now Have:

- ✅ **Live Swagger UI** - http://localhost:3000/docs
- ✅ **OpenAPI JSON** - http://localhost:3000/docs.json
- ✅ **Generated Docs** - `npm run docs`
- ✅ **Postman Collection** - Import to Postman
- ✅ **Markdown Docs** - Share with team
- ✅ **Multiple Integration Options** - ReDoc, Swagger UI, etc.

Choose the method that works best for your workflow! 🚀
