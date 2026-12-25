const mongoose = require('mongoose');

const cityPartnerLedgerSchema = new mongoose.Schema({
  cityPartner: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'CityPartner',
    required: true,
    index: true
  },
  partnerUser: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  executiveUser: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
    index: true
  },
  sourceType: {
    type: String,
    enum: [
      'booking_share_30',
      'service_booking_share_30',
      'subscription_share_20',
      'payout_debit',
      'adjustment'
    ],
    required: true,
    index: true
  },
  direction: {
    type: String,
    enum: ['credit', 'debit'],
    default: 'credit'
  },
  referenceModel: {
    type: String,
    enum: ['Booking', 'ServiceBooking', 'Subscription', 'Payout', 'Manual', ''],
    default: ''
  },
  referenceId: {
    type: mongoose.Schema.Types.ObjectId,
    default: null,
    index: true
  },
  venue: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Venue',
    default: null
  },
  service: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'VendorService',
    default: null
  },
  subscription: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Subscription',
    default: null
  },
  city: { type: String, default: '' },
  monthKey: { type: String, required: true, index: true }, // e.g., "2026-12" IST
  grossBaseAmount: { type: Number, default: 0 }, // Platform fee or Base subscription amount
  sharePercent: { type: Number, default: 0 },
  amount: { type: Number, required: true }, // Partner earned or payout debited
  status: {
    type: String,
    enum: ['credited', 'requested', 'paid', 'cancelled'],
    default: 'credited',
    index: true
  },
  payoutTransactionRef: { type: String, default: '' },
  payoutPaidAt: { type: Date, default: null },
  description: { type: String, default: '' },
  idempotencyKey: { type: String, default: '', index: true },
  payoutWorkflowStatus: {
    type: String,
    enum: ['created', 'provider_pending', 'disbursed', 'failed', 'manual_review'],
    default: 'created'
  },
  requiresSecondaryApproval: { type: Boolean, default: false },
  secondaryApprovedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  secondaryApprovedAt: { type: Date, default: null },
  isOnHold: { type: Boolean, default: false },
  holdReason: { type: String, default: '' },
  offsetAmount: { type: Number, default: 0, min: 0 }
}, {
  timestamps: true
});

// Prevent duplicate auto-credits for the same source record
cityPartnerLedgerSchema.index(
  { cityPartner: 1, sourceType: 1, referenceId: 1 },
  { unique: true, partialFilterExpression: { referenceId: { $type: 'objectId' } } }
);

module.exports = mongoose.model('CityPartnerLedger', cityPartnerLedgerSchema);
