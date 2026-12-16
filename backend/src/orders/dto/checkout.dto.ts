import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { sanitizeText } from '../../common/sanitize.util';

export class CheckoutDto {
  @Transform(({ value }) => sanitizeText(value, true))
  @IsString()
  @MinLength(10, { message: 'Shipping address must be at least 10 characters' })
  @MaxLength(500)
  shippingAddress: string;
}
