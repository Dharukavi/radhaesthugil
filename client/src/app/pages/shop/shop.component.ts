import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Meta, Title } from '@angular/platform-browser';
import { ActivatedRoute, Params, Router, RouterLink } from '@angular/router';
import { ProductCardComponent } from '../../components/product-card/product-card.component';
import { CategoryAttribute, DigiProduct } from '../../models';
import { StoreService, discountPercent, inStock, sized } from '../../services/store.service';
import { AGE_RANGES, COLLECTIONS, productAgeKeys } from '../../utils/collections';
import { MAX_CATEGORY_DEPTH, ShopCategory, categoryFromSegments, filterAttributes, productAttributeValues, subtreeIds } from '../../utils/categories';

type Sort = 'new' | 'price-asc' | 'price-desc' | 'offer';

/** A filter group: Brand, or a category attribute marked "show as filter". */
interface FilterGroup {
  /** URL parameter: "brand" or "f.<attribute key>". */
  param: string;
  label: string;
  unit: string;
  values: { value: string; label: string; count: number; selected: boolean }[];
}

const SITE = 'Radhe’s Thugil';
const DEFAULT_DESCRIPTION = 'Soft, breathable muslin baby wear from Radhe’s Thugil, Kumbakonam.';
const norm = (value: string): string => value.trim().toLowerCase();

