export interface DigiCategory {
  _id: string;
  name: string;
  /** Stored with the parents' slugs in front, e.g. "kids-diaper--reusable-cotton-diaper". */
  slug?: string;
  parent?: string | null;
}

/** A category attribute (from the category's template, own and inherited). */
export interface CategoryAttribute {
  key: string;
  label: string;
  type: 'select' | 'multiselect' | 'text' | 'number';
  values: string[];
  unit?: string;
  /** Shown as a storefront filter. */
  filterable?: boolean;
  /** Offered as a variant option (Size, Color…). */
  isVariantOption?: boolean;
}

/** A category from the storefront's category tree, in the seller's order. */
export interface StoreCategory extends DigiCategory {
  slug: string;
  parent: string | null;
  sortOrder?: number;
  attributes?: CategoryAttribute[];
  description?: string;
  /** Tile image; empty means use a product photo. */
  imageUrl?: string;
  /** Wide banner for the category page. */
  bannerUrl?: string;
  seo?: { metaTitle: string; metaDescription: string };
}

export interface ProductImage {
  url: string;
  alt?: string;
}

export interface ProductSize {
  name: string;
  isAvailable: boolean;
  stockQuantity: number;
}

import type { ItemTax, OrderTax, PublicTaxSettings } from './utils/tax';

export interface OptionValue {
  name: string;
  value: string;
}

export interface PackageDimensions {
  lengthCm: number;
  widthCm: number;
  heightCm: number;
}

/** An enabled variant (size, colour, pattern…) priced for the shopping country. */
export interface ProductVariant {
  _id: string;
  options: OptionValue[];
  price: number;
  compareAtPrice: number | null;
  stockQuantity: number;
  images: ProductImage[];
  weightKg: number | null;
  dimensionsCm: PackageDimensions | null;
  isAvailable: boolean;
}

export interface ProductAttributes {
  material?: string;
  careInstructions?: string;
  fit?: string;
  pattern?: string;
  occasion?: string;
  countryOfOrigin?: string;
  manufacturerDetails?: string;
  packerDetails?: string;
  importerDetails?: string;
  hsnCode?: string;
  gstRate?: number | null;
  /** VAT countries: standard rate, zero-rated, exempt or vatRate. */
  vatTreatment?: 'standard' | 'zero' | 'exempt' | 'custom';
  vatRate?: number | null;
}

export interface ProductFulfillment {
  handlingTimeDays?: number | null;
  codAvailable?: boolean;
  returnable?: boolean;
  returnWindowDays?: number | null;
}

export interface DigiProduct {
  /** Seller's search keywords ("clearance" puts a product in the Clearance collection). */
  searchKeywords?: string[];
  isFeatured?: boolean;
  _id: string;
  name: string;
  description: string;
  /** Lowest enabled variant price for variant products. */
  price: number;
  compareAtPrice?: number | null;
  priceUnit?: string;
  category?: DigiCategory | null;
  images: ProductImage[];
  isAvailable: boolean;
  sizesEnabled: boolean;
  sizes: ProductSize[];
  /** Total stock of enabled variants for variant products. */
  stockQuantity: number;
  isPublished: boolean;
  weightKg?: number | null;
  dimensionsCm?: PackageDimensions | null;
  /** GST or VAT rate for the cart's tax estimate (0 when no tax applies). */
  taxRate?: number;
  brand?: string;
  highlights?: string[];
  videoUrl?: string;
  attributes?: ProductAttributes;
  fulfillment?: ProductFulfillment;
  seo?: { metaTitle?: string; metaDescription?: string };
  /** Choices that don't change price or stock (e.g. gift wrap). */
  productOptions?: { name: string; values: string[] }[];
  variantsEnabled?: boolean;
  variantOptions?: { name: string; values: string[] }[];
  variants?: ProductVariant[];
  /** Values for the category's attribute template, e.g. [{ key: 'fabric', values: ['Silk'] }]. */
  customAttributes?: { key: string; values: string[] }[];
}

export interface StoreMarket {
  country: string;
  name: string;
  currency: string;
}

export interface StorefrontData {
  store: {
    slug: string;
    storeName: string;
    whatsappNumber?: string;
    contact?: { email?: string; phone?: string };
    isActive: boolean;
    description?: string;
    address?: string;
    city?: string;
    state?: string;
    country?: string;
    postalCode?: string;
    settings: {
      storefront: {
        markets?: StoreMarket[];
        showWhatsAppButton?: boolean;
        showOutOfStockProducts?: boolean;
        logoUrl?: string;
      };
      shipping?: ShippingSettings;
      orders: { acceptNewOrders: boolean };
      payments?: { cashOnDelivery: boolean; manualPayment: boolean };
      regional?: { country?: string; currency?: string; timezone?: string };
      social?: Record<string, string | undefined>;
      /** Settings > Tax in DigiSmartShoppe, for the shopping country (off for exports). */
      tax?: PublicTaxSettings;
    };
  };
  products: DigiProduct[];
  /** Active categories with visible products, and their ancestors, in the seller's order. */
  categories?: StoreCategory[];
  selectedCountry?: string;
}

export type ShippingMethod = 'flat-rate' | 'free' | 'weight-based' | 'per-kg';

export interface WeightShippingTier {
  upToKg: number | null;
  fee: number;
}

/** Charge for one state: max(minimumCharge, baseFee + ratePerKg x weight). */
export interface StateShippingRule {
  ratePerKg: number;
  /** Rate per kg for express delivery; null when express isn't offered. */
  expressRatePerKg?: number | null;
  baseFee: number;
  minimumCharge: number;
}

