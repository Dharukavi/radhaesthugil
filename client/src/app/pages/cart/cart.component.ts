import { Component, DestroyRef, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { DigiProduct, PlacedOrder } from '../../models';
import { CartService } from '../../services/cart.service';
import { StoreService, sized, titleCase } from '../../services/store.service';
import { WhatsappService } from '../../services/whatsapp.service';

type Step = 'cart' | 'checkout' | 'done';
type Field = 'name' | 'phone' | 'whatsapp' | 'email' | 'address' | 'city' | 'state' | 'postalCode' | 'country' | 'note';
const DETAILS_KEY = 'radhe-thugil-shopper-details';

/**
 * Cart and checkout following DigiSmartShoppe's storefront:
 * 1. Cart  2. Details (contact, address, payment)  3. Confirmation.
 * The order is placed in DigiSmartShoppe, which recomputes prices, stock and delivery.
 */
@Component({
  selector: 'rt-cart',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './cart.component.html',
})
export class CartComponent implements OnInit {
  readonly cart = inject(CartService);
  readonly store = inject(StoreService);
  readonly whatsapp = inject(WhatsappService);
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly step = signal<Step>('cart');
  readonly placing = signal(false);
  readonly checkoutError = signal('');
  readonly availabilityMessage = signal('');
  readonly placedOrder = signal<PlacedOrder | null>(null);
  readonly receiptUrl = signal('');
  private idempotencyKey = '';
  private lastDefaultCountry = '';

  readonly form = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(100)]],
    phone: ['', [Validators.required, Validators.pattern(/^[+()\d\s-]{7,30}$/)]],
    whatsapp: ['', [Validators.pattern(/^[+()\d\s-]{0,30}$/)]],
    email: ['', [Validators.email, Validators.maxLength(254)]],
    address: ['', [Validators.required, Validators.maxLength(300)]],
    city: ['', [Validators.required, Validators.maxLength(100)]],
    state: ['', [Validators.maxLength(100)]],
    postalCode: ['', [Validators.maxLength(20)]],
    country: ['', [Validators.maxLength(60)]],
    paymentMethod: ['COD' as 'COD' | 'MANUAL', [Validators.required]],
    note: ['', [Validators.maxLength(500)]],
    remember: [true],
    // Hidden from people; bots that fill every field are refused by DigiSmartShoppe.
    website: [''],
  });

  readonly entries = computed(() =>
    this.cart.lines().flatMap(line => {
      const product = this.store.product(line.productId);
      return product ? [{ line, product }] : [];
    }),
  );
  readonly itemCount = computed(() => this.entries().reduce((s, e) => s + e.line.quantity, 0));
  readonly subtotal = computed(() => this.entries().reduce((s, e) => s + e.product.price * e.line.quantity, 0));
  readonly delivery = computed(() => this.store.shippingFee(this.subtotal()));
  readonly total = computed(() => this.subtotal() + this.delivery());
  readonly freeLeft = computed(() => {
    const s = this.store.shipping();
    if (!s?.enabled || !s.freeShippingEnabled || s.method === 'free') return 0;
    return Math.max(0, s.freeShippingThreshold - this.subtotal());
  });

  readonly orderMessage = computed(() => {
    const st = this.store.store();
    if (!st) return '';
    if (!st.isActive) return 'This store is temporarily unavailable. Please check back later.';
    if (!st.settings.orders.acceptNewOrders) return 'This store is not accepting new orders right now.';
    if (!this.store.paymentOptions().length) return 'This store is not taking online orders right now. Please contact the store.';
    return '';
  });
  readonly canCheckout = computed(() => !!this.store.store() && !this.orderMessage() && !this.store.loading() && !this.store.error() && this.entries().length > 0);
  readonly confirmationLink = computed(() => {
    const order = this.placedOrder();
    return order && this.whatsapp.available() ? this.whatsapp.confirmationLink(order, this.receiptUrl()) : '';
  });

  constructor() {
    // Each time fresh store data arrives: reconcile the cart with current stock and set checkout defaults.
    effect(() => {
      const data = this.store.data();
      const loading = this.store.loading();
      if (data && !loading) untracked(() => this.applyStore());
    });
  }

  ngOnInit(): void {
    this.restoreDetails();
    this.store.load(true);
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(q => {
      if (this.step() === 'done') return;
      this.step.set(q.get('step') === 'checkout' && this.cart.lines().length ? 'checkout' : 'cart');
      if (this.step() === 'checkout') this.startCheckout(false);
    });
  }

  private applyStore(): void {
    const changes = this.cart.reconcile(this.store.products());
    const msgs: string[] = [];
    if (changes.removed) msgs.push(`${changes.removed} item${changes.removed === 1 ? ' was' : 's were'} removed because ${changes.removed === 1 ? 'it is' : 'they are'} no longer available`);
    if (changes.adjusted) msgs.push(`${changes.adjusted} item${changes.adjusted === 1 ? ' has' : 's have'} been adjusted to match current stock`);
    if (msgs.length) this.availabilityMessage.set(`${msgs.join('. ')}.`);

    // Delivery country starts from the chosen shopping country, otherwise the store's country.
    const market = this.store.markets().find(m => m.country === this.store.country());
    const defaultCountry = market?.name || titleCase(this.store.store()?.settings.regional?.country || this.store.store()?.country || '');
    const country = this.form.controls.country;
    if (!country.value || country.value === this.lastDefaultCountry) country.setValue(defaultCountry);
    this.lastDefaultCountry = defaultCountry;
    const payment = this.form.controls.paymentMethod;
    if (!this.store.paymentOptions().some(o => o.id === payment.value)) payment.setValue(this.store.paymentOptions()[0]?.id ?? 'COD');
  }

  thumb(p: DigiProduct): string { return sized(p.images?.[0]?.url, 200, 240); }

  startCheckout(updateUrl = true): void {
    if (!this.cart.lines().length) return;
    this.step.set('checkout');
    this.checkoutError.set('');
    if (!this.idempotencyKey) this.idempotencyKey = newKey();
    if (updateUrl) this.router.navigate([], { relativeTo: this.route, queryParams: { step: 'checkout' }, replaceUrl: true });
    scrollTop();
  }

  backToCart(): void {
    this.step.set('cart');
    this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
  }

  fieldError(name: Field): string {
    const c = this.form.controls[name];
    if (!c.touched || c.valid) return '';
    const required: Record<string, string> = { name: 'Please enter your name.', phone: 'Please enter a phone number.', address: 'Please enter your delivery address.', city: 'Please enter your city.' };
    if (c.errors?.['required']) return required[name] ?? 'This field is required.';
    if (c.errors?.['email']) return 'Please enter a valid email address.';
    if (c.errors?.['pattern']) return 'Please enter a valid phone number.';
    if (c.errors?.['maxlength']) return 'This is too long.';
    return '';
  }

  placeOrder(): void {
    if (this.placing()) return;
    this.checkoutError.set('');
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.checkoutError.set('Please check the highlighted fields.');
      return;
    }
    if (!this.canCheckout()) {
      this.checkoutError.set(this.orderMessage() || 'This order cannot be placed right now.');
      return;
    }
    const f = this.form.getRawValue();
    if (!this.idempotencyKey) this.idempotencyKey = newKey();
    this.placing.set(true);
    this.store.placeOrder({
      idempotencyKey: this.idempotencyKey,
      customer: { name: f.name.trim(), phone: f.phone.trim(), whatsapp: f.whatsapp.trim() || f.phone.trim(), email: f.email.trim() },
      shippingAddress: { address: f.address.trim(), city: f.city.trim(), state: f.state.trim(), postalCode: f.postalCode.trim(), country: f.country.trim() },
      items: this.entries().map(e => ({ productId: e.product._id, quantity: e.line.quantity, ...(e.line.size ? { size: e.line.size } : {}), productOptions: [] })),
      paymentMethod: f.paymentMethod,
      note: f.note.trim(),
      shoppingCountry: this.store.country(),
      website: f.website,
    }).subscribe({
      next: res => {
        this.placing.set(false);
        this.placedOrder.set(res.order);
        this.receiptUrl.set(res.receiptUrl ?? '');
        this.saveDetails();
        this.cart.clear();
        this.cart.drawerOpen.set(false);
        this.idempotencyKey = '';
        this.step.set('done');
        this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
        scrollTop();
      },
      error: err => {
        this.placing.set(false);
        const code = err?.error?.code;
        if (code === 'IDEMPOTENCY_CONFLICT') this.idempotencyKey = newKey();
        const message = err?.status === 429
          ? 'Too many attempts. Please wait a few minutes and try again.'
          : err?.error?.message || 'We couldn’t place your order. Please check your connection and try again.';
        this.checkoutError.set(message);
        if (code === 'INVENTORY_CONFLICT' || /available|stock/i.test(message)) this.store.load(true);
      },
    });
  }

  cartItemDetails(e: { line: { size: string; quantity: number }; product: DigiProduct }): string {
    return [e.line.size, `${this.store.formatPrice(e.product.price)} × ${e.line.quantity}`].filter(Boolean).join(' · ');
  }

  placedItemLabel(item: PlacedOrder['items'][number]): string {
    const extras = [item.size, ...(item.productOptions ?? []).map(o => o.value)].filter(Boolean);
    return `${item.name}${extras.length ? ' · ' + extras.join(' · ') : ''} × ${item.quantity}`;
  }

  private restoreDetails(): void {
    try {
      const saved = JSON.parse(localStorage.getItem(DETAILS_KEY) || 'null');
      if (!saved || typeof saved !== 'object') return;
      for (const key of ['name', 'phone', 'whatsapp', 'email', 'address', 'city', 'state', 'postalCode', 'country'] as const) {
        if (typeof saved[key] === 'string' && !this.form.controls[key].value) this.form.controls[key].setValue(saved[key].slice(0, 300));
      }
    } catch { /* saved details are a convenience only */ }
  }

  private saveDetails(): void {
    const f = this.form.getRawValue();
    try {
      if (!f.remember) { localStorage.removeItem(DETAILS_KEY); return; }
      const { name, phone, whatsapp, email, address, city, state, postalCode, country } = f;
      localStorage.setItem(DETAILS_KEY, JSON.stringify({ name, phone, whatsapp, email, address, city, state, postalCode, country }));
    } catch { /* storage unavailable */ }
  }
}

function newKey(): string {
  const random = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36);
  return ('web_' + random).replace(/[^A-Za-z0-9_-]/g, '').padEnd(20, '0').slice(0, 64);
}

function scrollTop(): void {
  setTimeout(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
}
