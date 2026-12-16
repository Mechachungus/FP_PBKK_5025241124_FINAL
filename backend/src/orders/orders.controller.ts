import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { AuthUser } from '../auth/dto/jwt-payload.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { handlePrismaError } from '../common/prisma-error.handler';
import { CheckoutDto } from './dto/checkout.dto';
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
}
