import { CategoryAttribute, DigiProduct, StoreCategory } from '../models';

/**
 * Category tree helpers, following DigiSmartShoppe's storefront
 * (features/storefront/category-url.ts).
 *
 * Clean category URLs: /shop/c/kids-diaper/reusable-cotton-diaper. Each segment
 * is that level's own slug: DigiSmartShoppe stores slugs with the parents'
 * slugs in front ("kids-diaper--reusable-cotton-diaper"), so it is the last part.
 */

/** Deepest category level in a URL (DigiSmartShoppe's category depth limit). */
export const MAX_CATEGORY_DEPTH = 5;

/** A category as this site shows it: tree position, photo and product count. */
export interface ShopCategory extends StoreCategory {
  /** The category's own URL segment. */
  segment: string;
  /** Nesting level: 0 for top-level categories. */
  depth: number;
  /** Tile photo: the category image, else the first product photo in it. */
  image: string;
  /** Visible products in the category and its subcategories. */
  count: number;
}

export const categorySegment = (category: { _id: string; slug?: string }): string =>
  (category.slug || '').split('--').filter(Boolean).pop() || category._id;

/** The category and its ancestors, top level first. */
export function categoryTrail<T extends { _id: string; parent?: string | null }>(categories: T[], id: string | undefined): T[] {
  const byId = new Map(categories.map(c => [c._id, c]));
  const trail: T[] = [];
  const seen = new Set<string>();
  for (let current = id ? byId.get(id) : undefined; current && !seen.has(current._id); current = current.parent ? byId.get(current.parent) : undefined) {
    seen.add(current._id);
    trail.unshift(current);
  }
  return trail;
}

/** Router link for a category page, e.g. ['/shop', 'c', 'kids-diaper', 'reusable-cotton-diaper']. */
export function categoryLink(categories: ShopCategory[], id: string | undefined): string[] {
  const trail = categoryTrail(categories, id);
  return trail.length ? ['/shop', 'c', ...trail.map(c => c.segment)] : ['/shop'];
}

/** The category a URL path points to, walking down level by level. */
export function categoryFromSegments(categories: ShopCategory[], segments: string[]): ShopCategory | undefined {
  let parent: string | null = null;
  let found: ShopCategory | undefined;
  for (const segment of segments) {
    const wanted = safeDecode(segment).toLowerCase();
    found = categories.find(c => (c.parent || null) === parent && c.segment.toLowerCase() === wanted);
    if (!found) return undefined;
    parent = found._id;
  }
  return found;
}

/** The category and all its subcategories. */
export function subtreeIds(categories: { _id: string; parent?: string | null }[], id: string): Set<string> {
  const ids = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const c of categories) if (c.parent && ids.has(c.parent) && !ids.has(c._id)) { ids.add(c._id); grew = true; }
  }
  return ids;
}

/**
 * Builds the shop's category list from the storefront response: the seller's
 * tree and order when DigiSmartShoppe sends categories, otherwise the categories
 * found on products (older responses), so the site keeps working either way.
 */
export function buildCategories(listed: StoreCategory[] | undefined, products: DigiProduct[]): ShopCategory[] {
  let source: StoreCategory[] = listed?.length
    ? listed.map(c => ({ ...c, parent: c.parent || null }))
    : uniqueProductCategories(products);
  // A parent that isn't listed (hidden or inactive) makes the category top level.
  const known = new Set(source.map(c => c._id));
  source = source.map(c => (c.parent && !known.has(c.parent) ? { ...c, parent: null } : c));

  const children = new Map<string | null, StoreCategory[]>();
  for (const c of source) children.set(c.parent, [...(children.get(c.parent) ?? []), c]);
  for (const list of children.values()) list.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));

  const result: ShopCategory[] = [];
  const visit = (parent: string | null, depth: number, seen: Set<string>): void => {
    for (const c of children.get(parent) ?? []) {
      if (seen.has(c._id) || depth >= MAX_CATEGORY_DEPTH) continue;
      seen.add(c._id);
      const ids = subtreeIds(source, c._id);
      const inside = products.filter(p => p.category?._id && ids.has(p.category._id));
      result.push({ ...c, segment: categorySegment(c), depth, count: inside.length, image: c.imageUrl || inside[0]?.images?.[0]?.url || '' });
      visit(c._id, depth + 1, seen);
    }
  };
  visit(null, 0, new Set());
  return result.filter(c => c.count > 0);
}

function uniqueProductCategories(products: DigiProduct[]): StoreCategory[] {
  const map = new Map<string, StoreCategory>();
  for (const p of products) {
    const c = p.category;
    if (c?._id && !map.has(c._id)) map.set(c._id, { _id: c._id, name: c.name, slug: c.slug || slugifyName(c.name), parent: c.parent || null });
  }
  return [...map.values()];
}

/** Filterable attributes of a category and its subcategories (of all categories when none is chosen). */
export function filterAttributes(categories: ShopCategory[], categoryId: string | undefined): CategoryAttribute[] {
  const ids = categoryId ? subtreeIds(categories, categoryId) : new Set(categories.map(c => c._id));
  const byKey = new Map<string, CategoryAttribute>();
  for (const c of categories) {
    if (!ids.has(c._id)) continue;
    for (const a of c.attributes ?? []) {
      if (!a.filterable || a.type === 'text') continue;
      const existing = byKey.get(a.key);
      byKey.set(a.key, existing ? { ...existing, values: [...new Set([...existing.values, ...a.values])] } : a);
    }
  }
  return [...byKey.values()];
}

/**
 * A product's values for an attribute: its category details, plus the values of
 * a variant option with the same name (so a Size filter finds products sold in that size).
 */
export function productAttributeValues(product: DigiProduct, attribute: Pick<CategoryAttribute, 'key' | 'label'>): string[] {
  const own = product.customAttributes?.find(a => a.key === attribute.key)?.values ?? [];
  const label = attribute.label.trim().toLowerCase();
  const fromVariants = product.variantsEnabled
    ? (product.variants ?? []).filter(v => v.isAvailable).flatMap(v => v.options.filter(o => o.name.trim().toLowerCase() === label).map(o => o.value))
    : [];
  const fromSizes = label === 'size' && product.sizesEnabled ? product.sizes.filter(s => s.isAvailable).map(s => s.name) : [];
  return [...new Set([...own, ...fromVariants, ...fromSizes].map(v => v.trim()).filter(Boolean))];
}

function safeDecode(value: string): string {
  try { return decodeURIComponent(value); } catch { return value; }
}

function slugifyName(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}
