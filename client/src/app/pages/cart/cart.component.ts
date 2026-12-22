import { Component, DestroyRef, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { PaymentMethod, PlacedOrder, StorefrontCoupon } from '../../models';
import { CartEntry, CartService, lineKey } from '../../services/cart.service';
import { StoreService, sized, titleCase } from '../../services/store.service';
import { WhatsappService } from '../../services/whatsapp.service';
import { estimateTax } from '../../utils/tax';
import { allocateDiscount, couponDiscount, couponLabel } from '../../utils/coupon';
import { OrderTrackComponent } from '../../components/order-track/order-track.component';

type Step = 'cart' | 'checkout' | 'done';
type Field = 'name' | 'phone' | 'whatsapp' | 'email' | 'address' | 'city' | 'state' | 'postalCode' | 'country' | 'note';
const DETAILS_KEY = 'radhe-thugil-shopper-details';
/** Details typed at checkout, kept for this visit when the shopper goes back to shopping. */
const DRAFT_KEY = 'radhe-thugil-checkout-draft';
const DETAIL_FIELDS = ['name', 'phone', 'whatsapp', 'email', 'address', 'city', 'state', 'postalCode', 'country', 'note'] as const;

/**
 * Cart and checkout following DigiSmartShoppe's storefront:
 * 1. Cart  2. Details (contact, address, payment)  3. Confirmation.
 * The order is placed in DigiSmartShoppe, which recomputes prices, stock and delivery.
 */
@Component({
  selector: 'rt-cart',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, OrderTrackComponent],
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
  /** This site's printable receipt for the placed order, e.g. /receipt/abc. */
  readonly receiptPath = signal('');
  /** Order number from a "?track=" link, to open order tracking pre-filled. */
  readonly trackParam = signal('');
  /** Order tracking is rebuilt with the new order's details once an order is placed. */
  readonly trackKey = computed(() => this.placedOrder()?.orderNumber || this.trackParam() || 'none');
  readonly lineKey = lineKey;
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
    paymentMethod: ['COD' as PaymentMethod, [Validators.required]],
    shippingSpeed: ['standard' as 'standard' | 'express'],
    note: ['', [Validators.maxLength(500)]],
    remember: [true],
    // Hidden from people; bots that fill every field are refused by DigiSmartShoppe.
    website: [''],
  });

  private readonly formValue = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });

  readonly entries = this.cart.entries;
  readonly itemCount = computed(() => this.entries().reduce((s, e) => s + e.line.quantity, 0));
  readonly subtotal = this.cart.subtotal;

  // ---- Coupon code (checked against the seller's rules in DigiSmartShoppe) ----
  readonly couponInput = signal('');
  readonly appliedCoupon = signal<StorefrontCoupon | null>(null);
  readonly couponError = signal('');
  readonly couponChecking = signal(false);
  /** The applied coupon's discount on the current cart; 0 while the cart is below its minimum order. */
  readonly discount = computed(() => {
    const coupon = this.appliedCoupon();
    if (!coupon || this.subtotal() < coupon.minOrderValue) return 0;
    return couponDiscount(coupon, this.subtotal());
  });
  readonly couponText = computed(() => {
    const coupon = this.appliedCoupon();
    return coupon ? couponLabel(coupon, amount => this.store.formatPrice(amount)) : '';
  });
  /** Shown when the cart drops below the applied coupon's minimum order. */
  readonly couponMinimumNote = computed(() => {
    const coupon = this.appliedCoupon();
    if (!coupon || this.subtotal() >= coupon.minOrderValue) return '';
    return `Add ${this.store.formatPrice(coupon.minOrderValue - this.subtotal())} more to use ${coupon.code}.`;
  });
  /** Items after the coupon: delivery thresholds and tax use this amount, as in DigiSmartShoppe. */
  readonly discountedSubtotal = computed(() => Math.round((this.subtotal() - this.discount()) * 100) / 100);
  /** Delivery charge with DigiSmartShoppe's rules (flat, weight tiers, or rate per kg by state). */
  readonly quote = computed(() => {
    const f = this.formValue();
    return this.store.delivery({
      lines: this.entries().map(e => ({ weightKg: e.weightKg, dimensionsCm: e.dimensionsCm, quantity: e.line.quantity })),
      subtotal: this.discountedSubtotal(),
      state: f.state ?? '',
      postalCode: f.postalCode ?? '',
      speed: f.shippingSpeed,
      paymentMethod: f.paymentMethod,
      atCheckout: this.step() !== 'cart',
    });
  });
  readonly delivery = computed(() => this.quote().fee);

  /** Settings > Tax in DigiSmartShoppe (GST or VAT), off for exports. */
  readonly taxSettings = computed(() => this.store.store()?.settings.tax ?? null);
  readonly taxIncluded = computed(() => !!this.taxSettings()?.pricesIncludeTax);
  /** GST or VAT on the cart; GST is split into CGST + SGST or IGST once the state is chosen. */
  readonly taxEstimate = computed(() =>
    estimateTax(
      this.taxSettings(),
      this.taxLines(),
      this.delivery(),
      this.formValue().state ?? '',
    ),
  );
  /** Each line's amount after its share of the coupon discount (tax is charged on that). */
  private taxLines() {
    const amounts = this.entries().map(e => e.price * e.line.quantity);
    const shares = allocateDiscount(amounts, this.discount());
    return this.entries().map((e, i) => ({ amount: Math.round((amounts[i] - shares[i]) * 100) / 100, rate: e.product.taxRate ?? 0 }));
  }
  /** GST needs the delivery state (CGST + SGST in the store's state, IGST elsewhere). */
  readonly gstStates = computed(() => {
    const tax = this.taxSettings();
    return tax?.enabled && tax.regime === 'gst' ? tax.stateRegions ?? null : null;
  });
  readonly taxStateError = computed(() =>
    this.gstStates() && this.taxEstimate() && !this.taxEstimate()!.supplyType ? 'Please select your state so GST can be calculated.' : '',
  );
  readonly total = computed(() => {
    const added = this.taxEstimate()?.addedTax ?? 0;
    return Math.round((this.discountedSubtotal() + this.delivery() + added) * 100) / 100;
  });
  readonly shippingStates = computed(() => this.store.shippingStates() ?? this.gstStates());
  readonly stateRequired = computed(() => this.quote().perKg || !!this.gstStates());
  readonly stateError = computed(() => this.quote().stateError || this.taxStateError());
  /** Payment options; products marked "no cash on delivery" remove that option (as in DigiSmartShoppe). */
  readonly paymentOptions = computed(() => {
    const noCod = this.entries().some(e => !e.codAvailable);
    return this.store.paymentOptions().filter(o => !(noCod && o.id === 'COD'));
  });
  readonly freeLeft = computed(() => {
    const s = this.store.shipping();
    const threshold = this.store.freeShippingThreshold(this.formValue().state);
    if (!s?.enabled || threshold === null || s.method === 'free') return 0;
    return Math.max(0, threshold - this.discountedSubtotal());
  });

  readonly orderMessage = computed(() => {
    const st = this.store.store();
    if (!st) return '';
    if (!st.isActive) return 'This store is temporarily unavailable. Please check back later.';
    if (!st.settings.orders.acceptNewOrders) return 'This store is not accepting new orders right now.';
    if (!this.paymentOptions().length) return 'This store is not taking online orders right now. Please contact the store.';
    return '';
  });
  readonly canCheckout = computed(() => !!this.store.store() && !this.orderMessage() && !this.quote().blockingError && !this.store.loading() && !this.store.error() && this.entries().length > 0);
  readonly confirmationLink = computed(() => {
    const order = this.placedOrder();
    const receipt = this.receiptPath() ? `${window.location.origin}${this.receiptPath()}` : '';
    return order && this.whatsapp.available() ? this.whatsapp.confirmationLink(order, receipt) : '';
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
      const track = (q.get('track') ?? '').trim().toUpperCase();
      if (/^[A-Z0-9-]{1,40}$/.test(track)) this.trackParam.set(track);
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
    if (!this.paymentOptions().some(o => o.id === payment.value)) payment.setValue(this.paymentOptions()[0]?.id ?? 'COD');
  }

  thumb(url: string): string { return sized(url, 200, 240); }

  startCheckout(updateUrl = true): void {
    if (!this.cart.lines().length) return;
    this.step.set('checkout');
    this.checkoutError.set('');
    if (!this.idempotencyKey) this.idempotencyKey = newKey();
    if (updateUrl) this.router.navigate([], { relativeTo: this.route, queryParams: { step: 'checkout' }, replaceUrl: true });
    scrollTop();
  }

  /** Back to the product listing, keeping the cart and anything typed at checkout. */
  continueShopping(): void {
    if (this.step() === 'checkout') this.saveDraft();
    this.router.navigate(['/shop']);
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
      this.checkoutError.set(this.quote().blockingError || this.orderMessage() || 'This order cannot be placed right now.');
      return;
    }
    if (this.stateError()) {
      this.form.controls.state.markAsTouched();
      this.checkoutError.set(this.stateError());
      return;
    }
    const f = this.form.getRawValue();
    if (!this.idempotencyKey) this.idempotencyKey = newKey();
    this.placing.set(true);
    this.store.placeOrder({
      idempotencyKey: this.idempotencyKey,
      customer: { name: f.name.trim(), phone: f.phone.trim(), whatsapp: f.whatsapp.trim() || f.phone.trim(), email: f.email.trim() },
      shippingAddress: { address: f.address.trim(), city: f.city.trim(), state: f.state.trim(), postalCode: f.postalCode.trim(), country: f.country.trim() },
      items: this.entries().map(e => ({
        productId: e.product._id,
        quantity: e.line.quantity,
        ...(e.line.size ? { size: e.line.size } : {}),
        ...(e.line.variantId ? { variantId: e.line.variantId } : {}),
        productOptions: e.line.productOptions ?? [],
      })),
      paymentMethod: f.paymentMethod,
      note: f.note.trim(),
      shoppingCountry: this.store.country(),
      ...(this.appliedCoupon() && this.discount() > 0 ? { couponCode: this.appliedCoupon()!.code } : {}),
      ...(this.quote().perKg ? { shippingSpeed: this.quote().speed } : {}),
      website: f.website,
    }).subscribe({
      next: res => {
        this.placing.set(false);
        this.placedOrder.set(res.order);
        this.receiptPath.set(res.receiptToken ? `/receipt/${encodeURIComponent(res.receiptToken)}` : '');
        this.saveDetails();
        this.clearDraft();
        this.cart.clear();
        this.removeCoupon();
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
        // The coupon no longer applies (expired, used up, not for this phone...).
        if (typeof code === 'string' && code.startsWith('COUPON')) this.couponError.set(message);
        if (code === 'INVENTORY_CONFLICT' || /available|stock/i.test(message)) this.store.load(true);
      },
    });
  }

  applyCoupon(): void {
    const code = this.couponInput().replace(/\s+/g, '').toUpperCase();
    if (this.couponChecking()) return;
    if (!code) { this.couponError.set('Enter a coupon code.'); return; }
    this.couponError.set('');
    this.couponChecking.set(true);
    const phone = this.form.controls.phone.valid ? this.form.controls.phone.value.trim() : '';
    this.store.checkCoupon(code, this.subtotal(), phone || undefined).subscribe({
      next: response => {
        this.couponChecking.set(false);
        if (!response.coupon) { this.couponError.set(response.message || 'This coupon code isn’t valid.'); return; }
        this.appliedCoupon.set(response.coupon);
        this.couponInput.set('');
      },
      error: err => {
        this.couponChecking.set(false);
        const reason = err?.error?.code === 'COUPON_PHONE_REQUIRED' && this.step() === 'cart'
          ? 'This coupon is for selected customers. Proceed to checkout, enter your phone number, then apply it there.'
          : err?.status === 429 ? 'Too many attempts. Please wait a few minutes and try again.'
          : err?.error?.message || 'Unable to check this coupon code right now. Please try again.';
        this.couponError.set(reason);
      },
    });
  }

  removeCoupon(): void {
    this.appliedCoupon.set(null);
    this.couponError.set('');
  }

  /** "0-3M · Pink · ₹150 × 2" under each item in the checkout summary. */
  cartItemDetails(e: CartEntry): string {
    return [e.line.size, ...e.options.map(o => o.value), `${this.store.formatPrice(e.price)} × ${e.line.quantity}`].filter(Boolean).join(' · ');
  }

  placedItemLabel(item: PlacedOrder['items'][number]): string {
    const extras = [item.size, ...(item.productOptions ?? []).map(o => o.value)].filter(Boolean);
    return `${item.name}${extras.length ? ' · ' + extras.join(' · ') : ''} × ${item.quantity}`;
  }

  private saveDraft(): void {
    const f = this.form.getRawValue();
    const draft: Record<string, string | boolean> = { paymentMethod: f.paymentMethod, shippingSpeed: f.shippingSpeed, remember: f.remember };
    for (const key of DETAIL_FIELDS) draft[key] = f[key];
    try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft)); } catch { /* storage unavailable */ }
    if (f.remember) this.saveDetails();
  }

  private clearDraft(): void {
    try { sessionStorage.removeItem(DRAFT_KEY); } catch { /* storage unavailable */ }
  }

  private restoreDetails(): void {
    try {
      const draft = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || 'null');
      if (draft && typeof draft === 'object') {
        for (const key of DETAIL_FIELDS) if (typeof draft[key] === 'string' && !this.form.controls[key].value) this.form.controls[key].setValue(draft[key].slice(0, 500));
        if (draft.paymentMethod === 'COD' || draft.paymentMethod === 'MANUAL') this.form.controls.paymentMethod.setValue(draft.paymentMethod);
        if (draft.shippingSpeed === 'standard' || draft.shippingSpeed === 'express') this.form.controls.shippingSpeed.setValue(draft.shippingSpeed);
        if (typeof draft.remember === 'boolean') this.form.controls.remember.setValue(draft.remember);
      }
    } catch { /* the draft is a convenience only */ }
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
