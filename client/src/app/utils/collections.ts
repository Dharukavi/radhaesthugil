import type { DigiProduct } from '../models';

/**
 * Shop collections (Offers, New arrivals, Clearance) and the baby-age filter.
 * Everything is worked out from what DigiSmartShoppe already sends, so the
 * seller manages it from DigiSmartShoppe:
 *  - Offers: products with an MRP above the price (a discount).
 *  - New arrivals: products added in the last `newArrivalDays` days. The date comes
 *    from the product id (MongoDB ids start with their creation time); DigiSmartShoppe
 *    lists products newest first, so the newest few count when none are that recent.
 *  - Clearance: products with "clearance" in their search keywords, or in a
 *    category whose name has "clearance".
 *  - Baby age: read from the sizes, variant options, attributes and name
 *    ("0-3M", "6-9 Months", "1-2 Years", "Age: 3 Year", "Newborn").
 */
export const collectionSettings = {
  newArrivalDays: 30,
  /** How many of the newest products count as new when none were added in the last `newArrivalDays` days. */
  newArrivalFallbackCount: 4,
  clearanceKeyword: 'clearance',
};

export type CollectionKey = 'offers' | 'new' | 'clearance';

export interface Collection {
  key: CollectionKey;
  title: string;
  eyebrow: string;
  text: string;
  badge: string;
}

export const COLLECTIONS: Collection[] = [
  { key: 'offers', title: 'Offers', eyebrow: 'Save more', text: 'Soft muslin favourites at special prices.', badge: 'Offer' },
  { key: 'new', title: 'New arrivals', eyebrow: 'Just in', text: 'The latest additions to our little range.', badge: 'New' },
  { key: 'clearance', title: 'Clearance', eyebrow: 'Last pieces', text: 'Final sizes and colours, priced to clear.', badge: 'Clearance' },
];

/** Age ranges in months: [from, to). */
export interface AgeRange { key: string; label: string; short: string; from: number; to: number }

export const AGE_RANGES: AgeRange[] = [
  { key: 'newborn', label: 'Newborn', short: 'Newborn', from: 0, to: 1 },
  { key: '0-3m', label: '0–3 months', short: '0-3M', from: 0, to: 3 },
  { key: '3-6m', label: '3–6 months', short: '3-6M', from: 3, to: 6 },
  { key: '6-12m', label: '6–12 months', short: '6-12M', from: 6, to: 12 },
  { key: '1-2y', label: '1–2 years', short: '1-2Y', from: 12, to: 24 },
  { key: '2-3y', label: '2–3 years', short: '2-3Y', from: 24, to: 36 },
  { key: '3y+', label: '3 years and up', short: '3Y+', from: 36, to: 240 },
];

/** When the product was added, from its MongoDB id (0 when the id isn't one). */
export function productCreatedAt(product: Pick<DigiProduct, '_id'>): number {
  return /^[0-9a-f]{24}$/i.test(product._id) ? parseInt(product._id.slice(0, 8), 16) * 1000 : 0;
}

/** Ids of the new arrivals among products listed newest first (DigiSmartShoppe's order). */
export function newArrivalIds(products: DigiProduct[], now = Date.now()): Set<string> {
  const since = now - collectionSettings.newArrivalDays * 86_400_000;
  const recent = products.filter(p => productCreatedAt(p) >= since);
  return new Set((recent.length ? recent : products.slice(0, collectionSettings.newArrivalFallbackCount)).map(p => p._id));
}

export function isClearance(product: DigiProduct): boolean {
  const word = collectionSettings.clearanceKeyword;
  return (product.searchKeywords ?? []).some(k => k.toLowerCase().includes(word)) || !!product.category?.name?.toLowerCase().includes(word);
}

const MONTH = /^(m|mo|mos|mon|month|months|mth|mths)$/;
const YEAR = /^(y|yr|yrs|year|years)$/;

/**
 * Age spans in months that a text mentions: "0-3M" → [0, 3], "1-2 Years" → [12, 24],
 * "6M-1Y" → [6, 12], "Age: 3 Year" → [36, 48], "Newborn" → [0, 1].
 */
export function ageSpans(text: string): [number, number][] {
  const spans: [number, number][] = [];
  const t = text.toLowerCase();
  if (/\b(new\s*born|nb)\b/.test(t)) spans.push([0, 1]);
  const unit = (u: string | undefined): number => (u && YEAR.test(u) ? 12 : u && MONTH.test(u) ? 1 : 0);
  const range = /(\d+(?:\.\d+)?)\s*([a-z]+)?\s*(?:-|–|to)\s*(\d+(?:\.\d+)?)\s*([a-z]+)/g;
  let used = t;
  for (const m of t.matchAll(range)) {
    const second = unit(m[4]);
    if (!second) continue;
    const first = unit(m[2]) || second;
    spans.push([Number(m[1]) * first, Number(m[3]) * second]);
    used = used.replace(m[0], ' ');
  }
  for (const m of used.matchAll(/(\d+(?:\.\d+)?)\s*(\+)?\s*([a-z]+)\s*(\+)?/g)) {
    const u = unit(m[3]);
    if (!u) continue;
    const from = Number(m[1]) * u;
    spans.push([from, m[2] || m[4] ? 240 : from + (u === 12 ? 12 : 1)]);
  }
  return spans.filter(([a, b]) => b > a && a < 240);
}

/** Every age span a product is sold for. */
export function productAgeSpans(product: DigiProduct): [number, number][] {
  const texts = [
    ...(product.sizesEnabled ? product.sizes.filter(s => s.isAvailable).map(s => s.name) : []),
    ...(product.variantsEnabled ? (product.variants ?? []).filter(v => v.isAvailable).flatMap(v => v.options.map(o => o.value)) : []),
    ...(product.customAttributes ?? []).filter(a => /age|size/i.test(a.key)).flatMap(a => a.values),
  ];
  const spans = texts.flatMap(ageSpans);
  // The name is a last resort ("Padded Underwear I Age: 3 Year").
  return spans.length ? spans : ageSpans(product.name);
}

/** Age range keys a product fits (spans that overlap the range). */
export function productAgeKeys(product: DigiProduct): string[] {
  const spans = productAgeSpans(product);
  return AGE_RANGES.filter(r => spans.some(([a, b]) => a < r.to && b > r.from)).map(r => r.key);
}
