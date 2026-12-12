import mongoose from 'mongoose';

const { Schema } = mongoose;

const orderSchema = new Schema({
  storeSlug: { type: String, required: true, index: true },
  orderNumber: { type: String, required: true, unique: true },
  customer: {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
    phone: { type: String, required: true, trim: true, maxlength: 30 },
    address: { type: String, required: true, trim: true, maxlength: 1000 },
  },
  items: [{ productId: { type: Schema.Types.ObjectId, required: true }, name: { type: String, required: true }, quantity: { type: Number, required: true, min: 1 }, unitPrice: { type: Number, required: true, min: 1 } }],
  total: { type: Number, required: true, min: 1 },
  currency: { type: String, required: true },
  status: { type: String, enum: ['received', 'processing', 'fulfilled', 'cancelled'], default: 'received' },
}, { timestamps: true });

export const OrderModel = mongoose.models['Order'] ?? mongoose.model('Order', orderSchema);
