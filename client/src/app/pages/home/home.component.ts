import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ProductCardComponent } from '../../components/product-card/product-card.component';
import { banners, promises, reviews, whyMuslin } from '../../content';
import { StoreService, discountPercent, sized } from '../../services/store.service';

@Component({
  selector: 'rt-home',
  standalone: true,
  imports: [RouterLink, ProductCardComponent],
  templateUrl: './home.component.html',
})
export class HomeComponent implements OnInit, OnDestroy {
  readonly store = inject(StoreService);
  readonly banners = banners;
  readonly promises = promises;
  readonly reviews = reviews;
  readonly whyMuslin = whyMuslin;
  readonly slide = signal(0);
  private timer?: ReturnType<typeof setInterval>;

  readonly newArrivals = computed(() => [...this.store.products()].reverse().slice(0, 8));
  readonly onSale = computed(() => this.store.products().filter(p => discountPercent(p) > 0).slice(0, 4));
  readonly categories = computed(() => this.store.categories().map(c => ({ ...c, image: sized(c.image, 480, 600) })));

  ngOnInit(): void { this.start(); }
  ngOnDestroy(): void { clearInterval(this.timer); }

  go(i: number): void {
    this.slide.set((i + banners.length) % banners.length);
    this.start();
  }

  private start(): void {
    clearInterval(this.timer);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    this.timer = setInterval(() => this.slide.update(i => (i + 1) % banners.length), 6000);
  }
}
