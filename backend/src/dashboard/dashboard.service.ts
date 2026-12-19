import { Injectable } from '@nestjs/common';
import { ORDER_STATUSES } from '../orders/orders.constants';
import { PrismaService } from '../prisma/prisma.service';
import { LOW_STOCK_THRESHOLD } from '../products/products.service';

export type TrendPeriod = 'daily' | 'weekly' | 'monthly';

function getTrendBucket(date: Date, period: TrendPeriod): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');

  if (period === 'monthly') {
    return `${y}-${m}`;
  }

  if (period === 'weekly') {
    // Start of ISO-like week (Monday) in UTC
    const copy = new Date(Date.UTC(y, date.getUTCMonth(), date.getUTCDate()));
    const day = copy.getUTCDay() || 7;
    copy.setUTCDate(copy.getUTCDate() - (day - 1));
    const wy = copy.getUTCFullYear();
    const wm = String(copy.getUTCMonth() + 1).padStart(2, '0');
    const wd = String(copy.getUTCDate()).padStart(2, '0');
    return `${wy}-${wm}-${wd}`;
  }

  return `${y}-${m}-${d}`;
}

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getSummary(sellerId: string) {
    const now = new Date();
    const startOfToday = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
    );
    const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const orders = await this.prisma.order.findMany({
      where: {
        sellerId,
        status: { not: 'CANCELLED' },
        createdAt: { gte: monthAgo },
      },
      select: { totalIdr: true, createdAt: true },
    });

    const calc = (since: Date) => {
      const matching = orders.filter((o) => o.createdAt >= since);
      return {
        revenueIdr: matching.reduce((sum, o) => sum + o.totalIdr, 0),
        orderCount: matching.length,
      };
    };

    return {
      daily: calc(startOfToday),
      weekly: calc(weekAgo),
      monthly: calc(monthAgo),
    };
  }

  async getTrends(sellerId: string, period: TrendPeriod = 'daily') {
    const orders = await this.prisma.order.findMany({
      where: {
        sellerId,
        status: { not: 'CANCELLED' },
      },
      select: { totalIdr: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
    });

    const buckets = new Map<string, { revenueIdr: number; orderCount: number }>();
    for (const order of orders) {
      const label = getTrendBucket(order.createdAt, period);
      const current = buckets.get(label) ?? { revenueIdr: 0, orderCount: 0 };
      current.revenueIdr += order.totalIdr;
      current.orderCount += 1;
      buckets.set(label, current);
    }

    return Array.from(buckets.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([label, stats]) => ({
        label,
        revenueIdr: stats.revenueIdr,
        orderCount: stats.orderCount,
      }));
  }

  async getTopProducts(sellerId: string, limit = 5) {
    const items = await this.prisma.orderItem.findMany({
      where: {
        order: {
          sellerId,
          status: { not: 'CANCELLED' },
        },
      },
      select: {
        productId: true,
        productName: true,
        priceAtPurchase: true,
        quantity: true,
      },
    });

    const grouped = new Map<
      string,
      {
        productId: string;
        productName: string;
        quantitySold: number;
        revenueIdr: number;
      }
    >();

    for (const item of items) {
      const current = grouped.get(item.productId) ?? {
        productId: item.productId,
        productName: item.productName,
        quantitySold: 0,
        revenueIdr: 0,
      };
      current.quantitySold += item.quantity;
      current.revenueIdr += item.priceAtPurchase * item.quantity;
      grouped.set(item.productId, current);
    }

    return Array.from(grouped.values())
      .sort((a, b) => b.quantitySold - a.quantitySold)
      .slice(0, limit);
  }

  getLowStock(sellerId: string) {
    return this.prisma.product.findMany({
      where: {
        sellerId,
        deletedAt: null,
        OR: [{ stock: { lt: LOW_STOCK_THRESHOLD } }, { isAvailable: false }],
      },
      select: {
        id: true,
        sku: true,
        name: true,
        stock: true,
        isAvailable: true,
        priceIdr: true,
      },
      orderBy: { stock: 'asc' },
    });
  }

  async getStatusBreakdown(sellerId: string) {
    const groups = await this.prisma.order.groupBy({
      by: ['status'],
      where: { sellerId },
      _count: { status: true },
    });

    const counts: Record<string, number> = {};
    for (const status of ORDER_STATUSES) {
      counts[status] = 0;
    }

    for (const row of groups) {
      counts[row.status] = row._count.status;
    }

    return counts;
  }
}
