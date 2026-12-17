import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthUser } from '../auth/dto/jwt-payload.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { handlePrismaError } from '../common/prisma-error.handler';
import { CheckoutDto } from './dto/checkout.dto';
import { QueryOrdersDto } from './dto/query-orders.dto';
import { UpdateOrderStatusDto } from './dto/update-order-status.dto';
import { OrdersService } from './orders.service';

@Controller('orders')
@UseGuards(JwtAuthGuard, RolesGuard)
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Post('checkout')
  @Roles('CUSTOMER')
  async checkout(@CurrentUser() user: AuthUser, @Body() dto: CheckoutDto) {
    try {
      return await this.ordersService.checkout(user.id, dto);
    } catch (error) {
      handlePrismaError(error, 'checkout orders');
    }
  }

  @Get('my')
  @Roles('CUSTOMER')
  async findMyOrders(
    @CurrentUser() user: AuthUser,
    @Query() query: QueryOrdersDto,
  ) {
    try {
      return await this.ordersService.findCustomerOrders(user.id, query);
    } catch (error) {
      handlePrismaError(error, 'list customer orders');
    }
  }

  @Get('seller')
  @Roles('SELLER')
  async findSellerOrders(
    @CurrentUser() user: AuthUser,
    @Query() query: QueryOrdersDto,
  ) {
    try {
      return await this.ordersService.findSellerOrders(user.id, query);
    } catch (error) {
      handlePrismaError(error, 'list seller orders');
    }
  }

  @Get(':id')
  async findOne(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    try {
      return await this.ordersService.findOne(id, user);
    } catch (error) {
      handlePrismaError(error, 'fetch order');
    }
  }

  @Patch(':id/status')
  @Roles('SELLER')
  async updateStatus(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateOrderStatusDto,
  ) {
    try {
      return await this.ordersService.updateStatus(id, user.id, dto);
    } catch (error) {
      handlePrismaError(error, 'update order status');
    }
  }

  @Patch(':id/cancel')
  @Roles('CUSTOMER')
  async cancelOrder(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    try {
      return await this.ordersService.cancelOrder(id, user.id);
    } catch (error) {
      handlePrismaError(error, 'cancel order');
    }
  }
}
