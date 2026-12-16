import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AuthUser } from '../auth/dto/jwt-payload.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { handlePrismaError } from '../common/prisma-error.handler';
import { CartService } from './cart.service';
import { AddCartItemDto } from './dto/add-cart-item.dto';
import { UpdateCartItemDto } from './dto/update-cart-item.dto';

@Controller('cart')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('CUSTOMER')
export class CartController {
  constructor(private readonly cartService: CartService) {}

  @Get()
  async getCart(@CurrentUser() user: AuthUser) {
    try {
      return await this.cartService.getCart(user.id);
    } catch (error) {
      handlePrismaError(error, 'load cart');
    }
  }

  @Post('items')
  async addItem(@CurrentUser() user: AuthUser, @Body() dto: AddCartItemDto) {
    try {
      return await this.cartService.addItem(user.id, dto);
    } catch (error) {
      handlePrismaError(error, 'add item to cart');
    }
  }

  @Patch('items/:productId')
  async updateQuantity(
    @CurrentUser() user: AuthUser,
    @Param('productId') productId: string,
    @Body() dto: UpdateCartItemDto,
  ) {
    try {
      return await this.cartService.updateQuantity(user.id, productId, dto);
    } catch (error) {
      handlePrismaError(error, 'update cart item');
    }
  }

  @Delete('items/:productId')
  async removeItem(
    @CurrentUser() user: AuthUser,
    @Param('productId') productId: string,
  ) {
    try {
      return await this.cartService.removeItem(user.id, productId);
    } catch (error) {
      handlePrismaError(error, 'remove cart item');
    }
  }

  @Delete()
  async clearCart(@CurrentUser() user: AuthUser) {
    try {
      return await this.cartService.clearCart(user.id);
    } catch (error) {
      handlePrismaError(error, 'clear cart');
    }
  }
}
