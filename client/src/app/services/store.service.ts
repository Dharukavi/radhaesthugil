import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { DigiProduct, OrderRequest, OrderResponse, PackageDimensions, PaymentMethod, Receipt, StorefrontData, TrackOrderResponse, CouponCheckResponse } from '../models';
import { ShippingSpeed, availableSpeeds, calculatePerKgShipping, calculateWeightShippingFee, orderWeight } from '../utils/shipping';
import { freeShippingSummary, freeShippingThresholdFor, storefrontFreeShipping } from '../utils/free-shipping';

import { ShopCategory, buildCategories, categoryLink, categoryTrail } from '../utils/categories';
import { AGE_RANGES, COLLECTIONS, CollectionKey, isClearance, newArrivalIds, productAgeKeys } from '../utils/collections';

export type { ShopCategory } from '../utils/categories';

/** What delivery costs for a cart, worked out the same way as DigiSmartShoppe's cart. */
export interface DeliveryQuote {
  fee: number;
  /** Text for the summary's Delivery row. */
  label: string;
  /** Blocks checkout: a product has no weight, or rates aren't set for this destination. */
  blockingError: string;
  /** Per-kg shipping: the shopper still has to pick a state, or the store doesn't deliver there. */
  stateError: string;
  perKg: boolean;
  speeds: ShippingSpeed[];
  speed: ShippingSpeed;
}

