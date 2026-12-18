import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import * as request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { MailService } from '../src/mail/mail.service';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Stock Updates & Low-Stock Alerts (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let mailService: MailService;
  let seller1Token: string;
  let seller2Token: string;
  let customerToken: string;
  let prodId: string;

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
    mailService = app.get(MailService);
    await app.init();
  });

  beforeEach(async () => {
    jest.restoreAllMocks();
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
      .send({ name: 'Accessories' })
      .expect(201);

    const p = await request(app.getHttpServer())
      .post('/products')
      .set('Authorization', `Bearer ${seller1Token}`)
      .field('name', 'Laptop Sleeve')
      .field('description', 'Padded neoprene laptop sleeve')
      .field('priceIdr', '180000')
      .field('stock', '20')
      .field('categoryId', catRes.body.id as string)
      .expect(201);
    prodId = p.body.id as string;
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

  it('enforces auth (401), role (403), ownership (403), and validation (400)', async () => {
    await request(app.getHttpServer())
      .patch(`/products/${prodId}/stock`)
      .send({ stock: 5 })
      .expect(401);

    await request(app.getHttpServer())
      .patch(`/products/${prodId}/stock`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ stock: 5 })
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/products/${prodId}/stock`)
      .set('Authorization', `Bearer ${seller2Token}`)
      .send({ stock: 5 })
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/products/${prodId}/stock`)
      .set('Authorization', `Bearer ${seller1Token}`)
      .send({ stock: -1 })
      .expect(400);

    await request(app.getHttpServer())
      .patch(`/products/${prodId}/stock`)
      .set('Authorization', `Bearer ${seller1Token}`)
      .send({})
      .expect(400);
  });

  it('updates stock, toggles out of stock, and sends low-stock alert when stock < 10', async () => {
    const lowStockSpy = jest
      .spyOn(mailService, 'sendLowStockAlert')
      .mockResolvedValue(true);

    // Stock >= 10 -> no low-stock alert
    const okRes = await request(app.getHttpServer())
      .patch(`/products/${prodId}/stock`)
      .set('Authorization', `Bearer ${seller1Token}`)
      .send({ stock: 12 })
      .expect(200);
    expect(okRes.body.stock).toBe(12);
    expect(okRes.body.available).toBe(true);
    expect(lowStockSpy).not.toHaveBeenCalled();

    // Stock < 10 -> sends alert
    const lowRes = await request(app.getHttpServer())
      .patch(`/products/${prodId}/stock`)
      .set('Authorization', `Bearer ${seller1Token}`)
      .send({ stock: 7 })
      .expect(200);
    expect(lowRes.body.stock).toBe(7);
    expect(lowStockSpy).toHaveBeenCalledWith(
      'seller1@example.com',
      expect.objectContaining({ stock: 7, productName: 'Laptop Sleeve' }),
    );

    // Mark out of stock via isAvailable flag
    const outRes = await request(app.getHttpServer())
      .patch(`/products/${prodId}/stock`)
      .set('Authorization', `Bearer ${seller1Token}`)
      .send({ isAvailable: false })
      .expect(200);
    expect(outRes.body.isAvailable).toBe(false);
    expect(outRes.body.available).toBe(false);

    // Re-enable availability
    const backRes = await request(app.getHttpServer())
      .patch(`/products/${prodId}/stock`)
      .set('Authorization', `Bearer ${seller1Token}`)
      .send({ isAvailable: true })
      .expect(200);
    expect(backRes.body.available).toBe(true);
  });

  it('sends low-stock alert after checkout drops stock below 10', async () => {
    const lowStockSpy = jest
      .spyOn(mailService, 'sendLowStockAlert')
      .mockResolvedValue(true);

    // 20 - 12 = 8 (< 10)
    await request(app.getHttpServer())
      .post('/cart/items')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ productId: prodId, quantity: 12 })
      .expect(201);

    await request(app.getHttpServer())
      .post('/orders/checkout')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ shippingAddress: 'Jl. Diponegoro No. 20, Surabaya' })
      .expect(201);

    expect(lowStockSpy).toHaveBeenCalledWith(
      'seller1@example.com',
      expect.objectContaining({ stock: 8, productName: 'Laptop Sleeve' }),
    );
  });
});
