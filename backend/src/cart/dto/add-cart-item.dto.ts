import { Type } from 'class-transformer';
import { IsInt, IsString, Min, MinLength } from 'class-validator';

export class AddCartItemDto {
  @IsString()
  @MinLength(1)
  productId: string;

  @Type(() => Number)
  @IsInt({ message: 'quantity must be a whole integer' })
  @Min(1, { message: 'quantity must be at least 1' })
  quantity: number;
}
