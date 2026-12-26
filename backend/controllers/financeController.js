const mongoose = require('mongoose');
const Razorpay = require('razorpay');
const Booking = require('../models/Booking');
const ServiceBooking = require('../models/ServiceBooking');
const Subscription = require('../models/Subscription');
const Coupon = require('../models/Coupon');
const CityPartner = require('../models/CityPartner');
const CityPartnerLedger = require('../models/CityPartnerLedger');
const AmbassadorProfile = require('../models/AmbassadorProfile');
const AmbassadorReward = require('../models/AmbassadorReward');
const AmbassadorPayout = require('../models/AmbassadorPayout');
const WithdrawalRequest = require('../models/WithdrawalRequest');
const Expense = require('../models/Expense');
const ExpenseHead = require('../models/ExpenseHead');
const ExpenseBudget = require('../models/ExpenseBudget');
const Liability = require('../models/Liability');
const PlatformSettings = require('../models/PlatformSettings');
const FinanceRuleConfig = require('../models/FinanceRuleConfig');
const FinanceDispute = require('../models/FinanceDispute');
const ReconciliationRecord = require('../models/ReconciliationRecord');
const AuditLog = require('../models/AuditLog');
const User = require('../models/User');
const Venue = require('../models/Venue');
const VendorService = require('../models/VendorService');
const SubscriptionPlan = require('../models/SubscriptionPlan');
const memoryCache = require('../utils/cache');
const { isCvpBondActive } = require('../utils/cvpLedgerService');

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
const toPaise = (n) => Math.round(Number(n || 0) * 100);

const STANDARD_EXPENSE_CATEGORIES = [
  'Technology',
  'Marketing & Promotion',
  'Venue/Vendor Onboarding',
  'Operations & Office',
  'Salaries & Contractors',
  'Payment Gateway Fees',
  'Partner Payouts',
  'Contingency'
];

function getMonthKey(d = new Date()) {
  const ist = new Date(new Date(d).getTime() + IST_OFFSET_MS);
  return `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, '0')}`;
}

