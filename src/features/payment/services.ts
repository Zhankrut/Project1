import prisma from "../../db/prisma.js";
import { cacheGet, cacheSet, cacheDel } from "../../reddis/client.js";
import logger from "../../utils/logger.js";
import type { ServiceResult, InitiatePaymentInput } from "../../types/index.js";

export async function initiatePayment(userId: number, input: InitiatePaymentInput): Promise<ServiceResult> {
  const { order_id, payment_method } = input;
  const order = await prisma.order.findUnique({ where: { orderId: order_id } });
  if (!order) return { success: false, status: 404, error: "Order not found" };
  if (order.userId !== userId) return { success: false, status: 403, error: "Access denied" };
  if (order.status === "cancelled") return { success: false, status: 400, error: "Order is cancelled" };

  const existing = await prisma.payment.findFirst({ where: { orderId: order_id, status: "completed" } });
  if (existing) return { success: false, status: 400, error: "Order already paid" };

  const payment = await prisma.payment.create({
    data: { orderId: order_id, paymentMethod: payment_method, amount: order.total, status: "pending" },
  });
  await cacheDel(`orders:${order_id}`);
  await cacheDel(`orders:user:${userId}`);
  logger.info("Payment initiated", { paymentId: payment.paymentId, orderId: order_id });
  return { success: true, status: 200, message: "Payment initiated", data: payment };
}

export async function confirmPayment(userId: number, paymentId: number): Promise<ServiceResult> {
  const payment = await prisma.payment.findUnique({ where: { paymentId }, include: { order: true } });
  if (!payment) return { success: false, status: 404, error: "Payment not found" };
  if (payment.order.userId !== userId) return { success: false, status: 403, error: "Access denied" };
  if (payment.status === "completed") return { success: false, status: 400, error: "Already completed" };

  await prisma.$transaction([
    prisma.payment.update({ where: { paymentId }, data: { status: "completed" } }),
    prisma.order.update({ where: { orderId: payment.orderId }, data: { status: "confirmed" } }),
  ]);
  await cacheDel(`orders:${payment.orderId}`);
  await cacheDel(`orders:user:${userId}`);
  logger.info("Payment confirmed", { paymentId, orderId: payment.orderId });
  return { success: true, status: 200, message: "Payment confirmed" };
}

export async function getPaymentById(userId: number, paymentId: number): Promise<ServiceResult> {
  const cacheKey = `payments:${paymentId}`;
  const cached = await cacheGet<{ order: { userId: number } }>(cacheKey);
  if (cached) {
    if (cached.order.userId !== userId) return { success: false, status: 403, error: "Access denied" };
    return { success: true, status: 200, data: cached };
  }
  const payment = await prisma.payment.findUnique({ where: { paymentId }, include: { order: true } });
  if (!payment) return { success: false, status: 404, error: "Payment not found" };
  if (payment.order.userId !== userId) return { success: false, status: 403, error: "Access denied" };
  await cacheSet(cacheKey, payment, 300);
  return { success: true, status: 200, data: payment };
}

export async function getPaymentByOrder(userId: number, orderId: number): Promise<ServiceResult> {
  const order = await prisma.order.findUnique({ where: { orderId } });
  if (!order) return { success: false, status: 404, error: "Order not found" };
  if (order.userId !== userId) return { success: false, status: 403, error: "Access denied" };
  const payments = await prisma.payment.findMany({ where: { orderId } });
  return { success: true, status: 200, data: payments };
}
