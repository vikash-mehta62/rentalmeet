const mongoose = require('mongoose');

const subscriptionSchema = new mongoose.Schema({
  owner: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  subscriptionId: {
    type: String,
    unique: true,
    sparse: true
  },
  plan: {
    type: String,
    enum: ['starter', 'pro', 'business', 'custom'],
    default: 'starter',
    required: true
  },
  customVenuesCount: {
    type: Number,
    default: null
  },
  billingCycle: {
    type: String,
    enum: ['free', 'monthly', 'annual', 'custom'],
    default: 'free'
  },
  amount: {
    type: Number,
    default: 0
  },
  taxAmount: {
    type: Number,
    default: 0
  },
  totalAmount: {
    type: Number,
    default: 0
  },
  status: {
    type: String,
    enum: ['active', 'expired', 'cancelled'],
    default: 'active',
    index: true
  },
  startDate: {
    type: Date,
    default: Date.now
  },
  expiryDate: {
    type: Date,
    default: null // null for Starter (Free Forever)
  },
  paymentDetails: {
    razorpay_order_id: String,
    razorpay_payment_id: String,
    razorpay_signature: String,
    paidAt: Date
  },
  paymentStatus: {
    type: String,
    enum: ['pending', 'paid', 'failed', 'free'],
    default: 'free'
  },
  source: {
    type: String,
    enum: ['razorpay', 'admin', 'free'],
    default: 'razorpay'
  },
  assignedByAdmin: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  adminNote: {
    type: String,
    default: ''
  },
  cancelReason: {
    type: String,
    default: ''
  },
  cancelledAt: {
    type: Date,
    default: null
  },
  cancelledByAdmin: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  autoRenew: {
    type: Boolean,
    default: false
  },
  razorpaySubscriptionId: {
    type: String,
    index: true,
    default: null
  },
  razorpayPlanId: {
    type: String,
    default: null
  },
  autopayStatus: {
    type: String,
    enum: ['none', 'created', 'authenticated', 'active', 'halted', 'cancelled', 'completed'],
    default: 'none'
  },
  notificationSent7Days: {
    type: Boolean,
    default: false
  },
  notificationSent3Days: {
    type: Boolean,
    default: false
  },
  notificationSent1Day: {
    type: Boolean,
    default: false
  },
  notificationSentExpired: {
    type: Boolean,
    default: false
  }
}, {
  timestamps: true
});

subscriptionSchema.index({ owner: 1, status: 1 });
subscriptionSchema.index({ expiryDate: 1 });

const invalidateSubCaches = () => {
  try {
    require('../utils/cache').delByPrefix('venues:');
  } catch {}
};
['save', 'findOneAndUpdate', 'updateOne', 'deleteOne', 'findOneAndDelete'].forEach((hook) => {
  subscriptionSchema.post(hook, invalidateSubCaches);
});

module.exports = mongoose.model('Subscription', subscriptionSchema);
