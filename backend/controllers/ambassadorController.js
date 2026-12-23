const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Venue = require('../models/Venue');
const Booking = require('../models/Booking');
const AmbassadorProfile = require('../models/AmbassadorProfile');
const AmbassadorReward = require('../models/AmbassadorReward');
const AmbassadorPayout = require('../models/AmbassadorPayout');
const Counter = require('../models/Counter');
const { encrypt, decrypt } = require('../utils/encryption');
const {
  LISTING_REWARD_AMOUNT,
  REEL_BONUS_AMOUNT,
  PROGRAM_1_MONTHLY_TARGET,
  PLAN_METADATA,
  toISTMonthKey,
  getNextMonthISTKey,
  formatMonthLabel,
  syncAmbassadorMonthlyPlan,
  isVenueCommissionEligible,
  getAmbassadorTier,
  getAmbassadorBadge,
  processVenueApprovalReward,
  processVenueReelReward,
  processBookingProfitShare,
  getAmbassadorRoyaltyStatus
} = require('../utils/ambassadorRewardHelper');
const { sendAmbassadorPayoutStatusEmail } = require('../utils/emailService');
const memoryCache = require('../utils/cache');

// Helper to generate JWT Token
const generateToken = (id) => {
  return jwt.sign({ id }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRE || '30d'
  });
};

// Helper: Generate Sequential Ambassador ID (e.g. RM-AMB-1001)
const generateSequentialAmbassadorId = async () => {
  try {
    const seq = await Counter.getNextSequence('ambassador_id');
    return `RM-AMB-${(1000 + seq).toString()}`;
  } catch (error) {
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    return `RM-AMB-${randomSuffix}`;
  }
};

// @desc    Register / Submit Ambassador Application
// @route   POST /api/ambassador/apply
// @access  Public
exports.applyAmbassador = async (req, res) => {
  try {
    const {
      name,
      email,
      phone,
      password,
      referralCode,
      personalInfo,
      addressDetails,
      professionalDetails,
      profileType,
      preferredWorkingArea,
      venueNetwork,
      expectedPerformance,
      bankDetails,
      documents,
      declaration,
      deviceId
    } = req.body;

    const applicantEmail = (email || personalInfo?.email || '').toLowerCase().trim();
    const applicantPhone = (phone || personalInfo?.mobileNumber || '').trim();
    const applicantName = (name || personalInfo?.fullName || '').trim();
    const rawGender = String(personalInfo?.gender || 'Male').trim().toLowerCase();
    const applicantGender = rawGender === 'female' ? 'Female' : rawGender === 'other' ? 'Other' : 'Male';
    const applicantAadhaar = personalInfo?.aadhaarNumber;

    if (!applicantName || !applicantEmail || !applicantPhone || !password) {
      return res.status(400).json({
        success: false,
        message: 'Full Name, Email, Phone, and Password are required'
      });
    }

    if (!applicantAadhaar || applicantAadhaar.trim().length < 12) {
      return res.status(400).json({
        success: false,
        message: 'Valid 12-digit Aadhaar Card Number is mandatory'
      });
    }

    const cleanPhone = applicantPhone.replace(/\D/g, '').slice(-10);
    if (!cleanPhone || cleanPhone.length < 10) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid 10-digit phone number'
      });
    }

    // Format Ambassador ID as RMA[PHONENUMBER]
    const generatedAmbId = `RMA${cleanPhone}`;

    // Check if user already exists as an Ambassador
    let existingAmbassadorUser = await User.findOne({
      role: 'ambassador',
      $or: [{ email: applicantEmail }, { phone: applicantPhone }]
    });

    if (existingAmbassadorUser) {
      // Check if this existing ambassador already has an Ambassador Profile
      const existingAmbProfile = await AmbassadorProfile.findOne({ user: existingAmbassadorUser._id });
      if (existingAmbProfile) {
        if (existingAmbProfile.applicationStatus === 'approved') {
          return res.status(400).json({
            success: false,
            message: 'An active Ambassador account with this email/phone already exists. Please log in.'
          });
        }
        if (existingAmbProfile.applicationStatus === 'pending') {
          return res.status(400).json({
            success: false,
            message: 'Your Ambassador application is already submitted and pending admin approval.'
          });
        }
        if (existingAmbProfile.applicationStatus === 'rejected') {
          return res.status(400).json({
            success: false,
            message: 'Your previous Ambassador application was rejected. Please contact support.'
          });
        }
      }
    }

    // Check if referral code was provided
    let referredByUser = null;
    if (referralCode) {
      referredByUser = await User.findOne({ referralCode: referralCode.toUpperCase().trim() });
    }

    let user = existingAmbassadorUser;
    const isNewlyCreatedUser = !user;
    if (!user) {
      // Generate unique User ID
      let userId;
      try {
        const year = new Date().getFullYear();
        const seq = await Counter.getNextSequence(`user_AMB_${year}`);
        userId = `RM-AMB-${year}-${seq.toString().padStart(4, '0')}`;
      } catch {
        userId = `RM-AMB-${Date.now()}`;
      }

      user = new User({
        userId,
        name: applicantName,
        email: applicantEmail,
        phone: applicantPhone,
        password,
        role: 'ambassador',
        city: addressDetails?.city,
        state: addressDetails?.state,
        address: addressDetails?.currentAddress,
        pincode: addressDetails?.pincode,
        referralCode: generatedAmbId,
        referredBy: referredByUser ? referredByUser._id : undefined,
        referredByCode: referralCode ? referralCode.toUpperCase().trim() : undefined
      });

      await user.save();
    } else {
      if (!user.referralCode) user.referralCode = generatedAmbId;
      await user.save();
    }

    // Encrypt bank account number if provided
    const processedBankDetails = { ...bankDetails };
    if (processedBankDetails?.accountNumber) {
      processedBankDetails.accountNumber = encrypt(processedBankDetails.accountNumber);
    }

    // Create or update Ambassador Profile (roll back new User if profile validation fails)
    try {
      let profile = await AmbassadorProfile.findOne({ user: user._id });
      if (!profile) {
        profile = new AmbassadorProfile({
          user: user._id,
          ambassadorId: generatedAmbId,
          assignedLevel: 'LV.1',
          badge: 'Bronze Explorer',
          personalInfo: {
            fullName: applicantName,
            parentName: personalInfo?.parentName || '',
            dateOfBirth: personalInfo?.dateOfBirth || '',
            gender: applicantGender || 'Male',
            mobileNumber: applicantPhone,
            whatsAppNumber: applicantPhone,
            email: applicantEmail,
            aadhaarNumber: applicantAadhaar,
            panNumber: personalInfo?.panNumber || ''
          },
          addressDetails: {
            currentAddress: addressDetails?.currentAddress || '',
            city: addressDetails?.city || '',
            district: addressDetails?.district || '',
            state: addressDetails?.state || '',
            pincode: addressDetails?.pincode || '',
            areaCoverage: addressDetails?.areaCoverage || addressDetails?.city || ''
          },
          professionalDetails: professionalDetails || {},
          profileType: String(profileType || '').trim() || 'Venue Explorer (Part-Time)',
          preferredWorkingArea: preferredWorkingArea || {},
          venueNetwork: venueNetwork || {},
          expectedPerformance: expectedPerformance || {},
          bankDetails: processedBankDetails || {},
          referralInfo: {
            referredByAmbassadorId: referralCode || '',
            referralCode: generatedAmbId
          },
          documents: {
            passportPhoto: documents?.passportPhoto || '',
            aadhaarFront: documents?.aadhaarFront || documents?.identityProof || '',
            aadhaarBack: documents?.aadhaarBack || documents?.identityProofBack || '',
            panCard: documents?.panCard || '',
            identityProof: documents?.aadhaarFront || documents?.identityProof || '',
            identityProofBack: documents?.aadhaarBack || documents?.identityProofBack || '',
            identityProofType: 'Aadhaar',
            bankProof: documents?.bankProof || '',
            addressProof: documents?.addressProof || ''
          },
          declaration: declaration || { agreed: true, applicantSignatureName: applicantName, date: new Date() },
          applicationStatus: 'pending' // Must be reviewed and approved by Admin before login!
        });
        await profile.save();
      } else {
        profile.ambassadorId = generatedAmbId;
        profile.personalInfo = {
          fullName: applicantName,
          parentName: personalInfo?.parentName || '',
          dateOfBirth: personalInfo?.dateOfBirth || '',
          gender: applicantGender || 'Male',
          mobileNumber: applicantPhone,
          whatsAppNumber: applicantPhone,
          email: applicantEmail,
          aadhaarNumber: applicantAadhaar,
          panNumber: personalInfo?.panNumber || ''
        };
        profile.addressDetails = { ...profile.addressDetails, ...addressDetails };
        profile.professionalDetails = { ...profile.professionalDetails, ...professionalDetails };
        profile.profileType = String(profileType || '').trim() || profile.profileType;
        profile.preferredWorkingArea = { ...profile.preferredWorkingArea, ...preferredWorkingArea };
        profile.venueNetwork = (venueNetwork && typeof venueNetwork === 'object') ? venueNetwork : {};
        profile.markModified('venueNetwork');
        profile.expectedPerformance = { ...profile.expectedPerformance, ...expectedPerformance };
        if (processedBankDetails?.accountNumber) profile.bankDetails = processedBankDetails;
        profile.documents = {
          passportPhoto: documents?.passportPhoto || profile.documents?.passportPhoto || '',
          aadhaarFront: documents?.aadhaarFront || documents?.identityProof || profile.documents?.aadhaarFront || '',
          aadhaarBack: documents?.aadhaarBack || documents?.identityProofBack || profile.documents?.aadhaarBack || '',
          panCard: documents?.panCard || profile.documents?.panCard || '',
          identityProof: documents?.aadhaarFront || documents?.identityProof || profile.documents?.identityProof || '',
          identityProofBack: documents?.aadhaarBack || documents?.identityProofBack || profile.documents?.identityProofBack || '',
          identityProofType: 'Aadhaar',
          bankProof: documents?.bankProof || profile.documents?.bankProof || '',
          addressProof: documents?.addressProof || profile.documents?.addressProof || ''
        };
        profile.applicationStatus = 'pending';
        profile.referralInfo = {
          referredByAmbassadorId: referralCode || profile.referralInfo?.referredByAmbassadorId || '',
          referralCode: generatedAmbId
        };
        await profile.save();
      }
    } catch (profileErr) {
      if (isNewlyCreatedUser && user?._id) {
        await User.deleteOne({ _id: user._id }).catch(() => {});
      }
      throw profileErr;
    }

    res.status(201).json({
      success: true,
      status: 'pending',
      message: 'Your application has been submitted for approval by admin. You will be able to login once approved.',
      ambassadorId: generatedAmbId
    });
  } catch (error) {
    console.error('Ambassador Application error:', error);
    const statusCode = error?.name === 'ValidationError' ? 400 : 500;
    res.status(statusCode).json({
      success: false,
      message: error.message || 'Error submitting Ambassador application'
    });
  }
};

