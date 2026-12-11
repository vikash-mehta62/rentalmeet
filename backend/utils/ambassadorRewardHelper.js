const Venue = require('../models/Venue');
const User = require('../models/User');
const AmbassadorProfile = require('../models/AmbassadorProfile');
const AmbassadorReward = require('../models/AmbassadorReward');
const { sendAmbassadorStreakUnlockEmail } = require('./emailService');
const { getISTComponents, startOfMonthIST, endOfMonthIST } = require('./istDate');

const LISTING_REWARD_AMOUNT = 200;
const REEL_BONUS_AMOUNT = 100;
const PROGRAM_1_MONTHLY_TARGET = 100;
const MIN_PAYOUT_PROFILE_COMPLETION = 70;
const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;

function getVenueVerificationMetrics(venue) {
  if (!venue) return { profileCompletion: 0, isVerified: false };
  const hasRichFields = venue.pricing !== undefined || venue.images !== undefined;
  const computed = (hasRichFields && typeof Venue.calculateProfileCompletion === 'function')
    ? Venue.calculateProfileCompletion(venue)
    : null;
  const profileCompletion = computed ? Number(computed.profileCompletion || 0) : Number(venue.profileCompletion || 0);
  const isVerified = computed ? Boolean(computed.isVerified) : Boolean(venue.isVerified);
  return { profileCompletion, isVerified };
}

function isVenuePayoutQualified(venue) {
  const { profileCompletion, isVerified } = getVenueVerificationMetrics(venue);
  if (!venue || venue.status !== 'approved') {
    return {
      qualified: false,
      profileCompletion,
      isVerified,
      reason: 'Venue must be approved by Admin before payout unlocks.'
    };
  }
  if (profileCompletion < MIN_PAYOUT_PROFILE_COMPLETION || !isVerified) {
    return {
      qualified: false,
      profileCompletion,
      isVerified,
      reason: `Payout unlocks once venue reaches ${MIN_PAYOUT_PROFILE_COMPLETION}%+ profile completion & Verified status (currently ${profileCompletion}%, ${isVerified ? 'Verified' : 'Not Verified'}).`
    };
  }
  return { qualified: true, profileCompletion, isVerified };
}

const PLAN_METADATA = {
  program_1: {
    key: 'program_1',
    name: 'Royalty Commission Plan',
    subtitle: 'Listing Bonus + 25% Platform Fee Commission',
    listingRate: LISTING_REWARD_AMOUNT,
    commissionPct: 25
  },
  program_2: {
    key: 'program_2',
    name: 'Creator Reel Plan',
    subtitle: 'Listing Bonus + Verified Reel Bonus (No Booking Commission)',
    listingRate: LISTING_REWARD_AMOUNT,
    reelBonus: REEL_BONUS_AMOUNT
  }
};

function toISTMonthKey(value = new Date()) {
  const { year, month } = getISTComponents(value);
  return `${year}-${String(month + 1).padStart(2, '0')}`;
}

function getNextMonthISTKey(value = new Date()) {
  const { year, month } = getISTComponents(value);
  const ny = month === 11 ? year + 1 : year;
  const nm = month === 11 ? 0 : month + 1;
  return `${ny}-${String(nm + 1).padStart(2, '0')}`;
}

function formatMonthLabel(monthKey) {
  if (!monthKey || !/^\d{4}-\d{2}$/.test(monthKey)) return '';
  const [y, m] = monthKey.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC'
  });
}

/**
 * Synchronizes an AmbassadorProfile against calendar month boundaries (resets on the 1st of every month IST):
 * - If a next-month plan switch was scheduled and `currentMonth >= scheduledProgramEffectiveMonth`, applies it and locks it for the new month.
 * - If entering a new calendar month without a queued switch, clears previous month's lock so ambassador can choose/confirm for the new month.
 * - Resets current-month `profitShareUnlocked` status at month turnover while preserving `unlockedProgram1Months` so prior months' venues retain their 1-year commission.
 */
