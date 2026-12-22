import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { OrderTrackComponent } from '../../components/order-track/order-track.component';

/** Saved checkout details (only when the shopper ticked "remember my details"). */
const DETAILS_KEY = 'radhe-thugil-shopper-details';

/**
 * Track order page, opened from the header beside the cart icon.
 * "?order=ORD-…" pre-fills the order number; the phone comes from the
 * navigation (right after an order) or from saved checkout details,
 * never from the address bar.
 */
@Component({
  selector: 'rt-track',
  standalone: true,
  imports: [RouterLink, OrderTrackComponent],
  template: `
    <section class="page-banner"><div class="wrap"><nav class="crumbs" aria-label="Breadcrumb"><a routerLink="/">Home</a><span>/</span><span>Track order</span></nav><h1>Track your order</h1></div></section>
    <section class="section track-page">
      <div class="wrap">
        @if (ready()) {
          <rt-order-track [initialOrderNumber]="orderNumber()" [initialPhone]="phone()" [startOpen]="true" />
        }
      </div>
    </section>
  `,
})
export class TrackComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly orderNumber = signal('');
  readonly phone = signal('');
  readonly ready = signal(false);

  ngOnInit(): void {
    const q = this.route.snapshot.queryParamMap;
    const order = (q.get('order') ?? q.get('track') ?? '').trim().toUpperCase();
    if (/^[A-Z0-9-]{1,40}$/.test(order)) this.orderNumber.set(order);
    const navigation = this.router.currentNavigation() ?? this.router.lastSuccessfulNavigation();
    const statePhone = navigation?.extras.state?.['phone'];
    if (typeof statePhone === 'string') this.phone.set(statePhone.slice(0, 30));
    else if (typeof localStorage !== 'undefined') {
      try {
        const saved = JSON.parse(localStorage.getItem(DETAILS_KEY) || 'null');
        if (saved && typeof saved.phone === 'string') this.phone.set(saved.phone.slice(0, 30));
      } catch { /* storage unavailable */ }
    }
    this.ready.set(true);
  }
}