// @desc    Get Ambassador Dashboard stats & overview
// @route   GET /api/ambassador/dashboard
// @access  Private (Ambassador)
exports.getAmbassadorDashboard = async (req, res) => {
  try {
    const profile = await AmbassadorProfile.findOne({ user: req.user._id });
    
    // Get all venues submitted by this ambassador
    const venues = await Venue.find({ ambassador: req.user._id })
      .select('businessName sku location status isVerified profileCompletion images createdAt totalBookings totalEarnings')
      .sort({ createdAt: -1 });

    const totalSubmitted = venues.length;
    const approvedVenues = venues.filter(v => v.status === 'approved');
    const pendingVenues = venues.filter(v => v.status === 'pending');
    const rejectedVenues = venues.filter(v => v.status === 'rejected');

    // Auto catch-up approved venues that already meet 70%+ Verified qualification
    for (const av of approvedVenues) {
      if ((av.profileCompletion || 0) < 70 || !av.isVerified) continue;
      const alreadyRewarded = await AmbassadorReward.exists({ venue: av._id, rewardType: 'listing_reward' });
      if (!alreadyRewarded) {
        try {
          await processVenueApprovalReward(av._id);
        } catch (catchUpErr) {
          console.error('[AMBASSADOR REWARD CATCHUP] Error:', catchUpErr.message);
        }
      }
    }

    // Refresh profile and rewards breakdown
    const updatedProfile = await AmbassadorProfile.findOne({ user: req.user._id });
    const profileToUse = updatedProfile || profile;

    // Get rewards breakdown
    const rewards = await AmbassadorReward.find({ ambassador: req.user._id })
      .sort({ createdAt: -1 });

    const instantListingEarnings = rewards
      .filter(r => r.rewardType === 'listing_reward')
      .reduce((sum, r) => sum + (r.amount || 0), 0);

    const reelBonusEarnings = rewards
      .filter(r => r.rewardType === 'reel_bonus')
      .reduce((sum, r) => sum + (r.amount || 0), 0);

    const challengeBonusEarnings = rewards
      .filter(r => ['daily_challenge', 'weekly_streak', 'monthly_champion', 'monthly_award'].includes(r.rewardType))
      .reduce((sum, r) => sum + (r.amount || 0), 0);

    const bookingShareEarnings = rewards
      .filter(r => r.rewardType === 'booking_revenue_share')
      .reduce((sum, r) => sum + (r.amount || 0), 0);

    const totalEarnings = instantListingEarnings + reelBonusEarnings + challengeBonusEarnings + bookingShareEarnings;

    const approvedCount = approvedVenues.length;
    const badge = getAmbassadorBadge(approvedCount);
    const royaltyStatus = await getAmbassadorRoyaltyStatus(req.user._id);

    res.json({
      success: true,
      data: {
        profile: {
          ambassadorId: profileToUse?.ambassadorId || (req.user.phone ? `RMA${req.user.phone.replace(/\D/g, '').slice(-10)}` : 'RMA0000000000'),
          royaltyProgram: profileToUse?.royaltyProgram || 'program_1',
          listingRate: LISTING_REWARD_AMOUNT,
          reelBonusRate: REEL_BONUS_AMOUNT,
          badge,
          walletBalance: profileToUse?.walletBalance || 0,
          totalEarnings,
          applicationStatus: profileToUse?.applicationStatus || 'approved'
        },
        stats: {
          totalSubmitted,
          approvedCount,
          pendingCount: pendingVenues.length,
          rejectedCount: rejectedVenues.length,
          instantListingEarnings,
          reelBonusEarnings,
          challengeBonusEarnings,
          bookingShareEarnings,
          totalEarnings
        },
        royaltyStatus,
        profitShareStatus: royaltyStatus,
        recentVenues: venues.slice(0, 5),
        recentRewards: rewards.slice(0, 5)
      }
    });
  } catch (error) {
    console.error('Ambassador Dashboard error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching dashboard data'
    });
  }
};

const AMBASSADOR_SAFE_VENUE_SELECT =
  'venueId businessName sku description venueType venueTypeIds foodType capacity areaSqft yearEstablished floor seatingArrangements servicesAvailable location amenities cateringFacility additionalFacilities pricing availability taxSettings images socialLinks rulesAndPolicies cancellationPolicy termsAccepted owner ownerInfo.fullName ownerInfo.mobile ownerInfo.email ownerInfo.alternatePhone ownerInfo.role ownerInfo.hasGST ownerInfo.gstNumber ownerInfo.authorisedPerson status rejectionReason suspensionReason statusReason isBookingStopped stopBookingReason listingSource onboardingPhase isProvisional isVerified profileCompletion ambassadorRemark ambassadorRemarkUpdatedAt totalBookings totalEarnings createdAt updatedAt ambassadorListingApprovedAt ambassadorProfitShareExpiresAt ambassadorProgram ambassadorReel';