function getAgingBucket(dateVal) {
  if (!dateVal) return '0-7';
  const diffDays = Math.floor((Date.now() - new Date(dateVal).getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays <= 7) return '0-7';
  if (diffDays <= 15) return '8-15';
  if (diffDays <= 30) return '16-30';
  return '30+';
}

function parseDateBounds(query = {}) {
  const { dateFilter, fyYear, from, to, startDate, endDate, monthKey } = query;
  if (monthKey && /^\d{4}-\d{2}$/.test(monthKey)) {
    const [y, m] = monthKey.split('-').map(Number);
    return {
      start: new Date(Date.UTC(y, m - 1, 1, 0, 0, 0, 0) - IST_OFFSET_MS),
      end: new Date(Date.UTC(y, m, 1, 0, 0, 0, 0) - IST_OFFSET_MS - 1)
    };
  }
  if (dateFilter === 'fy' && fyYear) {
    const y = parseInt(String(fyYear).split('-')[0], 10);
    if (!Number.isNaN(y)) {
      return {
        start: new Date(`${y}-04-01T00:00:00.000Z`),
        end: new Date(`${y + 1}-03-31T23:59:59.999Z`)
      };
    }
  }
  const s = startDate || from;
  const e = endDate || to;
  if (s || e) {
    return {
      start: s ? new Date(String(s).includes('T') ? s : `${s}T00:00:00.000Z`) : new Date(0),
      end: e ? new Date(String(e).includes('T') ? e : `${e}T23:59:59.999Z`) : new Date()
    };
  }
  // Default: current FY
  const now = new Date();
  const fyStart = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return {
    start: new Date(`${fyStart}-04-01T00:00:00.000Z`),
    end: new Date(`${fyStart + 1}-03-31T23:59:59.999Z`)
  };
}

async function writeFinanceAudit({ req, category = 'FINANCE', action, targetType, targetId, targetName, previousState, newState, reason, details }) {
  try {
    await AuditLog.create({
      category,
      action,
      status: 'SUCCESS',
      performedBy: {
        userId: req?.user?._id,
        name: req?.user?.name || 'Admin',
        email: req?.user?.email || '',
        role: req?.user?.role || 'admin',
        isSystem: !req?.user
      },
      targetType,
      targetId: targetId ? String(targetId) : undefined,
      targetName,
      previousState,
      newState,
      reason,
      details,
      ipAddress: req?.ip || '',
      requestPath: req?.originalUrl || '',
      requestMethod: req?.method || ''
    });
  } catch (err) {
    console.warn('[FINANCE_AUDIT] Error logging audit:', err.message);
  }
}

function resolveOnboardedBy(entity) {
  if (!entity) return 'direct';
  if (entity.cityPartner) return 'cvp';
  if (entity.ambassador || entity.listingSource === 'ambassador') return 'ambassador';
  return 'direct';
}

function matchesCommonFilters(itemMeta, query = {}) {
  const { category, source, state, city } = query;
  if (category && category !== 'all' && String(itemMeta.category || '').toLowerCase() !== String(category).toLowerCase()) {
    return false;
  }
  if (source && source !== 'all' && String(itemMeta.source || '').toLowerCase() !== String(source).toLowerCase()) {
    return false;
  }
  if (state && state !== 'all' && String(itemMeta.state || '').toLowerCase() !== String(state).toLowerCase()) {
    return false;
  }
  if (city && city !== 'all' && String(itemMeta.city || '').toLowerCase() !== String(city).toLowerCase()) {
    return false;
  }
  return true;
}

async function loadFinanceSnapshot(query = {}) {
  const { start, end } = parseDateBounds(query);
  const dateRange = { $gte: start, $lte: end };

  const [
    venueBookings,
    serviceBookings,
    subscriptions,
    cityPartners,
    cvpLedgerEntries,
    ambRewards,
    ambPayouts,
    ambProfiles,
    wdRequests,
    expenses,
    manualLiabilities,
    disputes,
    ruleConfig,
    platformSettings
  ] = await Promise.all([
    Booking.find({
      createdAt: dateRange,
      paymentStatus: { $in: ['paid', 'refunded'] }
    })
      .populate({
        path: 'venue',
        select: 'businessName venueType location cityPartner ambassador listingSource owner',
        populate: { path: 'owner', select: 'name email phone' }
      })
      .populate('customer', 'name email phone')
      .sort({ createdAt: -1 })
      .lean(),
    ServiceBooking.find({
      createdAt: dateRange,
      paymentStatus: { $in: ['paid', 'refunded'] }
    })
      .populate('service', 'title category city state cityPartner')
      .populate('vendor', 'name email companyName phone')
      .populate('customer', 'name email phone')
      .sort({ createdAt: -1 })
      .lean(),
    Subscription.find({ createdAt: dateRange })
      .populate('owner', 'name email phone city state')
      .populate('venue', 'businessName venueType location cityPartner')
      .populate('service', 'title category city state cityPartner')
      .sort({ createdAt: -1 })
      .lean(),
    CityPartner.find({})
      .populate('user', 'name email phone')
      .lean(),
    CityPartnerLedger.find({ createdAt: dateRange })
      .populate('cityPartner', 'partnerId city state bondStartDate bondEndDate')
      .populate('partnerUser', 'name email')
      .sort({ createdAt: -1 })
      .lean(),
    AmbassadorReward.find({ createdAt: dateRange })
      .populate('ambassador', 'name email phone city state')
      .populate('venue', 'businessName venueType location')
      .sort({ createdAt: -1 })
      .lean(),
    AmbassadorPayout.find({ createdAt: dateRange, status: { $ne: 'rejected' } })
      .populate('ambassador', 'name email phone city state')
      .populate('profile', 'ambassadorId addressDetails')
      .sort({ createdAt: -1 })
      .lean(),
    AmbassadorProfile.find({ applicationStatus: 'approved' })
      .populate('user', 'name email phone city state')
      .lean(),
    WithdrawalRequest.find({ createdAt: dateRange, status: { $ne: 'rejected' } })
      .populate('user', 'name email phone role')
      .sort({ createdAt: -1 })
      .lean(),
    Expense.find({ expenseDate: dateRange })
      .populate('createdBy', 'name email')
      .populate('approvedBy', 'name email')
      .sort({ expenseDate: -1 })
      .lean(),
    Liability.find({ createdAt: dateRange })
      .populate('createdBy', 'name email')
      .sort({ createdAt: -1 })
      .lean(),
    FinanceDispute.find({ createdAt: dateRange })
      .populate('customerUser', 'name email')
      .populate('partnerUser', 'name email')
      .sort({ createdAt: -1 })
      .lean(),
    FinanceRuleConfig.getConfig(),
    PlatformSettings.getSettings()
  ]);

  // Build CVP lookup by _id and Ambassador profile lookup by user _id
  const cvpById = new Map(cityPartners.map((p) => [String(p._id), p]));
  const ambProfileByUser = new Map(ambProfiles.map((p) => [String(p.user?._id || p.user), p]));
  const failedBookingRefunds = new Map();

  // Normalize transactions & streams
  let venueGmv = 0;
  let vendorGmv = 0;
  let discountsTotal = 0;
  let refundsTotal = 0;

  let streamVenuePlatformFee = 0;
  let streamVenueCommission = 0; // owner slab deduction
  let streamVenueSub = 0;
  let streamVendorPlatformFee = 0;
  let streamVendorCommission = 0; // vendor slab deduction
  let streamVendorSub = 0;
  let streamCvpPartnerFees = 0;

  let gstCollected = 0;
  let pendingVenuePayables = 0;
  let pendingVendorPayables = 0;

  const monthlyMap = new Map();
  const ensureMonth = (mk) => {
    if (!monthlyMap.has(mk)) {
      monthlyMap.set(mk, {
        monthKey: mk,
        venueBookingPlatformFee: 0,
        venueBookingCommission: 0,
        venueSubscription: 0,
        vendorBookingPlatformFee: 0,
        vendorBookingCommission: 0,
        vendorSubscription: 0,
        cvpPartnerFees: 0,
        partnerPayouts: 0,
        expenses: 0,
        gmv: 0
      });
    }
    return monthlyMap.get(mk);
  };

  const ledgerRows = [];

  for (const b of venueBookings) {
    const meta = {
      category: b.venue?.venueType || 'Venue',
      source: resolveOnboardedBy(b.venue),
      state: b.venue?.location?.state || '',
      city: b.venue?.location?.city || ''
    };
    if (!matchesCommonFilters(meta, query)) continue;

    const totalPaid = Number(b.amount || 0);
    const refundAmt = b.paymentStatus === 'refunded' || b.refundDetails?.refundStatus === 'processed'
      ? Number(b.refundDetails?.refundAmount || totalPaid)
      : 0;
    const isRefunded = refundAmt > 0 && (b.paymentStatus === 'refunded' || b.refundDetails?.refundStatus === 'processed');
    const couponDisc = Number(b.priceBreakdown?.discount || b.coupon?.discountAmount || 0);
    const custPlatFee = isRefunded ? 0 : Number(b.priceBreakdown?.platformFee || b.platformInvoice?.platformFee || 0);
    const custPlatGst = isRefunded ? 0 : Number(b.priceBreakdown?.platformFeeGST || (Number(b.platformInvoice?.cgst || 0) + Number(b.platformInvoice?.sgst || 0)));
    const ownerSlabFee = isRefunded ? 0 : Number(b.priceBreakdown?.ownerPlatformFee || 0);
    const ownerSlabGst = isRefunded ? 0 : Number(b.priceBreakdown?.ownerPlatformFeeGST || 0);
    const netVenuePayout = isRefunded ? 0 : Number(b.ownerEarnings > 0 ? b.ownerEarnings : Math.max(0, totalPaid - custPlatFee - custPlatGst - ownerSlabFee - ownerSlabGst));

    venueGmv += totalPaid;
    discountsTotal += couponDisc;
    refundsTotal += refundAmt;
    streamVenuePlatformFee += custPlatFee;
    streamVenueCommission += ownerSlabFee;
    gstCollected += custPlatGst + ownerSlabGst + Number(b.priceBreakdown?.gst || 0);

    if (!isRefunded && b.settlementStatus !== 'settled' && b.status !== 'cancelled') {
      pendingVenuePayables += netVenuePayout;
    }
    if (b.status === 'cancelled' && b.paymentStatus === 'paid' && ['failed', 'pending'].includes(b.refundDetails?.refundStatus)) {
      failedBookingRefunds.set(String(b._id), Number(b.refundDetails?.refundAmount || totalPaid));
    }

    const mk = getMonthKey(b.createdAt);
    const bucket = ensureMonth(mk);
    bucket.gmv += totalPaid;
    bucket.venueBookingPlatformFee += custPlatFee;
    bucket.venueBookingCommission += ownerSlabFee;

    const onboardedBy = meta.source;
    const partnerCvpId = b.venue?.cityPartner ? String(b.venue.cityPartner) : null;
    const cvpAlloc = onboardedBy === 'cvp' ? round2(custPlatFee * (Number(ruleConfig.cvpBookingSharePct || 30) / 100)) : 0;
    const ambAlloc = onboardedBy === 'ambassador' ? round2(custPlatFee * (Number(ruleConfig.ambassadorRoyaltyPct || 25) / 100)) : 0;

    ledgerRows.push({
      _id: String(b._id),
      recordType: 'venue_booking',
      referenceNumber: b.bookingNumber,
      createdAt: b.createdAt,
      side: 'venue',
      title: b.venue?.businessName || 'Venue Booking',
      category: meta.category,
      city: meta.city,
      state: meta.state,
      customerName: b.customer?.name || b.customerDetails?.name || 'Customer',
      partnerName: b.venue?.owner?.name || 'Venue Owner',
      onboardedBy,
      cvpPartnerId: partnerCvpId,
      paymentId: b.paymentDetails?.razorpay_payment_id || '',
      orderId: b.paymentDetails?.razorpay_order_id || '',
      paymentStatus: b.paymentStatus,
      settlementStatus: b.settlementStatus || 'unsettled',
      customerPaid: round2(totalPaid),
      customerPaidPaise: toPaise(totalPaid),
      platformFee: round2(custPlatFee),
      platformFeePaise: toPaise(custPlatFee),
      platformFeeGst: round2(custPlatGst),
      commissionAmount: round2(ownerSlabFee), // slab-based owner deduction
      commissionGst: round2(ownerSlabGst),
      couponDiscount: round2(couponDisc),
      netPartnerPayout: round2(netVenuePayout),
      platformRetainedShare: round2(Math.max(0, custPlatFee - cvpAlloc - ambAlloc)),
      cvpAllocation: cvpAlloc,
      ambassadorAllocation: ambAlloc
    });
  }

  for (const sb of serviceBookings) {
    const meta = {
      category: sb.service?.category || sb.serviceSnapshot?.category || 'Service',
      source: resolveOnboardedBy(sb.service),
      state: sb.service?.state || sb.serviceSnapshot?.state || '',
      city: sb.service?.city || sb.serviceSnapshot?.city || ''
    };
    if (!matchesCommonFilters(meta, query)) continue;

    const totalPaid = Number(sb.amount || sb.pricing?.total || 0);
    const refundAmt = sb.paymentStatus === 'refunded' || sb.refundDetails?.refundStatus === 'processed'
      ? Number(sb.refundDetails?.refundAmount || totalPaid)
      : 0;
    const isRefunded = refundAmt > 0 && (sb.paymentStatus === 'refunded' || sb.refundDetails?.refundStatus === 'processed');
    const couponDisc = Number(sb.coupon?.discountAmount || 0);
    const custPlatFee = isRefunded ? 0 : Number(sb.pricing?.platformFee || 0);
    const custPlatGst = isRefunded ? 0 : Number(sb.pricing?.platformFeeGST || 0);
    const vendorSlabFee = isRefunded ? 0 : Number(sb.pricing?.vendorPlatformFee || 0);
    const vendorSlabGst = isRefunded ? 0 : Number(sb.pricing?.vendorPlatformFeeGST || 0);
    const netVendorPayout = isRefunded ? 0 : Number(sb.vendorEarnings > 0 ? sb.vendorEarnings : Math.max(0, totalPaid - custPlatFee - custPlatGst - vendorSlabFee - vendorSlabGst));

    vendorGmv += totalPaid;
    discountsTotal += couponDisc;
    refundsTotal += refundAmt;
    streamVendorPlatformFee += custPlatFee;
    streamVendorCommission += vendorSlabFee;
    gstCollected += custPlatGst + vendorSlabGst + Number(sb.pricing?.serviceCGST || 0) + Number(sb.pricing?.serviceSGST || 0);

    if (!isRefunded && sb.settlementStatus !== 'settled' && sb.status !== 'cancelled') {
      pendingVendorPayables += netVendorPayout;
    }
    if (sb.status === 'cancelled' && sb.paymentStatus === 'paid' && ['failed', 'pending'].includes(sb.refundDetails?.refundStatus)) {
      failedBookingRefunds.set(String(sb._id), Number(sb.refundDetails?.refundAmount || totalPaid));
    }

    const mk = getMonthKey(sb.createdAt);
    const bucket = ensureMonth(mk);
    bucket.gmv += totalPaid;
    bucket.vendorBookingPlatformFee += custPlatFee;
    bucket.vendorBookingCommission += vendorSlabFee;

    const onboardedBy = meta.source;
    const cvpAlloc = onboardedBy === 'cvp' ? round2(custPlatFee * (Number(ruleConfig.cvpBookingSharePct || 30) / 100)) : 0;

    ledgerRows.push({
      _id: String(sb._id),
      recordType: 'service_booking',
      referenceNumber: sb.bookingNumber || sb.quotationNumber || String(sb._id).slice(-6),
      createdAt: sb.createdAt,
      side: 'vendor',
      title: sb.service?.title || sb.serviceSnapshot?.title || 'Service Booking',
      category: meta.category,
      city: meta.city,
      state: meta.state,
      customerName: sb.customer?.name || sb.customerInfo?.name || 'Customer',
      partnerName: sb.vendor?.companyName || sb.vendor?.name || 'Vendor',
      onboardedBy,
      paymentId: sb.paymentDetails?.razorpay_payment_id || '',
      orderId: sb.paymentDetails?.razorpay_order_id || '',
      paymentStatus: sb.paymentStatus,
      settlementStatus: sb.settlementStatus || 'unsettled',
      customerPaid: round2(totalPaid),
      customerPaidPaise: toPaise(totalPaid),
      platformFee: round2(custPlatFee),
      platformFeePaise: toPaise(custPlatFee),
      platformFeeGst: round2(custPlatGst),
      commissionAmount: round2(vendorSlabFee),
      commissionGst: round2(vendorSlabGst),
      couponDiscount: round2(couponDisc),
      netPartnerPayout: round2(netVendorPayout),
      platformRetainedShare: round2(Math.max(0, custPlatFee - cvpAlloc)),
      cvpAllocation: cvpAlloc,
      ambassadorAllocation: 0
    });
  }

  for (const s of subscriptions) {
    const isVendor = s.subscriberRole === 'vendor';
    const meta = {
      category: isVendor ? (s.service?.category || 'Service Plan') : (s.venue?.venueType || 'Venue Plan'),
      source: resolveOnboardedBy(isVendor ? s.service : s.venue),
      state: (isVendor ? s.service?.state : s.venue?.location?.state) || s.owner?.state || '',
      city: (isVendor ? s.service?.city : s.venue?.location?.city) || s.owner?.city || ''
    };
    if (!matchesCommonFilters(meta, query)) continue;

    const included = s.paymentStatus === 'paid' && s.includeInRevenue !== false;
    const baseAmt = included ? Number(s.amount || 0) : 0;
    const taxAmt = included ? Number(s.taxAmount || 0) : 0;
    const discAmt = Number(s.coupon?.discountAmount || 0);

    if (included) {
      if (isVendor) streamVendorSub += baseAmt;
      else streamVenueSub += baseAmt;
      gstCollected += taxAmt;
      discountsTotal += discAmt;
      const mk = getMonthKey(s.createdAt);
      const bucket = ensureMonth(mk);
      if (isVendor) bucket.vendorSubscription += baseAmt;
      else bucket.venueSubscription += baseAmt;
    }

    ledgerRows.push({
      _id: String(s._id),
      recordType: isVendor ? 'vendor_subscription' : 'venue_subscription',
      referenceNumber: s.subscriptionId || String(s._id).slice(-6),
      createdAt: s.createdAt,
      side: isVendor ? 'vendor' : 'venue',
      title: `${s.plan?.toUpperCase() || 'PLAN'} — ${isVendor ? (s.service?.title || 'Vendor Service') : (s.venue?.businessName || 'Venue')}`,
      category: meta.category,
      city: meta.city,
      state: meta.state,
      customerName: s.owner?.name || 'Partner',
      partnerName: s.owner?.email || '',
      onboardedBy: meta.source,
      paymentId: s.paymentDetails?.razorpay_payment_id || '',
      orderId: s.paymentDetails?.razorpay_order_id || '',
      paymentStatus: s.paymentStatus,
      includeInRevenue: s.includeInRevenue !== false,
      sourceOrigin: s.source || 'razorpay',
      couponCode: s.coupon?.code || '',
      couponDiscount: round2(discAmt),
      customerPaid: round2(Number(s.totalAmount ?? s.amount ?? 0)),
      customerPaidPaise: toPaise(Number(s.totalAmount ?? s.amount ?? 0)),
      platformFee: round2(baseAmt),
      platformFeeGst: round2(taxAmt),
      commissionAmount: 0,
      netPartnerPayout: 0,
      platformRetainedShare: round2(baseAmt),
      cvpAllocation: 0,
      ambassadorAllocation: 0
    });
  }

  // CVP Non-Refundable Partner Fees (Revenue when received + included) vs Refundable Security Deposits (Liability when held)
  let cvpRefundableDepositsHeld = 0;
  for (const cp of cityPartners) {
    const meta = { category: 'CVP Partner', source: 'cvp', state: cp.state || '', city: cp.city || '' };
    if (!matchesCommonFilters(meta, query)) continue;

    if (cp.depositStatus === 'received') {
      cvpRefundableDepositsHeld += Number(cp.depositAmount || 0);
    }
    const feeDate = cp.paymentReceivedAt || cp.activatedAt || cp.createdAt;
    if (
      cp.partnerFeeStatus === 'received' &&
      cp.partnerFeeIncludeInRevenue !== false &&
      feeDate >= start &&
      feeDate <= end
    ) {
      const fee = Number(cp.partnerFeeAmount || 0);
      streamCvpPartnerFees += fee;
      const bucket = ensureMonth(getMonthKey(feeDate));
      bucket.cvpPartnerFees += fee;
    }
  }

  // Partner Payouts (CVP credits + Ambassador Rewards), respecting common filters
  let cvpEarnedPeriod = 0;
  let cvpBookingSharePeriod = 0;
  let cvpSubSharePeriod = 0;
  for (const l of cvpLedgerEntries) {
    const cp = cvpById.get(String(l.cityPartner?._id || l.cityPartner)) || l.cityPartner;
    const meta = { category: 'CVP Partner', source: 'cvp', state: cp?.state || '', city: cp?.city || '' };
    if (!matchesCommonFilters(meta, query)) continue;
    if (l.direction === 'credit' && l.status !== 'cancelled') {
      const amt = Number(l.amount || 0);
      cvpEarnedPeriod += amt;
      if (l.sourceType === 'subscription_share_20') cvpSubSharePeriod += amt;
      else cvpBookingSharePeriod += amt;
      ensureMonth(getMonthKey(l.createdAt)).partnerPayouts += amt;
    }
  }

  let ambListingFeesPeriod = 0;
  let ambRewardPayoutsPeriod = 0;
  for (const r of ambRewards) {
    if (r.status === 'cancelled') continue;
    const prof = ambProfileByUser.get(String(r.ambassador?._id || r.ambassador));
    const meta = {
      category: r.venue?.venueType || 'Venue',
      source: 'ambassador',
      state: r.venue?.location?.state || prof?.addressDetails?.state || r.ambassador?.state || '',
      city: r.venue?.location?.city || prof?.addressDetails?.city || r.ambassador?.city || ''
    };
    if (!matchesCommonFilters(meta, query)) continue;
    const amt = Number(r.amount || 0);
    if (r.rewardType === 'listing_reward' || r.rewardType === 'reel_bonus') {
      ambListingFeesPeriod += amt;
    } else {
      ambRewardPayoutsPeriod += amt;
    }
    ensureMonth(getMonthKey(r.createdAt)).partnerPayouts += amt;
  }

  // Operating Expenses (approved only for P&L)
  let totalOperatingExpenses = 0;
  const expensesByCategory = {};
  for (const c of STANDARD_EXPENSE_CATEGORIES) expensesByCategory[c] = 0;
  for (const ex of expenses) {
    if (ex.approvalStatus === 'pending' || ex.approvalStatus === 'rejected') continue;
    const amt = Number(ex.amount || 0);
    totalOperatingExpenses += amt;
    const h = ex.head || 'Operations & Office';
    expensesByCategory[h] = (expensesByCategory[h] || 0) + amt;
    ensureMonth(getMonthKey(ex.expenseDate || ex.createdAt)).expenses += amt;
  }

  const gmv = round2(venueGmv + vendorGmv);
  const netGmv = round2(Math.max(0, gmv - discountsTotal - refundsTotal));
  const grossRevenue = round2(
    streamVenuePlatformFee +
    streamVenueCommission +
    streamVenueSub +
    streamVendorPlatformFee +
    streamVendorCommission +
    streamVendorSub +
    streamCvpPartnerFees
  );
  const partnerPayoutsTotal = round2(cvpEarnedPeriod + ambListingFeesPeriod + ambRewardPayoutsPeriod);
  const netRevenue = round2(grossRevenue - partnerPayoutsTotal);
  const ebitda = round2(netRevenue - totalOperatingExpenses);
  const effectiveTakeRate = gmv > 0 ? round2((netRevenue / gmv) * 100) : 0;

  // Pending Liabilities across all 7 standardized buckets, respecting source/city/state/category filters
  const filteredAmbProfiles = ambProfiles.filter((p) =>
    matchesCommonFilters({
      category: 'Venue',
      source: 'ambassador',
      state: p.addressDetails?.state || p.user?.state || '',
      city: p.addressDetails?.city || p.user?.city || ''
    }, query)
  );
  const filteredAmbPayouts = ambPayouts.filter((p) => {
    if (p.status === 'completed') return false;
    const prof = ambProfileByUser.get(String(p.ambassador?._id || p.ambassador)) || p.profile;
    return matchesCommonFilters({
      category: 'Venue',
      source: 'ambassador',
      state: prof?.addressDetails?.state || p.ambassador?.state || '',
      city: prof?.addressDetails?.city || p.ambassador?.city || ''
    }, query);
  });
  const pendingAmbassadorWallet = filteredAmbProfiles.reduce((s, p) => s + Number(p.walletBalance || 0), 0) +
    filteredAmbPayouts.reduce((s, p) => s + Number(p.amount || 0), 0);

  const pendingCvpPayables = cvpLedgerEntries
    .filter((l) => {
      if (!(l.direction === 'debit' && l.sourceType === 'payout_debit' && l.status === 'requested')) return false;
      const cp = cvpById.get(String(l.cityPartner?._id || l.cityPartner)) || l.cityPartner;
      return matchesCommonFilters({ category: 'CVP Partner', source: 'cvp', state: cp?.state || '', city: cp?.city || '' }, query);
    })
    .reduce((s, l) => s + Number(l.amount || 0), 0);

  const disputedBookingIds = new Set();
  const disputeRefundPayables = disputes
    .filter((d) => ['open', 'under_review', 'resolved'].includes(d.status) && Number(d.resolvedRefundAmount || 0) > 0 && !d.razorpayRefundId)
    .reduce((s, d) => {
      if (d.bookingId) disputedBookingIds.add(String(d.bookingId));
      return s + Number(d.resolvedRefundAmount || 0);
    }, 0);
  let failedBookingRefundTotal = 0;
  for (const [bId, amt] of failedBookingRefunds.entries()) {
    if (!disputedBookingIds.has(bId)) failedBookingRefundTotal += amt;
  }
  const pendingRefundPayables = disputeRefundPayables + failedBookingRefundTotal;
  const manualPendingLiabilities = manualLiabilities.reduce((s, l) => s + Math.max(0, Number(l.totalAmount || 0) - Number(l.paidAmount || 0)), 0);
  const totalTdsDeducted = expenses.reduce((s, e) => s + Number(e.tdsDeducted || 0), 0);

  const totalPendingLiabilities = round2(
    pendingVenuePayables +
    pendingVendorPayables +
    pendingCvpPayables +
    pendingAmbassadorWallet +
    pendingRefundPayables +
    cvpRefundableDepositsHeld +
    gstCollected +
    totalTdsDeducted +
    manualPendingLiabilities
  );

  const monthlySeries = Array.from(monthlyMap.values())
    .sort((a, b) => a.monthKey.localeCompare(b.monthKey))
    .map((m) => {
      const mGross = round2(
        m.venueBookingPlatformFee + m.venueBookingCommission + m.venueSubscription +
        m.vendorBookingPlatformFee + m.vendorBookingCommission + m.vendorSubscription + m.cvpPartnerFees
      );
      const mNet = round2(mGross - m.partnerPayouts);
      return {
        ...m,
        grossRevenue: mGross,
        netRevenue: mNet,
        ebitda: round2(mNet - m.expenses)
      };
    });

  return {
    range: { start, end },
    kpis: {
      gmv,
      gmvPaise: toPaise(gmv),
      venueGmv: round2(venueGmv),
      vendorGmv: round2(vendorGmv),
      discountsTotal: round2(discountsTotal),
      refundsTotal: round2(refundsTotal),
      netGmv,
      grossRevenue,
      grossRevenuePaise: toPaise(grossRevenue),
      partnerPayouts: partnerPayoutsTotal,
      netRevenue,
      netRevenuePaise: toPaise(netRevenue),
      operatingExpenses: round2(totalOperatingExpenses),
      ebitda,
      ebitdaPaise: toPaise(ebitda),
      effectiveTakeRate,
      pendingLiabilities: totalPendingLiabilities
    },
    streams: {
      venueBookingPlatformFee: round2(streamVenuePlatformFee),
      venueBookingCommission: round2(streamVenueCommission),
      venueSubscription: round2(streamVenueSub),
      vendorBookingPlatformFee: round2(streamVendorPlatformFee),
      vendorBookingCommission: round2(streamVendorCommission),
      vendorSubscription: round2(streamVendorSub),
      cvpPartnerFees: round2(streamCvpPartnerFees)
    },
    partnerBreakdown: {
      cvpBookingShare: round2(cvpBookingSharePeriod),
      cvpSubShare: round2(cvpSubSharePeriod),
      cvpTotal: round2(cvpEarnedPeriod),
      ambassadorListingFees: round2(ambListingFeesPeriod),
      ambassadorRewards: round2(ambRewardPayoutsPeriod),
      ambassadorTotal: round2(ambListingFeesPeriod + ambRewardPayoutsPeriod)
    },
    liabilityBuckets: {
      pendingVenuePayouts: round2(pendingVenuePayables),
      pendingVendorPayouts: round2(pendingVendorPayables),
      pendingCvpPayouts: round2(pendingCvpPayables),
      pendingAmbassadorPayouts: round2(pendingAmbassadorWallet),
      refundPayables: round2(pendingRefundPayables),
      cvpRefundableDeposits: round2(cvpRefundableDepositsHeld),
      taxAndManualPayables: round2(gstCollected + totalTdsDeducted + manualPendingLiabilities)
    },
    gstCollected: round2(gstCollected),
    tdsDeducted: round2(totalTdsDeducted),
    expensesByCategory,
    monthlySeries,
    ledgerRows: ledgerRows.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)),
    raw: {
      venueBookings,
      serviceBookings,
      subscriptions,
      cityPartners,
      cvpLedgerEntries,
      ambRewards,
      ambPayouts,
      ambProfiles,
      wdRequests,
      expenses,
      manualLiabilities,
      disputes,
      ruleConfig,
      platformSettings
    }
  };
}

