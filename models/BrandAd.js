const mongoose = require('mongoose');

const brandAdSchema = new mongoose.Schema(
  {
    brandName: { type: String, required: true, trim: true, maxlength: 80 },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, trim: true, maxlength: 240, default: '' },
    imageUrl: { type: String, trim: true, default: '' },
    ctaText: { type: String, trim: true, maxlength: 30, default: 'Explore Offer' },
    targetUrl: { type: String, trim: true, maxlength: 300, default: '' },
    promoCode: { type: String, trim: true, uppercase: true, maxlength: 30, default: '' },
    placement: {
      type: String,
      enum: ['HERO_BANNER', 'FEED_SPONSORED', 'CART_UPSELL', 'SEARCH_SPONSORED', 'TRACKER_JOURNEY', 'DEAL_OF_THE_DAY'],
      default: 'FEED_SPONSORED'
    },
    targetKeywords: { type: [String], default: [] },
    daypart: {
      type: String,
      enum: ['ALL', 'LUNCH', 'DINNER'],
      default: 'ALL'
    },
    budgetInr: { type: Number, min: 0, max: 10000000, default: 5000 },
    status: {
      type: String,
      enum: ['PENDING', 'ACTIVE', 'PAUSED', 'REJECTED'],
      default: 'PENDING'
    },
    advertiserName: { type: String, trim: true, maxlength: 80, default: '' },
    advertiserEmail: { type: String, trim: true, lowercase: true, maxlength: 120, default: '' },
    advertiserPhone: { type: String, trim: true, maxlength: 20, default: '' },
    submittedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    impressions: { type: Number, default: 0, min: 0 },
    clicks: { type: Number, default: 0, min: 0 }
  },
  { timestamps: true }
);

brandAdSchema.index({ status: 1, placement: 1, createdAt: -1 });

module.exports = mongoose.model('BrandAd', brandAdSchema);