// @desc    Get all venues submitted by Ambassador
// @route   GET /api/ambassador/venues
// @access  Private (Ambassador)
exports.getAmbassadorVenues = async (req, res) => {
  try {
    const venues = await Venue.find({ ambassador: req.user._id })
      .select(AMBASSADOR_SAFE_VENUE_SELECT)
      .populate('owner', 'name email phone')
      .sort({ createdAt: -1 })
      .lean();

    const venueIds = venues.map(v => v._id);

    // Auto catch-up approved venues that already meet 70%+ Verified qualification
    for (const v of venues) {
      if (v.status === 'approved' && (v.profileCompletion || 0) >= 70 && v.isVerified) {
        const alreadyRewarded = await AmbassadorReward.exists({ venue: v._id, rewardType: 'listing_reward' });
        if (!alreadyRewarded) {
          try {
            await processVenueApprovalReward(v._id);
          } catch (catchUpErr) {
            console.error('[AMBASSADOR REWARD CATCHUP] Error:', catchUpErr.message);
          }
        }
      }
    }

    // Aggregate real bookings for these venues
    const Booking = require('../models/Booking');
    const bookingStats = await Booking.aggregate([
      { $match: { venue: { $in: venueIds }, paymentStatus: 'paid' } },
      {
        $group: {
          _id: '$venue',
          totalBookings: { $sum: 1 },
          grossBookingAmount: { $sum: { $ifNull: ['$priceBreakdown.totalAmount', '$amount'] } },
          totalPlatformFees: { $sum: { $ifNull: ['$priceBreakdown.platformFee', { $multiply: ['$amount', 0.05] }] } }
        }
      }
    ]);

    // Aggregate rewards credited to ambassador for these venues
    const rewardsStats = await AmbassadorReward.aggregate([
      { $match: { ambassador: req.user._id, venue: { $in: venueIds }, rewardType: 'booking_revenue_share' } },
      {
        $group: {
          _id: '$venue',
          ambassadorShare: { $sum: '$amount' }
        }
      }
    ]);

    const bookingMap = {};
    bookingStats.forEach(b => {
      bookingMap[b._id.toString()] = b;
    });

    const rewardMap = {};
    rewardsStats.forEach(r => {
      rewardMap[r._id.toString()] = r.ambassadorShare;
    });

    const profile = await AmbassadorProfile.findOne({ user: req.user._id }).select('profitShareUnlocked unlockedProgram1Months royaltyProgram').lean();
    const now = new Date();
    const enrichedVenues = venues.map(v => {
      const bStat = bookingMap[v._id.toString()] || {};
      const count = bStat.totalBookings || v.totalBookings || 0;
      const grossAmount = bStat.grossBookingAmount || v.totalEarnings || 0;
      const creditedShare = rewardMap[v._id.toString()];
      const elig = isVenueCommissionEligible(v, profile, now);
      const share = creditedShare !== undefined
        ? creditedShare
        : (elig.eligible ? Math.round((bStat.totalPlatformFees || (grossAmount * 0.05)) * 0.25) : 0);

      return {
        ...v,
        ambassadorProgram: v.ambassadorProgram || 'program_1',
        totalBookings: count,
        grossRevenue: grossAmount,
        ambassadorProfitShare: share
      };
    });

    const profitShareStatus = await getAmbassadorRoyaltyStatus(req.user._id);

    res.json({
      success: true,
      count: enrichedVenues.length,
      profitShareStatus,
      venues: enrichedVenues
    });
  } catch (error) {
    console.error('Get ambassador venues error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching venues'
    });
  }
};

// @desc    Get single venue details for Ambassador (safe non-KYC/non-bank projection)
// @route   GET /api/ambassador/venues/:id
// @access  Private (Ambassador/Admin)
exports.getAmbassadorVenueById = async (req, res) => {
  try {
    const filter = req.user.role === 'ambassador'
      ? { _id: req.params.id, ambassador: req.user._id }
      : { _id: req.params.id };

    const venue = await Venue.findOne(filter)
      .select(AMBASSADOR_SAFE_VENUE_SELECT)
      .populate('owner', 'name email phone')
      .lean();

    if (!venue) {
      return res.status(404).json({
        success: false,
        message: 'Venue not found or unauthorized'
      });
    }

    res.json({
      success: true,
      venue
    });
  } catch (error) {
    console.error('Get ambassador venue by id error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching venue details'
    });
  }
};

// @desc    Get Ambassador Rewards & Earnings Ledger
// @route   GET /api/ambassador/earnings
// @access  Private (Ambassador)
exports.getAmbassadorEarnings = async (req, res) => {
  try {
    const venues = await Venue.find({ ambassador: req.user._id, status: 'approved', isVerified: true, profileCompletion: { $gte: 70 } })
      .select('_id status isVerified profileCompletion')
      .lean();
    for (const v of venues) {
      const alreadyRewarded = await AmbassadorReward.exists({ venue: v._id, rewardType: 'listing_reward' });
      if (!alreadyRewarded) {
        try {
          await processVenueApprovalReward(v._id);
        } catch {}
      }
    }

    const rewards = await AmbassadorReward.find({ ambassador: req.user._id })
      .populate('venue', 'businessName sku location images')
      .populate('booking', 'bookingNumber amount bookingDate')
      .sort({ createdAt: -1 });

    const profile = await AmbassadorProfile.findOne({ user: req.user._id });

    const instantListingEarnings = rewards
      .filter(r => r.rewardType === 'listing_reward')
      .reduce((sum, r) => sum + (r.amount || 0), 0);

    const reelBonusEarnings = rewards
      .filter(r => r.rewardType === 'reel_bonus')
      .reduce((sum, r) => sum + (r.amount || 0), 0);

    const challengeBonusEarnings = rewards
      .filter(r => ['daily_challenge', 'weekly_streak', 'monthly_champion', 'monthly_award'].includes(r.rewardType))
      .reduce((sum, r) => sum + (r.amount || 0), 0);

    const bookingShareEarnings = rewards
      .filter(r => r.rewardType === 'booking_revenue_share')
      .reduce((sum, r) => sum + (r.amount || 0), 0);

    const totalEarnings = instantListingEarnings + reelBonusEarnings + challengeBonusEarnings + bookingShareEarnings;

    const { decrypt } = require('../utils/encryption');
    let bankDetailsObj = profile?.bankDetails ? (profile.bankDetails.toObject ? profile.bankDetails.toObject() : { ...profile.bankDetails }) : {};
    if (bankDetailsObj.accountNumber) {
      try {
        const decrypted = decrypt(bankDetailsObj.accountNumber);
        if (decrypted) bankDetailsObj.accountNumber = decrypted;
      } catch {}
    }

    const profitShareStatus = await getAmbassadorRoyaltyStatus(req.user._id);

    const payload = {
      royaltyProgram: profile?.royaltyProgram || 'program_1',
      walletBalance: profile?.walletBalance || 0,
      totalEarnings,
      breakdown: {
        listingRewards: instantListingEarnings,
        reelBonuses: reelBonusEarnings,
        challengeBonuses: challengeBonusEarnings,
        bookingShare: bookingShareEarnings
      },
      summary: {
        instantListingEarnings,
        reelBonusEarnings,
        challengeBonusEarnings,
        bookingShareEarnings
      },
      profitShareStatus,
      bankDetails: bankDetailsObj,
      recentRewards: rewards,
      rewards
    };

    res.json({
      success: true,
      ...payload,
      data: payload
    });
  } catch (error) {
    console.error('Get ambassador earnings error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching earnings'
    });
  }
};

