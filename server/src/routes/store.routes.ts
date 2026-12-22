import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { databaseReady } from '../config/database.js';
import { storeConfig } from '../config/store.js';
import { OrderModel } from '../models/order.js';
import { ProductModel, starterProducts } from '../models/product.js';
import { getGoogleReviews } from '../services/google-reviews.service.js';
import { getDigiSmartShoppeReceipt, getDigiSmartShoppeStorefront, placeDigiSmartShoppeOrder, receiptTokenPattern, trackDigiSmartShoppeOrder, checkDigiSmartShoppeCoupon } from '../services/digismartshoppe.service.js';

export const storeRouter = Router();

storeRouter.get('/storefront', async (request, response) => {
  const country = typeof request.query['country'] === 'string' ? request.query['country'] : undefined;
  try {
    response.json(await getDigiSmartShoppeStorefront(country));
  } catch (error) {
    response.status(502).json({ message: 'The DigiSmartShoppe storefront is not responding. Please try again shortly.' });
    console.warn(error instanceof Error ? error.message : error);
  }
});

// Checkout: forwards the shopper's order to DigiSmartShoppe, which validates it and saves it for the seller.
storeRouter.post('/storefront/orders', async (request, response) => {
  if (!request.body || typeof request.body !== 'object' || Array.isArray(request.body)) {
    response.status(400).json({ success: false, message: 'Unable to place this order.' });
    return;
  }
  try {
    const result = await placeDigiSmartShoppeOrder(request.body, request.ip);
    response.status(result.status).json(result.body);
  } catch (error) {
    console.warn(error instanceof Error ? error.message : error);
    response.status(502).json({ success: false, message: 'We couldn’t reach the store to place your order. Please try again.' });
  }
});

// Coupon codes: checked against the seller's coupon rules in DigiSmartShoppe.
storeRouter.post('/storefront/coupon', async (request, response) => {
  response.set('Cache-Control', 'no-store');
  const { code, subtotal, phone, shoppingCountry } = (request.body ?? {}) as Record<string, unknown>;
  if (typeof code !== 'string' || !code.trim() || code.length > 64 || typeof subtotal !== 'number' || !Number.isFinite(subtotal) || subtotal < 0
    || (phone !== undefined && (typeof phone !== 'string' || phone.length > 30))
    || (shoppingCountry !== undefined && (typeof shoppingCountry !== 'string' || shoppingCountry.length > 4))) {
    response.status(400).json({ success: false, message: 'Enter a coupon code.' });
    return;
  }
  try {
    const result = await checkDigiSmartShoppeCoupon({ code: code.trim(), subtotal, ...(phone ? { phone } : {}), ...(shoppingCountry ? { shoppingCountry } : {}) }, request.ip);
    response.status(result.status).json(result.body);
  } catch (error) {
    console.warn(error instanceof Error ? error.message : error);
    response.status(502).json({ success: false, message: 'Unable to check this coupon code right now. Please try again.' });
  }
});

// Order tracking: the order number and the phone used at checkout, checked by DigiSmartShoppe.
storeRouter.post('/storefront/orders/track', async (request, response) => {
  response.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' });
  const { orderNumber, phone } = (request.body ?? {}) as { orderNumber?: unknown; phone?: unknown };
  if (typeof orderNumber !== 'string' || !/^[A-Za-z0-9-]{1,40}$/.test(orderNumber.trim()) || typeof phone !== 'string' || !/^[+()\d\s-]{7,30}$/.test(phone.trim())) {
    response.status(400).json({ success: false, message: 'Enter your order number and the phone number you used at checkout.' });
    return;
  }
  try {
    const result = await trackDigiSmartShoppeOrder({ orderNumber: orderNumber.trim().toUpperCase(), phone: phone.trim() }, request.ip);
    // Older DigiSmartShoppe versions don't have order tracking yet.
    if (result.status === 404 && result.body['code'] !== 'ORDER_NOT_FOUND') {
      response.status(503).json({ success: false, message: 'Order tracking is not available yet. Please contact the store.' });
      return;
    }
    response.status(result.status).json(result.body);
  } catch (error) {
    console.warn(error instanceof Error ? error.message : error);
    response.status(502).json({ success: false, message: 'Order tracking is not available right now. Please try again shortly.' });
  }
});

