import { products } from '../catalog-data';
import type { DemoCart, Shipping } from './cart-context';
export function priceCart(cart: DemoCart, coupon = false, shipping?: Shipping, installment = false, wallet = false) {
  const lines = products.filter(p => cart[p.id] > 0).map(product => ({ product, quantity: Math.min(5, Math.max(1, Math.trunc(cart[product.id]))) }));
  const subtotal = lines.reduce((sum, line) => sum + line.product.price * line.quantity, 0);
  const original = lines.reduce((sum, line) => sum + Math.max(line.product.price, line.product.old) * line.quantity, 0);
  const voucher = coupon ? Math.min(100000, subtotal) : 0;
  const goods = subtotal - voucher;
  const delivery = lines.length && shipping ? shipping === 'express' ? 125000 : 75000 : 0;
  const first = installment ? Math.ceil(goods / 3) : goods;
  const second = installment ? Math.floor((goods - first) / 2) : 0;
  const third = installment ? goods - first - second : 0;
  const walletUsed = wallet ? Math.min(250000, first + delivery) : 0;
  return { lines, count: lines.reduce((sum, line) => sum + line.quantity, 0), subtotal, original, discount: original - subtotal, voucher, goods, delivery, total: goods + delivery, stages: [first, second, third], remaining: second + third, walletUsed, today: first + delivery - walletUsed, cashback: Math.round(goods * .05) };
}