// @desc    Request Payout / Withdrawal
// @route   POST /api/ambassador/payouts/request
// @access  Private (Ambassador)
exports.requestPayout = async (req, res) => {
  try {
    const { amount, payoutMethod, upiId, bankDetails } = req.body;
    const requestedAmount = Number(amount);

    if (!requestedAmount || requestedAmount < 100) {
      return res.status(400).json({
        success: false,
        message: 'Minimum withdrawal amount is ₹100'
      });
    }

    const profile = await AmbassadorProfile.findOne({ user: req.user._id });
    if (!profile) {
      return res.status(404).json({ success: false, message: 'Profile not found' });
    }
    if (profile.applicationStatus !== 'approved') {
      return res.status(403).json({
        success: false,
        message: 'Your Ambassador account must be approved before requesting payouts.'
      });
    }

    if ((profile.walletBalance || 0) < requestedAmount) {
      return res.status(400).json({
        success: false,
        message: `Insufficient wallet balance. Available balance: ₹${profile.walletBalance || 0}`
      });
    }

    // Determine normalized method
    const isBank = (payoutMethod?.toLowerCase() === 'bank' || payoutMethod?.toLowerCase() === 'bank transfer' || payoutMethod === 'Bank Transfer');
    const finalMethod = isBank ? 'Bank Transfer' : 'UPI';

    const { decrypt } = require('../utils/encryption');
    let plainAccNumber = bankDetails?.accountNumber || profile.bankDetails?.accountNumber || '';
    if (plainAccNumber) {
      try {
        const dec = decrypt(plainAccNumber);
        if (dec) plainAccNumber = dec;
      } catch {}
    }

    // Generate Sequential Payout ID
    let seq = 1;
    try {
      seq = await Counter.getNextSequence('ambassador_payout');
    } catch {
      seq = Math.floor(1000 + Math.random() * 9000);
    }
    const year = new Date().getFullYear();
    const payoutNumber = `PAY-AMB-${year}-${seq.toString().padStart(5, '0')}`;

    // Deduct from wallet balance
    profile.walletBalance -= requestedAmount;
    await profile.save();

    const payout = await AmbassadorPayout.create({
      payoutNumber,
      ambassador: req.user._id,
      profile: profile._id,
      amount: requestedAmount,
      payoutMethod: finalMethod,
      payoutDetails: {
        upiId: isBank ? undefined : (upiId || profile.bankDetails?.upiId || ''),
        accountHolderName: bankDetails?.accountHolderName || profile.bankDetails?.accountHolderName || '',
        bankName: bankDetails?.bankName || profile.bankDetails?.bankName || '',
        accountNumber: plainAccNumber,
        ifscCode: bankDetails?.ifscCode || profile.bankDetails?.ifscCode || ''
      },
      status: 'pending'
    });

    sendAmbassadorPayoutStatusEmail({
      email: profile.personalInfo?.email || req.user?.email,
      name: profile.personalInfo?.fullName || req.user?.name,
      payout,
      eventType: 'requested'
    }).catch(() => {});

    res.status(201).json({
      success: true,
      message: `Withdrawal request for ₹${requestedAmount} submitted successfully.`,
      payout,
      remainingWalletBalance: profile.walletBalance
    });
  } catch (error) {
    console.error('Request payout error:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Error processing payout request'
    });
  }
};

// @desc    Get Ambassador Payout History
// @route   GET /api/ambassador/payouts
// @access  Private (Ambassador)
exports.getPayoutHistory = async (req, res) => {
  try {
    const payouts = await AmbassadorPayout.find({ ambassador: req.user._id })
      .sort({ createdAt: -1 });

    res.json({
      success: true,
      count: payouts.length,
      payouts
    });
  } catch (error) {
    console.error('Get payout history error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching payout history'
    });
  }
};

// @desc    Get Pan-India Ambassador Leaderboard & Monthly Awards
// @route   GET /api/ambassador/leaderboard
// @access  Public / Private
exports.getAmbassadorLeaderboard = async (req, res) => {
  try {
    const topAmbassadors = await AmbassadorProfile.find({ applicationStatus: 'approved' })
      .populate('user', 'name city state profilePicture referralCode')
      .select('ambassadorId assignedLevel badge totalVenuesApproved totalEarnings')
      .sort({ totalVenuesApproved: -1, totalEarnings: -1 })
      .limit(20);

    const monthlyAwards = [
      { position: '1st - RentalMeet Star Performer', reward: '₹25,000', icon: '🏆' },
      { position: '2nd Position', reward: '₹15,000', icon: '🥈' },
      { position: '3rd Position', reward: '₹10,000', icon: '🥉' },
      { position: 'Top City Partner', reward: 'Special Partner Recognition', icon: '⭐' }
    ];

    res.json({
      success: true,
      leaderboard: topAmbassadors,
      monthlyAwards
    });
  } catch (error) {
    console.error('Get leaderboard error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching leaderboard'
    });
  }
};

// @desc    Get Ambassador Profile details
// @route   GET /api/ambassador/profile
// @access  Private (Ambassador)
exports.getAmbassadorProfile = async (req, res) => {
  try {
    const profile = await AmbassadorProfile.findOne({ user: req.user._id });
    if (!profile) {
      return res.status(404).json({ success: false, message: 'Ambassador profile not found' });
    }

    const profileObj = profile.toObject();

    // Decrypt bank account number for viewing
    if (profileObj.bankDetails && profileObj.bankDetails.accountNumber) {
      try {
        profileObj.bankDetails.accountNumber = decrypt(profileObj.bankDetails.accountNumber);
      } catch (err) {
        console.error('Decrypt bank account error:', err);
      }
    }

    res.json({
      success: true,
      profile: profileObj,
      user: {
        _id: req.user._id,
        name: req.user.name,
        email: req.user.email,
        phone: req.user.phone,
        referralCode: req.user.referralCode
      }
    });
  } catch (error) {
    console.error('Get ambassador profile error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching profile'
    });
  }
};

// @desc    Update Ambassador Profile & Bank Details
// @route   PUT /api/ambassador/profile
// @access  Private (Ambassador)
exports.updateAmbassadorProfile = async (req, res) => {
  try {
    const { personalInfo, addressDetails, professionalDetails, profileType, venueNetwork, bankDetails } = req.body;

    let profile = await AmbassadorProfile.findOne({ user: req.user._id });
    if (!profile) {
      return res.status(404).json({ success: false, message: 'Profile not found' });
    }

    if (personalInfo) {
      profile.personalInfo = { ...profile.personalInfo, ...personalInfo };
      if (personalInfo.fullName) req.user.name = personalInfo.fullName;
      if (personalInfo.mobileNumber) req.user.phone = personalInfo.mobileNumber;
    }
    if (addressDetails) {
      profile.addressDetails = { ...profile.addressDetails, ...addressDetails };
      if (addressDetails.city) req.user.city = addressDetails.city;
      if (addressDetails.state) req.user.state = addressDetails.state;
    }
    if (professionalDetails) {
      profile.professionalDetails = { ...profile.professionalDetails, ...professionalDetails };
    }
    if (profileType) {
      profile.profileType = profileType;
    }
    if (venueNetwork && typeof venueNetwork === 'object') {
      profile.venueNetwork = { ...(profile.venueNetwork || {}), ...venueNetwork };
      profile.markModified('venueNetwork');
    }
    if (bankDetails) {
      const processedBank = { ...bankDetails };
      if (processedBank.accountNumber) {
        processedBank.accountNumber = encrypt(processedBank.accountNumber);
      }
      profile.bankDetails = { ...profile.bankDetails, ...processedBank };
    }

    await profile.save({ validateBeforeSave: false });
    await req.user.save();

    res.json({
      success: true,
      message: 'Profile updated successfully',
      profile
    });
  } catch (error) {
    console.error('Update ambassador profile error:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Error updating profile'
    });
  }
};

