import {
  BadRequestException,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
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
import { WeeklyReportService } from '../mail/weekly-report.service';
import { DashboardService, TrendPeriod } from './dashboard.service';

const VALID_PERIODS: TrendPeriod[] = ['daily', 'weekly', 'monthly'];

@Controller('dashboard')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SELLER')
export class DashboardController {
  constructor(
    private readonly dashboardService: DashboardService,
    private readonly weeklyReportService: WeeklyReportService,
  ) {}

  @Get('summary')
  async getSummary(@CurrentUser() user: AuthUser) {
    try {
      return await this.dashboardService.getSummary(user.id);
    } catch (error) {
      handlePrismaError(error, 'load dashboard summary');
    }
  }

  @Get('trends')
  async getTrends(
    @CurrentUser() user: AuthUser,
    @Query('period') period?: string,
  ) {
    const selected: TrendPeriod = (period as TrendPeriod) || 'daily';
    if (!VALID_PERIODS.includes(selected)) {
      throw new BadRequestException(
        'period must be daily, weekly, or monthly',
      );
    }

    try {
      return await this.dashboardService.getTrends(user.id, selected);
    } catch (error) {
      handlePrismaError(error, 'load sales trends');
    }
  }

  @Get('top-products')
  async getTopProducts(@CurrentUser() user: AuthUser) {
    try {
      return await this.dashboardService.getTopProducts(user.id);
    } catch (error) {
      handlePrismaError(error, 'load top products');
    }
  }

  @Get('low-stock')
  async getLowStock(@CurrentUser() user: AuthUser) {
    try {
      return await this.dashboardService.getLowStock(user.id);
    } catch (error) {
      handlePrismaError(error, 'load low stock alerts');
    }
  }

  @Get('status-breakdown')
  async getStatusBreakdown(@CurrentUser() user: AuthUser) {
    try {
      return await this.dashboardService.getStatusBreakdown(user.id);
    } catch (error) {
      handlePrismaError(error, 'load order status breakdown');
    }
  }

  @Post('reports/weekly')
  @HttpCode(HttpStatus.OK)
  async triggerWeeklyReport(@CurrentUser() user: AuthUser) {
    try {
      return await this.weeklyReportService.sendWeeklyReportForSeller(user.id);
    } catch (error) {
      handlePrismaError(error, 'send weekly sales report');
    }
  }
}
