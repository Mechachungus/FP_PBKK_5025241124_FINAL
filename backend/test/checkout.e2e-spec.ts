import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import * as request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Checkout API (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let seller1Token: string;
  let seller2Token: string;
  let customerToken: string;
  let prod1Id: string;
  let prod2Id: string;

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
    const categoryId = catRes.body.id as string;

    const p1 = await request(app.getHttpServer())
      .post('/products')
      .set('Authorization', `Bearer ${seller1Token}`)
      .field('name', 'Desk Lamp')
      .field('description', 'LED desk lamp with dimmer')
      .field('priceIdr', '150000')
      .field('stock', '10')
      .field('categoryId', categoryId)
      .expect(201);
    prod1Id = p1.body.id as string;

    const p2 = await request(app.getHttpServer())
      .post('/products')
      .set('Authorization', `Bearer ${seller2Token}`)
      .field('name', 'Laptop Stand')
      .field('description', 'Aluminum adjustable stand')
      .field('priceIdr', '300000')
      .field('stock', '5')
      .field('categoryId', categoryId)
      .expect(201);
    prod2Id = p2.body.id as string;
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

  it('requires authentication (401) and CUSTOMER role (403)', async () => {
    await request(app.getHttpServer())
      .post('/orders/checkout')
      .send({ shippingAddress: 'Jl. Teknik Kimia No. 1, Surabaya' })
      .expect(401);

    await request(app.getHttpServer())
      .post('/orders/checkout')
      .set('Authorization', `Bearer ${seller1Token}`)
      .send({ shippingAddress: 'Jl. Teknik Kimia No. 1, Surabaya' })
      .expect(403);
  });

  it('rejects empty cart and short shipping address with 400', async () => {
    await request(app.getHttpServer())
      .post('/orders/checkout')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ shippingAddress: 'Jl. Teknik Kimia No. 1, Surabaya' })
      .expect(400);

    await request(app.getHttpServer())
      .post('/cart/items')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ productId: prod1Id, quantity: 1 })
      .expect(201);

    await request(app.getHttpServer())
      .post('/orders/checkout')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ shippingAddress: 'Short' })
      .expect(400);
  });

  it('splits a multi-seller cart into one order per seller, snapshots prices, decrements stock, and clears cart', async () => {
    await request(app.getHttpServer())
      .post('/cart/items')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ productId: prod1Id, quantity: 2 })
      .expect(201);

    await request(app.getHttpServer())
      .post('/cart/items')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ productId: prod2Id, quantity: 1 })
      .expect(201);

    const res = await request(app.getHttpServer())
      .post('/orders/checkout')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ shippingAddress: 'Jl. Teknik Kimia No. 1, Surabaya' })
      .expect(201);

    expect(res.body.orders).toHaveLength(2);
    const numbers = res.body.orders.map((o: { orderNumber: string }) => o.orderNumber);
    expect(new Set(numbers).size).toBe(2);
    expect(numbers[0]).toMatch(/^ORD-\d{8}-[A-F0-9]{6}$/);

    const lampOrder = res.body.orders.find(
      (o: { totalIdr: number; items: { productId: string }[] }) =>
        o.totalIdr === 300000 && o.items[0].productId === prod1Id,
    );
    expect(lampOrder.status).toBe('PENDING');
    expect(lampOrder.items[0].priceAtPurchase).toBe(150000);
    expect(lampOrder.items[0].productName).toBe('Desk Lamp');

    // Stock decremented
    const dbP1 = await prisma.product.findUnique({ where: { id: prod1Id } });
    const dbP2 = await prisma.product.findUnique({ where: { id: prod2Id } });
    expect(dbP1!.stock).toBe(8);
    expect(dbP2!.stock).toBe(4);

    // Cart cleared
    const cartRes = await request(app.getHttpServer())
      .get('/cart')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);
    expect(cartRes.body.items).toHaveLength(0);

    // Changing product price later does NOT affect the saved order snapshot
    await request(app.getHttpServer())
      .patch(`/products/${prod1Id}`)
      .set('Authorization', `Bearer ${seller1Token}`)
      .field('priceIdr', '999000')
      .expect(200);

    const dbOrderItem = await prisma.orderItem.findFirst({
      where: { productId: prod1Id },
    });
    expect(dbOrderItem!.priceAtPurchase).toBe(150000);
  });

  it('rolls back everything when one item lacks sufficient stock', async () => {
    await request(app.getHttpServer())
      .post('/cart/items')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ productId: prod1Id, quantity: 3 })
      .expect(201);

    await request(app.getHttpServer())
      .post('/cart/items')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ productId: prod2Id, quantity: 4 })
      .expect(201);

    // Simulate stock drop for prod2 before checkout
    await prisma.product.update({
      where: { id: prod2Id },
      data: { stock: 2 },
    });

    await request(app.getHttpServer())
      .post('/orders/checkout')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ shippingAddress: 'Jl. Teknik Kimia No. 1, Surabaya' })
      .expect(400);

    // No orders created, prod1 stock unchanged, cart untouched
    const orderCount = await prisma.order.count();
    expect(orderCount).toBe(0);

    const dbP1 = await prisma.product.findUnique({ where: { id: prod1Id } });
    const dbP2 = await prisma.product.findUnique({ where: { id: prod2Id } });
    expect(dbP1!.stock).toBe(10);
    expect(dbP2!.stock).toBe(2);

    const cartCount = await prisma.cartItem.count();
    expect(cartCount).toBe(2);
  });

  it('rolls back when a cart product becomes unavailable before checkout', async () => {
    await request(app.getHttpServer())
      .post('/cart/items')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ productId: prod1Id, quantity: 1 })
      .expect(201);

    await prisma.product.update({
      where: { id: prod1Id },
      data: { isAvailable: false },
    });

    await request(app.getHttpServer())
      .post('/orders/checkout')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ shippingAddress: 'Jl. Teknik Kimia No. 1, Surabaya' })
      .expect(400);

    expect(await prisma.order.count()).toBe(0);
  });
});
