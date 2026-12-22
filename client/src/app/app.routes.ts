import { Routes, UrlMatchResult, UrlSegment } from '@angular/router';
import { MAX_CATEGORY_DEPTH } from './utils/categories';

/**
 * /shop and the clean category pages /shop/c/kids-diaper/… (up to 5 levels) share one
 * route, so the shop stays on screen when the category changes. The path segments
 * arrive as the params c1 … c5.
 */
export function shopMatcher(segments: UrlSegment[]): UrlMatchResult | null {
  if (segments[0]?.path !== 'shop') return null;
  if (segments.length === 1) return { consumed: segments };
  if (segments[1].path !== 'c' || segments.length < 3 || segments.length > 2 + MAX_CATEGORY_DEPTH) return null;
  const posParams: Record<string, UrlSegment> = {};
  segments.slice(2).forEach((segment, i) => (posParams['c' + (i + 1)] = segment));
  return { consumed: segments, posParams };
}

export const routes: Routes = [
  { path: '', title: 'Radhe’s Thugil | Soft muslin baby wear', loadComponent: () => import('./pages/home/home.component').then(m => m.HomeComponent) },
  { matcher: shopMatcher, // The shop page sets its own title (category SEO title)
    loadComponent: () => import('./pages/shop/shop.component').then(m => m.ShopComponent) },
  { path: 'product/:id', title: 'Product | Radhe’s Thugil', loadComponent: () => import('./pages/product/product.component').then(m => m.ProductComponent) },
  { path: 'cart', title: 'Your cart | Radhe’s Thugil', loadComponent: () => import('./pages/cart/cart.component').then(m => m.CartComponent) },
  { path: 'track', title: 'Track your order | Radhe’s Thugil', loadComponent: () => import('./pages/track/track.component').then(m => m.TrackComponent) },
  { path: 'about', title: 'Our story | Radhe’s Thugil', loadComponent: () => import('./pages/about/about.component').then(m => m.AboutComponent) },
  { path: 'contact', title: 'Contact | Radhe’s Thugil', loadComponent: () => import('./pages/contact/contact.component').then(m => m.ContactComponent) },
  { path: 'policies', title: 'Shipping & returns | Radhe’s Thugil', loadComponent: () => import('./pages/policies/policies.component').then(m => m.PoliciesComponent) },
  { path: 'receipt/:token', title: 'Receipt | Radhe’s Thugil', loadComponent: () => import('./pages/receipt/receipt.component').then(m => m.ReceiptComponent) },
  { path: '**', redirectTo: '' },
];
