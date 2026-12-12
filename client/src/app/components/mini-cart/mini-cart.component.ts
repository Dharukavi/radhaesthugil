import { Component, computed, effect, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { DigiProduct } from '../../models';
import { CartService } from '../../services/cart.service';
import { StoreService, sized } from '../../services/store.service';

/** Slide-out mini cart shown after Add to Cart, following DigiSmartShoppe's storefront. */
@Component({
  selector: 'rt-mini-cart',
  standalone: true,
  imports: [RouterLink],
  template: `
    <div class="scrim drawer-scrim" [class.show]="cart.drawerOpen()" (click)="close()"></div>
    <aside class="drawer" [class.open]="cart.drawerOpen()" role="dialog" aria-modal="true" aria-labelledby="mini-cart-title" [attr.aria-hidden]="!cart.drawerOpen()" [attr.inert]="cart.drawerOpen() ? null : ''">
      <header class="drawer-head">
        <h2 id="mini-cart-title">Your cart <span>({{ cart.count() }})</span></h2>
        <button class="icon-btn" type="button" (click)="close()" aria-label="Close cart">✕</button>
      </header>

      @if (!entries().length) {
        <div class="drawer-body">
          <div class="bag-empty">
            <span>♡</span>
            <h3>Your cart is empty</h3>
            <button class="btn btn-dark" type="button" (click)="close()">Continue shopping</button>
          </div>
        </div>
      } @else {
        @if (freeLeft() > 0) {
          <div class="drawer-note">Add {{ store.formatPrice(freeLeft()) }} more for free delivery.
            <div class="progress" aria-hidden="true"><span [style.width.%]="freeProgress()"></span></div>
          </div>
        } @else if (freeEnabled()) {
          <p class="drawer-note">You’ve unlocked free delivery ♡</p>
        }

        <div class="drawer-body">
          @for (e of entries(); track e.line.productId + e.line.size) {
            <article class="bag-line">
              <a [routerLink]="['/product', e.product._id]" (click)="close()"><img [src]="thumb(e.product)" [alt]="e.product.name" width="80" height="96" /></a>
              <div>
                <h3>{{ e.product.name }}</h3>
                @if (e.line.size) { <p>Size: {{ e.line.size }}</p> }
                <div class="qty">
                  <button type="button" (click)="cart.change(e.line, -1, e.product)" [disabled]="e.line.quantity <= 1" [attr.aria-label]="'Decrease quantity of ' + e.product.name">−</button>
                  <span>{{ e.line.quantity }}</span>
                  <button type="button" (click)="cart.change(e.line, 1, e.product)" [disabled]="e.line.quantity >= cart.stockFor(e.product, e.line.size)" [attr.aria-label]="'Increase quantity of ' + e.product.name">+</button>
                </div>
              </div>
              <div class="bag-line-end">
                <strong>{{ store.formatPrice(e.product.price * e.line.quantity) }}</strong>
                <button class="link-btn" type="button" (click)="cart.remove(e.line)" [attr.aria-label]="'Remove ' + e.product.name">Remove</button>
              </div>
            </article>
          }
        </div>

        <footer class="drawer-foot">
          <div class="sum total"><span>Subtotal</span><span>{{ store.formatPrice(subtotal()) }}</span></div>
          <p class="fine">Delivery is calculated at checkout.</p>
          <button class="btn btn-dark btn-block" type="button" (click)="checkout()" [disabled]="!store.canOrder()">{{ store.canOrder() ? 'Checkout' : 'Ordering paused' }}</button>
          <a class="btn btn-outline btn-block" routerLink="/cart" (click)="close()">View cart</a>
        </footer>
      }
    </aside>
  `,
})
export class MiniCartComponent {
  readonly cart = inject(CartService);
  readonly store = inject(StoreService);
  private readonly router = inject(Router);

  readonly entries = computed(() =>
    this.cart.lines().flatMap(line => {
      const product = this.store.product(line.productId);
      return product ? [{ line, product }] : [];
    }),
  );
  readonly subtotal = computed(() => this.entries().reduce((s, e) => s + e.product.price * e.line.quantity, 0));
  readonly freeEnabled = computed(() => !!this.store.shipping()?.enabled && !!this.store.shipping()?.freeShippingEnabled && this.store.shipping()?.method !== 'free');
  readonly freeLeft = computed(() => (this.freeEnabled() ? Math.max(0, this.store.shipping()!.freeShippingThreshold - this.subtotal()) : 0));
  readonly freeProgress = computed(() => {
    const t = this.store.shipping()?.freeShippingThreshold ?? 0;
    return t > 0 ? Math.min(100, (this.subtotal() / t) * 100) : 100;
  });

  constructor() {
    effect(() => document.body.classList.toggle('no-scroll', this.cart.drawerOpen()));
  }

  thumb(p: DigiProduct): string { return sized(p.images?.[0]?.url, 160, 192); }
  close(): void { this.cart.drawerOpen.set(false); }
  checkout(): void {
    this.close();
    this.router.navigate(['/cart'], { queryParams: { step: 'checkout' } });
  }
}
