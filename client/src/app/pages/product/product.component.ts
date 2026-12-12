import { Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { ProductCardComponent } from '../../components/product-card/product-card.component';
import { CartService } from '../../services/cart.service';
import { StoreService, discountPercent, inStock, sized } from '../../services/store.service';
import { WhatsappService } from '../../services/whatsapp.service';

@Component({
  selector: 'rt-product',
  standalone: true,
  imports: [RouterLink, ProductCardComponent],
  templateUrl: './product.component.html',
})
export class ProductComponent {
  readonly store = inject(StoreService);
  readonly cart = inject(CartService);
  readonly whatsapp = inject(WhatsappService);
  private readonly title = inject(Title);
  private readonly router = inject(Router);
  private readonly id = toSignal(inject(ActivatedRoute).paramMap.pipe(map(p => p.get('id') ?? '')), { initialValue: '' });

  readonly product = computed(() => this.store.product(this.id()));
  readonly imageIndex = signal(0);
  readonly size = signal('');
  readonly quantity = signal(1);
  readonly cartMessage = signal('');

  readonly images = computed(() => this.product()?.images ?? []);
  readonly mainImage = computed(() => sized(this.images()[this.imageIndex()]?.url, 1000));
  readonly discount = computed(() => (this.product() ? discountPercent(this.product()!) : 0));
  readonly available = computed(() => (this.product() ? inStock(this.product()!) : false));
  readonly stock = computed(() => (this.product() ? this.cart.stockFor(this.product()!, this.size()) : 0));
  readonly needsSize = computed(() => !!this.product()?.sizesEnabled && !this.size());
  readonly canAdd = computed(() => this.available() && this.store.canOrder() && !this.needsSize() && this.stock() > 0);
  readonly paragraphs = computed(() => (this.product()?.description ?? '').split(/\n{2,}/).map(p => p.split('\n')));
  readonly related = computed(() => {
    const p = this.product();
    if (!p) return [];
    const others = this.store.products().filter(o => o._id !== p._id);
    return [...others.filter(o => o.category?._id === p.category?._id), ...others.filter(o => o.category?._id !== p.category?._id)].slice(0, 4);
  });
  readonly waLink = computed(() => (this.product() ? this.whatsapp.productLink(this.product()!, this.size(), this.quantity()) : ''));

  constructor() {
    effect(() => {
      const p = this.product();
      if (!p) return;
      this.title.setTitle(`${p.name} | Radhe’s Thugil`);
      this.imageIndex.set(0);
      this.quantity.set(1);
      this.size.set(p.sizesEnabled ? p.sizes.find(s => s.isAvailable && s.stockQuantity > 0)?.name ?? '' : '');
    });
  }

  thumb(url: string): string { return sized(url, 160, 160); }
  changeQty(delta: number): void { this.quantity.update(q => Math.max(1, Math.min(this.stock() || 1, q + delta))); }
  pickSize(name: string): void { this.size.set(name); this.quantity.set(1); }

  add(): void {
    // Like DigiSmartShoppe: add to cart and open the mini cart.
    if (this.addSelection()) this.cart.drawerOpen.set(true);
  }

  /** Adds the selection and goes straight to checkout. */
  buyNow(): void {
    if (this.addSelection()) this.router.navigate(['/cart'], { queryParams: { step: 'checkout' } });
  }

  private addSelection(): boolean {
    const p = this.product();
    if (!p || !this.canAdd()) return false;
    if (!this.cart.add(p, this.size(), this.quantity())) {
      this.cartMessage.set(`Only ${this.stock()} available — some may already be in your cart.`);
      return false;
    }
    this.cartMessage.set('');
    return true;
  }
}
