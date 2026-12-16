import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  isProductAvailable,
  withComputedAvailability,
} from '../products/availability.util';
import { AddCartItemDto } from './dto/add-cart-item.dto';
import { UpdateCartItemDto } from './dto/update-cart-item.dto';

const CART_PRODUCT_INCLUDE = {
  category: { select: { id: true, name: true, slug: true } },
  seller: { select: { id: true, name: true } },
  images: {
    orderBy: { sortOrder: 'asc' as const },
    select: { id: true, filename: true, sortOrder: true },
  },
};

@Injectable()
export class CartService {
  constructor(private readonly prisma: PrismaService) {}

  async getCart(userId: string) {
    const rows = await this.prisma.cartItem.findMany({
      where: { userId },
      include: {
        product: {
          include: CART_PRODUCT_INCLUDE,
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    const items = rows.map((row) => {
      const product = withComputedAvailability(row.product);
      const subtotalIdr = product.priceIdr * row.quantity;
      return {
        id: row.id,
        productId: row.productId,
        quantity: row.quantity,
        subtotalIdr,
        product,
      };
    });

    const totalIdr = items.reduce((sum, item) => sum + item.subtotalIdr, 0);
    const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);

    return { items, totalIdr, itemCount };
  }

  async addItem(userId: string, dto: AddCartItemDto) {
    const product = await this.prisma.product.findFirst({
      where: { id: dto.productId, deletedAt: null },
    });

    if (!product) {
      throw new NotFoundException('Product not found');
    }

    if (!isProductAvailable(product)) {
      throw new BadRequestException('Product is currently unavailable');
    }

    const existing = await this.prisma.cartItem.findUnique({
      where: {
        userId_productId: { userId, productId: dto.productId },
      },
    });

    const nextQuantity = (existing?.quantity ?? 0) + dto.quantity;
    if (nextQuantity > product.stock) {
      throw new BadRequestException(
        `Only ${product.stock} unit(s) available in stock`,
      );
    }

    await this.prisma.cartItem.upsert({
      where: {
        userId_productId: { userId, productId: dto.productId },
      },
      update: { quantity: nextQuantity },
      create: {
        userId,
        productId: dto.productId,
        quantity: dto.quantity,
      },
    });

    return this.getCart(userId);
  }

  async updateQuantity(
    userId: string,
    productId: string,
    dto: UpdateCartItemDto,
  ) {
    const existing = await this.prisma.cartItem.findUnique({
      where: {
        userId_productId: { userId, productId },
      },
      include: { product: true },
    });

    if (!existing) {
      throw new NotFoundException('Item not found in cart');
    }

    if (!isProductAvailable(existing.product)) {
      throw new BadRequestException('Product is currently unavailable');
    }

    if (dto.quantity > existing.product.stock) {
      throw new BadRequestException(
        `Only ${existing.product.stock} unit(s) available in stock`,
      );
    }

    await this.prisma.cartItem.update({
      where: {
        userId_productId: { userId, productId },
      },
      data: { quantity: dto.quantity },
    });

    return this.getCart(userId);
  }

  async removeItem(userId: string, productId: string) {
    const existing = await this.prisma.cartItem.findUnique({
      where: {
        userId_productId: { userId, productId },
      },
    });

    if (!existing) {
      throw new NotFoundException('Item not found in cart');
    }

    await this.prisma.cartItem.delete({
      where: {
        userId_productId: { userId, productId },
      },
    });

    return this.getCart(userId);
  }

  async clearCart(userId: string) {
    await this.prisma.cartItem.deleteMany({ where: { userId } });
    return { items: [], totalIdr: 0, itemCount: 0 };
  }
}
