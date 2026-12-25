const mongoose = require('mongoose');

const financeDisputeSchema = new mongoose.Schema(
  {
    disputeNumber: {
      type: String,
      unique: true,
      index: true
    },
    bookingType: {
      type: String,
      enum: ['venue', 'service'],
      required: true,
      index: true
    },
    bookingId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      index: true
    },
    bookingNumber: {
      type: String,
      default: '',
      index: true
    },
    customerUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    partnerUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    raisedByRole: {
      type: String,
      enum: ['customer', 'owner', 'vendor', 'admin'],
      default: 'admin'
    },
    reason: {
      type: String,
      required: true,
      trim: true
    },
    claimedAmount: {
      type: Number,
      default: 0,
      min: 0
    },
    status: {
      type: String,
      enum: ['open', 'under_review', 'resolved', 'closed'],
      default: 'open',
      index: true
    },
    resolutionAction: {
      type: String,
      enum: ['none', 'full_refund', 'partial_refund', 'release_to_venue', 'split'],
      default: 'none'
    },
    resolvedRefundAmount: {
      type: Number,
      default: 0,
      min: 0
    },
    resolvedReleaseAmount: {
      type: Number,
      default: 0,
      min: 0
    },
    commissionReversed: {
      type: Number,
      default: 0,
      min: 0
    },
    partnerPayoutOffset: {
      type: Number,
      default: 0,
      min: 0
    },
    razorpayRefundId: {
      type: String,
      default: ''
    },
    mandatoryNote: {
      type: String,
      default: ''
    },
    adminNotes: [
      {
        note: { type: String, required: true },
        action: { type: String, default: '' },
        statusAfter: { type: String, default: '' },
        by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        byName: { type: String, default: '' },
        at: { type: Date, default: Date.now }
      }
    ],
    resolvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    resolvedAt: {
      type: Date,
      default: null
    }
  },
  { timestamps: true }
);

financeDisputeSchema.pre('save', function (next) {
  if (!this.disputeNumber) {
    const yr = new Date().getFullYear();
    this.disputeNumber = `RM-DSP-${yr}-${Date.now().toString().slice(-6)}${Math.floor(10 + Math.random() * 90)}`;
  }
  next();
});

module.exports = mongoose.model('FinanceDispute', financeDisputeSchema);
