import { Injectable, computed, inject, signal } from '@angular/core';
import { CartLine, DigiProduct, OptionValue, PackageDimensions, ProductVariant } from '../models';
import { StoreService } from './store.service';

/** A cart line with its product (and variant) from the current DigiSmartShoppe catalogue. */
export interface CartEntry {
  line: CartLine;
  product: DigiProduct;
  variant: ProductVariant | null;
  price: number;
  image: string;
  /** Variant values, then the other choices, e.g. [{ name: 'Colour', value: 'Pink' }]. */
  options: OptionValue[];
  weightKg: number | null;
  dimensionsCm: PackageDimensions | null;
  /** false when the seller turned off cash on delivery for this product. */
  codAvailable: boolean;
  /** How many of this line can be in the cart, counting other lines that share its stock. */
  maxQuantity: number;
}

export const hasVariants = (p: DigiProduct): boolean => !!p.variantsEnabled && !!p.variants?.length;

/** Identifies a cart line: product, size, variant and the extra choices. */
export const lineKey = (l: CartLine): string =>
  JSON.stringify([l.productId, l.size || '', l.variantId || '', l.productOptions ?? []]);

/** Lines that use the same stock (same product, size and variant). */
const stockKey = (l: CartLine): string => JSON.stringify([l.productId, l.size || '', l.variantId || '']);

@Injectable({ providedIn: 'root' })
export class CartService {
  private readonly store = inject(StoreService);
  private readonly key = 'radhe-thugil-digismartshoppe-cart';
  readonly lines = signal<CartLine[]>(this.read());
  readonly count = computed(() => this.lines().reduce((sum, line) => sum + line.quantity, 0));
  /** Slide-out mini cart, opened after Add to Cart (as in DigiSmartShoppe). */
  readonly drawerOpen = signal(false);

  readonly entries = computed<CartEntry[]>(() =>
    this.lines().flatMap(line => {
      const product = this.store.product(line.productId);
      const entry = product && this.resolve(line, product);
      return entry ? [entry] : [];
    }),
  );
  readonly subtotal = computed(() => this.entries().reduce((sum, e) => sum + e.price * e.line.quantity, 0));

  /** Stock for a product's size or variant (variant products need the variant). */
  stockFor(product: DigiProduct, size = '', variant: ProductVariant | null = null): number {
    if (hasVariants(product)) return variant && variant.isAvailable ? variant.stockQuantity : 0;
    return product.sizesEnabled ? product.sizes.find(s => s.name === size && s.isAvailable)?.stockQuantity ?? 0 : product.stockQuantity;
  }

  add(product: DigiProduct, choice: { size?: string; variant?: ProductVariant | null; productOptions?: OptionValue[] }, quantity = 1): boolean {
    const variant = hasVariants(product) ? choice.variant ?? null : null;
    if (hasVariants(product) && !product.variants!.some(v => v._id === variant?._id)) return false;
    const size = product.sizesEnabled && !variant ? choice.size ?? '' : '';
    const productOptions = (choice.productOptions ?? []).map(({ name, value }) => ({ name, value }));
    if (!product.isAvailable || (product.sizesEnabled && !variant && !size) || !optionsValid(product, productOptions)) return false;
    const line: CartLine = { productId: product._id, size, quantity: 0, ...(variant ? { variantId: variant._id } : {}), productOptions };
    const stock = this.stockFor(product, size, variant);
    const shared = this.lines().filter(l => stockKey(l) === stockKey(line) && lineKey(l) !== lineKey(line)).reduce((s, l) => s + l.quantity, 0);
    const lines = [...this.lines()];
    const index = lines.findIndex(l => lineKey(l) === lineKey(line));
    const current = index >= 0 ? lines[index].quantity : 0;
    const next = Math.min(stock - shared, current + quantity);
    if (next <= current) return false;
    if (index >= 0) lines[index] = { ...lines[index], quantity: next };
    else lines.push({ ...line, quantity: next });
    this.save(lines);
    return true;
  }

