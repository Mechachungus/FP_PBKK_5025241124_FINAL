import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import * as request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { MailService } from '../src/mail/mail.service';
import { WeeklyReportService } from '../src/mail/weekly-report.service';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Seller Dashboard API (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let seller1Token: string;
  let seller2Token: string;
  let customerToken: string;
  let prodAId: string;
  let prodBId: string;

  async function registerUser(
    email: string,
    name: string,
    role: 'SELLER' | 'CUSTOMER',
  ) {
    const res = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email, name, password: 'Password123', role })
      .expect(201);
    return {
      token: res.body.access_token as string,
      id: res.body.user.id as string,
    };
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    prisma = app.get(PrismaService);
    await app.init();
  });

  beforeEach(async () => {
    await prisma.orderItem.deleteMany();
    await prisma.order.deleteMany();
    await prisma.cartItem.deleteMany();
    await prisma.productImage.deleteMany();
    await prisma.product.deleteMany();
    await prisma.category.deleteMany();
    await prisma.user.deleteMany();

    const s1 = await registerUser('seller1@example.com', 'Seller One', 'SELLER');
    const s2 = await registerUser('seller2@example.com', 'Seller Two', 'SELLER');
    const c1 = await registerUser('buyer@example.com', 'Buyer One', 'CUSTOMER');

    seller1Token = s1.token;
    seller2Token = s2.token;
    customerToken = c1.token;

    const catRes = await request(app.getHttpServer())
      .post('/categories')
      .set('Authorization', `Bearer ${seller1Token}`)
      .send({ name: 'Tech' })
      .expect(201);
    const categoryId = catRes.body.id as string;

    const pA = await request(app.getHttpServer())
      .post('/products')
      .set('Authorization', `Bearer ${seller1Token}`)
      .field('name', 'Product A')
      .field('description', 'Low stock best seller')
      .field('priceIdr', '100000')
      .field('stock', '4')
      .field('categoryId', categoryId)
      .expect(201);
    prodAId = pA.body.id as string;

    const pB = await request(app.getHttpServer())
      .post('/products')
      .set('Authorization', `Bearer ${seller1Token}`)
      .field('name', 'Product B')
      .field('description', 'Well stocked second product')
      .field('priceIdr', '200000')
      .field('stock', '25')
      .field('categoryId', categoryId)
      .expect(201);
    prodBId = pB.body.id as string;

    const now = Date.now();
    const daysAgo = (d: number) => new Date(now - d * 24 * 60 * 60 * 1000);

    // Order 1: today, DELIVERED, 2x A = 200,000
    await prisma.order.create({
      data: {
        orderNumber: 'ORD-D-1',
        customerId: c1.id,
        sellerId: s1.id,
        status: 'DELIVERED',
        totalIdr: 200000,
        shippingAddress: 'Jl. Test 1',
        createdAt: new Date(now),
        items: {
          create: {
            productId: prodAId,
            productName: 'Product A',
            priceAtPurchase: 100000,
            quantity: 2,
          },
        },
      },
    });

    // Order 2: 3 days ago, SHIPPED, 1x B = 200,000
    await prisma.order.create({
      data: {
        orderNumber: 'ORD-D-2',
        customerId: c1.id,
        sellerId: s1.id,
        status: 'SHIPPED',
        totalIdr: 200000,
        shippingAddress: 'Jl. Test 1',
        createdAt: daysAgo(3),
        items: {
          create: {
            productId: prodBId,
            productName: 'Product B',
            priceAtPurchase: 200000,
            quantity: 1,
          },
        },
      },
    });

    // Order 3: 20 days ago, PENDING, 3x A = 300,000
    await prisma.order.create({
      data: {
        orderNumber: 'ORD-D-3',
        customerId: c1.id,
        sellerId: s1.id,
        status: 'PENDING',
        totalIdr: 300000,
        shippingAddress: 'Jl. Test 1',
        createdAt: daysAgo(20),
        items: {
          create: {
            productId: prodAId,
            productName: 'Product A',
            priceAtPurchase: 100000,
            quantity: 3,
          },
        },
      },
    });

    // Order 4: today, CANCELLED (excluded from revenue & top products)
    await prisma.order.create({
      data: {
        orderNumber: 'ORD-D-4',
        customerId: c1.id,
        sellerId: s1.id,
        status: 'CANCELLED',
        totalIdr: 999000,
        shippingAddress: 'Jl. Test 1',
        createdAt: new Date(now),
        items: {
          create: {
            productId: prodBId,
            productName: 'Product B',
            priceAtPurchase: 200000,
            quantity: 5,
          },
        },
      },
    });
  });

  afterAll(async () => {
    await prisma.orderItem.deleteMany();
    await prisma.order.deleteMany();
    await prisma.cartItem.deleteMany();
    await prisma.product.deleteMany();
    await prisma.category.deleteMany();
    await prisma.user.deleteMany();
    await app.close();
  });

  it('requires authentication (401) and SELLER role (403)', async () => {
    await request(app.getHttpServer()).get('/dashboard/summary').expect(401);
    await request(app.getHttpServer())
      .get('/dashboard/summary')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(403);
  });

  it('returns exact hand-countable summary, trends, top products, low stock, and status breakdown', async () => {
    // Summary (excludes CANCELLED)
    const summary = await request(app.getHttpServer())
      .get('/dashboard/summary')
      .set('Authorization', `Bearer ${seller1Token}`)
      .expect(200);
    expect(summary.body).toEqual({
      daily: { revenueIdr: 200000, orderCount: 1 },
      weekly: { revenueIdr: 400000, orderCount: 2 },
      monthly: { revenueIdr: 700000, orderCount: 3 },
    });

    // Trends across daily, weekly, monthly
    const daily = await request(app.getHttpServer())
      .get('/dashboard/trends?period=daily')
      .set('Authorization', `Bearer ${seller1Token}`)
      .expect(200);
    expect(daily.body.length).toBeGreaterThanOrEqual(1);
    expect(
      daily.body.reduce((s: number, r: { revenueIdr: number }) => s + r.revenueIdr, 0),
    ).toBe(700000);

    await request(app.getHttpServer())
      .get('/dashboard/trends?period=weekly')
      .set('Authorization', `Bearer ${seller1Token}`)
      .expect(200);

    await request(app.getHttpServer())
      .get('/dashboard/trends?period=monthly')
      .set('Authorization', `Bearer ${seller1Token}`)
      .expect(200);

    await request(app.getHttpServer())
      .get('/dashboard/trends?period=yearly')
      .set('Authorization', `Bearer ${seller1Token}`)
      .expect(400);

    // Top products: Product A (5 units, 500k), Product B (1 unit, 200k)
    const top = await request(app.getHttpServer())
      .get('/dashboard/top-products')
      .set('Authorization', `Bearer ${seller1Token}`)
      .expect(200);
    expect(top.body).toEqual([
      {
        productId: prodAId,
        productName: 'Product A',
        quantitySold: 5,
        revenueIdr: 500000,
      },
      {
        productId: prodBId,
        productName: 'Product B',
        quantitySold: 1,
        revenueIdr: 200000,
      },
    ]);

    // Low stock (< 10): only Product A (stock 4)
    const lowStock = await request(app.getHttpServer())
      .get('/dashboard/low-stock')
      .set('Authorization', `Bearer ${seller1Token}`)
      .expect(200);
    expect(lowStock.body).toHaveLength(1);
    expect(lowStock.body[0].id).toBe(prodAId);

    // Status breakdown
    const statuses = await request(app.getHttpServer())
      .get('/dashboard/status-breakdown')
      .set('Authorization', `Bearer ${seller1Token}`)
      .expect(200);
    expect(statuses.body).toEqual({
      PENDING: 1,
      PROCESSING: 0,
      SHIPPED: 1,
      DELIVERED: 1,
      CANCELLED: 1,
    });

    // Seller 2 sees only zeroed stats
    const s2Summary = await request(app.getHttpServer())
      .get('/dashboard/summary')
      .set('Authorization', `Bearer ${seller2Token}`)
      .expect(200);
    expect(s2Summary.body).toEqual({
      daily: { revenueIdr: 0, orderCount: 0 },
      weekly: { revenueIdr: 0, orderCount: 0 },
      monthly: { revenueIdr: 0, orderCount: 0 },
    });
  });

  it('triggers weekly sales report for the authenticated seller and supports scheduled run', async () => {
    const mailService = app.get(MailService);
    const weeklyReportService = app.get(WeeklyReportService);
    const reportSpy = jest
      .spyOn(mailService, 'sendWeeklySalesReport')
      .mockResolvedValue(true);

    // Customer cannot trigger seller report -> 403
    await request(app.getHttpServer())
      .post('/dashboard/reports/weekly')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(403);

    // Unauthenticated -> 401
    await request(app.getHttpServer())
      .post('/dashboard/reports/weekly')
      .expect(401);

    // Manual trigger for seller 1
    const res = await request(app.getHttpServer())
      .post('/dashboard/reports/weekly')
      .set('Authorization', `Bearer ${seller1Token}`)
      .expect(200);

    expect(res.body.sent).toBe(true);
    expect(res.body.recipient).toBe('seller1@example.com');
    expect(res.body.report.orderCount).toBe(2);
    expect(res.body.report.revenueIdr).toBe(400000);
    expect(res.body.report.lowStockCount).toBe(1);
    expect(reportSpy).toHaveBeenCalledTimes(1);

    // Scheduled run sends reports to all sellers (seller1 + seller2)
    reportSpy.mockClear();
    await weeklyReportService.handleScheduledWeeklyReports();
    expect(reportSpy).toHaveBeenCalledTimes(2);
  });
});
