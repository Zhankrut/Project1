# Infrastructure Setup & Configuration Guide

## 📋 Issues Found & Fixed

### **docker-compose.yml Issues (FIXED ✅)**

| Issue                              | Problem                                       | Fix                                                       |
| ---------------------------------- | --------------------------------------------- | --------------------------------------------------------- |
| LocalStack init script not running | init-aws.sh existed but wasn't mounted        | ✅ Mounted script in `/docker-entrypoint-initawslocal.d/` |
| Loki no config file                | Used defaults only                            | ✅ Created `loki-config.yaml` and mounted it              |
| S3 path conflict                   | `/var/lib/localstack/data/s3` causes issues   | ✅ Changed to `/tmp/s3`                                   |
| No service dependencies            | Containers started without waiting            | ✅ Added `depends_on` with health checks                  |
| Missing AWS_ENDPOINT_URL           | Services couldn't communicate with LocalStack | ✅ Added `AWS_ENDPOINT_URL: http://localstack:4566`       |
| Docker socket not available        | Lambda couldn't invoke other Lambdas          | ✅ Mounted `/var/run/docker.sock`                         |

---

### **serverless.yml Issues (FIXED ✅)**

| Issue                               | Problem                                          | Fix                                                         |
| ----------------------------------- | ------------------------------------------------ | ----------------------------------------------------------- |
| CloudFormation S3 bucket fails      | CloudFormation doesn't work well with LocalStack | ✅ Removed CloudFormation resource, use setupLambda instead |
| No SES verification                 | Email identity not verified on deployment        | ✅ Created setupLambda to verify SES email                  |
| Missing DATABASE_URL in Lambda env  | Prisma wouldn't initialize                       | ✅ Added default DATABASE_URL                               |
| No S3 bucket creation permission    | IAM role lacked s3:CreateBucket                  | ✅ Added `s3:CreateBucket` and other S3 permissions         |
| Missing SES verification permission | Couldn't verify email identity                   | ✅ Added `ses:VerifyEmailIdentity` permission               |
| No SSM permissions                  | Couldn't read configuration parameters           | ✅ Added `ssm:GetParameter` and `ssm:GetParameters`         |
| Incomplete environment variables    | Missing critical app config                      | ✅ Added all environment variables with defaults            |
| No setup Lambda function            | No initialization on deployment                  | ✅ Created `setupLambda.ts`                                 |

---

## 🚀 Setup Instructions

### **Step 1: Start Infrastructure**

```bash
# Start all Docker containers
docker compose up -d

# Verify all containers are running
docker compose ps

# Check logs
docker compose logs -f localstack
```

Expected output:

```
✅ postgres is running (port 5432)
✅ redis is running (port 6379)
✅ localstack is running (port 4566)
✅ loki is running (port 3100)
✅ prometheus is running (port 9090)
✅ grafana is running (port 3001)
```

### **Step 2: Verify LocalStack Setup**

```bash
# Check if SES email was verified
docker compose exec localstack awslocal ses list-verified-email-addresses --region ap-south-1

# Expected output:
# {
#   "VerifiedEmailAddresses": ["noreply@ecommerce.dev"]
# }

# Check if S3 bucket was created
docker compose exec localstack awslocal s3 ls

# Expected output:
# 2024-04-19 10:30:00 ecommerce-uploads
```

### **Step 3: Generate Prisma Client**

```bash
npm run prisma:generate
```

### **Step 4: Push Database Schema**

```bash
npm run prisma:push
```

### **Step 5: Deploy Lambdas (Offline)**

```bash
npm run sls:offline
```

This will:

- Start Serverless Framework in offline mode on `http://localhost:3000`
- Invoke setupLambda to verify SES and S3
- Mount all Lambda functions

### **Step 6: Test Setup**

```bash
# Run setup Lambda
curl http://localhost:3000/setup-lambda

# Response should be:
# {
#   "statusCode": 200,
#   "body": {
#     "message": "Setup completed successfully",
#     "results": {
#       "ses": { "success": true, "email": "noreply@ecommerce.dev" },
#       "s3": { "success": true, "bucket": "ecommerce-uploads" },
#       "database": { "success": true }
#     }
#   }
# }
```

---

## 🔑 Key Files Created/Modified

### **Created:**

- ✅ `src/handlers/setupLambda.ts` - Infrastructure initialization
- ✅ `loki-config.yaml` - Loki log aggregation configuration

### **Modified:**

- ✅ `docker-compose.yml` - Fixed LocalStack, Loki, dependencies
- ✅ `serverless.yml` - Fixed IAM, environment variables, added setupLambda
- ✅ `localstack/init-aws.sh` - Enhanced initialization script

