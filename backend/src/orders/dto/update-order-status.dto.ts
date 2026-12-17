import { IsIn } from 'class-validator';
import { ORDER_STATUSES, OrderStatus } from '../orders.constants';

export class UpdateOrderStatusDto {
  @IsIn(ORDER_STATUSES, {
    message: `status must be one of: ${ORDER_STATUSES.join(', ')}`,
  })
  status: OrderStatus;
}
