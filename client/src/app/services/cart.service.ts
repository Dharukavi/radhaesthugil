import { Injectable, computed, signal } from '@angular/core';
import { CartLine, DigiProduct } from '../models';

@Injectable({ providedIn: 'root' })
export class CartService {
  private readonly key = 'radhe-thugil-digismartshoppe-cart';
  readonly lines = signal<CartLine[]>(this.read());
  readonly count = computed(() => this.lines().reduce((sum, line) => sum + line.quantity, 0));
  /** Slide-out mini cart, opened after Add to Cart (as in DigiSmartShoppe). */
  readonly drawerOpen = signal(false);

  stockFor(product: DigiProduct, size: string): number {
    return product.sizesEnabled ? product.sizes.find(s => s.name === size && s.isAvailable)?.stockQuantity ?? 0 : product.stockQuantity;
  }

  add(product: DigiProduct, size = '', quantity = 1): boolean {
    const available = this.stockFor(product, size);
    if (!product.isAvailable || available < 1 || (product.sizesEnabled && !size)) return false;
    const lines = [...this.lines()];
    const index = lines.findIndex(line => line.productId === product._id && line.size === size);
    const current = index >= 0 ? lines[index].quantity : 0;
    const next = Math.min(available, current + quantity);
    if (next === current) return false;
    if (index >= 0) lines[index] = { ...lines[index], quantity: next };
    else lines.push({ productId: product._id, size, quantity: next });
    this.save(lines);
    return true;
  }

  change(line: CartLine, delta: number, product: DigiProduct): boolean {
    const next = line.quantity + delta;
    if (next < 1) return this.remove(line);
    if (next > this.stockFor(product, line.size)) return false;
    this.save(this.lines().map(l => (l.productId === line.productId && l.size === line.size ? { ...l, quantity: next } : l)));
    return true;
  }

  remove(line: CartLine): boolean {
    const next = this.lines().filter(l => l.productId !== line.productId || l.size !== line.size);
    if (next.length === this.lines().length) return false;
    this.save(next);
    return true;
  }

  clear(): void { this.save([]); }

  /** Drops items that are no longer available and caps quantities to current stock. */
  reconcile(products: DigiProduct[]): { removed: number; adjusted: number } {
    let removed = 0;
    let adjusted = 0;
    const next: CartLine[] = [];
    for (const line of this.lines()) {
      const product = products.find(p => p._id === line.productId);
      const stock = product && product.isAvailable ? this.stockFor(product, line.size) : 0;
      if (!product || stock < 1 || (product.sizesEnabled && !line.size)) { removed++; continue; }
      if (line.quantity > stock) { adjusted++; next.push({ ...line, quantity: stock }); } else next.push(line);
    }
    if (removed || adjusted) this.save(next);
    return { removed, adjusted };
  }

  private read(): CartLine[] {
    try {
      const parsed: unknown = JSON.parse(localStorage.getItem(this.key) ?? '[]');
      return Array.isArray(parsed)
        ? (parsed.filter(i => i && typeof i.productId === 'string' && Number.isInteger(i.quantity) && i.quantity > 0 && typeof i.size === 'string') as CartLine[])
        : [];
    } catch { return []; }
  }

  private save(lines: CartLine[]): void {
    this.lines.set(lines);
    try { localStorage.setItem(this.key, JSON.stringify(lines)); } catch { /* storage unavailable */ }
  }
}
