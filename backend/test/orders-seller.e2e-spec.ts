import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import * as request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Seller Orders API (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let seller1Token: string;
  let seller2Token: string;
  let customerToken: string;
  let prod1Id: string;
  let orderId: string;

  async function registerUser(
    email: string,
    name: string,
    role: 'SELLER' | 'CUSTOMER',
  ) {
    const res = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email, name, password: 'Password123', role })
      .expect(201);
    return res.body.access_token as string;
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

    seller1Token = await registerUser('seller1@example.com', 'Seller One', 'SELLER');
    seller2Token = await registerUser('seller2@example.com', 'Seller Two', 'SELLER');
    customerToken = await registerUser('buyer@example.com', 'Buyer One', 'CUSTOMER');

    const catRes = await request(app.getHttpServer())
      .post('/categories')
      .set('Authorization', `Bearer ${seller1Token}`)
      .send({ name: 'Electronics' })
      .expect(201);

    const p1 = await request(app.getHttpServer())
      .post('/products')
      .set('Authorization', `Bearer ${seller1Token}`)
      .field('name', 'Monitor Light Bar')
      .field('description', 'Eye-care LED monitor lamp')
      .field('priceIdr', '400000')
      .field('stock', '10')
      .field('categoryId', catRes.body.id as string)
      .expect(201);
    prod1Id = p1.body.id as string;

    await request(app.getHttpServer())
      .post('/cart/items')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ productId: prod1Id, quantity: 2 })
      .expect(201);

    const checkoutRes = await request(app.getHttpServer())
      .post('/orders/checkout')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ shippingAddress: 'Jl. Teknik Kimia No. 1, Surabaya' })
      .expect(201);

    orderId = checkoutRes.body.orders[0].id as string;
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

  it('lists only the authenticated seller orders with pagination and filters', async () => {
    await request(app.getHttpServer()).get('/orders/seller').expect(401);
    await request(app.getHttpServer())
      .get('/orders/seller')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(403);

    const s1Orders = await request(app.getHttpServer())
      .get('/orders/seller?status=PENDING&page=1&limit=10')
      .set('Authorization', `Bearer ${seller1Token}`)
      .expect(200);
    expect(s1Orders.body.items).toHaveLength(1);
    expect(s1Orders.body.items[0].id).toBe(orderId);
    expect(s1Orders.body.meta).toEqual({
      total: 1,
      page: 1,
      limit: 10,
      totalPages: 1,
    });

    const s2Orders = await request(app.getHttpServer())
      .get('/orders/seller')
      .set('Authorization', `Bearer ${seller2Token}`)
      .expect(200);
    expect(s2Orders.body.items).toHaveLength(0);

    const futureStart = new Date(Date.now() + 86400000).toISOString();
    const filteredOut = await request(app.getHttpServer())
      .get(`/orders/seller?startDate=${encodeURIComponent(futureStart)}`)
      .set('Authorization', `Bearer ${seller1Token}`)
      .expect(200);
    expect(filteredOut.body.items).toHaveLength(0);

    const pastEnd = new Date(Date.now() - 86400000).toISOString();
    const filteredOutEnd = await request(app.getHttpServer())
      .get(`/orders/seller?endDate=${encodeURIComponent(pastEnd)}`)
      .set('Authorization', `Bearer ${seller1Token}`)
      .expect(200);
    expect(filteredOutEnd.body.items).toHaveLength(0);
  });

  it('allows owner seller and customer to view order detail, blocks others (403) and missing (404)', async () => {
    await request(app.getHttpServer())
      .get(`/orders/${orderId}`)
      .set('Authorization', `Bearer ${seller1Token}`)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/orders/${orderId}`)
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/orders/${orderId}`)
      .set('Authorization', `Bearer ${seller2Token}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/orders/does-not-exist')
      .set('Authorization', `Bearer ${seller1Token}`)
      .expect(404);
  });

  it('advances valid statuses to DELIVERED and rejects invalid transitions and non-owner sellers', async () => {
    // Another seller -> 403
    await request(app.getHttpServer())
      .patch(`/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${seller2Token}`)
      .send({ status: 'PROCESSING' })
      .expect(403);

    // Customer cannot update seller status -> 403
    await request(app.getHttpServer())
      .patch(`/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ status: 'PROCESSING' })
      .expect(403);

    // Missing order -> 404
    await request(app.getHttpServer())
      .patch('/orders/does-not-exist/status')
      .set('Authorization', `Bearer ${seller1Token}`)
      .send({ status: 'PROCESSING' })
      .expect(404);

    // Invalid jump PENDING -> DELIVERED -> 400
    await request(app.getHttpServer())
      .patch(`/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${seller1Token}`)
      .send({ status: 'DELIVERED' })
      .expect(400);

    // Valid: PENDING -> PROCESSING -> SHIPPED -> DELIVERED
    const s1 = await request(app.getHttpServer())
      .patch(`/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${seller1Token}`)
      .send({ status: 'PROCESSING' })
      .expect(200);
    expect(s1.body.status).toBe('PROCESSING');

    const s2 = await request(app.getHttpServer())
      .patch(`/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${seller1Token}`)
      .send({ status: 'SHIPPED' })
      .expect(200);
    expect(s2.body.status).toBe('SHIPPED');

    const s3 = await request(app.getHttpServer())
      .patch(`/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${seller1Token}`)
      .send({ status: 'DELIVERED' })
      .expect(200);
    expect(s3.body.status).toBe('DELIVERED');

    // Terminal state: cannot transition out of DELIVERED
    await request(app.getHttpServer())
      .patch(`/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${seller1Token}`)
      .send({ status: 'CANCELLED' })
      .expect(400);
  });

  it('restores stock when seller cancels a PENDING or PROCESSING order', async () => {
    const cancelled = await request(app.getHttpServer())
      .patch(`/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${seller1Token}`)
      .send({ status: 'CANCELLED' })
      .expect(200);

    expect(cancelled.body.status).toBe('CANCELLED');

    const dbProd = await prisma.product.findUnique({ where: { id: prod1Id } });
    expect(dbProd!.stock).toBe(10);
  });
});
