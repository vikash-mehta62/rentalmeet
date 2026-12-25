const crypto = require('crypto');
const Razorpay = require('razorpay');
const Subscription = require('../models/Subscription');
const SubscriptionPlan = require('../models/SubscriptionPlan');
const PaymentAttempt = require('../models/PaymentAttempt');
const Coupon = require('../models/Coupon');
const Venue = require('../models/Venue');
const VendorService = require('../models/VendorService');
const Booking = require('../models/Booking');
const ServiceBooking = require('../models/ServiceBooking');
const OfflineBooking = require('../models/OfflineBooking');
const MediaPost = require('../models/MediaPost');
const Notification = require('../models/Notification');
const User = require('../models/User');
const {
  SUBSCRIPTION_PLANS,
  getDefaultPlansByRole,
  PAID_PLAN_KEYS,
  normalizePlanKey
} = require('../config/subscriptionPlans');
const {
  sendSubscriptionActivationEmail,
  sendSubscriptionAutopayCancelledEmail
} = require('../utils/emailService');

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const PLAN_RANK = { free: 0, monthly: 1, quarterly: 2, half_yearly: 3, yearly: 4 };

const getIstMonthBounds = (refDate = new Date()) => {
  const istNow = new Date(refDate.getTime() + IST_OFFSET_MS);
  const year = istNow.getUTCFullYear();
  const month = istNow.getUTCMonth();
  const startUtc = new Date(Date.UTC(year, month, 1, 0, 0, 0, 0) - IST_OFFSET_MS);
  const endUtc = new Date(Date.UTC(year, month + 1, 1, 0, 0, 0, 0) - IST_OFFSET_MS);
  return { monthStart: startUtc, monthEnd: endUtc, year, month: month + 1 };
};

const resolveSubscriberContext = (req) => {
  const roleRaw = String(req?.user?.role || '').toLowerCase();
  if (roleRaw === 'vendor' || roleRaw === 'vendor_staff') {
    return {
      role: 'vendor',
      staffRole: 'vendor_staff',
      targetType: 'service',
      userId: req.vendorId || req.user.staffOwner || req.user._id
    };
  }
  return {
    role: 'owner',
    staffRole: 'owner_staff',
    targetType: 'venue',
    userId: req.ownerId || req.user.staffOwner || req.user._id
  };
};

const sanitizeVendorPlanPayload = (planObj) => {
  const cleanFeatures = (Array.isArray(planObj.features) ? planObj.features : [])
    .filter((f) => !/offline\s*booking/i.test(String(f || '')))
    .map((f) => String(f || '').replace(/Online\s*&\s*Offline\s*Bookings/gi, 'Online Bookings'));
  return {
    ...planObj,
    limits: {
      ...(planObj.limits || {}),
      monthlyOfflineBookings: 0
    },
    features: cleanFeatures
  };
};

const buildMergedPlanDetails = (planKey, dbPlansMap = {}, role = 'owner') => {
  const normalized = normalizePlanKey(planKey || 'free');
  const roleDefaults = getDefaultPlansByRole(role);
  const basePlan = roleDefaults[normalized] || roleDefaults.free;
  const dbPlan = dbPlansMap[normalized];
  const rawPlan = dbPlan ? (typeof dbPlan.toObject === 'function' ? dbPlan.toObject() : { ...dbPlan }) : {};
  const mergedLimits = {
    ...(basePlan.limits || {}),
    ...(rawPlan.limits || {}),
    ...(role === 'vendor' ? { monthlyOfflineBookings: 0 } : {})
  };
  const merged = {
    ...basePlan,
    ...rawPlan,
    subscriberRole: role === 'vendor' ? 'vendor' : 'owner',
    planId: normalized,
    id: normalized,
    limits: mergedLimits
  };
  return role === 'vendor' ? sanitizeVendorPlanPayload(merged) : merged;
};

const loadDbPlansMap = async (role = 'owner') => {
  const targetRole = role === 'vendor' ? 'vendor' : 'owner';
  try {
    await SubscriptionPlan.seedDefaultsIfEmpty(false, targetRole);
    const list = await SubscriptionPlan.find({ subscriberRole: targetRole });
    const map = {};
    (list || []).forEach((p) => {
      const k = normalizePlanKey(p.planId || p.id);
      map[k] = p;
    });
    return map;
  } catch {
    return {};
  }
};

const expireIfNeeded = async (subDoc) => {
  if (!subDoc) return null;
  const now = new Date();
  if (subDoc.expiryDate && now > new Date(subDoc.expiryDate)) {
    subDoc.status = 'expired';
    await subDoc.save().catch(() => {});
    return null;
  }
  return subDoc;
};

const formatSubscriptionResult = (sub, planDetails, entityId = null, targetType = 'venue') => {
  const now = new Date();
  if (!sub) {
    return {
      plan: 'free',
      status: 'active',
      isFree: true,
      isPaid: false,
      targetType,
      venue: targetType === 'venue' ? entityId : null,
      service: targetType === 'service' ? entityId : null,
      expiryDate: null,
      daysRemaining: null,
      autoRenew: false,
      autopayStatus: 'none',
      details: planDetails
    };
  }

  const normalizedKey = normalizePlanKey(sub.plan);
  const daysRemaining = sub.expiryDate
    ? Math.max(0, Math.ceil((new Date(sub.expiryDate) - now) / (1000 * 60 * 60 * 24)))
    : null;

  return {
    _id: sub._id,
    subscriptionId: sub.subscriptionId,
    subscriberRole: sub.subscriberRole || (targetType === 'service' ? 'vendor' : 'owner'),
    targetType: sub.targetType || targetType,
    venue: sub.venue || null,
    service: sub.service || null,
    plan: normalizedKey,
    status: sub.status,
    startDate: sub.startDate,
    expiryDate: sub.expiryDate,
    daysRemaining,
    isFree: normalizedKey === 'free',
    isPaid: PAID_PLAN_KEYS.includes(normalizedKey),
    autoRenew: Boolean(sub.autoRenew),
    razorpaySubscriptionId: sub.razorpaySubscriptionId || null,
    autopayStatus: sub.autopayStatus || 'none',
    details: planDetails
  };
};

