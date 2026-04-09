import prisma from "../../db/prisma.js";
import { cacheGet, cacheSet, cacheDel } from "../../reddis/client.js";
import logger from "../../utils/logger.js";
import type { ServiceResult } from "../../types/index.js";

export async function createCategory(name: string): Promise<ServiceResult> {
  if (!name) return { success: false, status: 400, error: "categoryName is required" };

  const category = await prisma.category.create({ data: { name } });
  await cacheDel("categories:all");

  logger.info("Category created", { categoryId: category.categoryId });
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

export async function updateCategory(id: number, name: string): Promise<ServiceResult> {
  const updated = await prisma.category.update({
    where: { categoryId: id },
    data: { name },
  });
  await cacheDel(`categories:${id}`);
  await cacheDel("categories:all");
  return { success: true, status: 200, message: "Category updated", data: updated };
}

export async function deleteCategory(id: number): Promise<ServiceResult> {
  await prisma.category.delete({ where: { categoryId: id } });
  await cacheDel(`categories:${id}`);
  await cacheDel("categories:all");
  return { success: true, status: 200, message: "Category deleted" };
}
