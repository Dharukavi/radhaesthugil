import mongoose from 'mongoose';

const { Schema } = mongoose;

const productSchema = new Schema({
  storeSlug: { type: String, required: true, index: true },
  slug: { type: String, required: true, unique: true, trim: true },
  name: { type: String, required: true, trim: true },
  category: { type: String, enum: ['clothing', 'swaddles'], required: true },
  detail: { type: String, required: true, trim: true },
  price: { type: Number, required: true, min: 1 },
  badge: { type: String, required: true },
  image: { type: String, required: true },
  colors: { type: [String], default: [] },
  active: { type: Boolean, default: true },
}, { timestamps: true });

export const ProductModel = mongoose.models['Product'] ?? mongoose.model('Product', productSchema);

export const starterProducts = [
  { slug: 'garden-swaddle', name: 'Garden dreams swaddle', category: 'swaddles', detail: 'Muslin blanket · 100 × 100 cm', price: 799, badge: 'A little favourite', image: '/assets/muslin-swaddle.jpeg', colors: ['#9978b2', '#e7dbf0', '#c8b486'], active: true },
  { slug: 'soft-start-set', name: 'The soft start set', category: 'clothing', detail: 'Everyday muslin outfit', price: 1199, badge: 'Made for little days', image: '/assets/muslin-clothing.jpeg', colors: ['#77728c', '#ddd4e4', '#bdc1a4'], active: true },
  { slug: 'cotton-cloud', name: 'Cotton cloud blanket', category: 'swaddles', detail: 'Layered muslin · newborn friendly', price: 899, badge: 'Soft as a cloud', image: '/assets/muslin-guide.jpeg', colors: ['#eee9f2', '#ccc3d4', '#96987a'], active: true },
  { slug: 'little-linen', name: 'Little linen romper', category: 'clothing', detail: 'Easy everyday favourite', price: 1099, badge: 'Easy little layers', image: '/assets/why-muslin.jpeg', colors: ['#ece5d7', '#c3c5a5', '#b29456'], active: true },
];

export async function seedProducts(storeSlug: string): Promise<void> {
  await Promise.all(starterProducts.map(async ({ slug, ...product }) => {
    await ProductModel.updateOne({ storeSlug, slug }, { $setOnInsert: { storeSlug, slug, ...product } }, { upsert: true });
    await ProductModel.updateOne({ storeSlug, slug }, { $set: { colors: product.colors } });
  }));
}
