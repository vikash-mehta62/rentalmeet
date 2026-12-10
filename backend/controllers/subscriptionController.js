const crypto = require('crypto');
const Razorpay = require('razorpay');
const Subscription = require('../models/Subscription');
const SubscriptionPlan = require('../models/SubscriptionPlan');
const PaymentAttempt = require('../models/PaymentAttempt');
const Venue = require('../models/Venue');
const Booking = require('../models/Booking');
const OfflineBooking = require('../models/OfflineBooking');
const MediaPost = require('../models/MediaPost');
const { SUBSCRIPTION_PLANS } = require('../config/subscriptionPlans');
const {
  sendSubscriptionActivationEmail,
  sendSubscriptionAutopayCancelledEmail
} = require('../utils/emailService');

// Helper to get active subscription or default to starter
const getActiveOwnerSubscription = async (ownerId) => {
  const now = new Date();
  let sub = await Subscription.findOne({
    owner: ownerId,
    status: 'active'
  }).sort({ createdAt: -1 });

  if (sub && sub.expiryDate && now > new Date(sub.expiryDate)) {
    sub.status = 'expired';
    await sub.save();
    sub = null;
  }

  // Ensure default plans are present in DB
  try {
    await SubscriptionPlan.seedDefaultsIfEmpty();
  } catch {}

  const planKey = sub ? sub.plan : 'starter';
  const basePlan = SUBSCRIPTION_PLANS[planKey] || SUBSCRIPTION_PLANS.starter;
  let dbPlan = await SubscriptionPlan.findOne({ planId: planKey });
  const rawPlan = dbPlan ? (typeof dbPlan.toObject === 'function' ? dbPlan.toObject() : { ...dbPlan }) : {};

  const mergedLimits = {
    ...(basePlan.limits || {}),
    ...(rawPlan.limits || {})
  };
  if (mergedLimits.pushNotifications === undefined) {
    mergedLimits.pushNotifications = planKey !== 'starter';
  }
  if (planKey === 'custom' && sub?.customVenuesCount > 0) {
    mergedLimits.maxVenues = Number(sub.customVenuesCount);
  }

  const planDetails = {
    ...basePlan,
    ...rawPlan,
    limits: mergedLimits
  };

  if (!sub) {
    return {
      plan: 'starter',
      status: 'active',
      isFree: true,
      expiryDate: null,
      daysRemaining: null,
      details: planDetails
    };
  }

  const daysRemaining = sub.expiryDate
    ? Math.max(0, Math.ceil((new Date(sub.expiryDate) - now) / (1000 * 60 * 60 * 24)))
    : null;

  return {
    _id: sub._id,
    subscriptionId: sub.subscriptionId,
    plan: sub.plan,
    customVenuesCount: sub.customVenuesCount || null,
    status: sub.status,
    startDate: sub.startDate,
    expiryDate: sub.expiryDate,
    daysRemaining,
    isFree: sub.plan === 'starter',
    autoRenew: Boolean(sub.autoRenew),
    razorpaySubscriptionId: sub.razorpaySubscriptionId || null,
    autopayStatus: sub.autopayStatus || 'none',
    details: planDetails
  };
};

