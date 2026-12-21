import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TrackedOrder } from '../../models';
import { StoreService } from '../../services/store.service';
import { WhatsappService } from '../../services/whatsapp.service';

/** Order progress steps, as DigiSmartShoppe moves an order along. */
const STEPS = [
  { status: 'pending', label: 'Order placed', detail: 'We have received your order.' },
  { status: 'confirmed', label: 'Confirmed', detail: 'The store has confirmed your order.' },
  { status: 'processing', label: 'Packing', detail: 'Your order is being prepared and packed.' },
  { status: 'shipped', label: 'Shipped', detail: 'Your parcel is on its way.' },
  { status: 'delivered', label: 'Delivered', detail: 'Your parcel has been delivered.' },
] as const;

/**
 * "Track your order": the shopper enters their order number and the phone
 * number used at checkout, and sees the order's status and details.
 */
@Component({
  selector: 'rt-order-track',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './order-track.component.html',
})
export class OrderTrackComponent implements OnInit {
  readonly store = inject(StoreService);
  private readonly whatsapp = inject(WhatsappService);
  private readonly fb = inject(FormBuilder);

  /** Pre-filled values, e.g. right after placing an order. */
  readonly initialOrderNumber = input('');
  readonly initialPhone = input('');
  /** Start opened (e.g. arriving from a "Track order" link). */
  readonly startOpen = input(false);

  readonly open = signal(false);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly order = signal<TrackedOrder | null>(null);
  readonly receiptPath = signal('');

  readonly form = this.fb.nonNullable.group({
    orderNumber: ['', [Validators.required, Validators.maxLength(40), Validators.pattern(/^[A-Za-z0-9-]+$/)]],
    phone: ['', [Validators.required, Validators.pattern(/^[+()\d\s-]{7,30}$/)]],
  });

  ngOnInit(): void {
    if (this.initialOrderNumber() || this.initialPhone()) this.form.patchValue({ orderNumber: this.initialOrderNumber(), phone: this.initialPhone() });
    if (this.startOpen()) this.open.set(true);
    if (this.startOpen() && this.form.valid) this.track();
  }

  readonly cancelled = computed(() => this.order()?.status === 'cancelled');
  /** Index of the current step; -1 for an unknown or cancelled status. */
  readonly currentStep = computed(() => STEPS.findIndex(step => step.status === this.order()?.status));
  readonly steps = computed(() => {
    const current = this.currentStep();
    return STEPS.map((step, index) => ({ ...step, state: index < current ? 'done' : index === current ? 'current' : 'next' }));
  });
  readonly statusText = computed(() => {
    const order = this.order();
    if (!order) return '';
    if (order.status === 'cancelled') return 'This order was cancelled. Contact the store if you have any questions.';
    return STEPS[this.currentStep()]?.detail ?? 'The store is working on your order.';
  });
  readonly paymentText = computed(() => {
    const order = this.order();
    if (!order) return '';
    const method = order.paymentMethod === 'COD' ? 'Cash on delivery' : 'Bank transfer / other';
    const status = order.paymentStatus === 'paid' ? 'paid' : order.paymentStatus === 'failed' ? 'payment failed' : order.paymentMethod === 'COD' ? 'pay when it arrives' : 'awaiting payment';
    return `${method} · ${status}`;
  });
  readonly helpLink = computed(() => {
    const order = this.order();
    return this.whatsapp.link(order ? `Hello! I have a question about my order ${order.orderNumber}.` : 'Hello! I have a question about my order.');
  });

  toggle(): void {
    this.open.update(open => !open);
  }

  track(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.loading()) return;
    const { orderNumber, phone } = this.form.getRawValue();
    this.loading.set(true);
    this.error.set('');
    this.store.trackOrder(orderNumber.trim().toUpperCase(), phone.trim()).subscribe({
      next: response => {
        this.loading.set(false);
        if (!response.order) {
          this.order.set(null);
          this.error.set(response.message || 'We couldn’t find that order. Check the order number and phone number.');
          return;
        }
        this.order.set(response.order);
        this.receiptPath.set(response.receiptToken ? `/receipt/${response.receiptToken}` : '');
      },
      error: (failure: HttpErrorResponse) => {
        this.loading.set(false);
        this.order.set(null);
        const message = typeof failure.error?.message === 'string' ? failure.error.message : '';
        this.error.set(
          failure.status === 404 || failure.status === 400
            ? message || 'We couldn’t find that order. Check the order number and the phone number you used at checkout.'
            : failure.status === 429
              ? 'Too many attempts. Please wait a few minutes and try again.'
              : 'Order tracking is not available right now. Please try again shortly.',
        );
      },
    });
  }

  clear(): void {
    this.order.set(null);
    this.error.set('');
    this.receiptPath.set('');
  }

  itemLabel(item: TrackedOrder['items'][number]): string {
    const extras = [item.size, ...(item.productOptions ?? []).map(o => o.value)].filter(Boolean);
    return `${item.name}${extras.length ? ' · ' + extras.join(' · ') : ''}`;
  }

  date(value?: string): string {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
  }

  address(order: TrackedOrder): string {
    const a = order.shippingAddress;
    return [a.address, a.city, [a.state, a.postalCode].filter(Boolean).join(' '), a.country].filter(Boolean).join(', ');
  }
}
