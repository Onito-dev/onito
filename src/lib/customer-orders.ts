import type { Order } from "../types";

/** Cancelled orders are archived for operators, outside the customer's panel. */
export function isCustomerOrderVisible(order: Pick<Order, "orderStatus">): boolean {
  return order.orderStatus !== "cancelled";
}

export function canPayOrder(order: Pick<Order, "orderStatus" | "paymentStatus"> & Partial<Pick<Order, "paymentMethod">>): boolean {
  return !['torob_pay', 'digipay'].includes(order.paymentMethod ?? '') && isCustomerOrderVisible(order) &&
    order.orderStatus !== "refunded" && order.paymentStatus !== "refunded";
}
