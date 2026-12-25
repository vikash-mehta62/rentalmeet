const mongoose = require('mongoose');

const financeRuleConfigSchema = new mongoose.Schema(
  {
    secondaryApprovalThreshold: {
      type: Number,
      default: 50000,
      min: 0
    },
    largeExpenseApprovalThreshold: {
      type: Number,
      default: 25000,
      min: 0
    },
    cvpBondYears: {
      type: Number,
      default: 3,
      min: 1
    },
    cvpBookingSharePct: {
      type: Number,
      default: 30,
      min: 0,
      max: 100
    },
    cvpSubscriptionSharePct: {
      type: Number,
      default: 20,
      min: 0,
      max: 100
    },
    cvpListingFee: {
      type: Number,
      default: 0,
      min: 0
    },
    ambassadorListingFee: {
      type: Number,
      default: 200,
      min: 0
    },
    ambassadorReelBonus: {
      type: Number,
      default: 100,
      min: 0
    },
    ambassadorMonthlyTarget: {
      type: Number,
      default: 100,
      min: 1
    },
    ambassadorRoyaltyPct: {
      type: Number,
      default: 25,
      min: 0,
      max: 100
    },
    ambassadorRoyaltyMonths: {
      type: Number,
      default: 12,
      min: 1
    },
    partnerAttributionMode: {
      type: String,
      enum: ['listing_exclusive', 'city_exclusive'],
      default: 'listing_exclusive'
    },
    projectedMonthlyRevenue: {
      type: Number,
      default: 0,
      min: 0
    },
    projectedMonthlyExpenses: {
      type: Number,
      default: 0,
      min: 0
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    }
  },
  { timestamps: true }
);

financeRuleConfigSchema.statics.getConfig = async function () {
  let doc = await this.findOne();
  if (!doc) {
    doc = await this.create({});
  }
  return doc;
};

module.exports = mongoose.model('FinanceRuleConfig', financeRuleConfigSchema);
