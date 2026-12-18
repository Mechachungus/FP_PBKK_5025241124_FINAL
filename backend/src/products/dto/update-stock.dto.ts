import { Type } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, Min } from 'class-validator';

export class UpdateStockDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'stock must be a whole integer' })
  @Min(0, { message: 'stock cannot be negative' })
  stock?: number;

  @IsOptional()
  @IsBoolean()
  isAvailable?: boolean;
}
