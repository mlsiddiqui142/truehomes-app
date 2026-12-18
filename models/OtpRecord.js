const mongoose = require('mongoose');

const otpRecordSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, lowercase: true, trim: true },
    phone: { type: String, default: '' },
    emailOtpHash: { type: String, required: true },
    phoneOtpHash: { type: String, default: '' },
    purpose: { type: String, enum: ['register', 'first_login'], default: 'register' },
    expiresAt: { type: Date, required: true },
    resendAfter: { type: Date, required: true },
    attempts: { type: Number, default: 0 },
    verified: { type: Boolean, default: false }
  },
  { timestamps: true }
);

otpRecordSchema.index({ email: 1, purpose: 1, createdAt: -1 });
otpRecordSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 3600 });

module.exports = mongoose.model('OtpRecord', otpRecordSchema);