/**
 * Resolve effective subscription for a specific venue/service OR highest active plan for owner/vendor.
 * Also supports legacy call signature: getActiveOwnerSubscription(ownerId)
 */
const getEffectiveEntitySubscription = async ({ userId, role = 'owner', venueId = null, serviceId = null }) => {
  const targetRole = role === 'vendor' ? 'vendor' : 'owner';
  const targetType = targetRole === 'vendor' ? 'service' : 'venue';
  const entityId = targetRole === 'vendor' ? serviceId : venueId;
  const dbPlansMap = await loadDbPlansMap(targetRole);

  const roleFilter = targetRole === 'vendor'
    ? { subscriberRole: 'vendor' }
    : { $or: [{ subscriberRole: 'owner' }, { subscriberRole: { $exists: false } }] };

  const activeCandidates = await Subscription.find({
    owner: userId,
    status: 'active',
    ...roleFilter
  }).sort({ createdAt: -1 });

  const validSubs = [];
  for (const cand of activeCandidates) {
    const alive = await expireIfNeeded(cand);
    if (alive) validSubs.push(alive);
  }

  let matched = null;
  if (entityId) {
    const entityStr = String(entityId);
    matched = validSubs.find((s) => {
      const refId = targetRole === 'vendor' ? s.service : s.venue;
      return refId && String(refId) === entityStr;
    }) || null;

    // Fallback: if no entity-specific sub exists yet, only inherit account-level (unassigned) sub
    if (!matched) {
      matched = validSubs.find((s) => !s.venue && !s.service) || null;
    }
  } else {
    // Account-level summary: pick highest-ranked active paid sub, else latest
    matched = validSubs.reduce((best, cur) => {
      const curRank = PLAN_RANK[normalizePlanKey(cur.plan)] ?? 0;
      const bestRank = best ? (PLAN_RANK[normalizePlanKey(best.plan)] ?? 0) : -1;
      return curRank > bestRank ? cur : best;
    }, null);
  }

  const planKey = matched ? normalizePlanKey(matched.plan) : 'free';
  const planDetails = buildMergedPlanDetails(planKey, dbPlansMap, targetRole);
  return formatSubscriptionResult(matched, planDetails, entityId || null, targetType);
};

const getActiveOwnerSubscription = async (ownerId, venueId = null) => {
  return getEffectiveEntitySubscription({ userId: ownerId, role: 'owner', venueId });
};

const hasAnyPaidSubscription = async (userId, role = 'owner') => {
  const targetRole = role === 'vendor' ? 'vendor' : 'owner';
  const roleFilter = targetRole === 'vendor'
    ? { subscriberRole: 'vendor' }
    : { $or: [{ subscriberRole: 'owner' }, { subscriberRole: { $exists: false } }] };

  const now = new Date();
  const subs = await Subscription.find({
    owner: userId,
    status: 'active',
    plan: { $in: [...PAID_PLAN_KEYS, 'pro', 'business', 'custom'] },
    ...roleFilter
  }).lean();

  return subs.some((s) => !s.expiryDate || new Date(s.expiryDate) > now);
};

const getMonthlyUsageForEntity = async ({ userId, role = 'owner', venueId = null, serviceId = null, mediaIsMonthly = false }) => {
  const { monthStart, monthEnd } = getIstMonthBounds();
  const targetRole = role === 'vendor' ? 'vendor' : 'owner';

  if (targetRole === 'vendor') {
    const svcMatch = serviceId ? { service: serviceId } : { vendor: userId };
    const mediaScope = serviceId
      ? { service: serviceId }
      : { owner: userId, targetType: 'service' };
    const notifMatch = serviceId
      ? { 'data.serviceId': String(serviceId) }
      : {};

    const [
      onlineCount,
      mediaPhotosCount,
      mediaVideosCount,
      pushHistoryDocs,
      staffCount
    ] = await Promise.all([
      ServiceBooking.countDocuments({
        ...svcMatch,
        status: { $in: ['pending', 'confirmed', 'completed'] },
        createdAt: { $gte: monthStart, $lt: monthEnd }
      }),
      MediaPost.countDocuments({
        ...mediaScope,
        mediaType: 'photo',
        ...(mediaIsMonthly ? { createdAt: { $gte: monthStart, $lt: monthEnd } } : {})
      }),
      MediaPost.countDocuments({
        ...mediaScope,
        mediaType: 'video',
        ...(mediaIsMonthly ? { createdAt: { $gte: monthStart, $lt: monthEnd } } : {})
      }),
      Notification.find({
        userId,
        role: 'vendor_sent_history',
        createdAt: { $gte: monthStart, $lt: monthEnd },
        ...notifMatch
      }).select('data.deliveredCount').lean(),
      User.countDocuments({ staffOwner: userId, role: 'vendor_staff', isActive: { $ne: false } })
    ]);

    const pushDelivered = (pushHistoryDocs || []).reduce(
      (sum, n) => sum + Number(n?.data?.deliveredCount ?? 1),
      0
    );

    return {
      onlineBookingsUsed: onlineCount,
      offlineBookingsUsed: 0,
      mediaPhotosUsed: mediaPhotosCount,
      mediaVideosUsed: mediaVideosCount,
      pushNotificationsUsed: pushDelivered,
      staffUsed: staffCount,
      monthStart,
      monthEnd
    };
  }

  // Owner / Venue scope
  const venueFilter = venueId ? { venue: venueId } : { owner: userId };
  const offlineFilter = venueId ? { venue: venueId } : { owner: userId, targetType: { $ne: 'service' } };
  const mediaScope = venueId
    ? { venue: venueId }
    : { owner: userId, targetType: { $ne: 'service' } };
  const notifMatch = venueId ? { 'data.venueId': String(venueId) } : {};

  const [
    onlineCount,
    offlineCount,
    mediaPhotosCount,
    mediaVideosCount,
    pushHistoryDocs,
    staffCount
  ] = await Promise.all([
    Booking.countDocuments({
      ...venueFilter,
      status: { $in: ['pending', 'confirmed', 'completed'] },
      createdAt: { $gte: monthStart, $lt: monthEnd }
    }),
    OfflineBooking.countDocuments({
      ...offlineFilter,
      createdAt: { $gte: monthStart, $lt: monthEnd },
      status: { $ne: 'cancelled' }
    }),
    MediaPost.countDocuments({
      ...mediaScope,
      mediaType: 'photo',
      ...(mediaIsMonthly ? { createdAt: { $gte: monthStart, $lt: monthEnd } } : {})
    }),
    MediaPost.countDocuments({
      ...mediaScope,
      mediaType: 'video',
      ...(mediaIsMonthly ? { createdAt: { $gte: monthStart, $lt: monthEnd } } : {})
    }),
    Notification.find({
      userId,
      role: 'owner_sent_history',
      createdAt: { $gte: monthStart, $lt: monthEnd },
      ...notifMatch
    }).select('data.deliveredCount').lean(),
    User.countDocuments({ staffOwner: userId, role: 'owner_staff', isActive: { $ne: false } })
  ]);

  const pushDelivered = (pushHistoryDocs || []).reduce(
    (sum, n) => sum + Number(n?.data?.deliveredCount ?? 1),
    0
  );

  return {
    onlineBookingsUsed: onlineCount,
    offlineBookingsUsed: offlineCount,
    mediaPhotosUsed: mediaPhotosCount,
    mediaVideosUsed: mediaVideosCount,
    pushNotificationsUsed: pushDelivered,
    staffUsed: staffCount,
    monthStart,
    monthEnd
  };
};

