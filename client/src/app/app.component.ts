import { Component, HostListener, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { MiniCartComponent } from './components/mini-cart/mini-cart.component';
import { CartService } from './services/cart.service';
import { StoreService, sized } from './services/store.service';
import { WhatsappService } from './services/whatsapp.service';

@Component({
  selector: 'rt-root',
  standalone: true,
  imports: [FormsModule, RouterLink, RouterLinkActive, RouterOutlet, MiniCartComponent],
  templateUrl: './app.component.html',
})
export class AppComponent implements OnInit {
  readonly cart = inject(CartService);
  readonly store = inject(StoreService);
  readonly whatsapp = inject(WhatsappService);
  private readonly router = inject(Router);
  readonly year = new Date().getFullYear();
  readonly menuOpen = signal(false);
  readonly searchOpen = signal(false);
  /** Left-hand category panel (all categories, however many there are). */
  readonly categoriesOpen = signal(false);
  readonly scrolled = signal(false);
  /** Pages with their own WhatsApp/checkout buttons: the floating WhatsApp button hides there on phones. */
  readonly ownActionsPage = signal(false);
  query = '';

  ngOnInit(): void {
    this.store.load();
    this.router.events.pipe(filter(e => e instanceof NavigationEnd)).subscribe(() => {
      this.ownActionsPage.set(/^\/(product|cart|receipt)(\/|\?|$)/.test(this.router.url));
      this.menuOpen.set(false);
      this.searchOpen.set(false);
      this.categoriesOpen.set(false);
    });
  }

  @HostListener('window:scroll')
  onScroll(): void { this.scrolled.set(window.scrollY > 10); }

  @HostListener('document:keydown.escape')
  onEscape(): void { this.searchOpen.set(false); this.menuOpen.set(false); this.categoriesOpen.set(false); this.cart.drawerOpen.set(false); }

  openCategories(): void {
    this.menuOpen.set(false);
    this.categoriesOpen.set(true);
  }

  thumb(url: string): string { return sized(url, 88, 88); }

  toggleSearch(): void {
    this.searchOpen.update(v => !v);
    if (this.searchOpen()) setTimeout(() => document.getElementById('site-search')?.focus());
  }

  /** On a category page the header search looks inside that category (as DigiSmartShoppe does). */
  search(): void {
    const q = this.query.trim();
    const path = this.router.parseUrl(this.router.url).root.children['primary']?.segments.map(s => s.path) ?? [];
    const inCategory = path[0] === 'shop' && path[1] === 'c' && path.length > 2;
    this.router.navigate(inCategory ? ['/', ...path] : ['/shop'], { queryParams: q ? { q } : {} });
    this.query = '';
  }
}