async function syncAmbassadorMonthlyPlan(profile, now = new Date()) {
  if (!profile) return null;
  const currentMonth = toISTMonthKey(now);
  let dirty = false;

  if (
    profile.scheduledRoyaltyProgram &&
    profile.scheduledProgramEffectiveMonth &&
    profile.scheduledProgramEffectiveMonth <= currentMonth
  ) {
    profile.royaltyProgram = profile.scheduledRoyaltyProgram;
    profile.royaltyProgramLockedMonth = currentMonth;
    profile.scheduledRoyaltyProgram = null;
    profile.scheduledProgramEffectiveMonth = null;
    profile.royaltyProgramUpdatedAt = now;
    profile.profitShareUnlocked = (profile.unlockedProgram1Months || []).includes(currentMonth);
    dirty = true;
  } else if (profile.royaltyProgramLockedMonth && profile.royaltyProgramLockedMonth < currentMonth) {
    profile.royaltyProgramLockedMonth = null;
    profile.profitShareUnlocked = (profile.unlockedProgram1Months || []).includes(currentMonth);
    dirty = true;
  }

  if (dirty && typeof profile.save === 'function') {
    await profile.save({ validateBeforeSave: false });
  }
  return profile;
}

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
 * Credits Rs. 100 Reel Verification Bonus for Creator Reel Plan (program_2) venues
 * once BOTH the venue listing is approved AND the uploaded reel is verified by Admin.
 */
const processVenueReelReward = async (venueId, existingProfile = null) => {
  const venue = await Venue.findById(venueId);
  if (!venue || !venue.ambassador) return null;

  const program = venue.ambassadorProgram || 'program_1';
  if (program !== 'program_2') {
    return { ineligible: true, message: 'Reel bonus applies only to Creator Reel Plan (Option 2) venues.' };
  }

  const qual = isVenuePayoutQualified(venue);
  if (!qual.qualified) {
    return {
      pendingVenueApproval: venue.status !== 'approved',
      pendingProfileCompletion: true,
      profileCompletion: qual.profileCompletion,
      isVerified: qual.isVerified,
      message: qual.reason
    };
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
    description: `Creator Reel Plan Verification Bonus for ${venue.businessName} (Rs. ${REEL_BONUS_AMOUNT})`
  });

  profile.walletBalance = (profile.walletBalance || 0) + REEL_BONUS_AMOUNT;
  profile.totalEarnings = (profile.totalEarnings || 0) + REEL_BONUS_AMOUNT;
  if (!existingProfile) await profile.save({ validateBeforeSave: false });

  return {
    success: true,
    reelReward,
    newWalletBalance: profile.walletBalance
  };
};

/**
 * Processes listing approval reward when a venue is approved by Admin:
 * - Both plans pay flat Rs. 200 upon approval.
 * - Monthly cycle strictly resets on the 1st of every calendar month (IST).
 * - Under Royalty Commission Plan (program_1): hitting 100 approved venues within the calendar month unlocks 25% of platform fee for all venues listed in that month, valid for 1 year (365 days) from each venue's listing date.
 * - Under Creator Reel Plan (program_2): if reel is already verified, also credits Rs. 100 reel_bonus (no booking commission).
 */
