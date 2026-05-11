import { dbOne } from "../../db/pg.js";
import { cacheGet, cacheSet, cacheDel, cacheInvalidatePattern, acquireLock, releaseLock } from "../../reddis/client.js";
import logger from "../../utils/logger.js";
import type { ServiceResult } from "../../types/index.js";

type InventoryRow = {
  productId: number;
  name: string;
  stockQuantity: number;
  price: number;
};

export async function getInventory(productId: number): Promise<ServiceResult> {
  const cacheKey = `inventory:${productId}`;
  const cached = await cacheGet(cacheKey);
  if (cached) return { success: true, status: 200, data: cached };

  const product = await dbOne<InventoryRow>(
    `SELECT product_id AS "productId",
            name,
            stock_quantity AS "stockQuantity",
            price::float8 AS "price"
     FROM products
     WHERE product_id = $1`,
    [productId]
  );
  if (!product) return { success: false, status: 404, error: "Product not found" };

  const result = {
    productId: product.productId,
    name: product.name,
    stockQuantity: product.stockQuantity,
    price: product.price,
    inStock: product.stockQuantity > 0,
    lowStock: product.stockQuantity > 0 && product.stockQuantity <= 10,
  };
  await cacheSet(cacheKey, result, 60);
  return { success: true, status: 200, data: result };
}

export async function updateInventory(productId: number, stockQuantity: number): Promise<ServiceResult> {
  if (stockQuantity == null || stockQuantity < 0) {
    return { success: false, status: 400, error: "Valid stock_quantity is required" };
  }

  const lockToken = await acquireLock(`inventory:${productId}`, 5000);
  if (!lockToken) return { success: false, status: 429, error: "Stock update in progress" };

  try {
    const product = await dbOne<InventoryRow>(
      `UPDATE products
       SET stock_quantity = $2
       WHERE product_id = $1
       RETURNING product_id AS "productId",
                 name,
                 stock_quantity AS "stockQuantity",
                 price::float8 AS "price"`,
      [productId, stockQuantity]
    );
    if (!product) return { success: false, status: 404, error: "Product not found" };

    await cacheDel(`inventory:${productId}`);
    await cacheInvalidatePattern("products:*");
    logger.info("Inventory updated", { productId, newStock: stockQuantity });
    return {
      success: true,
      status: 200,
      message: "Stock updated",
      data: { productId: product.productId, name: product.name, stockQuantity: product.stockQuantity },
    };
  } finally {
    await releaseLock(`inventory:${productId}`, lockToken);
  }
}