/**
 * Shop and category pages, following DigiSmartShoppe's storefront:
 * clean category URLs (/shop/c/kids-diaper/…), category banner and SEO,
 * brand and attribute filters with counts (kept in the URL), and search
 * inside the current category.
 */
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
  private readonly titleService = inject(Title);
  private readonly meta = inject(Meta);
  private readonly params = toSignal(this.route.queryParamMap, { requireSync: true });
  private readonly path = toSignal(this.route.paramMap, { requireSync: true });
  readonly filtersOpen = signal(false);
  readonly showFullDescription = signal(false);

  readonly segments = computed(() => {
    const segments: string[] = [];
    for (let i = 1; i <= MAX_CATEGORY_DEPTH; i++) {
      const value = this.path().get('c' + i);
      if (!value) break;
      segments.push(value);
    }
    return segments;
  });
  readonly query = computed(() => this.params().get('q') ?? '');
  readonly sort = computed(() => (this.params().get('sort') as Sort) || 'new');
  readonly inStockOnly = computed(() => this.params().get('stock') === '1');
  /** Offers, New arrivals or Clearance (?collection=offers). */
  readonly collection = computed(() => COLLECTIONS.find(c => c.key === this.params().get('collection')));
  /** Collections with their product counts in the current category. */
  readonly collectionLinks = computed(() => {
    const base = this.scopedWithoutCollection();
    return COLLECTIONS.map(c => ({ ...c, count: base.filter(p => this.store.inCollection(p, c.key)).length })).filter(c => c.count > 0 || this.collection()?.key === c.key);
  });

  /** The category in the URL path; an unknown path shows all products (as in DigiSmartShoppe). */
  readonly activeCategory = computed<ShopCategory | undefined>(() =>
    this.segments().length ? categoryFromSegments(this.store.categories(), this.segments()) : undefined,
  );
  readonly unknownCategory = computed(() => this.segments().length > 0 && !!this.store.data() && !this.activeCategory());
  readonly trail = computed(() => this.store.categoryTrail(this.activeCategory()?._id));
  readonly subcategories = computed(() => {
    const c = this.activeCategory();
    return c ? this.store.categories().filter(x => x.parent === c._id) : [];
  });
  readonly banner = computed(() => (this.activeCategory()?.bannerUrl ? sized(this.activeCategory()!.bannerUrl, 1600, 500) : ''));
  readonly description = computed(() => (this.activeCategory()?.description ?? '').trim());
  readonly shortDescription = computed(() => this.description().split(/\n{2,}/)[0]);

  readonly title = computed(() => {
    const c = this.activeCategory();
    const k = this.collection();
    if (k && !this.query()) return c ? `${k.title}: ${c.name}` : k.title;
    if (this.query()) return c ? `“${this.query()}” in ${c.name}` : `Results for “${this.query()}”`;
    return c?.name ?? 'Shop all';
  });

  /** Products in the category (and its subcategories), matching the search, stock filter and collection. */
  private readonly scoped = computed(() => {
    const k = this.collection();
    return k ? this.scopedWithoutCollection().filter(p => this.store.inCollection(p, k.key)) : this.scopedWithoutCollection();
  });

  private readonly scopedWithoutCollection = computed(() => {
    const c = this.activeCategory();
    const ids = c ? subtreeIds(this.store.categories(), c._id) : null;
    const q = this.query().toLowerCase();
    return this.store.products().filter(p =>
      (!ids || (!!p.category?._id && ids.has(p.category._id))) &&
      (!q || searchText(p).includes(q)) &&
      (!this.inStockOnly() || inStock(p)),
    );
  });

  /** Filterable attributes of this category and its subcategories (all categories on /shop). */
  readonly attributes = computed<CategoryAttribute[]>(() => filterAttributes(this.store.categories(), this.activeCategory()?._id));

  /** Selected filter values by URL parameter, e.g. { brand: ['nalli'], 'f.fabric': ['silk'] }. */
  readonly selected = computed(() => {
    const map = new Map<string, string[]>();
    for (const key of this.params().keys) {
      if (key === 'brand' || key === 'age' || key.startsWith('f.')) map.set(key, this.params().getAll(key).filter(Boolean));
    }
    return map;
  });

  readonly groups = computed<FilterGroup[]>(() => {
    const scoped = this.scoped();
    const groups: FilterGroup[] = [];
    const build = (param: string, label: string, unit: string, valuesOf: (p: DigiProduct) => string[], known: string[], display?: (value: string) => string) => {
      // Counts in a group ignore that group's own choices, so several values can be ticked.
      const base = scoped.filter(p => this.matches(p, param));
      const chosen = (this.selected().get(param) ?? []).map(norm);
      const counts = new Map<string, { value: string; count: number }>();
      for (const value of known) counts.set(norm(value), { value, count: 0 });
      for (const p of base) for (const value of new Set(valuesOf(p).map(v => v.trim()))) {
        const entry = counts.get(norm(value)) ?? { value, count: 0 };
        entry.count++;
        counts.set(norm(value), entry);
      }
      const values = [...counts.entries()]
        .filter(([key, v]) => v.count > 0 || chosen.includes(key))
        .map(([key, v]) => ({ value: v.value, label: display ? display(v.value) : v.value, count: v.count, selected: chosen.includes(key) }));
      // A group whose only value covers every product doesn't narrow anything: hide it.
      if (!values.length || (values.length === 1 && !values[0].selected && values[0].count === base.length)) return;
      groups.push({ param, label, unit, values });
    };
    build('age', 'Baby’s age', '', productAgeKeys, AGE_RANGES.map(r => r.key), ageLabel);
    build('brand', 'Brand', '', p => (p.brand?.trim() ? [p.brand] : []), []);
    for (const a of this.attributes()) build('f.' + a.key, a.label, a.unit ?? '', p => productAttributeValues(p, a), a.values ?? []);
    return groups;
  });

  /** Active filters as removable chips, e.g. "Fabric: Silk". */
  readonly chips = computed(() => {
    const labels = new Map<string, string>([['brand', 'Brand'], ['age', 'Age'], ...this.attributes().map(a => ['f.' + a.key, a.label] as [string, string])]);
    const k = this.collection();
    return [
      ...(k ? [{ param: 'collection', value: k.key, label: k.title }] : []),
      ...[...this.selected().entries()].flatMap(([param, values]) => values.map(value => ({ param, value, label: `${labels.get(param) ?? param.replace(/^f\./, '')}: ${param === 'age' ? ageLabel(value) : value}` }))),
    ];
  });

  readonly results = computed(() => {
    let list = this.scoped().filter(p => this.matches(p));
    switch (this.sort()) {
      case 'price-asc': list = [...list].sort((a, b) => a.price - b.price); break;
      case 'price-desc': list = [...list].sort((a, b) => b.price - a.price); break;
      case 'offer': list = list.filter(p => discountPercent(p) > 0).sort((a, b) => discountPercent(b) - discountPercent(a)); break;
      default: break; // DigiSmartShoppe lists products newest first
    }
    return list;
  });

  constructor() {
    // Old links (/shop?category=<slug or id>) move to the clean category URL.
    effect(() => {
      const old = this.params().get('category');
      const categories = this.store.categories();
      if (!old || !this.store.data()) return;
      const c = categories.find(x => x._id === old || x.slug === old || x.segment === old);
      untracked(() => {
        const params: Params = this.currentParams();
        delete params['category'];
        this.router.navigate(c ? this.store.categoryLink(c._id) : ['/shop'], { queryParams: params, replaceUrl: true });
      });
    });

    // Keep the open category visible in the collapsible lists (its parents opened).
    effect(() => {
      const id = this.activeCategory()?._id;
      untracked(() => this.store.revealCategory(id));
    });

    // Page title and description from the category's SEO fields.
    effect(() => {
      const c = this.activeCategory();
      const k = this.collection();
      const title = c ? `${c.seo?.metaTitle?.trim() || c.name} | ${SITE}` : this.query() ? `Search | ${SITE}` : k ? `${k.title} | ${SITE}` : `Shop | ${SITE}`;
      const description = c ? c.seo?.metaDescription?.trim() || this.shortDescription() || `${c.name} from ${SITE}.` : DEFAULT_DESCRIPTION;
      untracked(() => {
        this.titleService.setTitle(title);
        this.meta.updateTag({ name: 'description', content: description.slice(0, 300) });
        this.meta.updateTag({ property: 'og:title', content: title });
        this.meta.updateTag({ property: 'og:description', content: description.slice(0, 300) });
        if (c?.bannerUrl || c?.imageUrl) this.meta.updateTag({ property: 'og:image', content: c.bannerUrl || c.imageUrl! });
        else this.meta.removeTag("property='og:image'");
      });
    });
  }

  /** Link to a category page; keeps search, sort and stock, and filters the new category also has. */
  categoryParams(id: string | undefined): Params {
    const keep = new Set(['brand', ...filterAttributes(this.store.categories(), id).map(a => 'f.' + a.key)]);
    const params: Params = {};
    for (const key of this.params().keys) {
      if (key === 'category') continue;
      if (key === 'q' || key === 'sort' || key === 'stock' || key === 'age' || key === 'collection' || keep.has(key)) params[key] = this.params().getAll(key);
    }
    return params;
  }

  categoryLink(id: string | undefined): string[] { return this.store.categoryLink(id); }

  toggle(param: string, value: string): void {
    if (param === 'collection') { this.set({ collection: null }); return; }
    const current = this.selected().get(param) ?? [];
    const next = current.some(v => norm(v) === norm(value)) ? current.filter(v => norm(v) !== norm(value)) : [...current, value];
    this.set({ [param]: next.length ? next : null });
  }

  set(params: Record<string, string | string[] | null>): void {
    this.router.navigate([], { relativeTo: this.route, queryParams: params, queryParamsHandling: 'merge', replaceUrl: true });
  }

  /** Searches this category when one is open (as DigiSmartShoppe's category pages do). */
  search(value: string): void { this.set({ q: value.trim() || null }); }

  /** Same search across the whole shop. */
  searchAll(): void { this.router.navigate(['/shop'], { queryParams: { q: this.query() || null } }); }

  clear(): void {
    this.router.navigate(this.activeCategory() ? this.store.categoryLink(this.activeCategory()!._id) : ['/shop'], { queryParams: {} });
  }

  clearAll(): void { this.router.navigate(['/shop'], { queryParams: {} }); }

  thumb(url: string): string { return sized(url, 120, 120); }

  /** Whether a product passes the brand and attribute filters (all groups, or all but one). */
  private matches(p: DigiProduct, skip = ''): boolean {
    for (const [param, values] of this.selected()) {
      if (param === skip || !values.length) continue;
      const wanted = values.map(norm);
      let have: string[];
      if (param === 'brand') have = p.brand?.trim() ? [p.brand] : [];
      else if (param === 'age') have = productAgeKeys(p);
      else {
        const key = param.slice(2);
        const a = this.attributes().find(x => x.key === key);
        have = a ? productAttributeValues(p, a) : (p.customAttributes?.find(x => x.key === key)?.values ?? []);
      }
      if (!have.some(v => wanted.includes(norm(v)))) return false;
    }
    return true;
  }

  private currentParams(): Params {
    const params: Params = {};
    for (const key of this.params().keys) params[key] = this.params().getAll(key);
    return params;
  }
}

function ageLabel(key: string): string {
  return AGE_RANGES.find(r => r.key === key.toLowerCase())?.label ?? key;
}

function searchText(p: DigiProduct): string {
  return [p.name, p.description, p.category?.name, p.brand, ...(p.customAttributes ?? []).flatMap(a => a.values)].filter(Boolean).join(' ').toLowerCase();
}
