import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import * as request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Cart API (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let sellerToken: string;
  let customerToken: string;
  let productId: string;
  let outOfStockProductId: string;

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
    customerToken = await registerUser('buyer@example.com', 'Buyer One', 'CUSTOMER');

    const catRes = await request(app.getHttpServer())
      .post('/categories')
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({ name: 'Electronics' })
      .expect(201);
    const categoryId = catRes.body.id as string;

    const prodRes = await request(app.getHttpServer())
      .post('/products')
      .set('Authorization', `Bearer ${sellerToken}`)
      .field('name', 'USB-C Hub')
      .field('description', 'Multi-port USB-C adapter')
      .field('priceIdr', '250000')
      .field('stock', '5')
      .field('categoryId', categoryId)
      .expect(201);
    productId = prodRes.body.id as string;

    const outRes = await request(app.getHttpServer())
      .post('/products')
      .set('Authorization', `Bearer ${sellerToken}`)
      .field('name', 'Sold Out Webcam')
      .field('description', 'Currently out of stock')
      .field('priceIdr', '500000')
      .field('stock', '0')
      .field('categoryId', categoryId)
      .expect(201);
    outOfStockProductId = outRes.body.id as string;
  });

  afterAll(async () => {
    await prisma.cartItem.deleteMany();
    await prisma.product.deleteMany();
    await prisma.category.deleteMany();
    await prisma.user.deleteMany();
    await app.close();
  });

  it('requires authentication (401) and CUSTOMER role (403)', async () => {
    await request(app.getHttpServer()).get('/cart').expect(401);
    await request(app.getHttpServer())
      .get('/cart')
      .set('Authorization', `Bearer ${sellerToken}`)
      .expect(403);
  });

  it('adds, increments, updates, removes, and clears cart items with server-calculated totals', async () => {
    // Initially empty
    const empty = await request(app.getHttpServer())
      .get('/cart')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);
    expect(empty.body).toEqual({ items: [], totalIdr: 0, itemCount: 0 });

    // Add 2 units
    const added = await request(app.getHttpServer())
      .post('/cart/items')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ productId, quantity: 2 })
      .expect(201);
    expect(added.body.items).toHaveLength(1);
    expect(added.body.items[0].quantity).toBe(2);
    expect(added.body.items[0].subtotalIdr).toBe(500000);
    expect(added.body.totalIdr).toBe(500000);
    expect(added.body.itemCount).toBe(2);

    // Add 2 more -> increments to 4
    const incremented = await request(app.getHttpServer())
      .post('/cart/items')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ productId, quantity: 2 })
      .expect(201);
    expect(incremented.body.items[0].quantity).toBe(4);
    expect(incremented.body.totalIdr).toBe(1000000);

    // Adding 2 more would exceed stock (5) -> 400
    await request(app.getHttpServer())
      .post('/cart/items')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ productId, quantity: 2 })
      .expect(400);

    // Updating quantity to 5 succeeds
    const updated = await request(app.getHttpServer())
      .patch(`/cart/items/${productId}`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ quantity: 5 })
      .expect(200);
    expect(updated.body.items[0].quantity).toBe(5);
    expect(updated.body.totalIdr).toBe(1250000);

    // Updating quantity to 6 exceeds stock -> 400
    await request(app.getHttpServer())
      .patch(`/cart/items/${productId}`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ quantity: 6 })
      .expect(400);

    // Updating quantity to 0 fails validation -> 400
    await request(app.getHttpServer())
      .patch(`/cart/items/${productId}`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ quantity: 0 })
      .expect(400);

    // Remove item
    const removed = await request(app.getHttpServer())
      .delete(`/cart/items/${productId}`)
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);
    expect(removed.body).toEqual({ items: [], totalIdr: 0, itemCount: 0 });

    // Removing again -> 404
    await request(app.getHttpServer())
      .delete(`/cart/items/${productId}`)
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(404);

    // Re-add and clear cart
    await request(app.getHttpServer())
      .post('/cart/items')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ productId, quantity: 1 })
      .expect(201);

    const cleared = await request(app.getHttpServer())
      .delete('/cart')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);
    expect(cleared.body).toEqual({ items: [], totalIdr: 0, itemCount: 0 });
  });

  it('rejects missing products (404), unavailable products (400), and missing cart items (404)', async () => {
    await request(app.getHttpServer())
      .post('/cart/items')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ productId: 'does-not-exist', quantity: 1 })
      .expect(404);

    await request(app.getHttpServer())
      .post('/cart/items')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ productId: outOfStockProductId, quantity: 1 })
      .expect(400);

    await request(app.getHttpServer())
      .patch('/cart/items/does-not-exist')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ quantity: 1 })
      .expect(404);
  });
});
