import { PrismaClient } from "../generated/prisma/client";

const globalForPrisma = globalThis as unknown as { __prisma?: PrismaClient };

let prisma: PrismaClient;

if (process.env.NODE_ENV === "production") {
  prisma = new PrismaClient({} as any);
} else {
  if (!globalForPrisma.__prisma) {
    globalForPrisma.__prisma = new PrismaClient({
      log: ["query", "warn", "error"],
    } as any);
  }
  prisma = globalForPrisma.__prisma;
}

export default prisma;