  change(entry: CartEntry, delta: number): boolean {
    const next = entry.line.quantity + delta;
    if (next < 1) return this.remove(entry.line);
    if (next > entry.maxQuantity) return false;
    const key = lineKey(entry.line);
    this.save(this.lines().map(l => (lineKey(l) === key ? { ...l, quantity: next } : l)));
    return true;
  }

  remove(line: CartLine): boolean {
    const key = lineKey(line);
    const next = this.lines().filter(l => lineKey(l) !== key);
    if (next.length === this.lines().length) return false;
    this.save(next);
    return true;
  }

  clear(): void { this.save([]); }

  /** Drops items that are no longer sold and caps quantities to current stock (as DigiSmartShoppe does). */
  reconcile(products: DigiProduct[]): { removed: number; adjusted: number } {
    let removed = 0;
    let adjusted = 0;
    const used = new Map<string, number>();
    const next: CartLine[] = [];
    for (const line of this.lines()) {
      const product = products.find(p => p._id === line.productId);
      const variant = product && hasVariants(product) ? product.variants!.find(v => v._id === line.variantId) ?? null : null;
      const valid = !!product && product.isAvailable && optionsValid(product, line.productOptions ?? []) &&
        (hasVariants(product) ? !!variant && variant.isAvailable : !line.variantId && (product.sizesEnabled ? !!line.size : !line.size));
      const stock = valid ? this.stockFor(product!, line.size, variant) - (used.get(stockKey(line)) ?? 0) : 0;
      if (stock < 1) { removed++; continue; }
      const quantity = Math.min(line.quantity, stock);
      if (quantity < line.quantity) adjusted++;
      used.set(stockKey(line), (used.get(stockKey(line)) ?? 0) + quantity);
      next.push({ ...line, quantity });
    }
    if (removed || adjusted) this.save(next);
    return { removed, adjusted };
  }

  private resolve(line: CartLine, product: DigiProduct): CartEntry | null {
    const variant = hasVariants(product) ? product.variants!.find(v => v._id === line.variantId) ?? null : null;
    if (hasVariants(product) && !variant) return null;
    const shared = this.lines().filter(l => stockKey(l) === stockKey(line) && lineKey(l) !== lineKey(line)).reduce((s, l) => s + l.quantity, 0);
    return {
      line,
      product,
      variant,
      price: variant?.price ?? product.price,
      image: variant?.images[0]?.url ?? product.images?.[0]?.url ?? '',
      options: [...(variant?.options ?? []), ...(line.productOptions ?? [])].map(({ name, value }) => ({ name, value })),
      weightKg: variant ? variant.weightKg : product.weightKg ?? null,
      dimensionsCm: variant ? variant.dimensionsCm : product.dimensionsCm ?? null,
      codAvailable: product.fulfillment?.codAvailable !== false,
      maxQuantity: Math.max(0, this.stockFor(product, line.size, variant) - shared),
    };
  }

  private read(): CartLine[] {
    try {
      const parsed: unknown = JSON.parse(localStorage.getItem(this.key) ?? '[]');
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        i =>
          i && typeof i.productId === 'string' && Number.isInteger(i.quantity) && i.quantity > 0 && typeof i.size === 'string' &&
          (i.variantId === undefined || typeof i.variantId === 'string') &&
          (i.productOptions === undefined || (Array.isArray(i.productOptions) && i.productOptions.length <= 10 &&
            i.productOptions.every((o: unknown) => !!o && typeof (o as OptionValue).name === 'string' && typeof (o as OptionValue).value === 'string'))),
      ) as CartLine[];
    } catch { return []; }
  }

  private save(lines: CartLine[]): void {
    this.lines.set(lines);
    try { localStorage.setItem(this.key, JSON.stringify(lines)); } catch { /* storage unavailable */ }
  }
}

/** Every extra choice the product offers is made, with one of its values. */
function optionsValid(product: DigiProduct, chosen: OptionValue[]): boolean {
  const options = product.productOptions ?? [];
  return chosen.length === options.length && options.every(o => chosen.some(c => c.name === o.name && o.values.includes(c.value)));
}
