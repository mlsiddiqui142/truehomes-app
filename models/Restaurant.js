const mongoose = require('mongoose');

const menuItemSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  price: { type: Number, required: true, min: 0 },
  category: String,
  isVeg: { type: Boolean, default: true },
  isBestseller: { type: Boolean, default: false },
  description: String,
  image: String,
  isAvailable: { type: Boolean, default: true }
});

const restaurantSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  cuisines: [String],
  rating: { type: Number, default: 4.2, min: 1, max: 5 },
  reviewCount: { type: Number, default: 0 },
  deliveryTime: { type: Number, default: 30 },
  costForTwo: { type: Number, default: 350 },
  isPureVeg: { type: Boolean, default: false },
  offerText: String,
  location: String,
  latitude: { type: Number, min: -90, max: 90 },
  longitude: { type: Number, min: -180, max: 180 },
  image: String,
  fssai: String,
  ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  approvalStatus: { type: String, enum: ['approved', 'pending', 'rejected'], default: 'approved' },
  isOpen: { type: Boolean, default: true },
  menu: [menuItemSchema]
});

restaurantSchema.index({ ownerId: 1 });
restaurantSchema.index({ approvalStatus: 1, isOpen: 1 });
restaurantSchema.index({ name: 1 });
restaurantSchema.index({ cuisines: 1 });
restaurantSchema.index({ isPureVeg: 1, deliveryTime: 1, rating: -1 });
restaurantSchema.index({ name: 'text', cuisines: 'text', 'menu.name': 'text' });

module.exports = mongoose.model('Restaurant', restaurantSchema);