// @desc    Get all available subscription plans (5-tier 50% OFF catalog)
// @route   GET /api/subscription/plans
// @access  Public
exports.getPlans = async (req, res) => {
  const reqRoleRaw = String(req.query.role || req.query.subscriberRole || req.user?.role || 'owner').toLowerCase();
  const role = reqRoleRaw === 'vendor' || reqRoleRaw === 'service' || reqRoleRaw === 'vendor_staff' ? 'vendor' : 'owner';
  try {
    await SubscriptionPlan.seedDefaultsIfEmpty(false, role);
    const plans = await SubscriptionPlan.find({ isActive: true, subscriberRole: role }).sort('displayOrder');
    if (plans && plans.length > 0) {
      const normalizedPlans = role === 'vendor'
        ? plans.map((p) => sanitizeVendorPlanPayload(p?.toObject ? p.toObject() : { ...p }))
        : plans;
      return res.json({ success: true, subscriberRole: role, plans: normalizedPlans });
    }
    return res.json({
      success: true,
      subscriberRole: role,
      plans: Object.values(getDefaultPlansByRole(role))
    });
  } catch (error) {
    console.error('Get plans error:', error);
    res.json({
      success: true,
      subscriberRole: role,
      plans: Object.values(getDefaultPlansByRole(role))
    });
  }
};

