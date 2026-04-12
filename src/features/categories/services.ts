import prisma from "../../db/prisma.js";
import { cacheGet, cacheSet, cacheDel } from "../../reddis/client.js";
import { uploadToS3, deleteFromS3, generateS3Key } from "../../utils/s3.js";
import logger from "../../utils/logger.js";
import type { ServiceResult } from "../../types/index.js";

export async function createCategory(
  name: string,
  imageBuffer?: Buffer,
  fileName?: string
): Promise<ServiceResult> {
  if (!name) return { success: false, status: 400, error: "categoryName is required" };

  let imageUrl: string | undefined;

  // Handle image upload to S3
  if (imageBuffer && fileName) {
    const s3Key = generateS3Key("categories", fileName);
    const uploadResult = await uploadToS3(s3Key, imageBuffer, "image/jpeg");

    if (!uploadResult.success) {
      return { success: false, status: 500, error: "Failed to upload category image" };
    }
    imageUrl = uploadResult.url;
  }

  const category = await prisma.category.create({
    data: {
      name,
      image: imageUrl || null,
    },
  });
  await cacheDel("categories:all");

  logger.info("Category created", { categoryId: category.categoryId, hasImage: !!imageUrl });
  return { success: true, status: 200, message: "Category created", data: category };
}

export async function getAllCategories(): Promise<ServiceResult> {
  const cached = await cacheGet("categories:all");
  if (cached) return { success: true, status: 200, data: cached };

  const categories = await prisma.category.findMany({ orderBy: { name: "asc" } });
  await cacheSet("categories:all", categories, 600);
  return { success: true, status: 200, data: categories };
}

export async function getCategoryById(id: number): Promise<ServiceResult> {
  const cacheKey = `categories:${id}`;
  const cached = await cacheGet(cacheKey);
  if (cached) return { success: true, status: 200, data: cached };

  const category = await prisma.category.findUnique({ where: { categoryId: id } });
  if (!category) return { success: false, status: 404, error: "Category not found" };

  await cacheSet(cacheKey, category, 600);
  return { success: true, status: 200, data: category };
}

export async function updateCategory(
  id: number,
  name: string,
  imageBuffer?: Buffer,
  fileName?: string
): Promise<ServiceResult> {
  let imageUrl: string | undefined;

  // Handle image upload to S3
  if (imageBuffer && fileName) {
    const s3Key = generateS3Key("categories", fileName);
    const uploadResult = await uploadToS3(s3Key, imageBuffer, "image/jpeg");

    if (!uploadResult.success) {
      return { success: false, status: 500, error: "Failed to upload category image" };
    }
    imageUrl = uploadResult.url;

    // Delete old category image from S3 if exists
    const currentCategory = await prisma.category.findUnique({ where: { categoryId: id } });
    if (currentCategory?.image) {
      await deleteFromS3(currentCategory.image.split("/").slice(-3).join("/"));
    }
  }

  const updated = await prisma.category.update({
    where: { categoryId: id },
    data: {
      name,
      ...(imageUrl && { image: imageUrl }),
    },
  });
  await cacheDel(`categories:${id}`);
  await cacheDel("categories:all");
  logger.info("Category updated", { categoryId: id, hasNewImage: !!imageUrl });
  return { success: true, status: 200, message: "Category updated", data: updated };
}

export async function deleteCategory(id: number): Promise<ServiceResult> {
  // Get category details to delete image from S3
  const category = await prisma.category.findUnique({ where: { categoryId: id } });

  if (category?.image) {
    await deleteFromS3(category.image.split("/").slice(-3).join("/"));
  }

  await prisma.category.delete({ where: { categoryId: id } });
  await cacheDel(`categories:${id}`);
  await cacheDel("categories:all");
  logger.info("Category deleted", { categoryId: id });
  return { success: true, status: 200, message: "Category deleted" };
}