// @desc    Get All Bookings on Ambassador Listed Venues with 25% Profit Share
// @route   GET /api/ambassador/bookings
// @access  Private (Ambassador)
exports.getAmbassadorBookings = async (req, res) => {
  try {
    const profile = await AmbassadorProfile.findOne({ user: req.user._id }).select('profitShareUnlocked unlockedProgram1Months royaltyProgram').lean();
    const venues = await Venue.find({ ambassador: req.user._id }).select('_id businessName sku location venueType status isVerified profileCompletion ambassadorProgram ambassadorListingApprovedAt ambassadorProfitShareExpiresAt createdAt');
    const venueIds = venues.map(v => v._id);

    const bookings = await Booking.find({ venue: { $in: venueIds } })
      .populate('venue', 'businessName sku location venueType status isVerified profileCompletion ambassadorProgram ambassadorListingApprovedAt ambassadorProfitShareExpiresAt createdAt')
      .populate('customer', 'name email phone')
      .sort('-createdAt');

    const bookingIds = bookings.map(b => b._id);
    const creditedRewards = await AmbassadorReward.find({
      ambassador: req.user._id,
      booking: { $in: bookingIds },
      rewardType: 'booking_revenue_share'
    }).select('booking amount').lean();
    const creditedMap = new Map(creditedRewards.map(r => [String(r.booking), r.amount]));

    // Calculate profit share for each booking (only Program 1 venues within 1 year of listing, for qualified months)
    const bookingsWithShare = bookings.map(b => {
      const obj = b.toObject();
      const platformProfit = b.priceBreakdown?.platformFee || b.platformInvoice?.platformFee || Math.round((b.totalAmount || b.amount || 0) * 0.05);
      const elig = isVenueCommissionEligible(b.venue, profile, b.bookingDate || b.createdAt);
      const actualCredited = creditedMap.get(String(b._id));
      const profitShare = actualCredited !== undefined ? actualCredited : (elig.eligible ? Math.round(platformProfit * 0.25) : 0);
      obj.platformProfit = platformProfit;
      obj.ambassadorShare = profitShare;
      obj.isShareEligible = elig.eligible;
      obj.venueProgram = b.venue?.ambassadorProgram || 'program_1';
      return obj;
    });

    const totalShareEarnings = bookingsWithShare
      .filter(b => b.paymentStatus === 'paid')
      .reduce((sum, b) => sum + (b.ambassadorShare || 0), 0);

    res.json({
      success: true,
      count: bookingsWithShare.length,
      totalShareEarnings,
      bookings: bookingsWithShare
    });
  } catch (error) {
    console.error('Get ambassador bookings error:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Error fetching bookings'
    });
  }
};

// @desc    Add/update Ambassador Remark on one of their listed venues & notify Admin
// @route   PUT /api/ambassador/venues/:id/remark
// @access  Private (Ambassador)
exports.updateAmbassadorVenueRemark = async (req, res) => {
  try {
    const { remark } = req.body;
    const cleanRemark = String(remark || '').trim();
    if (!cleanRemark) {
      return res.status(400).json({ success: false, message: 'Remark cannot be empty' });
    }

    const venue = await Venue.findOne({ _id: req.params.id, ambassador: req.user._id });
    if (!venue) {
      return res.status(404).json({ success: false, message: 'Venue not found under your ambassador account' });
    }

    venue.ambassadorRemark = cleanRemark;
    venue.ambassadorRemarkUpdatedAt = new Date();
    await venue.save({ validateBeforeSave: false });

    try {
      const Notification = require('../models/Notification');
      const pushService = require('../utils/pushNotificationService');
      const remarkDoc = await Notification.create({
        role: 'admin',
        type: 'venue_remark',
        title: `Ambassador Remark: ${venue.businessName}`,
        body: `${req.user.name || 'Ambassador'}: ${cleanRemark}`,
        data: {
          venueId: venue._id,
          sku: venue.sku,
          ambassadorName: req.user.name,
          remark: cleanRemark
        }
      });
      await pushService.recordPushLog({
        title: remarkDoc.title,
        body: remarkDoc.body,
        sender: req.user._id,
        senderName: req.user.name || 'Ambassador',
        senderEmail: req.user.email || '',
        senderRole: 'ambassador',
        source: 'venue_remark',
        targetType: 'admin',
        targetValue: venue.businessName,
        targetRole: 'admin',
        venue: venue._id,
        venueName: venue.businessName,
        recipientCount: 1,
        hasInApp: true,
        legacyNotificationId: remarkDoc._id,
        data: remarkDoc.data
      });
    } catch (notifErr) {
      console.error('Remark notification error:', notifErr.message);
    }

    res.json({
      success: true,
      message: 'Remark saved and Admin notified',
      venue: {
        _id: venue._id,
        ambassadorRemark: venue.ambassadorRemark,
        ambassadorRemarkUpdatedAt: venue.ambassadorRemarkUpdatedAt
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message || 'Error saving remark' });
  }
};

// @desc    Select or Schedule Ambassador Royalty Plan (Monthly Lock + Next Month Switch)
// @route   PUT /api/ambassador/royalty-program
// @access  Private (Ambassador)
exports.selectRoyaltyProgram = async (req, res) => {
  try {
    const action = String(req.body.action || '').trim();
    const mode = String(req.body.mode || '').trim();
    const program = String(req.body.royaltyProgram || req.body.program || '').trim();

    const profile = await AmbassadorProfile.findOne({ user: req.user._id });
    if (!profile) {
      return res.status(404).json({ success: false, message: 'Ambassador profile not found' });
    }

    const now = new Date();
    await syncAmbassadorMonthlyPlan(profile, now);
    const currentMonthKey = toISTMonthKey(now);
    const nextMonthKey = getNextMonthISTKey(now);

    if (action === 'cancel_schedule') {
      profile.scheduledRoyaltyProgram = null;
      profile.scheduledProgramEffectiveMonth = null;
      await profile.save({ validateBeforeSave: false });
      const royaltyStatus = await getAmbassadorRoyaltyStatus(req.user._id);
      return res.json({
        success: true,
        message: 'Scheduled next-month plan switch has been cancelled.',
        royaltyProgram: profile.royaltyProgram,
        royaltyStatus
      });
    }

    if (!['program_1', 'program_2'].includes(program)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid earning plan. Please choose Listing + Royalty (program_1) or Listing + Reel + Royalty (program_2).'
      });
    }

    const isLockedThisMonth = profile.royaltyProgramLockedMonth === currentMonthKey;

    if (isLockedThisMonth) {
      if (program === profile.royaltyProgram && mode !== 'schedule_next_month') {
        return res.status(400).json({
          success: false,
          message: `${PLAN_METADATA[program].name} is already active and locked for ${formatMonthLabel(currentMonthKey)}.`
        });
      }

      if (mode !== 'schedule_next_month') {
        return res.status(400).json({
          success: false,
          lockedThisMonth: true,
          message: `Your current plan (${PLAN_METADATA[profile.royaltyProgram].name}) is locked until the end of ${formatMonthLabel(currentMonthKey)}. You can schedule a switch effective 1st ${formatMonthLabel(nextMonthKey)}.`
        });
      }

      if (program === profile.royaltyProgram) {
        return res.status(400).json({
          success: false,
          message: `You are already on ${PLAN_METADATA[program].name}. Select the other plan to schedule a switch for next month.`
        });
      }

      profile.scheduledRoyaltyProgram = program;
      profile.scheduledProgramEffectiveMonth = nextMonthKey;
      await profile.save({ validateBeforeSave: false });

      const royaltyStatus = await getAmbassadorRoyaltyStatus(req.user._id);
      return res.json({
        success: true,
        scheduled: true,
        message: `Plan switch scheduled! Your account will automatically switch to ${PLAN_METADATA[program].name} on 1st ${formatMonthLabel(nextMonthKey)}.`,
        royaltyProgram: profile.royaltyProgram,
        royaltyStatus
      });
    }

    // Current month is not yet locked — lock the newly selected plan for the entire current calendar month
    profile.royaltyProgram = program;
    profile.royaltyProgramLockedMonth = currentMonthKey;
    profile.scheduledRoyaltyProgram = null;
    profile.scheduledProgramEffectiveMonth = null;
    profile.royaltyProgramUpdatedAt = now;
    await profile.save({ validateBeforeSave: false });

    const royaltyStatus = await getAmbassadorRoyaltyStatus(req.user._id);
    return res.json({
      success: true,
      locked: true,
      message: `${PLAN_METADATA[program].name} activated and locked for ${formatMonthLabel(currentMonthKey)}.`,
      royaltyProgram: profile.royaltyProgram,
      royaltyStatus
    });
  } catch (error) {
    console.error('Select royalty program error:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Error updating royalty plan'
    });
  }
};