// @desc    Get logged-in owner or vendor subscription status (Venue-wise / Service-wise)
// @route   GET /api/subscription/my-status
// @access  Private (Owner, owner_staff, Vendor, vendor_staff)
exports.getOwnerSubscriptionStatus = async (req, res) => {
  try {
    const ctx = resolveSubscriberContext(req);
    const requestedEntityId = req.query.venueId || req.query.serviceId || req.query.entityId || null;

    let entities = [];
    if (ctx.role === 'vendor') {
      entities = await VendorService.find({ vendor: ctx.userId })
        .select('title category companyName location images isActive status createdAt')
        .sort({ createdAt: 1 })
        .lean();
    } else {
      entities = await Venue.find({ owner: ctx.userId })
        .select('businessName venueType location images status isActive sku createdAt')
        .sort({ createdAt: 1 })
        .lean();
    }

    const dbPlansMap = await loadDbPlansMap(ctx.role);
    const roleFilter = ctx.role === 'vendor'
      ? { subscriberRole: 'vendor' }
      : { $or: [{ subscriberRole: 'owner' }, { subscriberRole: { $exists: false } }] };

    const allActiveSubs = await Subscription.find({
      owner: ctx.userId,
      status: 'active',
      ...roleFilter
    }).sort({ createdAt: -1 });

    const validSubs = [];
    for (const s of allActiveSubs) {
      const alive = await expireIfNeeded(s);
      if (alive) validSubs.push(alive);
    }

    const entitySummaries = entities.map((item) => {
      const itemId = String(item._id);
      const subDoc = validSubs.find((s) => {
        const refId = ctx.role === 'vendor' ? s.service : s.venue;
        return refId && String(refId) === itemId;
      }) || validSubs.find((s) => !s.venue && !s.service) || null;
      const key = subDoc ? normalizePlanKey(subDoc.plan) : 'free';
      const details = buildMergedPlanDetails(key, dbPlansMap, ctx.role);
      const formatted = formatSubscriptionResult(subDoc, details, item._id, ctx.targetType);
      return {
        _id: item._id,
        title: ctx.role === 'vendor' ? item.title : item.businessName,
        businessName: ctx.role === 'vendor' ? (item.companyName || item.title) : item.businessName,
        category: ctx.role === 'vendor' ? item.category : (Array.isArray(item.venueType) ? item.venueType[0] : item.venueType),
        city: item.location?.city || '',
        state: item.location?.state || '',
        sku: item.sku || '',
        photosCount: Array.isArray(item.images) ? item.images.length : 0,
        status: item.status || (item.isActive === false ? 'inactive' : 'active'),
        subscription: {
          _id: formatted._id || null,
          subscriptionId: formatted.subscriptionId || null,
          plan: formatted.plan,
          planName: details.name,
          isFree: formatted.isFree,
          isPaid: formatted.isPaid,
          expiryDate: formatted.expiryDate,
          daysRemaining: formatted.daysRemaining,
          autoRenew: formatted.autoRenew,
          autopayStatus: formatted.autopayStatus,
          limits: details.limits
        }
      };
    });

    // Resolve selected entity
    const selectedEntitySummary = requestedEntityId
      ? entitySummaries.find((e) => String(e._id) === String(requestedEntityId))
      : entitySummaries[0] || null;

    const selectedEntityId = selectedEntitySummary ? selectedEntitySummary._id : null;
    const activeSub = await getEffectiveEntitySubscription({
      userId: ctx.userId,
      role: ctx.role,
      venueId: ctx.role === 'owner' ? selectedEntityId : null,
      serviceId: ctx.role === 'vendor' ? selectedEntityId : null
    });

    const planLimits = activeSub.details?.limits || SUBSCRIPTION_PLANS.free.limits;
    const paidUnlock = await hasAnyPaidSubscription(ctx.userId, ctx.role);

    const usageStats = await getMonthlyUsageForEntity({
      userId: ctx.userId,
      role: ctx.role,
      venueId: ctx.role === 'owner' ? selectedEntityId : null,
      serviceId: ctx.role === 'vendor' ? selectedEntityId : null,
      mediaIsMonthly: Boolean(planLimits.mediaIsMonthly)
    });

    const selectedEntityPhotos = selectedEntitySummary
      ? selectedEntitySummary.photosCount
      : (entitySummaries[0]?.photosCount || 0);

    const entitiesCount = entities.length;
    const canAddMoreListings = entitiesCount === 0 || paidUnlock || Boolean(planLimits.allowNewListing);
    const maxVenues = canAddMoreListings ? 99999 : 1;

    const usage = {
      venuesCount: entitiesCount,
      servicesCount: entitiesCount,
      entitiesCount,
      maxVenues,
      venuesRemaining: canAddMoreListings ? 'Unlimited' : Math.max(0, 1 - entitiesCount),

      monthlyOnlineBookingsUsed: usageStats.onlineBookingsUsed,
      monthlyOnlineBookingsLimit: planLimits.monthlyOnlineBookings ?? 3,

      monthlyOfflineBookingsUsed: ctx.role === 'vendor' ? 0 : usageStats.offlineBookingsUsed,
      monthlyOfflineBookingsLimit: ctx.role === 'vendor' ? 0 : (planLimits.monthlyOfflineBookings ?? 3),

      photosUsed: selectedEntityPhotos,
      photosPerVenueLimit: planLimits.photosPerVenue ?? 3,

      videosUsed: usageStats.mediaVideosUsed,
      videosPerVenueLimit: planLimits.monthlyMediaVideos ?? planLimits.videosPerVenue ?? 3,

      mediaPhotosUsed: usageStats.mediaPhotosUsed,
      mediaPhotosLimit: planLimits.monthlyMediaPhotos ?? planLimits.mediaPhotosTotal ?? 3,
      mediaIsMonthly: Boolean(planLimits.mediaIsMonthly),

      pushNotificationsUsed: usageStats.pushNotificationsUsed,
      pushNotificationsLimit: planLimits.monthlyPushNotifications ?? 0,

      staffUsed: usageStats.staffUsed
    };

    const limitReached = !canAddMoreListings && entitiesCount >= 1;

    res.json({
      success: true,
      subscriberRole: ctx.role,
      targetType: ctx.targetType,
      selectedEntityId,
      hasPaidAccountUnlock: paidUnlock,
      planId: activeSub.plan,
      planName: activeSub.details?.name || 'Free Plan',
      status: activeSub.status,
      daysRemaining: activeSub.daysRemaining,
      venuesCount: entitiesCount,
      servicesCount: entitiesCount,
      monthlyBookingsCount: usageStats.onlineBookingsUsed,
      limitReached,
      subscription: activeSub,
      usage,
      limits: {
        ...planLimits,
        allowNewListing: canAddMoreListings,
        allowMultiStaff: paidUnlock || Boolean(planLimits.allowMultiStaff),
        allowRoleAccess: paidUnlock || Boolean(planLimits.allowRoleAccess)
      },
      entities: entitySummaries,
      venues: entitySummaries
    });
  } catch (error) {
    console.error('Subscription status error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

const computePlanPriceAndConfig = async (rawPlanKey, role = 'owner') => {
  const targetRole = role === 'vendor' ? 'vendor' : 'owner';
  const planKey = normalizePlanKey(rawPlanKey);
  if (!PAID_PLAN_KEYS.includes(planKey)) {
    return { error: 'Please select a valid paid plan (Monthly, Quarterly, Half Yearly, or Yearly).' };
  }
  await SubscriptionPlan.seedDefaultsIfEmpty(false, targetRole);
  let dbPlan = await SubscriptionPlan.findOne({ planId: planKey, isActive: true, subscriberRole: targetRole });
  const fallback = getDefaultPlansByRole(targetRole)[planKey];
  if (!dbPlan && !fallback) {
    return { error: 'Invalid subscription plan' };
  }
  const planConfig = buildMergedPlanDetails(planKey, dbPlan ? { [planKey]: dbPlan } : {}, targetRole);
  const basePrice = Number(planConfig.offerPrice ?? planConfig.price ?? fallback.price ?? 0);
  const taxAmount = Math.round(basePrice * 0.18);
  const totalAmount = basePrice + taxAmount;
  const durationDays = Number(planConfig.durationDays || fallback.durationDays || 30);
  return { planKey, planConfig, basePrice, taxAmount, totalAmount, durationDays };
};

const resolveAndApplySubscriptionCoupon = async (rawCode, originalBasePrice, role = 'owner', planKey = '') => {
  const code = String(rawCode || '').toUpperCase().trim();
  if (!code) {
    return { applied: false, originalBasePrice, discountAmount: 0, finalBasePrice: originalBasePrice, coupon: null };
  }

  const coupon = await Coupon.findOne({ code });
  if (!coupon) {
    return { error: 'Invalid subscription coupon code.' };
  }
  const isSubCoupon = coupon.couponFor === 'subscription' || coupon.appliesTo === 'subscription';
  if (!isSubCoupon) {
    return { error: 'This coupon code is not valid for subscription plans.' };
  }
  if (!coupon.isActive) {
    return { error: 'This coupon code is currently inactive.' };
  }
  if (coupon.expiryDate && new Date(coupon.expiryDate) < new Date()) {
    return { error: 'This coupon code has expired.' };
  }
  if (coupon.maxUses !== null && coupon.maxUses !== undefined && coupon.usedCount >= coupon.maxUses) {
    return { error: 'Coupon usage limit has been reached.' };
  }
  const target = coupon.subscriptionTarget || 'all';
  const normalizedRole = role === 'vendor' ? 'vendor' : 'owner';
  if (target !== 'all' && target !== normalizedRole) {
    return { error: `This coupon is only valid for ${target === 'vendor' ? 'Service Vendor' : 'Venue Owner'} subscriptions.` };
  }
  if (Array.isArray(coupon.applicablePlans) && coupon.applicablePlans.length > 0 && planKey && !coupon.applicablePlans.includes(planKey)) {
    return { error: `This coupon is not applicable to the ${planKey} plan.` };
  }
  if (coupon.minBookingAmount && originalBasePrice < Number(coupon.minBookingAmount)) {
    return { error: `Minimum plan amount of ₹${Number(coupon.minBookingAmount).toLocaleString('en-IN')} is required for this coupon.` };
  }

  let discountAmount = 0;
  if (coupon.discountType === 'percentage') {
    discountAmount = Math.round((originalBasePrice * Number(coupon.discountValue || 0)) / 100);
    if (coupon.maxDiscount && discountAmount > Number(coupon.maxDiscount)) {
      discountAmount = Number(coupon.maxDiscount);
    }
  } else {
    discountAmount = Math.round(Number(coupon.discountValue || 0));
  }
  discountAmount = Math.max(0, Math.min(discountAmount, Math.max(0, originalBasePrice - 1)));
  const finalBasePrice = Math.max(1, originalBasePrice - discountAmount);
  const taxAmount = Math.round(finalBasePrice * 0.18);
  const totalAmount = finalBasePrice + taxAmount;

  return {
    applied: true,
    coupon,
    code: coupon.code,
    originalBasePrice,
    discountAmount,
    finalBasePrice,
    taxAmount,
    totalAmount
  };
};

// @desc    Validate Subscription Coupon & Preview Discounted Pricing
// @route   POST /api/subscription/validate-coupon
// @access  Private (Owner, Vendor & permitted staff)
exports.validateSubscriptionCoupon = async (req, res) => {
  try {
    const ctx = resolveSubscriberContext(req);
    const { couponCode, plan } = req.body;
    if (!couponCode || !String(couponCode).trim()) {
      return res.status(400).json({ success: false, message: 'Please enter a coupon code.' });
    }
    if (!plan) {
      return res.status(400).json({ success: false, message: 'Please select a subscription plan.' });
    }
    const pricing = await computePlanPriceAndConfig(plan, ctx.role);
    if (pricing.error) {
      return res.status(400).json({ success: false, message: pricing.error });
    }
    const couponRes = await resolveAndApplySubscriptionCoupon(couponCode, pricing.basePrice, ctx.role, pricing.planKey);
    if (couponRes.error) {
      return res.status(400).json({ success: false, message: couponRes.error });
    }
    res.json({
      success: true,
      code: couponRes.code,
      plan: pricing.planKey,
      planName: pricing.planConfig.name,
      originalBasePrice: couponRes.originalBasePrice,
      discountAmount: couponRes.discountAmount,
      finalBasePrice: couponRes.finalBasePrice,
      taxAmount: couponRes.taxAmount,
      totalAmount: couponRes.totalAmount
    });
  } catch (error) {
    console.error('Validate subscription coupon error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

const resolveAndValidateTargetEntity = async ({ ctx, venueId, serviceId, entityId }) => {
  const requested = ctx.role === 'vendor'
    ? (serviceId || entityId || null)
    : (venueId || entityId || null);

  if (ctx.role === 'vendor') {
    let svc = null;
    if (requested) {
      svc = await VendorService.findOne({ _id: requested, vendor: ctx.userId }).select('_id title companyName').lean();
      if (!svc) return { error: 'Selected service not found for your vendor account.' };
    } else {
      svc = await VendorService.findOne({ vendor: ctx.userId }).sort({ createdAt: 1 }).select('_id title companyName').lean();
    }
    return {
      targetType: svc ? 'service' : 'account',
      venueId: null,
      serviceId: svc?._id || null,
      targetTitle: svc ? (svc.title || svc.companyName) : 'Vendor Account'
    };
  }

  let venue = null;
  if (requested) {
    venue = await Venue.findOne({ _id: requested, owner: ctx.userId }).select('_id businessName').lean();
    if (!venue) return { error: 'Selected venue not found for your owner account.' };
  } else {
    venue = await Venue.findOne({ owner: ctx.userId }).sort({ createdAt: 1 }).select('_id businessName').lean();
  }
  return {
    targetType: venue ? 'venue' : 'account',
    venueId: venue?._id || null,
    serviceId: null,
    targetTitle: venue ? venue.businessName : 'Owner Account'
  };
};

// @desc    Create Razorpay Order for Venue-wise / Service-wise Subscription Upgrade
// @route   POST /api/subscription/create-order
// @access  Private (Owner, Vendor & permitted staff)
exports.createSubscriptionOrder = async (req, res) => {
  try {
    const ctx = resolveSubscriberContext(req);
    const { plan, venueId, serviceId, entityId, couponCode } = req.body;

    const pricing = await computePlanPriceAndConfig(plan, ctx.role);
    if (pricing.error) {
      return res.status(400).json({ success: false, message: pricing.error });
    }

    let finalBasePrice = pricing.basePrice;
    let finalTaxAmount = pricing.taxAmount;
    let finalTotalAmount = pricing.totalAmount;
    let couponInfo = null;
    if (couponCode && String(couponCode).trim()) {
      const couponRes = await resolveAndApplySubscriptionCoupon(couponCode, pricing.basePrice, ctx.role, pricing.planKey);
      if (couponRes.error) {
        return res.status(400).json({ success: false, message: couponRes.error });
      }
      if (couponRes.applied) {
        finalBasePrice = couponRes.finalBasePrice;
        finalTaxAmount = couponRes.taxAmount;
        finalTotalAmount = couponRes.totalAmount;
        couponInfo = {
          couponId: String(couponRes.coupon._id),
          code: couponRes.code,
          discountAmount: couponRes.discountAmount,
          originalAmount: pricing.basePrice
        };
      }
    }

    const target = await resolveAndValidateTargetEntity({ ctx, venueId, serviceId, entityId });
    if (target.error) {
      return res.status(404).json({ success: false, message: target.error });
    }

    const razorpay = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID,
      key_secret: process.env.RAZORPAY_KEY_SECRET
    });

    const receipt = `SUB_${Date.now().toString().slice(-8)}_${Math.floor(Math.random() * 1000)}`;
    const options = {
      amount: Math.round(finalTotalAmount * 100),
      currency: 'INR',
      receipt,
      notes: {
        subscriptionType: ctx.role === 'vendor' ? 'vendor_service' : 'venue_owner',
        subscriberRole: ctx.role,
        targetType: target.targetType,
        venueId: target.venueId ? String(target.venueId) : '',
        serviceId: target.serviceId ? String(target.serviceId) : '',
        targetTitle: target.targetTitle,
        plan: pricing.planKey,
        billingCycle: pricing.planKey,
        ownerId: String(ctx.userId),
        ownerEmail: req.user.email || '',
        originalBasePrice: pricing.basePrice,
        couponCode: couponInfo?.code || '',
        discountAmount: couponInfo?.discountAmount || 0,
        basePrice: finalBasePrice,
        taxAmount: finalTaxAmount,
        totalAmount: finalTotalAmount
      }
    };

    const order = await razorpay.orders.create(options);

    let attemptId = null;
    try {
      const attempt = await PaymentAttempt.create({
        user: ctx.userId,
        userSnapshot: {
          userId: req.user.userId || '',
          name: req.user.name || '',
          email: req.user.email || '',
          phone: req.user.phone || '',
          role: ctx.role
        },
        type: 'subscription',
        status: 'initiated',
        targetTitle: `${pricing.planConfig.name} — ${target.targetTitle}`,
        targetId: String(target.venueId || target.serviceId || pricing.planKey),
        amount: Number(finalTotalAmount) || 0,
        currency: 'INR',
        razorpayOrderId: order.id,
        bookingPayload: {
          ownerId: String(ctx.userId),
          subscriberRole: ctx.role,
          targetType: target.targetType,
          venueId: target.venueId ? String(target.venueId) : null,
          serviceId: target.serviceId ? String(target.serviceId) : null,
          plan: pricing.planKey,
          planName: pricing.planConfig.name,
          billingCycle: pricing.planKey,
          coupon: couponInfo,
          basePrice: finalBasePrice,
          taxAmount: finalTaxAmount,
          totalAmount: finalTotalAmount
        }
      });
      attemptId = attempt._id;
    } catch (trackErr) {
      console.warn('[SUBSCRIPTION] Failed to log PaymentAttempt:', trackErr.message);
    }

    res.json({
      success: true,
      attemptId,
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      key: process.env.RAZORPAY_KEY_ID,
      coupon: couponInfo,
      target: {
        subscriberRole: ctx.role,
        targetType: target.targetType,
        venueId: target.venueId,
        serviceId: target.serviceId,
        targetTitle: target.targetTitle
      },
      planDetails: {
        plan: pricing.planKey,
        billingCycle: pricing.planKey,
        originalBasePrice: pricing.basePrice,
        discountAmount: couponInfo?.discountAmount || 0,
        basePrice: finalBasePrice,
        taxAmount: finalTaxAmount,
        totalAmount: finalTotalAmount,
        planName: pricing.planConfig.name,
        durationDays: pricing.durationDays
      }
    });
  } catch (error) {
    console.error('Create subscription order error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Verify Razorpay Payment & Activate Venue-wise / Service-wise Subscription
// @route   POST /api/subscription/verify
// @access  Private (Owner, Vendor & permitted staff)
exports.verifySubscriptionPayment = async (req, res) => {
  try {
    const ctx = resolveSubscriberContext(req);
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      plan,
      venueId,
      serviceId,
      entityId,
      couponCode
    } = req.body;

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({ success: false, message: 'Missing payment details' });
    }

    const expectedSign = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest('hex');

    if (razorpay_signature !== expectedSign) {
      return res.status(400).json({ success: false, message: 'Invalid payment signature' });
    }

    const pricing = await computePlanPriceAndConfig(plan, ctx.role);
    if (pricing.error) {
      return res.status(400).json({ success: false, message: pricing.error });
    }

    let attemptCoupon = null;
    if (!couponCode) {
      const att = await PaymentAttempt.findOne({ razorpayOrderId: razorpay_order_id }).select('bookingPayload').lean().catch(() => null);
      if (att?.bookingPayload?.coupon?.code) attemptCoupon = att.bookingPayload.coupon;
    }

    let finalBasePrice = pricing.basePrice;
    let finalTaxAmount = pricing.taxAmount;
    let finalTotalAmount = pricing.totalAmount;
    let appliedCouponDoc = null;
    let subCouponMeta = undefined;
    const effectiveCode = String(couponCode || attemptCoupon?.code || '').trim();
    if (effectiveCode) {
      const couponRes = await resolveAndApplySubscriptionCoupon(effectiveCode, pricing.basePrice, ctx.role, pricing.planKey);
      if (couponRes.applied) {
        finalBasePrice = couponRes.finalBasePrice;
        finalTaxAmount = couponRes.taxAmount;
        finalTotalAmount = couponRes.totalAmount;
        appliedCouponDoc = couponRes.coupon;
        subCouponMeta = {
          couponId: couponRes.coupon._id,
          code: couponRes.code,
          discountAmount: couponRes.discountAmount,
          originalAmount: pricing.basePrice
        };
      }
    }

    const target = await resolveAndValidateTargetEntity({ ctx, venueId, serviceId, entityId });
    if (target.error) {
      return res.status(404).json({ success: false, message: target.error });
    }

    const now = new Date();
    const expiryDate = new Date(now.getTime() + pricing.durationDays * 24 * 60 * 60 * 1000);

    // Expire previous active subscription ONLY for this same target venue/service
    const expireFilter = { owner: ctx.userId, status: 'active' };
    if (target.venueId) {
      expireFilter.venue = target.venueId;
    } else if (target.serviceId) {
      expireFilter.service = target.serviceId;
    } else {
      expireFilter.subscriberRole = ctx.role;
      expireFilter.venue = null;
      expireFilter.service = null;
    }
    await Subscription.updateMany(expireFilter, { $set: { status: 'expired' } });

    const subscriptionId = `SUB-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;

    const newSub = await Subscription.create({
      owner: ctx.userId,
      subscriberRole: ctx.role,
      targetType: target.targetType,
      venue: target.venueId,
      service: target.serviceId,
      subscriptionId,
      plan: pricing.planKey,
      billingCycle: pricing.planKey,
      amount: finalBasePrice,
      taxAmount: finalTaxAmount,
      totalAmount: finalTotalAmount,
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
      source: 'razorpay',
      includeInRevenue: true,
      ...(subCouponMeta ? { coupon: subCouponMeta } : {})
    });

    if (appliedCouponDoc && subCouponMeta) {
      await Coupon.updateOne(
        { _id: appliedCouponDoc._id },
        {
          $inc: { usedCount: 1 },
          $push: {
            usages: {
              user: ctx.userId,
              subscription: newSub._id,
              discountAmount: subCouponMeta.discountAmount,
              usedAt: now
            }
          }
        }
      ).catch(() => {});
    }

    await PaymentAttempt.updateMany(
      { razorpayOrderId: razorpay_order_id },
      { $set: { status: 'paid', razorpayPaymentId: razorpay_payment_id, createdRecordId: String(newSub._id) } }
    ).catch(() => {});

    try {
      const cache = require('../utils/cache');
      cache.delByPrefix('venues:');
      cache.delByPrefix('services:');
      cache.delByPrefix('public:vendor-services:');
      cache.del('services:categories');
    } catch (_) {}

    try {
      const { creditCvpSubscriptionShare } = require('../utils/cvpLedgerService');
      await creditCvpSubscriptionShare({ subscription: newSub });
    } catch (_) {}

    const recipientUser = await User.findById(ctx.userId).select('email name').lean().catch(() => null);
    sendSubscriptionActivationEmail({
      ownerEmail: recipientUser?.email || req.user.email,
      ownerName: recipientUser?.name || req.user.name,
      subscription: newSub,
      planName: pricing.planConfig.name,
      venueNames: target.targetTitle ? [target.targetTitle] : []
    }).catch(() => {});

    res.json({
      success: true,
      message: `${pricing.planConfig.name} activated for ${target.targetTitle}!`,
      subscription: newSub
    });
  } catch (error) {
    console.error('Verify subscription payment error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get full subscription & payment history for logged-in owner or vendor
// @route   GET /api/subscription/my-history
// @access  Private (Owner, Vendor & permitted staff)
exports.getOwnerSubscriptionHistory = async (req, res) => {
  try {
    const ctx = resolveSubscriberContext(req);
    const roleFilter = ctx.role === 'vendor'
      ? { subscriberRole: 'vendor' }
      : { $or: [{ subscriberRole: 'owner' }, { subscriberRole: { $exists: false } }] };

    const query = { owner: ctx.userId, ...roleFilter };
    if (req.query.venueId) query.venue = req.query.venueId;
    if (req.query.serviceId) query.service = req.query.serviceId;

    const history = await Subscription.find(query)
      .populate('assignedByAdmin', 'name email')
      .populate('venue', 'businessName location.city sku')
      .populate('service', 'title category location.city')
      .sort({ createdAt: -1 })
      .lean();

    const dbPlans = await SubscriptionPlan.find({ subscriberRole: ctx.role });
    const planNameMap = {};
    Object.values(getDefaultPlansByRole(ctx.role)).forEach((p) => {
      planNameMap[p.id] = p.name;
    });
    (dbPlans || []).forEach((p) => {
      planNameMap[p.planId || p.id] = p.name;
    });

    const enriched = history.map((item) => {
      const normalized = normalizePlanKey(item.plan);
      const targetName = item.venue?.businessName || item.service?.title || 'Account';
      return {
        ...item,
        normalizedPlan: normalized,
        planName: planNameMap[normalized] || planNameMap[item.plan] || item.plan,
        targetName
      };
    });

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
// @access  Private (Owner, Vendor & permitted staff)
exports.createAutopaySubscription = async (req, res) => {
  try {
    const ctx = resolveSubscriberContext(req);
    const { plan, venueId, serviceId, entityId } = req.body;

    const pricing = await computePlanPriceAndConfig(plan, ctx.role);
    if (pricing.error) {
      return res.status(400).json({ success: false, message: 'AutoPay is only available for paid plans' });
    }

    const target = await resolveAndValidateTargetEntity({ ctx, venueId, serviceId, entityId });
    if (target.error) {
      return res.status(404).json({ success: false, message: target.error });
    }

    const razorpay = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID,
      key_secret: process.env.RAZORPAY_KEY_SECRET
    });

    const rzpPeriodMap = {
      monthly: { period: 'monthly', interval: 1, total_count: 120 },
      quarterly: { period: 'monthly', interval: 3, total_count: 40 },
      half_yearly: { period: 'monthly', interval: 6, total_count: 20 },
      yearly: { period: 'yearly', interval: 1, total_count: 10 }
    };
    const rzpSchedule = rzpPeriodMap[pricing.planKey] || rzpPeriodMap.monthly;

    const rzpPlan = await razorpay.plans.create({
      period: rzpSchedule.period,
      interval: rzpSchedule.interval,
      item: {
        name: `RentalMeet ${pricing.planConfig.name} — ${target.targetTitle}`,
        amount: Math.round(pricing.totalAmount * 100),
        currency: 'INR',
        description: `${pricing.planConfig.name} AutoPay (${target.targetTitle})`
      }
    });

    const rzpSub = await razorpay.subscriptions.create({
      plan_id: rzpPlan.id,
      total_count: rzpSchedule.total_count,
      quantity: 1,
      customer_notify: 1,
      notes: {
        subscriptionType: ctx.role === 'vendor' ? 'vendor_service' : 'venue_owner',
        subscriberRole: ctx.role,
        targetType: target.targetType,
        venueId: target.venueId ? String(target.venueId) : '',
        serviceId: target.serviceId ? String(target.serviceId) : '',
        targetTitle: target.targetTitle,
        plan: pricing.planKey,
        billingCycle: pricing.planKey,
        ownerId: String(ctx.userId),
        ownerEmail: req.user.email || '',
        basePrice: pricing.basePrice,
        taxAmount: pricing.taxAmount,
        totalAmount: pricing.totalAmount
      }
    });

    let attemptId = null;
    try {
      const attempt = await PaymentAttempt.create({
        user: ctx.userId,
        userSnapshot: {
          userId: req.user.userId || '',
          name: req.user.name || '',
          email: req.user.email || '',
          phone: req.user.phone || '',
          role: ctx.role
        },
        type: 'subscription',
        status: 'initiated',
        targetTitle: `${pricing.planConfig.name} (${target.targetTitle} AutoPay)`,
        targetId: String(target.venueId || target.serviceId || pricing.planKey),
        amount: Number(pricing.totalAmount) || 0,
        currency: 'INR',
        razorpaySubscriptionId: rzpSub.id,
        bookingPayload: {
          ownerId: String(ctx.userId),
          subscriberRole: ctx.role,
          targetType: target.targetType,
          venueId: target.venueId ? String(target.venueId) : null,
          serviceId: target.serviceId ? String(target.serviceId) : null,
          plan: pricing.planKey,
          planName: pricing.planConfig.name,
          billingCycle: pricing.planKey,
          basePrice: pricing.basePrice,
          taxAmount: pricing.taxAmount,
          totalAmount: pricing.totalAmount,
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
      target,
      planDetails: {
        plan: pricing.planKey,
        billingCycle: pricing.planKey,
        basePrice: pricing.basePrice,
        taxAmount: pricing.taxAmount,
        totalAmount: pricing.totalAmount,
        planName: pricing.planConfig.name
      }
    });
  } catch (error) {
    console.error('Create autopay error:', error);
    res.status(500).json({ success: false, message: error.error?.description || error.message });
  }
};

// @desc    Verify Razorpay AutoPay Mandate & Activate Venue-wise / Service-wise Subscription
// @route   POST /api/subscription/verify-autopay
// @access  Private (Owner, Vendor & permitted staff)
exports.verifyAutopaySubscription = async (req, res) => {
  try {
    const ctx = resolveSubscriberContext(req);
    const {
      razorpay_payment_id,
      razorpay_subscription_id,
      razorpay_signature,
      razorpayPlanId = null,
      plan,
      venueId,
      serviceId,
      entityId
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

    const pricing = await computePlanPriceAndConfig(plan, ctx.role);
    if (pricing.error) {
      return res.status(400).json({ success: false, message: 'Invalid plan selected' });
    }

    const target = await resolveAndValidateTargetEntity({ ctx, venueId, serviceId, entityId });
    if (target.error) {
      return res.status(404).json({ success: false, message: target.error });
    }

    const now = new Date();
    const expiryDate = new Date(now.getTime() + pricing.durationDays * 24 * 60 * 60 * 1000);

    const expireFilter = { owner: ctx.userId, status: 'active' };
    if (target.venueId) {
      expireFilter.venue = target.venueId;
    } else if (target.serviceId) {
      expireFilter.service = target.serviceId;
    } else {
      expireFilter.subscriberRole = ctx.role;
      expireFilter.venue = null;
      expireFilter.service = null;
    }
    await Subscription.updateMany(expireFilter, { $set: { status: 'expired' } });

    const subscriptionId = `SUB-AUTO-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;

    const newSub = await Subscription.create({
      owner: ctx.userId,
      subscriberRole: ctx.role,
      targetType: target.targetType,
      venue: target.venueId,
      service: target.serviceId,
      subscriptionId,
      plan: pricing.planKey,
      billingCycle: pricing.planKey,
      amount: pricing.basePrice,
      taxAmount: pricing.taxAmount,
      totalAmount: pricing.totalAmount,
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

    try {
      const cache = require('../utils/cache');
      cache.delByPrefix('venues:');
      cache.delByPrefix('services:');
      cache.delByPrefix('public:vendor-services:');
      cache.del('services:categories');
    } catch (_) {}

    try {
      const { creditCvpSubscriptionShare } = require('../utils/cvpLedgerService');
      await creditCvpSubscriptionShare({ subscription: newSub });
    } catch (_) {}

    const recipientUser = await User.findById(ctx.userId).select('email name').lean().catch(() => null);
    sendSubscriptionActivationEmail({
      ownerEmail: recipientUser?.email || req.user.email,
      ownerName: recipientUser?.name || req.user.name,
      subscription: newSub,
      planName: pricing.planConfig.name,
      venueNames: target.targetTitle ? [target.targetTitle] : []
    }).catch(() => {});

    res.json({
      success: true,
      message: `AutoPay activated for ${target.targetTitle}! Your ${pricing.planConfig.name} will renew automatically.`,
      subscription: newSub
    });
  } catch (error) {
    console.error('Verify autopay error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Cancel / Disable AutoPay at end of current billing cycle
// @route   POST /api/subscription/cancel-autopay
// @access  Private (Owner, Vendor & permitted staff)
exports.cancelAutopaySubscription = async (req, res) => {
  try {
    const ctx = resolveSubscriberContext(req);
    const { venueId, serviceId } = req.body || {};

    const filter = {
      owner: ctx.userId,
      status: 'active',
      autoRenew: true
    };
    if (venueId) filter.venue = venueId;
    if (serviceId) filter.service = serviceId;

    const activeSub = await Subscription.findOne(filter).sort({ createdAt: -1 });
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

    const recipientUser = await User.findById(ctx.userId).select('email name').lean().catch(() => null);
    sendSubscriptionAutopayCancelledEmail({
      ownerEmail: recipientUser?.email || req.user.email,
      ownerName: recipientUser?.name || req.user.name,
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
exports.getEffectiveEntitySubscription = getEffectiveEntitySubscription;
exports.hasAnyPaidSubscription = hasAnyPaidSubscription;
exports.getMonthlyUsageForEntity = getMonthlyUsageForEntity;
exports.getIstMonthBounds = getIstMonthBounds;
exports.loadDbPlansMap = loadDbPlansMap;
exports.buildMergedPlanDetails = buildMergedPlanDetails;
