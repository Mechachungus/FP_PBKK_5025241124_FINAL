import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomBytes } from 'crypto';
import { AuthUser } from '../auth/dto/jwt-payload.dto';
import { MailService } from '../mail/mail.service';
import { OrderEmailData } from '../mail/mail.templates';
import { PrismaService } from '../prisma/prisma.service';
import { isProductAvailable } from '../products/availability.util';
import { CheckoutDto } from './dto/checkout.dto';
import { QueryOrdersDto } from './dto/query-orders.dto';
import { UpdateOrderStatusDto } from './dto/update-order-status.dto';
import {
  ORDER_INCLUDE,
  OrderStatus,
  VALID_STATUS_TRANSITIONS,
} from './orders.constants';

export function generateOrderNumber(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const suffix = randomBytes(3).toString('hex').toUpperCase();
  return `ORD-${y}${m}${day}-${suffix}`;
}

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mailService: MailService,
  ) {}

  private toEmailData(order: {
    orderNumber: string;
    totalIdr: number;
    status: string;
    shippingAddress: string;
    customer: { name: string };
    seller: { name: string };
    items: { productName: string; priceAtPurchase: number; quantity: number }[];
  }): OrderEmailData {
    return {
      orderNumber: order.orderNumber,
      customerName: order.customer.name,
      sellerName: order.seller.name,
      totalIdr: order.totalIdr,
      status: order.status,
      shippingAddress: order.shippingAddress,
      items: order.items.map((item) => ({
        productName: item.productName,
        priceAtPurchase: item.priceAtPurchase,
        quantity: item.quantity,
      })),
    };
  }

  async checkout(customerId: string, dto: CheckoutDto) {
    const createdOrders = await this.prisma.$transaction(async (tx) => {
      const cartItems = await tx.cartItem.findMany({
        where: { userId: customerId },
        include: { product: true },
      });

      if (cartItems.length === 0) {
        throw new BadRequestException('Your cart is empty');
      }

      // Group cart items by seller so each seller gets their own order
      const bySeller = new Map<string, typeof cartItems>();
      for (const item of cartItems) {
        if (!isProductAvailable(item.product)) {
          throw new BadRequestException(
            `Product "${item.product.name}" is no longer available`,
          );
        }

        const list = bySeller.get(item.product.sellerId) ?? [];
        list.push(item);
        bySeller.set(item.product.sellerId, list);
      }

      // Atomically decrement stock with a conditional check so stock can never go negative
      for (const item of cartItems) {
        const decremented = await tx.product.updateMany({
          where: {
            id: item.productId,
            deletedAt: null,
            isAvailable: true,
            stock: { gte: item.quantity },
          },
          data: {
            stock: { decrement: item.quantity },
          },
        });

        if (decremented.count !== 1) {
          throw new BadRequestException(
            `Insufficient stock for "${item.product.name}"`,
          );
        }
      }

      const createdOrders = [];
      for (const [sellerId, sellerItems] of bySeller.entries()) {
        const totalIdr = sellerItems.reduce(
          (sum, item) => sum + item.product.priceIdr * item.quantity,
          0,
        );

        const order = await tx.order.create({
          data: {
            orderNumber: generateOrderNumber(),
            customerId,
            sellerId,
            status: 'PENDING',
            totalIdr,
            shippingAddress: dto.shippingAddress,
            items: {
              create: sellerItems.map((item) => ({
                productId: item.productId,
                productName: item.product.name,
                priceAtPurchase: item.product.priceIdr,
                quantity: item.quantity,
              })),
            },
          },
          include: ORDER_INCLUDE,
        });

        createdOrders.push(order);
      }

      await tx.cartItem.deleteMany({ where: { userId: customerId } });

      return createdOrders;
    });

    // Send emails only after the transaction commits so failures never roll back orders
    for (const order of createdOrders) {
      const emailData = this.toEmailData(order);
      await Promise.all([
        this.mailService.sendOrderConfirmation(order.customer.email, emailData),
        this.mailService.sendNewOrderAlert(order.seller.email, emailData),
      ]);

      // Send low-stock alerts if any ordered product dropped below 10 units
      for (const item of order.items) {
        const product = await this.prisma.product.findUnique({
          where: { id: item.productId },
          select: { name: true, sku: true, stock: true },
        });
        if (product && product.stock < 10) {
          await this.mailService.sendLowStockAlert(order.seller.email, {
            sellerName: order.seller.name,
            productName: product.name,
            sku: product.sku,
            stock: product.stock,
          });
        }
      }
    }

    return { orders: createdOrders };
  }

  private buildOrderWhere(
    base: Prisma.OrderWhereInput,
    query: QueryOrdersDto,
  ): Prisma.OrderWhereInput {
    const where: Prisma.OrderWhereInput = { ...base };

    if (query.status) {
      where.status = query.status;
    }

    if (query.startDate || query.endDate) {
      where.createdAt = {};
      if (query.startDate) {
        where.createdAt.gte = new Date(query.startDate);
      }
      if (query.endDate) {
        where.createdAt.lte = new Date(query.endDate);
      }
    }

    return where;
  }

  async findCustomerOrders(customerId: string, query: QueryOrdersDto = {}) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const where = this.buildOrderWhere({ customerId }, query);

    const [total, items] = await Promise.all([
      this.prisma.order.count({ where }),
      this.prisma.order.findMany({
        where,
        include: ORDER_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return {
      items,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async findSellerOrders(sellerId: string, query: QueryOrdersDto = {}) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const where = this.buildOrderWhere({ sellerId }, query);

    const [total, items] = await Promise.all([
      this.prisma.order.count({ where }),
      this.prisma.order.findMany({
        where,
        include: ORDER_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return {
      items,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async findOne(orderId: string, user: AuthUser) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: ORDER_INCLUDE,
    });

    if (!order) {
      throw new NotFoundException('Order not found');
    }

    if (order.customerId !== user.id && order.sellerId !== user.id) {
      throw new ForbiddenException('You do not have access to this order');
    }

    return order;
  }

  async updateStatus(
    orderId: string,
    sellerId: string,
    dto: UpdateOrderStatusDto,
  ) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { items: true },
      });

      if (!order) {
        throw new NotFoundException('Order not found');
      }

      if (order.sellerId !== sellerId) {
        throw new ForbiddenException('You can only update your own orders');
      }

      const currentStatus = order.status as OrderStatus;
      const allowedNext = VALID_STATUS_TRANSITIONS[currentStatus] ?? [];
      if (!allowedNext.includes(dto.status)) {
        throw new BadRequestException(
          `Cannot transition order from ${currentStatus} to ${dto.status}`,
        );
      }

      if (dto.status === 'CANCELLED') {
        for (const item of order.items) {
          await tx.product.update({
            where: { id: item.productId },
            data: { stock: { increment: item.quantity } },
          });
        }
      }

      return tx.order.update({
        where: { id: orderId },
        data: { status: dto.status },
        include: ORDER_INCLUDE,
      });
    });

    await this.mailService.sendOrderStatusUpdate(
      updated.customer.email,
      this.toEmailData(updated),
    );

    return updated;
  }

  async cancelOrder(orderId: string, customerId: string) {
    const cancelled = await this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { items: true },
      });

      if (!order) {
        throw new NotFoundException('Order not found');
      }

      if (order.customerId !== customerId) {
        throw new ForbiddenException('You can only cancel your own orders');
      }

      if (order.status !== 'PENDING') {
        throw new BadRequestException('Only PENDING orders can be cancelled');
      }

      for (const item of order.items) {
        await tx.product.update({
          where: { id: item.productId },
          data: { stock: { increment: item.quantity } },
        });
      }

      return tx.order.update({
        where: { id: orderId },
        data: { status: 'CANCELLED' },
        include: ORDER_INCLUDE,
      });
    });

    await this.mailService.sendOrderStatusUpdate(
      cancelled.customer.email,
      this.toEmailData(cancelled),
    );

    return cancelled;
  }
}
