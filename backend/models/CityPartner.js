const mongoose = require('mongoose');

const cityPartnerSchema = new mongoose.Schema({
  partnerId: {
    type: String,
    required: true,
    unique: true,
    index: true // e.g., RM-CVP-0001
  },
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    unique: true,
    index: true
  },
  application: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'CityPartnerApplication',
    default: null
  },
  tier: {
    type: String,
    enum: ['tier_1', 'tier_2', 'tier_3'],
    required: true,
    default: 'tier_2'
  },
  state: {
    type: String,
    required: true,
    trim: true
  },
  city: {
    type: String,
    required: true,
    trim: true
  },
  normalizedState: {
    type: String,
    required: true,
    index: true
  },
  normalizedCity: {
    type: String,
    required: true,
    index: true
  },
  assignedPincodes: [{
    type: String,
    trim: true
  }],
  isExclusive: {
    type: Boolean,
    default: true
  },

  organizationName: { type: String, trim: true, default: '' },
  applicantType: { type: String, trim: true, default: 'Individual' },

  // Revenue Sharing Percentages (CVP earns 30% booking platform fee share within 3-Year Bond; Rs 0 listing payout)
  bookingSharePercent: { type: Number, default: 30 },
  subscriptionSharePercent: { type: Number, default: 20 },
  listingPayoutEnabled: { type: Boolean, default: false },

  // 3-Year Bond Tenure (starts from partner start/activation date)
  bondYears: { type: Number, default: 3, min: 1 },
  bondStartDate: { type: Date, default: null },
  bondEndDate: { type: Date, default: null },

  // Commercial Deposit (Refundable Liability) & Partner Fee (Non-Refundable Revenue)
  depositAmount: { type: Number, default: 100000 },
  partnerFeeAmount: { type: Number, default: 25000 },
  partnerFeeIncludeInRevenue: { type: Boolean, default: true },
  depositStatus: {
    type: String,
    enum: ['pending', 'received', 'refunded'],
    default: 'pending'
  },
  depositRefundedAt: { type: Date, default: null },
  depositRefundRef: { type: String, trim: true, default: '' },
  depositRefundNote: { type: String, trim: true, default: '' },
  partnerFeeStatus: {
    type: String,
    enum: ['pending', 'received'],
    default: 'pending'
  },
  paymentReference: { type: String, trim: true, default: '' },
  paymentReceivedAt: { type: Date, default: null },

  // Monthly Business Targets
  monthlyTargets: {
    verifiedVenues: { type: Number, default: 250 },
    verifiedVendors: { type: Number, default: 250 },
    venueSubscriptions: { type: Number, default: 90 },
    vendorSubscriptions: { type: Number, default: 90 }
  },

  // Partner Appointment Checklist
  checklist: {
    applicationReceived: { type: Boolean, default: true },
    kycVerified: { type: Boolean, default: false },
    territoryApproved: { type: Boolean, default: false },
    categoryApproved: { type: Boolean, default: false },
    commercialTermsAccepted: { type: Boolean, default: false },
    depositReceived: { type: Boolean, default: false },
    partnerFeeReceived: { type: Boolean, default: false },
    agreementExecuted: { type: Boolean, default: false },
    trainingCompleted: { type: Boolean, default: false },
    partnerIdGenerated: { type: Boolean, default: true },
    dashboardActivated: { type: Boolean, default: false },
    fieldTeamFormed: { type: Boolean, default: false },
    operationsCommenced: { type: Boolean, default: false }
  },

  // Bank Details for Partner Payouts
  bankDetails: {
    accountHolderName: { type: String, default: '' },
    bankName: { type: String, default: '' },
    accountNumber: { type: String, default: '' },
    ifscCode: { type: String, default: '' },
    accountType: { type: String, enum: ['Saving', 'Current', ''], default: '' },
    upiId: { type: String, default: '' }
  },

  status: {
    type: String,
    enum: ['pending_activation', 'active', 'suspended', 'terminated'],
    default: 'active',
    index: true
  },
  activatedAt: { type: Date, default: Date.now },
  activatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  notes: { type: String, default: '' }
}, {
  timestamps: true
});

cityPartnerSchema.index({ normalizedState: 1, normalizedCity: 1, status: 1 });

module.exports = mongoose.model('CityPartner', cityPartnerSchema);
