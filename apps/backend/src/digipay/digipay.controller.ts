import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { AuthGuard } from '../common/guards/auth.guard';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { DigipayService, type DigipayCallback } from './digipay.service';

const quoteSchema = z.object({ goodsToman: z.number().int().nonnegative().max(1000000000), shippingToman: z.number().int().nonnegative().max(1000000000), discountToman: z.number().int().nonnegative().max(1000000000) }).refine(b => b.discountToman <= b.goodsToman + b.shippingToman);
export const digipayCallbackSchema = z.object({
  purchaseId: z.string().uuid(), state: z.string().regex(/^[a-f0-9]{64}$/),
  providerId: z.string().max(100).optional(), trackingCode: z.string().min(1).max(128).optional(),
  amount: z.coerce.number().int().nonnegative().safe().optional(),
  type: z.coerce.number().refine(n => [5, 11, 13, 24].includes(n)).optional(), result: z.enum(['SUCCESS', 'FAILURE']).optional(),
});
@Controller('v1/payments/digipay')
export class DigipayController {
  constructor(private readonly digipay: DigipayService) {}
  @Post('quote')
  async quote(@Body(new ZodValidationPipe(quoteSchema)) body: z.infer<typeof quoteSchema>) {
    return { success: true, data: await this.digipay.quote(body.goodsToman, body.shippingToman, body.discountToman) };
  }
  @Post('callback')
  async callback(@Body(new ZodValidationPipe(digipayCallbackSchema)) body: DigipayCallback) {
    return { success: true, data: await this.digipay.callback(body) };
  }
  @Post(':orderId/start')
  @UseGuards(AuthGuard)
  async start(@Param('orderId', new ZodValidationPipe(z.string().uuid())) id: string, @CurrentUser() user: AuthUser) {
    return { success: true, data: await this.digipay.start(id, user.id) };
  }
  @Get(':orderId/status')
  @UseGuards(AuthGuard)
  async status(@Param('orderId', new ZodValidationPipe(z.string().uuid())) id: string, @CurrentUser() user: AuthUser) {
    return { success: true, data: await this.digipay.status(id, user.id) };
  }
}
