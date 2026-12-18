import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import * as request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { MailService } from '../src/mail/mail.service';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Order Emails (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let mailService: MailService;
  let sellerToken: string;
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

    sellerToken = await registerUser('seller@example.com', 'Seller One', 'SELLER');
    customerToken = await registerUser('buyer@example.com', 'Buyer One', 'CUSTOMER');

    const catRes = await request(app.getHttpServer())
      .post('/categories')
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({ name: 'Gadgets' })
      .expect(201);

    const p = await request(app.getHttpServer())
      .post('/products')
      .set('Authorization', `Bearer ${sellerToken}`)
      .field('name', 'Power Bank')
      .field('description', '20000mAh portable charger')
      .field('priceIdr', '300000')
      .field('stock', '15')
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

  it('sends confirmation, new order alert, and status update emails', async () => {
    const confirmSpy = jest
      .spyOn(mailService, 'sendOrderConfirmation')
      .mockResolvedValue(true);
    const alertSpy = jest
      .spyOn(mailService, 'sendNewOrderAlert')
      .mockResolvedValue(true);
    const statusSpy = jest
      .spyOn(mailService, 'sendOrderStatusUpdate')
      .mockResolvedValue(true);

    await request(app.getHttpServer())
      .post('/cart/items')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ productId: prodId, quantity: 1 })
      .expect(201);

    const checkoutRes = await request(app.getHttpServer())
      .post('/orders/checkout')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ shippingAddress: 'Jl. Ahmad Yani No. 5, Surabaya' })
      .expect(201);

    const orderId = checkoutRes.body.orders[0].id as string;
    expect(confirmSpy).toHaveBeenCalledWith(
      'buyer@example.com',
      expect.objectContaining({ status: 'PENDING' }),
    );
    expect(alertSpy).toHaveBeenCalledWith(
      'seller@example.com',
      expect.objectContaining({ status: 'PENDING' }),
    );

    await request(app.getHttpServer())
      .patch(`/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({ status: 'PROCESSING' })
      .expect(200);

    expect(statusSpy).toHaveBeenCalledWith(
      'buyer@example.com',
      expect.objectContaining({ status: 'PROCESSING' }),
    );

    // Cancel another order triggers status update email
    await request(app.getHttpServer())
      .post('/cart/items')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ productId: prodId, quantity: 1 })
      .expect(201);
    const c2 = await request(app.getHttpServer())
      .post('/orders/checkout')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ shippingAddress: 'Jl. Ahmad Yani No. 5, Surabaya' })
      .expect(201);
    await request(app.getHttpServer())
      .patch(`/orders/${c2.body.orders[0].id}/cancel`)
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);

    expect(statusSpy).toHaveBeenCalledWith(
      'buyer@example.com',
      expect.objectContaining({ status: 'CANCELLED' }),
    );
  });

  it('still succeeds on checkout when mail sending returns false (Mailpit offline)', async () => {
    jest.spyOn(mailService, 'sendOrderConfirmation').mockResolvedValue(false);
    jest.spyOn(mailService, 'sendNewOrderAlert').mockResolvedValue(false);

    await request(app.getHttpServer())
      .post('/cart/items')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ productId: prodId, quantity: 2 })
      .expect(201);

    const checkoutRes = await request(app.getHttpServer())
      .post('/orders/checkout')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ shippingAddress: 'Jl. Ahmad Yani No. 5, Surabaya' })
      .expect(201);

    expect(checkoutRes.body.orders).toHaveLength(1);
    expect(checkoutRes.body.orders[0].status).toBe('PENDING');
  });
});
