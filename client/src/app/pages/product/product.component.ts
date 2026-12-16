import { Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Meta, Title } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { ProductCardComponent } from '../../components/product-card/product-card.component';
import { CategoryAttribute, ProductImage, ProductVariant } from '../../models';
import { CartService, hasVariants } from '../../services/cart.service';
import { StoreService, inStock, sized, titleCase, variesInPrice } from '../../services/store.service';
import { productAttributeValues } from '../../utils/categories';
import { WhatsappService } from '../../services/whatsapp.service';

/**
 * Product page. Variant products (size, colour, pattern…) work as in DigiSmartShoppe's
 * storefront: option buttons, sold-out combinations crossed out, and price, MRP, stock
 * and photos that follow the chosen variant.
 */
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
  private readonly meta = inject(Meta);
  private readonly router = inject(Router);
  private readonly id = toSignal(inject(ActivatedRoute).paramMap.pipe(map(p => p.get('id') ?? '')), { initialValue: '' });

  readonly product = computed(() => this.store.product(this.id()));
  readonly imageIndex = signal(0);
  readonly size = signal('');
  readonly quantity = signal(1);
  readonly cartMessage = signal('');
  readonly showHint = signal(false);
  /** Chosen variant values, e.g. { Size: '0-3M', Colour: 'Pink' }. */
  readonly picked = signal<Record<string, string>>({});
  /** Chosen extra options that don't change price or stock. */
  readonly extras = signal<Record<string, string>>({});

  readonly hasVariants = computed(() => !!this.product() && hasVariants(this.product()!));

  /** The product's category and its parents, top level first (for breadcrumbs). */
  readonly trail = computed(() => this.store.categoryTrail(this.product()?.category?._id));

  /** Attributes the seller defined on this category and its parents (DigiSmartShoppe category attributes). */
  readonly categoryAttributes = computed<CategoryAttribute[]>(() => {
    const byKey = new Map<string, CategoryAttribute>();
    for (const c of this.trail()) for (const a of c.attributes ?? []) if (!byKey.has(a.key)) byKey.set(a.key, a);
    return [...byKey.values()];
  });

  /**
   * Variant options with at least one sold value, in the seller's order. An option
   * that matches a category attribute marked as a variant option (Size, Color…)
   * lists its values in the category's order and shows colour swatches.
   */
  readonly variantOptions = computed(() => {
    const p = this.product();
    if (!p || !hasVariants(p)) return [];
    const attributes = this.categoryAttributes().filter(a => a.isVariantOption);
    return (p.variantOptions ?? [])
      .map(o => {
        const attribute = attributes.find(a => a.label.trim().toLowerCase() === o.name.trim().toLowerCase() || a.key === o.name.trim().toLowerCase());
        let values = o.values.filter(v => p.variants!.some(x => x.options.some(i => i.name === o.name && i.value === v)));
        if (attribute?.values?.length) {
          const order = attribute.values.map(v => v.trim().toLowerCase());
          const rank = (v: string) => { const i = order.indexOf(v.trim().toLowerCase()); return i < 0 ? order.length : i; };
          values = [...values].sort((a, b) => rank(a) - rank(b));
        }
        const name = (attribute?.label ?? o.name).toLowerCase();
        return { name: o.name, values, kind: /colou?r/.test(name) ? 'color' : /size/.test(name) ? 'size' : '' };
      })
      .filter(o => o.values.length);
  });

  readonly variant = computed<ProductVariant | null>(() => {
    const p = this.product();
    if (!p || !hasVariants(p)) return null;
    const chosen = this.picked();
    if (this.variantOptions().some(o => !chosen[o.name])) return null;
    return p.variants!.find(v => v.options.every(o => chosen[o.name] === o.value)) ?? null;
  });

  readonly images = computed<ProductImage[]>(() => {
    const p = this.product();
    if (!p) return [];
    if (hasVariants(p)) {
      if (this.variant()?.images.length) return this.variant()!.images;
      const chosen = this.picked();
      const partial = Object.keys(chosen).length
        ? p.variants!.find(v => v.images.length && v.options.every(o => !chosen[o.name] || chosen[o.name] === o.value))
        : undefined;
      if (partial) return partial.images;
    }
    return p.images ?? [];
  });
  readonly mainImage = computed(() => sized(this.images()[this.imageIndex()]?.url, 1000));

  readonly price = computed(() => this.variant()?.price ?? this.product()?.price ?? 0);
  readonly compareAt = computed(() => (this.variant() ? this.variant()!.compareAtPrice : this.product()?.compareAtPrice ?? null));
  readonly fromPrice = computed(() => !!this.product() && !this.variant() && variesInPrice(this.product()!));
  readonly discount = computed(() => {
    const mrp = this.compareAt();
    return mrp && mrp > this.price() ? Math.round(((mrp - this.price()) / mrp) * 100) : 0;
  });
  readonly available = computed(() => (this.product() ? inStock(this.product()!) : false));
  readonly stock = computed(() => (this.product() ? this.cart.stockFor(this.product()!, this.size(), this.variant()) : 0));

  /** What the shopper still has to choose before adding to cart. */
  readonly missingChoice = computed(() => {
    const p = this.product();
    if (!p) return '';
    const option = this.variantOptions().find(o => !this.picked()[o.name]);
    if (option) return `Please choose a ${option.name.toLowerCase()}.`;
    if (this.hasVariants() && !this.variant()) return 'This combination is not available. Please choose another.';
    if (this.hasVariants() && !this.variant()!.isAvailable) return 'This combination is sold out. Please choose another.';
    if (p.sizesEnabled && !this.hasVariants() && !this.size()) return 'Please choose a size.';
    const extra = (p.productOptions ?? []).find(o => !this.extras()[o.name]);
    return extra ? `Please choose a ${extra.name.toLowerCase()}.` : '';
  });
  readonly canBuy = computed(() => this.available() && this.store.canOrder());
  readonly buttonLabel = computed(() => {
    if (!this.available()) return 'Sold out';
    if (!this.missingChoice() && this.stock() < 1) return 'Sold out';
    return 'Add to Cart';
  });

  /** Variant values and extra choices, for the cart and the WhatsApp message. */
  readonly chosenOptions = computed(() => [
    ...(this.variant()?.options ?? []).map(({ name, value }) => ({ name, value })),
    ...(this.product()?.productOptions ?? []).filter(o => this.extras()[o.name]).map(o => ({ name: o.name, value: this.extras()[o.name] })),
  ]);
  readonly waLink = computed(() =>
    this.product() ? this.whatsapp.productLink(this.product()!, { size: this.hasVariants() ? '' : this.size(), options: this.chosenOptions(), price: this.price() }, this.quantity()) : '',
  );

  readonly paragraphs = computed(() => (this.product()?.description ?? '').split(/\n{2,}/).map(p => p.split('\n')));
  /**
   * Specifications: the product's values for each category attribute (label and unit,
   * in the category's order), then any other attribute values the product carries.
   */
  readonly specRows = computed(() => {
    const p = this.product();
    if (!p) return [];
    const rows: { label: string; value: string }[] = [];
    const defined = this.categoryAttributes();
    for (const a of defined) {
      const order = (a.values ?? []).map(v => v.trim().toLowerCase());
      const rank = (v: string) => { const i = order.indexOf(v.trim().toLowerCase()); return i < 0 ? order.length : i; };
      const values = productAttributeValues(p, a).sort((x, y) => rank(x) - rank(y));
      if (values.length) rows.push({ label: a.label, value: values.map(v => (a.unit ? `${v} ${a.unit}` : v)).join(', ') });
    }
    for (const extra of p.customAttributes ?? []) {
      if (defined.some(a => a.key === extra.key)) continue;
      const values = (extra.values ?? []).map(v => v.trim()).filter(Boolean);
      if (values.length) rows.push({ label: titleCase(extra.key.replace(/[_-]+/g, ' ')), value: values.join(', ') });
    }
    return rows;
  });

  /** Product details from DigiSmartShoppe (material, care, origin…) as label/value rows. */
  readonly detailRows = computed(() => {
    const p = this.product();
    const a = p?.attributes;
    if (!p) return [];
    const rows: [string, string | undefined][] = [
      ['Brand', p.brand],
      ['Material', a?.material],
      ['Fit / style', a?.fit],
      ['Pattern', a?.pattern],
      ['Occasion', a?.occasion],
      ['Care', a?.careInstructions],
      ['Country of origin', a?.countryOfOrigin],
      ['Manufacturer', a?.manufacturerDetails],
      ['Packer', a?.packerDetails],
      ['Importer', a?.importerDetails],
    ];
    return rows.filter(([, v]) => !!v?.trim()).map(([label, value]) => ({ label, value: value!.trim() }));
  });
  readonly dispatchInfo = computed(() => {
    const days = this.product()?.fulfillment?.handlingTimeDays;
    if (days === null || days === undefined) return '';
    return days === 0 ? 'Ships the same day.' : `Ships within ${days} business day${days === 1 ? '' : 's'}.`;
  });
  readonly returnInfo = computed(() => {
    const f = this.product()?.fulfillment;
    if (!f || f.returnable === undefined) return '';
    return f.returnable ? `Returnable within ${f.returnWindowDays ?? 7} days of delivery.` : 'This product is not returnable.';
  });
  readonly deliveryInfo = computed(() => {
    const s = this.store.shipping();
    if (!s) return '';
    if (!s.enabled || s.method === 'free') return 'Free delivery on every order.';
    const parts = [s.method === 'flat-rate' ? `Delivery ${this.store.formatPrice(s.fee)}.` : 'Delivery is calculated by weight at checkout.'];
    if (s.freeShippingEnabled && s.freeShippingThreshold > 0) parts.push(`Free on orders over ${this.store.formatPrice(s.freeShippingThreshold)}.`);
    return parts.join(' ');
  });

  readonly related = computed(() => {
    const p = this.product();
    if (!p) return [];
    const others = this.store.products().filter(o => o._id !== p._id);
    return [...others.filter(o => o.category?._id === p.category?._id), ...others.filter(o => o.category?._id !== p.category?._id)].slice(0, 4);
  });

  constructor() {
    effect(() => {
      const p = this.product();
      if (!p) return;
      this.title.setTitle(`${p.seo?.metaTitle?.trim() || p.name} | Radhe’s Thugil`);
      this.meta.updateTag({ name: 'description', content: p.seo?.metaDescription?.trim() || p.description?.trim() || `${p.name} from Radhe’s Thugil.` });
      this.imageIndex.set(0);
      this.quantity.set(1);
      this.extras.set({});
      this.showHint.set(false);
      this.cartMessage.set('');
      this.size.set(p.sizesEnabled && !hasVariants(p) ? p.sizes.find(s => s.isAvailable && s.stockQuantity > 0)?.name ?? '' : '');
      // Options with a single value are chosen for the shopper (as in DigiSmartShoppe).
      const single: Record<string, string> = {};
      for (const o of this.variantOptions()) if (o.values.length === 1) single[o.name] = o.values[0];
      this.picked.set(single);
    });
  }

  thumb(url: string): string { return sized(url, 160, 160); }
  changeQty(delta: number): void { this.quantity.update(q => Math.max(1, Math.min(this.stock() || 1, q + delta))); }
  pickSize(name: string): void { this.size.set(name); this.quantity.set(1); this.showHint.set(false); }
  pickExtra(name: string, value: string): void { this.extras.update(e => ({ ...e, [name]: value })); this.showHint.set(false); }

  /** Whether choosing this value (keeping the other choices) can be bought. */
  isValueAvailable(name: string, value: string): boolean {
    const chosen = this.picked();
    return (this.product()?.variants ?? []).some(
      v => v.isAvailable && v.stockQuantity > 0 && v.options.every(o => (o.name === name ? o.value === value : !chosen[o.name] || chosen[o.name] === o.value)),
    );
  }

  /** A CSS colour for a colour value ("Pink", "#f4c2c2"), or '' when it isn't one. */
  colorDot(value: string): string {
    const css = value.trim().toLowerCase().replace(/\s+/g, '');
    return typeof CSS !== 'undefined' && CSS.supports?.('color', css) ? css : '';
  }

  /** A photo for a value (used as a colour swatch). */
  swatchFor(name: string, value: string): string {
    const url = this.product()?.variants?.find(v => v.images.length && v.options.some(o => o.name === name && o.value === value))?.images[0]?.url;
    return url ? sized(url, 64, 64) : '';
  }

  pickVariant(name: string, value: string): void {
    let next = { ...this.picked(), [name]: value };
    // Keep only this choice when the others no longer form a sold combination.
    const matches = (this.product()?.variants ?? []).some(v => v.options.every(o => !next[o.name] || next[o.name] === o.value));
    if (!matches) next = { [name]: value };
    this.picked.set(next);
    this.imageIndex.set(0);
    this.quantity.set(1);
    this.showHint.set(false);
    this.cartMessage.set('');
  }

  add(): void {
    // Like DigiSmartShoppe: add to cart and open the mini cart.
    if (this.addSelection()) this.cart.drawerOpen.set(true);
  }

  /** Adds the selection and goes straight to checkout. */
  buyNow(): void {
    if (this.addSelection()) this.router.navigate(['/cart'], { queryParams: { step: 'checkout' } });
  }

  /** Order this selection in a WhatsApp chat (choices must be made first). */
  orderOnWhatsApp(event: Event): void {
    if (this.missingChoice()) {
      event.preventDefault();
      this.showHint.set(true);
    }
  }

  private addSelection(): boolean {
    const p = this.product();
    this.cartMessage.set('');
    if (this.missingChoice()) { this.showHint.set(true); return false; }
    if (!p || !this.canBuy() || this.stock() < 1) return false;
    const productOptions = (p.productOptions ?? []).map(o => ({ name: o.name, value: this.extras()[o.name] }));
    if (!this.cart.add(p, { size: this.size(), variant: this.variant(), productOptions }, this.quantity())) {
      this.cartMessage.set(`Only ${this.stock()} available — some may already be in your cart.`);
      return false;
    }
    return true;
  }
}
