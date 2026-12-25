const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const mongoose = require('mongoose');
const { protect, authorize, checkPermission } = require('../middleware/auth');
const { upload } = require('../middleware/upload');
const { uploadToStorage } = require('../config/storage');
const { encrypt } = require('../utils/encryption');
const { safeDecryptBankDetails } = require('../utils/encryption');
const { CVP_TIERS, normalizeCvpCity, normalizeCvpState, getTierConfig, validateCityForTier, validateApplicantForTier } = require('../config/cvpTiers');
const { getIstMonthKey, getIstMonthBounds } = require('../utils/cvpLedgerService');
const { logAudit, extractClientIp } = require('../utils/auditLogger');
const memoryCache = require('../utils/cache');
const CityPartner = require('../models/CityPartner');
const CityPartnerApplication = require('../models/CityPartnerApplication');
const CityPartnerEnquiry = require('../models/CityPartnerEnquiry');
const CityPartnerLedger = require('../models/CityPartnerLedger');
const User = require('../models/User');
const Venue = require('../models/Venue');
const VendorService = require('../models/VendorService');
const Booking = require('../models/Booking');
const ServiceBooking = require('../models/ServiceBooking');
const Subscription = require('../models/Subscription');
const Counter = require('../models/Counter');

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

async function generateApplicationId() {
  const seq = await Counter.getNextSequence('cvp_app_tmp');
  return `RM-CVP-TMP-${String(seq).padStart(5, '0')}`;
}

async function generatePartnerId() {
  const seq = await Counter.getNextSequence('cvp_partner_id');
  return `RM-CVP-${String(seq).padStart(5, '0')}`;
}

async function generateEnquiryId() {
  const seq = await Counter.getNextSequence('cvp_enquiry_id');
  return `RM-CVP-ENQ-${String(seq).padStart(5, '0')}`;
}

// Upload helper for multipart docs on CVP application
const cvpUploadMiddleware = (req, res, next) => {
  const uploader = upload.fields([
    { name: 'applicantPhoto', maxCount: 1 },
    { name: 'panCard', maxCount: 1 },
    { name: 'identityProof', maxCount: 1 },
    { name: 'businessRegistration', maxCount: 1 },
    { name: 'gstCertificate', maxCount: 1 },
    { name: 'addressProof', maxCount: 1 },
    { name: 'companyProfile', maxCount: 1 },
    { name: 'officePhoto', maxCount: 1 }
  ]);
  uploader(req, res, (err) => {
    if (err) {
      return res.status(400).json({ success: false, message: err.message || 'Document upload error' });
    }
    next();
  });
};