export interface StateShippingRate {
  country: string;
  /** Round the order weight up to this step in kg; 0 charges the exact weight. */
  roundUpKg: 0 | 0.5 | 1;
  /** Charge the larger of actual and L x W x H (cm) / divisor; 0 = off. */
  volumetricDivisor?: 0 | 4000 | 5000 | 6000;
  expressEnabled?: boolean;
  codFee: number;
  codPercent: number;
  states: (StateShippingRule & { name: string })[];
  otherStates: StateShippingRule | null;
  postalRules?: { prefix: string; surcharge: number; noDelivery: boolean }[];
}

export interface ShippingSettings {
  enabled: boolean;
  method: ShippingMethod;
  fee: number;
  weightTiers?: WeightShippingTier[];
  stateRate?: StateShippingRate | null;
  stateRegions?: string[] | null;
  freeShippingEnabled: boolean;
  freeShippingThreshold: number;
  /** Free shipping for the shopper's country, by state (newer DigiSmartShoppe). */
  freeShipping?: import('./utils/free-shipping').FreeShippingRule | null;
}

export interface CartLine {
  productId: string;
  quantity: number;
  size: string;
  /** Variant products: the chosen variant. */
  variantId?: string;
  /** Choices that don't change price or stock. */
  productOptions?: OptionValue[];
}

export interface StoreConfig {
  region: string;
  country: string;
  locale: string;
  currency: string;
  storeSlug: string;
  storeName: string;
  platformConnected: boolean;
}

export type PaymentMethod = 'COD' | 'MANUAL';

/** What a shopper submits at checkout (DigiSmartShoppe recomputes all prices). */
export interface OrderRequest {
  idempotencyKey: string;
  customer: { name: string; phone: string; whatsapp?: string; email?: string };
  shippingAddress: { address: string; city: string; state?: string; postalCode?: string; country?: string };
  items: { productId: string; quantity: number; size?: string; variantId?: string; productOptions?: OptionValue[] }[];
  paymentMethod: PaymentMethod;
  note?: string;
  shoppingCountry?: string;
  shippingSpeed?: 'standard' | 'express';
  /** A coupon code the shopper applied; DigiSmartShoppe checks it again. */
  couponCode?: string;
  /** Hidden anti-spam field; always empty for real shoppers. */
  website?: string;
}

export interface PlacedOrder {
  orderNumber: string;
  status: string;
  currency: string;
  paymentMethod: PaymentMethod;
  subtotal: number;
  discount?: number;
  couponCode?: string;
  shippingFee: number;
  /** GST or VAT charged on the order; absent when the store doesn't charge tax. */
  tax?: OrderTax;
  total: number;
  createdAt?: string;
  customer: { name: string };
  items: { name: string; size: string; productOptions: { name: string; value: string }[]; quantity: number; price: number; subtotal: number; isPreOrder: boolean; image?: string; tax?: ItemTax }[];
}

export interface OrderResponse {
  success: boolean;
  replayed?: boolean;
  /** Private link token for the printable receipt (/receipt/:token on this site). */
  receiptToken?: string;
  order: PlacedOrder;
}

/** A coupon as DigiSmartShoppe shows it to shoppers (no limits or customer lists). */
export interface StorefrontCoupon {
  code: string;
  type: 'percentage' | 'fixed';
  value: number;
  maxDiscount: number | null;
  minOrderValue: number;
  description: string;
}

export interface CouponCheckResponse {
  success: boolean;
  message?: string;
  code?: string;
  minOrderValue?: number;
  coupon?: StorefrontCoupon;
  discount?: number;
}

/** An order as the shopper sees it when tracking it by order number and phone. */
export interface TrackedOrder {
  orderNumber: string;
  status: 'pending' | 'confirmed' | 'processing' | 'shipped' | 'delivered' | 'cancelled' | string;
  createdAt: string;
  updatedAt?: string;
  currency: string;
  paymentMethod: PaymentMethod;
  paymentStatus?: 'pending' | 'paid' | 'failed' | string;
  shippingSpeed?: 'standard' | 'express';
  customer: { name: string };
  shippingAddress: { address: string; city: string; state: string; country: string; postalCode: string };
  items: PlacedOrder['items'];
  subtotal: number;
  discount?: number;
  couponCode?: string;
  shippingFee: number;
  freeShippingDiscount?: number;
  tax?: OrderTax;
  total: number;
}

export interface TrackOrderResponse {
  success: boolean;
  message?: string;
  receiptToken?: string;
  order?: TrackedOrder;
}

/** A receipt as DigiSmartShoppe's public receipt link returns it. */
export interface Receipt {
  format: string;
  store: {
    storeName: string;
    logoUrl: string;
    email: string;
    phone: string;
    whatsappNumber: string;
    address: string;
    city: string;
    state: string;
    country: string;
    postalCode: string;
    timezone: string;
  };
  order: {
    orderNumber: string;
    createdAt: string;
    status: string;
    source?: string;
    currency: string;
    paymentMethod: string;
    paymentStatus?: string;
    customer: { name: string; phone: string; email: string };
    shippingAddress: { address: string; city: string; state: string; country: string; postalCode: string };
    items: { name: string; size: string; productOptions: OptionValue[]; quantity: number; price: number; subtotal: number; image: string; isPreOrder: boolean; tax?: ItemTax }[];
    subtotal: number;
    shippingFee: number;
    /** Coupon discount on the items, and the code used. */
    discount?: number;
    couponCode?: string;
    /** The coupon's offer: 10 (percentage) or 100 (fixed amount off). */
    couponType?: 'percentage' | 'fixed';
    couponValue?: number;
    /** Delivery charge waived by free shipping; shippingFee is what was charged. */
    freeShippingDiscount?: number;
    /** GST or VAT charged on the order (a tax invoice); absent otherwise. */
    tax?: OrderTax;
    total: number;
  };
}