---

## 📊 Architecture Overview

```
┌─────────────────────────────────────────────────────────────┐
│                   DOCKER CONTAINERS                         │
├─────────────────────────────────────────────────────────────┤
│                                                               │
│  📦 postgres:5432 ────────────► DATABASE                    │
│  🔴 redis:6379 ───────────────► SESSION STORE             │
│  ☁️  localstack:4566 ──────────► S3, SES, LAMBDA          │
│  📝 loki:3100 ─────────────────► LOG AGGREGATION          │
│  📊 prometheus:9090 ───────────► METRICS                   │
│  📈 grafana:3001 ──────────────► DASHBOARDS               │
│                                                               │
└─────────────────────────────────────────────────────────────┘
                         ↓
          ┌──────────────────────────────┐
          │   SERVERLESS FRAMEWORK       │
          │   (Offline Mode)             │
          ├──────────────────────────────┤
          │                              │
          │  setupLambda (init)          │
          │  user-lambda                 │
          │  product-lambda              │
          │  categories-lambda           │
          │  reviews-lambda              │
          │  cart-lambda                 │
          │  order-lambda                │
          │  inventory-lambda            │
          │  payment-lambda              │
          │  admin-lambda                │
          │                              │
          └──────────────────────────────┘
```

---

## 🔍 Troubleshooting

### **Issue: LocalStack init script not running**

```bash
# Solution: Restart LocalStack container
docker compose restart localstack

# Verify:
docker compose logs localstack | tail -20
```

### **Issue: SES email not verified**

```bash
# Manually verify
docker compose exec localstack awslocal ses verify-email-identity \
    --email-address noreply@ecommerce.dev \
    --region ap-south-1
```

### **Issue: S3 bucket not created**

```bash
# Manually create
docker compose exec localstack awslocal s3 mb s3://ecommerce-uploads --region ap-south-1

# Verify
docker compose exec localstack awslocal s3 ls
```

### **Issue: Database connection failed**

```bash
# Check connection string
echo $DATABASE_URL

# Expected: postgresql://postgres:postgres@postgres:5432/ecommerce

# Test connection
docker compose exec postgres psql -U postgres -d ecommerce -c "SELECT 1"
```

### **Issue: Prisma client not found**

```bash
# Regenerate
npm run prisma:generate

# Verify
ls -la node_modules/.prisma/client/
```

---

## 📋 Environment Variables

**Required in `.env`:**

```bash
DATABASE_URL=postgresql://postgres:postgres@postgres:5432/ecommerce
JWT_SECRET=your-super-secret-key
REDIS_URL=redis://redis:6379
AWS_ACCESS_KEY_ID=test
AWS_SECRET_ACCESS_KEY=test
AWS_REGION=ap-south-1
AWS_S3_BUCKET=ecommerce-uploads
SES_FROM_EMAIL=noreply@ecommerce.dev
AWS_ENDPOINT_URL=http://localhost:4566
LOKI_HOST=http://localhost:3100
NODE_ENV=dev
```

**Already set in `docker-compose.yml`:**

- `postgres` - Database credentials
- `redis` - Default config
- `localstack` - AWS mock credentials
- `loki` - Log aggregation
- `prometheus` - Metrics collection
- `grafana` - Dashboard access

---

## ✅ Verification Checklist

- [ ] All Docker containers running: `docker compose ps`
- [ ] Postgres healthy: `docker compose exec postgres pg_isready`
- [ ] Redis healthy: `docker compose exec redis redis-cli ping`
- [ ] LocalStack healthy: `docker compose exec localstack curl localhost:4566/health`
- [ ] SES email verified: Check LocalStack logs
- [ ] S3 bucket created: `docker compose exec localstack awslocal s3 ls`
- [ ] Prisma client generated: `ls node_modules/.prisma/client/`
- [ ] Database schema pushed: `npm run prisma:push`
- [ ] Serverless offline running: `npm run sls:offline`
- [ ] All Lambda endpoints responding: `curl http://localhost:3000/health`

---

## 🎯 Next Steps

1. **Deploy to production:**

    ```bash
    npm run sls:deploy:prod
    ```

2. **View Lambda logs:**

    ```bash
    serverless logs -f setup-lambda --stage prod
    ```

3. **Monitor with Grafana:**
    - Open http://localhost:3001
    - Username: admin
    - Password: admin
    - Add Prometheus data source
    - Import dashboards

4. **View logs in Grafana Loki:**
    - Explore → Loki
    - Query: `{service="product-lambda"}`
