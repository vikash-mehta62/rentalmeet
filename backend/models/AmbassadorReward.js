const mongoose = require('mongoose');

const ambassadorRewardSchema = new mongoose.Schema({
  ambassador: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  profile: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'AmbassadorProfile',
    index: true
  },
  rewardType: {
    type: String,
    enum: [
      'listing_reward',        // Rs. 200 instant listing reward on venue approval (Program 1 & Program 2)
      'reel_bonus',            // Rs. 100 bonus on verified reel upload (Royalty Program 2)
      'booking_revenue_share', // 25% of RentalMeet platform fee for 12 months (Royalty Program 1)
      'daily_challenge',       // Legacy
      'weekly_streak',         // Legacy
      'monthly_champion',      // Legacy
      'monthly_award',         // Star Performer awards
      'referral_bonus'         // Referral bonus
    ],
    required: true,
    index: true
  },
  program: {
    type: String,
    enum: ['program_1', 'program_2', 'legacy'],
    default: 'program_1'
  },
  venue: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Venue'
  },
  booking: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Booking'
  },
  amount: {
    type: Number,
    required: true
  },
  description: {
    type: String,
    required: true
  },
  levelAtReward: {
    type: String,
    enum: ['LV.1', 'LV.2', 'LV.3', 'LV.4']
  },
  profitShareDetails: {
    bookingAmount: Number,
    platformProfit: Number,
    profitSharePercentage: { type: Number, default: 25 },
    calculatedShare: Number
  },
  status: {
    type: String,
    enum: ['credited', 'withdrawn', 'cancelled'],
    default: 'credited'
  }
}, {
  timestamps: true
});

module.exports = mongoose.model('AmbassadorReward', ambassadorRewardSchema);