// Live Google reviews for "Our happy customers" (off unless the Places API key and place ID are set).
storeRouter.get('/reviews', async (_request, response) => {
  try {
    response.json(await getGoogleReviews());
  } catch (error) {
    console.warn(error instanceof Error ? error.message : error);
    response.json({ enabled: false, rating: null, total: 0, url: '', reviews: [] });
  }
});

// Receipt for a placed order, shown on this site at /receipt/:token.
storeRouter.get('/receipts/:token', async (request, response) => {
  response.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' });
  const token = request.params.token;
  if (!receiptTokenPattern.test(token)) {
    response.status(404).json({ success: false, message: 'This receipt link is not valid.' });
    return;
  }
  try {
    const result = await getDigiSmartShoppeReceipt(token, request.ip);
    response.status(result.status).json(result.body);
  } catch (error) {
    console.warn(error instanceof Error ? error.message : error);
    response.status(502).json({ success: false, message: 'Unable to load this receipt.' });
  }
});

storeRouter.get('/config', async (_request, response) => {
  try {
    const storefront = await getDigiSmartShoppeStorefront();
    const regional = storefront.store.settings?.regional;
    const platformCountry = regional?.country?.toUpperCase();
    const region = platformCountry === 'INDIA' ? 'IN' : storeConfig.region;
    response.json({
      ...storeConfig,
      region,
      country: storefront.store.country ?? regional?.country ?? storeConfig.country,
      currency: regional?.currency ?? storeConfig.currency,
      locale: region === 'IN' ? 'en-IN' : storeConfig.locale,
      storeName: storefront.store.storeName,
      platformConnected: true,
    });
  } catch {
    response.json({ ...storeConfig, storeName: 'Radhe’s Thugil', platformConnected: false });
  }
});

storeRouter.get('/products', async (_request, response, next) => {
  if (!databaseReady) {
    response.setHeader('X-Store-Mode', 'catalogue-preview');
    response.json(starterProducts.map((product) => ({ ...product, _id: product.slug })));
    return;
  }
  try {
    const products = await ProductModel.find({ active: true }).sort({ createdAt: 1 }).lean();
    response.json(products.map((product) => ({ ...product, _id: product.slug })));
  } catch (error) { next(error); }
});

storeRouter.post('/orders', async (request, response, next) => {
  if (!databaseReady) {
    response.status(503).json({ message: 'The catalogue is available in preview, but MongoDB must be running to save orders.' });
    return;
  }
  try {
    const { customer, items } = request.body as {
      customer?: { name?: string; email?: string; phone?: string; address?: string };
      items?: { productId?: string; quantity?: number }[];
    };
    if (!customer || !items?.length || items.length > 20) {
      response.status(400).json({ message: 'Please add an item and complete all delivery details.' });
      return;
    }
    const { name, email, phone, address } = customer;
    if (![name, email, phone, address].every((value) => typeof value === 'string' && value.trim())) {
      response.status(400).json({ message: 'Please complete your name, email, phone, and delivery address.' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email!)) {
      response.status(400).json({ message: 'Please enter a valid email address.' });
      return;
    }
    const requested = items.map(({ productId, quantity }) => ({ productId, quantity }));
    if (requested.some((item) => !item.productId || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item.productId) || !Number.isInteger(item.quantity) || item.quantity! < 1 || item.quantity! > 20)) {
      response.status(400).json({ message: 'Please check the items in your bag and try again.' });
      return;
    }
    const ids = requested.map((item) => item.productId!);
    const products = await ProductModel.find({ slug: { $in: ids }, active: true }).lean();
    if (products.length !== new Set(ids).size) {
      response.status(400).json({ message: 'One of these little finds is no longer available. Refresh your bag and try again.' });
      return;
    }
    const orderItems = requested.map(({ productId, quantity }) => {
      const product = products.find((item) => item.slug === productId)!;
      return { productId: product._id, name: product.name, quantity: quantity!, unitPrice: product.price };
    });
    const total = orderItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
    const orderNumber = `RT-${new Date().toISOString().slice(0, 10).replaceAll('-', '')}-${randomUUID().slice(0, 6).toUpperCase()}`;
    await OrderModel.create({ storeSlug: storeConfig.storeSlug, orderNumber, customer: { name, email, phone, address }, items: orderItems, total, currency: storeConfig.currency });
    response.status(201).json({ orderNumber, total, currency: storeConfig.currency });
  } catch (error) { next(error); }
});
