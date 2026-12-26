const mongoose = require('mongoose');

const paymentAttemptSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: false,
      index: true
    },
    userSnapshot: {
      userId: { type: String, default: '' },
      name: { type: String, default: '' },
      email: { type: String, default: '' },
      phone: { type: String, default: '' },
      role: { type: String, default: '' }
    },
    type: {
      type: String,
      enum: ['subscription', 'venue_booking', 'service_booking'],
      required: true,
      index: true
    },
    status: {
      type: String,
      enum: ['initiated', 'paid', 'failed', 'cancelled', 'refunded'],
      default: 'initiated',
      index: true
    },
    refundId: {
      type: String,
      default: ''
    },
    refundStatus: {
      type: String,
      default: ''
    },
    targetTitle: {
      type: String,
      default: ''
    },
    targetId: {
      type: String,
      default: ''
    },
    amount: {
      type: Number,
      required: true,
      default: 0
    },
    currency: {
      type: String,
      default: 'INR'
    },
    razorpayOrderId: {
      type: String,
      index: true
    },
    razorpaySubscriptionId: {
      type: String,
      index: true
    },
    razorpayPaymentId: {
      type: String,
      index: true
    },
    bookingId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null
    },
    bookingPayload: {
      type: mongoose.Schema.Types.Mixed,
      default: null
    },
    recoveredViaWebhook: {
      type: Boolean,
      default: false
    },
    createdRecordId: {
      type: String,
      default: ''
    },
    failureReason: {
      type: String,
      default: ''
    },
    followUpStatus: {
      type: String,
      enum: ['pending', 'contacted', 'converted', 'closed'],
      default: 'pending'
    },
    followUpNote: {
      type: String,
      default: ''
    }
  },
  { timestamps: true }
);

paymentAttemptSchema.index({ createdAt: -1 });
paymentAttemptSchema.index({ type: 1, status: 1, createdAt: -1 });

module.exports = mongoose.model('PaymentAttempt', paymentAttemptSchema);
