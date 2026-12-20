import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { rmSync } from 'fs';
import { resolve } from 'path';
import * as request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { PrismaService } from '../src/prisma/prisma.service';
import { getUploadDir } from '../src/upload/image-upload.options';

const PNG_BUFFER = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52,
]);

describe('Complete User Flow (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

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
    rmSync(resolve(getUploadDir()), { recursive: true, force: true });
    await prisma.orderItem.deleteMany();
    await prisma.order.deleteMany();
    await prisma.cartItem.deleteMany();
    await prisma.productImage.deleteMany();
    await prisma.product.deleteMany();
    await prisma.category.deleteMany();
    await prisma.user.deleteMany();
  });

  afterAll(async () => {
    rmSync(resolve(getUploadDir()), { recursive: true, force: true });
    await prisma.orderItem.deleteMany();
    await prisma.order.deleteMany();
    await prisma.cartItem.deleteMany();
    await prisma.productImage.deleteMany();
    await prisma.product.deleteMany();
    await prisma.category.deleteMany();
    await prisma.user.deleteMany();
    await app.close();
  });

  it('register -> login -> upload & create product -> browse -> add to cart -> order -> retrieve -> deliver', async () => {
    // 1. Register seller and customer
    await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        email: 'flow-seller@example.com',
        name: 'Flow Seller',
        password: 'Password123',
        role: 'SELLER',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        email: 'flow-buyer@example.com',
        name: 'Flow Buyer',
        password: 'Password123',
        role: 'CUSTOMER',
      })
      .expect(201);

    // 2. Login both
    const sellerLogin = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'flow-seller@example.com', password: 'Password123' })
      .expect(200);
    const sellerToken = sellerLogin.body.access_token as string;

    const buyerLogin = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'flow-buyer@example.com', password: 'Password123' })
      .expect(200);
    const buyerToken = buyerLogin.body.access_token as string;

    // 3. Create category, upload image, and create product
    const catRes = await request(app.getHttpServer())
      .post('/categories')
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({ name: 'Peripherals' })
      .expect(201);

    const productRes = await request(app.getHttpServer())
      .post('/products')
      .set('Authorization', `Bearer ${sellerToken}`)
      .field('name', 'Ergo Keyboard')
      .field('description', 'Split mechanical keyboard for programmers')
      .field('priceIdr', '1200000')
      .field('stock', '10')
      .field('categoryId', catRes.body.id as string)
      .attach('images', PNG_BUFFER, {
        filename: 'ergo.png',
        contentType: 'image/png',
      })
      .expect(201);

    const productId = productRes.body.id as string;
    const filename = productRes.body.images[0].filename as string;

    // Verify public image serving works
    await request(app.getHttpServer()).get(`/upload/${filename}`).expect(200);

    // 4. Customer browses & searches
    const browseRes = await request(app.getHttpServer())
      .get('/products?search=mechanical&inStock=true&page=1&limit=12')
      .expect(200);
    expect(browseRes.body.items).toHaveLength(1);
    expect(browseRes.body.items[0].id).toBe(productId);

    // 5. Customer adds to cart
    const cartRes = await request(app.getHttpServer())
      .post('/cart/items')
      .set('Authorization', `Bearer ${buyerToken}`)
      .send({ productId, quantity: 2 })
      .expect(201);
    expect(cartRes.body.totalIdr).toBe(2400000);

    // 6. Customer checks out
    const checkoutRes = await request(app.getHttpServer())
      .post('/orders/checkout')
      .set('Authorization', `Bearer ${buyerToken}`)
      .send({ shippingAddress: 'Jl. ITS Raya No. 1, Surabaya' })
      .expect(201);

    const orderId = checkoutRes.body.orders[0].id as string;
    expect(checkoutRes.body.orders[0].totalIdr).toBe(2400000);

    // 7. Retrieve order as both customer and seller
    const customerOrders = await request(app.getHttpServer())
      .get('/orders/my')
      .set('Authorization', `Bearer ${buyerToken}`)
      .expect(200);
    expect(customerOrders.body.items).toHaveLength(1);
    expect(customerOrders.body.items[0].id).toBe(orderId);

    const sellerOrders = await request(app.getHttpServer())
      .get('/orders/seller')
      .set('Authorization', `Bearer ${sellerToken}`)
      .expect(200);
    expect(sellerOrders.body.items).toHaveLength(1);

    // 8. Seller moves order to DELIVERED
    await request(app.getHttpServer())
      .patch(`/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({ status: 'PROCESSING' })
      .expect(200);
    await request(app.getHttpServer())
      .patch(`/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({ status: 'SHIPPED' })
      .expect(200);
    const delivered = await request(app.getHttpServer())
      .patch(`/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({ status: 'DELIVERED' })
      .expect(200);
    expect(delivered.body.status).toBe('DELIVERED');

    // 9. Dashboard reflects the completed order and low stock (10 - 2 = 8)
    const summary = await request(app.getHttpServer())
      .get('/dashboard/summary')
      .set('Authorization', `Bearer ${sellerToken}`)
      .expect(200);
    expect(summary.body.daily).toEqual({ revenueIdr: 2400000, orderCount: 1 });

    // 10. Soft-deleting the product does NOT break retrieving the old order
    await request(app.getHttpServer())
      .delete(`/products/${productId}`)
      .set('Authorization', `Bearer ${sellerToken}`)
      .expect(200);

    const oldOrder = await request(app.getHttpServer())
      .get(`/orders/${orderId}`)
      .set('Authorization', `Bearer ${buyerToken}`)
      .expect(200);
    expect(oldOrder.body.items[0].productName).toBe('Ergo Keyboard');
    expect(oldOrder.body.items[0].priceAtPurchase).toBe(1200000);
  });

  it('handles missing product/image edge cases cleanly (404 / 400)', async () => {
    const sellerRes = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        email: 'edge-seller@example.com',
        name: 'Edge Seller',
        password: 'Password123',
        role: 'SELLER',
      })
      .expect(201);
    const sellerToken = sellerRes.body.access_token as string;

    const catRes = await request(app.getHttpServer())
      .post('/categories')
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({ name: 'Misc' })
      .expect(201);

    const productRes = await request(app.getHttpServer())
      .post('/products')
      .set('Authorization', `Bearer ${sellerToken}`)
      .field('name', 'Edge Item')
      .field('description', 'Testing edge cases')
      .field('priceIdr', '50000')
      .field('stock', '3')
      .field('categoryId', catRes.body.id as string)
      .expect(201);
    const productId = productRes.body.id as string;

    await request(app.getHttpServer())
      .patch('/products/missing-id')
      .set('Authorization', `Bearer ${sellerToken}`)
      .field('name', 'Ghost')
      .expect(404);

    await request(app.getHttpServer())
      .patch(`/products/${productId}`)
      .set('Authorization', `Bearer ${sellerToken}`)
      .field('categoryId', 'missing-category')
      .expect(400);

    await request(app.getHttpServer())
      .delete(`/products/${productId}/images/missing-image`)
      .set('Authorization', `Bearer ${sellerToken}`)
      .expect(404);
  });
});
