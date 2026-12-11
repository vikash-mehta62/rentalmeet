const Venue = require('../models/Venue');
const User = require('../models/User');
const AmbassadorProfile = require('../models/AmbassadorProfile');
const AmbassadorReward = require('../models/AmbassadorReward');
const { sendAmbassadorStreakUnlockEmail } = require('./emailService');
const { startOfDayIST } = require('./istDate');

const LISTING_REWARD_AMOUNT = 200;
const REEL_BONUS_AMOUNT = 100;
const PROGRAM_1_MONTHLY_TARGET = 100;
const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;
const ONE_MONTH_DAYS = 30;

/**
 * Legacy helper kept for backward compatibility with older callers.
 * Under the unified Royalty Program 1 & 2 rules, every approved venue earns flat Rs. 200.
 */
const getAmbassadorTier = () => ({
  level: 'PRO',
  title: 'RentalMeet Ambassador',
  rate: LISTING_REWARD_AMOUNT
});

const getAmbassadorBadge = (approvedCount = 0) => {
  if (approvedCount >= 100) return 'Royalty Partner';
  return 'Active Partner';
};

/**
 * Credit Rs. 100 Reel Verification Bonus for Royalty Program 2 venues
 * once BOTH the venue is approved AND the uploaded reel is verified by Admin.
 */
const processVenueReelReward = async (venueId, existingProfile = null) => {
  const venue = await Venue.findById(venueId);
  if (!venue || !venue.ambassador) return null;

  const program = venue.ambassadorProgram || 'program_1';
  if (program !== 'program_2') {
    return { ineligible: true, message: 'Reel bonus applies only to Royalty Program 2 venues.' };
  }

  if (venue.status !== 'approved') {
    return { pendingVenueApproval: true, message: 'Reel bonus unlocks once the venue listing is also approved.' };
  }

  if (venue.ambassadorReel?.status !== 'approved') {
    return { pendingReelVerification: true, message: 'Reel is not yet verified by admin.' };
  }

  const existingReelReward = await AmbassadorReward.findOne({
    venue: venue._id,
    rewardType: 'reel_bonus'
  });
  if (existingReelReward) {
    return { alreadyCredited: true, reward: existingReelReward };
  }

  const profile = existingProfile || (await AmbassadorProfile.findOne({ user: venue.ambassador }));
  if (!profile) return null;

  const reelReward = await AmbassadorReward.create({
    ambassador: venue.ambassador,
    profile: profile._id,
    rewardType: 'reel_bonus',
    program: 'program_2',
    venue: venue._id,
    amount: REEL_BONUS_AMOUNT,
    description: `Royalty Program 2 Reel Verification Bonus for ${venue.businessName} (₹${REEL_BONUS_AMOUNT})`
  });

  profile.walletBalance = (profile.walletBalance || 0) + REEL_BONUS_AMOUNT;
  profile.totalEarnings = (profile.totalEarnings || 0) + REEL_BONUS_AMOUNT;
  if (!existingProfile) await profile.save();

  return {
    success: true,
    reelReward,
    newWalletBalance: profile.walletBalance
  };
};

/**
 * Process listing reward when a venue is approved by Admin:
 * - Both Royalty Program 1 & Program 2: Rs. 200 instant credit on venue approval.
 * - Royalty Program 1: If 100 approved Program-1 venues reached within 1 month (30 days),
 *   unlocks 25% of booking platform fee per venue for 1 full year from each venue's listing date.
 * - Royalty Program 2: If Reel is already approved, also credits Rs. 100 reel_bonus (total Rs. 300). No booking commission.
 */
