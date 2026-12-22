// Mirrors couponDiscount in DigiSmartShoppe (apps/api/src/utils/coupons.js),
// so the cart shows the total DigiSmartShoppe saves on the order. The
// discount comes off the items before delivery and tax.
import { StorefrontCoupon } from '../models';

const money = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export function couponDiscount(coupon: Pick<StorefrontCoupon, 'type' | 'value' | 'maxDiscount'>, subtotal: number): number {
  const base = Math.max(0, Number(subtotal) || 0);
  let discount = coupon.type === 'percentage' ? (base * Number(coupon.value)) / 100 : Number(coupon.value);
  if (coupon.type === 'percentage' && coupon.maxDiscount) discount = Math.min(discount, Number(coupon.maxDiscount));
  return money(Math.min(Math.max(discount, 0), base));
}

/** Splits a discount over lines in proportion to their amounts, to the cent. */
export function allocateDiscount(amounts: number[], discount: number): number[] {
  const total = amounts.reduce((sum, amount) => sum + amount, 0);
  if (!(discount > 0) || !(total > 0)) return amounts.map(() => 0);
  let remaining = money(Math.min(discount, total));
  const lastIndex = amounts.reduce((last, amount, index) => (amount > 0 ? index : last), -1);
  return amounts.map((amount, index) => {
    if (!(amount > 0)) return 0;
    const share = index === lastIndex ? remaining : Math.min(money((discount * amount) / total), amount, remaining);
    remaining = money(remaining - share);
    return share;
  });
}

/** "10% off (up to ₹50)" or "₹100 off". */
export function couponLabel(coupon: Pick<StorefrontCoupon, 'type' | 'value' | 'maxDiscount'>, format: (amount: number) => string): string {
  if (coupon.type === 'fixed') return `${format(coupon.value)} off`;
  return `${coupon.value}% off${coupon.maxDiscount ? ` (up to ${format(coupon.maxDiscount)})` : ''}`;
}