// @desc    Upload or submit Venue Reel URL for Admin Verification (Royalty Program 2)
// @route   POST /api/ambassador/venues/:id/reel
// @access  Private (Ambassador)
exports.submitVenueReel = async (req, res) => {
  try {
    const reelUrl = String(req.body.reelUrl || req.body.url || '').trim();
    const publicId = String(req.body.publicId || '').trim();
    if (!reelUrl) {
      return res.status(400).json({ success: false, message: 'Please upload a reel video or provide a valid reel URL.' });
    }

    const venue = await Venue.findOne({ _id: req.params.id, ambassador: req.user._id });
    if (!venue) {
      return res.status(404).json({ success: false, message: 'Venue not found under your ambassador account' });
    }

    if (venue.ambassadorReel?.status === 'approved') {
      return res.status(400).json({ success: false, message: 'Reel for this venue is already verified.' });
    }

    venue.ambassadorReel = {
      url: reelUrl,
      publicId,
      status: 'pending',
      rejectionReason: '',
      submittedAt: new Date()
    };
    await venue.save({ validateBeforeSave: false });

    res.json({
      success: true,
      message: venue.ambassadorProgram === 'program_2'
        ? 'Venue Reel submitted for Admin verification. ₹100 bonus will be credited once verified!'
        : 'Venue Reel attached and submitted for Admin verification.',
      ambassadorReel: venue.ambassadorReel
    });
  } catch (error) {
    console.error('Submit venue reel error:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Error submitting venue reel'
    });
  }
};

function extractVenueCoords(v) {
  const geo = v?.location?.geoLocation?.coordinates;
  if (Array.isArray(geo) && geo.length === 2) {
    const lng = Number(geo[0]);
    const lat = Number(geo[1]);
    if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      return { lat, lng };
    }
  }
  const link = String(v?.location?.googleMapLink || '');
  if (!link) return null;
  const patterns = [
    /@(-?\d+\.\d+),(-?\d+\.\d+)/,
    /[?&](?:q|ll|destination|center)=(-?\d+\.\d+),(-?\d+\.\d+)/,
    /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/
  ];
  for (const re of patterns) {
    const m = link.match(re);
    if (m) {
      const lat = parseFloat(m[1]);
      const lng = parseFloat(m[2]);
      if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
        return { lat, lng };
      }
    }
  }
  return null;
}

function haversineDistanceKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function normalizePlaceName(name = '') {
  return String(name).toLowerCase().replace(/[^a-z0-9]/g, '');
}

function mapOsmTagsToCategory(tags = {}, rawName = '') {
  const tourism = tags.tourism || (tags.osm_key === 'tourism' ? tags.osm_value : '');
  const amenity = tags.amenity || (tags.osm_key === 'amenity' ? tags.osm_value : '');
  const leisure = tags.leisure || (tags.osm_key === 'leisure' ? tags.osm_value : '');
  const office = tags.office || (tags.osm_key === 'office' ? tags.osm_value : '');
  const lname = String(rawName || tags.name || '').toLowerCase();

  if (/\b(marriage|wedding|vatika|mandap|vivah|lawn|shadi)\b/.test(lname)) return 'Wedding Venue';
  if (/\b(banquet|sabha)\b/.test(lname) || (/\bpalace\b/.test(lname) && tourism !== 'hotel' && amenity !== 'restaurant' && amenity !== 'cafe') || amenity === 'banquet_hall' || amenity === 'events_venue') return 'Banquet Hall';
  if (/\b(conference|convention|seminar|summit)\b/.test(lname) || amenity === 'conference_centre' || amenity === 'convention_centre') return 'Conference Hall';
  if (/\b(auditorium|theatre|theater)\b/.test(lname) || amenity === 'theatre' || amenity === 'arts_centre') return 'Auditorium';
  if (/\b(cowork|co-work|workspace|business centre|business center)\b/.test(lname) || office === 'coworking' || amenity === 'coworking_space') return 'Co-Work Space';
  if (/\b(farmhouse|farm house|resort)\b/.test(lname) || tourism === 'resort' || leisure === 'resort') return 'Farm House';
  if (/\b(turf|stadium|sports|arena|club)\b/.test(lname) || leisure === 'sports_centre' || leisure === 'stadium' || leisure === 'pitch' || amenity === 'nightclub') return 'Turf & Club';
  if (amenity === 'community_centre' || amenity === 'social_centre' || /\b(community hall|bhavan|sabha)\b/.test(lname)) return 'Meeting Hall';
  if (amenity === 'restaurant' || amenity === 'cafe' || /\b(restaurant|cafe|bhojnalaya|dhaba)\b/.test(lname)) return 'Restaurant';
  if (tourism === 'guest_house' || tourism === 'hostel' || /\b(guest house|guesthouse|dharamshala)\b/.test(lname)) return 'Guest House';
  if (tourism === 'hotel' || tourism === 'motel' || /\b(hotel|inn)\b/.test(lname)) return 'Hotel';
  if (leisure === 'garden' || leisure === 'park') return 'Wedding Venue';
  return 'Venue';
}

function isAllowedCommercialOsmPoi(p = {}, rawName = '') {
  const key = String(p.osm_key || p.class || '').toLowerCase();
  const val = String(p.osm_value || p.type || '').toLowerCase();
  const lname = String(rawName || '').toLowerCase();
  if (!lname || /\b(road|rd|marg|street|gali|lane|chowk|chauraha|crossing)\b$/.test(lname)) return false;

  if (key === 'tourism') return ['hotel', 'resort', 'guest_house', 'hostel', 'motel'].includes(val);
  if (key === 'amenity') return ['events_venue', 'conference_centre', 'convention_centre', 'community_centre', 'banquet_hall', 'theatre', 'restaurant', 'cafe', 'social_centre', 'arts_centre', 'nightclub', 'coworking_space'].includes(val);
  if (key === 'office') return val === 'coworking' || /\b(cowork|workspace|business)\b/.test(lname);
  if (key === 'leisure') {
    if (['sports_centre', 'stadium', 'resort', 'fitness_centre'].includes(val)) return true;
    if (['garden', 'park', 'pitch'].includes(val)) {
      return /\b(marriage|wedding|garden|lawn|banquet|palace|vatika|farm|turf|club|arena|resort|mandap|bhavan|hall)\b/.test(lname);
    }
    return false;
  }
  if (key === 'building') {
    return /\b(hotel|resort|banquet|marriage|garden|lawn|hall|auditorium|convention|conference|guest house|guesthouse|club|palace|farm|cowork)\b/.test(lname);
  }
  return false;
}

const EXCLUDED_GOOGLE_PLACE_TYPES = new Set([
  'pet_store', 'hardware_store', 'clothing_store', 'electronics_store',
  'grocery_store', 'supermarket', 'convenience_store', 'pharmacy', 'drugstore',
  'hospital', 'doctor', 'dentist', 'bank', 'atm', 'gas_station', 'car_repair',
  'car_dealer', 'beauty_salon', 'hair_care', 'real_estate_agency', 'travel_agency',
  'insurance_agency', 'lawyer', 'accounting', 'furniture_store', 'shoe_store',
  'jewelry_store', 'book_store', 'bicycle_store', 'home_goods_store'
]);

const CORE_VENUE_GOOGLE_TYPES = new Set([
  'wedding_venue', 'banquet_hall', 'event_venue', 'convention_center',
  'auditorium', 'performing_arts_theater', 'community_center', 'coworking_space',
  'resort_hotel', 'guest_house', 'hotel', 'motel', 'lodging',
  'restaurant', 'cafe', 'sports_complex', 'stadium', 'night_club'
]);

