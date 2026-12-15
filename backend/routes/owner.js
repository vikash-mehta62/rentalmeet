const express = require('express');
const router = express.Router();
const { protect, authorize, checkOwnerPermission, resolveOwnerScope } = require('../middleware/auth');
const Venue = require('../models/Venue');
const Booking = require('../models/Booking');
const { normalizeRefundAttempt } = require('../utils/refundHelper');
const { sendBookingNotifications } = require('../utils/bookingNotificationHelper');
const { logAudit, logStatusChange, extractClientIp } = require('../utils/auditLogger');
const memoryCache = require('../utils/cache');
const { resolveVenueTypes } = require('../utils/venueTypeHelper');
const {
  getActiveOwnerSubscription,
  getEffectiveEntitySubscription,
  hasAnyPaidSubscription,
  getIstMonthBounds
} = require('../controllers/subscriptionController');
const { sendWithdrawalStatusEmail } = require('../utils/emailService');

const normalizeFoodType = (value) => {
  const key = String(value || '').toLowerCase().replace(/[\s_-]+/g, '');
  if (key === 'veg') return 'Veg';
  if (key === 'nonveg') return 'Non Veg';
  if (key === 'both') return 'Both';
  return '';
};
const {
  createCoupon,
  getOwnerCoupons,
  getCouponUsage,
  updateCoupon,
  deleteCoupon,
  recordDownload,
  getOwnerDownloads
} = require('../controllers/couponController');

// All routes require authentication and owner (or owner_staff) role
router.use(protect);
router.use(authorize('owner'));

// ── OWNER STAFF MANAGEMENT (Strictly primary Owner only, before resolveOwnerScope) ──
const ensurePrimaryOwner = (req, res, next) => {
  if (req.isOwnerStaff || req.user.role !== 'owner') {
    return res.status(403).json({
      success: false,
      message: 'Only the primary Venue Owner can manage staff accounts and access rights'
    });
  }
  return next();
};

const OWNER_STAFF_ALLOWED_KEYS = [
  'dashboard', 'venues', 'addVenue', 'mediaProfile', 'subscription',
  'bookings', 'offlineBookings', 'customers', 'notifications',
  'enquiries', 'payments', 'quotations', 'coupons', 'profile'
];

const pickOwnerStaffPermissions = (raw = {}) => {
  const clean = {};
  OWNER_STAFF_ALLOWED_KEYS.forEach((k) => {
    clean[k] = Boolean(raw?.[k]);
  });
  return clean;
};

