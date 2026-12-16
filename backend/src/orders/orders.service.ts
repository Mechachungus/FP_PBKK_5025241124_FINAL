import { BadRequestException, Injectable } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { isProductAvailable } from '../products/availability.util';
import { CheckoutDto } from './dto/checkout.dto';
import { ORDER_INCLUDE } from './orders.constants';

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
  constructor(private readonly prisma: PrismaService) {}

  async checkout(customerId: string, dto: CheckoutDto) {
    return this.prisma.$transaction(async (tx) => {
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

      return { orders: createdOrders };
    });
  }
}