const processVenueApprovalReward = async (venueId) => {
  try {
    const venue = await Venue.findById(venueId);
    if (!venue || !venue.ambassador) {
      return null;
    }

    const profile = await AmbassadorProfile.findOne({ user: venue.ambassador });
    if (!profile) {
      return null;
    }

    const program = ['program_1', 'program_2'].includes(venue.ambassadorProgram)
      ? venue.ambassadorProgram
      : (profile.royaltyProgram || 'program_1');

    if (venue.ambassadorProgram !== program) {
      venue.ambassadorProgram = program;
    }

    const existingListingReward = await AmbassadorReward.findOne({
      venue: venue._id,
      rewardType: 'listing_reward'
    });

    const now = new Date();

    if (existingListingReward) {
      let reelResult = null;
      if (program === 'program_2' && venue.ambassadorReel?.status === 'approved') {
        reelResult = await processVenueReelReward(venue._id, profile);
        if (reelResult?.success) await profile.save();
      }
      return {
        message: 'Listing reward already processed for this venue',
        reelResult
      };
    }

    const listingReward = await AmbassadorReward.create({
      ambassador: venue.ambassador,
      profile: profile._id,
      rewardType: 'listing_reward',
      program,
      venue: venue._id,
      amount: LISTING_REWARD_AMOUNT,
      description: `${program === 'program_2' ? 'Royalty Program 2' : 'Royalty Program 1'} Listing Reward for verified venue: ${venue.businessName} (₹${LISTING_REWARD_AMOUNT})`
    });

    // Listing approval date starts the 1-year commission window for Program 1 venues
    venue.ambassadorListingApprovedAt = venue.ambassadorListingApprovedAt || now;
    if (program === 'program_1') {
      venue.ambassadorProfitShareExpiresAt = new Date(venue.ambassadorListingApprovedAt.getTime() + ONE_YEAR_MS);
    } else {
      venue.ambassadorProfitShareExpiresAt = null;
    }
    await venue.save();

    const approvedCount = await Venue.countDocuments({ ambassador: venue.ambassador, status: 'approved' });
    profile.totalVenuesApproved = approvedCount;
    profile.badge = getAmbassadorBadge(approvedCount);
    profile.walletBalance = (profile.walletBalance || 0) + LISTING_REWARD_AMOUNT;
    profile.totalEarnings = (profile.totalEarnings || 0) + LISTING_REWARD_AMOUNT;

    // Program 1: Check 100 approved Program-1 venues within 1 month (rolling 30 IST days)
    if (program === 'program_1') {
      const thirtyDaysAgo = startOfDayIST(new Date(now.getTime() - (ONE_MONTH_DAYS - 1) * 24 * 60 * 60 * 1000));
      const monthlyProgram1Count = await AmbassadorReward.countDocuments({
        ambassador: venue.ambassador,
        rewardType: 'listing_reward',
        program: { $in: ['program_1', null] },
        createdAt: { $gte: thirtyDaysAgo }
      });

      if (monthlyProgram1Count >= PROGRAM_1_MONTHLY_TARGET && !profile.profitShareUnlocked) {
        profile.profitShareUnlocked = true;
        profile.profitShareUnlockedAt = now;
        profile.profitShareExpiresAt = new Date(now.getTime() + ONE_YEAR_MS);

        console.log(`[AMBASSADOR PROGRAM 1] 25% Booking Commission UNLOCKED for ambassador ${venue.ambassador} (${monthlyProgram1Count}/100 venues in 30 days)`);
        User.findById(venue.ambassador).select('name email').lean()
          .then((u) => sendAmbassadorStreakUnlockEmail({
            email: profile.personalInfo?.email || u?.email,
            name: profile.personalInfo?.fullName || u?.name,
            rewardType: 'program_1_unlocked',
            bonusAmount: 0,
            expiryDate: profile.profitShareExpiresAt
          }))
          .catch(() => {});
      }
    }

    // Program 2: If admin verified the reel before approving the venue, credit Rs. 100 bonus too
    let reelResult = null;
    if (program === 'program_2' && venue.ambassadorReel?.status === 'approved') {
      reelResult = await processVenueReelReward(venue._id, profile);
    }

    await profile.save();

    return {
      success: true,
      program,
      listingReward,
      reelResult,
      newWalletBalance: profile.walletBalance
    };
  } catch (error) {
    console.error('Error processing ambassador venue approval reward:', error);
    throw error;
  }
};

/**
 * Get current Royalty Program 1 & Program 2 status for an Ambassador
 */
const getAmbassadorRoyaltyStatus = async (ambassadorId) => {
  try {
    const profile = await AmbassadorProfile.findOne({ user: ambassadorId });
    if (!profile) return null;

    const now = new Date();
    const thirtyDaysAgo = startOfDayIST(new Date(now.getTime() - (ONE_MONTH_DAYS - 1) * 24 * 60 * 60 * 1000));

    const [monthlyProgram1Venues, totalProgram1Venues, totalProgram2Venues, verifiedReelsCount] = await Promise.all([
      AmbassadorReward.countDocuments({
        ambassador: ambassadorId,
        rewardType: 'listing_reward',
        program: { $in: ['program_1', null] },
        createdAt: { $gte: thirtyDaysAgo }
      }),
      Venue.countDocuments({ ambassador: ambassadorId, status: 'approved', ambassadorProgram: { $in: ['program_1', null] } }),
      Venue.countDocuments({ ambassador: ambassadorId, status: 'approved', ambassadorProgram: 'program_2' }),
      AmbassadorReward.countDocuments({ ambassador: ambassadorId, rewardType: 'reel_bonus' })
    ]);

    const isUnlocked = Boolean(profile.profitShareUnlocked || monthlyProgram1Venues >= PROGRAM_1_MONTHLY_TARGET);
    const unlockedAt = profile.profitShareUnlockedAt || (isUnlocked ? now : null);
    const expiresAt = profile.profitShareExpiresAt || (unlockedAt ? new Date(new Date(unlockedAt).getTime() + ONE_YEAR_MS) : null);
    const isExpired = Boolean(isUnlocked && expiresAt && expiresAt < now);
    const daysRemaining = isUnlocked && !isExpired && expiresAt
      ? Math.max(0, Math.ceil((expiresAt - now) / (1000 * 60 * 60 * 24)))
      : 0;

    return {
      royaltyProgram: profile.royaltyProgram || 'program_1',
      listingRate: LISTING_REWARD_AMOUNT,
      reelBonusRate: REEL_BONUS_AMOUNT,
      monthlyProgram1Venues,
      monthlyTarget: PROGRAM_1_MONTHLY_TARGET,
      monthlyVenuesRemaining: Math.max(0, PROGRAM_1_MONTHLY_TARGET - monthlyProgram1Venues),
      monthlyProgressPercentage: Math.min(100, Math.round((monthlyProgram1Venues / PROGRAM_1_MONTHLY_TARGET) * 100)),
      totalProgram1Venues,
      totalProgram2Venues,
      verifiedReelsCount,
      profitShareUnlocked: isUnlocked && !isExpired,
      isExpired,
      profitShareUnlockedAt: isUnlocked ? unlockedAt : null,
      profitShareExpiresAt: isUnlocked ? expiresAt : null,
      daysRemaining,
      ruleTitle: 'Royalty Program 1 & Royalty Program 2',
      ruleText: 'Program 1: Rs. 200/venue + 100 venues in 1 month unlocks 25% of platform fee for 1 year from listing date. Program 2: Rs. 200/venue + Rs. 100 on verified reel (no booking commission).'
    };
  } catch (err) {
    console.error('Error getting royalty program status:', err);
    return null;
  }
};

