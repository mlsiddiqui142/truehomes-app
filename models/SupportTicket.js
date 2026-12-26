const mongoose = require('mongoose');

const PAIN_POINT_CATEGORIES = [
  'Late Delivery',
  'Food Quality Issues',
  'Missing Items',
  'Incorrect Order',
  'Payment Problems',
  'Refund Delays',
  'Restaurant Unavailability',
  'Delivery Partner Communication',
  'Application Errors',
  'Order Tracking Problems'
];

const supportTicketSchema = new mongoose.Schema(
  {
    ticketCode: { type: String, unique: true, required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    customerName: { type: String, required: true },
    customerEmail: { type: String, default: '' },
    orderCode: { type: String, default: '' },
    restaurantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Restaurant', default: null },
    assignedPartnerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    category: { type: String, enum: PAIN_POINT_CATEGORIES, required: true },
    subject: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, required: true, trim: true, maxlength: 1000 },
    screenshotUrl: { type: String, default: '' },
    requestType: { type: String, enum: ['complaint', 'cancellation', 'refund', 'appeal', 'general'], default: 'complaint' },
    refundAmount: { type: Number, default: 0, min: 0 },
    status: { type: String, enum: ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'ESCALATED'], default: 'OPEN' },
    messages: [
      {
        senderRole: String,
        senderName: String,
        text: { type: String, maxlength: 600 },
        createdAt: { type: Date, default: Date.now }
      }
    ],
    resolvedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

supportTicketSchema.index({ userId: 1, createdAt: -1 });
supportTicketSchema.index({ status: 1, category: 1, createdAt: -1 });

module.exports = mongoose.model('SupportTicket', supportTicketSchema);
module.exports.PAIN_POINT_CATEGORIES = PAIN_POINT_CATEGORIES;
