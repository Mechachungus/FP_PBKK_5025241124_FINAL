import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import * as request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Customer Orders API (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let sellerToken: string;
  let customer1Token: string;
  let customer2Token: string;
  let prodId: string;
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

    sellerToken = await registerUser('seller@example.com', 'Seller One', 'SELLER');
    customer1Token = await registerUser('buyer1@example.com', 'Buyer One', 'CUSTOMER');
    customer2Token = await registerUser('buyer2@example.com', 'Buyer Two', 'CUSTOMER');

    const catRes = await request(app.getHttpServer())
      .post('/categories')
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({ name: 'Books' })
      .expect(201);

    const p = await request(app.getHttpServer())
      .post('/products')
      .set('Authorization', `Bearer ${sellerToken}`)
      .field('name', 'Clean Architecture')
      .field('description', 'Software design book')
      .field('priceIdr', '180000')
      .field('stock', '7')
      .field('categoryId', catRes.body.id as string)
      .expect(201);
    prodId = p.body.id as string;

    await request(app.getHttpServer())
      .post('/cart/items')
      .set('Authorization', `Bearer ${customer1Token}`)
      .send({ productId: prodId, quantity: 3 })
      .expect(201);

    const checkoutRes = await request(app.getHttpServer())
      .post('/orders/checkout')
      .set('Authorization', `Bearer ${customer1Token}`)
      .send({ shippingAddress: 'Jl. Dharmawangsa No. 10, Surabaya' })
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

  it('lists only the authenticated customer orders with status, date, and pagination filters', async () => {
    await request(app.getHttpServer()).get('/orders/my').expect(401);
    await request(app.getHttpServer())
      .get('/orders/my')
      .set('Authorization', `Bearer ${sellerToken}`)
      .expect(403);

    const list1 = await request(app.getHttpServer())
      .get('/orders/my?status=PENDING&page=1&limit=5')
      .set('Authorization', `Bearer ${customer1Token}`)
      .expect(200);
    expect(list1.body.items).toHaveLength(1);
    expect(list1.body.items[0].id).toBe(orderId);
    expect(list1.body.meta).toEqual({
      total: 1,
      page: 1,
      limit: 5,
      totalPages: 1,
    });

    const list2 = await request(app.getHttpServer())
      .get('/orders/my')
      .set('Authorization', `Bearer ${customer2Token}`)
      .expect(200);
    expect(list2.body.items).toHaveLength(0);

    const shippedOnly = await request(app.getHttpServer())
      .get('/orders/my?status=SHIPPED')
      .set('Authorization', `Bearer ${customer1Token}`)
      .expect(200);
    expect(shippedOnly.body.items).toHaveLength(0);
  });

  it('allows customer to cancel a PENDING order and restores stock', async () => {
    // Stock after checkout: 7 - 3 = 4
    const before = await prisma.product.findUnique({ where: { id: prodId } });
    expect(before!.stock).toBe(4);

    // Another customer cannot cancel -> 403
    await request(app.getHttpServer())
      .patch(`/orders/${orderId}/cancel`)
      .set('Authorization', `Bearer ${customer2Token}`)
      .expect(403);

    // Missing order -> 404
    await request(app.getHttpServer())
      .patch('/orders/does-not-exist/cancel')
      .set('Authorization', `Bearer ${customer1Token}`)
      .expect(404);

    // Seller cannot use customer cancel endpoint -> 403
    await request(app.getHttpServer())
      .patch(`/orders/${orderId}/cancel`)
      .set('Authorization', `Bearer ${sellerToken}`)
      .expect(403);

    // Customer cancels PENDING order -> 200 and stock restored to 7
    const cancelled = await request(app.getHttpServer())
      .patch(`/orders/${orderId}/cancel`)
      .set('Authorization', `Bearer ${customer1Token}`)
      .expect(200);
    expect(cancelled.body.status).toBe('CANCELLED');

    const after = await prisma.product.findUnique({ where: { id: prodId } });
    expect(after!.stock).toBe(7);

    // Cancelling again fails -> 400
    await request(app.getHttpServer())
      .patch(`/orders/${orderId}/cancel`)
      .set('Authorization', `Bearer ${customer1Token}`)
      .expect(400);
  });

  it('rejects cancelling an order that is no longer PENDING (400)', async () => {
    await request(app.getHttpServer())
      .patch(`/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({ status: 'PROCESSING' })
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/orders/${orderId}/cancel`)
      .set('Authorization', `Bearer ${customer1Token}`)
      .expect(400);

    const dbProd = await prisma.product.findUnique({ where: { id: prodId } });
    expect(dbProd!.stock).toBe(4);
  });
});
