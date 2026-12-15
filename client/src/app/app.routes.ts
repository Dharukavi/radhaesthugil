import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', title: 'Radhe’s Thugil | Soft muslin baby wear', loadComponent: () => import('./pages/home/home.component').then(m => m.HomeComponent) },
  { path: 'shop', title: 'Shop | Radhe’s Thugil', loadComponent: () => import('./pages/shop/shop.component').then(m => m.ShopComponent) },
  { path: 'product/:id', title: 'Product | Radhe’s Thugil', loadComponent: () => import('./pages/product/product.component').then(m => m.ProductComponent) },
  { path: 'cart', title: 'Your cart | Radhe’s Thugil', loadComponent: () => import('./pages/cart/cart.component').then(m => m.CartComponent) },
  { path: 'about', title: 'Our story | Radhe’s Thugil', loadComponent: () => import('./pages/about/about.component').then(m => m.AboutComponent) },
  { path: 'contact', title: 'Contact | Radhe’s Thugil', loadComponent: () => import('./pages/contact/contact.component').then(m => m.ContactComponent) },
  { path: 'policies', title: 'Shipping & returns | Radhe’s Thugil', loadComponent: () => import('./pages/policies/policies.component').then(m => m.PoliciesComponent) },
  { path: 'receipt/:token', title: 'Receipt | Radhe’s Thugil', loadComponent: () => import('./pages/receipt/receipt.component').then(m => m.ReceiptComponent) },
  { path: '**', redirectTo: '' },
];
