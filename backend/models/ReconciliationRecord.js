const mongoose = require('mongoose');

const reconciliationRecordSchema = new mongoose.Schema(
  {
    batchId: {
      type: String,
      required: true,
      index: true
    },
    source: {
      type: String,
      enum: ['razorpay_settlement', 'razorpay_api', 'manual_csv'],
      default: 'manual_csv'
    },
    settlementId: {
      type: String,
      default: '',
      index: true
    },
    razorpayPaymentId: {
      type: String,
      default: '',
      index: true
    },
    razorpayOrderId: {
      type: String,
      default: '',
      index: true
    },
    bookingNumber: {
      type: String,
      default: ''
    },
    entityType: {
      type: String,
      enum: ['venue_booking', 'service_booking', 'subscription', 'unknown'],
      default: 'unknown'
    },
    entityId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null
    },
    razorpayAmountPaise: {
      type: Number,
      default: 0
    },
    gatewayFeePaise: {
      type: Number,
      default: 0
    },
    ledgerAmountPaise: {
      type: Number,
      default: 0
    },
    variancePaise: {
      type: Number,
      default: 0
    },
    status: {
      type: String,
      enum: ['matched', 'unmatched', 'under_review', 'resolved'],
      default: 'unmatched',
      index: true
    },
    discrepancyType: {
      type: String,
      enum: ['none', 'amount_mismatch', 'missing_settlement', 'missing_ledger', 'duplicate'],
      default: 'none',
      index: true
    },
    settledAt: {
      type: Date,
      default: null
    },
    note: {
      type: String,
      default: ''
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    reviewedAt: {
      type: Date,
      default: null
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model('ReconciliationRecord', reconciliationRecordSchema);