// 1. Overview Dashboard
exports.getOverview = async (req, res) => {
  try {
    const snap = await loadFinanceSnapshot(req.query);
    const ps = snap.raw.platformSettings || {};
    const isZeroSlabs = (enabled, list) => !enabled || (list || []).filter((s) => s.isActive !== false).every((s) => Number(s.feeValue || 0) === 0);
    const venueOwnerSlabsAllZero = isZeroSlabs(ps.venueOwnerCostSlabsEnabled !== false, ps.venueOwnerCostSlabs);
    const serviceVendorSlabsAllZero = isZeroSlabs(ps.serviceVendorCostSlabsEnabled !== false, ps.serviceVendorCostSlabs);
    res.json({
      success: true,
      range: snap.range,
      kpis: snap.kpis,
      streams: snap.streams,
      slabStatus: {
        venueOwnerSlabsAllZero,
        serviceVendorSlabsAllZero,
        anyPartnerSlabZero: venueOwnerSlabsAllZero || serviceVendorSlabsAllZero
      },
      liabilityBuckets: snap.liabilityBuckets,
      monthlySeries: snap.monthlySeries,
      sideSplit: {
        venueSideRevenue: round2(snap.streams.venueBookingPlatformFee + snap.streams.venueBookingCommission + snap.streams.venueSubscription),
        vendorSideRevenue: round2(snap.streams.vendorBookingPlatformFee + snap.streams.vendorBookingCommission + snap.streams.vendorSubscription),
        cvpPartnerFeeRevenue: snap.streams.cvpPartnerFees
      }
    });
  } catch (err) {
    console.error('[FINANCE] Overview error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
};

// 2. Revenue (6 Income Streams + Subscriptions + Slab Rules)
exports.getRevenue = async (req, res) => {
  try {
    const snap = await loadFinanceSnapshot(req.query);
    const { subscriptions, platformSettings } = snap.raw;
    const activeSubs = await Subscription.find({ status: 'active' })
      .populate('owner', 'name email phone')
      .populate('venue', 'businessName location')
      .populate('service', 'title city')
      .sort({ createdAt: -1 })
      .limit(150)
      .lean();

    const [subCoupons, venuePlans, vendorPlans] = await Promise.all([
      Coupon.find({ $or: [{ couponFor: 'subscription' }, { appliesTo: 'subscription' }] }).sort({ createdAt: -1 }).lean(),
      SubscriptionPlan.find({ subscriberRole: 'owner' }).sort('displayOrder').catch(() => []),
      SubscriptionPlan.find({ subscriberRole: 'vendor' }).sort('displayOrder').catch(() => [])
    ]);

    res.json({
      success: true,
      streams: snap.streams,
      kpis: snap.kpis,
      monthlySeries: snap.monthlySeries,
      ledgerRows: snap.ledgerRows,
      subscriptionsInPeriod: subscriptions,
      activeSubscriptions: activeSubs,
      subscriptionCoupons: subCoupons,
      subscriptionPlans: { venue: venuePlans, vendor: vendorPlans },
      slabRules: {
        venueCostSlabsEnabled: platformSettings.venueCostSlabsEnabled,
        venueCostSlabs: platformSettings.venueCostSlabs,
        venueOwnerCostSlabsEnabled: platformSettings.venueOwnerCostSlabsEnabled,
        venueOwnerCostSlabs: platformSettings.venueOwnerCostSlabs,
        serviceCostSlabsEnabled: platformSettings.serviceCostSlabsEnabled,
        serviceCostSlabs: platformSettings.serviceCostSlabs,
        serviceVendorCostSlabsEnabled: platformSettings.serviceVendorCostSlabsEnabled,
        serviceVendorCostSlabs: platformSettings.serviceVendorCostSlabs
      }
    });
  } catch (err) {
    console.error('[FINANCE] Revenue error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
};

// Admin Subscription Manual Override (Grant / Extend / Waive / IncludeInRevenue Toggle)
exports.overrideSubscription = async (req, res) => {
  try {
    const { action, extendDays, includeInRevenue, adminNote } = req.body;
    if (!adminNote || !String(adminNote).trim()) {
      return res.status(400).json({ success: false, message: 'Mandatory admin note is required for subscription override.' });
    }
    const sub = await Subscription.findById(req.params.id);
    if (!sub) return res.status(404).json({ success: false, message: 'Subscription not found' });

    const prev = { status: sub.status, expiryDate: sub.expiryDate, includeInRevenue: sub.includeInRevenue, amount: sub.amount };
    if (action === 'extend' && Number(extendDays) > 0) {
      const base = sub.expiryDate && new Date(sub.expiryDate) > new Date() ? new Date(sub.expiryDate) : new Date();
      sub.expiryDate = new Date(base.getTime() + Number(extendDays) * 86400000);
      sub.status = 'active';
    } else if (action === 'waive') {
      sub.amount = 0;
      sub.taxAmount = 0;
      sub.totalAmount = 0;
      sub.paymentStatus = 'free';
      sub.includeInRevenue = false;
    } else if (action === 'suspend') {
      sub.status = 'cancelled';
    } else if (action === 'reactivate') {
      sub.status = 'active';
    }
    if (includeInRevenue !== undefined) {
      sub.includeInRevenue = Boolean(includeInRevenue);
    }
    sub.manualGrantReason = String(adminNote).trim();
    sub.adminNote = String(adminNote).trim();
    await sub.save();

    await writeFinanceAudit({
      req,
      category: 'SUBSCRIPTION',
      action: `SUBSCRIPTION_OVERRIDE_${String(action || 'UPDATE').toUpperCase()}`,
      targetType: 'Subscription',
      targetId: sub._id,
      targetName: sub.subscriptionId,
      previousState: prev,
      newState: { status: sub.status, expiryDate: sub.expiryDate, includeInRevenue: sub.includeInRevenue, amount: sub.amount },
      reason: String(adminNote).trim()
    });

    res.json({ success: true, message: 'Subscription updated with audit log', subscription: sub });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// 3. Partner Payouts (CVP 3-Year Bond + Ambassador Management + Attribution Audit + Overrides)
exports.getPartnerPayouts = async (req, res) => {
  try {
    const snap = await loadFinanceSnapshot(req.query);
    const { cityPartners, ambProfiles, ambRewards, cvpLedgerEntries, ruleConfig } = snap.raw;

    const now = new Date();
    const currentMonthKey = getMonthKey(now);

    const cvpRows = cityPartners
      .filter((cp) => matchesCommonFilters({ category: 'CVP Partner', source: 'cvp', state: cp.state || '', city: cp.city || '' }, req.query))
      .map((cp) => {
        const start = cp.bondStartDate || cp.activatedAt || cp.createdAt;
        let end = cp.bondEndDate ? new Date(cp.bondEndDate) : null;
        if (!end && start) {
          end = new Date(start);
          end.setFullYear(end.getFullYear() + Number(cp.bondYears || 3));
        }
        const credits = cvpLedgerEntries
          .filter((l) => String(l.cityPartner?._id || l.cityPartner) === String(cp._id) && l.direction === 'credit' && l.status !== 'cancelled')
          .reduce((s, l) => s + Number(l.amount || 0), 0);
        const debitsPaid = cvpLedgerEntries
          .filter((l) => String(l.cityPartner?._id || l.cityPartner) === String(cp._id) && l.direction === 'debit' && l.status === 'paid')
          .reduce((s, l) => s + Number(l.amount || 0), 0);

        return {
          _id: cp._id,
          partnerId: cp.partnerId,
          name: cp.user?.name || cp.organizationName || cp.partnerId,
          email: cp.user?.email || '',
          city: cp.city,
          state: cp.state,
          tier: cp.tier,
          status: cp.status,
          listingPayoutEnabled: Boolean(cp.listingPayoutEnabled),
          bondYears: cp.bondYears || 3,
          bondStartDate: start,
          bondEndDate: end,
          bondActive: isCvpBondActive(cp, now),
          bookingSharePercent: cp.bookingSharePercent ?? 30,
          subscriptionSharePercent: cp.subscriptionSharePercent ?? 20,
          depositAmount: cp.depositAmount || 0,
          depositStatus: cp.depositStatus || 'pending',
          partnerFeeAmount: cp.partnerFeeAmount || 0,
          partnerFeeStatus: cp.partnerFeeStatus || 'pending',
          partnerFeeIncludeInRevenue: cp.partnerFeeIncludeInRevenue !== false,
          periodEarnings: round2(credits),
          periodPaid: round2(debitsPaid)
        };
      });

    const filteredAmbProfiles = ambProfiles.filter((ap) =>
      matchesCommonFilters({
        category: 'Venue',
        source: 'ambassador',
        state: ap.addressDetails?.state || ap.user?.state || '',
        city: ap.addressDetails?.city || ap.user?.city || ''
      }, req.query)
    );
    const monthStart = parseDateBounds({ monthKey: currentMonthKey }).start;
    const ambUserIds = filteredAmbProfiles.map((ap) => ap.user?._id).filter(Boolean);
    const monthlyVenueCountsAgg = ambUserIds.length
      ? await Venue.aggregate([
          { $match: { ambassador: { $in: ambUserIds }, status: 'approved', createdAt: { $gte: monthStart } } },
          { $group: { _id: '$ambassador', count: { $sum: 1 } } }
        ])
      : [];
    const monthlyCountMap = new Map(monthlyVenueCountsAgg.map((x) => [String(x._id), x.count]));

    const ambRows = filteredAmbProfiles.map((ap) => {
      const uid = String(ap.user?._id || ap.user);
      const userRewards = ambRewards.filter((r) => String(r.ambassador?._id || r.ambassador) === uid && r.status !== 'cancelled');
      const listingCountMonth = monthlyCountMap.get(uid) || 0;
      const unlockedMonths = ap.unlockedProgram1Months || [];
      const targetMetThisMonth = listingCountMonth >= (ruleConfig.ambassadorMonthlyTarget || 100) || unlockedMonths.includes(currentMonthKey);

      return {
        _id: ap._id,
        userId: uid,
        ambassadorId: ap.ambassadorId,
        name: ap.user?.name || ap.personalInfo?.fullName || 'Ambassador',
        email: ap.user?.email || '',
        city: ap.addressDetails?.city || ap.user?.city || '',
        state: ap.addressDetails?.state || ap.user?.state || '',
        royaltyProgram: ap.royaltyProgram || 'program_1',
        currentMonthKey,
        monthlyApprovedCount: listingCountMonth,
        monthlyTarget: ruleConfig.ambassadorMonthlyTarget || 100,
        targetMetThisMonth,
        unlockedMonths,
        targetOverrideMonths: ap.targetOverrideMonths || [],
        listingFeesPeriod: round2(userRewards.filter((r) => ['listing_reward', 'reel_bonus'].includes(r.rewardType)).reduce((s, r) => s + Number(r.amount || 0), 0)),
        rewardSharePeriod: round2(userRewards.filter((r) => r.rewardType === 'booking_revenue_share').reduce((s, r) => s + Number(r.amount || 0), 0)),
        walletBalance: round2(ap.walletBalance || 0)
      };
    });

    // Attribution Audit rows (recent venues + services showing onboarded_by)
    const [recentVenues, recentServices] = await Promise.all([
      Venue.find({}).select('businessName location venueType status isVerified cityPartner ambassador listingSource createdAt').populate('cityPartner', 'partnerId city').populate('ambassador', 'name referralCode').sort({ createdAt: -1 }).limit(50).lean(),
      VendorService.find({}).select('title category city state status isVerified cityPartner createdAt').populate('cityPartner', 'partnerId city').sort({ createdAt: -1 }).limit(30).lean()
    ]);

    const attributionAudit = [
      ...recentVenues.map((v) => ({
        _id: String(v._id),
        entityType: 'Venue',
        name: v.businessName,
        city: v.location?.city || '',
        state: v.location?.state || '',
        category: v.venueType || '',
        onboardedBy: v.cityPartner ? `CVP (${v.cityPartner.partnerId})` : (v.ambassador ? `Ambassador (${v.ambassador.name})` : 'Direct (0% Partner Payout)'),
        sourceKey: resolveOnboardedBy(v),
        onboardedAt: v.createdAt,
        payoutEligible: v.status === 'approved' && (v.cityPartner || v.ambassador) ? 'Eligible' : (v.status === 'approved' ? 'Direct (No Payout)' : 'Pending Verification')
      })),
      ...recentServices.map((s) => ({
        _id: String(s._id),
        entityType: 'Vendor Service',
        name: s.title,
        city: s.city || '',
        state: s.state || '',
        category: s.category || '',
        onboardedBy: s.cityPartner ? `CVP (${s.cityPartner.partnerId})` : 'Direct (0% Partner Payout)',
        sourceKey: s.cityPartner ? 'cvp' : 'direct',
        onboardedAt: s.createdAt,
        payoutEligible: s.status === 'approved' && s.cityPartner ? 'Eligible' : (s.status === 'approved' ? 'Direct (No Payout)' : 'Pending Verification')
      }))
    ]
      .filter((a) => matchesCommonFilters({ category: a.category, source: a.sourceKey, state: a.state, city: a.city }, req.query))
      .sort((a, b) => new Date(b.onboardedAt) - new Date(a.onboardedAt));

    res.json({
      success: true,
      summary: snap.partnerBreakdown,
      cvpPartners: cvpRows,
      ambassadors: ambRows,
      attributionAudit
    });
  } catch (err) {
    console.error('[FINANCE] Partner payouts error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.overrideAmbassadorPayout = async (req, res) => {
  try {
    const { action, monthKey, adjustmentAmount, reasonCode, note } = req.body;
    if (!note || !String(note).trim()) {
      return res.status(400).json({ success: false, message: 'Mandatory admin note is required for any partner override.' });
    }
    const profile = await AmbassadorProfile.findById(req.params.profileId);
    if (!profile) return res.status(404).json({ success: false, message: 'Ambassador profile not found' });

    const prev = {
      unlockedProgram1Months: [...(profile.unlockedProgram1Months || [])],
      walletBalance: profile.walletBalance || 0
    };

    if (action === 'unlock_month') {
      const mk = monthKey || getMonthKey();
      const set = new Set(profile.unlockedProgram1Months || []);
      set.add(mk);
      profile.unlockedProgram1Months = Array.from(set);
      profile.profitShareUnlocked = true;
      profile.targetOverrideMonths = [
        ...(profile.targetOverrideMonths || []),
        { monthKey: mk, reasonCode: reasonCode || 'MANUAL_TARGET_MET', note: String(note).trim(), overriddenBy: req.user._id, overriddenAt: new Date() }
      ];
    } else if (action === 'adjust_wallet' && Number(adjustmentAmount) !== 0) {
      const delta = Number(adjustmentAmount);
      profile.walletBalance = Math.max(0, round2((profile.walletBalance || 0) + delta));
      if (delta > 0) profile.totalEarnings = round2((profile.totalEarnings || 0) + delta);
      await AmbassadorReward.create({
        ambassador: profile.user,
        profile: profile._id,
        rewardType: 'monthly_award',
        amount: delta,
        description: `Admin Payout Adjustment (${reasonCode || 'ADJUSTMENT'}): ${String(note).trim()}`,
        status: 'credited'
      });
    } else {
      return res.status(400).json({ success: false, message: 'Invalid override action or amount.' });
    }

    await profile.save({ validateBeforeSave: false });
    await writeFinanceAudit({
      req,
      category: 'FINANCE',
      action: `AMBASSADOR_${String(action).toUpperCase()}`,
      targetType: 'AmbassadorProfile',
      targetId: profile._id,
      targetName: profile.ambassadorId,
      previousState: prev,
      newState: { unlockedProgram1Months: profile.unlockedProgram1Months, walletBalance: profile.walletBalance },
      reason: `${reasonCode || 'OVERRIDE'}: ${String(note).trim()}`
    });

    res.json({ success: true, message: 'Ambassador override applied & audited.', profile });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// 4. Expenses (Approvals, Attachments, Recurring, Budgets)
exports.getExpensesOverview = async (req, res) => {
  try {
    const snap = await loadFinanceSnapshot(req.query);
    const monthKey = req.query.monthKey || getMonthKey();
    const [budgets, heads] = await Promise.all([
      ExpenseBudget.find({ monthKey }).lean(),
      ExpenseHead.find({}).sort('name').lean()
    ]);

    const budgetMap = new Map(budgets.map((b) => [b.head, b]));
    const budgetComparison = STANDARD_EXPENSE_CATEGORIES.map((cat) => {
      const actual = round2(snap.expensesByCategory[cat] || 0);
      const b = budgetMap.get(cat);
      const budgetAmt = Number(b?.budgetAmount || 0);
      return {
        head: cat,
        budgetAmount: budgetAmt,
        actualAmount: actual,
        variance: round2(budgetAmt - actual),
        notes: b?.notes || ''
      };
    });

    const byVendorMap = {};
    for (const ex of snap.raw.expenses) {
      const vName = ex.vendorName || 'Unspecified Vendor';
      byVendorMap[vName] = (byVendorMap[vName] || 0) + Number(ex.amount || 0);
    }
    const topVendors = Object.entries(byVendorMap)
      .map(([vendorName, total]) => ({ vendorName, total: round2(total) }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 10);

    res.json({
      success: true,
      standardCategories: STANDARD_EXPENSE_CATEGORIES,
      heads,
      expenses: snap.raw.expenses,
      expensesByCategory: snap.expensesByCategory,
      budgetComparison,
      topVendors,
      monthKey,
      largeExpenseApprovalThreshold: snap.raw.ruleConfig.largeExpenseApprovalThreshold || 25000
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.createFinanceExpense = async (req, res) => {
  try {
    const {
      head, subHead, vendorName, paymentMode, invoiceNo, referenceNo,
      gstAmount, tdsDeducted, amount, remark, expenseDate, attachmentUrl,
      isRecurring, recurringFrequency
    } = req.body;
    if (!head?.trim() || !amount || Number(amount) <= 0) {
      return res.status(400).json({ success: false, message: 'Category (head) and positive amount are required.' });
    }
    const ruleCfg = await FinanceRuleConfig.getConfig();
    const numAmount = Number(amount);
    const needsApproval = numAmount > Number(ruleCfg.largeExpenseApprovalThreshold || 25000);
    const expDate = expenseDate ? new Date(expenseDate) : new Date();
    let nextRunDate = null;
    if (isRecurring && recurringFrequency) {
      nextRunDate = new Date(expDate);
      if (recurringFrequency === 'monthly') nextRunDate.setMonth(nextRunDate.getMonth() + 1);
      else if (recurringFrequency === 'quarterly') nextRunDate.setMonth(nextRunDate.getMonth() + 3);
      else if (recurringFrequency === 'yearly') nextRunDate.setFullYear(nextRunDate.getFullYear() + 1);
    }

    const doc = await Expense.create({
      head: head.trim(),
      subHead: (subHead || '').trim(),
      vendorName: (vendorName || '').trim(),
      paymentMode: paymentMode || 'UPI',
      invoiceNo: (invoiceNo || '').trim(),
      referenceNo: (referenceNo || '').trim(),
      gstAmount: Number(gstAmount || 0),
      tdsDeducted: Number(tdsDeducted || 0),
      amount: numAmount,
      remark: (remark || '').trim(),
      expenseDate: expDate,
      attachmentUrl: (attachmentUrl || '').trim(),
      approvalStatus: needsApproval ? 'pending' : 'approved',
      approvedBy: needsApproval ? null : req.user._id,
      approvedAt: needsApproval ? null : new Date(),
      isRecurring: Boolean(isRecurring),
      recurringFrequency: isRecurring ? (recurringFrequency || 'monthly') : '',
      nextRunDate,
      createdBy: req.user._id
    });

    await ExpenseHead.updateOne(
      { name: head.trim() },
      { $setOnInsert: { name: head.trim() }, ...(subHead?.trim() ? { $addToSet: { subHeads: subHead.trim() } } : {}) },
      { upsert: true }
    ).catch(() => {});

    await writeFinanceAudit({
      req,
      category: 'FINANCE',
      action: 'EXPENSE_CREATED',
      targetType: 'Expense',
      targetId: doc._id,
      targetName: `${doc.head} — ₹${doc.amount}`,
      newState: { amount: doc.amount, approvalStatus: doc.approvalStatus, isRecurring: doc.isRecurring }
    });

    res.status(201).json({
      success: true,
      message: needsApproval ? 'Large expense submitted for approval' : 'Expense recorded',
      expense: doc
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.approveExpense = async (req, res) => {
  try {
    const { decision = 'approved' } = req.body;
    const exp = await Expense.findById(req.params.id);
    if (!exp) return res.status(404).json({ success: false, message: 'Expense not found' });
    const prev = exp.approvalStatus;
    exp.approvalStatus = decision === 'rejected' ? 'rejected' : 'approved';
    exp.approvedBy = req.user._id;
    exp.approvedAt = new Date();
    await exp.save();
    await writeFinanceAudit({
      req,
      category: 'FINANCE',
      action: `EXPENSE_${exp.approvalStatus.toUpperCase()}`,
      targetType: 'Expense',
      targetId: exp._id,
      targetName: `${exp.head} — ₹${exp.amount}`,
      previousState: { approvalStatus: prev },
      newState: { approvalStatus: exp.approvalStatus }
    });
    res.json({ success: true, expense: exp });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.saveExpenseBudget = async (req, res) => {
  try {
    const { monthKey, head, budgetAmount, notes } = req.body;
    if (!monthKey || !head) return res.status(400).json({ success: false, message: 'monthKey and head required' });
    const doc = await ExpenseBudget.findOneAndUpdate(
      { monthKey, head },
      { $set: { budgetAmount: Math.max(0, Number(budgetAmount || 0)), notes: notes || '', updatedBy: req.user._id } },
      { upsert: true, new: true }
    );
    res.json({ success: true, budget: doc });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// 5. Liabilities + Aging + Idempotent Payouts + >50,000 Secondary Approval
exports.getLiabilitiesOverview = async (req, res) => {
  try {
    const snap = await loadFinanceSnapshot(req.query);
    const ruleCfg = snap.raw.ruleConfig;
    const threshold = Number(ruleCfg.secondaryApprovalThreshold || 50000);

    const [wdPending, ambPending, cvpPending, depositsHeld] = await Promise.all([
      WithdrawalRequest.find({ status: { $in: ['pending', 'approved'] } }).populate('user', 'name email phone role').sort({ createdAt: 1 }).lean(),
      AmbassadorPayout.find({ status: { $in: ['pending', 'processing'] } }).populate('ambassador', 'name email phone').populate('profile', 'ambassadorId').sort({ createdAt: 1 }).lean(),
      CityPartnerLedger.find({ direction: 'debit', sourceType: 'payout_debit', status: 'requested' }).populate('cityPartner', 'partnerId city state depositAmount').populate('partnerUser', 'name email phone').sort({ createdAt: 1 }).lean(),
      CityPartner.find({ depositStatus: 'received' }).populate('user', 'name email phone').lean()
    ]);

    const payoutQueue = [
      ...wdPending.map((w) => ({
        _id: String(w._id),
        kind: 'withdrawal_request',
        category: w.role === 'vendor' ? 'Vendor Payout' : 'Venue Payout',
        partyName: w.user?.name || 'Partner',
        reference: w.requestNumber,
        amount: Number(w.amount || 0),
        status: w.status,
        workflowStatus: w.payoutWorkflowStatus || 'created',
        requiresSecondaryApproval: Number(w.amount || 0) > threshold || Boolean(w.requiresSecondaryApproval),
        secondaryApproved: Boolean(w.secondaryApprovedAt),
        isOnHold: Boolean(w.isOnHold),
        holdReason: w.holdReason || '',
        offsetAmount: Number(w.offsetAmount || 0),
        idempotencyKey: w.idempotencyKey || '',
        createdAt: w.createdAt,
        agingBucket: getAgingBucket(w.createdAt)
      })),
      ...ambPending.map((a) => ({
        _id: String(a._id),
        kind: 'ambassador_payout',
        category: 'Ambassador Payout',
        partyName: a.ambassador?.name || a.profile?.ambassadorId || 'Ambassador',
        reference: a.payoutNumber,
        amount: Number(a.amount || 0),
        status: a.status,
        workflowStatus: a.payoutWorkflowStatus || 'created',
        requiresSecondaryApproval: Number(a.amount || 0) > threshold || Boolean(a.requiresSecondaryApproval),
        secondaryApproved: Boolean(a.secondaryApprovedAt),
        isOnHold: Boolean(a.isOnHold),
        holdReason: a.holdReason || '',
        offsetAmount: Number(a.offsetAmount || 0),
        idempotencyKey: a.idempotencyKey || '',
        createdAt: a.createdAt,
        agingBucket: getAgingBucket(a.createdAt)
      })),
      ...cvpPending.map((c) => ({
        _id: String(c._id),
        kind: 'cvp_payout',
        category: 'CVP Payout',
        partyName: `${c.partnerUser?.name || c.cityPartner?.partnerId} (${c.cityPartner?.city || ''})`,
        reference: String(c._id).slice(-8).toUpperCase(),
        amount: Number(c.amount || 0),
        status: c.status,
        workflowStatus: c.payoutWorkflowStatus || 'created',
        requiresSecondaryApproval: Number(c.amount || 0) > threshold || Boolean(c.requiresSecondaryApproval),
        secondaryApproved: Boolean(c.secondaryApprovedAt),
        isOnHold: Boolean(c.isOnHold),
        holdReason: c.holdReason || '',
        offsetAmount: Number(c.offsetAmount || 0),
        idempotencyKey: c.idempotencyKey || '',
        createdAt: c.createdAt,
        agingBucket: getAgingBucket(c.createdAt)
      }))
    ].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));

    const agingSummary = { '0-7': 0, '8-15': 0, '16-30': 0, '30+': 0 };
    for (const p of payoutQueue) {
      agingSummary[p.agingBucket] = round2((agingSummary[p.agingBucket] || 0) + p.amount);
    }

    res.json({
      success: true,
      buckets: snap.liabilityBuckets,
      agingSummary,
      secondaryApprovalThreshold: threshold,
      payoutQueue,
      refundableDeposits: depositsHeld.map((d) => ({
        _id: d._id,
        partnerId: d.partnerId,
        name: d.user?.name || d.organizationName,
        city: d.city,
        depositAmount: d.depositAmount,
        depositStatus: d.depositStatus,
        bondStartDate: d.bondStartDate || d.activatedAt,
        bondEndDate: d.bondEndDate
      }))
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.executePayoutAction = async (req, res) => {
  try {
    const { kind, id, action, idempotencyKey, transactionRef, holdReason, offsetAmount } = req.body;
    const ruleCfg = await FinanceRuleConfig.getConfig();
    const threshold = Number(ruleCfg.secondaryApprovalThreshold || 50000);

    let Model = null;
    if (kind === 'withdrawal_request') Model = WithdrawalRequest;
    else if (kind === 'ambassador_payout') Model = AmbassadorPayout;
    else if (kind === 'cvp_payout') Model = CityPartnerLedger;
    else return res.status(400).json({ success: false, message: 'Invalid payout kind' });

    const doc = await Model.findById(id);
    if (!doc) return res.status(404).json({ success: false, message: 'Payout item not found' });

    const amt = Number(doc.amount || 0);
    if (action === 'secondary_approve') {
      doc.secondaryApprovedBy = req.user._id;
      doc.secondaryApprovedAt = new Date();
      await doc.save();
      await writeFinanceAudit({ req, category: 'FINANCE', action: 'PAYOUT_SECONDARY_APPROVED', targetType: kind, targetId: id, reason: `Approved amount ₹${amt}` });
      return res.json({ success: true, message: 'Secondary approval recorded', doc });
    }

    if (action === 'hold' || action === 'release') {
      doc.isOnHold = action === 'hold';
      doc.holdReason = action === 'hold' ? String(holdReason || 'Dispute / Verification hold').trim() : '';
      doc.payoutWorkflowStatus = action === 'hold' ? 'manual_review' : 'created';
      await doc.save();
      await writeFinanceAudit({ req, category: 'FINANCE', action: action === 'hold' ? 'PAYOUT_HELD' : 'PAYOUT_RELEASED', targetType: kind, targetId: id, reason: doc.holdReason || 'Released' });
      return res.json({ success: true, message: action === 'hold' ? 'Payout placed on hold' : 'Payout hold released', doc });
    }

    if (action === 'disburse') {
      if (doc.isOnHold) return res.status(400).json({ success: false, message: `Payout is on hold: ${doc.holdReason}` });
      if (amt > threshold && !doc.secondaryApprovedAt) {
        return res.status(400).json({ success: false, message: `Secondary approval required for payouts above ₹${threshold.toLocaleString('en-IN')}.` });
      }
      if (idempotencyKey && doc.idempotencyKey && doc.idempotencyKey === idempotencyKey && doc.payoutWorkflowStatus === 'disbursed') {
        return res.json({ success: true, idempotentReplay: true, message: 'Already disbursed for this idempotency key.', doc });
      }
      const ref = String(transactionRef || `UTR-${Date.now()}`).trim();
      doc.idempotencyKey = idempotencyKey || `IDEM-${kind}-${id}`;
      doc.payoutWorkflowStatus = 'disbursed';
      if (offsetAmount !== undefined) doc.offsetAmount = Math.max(0, Number(offsetAmount));
      if (kind === 'withdrawal_request') {
        doc.status = 'paid';
        doc.transactionRef = ref;
        doc.processedBy = req.user._id;
        doc.processedAt = new Date();
      } else if (kind === 'ambassador_payout') {
        doc.status = 'completed';
        doc.transactionReference = ref;
        doc.processedBy = req.user._id;
        doc.processedAt = new Date();
      } else {
        doc.status = 'paid';
        doc.payoutTransactionRef = ref;
        doc.payoutPaidAt = new Date();
      }
      await doc.save();
      await writeFinanceAudit({ req, category: 'FINANCE', action: 'PAYOUT_DISBURSED', targetType: kind, targetId: id, newState: { ref, idempotencyKey: doc.idempotencyKey, amount: amt } });
      return res.json({ success: true, message: 'Payout disbursed cleanly', doc });
    }

    res.status(400).json({ success: false, message: 'Unknown payout action' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// 6. P&L Statement
exports.getPnL = async (req, res) => {
  try {
    const snap = await loadFinanceSnapshot(req.query);
    const { ruleConfig } = snap.raw;
    const bookingLedgerCount = snap.ledgerRows.filter((r) => r.recordType === 'venue_booking' || r.recordType === 'service_booking').length;
    const txCount = bookingLedgerCount || snap.ledgerRows.length;
    res.json({
      success: true,
      waterfall: {
        gmv: snap.kpis.gmv,
        discountsAndRefunds: round2(snap.kpis.discountsTotal + snap.kpis.refundsTotal),
        netGmv: snap.kpis.netGmv,
        platformFeesTotal: round2(snap.streams.venueBookingPlatformFee + snap.streams.vendorBookingPlatformFee),
        commissionsSlabTotal: round2(snap.streams.venueBookingCommission + snap.streams.vendorBookingCommission),
        subscriptionsTotal: round2(snap.streams.venueSubscription + snap.streams.vendorSubscription),
        cvpPartnerFeesTotal: snap.streams.cvpPartnerFees,
        grossRevenue: snap.kpis.grossRevenue,
        partnerPayouts: snap.kpis.partnerPayouts,
        netRevenue: snap.kpis.netRevenue,
        operatingExpenses: snap.kpis.operatingExpenses,
        ebitda: snap.kpis.ebitda
      },
      expensesByCategory: snap.expensesByCategory,
      monthlySeries: snap.monthlySeries,
      projectedVsActual: {
        projectedRevenue: Number(ruleConfig.projectedMonthlyRevenue || 0),
        actualRevenue: snap.kpis.grossRevenue,
        projectedExpenses: Number(ruleConfig.projectedMonthlyExpenses || 0),
        actualExpenses: snap.kpis.operatingExpenses
      },
      unitEconomics: {
        totalTransactions: txCount,
        avgBookingValue: txCount > 0 ? round2(snap.kpis.gmv / txCount) : 0,
        avgGrossRevenuePerTx: txCount > 0 ? round2(snap.kpis.grossRevenue / txCount) : 0,
        avgNetContributionPerTx: txCount > 0 ? round2(snap.kpis.netRevenue / txCount) : 0,
        effectiveTakeRate: snap.kpis.effectiveTakeRate
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// 7. Transactions & Platform Fee Allocation Ledger
exports.getLedger = async (req, res) => {
  try {
    const snap = await loadFinanceSnapshot(req.query);
    const { side = 'all', search = '', page = 1, limit = 50 } = req.query;
    let rows = snap.ledgerRows;
    if (side !== 'all') rows = rows.filter((r) => r.side === side);
    if (search) {
      const q = String(search).toLowerCase();
      rows = rows.filter((r) =>
        `${r.referenceNumber} ${r.title} ${r.customerName} ${r.partnerName} ${r.paymentId} ${r.city}`.toLowerCase().includes(q)
      );
    }
    const total = rows.length;
    const p = Math.max(1, parseInt(page, 10));
    const lim = Math.min(200, Math.max(10, parseInt(limit, 10)));
    const paged = rows.slice((p - 1) * lim, p * lim);

    res.json({
      success: true,
      total,
      page: p,
      pages: Math.ceil(total / lim),
      rows: paged
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// 8. Reconciliation (Razorpay Settlement vs Platform Ledger)
exports.getReconciliation = async (req, res) => {
  try {
    const { status = 'all' } = req.query;
    const q = status !== 'all' ? { status } : {};
    const records = await ReconciliationRecord.find(q).populate('reviewedBy', 'name email').sort({ createdAt: -1 }).limit(300).lean();
    const summary = {
      total: records.length,
      matched: records.filter((r) => r.status === 'matched').length,
      unmatched: records.filter((r) => r.status === 'unmatched').length,
      underReview: records.filter((r) => r.status === 'under_review').length,
      resolved: records.filter((r) => r.status === 'resolved').length
    };
    res.json({ success: true, summary, records });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.runReconciliationMatch = async (req, res) => {
  try {
    const { rows = [], source = 'manual_csv' } = req.body;
    const batchId = `REC-${Date.now()}`;
    const itemsToProcess = Array.isArray(rows) ? rows : [];
    let inputRows = itemsToProcess;

    // If no manual CSV rows passed, auto-pull recent Razorpay payments & compare against ledger
    if (inputRows.length === 0 && process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET) {
      const rzp = new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
      const fetched = await rzp.payments.all({ count: 50 });
      inputRows = (fetched?.items || []).filter((p) => p.status === 'captured' || p.status === 'refunded').map((p) => ({
        paymentId: p.id,
        orderId: p.order_id,
        settlementId: p.acquirer_data?.rrn || '',
        amountPaise: Number(p.amount || 0),
        feePaise: Number(p.fee || 0),
        settledAt: p.created_at ? new Date(p.created_at * 1000) : new Date()
      }));
    }

    const created = [];
    for (const row of inputRows) {
      const pid = String(row.paymentId || row.razorpayPaymentId || '').trim();
      const oid = String(row.orderId || row.razorpayOrderId || '').trim();
      const rzpPaise = row.amountPaise !== undefined ? Number(row.amountPaise) : toPaise(row.amount || 0);
      const feePaise = row.feePaise !== undefined ? Number(row.feePaise) : toPaise(row.fee || 0);

      let entityType = 'unknown';
      let entityId = null;
      let bookingNumber = '';
      let ledgerPaise = 0;

      const [vb, sb, sub] = await Promise.all([
        Booking.findOne({ $or: [...(pid ? [{ 'paymentDetails.razorpay_payment_id': pid }] : []), ...(oid ? [{ 'paymentDetails.razorpay_order_id': oid }] : [])] }).lean(),
        ServiceBooking.findOne({ $or: [...(pid ? [{ 'paymentDetails.razorpay_payment_id': pid }] : []), ...(oid ? [{ 'paymentDetails.razorpay_order_id': oid }] : [])] }).lean(),
        Subscription.findOne({ $or: [...(pid ? [{ 'paymentDetails.razorpay_payment_id': pid }] : []), ...(oid ? [{ 'paymentDetails.razorpay_order_id': oid }] : [])] }).lean()
      ]);

      if (vb) { entityType = 'venue_booking'; entityId = vb._id; bookingNumber = vb.bookingNumber; ledgerPaise = toPaise(vb.amount); }
      else if (sb) { entityType = 'service_booking'; entityId = sb._id; bookingNumber = sb.bookingNumber || ''; ledgerPaise = toPaise(sb.amount); }
      else if (sub) { entityType = 'subscription'; entityId = sub._id; bookingNumber = sub.subscriptionId; ledgerPaise = toPaise(sub.totalAmount || sub.amount); }

      const existingDup = pid ? await ReconciliationRecord.countDocuments({ razorpayPaymentId: pid }) : 0;
      const variancePaise = rzpPaise - ledgerPaise;
      let status = 'matched';
      let discrepancyType = 'none';
      if (!entityId) {
        status = 'unmatched';
        discrepancyType = 'missing_ledger';
      } else if (existingDup > 0) {
        status = 'under_review';
        discrepancyType = 'duplicate';
      } else if (Math.abs(variancePaise) > 100) { // > ₹1 variance
        status = 'unmatched';
        discrepancyType = 'amount_mismatch';
      }

      const rec = await ReconciliationRecord.create({
        batchId,
        source: itemsToProcess.length > 0 ? source : 'razorpay_api',
        settlementId: String(row.settlementId || ''),
        razorpayPaymentId: pid,
        razorpayOrderId: oid,
        bookingNumber,
        entityType,
        entityId,
        razorpayAmountPaise: rzpPaise,
        gatewayFeePaise: feePaise,
        ledgerAmountPaise: ledgerPaise,
        variancePaise,
        status,
        discrepancyType,
        settledAt: row.settledAt ? new Date(row.settledAt) : new Date()
      });
      created.push(rec);
    }

    await writeFinanceAudit({ req, category: 'RECONCILIATION', action: 'RECONCILIATION_RUN', targetType: 'ReconciliationBatch', targetId: batchId, details: { count: created.length } });
    res.json({ success: true, batchId, count: created.length, records: created });
  } catch (err) {
    console.error('[FINANCE] Reconciliation error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.updateReconciliationRecord = async (req, res) => {
  try {
    const { status, note } = req.body;
    const rec = await ReconciliationRecord.findById(req.params.id);
    if (!rec) return res.status(404).json({ success: false, message: 'Record not found' });
    if (status && ['matched', 'unmatched', 'under_review', 'resolved'].includes(status)) rec.status = status;
    if (note !== undefined) rec.note = String(note || '').trim();
    rec.reviewedBy = req.user._id;
    rec.reviewedAt = new Date();
    await rec.save();
    res.json({ success: true, record: rec });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// 9. Disputes & Refunds
exports.getDisputes = async (req, res) => {
  try {
    const disputes = await FinanceDispute.find({}).populate('customerUser', 'name email').populate('partnerUser', 'name email').populate('resolvedBy', 'name email').sort({ createdAt: -1 }).lean();
    res.json({ success: true, disputes });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.createDispute = async (req, res) => {
  try {
    const { bookingType = 'venue', bookingNumber, reason, claimedAmount } = req.body;
    if (!bookingNumber || !reason?.trim()) {
      return res.status(400).json({ success: false, message: 'Booking number and dispute reason are required.' });
    }
    const Model = bookingType === 'service' ? ServiceBooking : Booking;
    let query = Model.findOne({ bookingNumber: String(bookingNumber).trim() });
    if (bookingType !== 'service') query = query.populate('venue', 'owner');
    const booking = await query.lean();
    if (!booking) return res.status(404).json({ success: false, message: `Booking ${bookingNumber} not found` });

    const doc = await FinanceDispute.create({
      bookingType,
      bookingId: booking._id,
      bookingNumber: booking.bookingNumber,
      customerUser: booking.customer || null,
      partnerUser: bookingType === 'service' ? (booking.vendor || null) : (booking.venue?.owner || null),
      raisedByRole: 'admin',
      reason: String(reason).trim(),
      claimedAmount: Number(claimedAmount || booking.amount || 0),
      status: 'open',
      adminNotes: [{ note: `Dispute opened: ${String(reason).trim()}`, action: 'open', statusAfter: 'open', by: req.user._id, byName: req.user.name }]
    });

    await writeFinanceAudit({ req, category: 'DISPUTE', action: 'DISPUTE_OPENED', targetType: 'FinanceDispute', targetId: doc._id, targetName: doc.disputeNumber, reason: doc.reason });
    res.status(201).json({ success: true, dispute: doc });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.resolveDispute = async (req, res) => {
  try {
    const { status, resolutionAction, resolvedRefundAmount, resolvedReleaseAmount, partnerPayoutOffset, adminNote } = req.body;
    if (!adminNote || !String(adminNote).trim()) {
      return res.status(400).json({ success: false, message: 'Mandatory admin note is required for every dispute action.' });
    }
    const dispute = await FinanceDispute.findById(req.params.id);
    if (!dispute) return res.status(404).json({ success: false, message: 'Dispute not found' });

    const prevStatus = dispute.status;
    if (status && ['open', 'under_review', 'resolved', 'closed'].includes(status)) dispute.status = status;
    if (resolutionAction && ['none', 'full_refund', 'partial_refund', 'release_to_venue', 'split'].includes(resolutionAction)) {
      dispute.resolutionAction = resolutionAction;
    }
    if (resolvedRefundAmount !== undefined) dispute.resolvedRefundAmount = Math.max(0, Number(resolvedRefundAmount));
    if (resolvedReleaseAmount !== undefined) dispute.resolvedReleaseAmount = Math.max(0, Number(resolvedReleaseAmount));
    if (partnerPayoutOffset !== undefined) dispute.partnerPayoutOffset = Math.max(0, Number(partnerPayoutOffset));
    dispute.mandatoryNote = String(adminNote).trim();
    dispute.adminNotes.push({
      note: String(adminNote).trim(),
      action: dispute.resolutionAction,
      statusAfter: dispute.status,
      by: req.user._id,
      byName: req.user.name || 'Admin',
      at: new Date()
    });
    if (dispute.status === 'resolved' || dispute.status === 'closed') {
      dispute.resolvedBy = req.user._id;
      dispute.resolvedAt = new Date();
    }
    await dispute.save();

    await writeFinanceAudit({
      req,
      category: 'DISPUTE',
      action: `DISPUTE_${dispute.status.toUpperCase()}`,
      targetType: 'FinanceDispute',
      targetId: dispute._id,
      targetName: dispute.disputeNumber,
      previousState: { status: prevStatus },
      newState: { status: dispute.status, resolutionAction: dispute.resolutionAction, resolvedRefundAmount: dispute.resolvedRefundAmount, partnerPayoutOffset: dispute.partnerPayoutOffset },
      reason: String(adminNote).trim()
    });

    res.json({ success: true, message: 'Dispute updated', dispute });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// 10. Reports (All 9 Exportable Reports)
exports.getFinanceReports = async (req, res) => {
  try {
    const snap = await loadFinanceSnapshot(req.query);
    const { subscriptions, expenses, cityPartners, ruleConfig } = snap.raw;

    const paidSubs = subscriptions.filter((s) => s.paymentStatus === 'paid' && s.includeInRevenue !== false);
    const mrr = round2(paidSubs.reduce((sum, s) => {
      const amt = Number(s.amount || 0);
      if (s.plan === 'yearly') return sum + amt / 12;
      if (s.plan === 'half_yearly') return sum + amt / 6;
      if (s.plan === 'quarterly') return sum + amt / 3;
      return sum + amt;
    }, 0));

    res.json({
      success: true,
      range: snap.range,
      reports: {
        revenueByStream: snap.monthlySeries,
        revenueBySide: {
          venue: round2(snap.streams.venueBookingPlatformFee + snap.streams.venueBookingCommission + snap.streams.venueSubscription),
          vendor: round2(snap.streams.vendorBookingPlatformFee + snap.streams.vendorBookingCommission + snap.streams.vendorSubscription),
          cvpPartnerFees: snap.streams.cvpPartnerFees
        },
        partnerPayoutSummary: snap.partnerBreakdown,
        expenseByCategory: snap.expensesByCategory,
        liabilityBuckets: snap.liabilityBuckets,
        pnlSummary: {
          gmv: snap.kpis.gmv,
          grossRevenue: snap.kpis.grossRevenue,
          partnerPayouts: snap.kpis.partnerPayouts,
          netRevenue: snap.kpis.netRevenue,
          operatingExpenses: snap.kpis.operatingExpenses,
          ebitda: snap.kpis.ebitda
        },
        subscriptionSummary: {
          totalPaidCount: paidSubs.length,
          totalSubscriptionRevenue: round2(snap.streams.venueSubscription + snap.streams.vendorSubscription),
          estimatedMrr: mrr,
          couponDiscountTotal: round2(paidSubs.reduce((s, x) => s + Number(x.coupon?.discountAmount || 0), 0)),
          nonRevenueAdminGrants: subscriptions.filter((s) => s.includeInRevenue === false).length
        },
        unitEconomics: {
          transactions: snap.ledgerRows.length,
          effectiveTakeRate: snap.kpis.effectiveTakeRate,
          avgNetPerTx: snap.ledgerRows.length ? round2(snap.kpis.netRevenue / snap.ledgerRows.length) : 0
        },
        taxSummary: {
          gstCollected: snap.gstCollected,
          gstInputOnExpenses: round2(expenses.reduce((s, e) => s + Number(e.gstAmount || 0), 0)),
          tdsDeducted: snap.tdsDeducted,
          netGstPayable: round2(Math.max(0, snap.gstCollected - expenses.reduce((s, e) => s + Number(e.gstAmount || 0), 0)))
        }
      },
      ledgerRows: snap.ledgerRows,
      cvpCount: cityPartners.length,
      ruleConfig
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// 11. Settings, Role Permissions & Audit Log
exports.getFinanceSettings = async (req, res) => {
  try {
    const [ruleConfig, platformSettings, auditLogs, staffUsers, venuePlans, vendorPlans] = await Promise.all([
      FinanceRuleConfig.getConfig(),
      PlatformSettings.getSettings(),
      AuditLog.find({ category: { $in: ['FINANCE', 'DISPUTE', 'RECONCILIATION', 'SUBSCRIPTION', 'PAYMENT', 'SETTINGS'] } })
        .sort({ createdAt: -1 })
        .limit(100)
        .lean(),
      User.find({ role: { $in: ['admin', 'subadmin'] } }).select('name email role financeRole permissions isActive').lean(),
      SubscriptionPlan.find({ subscriberRole: 'owner' }).sort('displayOrder').catch(() => []),
      SubscriptionPlan.find({ subscriberRole: 'vendor' }).sort('displayOrder').catch(() => [])
    ]);

    res.json({
      success: true,
      ruleConfig,
      platformSettings,
      subscriptionPlans: { venue: venuePlans, vendor: vendorPlans },
      auditLogs,
      staffUsers
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.updateFinanceSettings = async (req, res) => {
  try {
    const cfg = await FinanceRuleConfig.getConfig();
    const prev = cfg.toObject();
    const allowed = [
      'secondaryApprovalThreshold', 'largeExpenseApprovalThreshold',
      'cvpBondYears', 'cvpBookingSharePct', 'cvpSubscriptionSharePct', 'cvpListingFee',
      'ambassadorListingFee', 'ambassadorReelBonus', 'ambassadorMonthlyTarget', 'ambassadorRoyaltyPct', 'ambassadorRoyaltyMonths',
      'partnerAttributionMode', 'projectedMonthlyRevenue', 'projectedMonthlyExpenses'
    ];
    let hasRuleChanges = false;
    for (const k of allowed) {
      if (req.body[k] !== undefined) {
        cfg[k] = req.body[k];
        hasRuleChanges = true;
      }
    }
    if (hasRuleChanges) {
      cfg.updatedBy = req.user._id;
      await cfg.save();
      await writeFinanceAudit({
        req,
        category: 'FINANCE',
        action: 'FINANCE_RULES_UPDATED',
        targetType: 'FinanceRuleConfig',
        targetId: cfg._id,
        previousState: prev,
        newState: cfg.toObject(),
        reason: String(req.body.auditNote || 'Updated Finance Governance Rules')
      });
    }

    // Optional direct update of Commission & Platform Fee Slabs from Finance UI
    const slabUpdate = req.body.platformSettingsUpdate;
    let updatedPlatformSettings = null;
    if (slabUpdate && typeof slabUpdate === 'object') {
      const ps = await PlatformSettings.getSettings();
      const prevPs = {
        venueCostSlabsEnabled: ps.venueCostSlabsEnabled,
        venueCostSlabs: ps.venueCostSlabs,
        venueOwnerCostSlabsEnabled: ps.venueOwnerCostSlabsEnabled,
        venueOwnerCostSlabs: ps.venueOwnerCostSlabs,
        serviceCostSlabsEnabled: ps.serviceCostSlabsEnabled,
        serviceCostSlabs: ps.serviceCostSlabs,
        serviceVendorCostSlabsEnabled: ps.serviceVendorCostSlabsEnabled,
        serviceVendorCostSlabs: ps.serviceVendorCostSlabs
      };
      const slabFields = [
        'venueCostSlabsEnabled', 'venueCostSlabs',
        'venueOwnerCostSlabsEnabled', 'venueOwnerCostSlabs',
        'serviceCostSlabsEnabled', 'serviceCostSlabs',
        'serviceVendorCostSlabsEnabled', 'serviceVendorCostSlabs'
      ];
      for (const f of slabFields) {
        if (slabUpdate[f] !== undefined) ps[f] = slabUpdate[f];
      }
      ps.updatedBy = req.user._id;
      await ps.save();
      memoryCache.del('public:service-platform-settings');
      updatedPlatformSettings = ps;

      await writeFinanceAudit({
        req,
        category: 'SETTINGS',
        action: 'FINANCE_COMMISSION_RULES_UPDATED',
        targetType: 'PlatformSettings',
        targetId: ps._id,
        targetName: 'Venue & Vendor Fee/Commission Slabs',
        previousState: prevPs,
        newState: {
          venueCostSlabsEnabled: ps.venueCostSlabsEnabled,
          venueCostSlabs: ps.venueCostSlabs,
          venueOwnerCostSlabsEnabled: ps.venueOwnerCostSlabsEnabled,
          venueOwnerCostSlabs: ps.venueOwnerCostSlabs,
          serviceCostSlabsEnabled: ps.serviceCostSlabsEnabled,
          serviceCostSlabs: ps.serviceCostSlabs,
          serviceVendorCostSlabsEnabled: ps.serviceVendorCostSlabsEnabled,
          serviceVendorCostSlabs: ps.serviceVendorCostSlabs
        },
        reason: String(req.body.auditNote || 'Updated Commission & Platform Fee Slabs via Finance')
      });
    }

    res.json({
      success: true,
      message: 'Finance rules updated & logged',
      ruleConfig: cfg,
      ...(updatedPlatformSettings ? { platformSettings: updatedPlatformSettings } : {})
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.updateStaffFinanceRole = async (req, res) => {
  try {
    const { financeRole } = req.body;
    if (!['', 'super_admin', 'finance_compliance', 'operations_support'].includes(financeRole || '')) {
      return res.status(400).json({ success: false, message: 'Invalid Finance role' });
    }
    const targetUser = await User.findById(req.params.userId);
    if (!targetUser) return res.status(404).json({ success: false, message: 'User not found' });

    const prev = targetUser.financeRole || '';
    targetUser.financeRole = financeRole || '';
    if (targetUser.role === 'subadmin' && targetUser.permissions) {
      if (financeRole === 'operations_support' || financeRole === 'finance_compliance' || financeRole === 'super_admin') {
        targetUser.permissions.finance = true;
        targetUser.permissions.expenses = true;
        targetUser.permissions.reports = true;
      }
    }
    await targetUser.save();

    await writeFinanceAudit({
      req,
      category: 'FINANCE',
      action: 'FINANCE_ROLE_ASSIGNED',
      targetType: 'User',
      targetId: targetUser._id,
      targetName: targetUser.email,
      previousState: { financeRole: prev },
      newState: { financeRole: targetUser.financeRole }
    });

    res.json({ success: true, message: 'Finance role updated', user: { _id: targetUser._id, name: targetUser.name, email: targetUser.email, financeRole: targetUser.financeRole } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
