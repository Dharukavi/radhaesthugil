import { storeConfig } from '../config/store.js';

interface DigiStorefront {
  store: {
    slug: string;
    storeName: string;
    country?: string;
    settings?: { regional?: { country?: string; currency?: string; timezone?: string } };
  };
  products: unknown[];
  selectedCountry?: string;
}

const apiBaseUrl = (process.env.DIGISMARTSHOPPE_API_BASE_URL ?? 'https://digismartshoppe-staging-api.onrender.com').replace(/\/+$/, '');
const cachedStorefronts = new Map<string, { value: DigiStorefront; expiresAt: number }>();

export async function getDigiSmartShoppeStorefront(country?: string): Promise<DigiStorefront> {
  const cacheKey = country ?? 'default';
  const cachedStorefront = cachedStorefronts.get(cacheKey);
  if (cachedStorefront && cachedStorefront.expiresAt > Date.now()) return cachedStorefront.value;

  const endpoint = new URL(`${apiBaseUrl}/api/storefront/${encodeURIComponent(storeConfig.storeSlug)}`);
  if (country) endpoint.searchParams.set('country', country);
  const response = await fetch(endpoint, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`DigiSmartShoppe storefront request failed with HTTP ${response.status}.`);

  const storefront = await response.json() as DigiStorefront;
  if (!storefront.store || storefront.store.slug !== storeConfig.storeSlug || !Array.isArray(storefront.products)) {
    throw new Error('DigiSmartShoppe returned a different or invalid storefront.');
  }
  cachedStorefronts.set(cacheKey, { value: storefront, expiresAt: Date.now() + 30_000 });
  return storefront;
}

export interface DigiOrderResult { status: number; body: Record<string, unknown> }

/**
 * Places a shopper's order through DigiSmartShoppe's public checkout
 * (POST /api/storefront/:slug/orders). DigiSmartShoppe recomputes prices,
 * stock, delivery and totals, so the order shows up in the seller's dashboard.
 */
export async function placeDigiSmartShoppeOrder(order: unknown, shopperIp?: string): Promise<DigiOrderResult> {
  const endpoint = `${apiBaseUrl}/api/storefront/${encodeURIComponent(storeConfig.storeSlug)}/orders`;
  const headers: Record<string, string> = { accept: 'application/json', 'content-type': 'application/json' };
  if (shopperIp) headers['x-forwarded-for'] = shopperIp;
  const response = await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify(order), signal: AbortSignal.timeout(30000) });
  let body: Record<string, unknown> = {};
  try { body = await response.json() as Record<string, unknown>; } catch { /* non-JSON error page */ }
  // The storefront is cached for 30 seconds; drop it so stock refreshes after an order.
  if (response.ok) cachedStorefronts.clear();
  return { status: response.status, body };
}

/**
 * Checks a coupon code against the seller's rules in DigiSmartShoppe
 * (POST /api/storefront/:slug/coupon): active dates, minimum order,
 * usage limits and customers. The order is checked again when placed.
 */
export async function checkDigiSmartShoppeCoupon(check: { code: string; subtotal: number; phone?: string; shoppingCountry?: string }, shopperIp?: string): Promise<DigiOrderResult> {
  const endpoint = `${apiBaseUrl}/api/storefront/${encodeURIComponent(storeConfig.storeSlug)}/coupon`;
  const headers: Record<string, string> = { accept: 'application/json', 'content-type': 'application/json' };
  if (shopperIp) headers['x-forwarded-for'] = shopperIp;
  const response = await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify(check), signal: AbortSignal.timeout(20000) });
  let body: Record<string, unknown> = {};
  try { body = await response.json() as Record<string, unknown>; } catch { /* non-JSON error page */ }
  return { status: response.status, body };
}

/** Receipt link tokens issued by DigiSmartShoppe: order id, a dot, then a 32-character signature. */
export const receiptTokenPattern = /^[a-f\d]{24}\.[A-Za-z0-9_-]{32}$/i;

/** Loads a placed order's receipt through DigiSmartShoppe's private receipt link (GET /api/receipts/:token). */
export async function getDigiSmartShoppeReceipt(token: string, shopperIp?: string): Promise<DigiOrderResult> {
  const headers: Record<string, string> = { accept: 'application/json' };
  if (shopperIp) headers['x-forwarded-for'] = shopperIp;
  const response = await fetch(`${apiBaseUrl}/api/receipts/${encodeURIComponent(token)}`, { headers, signal: AbortSignal.timeout(20000) });
  let body: Record<string, unknown> = {};
  try { body = await response.json() as Record<string, unknown>; } catch { /* non-JSON error page */ }
  return { status: response.status, body };
}

/**
 * Looks up an order for the shopper by order number and the phone used at
 * checkout (POST /api/storefront/:slug/orders/track). DigiSmartShoppe checks
 * both and limits attempts, so order numbers alone reveal nothing.
 */
export async function trackDigiSmartShoppeOrder(lookup: { orderNumber: string; phone: string }, shopperIp?: string): Promise<DigiOrderResult> {
  const endpoint = `${apiBaseUrl}/api/storefront/${encodeURIComponent(storeConfig.storeSlug)}/orders/track`;
  const headers: Record<string, string> = { accept: 'application/json', 'content-type': 'application/json' };
  if (shopperIp) headers['x-forwarded-for'] = shopperIp;
  const response = await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify(lookup), signal: AbortSignal.timeout(20000) });
  let body: Record<string, unknown> = {};
  try { body = await response.json() as Record<string, unknown>; } catch { /* non-JSON error page */ }
  return { status: response.status, body };
}
