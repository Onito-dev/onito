import { BadRequestException } from "@nestjs/common";

/** Payment state can remain pending after cancellation; the lifecycle wins. */
export function assertOrderAcceptsPayment(order: {
  orderStatus: string;
  paymentStatus?: string;
  parentOrderId?: string | null;
}): void {
  if (order.parentOrderId) {
    throw new BadRequestException("پرداخت قسط باید از برنامه اقساط سفارش اصلی انجام شود.");
  }
  if (order.orderStatus === "cancelled") {
    throw new BadRequestException("سفارش لغو شده است و امکان پرداخت یا تأیید پرداخت ندارد.");
  }
  if (order.orderStatus === "refunded" || order.paymentStatus === "refunded") {
    throw new BadRequestException("سفارش مسترد شده است و امکان پرداخت مجدد ندارد.");
  }
}
