# Quick Reference - Issues & Fixes

## 🔴 Critical Issues Found

### docker-compose.yml

1. **LocalStack init script not mounted** → Now properly mounted in `/docker-entrypoint-initawslocal.d/`
2. **Loki config missing** → Created `loki-config.yaml`
3. **Service dependencies missing** → Added `depends_on` with health checks
4. **Docker socket not available** → Mounted for Lambda-to-Lambda invocation
5. **AWS_ENDPOINT_URL not set** → Added for inter-service communication

### serverless.yml

1. **S3 bucket via CloudFormation fails** → Replaced with setupLambda
2. **No SES email verification** → Created setupLambda to auto-verify
3. **DATABASE_URL not in Lambda env** → Added with defaults
4. **IAM permissions incomplete** → Added S3, SES, SSM, DynamoDB permissions
5. **No setup/initialization** → Created setupLambda with 60s timeout

---

## ✅ Solutions Implemented

### 1️⃣ **Setup Lambda Function** (`setupLambda.ts`)

```typescript
handler: src/handlers/setupLambda.handler
Timeout: 60s
Memory: 512 MB
Functions:
  • verifySESEmail() - Verifies noreply@ecommerce.dev
  • createS3Bucket() - Creates ecommerce-uploads bucket
  • initializeDatabase() - Tests Prisma connection
```

### 2️⃣ **Docker Compose Updates**

```yaml
localstack:
    - Init script: ✅ Mounted
    - Docker socket: ✅ Mounted
    - S3 path: ✅ Fixed to /tmp/s3
    - Health checks: ✅ All containers
    - Service dependencies: ✅ Added

loki:
    - Config file: ✅ Created
    - Health check: ✅ Added
    - Log persistence: ✅ Configured
```

### 3️⃣ **Serverless Configuration**

```yaml
environment:
    - DATABASE_URL: postgresql://postgres:postgres@postgres:5432/ecommerce
    - JWT_SECRET: super-secret-jwt-key-change-this
    - REDIS_URL: redis://redis:6379
    - AWS_S3_BUCKET: ecommerce-uploads
    - AWS_ENDPOINT_URL: http://localstack:4566
    - PRISMA_SKIP_VALIDATION: true

iam:
    - ses:VerifyEmailIdentity ✅
    - s3:CreateBucket ✅
    - s3:ListBucket ✅
    - ssm:GetParameter ✅
    - dynamodb:Query ✅
```

---

## 🚀 Quick Start

```bash
# 1. Start infrastructure
docker compose up -d

# 2. Wait for LocalStack
sleep 5

# 3. Generate Prisma
npm run prisma:generate

# 4. Push schema
npm run prisma:push

# 5. Start Serverless offline
npm run sls:offline

# 6. Test setup Lambda
curl http://localhost:3000/setup-lambda
```

---

## 📊 Before vs After

| Aspect                  | Before ❌              | After ✅                       |
| ----------------------- | ---------------------- | ------------------------------ |
| S3 Bucket Creation      | CloudFormation (fails) | setupLambda + LocalStack init  |
| SES Email Verification  | Manual (error-prone)   | Automatic via setupLambda      |
| Database Initialization | Not handled            | setupLambda Prisma check       |
| Service Communication   | Broken (no endpoint)   | AWS_ENDPOINT_URL configured    |
| Lambda Init             | None                   | Setup runs on deployment       |
| IAM Permissions         | Incomplete             | All required permissions added |
| Environment Variables   | Empty strings          | Proper defaults                |
| Loki Configuration      | Missing                | Complete config file           |
| LocalStack Init         | Not running            | Auto-runs on startup           |

---

## 📁 Files Modified

✅ `docker-compose.yml` - Infrastructure fixes
✅ `serverless.yml` - Configuration & IAM fixes
✅ `localstack/init-aws.sh` - Enhanced init script
✅ `src/handlers/setupLambda.ts` - New setup function
✅ `loki-config.yaml` - New Loki config
✅ `SETUP_GUIDE.md` - Complete setup documentation

---

## 🎯 Next: Run It!

```bash
docker compose up -d && npm run prisma:generate && npm run prisma:push && npm run sls:offline
```

All infrastructure will automatically initialize on first run! 🎉