const processVenueApprovalReward = async (venueId) => {
  try {
    const venue = await Venue.findById(venueId);
    if (!venue || !venue.ambassador) return null;

    const qual = isVenuePayoutQualified(venue);
    if (!qual.qualified) {
      return {
        eligible: false,
        pendingProfileCompletion: true,
        profileCompletion: qual.profileCompletion,
        isVerified: qual.isVerified,
        message: qual.reason
      };
    }

    const profile = await AmbassadorProfile.findOne({ user: venue.ambassador });
    if (!profile) return null;

    const now = new Date();
    await syncAmbassadorMonthlyPlan(profile, now);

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

    if (existingListingReward) {
      let reelResult = null;
      if (program === 'program_2' && venue.ambassadorReel?.status === 'approved') {
        reelResult = await processVenueReelReward(venue._id, profile);
        if (reelResult?.success) await profile.save({ validateBeforeSave: false });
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
      description: `${PLAN_METADATA[program].name} Listing Reward for verified venue: ${venue.businessName} (Rs. ${LISTING_REWARD_AMOUNT})`
    });

    venue.profileCompletion = qual.profileCompletion;
    venue.isVerified = qual.isVerified;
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

    // Check current calendar month (1st to end of month IST) Program-1 count
    if (program === 'program_1') {
      const approvalMonthKey = toISTMonthKey(venue.ambassadorListingApprovedAt);
      const monthStart = startOfMonthIST(venue.ambassadorListingApprovedAt);
      const monthEnd = endOfMonthIST(venue.ambassadorListingApprovedAt);

      const monthProgram1Count = await AmbassadorReward.countDocuments({
        ambassador: venue.ambassador,
        rewardType: 'listing_reward',
        program: { $in: ['program_1', null] },
        createdAt: { $gte: monthStart, $lte: monthEnd }
      });

      const unlockedSet = new Set(profile.unlockedProgram1Months || []);
      if (monthProgram1Count >= PROGRAM_1_MONTHLY_TARGET && !unlockedSet.has(approvalMonthKey)) {
        unlockedSet.add(approvalMonthKey);
        profile.unlockedProgram1Months = Array.from(unlockedSet);

        if (approvalMonthKey === toISTMonthKey(now)) {
          profile.profitShareUnlocked = true;
          profile.profitShareUnlockedAt = now;
          profile.profitShareExpiresAt = new Date(now.getTime() + ONE_YEAR_MS);
        }

        User.findById(venue.ambassador).select('name email').lean()
          .then((u) => sendAmbassadorStreakUnlockEmail({
            email: profile.personalInfo?.email || u?.email,
            name: profile.personalInfo?.fullName || u?.name,
            rewardType: 'program_1_unlocked',
            bonusAmount: 0,
            expiryDate: new Date(now.getTime() + ONE_YEAR_MS)
          }))
          .catch(() => {});
      }
    }

    let reelResult = null;
    if (program === 'program_2' && venue.ambassadorReel?.status === 'approved') {
      reelResult = await processVenueReelReward(venue._id, profile);
    }

    await profile.save({ validateBeforeSave: false });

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
 * Returns full Royalty Plan status for current calendar month (resets every 1st IST).
 */
const getAmbassadorRoyaltyStatus = async (ambassadorId) => {
  try {
    const profile = await AmbassadorProfile.findOne({ user: ambassadorId });
    if (!profile) return null;

    const now = new Date();
    await syncAmbassadorMonthlyPlan(profile, now);

    const currentMonthKey = toISTMonthKey(now);
    const nextMonthKey = getNextMonthISTKey(now);
    const monthStart = startOfMonthIST(now);
    const monthEnd = endOfMonthIST(now);

    const [monthlyProgram1Venues, monthlyProgram2Reels, totalProgram1Venues, totalProgram2Venues, verifiedReelsCount] = await Promise.all([
      AmbassadorReward.countDocuments({
        ambassador: ambassadorId,
        rewardType: 'listing_reward',
        program: { $in: ['program_1', null] },
        createdAt: { $gte: monthStart, $lte: monthEnd }
      }),
      AmbassadorReward.countDocuments({
        ambassador: ambassadorId,
        rewardType: 'reel_bonus',
        createdAt: { $gte: monthStart, $lte: monthEnd }
      }),
      Venue.countDocuments({ ambassador: ambassadorId, status: 'approved', ambassadorProgram: { $in: ['program_1', null] } }),
      Venue.countDocuments({ ambassador: ambassadorId, status: 'approved', ambassadorProgram: 'program_2' }),
      AmbassadorReward.countDocuments({ ambassador: ambassadorId, rewardType: 'reel_bonus' })
    ]);

    const unlockedMonths = profile.unlockedProgram1Months || [];
    const currentMonthUnlocked = unlockedMonths.includes(currentMonthKey) || monthlyProgram1Venues >= PROGRAM_1_MONTHLY_TARGET;
    const isLockedThisMonth = profile.royaltyProgramLockedMonth === currentMonthKey;

    return {
      royaltyProgram: profile.royaltyProgram || 'program_1',
      planName: PLAN_METADATA[profile.royaltyProgram || 'program_1'].name,
      currentMonthKey,
      currentMonthLabel: formatMonthLabel(currentMonthKey),
      nextMonthKey,
      nextMonthLabel: formatMonthLabel(nextMonthKey),
      isLockedThisMonth,
      scheduledRoyaltyProgram: profile.scheduledRoyaltyProgram || null,
      scheduledProgramEffectiveMonth: profile.scheduledProgramEffectiveMonth || null,
      scheduledPlanName: profile.scheduledRoyaltyProgram ? PLAN_METADATA[profile.scheduledRoyaltyProgram]?.name : null,
      listingRate: LISTING_REWARD_AMOUNT,
      reelBonusRate: REEL_BONUS_AMOUNT,
      monthlyProgram1Venues,
      monthlyTarget: PROGRAM_1_MONTHLY_TARGET,
      monthlyVenuesRemaining: Math.max(0, PROGRAM_1_MONTHLY_TARGET - monthlyProgram1Venues),
      monthlyProgressPercentage: Math.min(100, Math.round((monthlyProgram1Venues / PROGRAM_1_MONTHLY_TARGET) * 100)),
      monthlyProgram2Reels,
      totalProgram1Venues,
      totalProgram2Venues,
      verifiedReelsCount,
      unlockedProgram1Months: unlockedMonths,
      profitShareUnlocked: currentMonthUnlocked || unlockedMonths.length > 0,
      currentMonthCommissionUnlocked: currentMonthUnlocked,
      ruleTitle: 'Royalty Commission Plan & Creator Reel Plan',
      ruleText: 'Monthly venue targets and plan selection reset on the 1st of every calendar month.'
    };
  } catch (err) {
    console.error('Error getting royalty program status:', err);
    return null;
  }
};

/**
 * Checks whether a specific Program-1 venue is eligible for 25% booking commission.
 */
function isVenueCommissionEligible(venue, profile, bookingDate = new Date()) {
  if (!venue || venue.ambassadorProgram === 'program_2') return { eligible: false, reason: 'Creator Reel Plan excludes booking commission' };

  const qual = isVenuePayoutQualified(venue);
  if (!qual.qualified) {
    return { eligible: false, reason: qual.reason };
  }

  const approvalDate = venue.ambassadorListingApprovedAt || venue.createdAt || bookingDate;
  const venueMonthKey = toISTMonthKey(approvalDate);
  const unlockedMonths = profile?.unlockedProgram1Months || [];

  const monthQualified = unlockedMonths.length > 0
    ? unlockedMonths.includes(venueMonthKey)
    : Boolean(profile?.profitShareUnlocked);

  if (!monthQualified) {
    return { eligible: false, reason: '100 approved venues within that calendar month required to unlock 25% booking commission' };
  }

  const venueExpiry = venue.ambassadorProfitShareExpiresAt || new Date(new Date(approvalDate).getTime() + ONE_YEAR_MS);
  if (new Date(venueExpiry) < new Date(bookingDate)) {
    return { eligible: false, reason: '1-Year Commission window from venue listing date has expired' };
  }

  return { eligible: true, venueExpiry };
}

/**
 * Processes 25% Platform Fee Booking Commission when a booking settles.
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
        message: 'Creator Reel Plan (Option 2) venues do not include booking commission.'
      };
    }

    const profile = await AmbassadorProfile.findOne({ user: venue.ambassador });
    if (!profile) return null;

    const now = new Date();
    const check = isVenueCommissionEligible(venue, profile, now);
    if (!check.eligible) {
      return {
        locked: check.reason.includes('100 approved venues'),
        expired: check.reason.includes('expired'),
        message: check.reason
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
      description: `25% Platform Fee Commission for booking #${booking.bookingNumber || booking._id} on venue: ${venue.businessName} (Platform fee: Rs. ${platformProfit})`,
      profitShareDetails: {
        bookingAmount: booking.totalAmount || booking.amount,
        platformProfit,
        profitSharePercentage: sharePercentage,
        calculatedShare: ambassadorShare
      }
    });

    profile.walletBalance = (profile.walletBalance || 0) + ambassadorShare;
    profile.totalEarnings = (profile.totalEarnings || 0) + ambassadorShare;
    await profile.save({ validateBeforeSave: false });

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
  MIN_PAYOUT_PROFILE_COMPLETION,
  PLAN_METADATA,
  toISTMonthKey,
  getNextMonthISTKey,
  formatMonthLabel,
  syncAmbassadorMonthlyPlan,
  getVenueVerificationMetrics,
  isVenuePayoutQualified,
  isVenueCommissionEligible,
  getAmbassadorTier,
  getAmbassadorBadge,
  processVenueApprovalReward,
  processVenueReelReward,
  processBookingProfitShare,
  getAmbassadorRoyaltyStatus,
  getAmbassadorStreakAndProfitShareStatus: getAmbassadorRoyaltyStatus
};
