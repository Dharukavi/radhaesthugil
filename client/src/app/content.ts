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

/**
 * SAMPLE reviews so the layout can be previewed. Replace with real customer reviews
 * (with their permission) before the site goes live, or empty the list to hide the section.
 */
export const reviews: { name: string; place: string; text: string }[] = [
  { name: 'Sample review', place: 'Replace with a customer name', text: 'Replace this with a real customer review: what they bought and what they loved about it.' },
  { name: 'Sample review', place: 'Replace with a customer name', text: 'A second real review goes here. Short, specific quotes about softness and fit work best.' },
  { name: 'Sample review', place: 'Replace with a customer name', text: 'A third real review goes here. You can copy these from Instagram or WhatsApp messages.' },
];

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
