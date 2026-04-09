#!/bin/bash
# LocalStack init script – runs on container startup
# Creates SES verified email identity and S3 bucket

echo "🔧 Initializing LocalStack AWS resources..."

# Verify SES email identity (LocalStack auto-verifies)
awslocal ses verify-email-identity --email-address noreply@ecommerce.dev --region ap-south-1
echo "✅ SES identity verified: noreply@ecommerce.dev"

# Create S3 bucket for uploads
awslocal s3 mb s3://ecommerce-uploads --region ap-south-1
echo "✅ S3 bucket created: ecommerce-uploads"

echo "🚀 LocalStack initialization complete!"
