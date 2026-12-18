import * as nodemailer from 'nodemailer';
import { MailService } from './mail.service';
import {
  buildLowStockAlertEmail,
  buildNewOrderAlertEmail,
  buildOrderConfirmationEmail,
  buildOrderStatusUpdateEmail,
  buildWeeklySalesReportEmail,
} from './mail.templates';

jest.mock('nodemailer', () => ({
  createTransport: jest.fn(),
}));

describe('MailService & templates', () => {
  const sendMailMock = jest.fn();
  const originalEnv = process.env;

  const sampleOrder = {
    orderNumber: 'ORD-20261228-ABC123',
    customerName: '<script>Alice</script>',
    sellerName: 'Tech Store',
    totalIdr: 500000,
    status: 'PENDING',
    shippingAddress: 'Jl. Test <b>123</b>',
    items: [
      {
        productName: 'USB Hub & Cable',
        priceAtPurchase: 250000,
        quantity: 2,
      },
    ],
  };

  beforeEach(() => {
    process.env = { ...originalEnv };
    sendMailMock.mockReset();
    (nodemailer.createTransport as jest.Mock).mockReturnValue({
      sendMail: sendMailMock,
    });
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('escapes HTML in email templates', () => {
    const confirm = buildOrderConfirmationEmail(sampleOrder);
    expect(confirm.subject).toContain(sampleOrder.orderNumber);
    expect(confirm.html).not.toContain('<script>');
    expect(confirm.html).toContain('&lt;script&gt;Alice&lt;/script&gt;');
    expect(confirm.html).toContain('USB Hub &amp; Cable');

    const alert = buildNewOrderAlertEmail(sampleOrder);
    expect(alert.subject).toContain('New Order');

    const update = buildOrderStatusUpdateEmail({
      ...sampleOrder,
      status: 'SHIPPED',
    });
    expect(update.subject).toContain('SHIPPED');

    const low = buildLowStockAlertEmail({
      sellerName: 'Tech Store',
      productName: 'Mouse',
      sku: 'SKU-1',
      stock: 3,
    });
    expect(low.subject).toContain('3 left');

    const emptyReport = buildWeeklySalesReportEmail({
      sellerName: 'Tech Store',
      periodStart: '2026-12-21',
      periodEnd: '2026-12-28',
      orderCount: 0,
      revenueIdr: 0,
      lowStockCount: 1,
      topProducts: [],
    });
    expect(emptyReport.html).toContain('No products sold this week.');

    const fullReport = buildWeeklySalesReportEmail({
      sellerName: 'Tech Store',
      periodStart: '2026-12-21',
      periodEnd: '2026-12-28',
      orderCount: 2,
      revenueIdr: 500000,
      lowStockCount: 1,
      topProducts: [{ productName: 'Mouse', quantitySold: 4 }],
    });
    expect(fullReport.html).toContain('Mouse');
  });

  it('skips SMTP in test env unless ENABLE_TEST_MAIL=true', async () => {
    process.env.NODE_ENV = 'test';
    delete process.env.ENABLE_TEST_MAIL;

    const service = new MailService();
    const sent = await service.sendOrderConfirmation('a@b.com', sampleOrder);
    expect(sent).toBe(false);
    expect(sendMailMock).not.toHaveBeenCalled();
  });

  it('sends email when enabled and swallows SMTP errors gracefully', async () => {
    process.env.NODE_ENV = 'development';
    sendMailMock.mockResolvedValueOnce({ messageId: '1' });

    const service = new MailService();
    expect(await service.sendNewOrderAlert('s@b.com', sampleOrder)).toBe(true);
    expect(await service.sendOrderStatusUpdate('c@b.com', sampleOrder)).toBe(true);
    expect(
      await service.sendLowStockAlert('s@b.com', {
        sellerName: 'Tech',
        productName: 'Lamp',
        sku: 'SKU-2',
        stock: 2,
      }),
    ).toBe(true);
    expect(
      await service.sendWeeklySalesReport('s@b.com', {
        sellerName: 'Tech',
        periodStart: '2026-12-21',
        periodEnd: '2026-12-28',
        orderCount: 1,
        revenueIdr: 100000,
        lowStockCount: 0,
        topProducts: [],
      }),
    ).toBe(true);

    sendMailMock.mockRejectedValueOnce(new Error('SMTP down'));
    await expect(
      service.sendOrderConfirmation('c@b.com', sampleOrder),
    ).resolves.toBe(false);
  });
});
