import prisma from "../../db/prisma.js";
import { cacheGet, cacheSet, cacheInvalidatePattern } from "../../reddis/client.js";
import { cacheHitTotal, cacheMissTotal, dbQueryDuration } from "../../utils/metrics.js";
import { uploadToS3, deleteFromS3, generateS3Key } from "../../utils/s3.js";
import logger from "../../utils/logger.js";
import type { ServiceResult, CreateProductInput, UpdateProductInput } from "../../types/index.js";

export async function createProduct(
  input: CreateProductInput,
  imageBuffer?: Buffer,
  fileName?: string
): Promise<ServiceResult> {
  const { name, description, price, stock_quantity, categoryId } = input;
  if (!name || price == null || stock_quantity == null) {
    return { success: false, status: 400, error: "name, price, stock_quantity are required" };
  }

  let imageUrl: string | undefined;

  // Handle image upload to S3
  if (imageBuffer && fileName) {
    const s3Key = generateS3Key("products", fileName);
    const uploadResult = await uploadToS3(s3Key, imageBuffer, "image/jpeg");

    if (!uploadResult.success) {
      return { success: false, status: 500, error: "Failed to upload product image" };
    }
    imageUrl = uploadResult.url;
  }

  const end = dbQueryDuration.startTimer({ operation: "create", model: "Product" });
  const product = await prisma.product.create({
    data: {
      name,
      description: description || null,
      price,
      stockQuantity: stock_quantity,
      categoryId: categoryId || null,
      image: imageUrl || null,
    },
  });
  end();

  await cacheInvalidatePattern("products:*");
  logger.info("Product created", { productId: product.productId, hasImage: !!imageUrl });
  return { success: true, status: 200, message: "Product created", data: product };
}

export async function getAllProducts(): Promise<ServiceResult> {
  const cacheKey = "products:all";
  const cached = await cacheGet(cacheKey);
  if (cached) { cacheHitTotal.inc({ key_prefix: "products" }); return { success: true, status: 200, data: cached }; }
  cacheMissTotal.inc({ key_prefix: "products" });

  const end = dbQueryDuration.startTimer({ operation: "findMany", model: "Product" });
  const products = await prisma.product.findMany({ include: { category: true }, orderBy: { createdAt: "desc" } });
  end();

  await cacheSet(cacheKey, products, 300);
  return { success: true, status: 200, data: products };
}

export async function getProductById(id: number): Promise<ServiceResult> {
  const cacheKey = `products:${id}`;
  const cached = await cacheGet(cacheKey);
  if (cached) { cacheHitTotal.inc({ key_prefix: "products:single" }); return { success: true, status: 200, data: cached }; }
  cacheMissTotal.inc({ key_prefix: "products:single" });

  const product = await prisma.product.findUnique({ where: { productId: id }, include: { category: true, reviews: true } });
  if (!product) return { success: false, status: 404, error: "Product not found" };

  await cacheSet(cacheKey, product, 300);
  return { success: true, status: 200, data: product };
}

export async function searchProducts(query: string): Promise<ServiceResult> {
  const cacheKey = `products:search:${query.toLowerCase()}`;
  const cached = await cacheGet(cacheKey);
  if (cached) { cacheHitTotal.inc({ key_prefix: "products:search" }); return { success: true, status: 200, data: cached }; }
  cacheMissTotal.inc({ key_prefix: "products:search" });

  const products = await prisma.product.findMany({
    where: { OR: [{ name: { contains: query, mode: "insensitive" } }, { description: { contains: query, mode: "insensitive" } }] },
    include: { category: true },
  });

  await cacheSet(cacheKey, products, 120);
  return { success: true, status: 200, data: products };
}

export async function getProductsByPriceRange(min: number, max: number): Promise<ServiceResult> {
  const cacheKey = `products:range:${min}-${max}`;
  const cached = await cacheGet(cacheKey);
  if (cached) { cacheHitTotal.inc({ key_prefix: "products:range" }); return { success: true, status: 200, data: cached }; }
  cacheMissTotal.inc({ key_prefix: "products:range" });

  const products = await prisma.product.findMany({
    where: { price: { gte: min, lte: max } },
    include: { category: true },
    orderBy: { price: "asc" },
  });

  await cacheSet(cacheKey, products, 120);
  return { success: true, status: 200, data: products };
}

export async function getProductsByCategory(categoryId: number): Promise<ServiceResult> {
  const cacheKey = `products:category:${categoryId}`;
  const cached = await cacheGet(cacheKey);
  if (cached) { cacheHitTotal.inc({ key_prefix: "products:category" }); return { success: true, status: 200, data: cached }; }
  cacheMissTotal.inc({ key_prefix: "products:category" });

  const products = await prisma.product.findMany({ where: { categoryId }, include: { category: true } });
  await cacheSet(cacheKey, products, 300);
  return { success: true, status: 200, data: products };
}

export async function updateProduct(
  id: number,
  input: UpdateProductInput,
  imageBuffer?: Buffer,
  fileName?: string
): Promise<ServiceResult> {
  const { name, description, price, stock_quantity, categoryId } = input;

  let imageUrl: string | undefined;

  // Handle image upload to S3
  if (imageBuffer && fileName) {
    const s3Key = generateS3Key("products", fileName);
    const uploadResult = await uploadToS3(s3Key, imageBuffer, "image/jpeg");

    if (!uploadResult.success) {
      return { success: false, status: 500, error: "Failed to upload product image" };
    }
    imageUrl = uploadResult.url;

    // Delete old product image from S3 if exists
    const currentProduct = await prisma.product.findUnique({ where: { productId: id } });
    if (currentProduct?.image) {
      await deleteFromS3(currentProduct.image.split("/").slice(-3).join("/"));
    }
  }

  const updated = await prisma.product.update({
    where: { productId: id },
    data: {
      ...(name && { name }),
      ...(description !== undefined && { description }),
      ...(price != null && { price }),
      ...(stock_quantity != null && { stockQuantity: stock_quantity }),
      ...(categoryId != null && { categoryId }),
      ...(imageUrl && { image: imageUrl }),
    },
  });
  await cacheInvalidatePattern("products:*");
  logger.info("Product updated", { productId: id, hasNewImage: !!imageUrl });
  return { success: true, status: 200, message: "Product updated", data: updated };
}

export async function deleteProduct(id: number): Promise<ServiceResult> {
  // Get product details to delete image from S3
  const product = await prisma.product.findUnique({ where: { productId: id } });

  if (product?.image) {
    await deleteFromS3(product.image.split("/").slice(-3).join("/"));
  }

  await prisma.product.delete({ where: { productId: id } });
  await cacheInvalidatePattern("products:*");
  logger.info("Product deleted", { productId: id });
  return { success: true, status: 200, message: "Product deleted" };
}
