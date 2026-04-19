#!/bin/bash
# LocalStack init script – runs on container startup
# Creates SES verified email identity and S3 bucket

set -e

echo "🔧 Initializing LocalStack AWS resources..."

# Wait for LocalStack to be ready
sleep 3

# Verify SES email identity (LocalStack auto-verifies)
echo "📧 Verifying SES email identity..."
awslocal ses verify-email-identity \
    --email-address noreply@ecommerce.dev \
    --region ap-south-1 || echo "⚠️  SES email might already be verified"

echo "✅ SES identity verified: noreply@ecommerce.dev"

# Create S3 bucket for uploads
echo "🪣 Creating S3 bucket..."
awslocal s3 mb s3://ecommerce-uploads --region ap-south-1 || echo "⚠️  S3 bucket might already exist"

echo "✅ S3 bucket created: ecommerce-uploads"

# Set S3 bucket versioning
awslocal s3api put-bucket-versioning \
    --bucket ecommerce-uploads \
    --versioning-configuration Status=Enabled \
    --region ap-south-1 || true

echo "✅ S3 versioning enabled"

echo "🚀 LocalStack initialization complete!"
