#!/bin/bash

# Install S3 and File Upload Dependencies
# Run this script to install all required packages for S3 integration

echo "Installing S3 and file upload dependencies..."

npm install @aws-sdk/client-s3 @aws-sdk/s3-request-presigner multer

echo ""
echo "Installing TypeScript type definitions..."

npm install --save-dev @types/multer

echo ""
echo "✅ All dependencies installed successfully!"
echo ""
echo "Next steps:"
echo "1. Start the database: npm run docker:up"
echo "2. Run Prisma migration: npm run prisma:migrate"
echo "3. Start the server: npm run dev"
echo ""
echo "For more details, see S3_INTEGRATION.md"
