import prisma from "../../db/prisma.js";
import { cacheGet, cacheSet, cacheDel } from "../../reddis/client.js";
import logger from "../../utils/logger.js";
import type { ServiceResult, CreateReviewInput, UpdateReviewInput } from "../../types/index.js";

export async function createReview(userId: number, input: CreateReviewInput): Promise<ServiceResult> {
  const { product_id, rating, comment } = input;
  if (rating < 1 || rating > 5) return { success: false, status: 400, error: "Rating must be 1–5" };

  const product = await prisma.product.findUnique({ where: { productId: product_id } });
  if (!product) return { success: false, status: 404, error: "Product not found" };

  const existing = await prisma.review.findFirst({ where: { userId, productId: product_id } });
  if (existing) return { success: false, status: 400, error: "You have already reviewed this product" };

  const review = await prisma.review.create({ data: { userId, productId: product_id, rating, comment: comment || null } });
  await cacheDel(`products:${product_id}`);
  await cacheDel(`reviews:product:${product_id}`);
  logger.info("Review created", { reviewId: review.reviewId, productId: product_id });
  return { success: true, status: 200, message: "Review created", data: review };
}

export async function getProductReviews(productId: number): Promise<ServiceResult> {
  const cacheKey = `reviews:product:${productId}`;
  const cached = await cacheGet(cacheKey);
  if (cached) return { success: true, status: 200, data: cached };

  const reviews = await prisma.review.findMany({
    where: { productId },
    include: { user: { select: { username: true, firstName: true, lastName: true } } },
    orderBy: { createdAt: "desc" },
  });
  const avgRating = reviews.length > 0 ? (reviews.reduce((s, r) => s + r.rating, 0) / reviews.length).toFixed(1) : null;
  const result = { reviews, averageRating: avgRating, totalReviews: reviews.length };
  await cacheSet(cacheKey, result, 300);
  return { success: true, status: 200, data: result };
}

export async function updateReview(userId: number, reviewId: number, input: UpdateReviewInput): Promise<ServiceResult> {
  const review = await prisma.review.findUnique({ where: { reviewId } });
  if (!review) return { success: false, status: 404, error: "Review not found" };
  if (review.userId !== userId) return { success: false, status: 403, error: "Not your review" };

  const updated = await prisma.review.update({
    where: { reviewId },
    data: { ...(input.rating != null && { rating: input.rating }), ...(input.comment !== undefined && { comment: input.comment }) },
  });
  await cacheDel(`products:${review.productId}`);
  await cacheDel(`reviews:product:${review.productId}`);
  return { success: true, status: 200, message: "Review updated", data: updated };
}

export async function deleteReview(userId: number, reviewId: number): Promise<ServiceResult> {
  const review = await prisma.review.findUnique({ where: { reviewId } });
  if (!review) return { success: false, status: 404, error: "Review not found" };
  if (review.userId !== userId) return { success: false, status: 403, error: "Not your review" };

  await prisma.review.delete({ where: { reviewId } });
  await cacheDel(`products:${review.productId}`);
  await cacheDel(`reviews:product:${review.productId}`);
  return { success: true, status: 200, message: "Review deleted" };
}