export interface DeliveryInput {
  lines: { weightKg: number | null; dimensionsCm: PackageDimensions | null; quantity: number }[];
  subtotal: number;
  state?: string;
  postalCode?: string;
  speed?: ShippingSpeed;
  paymentMethod?: string;
  /** Before the address step the per-kg charge reads "Calculated at checkout". */
  atCheckout?: boolean;
}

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
    if (s?.enabled && s.method === 'flat-rate' && s.fee > 0) items.push(`Flat ${this.formatPrice(s.fee)} delivery`);
    if (s?.enabled && (s.method === 'per-kg' || s.method === 'weight-based')) items.push('Delivery charged by weight');
    const free = s?.enabled && s.method !== 'free' ? this.freeShippingSummary() : '';
    if (free) items.push(`Free delivery ${free}`);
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

  /** Category tree in the seller's order (parents before their subcategories), with product counts. */
  readonly categories = computed<ShopCategory[]>(() => buildCategories(this.data()?.categories, this.products()));
  readonly topCategories = computed(() => this.categories().filter(c => !c.parent));

  /** New arrivals (products come from DigiSmartShoppe newest first). */
  readonly newArrivalIds = computed(() => newArrivalIds(this.products()));
  /** Whether a product belongs to a collection (Offers, New arrivals, Clearance). */
  inCollection(p: DigiProduct, key: CollectionKey | string): boolean {
    if (key === 'offers') return discountPercent(p) > 0;
    if (key === 'new') return this.newArrivalIds().has(p._id);
    if (key === 'clearance') return isClearance(p);
    return true;
  }
  /** Collections with their products, for the home banners and shop links. */
  readonly collections = computed(() =>
    COLLECTIONS.map(c => ({ ...c, products: this.products().filter(p => this.inCollection(p, c.key)) })),
  );
  /** Baby age ranges that have products, with a photo for each. */
  readonly ageRanges = computed(() =>
    AGE_RANGES.map(r => {
      const products = this.products().filter(p => productAgeKeys(p).includes(r.key));
      return { ...r, count: products.length, image: products.find(p => p.images?.length)?.images[0].url ?? '' };
    }).filter(r => r.count > 0),
  );
  /** Label shown on a product card: Clearance, then New (the discount badge is separate). */
  productLabel(p: DigiProduct): string {
    if (isClearance(p)) return 'Clearance';
    if (this.newArrivalIds().has(p._id)) return 'New';
    return '';
  }

  /**
   * Collapsible category lists (header panel and shop sidebar): subcategories stay
   * hidden until their parent is opened. Shared, so both lists stay in step.
   */
  readonly expandedCategories = signal<ReadonlySet<string>>(new Set());
  /** Ids of categories that have subcategories. */
  readonly parentCategoryIds = computed(() => new Set(this.categories().map(c => c.parent).filter((id): id is string => !!id)));
  /** Categories to list: top level, plus subcategories whose parents are all opened. */
  readonly visibleCategories = computed(() => {
    const byId = new Map(this.categories().map(c => [c._id, c]));
    const open = this.expandedCategories();
    return this.categories().filter(c => {
      for (let p = c.parent ? byId.get(c.parent) : undefined; p; p = p.parent ? byId.get(p.parent) : undefined) if (!open.has(p._id)) return false;
      return true;
    });
  });
  hasSubcategories(id: string): boolean { return this.parentCategoryIds().has(id); }
  isCategoryOpen(id: string): boolean { return this.expandedCategories().has(id); }
  toggleCategory(id: string): void {
    const next = new Set(this.expandedCategories());
    if (next.has(id)) next.delete(id); else next.add(id);
    this.expandedCategories.set(next);
  }
  /** Opens a category and its parents, so it and its subcategories show in the lists. */
  revealCategory(id: string | undefined): void {
    const parents = this.categoryTrail(id).map(c => c._id);
    if (parents.every(p => this.expandedCategories().has(p))) return;
    this.expandedCategories.set(new Set([...this.expandedCategories(), ...parents]));
  }

  /** Clean link for a category page, e.g. ['/shop', 'c', 'kids-diaper', 'reusable-cotton-diaper']. */
  categoryLink(id: string | undefined): string[] {
    return categoryLink(this.categories(), id);
  }

  /** The category and its ancestors, top level first (for breadcrumbs). */
  categoryTrail(id: string | undefined): ShopCategory[] {
    return categoryTrail(this.categories(), id);
  }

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

  /** Checks a coupon code against the seller's rules (DigiSmartShoppe). */
  checkCoupon(code: string, subtotal: number, phone?: string): Observable<CouponCheckResponse> {
    const country = this.country();
    return this.http.post<CouponCheckResponse>('/api/storefront/coupon', { code, subtotal, ...(phone ? { phone } : {}), ...(country ? { shoppingCountry: country } : {}) });
  }

  /** Looks up an order by its number and the phone used at checkout (DigiSmartShoppe). */
  trackOrder(orderNumber: string, phone: string): Observable<TrackOrderResponse> {
    return this.http.post<TrackOrderResponse>('/api/storefront/orders/track', { orderNumber, phone });
  }

  setCountry(country: string): void {
    this.country.set(country);
    try { localStorage.setItem(this.countryKey, country); } catch { /* storage unavailable */ }
    this.load(true);
  }

  product(id: string): DigiProduct | undefined {
    return this.products().find(p => p._id === id);
  }

  /** Loads a placed order's receipt from its private link token. */
  receipt(token: string): Observable<{ success: boolean; receipt: Receipt }> {
    return this.http.get<{ success: boolean; receipt: Receipt }>(`/api/receipts/${encodeURIComponent(token)}`);
  }

  /** States to choose from with per-kg shipping; null means free text (as in DigiSmartShoppe). */
  shippingStates(): string[] | null {
    const s = this.shipping();
    const rate = s?.enabled && s.method === 'per-kg' ? s.stateRate : null;
    if (!rate) return null;
    if (!rate.otherStates) return rate.states.map(state => state.name);
    return s?.stateRegions?.length ? s.stateRegions : null;
  }

  /** Free shipping for the shopper's country: a threshold and per-state thresholds. */
  readonly freeShippingRule = computed(() => storefrontFreeShipping(this.shipping()));
  /** "over ₹999" (or "..., depending on your state") for banners and product pages. */
  readonly freeShippingSummary = computed(() => freeShippingSummary(this.freeShippingRule(), value => this.formatPrice(value)));
  /** Order amount from which delivery to this state is free; null when it never is. */
  freeShippingThreshold(state?: string | null): number | null {
    return freeShippingThresholdFor(this.freeShippingRule(), state);
  }

  /** Delivery charge with DigiSmartShoppe's rules: free, flat rate, weight tiers or rate per kg by state. */
  delivery(input: DeliveryInput): DeliveryQuote {
    const s = this.shipping();
    const threshold = this.freeShippingThreshold(input.state);
    const free = threshold !== null && input.subtotal >= threshold;
    const quote: DeliveryQuote = { fee: 0, label: 'Free', blockingError: '', stateError: '', perKg: false, speeds: ['standard'], speed: 'standard' };
    if (!s || !s.enabled || s.method === 'free') return quote;
    const missingWeight = input.lines.some(l => !Number.isFinite(l.weightKg) || (l.weightKg ?? 0) <= 0);
    const weightError = 'A product is missing its shipping weight. Contact the store before placing this order.';
    const rateError = 'Shipping rates are not configured for this destination. Contact the store before placing this order.';

    if (s.method === 'per-kg') {
      quote.perKg = true;
      if (input.lines.length && missingWeight) quote.blockingError = weightError;
      else if (input.lines.length && !s.stateRate) quote.blockingError = rateError;
      quote.speeds = availableSpeeds(s.stateRate, input.state ?? '');
      quote.speed = input.speed && quote.speeds.includes(input.speed) ? input.speed : 'standard';
      const weight = orderWeight(input.lines, s.stateRate?.volumetricDivisor ?? 0);
      const result = calculatePerKgShipping({
        rate: s.stateRate,
        state: input.state ?? '',
        postalCode: input.postalCode ?? '',
        weightKg: weight.weightKg,
        volumetricKg: weight.volumetricKg,
        speed: quote.speed,
        subtotal: input.subtotal,
        paymentMethod: input.paymentMethod ?? '',
        freeShipping: free,
      });
      // DigiSmartShoppe checks the state on the order, so ask for it before quoting.
      if (!(input.state ?? '').trim() && !quote.blockingError) {
        quote.stateError = 'Select a state to calculate shipping.';
        quote.label = input.atCheckout ? 'Choose a state' : 'Calculated at checkout';
        return quote;
      }
      if (result.error !== undefined) {
        if (!quote.blockingError) quote.stateError = result.error;
        quote.label = input.atCheckout ? 'Choose a state' : 'Calculated at checkout';
        return quote;
      }
      quote.fee = result.fee;
    } else if (free) {
      return quote;
    } else if (s.method === 'weight-based') {
      const total = input.lines.reduce((sum, l) => sum + (l.weightKg ?? 0) * l.quantity, 0);
      const fee = calculateWeightShippingFee(total, s.weightTiers);
      if (input.lines.length && missingWeight) quote.blockingError = weightError;
      else if (input.lines.length && fee === null) quote.blockingError = rateError;
      quote.fee = fee ?? 0;
    } else {
      quote.fee = s.fee;
    }
    quote.label = quote.fee ? this.formatPrice(quote.fee) : 'Free';
    return quote;
  }

  formatPrice(amount: number): string {
    return new Intl.NumberFormat(this.locale(), { style: 'currency', currency: this.currency(), minimumFractionDigits: Number.isInteger(amount) ? 0 : 2, maximumFractionDigits: Number.isInteger(amount) ? 0 : 2 }).format(amount);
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
  if (p.variantsEnabled && p.variants?.length) return p.variants.some(v => v.isAvailable && v.stockQuantity > 0);
  return p.sizesEnabled ? p.sizes.some(s => s.isAvailable && s.stockQuantity > 0) : p.stockQuantity > 0;
}

export function discountPercent(p: DigiProduct): number {
  return p.compareAtPrice && p.compareAtPrice > p.price ? Math.round(((p.compareAtPrice - p.price) / p.compareAtPrice) * 100) : 0;
}

/** Variant products whose variants differ in price are listed as "From …". */
export function variesInPrice(p: DigiProduct): boolean {
  return !!p.variantsEnabled && new Set((p.variants ?? []).map(v => v.price)).size > 1;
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
