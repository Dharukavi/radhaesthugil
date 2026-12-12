import mongoose from 'mongoose';
import { seedProducts } from '../models/product.js';
import { storeConfig } from './store.js';

export let databaseReady = false;

mongoose.connection.on('disconnected', () => { databaseReady = false; });

export async function connectDatabase(uri: string): Promise<void> {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 3000 });
  await seedProducts(storeConfig.storeSlug);
  databaseReady = true;
  console.info('Connected to MongoDB and verified the starter catalogue.');
}