// @desc    Get all available subscription plans
// @route   GET /api/subscription/plans
// @access  Public
exports.getPlans = async (req, res) => {
  try {
    await SubscriptionPlan.seedDefaultsIfEmpty();
    const plans = await SubscriptionPlan.find({ isActive: true }).sort('displayOrder');
    if (plans && plans.length > 0) {
      return res.json({
        success: true,
        plans
      });
    }

    res.json({
      success: true,
      plans: Object.values(SUBSCRIPTION_PLANS)
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get current logged-in owner subscription status and usage
// @route   GET /api/subscription/my-status
// @access  Private (Owner)
exports.getOwnerSubscriptionStatus = async (req, res) => {
  try {
    const ownerId = req.user._id;
    const activeSub = await getActiveOwnerSubscription(ownerId);
    const planLimits = activeSub.details.limits || {};

    // Calculate usage
    const venues = await Venue.find({ owner: ownerId }).select('_id images businessName location sku');
    const venueIds = venues.map(v => v._id);
    const venuesCount = venues.length;

    // Start of current calendar month for booking limit
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    // Only successfully accepted/confirmed bookings count against Starter monthly limit
    const [confirmedOnlineCount, offlineCount, mediaPosts] = await Promise.all([
      Booking.countDocuments({
        venue: { $in: venueIds },
        status: { $in: ['confirmed', 'completed'] },
        createdAt: { $gte: startOfMonth }
      }),
      OfflineBooking.countDocuments({
        venue: { $in: venueIds },
        status: { $in: ['confirmed', 'completed'] },
        createdAt: { $gte: startOfMonth }
      }),
      MediaPost.find({ owner: ownerId, status: { $ne: 'archived' } }).select('mediaType venue')
    ]);

    // Count photos and videos across venues & media posts
    let totalPhotos = 0;
    let totalVideos = 0;
    venues.forEach(v => {
      totalPhotos += (v.images || []).length;
    });
    mediaPosts.forEach(p => {
      if (p.mediaType === 'video') totalVideos += 1;
      else totalPhotos += 1;
    });

    const maxVenues = planLimits.maxVenues ?? 1;
    const monthlyOnlineBookings = planLimits.monthlyOnlineBookings ?? 3;
    const monthlyOfflineBookings = planLimits.monthlyOfflineBookings ?? 3;

    const usage = {
      venuesCount,
      maxVenues,
      venuesRemaining: maxVenues >= 99999 ? 'Unlimited' : Math.max(0, maxVenues - venuesCount),
      
      monthlyOnlineBookingsUsed: confirmedOnlineCount,
      monthlyOnlineBookingsLimit: monthlyOnlineBookings,
      
      monthlyOfflineBookingsUsed: offlineCount,
      monthlyOfflineBookingsLimit: monthlyOfflineBookings,

      photosUsed: totalPhotos,
      photosPerVenueLimit: planLimits.photosPerVenue ?? 5,

      videosUsed: totalVideos,
      videosPerVenueLimit: planLimits.videosPerVenue ?? 3
    };

    const limitReached = maxVenues < 99999 && venuesCount >= maxVenues;

    res.json({
      success: true,
      planId: activeSub.plan,
      planName: activeSub.details?.name || 'Free Forever',
      status: activeSub.status,
      daysRemaining: activeSub.daysRemaining,
      venuesCount,
      monthlyBookingsCount: confirmedOnlineCount,
      limitReached,
      subscription: activeSub,
      usage,
      limits: planLimits,
      venues: venues.map(v => ({
        _id: v._id,
        businessName: v.businessName,
        city: v.location?.city || '',
        state: v.location?.state || '',
        sku: v.sku || ''
      }))
    });
  } catch (error) {
    console.error('Subscription status error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Create Razorpay Order for Subscription Upgrade
// @route   POST /api/subscription/create-order
// @access  Private (Owner)
exports.createSubscriptionOrder = async (req, res) => {
  try {
    const { plan, billingCycle = 'monthly', venueCount = 8 } = req.body;

    let planConfig = await SubscriptionPlan.findOne({ planId: plan, isActive: true });
    if (!planConfig) {
      planConfig = SUBSCRIPTION_PLANS[plan];
    }
    if (!planConfig) {
      return res.status(400).json({ success: false, message: 'Invalid subscription plan' });
    }

    let basePrice = planConfig.price || 0;

    if (plan === 'pro') {
      basePrice = billingCycle === 'annual' ? (planConfig.annualPrice || 2999) : (planConfig.price || 299);
    } else if (plan === 'business') {
      basePrice = billingCycle === 'annual' ? (planConfig.annualPrice || 6999) : (planConfig.price || 699);
    } else if (plan === 'custom') {
      const minV = planConfig.minVenues || 8;
      const vCount = Math.max(minV, parseInt(venueCount) || minV);
      const monthlyPerVenue = planConfig.perVenueMonthlyPrice || 90;
      basePrice = billingCycle === 'annual' ? (monthlyPerVenue * 12 * vCount) : (monthlyPerVenue * vCount);
    } else {
      basePrice = billingCycle === 'annual' ? (planConfig.annualPrice || planConfig.price || 0) : (planConfig.price || 0);
    }

    const gstRate = 0.18; // 18% GST exclusive
    const taxAmount = Math.round(basePrice * gstRate);
    const totalAmount = basePrice + taxAmount;

    const razorpay = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID,
      key_secret: process.env.RAZORPAY_KEY_SECRET
    });

    const receipt = `SUB_${Date.now().toString().slice(-8)}_${Math.floor(Math.random() * 1000)}`;

    const options = {
      amount: Math.round(totalAmount * 100), // in paise
      currency: 'INR',
      receipt,
      notes: {
        subscriptionType: 'venue_owner',
        plan,
        billingCycle,
        venueCount: plan === 'custom' ? venueCount : undefined,
        ownerId: req.user._id.toString(),
        ownerEmail: req.user.email,
        basePrice,
        taxAmount,
        totalAmount
      }
    };

    const order = await razorpay.orders.create(options);

    let attemptId = null;
    try {
      const attempt = await PaymentAttempt.create({
        user: req.user._id,
        userSnapshot: {
          userId: req.user.userId || '',
          name: req.user.name || '',
          email: req.user.email || '',
          phone: req.user.phone || '',
          role: req.user.role || 'owner'
        },
        type: 'subscription',
        status: 'initiated',
        targetTitle: `${planConfig.name} (${billingCycle})`,
        targetId: plan,
        amount: Number(totalAmount) || 0,
        currency: 'INR',
        razorpayOrderId: order.id,
        bookingPayload: {
          ownerId: req.user._id.toString(),
          plan,
          planName: planConfig.name,
          billingCycle,
          customVenuesCount: plan === 'custom' ? parseInt(venueCount, 10) || (planConfig.minVenues || 8) : null,
          basePrice,
          taxAmount,
          totalAmount
        }
      });
      attemptId = attempt._id;
    } catch (trackErr) {
      console.warn('[SUBSCRIPTION] Failed to log PaymentAttempt:', trackErr.message);
    }

    res.json({
      success: true,
      attemptId,
      order,
      planDetails: {
        plan,
        billingCycle,
        basePrice,
        taxAmount,
        totalAmount,
        planName: planConfig.name,
        badge: planConfig.badge
      },
      key: process.env.RAZORPAY_KEY_ID
    });
  } catch (error) {
    console.error('Create subscription order error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Verify Razorpay Payment and Activate Subscription
// @route   POST /api/subscription/verify
// @access  Private (Owner)
exports.verifySubscriptionPayment = async (req, res) => {
  try {
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      plan,
      billingCycle = 'monthly',
      venueCount
    } = req.body;

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature || !plan) {
      return res.status(400).json({ success: false, message: 'Missing payment details' });
    }

    // Verify signature
    const sign = `${razorpay_order_id}|${razorpay_payment_id}`;
    const expectedSign = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(sign)
      .digest('hex');

    if (razorpay_signature !== expectedSign) {
      return res.status(400).json({ success: false, message: 'Invalid payment signature' });
    }

    let planConfig = await SubscriptionPlan.findOne({ planId: plan });
    if (!planConfig) {
      planConfig = SUBSCRIPTION_PLANS[plan];
    }
    if (!planConfig) {
      return res.status(400).json({ success: false, message: 'Invalid plan selected' });
    }

    const durationDays = billingCycle === 'annual' ? 365 : (planConfig.durationDays || 30);
    const now = new Date();
    const expiryDate = new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000);

    // Expire any existing active subscriptions for this owner
    await Subscription.updateMany(
      { owner: req.user._id, status: 'active' },
      { $set: { status: 'expired' } }
    );

    let basePrice = billingCycle === 'annual' ? (planConfig.annualPrice || planConfig.price || 0) : (planConfig.price || 0);
    let customVenuesCount = null;
    if (plan === 'custom') {
      const minV = planConfig.minVenues || 8;
      customVenuesCount = Math.max(minV, parseInt(venueCount) || minV);
      const monthlyPerVenue = planConfig.perVenueMonthlyPrice || 90;
      basePrice = billingCycle === 'annual' ? (monthlyPerVenue * 12 * customVenuesCount) : (monthlyPerVenue * customVenuesCount);
    }
    const taxAmount = Math.round(basePrice * 0.18);
    const totalAmount = basePrice + taxAmount;
    const subscriptionId = `SUB-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;

    const newSub = await Subscription.create({
      owner: req.user._id,
      subscriptionId,
      plan,
      customVenuesCount,
      billingCycle,
      amount: basePrice,
      taxAmount,
      totalAmount,
      status: 'active',
      startDate: now,
      expiryDate,
      paymentDetails: {
        razorpay_order_id,
        razorpay_payment_id,
        razorpay_signature,
        paidAt: now
      },
      paymentStatus: 'paid',
      source: 'razorpay'
    });

    await PaymentAttempt.updateMany(
      { razorpayOrderId: razorpay_order_id },
      { $set: { status: 'paid', razorpayPaymentId: razorpay_payment_id, createdRecordId: String(newSub._id) } }
    ).catch(() => {});

    try { require('../utils/cache').delByPrefix('venues:'); } catch (_) {}

    // Fire non-blocking subscription activation email + certificate link
    Venue.find({ owner: req.user._id }).select('businessName').lean()
      .then((ownerVenues) => sendSubscriptionActivationEmail({
        ownerEmail: req.user.email,
        ownerName: req.user.name,
        subscription: newSub,
        planName: planConfig.name,
        venueNames: (ownerVenues || []).map(v => v.businessName).filter(Boolean)
      }))
      .catch(() => {});

    res.json({
      success: true,
      message: `Congratulations! Your ${planConfig.name} is now active.`,
      subscription: newSub
    });
  } catch (error) {
    console.error('Verify subscription payment error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get full subscription & payment history for logged-in owner
// @route   GET /api/subscription/my-history
// @access  Private (Owner)
exports.getOwnerSubscriptionHistory = async (req, res) => {
  try {
    const history = await Subscription.find({ owner: req.user._id })
      .populate('assignedByAdmin', 'name email')
      .sort({ createdAt: -1 })
      .lean();

    const dbPlans = await SubscriptionPlan.find({});
    const planNameMap = {};
    Object.values(SUBSCRIPTION_PLANS).forEach((p) => {
      planNameMap[p.id] = p.name;
    });
    (dbPlans || []).forEach((p) => {
      planNameMap[p.planId || p.id] = p.name;
    });

    const enriched = history.map((item) => ({
      ...item,
      planName: planNameMap[item.plan] || item.plan
    }));

    res.json({
      success: true,
      history: enriched
    });
  } catch (error) {
    console.error('Subscription history error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Create Razorpay Recurring Subscription (AutoPay e-Mandate / UPI Autopay)
// @route   POST /api/subscription/create-autopay
// @access  Private (Owner)
exports.createAutopaySubscription = async (req, res) => {
  try {
    const { plan, billingCycle = 'monthly', venueCount = 8 } = req.body;
    if (!plan || plan === 'starter') {
      return res.status(400).json({ success: false, message: 'AutoPay is only available for paid plans' });
    }

    let planConfig = await SubscriptionPlan.findOne({ planId: plan });
    if (!planConfig) planConfig = SUBSCRIPTION_PLANS[plan];
    if (!planConfig) {
      return res.status(400).json({ success: false, message: 'Invalid subscription plan' });
    }

    let basePrice = 0;
    let customVenues = null;
    if (plan === 'pro') {
      basePrice = billingCycle === 'annual' ? (planConfig.annualPrice || 2999) : (planConfig.price || 299);
    } else if (plan === 'business') {
      basePrice = billingCycle === 'annual' ? (planConfig.annualPrice || 6999) : (planConfig.price || 699);
    } else if (plan === 'custom') {
      const minV = planConfig.minVenues || 8;
      customVenues = Math.max(minV, parseInt(venueCount, 10) || minV);
      const monthlyPerVenue = planConfig.perVenueMonthlyPrice || 90;
      basePrice = billingCycle === 'annual' ? (monthlyPerVenue * 12 * customVenues) : (monthlyPerVenue * customVenues);
    } else {
      basePrice = billingCycle === 'annual' ? (planConfig.annualPrice || planConfig.price || 0) : (planConfig.price || 0);
    }

    const taxAmount = Math.round(basePrice * 0.18);
    const totalAmount = basePrice + taxAmount;

    const razorpay = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID,
      key_secret: process.env.RAZORPAY_KEY_SECRET
    });

    const rzpPlan = await razorpay.plans.create({
      period: billingCycle === 'annual' ? 'yearly' : 'monthly',
      interval: 1,
      item: {
        name: `RentalMeet ${planConfig.name} (${billingCycle})`,
        amount: Math.round(totalAmount * 100),
        currency: 'INR',
        description: customVenues ? `${customVenues} Venues AutoPay` : `${planConfig.name} AutoPay`
      }
    });

    const rzpSub = await razorpay.subscriptions.create({
      plan_id: rzpPlan.id,
      total_count: billingCycle === 'annual' ? 10 : 120,
      quantity: 1,
      customer_notify: 1,
      notes: {
        subscriptionType: 'venue_owner',
        plan,
        billingCycle,
        venueCount: customVenues || undefined,
        ownerId: req.user._id.toString(),
        ownerEmail: req.user.email,
        basePrice,
        taxAmount,
        totalAmount
      }
    });

    let attemptId = null;
    try {
      const attempt = await PaymentAttempt.create({
        user: req.user._id,
        userSnapshot: {
          userId: req.user.userId || '',
          name: req.user.name || '',
          email: req.user.email || '',
          phone: req.user.phone || '',
          role: req.user.role || 'owner'
        },
        type: 'subscription',
        status: 'initiated',
        targetTitle: `${planConfig.name} (${billingCycle} AutoPay)`,
        targetId: plan,
        amount: Number(totalAmount) || 0,
        currency: 'INR',
        razorpaySubscriptionId: rzpSub.id,
        bookingPayload: {
          ownerId: req.user._id.toString(),
          plan,
          planName: planConfig.name,
          billingCycle,
          customVenuesCount: plan === 'custom' ? parseInt(venueCount, 10) || (planConfig.minVenues || 8) : null,
          basePrice,
          taxAmount,
          totalAmount,
          razorpayPlanId: rzpPlan.id
        }
      });
      attemptId = attempt._id;
    } catch (trackErr) {
      console.warn('[SUBSCRIPTION] Failed to log AutoPay PaymentAttempt:', trackErr.message);
    }

    res.json({
      success: true,
      attemptId,
      subscriptionId: rzpSub.id,
      razorpayPlanId: rzpPlan.id,
      key: process.env.RAZORPAY_KEY_ID,
      planDetails: {
        plan,
        billingCycle,
        basePrice,
        taxAmount,
        totalAmount,
        planName: planConfig.name
      }
    });
  } catch (error) {
    console.error('Create autopay error:', error);
    res.status(500).json({ success: false, message: error.error?.description || error.message });
  }
};

// @desc    Verify Razorpay AutoPay Mandate & Activate Subscription
// @route   POST /api/subscription/verify-autopay
// @access  Private (Owner)
exports.verifyAutopaySubscription = async (req, res) => {
  try {
    const {
      razorpay_payment_id,
      razorpay_subscription_id,
      razorpay_signature,
      razorpayPlanId = null,
      plan,
      billingCycle = 'monthly',
      venueCount
    } = req.body;

    if (!razorpay_payment_id || !razorpay_subscription_id || !razorpay_signature || !plan) {
      return res.status(400).json({ success: false, message: 'Missing AutoPay verification details' });
    }

    const expectedSign = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(`${razorpay_payment_id}|${razorpay_subscription_id}`)
      .digest('hex');

    if (razorpay_signature !== expectedSign) {
      return res.status(400).json({ success: false, message: 'Invalid AutoPay payment signature' });
    }

    let planConfig = await SubscriptionPlan.findOne({ planId: plan });
    if (!planConfig) planConfig = SUBSCRIPTION_PLANS[plan];
    if (!planConfig) {
      return res.status(400).json({ success: false, message: 'Invalid plan selected' });
    }

    const durationDays = billingCycle === 'annual' ? 365 : (planConfig.durationDays || 30);
    const now = new Date();
    const expiryDate = new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000);

    await Subscription.updateMany(
      { owner: req.user._id, status: 'active' },
      { $set: { status: 'expired' } }
    );

    let basePrice = billingCycle === 'annual' ? (planConfig.annualPrice || planConfig.price || 0) : (planConfig.price || 0);
    let customVenuesCount = null;
    if (plan === 'custom') {
      const minV = planConfig.minVenues || 8;
      customVenuesCount = Math.max(minV, parseInt(venueCount, 10) || minV);
      const monthlyPerVenue = planConfig.perVenueMonthlyPrice || 90;
      basePrice = billingCycle === 'annual' ? (monthlyPerVenue * 12 * customVenuesCount) : (monthlyPerVenue * customVenuesCount);
    }

    const taxAmount = Math.round(basePrice * 0.18);
    const totalAmount = basePrice + taxAmount;
    const subscriptionId = `SUB-AUTO-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;

    const newSub = await Subscription.create({
      owner: req.user._id,
      subscriptionId,
      plan,
      customVenuesCount,
      billingCycle,
      amount: basePrice,
      taxAmount,
      totalAmount,
      status: 'active',
      startDate: now,
      expiryDate,
      paymentDetails: {
        razorpay_order_id: razorpay_subscription_id,
        razorpay_payment_id,
        razorpay_signature,
        paidAt: now
      },
      paymentStatus: 'paid',
      source: 'razorpay',
      autoRenew: true,
      razorpaySubscriptionId: razorpay_subscription_id,
      razorpayPlanId,
      autopayStatus: 'active'
    });

    await PaymentAttempt.updateMany(
      { razorpaySubscriptionId: razorpay_subscription_id },
      { $set: { status: 'paid', razorpayPaymentId: razorpay_payment_id, createdRecordId: String(newSub._id) } }
    ).catch(() => {});

    try { require('../utils/cache').delByPrefix('venues:'); } catch (_) {}

    Venue.find({ owner: req.user._id }).select('businessName').lean()
      .then((ownerVenues) => sendSubscriptionActivationEmail({
        ownerEmail: req.user.email,
        ownerName: req.user.name,
        subscription: newSub,
        planName: planConfig.name,
        venueNames: (ownerVenues || []).map(v => v.businessName).filter(Boolean)
      }))
      .catch(() => {});

    res.json({
      success: true,
      message: `AutoPay activated! Your ${planConfig.name} will renew automatically.`,
      subscription: newSub
    });
  } catch (error) {
    console.error('Verify autopay error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Cancel / Disable AutoPay at end of current billing cycle
// @route   POST /api/subscription/cancel-autopay
// @access  Private (Owner)
exports.cancelAutopaySubscription = async (req, res) => {
  try {
    const activeSub = await Subscription.findOne({
      owner: req.user._id,
      status: 'active',
      autoRenew: true
    }).sort({ createdAt: -1 });

    if (!activeSub) {
      return res.status(404).json({ success: false, message: 'No active AutoPay subscription found' });
    }

    if (activeSub.razorpaySubscriptionId) {
      try {
        const razorpay = new Razorpay({
          key_id: process.env.RAZORPAY_KEY_ID,
          key_secret: process.env.RAZORPAY_KEY_SECRET
        });
        await razorpay.subscriptions.cancel(activeSub.razorpaySubscriptionId, true);
      } catch (rzpErr) {
        console.warn('Razorpay cancel autopay warning:', rzpErr.error?.description || rzpErr.message);
      }
    }

    activeSub.autoRenew = false;
    activeSub.autopayStatus = 'cancelled';
    await activeSub.save();

    sendSubscriptionAutopayCancelledEmail({
      ownerEmail: req.user.email,
      ownerName: req.user.name,
      subscription: activeSub
    }).catch(() => {});

    res.json({
      success: true,
      message: 'AutoPay disabled. Your current plan remains active until expiry.',
      subscription: activeSub
    });
  } catch (error) {
    console.error('Cancel autopay error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getActiveOwnerSubscription = getActiveOwnerSubscription;
