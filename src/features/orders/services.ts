import prisma from "../../db/prisma.js";
import { cacheGet, cacheSet, cacheDel, cacheInvalidatePattern, acquireLock, releaseLock } from "../../reddis/client.js";
import logger from "../../utils/logger.js";
import type { ServiceResult } from "../../types/index.js";

export async function createOrder(userId: number): Promise<ServiceResult> {
  const lockToken = await acquireLock(`order:create:${userId}`, 10000);
  if (!lockToken) return { success: false, status: 429, error: "Order already being processed. Please wait." };

  try {
    const cartItems = await prisma.cartItem.findMany({ where: { userId }, include: { product: true } });
    if (cartItems.length === 0) { await releaseLock(`order:create:${userId}`, lockToken); return { success: false, status: 400, error: "Cart is empty" }; }

    for (const ci of cartItems) {
      if (ci.product.stockQuantity < ci.quantity) {
        await releaseLock(`order:create:${userId}`, lockToken);
        return { success: false, status: 400, error: `Insufficient stock for "${ci.product.name}". Available: ${ci.product.stockQuantity}` };
      }
    }

    const total = cartItems.reduce((sum, ci) => sum + Number(ci.product.price) * ci.quantity, 0);

    const order = await prisma.$transaction(async (tx) => {
      const newOrder = await tx.order.create({ data: { userId, total, status: "pending" } });
      for (const ci of cartItems) {
        await tx.orderItem.create({ data: { orderId: newOrder.orderId, productId: ci.productId, quantity: ci.quantity, price: ci.product.price } });
        await tx.product.update({ where: { productId: ci.productId }, data: { stockQuantity: { decrement: ci.quantity } } });
      }
      await tx.cartItem.deleteMany({ where: { userId } });
      return newOrder;
    });

    await cacheDel(`cart:${userId}`);
    await cacheInvalidatePattern("products:*");
    await cacheDel(`orders:user:${userId}`);

    logger.info("Order created", { orderId: order.orderId, userId, total });
    return { success: true, status: 200, message: "Order created", data: { ...order, itemCount: cartItems.length } };
  } catch (err) {
    logger.error("Create order error", { error: (err as Error).message });
    return { success: false, status: 500, error: "Internal server error" };
  } finally {
    await releaseLock(`order:create:${userId}`, lockToken);
  }
}

export async function getUserOrders(userId: number): Promise<ServiceResult> {
  const cacheKey = `orders:user:${userId}`;
  const cached = await cacheGet(cacheKey);
  if (cached) return { success: true, status: 200, data: cached };

  const orders = await prisma.order.findMany({
    where: { userId },
    include: { items: { include: { product: true } }, payments: true },
    orderBy: { createdAt: "desc" },
  });
  await cacheSet(cacheKey, orders, 180);
  return { success: true, status: 200, data: orders };
}

export async function getOrderById(userId: number, orderId: number): Promise<ServiceResult> {
  const cacheKey = `orders:${orderId}`;
  const cached = await cacheGet<{ userId: number }>(cacheKey);
  if (cached) {
    if (cached.userId !== userId) return { success: false, status: 403, error: "Access denied" };
    return { success: true, status: 200, data: cached };
  }

  const order = await prisma.order.findUnique({
    where: { orderId },
    include: { items: { include: { product: true } }, payments: true },
  });
  if (!order) return { success: false, status: 404, error: "Order not found" };
  if (order.userId !== userId) return { success: false, status: 403, error: "Access denied" };

  await cacheSet(cacheKey, order, 300);
  return { success: true, status: 200, data: order };
}

export async function cancelOrder(userId: number, orderId: number): Promise<ServiceResult> {
  const order = await prisma.order.findUnique({ where: { orderId }, include: { items: true } });
  if (!order) return { success: false, status: 404, error: "Order not found" };
  if (order.userId !== userId) return { success: false, status: 403, error: "Access denied" };
  if (order.status === "cancelled") return { success: false, status: 400, error: "Already cancelled" };
  if (order.status === "delivered") return { success: false, status: 403, error: "Cannot cancel delivered order" };

  await prisma.$transaction(async (tx) => {
    for (const item of order.items) {
      await tx.product.update({ where: { productId: item.productId }, data: { stockQuantity: { increment: item.quantity } } });
    }
    await tx.order.update({ where: { orderId }, data: { status: "cancelled" } });
  });

  await cacheDel(`orders:${orderId}`);
  await cacheDel(`orders:user:${userId}`);
  await cacheInvalidatePattern("products:*");

  logger.info("Order cancelled", { orderId });
  return { success: true, status: 200, message: "Order cancelled, stock restored" };
}
