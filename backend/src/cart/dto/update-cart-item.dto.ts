import { Type } from 'class-transformer';
import { IsInt, Min } from 'class-validator';

export class UpdateCartItemDto {
  @Type(() => Number)
  @IsInt({ message: 'quantity must be a whole integer' })
  @Min(1, { message: 'quantity must be at least 1' })
  quantity: number;
}
