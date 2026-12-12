import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ProductCardComponent } from '../../components/product-card/product-card.component';
import { StoreService, discountPercent, inStock } from '../../services/store.service';

type Sort = 'new' | 'price-asc' | 'price-desc' | 'offer';

@Component({
  selector: 'rt-shop',
  standalone: true,
  imports: [FormsModule, RouterLink, ProductCardComponent],
  templateUrl: './shop.component.html',
})
export class ShopComponent {
  readonly store = inject(StoreService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly params = toSignal(this.route.queryParamMap, { requireSync: true });
  readonly filtersOpen = signal(false);

  readonly category = computed(() => this.params().get('category') ?? '');
  readonly query = computed(() => this.params().get('q') ?? '');
  readonly sort = computed(() => (this.params().get('sort') as Sort) || 'new');
  readonly inStockOnly = computed(() => this.params().get('stock') === '1');

  readonly activeCategory = computed(() => this.store.categories().find(c => c.slug === this.category() || c._id === this.category()));
  readonly title = computed(() => this.query() ? `Results for “${this.query()}”` : this.activeCategory()?.name ?? 'Shop all');

  readonly results = computed(() => {
    const q = this.query().toLowerCase();
    const cat = this.activeCategory();
    let list = this.store.products().filter(p =>
      (!this.category() || (cat && p.category?._id === cat._id)) &&
      (!q || `${p.name} ${p.description} ${p.category?.name ?? ''}`.toLowerCase().includes(q)) &&
      (!this.inStockOnly() || inStock(p)),
    );
    switch (this.sort()) {
      case 'price-asc': list = [...list].sort((a, b) => a.price - b.price); break;
      case 'price-desc': list = [...list].sort((a, b) => b.price - a.price); break;
      case 'offer': list = list.filter(p => discountPercent(p) > 0).sort((a, b) => discountPercent(b) - discountPercent(a)); break;
      default: list = [...list].reverse();
    }
    return list;
  });

  set(params: Record<string, string | null>): void {
    this.router.navigate([], { queryParams: params, queryParamsHandling: 'merge', replaceUrl: true });
  }

  search(value: string): void { this.set({ q: value.trim() || null }); }
  clear(): void { this.router.navigate([], { queryParams: {} }); }
}