/**
 * Process 25% Platform Fee Booking Commission when a booking settles:
 * - Only applies to Royalty Program 1 venues (`venue.ambassadorProgram !== 'program_2'`).
 * - Requires `profile.profitShareUnlocked === true` (unlocked via 100 venues in 1 month).
 * - Valid for 1 year (365 days) from that venue's listing/approval date (`venue.ambassadorProfitShareExpiresAt`).
 */
const processBookingProfitShare = async (booking) => {
  try {
    if (!booking || !booking.venue) return null;

    let venue = booking.venue;
    if (!venue || !venue.ambassador || !venue.businessName) {
      venue = await Venue.findById(booking.venue?._id || booking.venue);
    }

    if (!venue || !venue.ambassador) return null;

    if (venue.ambassadorProgram === 'program_2') {
      return {
        ineligible: true,
        message: 'Royalty Program 2 venues do not include booking commission.'
      };
    }

    const profile = await AmbassadorProfile.findOne({ user: venue.ambassador });
    if (!profile) return null;

    if (!profile.profitShareUnlocked) {
      return {
        locked: true,
        message: '25% Booking Commission is locked until 100 Program-1 venues are approved within 1 month.'
      };
    }

    const now = new Date();
    const baseDate = venue.ambassadorListingApprovedAt || venue.createdAt || now;
    const venueExpiry = venue.ambassadorProfitShareExpiresAt || new Date(new Date(baseDate).getTime() + ONE_YEAR_MS);
    if (venueExpiry < now) {
      return {
        expired: true,
        message: '1-Year Commission window from listing date has expired for this venue.'
      };
    }

    const existingShare = await AmbassadorReward.findOne({
      booking: booking._id,
      rewardType: 'booking_revenue_share'
    });
    if (existingShare) {
      return { message: 'Booking profit share already credited' };
    }

    let platformProfit = 0;
    if (booking.priceBreakdown && booking.priceBreakdown.platformFee) {
      platformProfit = Number(booking.priceBreakdown.platformFee);
    } else if (booking.platformInvoice && booking.platformInvoice.platformFee) {
      platformProfit = Number(booking.platformInvoice.platformFee);
    } else {
      platformProfit = Math.round(Number(booking.totalAmount || booking.amount || 0) * 0.05);
    }

    if (platformProfit <= 0) return null;

    const sharePercentage = 25;
    const ambassadorShare = Math.round(platformProfit * 0.25);
    if (ambassadorShare <= 0) return null;

    const reward = await AmbassadorReward.create({
      ambassador: venue.ambassador,
      profile: profile._id,
      rewardType: 'booking_revenue_share',
      program: 'program_1',
      venue: venue._id,
      booking: booking._id,
      amount: ambassadorShare,
      description: `25% Platform Fee Commission for booking #${booking.bookingNumber || booking._id} on venue: ${venue.businessName} (Platform fee: ₹${platformProfit})`,
      profitShareDetails: {
        bookingAmount: booking.totalAmount || booking.amount,
        platformProfit,
        profitSharePercentage: sharePercentage,
        calculatedShare: ambassadorShare
      }
    });

    profile.walletBalance = (profile.walletBalance || 0) + ambassadorShare;
    profile.totalEarnings = (profile.totalEarnings || 0) + ambassadorShare;
    await profile.save();

    return {
      success: true,
      reward,
      ambassadorShare,
      newWalletBalance: profile.walletBalance
    };
  } catch (error) {
    console.error('Error processing booking profit share:', error);
    throw error;
  }
};

module.exports = {
  LISTING_REWARD_AMOUNT,
  REEL_BONUS_AMOUNT,
  PROGRAM_1_MONTHLY_TARGET,
  getAmbassadorTier,
  getAmbassadorBadge,
  processVenueApprovalReward,
  processVenueReelReward,
  processBookingProfitShare,
  getAmbassadorRoyaltyStatus,
  getAmbassadorStreakAndProfitShareStatus: getAmbassadorRoyaltyStatus
};
