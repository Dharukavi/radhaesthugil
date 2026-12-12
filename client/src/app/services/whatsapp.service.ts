import { Injectable, computed, inject } from '@angular/core';
import { DigiProduct, PlacedOrder } from '../models';
import { StoreService } from './store.service';

export interface OrderEntry { product: DigiProduct; quantity: number; size: string }

/** Builds WhatsApp links the same way DigiSmartShoppe's own storefront does. */
@Injectable({ providedIn: 'root' })
export class WhatsappService {
  private readonly store = inject(StoreService);

  readonly number = computed(() => normalisePhone(this.store.store()?.whatsappNumber, this.store.store()?.country));
  readonly available = computed(() => !!this.number() && this.store.showWhatsApp());

  link(message: string): string {
    const n = this.number();
    return n ? `https://wa.me/${n}?text=${encodeURIComponent(message)}` : '';
  }

  generalLink(): string {
    return this.link(`Hello ${this.store.storeName()}, I would like to know more about your products.`);
  }

  customLink(): string {
    return this.link(`Hello ${this.store.storeName()}! I would like to ask about a custom piece. Here is my idea: `);
  }

  /** Same message as DigiSmartShoppe's "Order via WhatsApp" button on a product page. */
  productLink(product: DigiProduct, size = '', quantity = 1): string {
    const name = this.store.storeName();
    return this.link(`Hello ${name}, I would like to order:\n${product.name}${size ? ` (Size: ${size})` : ''} × ${quantity}\nTotal: ${this.store.formatMoney(product.price * quantity)}\nStore: ${name}`);
  }

  /** Same message as DigiSmartShoppe's "Place Order on WhatsApp" button on the cart page. */
  orderLink(entries: OrderEntry[]): string {
    const f = (n: number) => this.store.formatMoney(n);
    const subtotal = entries.reduce((s, e) => s + e.product.price * e.quantity, 0);
    const delivery = this.store.shippingFee(subtotal);
    const market = this.store.markets().find(m => m.country === this.store.country());
    const lines = [`Hello ${this.store.storeName()}!`, 'I would like to place an order.'];
    if (market) lines.push(`Shopping country: ${market.name} (${market.currency})`);
    lines.push('', 'Order Details', '--------------------');
    entries.forEach((e, i) => {
      lines.push(`${i + 1}. ${e.product.name}`);
      if (e.size) lines.push(`   Size: ${e.size}`);
      lines.push(`   Quantity: ${e.quantity}`, `   Price: ${f(e.product.price)}`, `   Subtotal: ${f(e.product.price * e.quantity)}`, '');
    });
    lines.push('--------------------', `Delivery: ${f(delivery)}`, `Total: ${f(subtotal + delivery)}`, `Store: ${this.store.storeName()}`, '', 'Please confirm availability and delivery details.');
    return this.link(lines.join('\n'));
  }

  /** WhatsApp message sent from the order confirmation, same receipt text as DigiSmartShoppe. */
  confirmationLink(order: PlacedOrder, receiptUrl = ''): string {
    const name = this.store.storeName();
    const f = (n: number) => this.store.formatMoney(n);
    const date = order.createdAt ? new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(order.createdAt)) : '';
    const lines = [`Hello ${name}! I just placed this order on your website.`, '', `*${name} — Receipt*`, `Order: ${order.orderNumber}`];
    if (date) lines.push(`Date: ${date}`);
    if (order.customer?.name) lines.push(`Customer: ${order.customer.name}`);
    lines.push('', '*Items*');
    order.items.forEach((item, i) => {
      const extras = [item.size ? `Size ${item.size}` : '', ...(item.productOptions ?? []).map(o => `${o.name}: ${o.value}`)].filter(Boolean).join(', ');
      lines.push(`${i + 1}. ${item.name}${extras ? ` (${extras})` : ''}`, `   ${item.quantity} × ${f(item.price)} = ${f(item.subtotal)}`);
    });
    lines.push('', `Subtotal: ${f(order.subtotal)}`, `Delivery: ${order.shippingFee ? f(order.shippingFee) : 'Free'}`, `*Total: ${f(order.total)}*`);
    lines.push(`Payment: ${order.paymentMethod === 'COD' ? 'Cash on delivery' : order.paymentMethod === 'MANUAL' ? 'Bank transfer / other' : order.paymentMethod}`);
    if (receiptUrl) lines.push('', `View or print your receipt: ${receiptUrl}`);
    lines.push('', 'Please confirm my order. Thank you!');
    return this.link(lines.join('\n'));
  }
}

/** Digits only, with the country code added for 10-digit Indian numbers (wa.me needs it). */
export function normalisePhone(value?: string, country?: string): string {
  let digits = (value ?? '').replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  const c = (country ?? '').trim().toLowerCase();
  if ((c === 'india' || c === 'in') && digits.length === 10) digits = `91${digits}`;
  if ((c === 'india' || c === 'in') && digits.length === 11 && digits.startsWith('0')) digits = `91${digits.slice(1)}`;
  if (c === 'uae' && digits.startsWith('0')) digits = `971${digits.slice(1)}`;
  return digits.length >= 7 && digits.length <= 15 ? digits : '';
}
