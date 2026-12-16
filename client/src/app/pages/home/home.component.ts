import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { ProductCardComponent } from '../../components/product-card/product-card.component';
import { banners, googleProfileUrl, promises, reviews, whyMuslin } from '../../content';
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
  readonly googleProfileUrl = googleProfileUrl;
  /** Live Google reviews (when the server has a Places API key), otherwise the reviews in content.ts. */
  readonly google = signal<{ enabled: boolean; rating: number | null; total: number; url: string; reviews: { name: string; photo: string; rating: number; text: string; when: string; profileUrl: string }[] } | null>(null);
  readonly reviews = computed(() => {
    const live = this.google();
    if (live?.enabled && live.reviews.length)
      return live.reviews.map(r => ({ name: r.name, place: r.when ? `Google review · ${r.when}` : 'Google review', text: r.text, rating: r.rating }));
    return reviews.map(r => ({ ...r, rating: r.rating ?? 5 }));
  });
  readonly reviewsUrl = computed(() => this.google()?.url || googleProfileUrl);
  private readonly http = inject(HttpClient);
  readonly whyMuslin = whyMuslin;
  readonly slide = signal(0);
  private timer?: ReturnType<typeof setInterval>;

  readonly newArrivals = computed(() => [...this.store.products()].reverse().slice(0, 8));
  readonly onSale = computed(() => this.store.products().filter(p => discountPercent(p) > 0).slice(0, 4));
  readonly categories = computed(() => this.store.topCategories().map(c => ({ ...c, image: sized(c.image, 480, 600) })));

  ngOnInit(): void {
    this.start();
    this.http.get<NonNullable<ReturnType<typeof this.google>>>('/api/reviews').subscribe({ next: r => this.google.set(r), error: () => this.google.set(null) });
  }

  stars(rating: number): string { const n = Math.max(0, Math.min(5, Math.round(rating))); return '★'.repeat(n) + '☆'.repeat(5 - n); }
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
