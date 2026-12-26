const mongoose = require('mongoose');

const orderSchema = new mongoose.Schema(
  {
    orderCode: { type: String, unique: true, required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    customerName: { type: String, required: true, trim: true, maxlength: 60 },
    customerPhone: { type: String, required: true, match: /^[0-9+\s-]{10,15}$/ },
    deliveryAddress: { type: String, required: true, trim: true, maxlength: 200 },
    destinationLocation: {
      latitude: { type: Number, min: -90, max: 90 },
      longitude: { type: Number, min: -180, max: 180 }
    },
    kitchenLocation: {
      latitude: { type: Number, min: -90, max: 90 },
      longitude: { type: Number, min: -180, max: 180 }
    },
    restaurantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Restaurant', required: true },
    restaurantName: String,
    items: [
      {
        menuItemId: mongoose.Schema.Types.ObjectId,
        name: String,
        qty: { type: Number, min: 1, max: 20 },
        unitPrice: Number,
        customization: { type: String, trim: true, maxlength: 60, default: '' }
      }
    ],
    itemTotal: Number,
    deliveryFee: Number,
    tax: Number,
    discount: Number,
    tip: { type: Number, default: 0, min: 0, max: 500 },
    walletAmountUsed: { type: Number, default: 0, min: 0 },
    grandTotal: Number,
    paymentMethod: { type: String, enum: ['UPI', 'CARD', 'RAZORPAY', 'COD'], default: 'RAZORPAY' },
    paymentStatus: { type: String, enum: ['PENDING', 'PAID', 'COD', 'REFUNDED'], default: 'PENDING' },
    razorpayOrderId: { type: String, default: null },
    razorpayPaymentId: { type: String },
    razorpayReceipt: { type: String, default: null },
    paymentVerifiedAt: { type: Date, default: null },
    assignedPartnerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    assignedPartnerName: { type: String, default: null },
    deliveryLocation: {
      latitude: { type: Number, min: -90, max: 90 },
      longitude: { type: Number, min: -180, max: 180 },
      speedKmh: { type: Number, min: 0, max: 200 },
      heading: { type: Number, min: 0, max: 360 },
      accuracyMeters: { type: Number, min: 0 },
      distanceKm: { type: Number, min: 0 },
      etaMinutes: { type: Number, min: 0 },
      milestone: {
        type: String,
        enum: ['REACHED_KITCHEN', 'PICKED_UP', 'ON_THE_WAY', 'NEAR_DESTINATION', 'AT_DOORSTEP']
      },
      updatedAt: { type: Date }
    },
    deliveryLocationHistory: [
      {
        latitude: Number,
        longitude: Number,
        speedKmh: Number,
        recordedAt: { type: Date, default: Date.now }
      }
    ],
    deliveryStage: {
      type: String,
      enum: ['ASSIGNED', 'REACHED_KITCHEN', 'PICKED_UP', 'ON_THE_WAY', 'NEAR_DESTINATION', 'AT_DOORSTEP', 'DELIVERED', null],
      default: null
    },
    status: {
      type: String,
      enum: ['CONFIRMED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'],
      default: 'CONFIRMED'
    },
    cancellationReason: { type: String, default: null },
    cookingInstructions: { type: String, trim: true, maxlength: 200, default: '' },
    deliveryPreference: {
      type: String,
      enum: ['HAND_TO_ME', 'LEAVE_AT_DOOR', 'CALL_ON_ARRIVAL'],
      default: 'HAND_TO_ME'
    },
    noCutlery: { type: Boolean, default: false },
    scheduledFor: { type: String, trim: true, maxlength: 60, default: '' },
    prepMinutes: { type: Number, min: 5, max: 60, default: null },
    prepDeadline: { type: Date, default: null },
    expectedDeliveryAt: { type: Date, default: null },
    sealVerified: { type: Boolean, default: false },
    sealIntact: { type: Boolean, default: null },
    cancelledAt: { type: Date, default: null },
    deliveryOtp: { type: String, default: null },
    statusHistory: [
      {
        previousStatus: String,
        currentStatus: String,
        timestamp: { type: Date, default: Date.now },
        updatedBy: { type: String, default: 'System' },
        role: { type: String, default: 'system' },
        notes: { type: String, default: '' }
      }
    ]
  },
  { timestamps: true }
);

orderSchema.index({ userId: 1, status: 1, createdAt: -1 });
orderSchema.index({ restaurantId: 1, status: 1, createdAt: -1 });
orderSchema.index({ assignedPartnerId: 1, status: 1, createdAt: -1 });
orderSchema.index({ status: 1, createdAt: -1 });
orderSchema.index({ razorpayOrderId: 1 });
orderSchema.index(
  { razorpayPaymentId: 1 },
  { unique: true, partialFilterExpression: { razorpayPaymentId: { $type: 'string' } } }
);

module.exports = mongoose.model('Order', orderSchema);