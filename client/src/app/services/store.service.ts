import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { DigiCategory, DigiProduct, OrderRequest, OrderResponse, PaymentMethod, StorefrontData } from '../models';

export type ShopCategory = DigiCategory & { slug: string; image: string; count: number };

/**
 * Single source of truth for the DigiSmartShoppe storefront.
 * Everything the site shows (catalogue, categories, prices, shipping, contact,
 * order switches) is read from the store's public storefront feed.
 */
@Injectable({ providedIn: 'root' })
export class StoreService {
  private readonly http = inject(HttpClient);
  private readonly countryKey = 'radhe-thugil-country';

  readonly data = signal<StorefrontData | null>(null);
  readonly loading = signal(false);
  readonly error = signal(false);
  readonly country = signal(this.readCountry());

  readonly store = computed(() => this.data()?.store ?? null);
  readonly storeName = computed(() => this.store()?.storeName || 'Radhe’s Thugil');
  readonly currency = computed(() => this.store()?.settings.regional?.currency || 'INR');
  readonly locale = computed(() => (this.currency() === 'INR' ? 'en-IN' : 'en-AE'));
  readonly markets = computed(() => this.store()?.settings.storefront.markets ?? []);
  readonly canOrder = computed(() => !!this.store()?.isActive && !!this.store()?.settings.orders.acceptNewOrders);
  /** Payment options offered at checkout, from the store's DigiSmartShoppe payment settings. */
  readonly paymentOptions = computed<{ id: PaymentMethod; label: string; detail: string }[]>(() => {
    const payments = this.store()?.settings.payments;
    const cod = { id: 'COD' as const, label: 'Cash on delivery', detail: 'Pay when your order arrives.' };
    // Older API responses don't list payment options: offer cash on delivery.
    if (!payments) return [cod];
    const options: { id: PaymentMethod; label: string; detail: string }[] = [];
    if (payments.cashOnDelivery) options.push(cod);
    if (payments.manualPayment) options.push({ id: 'MANUAL', label: 'Bank transfer / other', detail: 'The store sends payment details when confirming your order.' });
    return options;
  });
  readonly showWhatsApp = computed(() => this.store()?.settings.storefront.showWhatsAppButton !== false);
  readonly shipping = computed(() => this.store()?.settings.shipping ?? null);
  readonly instagram = computed(() => this.store()?.settings.social?.['instagramUrl'] || '');
  readonly facebook = computed(() => this.store()?.settings.social?.['facebookUrl'] || '');
  readonly email = computed(() => this.store()?.contact?.email || '');
  readonly phone = computed(() => this.store()?.contact?.phone || '');
  readonly city = computed(() => {
    const s = this.store();
    return [s?.city, s?.state].filter(Boolean).map(v => titleCase(v!)).join(', ');
  });

  /** Store highlights for the scrolling strip, built from DigiSmartShoppe settings. */
  readonly highlights = computed(() => {
    const items: string[] = [];
    const s = this.shipping();
    if (s?.enabled && s.method !== 'free' && s.fee > 0) items.push(`Flat ${this.formatPrice(s.fee)} delivery`);
    if (s?.enabled && s.freeShippingEnabled && s.freeShippingThreshold > 0) items.push(`Free delivery over ${this.formatPrice(s.freeShippingThreshold)}`);
    if (s && (!s.enabled || s.method === 'free')) items.push('Free delivery');
    items.push('Orders confirmed on WhatsApp', '100% cotton muslin', 'Gentle on delicate skin');
    if (this.city()) items.push(`Made with love in ${this.city()}`);
    return items;
  });

  readonly products = computed<DigiProduct[]>(() => {
    const d = this.data();
    if (!d) return [];
    const showSoldOut = d.store.settings.storefront.showOutOfStockProducts ?? true;
    return d.products.filter(p => p.isPublished && (showSoldOut || inStock(p)));
  });

  readonly categories = computed<ShopCategory[]>(() => {
    const map = new Map<string, ShopCategory>();
    for (const p of this.products()) {
      if (!p.category?._id) continue;
      const existing = map.get(p.category._id);
      if (existing) existing.count++;
      else map.set(p.category._id, { ...p.category, slug: p.category.slug || slugify(p.category.name), image: p.images?.[0]?.url ?? '', count: 1 });
    }
    return [...map.values()];
  });

  private loaded = false;

  /** Loads the storefront once; pass force to refresh (e.g. after a country change). */
  load(force = false): void {
    if ((this.loaded || this.loading()) && !force) return;
    this.loading.set(true);
    const country = this.country();
    this.http.get<StorefrontData>('/api/storefront', { params: country ? { country } : {} }).subscribe({
      next: data => {
        this.data.set(data);
        this.loaded = true;
        this.loading.set(false);
        this.error.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.error.set(true);
      },
    });
  }

  /** Places the order through DigiSmartShoppe's public checkout. */
  placeOrder(order: OrderRequest): Observable<OrderResponse> {
    return this.http.post<OrderResponse>('/api/storefront/orders', order);
  }

  setCountry(country: string): void {
    this.country.set(country);
    try { localStorage.setItem(this.countryKey, country); } catch { /* storage unavailable */ }
    this.load(true);
  }

  product(id: string): DigiProduct | undefined {
    return this.products().find(p => p._id === id);
  }

  /** Shipping fee using the same rules as DigiSmartShoppe's own cart. */
  shippingFee(subtotal: number): number {
    const s = this.shipping();
    if (!s || !s.enabled || s.method === 'free' || (s.freeShippingEnabled && subtotal >= s.freeShippingThreshold)) return 0;
    return s.fee;
  }

  formatPrice(amount: number): string {
    return new Intl.NumberFormat(this.locale(), { style: 'currency', currency: this.currency(), maximumFractionDigits: 0 }).format(amount);
  }

  /** Price format used in WhatsApp messages, matching DigiSmartShoppe (e.g. "INR 150.00"). */
  formatMoney(amount: number): string {
    return `${this.currency()} ${amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  private readCountry(): string {
    try { return localStorage.getItem(this.countryKey) ?? ''; } catch { return ''; }
  }
}

export function inStock(p: DigiProduct): boolean {
  if (!p.isAvailable) return false;
  return p.sizesEnabled ? p.sizes.some(s => s.isAvailable && s.stockQuantity > 0) : p.stockQuantity > 0;
}

export function discountPercent(p: DigiProduct): number {
  return p.compareAtPrice && p.compareAtPrice > p.price ? Math.round(((p.compareAtPrice - p.price) / p.compareAtPrice) * 100) : 0;
}

export function slugify(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export function titleCase(value: string): string {
  return value.toLowerCase().replace(/(^|\s)\S/g, c => c.toUpperCase());
}

/** Requests a resized, auto-format version of Cloudinary images; other URLs are returned unchanged. */
export function sized(url: string | undefined, width: number, height?: number): string {
  if (!url) return 'assets/muslin-clothing.jpeg';
  if (!/res\.cloudinary\.com\/.+\/image\/upload\//.test(url)) return url;
  // c_limit only shrinks the image, it never crops, so text in product photos stays visible.
  const t = `c_limit,w_${width},h_${height ?? width * 2},f_auto,q_auto`;
  return url.replace('/image/upload/', `/image/upload/${t}/`);
}
