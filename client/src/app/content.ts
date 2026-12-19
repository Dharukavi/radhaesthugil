/**
 * Site copy that DigiSmartShoppe doesn't store (banners, policies, reviews).
 * Products, prices, categories, shipping fees and contact details come from DigiSmartShoppe.
 */

export interface Banner { eyebrow: string; title: string; highlight: string; text: string; image: string; cta: string; link: string; tone: 'plum' | 'lavender' | 'cream' }

export const banners: Banner[] = [
  { eyebrow: 'Premium muslin baby wear', title: 'Little ones,', highlight: 'wrapped in love', text: 'Soft, breathable everyday essentials for the cuddles, naps and little adventures.', image: 'assets/radhe-thugil-logo.jpeg', cta: 'Shop now', link: '/shop', tone: 'plum' },
  { eyebrow: 'Swaddles & wraps', title: 'Breathable comfort', highlight: 'for every nap', text: 'Airy muslin swaddles that keep newborns cosy without overheating.', image: 'assets/muslin-swaddle.jpeg', cta: 'Explore the collection', link: '/shop', tone: 'lavender' },
  { eyebrow: 'Gentle on delicate skin', title: 'Why parents', highlight: 'choose muslin', text: 'Naturally soft, absorbent and kind to sensitive skin, and it gets softer with every wash.', image: 'assets/why-muslin.jpeg', cta: 'Our story', link: '/about', tone: 'cream' },
];

export const promises = [
  { icon: '♡', title: 'Gentle on skin', text: 'Soft, breathable fabrics chosen for newborns' },
  { icon: '✿', title: '100% cotton muslin', text: 'Free from harsh dyes and synthetic blends' },
  { icon: '☼', title: 'Cool in every season', text: 'An airy weave that keeps little ones comfortable' },
  { icon: '✉', title: 'Easy WhatsApp orders', text: 'Chat with us to confirm sizes and delivery' },
];

/** Google Business Profile: "Read our Google reviews" in "Our happy customers" opens it. */
export const googleProfileUrl = 'https://share.google/XPs7jBZd9IrJsoCH0';
/** Google "write a review" link: the "Write a review" button and the receipt's Google QR code. */
export const googleWriteReviewUrl = 'https://share.google/CW9ZfdqEJFXCRkO4s';

/**
 * Reviews to show in "Our happy customers" when live Google reviews aren't set up
 * (GOOGLE_PLACES_API_KEY on the server). Copy real reviews from
 * your Google profile, for example:
 *   { name: 'Priya', place: 'Google review', text: 'So soft on my baby’s skin…' },
 */
export const reviews: { name: string; place: string; text: string; rating?: number }[] = [
  { name: 'Manoj Kumar', place: 'Google review', rating: 5, text: 'The dress is superb! The size (fit) is perfect, and the color is also very beautiful. Thank you for the quick delivery. I will definitely order again.' },
  { name: 'Bhagya', place: 'Google review', rating: 5, text: 'Very happy with the purchase! Beautiful baby dresses with excellent quality and lovely designs. Every dress is so cute and comfortable for my baby. The collection is amazing, prices are reasonable, and the customer service is very good. Highly recommended for all parents looking for cute outfits for their little ones! ❤️' },
];
/** Google rating shown above these reviews (live figures replace it when the Places API key is set). */
export const googleRating = { rating: 5.0, total: 2 };

/** Placeholder policy wording: please review and replace with the store's own terms. */
export const policies = [
  { id: 'shipping', title: 'Shipping', body: ['Orders are confirmed with you on WhatsApp before dispatch.', 'Delivery charges are shown in your bag before you order.', 'Delivery times depend on your location. We will share the expected date when we confirm your order.'] },
  { id: 'returns', title: 'Returns & exchanges', body: ['Please replace this with the store’s return and exchange policy.', 'If an item arrives damaged, message us on WhatsApp within 48 hours with photos or an unboxing video.'] },
  { id: 'care', title: 'Fabric care', body: ['Wash in cold water with a mild, fragrance-free detergent.', 'Avoid fabric softeners and bleach. Dry in the shade to keep colours soft.', 'Muslin naturally gets softer with every wash.'] },
];

export const whyMuslin = [
  { title: 'Breathable', text: 'The open weave lets air flow and helps prevent overheating.' },
  { title: 'Soft & gentle', text: 'Kind to delicate, sensitive skin from day one.' },
  { title: 'Absorbent', text: 'Perfect for everyday wear, feeds and naps.' },
  { title: 'Durable', text: 'Gets softer with every wash and lasts for years.' },
];

/**
 * Receipt (invoice) details that DigiSmartShoppe doesn't store, laid out in the
 * store's own receipt format. Order, customer, items and totals come from DigiSmartShoppe.
 */
export const invoice = {
  billFrom: {
    name: 'RADHE’S THUGIL',
    lines: ['46, AROKIASWAMY NAGAR,', 'SRINAGAR COLONY,', 'KUMBAKONAM - 612001'],
    /** Registered business name shown above the GSTIN. */
    gstName: 'GVI Enterprises',
    gstin: '33DCFPG0284L1ZN',
    /** Used when DigiSmartShoppe has no business email or phone. */
    email: 'mokitharadhesj@gmail.com',
    mobile: '9566232338',
  },
  /** HSN code, GST rate and MRP come from each product in DigiSmartShoppe (Product details).
   *  Total GST % when a product has no GST rate there (split equally into CGST and SGST). */
  defaultGstRate: 5,
  /** HSN code when a product has none in DigiSmartShoppe (Product details → HSN code). */
  defaultHsn: '',
  /** Selling prices include GST; the receipt shows the taxable value and the tax inside it. */
  pricesIncludeGst: true,
  /** Invoice number printed for an order. */
  invoiceNumber: (orderNumber: string) => orderNumber.replace(/^ORD-/i, 'INV-'),
  /**
   * Review QR codes. googleReviewUrl opens Google's "write a review" for the store.
   * Leave customerReviewUrl empty to collect the review in a WhatsApp chat with the store.
   */
  googleReviewUrl: 'https://share.google/CW9ZfdqEJFXCRkO4s',
  customerReviewUrl: '',
  instagramHandle: 'radhes_thugil',
};