// Resolve logged-in CVP Principal or CVP Executive scope
async function resolveCvpScope(req, res, next) {
  try {
    const role = String(req.user?.role || '').toLowerCase();
    let partner = null;
    let isPrincipal = false;

    if (role === 'city_partner') {
      partner = await CityPartner.findOne({ user: req.user._id });
      isPrincipal = true;
    } else if (role === 'cvp_executive' || role === 'ambassador') {
      if (req.user.assignedCityPartner) {
        partner = await CityPartner.findById(req.user.assignedCityPartner);
      }
      isPrincipal = false;
    }

    if (!partner) {
      return res.status(403).json({
        success: false,
        message: 'City Venue Partner account not linked or not yet activated.'
      });
    }
    if (partner.status !== 'active') {
      return res.status(403).json({
        success: false,
        message: `Your City Venue Partner territory (${partner.city}) is currently ${partner.status}. Please contact RentalMeet Support.`
      });
    }

    req.cvpPartner = partner;
    req.isCvpPrincipal = isPrincipal;
    // Team isolation: Executives only see listings they added; Principal sees ALL listings under their CityPartner ID
    req.cvpListingScope = isPrincipal
      ? { cityPartner: partner._id }
      : { cityPartner: partner._id, cityPartnerExecutive: req.user._id };

    next();
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

// ============================================================================
// 1. PUBLIC CVP ENDPOINTS (NO AUTH REQUIRED)
// ============================================================================

router.get('/tiers', (req, res) => {
  res.json({
    success: true,
    tiers: Object.values(CVP_TIERS)
  });
});

router.get('/check-territory', async (req, res) => {
  try {
    const { state = '', city = '' } = req.query;
    const normCity = normalizeCvpCity(city);
    const normState = normalizeCvpState(state);
    if (!normCity) {
      return res.json({ success: true, available: true, message: 'Select a city to check territory availability.' });
    }

    const query = {
      normalizedCity: normCity,
      status: { $in: ['active', 'pending_activation'] }
    };
    if (normState) query.normalizedState = normState;

    const existingPartner = await CityPartner.findOne(query).select('partnerId tier city state isExclusive').lean();
    const pendingAppsCount = await CityPartnerApplication.countDocuments({
      normalizedPreferredCity: normCity,
      ...(normState ? { normalizedPreferredState: normState } : {}),
      status: { $in: ['submitted', 'under_review', 'docs_verified', 'interview_scheduled', 'loi_sent', 'payment_pending'] }
    });

    if (existingPartner && existingPartner.isExclusive) {
      return res.json({
        success: true,
        available: false,
        occupiedBy: existingPartner.partnerId,
        pendingApplications: pendingAppsCount,
        message: `${existingPartner.city} already has an exclusive City Venue Partner (${existingPartner.partnerId}).`
      });
    }

    return res.json({
      success: true,
      available: true,
      pendingApplications: pendingAppsCount,
      message: `${String(city).trim()} is Available for City Venue Partnership!`
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.post('/apply', cvpUploadMiddleware, async (req, res) => {
  try {
    const b = req.body || {};
    const required = ['tier', 'applicantType', 'fullName', 'mobile', 'email', 'address', 'state', 'city', 'pincode', 'preferredState', 'preferredCity', 'currentOccupation', 'experienceYears', 'motivation', 'investmentTimeline', 'investmentSource', 'proposedTeamSize'];
    const missing = required.filter((k) => !b[k] || !String(b[k]).trim());
    if (missing.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Please fill all required fields: ${missing.join(', ')}`
      });
    }
    if (b.declarationAccepted === false || b.declarationAccepted === 'false') {
      return res.status(400).json({
        success: false,
        message: 'You must accept the declaration before submitting your application.'
      });
    }

    const tierKey = ['tier_1', 'tier_2', 'tier_3'].includes(b.tier) ? b.tier : 'tier_2';
    const applicantCheck = validateApplicantForTier(tierKey, b.applicantType);
    if (!applicantCheck.valid) {
      return res.status(400).json({
        success: false,
        message: applicantCheck.message
      });
    }
    const tierCityCheck = validateCityForTier(tierKey, b.preferredCity, b.preferredState);
    if (!tierCityCheck.valid) {
      return res.status(400).json({
        success: false,
        message: tierCityCheck.message
      });
    }
    const applicationId = await generateApplicationId();

    // Parse sectors if passed as JSON string or comma-separated
    let sectors = [];
    if (Array.isArray(b.sectors)) {
      sectors = b.sectors;
    } else if (typeof b.sectors === 'string' && b.sectors.trim()) {
      try {
        const parsed = JSON.parse(b.sectors);
        sectors = Array.isArray(parsed) ? parsed : [b.sectors];
      } catch {
        sectors = b.sectors.split(',').map((s) => s.trim()).filter(Boolean);
      }
    }

    // Parse or upload documents (supports either multipart files OR JSON pre-uploaded URLs)
    let docsPayload = {};
    if (typeof b.documents === 'string') {
      try { docsPayload = JSON.parse(b.documents); } catch { docsPayload = {}; }
    } else if (b.documents && typeof b.documents === 'object') {
      docsPayload = { ...b.documents };
    }

    if (req.files && typeof req.files === 'object') {
      for (const fieldName of Object.keys(req.files)) {
        const file = req.files[fieldName]?.[0];
        if (!file) continue;
        const result = await uploadToStorage(file.buffer, 'rentalmeet/cvp-applications');
        docsPayload[fieldName] = {
          url: result.secure_url || result.url || '',
          publicId: result.public_id || '',
          fileName: file.originalname || ''
        };
      }
    }

    const appDoc = await CityPartnerApplication.create({
      applicationId,
      tier: tierKey,
      applicantType: b.applicantType,
      fullName: String(b.fullName).trim(),
      organizationName: String(b.organizationName || '').trim(),
      mobile: String(b.mobile).trim(),
      whatsapp: String(b.whatsapp || b.mobile).trim(),
      email: String(b.email).trim().toLowerCase(),
      address: String(b.address).trim(),
      state: String(b.state).trim(),
      city: String(b.city).trim(),
      pincode: String(b.pincode).trim(),
      currentOccupation: String(b.currentOccupation).trim(),
      experienceYears: b.experienceYears,
      sectors,
      motivation: String(b.motivation).trim(),
      preferredState: String(b.preferredState).trim(),
      preferredCity: String(b.preferredCity).trim(),
      normalizedPreferredState: normalizeCvpState(b.preferredState),
      normalizedPreferredCity: normalizeCvpCity(b.preferredCity),
      operatingAreas: String(b.operatingAreas || '').trim(),
      estimatedVenues: b.estimatedVenues || '500-1,000',
      hasLocalContacts: b.hasLocalContacts === true || b.hasLocalContacts === 'true',
      investmentTimeline: b.investmentTimeline,
      investmentSource: b.investmentSource,
      officeSpace: b.officeSpace || 'Owned',
      proposedTeamSize: b.proposedTeamSize,
      startTimeline: b.startTimeline || 'Within 15 days',
      documents: docsPayload,
      declarationAccepted: true,
      status: 'submitted'
    });

    // Link matching lead enquiry (by explicit enquiryId or email/mobile)
    try {
      const enquiryFilter = b.enquiryId
        ? { enquiryId: String(b.enquiryId).trim().toUpperCase() }
        : {
            linkedApplication: null,
            $or: [
              { email: String(b.email).trim().toLowerCase() },
              { mobile: String(b.mobile).trim() }
            ]
          };
      await CityPartnerEnquiry.updateMany(enquiryFilter, {
        $set: { linkedApplication: appDoc._id, status: 'applied' }
      });
    } catch (linkErr) {
      console.warn('[CVP] Enquiry link warning:', linkErr.message);
    }

    res.status(201).json({
      success: true,
      message: `Application submitted successfully! Your Temporary Tracking ID is ${applicationId}. Final CVP ID will be issued after approval.`,
      application: {
        _id: appDoc._id,
        applicationId: appDoc.applicationId,
        tier: appDoc.tier,
        preferredCity: appDoc.preferredCity,
        preferredState: appDoc.preferredState,
        status: appDoc.status,
        createdAt: appDoc.createdAt
      }
    });
  } catch (err) {
    console.error('[CVP] Application submit error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

router.post('/enquiry', async (req, res) => {
  try {
    const b = req.body || {};
    const required = ['fullName', 'mobile', 'email', 'state', 'city'];
    const missing = required.filter((k) => !b[k] || !String(b[k]).trim());
    if (missing.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Please enter Name, Contact Number, Email Id, State Name and City Name.`
      });
    }

    const emailClean = String(b.email).trim().toLowerCase();
    const mobileClean = String(b.mobile).trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailClean)) {
      return res.status(400).json({ success: false, message: 'Please enter a valid Email Id.' });
    }
    if (mobileClean.replace(/\D/g, '').length < 10) {
      return res.status(400).json({ success: false, message: 'Please enter a valid 10-digit Contact Number.' });
    }

    const enquiryId = await generateEnquiryId();
    const sourceAction = b.sourceAction === 'get_details' ? 'get_details' : 'apply_now';

    const enquiry = await CityPartnerEnquiry.create({
      enquiryId,
      fullName: String(b.fullName).trim(),
      mobile: mobileClean,
      email: emailClean,
      state: String(b.state).trim(),
      city: String(b.city).trim(),
      sourceAction,
      status: 'new'
    });

    res.status(201).json({
      success: true,
      enquiry: {
        _id: enquiry._id,
        enquiryId: enquiry.enquiryId,
        fullName: enquiry.fullName,
        mobile: enquiry.mobile,
        email: enquiry.email,
        state: enquiry.state,
        city: enquiry.city,
        sourceAction: enquiry.sourceAction,
        createdAt: enquiry.createdAt
      }
    });
  } catch (err) {
    console.error('[CVP] Enquiry create error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

router.get('/application-status/:applicationId', async (req, res) => {
  try {
    const appId = String(req.params.applicationId || '').trim().toUpperCase();
    let doc = await CityPartnerApplication.findOne({ applicationId: appId })
      .populate('activatedPartner', 'partnerId status city state tier')
      .select('applicationId tier fullName organizationName preferredCity preferredState status adminNotes loiSentAt activatedPartner createdAt updatedAt')
      .lean();

    if (!doc) {
      const partner = await CityPartner.findOne({ partnerId: appId })
        .select('partnerId status city state tier application createdAt updatedAt')
        .lean();
      if (partner) {
        if (partner.application) {
          doc = await CityPartnerApplication.findById(partner.application)
            .select('applicationId tier fullName organizationName preferredCity preferredState status adminNotes loiSentAt createdAt updatedAt')
            .lean();
        }
        if (doc) {
          doc.activatedPartner = {
            _id: partner._id,
            partnerId: partner.partnerId,
            status: partner.status,
            city: partner.city,
            state: partner.state,
            tier: partner.tier
          };
        } else {
          doc = {
            applicationId: partner.partnerId,
            tier: partner.tier,
            fullName: partner.organizationName || partner.partnerId,
            preferredCity: partner.city,
            preferredState: partner.state,
            status: 'approved',
            activatedPartner: {
              _id: partner._id,
              partnerId: partner.partnerId,
              status: partner.status
            },
            createdAt: partner.createdAt,
            updatedAt: partner.updatedAt
          };
        }
      }
    }

    if (!doc) {
      return res.status(404).json({ success: false, message: 'Application or CVP ID not found' });
    }
    res.json({ success: true, application: doc });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ============================================================================
// 2. CITY PARTNER & TEAM PORTAL ROUTES (/api/cvp/*)
// ============================================================================

router.get('/dashboard', protect, authorize('city_partner', 'cvp_executive'), resolveCvpScope, async (req, res) => {
  try {
    const partner = req.cvpPartner;
    const scope = req.cvpListingScope;
    const tierConfig = getTierConfig(partner.tier);
    const { monthStart, monthEnd, monthKey } = getIstMonthBounds();

    const [partnerVenues, partnerServices] = await Promise.all([
      Venue.find(scope).select('_id businessName venueType status isVerified location.city cityPartnerExecutive createdAt').lean(),
      VendorService.find(scope).select('_id title category status isVerified city cityPartnerExecutive listedBy createdAt').lean()
    ]);

    const venueIds = partnerVenues.map((v) => v._id);
    const serviceIds = partnerServices.map((s) => s._id);

    const [
      venueBookingsCount,
      serviceBookingsCount,
      monthlyVenueBookings,
      monthlyServiceBookings,
      activeVenueSubsCount,
      activeVendorSubsCount,
      monthlyVenueSubsCount,
      monthlyVendorSubsCount,
      ledgerEntries,
      teamCount
    ] = await Promise.all([
      venueIds.length ? Booking.countDocuments({ venue: { $in: venueIds }, paymentStatus: 'paid' }) : 0,
      serviceIds.length ? ServiceBooking.countDocuments({ service: { $in: serviceIds }, paymentStatus: 'paid' }) : 0,
      venueIds.length ? Booking.countDocuments({ venue: { $in: venueIds }, paymentStatus: 'paid', createdAt: { $gte: monthStart, $lt: monthEnd } }) : 0,
      serviceIds.length ? ServiceBooking.countDocuments({ service: { $in: serviceIds }, paymentStatus: 'paid', createdAt: { $gte: monthStart, $lt: monthEnd } }) : 0,
      venueIds.length ? Subscription.countDocuments({ venue: { $in: venueIds }, status: 'active', plan: { $ne: 'free' } }) : 0,
      serviceIds.length ? Subscription.countDocuments({ service: { $in: serviceIds }, status: 'active', plan: { $ne: 'free' } }) : 0,
      venueIds.length ? Subscription.countDocuments({ venue: { $in: venueIds }, status: 'active', plan: { $ne: 'free' }, createdAt: { $gte: monthStart, $lt: monthEnd } }) : 0,
      serviceIds.length ? Subscription.countDocuments({ service: { $in: serviceIds }, status: 'active', plan: { $ne: 'free' }, createdAt: { $gte: monthStart, $lt: monthEnd } }) : 0,
      CityPartnerLedger.find({
        cityPartner: partner._id,
        ...(req.isCvpPrincipal ? {} : { executiveUser: req.user._id }),
        status: { $ne: 'cancelled' }
      }).sort({ createdAt: -1 }).lean(),
      User.countDocuments({ assignedCityPartner: partner._id, role: { $in: ['cvp_executive', 'ambassador'] }, isActive: { $ne: false } })
    ]);

    let monthlyBookingShare = 0;
    let monthlySubShare = 0;
    let totalCredits = 0;
    let totalDebits = 0;

    for (const l of ledgerEntries) {
      if (l.direction === 'debit') {
        totalDebits += Number(l.amount || 0);
      } else {
        totalCredits += Number(l.amount || 0);
        if (l.monthKey === monthKey) {
          if (l.sourceType === 'subscription_share_20') monthlySubShare += Number(l.amount || 0);
          else monthlyBookingShare += Number(l.amount || 0);
        }
      }
    }

    const verifiedVenues = partnerVenues.filter((v) => v.status === 'approved' || v.isVerified).length;
    const pendingVenues = partnerVenues.filter((v) => v.status === 'pending' || v.status === 'resubmitted').length;
    const verifiedVendors = partnerServices.filter((s) => s.status === 'approved' || s.isVerified).length;
    const pendingVendors = partnerServices.filter((s) => s.status === 'pending' || s.status === 'resubmitted').length;

    // Monthly Target Progress
    const targets = partner.monthlyTargets || tierConfig.monthlyTargets;
    const monthlyVerifiedVenues = partnerVenues.filter((v) => (v.status === 'approved' || v.isVerified) && new Date(v.createdAt) >= monthStart).length;
    const monthlyVerifiedVendors = partnerServices.filter((s) => (s.status === 'approved' || s.isVerified) && new Date(s.createdAt) >= monthStart).length;

    const pct = (val, target) => (!target || target <= 0 ? 0 : Math.min(100, Math.round((val / target) * 100)));

    // 6-Month performance trend (IST)
    const monthsSeries = [];
    const istNow = new Date(Date.now() + IST_OFFSET_MS);
    for (let i = 5; i >= 0; i--) {
      const d = new Date(Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth() - i, 1));
      const mStart = new Date(d.getTime() - IST_OFFSET_MS);
      const mEnd = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) - IST_OFFSET_MS);
      const label = d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
      const vCount = partnerVenues.filter((v) => new Date(v.createdAt) >= mStart && new Date(v.createdAt) < mEnd).length;
      const sCount = partnerServices.filter((s) => new Date(s.createdAt) >= mStart && new Date(s.createdAt) < mEnd).length;
      const bCount = (venueIds.length ? await Booking.countDocuments({ venue: { $in: venueIds }, paymentStatus: 'paid', createdAt: { $gte: mStart, $lt: mEnd } }) : 0) +
        (serviceIds.length ? await ServiceBooking.countDocuments({ service: { $in: serviceIds }, paymentStatus: 'paid', createdAt: { $gte: mStart, $lt: mEnd } }) : 0);
      monthsSeries.push({ month: label, venues: vCount, vendors: sCount, bookings: bCount });
    }

    // Top categories
    const catCount = {};
    partnerVenues.forEach((v) => {
      const vt = Array.isArray(v.venueType) ? v.venueType[0] : v.venueType;
      if (vt) catCount[vt] = (catCount[vt] || 0) + 1;
    });
    const topCategories = Object.entries(catCount)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    // Recent activities
    const recentActivities = [
      ...partnerVenues.slice(-5).reverse().map((v) => ({
        type: v.status === 'approved' ? 'venue_approved' : 'venue_submitted',
        title: v.status === 'approved' ? 'New Venue Approved' : 'Venue Submitted',
        subtitle: `${v.businessName}${v.location?.city ? `, ${v.location.city}` : ''}`,
        timestamp: v.createdAt
      })),
      ...partnerServices.slice(-5).reverse().map((s) => ({
        type: 'vendor_added',
        title: s.status === 'approved' ? 'Vendor Approved' : 'New Vendor Added',
        subtitle: `${s.title} (${s.category})`,
        timestamp: s.createdAt
      })),
      ...ledgerEntries.slice(0, 5).map((l) => {
        if (l.sourceType === 'payout_debit' || l.direction === 'debit') {
          return {
            type: 'payout_debit',
            title: l.status === 'paid' ? 'Payout Settled' : 'Payout Requested',
            subtitle: `${l.description} (-₹${l.amount})`,
            timestamp: l.createdAt
          };
        }
        return {
          type: l.sourceType === 'subscription_share_20' ? 'subscription_credit' : 'booking_credit',
          title: l.sourceType === 'subscription_share_20' ? 'Subscription Share Credited' : 'Booking Share Credited',
          subtitle: `${l.description} (+₹${l.amount})`,
          timestamp: l.createdAt
        };
      })
    ]
      .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
      .slice(0, 8);

    const recentVenues = [...partnerVenues]
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, 6);
    const recentVendors = [...partnerServices]
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, 6);

    if (!req.isCvpPrincipal) {
      return res.json({
        success: true,
        isPrincipal: false,
        partner: {
          _id: partner._id,
          partnerId: partner.partnerId,
          tier: partner.tier,
          tierName: tierConfig.shortName,
          city: partner.city,
          state: partner.state,
          organizationName: partner.organizationName,
          status: partner.status
        },
        kpis: {
          totalVenues: partnerVenues.length,
          verifiedVenues,
          pendingVenues,
          totalVendors: partnerServices.length,
          verifiedVendors,
          pendingVendors,
          activeVenueSubscriptions: activeVenueSubsCount,
          activeVendorSubscriptions: activeVendorSubsCount
        },
        recentVenues,
        recentVendors,
        recentActivities: recentActivities.filter((a) => !String(a.type || '').includes('credit') && !String(a.type || '').includes('payout'))
      });
    }

    res.json({
      success: true,
      isPrincipal: req.isCvpPrincipal,
      partner: {
        _id: partner._id,
        partnerId: partner.partnerId,
        tier: partner.tier,
        tierName: tierConfig.shortName,
        city: partner.city,
        state: partner.state,
        organizationName: partner.organizationName,
        bookingSharePercent: partner.bookingSharePercent,
        subscriptionSharePercent: partner.subscriptionSharePercent,
        listingPayoutEnabled: Boolean(partner.listingPayoutEnabled),
        bondYears: partner.bondYears || 3,
        bondStartDate: partner.bondStartDate || partner.activatedAt || partner.createdAt,
        bondEndDate: partner.bondEndDate || null,
        depositAmount: partner.depositAmount || 0,
        depositStatus: partner.depositStatus || 'pending',
        partnerFeeAmount: partner.partnerFeeAmount || 0,
        partnerFeeStatus: partner.partnerFeeStatus || 'pending',
        monthlyTargets: targets,
        status: partner.status
      },
      kpis: {
        totalVenues: partnerVenues.length,
        verifiedVenues,
        pendingVenues,
        totalVendors: partnerServices.length,
        verifiedVendors,
        pendingVendors,
        totalBookings: venueBookingsCount + serviceBookingsCount,
        monthlyBookings: monthlyVenueBookings + monthlyServiceBookings,
        activeVenueSubscriptions: activeVenueSubsCount,
        activeVendorSubscriptions: activeVendorSubsCount,
        teamCount,
        monthlyEarnings: monthlyBookingShare + monthlySubShare,
        totalEarnings: totalCredits,
        availableBalance: Math.max(0, totalCredits - totalDebits)
      },
      earningsSummary: {
        monthKey,
        bookingShare: monthlyBookingShare,
        subscriptionShare: monthlySubShare,
        monthlyTotal: monthlyBookingShare + monthlySubShare,
        bookingSharePercent: partner.bookingSharePercent,
        subscriptionSharePercent: partner.subscriptionSharePercent
      },
      targetProgress: {
        venues: { current: monthlyVerifiedVenues, target: targets.verifiedVenues, pct: pct(monthlyVerifiedVenues, targets.verifiedVenues) },
        vendors: { current: monthlyVerifiedVendors, target: targets.verifiedVendors, pct: pct(monthlyVerifiedVendors, targets.verifiedVendors) },
        venueSubs: { current: monthlyVenueSubsCount, target: targets.venueSubscriptions, pct: pct(monthlyVenueSubsCount, targets.venueSubscriptions) },
        vendorSubs: { current: monthlyVendorSubsCount, target: targets.vendorSubscriptions, pct: pct(monthlyVendorSubsCount, targets.vendorSubscriptions) }
      },
      performanceSeries: monthsSeries,
      topCategories,
      recentVenues,
      recentVendors,
      recentActivities
    });
  } catch (err) {
    console.error('[CVP] Dashboard error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// Venue Management for CVP (strictly attributed to this CVP / team executive)
router.get('/venues', protect, authorize('city_partner', 'cvp_executive'), resolveCvpScope, async (req, res) => {
  try {
    const { search = '', category = 'all', status = 'all', executiveId = 'all', page = 1, limit = 15 } = req.query;
    const query = { ...req.cvpListingScope };

    if (req.isCvpPrincipal && executiveId !== 'all' && mongoose.Types.ObjectId.isValid(executiveId)) {
      query.cityPartnerExecutive = executiveId;
    }
    if (status && status !== 'all') query.status = status;
    if (category && category !== 'all') query.venueType = category;
    if (search.trim()) {
      const q = search.trim();
      query.$or = [
        { businessName: { $regex: q, $options: 'i' } },
        { 'location.city': { $regex: q, $options: 'i' } },
        { 'location.area': { $regex: q, $options: 'i' } },
        { sku: { $regex: q, $options: 'i' } }
      ];
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const [venues, total, allScopedVenues] = await Promise.all([
      Venue.find(query)
        .populate('owner', 'name email phone')
        .populate('cityPartnerExecutive', 'name email role cvpTeamRole')
        .select('businessName venueType location owner cityPartnerExecutive status isVerified images sku createdAt')
        .sort('-createdAt')
        .skip(skip)
        .limit(parseInt(limit))
        .lean(),
      Venue.countDocuments(query),
      Venue.find(req.cvpListingScope).select('_id status isVerified').lean()
    ]);

    const venueIds = venues.map((v) => v._id);
    const allIds = allScopedVenues.map((v) => v._id);
    const [activeSubs, bookingAgg, totalActiveSubs] = await Promise.all([
      venueIds.length ? Subscription.find({ venue: { $in: venueIds }, status: 'active', plan: { $ne: 'free' } }).select('venue plan').lean() : [],
      venueIds.length ? Booking.aggregate([{ $match: { venue: { $in: venueIds }, paymentStatus: 'paid' } }, { $group: { _id: '$venue', count: { $sum: 1 } } }]) : [],
      allIds.length ? Subscription.countDocuments({ venue: { $in: allIds }, status: 'active', plan: { $ne: 'free' } }) : 0
    ]);

    const subMap = new Map(activeSubs.map((s) => [String(s.venue), s.plan]));
    const bkMap = new Map(bookingAgg.map((b) => [String(b._id), b.count]));

    const enriched = venues.map((v) => ({
      ...v,
      subscriptionPlan: subMap.get(String(v._id)) || 'free',
      hasActiveSubscription: subMap.has(String(v._id)),
      bookingsCount: bkMap.get(String(v._id)) || 0
    }));

    res.json({
      success: true,
      venues: enriched,
      total,
      page: parseInt(page),
      pages: Math.ceil(total / parseInt(limit)),
      stats: {
        total: allScopedVenues.length,
        verified: allScopedVenues.filter((v) => v.status === 'approved' || v.isVerified).length,
        activeSubscriptions: totalActiveSubs,
        pending: allScopedVenues.filter((v) => v.status === 'pending' || v.status === 'resubmitted').length
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Vendor Service Management for CVP (strictly attributed to this CVP / team executive)
router.get('/vendors', protect, authorize('city_partner', 'cvp_executive'), resolveCvpScope, async (req, res) => {
  try {
    const {
      search = '',
      category = 'all',
      status = 'all',
      city = 'all',
      startDate = '',
      endDate = '',
      executiveId = 'all',
      page = 1,
      limit = 8
    } = req.query;
    const query = { ...req.cvpListingScope };

    if (req.isCvpPrincipal && executiveId !== 'all' && mongoose.Types.ObjectId.isValid(executiveId)) {
      query.cityPartnerExecutive = executiveId;
    }
    if (status && status !== 'all') {
      if (status === 'verified') query.$or = [{ status: 'approved' }, { isVerified: true }];
      else query.status = status;
    }
    if (category && category !== 'all') query.category = category;
    if (city && city !== 'all') query.city = { $regex: `^${city.trim()}$`, $options: 'i' };
    if (startDate || endDate) {
      query.createdAt = {};
      if (startDate) query.createdAt.$gte = new Date(startDate);
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        query.createdAt.$lte = end;
      }
    }
    if (search.trim()) {
      const q = search.trim();
      const searchOr = [
        { title: { $regex: q, $options: 'i' } },
        { companyName: { $regex: q, $options: 'i' } },
        { category: { $regex: q, $options: 'i' } },
        { city: { $regex: q, $options: 'i' } },
        { state: { $regex: q, $options: 'i' } }
      ];
      if (query.$or) {
        query.$and = [{ $or: query.$or }, { $or: searchOr }];
        delete query.$or;
      } else {
        query.$or = searchOr;
      }
    }

    const parsedLimit = Math.max(1, parseInt(limit, 10) || 8);
    const parsedPage = Math.max(1, parseInt(page, 10) || 1);
    const skip = (parsedPage - 1) * parsedLimit;
    const { monthStart } = getIstMonthBounds();
    const tierConfig = getTierConfig(req.cvpPartner.tier);
    const targets = req.cvpPartner.monthlyTargets || tierConfig.monthlyTargets;

    const [services, total, allScopedServices] = await Promise.all([
      VendorService.find(query)
        .populate('vendor', 'name email phone companyName')
        .populate('cityPartnerExecutive', 'name email role cvpTeamRole')
        .select('title category companyName description officeAddress area city state pincode startingPrice minimumOrderPrice packages vendor cityPartnerExecutive listedBy status isVerified featuredImage images contactInfo slug createdAt')
        .sort('-createdAt')
        .skip(skip)
        .limit(parsedLimit)
        .lean(),
      VendorService.countDocuments(query),
      VendorService.find(req.cvpListingScope).select('_id status isVerified category city createdAt').lean()
    ]);

    const svcIds = services.map((s) => s._id);
    const allIds = allScopedServices.map((s) => s._id);
    const [activeSubs, bookingAgg, totalActiveSubs, monthActiveSubs] = await Promise.all([
      svcIds.length ? Subscription.find({ service: { $in: svcIds }, status: 'active', plan: { $ne: 'free' } }).select('service plan endDate').lean() : [],
      svcIds.length ? ServiceBooking.aggregate([{ $match: { service: { $in: svcIds }, paymentStatus: 'paid' } }, { $group: { _id: '$service', count: { $sum: 1 } } }]) : [],
      allIds.length ? Subscription.countDocuments({ service: { $in: allIds }, status: 'active', plan: { $ne: 'free' } }) : 0,
      allIds.length ? Subscription.countDocuments({ service: { $in: allIds }, status: 'active', plan: { $ne: 'free' }, createdAt: { $gte: monthStart } }) : 0
    ]);

    const subMap = new Map(activeSubs.map((s) => [String(s.service), s.plan]));
    const bkMap = new Map(bookingAgg.map((b) => [String(b._id), b.count]));

    const enriched = services.map((s) => ({
      ...s,
      subscriptionPlan: subMap.get(String(s._id)) || 'free',
      hasActiveSubscription: subMap.has(String(s._id)),
      bookingsCount: bkMap.get(String(s._id)) || 0
    }));

    const totalCount = allScopedServices.length;
    const verifiedCount = allScopedServices.filter((s) => s.status === 'approved' || s.isVerified).length;
    const pendingCount = allScopedServices.filter((s) => s.status === 'pending' || s.status === 'resubmitted').length;
    const prevMonthTotal = allScopedServices.filter((s) => new Date(s.createdAt) < monthStart).length;
    const prevMonthVerified = allScopedServices.filter((s) => (s.status === 'approved' || s.isVerified) && new Date(s.createdAt) < monthStart).length;

    const pctGrowth = (curr, prev) => {
      if (curr <= 0) return 0;
      if (prev <= 0) return 100;
      return Math.round(((curr - prev) / prev) * 100);
    };

    const distinctCities = Array.from(new Set([req.cvpPartner.city, ...allScopedServices.map((s) => s.city)].filter(Boolean))).sort();
    const distinctCategories = Array.from(new Set(allScopedServices.map((s) => s.category).filter(Boolean))).sort();

    res.json({
      success: true,
      partner: {
        partnerId: req.cvpPartner.partnerId,
        city: req.cvpPartner.city,
        state: req.cvpPartner.state,
        tierName: tierConfig.shortName
      },
      vendors: enriched,
      total,
      page: parsedPage,
      limit: parsedLimit,
      pages: Math.max(1, Math.ceil(total / parsedLimit)),
      cities: distinctCities,
      categories: distinctCategories,
      stats: {
        total: totalCount,
        verified: verifiedCount,
        verifiedPct: totalCount > 0 ? Math.round((verifiedCount / totalCount) * 100) : 0,
        activeSubscriptions: totalActiveSubs,
        pending: pendingCount,
        vendorTarget: Number(targets?.verifiedVendors || 250),
        subscriptionTarget: Number(targets?.vendorSubscriptions || 90),
        totalGrowthPct: pctGrowth(totalCount, prevMonthTotal),
        verifiedGrowthPct: pctGrowth(verifiedCount, prevMonthVerified),
        subGrowthPct: totalActiveSubs > 0 ? Math.max(0, Math.round((monthActiveSubs / Math.max(1, totalActiveSubs)) * 100)) : 0
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Edit Vendor Service within CVP Scope
router.put('/vendors/:id', protect, authorize('city_partner', 'cvp_executive'), resolveCvpScope, async (req, res) => {
  try {
    const svc = await VendorService.findOne({ _id: req.params.id, ...req.cvpListingScope });
    if (!svc) {
      return res.status(404).json({ success: false, message: 'Vendor service not found in your CVP territory' });
    }
    const allowedFields = [
      'title', 'category', 'companyName', 'brandName', 'description',
      'officeAddress', 'city', 'state', 'area', 'pincode', 'startingPrice', 'minimumOrderPrice'
    ];
    allowedFields.forEach((field) => {
      if (req.body[field] !== undefined) svc[field] = req.body[field];
    });
    await svc.save();
    res.json({ success: true, message: 'Vendor details updated cleanly', service: svc });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Check if vendor mobile or email already exists before onboarding
router.get('/check-vendor-exists', protect, authorize('city_partner', 'cvp_executive'), async (req, res) => {
  try {
    const { mobile, email } = req.query;
    const cleanMobile = (mobile || '').replace(/\D/g, '').slice(-10);
    const cleanEmail = (email || '').trim().toLowerCase();

    if (cleanMobile) {
      const exists = await User.findOne({ phone: cleanMobile }).select('_id role');
      if (exists && exists.role !== 'vendor') {
        return res.json({
          exists: true,
          field: 'mobile',
          message: `Account with mobile number ${cleanMobile} already exists under role "${exists.role}".`
        });
      }
      if (exists) {
        return res.json({
          exists: true,
          field: 'mobile',
          isExistingVendor: true,
          message: `Vendor account with mobile number ${cleanMobile} already exists.`
        });
      }
    }

    if (cleanEmail) {
      const exists = await User.findOne({ email: cleanEmail }).select('_id role');
      if (exists && exists.role !== 'vendor') {
        return res.json({
          exists: true,
          field: 'email',
          message: `Account with email address ${cleanEmail} already exists under role "${exists.role}".`
        });
      }
      if (exists) {
        return res.json({
          exists: true,
          field: 'email',
          isExistingVendor: true,
          message: `Vendor account with email address ${cleanEmail} already exists.`
        });
      }
    }

    return res.json({ exists: false });
  } catch (e) {
    res.status(500).json({ exists: false, error: e.message });
  }
});

// CVP or CVP Executive onboards a new Vendor Service (attributes strictly to cityPartner + executive)
router.post('/vendors', protect, authorize('city_partner', 'cvp_executive'), resolveCvpScope, async (req, res) => {
  const clientIp = extractClientIp(req);
  try {
    const b = req.body || {};
    const vendorName = String(b.vendorName || b.contactInfo?.fullName || '').trim();
    const rawPhone = String(b.vendorMobile || b.vendorPhone || b.contactInfo?.primaryMobile || b.contactInfo?.mobile || '').trim();
    const vendorPhone = rawPhone.replace(/\D/g, '').slice(-10);
    const vendorEmail = String(b.vendorEmail || b.contactInfo?.email || '').trim().toLowerCase();
    const vendorRole = ['owner', 'manager', 'representative'].includes(b.vendorRole) ? b.vendorRole : 'owner';

    if (!b.title || !String(b.title).trim() || !b.category || (!vendorPhone && !vendorEmail)) {
      return res.status(400).json({
        success: false,
        message: 'Service title, category, and vendor mobile or email are required'
      });
    }

    let vendorUser = null;
    if (vendorPhone) {
      const existingByPhone = await User.findOne({ phone: vendorPhone });
      if (existingByPhone) {
        if (existingByPhone.role !== 'vendor') {
          return res.status(400).json({
            success: false,
            message: `Mobile number ${vendorPhone} is already registered as "${existingByPhone.role}".`
          });
        }
        vendorUser = existingByPhone;
      }
    }
    if (!vendorUser && vendorEmail) {
      const existingByEmail = await User.findOne({ email: vendorEmail });
      if (existingByEmail) {
        if (existingByEmail.role !== 'vendor') {
          return res.status(400).json({
            success: false,
            message: `Email address ${vendorEmail} is already registered as "${existingByEmail.role}".`
          });
        }
        vendorUser = existingByEmail;
      }
    }

    const creatorRoleLabel = req.user.role === 'cvp_executive'
      ? (req.user.cvpTeamRole || 'Venue Executive')
      : 'City Partner';

    let isNewAccount = false;
    let tempPassword = '';
    if (!vendorUser) {
      isNewAccount = true;
      tempPassword = `RM@${(vendorPhone || '8899').slice(-4)}${Math.floor(100 + Math.random() * 900)}`;
      vendorUser = await User.create({
        name: vendorName || b.companyName?.trim() || `${String(b.title).trim()} Vendor`,
        phone: vendorPhone || undefined,
        email: vendorEmail || `vendor.${vendorPhone || Date.now()}@rentalmeet.com`,
        password: tempPassword,
        role: 'vendor',
        companyName: b.companyName?.trim() || String(b.title).trim(),
        vendorCategory: b.category,
        city: b.city || req.cvpPartner.city,
        state: b.state || req.cvpPartner.state,
        isPhoneVerified: b.isPhoneVerified !== undefined ? Boolean(b.isPhoneVerified) : !!vendorPhone,
        isEmailVerified: !!vendorEmail,
        isVerified: true,
        isActive: true,
        statusHistory: [{
          action: 'ACCOUNT_AUTO_CREATED_ON_VENDOR_ONBOARD',
          role: 'vendor',
          isActive: true,
          reason: `Auto-created during vendor service onboarding by ${creatorRoleLabel}: ${req.user.name} (${req.user.email || req.user.phone})`,
          changedBy: {
            userId: req.user._id,
            name: req.user.name,
            email: req.user.email,
            role: req.user.role
          },
          ipAddress: clientIp,
          timestamp: new Date()
        }]
      });
    }

    const listedByInfo = {
      name: req.user.name,
      role: req.user.role,
      email: req.user.email,
      phone: req.user.phone,
      userId: req.user._id
    };

    const normalizeList = (val) => Array.isArray(val)
      ? val.map((x) => String(x).trim()).filter(Boolean)
      : (val ? String(val).split(',').map((x) => x.trim()).filter(Boolean) : []);

    const cityVal = String(b.city || req.cvpPartner.city || '').trim();
    const stateVal = String(b.state || req.cvpPartner.state || '').trim();

    const svc = await VendorService.create({
      vendor: vendorUser._id,
      title: String(b.title).trim(),
      category: String(b.category).trim(),
      companyName: String(b.companyName || vendorUser.companyName || vendorUser.name || b.title).trim(),
      brandName: b.brandName?.trim() || undefined,
      experienceYears: Number(b.experienceYears) || 0,
      description: b.description?.trim() || undefined,
      specialization: normalizeList(b.specialization),
      tags: normalizeList(b.tags),
      contactInfo: {
        fullName: vendorName || vendorUser.name,
        primaryMobile: vendorPhone || vendorUser.phone,
        role: vendorRole
      },
      officeAddress: b.officeAddress?.trim() || undefined,
      state: stateVal || undefined,
      city: cityVal || undefined,
      area: b.area?.trim() || undefined,
      pincode: b.pincode?.trim() || undefined,
      serviceableAreas: normalizeList(b.serviceableAreas).length > 0 ? normalizeList(b.serviceableAreas) : (cityVal ? [cityVal] : []),
      website: b.website?.trim() || undefined,
      instagram: b.instagram?.trim() || undefined,
      facebook: b.facebook?.trim() || undefined,
      startingPrice: Number(b.startingPrice) || 0,
      minimumOrderPrice: Number(b.minimumOrderPrice) || Number(b.startingPrice) || 0,
      packages: Array.isArray(b.packages) ? b.packages : [],
      featuredImage: b.featuredImage || undefined,
      images: Array.isArray(b.images) ? b.images : [],
      videoLinks: Array.isArray(b.videoLinks) ? b.videoLinks : [],
      advanceBooking: b.advanceBooking || '24h',
      confirmationHours: Number(b.confirmationHours) || 3,
      termsAccepted: true,
      listingSource: 'city_partner',
      cityPartner: req.cvpPartner._id,
      cityPartnerExecutive: req.user._id,
      listedBy: listedByInfo,
      status: 'pending',
      isActive: true,
      statusHistory: [{
        action: 'CVP_VENDOR_SUBMITTED',
        status: 'pending',
        isActive: true,
        reason: `Onboarded by ${creatorRoleLabel}: ${req.user.name} (${req.user.email || req.user.phone})`,
        changedBy: {
          userId: req.user._id,
          name: req.user.name,
          email: req.user.email,
          role: req.user.role
        },
        ipAddress: clientIp,
        timestamp: new Date()
      }]
    });

    memoryCache.del('services:categories');
    memoryCache.delByPrefix('public:vendor-services:');

    logAudit(req, {
      category: 'VENDOR',
      action: 'CVP_VENDOR_CREATED',
      status: 'SUCCESS',
      targetType: 'VendorService',
      targetId: svc._id,
      targetName: svc.title,
      performedBy: {
        userId: req.user._id,
        name: req.user.name,
        email: req.user.email,
        role: req.user.role
      },
      newState: { status: svc.status, isActive: svc.isActive, category: svc.category },
      details: {
        vendorId: vendorUser._id,
        vendorEmail: vendorUser.email,
        vendorPhone: vendorUser.phone,
        cityPartnerId: req.cvpPartner._id,
        cityPartnerExecutiveId: req.user._id,
        listedBy: listedByInfo,
        city: svc.city,
        state: svc.state
      }
    });

    res.status(201).json({
      success: true,
      message: 'Vendor service onboarded and submitted for Admin approval!',
      service: svc,
      vendorCredentials: isNewAccount ? {
        isNewAccount: true,
        loginId: vendorUser.email,
        email: vendorUser.email,
        phone: vendorUser.phone,
        password: tempPassword,
        temporaryPassword: tempPassword,
        loginUrl: `${process.env.FRONTEND_URL || 'https://rentalmeet.com'}/login?role=vendor`
      } : {
        isNewAccount: false,
        loginId: vendorUser.email,
        email: vendorUser.email,
        phone: vendorUser.phone
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Booking Analytics for CVP Principal
router.get('/bookings', protect, authorize('city_partner'), resolveCvpScope, async (req, res) => {
  try {
    const [venues, services] = await Promise.all([
      Venue.find(req.cvpListingScope).select('_id businessName').lean(),
      VendorService.find(req.cvpListingScope).select('_id title').lean()
    ]);
    const vIds = venues.map((v) => v._id);
    const sIds = services.map((s) => s._id);

    const [venueBookings, serviceBookings] = await Promise.all([
      vIds.length ? Booking.find({ venue: { $in: vIds } }).populate('venue', 'businessName location.city').populate('customer', 'name phone email').sort('-createdAt').limit(50).lean() : [],
      sIds.length ? ServiceBooking.find({ service: { $in: sIds } }).populate('service', 'title category city').populate('customer', 'name phone email').sort('-createdAt').limit(50).lean() : []
    ]);

    res.json({ success: true, venueBookings, serviceBookings });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

const ALLOWED_CVP_TEAM_ROLES = [
  'venue_executive',
  'vendor_executive',
  'coordinator',
  'team_lead',
  'operations_manager',
  'field_executive',
  'partnership_manager',
  'business_development',
  'venue_coordinator',
  'marketing_executive'
];

// My Team Management (Principal only sees & manages their Venue/Vendor Executives; CVPs cannot create Ambassadors)
router.get('/team', protect, authorize('city_partner', 'cvp_executive'), resolveCvpScope, async (req, res) => {
  try {
    const partner = req.cvpPartner;
    const tierConfig = getTierConfig(partner.tier);
    const {
      search = '',
      role = 'all',
      status = 'all',
      city = 'all',
      startDate = '',
      endDate = '',
      page = 1,
      limit = 8
    } = req.query;

    const allTeamUsers = await User.find({
      assignedCityPartner: partner._id,
      role: 'cvp_executive'
    })
      .select('name email phone role cvpTeamRole cvpStatus city state isActive joiningDate createdAt userId profilePicture')
      .sort('-createdAt')
      .lean();

    const memberIds = allTeamUsers.map((u) => u._id);
    const [venueCounts, vendorCounts, ledgerCounts] = await Promise.all([
      memberIds.length ? Venue.aggregate([
        { $match: { cityPartner: partner._id, cityPartnerExecutive: { $in: memberIds } } },
        { $group: { _id: '$cityPartnerExecutive', total: { $sum: 1 }, verified: { $sum: { $cond: [{ $or: [{ $eq: ['$status', 'approved'] }, '$isVerified'] }, 1, 0] } } } }
      ]) : [],
      memberIds.length ? VendorService.aggregate([
        { $match: { cityPartner: partner._id, cityPartnerExecutive: { $in: memberIds } } },
        { $group: { _id: '$cityPartnerExecutive', total: { $sum: 1 }, verified: { $sum: { $cond: [{ $or: [{ $eq: ['$status', 'approved'] }, '$isVerified'] }, 1, 0] } } } }
      ]) : [],
      memberIds.length ? CityPartnerLedger.aggregate([
        { $match: { cityPartner: partner._id, executiveUser: { $in: memberIds }, direction: 'credit' } },
        { $group: { _id: '$executiveUser', totalGenerated: { $sum: '$amount' } } }
      ]) : []
    ]);

    const vMap = new Map(venueCounts.map((x) => [String(x._id), x]));
    const sMap = new Map(vendorCounts.map((x) => [String(x._id), x]));
    const lMap = new Map(ledgerCounts.map((x) => [String(x._id), x.totalGenerated]));

    const enrichedAll = allTeamUsers.map((m) => {
      const resolvedStatus = m.isActive === false ? 'inactive' : (m.cvpStatus || 'active');
      return {
        ...m,
        cvpStatus: resolvedStatus,
        effectiveJoiningDate: m.joiningDate || m.createdAt,
        venuesAdded: vMap.get(String(m._id))?.total || 0,
        venuesVerified: vMap.get(String(m._id))?.verified || 0,
        vendorsAdded: sMap.get(String(m._id))?.total || 0,
        vendorsVerified: sMap.get(String(m._id))?.verified || 0,
        revenueGeneratedForCvp: lMap.get(String(m._id)) || 0
      };
    });

    const { monthStart } = getIstMonthBounds();
    const totalCount = enrichedAll.length;
    const activeCount = enrichedAll.filter((m) => m.cvpStatus === 'active').length;
    const inactiveCount = enrichedAll.filter((m) => m.cvpStatus !== 'active').length;
    const onLeaveCount = enrichedAll.filter((m) => m.cvpStatus === 'on_leave').length;
    const prevMonthMembers = enrichedAll.filter((m) => new Date(m.effectiveJoiningDate) < monthStart);
    const distinctCities = Array.from(new Set([partner.city, ...enrichedAll.map((m) => m.city)].filter(Boolean))).sort();

    let filtered = enrichedAll;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      filtered = filtered.filter((m) =>
        (m.name || '').toLowerCase().includes(q) ||
        (m.email || '').toLowerCase().includes(q) ||
        (m.phone || '').toLowerCase().includes(q) ||
        (m.cvpTeamRole || '').toLowerCase().includes(q) ||
        (m.city || '').toLowerCase().includes(q)
      );
    }
    if (role && role !== 'all') {
      filtered = filtered.filter((m) => (m.cvpTeamRole || m.role) === role);
    }
    if (status && status !== 'all') {
      filtered = filtered.filter((m) => m.cvpStatus === status);
    }
    if (city && city !== 'all') {
      filtered = filtered.filter((m) => String(m.city || '').toLowerCase() === city.trim().toLowerCase());
    }
    if (startDate || endDate) {
      const startTs = startDate ? new Date(startDate).getTime() : null;
      const endDt = endDate ? new Date(endDate) : null;
      if (endDt) endDt.setHours(23, 59, 59, 999);
      const endTs = endDt ? endDt.getTime() : null;
      filtered = filtered.filter((m) => {
        const ts = new Date(m.effectiveJoiningDate).getTime();
        if (startTs && ts < startTs) return false;
        if (endTs && ts > endTs) return false;
        return true;
      });
    }

    const parsedLimit = Math.max(1, parseInt(limit, 10) || 8);
    const parsedPage = Math.max(1, parseInt(page, 10) || 1);
    const skip = (parsedPage - 1) * parsedLimit;
    const pagedMembers = filtered.slice(skip, skip + parsedLimit);

    res.json({
      success: true,
      isPrincipal: req.isCvpPrincipal,
      partner: {
        partnerId: partner.partnerId,
        city: partner.city,
        state: partner.state,
        tierName: tierConfig.shortName
      },
      members: pagedMembers,
      total: filtered.length,
      page: parsedPage,
      limit: parsedLimit,
      pages: Math.max(1, Math.ceil(filtered.length / parsedLimit)),
      cities: distinctCities,
      stats: {
        total: totalCount,
        active: activeCount,
        inactive: inactiveCount,
        onLeave: onLeaveCount,
        lastMonthTotal: prevMonthMembers.length,
        lastMonthActive: prevMonthMembers.filter((m) => m.cvpStatus === 'active').length,
        lastMonthInactive: prevMonthMembers.filter((m) => m.cvpStatus !== 'active').length,
        addedThisMonth: totalCount - prevMonthMembers.length,
        cities: distinctCities
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.post('/team', protect, authorize('city_partner'), resolveCvpScope, async (req, res) => {
  try {
    const partner = req.cvpPartner;
    const {
      name,
      email,
      phone,
      password,
      cvpTeamRole = 'venue_executive',
      city,
      cvpStatus = 'active',
      joiningDate
    } = req.body;
    if (!name || !email || !phone || !password) {
      return res.status(400).json({ success: false, message: 'Name, email, phone, and password are required' });
    }
    const cleanEmail = String(email).trim().toLowerCase();
    const existing = await User.findOne({ $or: [{ email: cleanEmail }, { phone: String(phone).trim() }] });
    if (existing) {
      return res.status(400).json({ success: false, message: 'An account with this email or phone already exists' });
    }

    if (String(cvpTeamRole || '').toLowerCase() === 'ambassador') {
      return res.status(400).json({ success: false, message: 'CVPs cannot create Ambassadors. Please add a Venue/Vendor Executive role instead.' });
    }
    const validTeamRole = ALLOWED_CVP_TEAM_ROLES.includes(cvpTeamRole) ? cvpTeamRole : 'venue_executive';
    const validStatus = ['active', 'on_leave', 'inactive'].includes(cvpStatus) ? cvpStatus : 'active';

    const member = await User.create({
      name: String(name).trim(),
      email: cleanEmail,
      phone: String(phone).trim(),
      password,
      role: 'cvp_executive',
      assignedCityPartner: partner._id,
      cvpPrincipalUser: req.user._id,
      cvpTeamRole: validTeamRole,
      cvpStatus: validStatus,
      joiningDate: joiningDate ? new Date(joiningDate) : new Date(),
      city: String(city || partner.city || '').trim(),
      state: partner.state,
      isVerified: true,
      isActive: validStatus !== 'inactive'
    });

    res.status(201).json({
      success: true,
      message: `${member.name} added to your ${member.city || partner.city} team!`,
      member: {
        _id: member._id,
        name: member.name,
        email: member.email,
        phone: member.phone,
        role: member.role,
        cvpTeamRole: member.cvpTeamRole,
        cvpStatus: member.cvpStatus,
        city: member.city,
        joiningDate: member.joiningDate
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.put('/team/:memberId', protect, authorize('city_partner'), resolveCvpScope, async (req, res) => {
  try {
    const member = await User.findOne({
      _id: req.params.memberId,
      assignedCityPartner: req.cvpPartner._id,
      role: 'cvp_executive'
    });
    if (!member) return res.status(404).json({ success: false, message: 'Team member not found in your territory' });

    const { name, phone, city, cvpTeamRole, cvpStatus, joiningDate } = req.body;
    if (String(cvpTeamRole || '').toLowerCase() === 'ambassador') {
      return res.status(400).json({ success: false, message: 'CVP team members cannot be assigned the Ambassador role.' });
    }
    if (name !== undefined && String(name).trim()) member.name = String(name).trim();
    if (phone !== undefined && String(phone).trim()) member.phone = String(phone).trim();
    if (city !== undefined) member.city = String(city || req.cvpPartner.city || '').trim();
    if (cvpTeamRole && ALLOWED_CVP_TEAM_ROLES.includes(cvpTeamRole)) member.cvpTeamRole = cvpTeamRole;
    if (cvpStatus && ['active', 'on_leave', 'inactive'].includes(cvpStatus)) {
      member.cvpStatus = cvpStatus;
      member.isActive = cvpStatus !== 'inactive';
    }
    if (joiningDate) member.joiningDate = new Date(joiningDate);

    await member.save();
    res.json({ success: true, message: `${member.name} updated cleanly` });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.put('/team/:memberId/status', protect, authorize('city_partner'), resolveCvpScope, async (req, res) => {
  try {
    const member = await User.findOne({ _id: req.params.memberId, assignedCityPartner: req.cvpPartner._id });
    if (!member) return res.status(404).json({ success: false, message: 'Team member not found in your territory' });
    const nextStatus = req.body.cvpStatus || (req.body.isActive ? 'active' : 'inactive');
    member.cvpStatus = ['active', 'on_leave', 'inactive'].includes(nextStatus) ? nextStatus : 'active';
    member.isActive = member.cvpStatus !== 'inactive';
    await member.save();
    res.json({ success: true, message: `Team member status updated to ${member.cvpStatus}` });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.delete('/team/:memberId', protect, authorize('city_partner'), resolveCvpScope, async (req, res) => {
  try {
    const member = await User.findOne({
      _id: req.params.memberId,
      assignedCityPartner: req.cvpPartner._id,
      role: 'cvp_executive'
    });
    if (!member) return res.status(404).json({ success: false, message: 'Team executive not found in your territory' });
    await User.deleteOne({ _id: member._id });
    res.json({ success: true, message: `${member.name} removed from team` });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Earnings & Payout Ledger (CVP Principal only)
router.get('/earnings', protect, authorize('city_partner'), resolveCvpScope, async (req, res) => {
  try {
    const partner = req.cvpPartner;
    const entries = await CityPartnerLedger.find({
      cityPartner: partner._id,
      ...(req.isCvpPrincipal ? {} : { executiveUser: req.user._id })
    })
      .populate('venue', 'businessName sku')
      .populate('service', 'title slug')
      .populate('executiveUser', 'name cvpTeamRole')
      .sort({ createdAt: -1 })
      .limit(150)
      .lean();

    let bookingShareTotal = 0;
    let subscriptionShareTotal = 0;
    let totalDebits = 0;
    let requestedDebits = 0;

    entries.forEach((e) => {
      if (e.status === 'cancelled') return;
      if (e.direction === 'debit') {
        if (e.status === 'requested') requestedDebits += Number(e.amount || 0);
        else totalDebits += Number(e.amount || 0);
      } else {
        if (e.sourceType === 'subscription_share_20') subscriptionShareTotal += Number(e.amount || 0);
        else bookingShareTotal += Number(e.amount || 0);
      }
    });

    const totalEarned = bookingShareTotal + subscriptionShareTotal;
    const availableBalance = Math.max(0, totalEarned - totalDebits - requestedDebits);

    const safePartner = partner.toObject();
    if (safePartner.bankDetails) safePartner.bankDetails = safeDecryptBankDetails(safePartner.bankDetails);

    res.json({
      success: true,
      isPrincipal: req.isCvpPrincipal,
      summary: {
        bookingShareTotal,
        subscriptionShareTotal,
        totalEarned,
        totalPaidOut: totalDebits,
        pendingPayouts: requestedDebits,
        availableBalance
      },
      bankDetails: safePartner.bankDetails || {},
      entries
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.put('/bank-details', protect, authorize('city_partner'), resolveCvpScope, async (req, res) => {
  try {
    const { accountHolderName, bankName, accountNumber, ifscCode, accountType = 'Current', upiId = '' } = req.body;
    if (!accountHolderName || !bankName || !accountNumber || !ifscCode) {
      return res.status(400).json({ success: false, message: 'Account holder name, bank name, account number, and IFSC are required' });
    }
    req.cvpPartner.bankDetails = {
      accountHolderName: String(accountHolderName).trim(),
      bankName: String(bankName).trim(),
      accountNumber: encrypt(String(accountNumber).trim()),
      ifscCode: String(ifscCode).trim().toUpperCase(),
      accountType,
      upiId: String(upiId).trim()
    };
    await req.cvpPartner.save();
    res.json({ success: true, message: 'Bank details updated cleanly' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.post('/payout-request', protect, authorize('city_partner'), resolveCvpScope, async (req, res) => {
  try {
    const amount = Number(req.body.amount || 0);
    if (!Number.isFinite(amount) || amount < 500) {
      return res.status(400).json({ success: false, message: 'Minimum payout withdrawal is ₹500' });
    }
    if (!req.cvpPartner.bankDetails?.accountNumber) {
      return res.status(400).json({ success: false, message: 'Please update your Bank Details first before requesting payout.' });
    }

    const allLedger = await CityPartnerLedger.find({ cityPartner: req.cvpPartner._id, status: { $ne: 'cancelled' } }).lean();
    const credits = allLedger.filter((l) => l.direction === 'credit').reduce((s, l) => s + Number(l.amount || 0), 0);
    const debits = allLedger.filter((l) => l.direction === 'debit').reduce((s, l) => s + Number(l.amount || 0), 0);
    const available = Math.max(0, credits - debits);

    if (amount > available) {
      return res.status(400).json({ success: false, message: `Requested amount exceeds available balance (₹${available})` });
    }

    const reqEntry = await CityPartnerLedger.create({
      cityPartner: req.cvpPartner._id,
      partnerUser: req.user._id,
      sourceType: 'payout_debit',
      direction: 'debit',
      city: req.cvpPartner.city,
      monthKey: getIstMonthKey(),
      grossBaseAmount: amount,
      sharePercent: 100,
      amount,
      status: 'requested',
      description: `Payout withdrawal request by ${req.cvpPartner.partnerId}`
    });

    res.status(201).json({ success: true, message: 'Payout withdrawal request submitted to Admin', payout: reqEntry });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Target & Rewards Analytics for CVP Principal
router.get('/targets', protect, authorize('city_partner'), resolveCvpScope, async (req, res) => {
  try {
    const partner = req.cvpPartner;
    const scope = req.cvpListingScope;
    const tierConfig = getTierConfig(partner.tier);
    const period = String(req.query.period || 'this_month');

    const istNow = new Date(Date.now() + IST_OFFSET_MS);
    const y = istNow.getUTCFullYear();
    const m = istNow.getUTCMonth();

    let rangeStart;
    let rangeEnd;
    let prevStart;
    let prevEnd;
    let targetScale = 1;
    let periodLabel = 'This Month';

    if (period === 'last_month') {
      rangeStart = new Date(Date.UTC(y, m - 1, 1) - IST_OFFSET_MS);
      rangeEnd = new Date(Date.UTC(y, m, 1) - IST_OFFSET_MS);
      prevStart = new Date(Date.UTC(y, m - 2, 1) - IST_OFFSET_MS);
      prevEnd = rangeStart;
      periodLabel = 'Last Month';
    } else if (period === 'this_quarter') {
      const qStartMonth = Math.floor(m / 3) * 3;
      rangeStart = new Date(Date.UTC(y, qStartMonth, 1) - IST_OFFSET_MS);
      rangeEnd = new Date(Date.UTC(y, qStartMonth + 3, 1) - IST_OFFSET_MS);
      prevStart = new Date(Date.UTC(y, qStartMonth - 3, 1) - IST_OFFSET_MS);
      prevEnd = rangeStart;
      targetScale = 3;
      periodLabel = 'This Quarter';
    } else if (period === 'this_year') {
      rangeStart = new Date(Date.UTC(y, 0, 1) - IST_OFFSET_MS);
      rangeEnd = new Date(Date.UTC(y + 1, 0, 1) - IST_OFFSET_MS);
      prevStart = new Date(Date.UTC(y - 1, 0, 1) - IST_OFFSET_MS);
      prevEnd = rangeStart;
      targetScale = 12;
      periodLabel = 'This Year';
    } else {
      rangeStart = new Date(Date.UTC(y, m, 1) - IST_OFFSET_MS);
      rangeEnd = new Date(Date.UTC(y, m + 1, 1) - IST_OFFSET_MS);
      prevStart = new Date(Date.UTC(y, m - 1, 1) - IST_OFFSET_MS);
      prevEnd = rangeStart;
      periodLabel = 'This Month';
    }

    const [partnerVenues, partnerServices, teamUsers, allPartners] = await Promise.all([
      Venue.find(scope).select('_id status isVerified cityPartnerExecutive createdAt').lean(),
      VendorService.find(scope).select('_id status isVerified cityPartnerExecutive createdAt').lean(),
      User.find({ assignedCityPartner: partner._id, role: { $in: ['cvp_executive', 'ambassador'] }, isActive: { $ne: false } })
        .select('name city role cvpTeamRole profilePicture')
        .lean(),
      CityPartner.find({ status: 'active' }).populate('user', 'name profilePicture').select('partnerId city state tier user').limit(15).lean()
    ]);

    const venueIds = partnerVenues.map((v) => v._id);
    const serviceIds = partnerServices.map((s) => s._id);

    const todayStart = new Date(Date.UTC(y, m, istNow.getUTCDate()) - IST_OFFSET_MS);
    const todayEnd = new Date(todayStart.getTime() + 86400000);

    const subScopeOr = [
      ...(venueIds.length ? [{ venue: { $in: venueIds } }] : []),
      ...(serviceIds.length ? [{ service: { $in: serviceIds } }] : [])
    ];

    const [subsInRange, subsToday, bookingsInRange, todayBookings] = await Promise.all([
      subScopeOr.length
        ? Subscription.find({
          $or: subScopeOr,
          status: 'active',
          plan: { $ne: 'free' },
          createdAt: { $gte: rangeStart, $lt: rangeEnd }
        }).select('venue service createdAt').lean()
        : [],
      subScopeOr.length
        ? Subscription.find({
          $or: subScopeOr,
          status: 'active',
          plan: { $ne: 'free' },
          createdAt: { $gte: todayStart, $lt: todayEnd }
        }).select('venue service').lean()
        : [],
      (venueIds.length ? Booking.countDocuments({ venue: { $in: venueIds }, paymentStatus: 'paid', createdAt: { $gte: rangeStart, $lt: rangeEnd } }) : Promise.resolve(0))
        .then(async (vc) => vc + (serviceIds.length ? await ServiceBooking.countDocuments({ service: { $in: serviceIds }, paymentStatus: 'paid', createdAt: { $gte: rangeStart, $lt: rangeEnd } }) : 0)),
      (venueIds.length ? Booking.countDocuments({ venue: { $in: venueIds }, paymentStatus: 'paid', createdAt: { $gte: todayStart, $lt: todayEnd } }) : Promise.resolve(0))
        .then(async (vc) => vc + (serviceIds.length ? await ServiceBooking.countDocuments({ service: { $in: serviceIds }, paymentStatus: 'paid', createdAt: { $gte: todayStart, $lt: todayEnd } }) : 0))
    ]);

    const inRange = (dt) => {
      const t = new Date(dt).getTime();
      return t >= rangeStart.getTime() && t < rangeEnd.getTime();
    };
    const isToday = (dt) => {
      const t = new Date(dt).getTime();
      return t >= todayStart.getTime() && t < todayEnd.getTime();
    };

    const isServiceSub = (s) => Boolean(s.service && !s.venue);
    const venueSubsInRange = subsInRange.filter((s) => !isServiceSub(s));
    const vendorSubsInRange = subsInRange.filter((s) => isServiceSub(s));

    const venuesAchieved = partnerVenues.filter((v) => inRange(v.createdAt)).length;
    const vendorsAchieved = partnerServices.filter((s) => inRange(s.createdAt)).length;
    const venueSubsAchieved = venueSubsInRange.length;
    const vendorSubsAchieved = vendorSubsInRange.length;

    const baseTargets = partner.monthlyTargets || tierConfig.monthlyTargets || {};
    const venueTargetVal = Number(baseTargets.verifiedVenues || 250) * targetScale;
    const vendorTargetVal = Number(baseTargets.verifiedVendors || 250) * targetScale;
    const venueSubTargetVal = Number(baseTargets.venueSubscriptions || 90) * targetScale;
    const vendorSubTargetVal = Number(baseTargets.vendorSubscriptions || 90) * targetScale;

    const calcPct = (curr, target) => (!target || target <= 0 ? 0 : Math.min(100, Math.round((curr / target) * 100)));
    const venuePct = calcPct(venuesAchieved, venueTargetVal);
    const vendorPct = calcPct(vendorsAchieved, vendorTargetVal);
    const venueSubPct = calcPct(venueSubsAchieved, venueSubTargetVal);
    const vendorSubPct = calcPct(vendorSubsAchieved, vendorSubTargetVal);

    // Performance Series (4 weeks for month views, or monthly buckets for quarter/year)
    const performanceSeries = [];
    if (period === 'this_month' || period === 'last_month') {
      const totalMs = Math.max(1, rangeEnd.getTime() - rangeStart.getTime());
      for (let w = 0; w < 4; w++) {
        const wStart = rangeStart.getTime() + Math.floor((totalMs * w) / 4);
        const wEnd = w === 3 ? rangeEnd.getTime() : rangeStart.getTime() + Math.floor((totalMs * (w + 1)) / 4);
        const between = (dt) => {
          const ts = new Date(dt).getTime();
          return ts >= wStart && ts < wEnd;
        };
        performanceSeries.push({
          label: `Week ${w + 1}`,
          venues: partnerVenues.filter((v) => between(v.createdAt)).length,
          vendors: partnerServices.filter((s) => between(s.createdAt)).length,
          venueSubscriptions: venueSubsInRange.filter((s) => between(s.createdAt)).length,
          vendorSubscriptions: vendorSubsInRange.filter((s) => between(s.createdAt)).length,
          subscriptions: subsInRange.filter((s) => between(s.createdAt)).length
        });
      }
    } else {
      const monthCount = period === 'this_quarter' ? 3 : 6;
      for (let i = monthCount - 1; i >= 0; i--) {
        const d = new Date(Date.UTC(y, m - i, 1));
        const ms = new Date(d.getTime() - IST_OFFSET_MS).getTime();
        const me = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) - IST_OFFSET_MS).getTime();
        const between = (dt) => {
          const ts = new Date(dt).getTime();
          return ts >= ms && ts < me;
        };
        performanceSeries.push({
          label: d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }),
          venues: partnerVenues.filter((v) => between(v.createdAt)).length,
          vendors: partnerServices.filter((s) => between(s.createdAt)).length,
          venueSubscriptions: venueSubsInRange.filter((s) => between(s.createdAt)).length,
          vendorSubscriptions: vendorSubsInRange.filter((s) => between(s.createdAt)).length,
          subscriptions: subsInRange.filter((s) => between(s.createdAt)).length
        });
      }
    }

    const todayActivity = {
      venuesListedToday: partnerVenues.filter((v) => isToday(v.createdAt)).length,
      vendorsListedToday: partnerServices.filter((s) => isToday(s.createdAt)).length,
      venueSubsToday: subsToday.filter((s) => !isServiceSub(s)).length,
      vendorSubsToday: subsToday.filter((s) => isServiceSub(s)).length,
      subscriptionsToday: subsToday.length,
      bookingsToday: todayBookings,
      bookingsInRange,
      liveVenues: partnerVenues.filter((v) => v.status === 'approved').length,
      liveVendors: partnerServices.filter((s) => s.status === 'approved').length
    };

    const getRowStatus = (pctVal) => (pctVal >= 100 ? 'Achieved' : pctVal >= 50 ? 'On Track' : 'In Progress');
    const targetsStatus = [
      {
        key: 'venues',
        label: 'Venue Listing',
        target: venueTargetVal,
        achieved: venuesAchieved,
        pct: venuePct,
        status: getRowStatus(venuePct)
      },
      {
        key: 'vendors',
        label: 'Vendor Listing',
        target: vendorTargetVal,
        achieved: vendorsAchieved,
        pct: vendorPct,
        status: getRowStatus(vendorPct)
      },
      {
        key: 'venueSubscriptions',
        label: 'Venue Subscription',
        target: venueSubTargetVal,
        achieved: venueSubsAchieved,
        pct: venueSubPct,
        status: getRowStatus(venueSubPct)
      },
      {
        key: 'vendorSubscriptions',
        label: 'Vendor Subscription',
        target: vendorSubTargetVal,
        achieved: vendorSubsAchieved,
        pct: vendorSubPct,
        status: getRowStatus(vendorSubPct)
      }
    ];

    // Leaderboard: use CVP's active team members + partner score breakdown
    let leaderboard = [];
    if (teamUsers.length > 0) {
      const execIds = teamUsers.map((u) => u._id);
      const [execVenues, execVendors] = await Promise.all([
        Venue.aggregate([{ $match: { cityPartner: partner._id, cityPartnerExecutive: { $in: execIds } } }, { $group: { _id: '$cityPartnerExecutive', count: { $sum: 1 } } }]),
        VendorService.aggregate([{ $match: { cityPartner: partner._id, cityPartnerExecutive: { $in: execIds } } }, { $group: { _id: '$cityPartnerExecutive', count: { $sum: 1 } } }])
      ]);
      const evMap = new Map(execVenues.map((x) => [String(x._id), x.count]));
      const esMap = new Map(execVendors.map((x) => [String(x._id), x.count]));
      leaderboard = teamUsers.map((u) => {
        const vc = evMap.get(String(u._id)) || 0;
        const sc = esMap.get(String(u._id)) || 0;
        const score = Number(Math.min(100, 60 + vc * 2 + sc * 2).toFixed(1));
        return {
          _id: u._id,
          name: u.name,
          city: u.city || partner.city,
          role: (u.cvpTeamRole || u.role || '').replace(/_/g, ' '),
          profilePicture: u.profilePicture || '',
          venuesCount: vc,
          vendorsCount: sc,
          score
        };
      }).sort((a, b) => b.score - a.score || (b.venuesCount + b.vendorsCount) - (a.venuesCount + a.vendorsCount));
    } else {
      const [pVenuesAgg, pVendorsAgg] = await Promise.all([
        Venue.aggregate([{ $match: { cityPartner: { $ne: null } } }, { $group: { _id: '$cityPartner', count: { $sum: 1 } } }]),
        VendorService.aggregate([{ $match: { cityPartner: { $ne: null } } }, { $group: { _id: '$cityPartner', count: { $sum: 1 } } }])
      ]);
      const pvMap = new Map(pVenuesAgg.map((x) => [String(x._id), x.count]));
      const psMap = new Map(pVendorsAgg.map((x) => [String(x._id), x.count]));
      leaderboard = allPartners.map((p) => {
        const vc = pvMap.get(String(p._id)) || 0;
        const sc = psMap.get(String(p._id)) || 0;
        const score = Number(Math.min(100, 50 + vc * 1.5 + sc * 1.5).toFixed(1));
        return {
          _id: p._id,
          name: p.user?.name || p.partnerId,
          city: p.city,
          role: 'CVP Partner',
          profilePicture: p.user?.profilePicture || '',
          venuesCount: vc,
          vendorsCount: sc,
          score
        };
      }).sort((a, b) => b.score - a.score);
    }

    leaderboard = leaderboard.map((entry, idx) => ({ ...entry, rank: idx + 1 }));

    res.json({
      success: true,
      period,
      periodLabel,
      partner: {
        partnerId: partner.partnerId,
        city: partner.city,
        state: partner.state,
        tierName: tierConfig.shortName
      },
      summary: {
        venues: { achieved: venuesAchieved, target: venueTargetVal, pct: venuePct },
        vendors: { achieved: vendorsAchieved, target: vendorTargetVal, pct: vendorPct },
        venueSubscriptions: { achieved: venueSubsAchieved, target: venueSubTargetVal, pct: venueSubPct },
        vendorSubscriptions: { achieved: vendorSubsAchieved, target: vendorSubTargetVal, pct: vendorSubPct }
      },
      todayActivity,
      performanceSeries,
      targetsStatus,
      leaderboard
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ============================================================================
// 3. ADMIN CVP MANAGEMENT ROUTES (/api/cvp/admin/*)
// ============================================================================

router.get('/admin/applications', protect, authorize('admin', 'subadmin'), checkPermission('cityPartners'), async (req, res) => {
  try {
    const { status = 'all', tier = 'all', search = '', page = 1, limit = 20 } = req.query;
    const query = {};
    if (status !== 'all') query.status = status;
    if (tier !== 'all') query.tier = tier;
    if (search.trim()) {
      const q = search.trim();
      query.$or = [
        { applicationId: { $regex: q, $options: 'i' } },
        { fullName: { $regex: q, $options: 'i' } },
        { organizationName: { $regex: q, $options: 'i' } },
        { preferredCity: { $regex: q, $options: 'i' } },
        { email: { $regex: q, $options: 'i' } },
        { mobile: { $regex: q, $options: 'i' } }
      ];
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const [applications, total, totalAll, submittedCount, approvedCount] = await Promise.all([
      CityPartnerApplication.find(query)
        .populate('activatedPartner', 'partnerId status city tier')
        .sort('-createdAt')
        .skip(skip)
        .limit(parseInt(limit))
        .lean(),
      CityPartnerApplication.countDocuments(query),
      CityPartnerApplication.countDocuments(),
      CityPartnerApplication.countDocuments({ status: 'submitted' }),
      CityPartnerApplication.countDocuments({ status: 'approved' })
    ]);

    res.json({
      success: true,
      applications,
      total,
      pages: Math.ceil(total / parseInt(limit)),
      stats: { totalAll, submittedCount, approvedCount }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.put('/admin/applications/:id/status', protect, authorize('admin', 'subadmin'), checkPermission('cityPartners'), async (req, res) => {
  try {
    const { status, adminNotes = '', rejectionReason = '' } = req.body;
    const appDoc = await CityPartnerApplication.findById(req.params.id);
    if (!appDoc) return res.status(404).json({ success: false, message: 'Application not found' });

    const validStatuses = ['submitted', 'under_review', 'docs_verified', 'interview_scheduled', 'loi_sent', 'payment_pending', 'rejected'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid status. Use /activate to approve & activate partner.' });
    }

    appDoc.status = status;
    if (adminNotes) appDoc.adminNotes = adminNotes;
    if (rejectionReason) appDoc.rejectionReason = rejectionReason;
    if (status === 'loi_sent' && !appDoc.loiSentAt) appDoc.loiSentAt = new Date();
    appDoc.reviewedBy = req.user._id;
    appDoc.reviewedAt = new Date();
    await appDoc.save();

    res.json({ success: true, message: `Application updated to ${status}`, application: appDoc });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.post('/admin/applications/:id/activate', protect, authorize('admin', 'subadmin'), checkPermission('cityPartners'), async (req, res) => {
  try {
    const appDoc = await CityPartnerApplication.findById(req.params.id);
    if (!appDoc) return res.status(404).json({ success: false, message: 'Application not found' });
    if (appDoc.status === 'approved' && appDoc.activatedPartner) {
      return res.status(400).json({ success: false, message: 'Application is already activated' });
    }

    const tierKey = req.body.tier || appDoc.tier || 'tier_2';
    const tierCfg = getTierConfig(tierKey);
    const targetState = req.body.state || appDoc.preferredState;
    const targetCity = req.body.city || appDoc.preferredCity;
    const normCity = normalizeCvpCity(targetCity);
    const normState = normalizeCvpState(targetState);
    const isExclusive = req.body.isExclusive !== false;

    if (isExclusive) {
      const conflict = await CityPartner.findOne({
        normalizedCity: normCity,
        normalizedState: normState,
        status: { $in: ['active', 'pending_activation'] },
        isExclusive: true
      }).lean();
      if (conflict) {
        return res.status(409).json({
          success: false,
          message: `${targetCity}, ${targetState} already has an exclusive partner (${conflict.partnerId}).`
        });
      }
    }

    // Create or upgrade User account for City Partner Principal
    let partnerUser = await User.findOne({ email: appDoc.email });
    const tempPassword = req.body.password || `RM${crypto.randomBytes(4).toString('hex').toUpperCase()}@9`;
    let accountCreated = false;

    if (!partnerUser) {
      partnerUser = await User.create({
        name: appDoc.fullName,
        email: appDoc.email,
        phone: appDoc.mobile,
        password: tempPassword,
        role: 'city_partner',
        city: targetCity,
        state: targetState,
        pincode: appDoc.pincode,
        address: appDoc.address,
        organizationName: appDoc.organizationName,
        isVerified: true,
        isActive: true
      });
      accountCreated = true;
    } else {
      partnerUser.role = 'city_partner';
      partnerUser.cvpTeamRole = 'principal';
      partnerUser.isActive = true;
      partnerUser.isVerified = true;
      await partnerUser.save();
    }

    const partnerId = await generatePartnerId();
    const depositReceived = req.body.depositReceived !== false;
    const partnerFeeReceived = req.body.partnerFeeReceived !== false;
    const partnerFeeIncludeInRevenue = req.body.partnerFeeIncludeInRevenue !== undefined
      ? Boolean(req.body.partnerFeeIncludeInRevenue)
      : partnerFeeReceived;
    const bondYears = Math.max(1, Number(req.body.bondYears || 3));
    const bondStartDate = req.body.bondStartDate ? new Date(req.body.bondStartDate) : new Date();
    const bondEndDate = req.body.bondEndDate ? new Date(req.body.bondEndDate) : new Date(bondStartDate);
    if (!req.body.bondEndDate) {
      bondEndDate.setFullYear(bondEndDate.getFullYear() + bondYears);
    }

    const partner = await CityPartner.create({
      partnerId,
      user: partnerUser._id,
      application: appDoc._id,
      tier: tierKey,
      state: targetState,
      city: targetCity,
      normalizedState: normState,
      normalizedCity: normCity,
      assignedPincodes: appDoc.operatingAreas ? appDoc.operatingAreas.split(',').map((s) => s.trim()).filter(Boolean) : [],
      isExclusive,
      organizationName: appDoc.organizationName,
      applicantType: appDoc.applicantType,
      bookingSharePercent: Number(req.body.bookingSharePercent ?? tierCfg.bookingSharePercent),
      subscriptionSharePercent: Number(req.body.subscriptionSharePercent ?? tierCfg.subscriptionSharePercent),
      listingPayoutEnabled: false,
      bondYears,
      bondStartDate,
      bondEndDate,
      depositAmount: Number(req.body.depositAmount ?? tierCfg.refundableDeposit),
      partnerFeeAmount: Number(req.body.partnerFeeAmount ?? tierCfg.nonRefundableFee),
      partnerFeeIncludeInRevenue,
      depositStatus: depositReceived ? 'received' : 'pending',
      partnerFeeStatus: partnerFeeReceived ? 'received' : 'pending',
      paymentReference: String(req.body.paymentReference || '').trim(),
      paymentReceivedAt: (depositReceived || partnerFeeReceived) ? new Date() : null,
      monthlyTargets: req.body.monthlyTargets || {
        verifiedVenues: tierCfg.monthlyTargets.verifiedVenues,
        verifiedVendors: tierCfg.monthlyTargets.verifiedVendors,
        venueSubscriptions: tierCfg.monthlyTargets.venueSubscriptions,
        vendorSubscriptions: tierCfg.monthlyTargets.vendorSubscriptions
      },
      checklist: {
        applicationReceived: true,
        kycVerified: true,
        territoryApproved: true,
        categoryApproved: true,
        commercialTermsAccepted: true,
        depositReceived,
        partnerFeeReceived,
        agreementExecuted: Boolean(req.body.agreementExecuted ?? true),
        trainingCompleted: Boolean(req.body.trainingCompleted ?? false),
        partnerIdGenerated: true,
        dashboardActivated: true,
        fieldTeamFormed: false,
        operationsCommenced: true
      },
      status: 'active',
      activatedAt: new Date(),
      activatedBy: req.user._id,
      notes: String(req.body.notes || '').trim()
    });

    partnerUser.assignedCityPartner = partner._id;
    partnerUser.cvpPrincipalUser = partnerUser._id;
    partnerUser.cvpTeamRole = 'principal';
    await partnerUser.save();

    appDoc.status = 'approved';
    appDoc.reviewedBy = req.user._id;
    appDoc.reviewedAt = new Date();
    appDoc.activatedPartner = partner._id;
    await appDoc.save();

    await CityPartnerEnquiry.updateMany(
      { linkedApplication: appDoc._id },
      { $set: { status: 'converted' } }
    );

    res.status(201).json({
      success: true,
      message: `City Venue Partner ${partnerId} (${targetCity}) activated!`,
      partner,
      credentials: accountCreated ? { email: partnerUser.email, temporaryPassword: tempPassword } : { email: partnerUser.email, existingAccountUpgraded: true }
    });
  } catch (err) {
    console.error('[CVP] Activate partner error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

router.get('/admin/partners', protect, authorize('admin', 'subadmin'), checkPermission('cityPartners'), async (req, res) => {
  try {
    const { status = 'all', tier = 'all', search = '' } = req.query;
    const query = {};
    if (status !== 'all') query.status = status;
    if (tier !== 'all') query.tier = tier;
    if (search.trim()) {
      const q = search.trim();
      query.$or = [
        { partnerId: { $regex: q, $options: 'i' } },
        { city: { $regex: q, $options: 'i' } },
        { state: { $regex: q, $options: 'i' } },
        { organizationName: { $regex: q, $options: 'i' } }
      ];
    }

    const partners = await CityPartner.find(query)
      .populate('user', 'name email phone profilePicture')
      .sort('-createdAt')
      .lean();

    const partnerIds = partners.map((p) => p._id);
    const [venueCounts, vendorCounts, teamCounts, ledgerAgg] = await Promise.all([
      Venue.aggregate([{ $match: { cityPartner: { $in: partnerIds } } }, { $group: { _id: '$cityPartner', total: { $sum: 1 } } }]),
      VendorService.aggregate([{ $match: { cityPartner: { $in: partnerIds } } }, { $group: { _id: '$cityPartner', total: { $sum: 1 } } }]),
      User.aggregate([{ $match: { assignedCityPartner: { $in: partnerIds }, role: { $in: ['cvp_executive', 'ambassador'] } } }, { $group: { _id: '$assignedCityPartner', total: { $sum: 1 } } }]),
      CityPartnerLedger.aggregate([
        { $match: { cityPartner: { $in: partnerIds }, status: { $ne: 'cancelled' } } },
        {
          $group: {
            _id: '$cityPartner',
            bookingCredits: {
              $sum: { $cond: [{ $and: [{ $eq: ['$direction', 'credit'] }, { $ne: ['$sourceType', 'subscription_share_20'] }] }, '$amount', 0] }
            },
            subscriptionCredits: {
              $sum: { $cond: [{ $and: [{ $eq: ['$direction', 'credit'] }, { $eq: ['$sourceType', 'subscription_share_20'] }] }, '$amount', 0] }
            },
            credits: { $sum: { $cond: [{ $eq: ['$direction', 'credit'] }, '$amount', 0] } },
            paidDebits: {
              $sum: { $cond: [{ $and: [{ $eq: ['$direction', 'debit'] }, { $eq: ['$status', 'paid'] }] }, '$amount', 0] }
            },
            requestedDebits: {
              $sum: { $cond: [{ $and: [{ $eq: ['$direction', 'debit'] }, { $eq: ['$status', 'requested'] }] }, '$amount', 0] }
            }
          }
        }
      ])
    ]);

    const vMap = new Map(venueCounts.map((x) => [String(x._id), x.total]));
    const sMap = new Map(vendorCounts.map((x) => [String(x._id), x.total]));
    const tMap = new Map(teamCounts.map((x) => [String(x._id), x.total]));
    const lMap = new Map(ledgerAgg.map((x) => [String(x._id), x]));

    const enriched = partners.map((p) => {
      const ledger = lMap.get(String(p._id)) || { bookingCredits: 0, subscriptionCredits: 0, credits: 0, paidDebits: 0, requestedDebits: 0 };
      const safeBank = p.bankDetails ? safeDecryptBankDetails(p.bankDetails) : {};
      return {
        ...p,
        bankDetails: safeBank,
        stats: {
          venuesCount: vMap.get(String(p._id)) || 0,
          vendorsCount: sMap.get(String(p._id)) || 0,
          teamCount: tMap.get(String(p._id)) || 0,
          bookingEarned: ledger.bookingCredits,
          subscriptionEarned: ledger.subscriptionCredits,
          totalEarned: ledger.credits,
          totalPaidOut: ledger.paidDebits,
          pendingPayouts: ledger.requestedDebits,
          availableBalance: Math.max(0, ledger.credits - ledger.paidDebits - ledger.requestedDebits)
        }
      };
    });

    res.json({ success: true, partners: enriched });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Full Partner Audit Details for Admin (Team work, Listed Venues/Vendors, Earnings, Paid Out & Bank Details)
router.get('/admin/partners/:id/details', protect, authorize('admin', 'subadmin'), checkPermission('cityPartners'), async (req, res) => {
  try {
    const partner = await CityPartner.findById(req.params.id)
      .populate('user', 'name email phone role cvpTeamRole profilePicture createdAt')
      .populate('application')
      .lean();
    if (!partner) return res.status(404).json({ success: false, message: 'City Partner not found' });

    const [teamMembers, venues, vendors, ledgerEntries] = await Promise.all([
      User.find({
        assignedCityPartner: partner._id,
        role: { $in: ['city_partner', 'cvp_executive', 'ambassador'] }
      })
        .select('name email phone role cvpTeamRole isActive createdAt')
        .sort('createdAt')
        .lean(),
      Venue.find({ cityPartner: partner._id })
        .populate('owner', 'name email phone')
        .populate('cityPartnerExecutive', 'name email role cvpTeamRole')
        .select('businessName sku venueType location status isVerified owner cityPartnerExecutive createdAt')
        .sort('-createdAt')
        .lean(),
      VendorService.find({ cityPartner: partner._id })
        .populate('vendor', 'name email phone companyName')
        .populate('cityPartnerExecutive', 'name email role cvpTeamRole')
        .select('title slug category city state status isVerified startingPrice vendor cityPartnerExecutive createdAt')
        .sort('-createdAt')
        .lean(),
      CityPartnerLedger.find({ cityPartner: partner._id })
        .populate('executiveUser', 'name email role cvpTeamRole')
        .populate('venue', 'businessName sku')
        .populate('service', 'title slug')
        .sort('-createdAt')
        .limit(200)
        .lean()
    ]);

    const venueIds = venues.map((v) => v._id);
    const vendorIds = vendors.map((s) => s._id);

    const [venueSubs, vendorSubs, venueBkAgg, vendorBkAgg] = await Promise.all([
      venueIds.length ? Subscription.find({ venue: { $in: venueIds }, status: 'active', plan: { $ne: 'free' } }).select('venue plan').lean() : [],
      vendorIds.length ? Subscription.find({ service: { $in: vendorIds }, status: 'active', plan: { $ne: 'free' } }).select('service plan').lean() : [],
      venueIds.length ? Booking.aggregate([{ $match: { venue: { $in: venueIds }, paymentStatus: 'paid' } }, { $group: { _id: '$venue', count: { $sum: 1 } } }]) : [],
      vendorIds.length ? ServiceBooking.aggregate([{ $match: { service: { $in: vendorIds }, paymentStatus: 'paid' } }, { $group: { _id: '$service', count: { $sum: 1 } } }]) : []
    ]);

    const vSubMap = new Map(venueSubs.map((s) => [String(s.venue), s.plan]));
    const sSubMap = new Map(vendorSubs.map((s) => [String(s.service), s.plan]));
    const vBkMap = new Map(venueBkAgg.map((b) => [String(b._id), b.count]));
    const sBkMap = new Map(vendorBkAgg.map((b) => [String(b._id), b.count]));

    const enrichedVenues = venues.map((v) => ({
      ...v,
      subscriptionPlan: vSubMap.get(String(v._id)) || 'free',
      bookingsCount: vBkMap.get(String(v._id)) || 0
    }));

    const enrichedVendors = vendors.map((s) => ({
      ...s,
      subscriptionPlan: sSubMap.get(String(s._id)) || 'free',
      bookingsCount: sBkMap.get(String(s._id)) || 0
    }));

    // Build per-member productivity stats (Principal + Executives)
    const memberStats = teamMembers.map((m) => {
      const mId = String(m._id);
      const isPrincipalRow = m.role === 'city_partner';
      const myVenues = enrichedVenues.filter((v) => {
        const execId = v.cityPartnerExecutive?._id ? String(v.cityPartnerExecutive._id) : null;
        return execId ? execId === mId : isPrincipalRow;
      });
      const myVendors = enrichedVendors.filter((s) => {
        const execId = s.cityPartnerExecutive?._id ? String(s.cityPartnerExecutive._id) : null;
        return execId ? execId === mId : isPrincipalRow;
      });
      const myRevenue = ledgerEntries
        .filter((l) => l.direction === 'credit' && l.status !== 'cancelled' && (l.executiveUser?._id ? String(l.executiveUser._id) === mId : isPrincipalRow))
        .reduce((sum, l) => sum + Number(l.amount || 0), 0);
      const myBookings = myVenues.reduce((sum, v) => sum + v.bookingsCount, 0) + myVendors.reduce((sum, s) => sum + s.bookingsCount, 0);

      return {
        ...m,
        venuesCount: myVenues.length,
        venuesVerified: myVenues.filter((v) => v.status === 'approved' || v.isVerified).length,
        vendorsCount: myVendors.length,
        vendorsVerified: myVendors.filter((s) => s.status === 'approved' || s.isVerified).length,
        bookingsCount: myBookings,
        revenueGenerated: myRevenue
      };
    });

    let bookingShareTotal = 0;
    let subscriptionShareTotal = 0;
    let totalPaidOut = 0;
    let pendingPayouts = 0;
    ledgerEntries.forEach((e) => {
      if (e.status === 'cancelled') return;
      if (e.direction === 'debit') {
        if (e.status === 'paid') totalPaidOut += Number(e.amount || 0);
        else if (e.status === 'requested') pendingPayouts += Number(e.amount || 0);
      } else {
        if (e.sourceType === 'subscription_share_20') subscriptionShareTotal += Number(e.amount || 0);
        else bookingShareTotal += Number(e.amount || 0);
      }
    });
    const totalEarned = bookingShareTotal + subscriptionShareTotal;
    const availableBalance = Math.max(0, totalEarned - totalPaidOut - pendingPayouts);

    res.json({
      success: true,
      partner: {
        ...partner,
        bankDetails: partner.bankDetails ? safeDecryptBankDetails(partner.bankDetails) : {}
      },
      summary: {
        bookingShareTotal,
        subscriptionShareTotal,
        totalEarned,
        totalPaidOut,
        pendingPayouts,
        availableBalance
      },
      teamMembers: memberStats,
      venues: enrichedVenues,
      vendors: enrichedVendors,
      ledgerEntries
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// List all CVP Payout Requests for Admin
router.get('/admin/payouts', protect, authorize('admin', 'subadmin'), checkPermission(['cityPartners', 'expenses']), async (req, res) => {
  try {
    const { status = 'all', partnerId = '' } = req.query;
    const query = { direction: 'debit', sourceType: 'payout_debit' };
    if (status !== 'all') query.status = status;
    if (partnerId && mongoose.Types.ObjectId.isValid(partnerId)) query.cityPartner = partnerId;

    const [payouts, agg] = await Promise.all([
      CityPartnerLedger.find(query)
        .populate('cityPartner', 'partnerId city state tier bankDetails')
        .populate('partnerUser', 'name email phone')
        .sort({ createdAt: -1 })
        .limit(200)
        .lean(),
      CityPartnerLedger.aggregate([
        { $match: { direction: 'debit', sourceType: 'payout_debit' } },
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
            totalAmount: { $sum: '$amount' }
          }
        }
      ])
    ]);

    const statusOrder = { requested: 0, paid: 1, cancelled: 2 };
    payouts.sort((a, b) => {
      const sa = statusOrder[a.status] ?? 9;
      const sb = statusOrder[b.status] ?? 9;
      if (sa !== sb) return sa - sb;
      return new Date(b.createdAt) - new Date(a.createdAt);
    });

    const enriched = payouts.map((entry) => ({
      ...entry,
      bankDetails: entry.cityPartner?.bankDetails ? safeDecryptBankDetails(entry.cityPartner.bankDetails) : {}
    }));

    const statMap = new Map(agg.map((x) => [x._id, x]));
    res.json({
      success: true,
      payouts: enriched,
      summary: {
        requestedCount: statMap.get('requested')?.count || 0,
        requestedAmount: statMap.get('requested')?.totalAmount || 0,
        paidCount: statMap.get('paid')?.count || 0,
        paidAmount: statMap.get('paid')?.totalAmount || 0,
        cancelledCount: statMap.get('cancelled')?.count || 0
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.put('/admin/partners/:id/status', protect, authorize('admin', 'subadmin'), checkPermission('cityPartners'), async (req, res) => {
  try {
    const partner = await CityPartner.findById(req.params.id);
    if (!partner) return res.status(404).json({ success: false, message: 'City Partner not found' });
    if (req.body.status && ['pending_activation', 'active', 'suspended', 'terminated'].includes(req.body.status)) {
      partner.status = req.body.status;
    }
    if (req.body.checklist && typeof req.body.checklist === 'object') {
      partner.checklist = { ...partner.checklist.toObject(), ...req.body.checklist };
    }
    if (req.body.monthlyTargets && typeof req.body.monthlyTargets === 'object') {
      partner.monthlyTargets = { ...partner.monthlyTargets.toObject(), ...req.body.monthlyTargets };
    }
    await partner.save();
    res.json({ success: true, message: 'City Partner updated', partner });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.put('/admin/partners/:id/commercials', protect, authorize('admin', 'subadmin'), checkPermission(['cityPartners', 'finance', 'expenses']), async (req, res) => {
  try {
    const partner = await CityPartner.findById(req.params.id);
    if (!partner) return res.status(404).json({ success: false, message: 'City Partner not found' });

    const {
      bondYears,
      bondStartDate,
      bondEndDate,
      depositAmount,
      depositStatus,
      depositRefundRef,
      depositRefundNote,
      partnerFeeAmount,
      partnerFeeStatus,
      partnerFeeIncludeInRevenue,
      paymentReference
    } = req.body;

    if (bondYears !== undefined) partner.bondYears = Math.max(1, Number(bondYears || 3));
    if (bondStartDate) {
      partner.bondStartDate = new Date(bondStartDate);
      if (!bondEndDate) {
        const end = new Date(partner.bondStartDate);
        end.setFullYear(end.getFullYear() + (partner.bondYears || 3));
        partner.bondEndDate = end;
      }
    }
    if (bondEndDate) partner.bondEndDate = new Date(bondEndDate);

    if (depositAmount !== undefined) partner.depositAmount = Math.max(0, Number(depositAmount || 0));
    if (depositStatus && ['pending', 'received', 'refunded'].includes(depositStatus)) {
      partner.depositStatus = depositStatus;
      if (depositStatus === 'refunded' && !partner.depositRefundedAt) {
        partner.depositRefundedAt = new Date();
      }
      if (partner.checklist) {
        partner.checklist.depositReceived = depositStatus === 'received' || depositStatus === 'refunded';
      }
    }
    if (depositRefundRef !== undefined) partner.depositRefundRef = String(depositRefundRef || '').trim();
    if (depositRefundNote !== undefined) partner.depositRefundNote = String(depositRefundNote || '').trim();

    if (partnerFeeAmount !== undefined) partner.partnerFeeAmount = Math.max(0, Number(partnerFeeAmount || 0));
    if (partnerFeeStatus && ['pending', 'received'].includes(partnerFeeStatus)) {
      partner.partnerFeeStatus = partnerFeeStatus;
      if (partner.checklist) {
        partner.checklist.partnerFeeReceived = partnerFeeStatus === 'received';
      }
    }
    if (partnerFeeIncludeInRevenue !== undefined) {
      partner.partnerFeeIncludeInRevenue = Boolean(partnerFeeIncludeInRevenue);
    }
    if (paymentReference !== undefined) partner.paymentReference = String(paymentReference || '').trim();
    if ((partner.depositStatus === 'received' || partner.partnerFeeStatus === 'received') && !partner.paymentReceivedAt) {
      partner.paymentReceivedAt = new Date();
    }

    await partner.save();
    res.json({ success: true, message: 'CVP bond & commercial terms updated', partner });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.post('/admin/payouts/:ledgerId/settle', protect, authorize('admin', 'subadmin'), checkPermission(['cityPartners', 'expenses']), async (req, res) => {
  try {
    const { transactionRef = '' } = req.body;
    const entry = await CityPartnerLedger.findOne({ _id: req.params.ledgerId, direction: 'debit', status: 'requested' });
    if (!entry) return res.status(404).json({ success: false, message: 'Requested payout entry not found' });

    entry.status = 'paid';
    entry.payoutTransactionRef = String(transactionRef || `UTR-${Date.now()}`).trim();
    entry.payoutPaidAt = new Date();
    await entry.save();
    res.json({ success: true, message: 'CVP payout settled cleanly', entry });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.post('/admin/payouts/:ledgerId/reject', protect, authorize('admin', 'subadmin'), checkPermission('cityPartners'), async (req, res) => {
  try {
    const { reason = 'Rejected by Admin' } = req.body;
    const entry = await CityPartnerLedger.findOne({ _id: req.params.ledgerId, direction: 'debit', status: 'requested' });
    if (!entry) return res.status(404).json({ success: false, message: 'Requested payout entry not found' });

    entry.status = 'cancelled';
    entry.description = `${entry.description} — Rejected: ${String(reason).trim()}`;
    await entry.save();
    res.json({ success: true, message: 'Payout request rejected and balance restored to partner', entry });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.get('/admin/enquiries', protect, authorize('admin', 'subadmin'), checkPermission('cityPartners'), async (req, res) => {
  try {
    const filter = {};
    if (req.query.status && req.query.status !== 'all') {
      filter.status = req.query.status;
    }
    if (req.query.sourceAction && req.query.sourceAction !== 'all') {
      filter.sourceAction = req.query.sourceAction;
    }
    const enquiries = await CityPartnerEnquiry.find(filter)
      .sort({ createdAt: -1 })
      .populate({
        path: 'linkedApplication',
        select: 'applicationId tier preferredCity preferredState status activatedPartner',
        populate: { path: 'activatedPartner', select: 'partnerId status' }
      })
      .lean();

    const allCounts = await CityPartnerEnquiry.aggregate([
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]);
    const counts = { total: 0, new: 0, contacted: 0, applied: 0, converted: 0, closed: 0 };
    allCounts.forEach((c) => {
      counts[c._id] = c.count;
      counts.total += c.count;
    });

    res.json({ success: true, enquiries, counts });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.put('/admin/enquiries/:id/status', protect, authorize('admin', 'subadmin'), checkPermission('cityPartners'), async (req, res) => {
  try {
    const validStatuses = ['new', 'contacted', 'applied', 'converted', 'closed'];
    const { status, adminNotes } = req.body || {};
    const doc = await CityPartnerEnquiry.findById(req.params.id);
    if (!doc) return res.status(404).json({ success: false, message: 'Enquiry not found' });

    if (status && validStatuses.includes(status)) {
      doc.status = status;
    }
    if (adminNotes !== undefined) {
      doc.adminNotes = String(adminNotes || '');
    }
    doc.reviewedBy = req.user._id;
    doc.reviewedAt = new Date();
    await doc.save();

    res.json({ success: true, message: 'Enquiry updated', enquiry: doc });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
