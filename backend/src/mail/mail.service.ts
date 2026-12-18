import { Injectable, Logger } from '@nestjs/common';
import * as nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import {
  buildLowStockAlertEmail,
  buildNewOrderAlertEmail,
  buildOrderConfirmationEmail,
  buildOrderStatusUpdateEmail,
  buildWeeklySalesReportEmail,
  OrderEmailData,
} from './mail.templates';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: Transporter;

  constructor() {
    const host = process.env.SMTP_HOST || 'localhost';
    const port = Number(process.env.SMTP_PORT || 1025);
    const user = process.env.SMTP_USER || '';
    const pass = process.env.SMTP_PASS || '';

    this.transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: user ? { user, pass } : undefined,
      connectionTimeout: 3000,
      greetingTimeout: 3000,
      socketTimeout: 5000,
    });
  }

  private get fromAddress(): string {
    return process.env.MAIL_FROM || 'noreply@shopdash.local';
  }

  /**
   * Sends an email without throwing on SMTP failure so mail outages never
   * break checkout, order updates, or inventory updates.
   */
  async sendMail(
    to: string,
    content: { subject: string; text: string; html: string },
  ): Promise<boolean> {
    if (process.env.NODE_ENV === 'test' && process.env.ENABLE_TEST_MAIL !== 'true') {
      return false;
    }

    try {
      await this.transporter.sendMail({
        from: this.fromAddress,
        to,
        subject: content.subject,
        text: content.text,
        html: content.html,
      });
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Failed to send email "${content.subject}" to ${to}: ${message}`);
      return false;
    }
  }

  sendOrderConfirmation(to: string, data: OrderEmailData) {
    return this.sendMail(to, buildOrderConfirmationEmail(data));
  }

  sendNewOrderAlert(to: string, data: OrderEmailData) {
    return this.sendMail(to, buildNewOrderAlertEmail(data));
  }

  sendOrderStatusUpdate(to: string, data: OrderEmailData) {
    return this.sendMail(to, buildOrderStatusUpdateEmail(data));
  }

  sendLowStockAlert(
    to: string,
    data: { sellerName: string; productName: string; sku: string; stock: number },
  ) {
    return this.sendMail(to, buildLowStockAlertEmail(data));
  }

  sendWeeklySalesReport(
    to: string,
    data: {
      sellerName: string;
      periodStart: string;
      periodEnd: string;
      orderCount: number;
      revenueIdr: number;
      lowStockCount: number;
      topProducts: { productName: string; quantitySold: number }[];
    },
  ) {
    return this.sendMail(to, buildWeeklySalesReportEmail(data));
  }
}
