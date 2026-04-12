# S3 Integration Guide

## Overview

This project now has full S3 integration for managing file uploads across:

- **User Profile Images** - Profile pictures stored in `user-profiles/` folder
- **Product Images** - Product images stored in `products/` folder
- **Category Images** - Category images stored in `categories/` folder

## Installation

First, install the required S3 dependencies:

```bash
npm install @aws-sdk/client-s3 @aws-sdk/s3-request-presigner multer
npm install --save-dev @types/multer
```

## Dependencies Added

- `@aws-sdk/client-s3` - AWS S3 client for file operations
- `@aws-sdk/s3-request-presigner` - Generate pre-signed URLs for S3 objects
- `multer` - Middleware for handling file uploads
- `@types/multer` - TypeScript types for multer

## Database Schema Updates

Run the Prisma migration to add image fields:

```bash
npm run prisma:migrate
```

This adds the following fields:

- `User.profileImage` - S3 URL of user profile image
- `Product.image` - S3 URL of product image
- `Category.image` - S3 URL of category image

## Environment Variables

Ensure these environment variables are set in `.env`:

```env
AWS_REGION=ap-south-1
AWS_ACCESS_KEY_ID=your_access_key
AWS_SECRET_ACCESS_KEY=your_secret_key
AWS_S3_BUCKET=ecommerce-uploads
AWS_ENDPOINT_URL=http://localhost:4566  # For LocalStack in development
```

## API Endpoints

### User Profile Image Upload

**Update User Profile with Image**

```
PUT /user/profile
Content-Type: multipart/form-data

Form Fields:
- username (optional)
- firstname (optional)
- lastname (optional)
- profileImage (file, optional) - JPEG, PNG, WebP, GIF up to 5MB
```

Response:

```json
{
    "success": true,
    "status": 200,
    "message": "Profile updated",
    "data": {
        "userId": 1,
        "username": "john_doe",
        "email": "john@example.com",
        "firstName": "John",
        "lastName": "Doe",
        "profileImage": "http://localhost:4566/ecommerce-uploads-dev/user-profiles/user-1/1234567890-profile.jpg"
    }
}
```

### Product Image Upload

**Create Product with Image**

```
POST /products
Content-Type: multipart/form-data

Form Fields:
- name (required)
- description (optional)
- price (required)
- stock_quantity (required)
- categoryId (optional)
- image (file, optional) - JPEG, PNG, WebP, GIF up to 5MB
```

**Update Product with Image**

```
PUT /products/{product_id}
Content-Type: multipart/form-data

Form Fields:
- name (optional)
- description (optional)
- price (optional)
- stock_quantity (optional)
- categoryId (optional)
- image (file, optional) - JPEG, PNG, WebP, GIF up to 5MB
```

Response:

```json
{
    "success": true,
    "status": 200,
    "message": "Product created",
    "data": {
        "productId": 1,
        "name": "Laptop",
        "description": "High-performance laptop",
        "price": "999.99",
        "stockQuantity": 50,
        "image": "http://localhost:4566/ecommerce-uploads-dev/products/1234567890-laptop.jpg"
    }
}
```

### Category Image Upload

**Create Category with Image**

```
POST /categories
Content-Type: multipart/form-data

Form Fields:
- categoryName (required)
- image (file, optional) - JPEG, PNG, WebP, GIF up to 5MB
```

**Update Category with Image**

```
PUT /categories/{category_id}
Content-Type: multipart/form-data

Form Fields:
- categoryName (required)
- image (file, optional) - JPEG, PNG, WebP, GIF up to 5MB
```

Response:

```json
{
    "success": true,
    "status": 200,
    "message": "Category created",
    "data": {
        "categoryId": 1,
        "name": "Electronics",
        "image": "http://localhost:4566/ecommerce-uploads-dev/categories/1234567890-electronics.jpg"
    }
}
```

## File Structure

New files created:

- `src/utils/s3.ts` - S3 utility functions
- `src/middleware/upload.ts` - Multer configuration for file uploads

Updated files:

- `src/features/user/services.ts` - Added S3 image upload support
- `src/features/user/routes.ts` - Added file upload middleware
- `src/features/products/services.ts` - Added S3 image upload support
- `src/features/products/routes.ts` - Added file upload middleware
- `src/features/categories/services.ts` - Added S3 image upload support
- `src/features/categories/routes.ts` - Added file upload middleware
- `prisma/schema.prisma` - Added image fields to User, Product, Category
- `src/types/index.ts` - Updated type definitions

## S3 Utility Functions

### uploadToS3(key, buffer, contentType)

Uploads a file buffer to S3

```typescript
const result = await uploadToS3(
    "products/123-image.jpg",
    imageBuffer,
    "image/jpeg",
);
if (result.success) {
    console.log("File URL:", result.url);
}
```

### deleteFromS3(key)

Deletes a file from S3

```typescript
const result = await deleteFromS3("products/123-image.jpg");
if (result.success) {
    console.log("File deleted");
}
```

### getSignedS3Url(key, expirationSeconds)

Generates a pre-signed URL for private S3 access

```typescript
const result = await getSignedS3Url("products/123-image.jpg", 3600);
if (result.success) {
    console.log("Signed URL:", result.url);
}
```

### generateS3Key(folder, fileName, userId)

Generates a unique S3 key with timestamp

```typescript
const key = generateS3Key("products", "image.jpg");
// Returns: "products/1234567890-image.jpg"

const userKey = generateS3Key("user-profiles", "profile.jpg", 1);
// Returns: "user-profiles/user-1/1234567890-profile.jpg"
```

## Image Validation

- **Supported formats:** JPEG, PNG, WebP, GIF
- **Max file size:** 5MB
- **Upload location:** Memory storage (processed during request)

## Error Handling

All S3 operations include error logging and return standardized responses:

```typescript
{
  success: false,
  status: 500,
  error: "Failed to upload profile image"
}
```

## Local Development with LocalStack

LocalStack automatically provides S3 emulation. To use:

1. Start Docker containers:

```bash
npm run docker:up
```

2. The S3 service will be available at `http://localhost:4566`

3. Set `AWS_ENDPOINT_URL=http://localhost:4566` in `.env`

## Production Deployment

For production AWS deployment:

1. Set correct AWS credentials in environment variables
2. Ensure S3 bucket exists in your AWS account
3. Update `AWS_ENDPOINT_URL` to point to real AWS S3 (remove or set to actual AWS endpoint)
4. Deploy with serverless: `npm run sls:deploy:prod`

## Best Practices

1. **Image Optimization** - Consider compressing images before upload in frontend
2. **Cleanup** - Old images are automatically deleted from S3 when replaced
3. **Security** - Use IAM policies to restrict S3 access
4. **CDN** - Consider CloudFront for faster image delivery
5. **Backup** - Enable S3 versioning for critical data

## Troubleshooting

### Files not uploading

- Check AWS credentials in `.env`
- Verify S3 bucket exists
- Ensure file size is under 5MB
- Verify file type is a supported image format

### S3 connection errors

- For local: Check LocalStack is running (`docker ps`)
- Check `AWS_ENDPOINT_URL` is correct
- Verify network connectivity

### Image URLs not working

- Check S3 bucket permissions are public or use signed URLs
- Verify bucket name in `AWS_S3_BUCKET` env variable
- Check file exists in S3