function mapGoogleTypesToCategory(types = [], rawName = '') {
  const typeSet = new Set(Array.isArray(types) ? types : []);
  const lname = String(rawName || '').toLowerCase();

  if (/\b(marriage|wedding|vatika|mandap|vivah|lawn|shadi)\b/.test(lname) || typeSet.has('wedding_venue')) return 'Wedding Venue';
  if (/\b(banquet|sabha)\b/.test(lname) || typeSet.has('banquet_hall')) return 'Banquet Hall';
  if (/\b(conference|convention|seminar|summit)\b/.test(lname) || typeSet.has('convention_center')) return 'Conference Hall';
  if (/\b(auditorium|theatre|theater)\b/.test(lname) || typeSet.has('auditorium') || typeSet.has('performing_arts_theater')) return 'Auditorium';
  if (/\b(cowork|co-work|workspace|business centre|business center)\b/.test(lname) || typeSet.has('coworking_space')) return 'Co-Work Space';
  if (/\b(training center|training centre|academy|institute)\b/.test(lname)) return 'Training Center';
  if (/\b(farmhouse|farm house|farm|resort)\b/.test(lname) || (typeSet.has('resort_hotel') && !/\bhotel\b/.test(lname))) return 'Farm House';
  if (/\b(turf|stadium|sports|arena|club)\b/.test(lname) || typeSet.has('sports_complex') || typeSet.has('stadium') || (typeSet.has('night_club') && !typeSet.has('restaurant'))) return 'Turf & Club';
  if (/\b(community hall|community centre|community center|bhavan|meeting hall)\b/.test(lname) || typeSet.has('community_center')) return 'Meeting Hall';
  if (/\b(guest house|guesthouse|dharamshala)\b/.test(lname) || typeSet.has('guest_house') || typeSet.has('hostel')) return 'Guest House';
  if (typeSet.has('hotel') || typeSet.has('motel') || typeSet.has('lodging') || typeSet.has('resort_hotel')) return 'Hotel';
  if (typeSet.has('restaurant') || typeSet.has('cafe') || typeSet.has('indian_restaurant') || typeSet.has('vegetarian_restaurant') || typeSet.has('fine_dining_restaurant')) return 'Restaurant';
  if (typeSet.has('event_venue')) return 'Banquet Hall';
  return 'Venue';
}

async function fetchGooglePlacesVenuesIfEnabled(lat, lng, radiusMeters) {
  const apiKey = (process.env.GOOGLE_PLACES_API_KEY || process.env.GOOGLE_MAPS_API_KEY || '').trim();
  if (!apiKey) return [];
  const maxRadiusKm = Math.min(25, Math.max(1, (radiusMeters || 5000) / 1000));
  const radius = maxRadiusKm * 1000;
  const fieldMask = 'places.id,places.displayName,places.types,places.location,places.formattedAddress';

  const nearbyBatches = [
    ['wedding_venue', 'banquet_hall', 'event_venue', 'convention_center'],
    ['auditorium', 'performing_arts_theater', 'community_center'],
    ['resort_hotel', 'guest_house', 'hotel'],
    ['restaurant', 'cafe'],
    ['sports_complex', 'stadium', 'night_club']
  ];
  const textQueries = ['marriage garden', 'coworking space', 'conference hall', 'farm house resort'];

  const collected = [];
  const seen = new Set();
  const pushPlace = (r, fallbackTag) => {
    const pLat = Number(r.location?.latitude ?? r.geometry?.location?.lat);
    const pLng = Number(r.location?.longitude ?? r.geometry?.location?.lng);
    const name = String(r.displayName?.text || r.name || '').trim();
    if (!name || !Number.isFinite(pLat) || !Number.isFinite(pLng)) return;
    const types = Array.isArray(r.types) ? r.types : [];
    const hasCoreVenueType = types.some((t) => CORE_VENUE_GOOGLE_TYPES.has(t));
    if (types.some((t) => EXCLUDED_GOOGLE_PLACE_TYPES.has(t)) && !hasCoreVenueType) return;
    const dist = haversineDistanceKm(lat, lng, pLat, pLng);
    if (dist > maxRadiusKm) return;
    const dk = `${normalizePlaceName(name)}:${pLat.toFixed(3)}:${pLng.toFixed(3)}`;
    if (seen.has(dk)) return;
    seen.add(dk);
    collected.push({
      id: `gplace-${r.id || r.place_id || collected.length}`,
      name,
      suggestedVenueType: mapGoogleTypesToCategory(types, name),
      rawTag: types[0] || fallbackTag,
      address: r.formattedAddress || r.vicinity || '',
      city: '',
      state: '',
      pincode: '',
      coordinates: { lat: pLat, lng: pLng },
      distanceKm: Number(dist.toFixed(2))
    });
  };

  try {
    const nearbyPromises = nearbyBatches.map((includedTypes) =>
      fetch('https://places.googleapis.com/v1/places:searchNearby', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask': fieldMask
        },
        body: JSON.stringify({
          includedTypes,
          maxResultCount: 15,
          locationRestriction: {
            circle: { center: { latitude: lat, longitude: lng }, radius }
          }
        }),
        signal: AbortSignal.timeout(4500)
      })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null)
    );

    const textPromises = textQueries.map((textQuery) =>
      fetch('https://places.googleapis.com/v1/places:searchText', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask': fieldMask
        },
        body: JSON.stringify({
          textQuery,
          pageSize: 10,
          locationBias: {
            circle: { center: { latitude: lat, longitude: lng }, radius }
          }
        }),
        signal: AbortSignal.timeout(4500)
      })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null)
    );

    const [nearbyResps, textResps] = await Promise.all([
      Promise.all(nearbyPromises),
      Promise.all(textPromises)
    ]);

    nearbyResps.forEach((json, idx) => {
      if (!json || !Array.isArray(json.places)) return;
      json.places.forEach((p) => pushPlace(p, nearbyBatches[idx][0]));
    });
    textResps.forEach((json, idx) => {
      if (!json || !Array.isArray(json.places)) return;
      json.places.forEach((p) => pushPlace(p, textQueries[idx]));
    });
  } catch {
    return [];
  }
  return collected;
}

async function fetchNominatimBoundedVenues(lat, lng, maxRadiusKm, headers) {
  const degLat = maxRadiusKm / 111.0;
  const degLng = maxRadiusKm / Math.max(30, 111.32 * Math.cos((lat * Math.PI) / 180));
  const viewbox = `${(lng - degLng).toFixed(4)},${(lat + degLat).toFixed(4)},${(lng + degLng).toFixed(4)},${(lat - degLat).toFixed(4)}`;
  const terms = [
    'marriage garden',
    'banquet hall',
    'club',
    'restaurant',
    'cafe',
    'community hall',
    'stadium',
    'guest house',
    'hotel',
    'coworking',
    'auditorium',
    'resort'
  ];

  const collected = [];
  // Fetch in gentle batches of 3 to avoid external rate limits while staying fast (~1.5s)
  for (let i = 0; i < terms.length; i += 3) {
    const batch = terms.slice(i, i + 3);
    const resps = await Promise.all(
      batch.map((term) =>
        fetch(
          `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=12&bounded=1&viewbox=${viewbox}&q=${encodeURIComponent(term)}`,
          { headers, signal: AbortSignal.timeout(4500) }
        )
          .then((r) => (r.ok ? r.json() : []))
          .catch(() => [])
      )
    );
    for (const rows of resps) {
      if (!Array.isArray(rows)) continue;
      for (const r of rows) {
        const pLat = Number(r.lat);
        const pLng = Number(r.lon);
        const rawName = String(r.name || r.display_name?.split(',')[0] || '').trim();
        const poiMeta = { osm_key: r.class, osm_value: r.type, name: rawName };
        if (!rawName || !Number.isFinite(pLat) || !Number.isFinite(pLng)) continue;
        if (!isAllowedCommercialOsmPoi(poiMeta, rawName)) continue;

        const dist = haversineDistanceKm(lat, lng, pLat, pLng);
        if (dist > maxRadiusKm) continue;

        const addr = r.address || {};
        const addrParts = [addr.road, addr.suburb || addr.neighbourhood, addr.city || addr.town].filter(Boolean);
        collected.push({
          id: `osm-${r.osm_type || 'N'}-${r.osm_id || collected.length}`,
          name: rawName,
          suggestedVenueType: mapOsmTagsToCategory(poiMeta, rawName),
          rawTag: r.type || r.class || 'venue',
          address: addrParts.join(', '),
          city: addr.city || addr.town || addr.county || '',
          state: addr.state || '',
          pincode: addr.postcode || '',
          coordinates: { lat: pLat, lng: pLng },
          distanceKm: Number(dist.toFixed(2))
        });
      }
    }
    if (i + 3 < terms.length) {
      await new Promise((resolve) => setTimeout(resolve, 80));
    }
  }
  return collected;
}

