import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { AuthGuard } from '../common/guards/auth.guard';
import { CurrentUser, AuthUser } from '../common/decorators/current-user.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { TorobPayService } from './torob-pay.service';
import { gatewayQuoteSchema } from '../payments/product-gateway-pricing';
@Controller('v1/payments/torob-pay')
export class TorobPayController {
  constructor(private readonly torobPay: TorobPayService) {}
  @Post('eligible')
  async eligible(@Body(new ZodValidationPipe(gatewayQuoteSchema)) body: z.infer<typeof gatewayQuoteSchema>) {
    return { success: true, data: await this.torobPay.eligible(body.goodsToman, body.shippingToman, body.discountToman, body.items) };
  }
  // Public provider callback: all supplied state/amount fields are untrusted.
  @Post('callback')
  async callback(@Body(new ZodValidationPipe(z.object({ transactionId: z.string().uuid() }))) body: { transactionId: string }) {
    return { success: true, data: await this.torobPay.callback(body.transactionId) };
  }
  @Post(':orderId/start')
  @UseGuards(AuthGuard)
  async start(@Param('orderId', new ZodValidationPipe(z.string().uuid())) id: string, @CurrentUser() user: AuthUser) {
    return { success: true, data: await this.torobPay.start(id, user.id) };
  }
  @Get(':orderId/status')
  @UseGuards(AuthGuard)
  async status(@Param('orderId', new ZodValidationPipe(z.string().uuid())) id: string, @CurrentUser() user: AuthUser) {
    return { success: true, data: await this.torobPay.status(id, user.id) };
  }
}
