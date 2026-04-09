import prisma from "../../db/prisma.js";
import { cacheGet, cacheSet, cacheDel } from "../../reddis/client.js";
import logger from "../../utils/logger.js";
import type { ServiceResult, AddToCartInput } from "../../types/index.js";

export async function addToCart(userId: number, input: AddToCartInput): Promise<ServiceResult> {
  const { product_id, quantity } = input;
  const product = await prisma.product.findUnique({ where: { productId: product_id } });
  if (!product) return { success: false, status: 404, error: "Product not found" };
  if (product.stockQuantity < quantity) {
    return { success: false, status: 400, error: `Only ${product.stockQuantity} items in stock` };
  }

  const existing = await prisma.cartItem.findFirst({ where: { userId, productId: product_id } });
  let cartItem;
  if (existing) {
    cartItem = await prisma.cartItem.update({ where: { cartItemId: existing.cartItemId }, data: { quantity: existing.quantity + quantity } });
  } else {
    cartItem = await prisma.cartItem.create({ data: { userId, productId: product_id, quantity } });
  }

  await cacheDel(`cart:${userId}`);
  logger.info("Item added to cart", { userId, productId: product_id });
  return { success: true, status: 200, message: "Item added to cart", data: cartItem };
}

export async function getCart(userId: number): Promise<ServiceResult> {
  const cacheKey = `cart:${userId}`;
  const cached = await cacheGet(cacheKey);
  if (cached) return { success: true, status: 200, data: cached };

  const items = await prisma.cartItem.findMany({ where: { userId }, include: { product: { include: { category: true } } } });
  const total = items.reduce((sum, i) => sum + Number(i.product.price) * i.quantity, 0);
  const result = { items, total: total.toFixed(2), count: items.length };
  await cacheSet(cacheKey, result, 120);
  return { success: true, status: 200, data: result };
}

export async function updateCartItem(userId: number, cartItemId: number, quantity: number): Promise<ServiceResult> {
  const item = await prisma.cartItem.findUnique({ where: { cartItemId } });
  if (!item) return { success: false, status: 404, error: "Cart item not found" };
  if (item.userId !== userId) return { success: false, status: 403, error: "Not your cart item" };
  const updated = await prisma.cartItem.update({ where: { cartItemId }, data: { quantity } });
  await cacheDel(`cart:${userId}`);
  return { success: true, status: 200, message: "Cart item updated", data: updated };
}

export async function removeCartItem(userId: number, cartItemId: number): Promise<ServiceResult> {
  const item = await prisma.cartItem.findUnique({ where: { cartItemId } });
  if (!item) return { success: false, status: 404, error: "Cart item not found" };
  if (item.userId !== userId) return { success: false, status: 403, error: "Not your cart item" };
  await prisma.cartItem.delete({ where: { cartItemId } });
  await cacheDel(`cart:${userId}`);
  return { success: true, status: 200, message: "Item removed from cart" };
}

export async function clearCart(userId: number): Promise<ServiceResult> {
  await prisma.cartItem.deleteMany({ where: { userId } });
  await cacheDel(`cart:${userId}`);
  return { success: true, status: 200, message: "Cart cleared" };
}
