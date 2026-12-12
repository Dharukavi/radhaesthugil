export interface DigiCategory {
  _id: string;
  name: string;
  slug?: string;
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

export interface DigiProduct {
  _id: string;
  name: string;
  description: string;
  price: number;
  compareAtPrice?: number;
  priceUnit?: string;
  category?: DigiCategory | null;
  images: ProductImage[];
  isAvailable: boolean;
  sizesEnabled: boolean;
  sizes: ProductSize[];
  stockQuantity: number;
  isPublished: boolean;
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
    };
  };
  products: DigiProduct[];
  selectedCountry?: string;
}

export interface ShippingSettings {
  enabled: boolean;
  method: string;
  fee: number;
  freeShippingEnabled: boolean;
  freeShippingThreshold: number;
}

export interface CartLine {
  productId: string;
  quantity: number;
  size: string;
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
  items: { productId: string; quantity: number; size?: string; productOptions?: { name: string; value: string }[] }[];
  paymentMethod: PaymentMethod;
  note?: string;
  shoppingCountry?: string;
  /** Hidden anti-spam field; always empty for real shoppers. */
  website?: string;
}

export interface PlacedOrder {
  orderNumber: string;
  status: string;
  currency: string;
  paymentMethod: PaymentMethod;
  subtotal: number;
  shippingFee: number;
  total: number;
  createdAt?: string;
  customer: { name: string };
  items: { name: string; size: string; productOptions: { name: string; value: string }[]; quantity: number; price: number; subtotal: number; isPreOrder: boolean; image?: string }[];
}

export interface OrderResponse {
  success: boolean;
  replayed?: boolean;
  receiptToken?: string;
  /** Printable receipt on DigiSmartShoppe, added by this site's server. */
  receiptUrl?: string;
  order: PlacedOrder;
}
