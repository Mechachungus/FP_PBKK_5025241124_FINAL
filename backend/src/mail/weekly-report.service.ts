import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { LOW_STOCK_THRESHOLD } from '../products/products.service';
import { MailService } from './mail.service';

@Injectable()
export class WeeklyReportService {
  private readonly logger = new Logger(WeeklyReportService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailService: MailService,
  ) {}

  async buildSellerReport(sellerId: string) {
    const seller = await this.prisma.user.findUnique({
      where: { id: sellerId },
      select: { id: true, name: true, email: true, role: true },
    });

    if (!seller) {
      throw new NotFoundException('Seller not found');
    }

    const now = new Date();
    const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    const [orders, lowStockCount] = await Promise.all([
      this.prisma.order.findMany({
        where: {
          sellerId,
          status: { not: 'CANCELLED' },
          createdAt: { gte: weekAgo },
        },
        include: {
          items: {
            select: { productId: true, productName: true, quantity: true },
          },
        },
      }),
      this.prisma.product.count({
        where: {
          sellerId,
          deletedAt: null,
          OR: [{ stock: { lt: LOW_STOCK_THRESHOLD } }, { isAvailable: false }],
        },
      }),
    ]);

    const revenueIdr = orders.reduce((sum, o) => sum + o.totalIdr, 0);
    const byProduct = new Map<
      string,
      { productName: string; quantitySold: number }
    >();

    for (const order of orders) {
      for (const item of order.items) {
        const current = byProduct.get(item.productId) ?? {
          productName: item.productName,
          quantitySold: 0,
        };
        current.quantitySold += item.quantity;
        byProduct.set(item.productId, current);
      }
    }

    const topProducts = Array.from(byProduct.values())
      .sort((a, b) => b.quantitySold - a.quantitySold)
      .slice(0, 5);

    return {
      seller,
      report: {
        sellerName: seller.name,
        periodStart: weekAgo.toISOString().slice(0, 10),
        periodEnd: now.toISOString().slice(0, 10),
        orderCount: orders.length,
        revenueIdr,
        lowStockCount,
        topProducts,
      },
    };
  }

  async sendWeeklyReportForSeller(sellerId: string) {
    const { seller, report } = await this.buildSellerReport(sellerId);
    const sent = await this.mailService.sendWeeklySalesReport(
      seller.email,
      report,
    );

    return {
      sent,
      recipient: seller.email,
      report,
    };
  }

  @Cron(CronExpression.EVERY_WEEK)
  async handleScheduledWeeklyReports() {
    const sellers = await this.prisma.user.findMany({
      where: { role: 'SELLER' },
      select: { id: true, email: true },
    });

    this.logger.log(
      `Running scheduled weekly sales reports for ${sellers.length} seller(s)`,
    );

    for (const seller of sellers) {
      await this.sendWeeklyReportForSeller(seller.id);
    }
  }
}
