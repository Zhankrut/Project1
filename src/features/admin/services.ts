import prisma from "../../db/prisma.js";
import { cacheGet, cacheSet } from "../../reddis/client.js";
import logger from "../../utils/logger.js";
import type { ServiceResult } from "../../types/index.js";

export async function getAllUsers(): Promise<ServiceResult> {
  const cacheKey = "admin:users";
  const cached = await cacheGet(cacheKey);
  if (cached) return { success: true, status: 200, data: cached };

  const users = await prisma.user.findMany({
    select: { userId: true, username: true, email: true, firstName: true, lastName: true, isVerified: true, createdAt: true, _count: { select: { orders: true, reviews: true } } },
    orderBy: { createdAt: "desc" },
  });
  await cacheSet(cacheKey, users, 120);
  return { success: true, status: 200, data: users };
}

export async function getAllOrders(): Promise<ServiceResult> {
  const cacheKey = "admin:orders";
  const cached = await cacheGet(cacheKey);
  if (cached) return { success: true, status: 200, data: cached };

  const orders = await prisma.order.findMany({
    include: { user: { select: { username: true, email: true } }, items: { include: { product: { select: { name: true } } } }, payments: true },
    orderBy: { createdAt: "desc" },
  });
  await cacheSet(cacheKey, orders, 60);
  return { success: true, status: 200, data: orders };
}

export async function getAllPayments(): Promise<ServiceResult> {
  const cacheKey = "admin:payments";
  const cached = await cacheGet(cacheKey);
  if (cached) return { success: true, status: 200, data: cached };

  const payments = await prisma.payment.findMany({
    include: { order: { include: { user: { select: { username: true, email: true } } } } },
    orderBy: { createdAt: "desc" },
  });
  await cacheSet(cacheKey, payments, 60);
  return { success: true, status: 200, data: payments };
}

export async function getSalesReport(): Promise<ServiceResult> {
  const cacheKey = "admin:reports:sales";
  const cached = await cacheGet(cacheKey);
  if (cached) return { success: true, status: 200, data: cached };

  const [totalOrders, totalRevenue, ordersByStatus, topProducts] = await Promise.all([
    prisma.order.count(),
    prisma.order.aggregate({ _sum: { total: true } }),
    prisma.order.groupBy({ by: ["status"], _count: true }),
    prisma.orderItem.groupBy({ by: ["productId"], _sum: { quantity: true }, orderBy: { _sum: { quantity: "desc" } }, take: 10 }),
  ]);

  const productIds = topProducts.map((p) => p.productId);
  const products = await prisma.product.findMany({ where: { productId: { in: productIds } }, select: { productId: true, name: true, price: true } });
  const productMap = Object.fromEntries(products.map((p) => [p.productId, p]));

  const report = {
    totalOrders,
    totalRevenue: totalRevenue._sum.total || 0,
    ordersByStatus: ordersByStatus.map((o) => ({ status: o.status, count: o._count })),
    topSellingProducts: topProducts.map((tp) => ({ ...productMap[tp.productId], totalSold: tp._sum.quantity })),
  };
  await cacheSet(cacheKey, report, 120);
  return { success: true, status: 200, data: report };
}