async function fetchNearbyOsmVenues(lat, lng, radiusMeters) {
  const maxRadiusKm = Math.min(25, Math.max(1, (radiusMeters || 5000) / 1000));
  const cacheKey = `amb:poi_v4:${lat.toFixed(3)}:${lng.toFixed(3)}:${Math.round(maxRadiusKm)}`;
  const cached = memoryCache.get(cacheKey);
  if (cached) return { places: cached, status: 'cached' };

  const headers = { 'User-Agent': 'RentalMeetPortal/1.0 (+https://rentalmeet.com)' };

  try {
    const googlePlaces = await fetchGooglePlacesVenuesIfEnabled(lat, lng, maxRadiusKm * 1000);
    const nomPlaces = googlePlaces.length >= 15
      ? []
      : await fetchNominatimBoundedVenues(lat, lng, maxRadiusKm, headers);

    const seen = new Set();
    const rawPlaces = [];
    for (const pl of [...googlePlaces, ...nomPlaces]) {
      const dk = `${normalizePlaceName(pl.name)}:${pl.coordinates.lat.toFixed(3)}:${pl.coordinates.lng.toFixed(3)}`;
      if (!seen.has(dk)) {
        seen.add(dk);
        rawPlaces.push(pl);
      }
    }

    rawPlaces.sort((a, b) => a.distanceKm - b.distanceKm);

    // Balance category diversity so Hotels never crowd out Marriage Gardens, Banquet Halls, Clubs, Restaurants, etc.
    const perCatCount = new Map();
    const primaryBalanced = [];
    const overflow = [];
    for (const pl of rawPlaces) {
      const count = perCatCount.get(pl.suggestedVenueType) || 0;
      if (count < 12) {
        perCatCount.set(pl.suggestedVenueType, count + 1);
        primaryBalanced.push(pl);
      } else {
        overflow.push(pl);
      }
    }
    const places = [...primaryBalanced, ...overflow].slice(0, 120).sort((a, b) => a.distanceKm - b.distanceKm);

    if (places.length > 0) memoryCache.set(cacheKey, places, 300);
    return { places, status: places.length > 0 ? 'ok' : 'empty' };
  } catch {
    return { places: [], status: 'unavailable' };
  }
}

// @desc    Get Ambassador Nearby Map (RentalMeet listed pins + nearby unlisted map prospects around Ambassador's live location)
// @route   GET /api/ambassador/nearby-map
// @access  Private (Ambassador / Admin)
exports.getAmbassadorNearbyMap = async (req, res) => {
  try {
    const userLat = req.query.lat !== undefined && req.query.lat !== '' ? parseFloat(req.query.lat) : null;
    const userLng = req.query.lng !== undefined && req.query.lng !== '' ? parseFloat(req.query.lng) : null;
    const hasGeo = Number.isFinite(userLat) && Number.isFinite(userLng);
    const radiusKm = req.query.radiusKm !== undefined && req.query.radiusKm !== '' ? Math.max(0, parseFloat(req.query.radiusKm) || 0) : 5;
    const includeOsm = req.query.includeOsm !== 'false';

    const dbVenues = await Venue.find({
      status: { $in: ['approved', 'pending', 'resubmitted'] },
      isActive: { $ne: false }
    })
      .select('businessName sku venueType capacity location pricing startingPrice images status isVerified profileCompletion ambassador cityPartnerExecutive')
      .lean();

    const rentalMeetPins = [];
    for (const v of dbVenues) {
      const coords = extractVenueCoords(v);
      if (!coords) continue;
      const distanceKm = hasGeo
        ? Number(haversineDistanceKm(userLat, userLng, coords.lat, coords.lng).toFixed(2))
        : null;
      if (hasGeo && radiusKm > 0 && distanceKm > radiusKm) continue;

      const rawFirstImg = Array.isArray(v.images) ? v.images[0] : null;
      const imgUrl = typeof rawFirstImg === 'string' ? rawFirstImg : (rawFirstImg?.url || '');
      const comp = (!v.profileCompletion || v.isVerified === undefined) && Venue.calculateProfileCompletion
        ? Venue.calculateProfileCompletion(v)
        : null;

      rentalMeetPins.push({
        _id: v._id,
        sku: v.sku,
        businessName: v.businessName,
        venueType: Array.isArray(v.venueType) ? v.venueType : [v.venueType].filter(Boolean),
        capacity: v.capacity,
        status: v.status,
        isVerified: comp ? Boolean(comp.isVerified) : Boolean(v.isVerified),
        profileCompletion: comp ? Number(comp.profileCompletion || 0) : Number(v.profileCompletion || 0),
        isListedByMe: Boolean(
          (v.ambassador && String(v.ambassador) === String(req.user._id)) ||
          (v.cityPartnerExecutive && String(v.cityPartnerExecutive) === String(req.user._id))
        ),
        startingPrice: Number(v.startingPrice || 0),
        location: {
          address: v.location?.address || '',
          area: v.location?.area || '',
          city: v.location?.city || '',
          state: v.location?.state || ''
        },
        img: imgUrl && !imgUrl.startsWith('data:') ? imgUrl : '',
        coordinates: coords,
        distanceKm
      });
    }

    if (hasGeo) {
      rentalMeetPins.sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999));
    }

    let osmResult = { places: [], status: 'skipped' };
    if (hasGeo && includeOsm) {
      osmResult = await fetchNearbyOsmVenues(userLat, userLng, (radiusKm > 0 ? radiusKm : 15) * 1000);
    }

    // Remove OSM places already listed on RentalMeet (within 80m or matching normalized name)
    const unlistedNearby = (osmResult.places || []).filter((p) => {
      const normOsm = normalizePlaceName(p.name);
      return !rentalMeetPins.some((rm) => {
        const dist = haversineDistanceKm(p.coordinates.lat, p.coordinates.lng, rm.coordinates.lat, rm.coordinates.lng);
        const normRm = normalizePlaceName(rm.businessName);
        if (dist <= 0.08) return true;
        if (dist <= 0.3 && normOsm && normRm && (normRm.includes(normOsm) || normOsm.includes(normRm))) return true;
        return false;
      });
    });

    const myListedCount = rentalMeetPins.filter((v) => v.isListedByMe).length;

    res.json({
      success: true,
      center: hasGeo ? { lat: userLat, lng: userLng } : null,
      radiusKm,
      summary: {
        rentalMeetCount: rentalMeetPins.length,
        myListedCount,
        unlistedNearbyCount: unlistedNearby.length,
        totalNearbyCount: rentalMeetPins.length + unlistedNearby.length,
        osmStatus: osmResult.status
      },
      rentalMeetVenues: rentalMeetPins.slice(0, 200),
      unlistedNearbyVenues: unlistedNearby.slice(0, 120)
    });
  } catch (error) {
    console.error('Ambassador nearby map error:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to load nearby map data'
    });
  }
};