// GET /api/owner/staff
router.get('/staff', ensurePrimaryOwner, async (req, res) => {
  try {
    const User = require('../models/User');
    const staff = await User.find({
      role: 'owner_staff',
      staffOwner: req.user._id,
      isDeleted: { $ne: true }
    })
      .select('-password -resetPasswordToken -resetPasswordExpire')
      .sort('-createdAt')
      .lean();
    res.json({ success: true, count: staff.length, data: staff });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

const sanitizeStaffProfile = (raw = {}, existing = {}) => {
  const numVal = (v) => (v !== undefined && v !== null && String(v).trim() !== '' && !isNaN(Number(v)) ? Number(v) : null);
  const strVal = (v) => (v !== undefined ? String(v || '').trim() : undefined);
  const out = { ...(existing || {}) };
  if (raw.fatherOrHusbandName !== undefined) out.fatherOrHusbandName = strVal(raw.fatherOrHusbandName);
  if (raw.dob !== undefined) out.dob = raw.dob ? new Date(raw.dob) : null;
  if (raw.contactNumber !== undefined) out.contactNumber = strVal(raw.contactNumber);
  if (raw.emergencyContactName !== undefined) out.emergencyContactName = strVal(raw.emergencyContactName);
  if (raw.emergencyContactPhone !== undefined) out.emergencyContactPhone = strVal(raw.emergencyContactPhone);
  if (raw.emergencyContactRelation !== undefined) out.emergencyContactRelation = strVal(raw.emergencyContactRelation);
  if (raw.address !== undefined) out.address = strVal(raw.address);
  if (raw.photoUrl !== undefined) out.photoUrl = strVal(raw.photoUrl);
  if (raw.aadhaarNumber !== undefined) out.aadhaarNumber = strVal(raw.aadhaarNumber).replace(/\D/g, '').slice(0, 12);
  if (raw.aadhaarDocUrl !== undefined) out.aadhaarDocUrl = strVal(raw.aadhaarDocUrl);
  if (raw.salary !== undefined) out.salary = numVal(raw.salary);
  if (raw.joiningDate !== undefined) out.joiningDate = raw.joiningDate ? new Date(raw.joiningDate) : null;
  return out;
};

// POST /api/owner/staff
router.post('/staff', ensurePrimaryOwner, async (req, res) => {
  try {
    const paidUnlock = await hasAnyPaidSubscription(req.user._id, 'owner');
    if (!paidUnlock) {
      return res.status(403).json({
        success: false,
        requiresUpgrade: true,
        limitReached: true,
        currentPlan: 'free',
        message: 'Multi Staff & Role-Based Access are unlocked on Paid Plans (Monthly ₹499 onwards). Please upgrade any venue plan first.'
      });
    }

    const User = require('../models/User');
    const { generateUserId } = require('../controllers/authController');
    const {
      name, email, phone, password,
      staffDesignation = '', permissions = {},
      staffProfile = {}
    } = req.body;

    if (!String(name || '').trim() || !String(email || '').trim() || !String(phone || '').trim() || !String(password || '').trim()) {
      return res.status(400).json({ success: false, message: 'Name, email, phone, and password are required' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ success: false, message: 'Password must be at least 6 characters' });
    }

    const normalizedEmail = String(email).toLowerCase().trim();
    const cleanPhone = String(phone).trim();
    const existing = await User.findOne({
      $or: [{ email: normalizedEmail }, { phone: cleanPhone }],
      isDeleted: { $ne: true }
    });
    if (existing) {
      return res.status(400).json({ success: false, message: 'A user with this email or phone already exists' });
    }

    const userId = await generateUserId('owner_staff');
    const mergedProfile = sanitizeStaffProfile({
      ...staffProfile,
      contactNumber: staffProfile?.contactNumber || cleanPhone
    });
    const staffUser = await User.create({
      userId,
      name: String(name).trim(),
      email: normalizedEmail,
      phone: cleanPhone,
      password,
      role: 'owner_staff',
      staffOwner: req.user._id,
      staffDesignation: String(staffDesignation || '').trim(),
      staffProfile: mergedProfile,
      profilePicture: mergedProfile.photoUrl || undefined,
      address: mergedProfile.address || undefined,
      permissions: pickOwnerStaffPermissions(permissions),
      isActive: true
    });

    const staffData = staffUser.toObject();
    delete staffData.password;
    res.status(201).json({ success: true, data: staffData, message: 'Staff member created successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// PUT /api/owner/staff/:id
router.put('/staff/:id', ensurePrimaryOwner, async (req, res) => {
  try {
    const User = require('../models/User');
    const staffUser = await User.findOne({
      _id: req.params.id,
      role: 'owner_staff',
      staffOwner: req.user._id,
      isDeleted: { $ne: true }
    }).select('+password');

    if (!staffUser) {
      return res.status(404).json({ success: false, message: 'Staff member not found' });
    }

    const { name, email, phone, password, staffDesignation, permissions, staffProfile } = req.body;
    if (email && email.toLowerCase().trim() !== staffUser.email) {
      const dup = await User.findOne({
        email: email.toLowerCase().trim(),
        _id: { $ne: staffUser._id },
        isDeleted: { $ne: true }
      });
      if (dup) return res.status(400).json({ success: false, message: 'Email already in use' });
      staffUser.email = email.toLowerCase().trim();
    }
    if (phone && phone.trim() !== staffUser.phone) {
      const dupPhone = await User.findOne({
        phone: phone.trim(),
        _id: { $ne: staffUser._id },
        isDeleted: { $ne: true }
      });
      if (dupPhone) return res.status(400).json({ success: false, message: 'Phone already in use' });
      staffUser.phone = phone.trim();
    }

    if (name !== undefined) staffUser.name = String(name).trim();
    if (staffDesignation !== undefined) staffUser.staffDesignation = String(staffDesignation).trim();
    if (permissions !== undefined) staffUser.permissions = pickOwnerStaffPermissions(permissions);
    if (staffProfile !== undefined) {
      const existingProfile = typeof staffUser.staffProfile?.toObject === 'function'
        ? staffUser.staffProfile.toObject()
        : (staffUser.staffProfile || {});
      staffUser.staffProfile = sanitizeStaffProfile(staffProfile, existingProfile);
      if (staffProfile.photoUrl) staffUser.profilePicture = staffProfile.photoUrl;
      if (staffProfile.address !== undefined) staffUser.address = staffProfile.address;
    }
    if (password && String(password).trim()) {
      if (String(password).length < 6) {
        return res.status(400).json({ success: false, message: 'Password must be at least 6 characters' });
      }
      staffUser.password = password;
    }

    await staffUser.save();
    const out = staffUser.toObject();
    delete out.password;
    res.json({ success: true, data: out, message: 'Staff member updated successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// PATCH /api/owner/staff/:id/toggle-status
router.patch('/staff/:id/toggle-status', ensurePrimaryOwner, async (req, res) => {
  try {
    const User = require('../models/User');
    const staffUser = await User.findOne({
      _id: req.params.id,
      role: 'owner_staff',
      staffOwner: req.user._id,
      isDeleted: { $ne: true }
    });
    if (!staffUser) {
      return res.status(404).json({ success: false, message: 'Staff member not found' });
    }
    staffUser.isActive = !staffUser.isActive;
    await staffUser.save();
    const out = staffUser.toObject();
    delete out.password;
    res.json({
      success: true,
      data: out,
      message: `Staff member ${staffUser.isActive ? 'activated' : 'deactivated'} successfully`
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// DELETE /api/owner/staff/:id
router.delete('/staff/:id', ensurePrimaryOwner, async (req, res) => {
  try {
    const User = require('../models/User');
    const deleted = await User.findOneAndDelete({
      _id: req.params.id,
      role: 'owner_staff',
      staffOwner: req.user._id
    });
    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Staff member not found' });
    }
    res.json({ success: true, message: 'Staff member removed successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Permission enforcement map for Owner Staff accessing /api/owner/* endpoints
const OWNER_ROUTE_PERMS = [
  [/^\/dashboard/, 'dashboard'],
  [/^\/venues/, 'venues'],
  [/^\/bookings/, 'bookings'],
  [/^\/cancellations/, 'bookings'],
  [/^\/payments/, 'payments'],
  [/^\/wallet/, 'payments'],
  [/^\/customers/, 'customers'],
  [/^\/enquiries/, 'enquiries'],
  [/^\/coupons/, 'coupons'],
  [/^\/coupon-downloads/, 'coupons'],
  [/^\/quotation-downloads/, 'quotations'],
  [/^\/push-notifications/, 'notifications'],
];

router.use((req, res, next) => {
  if (!req.isOwnerStaff) return next();
  if (req.method === 'GET' && /^\/venues\/?$/.test(req.path)) {
    return checkOwnerPermission([
      'venues', 'addVenue', 'bookings', 'offlineBookings',
      'coupons', 'mediaProfile', 'notifications', 'quotations', 'payments', 'dashboard'
    ])(req, res, next);
  }
  const matched = OWNER_ROUTE_PERMS.find(([rx]) => rx.test(req.path));
  if (!matched) return next();
  return checkOwnerPermission(matched[1])(req, res, next);
});

router.use(resolveOwnerScope);

// @route   GET /api/owner/dashboard
// @desc    Get owner dashboard stats + CRM analytics
// @access  Private (Owner)
router.get('/dashboard', async (req, res) => {
  try {
    const OfflineBooking = require('../models/OfflineBooking');
    const venues = await Venue.find({ owner: req.user._id }).sort('-createdAt');
    const venueIds = venues.map(v => v._id);

    const PlatformSettings = require('../models/PlatformSettings');
    const [allOnlineBookings, allOfflineBookings, recentBookings, platformSettings] = await Promise.all([
      Booking.find({ venue: { $in: venueIds } })
        .select('venue customer customerDetails bookingNumber status amount ownerEarnings totalAmount pricing priceBreakdown paymentStatus bookingDate endDate createdAt')
        .lean(),
      OfflineBooking.find({ venue: { $in: venueIds } })
        .select('venue bookingNumber customerName customerEmail customerPhone bookingStatus paymentStatus totalAmount paidAmount eventDate createdAt')
        .lean(),
      Booking.find({ venue: { $in: venueIds } })
        .populate('venue', 'businessName location sku images')
        .populate('customer', 'name email phone')
        .sort('-createdAt')
        .limit(10),
      PlatformSettings.getSettings()
    ]);

    const onlineStats = {
      total: allOnlineBookings.length,
      pending: allOnlineBookings.filter(b => b.status === 'pending').length,
      confirmed: allOnlineBookings.filter(b => b.status === 'confirmed').length,
      completed: allOnlineBookings.filter(b => b.status === 'completed').length,
      cancelled: allOnlineBookings.filter(b => b.status === 'cancelled').length,
      revenue: Math.round(allOnlineBookings
        .filter(b => ['confirmed', 'completed'].includes(b.status))
        .reduce((sum, b) => sum + Number(b.ownerEarnings || b.amount || 0), 0))
    };

    const offlineStats = {
      total: allOfflineBookings.length,
      confirmed: allOfflineBookings.filter(b => b.bookingStatus === 'Confirmed').length,
      tentative: allOfflineBookings.filter(b => b.bookingStatus === 'Tentative').length,
      completed: allOfflineBookings.filter(b => b.bookingStatus === 'Completed').length,
      cancelled: allOfflineBookings.filter(b => b.bookingStatus === 'Cancelled').length,
      revenue: Math.round(allOfflineBookings
        .filter(b => ['Confirmed', 'Completed'].includes(b.bookingStatus))
        .reduce((sum, b) => sum + Number(b.totalAmount || 0), 0))
    };

    // Unique & Repeat Customers across online + offline bookings
    const customerCounts = new Map();
    allOnlineBookings.forEach((b) => {
      const email = String(b.customerDetails?.email || '').trim().toLowerCase();
      const phone = String(b.customerDetails?.phone || '').trim();
      const key = phone || email || (b.customer ? String(b.customer) : String(b._id));
      customerCounts.set(key, (customerCounts.get(key) || 0) + 1);
    });
    allOfflineBookings.forEach((b) => {
      const email = String(b.customerEmail || '').trim().toLowerCase();
      const phone = String(b.customerPhone || '').trim();
      const key = phone || email || String(b._id);
      customerCounts.set(key, (customerCounts.get(key) || 0) + 1);
    });
    const totalCustomers = customerCounts.size;
    let repeatCustomers = 0;
    customerCounts.forEach((cnt) => { if (cnt > 1) repeatCustomers += 1; });

    // Last 6 months CRM trend
    const now = new Date();
    const monthBuckets = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      monthBuckets.push({
        key,
        label: d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }),
        onlineBookings: 0,
        offlineBookings: 0,
        revenue: 0
      });
    }
    const bucketMap = new Map(monthBuckets.map(m => [m.key, m]));
    allOnlineBookings.forEach((b) => {
      const dt = new Date(b.createdAt || b.bookingDate);
      if (Number.isNaN(dt.getTime())) return;
      const bObj = bucketMap.get(`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`);
      if (bObj) {
        bObj.onlineBookings += 1;
        if (['confirmed', 'completed'].includes(b.status)) {
          bObj.revenue += Number(b.ownerEarnings || b.amount || 0);
        }
      }
    });
    allOfflineBookings.forEach((b) => {
      const dt = new Date(b.createdAt || b.eventDate);
      if (Number.isNaN(dt.getTime())) return;
      const bObj = bucketMap.get(`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`);
      if (bObj) {
        bObj.offlineBookings += 1;
        if (['Confirmed', 'Completed'].includes(b.bookingStatus)) {
          bObj.revenue += Number(b.totalAmount || 0);
        }
      }
    });

    const venueStatsMap = {};
    venues.forEach((v) => {
      venueStatsMap[String(v._id)] = {
        venueId: String(v._id),
        name: v.businessName,
        sku: v.sku,
        bookings: 0,
        revenue: 0
      };
    });
    allOnlineBookings.forEach((b) => {
      const entry = venueStatsMap[String(b.venue)];
      if (entry) {
        entry.bookings += 1;
        if (['confirmed', 'completed'].includes(b.status)) entry.revenue += Number(b.ownerEarnings || b.amount || 0);
      }
    });
    allOfflineBookings.forEach((b) => {
      const entry = venueStatsMap[String(b.venue)];
      if (entry) {
        entry.bookings += 1;
        if (['Confirmed', 'Completed'].includes(b.bookingStatus)) entry.revenue += Number(b.totalAmount || 0);
      }
    });
    const topVenues = Object.values(venueStatsMap)
      .sort((a, b) => b.revenue - a.revenue || b.bookings - a.bookings)
      .slice(0, 5);

    const stats = {
      totalVenues: venues.length,
      approvedVenues: venues.filter(v => v.status === 'approved').length,
      pendingVenues: venues.filter(v => v.status === 'pending').length,
      rejectedVenues: venues.filter(v => v.status === 'rejected').length,
      totalEarnings: venues.reduce((sum, v) => sum + (v.totalEarnings || 0), 0) || onlineStats.revenue,
      totalBookings: Math.max(allOnlineBookings.length, venues.reduce((sum, v) => sum + (v.totalBookings || 0), 0)),
      pendingBookings: onlineStats.pending,
      confirmedBookings: onlineStats.confirmed,
      completedBookings: onlineStats.completed,
      cancelledBookings: onlineStats.cancelled,
      onlineBookings: onlineStats,
      offlineBookings: offlineStats,
      totalCustomers,
      repeatCustomers,
      newCustomers: Math.max(0, totalCustomers - repeatCustomers),
      crmCharts: {
        monthlyTrend: monthBuckets.map(m => ({ ...m, revenue: Math.round(m.revenue) })),
        onlineVsOffline: [
          { name: 'Online Bookings', value: onlineStats.total, revenue: onlineStats.revenue },
          { name: 'Offline Bookings', value: offlineStats.total, revenue: offlineStats.revenue }
        ],
        topVenues
      }
    };

    res.json({
      success: true,
      stats,
      recentVenues: venues.slice(0, 5),
      recentBookings,
      venueOwnerCostSlabs: platformSettings?.venueOwnerCostSlabs || []
    });
  } catch (error) {
    console.error('Dashboard error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching dashboard data'
    });
  }
});

// @route   GET /api/owner/venues
// @desc    Get all venues for logged-in owner
// @access  Private (Owner)
router.get('/venues', async (req, res) => {
  try {
    const venues = await Venue.find({ owner: req.user._id })
      .sort({ createdAt: -1 });

    const { safeDecryptBankDetails } = require('../utils/encryption');
    const venuesWithScore = venues.map(v => {
      const vObj = v.toObject ? v.toObject() : { ...v };
      if (vObj.bankDetails) vObj.bankDetails = safeDecryptBankDetails(vObj.bankDetails);
      const comp = Venue.calculateProfileCompletion ? Venue.calculateProfileCompletion(vObj) : null;
      if (comp) {
        vObj.profileCompletion = comp.profileCompletion;
        vObj.isVerified = comp.isVerified;
      }
      return vObj;
    });

    res.json({
      success: true,
      count: venuesWithScore.length,
      venues: venuesWithScore
    });
  } catch (error) {
    console.error('Get venues error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching venues'
    });
  }
});

// @route   GET /api/owner/venues/:id
// @desc    Get single venue (only if owned by user)
// @access  Private (Owner)
router.get('/venues/:id', async (req, res) => {
  try {
    const venue = await Venue.findOne({
      _id: req.params.id,
      owner: req.user._id
    });

    if (!venue) {
      return res.status(404).json({
        success: false,
        message: 'Venue not found or unauthorized'
      });
    }

    const { safeDecryptBankDetails } = require('../utils/encryption');
    const venueObj = venue.toObject ? venue.toObject() : { ...venue };
    if (venueObj.bankDetails) venueObj.bankDetails = safeDecryptBankDetails(venueObj.bankDetails);
    const comp = Venue.calculateProfileCompletion ? Venue.calculateProfileCompletion(venueObj) : null;
    if (comp) {
      venueObj.profileCompletion = comp.profileCompletion;
      venueObj.isVerified = comp.isVerified;
    }

    res.json({
      success: true,
      venue: venueObj
    });
  } catch (error) {
    console.error('Get venue error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching venue'
    });
  }
});

// @route   PUT /api/owner/venues/:id
// @desc    Update venue (only if owned by user)
// @access  Private (Owner)
router.put('/venues/:id', async (req, res) => {
  const clientIp = extractClientIp(req);
  try {
    let venue = await Venue.findOne({
      _id: req.params.id,
      owner: req.user._id
    });

    if (!venue) {
      return res.status(404).json({
        success: false,
        message: 'Venue not found or unauthorized'
      });
    }

    const previousStatus = venue.status;
    const isFinalSubmit = Boolean(req.body.isFinalSubmit || req.body.isResubmit);
    // Any final submit / resubmit by owner, or editing a rejected venue, moves it to 'resubmitted'
    const shouldResubmit = isFinalSubmit || venue.status === 'rejected';

    // Prevent arbitrary client status override
    delete req.body.status;
    delete req.body.owner;
    delete req.body.sku; // SKU is permanent once created for SEO integrity

    // Encrypt bank account number only if it's a plain (unencrypted) value
    // Encrypted values start with 'U2FsdGVk' (base64 CryptoJS prefix)
    if (req.body.bankDetails?.accountNumber &&
        !req.body.bankDetails.accountNumber.startsWith('U2FsdGVk')) {
      const { encrypt } = require('../utils/encryption');
      req.body.bankDetails.accountNumber = encrypt(req.body.bankDetails.accountNumber);
    }

    if (req.body.foodType) {
            req.body.foodType = normalizeFoodType(req.body.foodType) || req.body.foodType;
    }

    if (req.body.venueType !== undefined || req.body.venueTypeIds !== undefined) {
      const resolvedTypes = await resolveVenueTypes({
        venueType: req.body.venueType,
        venueTypeIds: req.body.venueTypeIds
      });
      if (resolvedTypes) {
        req.body.venueType = resolvedTypes.venueType;
        req.body.venueTypeIds = resolvedTypes.venueTypeIds;
      }
    }

    if (req.body.pricing && typeof req.body.pricing === 'object') {
      const { syncPricingLegacyRates } = require('../utils/venueSyncHelper');
      req.body.pricing = syncPricingLegacyRates(req.body.pricing, { overwriteExisting: true });
    }

    if (Array.isArray(req.body.images)) {
      const subInfo = await getEffectiveEntitySubscription({
        userId: req.user._id,
        role: 'owner',
        venueId: venue._id
      });
      const maxPhotos = subInfo.details?.limits?.photosPerVenue ?? 3;
      if (req.body.images.length > maxPhotos) {
        return res.status(403).json({
          success: false,
          limitReached: true,
          requiresUpgrade: maxPhotos < 20,
          maxPhotos,
          message: `Your ${subInfo.details?.name || 'Free Plan'} allows maximum ${maxPhotos} profile photos for this venue. Please upgrade your plan or remove extra photos.`
        });
      }
    }

    // Apply fields to mongoose document
    venue.set(req.body);

    if (!venue.statusHistory) venue.statusHistory = [];

    if (shouldResubmit) {
      venue.status = 'resubmitted';
      venue.resubmittedAt = new Date();

      venue.statusHistory.push({
        action: 'VENUE_RESUBMITTED_BY_OWNER',
        status: 'resubmitted',
        isActive: venue.isActive,
        reason: req.body.editReason || `Venue edited by owner from '${previousStatus}' status and re-submitted for Admin Review`,
        changedBy: {
          userId: req.user._id,
          name: req.user.name,
          email: req.user.email,
          role: req.user.role
        },
        ipAddress: clientIp,
        timestamp: new Date()
      });

      logStatusChange(req, {
        category: 'VENUE',
        action: 'VENUE_RESUBMITTED_BY_OWNER',
        status: 'SUCCESS',
        targetType: 'Venue',
        targetId: venue._id,
        targetName: venue.businessName,
        previousState: { status: previousStatus },
        newState: { status: 'resubmitted' },
        reason: req.body.editReason || `Venue edited by owner from '${previousStatus}' status and re-submitted for Admin Review`
      });
    } else {
      venue.statusHistory.push({
        action: 'VENUE_UPDATED_BY_OWNER',
        status: venue.status,
        isActive: venue.isActive,
        reason: req.body.editReason || `Venue details updated by owner${req.body.tabName ? ` (${req.body.tabName})` : ''}`,
        changedBy: {
          userId: req.user._id,
          name: req.user.name,
          email: req.user.email,
          role: req.user.role
        },
        ipAddress: clientIp,
        timestamp: new Date()
      });

      logStatusChange(req, {
        category: 'VENUE',
        action: 'VENUE_UPDATED_BY_OWNER',
        status: 'SUCCESS',
        targetType: 'Venue',
        targetId: venue._id,
        targetName: venue.businessName,
        previousState: { status: previousStatus },
        newState: { status: venue.status },
        reason: req.body.editReason || `Venue details updated by owner${req.body.tabName ? ` (${req.body.tabName})` : ''}`
      });
    }

    await venue.save();
    memoryCache.delByPrefix('venues:');

    if (venue.ambassador && venue.status === 'approved') {
      try {
        const { processVenueApprovalReward } = require('../utils/ambassadorRewardHelper');
        await processVenueApprovalReward(venue._id);
      } catch (rewardErr) {
        console.error('[AMBASSADOR] Error checking reward eligibility on owner update:', rewardErr.message);
      }
    }

    const { safeDecryptBankDetails } = require('../utils/encryption');
    const venueObj = venue.toObject ? venue.toObject() : { ...venue };
    if (venueObj.bankDetails) venueObj.bankDetails = safeDecryptBankDetails(venueObj.bankDetails);

    res.json({
      success: true,
      message: shouldResubmit ? 'Venue re-submitted for Admin Review successfully' : 'Venue updated successfully',
      venue: venueObj
    });
  } catch (error) {
    console.error('Update venue error:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Error updating venue'
    });
  }
});

// @route   DELETE /api/owner/venues/:id
// @desc    Delete owner venue (only when no active upcoming bookings exist)
// @access  Private (Owner)
router.delete('/venues/:id', async (req, res) => {
  try {
    const venue = await Venue.findOne({ _id: req.params.id, owner: req.user._id });
    if (!venue) {
      return res.status(404).json({ success: false, message: 'Venue not found or unauthorized' });
    }

    const activeBookingCount = await Booking.countDocuments({
      venue: venue._id,
      status: { $in: ['pending', 'confirmed'] },
      bookingDate: { $gte: new Date(new Date().setHours(0, 0, 0, 0)) }
    });
    if (activeBookingCount > 0) {
      return res.status(400).json({
        success: false,
        message: `Cannot delete venue with ${activeBookingCount} active/upcoming booking(s). Cancel or complete them first.`
      });
    }

    await venue.deleteOne();
    memoryCache.delByPrefix('venues:');

    res.json({
      success: true,
      message: 'Venue deleted successfully'
    });
  } catch (error) {
    console.error('Owner delete venue error:', error);
    res.status(500).json({ success: false, message: error.message || 'Error deleting venue' });
  }
});

// @route   DELETE /api/owner/venues/:id
// @desc    Delete venue (only if owned by user)
// @access  Private (Owner)
router.delete('/venues/:id', async (req, res) => {
  try {
    const venue = await Venue.findOne({
      _id: req.params.id,
      owner: req.user._id
    });

    if (!venue) {
      return res.status(404).json({
        success: false,
        message: 'Venue not found or unauthorized'
      });
    }

    await venue.deleteOne();

    res.json({
      success: true,
      message: 'Venue deleted successfully'
    });
  } catch (error) {
    console.error('Delete venue error:', error);
    res.status(500).json({
      success: false,
      message: 'Error deleting venue'
    });
  }
});

// ─── Coupon Routes ────────────────────────────────────────────────────────────
router.post('/coupons', createCoupon);
router.get('/coupons', getOwnerCoupons);
router.get('/coupons/:id', getCouponUsage);
router.put('/coupons/:id', updateCoupon);
router.delete('/coupons/:id', deleteCoupon);
router.post('/coupons/:id/download', recordDownload);
router.get('/coupon-downloads', getOwnerDownloads);

// Owner: Get quotation downloads for their venues
router.get('/quotation-downloads', async (req, res) => {
  try {
    const QuotationDownload = require('../models/QuotationDownload');
    // Get all venues owned by this owner
    const ownerVenues = await Venue.find({ owner: req.user._id }).select('_id');
    const venueIds = ownerVenues.map(v => v._id);

    const filter = { venue: { $in: venueIds } };
    if (req.query.venueId) filter.venue = req.query.venueId;
    if (req.query.startDate || req.query.endDate) {
      filter.downloadedAt = {};
      if (req.query.startDate) filter.downloadedAt.$gte = new Date(req.query.startDate);
      if (req.query.endDate) {
        const end = new Date(req.query.endDate);
        end.setHours(23, 59, 59, 999);
        filter.downloadedAt.$lte = end;
      }
    }

    const records = await QuotationDownload.find(filter)
      .populate('venue', 'businessName sku location venueType')
      .populate('customer', 'name email phone')
      .sort('-downloadedAt');

    res.json({ success: true, total: records.length, records });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// @route   PUT /api/owner/venues/:id/toggle-active
// @desc    Toggle venue isActive (enable/disable listing)
router.put('/venues/:id/toggle-active', async (req, res) => {
  const clientIp = extractClientIp(req);
  try {
    const venue = await Venue.findOne({ _id: req.params.id, owner: req.user._id });
    if (!venue) return res.status(404).json({ success: false, message: 'Venue not found' });

    const previousState = { isActive: venue.isActive };
    // Use client-sent currentIsActive if provided, else derive from DB
    const currentlyActive = req.body.currentIsActive !== undefined
      ? req.body.currentIsActive
      : venue.isActive !== false;

    venue.isActive = !currentlyActive;

    if (!venue.statusHistory) venue.statusHistory = [];
    venue.statusHistory.push({
      action: venue.isActive ? 'VENUE_ENABLED_BY_OWNER' : 'VENUE_DISABLED_BY_OWNER',
      status: venue.status,
      isActive: venue.isActive,
      reason: `Owner toggled listing ${venue.isActive ? 'active' : 'inactive'}`,
      changedBy: {
        userId: req.user._id,
        name: req.user.name,
        email: req.user.email,
        role: req.user.role
      },
      ipAddress: clientIp,
      timestamp: new Date()
    });

    await venue.save();

    logStatusChange(req, {
      category: 'VENUE',
      action: venue.isActive ? 'VENUE_ENABLED_BY_OWNER' : 'VENUE_DISABLED_BY_OWNER',
      status: 'SUCCESS',
      targetType: 'Venue',
      targetId: venue._id,
      targetName: venue.businessName,
      previousState,
      newState: { isActive: venue.isActive },
      reason: `Owner toggled listing ${venue.isActive ? 'active' : 'inactive'}`
    });

    res.json({ success: true, isActive: venue.isActive, message: `Venue ${venue.isActive ? 'enabled' : 'disabled'} successfully` });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

// @route   PUT /api/owner/venues/:id/resubmit
// @desc    Re-submit rejected venue for admin review
router.put('/venues/:id/resubmit', async (req, res) => {
  const clientIp = extractClientIp(req);
  try {
    const venue = await Venue.findOne({ _id: req.params.id, owner: req.user._id });
    if (!venue) return res.status(404).json({ success: false, message: 'Venue not found' });
    if (venue.status === 'resubmitted') return res.status(400).json({ success: false, message: 'Venue is already awaiting admin review' });
    
    const previousState = { status: venue.status };
    venue.status = 'resubmitted';
    venue.resubmittedAt = new Date();

    if (!venue.statusHistory) venue.statusHistory = [];
    venue.statusHistory.push({
      action: 'VENUE_RESUBMITTED_BY_OWNER',
      status: 'resubmitted',
      isActive: venue.isActive,
      reason: 'Re-submitted for review by owner after corrections',
      changedBy: {
        userId: req.user._id,
        name: req.user.name,
        email: req.user.email,
        role: req.user.role
      },
      ipAddress: clientIp,
      timestamp: new Date()
    });

    await venue.save();

    logStatusChange(req, {
      category: 'VENUE',
      action: 'VENUE_RESUBMITTED_BY_OWNER',
      status: 'SUCCESS',
      targetType: 'Venue',
      targetId: venue._id,
      targetName: venue.businessName,
      previousState,
      newState: { status: 'resubmitted' },
      reason: 'Re-submitted for review by owner'
    });

    res.json({ success: true, message: 'Venue re-submitted for review', venue });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

// @route   POST /api/owner/venues/:id/blocked-dates
// @desc    Add a blocked date
router.post('/venues/:id/blocked-dates', async (req, res) => {
  try {
    const venue = await Venue.findOne({ _id: req.params.id, owner: req.user._id });
    if (!venue) return res.status(404).json({ success: false, message: 'Venue not found' });

    const { date, reason } = req.body;
    if (!date) return res.status(400).json({ success: false, message: 'Date is required' });

    let d;
    if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
      const [y, m, day] = date.split('-').map(Number);
      d = new Date(Date.UTC(y, m - 1, day, 12, 0, 0));
    } else {
      const raw = new Date(date);
      d = new Date(Date.UTC(raw.getUTCFullYear(), raw.getUTCMonth(), raw.getUTCDate(), 12, 0, 0));
    }

    const targetDateStr = d.toISOString().split('T')[0];

    // Avoid duplicates
    const exists = (venue.blockedDates || []).some(b => {
      const bDateStr = new Date(b.date).toISOString().split('T')[0];
      return bDateStr === targetDateStr;
    });
    if (exists) return res.status(400).json({ success: false, message: 'Date already blocked' });

    if (!venue.blockedDates) venue.blockedDates = [];
    venue.blockedDates.push({ date: d, reason: reason || 'Blocked by owner' });
    await venue.save();

    res.json({ success: true, blockedDates: venue.blockedDates });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

// @route   DELETE /api/owner/venues/:id/blocked-dates/:dateId
// @desc    Remove a blocked date
router.delete('/venues/:id/blocked-dates/:dateId', async (req, res) => {
  try {
    const venue = await Venue.findOne({ _id: req.params.id, owner: req.user._id });
    if (!venue) return res.status(404).json({ success: false, message: 'Venue not found' });

    venue.blockedDates = venue.blockedDates.filter(b => b._id.toString() !== req.params.dateId);
    await venue.save();

    res.json({ success: true, blockedDates: venue.blockedDates });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

// ─── Owner: Cancel booking with full refund ───────────────────────────────────
router.put('/bookings/:id/cancel', async (req, res) => {
  try {
    const Razorpay = require('razorpay');
    const { reason } = req.body;
    const venues = await Venue.find({ owner: req.user._id }).select('_id');
    const venueIds = venues.map(v => v._id.toString());

    const booking = await Booking.findById(req.params.id);
    if (!booking) return res.status(404).json({ success: false, message: 'Booking not found' });
    if (!venueIds.includes(booking.venue.toString()))
      return res.status(403).json({ success: false, message: 'Not authorized' });
    if (!['pending', 'confirmed'].includes(booking.status))
      return res.status(400).json({ success: false, message: 'Booking cannot be cancelled' });

    console.log(`\n[OWNER-CANCEL] ── Owner Cancel ──────────────────────────`);
    console.log(`[OWNER-CANCEL] Booking   : ${booking.bookingNumber}`);
    console.log(`[OWNER-CANCEL] PayStatus : ${booking.paymentStatus}`);
    console.log(`[OWNER-CANCEL] PaymentID : ${booking.paymentDetails?.razorpay_payment_id ?? 'NONE'}`);
    console.log(`[OWNER-CANCEL] RZP Key   : ${process.env.RAZORPAY_KEY_ID}`);

    const refundAmount = booking.paymentLedger?.totalPaid || booking.amount;
    let refundResult = { success: false, reason: 'Payment not made' };

    if (booking.paymentStatus === 'paid' && refundAmount > 0 && booking.paymentDetails?.razorpay_payment_id) {
      try {
        const razorpay = new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
        const refund = await razorpay.payments.refund(booking.paymentDetails.razorpay_payment_id, {
          amount: Math.round(refundAmount * 100),
          speed: 'normal',
          notes: { bookingNumber: booking.bookingNumber, reason: reason || 'Cancelled by venue owner' }
        });
        console.log(`[OWNER-CANCEL] ✅ Refund OK — ${refund.id}`);
        refundResult = { success: true, ...normalizeRefundAttempt(refund, 'Full refund - cancelled by venue owner') };
      } catch (err) {
        console.error(`[OWNER-CANCEL] ❌ Refund failed: ${err.error?.description || err.message}`);
        refundResult = { success: false, reason: err.error?.description || err.message };
      }
    } else {
      console.log(`[OWNER-CANCEL] ⏭️  No refund — payStatus:${booking.paymentStatus} amount:${refundAmount}`);
    }

    booking.status = 'cancelled';
    booking.cancellationReason = reason || 'Cancelled by venue owner';
    booking.cancelledBy = req.user.id;
    booking.cancelledByRole = 'owner';
    booking.cancellationType = 'manual';
    booking.refundDetails = {
      refundAmount,
      refundStatus: booking.paymentStatus !== 'paid' ? 'pending' : refundResult.success ? refundResult.refundStatus : 'failed',
      refundId: refundResult.refundId || null,
      refundedAt: refundResult.success ? refundResult.refundedAt : null,
      refundReason: 'Full refund — cancelled by venue owner'
    };
    if (refundResult.success && refundResult.refundStatus === 'processed') booking.paymentStatus = 'refunded';
    if (!booking.paymentLedger) booking.paymentLedger = { transactions: [], adjustments: [] };
    if (refundResult.success) {
      booking.paymentLedger.transactions.push({
        txnId: refundResult.refundId, type: 'refund', amount: refundAmount,
        status: refundResult.ledgerStatus, note: 'Full refund — cancelled by venue owner',
        performedBy: req.user.id, date: new Date()
      });
    }
    await booking.save();
    console.log(`[OWNER-CANCEL] ✅ Done — refundStatus:${booking.refundDetails.refundStatus}\n`);

    // Send email and push notifications
    try {
      await sendBookingNotifications(booking, 'cancelled', { bookingType: 'venue' });
    } catch (notifyErr) {
      console.error('Failed to send owner booking cancellation notifications:', notifyErr.message);
    }

    res.json({ success: true, message: 'Booking cancelled with full refund', refundProcessed: refundResult.refundStatus === 'processed', refundInitiated: refundResult.success, refundFailReason: !refundResult.success ? refundResult.reason : undefined, booking });
  } catch (e) {
    console.error(`[OWNER-CANCEL] 💥`, e);
    res.status(500).json({ success: false, message: e.message });
  }
});

// ─── Owner: Get payments summary for their venues ────────────────────────────
router.get('/payments', async (req, res) => {
  try {
    const venues = await Venue.find({ owner: req.user._id }).select('_id businessName');
    const venueIds = venues.map(v => v._id);

    const { status, venueId, startDate, endDate, page = 1, limit = 20 } = req.query;
    const filter = {
      venue: { $in: venueIds }
    };
    if (status === 'cancelled') {
      filter.status = 'cancelled';
    } else if (status && status !== 'all') {
      filter.paymentStatus = status;
    }
    if (venueId) filter.venue = venueId;
    if (startDate || endDate) {
      filter.createdAt = {};
      if (startDate) filter.createdAt.$gte = new Date(startDate);
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        filter.createdAt.$lte = end;
      }
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const [bookings, total] = await Promise.all([
      Booking.find(filter)
        .populate('venue', 'businessName sku location')
        .populate('customer', 'name email phone')
        .select('bookingNumber bookingDate amount paymentStatus paymentLedger paymentDetails status createdAt customerDetails venue customer priceBreakdown coupon settlementStatus settlementDetails')
        .sort('-createdAt')
        .skip(skip)
        .limit(parseInt(limit)),
      Booking.countDocuments(filter)
    ]);

    // Aggregate stats across all bookings for owner's venues (complete breakup matching total)
    const statsQuery = { venue: venueId || { $in: venueIds } };
    const allBookings = await Booking.find(statsQuery).select('status paymentStatus amount paymentLedger refundDetails');
    const paidList = allBookings.filter(b => b.paymentStatus === 'paid');
    const pendingList = allBookings.filter(b => b.paymentStatus === 'pending');
    const refundedList = allBookings.filter(b => b.paymentStatus === 'refunded');
    const failedList = allBookings.filter(b => b.paymentStatus === 'failed');
    const cancelledList = allBookings.filter(b => b.status === 'cancelled');
    const otherList = allBookings.filter(b => !['paid', 'pending', 'refunded', 'failed'].includes(b.paymentStatus));
    const stats = {
      total: allBookings.length,
      totalRevenue: paidList.reduce((s, b) => s + (b.paymentLedger?.totalPaid || b.amount || 0), 0),
      totalRefunded: refundedList.reduce((s, b) => s + (b.refundDetails?.refundAmount || b.paymentLedger?.totalPaid || b.amount || 0), 0),
      pendingAmount: pendingList.reduce((s, b) => s + (b.amount || 0), 0),
      paid: paidList.length,
      pending: pendingList.length,
      refunded: refundedList.length,
      failed: failedList.length,
      other: otherList.length,
      cancelled: cancelledList.length,
    };

    res.json({ success: true, bookings, total, totalPages: Math.ceil(total / parseInt(limit)), stats, venues });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// ─── Owner: Wallet Summary & Withdrawal Requests ─────────────────────────────
async function computeOwnerWallet(ownerId) {
  const WithdrawalRequest = require('../models/WithdrawalRequest');
  const PlatformSettings = require('../models/PlatformSettings');
  const { calculateVenueOwnerPayout } = require('../utils/venuePricing');
  const venues = await Venue.find({ owner: ownerId }).select('_id businessName bankDetails').lean();
  const venueIds = venues.map(v => v._id);

  const [paidBookings, withdrawals, platformSettings] = await Promise.all([
    Booking.find({
      venue: { $in: venueIds },
      paymentStatus: 'paid',
      status: { $in: ['pending', 'confirmed', 'completed'] }
    })
      .select('bookingNumber status ownerEarnings amount priceBreakdown coupon bookingDate createdAt venue settlementStatus')
      .lean(),
    WithdrawalRequest.find({ user: ownerId })
      .sort({ createdAt: -1 })
      .lean(),
    PlatformSettings.getSettings()
  ]);

  let pendingBalance = 0;
  let completedBalance = 0;
  let pendingCount = 0;
  let completedCount = 0;
  let totalOwnerFeeDeducted = 0;

  for (const b of paidBookings) {
    const netEarning = Number(b.ownerEarnings || calculateVenueOwnerPayout(b) || 0);
    totalOwnerFeeDeducted += Number(b.priceBreakdown?.ownerPlatformFeeTotal || 0);
    if (b.status === 'completed') {
      completedBalance += netEarning;
      completedCount += 1;
    } else {
      pendingBalance += netEarning;
      pendingCount += 1;
    }
  }

  pendingBalance = Math.round(pendingBalance);
  completedBalance = Math.round(completedBalance);

  const reservedAmount = withdrawals
    .filter(w => ['pending', 'approved'].includes(w.status))
    .reduce((s, w) => s + Number(w.amount || 0), 0);

  const totalWithdrawn = withdrawals
    .filter(w => w.status === 'paid')
    .reduce((s, w) => s + Number(w.amount || 0), 0);

  const withdrawableBalance = Math.max(0, completedBalance - reservedAmount - totalWithdrawn);

  const primaryBank = venues.find(v => v.bankDetails?.accountNumber || v.bankDetails?.upiId)?.bankDetails || null;

  return {
    wallet: {
      pendingBalance,
      completedBalance,
      withdrawableBalance,
      reservedAmount,
      totalWithdrawn,
      totalOwnerFeeDeducted: Math.round(totalOwnerFeeDeducted),
      pendingCount,
      completedCount
    },
    venueOwnerCostSlabs: platformSettings?.venueOwnerCostSlabs || [],
    withdrawals,
    bankDetails: primaryBank
  };
}

router.get('/wallet', async (req, res) => {
  try {
    const data = await computeOwnerWallet(req.user._id);
    res.json({ success: true, ...data });
  } catch (e) {
    console.error('Owner wallet error:', e);
    res.status(500).json({ success: false, message: e.message });
  }
});

router.post('/wallet/withdraw', async (req, res) => {
  try {
    const WithdrawalRequest = require('../models/WithdrawalRequest');
    const requestedAmount = Math.round(Number(req.body.amount || 0));
    if (!requestedAmount || requestedAmount <= 0) {
      return res.status(400).json({ success: false, message: 'Valid withdrawal amount is required' });
    }

    const { wallet, bankDetails } = await computeOwnerWallet(req.user._id);
    if (requestedAmount > wallet.withdrawableBalance) {
      return res.status(400).json({
        success: false,
        message: `Insufficient withdrawable balance. Available: ₹${wallet.withdrawableBalance.toLocaleString('en-IN')}`
      });
    }

    const rawAccountType = String(req.body.accountType || bankDetails?.accountType || '').trim();
    const normalizedAccountType = /^current$/i.test(rawAccountType)
      ? 'Current'
      : /^sav/i.test(rawAccountType)
        ? 'Savings'
        : '';

    const bankSnapshot = {
      accountHolderName: req.body.accountHolderName || bankDetails?.accountHolderName || req.user.name || '',
      accountNumber: req.body.accountNumber || bankDetails?.accountNumber || '',
      ifsc: (req.body.ifsc || bankDetails?.ifsc || bankDetails?.ifscCode || '').toUpperCase(),
      bankName: req.body.bankName || bankDetails?.bankName || '',
      accountType: normalizedAccountType,
      branchName: req.body.branchName || bankDetails?.branchName || '',
      upiId: req.body.upiId || bankDetails?.upiId || ''
    };

    if (!bankSnapshot.accountNumber && !bankSnapshot.upiId) {
      return res.status(400).json({
        success: false,
        message: 'Please provide Bank Account / IFSC or UPI ID for withdrawal'
      });
    }

    const request = await WithdrawalRequest.create({
      user: req.user._id,
      role: 'owner',
      amount: requestedAmount,
      status: 'pending',
      bankSnapshot
    });

    sendWithdrawalStatusEmail({
      userEmail: req.user.email,
      userName: req.user.name,
      role: 'owner',
      withdrawal: request,
      eventType: 'requested'
    }).catch(() => {});

    const refreshed = await computeOwnerWallet(req.user._id);
    res.status(201).json({
      success: true,
      message: `Withdrawal request #${request.requestNumber} submitted for ₹${requestedAmount.toLocaleString('en-IN')}`,
      request,
      ...refreshed
    });
  } catch (e) {
    console.error('Owner withdraw request error:', e);
    res.status(500).json({ success: false, message: e.message });
  }
});

// ─── Owner: Get cancellations for their venues ────────────────────────────────
router.get('/cancellations', async (req, res) => {
  try {
    const venues = await Venue.find({ owner: req.user._id }).select('_id');
    const venueIds = venues.map(v => v._id);
    const cancellations = await Booking.find({ venue: { $in: venueIds }, status: 'cancelled' })
      .populate('venue', 'businessName location sku')
      .populate('customer', 'name email phone')
      .populate('cancelledBy', 'name role')
      .sort('-updatedAt');
    res.json({ success: true, cancellations });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// ─── Owner: Get Venue Enquiries / Drafts for their venues ─────────────────────
router.get('/enquiries', async (req, res) => {
  try {
    const VenueEnquiry = require('../models/VenueEnquiry');
    const venues = await Venue.find({ owner: req.user._id }).select('_id');
    const venueIds = venues.map(v => v._id);

    const paidUnlock = await hasAnyPaidSubscription(req.user._id, 'owner');
    if (!paidUnlock) {
      const lockedCount = await VenueEnquiry.countDocuments({ venue: { $in: venueIds } });
      return res.json({
        success: true,
        requiresUpgrade: true,
        currentPlan: 'free',
        lockedCount,
        enquiries: []
      });
    }

    const enquiries = await VenueEnquiry.find({ venue: { $in: venueIds } })
      .populate('venue', 'businessName location sku venueType')
      .populate('customer', 'name email phone')
      .sort('-createdAt');

    res.json({ success: true, requiresUpgrade: false, enquiries });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

// ─── Owner: Update Venue Enquiry Status ──────────────────────────────────────
router.put('/enquiries/:id/status', async (req, res) => {
  try {
    const paidUnlock = await hasAnyPaidSubscription(req.user._id, 'owner');
    if (!paidUnlock) {
      return res.status(403).json({
        success: false,
        requiresUpgrade: true,
        currentPlan: 'free',
        message: 'Enquiry access is unlocked on Paid Plans (Monthly ₹499 onwards).'
      });
    }
    const VenueEnquiry = require('../models/VenueEnquiry');
    const { status, notes } = req.body;
    const enquiry = await VenueEnquiry.findById(req.params.id);
    if (!enquiry) return res.status(404).json({ success: false, message: 'Enquiry not found' });

    if (status) enquiry.status = status;
    if (notes !== undefined) enquiry.notes = notes;
    await enquiry.save();

    res.json({ success: true, message: 'Enquiry updated successfully', enquiry });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

// ─── Owner: Get Customers List with Aggregated Stats ─────────────────────────
router.get('/customers', async (req, res) => {
  try {
    const venues = await Venue.find({ owner: req.user._id }).select('_id businessName location');
    const venueIds = venues.map(v => v._id);
    const venueNameMap = {};
    venues.forEach(v => { venueNameMap[v._id.toString()] = v.businessName; });

    const [onlineBookings, offlineBookings] = await Promise.all([
      Booking.find({ venue: { $in: venueIds } })
        .populate('customer', 'name email phone city state address')
        .select('bookingNumber customer customerDetails totalAmount paidAmount pricing paymentStatus status createdAt venue bookingDate')
        .sort('-createdAt'),
      require('../models/OfflineBooking').find({ venue: { $in: venueIds } })
        .select('bookingId customerName customerEmail customerPhone customerCity customerState totalAmount advanceAmount paymentStatus bookingStatus createdAt venue eventDate eventType venueName hallName')
        .sort('-createdAt')
    ]);

    const customerMap = {};

    // Process Online Bookings
    onlineBookings.forEach((b) => {
      const email = (b.customer?.email || b.customerDetails?.email || '').trim().toLowerCase();
      const phone = (b.customer?.phone || b.customerDetails?.phone || '').trim();
      const name = b.customer?.name || b.customerDetails?.name || 'Customer';
      const key = phone || email || (b.customer?._id?.toString()) || b._id.toString();

      if (!customerMap[key]) {
        const phoneDigits = phone.replace(/\D/g, '');
        const custId = phoneDigits ? `CUST-${phoneDigits.slice(-6)}` : `CUST-${key.slice(-6).toUpperCase()}`;
        customerMap[key] = {
          customerId: custId,
          name,
          phone: phone || 'N/A',
          email: email || 'N/A',
          city: b.customer?.city || b.customerDetails?.city || 'N/A',
          state: b.customer?.state || b.customerDetails?.state || 'N/A',
          totalBookings: 0,
          onlineBookingsCount: 0,
          offlineBookingsCount: 0,
          onlineBookingNumbers: [],
          offlineBookingRefs: [],
          sources: new Set(),
          totalAmount: 0,
          venues: new Set(),
          lastBookingDate: b.createdAt || b.bookingDate,
          firstBookingDate: b.createdAt,
          lastBookingSource: 'Online',
          lastBookingRef: b.bookingNumber || ''
        };
      }

      const rec = customerMap[key];
      rec.totalBookings += 1;
      rec.onlineBookingsCount += 1;
      rec.sources.add('Online');
      if (b.bookingNumber && rec.onlineBookingNumbers.length < 5) {
        rec.onlineBookingNumbers.push(b.bookingNumber);
      }
      const amt = Number(b.totalAmount || b.pricing?.total || 0);
      rec.totalAmount += isNaN(amt) ? 0 : amt;
      if (b.venue && venueNameMap[b.venue.toString()]) {
        rec.venues.add(venueNameMap[b.venue.toString()]);
      }
      if (new Date(b.createdAt) >= new Date(rec.lastBookingDate)) {
        rec.lastBookingDate = b.createdAt;
        rec.lastBookingSource = 'Online';
        rec.lastBookingRef = b.bookingNumber || '';
      }
    });

    // Process Offline Bookings
    offlineBookings.forEach((b) => {
      const email = (b.customerEmail || '').trim().toLowerCase();
      const phone = (b.customerPhone || '').trim();
      const name = b.customerName || 'Customer';
      const key = phone || email || b._id.toString();

      if (!customerMap[key]) {
        const phoneDigits = phone.replace(/\D/g, '');
        const custId = phoneDigits ? `CUST-${phoneDigits.slice(-6)}` : `CUST-${key.slice(-6).toUpperCase()}`;
        customerMap[key] = {
          customerId: custId,
          name,
          phone: phone || 'N/A',
          email: email || 'N/A',
          city: b.customerCity || 'N/A',
          state: b.customerState || 'N/A',
          totalBookings: 0,
          onlineBookingsCount: 0,
          offlineBookingsCount: 0,
          onlineBookingNumbers: [],
          offlineBookingRefs: [],
          sources: new Set(),
          totalAmount: 0,
          venues: new Set(),
          lastBookingDate: b.createdAt || b.eventDate,
          firstBookingDate: b.createdAt,
          lastBookingSource: 'Offline',
          lastBookingRef: b.bookingId || ''
        };
      }

      const rec = customerMap[key];
      rec.totalBookings += 1;
      rec.offlineBookingsCount += 1;
      rec.sources.add('Offline');
      if (b.bookingId && rec.offlineBookingRefs.length < 5) {
        rec.offlineBookingRefs.push({
          bookingId: b.bookingId,
          venueName: b.venueName || venueNameMap[b.venue?.toString()] || '',
          eventDate: b.eventDate,
          eventType: b.eventType || ''
        });
      }
      const amt = Number(b.totalAmount || 0);
      rec.totalAmount += isNaN(amt) ? 0 : amt;
      if (b.venue && venueNameMap[b.venue.toString()]) {
        rec.venues.add(venueNameMap[b.venue.toString()]);
      }
      if (new Date(b.createdAt) >= new Date(rec.lastBookingDate)) {
        rec.lastBookingDate = b.createdAt;
        rec.lastBookingSource = 'Offline';
        rec.lastBookingRef = b.bookingId || '';
      }
    });

    const customers = Object.values(customerMap).map((c, index) => {
      const sourceList = Array.from(c.sources);
      const primarySource = sourceList.length > 1 ? 'Both' : (sourceList[0] || 'Online');
      return {
        ...c,
        sNo: index + 1,
        sources: sourceList,
        primarySource,
        venues: Array.from(c.venues),
        venuesCount: c.venues.size
      };
    }).sort((a, b) => new Date(b.lastBookingDate) - new Date(a.lastBookingDate));

    // Stats
    const totalCustomers = customers.length;
    const repeatCustomers = customers.filter(c => c.totalBookings > 1).length;
    const totalSpent = customers.reduce((sum, c) => sum + c.totalAmount, 0);

    res.json({
      success: true,
      customers,
      stats: {
        totalCustomers,
        repeatCustomers,
        totalSpent
      }
    });
  } catch (error) {
    console.error('Owner customers error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

// ─── Owner: Push Notifications ───────────────────────────────────────────────
router.post('/push-notifications', async (req, res) => {
  try {
    const { title, body, targetAudience = 'all_customers', venueId, actionLink, imageUrl } = req.body;
    const subInfo = await getEffectiveEntitySubscription({
      userId: req.user._id,
      role: 'owner',
      venueId: venueId || null
    });
    const monthlyLimit = Number(subInfo?.details?.limits?.monthlyPushNotifications ?? 0);
    if (!subInfo?.details?.limits?.pushNotifications || monthlyLimit <= 0) {
      return res.status(403).json({
        success: false,
        requiresUpgrade: true,
        currentPlan: subInfo?.plan || 'free',
        requiredPlan: 'monthly',
        message: 'Push Notifications are unlocked on Paid Plans (Monthly ₹499 onwards: 100–500/month). Please upgrade this venue plan.'
      });
    }

    if (!title || !body) {
      return res.status(400).json({ success: false, message: 'Title and message body are required' });
    }

    const OfflineBooking = require('../models/OfflineBooking');
    const MediaEngagement = require('../models/MediaEngagement');
    const User = require('../models/User');

    const venues = await Venue.find({ owner: req.user._id });
    const targetVenueIds = venueId ? [venueId] : venues.map(v => v._id);

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const customerIdSet = new Set();
    const addIds = (ids = []) => {
      for (const id of ids) {
        if (id) customerIdSet.add(String(id));
      }
    };

    if (targetAudience === 'active_bookings') {
      const [onlineUpcoming, offlineUpcoming] = await Promise.all([
        Booking.find({
          venue: { $in: targetVenueIds },
          status: { $in: ['pending', 'confirmed'] },
          $or: [{ endDate: { $gte: startOfToday } }, { bookingDate: { $gte: startOfToday } }]
        }).distinct('customer'),
        OfflineBooking.find({
          targetType: 'venue',
          venue: { $in: targetVenueIds },
          bookingStatus: { $in: ['Tentative', 'Confirmed'] },
          eventDate: { $gte: startOfToday }
        }).distinct('customer')
      ]);
      addIds(onlineUpcoming);
      addIds(offlineUpcoming);
    } else if (targetAudience === 'followers') {
      const followerIds = await MediaEngagement.find({
        type: 'follow',
        $or: [{ owner: req.user._id }, { venue: { $in: targetVenueIds } }]
      }).distinct('user');
      addIds(followerIds);
    } else {
      // 'all_customers' (Online + Offline + Followers + Venue-registered customers)
      const [onlineCustomers, offlineCustomers, registeredCustomers, followerIds] = await Promise.all([
        Booking.find({ venue: { $in: targetVenueIds } }).distinct('customer'),
        OfflineBooking.find({ targetType: 'venue', venue: { $in: targetVenueIds } }).distinct('customer'),
        User.find({ registeredByVenue: { $in: targetVenueIds }, role: 'customer' }).distinct('_id'),
        MediaEngagement.find({
          type: 'follow',
          $or: [{ owner: req.user._id }, { venue: { $in: targetVenueIds } }]
        }).distinct('user')
      ]);
      addIds(onlineCustomers);
      addIds(offlineCustomers);
      addIds(registeredCustomers);
      addIds(followerIds);
    }

    const validCustomerIds = Array.from(customerIdSet);
    if (validCustomerIds.length === 0) {
      return res.status(400).json({
        success: false,
        noRecipients: true,
        message: 'No eligible customers found for this venue and selected audience yet. Customers are added automatically from online bookings, offline bookings, or venue followers.'
      });
    }

    const Notification = require('../models/Notification');
    const { monthStart, monthEnd } = getIstMonthBounds();
    const sentHistory = await Notification.find({
      userId: req.user._id,
      role: 'owner_sent_history',
      createdAt: { $gte: monthStart, $lt: monthEnd },
      ...(venueId ? { 'data.venueId': String(venueId) } : {})
    }).select('data.deliveredCount').lean();
    const usedThisMonth = (sentHistory || []).reduce((sum, n) => sum + Number(n?.data?.deliveredCount ?? 1), 0);
    const chargeCount = Math.max(1, validCustomerIds.length);
    if (usedThisMonth >= monthlyLimit || usedThisMonth + chargeCount > monthlyLimit) {
      return res.status(403).json({
        success: false,
        limitReached: true,
        requiresUpgrade: true,
        currentPlan: subInfo?.plan || 'monthly',
        monthlyLimit,
        usedThisMonth,
        remainingThisMonth: Math.max(0, monthlyLimit - usedThisMonth),
        message: `Monthly Push Notification quota reached (${usedThisMonth}/${monthlyLimit} used this month on ${subInfo.details.name}). Upgrade to a higher plan for up to 500/month.`
      });
    }

    const Device = require('../models/Device');
    const firebase = require('../config/firebase');
    const pushService = require('../utils/pushNotificationService');

    const selectedVenueObj = venueId
      ? venues.find((v) => String(v._id) === String(venueId))
      : null;

    // Create notifications for all target customers
    if (validCustomerIds.length > 0) {
      const notifsToInsert = validCustomerIds.map(userId => ({
        title: title.trim(),
        body: body.trim(),
        imageUrl: imageUrl || '',
        userId: userId,
        role: 'user',
        type: 'owner_broadcast',
        data: {
          link: actionLink || '/venues',
          ownerId: req.user._id,
          venueId: venueId ? String(venueId) : null
        }
      }));
      await Notification.insertMany(notifsToInsert, { ordered: false }).catch(() => {});
    }

    // Attempt real FCM push to customers' registered devices if tokens exist
    let pushResult = { success: false, successCount: 0, failureCount: 0, reason: 'No target customers or tokens' };
    if (validCustomerIds.length > 0) {
      const devices = await Device.find({ userId: { $in: validCustomerIds } });
      const tokens = devices.map(d => d.fcmToken).filter(Boolean);
      if (tokens.length > 0) {
        pushResult = await firebase.sendToTokens(tokens, {
          title: title.trim(),
          body: body.trim(),
          imageUrl: imageUrl || '',
          data: {
            link: actionLink || '/venues',
            ownerId: String(req.user._id),
            venueId: venueId ? String(venueId) : ''
          }
        }).catch((e) => ({ success: false, successCount: 0, failureCount: 0, error: e.message }));
      } else {
        pushResult = { success: false, successCount: 0, failureCount: 0, reason: 'No tokens found' };
      }
    }

    // Save owner record in Notification with role 'owner_sent_history' so owner can view history
    const historyDoc = await Notification.create({
      title: title.trim(),
      body: body.trim(),
      imageUrl: imageUrl || '',
      userId: req.user._id,
      role: 'owner_sent_history',
      type: 'owner_broadcast',
      data: {
        targetAudience,
        deliveredCount: validCustomerIds.length,
        successCount: pushResult.successCount || 0,
        failureCount: pushResult.failureCount || 0,
        venueId: venueId ? String(venueId) : null,
        venueName: selectedVenueObj?.businessName || '',
        actionLink: actionLink || ''
      }
    });

    await pushService.recordPushLog({
      title: title.trim(),
      body: body.trim(),
      imageUrl: imageUrl || '',
      link: actionLink || '/venues',
      sender: req.user._id,
      senderName: req.user.name || req.user.email || 'Venue Owner',
      senderEmail: req.user.email || '',
      senderRole: 'owner',
      source: 'owner_broadcast',
      targetType: targetAudience,
      targetValue: selectedVenueObj?.businessName || targetAudience,
      targetRole: 'customer',
      venue: venueId || null,
      venueName: selectedVenueObj?.businessName || '',
      recipientCount: validCustomerIds.length,
      pushResult,
      hasInApp: validCustomerIds.length > 0,
      legacyNotificationId: historyDoc._id,
      data: {
        targetAudience,
        deliveredCount: validCustomerIds.length,
        venueId: venueId ? String(venueId) : null
      }
    });

    res.json({
      success: true,
      message: `Notification sent to ${validCustomerIds.length} customer(s) (${pushResult.successCount || 0} FCM device push, ${validCustomerIds.length} in-app)!`,
      deliveredCount: validCustomerIds.length,
      fcmSuccessCount: pushResult.successCount || 0,
      fcmFailureCount: pushResult.failureCount || 0,
      usedThisMonth: usedThisMonth + chargeCount,
      monthlyLimit,
      notification: historyDoc
    });
  } catch (error) {
    console.error('Owner push notification error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

router.get('/push-notifications', async (req, res) => {
  try {
    const venueId = req.query.venueId || null;
    const subInfo = await getEffectiveEntitySubscription({
      userId: req.user._id,
      role: 'owner',
      venueId
    });
    const monthlyLimit = Number(subInfo?.details?.limits?.monthlyPushNotifications ?? 0);
    const hasAccess = Boolean(subInfo?.details?.limits?.pushNotifications) && monthlyLimit > 0;
    if (!hasAccess) {
      return res.json({
        success: true,
        requiresUpgrade: true,
        currentPlan: subInfo?.plan || 'free',
        requiredPlan: 'monthly',
        monthlyLimit: 0,
        usedThisMonth: 0,
        remainingThisMonth: 0,
        history: []
      });
    }

    const Notification = require('../models/Notification');
    const { monthStart, monthEnd } = getIstMonthBounds();
    const [history, monthlyDocs] = await Promise.all([
      Notification.find({
        userId: req.user._id,
        role: 'owner_sent_history'
      }).sort('-createdAt').limit(50),
      Notification.find({
        userId: req.user._id,
        role: 'owner_sent_history',
        createdAt: { $gte: monthStart, $lt: monthEnd },
        ...(venueId ? { 'data.venueId': String(venueId) } : {})
      }).select('data.deliveredCount').lean()
    ]);

    const usedThisMonth = (monthlyDocs || []).reduce((sum, n) => sum + Number(n?.data?.deliveredCount ?? 1), 0);

    res.json({
      success: true,
      requiresUpgrade: false,
      currentPlan: subInfo?.plan || 'monthly',
      monthlyLimit,
      usedThisMonth,
      remainingThisMonth: Math.max(0, monthlyLimit - usedThisMonth),
      history
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;

