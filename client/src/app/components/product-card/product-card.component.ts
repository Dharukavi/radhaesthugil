import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DigiProduct } from '../../models';
import { StoreService, discountPercent, inStock, sized, variesInPrice } from '../../services/store.service';

@Component({
  selector: 'rt-product-card',
  standalone: true,
  imports: [RouterLink],
  template: `
    @let p = product();
    <article class="product-card">
      <a class="pc-media" [routerLink]="['/product', p._id]" [attr.aria-label]="p.name">
        <img [src]="image()" [alt]="p.images[0]?.alt || p.name" loading="lazy" width="600" height="720" />
        @if (hoverImage()) { <img class="pc-alt" [src]="hoverImage()" alt="" loading="lazy" width="600" height="720" /> }
        <span class="badges">
          @if (!available()) { <span class="badge badge-muted">Sold out</span> }
          @else if (discount()) { <span class="badge">-{{ discount() }}%</span> }
          @if (label(); as l) { <span class="badge" [class.badge-new]="l === 'New'" [class.badge-clear]="l === 'Clearance'">{{ l }}</span> }
        </span>
      </a>
      <div class="pc-body">
        @if (p.category?.name) { <span class="pc-cat">{{ p.category?.name }}</span> }
        <h3><a [routerLink]="['/product', p._id]">{{ p.name }}</a></h3>
        <div class="price">
          <strong>{{ from() ? 'From ' : '' }}{{ store.formatPrice(p.price) }}</strong>
          @if (discount()) { <del>{{ store.formatPrice(p.compareAtPrice!) }}</del> }
          @if (p.priceUnit) { <small>{{ p.priceUnit }}</small> }
        </div>
        <a class="btn btn-outline pc-btn" [routerLink]="['/product', p._id]">View product</a>
      </div>
    </article>
  `,
})
export class ProductCardComponent {
  readonly product = input.required<DigiProduct>();
  readonly store = inject(StoreService);
  readonly image = computed(() => sized(this.product().images?.[0]?.url, 600, 720));
  readonly hoverImage = computed(() => (this.product().images?.[1]?.url ? sized(this.product().images[1].url, 600, 720) : ''));
  readonly discount = computed(() => discountPercent(this.product()));
  readonly available = computed(() => inStock(this.product()));
  readonly from = computed(() => variesInPrice(this.product()));
  readonly label = computed(() => this.store.productLabel(this.product()));
}
