const express = require('express');
const { buildVenueTypeFilterCondition, buildVenueTypeQueryRegex } = require('../utils/venueTypeHelper');
const { buildServiceCategoryFilter, getServiceCategoryAliases } = require('../utils/venueSyncHelper');
const { startOfDayIST, endOfDayIST } = require('../utils/istDate');
const memoryCache = require('../utils/cache');
const {
  sendServiceModerationEmail,
  sendWithdrawalStatusEmail,
  sendSubscriptionActivationEmail
} = require('../utils/emailService');

const invalidateServiceCache = () => {
  memoryCache.del('services:categories');
  memoryCache.delByPrefix('public:vendor-services:');
};
const {
  getPendingVenues,
  approveVenue,
  rejectVenue,
  suspendVenue,
  activateVenue,
  updateVenueSettings,
  getCommissionSettings,
  updateCommissionRate,
  getPlatformSettings,
  updatePlatformSettings,
  getEarningsReport,
  getDashboardStats,
  getAllUsers,
  getUser,
  updateUserStatus,
  resetUserPassword,
  getAllBookings,
  getBooking,
  getAllPayments,
  getPayment,
  getVenueAnalytics,
  getReports,
  getTermsConditions,
  updateTermsConditions,
  getAllHeroSlides,
  createHeroSlide,
  updateHeroSlide,
  deleteHeroSlide,
  getContactSettings,
  updateContactSettings,
  getAllEmployees,
  createEmployee,
  updateEmployee,
  deleteEmployee,
  toggleEmployeeStatus,
  getAllSubAdmins,
  createSubAdmin,
  updateSubAdmin,
  deleteSubAdmin,
  toggleSubAdminStatus,
  settleBookingManual,
  settleServiceBookingManual,
  getAllAmbassadors,
  getAmbassadorDetails,
  updateAmbassadorStatus,
  getAllAmbassadorPayouts,
  updateAmbassadorPayoutStatus,
  adminQuickEditVenue,
  updateVenueStatus,
  updateVenueBookingStatus,
  verifyAmbassadorReel
} = require('../controllers/adminController');
const { protect, authorize, checkPermission } = require('../middleware/auth');
const { upload } = require('../middleware/upload');
const { uploadAuthImage } = require('../controllers/authImagesController');
const { getAdminPopup, saveAdminPopup, deleteAdminPopup } = require('../controllers/popupController');
const { normalizeRefundAttempt } = require('../utils/refundHelper');
const { sendBookingNotifications } = require('../utils/bookingNotificationHelper');
const { logAudit, logStatusChange, extractClientIp } = require('../utils/auditLogger');

const router = express.Router();

// Auth Images & Popup Banner Routes
router.post('/auth-images', protect, authorize('admin', 'subadmin'), upload.single('image'), uploadAuthImage);
router.get('/popup', protect, authorize('admin', 'subadmin'), getAdminPopup);
router.post('/popup', protect, authorize('admin', 'subadmin'), upload.single('image'), saveAdminPopup);
router.delete('/popup', protect, authorize('admin', 'subadmin'), deleteAdminPopup);

// Hero Slides routes (with explicit auth)
router.get('/hero-slides', protect, authorize('admin'), checkPermission('heroSlides'), getAllHeroSlides);
router.post('/hero-slides', protect, authorize('admin'), checkPermission('heroSlides'), upload.fields([{ name: 'image', maxCount: 1 }, { name: 'video', maxCount: 1 }, { name: 'mobileImage', maxCount: 1 }, { name: 'mobileVideo', maxCount: 1 }, { name: 'media', maxCount: 1 }]), createHeroSlide);
router.put('/hero-slides/:id', protect, authorize('admin'), checkPermission('heroSlides'), upload.fields([{ name: 'image', maxCount: 1 }, { name: 'video', maxCount: 1 }, { name: 'mobileImage', maxCount: 1 }, { name: 'mobileVideo', maxCount: 1 }, { name: 'media', maxCount: 1 }]), updateHeroSlide);
router.delete('/hero-slides/:id', protect, authorize('admin'), checkPermission('heroSlides'), deleteHeroSlide);

// Contact Settings routes
router.route('/contact-settings')
  .get(protect, authorize('admin'), checkPermission('settings'), getContactSettings)
  .put(protect, authorize('admin'), checkPermission('settings'), updateContactSettings);

// Employee Management routes
router.route('/employees')
  .get(protect, authorize('admin'), checkPermission('employees'), getAllEmployees)
  .post(protect, authorize('admin'), checkPermission('employees'), createEmployee);

router.route('/employees/:id')
  .put(protect, authorize('admin'), checkPermission('employees'), updateEmployee)
  .delete(protect, authorize('admin'), checkPermission('employees'), deleteEmployee);

router.put('/employees/:id/status', protect, authorize('admin'), checkPermission('employees'), toggleEmployeeStatus);

// SubAdmin Management routes (main admin or explicit subadmins permission)
router.route('/subadmins')
  .get(protect, authorize('admin'), checkPermission('subadmins'), getAllSubAdmins)
  .post(protect, authorize('admin'), checkPermission('subadmins'), createSubAdmin);

router.route('/subadmins/:id')
  .put(protect, authorize('admin'), checkPermission('subadmins'), updateSubAdmin)
  .delete(protect, authorize('admin'), checkPermission('subadmins'), deleteSubAdmin);

router.put('/subadmins/:id/status', protect, authorize('admin'), checkPermission('subadmins'), toggleSubAdminStatus);

// Venue routes
// Admin: Get ALL venues (all statuses) — protected, with pagination + search + filter
router.get('/venues', protect, authorize('admin', 'subadmin'), checkPermission(['venues', 'offlineBookings', 'bookings']), async (req, res) => {
  try {
    const Venue = require('../models/Venue');
    const Booking = require('../models/Booking');
    const VenueReview = require('../models/VenueReview');
    const Subscription = require('../models/Subscription');
    const { status, search, venueType, owner, ambassador, source, listingSource, verified, state, city, hasMapPin, hasRemark, page = 1, limit = 12, export: isExport, startDate, endDate } = req.query;
    const { PAID_PLAN_KEYS, normalizePlanKey } = require('../config/subscriptionPlans');
    const now = new Date();
    const activeSubs = await Subscription.find({
      status: 'active',
      plan: { $in: [...PAID_PLAN_KEYS, 'pro', 'business', 'custom'] },
      $or: [{ expiryDate: null }, { expiryDate: { $gt: now } }]
    }).select('owner venue plan').sort({ createdAt: -1 }).lean();

    const venueSubMap = new Map();
    const unassignedOwnerSubMap = new Map();
    activeSubs.forEach((sub) => {
      const norm = normalizePlanKey(sub.plan);
      if (sub.venue) {
        const vk = String(sub.venue);
        if (!venueSubMap.has(vk)) venueSubMap.set(vk, norm);
      } else if (sub.owner) {
        const ok = String(sub.owner);
        if (!unassignedOwnerSubMap.has(ok)) unassignedOwnerSubMap.set(ok, norm);
      }
    });
    const paidVenueIds = [...venueSubMap.keys()];
    const paidUnassignedOwnerIds = [...unassignedOwnerSubMap.keys()];

    const query = {};
    if (status && status !== 'all') query.status = status;
    if (hasRemark === 'true') {
      query.ambassadorRemark = { $exists: true, $nin: ['', null] };
    }
    if (verified === 'verified' || verified === 'true') query.isVerified = true;
    else if (verified === 'info' || verified === 'false') query.isVerified = { $ne: true };
    else if (verified === 'trusted' || verified === 'subscription') {
      query.$and = [
        ...(query.$and || []),
        {
          $or: [
            ...(paidVenueIds.length > 0 ? [{ _id: { $in: paidVenueIds } }] : []),
            ...(paidUnassignedOwnerIds.length > 0 ? [{ owner: { $in: paidUnassignedOwnerIds } }] : []),
            ...(paidVenueIds.length === 0 && paidUnassignedOwnerIds.length === 0 ? [{ _id: { $in: [] } }] : [])
          ]
        }
      ];
      if (owner) query.owner = owner;
    } else if (verified === 'free') {
      if (paidVenueIds.length > 0) query._id = { $nin: paidVenueIds };
      if (paidUnassignedOwnerIds.length > 0) query.owner = { $nin: paidUnassignedOwnerIds };
      if (owner) query.owner = paidUnassignedOwnerIds.includes(String(owner)) ? { $in: [] } : owner;
    }
    if (venueType && venueType !== 'all') {
      const vtCond = await buildVenueTypeFilterCondition(venueType);
      if (vtCond) query.$and = [...(query.$and || []), vtCond];
    }
    if (state && state !== 'all') query['location.state'] = { $regex: String(state).trim(), $options: 'i' };
    if (city && city !== 'all') query['location.city'] = { $regex: String(city).trim(), $options: 'i' };
    if (hasMapPin === 'true') {
      query.$and = [
        ...(query.$and || []),
        {
          $or: [
            { 'location.geoLocation.coordinates.0': { $exists: true } },
            { 'location.googleMapLink': { $regex: '-?\\d+\\.\\d+', $options: 'i' } }
          ]
        }
      ];
    } else if (hasMapPin === 'false') {
      query['location.geoLocation.coordinates.0'] = { $exists: false };
    }
    if (owner && !['trusted', 'subscription', 'free'].includes(verified)) query.owner = owner;
    if (ambassador) query.ambassador = ambassador;

    // Date Filter (createdAt in IST / Asia/Kolkata)
    if (startDate || endDate) {
      query.createdAt = {};
      if (startDate) {
        query.createdAt.$gte = startOfDayIST(startDate);
      }
      if (endDate) {
        query.createdAt.$lte = endOfDayIST(endDate);
      }
    }

    const sourceFilter = source || listingSource;
    if (sourceFilter === 'ambassador') {
      query.$or = [{ listingSource: 'ambassador' }, { ambassador: { $exists: true, $ne: null } }];
    } else if (sourceFilter === 'city_partner' || sourceFilter === 'cvp') {
      query.$or = [{ listingSource: 'city_partner' }, { cityPartner: { $exists: true, $ne: null } }];
    } else if (sourceFilter === 'admin') {
      query.$or = [{ listingSource: 'admin' }, { addedByAdmin: { $exists: true, $ne: null } }];
    } else if (sourceFilter === 'owner') {
      query.listingSource = 'owner';
      query.ambassador = null;
      query.addedByAdmin = null;
      query.cityPartner = null;
    }

    if (search) {
      const searchConditions = [
        { businessName: { $regex: search, $options: 'i' } },
        { 'location.city': { $regex: search, $options: 'i' } },
        { 'location.area': { $regex: search, $options: 'i' } },
        { sku: { $regex: search, $options: 'i' } },
        { venueId: { $regex: search, $options: 'i' } }
      ];
      if (query.$or) {
        query.$and = [{ $or: query.$or }, { $or: searchConditions }];
        delete query.$or;
      } else {
        query.$or = searchConditions;
      }
    }

    if (isExport === 'true') {
      const venues = await Venue.find(query)
        .populate('owner', 'userId name email phone')
        .populate('ambassador', 'userId name email phone referralCode')
        .populate('addedByAdmin', 'userId name email role phone')
        .populate('cityPartner', 'partnerId city state tier organizationName')
        .populate('cityPartnerExecutive', 'name email phone cvpTeamRole role')
        .sort('-createdAt');
      
      // Calculate stats for all venues in export
      const venueIds = venues.map(v => v._id);
      
      // Get booking counts and earnings per venue
      const bookingStats = await Booking.aggregate([
        { $match: { venue: { $in: venueIds }, paymentStatus: 'paid' } },
        { $group: {
          _id: '$venue',
          totalBookings: { $sum: 1 },
          totalEarnings: { $sum: '$ownerEarnings' }
        }}
      ]);
      
      // Get rating per venue
      const ratingStats = await VenueReview.aggregate([
        { $match: { venue: { $in: venueIds } } },
        { $group: {
          _id: '$venue',
          avgRating: { $avg: '$rating' }
        }}
      ]);
      
      // Create maps for quick lookup
      const bookingMap = {};
      bookingStats.forEach(stat => {
        bookingMap[stat._id.toString()] = {
          totalBookings: stat.totalBookings,
          totalEarnings: Math.round(stat.totalEarnings || 0)
        };
      });
      
      const ratingMap = {};
      ratingStats.forEach(stat => {
        ratingMap[stat._id.toString()] = Number((stat.avgRating || 0).toFixed(1));
      });
      
      // Attach stats to venues
      const { safeDecryptBankDetails } = require('../utils/encryption');
      const venuesWithStats = venues.map(venue => {
        const venueObj = venue.toObject();
        if (venueObj.bankDetails) venueObj.bankDetails = safeDecryptBankDetails(venueObj.bankDetails);
        const venueId = venue._id.toString();
        const ownerKey = venueObj.owner?._id ? String(venueObj.owner._id) : (venueObj.owner ? String(venueObj.owner) : null);
        const venuePlan = venueSubMap.get(venueId) || (ownerKey ? (unassignedOwnerSubMap.get(ownerKey) || 'free') : 'free');
        venueObj.totalBookings = bookingMap[venueId]?.totalBookings || 0;
        venueObj.totalEarnings = bookingMap[venueId]?.totalEarnings || 0;
        venueObj.rating = ratingMap[venueId] || 0;
        venueObj.ownerPlan = venuePlan;
        venueObj.venuePlan = venuePlan;
        venueObj.hasActiveSubscription = venuePlan !== 'free' && venuePlan !== 'starter';
        venueObj.isTrusted = venueObj.hasActiveSubscription;
        return venueObj;
      });
      
      return res.json({ success: true, venues: venuesWithStats });
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const [venues, total] = await Promise.all([
      Venue.find(query)
        .populate('owner', 'userId name email phone')
        .populate('ambassador', 'userId name email phone referralCode')
        .populate('addedByAdmin', 'userId name email role phone')
        .populate('cityPartner', 'partnerId city state tier organizationName')
        .populate('cityPartnerExecutive', 'name email phone cvpTeamRole role')
        .sort('-createdAt')
        .skip(skip)
        .limit(parseInt(limit)),
      Venue.countDocuments(query)
    ]);
    
    // Backfill permanent venueId for any legacy venue in the current page that lacks one
    await Promise.all(
      venues
        .filter((v) => !v.venueId)
        .map(async (v) => {
          try {
            const Counter = require('../models/Counter');
            const year = (v.createdAt ? new Date(v.createdAt) : new Date()).getFullYear();
            const seq = await Counter.getNextSequence(`venue_${year}`);
            const generatedId = `RM-VEN-${year}-${String(seq).padStart(4, '0')}`;
            await Venue.updateOne({ _id: v._id, venueId: { $exists: false } }, { $set: { venueId: generatedId } });
            v.venueId = generatedId;
          } catch (_) {}
        })
    );

    // Calculate stats for paginated venues
    const venueIds = venues.map(v => v._id);
    
    // Get booking counts and earnings per venue
    const bookingStats = await Booking.aggregate([
      { $match: { venue: { $in: venueIds }, paymentStatus: 'paid' } },
      { $group: {
        _id: '$venue',
        totalBookings: { $sum: 1 },
        totalEarnings: { $sum: '$ownerEarnings' }
      }}
    ]);
    
    // Get rating per venue
    const ratingStats = await VenueReview.aggregate([
      { $match: { venue: { $in: venueIds } } },
      { $group: {
        _id: '$venue',
        avgRating: { $avg: '$rating' }
      }}
    ]);
    
    // Create maps for quick lookup
    const bookingMap = {};
    bookingStats.forEach(stat => {
      bookingMap[stat._id.toString()] = {
        totalBookings: stat.totalBookings,
        totalEarnings: Math.round(stat.totalEarnings || 0)
      };
    });
    
    const ratingMap = {};
    ratingStats.forEach(stat => {
      ratingMap[stat._id.toString()] = Number((stat.avgRating || 0).toFixed(1));
    });
    
    // Attach stats to venues
    const { safeDecryptBankDetails } = require('../utils/encryption');
    const venuesWithStats = venues.map(venue => {
      const venueObj = venue.toObject();
      if (venueObj.bankDetails) venueObj.bankDetails = safeDecryptBankDetails(venueObj.bankDetails);
      const venueId = venue._id.toString();
      const ownerKey = venueObj.owner?._id ? String(venueObj.owner._id) : (venueObj.owner ? String(venueObj.owner) : null);
      const venuePlan = venueSubMap.get(venueId) || (ownerKey ? (unassignedOwnerSubMap.get(ownerKey) || 'free') : 'free');
      venueObj.totalBookings = bookingMap[venueId]?.totalBookings || 0;
      venueObj.totalEarnings = bookingMap[venueId]?.totalEarnings || 0;
      venueObj.rating = ratingMap[venueId] || 0;
      venueObj.ownerPlan = venuePlan;
      venueObj.venuePlan = venuePlan;
      venueObj.hasActiveSubscription = venuePlan !== 'free' && venuePlan !== 'starter';
      venueObj.isTrusted = venueObj.hasActiveSubscription;
      return venueObj;
    });
    
    // Stats always on full dataset (no filters for stats)
    const [totalAll, approved, pending, rejected, resubmitted, suspended, withRemarks] = await Promise.all([
      Venue.countDocuments({}),
      Venue.countDocuments({ status: 'approved' }),
      Venue.countDocuments({ status: 'pending' }),
      Venue.countDocuments({ status: 'rejected' }),
      Venue.countDocuments({ status: 'resubmitted' }),
      Venue.countDocuments({ status: 'suspended' }),
      Venue.countDocuments({ ambassadorRemark: { $exists: true, $nin: ['', null] } }),
    ]);
    res.json({
      success: true,
      count: venuesWithStats.length,
      total,
      totalPages: Math.ceil(total / parseInt(limit)),
      currentPage: parseInt(page),
      venues: venuesWithStats,
      stats: { total: totalAll, approved, pending, rejected, resubmitted, suspended, withRemarks }
    });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});
router.get('/venues/pending', protect, authorize('admin', 'subadmin'), checkPermission('venues'), getPendingVenues);
router.put('/venues/:id/approve', protect, authorize('admin', 'subadmin'), checkPermission('venues'), approveVenue);
router.put('/venues/:id/reject', protect, authorize('admin', 'subadmin'), checkPermission('venues'), rejectVenue);
router.put('/venues/:id/suspend', protect, authorize('admin', 'subadmin'), checkPermission('venues'), suspendVenue);
router.put('/venues/:id/activate', protect, authorize('admin', 'subadmin'), checkPermission('venues'), activateVenue);
router.put('/venues/:id/status', protect, authorize('admin', 'subadmin'), checkPermission('venues'), updateVenueStatus);
router.put('/venues/:id/booking-status', protect, authorize('admin', 'subadmin'), checkPermission('venues'), updateVenueBookingStatus);
router.put('/venues/:id/reel-verify', protect, authorize('admin', 'subadmin'), checkPermission('venues'), verifyAmbassadorReel);
router.put('/venues/:id/settings', protect, authorize('admin', 'subadmin'), checkPermission('venues'), updateVenueSettings);
router.put('/venues/:id/quick-edit', protect, authorize('admin', 'subadmin'), checkPermission('venues'), adminQuickEditVenue);

// User routes
router.get('/users', protect, authorize('admin'), checkPermission('users'), getAllUsers);
router.get('/users/:id', protect, authorize('admin'), checkPermission('users'), getUser);
router.put('/users/:id/status', protect, authorize('admin'), checkPermission('users'), updateUserStatus);
router.put('/users/:id/reset-password', protect, authorize('admin'), checkPermission('users'), resetUserPassword);

// Booking routes
router.get('/bookings', protect, authorize('admin'), checkPermission('bookings'), getAllBookings);
router.get('/bookings/:id', protect, authorize('admin'), checkPermission('bookings'), getBooking);

// Payment routes
router.get('/payments/venue-analytics', protect, authorize('admin'), checkPermission('payments'), getVenueAnalytics);
router.get('/payments', protect, authorize('admin'), checkPermission('payments'), getAllPayments);
router.get('/payments/:id', protect, authorize('admin'), checkPermission('payments'), getPayment);


// Expense routes (supports Head -> Sub-Head -> Saved Vendor Ledger)
router.get('/expenses', protect, authorize('admin'), checkPermission('expenses'), async (req, res) => {
  try {
    const Expense = require('../models/Expense');
    require('../models/ExpenseVendor');
    const { dateFilter, fyYear, from, to, head, vendorId, paymentMode, search } = req.query;

    let query = {};
    if (dateFilter === 'fy' && fyYear) {
      const y = parseInt(fyYear, 10);
      query.expenseDate = { $gte: new Date(`${y}-04-01T00:00:00`), $lte: new Date(`${y + 1}-03-31T23:59:59`) };
    } else if (dateFilter === 'custom' && from && to) {
      query.expenseDate = { $gte: new Date(from + 'T00:00:00'), $lte: new Date(to + 'T23:59:59') };
    }
    if (head && head !== 'all') query.head = head;
    if (vendorId && vendorId !== 'all') query.vendor = vendorId;
    if (paymentMode && paymentMode !== 'all') query.paymentMode = paymentMode;
    if (search && search.trim()) {
      const rx = { $regex: search.trim(), $options: 'i' };
      query.$or = [
        { head: rx },
        { subHead: rx },
        { vendorName: rx },
        { invoiceNo: rx },
        { referenceNo: rx },
        { remark: rx },
      ];
    }

    const expenses = await Expense.find(query)
      .populate('createdBy', 'name email role')
      .populate('vendor', 'name phone email gstin paymentDetails')
      .sort('-expenseDate');

    const totalExpenditure = expenses.reduce((sum, e) => sum + (e.amount || 0), 0);
    const totalGstInput = expenses.reduce((sum, e) => sum + (e.gstAmount || 0), 0);
    const totalTds = expenses.reduce((sum, e) => sum + (e.tdsDeducted || 0), 0);

    // Group breakdown by Head and Vendor for visual summary
    const headMap = {};
    const vendorMap = {};
    expenses.forEach((e) => {
      const hKey = e.head || 'Uncategorized';
      if (!headMap[hKey]) headMap[hKey] = { head: hKey, amount: 0, count: 0, gst: 0 };
      headMap[hKey].amount += e.amount || 0;
      headMap[hKey].gst += e.gstAmount || 0;
      headMap[hKey].count += 1;

      const vName = e.vendor?.name || e.vendorName || 'Direct / No Vendor';
      const vKey = e.vendor?._id ? String(e.vendor._id) : `name:${vName.toLowerCase()}`;
      if (!vendorMap[vKey]) vendorMap[vKey] = { vendorId: e.vendor?._id || null, name: vName, amount: 0, count: 0, gst: 0 };
      vendorMap[vKey].amount += e.amount || 0;
      vendorMap[vKey].gst += e.gstAmount || 0;
      vendorMap[vKey].count += 1;
    });

    const byHead = Object.values(headMap).sort((a, b) => b.amount - a.amount);
    const byVendor = Object.values(vendorMap).sort((a, b) => b.amount - a.amount);

    res.json({
      success: true,
      expenses,
      summary: {
        totalExpenditure,
        totalGstInput,
        totalTds,
        totalRecords: expenses.length,
        topHead: byHead[0] || null,
        topVendor: byVendor.find((v) => v.vendorId) || byVendor[0] || null,
        byHead,
        byVendor,
      },
    });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

router.post('/expenses', protect, authorize('admin'), checkPermission('expenses'), async (req, res) => {
  try {
    const Expense = require('../models/Expense');
    const ExpenseHead = require('../models/ExpenseHead');
    const ExpenseVendor = require('../models/ExpenseVendor');
    const {
      head, name, subHead, vendorId, vendorName, paymentMode,
      invoiceNo, referenceNo, gstAmount, tdsDeducted, amount, remark, expenseDate
    } = req.body;
    const finalHead = (name || head || '').trim();
    if (!finalHead) return res.status(400).json({ success: false, message: 'Expense head is required' });
    if (amount === undefined || amount === null || Number(amount) < 0) {
      return res.status(400).json({ success: false, message: 'Valid amount is required' });
    }

    let resolvedVendorName = (vendorName || '').trim();
    let resolvedVendorId = vendorId || null;
    if (resolvedVendorId) {
      const vDoc = await ExpenseVendor.findById(resolvedVendorId).select('name').lean();
      if (vDoc) resolvedVendorName = vDoc.name;
      else resolvedVendorId = null;
    }

    const cleanSub = (subHead || '').trim();
    const expense = await Expense.create({
      head: finalHead,
      subHead: cleanSub,
      vendor: resolvedVendorId,
      vendorName: resolvedVendorName,
      paymentMode: paymentMode || 'UPI',
      invoiceNo: (invoiceNo || '').trim(),
      referenceNo: (referenceNo || '').trim(),
      gstAmount: Math.max(0, Number(gstAmount || 0)),
      tdsDeducted: Math.max(0, Number(tdsDeducted || 0)),
      amount: Number(amount),
      remark: (remark || '').trim(),
      expenseDate: expenseDate ? new Date(expenseDate) : new Date(),
      createdBy: req.user.id
    });

    // Auto-sync head & subHead to ExpenseHead master
    if (cleanSub) {
      await ExpenseHead.updateOne(
        { name: new RegExp(`^${finalHead.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
        { $addToSet: { subHeads: cleanSub } }
      ).catch(() => {});
    }

    const populated = await Expense.findById(expense._id)
      .populate('createdBy', 'name email role')
      .populate('vendor', 'name phone email gstin paymentDetails');
    res.status(201).json({ success: true, message: 'Expense added', expense: populated });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

router.put('/expenses/:id', protect, authorize('admin'), checkPermission('expenses'), async (req, res) => {
  try {
    const Expense = require('../models/Expense');
    const ExpenseHead = require('../models/ExpenseHead');
    const ExpenseVendor = require('../models/ExpenseVendor');
    const {
      head, name, subHead, vendorId, vendorName, paymentMode,
      invoiceNo, referenceNo, gstAmount, tdsDeducted, amount, remark, expenseDate
    } = req.body;
    const finalHead = (name || head || '').trim();
    if (!finalHead) return res.status(400).json({ success: false, message: 'Expense head is required' });
    if (amount === undefined || amount === null || Number(amount) < 0)
      return res.status(400).json({ success: false, message: 'Valid amount is required' });

    let resolvedVendorName = (vendorName || '').trim();
    let resolvedVendorId = vendorId || null;
    if (resolvedVendorId) {
      const vDoc = await ExpenseVendor.findById(resolvedVendorId).select('name').lean();
      if (vDoc) resolvedVendorName = vDoc.name;
      else resolvedVendorId = null;
    }

    const cleanSub = (subHead || '').trim();
    const expense = await Expense.findByIdAndUpdate(
      req.params.id,
      {
        head: finalHead,
        subHead: cleanSub,
        vendor: resolvedVendorId,
        vendorName: resolvedVendorName,
        paymentMode: paymentMode || 'UPI',
        invoiceNo: (invoiceNo || '').trim(),
        referenceNo: (referenceNo || '').trim(),
        gstAmount: Math.max(0, Number(gstAmount || 0)),
        tdsDeducted: Math.max(0, Number(tdsDeducted || 0)),
        amount: Number(amount),
        remark: (remark || '').trim(),
        expenseDate: expenseDate ? new Date(expenseDate) : new Date()
      },
      { new: true }
    )
      .populate('createdBy', 'name email role')
      .populate('vendor', 'name phone email gstin paymentDetails');
    if (!expense) return res.status(404).json({ success: false, message: 'Expense not found' });

    if (cleanSub) {
      await ExpenseHead.updateOne(
        { name: new RegExp(`^${finalHead.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
        { $addToSet: { subHeads: cleanSub } }
      ).catch(() => {});
    }

    res.json({ success: true, expense });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

router.delete('/expenses/:id', protect, authorize('admin'), checkPermission('expenses'), async (req, res) => {
  try {
    const Expense = require('../models/Expense');
    await Expense.findByIdAndDelete(req.params.id);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// Expense Heads CRUD (with Sub-Heads support)
router.get('/expense-heads', protect, authorize('admin'), checkPermission('expenses'), async (req, res) => {
  try {
    const ExpenseHead = require('../models/ExpenseHead');
    const heads = await ExpenseHead.find().sort('name');
    res.json({ success: true, heads });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

router.post('/expense-heads', protect, authorize('admin'), checkPermission('expenses'), async (req, res) => {
  try {
    const ExpenseHead = require('../models/ExpenseHead');
    const { name, subHeads } = req.body;
    if (!name?.trim()) return res.status(400).json({ success: false, message: 'Head name is required' });
    const parsedSubs = Array.isArray(subHeads)
      ? subHeads.map((s) => String(s || '').trim()).filter(Boolean)
      : String(subHeads || '').split(',').map((s) => s.trim()).filter(Boolean);
    const head = await ExpenseHead.create({ name: name.trim(), subHeads: Array.from(new Set(parsedSubs)), createdBy: req.user.id });
    res.status(201).json({ success: true, head });
  } catch (e) {
    if (e.code === 11000) return res.status(400).json({ success: false, message: 'Head already exists' });
    res.status(500).json({ success: false, message: e.message });
  }
});

router.put('/expense-heads/:id', protect, authorize('admin'), checkPermission('expenses'), async (req, res) => {
  try {
    const ExpenseHead = require('../models/ExpenseHead');
    const { name, subHeads } = req.body;
    const update = {};
    if (name?.trim()) update.name = name.trim();
    if (subHeads !== undefined) {
      const parsedSubs = Array.isArray(subHeads)
        ? subHeads.map((s) => String(s || '').trim()).filter(Boolean)
        : String(subHeads || '').split(',').map((s) => s.trim()).filter(Boolean);
      update.subHeads = Array.from(new Set(parsedSubs));
    }
    const head = await ExpenseHead.findByIdAndUpdate(req.params.id, update, { new: true });
    if (!head) return res.status(404).json({ success: false, message: 'Head not found' });
    res.json({ success: true, head });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

router.delete('/expense-heads/:id', protect, authorize('admin'), checkPermission('expenses'), async (req, res) => {
  try {
    const ExpenseHead = require('../models/ExpenseHead');
    await ExpenseHead.findByIdAndDelete(req.params.id);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// Expense Vendors / Payees CRUD with live Spend Ledger aggregation
router.get('/expense-vendors', protect, authorize('admin'), checkPermission('expenses'), async (req, res) => {
  try {
    const ExpenseVendor = require('../models/ExpenseVendor');
    const Expense = require('../models/Expense');
    const { dateFilter, fyYear, from, to } = req.query;

    let periodMatch = {};
    if (dateFilter === 'fy' && fyYear) {
      const y = parseInt(fyYear, 10);
      periodMatch = { expenseDate: { $gte: new Date(`${y}-04-01T00:00:00`), $lte: new Date(`${y + 1}-03-31T23:59:59`) } };
    } else if (dateFilter === 'custom' && from && to) {
      periodMatch = { expenseDate: { $gte: new Date(from + 'T00:00:00'), $lte: new Date(to + 'T23:59:59') } };
    }

    const [vendors, allTimeStats, periodStats] = await Promise.all([
      ExpenseVendor.find({}).sort('name').lean(),
      Expense.aggregate([
        { $match: { vendor: { $ne: null } } },
        { $group: { _id: '$vendor', totalSpent: { $sum: '$amount' }, totalGst: { $sum: { $ifNull: ['$gstAmount', 0] } }, billsCount: { $sum: 1 }, lastExpenseDate: { $max: '$expenseDate' } } },
      ]),
      Expense.aggregate([
        { $match: { ...periodMatch, vendor: { $ne: null } } },
        { $group: { _id: '$vendor', periodSpent: { $sum: '$amount' }, periodGst: { $sum: { $ifNull: ['$gstAmount', 0] } }, periodBills: { $sum: 1 } } },
      ]),
    ]);

    const allMap = new Map(allTimeStats.map((s) => [String(s._id), s]));
    const perMap = new Map(periodStats.map((s) => [String(s._id), s]));

    const enriched = vendors.map((v) => {
      const a = allMap.get(String(v._id)) || {};
      const p = perMap.get(String(v._id)) || {};
      return {
        ...v,
        totalSpent: Math.round((a.totalSpent || 0) * 100) / 100,
        totalGst: Math.round((a.totalGst || 0) * 100) / 100,
        billsCount: a.billsCount || 0,
        lastExpenseDate: a.lastExpenseDate || null,
        periodSpent: Math.round((p.periodSpent || 0) * 100) / 100,
        periodGst: Math.round((p.periodGst || 0) * 100) / 100,
        periodBills: p.periodBills || 0,
      };
    });

    res.json({ success: true, vendors: enriched });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

router.post('/expense-vendors', protect, authorize('admin'), checkPermission('expenses'), async (req, res) => {
  try {
    const ExpenseVendor = require('../models/ExpenseVendor');
    const { name, phone, email, defaultHead, defaultSubHead, gstin, pan, paymentDetails, notes } = req.body;
    if (!name?.trim()) return res.status(400).json({ success: false, message: 'Vendor name is required' });
    const vendor = await ExpenseVendor.create({
      name: name.trim(),
      phone: (phone || '').trim(),
      email: (email || '').trim(),
      defaultHead: (defaultHead || '').trim(),
      defaultSubHead: (defaultSubHead || '').trim(),
      gstin: (gstin || '').trim().toUpperCase(),
      pan: (pan || '').trim().toUpperCase(),
      paymentDetails: (paymentDetails || '').trim(),
      notes: (notes || '').trim(),
      createdBy: req.user.id,
    });
    res.status(201).json({ success: true, vendor });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

router.put('/expense-vendors/:id', protect, authorize('admin'), checkPermission('expenses'), async (req, res) => {
  try {
    const ExpenseVendor = require('../models/ExpenseVendor');
    const { name, phone, email, defaultHead, defaultSubHead, gstin, pan, paymentDetails, notes } = req.body;
    if (!name?.trim()) return res.status(400).json({ success: false, message: 'Vendor name is required' });
    const vendor = await ExpenseVendor.findByIdAndUpdate(
      req.params.id,
      {
        name: name.trim(),
        phone: (phone || '').trim(),
        email: (email || '').trim(),
        defaultHead: (defaultHead || '').trim(),
        defaultSubHead: (defaultSubHead || '').trim(),
        gstin: (gstin || '').trim().toUpperCase(),
        pan: (pan || '').trim().toUpperCase(),
        paymentDetails: (paymentDetails || '').trim(),
        notes: (notes || '').trim(),
      },
      { new: true }
    );
    if (!vendor) return res.status(404).json({ success: false, message: 'Vendor not found' });
    res.json({ success: true, vendor });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

router.delete('/expense-vendors/:id', protect, authorize('admin'), checkPermission('expenses'), async (req, res) => {
  try {
    const ExpenseVendor = require('../models/ExpenseVendor');
    await ExpenseVendor.findByIdAndDelete(req.params.id);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// ── Liabilities (Manual + GST + Ambassador Settlements + Venue/Service Settlements, excluding Rejected) ──
router.get('/liabilities', protect, authorize('admin'), checkPermission('expenses'), async (req, res) => {
  try {
    const Liability = require('../models/Liability');
    const AmbassadorPayout = require('../models/AmbassadorPayout');
    require('../models/AmbassadorProfile');
    const WithdrawalRequest = require('../models/WithdrawalRequest');
    const Booking = require('../models/Booking');
    require('../models/Venue');
    const ServiceBooking = require('../models/ServiceBooking');
    require('../models/VendorService');
    const CityPartnerLedger = require('../models/CityPartnerLedger');
    require('../models/CityPartner');
    const { dateFilter, fyYear, from, to, type = 'all', statusFilter = 'all' } = req.query;

    let dateRange = null;
    if (dateFilter === 'fy' && fyYear) {
      const y = parseInt(fyYear, 10);
      dateRange = { $gte: new Date(`${y}-04-01T00:00:00`), $lte: new Date(`${y + 1}-03-31T23:59:59`) };
    } else if (dateFilter === 'custom' && from && to) {
      dateRange = { $gte: new Date(from + 'T00:00:00'), $lte: new Date(to + 'T23:59:59') };
    }
    const createdMatch = dateRange ? { createdAt: dateRange } : {};

    const [manualLiabs, ambPayouts, wdRequests, venueBookings, svcBookings, cvpPayouts] = await Promise.all([
      Liability.find(createdMatch).populate('createdBy', 'name email role').sort('-createdAt').lean(),
      AmbassadorPayout.find({ ...createdMatch, status: { $ne: 'rejected' } })
        .populate('ambassador', 'name email phone referralCode')
        .populate('profile', 'ambassadorId')
        .sort('-createdAt')
        .lean(),
      WithdrawalRequest.find({ ...createdMatch, status: { $ne: 'rejected' } })
        .populate('user', 'name email phone')
        .sort('-createdAt')
        .lean(),
      Booking.find({
        ...createdMatch,
        status: { $in: ['confirmed', 'completed'] },
        paymentStatus: 'paid',
        'refundDetails.refundStatus': { $ne: 'processed' },
      })
        .populate('venue', 'businessName location owner')
        .populate({ path: 'venue', populate: { path: 'owner', select: 'name email phone' } })
        .sort('-createdAt')
        .lean(),
      ServiceBooking.find({
        ...createdMatch,
        status: { $in: ['confirmed', 'completed'] },
        paymentStatus: 'paid',
        'refundDetails.refundStatus': { $ne: 'processed' },
      })
        .populate('service', 'title category city')
        .populate('vendor', 'name email phone companyName')
        .sort('-createdAt')
        .lean(),
      CityPartnerLedger.find({ ...createdMatch, direction: 'debit', sourceType: 'payout_debit', status: { $ne: 'cancelled' } })
        .populate('cityPartner', 'partnerId city state')
        .populate('partnerUser', 'name email phone')
        .sort('-createdAt')
        .lean(),
    ]);

    const manualRows = manualLiabs.map((l) => ({
      ...l,
      sourceType: 'manual',
      sourceId: String(l._id),
      sourceCategory: 'Manual & GST',
    }));

    const ambRows = ambPayouts.map((p) => {
      const isPaid = p.status === 'completed';
      const amt = Number(p.amount || 0);
      return {
        _id: `amb_${p._id}`,
        sourceId: String(p._id),
        sourceType: 'ambassador_payout',
        sourceCategory: 'Ambassador Settlement',
        sourceStatus: p.status,
        title: `Ambassador Settlement — ${p.ambassador?.name || p.profile?.ambassadorId || 'Ambassador'} (${p.payoutNumber})`,
        totalAmount: amt,
        paidAmount: isPaid ? amt : 0,
        payByDate: p.processedAt || p.createdAt,
        createdAt: p.createdAt,
        remark: [
          p.payoutMethod || 'UPI',
          p.payoutDetails?.upiId || p.payoutDetails?.accountHolderName || '',
          p.transactionReference ? `Txn: ${p.transactionReference}` : (isPaid ? 'Paid' : 'Pending payout'),
        ].filter(Boolean).join(' · '),
        payoutDetails: p.payoutDetails,
      };
    });

    const wdRows = wdRequests.map((w) => {
      const isPaid = w.status === 'paid';
      const amt = Number(w.amount || 0);
      return {
        _id: `wd_${w._id}`,
        sourceId: String(w._id),
        sourceType: 'withdrawal_request',
        sourceCategory: w.role === 'vendor' ? 'Vendor Settlement' : 'Venue Settlement',
        sourceStatus: w.status,
        title: `${w.role === 'vendor' ? 'Vendor' : 'Owner'} Withdrawal — ${w.user?.name || 'Partner'} (${w.requestNumber || ''})`,
        totalAmount: amt,
        paidAmount: isPaid ? amt : 0,
        payByDate: w.processedAt || w.createdAt,
        createdAt: w.createdAt,
        remark: [
          w.bankSnapshot?.upiId || w.bankSnapshot?.bankName || 'Bank/UPI',
          w.transactionRef ? `Txn: ${w.transactionRef}` : (isPaid ? 'Paid' : `Status: ${w.status}`),
        ].filter(Boolean).join(' · '),
      };
    });

    const venueRows = venueBookings
      .map((b) => {
        const feeTotal = Number(b.priceBreakdown?.platformFeeTotal || b.platformInvoice?.total || 0);
        const payable = Number(b.ownerEarnings > 0 ? b.ownerEarnings : Math.max(0, Number(b.amount || 0) - feeTotal));
        if (payable <= 0) return null;
        const isPaid = b.settlementStatus === 'settled';
        return {
          _id: `ven_${b._id}`,
          sourceId: String(b._id),
          sourceType: 'venue_settlement',
          sourceCategory: 'Venue Settlement',
          sourceStatus: b.settlementStatus || 'unsettled',
          title: `Venue Settlement — ${b.venue?.businessName || 'Venue'} (${b.bookingNumber})`,
          totalAmount: Math.round(payable * 100) / 100,
          paidAmount: isPaid ? Math.round(payable * 100) / 100 : 0,
          payByDate: b.settlementDetails?.settledAt || b.bookingDate || b.createdAt,
          createdAt: b.createdAt,
          remark: [
            b.venue?.owner?.name ? `Owner: ${b.venue.owner.name}` : '',
            b.settlementDetails?.transactionId
              ? `Txn: ${b.settlementDetails.transactionId}`
              : (b.settlementDetails?.remarks || (isPaid ? 'Settled' : 'Pending settlement')),
          ].filter(Boolean).join(' · '),
        };
      })
      .filter(Boolean);

    const svcRows = svcBookings
      .map((sb) => {
        const feeTotal = Number(sb.pricing?.platformFee || 0) + Number(sb.pricing?.platformFeeGST || 0);
        const payable = Number(sb.vendorEarnings > 0 ? sb.vendorEarnings : Math.max(0, Number(sb.amount || 0) - feeTotal));
        if (payable <= 0) return null;
        const isPaid = sb.settlementStatus === 'settled';
        return {
          _id: `svc_${sb._id}`,
          sourceId: String(sb._id),
          sourceType: 'service_settlement',
          sourceCategory: 'Vendor Settlement',
          sourceStatus: sb.settlementStatus || 'unsettled',
          title: `Vendor Settlement — ${sb.service?.title || sb.vendor?.companyName || 'Service'} (${sb.bookingNumber})`,
          totalAmount: Math.round(payable * 100) / 100,
          paidAmount: isPaid ? Math.round(payable * 100) / 100 : 0,
          payByDate: sb.settlementDetails?.settledAt || sb.eventDate || sb.createdAt,
          createdAt: sb.createdAt,
          remark: [
            sb.vendor?.name ? `Vendor: ${sb.vendor.name}` : '',
            sb.settlementDetails?.transactionId
              ? `Txn: ${sb.settlementDetails.transactionId}`
              : (sb.settlementDetails?.remarks || (isPaid ? 'Settled' : 'Pending settlement')),
          ].filter(Boolean).join(' · '),
        };
      })
      .filter(Boolean);

    const cvpRows = cvpPayouts.map((p) => {
      const isPaid = p.status === 'paid';
      const amt = Number(p.amount || 0);
      const citySuffix = p.cityPartner?.city ? ` (${p.cityPartner.city})` : '';
      return {
        _id: `cvp_${p._id}`,
        sourceId: String(p._id),
        sourceType: 'cvp_settlement',
        sourceCategory: 'CVP Settlement',
        sourceStatus: p.status,
        title: `CVP Settlement — ${p.partnerUser?.name || p.cityPartner?.partnerId || 'City Partner'}${citySuffix}`,
        totalAmount: amt,
        paidAmount: isPaid ? amt : 0,
        payByDate: p.payoutPaidAt || p.createdAt,
        createdAt: p.createdAt,
        remark: [
          p.cityPartner?.partnerId || '',
          p.payoutTransactionRef ? `Txn: ${p.payoutTransactionRef}` : (isPaid ? 'Paid' : 'Requested payout'),
          p.description || '',
        ].filter(Boolean).join(' · '),
      };
    });

    let allLiabilities = [...manualRows, ...ambRows, ...wdRows, ...venueRows, ...svcRows, ...cvpRows]
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    if (type && type !== 'all') {
      allLiabilities = allLiabilities.filter((item) => item.sourceType === type);
    }
    if (statusFilter === 'pending') {
      allLiabilities = allLiabilities.filter((item) => (item.totalAmount || 0) - (item.paidAmount || 0) > 0);
    } else if (statusFilter === 'paid') {
      allLiabilities = allLiabilities.filter((item) => (item.totalAmount || 0) - (item.paidAmount || 0) <= 0);
    }

    const totalAmount = Math.round(allLiabilities.reduce((s, l) => s + (l.totalAmount || 0), 0) * 100) / 100;
    const totalPaid = Math.round(allLiabilities.reduce((s, l) => s + (l.paidAmount || 0), 0) * 100) / 100;
    const totalPending = Math.round((totalAmount - totalPaid) * 100) / 100;

    // Platform direct liabilities (Manual + GST + Ambassador Payouts + CVP Payouts) for Revenue P&L without double-counting escrow owner payouts
    const directItems = [...manualRows, ...ambRows, ...cvpRows];
    const directAmount = Math.round(directItems.reduce((s, l) => s + (l.totalAmount || 0), 0) * 100) / 100;
    const directPaid = Math.round(directItems.reduce((s, l) => s + (l.paidAmount || 0), 0) * 100) / 100;

    res.json({
      success: true,
      liabilities: allLiabilities,
      summary: {
        totalAmount,
        totalPaid,
        totalPending,
        totalRecords: allLiabilities.length,
        directAmount,
        directPaid,
        directPending: Math.round((directAmount - directPaid) * 100) / 100,
      },
    });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

router.post('/liabilities', protect, authorize('admin'), checkPermission('expenses'), async (req, res) => {
  try {
    const Liability = require('../models/Liability');
    const { title, totalAmount, paidAmount, payByDate, remark } = req.body;
    if (!title?.trim()) return res.status(400).json({ success: false, message: 'Title is required' });
    if (!totalAmount || Number(totalAmount) < 0) return res.status(400).json({ success: false, message: 'Valid total amount required' });
    const liability = await Liability.create({
      title: title.trim(), totalAmount: Number(totalAmount),
      paidAmount: Number(paidAmount || 0), payByDate: payByDate ? new Date(payByDate) : null,
      remark: (remark || '').trim(), createdBy: req.user.id
    });
    const populated = await Liability.findById(liability._id).populate('createdBy', 'name email role');
    res.status(201).json({ success: true, liability: populated });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

router.put('/liabilities/:id', protect, authorize('admin'), checkPermission('expenses'), async (req, res) => {
  try {
    const Liability = require('../models/Liability');
    const { title, totalAmount, paidAmount, payByDate, remark } = req.body;
    const liability = await Liability.findById(req.params.id);
    if (!liability) return res.status(404).json({ success: false, message: 'Not found' });
    // Support full edit or just paidAmount update
    const newTotal = totalAmount !== undefined ? Number(totalAmount) : liability.totalAmount;
    const paid = Number(paidAmount !== undefined ? paidAmount : liability.paidAmount);
    if (paid < 0) return res.status(400).json({ success: false, message: 'Paid amount cannot be negative' });
    if (paid > newTotal) return res.status(400).json({ success: false, message: `Paid amount cannot exceed total amount (₹${newTotal.toLocaleString('en-IN')})` });
    if (title !== undefined) liability.title = title.trim();
    if (totalAmount !== undefined) liability.totalAmount = newTotal;
    liability.paidAmount = paid;
    if (payByDate !== undefined) liability.payByDate = payByDate ? new Date(payByDate) : null;
    if (remark !== undefined) liability.remark = (remark || '').trim();
    await liability.save();
    await liability.populate('createdBy', 'name email role');
    res.json({ success: true, liability });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

router.delete('/liabilities/:id', protect, authorize('admin'), checkPermission('expenses'), async (req, res) => {
  try {
    const Liability = require('../models/Liability');
    await Liability.findByIdAndDelete(req.params.id);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// ── Payment Ledger endpoints ──────────────────────────────────────────────
// Admin: record a manual payment (cash/cheque/bank transfer)
router.post('/bookings/:id/ledger/payment', protect, authorize('admin'), async (req, res) => {
  try {
    const Booking = require('../models/Booking');
    const { amount, note, txnId } = req.body;
    if (!amount || amount <= 0) return res.status(400).json({ success: false, message: 'Valid amount required' });

    const booking = await Booking.findById(req.params.id);
    if (!booking) return res.status(404).json({ success: false, message: 'Booking not found' });

    if (!booking.paymentLedger) booking.paymentLedger = { transactions: [], adjustments: [] };
    if (!booking.paymentLedger.transactions) booking.paymentLedger.transactions = [];

    booking.paymentLedger.transactions.push({
      txnId: txnId || `MANUAL-${Date.now()}`,
      type: 'manual_payment',
      amount: Number(amount),
      status: 'completed',
      note: note || 'Manual payment recorded by admin',
      performedBy: req.user.id,
      date: new Date()
    });

    // Update paymentStatus if fully paid
    const totalPaid = booking.paymentLedger.transactions
      .filter(t => ['payment', 'manual_payment'].includes(t.type) && t.status === 'completed')
      .reduce((s, t) => s + t.amount, 0);
    if (totalPaid >= booking.amount) booking.paymentStatus = 'paid';

    await booking.save();
    res.json({ success: true, message: 'Payment recorded', booking });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

// Admin: record a manual refund
router.post('/bookings/:id/ledger/refund', protect, authorize('admin'), async (req, res) => {
  try {
    const Booking = require('../models/Booking');
    const { amount, note, txnId } = req.body;
    if (!amount || amount <= 0) return res.status(400).json({ success: false, message: 'Valid amount required' });

    const booking = await Booking.findById(req.params.id);
    if (!booking) return res.status(404).json({ success: false, message: 'Booking not found' });

    if (!booking.paymentLedger) booking.paymentLedger = { transactions: [], adjustments: [] };
    if (!booking.paymentLedger.transactions) booking.paymentLedger.transactions = [];

    booking.paymentLedger.transactions.push({
      txnId: txnId || `REFUND-${Date.now()}`,
      type: 'manual_refund',
      amount: Number(amount),
      status: 'completed',
      note: note || 'Refund processed by admin',
      performedBy: req.user.id,
      date: new Date()
    });

    // Only change paymentStatus to 'refunded' if booking is cancelled
    // For active bookings (overpaid due to modification), just record in ledger
    if (booking.status === 'cancelled') {
      booking.paymentStatus = 'refunded';
      booking.refundDetails = {
        refundId: txnId || `REFUND-${Date.now()}`,
        refundAmount: Number(amount),
        refundStatus: 'processed',
        refundedAt: new Date(),
        refundReason: note || 'Refund processed by admin'
      };
    }
    // For active bookings — no status change, just ledger entry

    await booking.save();
    res.json({ success: true, message: 'Refund recorded', booking });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

// Admin: Get all cancellations
router.get('/cancellations', protect, authorize('admin'), async (req, res) => {
  try {
    const Booking = require('../models/Booking');
    const { type, from, to } = req.query;
    const match = { status: 'cancelled' };
    if (type && type !== 'all') match.cancellationType = type;
    if (from && to) match.updatedAt = { $gte: new Date(from + 'T00:00:00'), $lte: new Date(to + 'T23:59:59') };
    const cancellations = await Booking.find(match)
      .populate('venue', 'businessName location sku')
      .populate('customer', 'name email phone')
      .populate('cancelledBy', 'name role')
      .sort('-updatedAt');
    res.json({ success: true, cancellations });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// Admin: Cancel a booking with Razorpay refund
router.put('/bookings/:id/cancel', protect, authorize('admin'), async (req, res) => {
  try {
    const Razorpay = require('razorpay');
    const Booking = require('../models/Booking');
    const { reason } = req.body;
    const booking = await Booking.findById(req.params.id);
    if (!booking) return res.status(404).json({ success: false, message: 'Booking not found' });
    if (!['pending', 'confirmed'].includes(booking.status))
      return res.status(400).json({ success: false, message: 'Booking cannot be cancelled' });

    console.log(`\n[ADMIN-CANCEL] ── Admin Cancel ──────────────────────────`);
    console.log(`[ADMIN-CANCEL] Booking   : ${booking.bookingNumber}`);
    console.log(`[ADMIN-CANCEL] PayStatus : ${booking.paymentStatus}`);
    console.log(`[ADMIN-CANCEL] PaymentID : ${booking.paymentDetails?.razorpay_payment_id ?? 'NONE'}`);
    console.log(`[ADMIN-CANCEL] RZP Key   : ${process.env.RAZORPAY_KEY_ID}`);

    const refundAmount = booking.paymentLedger?.totalPaid || booking.amount;
    let refundResult = { success: false, reason: 'Payment not made' };

    if (booking.paymentStatus === 'paid' && refundAmount > 0 && booking.paymentDetails?.razorpay_payment_id) {
      try {
        const razorpay = new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
        const refund = await razorpay.payments.refund(booking.paymentDetails.razorpay_payment_id, {
          amount: Math.round(refundAmount * 100), speed: 'normal',
          notes: { bookingNumber: booking.bookingNumber, reason: reason || 'Cancelled by admin' }
        });
        console.log(`[ADMIN-CANCEL] ✅ Refund OK — ${refund.id}`);
        refundResult = { success: true, ...normalizeRefundAttempt(refund, reason || 'Cancelled by admin') };
      } catch (err) {
        console.error(`[ADMIN-CANCEL] ❌ Refund failed: ${err.error?.description || err.message}`);
        refundResult = { success: false, reason: err.error?.description || err.message };
      }
    } else {
      console.log(`[ADMIN-CANCEL] ⏭️  No refund — payStatus:${booking.paymentStatus} amount:${refundAmount}`);
    }

    booking.status = 'cancelled';
    booking.cancellationReason = reason || 'Cancelled by admin';
    booking.cancelledBy = req.user.id;
    booking.cancelledByRole = 'admin';
    booking.cancellationType = 'manual';
    booking.refundDetails = {
      refundAmount,
      refundStatus: booking.paymentStatus !== 'paid' ? 'pending' : refundResult.success ? refundResult.refundStatus : 'failed',
      refundId: refundResult.refundId || null,
      refundedAt: refundResult.success ? refundResult.refundedAt : null,
      refundReason: 'Full refund — cancelled by admin'
    };
    if (refundResult.success && refundResult.refundStatus === 'processed') booking.paymentStatus = 'refunded';
    if (!booking.paymentLedger) booking.paymentLedger = { transactions: [], adjustments: [] };
    if (refundResult.success) {
      booking.paymentLedger.transactions.push({
        txnId: refundResult.refundId, type: 'refund', amount: refundAmount,
        status: refundResult.ledgerStatus, note: 'Full refund — cancelled by admin',
        performedBy: req.user.id, date: new Date()
      });
    }
    await booking.save();
    console.log(`[ADMIN-CANCEL] ✅ Done — refundStatus:${booking.refundDetails.refundStatus}\n`);
    try {
      await sendBookingNotifications(booking, 'cancelled', { bookingType: 'venue' });
    } catch (notifyErr) {
      console.error('[ADMIN-CANCEL] Failed to send cancellation notifications:', notifyErr.message);
    }
    res.json({ success: true, message: 'Booking cancelled', refundProcessed: refundResult.refundStatus === 'processed', refundInitiated: refundResult.success, refundFailReason: !refundResult.success ? refundResult.reason : undefined, booking });
  } catch (e) {
    console.error(`[ADMIN-CANCEL] 💥`, e);
    res.status(500).json({ success: false, message: e.message });
  }
});

// Admin: Retry failed Razorpay refund
router.post('/bookings/:id/retry-refund', protect, authorize('admin'), async (req, res) => {
  try {
    const Razorpay = require('razorpay');
    const Booking = require('../models/Booking');
    const booking = await Booking.findById(req.params.id)
      .populate('customer', 'name email')
      .populate('venue', 'businessName');
    if (!booking) return res.status(404).json({ success: false, message: 'Booking not found' });

    // Must be cancelled with a failed refund
    if (booking.status !== 'cancelled')
      return res.status(400).json({ success: false, message: 'Booking is not cancelled' });
    if (booking.refundDetails?.refundStatus === 'processed')
      return res.status(400).json({ success: false, message: 'Refund already processed' });
    if (!booking.paymentDetails?.razorpay_payment_id)
      return res.status(400).json({ success: false, message: 'No Razorpay payment ID found — use manual refund instead' });

    const refundAmount = booking.refundDetails?.refundAmount || booking.amount;
    if (!refundAmount || refundAmount <= 0)
      return res.status(400).json({ success: false, message: 'No refund amount to process' });

    console.log(`\n[RETRY-REFUND] Booking: ${booking.bookingNumber} | Amount: ₹${refundAmount}`);

    const razorpay = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID,
      key_secret: process.env.RAZORPAY_KEY_SECRET
    });

    const refund = await razorpay.payments.refund(booking.paymentDetails.razorpay_payment_id, {
      amount: Math.round(refundAmount * 100),
      speed: 'normal',
      notes: {
        bookingNumber: booking.bookingNumber,
        reason: 'Retry refund by admin',
        retriedBy: req.user.id
      }
    });

    console.log(`[RETRY-REFUND] ✅ Refund OK — ${refund.id}`);
    const refundResult = { success: true, ...normalizeRefundAttempt(refund, 'Retry refund by admin') };

    // Update booking
    booking.refundDetails = {
      ...booking.refundDetails,
      refundStatus: refundResult.refundStatus,
      refundId: refundResult.refundId,
      refundedAt: refundResult.refundedAt,
      refundReason: (booking.refundDetails?.refundReason || '') + ' (Retried by admin)'
    };
    // Only change paymentStatus if booking is cancelled
    if (booking.status === 'cancelled' && refundResult.refundStatus === 'processed') {
      booking.paymentStatus = 'refunded';
    }

    if (!booking.paymentLedger) booking.paymentLedger = { transactions: [], adjustments: [] };
    if (!booking.paymentLedger.transactions) booking.paymentLedger.transactions = [];
    booking.paymentLedger.transactions.push({
      txnId: refundResult.refundId,
      type: 'refund',
      amount: refundAmount,
      status: refundResult.ledgerStatus,
      note: `Refund retried by admin — ₹${refundAmount.toLocaleString('en-IN')}`,
      performedBy: req.user.id,
      date: new Date()
    });

    await booking.save();
    res.json({ success: true, message: refundResult.refundStatus === 'processed' ? `Refund of ₹${refundAmount.toLocaleString('en-IN')} processed successfully` : `Refund of ₹${refundAmount.toLocaleString('en-IN')} initiated; final status will update via webhook`, refundId: refundResult.refundId, refundStatus: refundResult.refundStatus, booking });
  } catch (err) {
    console.error(`[RETRY-REFUND] ❌`, err);
    const msg = err.error?.description || err.message || 'Razorpay refund failed';
    res.status(500).json({ success: false, message: msg });
  }
});

// Admin: Settle venue booking payout (retry automatic or mark manual)
router.post('/bookings/:id/settle', protect, authorize('admin'), checkPermission('payments'), settleBookingManual);

// Admin: Settle service booking payout (retry automatic or mark manual)
router.post('/service-bookings/:id/settle', protect, authorize('admin'), checkPermission('serviceBookings'), settleServiceBookingManual);

// Commission routes (removed - no longer used)

// Platform Settings routes (GST & Platform Fee)
router.route('/platform-settings')
  .get(protect, authorize('admin'), checkPermission('platformSettings'), getPlatformSettings)
  .put(
    protect, 
    authorize('admin'), 
    checkPermission('platformSettings'), 
    upload.fields([
      { name: 'gstInvoiceSignature', maxCount: 1 },
      { name: 'platformInvoiceSignature', maxCount: 1 }
    ]),
    updatePlatformSettings
  );

// Terms & Conditions routes
router.route('/terms')
  .get(protect, authorize('admin'), checkPermission('settings'), getTermsConditions)
  .put(protect, authorize('admin'), checkPermission('settings'), updateTermsConditions);

// Reports and stats
router.get('/reports', protect, authorize('admin'), checkPermission('reports'), getReports);
router.get('/reports/active-subscriptions', protect, authorize('admin', 'subadmin'), checkPermission('reports'), async (req, res) => {
  try {
    const Subscription = require('../models/Subscription');
    const Venue = require('../models/Venue');
    const Booking = require('../models/Booking');
    const OfflineBooking = require('../models/OfflineBooking');
    const VenueReview = require('../models/VenueReview');

    const now = new Date();
    const activeSubs = await Subscription.find({
      status: 'active',
      $or: [{ expiryDate: null }, { expiryDate: { $gt: now } }]
    })
      .populate('owner', 'userId name email phone companyName city state isActive profilePicture createdAt')
      .sort('-createdAt')
      .lean();

    // Deduplicate to latest active subscription per owner
    const subByOwner = new Map();
    for (const s of activeSubs) {
      if (!s.owner?._id) continue;
      const oid = String(s.owner._id);
      if (!subByOwner.has(oid)) subByOwner.set(oid, s);
    }

    const uniqueOwnerIds = Array.from(subByOwner.keys());
    if (uniqueOwnerIds.length === 0) {
      return res.json({
        success: true,
        summary: {
          totalActiveOwners: 0,
          paidOwners: 0,
          starterOwners: 0,
          totalVenues: 0,
          approvedVenues: 0,
          verifiedVenues: 0,
          totalBookings: 0,
          totalRevenue: 0,
        },
        subscribers: [],
      });
    }

    const venues = await Venue.find({ owner: { $in: uniqueOwnerIds } })
      .select('owner venueId sku businessName venueType capacity foodType location status isVerified isActive isBookingStopped startingPrice rating reviewCount images createdAt')
      .sort('-createdAt')
      .lean();

    const venueIds = venues.map((v) => v._id);
    const [onlineAgg, offlineAgg, reviewAgg] = venueIds.length > 0
      ? await Promise.all([
          Booking.aggregate([
            { $match: { venue: { $in: venueIds } } },
            {
              $group: {
                _id: '$venue',
                totalBookings: { $sum: 1 },
                completedBookings: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
                confirmedBookings: { $sum: { $cond: [{ $eq: ['$status', 'confirmed'] }, 1, 0] } },
                cancelledBookings: { $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, 1, 0] } },
                paidRevenue: { $sum: { $cond: [{ $eq: ['$paymentStatus', 'paid'] }, { $ifNull: ['$amount', 0] }, 0] } },
                ownerEarnings: { $sum: { $cond: [{ $eq: ['$paymentStatus', 'paid'] }, { $ifNull: ['$ownerEarnings', 0] }, 0] } },
              }
            }
          ]),
          OfflineBooking.aggregate([
            { $match: { venue: { $in: venueIds } } },
            {
              $group: {
                _id: '$venue',
                totalOffline: { $sum: 1 },
                totalOfflineValue: { $sum: { $cond: [{ $ne: ['$bookingStatus', 'Cancelled'] }, { $ifNull: ['$totalAmount', 0] }, 0] } },
              }
            }
          ]),
          VenueReview.aggregate([
            { $match: { venue: { $in: venueIds }, status: 'approved' } },
            { $group: { _id: '$venue', avgRating: { $avg: '$rating' }, reviewCount: { $sum: 1 } } }
          ])
        ])
      : [[], [], []];

    const onlineMap = new Map(onlineAgg.map((r) => [String(r._id), r]));
    const offlineMap = new Map(offlineAgg.map((r) => [String(r._id), r]));
    const reviewMap = new Map(reviewAgg.map((r) => [String(r._id), r]));

    const venuesByOwner = new Map();
    for (const v of venues) {
      const vid = String(v._id);
      const oid = String(v.owner);
      const onStats = onlineMap.get(vid) || {};
      const offStats = offlineMap.get(vid) || {};
      const revStats = reviewMap.get(vid) || {};

      const reviewCount = Number(revStats.reviewCount || v.reviewCount || 0);
      const avgRating = revStats.avgRating
        ? Number(Number(revStats.avgRating).toFixed(1))
        : (Number(v.rating || 0) > 0 ? Number(Number(v.rating).toFixed(1)) : 0);

      const firstImg = Array.isArray(v.images) && v.images.length > 0
        ? (typeof v.images[0] === 'string' ? v.images[0] : v.images[0]?.url || '')
        : '';

      const enrichedVenue = {
        _id: v._id,
        venueId: v.venueId || `RM-VEN-${vid.slice(-6).toUpperCase()}`,
        sku: v.sku || vid,
        businessName: v.businessName,
        venueType: Array.isArray(v.venueType) ? v.venueType : (v.venueType ? [v.venueType] : []),
        capacity: v.capacity || '',
        foodType: v.foodType || '',
        location: v.location || {},
        status: v.status || 'pending',
        isVerified: Boolean(v.isVerified),
        isActive: v.isActive !== false,
        isBookingStopped: Boolean(v.isBookingStopped),
        startingPrice: Number(v.startingPrice || 0),
        thumbnail: firstImg,
        onlineBookings: Number(onStats.totalBookings || 0),
        completedBookings: Number(onStats.completedBookings || 0),
        confirmedBookings: Number(onStats.confirmedBookings || 0),
        cancelledBookings: Number(onStats.cancelledBookings || 0),
        offlineBookings: Number(offStats.totalOffline || 0),
        totalBookings: Number(onStats.totalBookings || 0) + Number(offStats.totalOffline || 0),
        paidRevenue: Math.round(Number(onStats.paidRevenue || 0) + Number(offStats.totalOfflineValue || 0)),
        onlinePaidRevenue: Math.round(Number(onStats.paidRevenue || 0)),
        ownerEarnings: Math.round(Number(onStats.ownerEarnings || 0)),
        avgRating,
        reviewCount,
        createdAt: v.createdAt,
      };

      if (!venuesByOwner.has(oid)) venuesByOwner.set(oid, []);
      venuesByOwner.get(oid).push(enrichedVenue);
    }

    const PLAN_ORDER = { custom: 4, business: 3, pro: 2, starter: 1 };
    const subscribers = uniqueOwnerIds.map((oid) => {
      const sub = subByOwner.get(oid);
      const ownerVenues = venuesByOwner.get(oid) || [];
      const approvedVenues = ownerVenues.filter((v) => v.status === 'approved').length;
      const pendingVenues = ownerVenues.filter((v) => ['pending', 'resubmitted'].includes(v.status)).length;
      const verifiedVenues = ownerVenues.filter((v) => v.isVerified).length;
      const totalOnlineBookings = ownerVenues.reduce((s, v) => s + v.onlineBookings, 0);
      const completedBookings = ownerVenues.reduce((s, v) => s + v.completedBookings, 0);
      const cancelledBookings = ownerVenues.reduce((s, v) => s + v.cancelledBookings, 0);
      const totalOfflineBookings = ownerVenues.reduce((s, v) => s + v.offlineBookings, 0);
      const paidRevenue = ownerVenues.reduce((s, v) => s + v.paidRevenue, 0);
      const ownerEarnings = ownerVenues.reduce((s, v) => s + v.ownerEarnings, 0);
      const totalReviews = ownerVenues.reduce((s, v) => s + v.reviewCount, 0);
      const ratedVenues = ownerVenues.filter((v) => v.avgRating > 0);
      const avgRating = totalReviews > 0
        ? Number((ownerVenues.reduce((s, v) => s + (v.avgRating * v.reviewCount), 0) / totalReviews).toFixed(1))
        : (ratedVenues.length > 0
            ? Number((ratedVenues.reduce((s, v) => s + v.avgRating, 0) / ratedVenues.length).toFixed(1))
            : 0);

      const isPaidPlan = sub.plan !== 'starter' || Number(sub.totalAmount || sub.amount || 0) > 0;
      return {
        owner: {
          _id: sub.owner._id,
          userId: sub.owner.userId || `RM-OWN-${oid.slice(-6).toUpperCase()}`,
          name: sub.owner.name || 'Owner',
          email: sub.owner.email || '',
          phone: sub.owner.phone || '',
          companyName: sub.owner.companyName || '',
          city: sub.owner.city || ownerVenues[0]?.location?.city || '',
          state: sub.owner.state || ownerVenues[0]?.location?.state || '',
          isActive: sub.owner.isActive !== false,
          profilePicture: sub.owner.profilePicture || '',
        },
        subscription: {
          _id: sub._id,
          subscriptionId: sub.subscriptionId || `SUB-${String(sub._id).slice(-6).toUpperCase()}`,
          plan: sub.plan || 'starter',
          planName: sub.planName || (sub.plan ? `${sub.plan.toUpperCase()} Plan` : 'Starter'),
          billingCycle: sub.billingCycle || 'free',
          amount: Number(sub.amount || 0),
          taxAmount: Number(sub.taxAmount || 0),
          totalAmount: Number(sub.totalAmount || sub.amount || 0),
          paymentStatus: sub.paymentStatus || 'free',
          status: sub.status,
          source: sub.source || 'razorpay',
          startDate: sub.startDate,
          expiryDate: sub.expiryDate,
          isPaid: isPaidPlan,
        },
        stats: {
          totalVenues: ownerVenues.length,
          approvedVenues,
          pendingVenues,
          verifiedVenues,
          totalOnlineBookings,
          completedBookings,
          cancelledBookings,
          totalOfflineBookings,
          totalBookings: totalOnlineBookings + totalOfflineBookings,
          paidRevenue,
          ownerEarnings,
          avgRating,
          totalReviews,
        },
        venues: ownerVenues,
      };
    }).sort((a, b) => {
      const pDiff = (PLAN_ORDER[b.subscription.plan] || 0) - (PLAN_ORDER[a.subscription.plan] || 0);
      if (pDiff !== 0) return pDiff;
      return b.stats.totalVenues - a.stats.totalVenues;
    });

    const summary = {
      totalActiveOwners: subscribers.length,
      paidOwners: subscribers.filter((s) => s.subscription.isPaid).length,
      starterOwners: subscribers.filter((s) => !s.subscription.isPaid).length,
      totalVenues: subscribers.reduce((s, r) => s + r.stats.totalVenues, 0),
      approvedVenues: subscribers.reduce((s, r) => s + r.stats.approvedVenues, 0),
      verifiedVenues: subscribers.reduce((s, r) => s + r.stats.verifiedVenues, 0),
      totalBookings: subscribers.reduce((s, r) => s + r.stats.totalBookings, 0),
      totalRevenue: subscribers.reduce((s, r) => s + r.stats.paidRevenue, 0),
    };

    res.json({ success: true, summary, subscribers });
  } catch (error) {
    console.error('Active subscriptions report error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});
router.get('/earnings', protect, authorize('admin'), checkPermission('reports'), getEarningsReport);
router.get('/stats', protect, authorize('admin'), checkPermission('dashboard'), getDashboardStats);

// Ambassador Management routes
router.get('/ambassadors', protect, authorize('admin', 'subadmin'), checkPermission('ambassadors'), getAllAmbassadors);
router.get('/ambassadors/:id', protect, authorize('admin', 'subadmin'), checkPermission('ambassadors'), getAmbassadorDetails);
router.put('/ambassadors/:id/status', protect, authorize('admin', 'subadmin'), checkPermission('ambassadors'), updateAmbassadorStatus);
router.get('/ambassador-payouts', protect, authorize('admin', 'subadmin'), checkPermission('ambassadors'), getAllAmbassadorPayouts);
router.put('/ambassador-payouts/:id/status', protect, authorize('admin', 'subadmin'), checkPermission('ambassadors'), updateAmbassadorPayoutStatus);

// Admin: Get all coupons (global + venue-specific)
router.get('/coupons', protect, authorize('admin'), async (req, res) => {
  try {
    const Coupon = require('../models/Coupon');
    const coupons = await Coupon.find({})
      .populate('venue', 'businessName location sku')
      .populate('owner', 'name email')
      .sort('-createdAt');
    res.json({ success: true, coupons });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

// Admin: Create global or subscription coupon
router.post('/coupons', protect, authorize('admin', 'subadmin'), checkPermission(['coupons', 'finance', 'subscriptions']), async (req, res) => {
  try {
    const Coupon = require('../models/Coupon');
    const {
      code,
      discountType,
      discountValue,
      appliesTo,
      couponFor,
      subscriptionTarget,
      applicablePlans,
      maxDiscount,
      minBookingAmount,
      maxUses,
      expiryDate
    } = req.body;
    if (!code || !discountType || !discountValue) {
      return res.status(400).json({ success: false, message: 'code, discountType and discountValue are required' });
    }
    const existing = await Coupon.findOne({ code: code.toUpperCase().trim() });
    if (existing) return res.status(400).json({ success: false, message: 'Coupon code already exists' });

    const isSub = couponFor === 'subscription' || appliesTo === 'subscription';
    const coupon = await Coupon.create({
      code: code.toUpperCase().trim(),
      venue: null,
      owner: null,
      couponFor: isSub ? 'subscription' : (couponFor || 'venue_booking'),
      appliesTo: isSub ? 'subscription' : (appliesTo || 'total'),
      subscriptionTarget: isSub ? (subscriptionTarget || 'all') : 'all',
      applicablePlans: isSub && Array.isArray(applicablePlans) ? applicablePlans : [],
      discountType,
      discountValue: Number(discountValue),
      maxDiscount: maxDiscount ? Number(maxDiscount) : null,
      minBookingAmount: minBookingAmount ? Number(minBookingAmount) : 0,
      maxUses: maxUses ? Number(maxUses) : null,
      expiryDate: expiryDate || null,
      isActive: true
    });
    res.json({ success: true, coupon });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

// Admin: Toggle coupon active/inactive
router.put('/coupons/:id/toggle', protect, authorize('admin'), async (req, res) => {
  try {
    const Coupon = require('../models/Coupon');
    const coupon = await Coupon.findById(req.params.id);
    if (!coupon) return res.status(404).json({ success: false, message: 'Not found' });
    coupon.isActive = !coupon.isActive;
    coupon.deactivatedAt = coupon.isActive ? null : new Date();
    await coupon.save();
    res.json({ success: true, coupon });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

// Admin: Delete coupon
router.delete('/coupons/:id', protect, authorize('admin'), async (req, res) => {
  try {
    const Coupon = require('../models/Coupon');
    await Coupon.findByIdAndDelete(req.params.id);
    res.json({ success: true, message: 'Deleted' });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

// Admin: Get all quotation downloads
router.get('/quotation-downloads', protect, authorize('admin'), async (req, res) => {
  try {
    const QuotationDownload = require('../models/QuotationDownload');
    const { venueId, state, city, venueType, eventType, search, action, startDate, endDate, page = 1, limit = 10, export: isExport } = req.query;
    const filter = {};
    if (venueId) filter.venue = venueId;

    let records = await QuotationDownload.find(filter)
      .populate('venue', 'businessName sku location venueType')
      .populate('customer', 'name email phone')
      .sort('-downloadedAt');

    // In-memory filter to support search, action, state, city, venueType, eventType & date range
    if (search || action || (state && state !== 'all') || (city && city !== 'all') || (venueType && venueType !== 'all') || (eventType && eventType !== 'all') || startDate || endDate) {
      const q = search ? search.toLowerCase() : '';
      const cleanState = state && state !== 'all' ? state.trim().toLowerCase() : '';
      const cleanCity = city && city !== 'all' ? city.trim().toLowerCase() : '';
      const cleanVenueType = venueType && venueType !== 'all' ? venueType.trim() : '';
      const venueTypeRx = cleanVenueType ? new RegExp(buildVenueTypeQueryRegex(cleanVenueType).$regex, 'i') : null;
      const cleanEventType = eventType && eventType !== 'all' ? eventType.trim().toLowerCase() : '';
      const startObj = startDate ? startOfDayIST(startDate) : null;
      const endObj = endDate ? endOfDayIST(endDate) : null;

      records = records.filter(r => {
        const recState = (r.venueSnapshot?.state || r.venue?.location?.state || '').toLowerCase();
        const recCity = (r.venueSnapshot?.city || r.venue?.location?.city || '').toLowerCase();
        const rawVt = r.venue?.venueType;
        const recVenueType = Array.isArray(rawVt) ? rawVt.join(', ') : String(rawVt || '');
        const recEventType = (r.customerSnapshot?.eventType || '').toLowerCase();
        const dlDate = new Date(r.downloadedAt || r.createdAt);

        const matchSearch = !search ||
          r.customerSnapshot?.name?.toLowerCase().includes(q) ||
          r.customerSnapshot?.email?.toLowerCase().includes(q) ||
          r.customerSnapshot?.phone?.includes(q) ||
          r.quotationNumber?.toLowerCase().includes(q) ||
          r.customerSnapshot?.eventType?.toLowerCase().includes(q) ||
          r.venueSnapshot?.businessName?.toLowerCase().includes(q) ||
          r.venue?.businessName?.toLowerCase().includes(q);
        const matchAction = !action || action === 'all' || r.action === action;
        const matchState = !cleanState || recState.includes(cleanState);
        const matchCity = !cleanCity || recCity.includes(cleanCity);
        const matchVenueType = !venueTypeRx || venueTypeRx.test(recVenueType);
        const matchEventType = !cleanEventType || recEventType.includes(cleanEventType);
        const matchStart = !startObj || dlDate >= startObj;
        const matchEnd = !endObj || dlDate <= endObj;
        return matchSearch && matchAction && matchState && matchCity && matchVenueType && matchEventType && matchStart && matchEnd;
      });
    }

    if (isExport === 'true') {
      return res.json({ success: true, total: records.length, records });
    }

    const limitNum = parseInt(limit || 10);
    const pageNum = parseInt(page || 1);
    const skip = (pageNum - 1) * limitNum;
    const total = records.length;
    const paginated = records.slice(skip, skip + limitNum);

    res.json({
      success: true,
      total,
      totalPages: Math.ceil(total / limitNum),
      currentPage: pageNum,
      records: paginated
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ── Vendor Management ────────────────────────────────────────────────────────
const VendorService = require('../models/VendorService');
const VendorProfile = require('../models/VendorProfile');

// Get all vendors
router.get('/vendors', protect, authorize('admin'), checkPermission('vendorServices'), async (req, res) => {
  try {
    const { search, status, state, city, category, source, startDate, endDate, page = 1, limit = 12, export: isExport } = req.query;
    const query = { role: 'vendor' };
    if (source && source !== 'all') {
      let svcSourceFilter = null;
      if (source === 'city_partner' || source === 'cvp') {
        svcSourceFilter = { $or: [{ listingSource: 'city_partner' }, { cityPartner: { $exists: true, $ne: null } }] };
      } else if (source === 'ambassador') {
        svcSourceFilter = { listingSource: 'ambassador' };
      } else if (source === 'admin') {
        svcSourceFilter = { $or: [{ listingSource: 'admin' }, { addedByAdmin: { $exists: true, $ne: null } }] };
      } else if (source === 'vendor') {
        svcSourceFilter = { listingSource: 'vendor', cityPartner: null };
      }
      if (svcSourceFilter) {
        const matchedVendorIds = await VendorService.distinct('vendor', svcSourceFilter);
        query._id = { $in: matchedVendorIds };
      }
    }
    if (startDate || endDate) {
      query.createdAt = {};
      if (startDate) query.createdAt.$gte = startOfDayIST(startDate);
      if (endDate) query.createdAt.$lte = endOfDayIST(endDate);
    }
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
        { companyName: { $regex: search, $options: 'i' } },
      ];
    }

    const applyProfileFilters = (list) => {
      let out = list;
      if (status && status !== 'all') {
        out = out.filter(v => (v.profile?.status || 'incomplete') === status);
      }
      if (state && state !== 'all') {
        const sLower = state.trim().toLowerCase();
        out = out.filter(v => ((v.profile?.address?.state || v.state || '').toLowerCase().includes(sLower)));
      }
      if (city && city !== 'all') {
        const cLower = city.trim().toLowerCase();
        out = out.filter(v => ((v.profile?.address?.city || v.city || '').toLowerCase().includes(cLower)));
      }
      if (category && category !== 'all') {
        const aliases = getServiceCategoryAliases(category).map(a => a.toLowerCase());
        out = out.filter(v => {
          const vc = (v.profile?.businessInfo?.category || '').toLowerCase();
          return aliases.some(a => vc.includes(a)) || vc.includes(category.trim().toLowerCase());
        });
      }
      return out;
    };

    const hasProfileFilter = (status && status !== 'all') || (state && state !== 'all') || (city && city !== 'all') || (category && category !== 'all');

    if (isExport === 'true' || hasProfileFilter) {
      const allVendors = await require('../models/User').find(query).select('-password').sort('-createdAt');
      let result = await Promise.all(allVendors.map(async v => {
        const profile = await VendorProfile.findOne({ user: v._id }).select('status onboardingStep businessInfo address');
        const serviceCount = await VendorService.countDocuments({ vendor: v._id });
        const pendingCount = await VendorService.countDocuments({ vendor: v._id, status: 'pending' });
        return { ...v.toObject(), profile, serviceCount, pendingCount };
      }));
      result = applyProfileFilters(result);
      if (isExport === 'true') {
        return res.json({ success: true, vendors: result });
      }
      const limitNum = parseInt(limit);
      const pageNum = parseInt(page);
      const total = result.length;
      const paged = result.slice((pageNum - 1) * limitNum, pageNum * limitNum);
      return res.json({ success: true, vendors: paged, total, totalPages: Math.ceil(total / limitNum) || 1, currentPage: pageNum });
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const [allVendors, total] = await Promise.all([
      require('../models/User').find(query).select('-password').sort('-createdAt').skip(skip).limit(parseInt(limit)),
      require('../models/User').countDocuments(query)
    ]);
    // Attach profile + service counts
    let result = await Promise.all(allVendors.map(async v => {
      const profile = await VendorProfile.findOne({ user: v._id }).select('status onboardingStep businessInfo address');
      const serviceCount = await VendorService.countDocuments({ vendor: v._id });
      const pendingCount = await VendorService.countDocuments({ vendor: v._id, status: 'pending' });
      return { ...v.toObject(), profile, serviceCount, pendingCount };
    }));
    res.json({ success: true, vendors: result, total, totalPages: Math.ceil(total / parseInt(limit)), currentPage: parseInt(page) });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// Get vendor profile
router.get('/vendors/:id/profile', protect, authorize('admin'), checkPermission('vendorServices'), async (req, res) => {
  try {
    const profile = await VendorProfile.findOne({ user: req.params.id });
    const vendor = await require('../models/User').findById(req.params.id).select('-password');
    res.json({ success: true, vendor, profile });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// Get vendor services
router.get('/vendors/:id/services', protect, authorize('admin'), checkPermission('vendorServices'), async (req, res) => {
  try {
    const services = await VendorService.find({ vendor: req.params.id }).sort('-createdAt');
    res.json({ success: true, services });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// Approve vendor profile
router.put('/vendors/:id/approve', protect, authorize('admin'), checkPermission('vendorServices'), async (req, res) => {
  try {
    const profile = await VendorProfile.findOneAndUpdate(
      { user: req.params.id }, { status: 'approved', approvedAt: new Date() }, { new: true }
    );
    res.json({ success: true, profile, message: 'Vendor approved' });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// Reject vendor profile
router.put('/vendors/:id/reject', protect, authorize('admin'), checkPermission('vendorServices'), async (req, res) => {
  try {
    const { reason } = req.body;
    const profile = await VendorProfile.findOneAndUpdate(
      { user: req.params.id }, { status: 'rejected', rejectionReason: reason }, { new: true }
    );
    res.json({ success: true, profile, message: 'Vendor rejected' });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// Approve service
router.put('/vendor-services/:id/approve', protect, authorize('admin'), checkPermission('vendorServices'), async (req, res) => {
  const clientIp = extractClientIp(req);
  try {
    const svc = await VendorService.findById(req.params.id).populate('vendor', 'name email');
    if (!svc) return res.status(404).json({ success: false, message: 'Service not found' });
    
    const previousState = { status: svc.status, isActive: svc.isActive };
    svc.status = 'approved';
    svc.rejectionReason = undefined;

    if (!svc.statusHistory) svc.statusHistory = [];
    svc.statusHistory.push({
      action: 'SERVICE_APPROVED',
      status: 'approved',
      isActive: svc.isActive,
      reason: 'Approved by administrator',
      changedBy: {
        userId: req.user._id,
        name: req.user.name,
        email: req.user.email,
        role: req.user.role
      },
      ipAddress: clientIp,
      timestamp: new Date()
    });

    await svc.save();
    invalidateServiceCache();

    sendServiceModerationEmail({
      vendorEmail: svc.vendor?.email,
      vendorName: svc.vendor?.name || svc.vendor?.companyName,
      serviceTitle: svc.title,
      status: 'approved'
    }).catch(() => {});

    logStatusChange(req, {
      category: 'VENDOR',
      action: 'SERVICE_APPROVED',
      status: 'SUCCESS',
      targetType: 'VendorService',
      targetId: svc._id,
      targetName: svc.title,
      previousState,
      newState: { status: 'approved', isActive: svc.isActive },
      reason: 'Approved by administrator'
    });

    res.json({ success: true, service: svc, message: 'Service approved' });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// Reject service (with history)
router.put('/vendor-services/:id/reject', protect, authorize('admin'), checkPermission('vendorServices'), async (req, res) => {
  const clientIp = extractClientIp(req);
  try {
    const { reason } = req.body;
    if (!reason?.trim()) return res.status(400).json({ success: false, message: 'Rejection reason required' });
    const svc = await VendorService.findById(req.params.id).populate('vendor', 'name email companyName');
    if (!svc) return res.status(404).json({ success: false, message: 'Service not found' });
    
    const previousState = { status: svc.status, isActive: svc.isActive };
    svc.status = 'rejected';
    svc.rejectionReason = reason;
    if (!svc.rejectionHistory) svc.rejectionHistory = [];
    svc.rejectionHistory.push({ reason, rejectedAt: new Date(), rejectedBy: req.user?.id });

    if (!svc.statusHistory) svc.statusHistory = [];
    svc.statusHistory.push({
      action: 'SERVICE_REJECTED',
      status: 'rejected',
      isActive: svc.isActive,
      reason,
      changedBy: {
        userId: req.user._id,
        name: req.user.name,
        email: req.user.email,
        role: req.user.role
      },
      ipAddress: clientIp,
      timestamp: new Date()
    });

    await svc.save();
    invalidateServiceCache();

    sendServiceModerationEmail({
      vendorEmail: svc.vendor?.email,
      vendorName: svc.vendor?.name || svc.vendor?.companyName,
      serviceTitle: svc.title,
      status: 'rejected',
      reason
    }).catch(() => {});

    logStatusChange(req, {
      category: 'VENDOR',
      action: 'SERVICE_REJECTED',
      status: 'SUCCESS',
      targetType: 'VendorService',
      targetId: svc._id,
      targetName: svc.title,
      previousState,
      newState: { status: 'rejected', rejectionReason: reason },
      reason
    });

    res.json({ success: true, service: svc, message: 'Service rejected' });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// Toggle Booking Status (Stop Booking / Resume Booking)
router.put('/vendor-services/:id/booking-status', protect, authorize('admin', 'subadmin'), checkPermission('vendorServices'), async (req, res) => {
  const clientIp = extractClientIp(req);
  try {
    const { isBookingStopped, stopBookingReason } = req.body;
    const svc = await VendorService.findById(req.params.id).populate('vendor', 'name email companyName');
    if (!svc) return res.status(404).json({ success: false, message: 'Vendor service not found' });

    const previousState = { isBookingStopped: svc.isBookingStopped, stopBookingReason: svc.stopBookingReason };
    const stopped = Boolean(isBookingStopped);
    svc.isBookingStopped = stopped;
    svc.stopBookingReason = stopped ? (stopBookingReason || 'Bookings temporarily stopped by administration') : '';
    svc.stoppedBookingAt = stopped ? new Date() : null;

    if (!svc.statusHistory) svc.statusHistory = [];
    svc.statusHistory.push({
      action: stopped ? 'SERVICE_BOOKING_STOPPED' : 'SERVICE_BOOKING_RESUMED',
      status: svc.status,
      isActive: svc.isActive,
      isBookingStopped: stopped,
      reason: svc.stopBookingReason,
      changedBy: {
        userId: req.user._id,
        name: req.user.name,
        email: req.user.email,
        role: req.user.role
      },
      ipAddress: clientIp,
      timestamp: new Date()
    });

    await svc.save();
    invalidateServiceCache();

    logStatusChange(req, {
      category: 'VENDOR',
      action: stopped ? 'SERVICE_BOOKING_STOPPED' : 'SERVICE_BOOKING_RESUMED',
      status: 'SUCCESS',
      targetType: 'VendorService',
      targetId: svc._id,
      targetName: svc.title,
      previousState,
      newState: { isBookingStopped: stopped, stopBookingReason: svc.stopBookingReason },
      reason: svc.stopBookingReason
    });

    res.json({
      success: true,
      message: stopped ? 'Online bookings paused for this service' : 'Online bookings resumed for this service',
      service: svc
    });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

// Update Service Status (Approve, Suspend, Reject, Pending, Resubmitted)
router.put('/vendor-services/:id/status', protect, authorize('admin', 'subadmin'), checkPermission('vendorServices'), async (req, res) => {
  const clientIp = extractClientIp(req);
  try {
    const { status, reason } = req.body;
    if (!status) return res.status(400).json({ success: false, message: 'Status is required' });

    const validStatuses = ['approved', 'suspended', 'rejected', 'pending', 'resubmitted'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ success: false, message: `Invalid status. Must be one of: ${validStatuses.join(', ')}` });
    }

    const svc = await VendorService.findById(req.params.id).populate('vendor', 'name email companyName');
    if (!svc) return res.status(404).json({ success: false, message: 'Vendor service not found' });

    const previousState = { status: svc.status, rejectionReason: svc.rejectionReason };
    svc.status = status;
    if (status === 'rejected') {
      svc.rejectionReason = reason || 'Rejected by administration';
      if (!svc.rejectionHistory) svc.rejectionHistory = [];
      svc.rejectionHistory.push({ reason: svc.rejectionReason, rejectedAt: new Date(), rejectedBy: req.user._id });
    } else if (status === 'suspended') {
      svc.rejectionReason = reason || 'Suspended by administration';
    } else if (status === 'approved') {
      svc.rejectionReason = undefined;
    }

    if (!svc.statusHistory) svc.statusHistory = [];
    svc.statusHistory.push({
      action: `SERVICE_STATUS_CHANGED_TO_${status.toUpperCase()}`,
      status,
      isActive: svc.isActive,
      isBookingStopped: svc.isBookingStopped,
      reason: reason || `Status set to ${status}`,
      changedBy: {
        userId: req.user._id,
        name: req.user.name,
        email: req.user.email,
        role: req.user.role
      },
      ipAddress: clientIp,
      timestamp: new Date()
    });

    await svc.save();
    invalidateServiceCache();

    if (['approved', 'rejected', 'suspended'].includes(status)) {
      sendServiceModerationEmail({
        vendorEmail: svc.vendor?.email,
        vendorName: svc.vendor?.name || svc.vendor?.companyName,
        serviceTitle: svc.title,
        status,
        reason: svc.rejectionReason
      }).catch(() => {});
    }

    logStatusChange(req, {
      category: 'VENDOR',
      action: `SERVICE_STATUS_CHANGED_TO_${status.toUpperCase()}`,
      status: 'SUCCESS',
      targetType: 'VendorService',
      targetId: svc._id,
      targetName: svc.title,
      previousState,
      newState: { status, rejectionReason: svc.rejectionReason },
      reason: reason || `Status set to ${status}`
    });

    res.json({
      success: true,
      message: `Status updated to ${status.toUpperCase()}`,
      service: svc
    });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

// Admin Quick Edit Vendor Service (Full updates & status/booking controls)
router.put('/vendor-services/:id/quick-edit', protect, authorize('admin', 'subadmin'), checkPermission('vendorServices'), async (req, res) => {
  const clientIp = extractClientIp(req);
  try {
    const svc = await VendorService.findById(req.params.id);
    if (!svc) return res.status(404).json({ success: false, message: 'Vendor service not found' });

    const {
      title,
      category,
      companyName,
      brandName,
      experienceYears,
      description,
      specialization,
      tags,

      contactInfo,
      officeAddress,
      state,
      city,
      area,
      village,
      pincode,
      serviceableAreas,
      website,
      instagram,
      facebook,

      startingPrice,
      minimumOrderPrice,
      packages,

      featuredImage,
      images,
      videoLinks,
      previousWorkLinks,

      businessDocs,
      ownerDocs,
      bankDetails,

      availability,
      publicHoliday,
      advanceBooking,
      customAdvanceDays,
      confirmationHours,

      status,
      rejectionReason,
      isBookingStopped,
      stopBookingReason,
      isActive
    } = req.body;

    const previousState = {
      status: svc.status,
      isActive: svc.isActive,
      isBookingStopped: svc.isBookingStopped
    };

    // Update Basic Info
    if (title !== undefined) svc.title = title.trim();
    if (category !== undefined) svc.category = category;
    if (companyName !== undefined) svc.companyName = companyName;
    if (brandName !== undefined) svc.brandName = brandName;
    if (experienceYears !== undefined) svc.experienceYears = Number(experienceYears) || 0;
    if (description !== undefined) svc.description = description;
    if (specialization !== undefined) svc.specialization = Array.isArray(specialization) ? specialization : [];
    if (tags !== undefined) svc.tags = Array.isArray(tags) ? tags : [];

    // Contact Info
    if (contactInfo !== undefined) {
      svc.contactInfo = {
        fullName: contactInfo.fullName || svc.contactInfo?.fullName,
        primaryMobile: contactInfo.primaryMobile || svc.contactInfo?.primaryMobile,
        secondaryMobile: contactInfo.secondaryMobile !== undefined ? contactInfo.secondaryMobile : svc.contactInfo?.secondaryMobile,
        role: contactInfo.role || svc.contactInfo?.role || 'owner'
      };
    }

    // Address & Location
    if (officeAddress !== undefined) svc.officeAddress = officeAddress;
    if (state !== undefined) svc.state = state;
    if (city !== undefined) svc.city = city;
    if (area !== undefined) svc.area = area;
    if (village !== undefined) svc.village = village;
    if (pincode !== undefined) svc.pincode = pincode;
    if (serviceableAreas !== undefined) {
      svc.serviceableAreas = Array.isArray(serviceableAreas)
        ? serviceableAreas
        : (typeof serviceableAreas === 'string' ? serviceableAreas.split(',').map(s => s.trim()).filter(Boolean) : []);
    }
    if (website !== undefined) svc.website = website;
    if (instagram !== undefined) svc.instagram = instagram;
    if (facebook !== undefined) svc.facebook = facebook;

    // Pricing & Packages
    if (startingPrice !== undefined) svc.startingPrice = Number(startingPrice) || 0;
    if (minimumOrderPrice !== undefined) svc.minimumOrderPrice = Number(minimumOrderPrice) || 0;
    if (packages !== undefined && Array.isArray(packages)) svc.packages = packages;

    // Portfolio
    if (featuredImage !== undefined) svc.featuredImage = featuredImage;
    if (images !== undefined && Array.isArray(images)) svc.images = images;
    if (videoLinks !== undefined && Array.isArray(videoLinks)) svc.videoLinks = videoLinks;
    if (previousWorkLinks !== undefined && Array.isArray(previousWorkLinks)) svc.previousWorkLinks = previousWorkLinks;

    // Documents
    if (businessDocs !== undefined) svc.businessDocs = { ...svc.businessDocs, ...businessDocs };
    if (ownerDocs !== undefined) svc.ownerDocs = { ...svc.ownerDocs, ...ownerDocs };

    // Bank Details
    if (bankDetails !== undefined) svc.bankDetails = { ...svc.bankDetails, ...bankDetails };

    // Availability
    if (availability !== undefined && Array.isArray(availability)) svc.availability = availability;
    if (publicHoliday !== undefined) svc.publicHoliday = { ...svc.publicHoliday, ...publicHoliday };
    if (advanceBooking !== undefined) svc.advanceBooking = advanceBooking;
    if (customAdvanceDays !== undefined) svc.customAdvanceDays = Number(customAdvanceDays) || 0;
    if (confirmationHours !== undefined) svc.confirmationHours = Number(confirmationHours) || 3;

    // Status & Booking Stop Admin Controls
    let statusChanged = false;
    if (status !== undefined && status !== svc.status) {
      svc.status = status;
      statusChanged = true;
      if (status === 'rejected') {
        svc.rejectionReason = rejectionReason || 'Rejected by administrator';
        if (!svc.rejectionHistory) svc.rejectionHistory = [];
        svc.rejectionHistory.push({ reason: svc.rejectionReason, rejectedAt: new Date(), rejectedBy: req.user._id });
      } else if (status === 'suspended') {
        svc.rejectionReason = rejectionReason || 'Suspended by administrator';
      } else if (status === 'approved') {
        svc.rejectionReason = undefined;
      }
    }

    let bookingStoppedChanged = false;
    if (isBookingStopped !== undefined && Boolean(isBookingStopped) !== svc.isBookingStopped) {
      svc.isBookingStopped = Boolean(isBookingStopped);
      bookingStoppedChanged = true;
      svc.stopBookingReason = svc.isBookingStopped ? (stopBookingReason || 'Bookings temporarily stopped by administration') : '';
      svc.stoppedBookingAt = svc.isBookingStopped ? new Date() : null;
    } else if (stopBookingReason !== undefined && svc.isBookingStopped) {
      svc.stopBookingReason = stopBookingReason;
    }

    if (isActive !== undefined) {
      svc.isActive = Boolean(isActive);
    }

    // Status History
    if (!svc.statusHistory) svc.statusHistory = [];
    if (statusChanged || bookingStoppedChanged) {
      svc.statusHistory.push({
        action: statusChanged ? `SERVICE_STATUS_CHANGED_TO_${svc.status.toUpperCase()}` : (svc.isBookingStopped ? 'SERVICE_BOOKING_STOPPED' : 'SERVICE_BOOKING_RESUMED'),
        status: svc.status,
        isActive: svc.isActive,
        isBookingStopped: svc.isBookingStopped,
        reason: svc.stopBookingReason || svc.rejectionReason || 'Updated via Admin Quick Edit',
        changedBy: {
          userId: req.user._id,
          name: req.user.name,
          email: req.user.email,
          role: req.user.role
        },
        ipAddress: clientIp,
        timestamp: new Date()
      });
    }

    await svc.save();
    invalidateServiceCache();

    const populatedSvc = await VendorService.findById(svc._id)
      .populate('vendor', 'name email companyName vendorCategory city state');

    res.json({
      success: true,
      message: 'Vendor service updated successfully! ✅',
      service: populatedSvc
    });
  } catch (e) {
    console.error('Vendor service quick-edit error:', e);
    res.status(500).json({ success: false, message: e.message || 'Failed to update vendor service' });
  }
});

// Get all pending services
router.get('/vendor-services/pending', protect, authorize('admin'), checkPermission('vendorServices'), async (req, res) => {
  try {
    const services = await VendorService.find({ status: 'pending' })
      .populate('vendor', 'name email companyName vendorCategory')
      .sort('-createdAt');
    res.json({ success: true, services });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// Get ALL services (with optional status filter, search, category, source, date range, and pagination)
router.get('/vendor-services', protect, authorize('admin', 'subadmin'), checkPermission('vendorServices'), async (req, res) => {
  try {
    const Subscription = require('../models/Subscription');
    const { PAID_PLAN_KEYS, normalizePlanKey } = require('../config/subscriptionPlans');
    const { status, search, category, state, city, source, listingSource, verified, startDate, endDate, page = 1, limit = 10, export: isExport } = req.query;

    const now = new Date();
    const activeSubs = await Subscription.find({
      status: 'active',
      subscriberRole: 'vendor',
      plan: { $in: [...PAID_PLAN_KEYS, 'pro', 'business', 'custom'] },
      $or: [{ expiryDate: null }, { expiryDate: { $gt: now } }]
    }).select('owner service plan').sort({ createdAt: -1 }).lean();

    const serviceSubMap = new Map();
    const unassignedVendorSubMap = new Map();
    activeSubs.forEach((sub) => {
      const norm = normalizePlanKey(sub.plan);
      if (sub.service) {
        const sk = String(sub.service);
        if (!serviceSubMap.has(sk)) serviceSubMap.set(sk, norm);
      } else if (sub.owner) {
        const ok = String(sub.owner);
        if (!unassignedVendorSubMap.has(ok)) unassignedVendorSubMap.set(ok, norm);
      }
    });
    const paidServiceIds = [...serviceSubMap.keys()];
    const paidUnassignedVendorIds = [...unassignedVendorSubMap.keys()];

    const query = {};
    
    if (status && status !== 'all') {
      query.status = status;
    }

    if (verified === 'verified' || verified === 'true') {
      query.isVerified = true;
    } else if (verified === 'info' || verified === 'false') {
      query.isVerified = { $ne: true };
    } else if (verified === 'trusted' || verified === 'subscription') {
      query.$and = [
        ...(query.$and || []),
        {
          $or: [
            ...(paidServiceIds.length > 0 ? [{ _id: { $in: paidServiceIds } }] : []),
            ...(paidUnassignedVendorIds.length > 0 ? [{ vendor: { $in: paidUnassignedVendorIds } }] : []),
            ...(paidServiceIds.length === 0 && paidUnassignedVendorIds.length === 0 ? [{ _id: { $in: [] } }] : [])
          ]
        }
      ];
    } else if (verified === 'free') {
      if (paidServiceIds.length > 0) query._id = { $nin: paidServiceIds };
      if (paidUnassignedVendorIds.length > 0) query.vendor = { $nin: paidUnassignedVendorIds };
    }

    if (category && category !== 'all') {
      const catFilter = buildServiceCategoryFilter(category);
      if (catFilter) query.category = catFilter;
    }
    if (state && state !== 'all') {
      query.state = { $regex: String(state).trim(), $options: 'i' };
    }
    if (city && city !== 'all') {
      query.city = { $regex: String(city).trim(), $options: 'i' };
    }

    const effectiveSource = source || listingSource;
    if (effectiveSource && effectiveSource !== 'all') {
      if (effectiveSource === 'admin') {
        query.$or = [
          { listingSource: 'admin' },
          { addedByAdmin: { $exists: true, $ne: null } },
          { 'listedBy.role': 'admin' }
        ];
      } else if (effectiveSource === 'city_partner' || effectiveSource === 'cvp') {
        query.$or = [
          { listingSource: 'city_partner' },
          { cityPartner: { $exists: true, $ne: null } }
        ];
      } else if (effectiveSource === 'ambassador') {
        query.listingSource = 'ambassador';
      } else if (effectiveSource === 'vendor') {
        query.listingSource = 'vendor';
      }
    }

    // Date Filter (createdAt in IST / Asia/Kolkata)
    if (startDate || endDate) {
      query.createdAt = {};
      if (startDate) {
        query.createdAt.$gte = startOfDayIST(startDate);
      }
      if (endDate) {
        query.createdAt.$lte = endOfDayIST(endDate);
      }
    }
    
    if (search) {
      const User = require('../models/User');
      const matchingVendors = await User.find({
        role: 'vendor',
        $or: [
          { name: { $regex: search, $options: 'i' } },
          { email: { $regex: search, $options: 'i' } }
        ]
      }).select('_id');
      
      const vendorIds = matchingVendors.map(v => v._id);
      
      const searchConditions = [
        { title: { $regex: search, $options: 'i' } },
        { category: { $regex: search, $options: 'i' } },
        { city: { $regex: search, $options: 'i' } },
        { companyName: { $regex: search, $options: 'i' } },
        { vendor: { $in: vendorIds } }
      ];

      if (query.$or) {
        query.$and = [{ $or: query.$or }, { $or: searchConditions }];
        delete query.$or;
      } else {
        query.$or = searchConditions;
      }
    }
    
    const enrichServiceWithSubscription = (svcDoc) => {
      const obj = typeof svcDoc.toObject === 'function' ? svcDoc.toObject() : { ...svcDoc };
      const svcId = String(obj._id);
      const vendorKey = obj.vendor?._id ? String(obj.vendor._id) : (obj.vendor ? String(obj.vendor) : null);
      const servicePlan = serviceSubMap.get(svcId) || (vendorKey ? (unassignedVendorSubMap.get(vendorKey) || 'free') : 'free');
      const hasActiveSubscription = servicePlan !== 'free' && servicePlan !== 'starter';
      return {
        ...obj,
        servicePlan,
        hasActiveSubscription,
        isTrusted: hasActiveSubscription
      };
    };

    if (isExport === 'true') {
      const services = await VendorService.find(query)
        .populate('vendor', 'name email phone companyName vendorCategory')
        .populate('addedByAdmin', 'name email')
        .populate('cityPartner', 'partnerId city state tier organizationName')
        .populate('cityPartnerExecutive', 'name email phone cvpTeamRole role')
        .sort('-createdAt');
      return res.json({ success: true, services: services.map(enrichServiceWithSubscription) });
    }
    
    const limitNum = parseInt(limit);
    const pageNum = parseInt(page);
    const skip = (pageNum - 1) * limitNum;
    
    const [services, total, totalAll, pending, resubmitted, approved, rejected, suspended, draft, categories] = await Promise.all([
      VendorService.find(query)
        .populate('vendor', 'name email phone companyName vendorCategory')
        .populate('addedByAdmin', 'name email')
        .populate('cityPartner', 'partnerId city state tier organizationName')
        .populate('cityPartnerExecutive', 'name email phone cvpTeamRole role')
        .sort('-createdAt')
        .skip(skip)
        .limit(limitNum),
      VendorService.countDocuments(query),
      VendorService.countDocuments(),
      VendorService.countDocuments({ status: 'pending' }),
      VendorService.countDocuments({ status: 'resubmitted' }),
      VendorService.countDocuments({ status: 'approved' }),
      VendorService.countDocuments({ status: 'rejected' }),
      VendorService.countDocuments({ status: 'suspended' }),
      VendorService.countDocuments({ status: 'draft' }),
      VendorService.distinct('category')
    ]);
    
    res.json({
      success: true,
      services: services.map(enrichServiceWithSubscription),
      total,
      totalPages: Math.ceil(total / limitNum),
      currentPage: pageNum,
      categories: (categories || []).filter(Boolean).sort(),
      stats: { total: totalAll, pending, resubmitted, approved, rejected, suspended, draft }
    });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

// Get list of vendors for dropdown in Admin Add Vendor Service
router.get('/vendors-list', protect, authorize('admin', 'subadmin'), checkPermission(['vendorServices', 'addVendorService']), async (req, res) => {
  try {
    const User = require('../models/User');
    const vendors = await User.find({ role: 'vendor', isActive: { $ne: false } })
      .select('name email phone companyName vendorCategory city state')
      .sort('name');
    res.json({ success: true, vendors });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

// Check if vendor mobile or email already exists in database
router.get('/check-vendor-exists', protect, authorize('admin', 'subadmin'), async (req, res) => {
  try {
    const User = require('../models/User');
    const { mobile, email } = req.query;
    const cleanMobile = (mobile || '').replace(/\D/g, '').slice(-10);
    const cleanEmail = (email || '').trim().toLowerCase();

    if (cleanMobile) {
      const exists = await User.findOne({ phone: cleanMobile });
      if (exists) {
        return res.json({
          exists: true,
          field: 'mobile',
          message: `Account with mobile number ${cleanMobile} already exists.`
        });
      }
    }

    if (cleanEmail) {
      const exists = await User.findOne({ email: cleanEmail });
      if (exists) {
        return res.json({
          exists: true,
          field: 'email',
          message: `Account with email address ${cleanEmail} already exists.`
        });
      }
    }

    return res.json({ exists: false });
  } catch (e) {
    res.status(500).json({ exists: false, error: e.message });
  }
});

// Admin Add New Vendor Service (with instant approval and listedBy tracking)
router.post('/vendor-services', protect, authorize('admin', 'subadmin'), checkPermission(['vendorServices', 'addVendorService']), async (req, res) => {
  const clientIp = extractClientIp(req);
  try {
    const User = require('../models/User');
    const {
      vendorId,
      vendorName,
      vendorMobile,
      vendorEmail,

      title,
      category,
      companyName,
      brandName,
      experienceYears,
      description,
      specialization,
      tags,

      officeAddress,
      state,
      city,
      area,
      pincode,
      serviceableAreas,
      website,
      instagram,
      facebook,

      startingPrice,
      minimumOrderPrice,
      packages,

      featuredImage,
      images,
      videoLinks,

      advanceBooking,
      confirmationHours
    } = req.body;

    if (!title || !title.trim()) {
      return res.status(400).json({ success: false, message: 'Service title is required' });
    }
    if (!category || !category.trim()) {
      return res.status(400).json({ success: false, message: 'Service category is required' });
    }

    let vendorUser = null;
    let isNewAccount = false;
    let autoPassword = null;

    if (vendorId) {
      vendorUser = await User.findById(vendorId);
      if (!vendorUser) {
        return res.status(404).json({ success: false, message: 'Selected vendor not found' });
      }
    } else {
      const cleanMobile = (vendorMobile || '').replace(/\D/g, '').slice(-10);
      const cleanEmail = (vendorEmail || '').trim().toLowerCase();
      const cleanName = (vendorName || companyName || title + ' Vendor').trim();

      if (!cleanMobile && !cleanEmail) {
        return res.status(400).json({ success: false, message: 'Vendor contact information (mobile or email) is required' });
      }

      // Check if user/vendor already exists with this mobile number
      if (cleanMobile) {
        const existingMobileUser = await User.findOne({ phone: cleanMobile });
        if (existingMobileUser) {
          return res.status(400).json({
            success: false,
            message: `Account with mobile number ${cleanMobile} already exists.`
          });
        }
      }

      // Check if user/vendor already exists with this email address
      if (cleanEmail) {
        const existingEmailUser = await User.findOne({ email: cleanEmail });
        if (existingEmailUser) {
          return res.status(400).json({
            success: false,
            message: `Account with email address ${cleanEmail} already exists.`
          });
        }
      }

      isNewAccount = true;
      const fallbackEmail = cleanEmail || `vendor.${cleanMobile || Date.now()}@rentalmeet.com`;
      autoPassword = `RM@${(cleanMobile || '1234567890').slice(-4)}${Math.floor(100 + Math.random() * 900)}`;

      vendorUser = await User.create({
        name: cleanName,
        phone: cleanMobile || undefined,
        email: fallbackEmail,
        password: autoPassword,
        role: 'vendor',
        isPhoneVerified: true,
        isEmailVerified: !!cleanEmail,
        statusHistory: [{
          action: 'ACCOUNT_AUTO_CREATED_ON_VENDOR_ONBOARD',
          role: 'vendor',
          isActive: true,
          reason: 'Auto-created by admin vendor service registration',
          changedBy: { userId: req.user._id, name: req.user.name, email: req.user.email, role: req.user.role },
          ipAddress: clientIp,
          timestamp: new Date()
        }]
      });
    }

    const serviceData = {
      vendor: vendorUser._id,
      title: title.trim(),
      category: category.trim(),
      companyName: companyName?.trim() || vendorUser.companyName || vendorUser.name,
      brandName: brandName?.trim() || undefined,
      experienceYears: Number(experienceYears) || 0,
      description: description?.trim() || undefined,
      specialization: Array.isArray(specialization) ? specialization : (specialization ? specialization.split(',').map(s => s.trim()).filter(Boolean) : []),
      tags: Array.isArray(tags) ? tags : (tags ? tags.split(',').map(t => t.trim()).filter(Boolean) : []),

      contactInfo: {
        fullName: vendorUser.name,
        primaryMobile: vendorUser.phone || vendorMobile,
        role: 'owner'
      },

      officeAddress: officeAddress?.trim() || undefined,
      state: state?.trim() || undefined,
      city: city?.trim() || undefined,
      area: area?.trim() || undefined,
      pincode: pincode?.trim() || undefined,
      serviceableAreas: Array.isArray(serviceableAreas) ? serviceableAreas : (serviceableAreas ? serviceableAreas.split(',').map(a => a.trim()).filter(Boolean) : []),
      website: website?.trim() || undefined,
      instagram: instagram?.trim() || undefined,
      facebook: facebook?.trim() || undefined,

      startingPrice: Number(startingPrice) || 0,
      minimumOrderPrice: Number(minimumOrderPrice) || 0,
      packages: Array.isArray(packages) ? packages : [],

      featuredImage: featuredImage || undefined,
      images: Array.isArray(images) ? images : [],
      videoLinks: Array.isArray(videoLinks) ? videoLinks : [],

      advanceBooking: advanceBooking || '24h',
      confirmationHours: Number(confirmationHours) || 3,
      termsAccepted: true,

      // Admin Instant Approval & Source Tracking
      status: 'approved',
      isActive: true,
      listingSource: 'admin',
      addedByAdmin: req.user._id,
      listedBy: {
        name: req.user.name,
        role: req.user.role,
        email: req.user.email,
        phone: req.user.phone,
        userId: req.user._id
      },
      statusHistory: [{
        action: 'SERVICE_CREATED_AND_APPROVED_BY_ADMIN',
        status: 'approved',
        isActive: true,
        reason: 'Direct listing and instant approval by administrator',
        changedBy: {
          userId: req.user._id,
          name: req.user.name,
          email: req.user.email,
          role: req.user.role
        },
        ipAddress: clientIp,
        timestamp: new Date()
      }]
    };

    const newService = await VendorService.create(serviceData);
    invalidateServiceCache();

    const vendorCredentials = isNewAccount ? {
      isNewAccount: true,
      loginId: vendorUser.email,
      email: vendorUser.email,
      password: autoPassword,
      loginUrl: 'https://rentalmeet.com/login?role=vendor'
    } : {
      isNewAccount: false,
      loginId: vendorUser.email,
      email: vendorUser.email
    };

    // Send Welcome & Login Credentials Email to Vendor
    if (vendorUser && vendorUser.email) {
      try {
        const { sendVendorWelcomeCredentialsEmail } = require('../utils/emailService');
        await sendVendorWelcomeCredentialsEmail({
          vendorEmail: vendorUser.email,
          vendorName: vendorUser.name,
          serviceTitle: newService.title,
          category: newService.category,
          companyName: newService.companyName,
          adminName: req.user.name,
          adminPhone: req.user.phone || '',
          loginEmail: vendorUser.email,
          temporaryPassword: autoPassword,
          isNewAccount: isNewAccount
        });
        console.log(`[EMAIL] Sent vendor welcome & credentials email to ${vendorUser.email}`);
      } catch (emailErr) {
        console.error('[EMAIL] Failed to send vendor credentials email:', emailErr.message);
      }
    }

    // Create In-app Notification for Vendor
    try {
      const Notification = require('../models/Notification');
      await Notification.create({
        userId: vendorUser._id,
        type: 'general',
        title: '🎉 सर्विस लाइव सूचना!',
        body: `बधाई हो! आपकी सर्विस "${newService.title}" अब RentalMeet पर लाइव और अप्रूव हो चुकी है।`,
        data: { link: '/vendor/dashboard' }
      });
    } catch (notifErr) {
      console.error('[NOTIFICATION] Failed to create vendor notification:', notifErr.message);
    }

    res.status(201).json({
      success: true,
      service: newService,
      vendorCredentials,
      message: 'Vendor service successfully created and approved!'
    });
  } catch (e) {
    console.error('Error creating vendor service by admin:', e);
    res.status(500).json({ success: false, message: e.message });
  }
});

// ── Service Coupons (admin) ──────────────────────────────────────────────────
router.get('/service-coupons', protect, authorize('admin'), checkPermission('vendorCoupons'), async (req, res) => {
  try {
    const Coupon = require('../models/Coupon');
    const coupons = await Coupon.find({ $or: [{ service: { $exists: true, $ne: null } }, { service: null, venue: null }] })
      .populate('service', 'title category')
      .populate('serviceVendor', 'name email')
      .sort('-createdAt');
    res.json({ success: true, coupons });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

router.post('/service-coupons', protect, authorize('admin'), checkPermission('vendorCoupons'), async (req, res) => {
  try {
    const Coupon = require('../models/Coupon');
    const Counter = require('../models/Counter');
    const { serviceId, code, discountType, discountValue, maxDiscount, minBookingAmount, maxUses, expiryDate } = req.body;
    const year = new Date().getFullYear();
    const seq = await Counter.getNextSequence(`quotation_${year}`);
    const quotationNumber = `QT-${year}-${seq.toString().padStart(6, '0')}`;
    const coupon = await Coupon.create({
      code: code.toUpperCase().trim(),
      service: serviceId || null, venue: null,
      discountType, discountValue: Number(discountValue),
      maxDiscount: maxDiscount ? Number(maxDiscount) : null,
      minBookingAmount: minBookingAmount ? Number(minBookingAmount) : 0,
      maxUses: maxUses ? Number(maxUses) : null,
      expiryDate: expiryDate || null, quotationNumber
    });
    res.json({ success: true, coupon });
  } catch (e) {
    if (e.code === 11000) return res.status(400).json({ success: false, message: 'Coupon code already exists' });
    res.status(500).json({ success: false, message: e.message });
  }
});

router.put('/service-coupons/:id/toggle', protect, authorize('admin'), checkPermission('vendorCoupons'), async (req, res) => {
  try {
    const Coupon = require('../models/Coupon');
    const coupon = await Coupon.findById(req.params.id);
    if (!coupon) return res.status(404).json({ success: false, message: 'Not found' });
    coupon.isActive = !coupon.isActive;
    coupon.deactivatedAt = coupon.isActive ? null : new Date();
    await coupon.save();
    res.json({ success: true, coupon });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

router.delete('/service-coupons/:id', protect, authorize('admin'), checkPermission('vendorCoupons'), async (req, res) => {
  try {
    const Coupon = require('../models/Coupon');
    await Coupon.findByIdAndDelete(req.params.id);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// ── Service Quotation Downloads (admin) ─────────────────────────────────────
router.get('/service-quotation-downloads', protect, authorize('admin'), checkPermission('serviceQuotations'), async (req, res) => {
  try {
    const ServiceQuotationDownload = require('../models/ServiceQuotationDownload');
    const { serviceId, category, state, city, search, action, startDate, endDate, page = 1, limit = 10, export: isExport } = req.query;
    const filter = {};
    if (serviceId) filter.service = serviceId;

    let records = await ServiceQuotationDownload.find(filter)
      .populate('service', 'title category city state')
      .populate('vendor', 'name email companyName state city')
      .populate('customer', 'name email phone')
      .sort('-downloadedAt');

    // In-memory filter to support search, action, category, state, city & date range
    if (search || action || (category && category !== 'all') || (state && state !== 'all') || (city && city !== 'all') || startDate || endDate) {
      const q = search ? search.toLowerCase() : '';
      const catAliases = category && category !== 'all' ? getServiceCategoryAliases(category).map(a => a.toLowerCase()) : null;
      const cleanState = state && state !== 'all' ? state.trim().toLowerCase() : '';
      const cleanCity = city && city !== 'all' ? city.trim().toLowerCase() : '';
      const startObj = startDate ? startOfDayIST(startDate) : null;
      const endObj = endDate ? endOfDayIST(endDate) : null;

      records = records.filter(r => {
        const recCat = (r.serviceSnapshot?.category || r.service?.category || '').toLowerCase();
        const recState = (r.serviceSnapshot?.state || r.service?.state || r.vendor?.state || '').toLowerCase();
        const recCity = (r.serviceSnapshot?.city || r.service?.city || r.vendor?.city || '').toLowerCase();
        const dlDate = new Date(r.downloadedAt || r.createdAt);

        const matchSearch = !search ||
          r.customerSnapshot?.name?.toLowerCase().includes(q) ||
          r.customerSnapshot?.email?.toLowerCase().includes(q) ||
          r.customerSnapshot?.phone?.includes(q) ||
          r.quotationNumber?.toLowerCase().includes(q) ||
          r.customerSnapshot?.eventName?.toLowerCase().includes(q) ||
          r.serviceSnapshot?.title?.toLowerCase().includes(q) ||
          r.serviceSnapshot?.category?.toLowerCase().includes(q) ||
          r.vendor?.name?.toLowerCase().includes(q);
        const matchAction = !action || action === 'all' || r.action === action;
        const matchCat = !catAliases || catAliases.some(a => recCat.includes(a));
        const matchState = !cleanState || recState.includes(cleanState);
        const matchCity = !cleanCity || recCity.includes(cleanCity);
        const matchStart = !startObj || dlDate >= startObj;
        const matchEnd = !endObj || dlDate <= endObj;
        return matchSearch && matchAction && matchCat && matchState && matchCity && matchStart && matchEnd;
      });
    }

    if (isExport === 'true') {
      return res.json({ success: true, total: records.length, records });
    }

    const limitNum = parseInt(limit || 10);
    const pageNum = parseInt(page || 1);
    const skip = (pageNum - 1) * limitNum;
    const total = records.length;
    const paginated = records.slice(skip, skip + limitNum);

    res.json({
      success: true,
      total,
      totalPages: Math.ceil(total / limitNum),
      currentPage: pageNum,
      records: paginated
    });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

// ── Service Bookings (admin) ─────────────────────────────────────────────────
router.get('/service-bookings', protect, authorize('admin'), checkPermission('serviceBookings'), async (req, res) => {
  try {
    const ServiceBooking = require('../models/ServiceBooking');
    const { status, category, state, city, search, startDate, endDate, page = 1, limit = 12, export: isExport } = req.query;
    const baseFilter = { bookingNumber: { $exists: true, $ne: null, $not: /^SQ-/i } };
    const filter = { ...baseFilter };
    if (status === 'pending_confirmation') {
      filter.status = { $in: ['enquiry', 'pending'] };
    } else if (status && status !== 'all') {
      filter.status = status;
    }
    if (category && category !== 'all') {
      const catFilter = buildServiceCategoryFilter(category);
      if (catFilter) filter['serviceSnapshot.category'] = catFilter;
    }
    if ((state && state !== 'all') || (city && city !== 'all')) {
      const sQuery = {};
      if (state && state !== 'all') sQuery.state = { $regex: String(state).trim(), $options: 'i' };
      if (city && city !== 'all') sQuery.city = { $regex: String(city).trim(), $options: 'i' };
      const matchedServices = await VendorService.find(sQuery).select('_id');
      filter.service = { $in: matchedServices.map(s => s._id) };
    }
    if (startDate || endDate) {
      filter.createdAt = {};
      if (startDate) filter.createdAt.$gte = startOfDayIST(startDate);
      if (endDate) filter.createdAt.$lte = endOfDayIST(endDate);
    }
    if (search) {
      filter.$or = [
        { bookingNumber: { $regex: search, $options: 'i' } },
        { 'customerInfo.name': { $regex: search, $options: 'i' } },
        { 'customerInfo.email': { $regex: search, $options: 'i' } },
        { 'serviceSnapshot.title': { $regex: search, $options: 'i' } },
      ];
    }

    if (isExport === 'true') {
      const bookings = await ServiceBooking.find(filter)
        .populate('service', 'title category city state')
        .populate('vendor', 'name email companyName')
        .sort('-createdAt');
      return res.json({ success: true, bookings, total: bookings.length });
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const [bookings, total] = await Promise.all([
      ServiceBooking.find(filter)
        .populate('service', 'title category city state')
        .populate('vendor', 'name email companyName')
        .sort('-createdAt')
        .skip(skip)
        .limit(parseInt(limit)),
      ServiceBooking.countDocuments(filter)
    ]);
    const stats = {
      total:     await ServiceBooking.countDocuments(baseFilter),
      enquiry:   await ServiceBooking.countDocuments({ ...baseFilter, status: 'enquiry' }),
      pending:   await ServiceBooking.countDocuments({ ...baseFilter, status: 'pending' }),
      confirmed: await ServiceBooking.countDocuments({ ...baseFilter, status: 'confirmed' }),
      cancelled: await ServiceBooking.countDocuments({ ...baseFilter, status: 'cancelled' }),
      completed: await ServiceBooking.countDocuments({ ...baseFilter, status: 'completed' }),
    };
    res.json({ success: true, bookings, stats, total, totalPages: Math.ceil(total / parseInt(limit)), currentPage: parseInt(page) });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// Vendor Service Payments (admin)
router.get('/vendor-payments', protect, authorize('admin', 'subadmin'), checkPermission('vendorPayments'), async (req, res) => {
  try {
    const ServiceBooking = require('../models/ServiceBooking');
    const { paymentStatus = 'all', category, state, city, search, startDate, endDate, page = 1, limit = 10, export: isExport } = req.query;

    const baseFilter = {
      bookingNumber: { $exists: true, $ne: null, $not: /^SQ-/i }
    };
    if (category && category !== 'all') {
      const catFilter = buildServiceCategoryFilter(category);
      if (catFilter) baseFilter['serviceSnapshot.category'] = catFilter;
    }
    if ((state && state !== 'all') || (city && city !== 'all')) {
      const sQuery = {};
      if (state && state !== 'all') sQuery.state = { $regex: String(state).trim(), $options: 'i' };
      if (city && city !== 'all') sQuery.city = { $regex: String(city).trim(), $options: 'i' };
      const matchedServices = await VendorService.find(sQuery).select('_id');
      baseFilter.service = { $in: matchedServices.map(s => s._id) };
    }
    if (startDate || endDate) {
      baseFilter.createdAt = {};
      if (startDate) baseFilter.createdAt.$gte = startOfDayIST(startDate);
      if (endDate) baseFilter.createdAt.$lte = endOfDayIST(endDate);
    }

    let allMatching = await ServiceBooking.find(baseFilter)
      .populate('service', 'title category city state')
      .populate('vendor', 'name email companyName phone')
      .sort('-createdAt');

    if (search) {
      const q = search.toLowerCase();
      allMatching = allMatching.filter(p =>
        p.bookingNumber?.toLowerCase().includes(q) ||
        p.customerInfo?.name?.toLowerCase().includes(q) ||
        p.customerInfo?.email?.toLowerCase().includes(q) ||
        p.serviceSnapshot?.title?.toLowerCase().includes(q) ||
        p.vendor?.name?.toLowerCase().includes(q) ||
        p.vendor?.companyName?.toLowerCase().includes(q) ||
        p.paymentDetails?.razorpay_payment_id?.toLowerCase().includes(q)
      );
    }

    const mappedAll = allMatching.map((p) => {
      const total = Number(p.pricing?.total ?? p.amount ?? 0);
      const platformFee = Number(p.pricing?.platformFee ?? 0);
      const platformFeeGST = Number(p.pricing?.platformFeeGST ?? 0);
      const vendorPayout = Math.max(total - platformFee - platformFeeGST, 0);
      return {
        ...p.toObject(),
        paymentMeta: { total, platformFee, platformFeeGST, vendorPayout }
      };
    });

    const stats = mappedAll.reduce((acc, p) => {
      const status = p.paymentStatus || 'pending';
      const total = p.paymentMeta.total || 0;
      const payout = p.paymentMeta.vendorPayout || 0;
      acc.total += 1;
      if (p.status === 'cancelled') {
        acc.cancelled += 1;
        acc.cancelledAmount += total;
      }
      if (status === 'paid') {
        acc.paid += 1;
        acc.paidAmount += total;
        acc.vendorPayout += payout;
      } else if (status === 'refunded') {
        acc.refunded += 1;
        acc.refundedAmount += Number(p.refundDetails?.refundAmount || total);
      } else if (status === 'failed') {
        acc.failed += 1;
        acc.failedAmount += total;
      } else if (status === 'pending') {
        acc.pending += 1;
        acc.pendingAmount += total;
      } else {
        acc.other += 1;
      }
      return acc;
    }, {
      total: 0,
      paid: 0,
      refunded: 0,
      pending: 0,
      failed: 0,
      other: 0,
      cancelled: 0,
      paidAmount: 0,
      refundedAmount: 0,
      pendingAmount: 0,
      failedAmount: 0,
      cancelledAmount: 0,
      vendorPayout: 0
    });

    let mapped = mappedAll;
    if (paymentStatus === 'cancelled') {
      mapped = mappedAll.filter(p => p.status === 'cancelled');
    } else if (paymentStatus && paymentStatus !== 'all') {
      mapped = mappedAll.filter(p => (p.paymentStatus || 'pending') === paymentStatus);
    }

    if (isExport === 'true') {
      return res.json({ success: true, payments: mapped, stats });
    }

    const limitNum = parseInt(limit || 10);
    const pageNum = parseInt(page || 1);
    const skip = (pageNum - 1) * limitNum;
    const total = mapped.length;
    const paginated = mapped.slice(skip, skip + limitNum);

    res.json({
      success: true,
      payments: paginated,
      total,
      totalPages: Math.ceil(total / limitNum),
      currentPage: pageNum,
      stats
    });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

router.put('/service-bookings/:id/status', protect, authorize('admin'), checkPermission('serviceBookings'), async (req, res) => {
  try {
    const ServiceBooking = require('../models/ServiceBooking');
    const { status } = req.body;

    const booking = await ServiceBooking.findById(req.params.id);
    if (!booking) return res.status(404).json({ success: false, message: 'Booking not found' });

    if (status === 'completed') {
      if (booking.eventDate && new Date() <= new Date(booking.eventDate)) {
        return res.status(400).json({
          success: false,
          message: 'Booking can only be completed after the event date'
        });
      }
    }

    const oldStatus = booking.status;
    booking.status = status;
    await booking.save();

    if (status === 'completed' && oldStatus !== 'completed') {
      try {
        const { createPlatformGSTLiability } = require('../utils/liabilityHelper');
        await createPlatformGSTLiability(booking, 'service', req.user?.id);
      } catch (err) {
        console.error('Failed to create platform GST liability for service booking:', err);
      }

      // Credit Wallet on completion (automatic Razorpay payout runs only when explicitly enabled)
      booking.walletStatus = 'credited';
      booking.walletCreditedAt = new Date();
      await booking.save();

      if (process.env.PLATFORM_AUTO_SETTLEMENT_ENABLED === 'true') {
        try {
          const { settleBooking } = require('../utils/settlementHelper');
          settleBooking(booking._id, 'service').catch(err => {
            console.error(`[SETTLEMENT] Automatic service settlement hook failed for ${booking.bookingNumber}:`, err);
          });
        } catch (settleErr) {
          console.error(`[SETTLEMENT] Failed to initialize service settlement trigger for ${booking.bookingNumber}:`, settleErr);
        }
      }
    }

    try {
      const notificationEvent = status === 'pending' ? 'created' : status;
      await sendBookingNotifications(booking, notificationEvent, { bookingType: 'service' });
    } catch (notifyErr) {
      console.error('[ADMIN-SVC-STATUS] Failed to send status notifications:', notifyErr.message);
    }
    res.json({ success: true, booking });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

router.put('/service-bookings/:id/cancel', protect, authorize('admin'), checkPermission('serviceBookings'), async (req, res) => {
  try {
    const Razorpay = require('razorpay');
    const ServiceBooking = require('../models/ServiceBooking');
    const { reason } = req.body;
    const booking = await ServiceBooking.findById(req.params.id);
    if (!booking) return res.status(404).json({ success: false, message: 'Booking not found' });
    if (!['pending', 'confirmed'].includes(booking.status))
      return res.status(400).json({ success: false, message: 'Booking cannot be cancelled' });

    const refundAmount = booking.amount || booking.pricing?.total || 0;
    let refundResult = { success: false, reason: 'Payment not made' };

    if (booking.paymentStatus === 'paid' && refundAmount > 0 && booking.paymentDetails?.razorpay_payment_id) {
      try {
        const razorpay = new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
        const refund = await razorpay.payments.refund(booking.paymentDetails.razorpay_payment_id, {
          amount: Math.round(refundAmount * 100), speed: 'normal',
          notes: { bookingNumber: booking.bookingNumber, reason: reason || 'Cancelled by admin' }
        });
        refundResult = { success: true, ...normalizeRefundAttempt(refund, reason || 'Cancelled by admin') };
      } catch (err) {
        console.error(`[ADMIN-SVC-CANCEL] Refund failed:`, err);
        refundResult = { success: false, reason: err.error?.description || err.message };
      }
    }

    booking.status = 'cancelled';
    booking.cancellationReason = reason || 'Cancelled by admin';
    booking.cancelledBy = req.user.id;
    booking.cancelledByRole = 'admin';
    booking.cancellationType = 'manual';
    booking.refundDetails = {
      refundAmount,
      refundStatus: booking.paymentStatus !== 'paid' ? 'pending' : refundResult.success ? refundResult.refundStatus : 'failed',
      refundId: refundResult.refundId || null,
      refundedAt: refundResult.success ? refundResult.refundedAt : null,
      refundReason: 'Full refund — cancelled by admin'
    };
    if (refundResult.success && refundResult.refundStatus === 'processed') booking.paymentStatus = 'refunded';
    await booking.save();
    try {
      await sendBookingNotifications(booking, 'cancelled', { bookingType: 'service' });
    } catch (notifyErr) {
      console.error('[ADMIN-SVC-CANCEL] Failed to send cancellation notifications:', notifyErr.message);
    }
    res.json({ success: true, message: 'Booking cancelled', refundProcessed: refundResult.refundStatus === 'processed', refundInitiated: refundResult.success, refundFailReason: !refundResult.success ? refundResult.reason : undefined, booking });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

// ══════════════════════════════════════════════════════════════════════════════
// GLOBAL AUDIT LOGS ROUTES
// ══════════════════════════════════════════════════════════════════════════════
const AuditLog = require('../models/AuditLog');

// @desc    Get all audit logs with category, status, search, and date filters
// @route   GET /api/admin/audit-logs
router.get('/audit-logs', protect, authorize('admin'), async (req, res) => {
  try {
    const {
      category,
      action,
      status,
      targetType,
      search,
      startDate,
      endDate,
      page = 1,
      limit = 20
    } = req.query;

    const query = {};

    if (category && category !== 'all') {
      const catFilter = buildServiceCategoryFilter(category);
      if (catFilter) query.category = catFilter;
    }
    if (action && action !== 'all') {
      query.action = { $regex: action, $options: 'i' };
    }
    if (status && status !== 'all') {
      query.status = status;
    }
    if (targetType && targetType !== 'all') {
      query.targetType = targetType;
    }

    if (startDate || endDate) {
      query.createdAt = {};
      if (startDate) query.createdAt.$gte = startOfDayIST(startDate);
      if (endDate) query.createdAt.$lte = endOfDayIST(endDate);
    }

    if (search) {
      query.$or = [
        { targetName: { $regex: search, $options: 'i' } },
        { 'performedBy.name': { $regex: search, $options: 'i' } },
        { 'performedBy.email': { $regex: search, $options: 'i' } },
        { action: { $regex: search, $options: 'i' } },
        { reason: { $regex: search, $options: 'i' } },
        { ipAddress: { $regex: search, $options: 'i' } },
        { targetId: search }
      ];
    }

    const limitNum = Math.min(100, Math.max(1, parseInt(limit) || 20));
    const pageNum = Math.max(1, parseInt(page) || 1);
    const skip = (pageNum - 1) * limitNum;

    const [logs, total, categoryCounts] = await Promise.all([
      AuditLog.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum),
      AuditLog.countDocuments(query),
      AuditLog.aggregate([
        { $group: { _id: '$category', count: { $sum: 1 } } }
      ])
    ]);

    const stats = {};
    categoryCounts.forEach(c => {
      if (c._id) stats[c._id] = c.count;
    });

    res.json({
      success: true,
      total,
      page: pageNum,
      totalPages: Math.ceil(total / limitNum),
      stats,
      logs
    });
  } catch (error) {
    console.error('Error fetching audit logs:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

// @desc    Get failed / attempt submissions with full request payloads preserved
// @route   GET /api/admin/audit-logs/failed-submissions
router.get('/audit-logs/failed-submissions', protect, authorize('admin'), async (req, res) => {
  try {
    const { category = 'VENUE', page = 1, limit = 20 } = req.query;
    const query = {
      $or: [
        { status: 'FAILED' },
        { status: 'ATTEMPT' },
        { action: /FAILED|EXCEPTION|BLOCKED/i }
      ]
    };
    if (category && category !== 'all') {
      const catFilter = buildServiceCategoryFilter(category);
      if (catFilter) query.category = catFilter;
    }

    const limitNum = Math.min(100, Math.max(1, parseInt(limit) || 20));
    const pageNum = Math.max(1, parseInt(page) || 1);
    const skip = (pageNum - 1) * limitNum;

    const [logs, total] = await Promise.all([
      AuditLog.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum),
      AuditLog.countDocuments(query)
    ]);

    res.json({
      success: true,
      total,
      page: pageNum,
      totalPages: Math.ceil(total / limitNum),
      logs
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// @desc    Get single audit log details
// @route   GET /api/admin/audit-logs/:id
router.get('/audit-logs/:id', protect, authorize('admin'), async (req, res) => {
  try {
    const log = await AuditLog.findById(req.params.id);
    if (!log) {
      return res.status(404).json({ success: false, message: 'Audit log not found' });
    }
    res.json({ success: true, log });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// @desc    Get paid subscription revenue summary & list for Admin Revenue page
// @route   GET /api/admin/subscriptions/revenue-summary
router.get('/subscriptions/revenue-summary', protect, authorize('admin', 'subadmin'), async (req, res) => {
  try {
    const Subscription = require('../models/Subscription');
    const { dateFilter, fyYear, from, to } = req.query;
    const query = { paymentStatus: 'paid', includeInRevenue: { $ne: false } };

    if (dateFilter === 'fy' && fyYear) {
      const y = parseInt(fyYear, 10);
      query.createdAt = {
        $gte: new Date(y, 3, 1),
        $lte: new Date(y + 1, 2, 31, 23, 59, 59, 999)
      };
    } else if (from || to) {
      query.createdAt = {};
      if (from) query.createdAt.$gte = new Date(`${from}T00:00:00.000Z`);
      if (to) query.createdAt.$lte = new Date(`${to}T23:59:59.999Z`);
    }

    const subs = await Subscription.find(query)
      .populate('owner', 'name email userId')
      .sort({ createdAt: -1 })
      .lean();

    const baseAmount = subs.reduce((s, x) => s + Number(x.amount || 0), 0);
    const gstAmount = subs.reduce((s, x) => s + Number(x.taxAmount || 0), 0);
    const totalRevenue = subs.reduce((s, x) => s + Number(x.totalAmount ?? x.amount ?? 0), 0);

    res.json({
      success: true,
      summary: {
        count: subs.length,
        baseAmount,
        gstAmount,
        totalRevenue
      },
      subscriptions: subs
    });
  } catch (error) {
    console.error('Subscription revenue summary error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

// ==================== SUBSCRIPTIONS (ADMIN) ====================
// @desc    Get all owner subscriptions & stats
// @route   GET /api/admin/subscriptions
router.get('/subscriptions', protect, authorize('admin', 'subadmin'), checkPermission(['subscriptions', 'serviceSubscriptions']), async (req, res) => {
  try {
    const Subscription = require('../models/Subscription');
    const { normalizePlanKey } = require('../config/subscriptionPlans');
    const { plan, status, subscriberRole, page = 1, limit = 20 } = req.query;
    const filter = {};
    if (plan && plan !== 'all') {
      const legacyEquiv = {
        free: ['free', 'starter'],
        monthly: ['monthly', 'pro'],
        quarterly: ['quarterly'],
        half_yearly: ['half_yearly'],
        yearly: ['yearly', 'business', 'custom']
      }[plan];
      filter.plan = legacyEquiv ? { $in: legacyEquiv } : plan;
    }
    if (status && status !== 'all') filter.status = status;
    if (subscriberRole === 'vendor') {
      filter.subscriberRole = 'vendor';
    } else if (subscriberRole === 'owner') {
      filter.$or = [{ subscriberRole: 'owner' }, { subscriberRole: { $exists: false } }];
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const [subscriptions, total, allActive] = await Promise.all([
      Subscription.find(filter)
        .populate('owner', 'userId name email phone companyName role')
        .populate('venue', 'businessName venueId sku location.city')
        .populate('service', 'title category city slug')
        .populate('assignedByAdmin', 'name email')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(parseInt(limit)),
      Subscription.countDocuments(filter),
      Subscription.find({ status: 'active' }).select('plan amount totalAmount subscriberRole')
    ]);

    const scopedActive = subscriberRole === 'vendor'
      ? allActive.filter(s => s.subscriberRole === 'vendor')
      : subscriberRole === 'owner'
        ? allActive.filter(s => s.subscriberRole !== 'vendor')
        : allActive;

    const normCounts = { free: 0, monthly: 0, quarterly: 0, half_yearly: 0, yearly: 0 };
    scopedActive.forEach((s) => {
      const k = normalizePlanKey(s.plan);
      normCounts[k] = (normCounts[k] || 0) + 1;
    });

    const stats = {
      totalActive: scopedActive.length,
      freeCount: normCounts.free,
      monthlyCount: normCounts.monthly,
      quarterlyCount: normCounts.quarterly,
      halfYearlyCount: normCounts.half_yearly,
      yearlyCount: normCounts.yearly,
      ownerActiveCount: allActive.filter(s => s.subscriberRole !== 'vendor').length,
      vendorActiveCount: allActive.filter(s => s.subscriberRole === 'vendor').length,
      totalRevenue: scopedActive.reduce((sum, s) => sum + (s.totalAmount || s.amount || 0), 0)
    };

    res.json({
      success: true,
      subscriptions,
      total,
      stats,
      page: parseInt(page),
      pages: Math.ceil(total / parseInt(limit))
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// @desc    Get all venue owners & vendors with their venue/service lists for subscription assignment
// @route   GET /api/admin/subscription-owners
router.get('/subscription-owners', protect, authorize('admin', 'subadmin'), checkPermission(['subscriptions', 'serviceSubscriptions']), async (req, res) => {
  try {
    const User = require('../models/User');
    const Venue = require('../models/Venue');
    const VendorService = require('../models/VendorService');

    const [venues, services] = await Promise.all([
      Venue.find({}).select('_id businessName venueId owner location.city').lean(),
      VendorService.find({}).select('_id title category vendor city companyName').lean()
    ]);

    const venuesByOwner = new Map();
    const entityOwnerIds = new Set();
    for (const v of venues) {
      if (!v.owner) continue;
      const key = String(v.owner);
      if (!venuesByOwner.has(key)) venuesByOwner.set(key, []);
      entityOwnerIds.add(v.owner);
      venuesByOwner.get(key).push({
        _id: v._id,
        businessName: v.businessName || '',
        venueId: v.venueId || '',
        city: v.location?.city || ''
      });
    }

    const servicesByVendor = new Map();
    for (const s of services) {
      if (!s.vendor) continue;
      const key = String(s.vendor);
      if (!servicesByVendor.has(key)) servicesByVendor.set(key, []);
      entityOwnerIds.add(s.vendor);
      servicesByVendor.get(key).push({
        _id: s._id,
        title: s.title || s.companyName || '',
        category: s.category || '',
        city: s.city || ''
      });
    }

    const users = await User.find({
      $or: [
        { role: { $in: ['owner', 'vendor'] } },
        ...(entityOwnerIds.size > 0 ? [{ _id: { $in: Array.from(entityOwnerIds) } }] : [])
      ]
    })
      .select('_id name userId email phone role')
      .sort({ name: 1 })
      .lean();

    const owners = users.map((u) => {
      const uid = String(u._id);
      const ownerVenues = venuesByOwner.get(uid) || [];
      const vendorServices = servicesByVendor.get(uid) || [];
      return {
        ...u,
        venues: ownerVenues,
        services: vendorServices,
        venueNames: ownerVenues.map((v) => v.businessName).filter(Boolean),
        venueIds: ownerVenues.map((v) => v.venueId).filter(Boolean),
        serviceTitles: vendorServices.map((s) => s.title).filter(Boolean)
      };
    });

    res.json({ success: true, owners });
  } catch (error) {
    console.error('Fetch subscription owners error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

// @desc    Get payment attempts / initiated checkouts for admin follow-up
// @route   GET /api/admin/payment-attempts
router.get('/payment-attempts', protect, authorize('admin', 'subadmin'), checkPermission(['payments', 'vendorPayments']), async (req, res) => {
  try {
    const PaymentAttempt = require('../models/PaymentAttempt');
    const { type = 'all', excludeType = '', status = 'all', followUpStatus = 'all', search = '', page = 1, limit = 20 } = req.query;

    const baseScopeQuery = {};
    if (type !== 'all') {
      baseScopeQuery.type = type;
    } else if (excludeType) {
      const excluded = String(excludeType).split(',').map(s => s.trim()).filter(Boolean);
      if (excluded.length > 0) baseScopeQuery.type = { $nin: excluded };
    }

    const query = { ...baseScopeQuery };
    if (status !== 'all') query.status = status;
    if (followUpStatus !== 'all') query.followUpStatus = followUpStatus;

    if (search.trim()) {
      const q = search.trim();
      query.$or = [
        { 'userSnapshot.name': { $regex: q, $options: 'i' } },
        { 'userSnapshot.email': { $regex: q, $options: 'i' } },
        { 'userSnapshot.phone': { $regex: q, $options: 'i' } },
        { 'userSnapshot.userId': { $regex: q, $options: 'i' } },
        { targetTitle: { $regex: q, $options: 'i' } },
        { razorpayOrderId: { $regex: q, $options: 'i' } },
        { razorpaySubscriptionId: { $regex: q, $options: 'i' } },
        { razorpayPaymentId: { $regex: q, $options: 'i' } }
      ];
    }

    const skip = (parseInt(page, 10) - 1) * parseInt(limit, 10);
    const [attempts, total, initiatedCount, failedCount, cancelledCount, paidCount, recoveredCount, pendingFollowUpCount] = await Promise.all([
      PaymentAttempt.find(query)
        .populate('user', 'name email phone userId role')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(parseInt(limit, 10))
        .lean(),
      PaymentAttempt.countDocuments(query),
      PaymentAttempt.countDocuments({ ...baseScopeQuery, status: 'initiated' }),
      PaymentAttempt.countDocuments({ ...baseScopeQuery, status: 'failed' }),
      PaymentAttempt.countDocuments({ ...baseScopeQuery, status: 'cancelled' }),
      PaymentAttempt.countDocuments({ ...baseScopeQuery, status: 'paid' }),
      PaymentAttempt.countDocuments({ ...baseScopeQuery, recoveredViaWebhook: true }),
      PaymentAttempt.countDocuments({ ...baseScopeQuery, status: { $in: ['initiated', 'failed', 'cancelled'] }, followUpStatus: 'pending' })
    ]);

    res.json({
      success: true,
      attempts,
      total,
      page: parseInt(page, 10),
      totalPages: Math.ceil(total / parseInt(limit, 10)) || 1,
      summary: {
        initiated: initiatedCount,
        failed: failedCount,
        cancelled: cancelledCount,
        paid: paidCount,
        recoveredViaWebhook: recoveredCount,
        pendingFollowUp: pendingFollowUpCount
      }
    });
  } catch (error) {
    console.error('Get payment attempts error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

// @desc    Update follow-up status / note on a payment attempt
// @route   PUT /api/admin/payment-attempts/:id
router.put('/payment-attempts/:id', protect, authorize('admin', 'subadmin'), checkPermission(['payments', 'vendorPayments']), async (req, res) => {
  try {
    const PaymentAttempt = require('../models/PaymentAttempt');
    const { followUpStatus, followUpNote } = req.body;
    const update = {};
    if (['pending', 'contacted', 'converted', 'closed'].includes(followUpStatus)) {
      update.followUpStatus = followUpStatus;
    }
    if (followUpNote !== undefined) {
      update.followUpNote = String(followUpNote).slice(0, 500);
    }
    const attempt = await PaymentAttempt.findByIdAndUpdate(req.params.id, { $set: update }, { new: true });
    if (!attempt) return res.status(404).json({ success: false, message: 'Attempt not found' });
    res.json({ success: true, attempt });
  } catch (error) {
    console.error('Update payment attempt error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

// @desc    List all owner/vendor wallet withdrawal requests
// @route   GET /api/admin/withdrawals
router.get('/withdrawals', protect, authorize('admin', 'subadmin'), checkPermission('payments'), async (req, res) => {
  try {
    const WithdrawalRequest = require('../models/WithdrawalRequest');
    const { status = 'all', page = 1, limit = 20 } = req.query;
    const query = {};
    if (status !== 'all') query.status = status;

    const skip = (parseInt(page, 10) - 1) * parseInt(limit, 10);
    const [withdrawals, total, pendingAgg, paidAgg] = await Promise.all([
      WithdrawalRequest.find(query)
        .populate('user', 'name email phone userId')
        .populate('processedBy', 'name email')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(parseInt(limit, 10))
        .lean(),
      WithdrawalRequest.countDocuments(query),
      WithdrawalRequest.aggregate([{ $match: { status: { $in: ['pending', 'approved'] } } }, { $group: { _id: null, count: { $sum: 1 }, amount: { $sum: '$amount' } } }]),
      WithdrawalRequest.aggregate([{ $match: { status: 'paid' } }, { $group: { _id: null, count: { $sum: 1 }, amount: { $sum: '$amount' } } }])
    ]);

    res.json({
      success: true,
      withdrawals,
      total,
      page: parseInt(page, 10),
      totalPages: Math.ceil(total / parseInt(limit, 10)) || 1,
      summary: {
        pendingCount: pendingAgg[0]?.count || 0,
        pendingAmount: pendingAgg[0]?.amount || 0,
        paidCount: paidAgg[0]?.count || 0,
        paidAmount: paidAgg[0]?.amount || 0
      }
    });
  } catch (error) {
    console.error('Admin get withdrawals error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

// @desc    Approve, Mark Paid, or Reject a withdrawal request
// @route   PUT /api/admin/withdrawals/:id
router.put('/withdrawals/:id', protect, authorize('admin', 'subadmin'), checkPermission('payments'), async (req, res) => {
  try {
    const WithdrawalRequest = require('../models/WithdrawalRequest');
    const { status, transactionRef, adminNote, rejectionReason } = req.body;
    if (!['approved', 'paid', 'rejected'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid withdrawal status' });
    }
    const wd = await WithdrawalRequest.findById(req.params.id);
    if (!wd) return res.status(404).json({ success: false, message: 'Withdrawal request not found' });

    wd.status = status;
    if (transactionRef !== undefined) wd.transactionRef = String(transactionRef).trim();
    if (adminNote !== undefined) wd.adminNote = String(adminNote).trim();
    if (status === 'rejected') {
      wd.rejectionReason = String(rejectionReason || 'Rejected by administration').trim();
    }
    wd.processedBy = req.user._id;
    wd.processedAt = new Date();
    await wd.save();

    require('../models/User').findById(wd.user).select('name email').lean()
      .then((u) => u && sendWithdrawalStatusEmail({
        userEmail: u.email,
        userName: u.name,
        role: wd.role,
        withdrawal: wd,
        eventType: status
      }))
      .catch(() => {});

    res.json({ success: true, message: `Withdrawal marked as ${status}`, withdrawal: wd });
  } catch (error) {
    console.error('Admin update withdrawal error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

// @desc    Admin manually assigns or modifies a subscription
// @route   POST /api/admin/subscriptions/assign
router.post('/subscriptions/assign', protect, authorize('admin', 'subadmin'), checkPermission(['subscriptions', 'serviceSubscriptions']), async (req, res) => {
  try {
    const Subscription = require('../models/Subscription');
    const SubscriptionPlan = require('../models/SubscriptionPlan');
    const User = require('../models/User');
    const Venue = require('../models/Venue');
    const VendorService = require('../models/VendorService');
    const { getDefaultPlansByRole, normalizePlanKey } = require('../config/subscriptionPlans');
    const {
      ownerId,
      venueId = null,
      serviceId = null,
      subscriberRole: rawSubRole,
      plan: rawPlan,
      durationDays,
      paymentStatus = 'paid',
      includeInRevenue,
      manualGrantReason = '',
      adminNote = ''
    } = req.body;

    if (!ownerId || !rawPlan) {
      return res.status(400).json({ success: false, message: 'Partner (Owner/Vendor) and Plan are required' });
    }

    const ownerUser = await User.findById(ownerId).select('name email role');
    if (!ownerUser) {
      return res.status(404).json({ success: false, message: 'Selected owner/vendor not found' });
    }

    const subRole = rawSubRole || (serviceId || ownerUser.role === 'vendor' ? 'vendor' : 'owner');
    const plan = normalizePlanKey(rawPlan);
    const dbPlan = await SubscriptionPlan.findOne({ planId: plan, subscriberRole: subRole });
    const basePlan = getDefaultPlansByRole(subRole)[plan];
    const planConfig = dbPlan
      ? { ...(basePlan || {}), ...(typeof dbPlan.toObject === 'function' ? dbPlan.toObject() : dbPlan) }
      : basePlan;

    if (!planConfig) {
      return res.status(400).json({ success: false, message: 'Invalid plan' });
    }

    let targetVenueId = null;
    let targetServiceId = null;
    let targetType = 'account';
    let targetNames = [];

    if (subRole === 'vendor') {
      const svc = serviceId
        ? await VendorService.findOne({ _id: serviceId, vendor: ownerId }).select('_id title companyName').lean()
        : await VendorService.findOne({ vendor: ownerId }).sort({ createdAt: 1 }).select('_id title companyName').lean();
      if (svc) {
        targetServiceId = svc._id;
        targetType = 'service';
        targetNames = [svc.title || svc.companyName];
      }
    } else {
      const ven = venueId
        ? await Venue.findOne({ _id: venueId, owner: ownerId }).select('_id businessName').lean()
        : await Venue.findOne({ owner: ownerId }).sort({ createdAt: 1 }).select('_id businessName').lean();
      if (ven) {
        targetVenueId = ven._id;
        targetType = 'venue';
        targetNames = [ven.businessName];
      }
    }

    // Expire previous active subscription ONLY for this same venue/service target
    const expireFilter = { owner: ownerId, status: 'active' };
    if (targetVenueId) expireFilter.venue = targetVenueId;
    else if (targetServiceId) expireFilter.service = targetServiceId;
    else {
      expireFilter.subscriberRole = subRole;
      expireFilter.venue = null;
      expireFilter.service = null;
    }
    await Subscription.updateMany(expireFilter, { $set: { status: 'expired' } });

    const now = new Date();
    const resolvedBillingCycle = plan;
    const resolvedDuration = Number(durationDays) > 0
      ? Number(durationDays)
      : (planConfig.durationDays || 30);
    const expiryDate = plan === 'free'
      ? null
      : new Date(now.getTime() + resolvedDuration * 24 * 60 * 60 * 1000);

    const baseAmount = (plan === 'free' || paymentStatus === 'free')
      ? 0
      : Number(planConfig.offerPrice ?? planConfig.price ?? 0);

    const taxAmount = Math.round(baseAmount * 0.18);
    const totalAmount = baseAmount + taxAmount;
    const subId = `SUB-ADMIN-${Date.now()}`;
    const resolvedPayStatus = plan === 'free' ? 'free' : paymentStatus;
    const resolvedIncludeInRevenue = (plan === 'free' || resolvedPayStatus === 'free')
      ? false
      : (includeInRevenue !== undefined ? Boolean(includeInRevenue) : true);
    const hasPaidRef = plan !== 'free' && resolvedPayStatus !== 'free' && resolvedIncludeInRevenue;

    const subscription = await Subscription.create({
      owner: ownerId,
      subscriberRole: subRole,
      targetType,
      venue: targetVenueId,
      service: targetServiceId,
      subscriptionId: subId,
      plan,
      billingCycle: resolvedBillingCycle,
      amount: baseAmount,
      taxAmount,
      totalAmount,
      status: 'active',
      startDate: now,
      expiryDate,
      paymentDetails: hasPaidRef
        ? {
            razorpay_payment_id: req.body.paymentId || `PAY-${subId}`,
            razorpay_order_id: req.body.orderId || `ORD-${subId}`,
            paidAt: resolvedPayStatus === 'paid' ? now : undefined
          }
        : undefined,
      paymentStatus: resolvedPayStatus,
      includeInRevenue: resolvedIncludeInRevenue,
      manualGrantReason: String(manualGrantReason || '').trim(),
      source: 'admin',
      assignedByAdmin: req.user._id,
      adminNote: String(adminNote || '').trim()
    });

    memoryCache.delByPrefix('venues:');
    memoryCache.delByPrefix('services:');
    memoryCache.delByPrefix('public:vendor-services:');
    memoryCache.del('services:categories');

    try {
      const { creditCvpSubscriptionShare } = require('../utils/cvpLedgerService');
      await creditCvpSubscriptionShare({ subscription });
    } catch (_) {}

    if (plan !== 'free') {
      try {
        const { sendSubscriptionActivationEmail } = require('../utils/emailService');
        await sendSubscriptionActivationEmail({
          ownerEmail: ownerUser.email,
          ownerName: ownerUser.name,
          subscription,
          planName: planConfig.name,
          venueNames: targetNames
        });
      } catch {}
    }

    res.json({
      success: true,
      message: `${planConfig.name} assigned to ${ownerUser.name} successfully`,
      subscription
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// @desc    Admin cancels / stops an active subscription with reason
// @route   PUT /api/admin/subscriptions/:id/cancel
router.put('/subscriptions/:id/cancel', protect, authorize('admin', 'subadmin'), checkPermission(['subscriptions', 'serviceSubscriptions']), async (req, res) => {
  try {
    const Subscription = require('../models/Subscription');
    const reason = String(req.body?.reason || '').trim();
    if (!reason) {
      return res.status(400).json({ success: false, message: 'Cancellation reason is required' });
    }

    const subscription = await Subscription.findById(req.params.id);
    if (!subscription) {
      return res.status(404).json({ success: false, message: 'Subscription not found' });
    }

    subscription.status = 'cancelled';
    subscription.cancelReason = reason;
    subscription.cancelledAt = new Date();
    subscription.cancelledByAdmin = req.user._id;
    await subscription.save();

    memoryCache.delByPrefix('venues:');
    memoryCache.delByPrefix('services:');
    memoryCache.delByPrefix('public:vendor-services:');
    memoryCache.del('services:categories');

    res.json({
      success: true,
      message: 'Subscription stopped / cancelled successfully',
      subscription
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// ==================== DYNAMIC SUBSCRIPTION PLANS MANAGER (ADMIN) ====================
const resolveAdminPlanRole = (req) => {
  const raw = String(req.query?.role || req.query?.subscriberRole || req.body?.subscriberRole || req.body?.role || 'owner').toLowerCase();
  return raw === 'vendor' || raw === 'service' ? 'vendor' : 'owner';
};

// @desc    Get all subscription plans for admin configuration (scoped by owner/venue vs vendor/service)
// @route   GET /api/admin/subscription-plans
router.get('/subscription-plans', protect, authorize('admin', 'subadmin'), checkPermission(['subscriptions', 'serviceSubscriptions']), async (req, res) => {
  try {
    const SubscriptionPlan = require('../models/SubscriptionPlan');
    const role = resolveAdminPlanRole(req);
    await SubscriptionPlan.seedDefaultsIfEmpty(false, role);
    const plans = await SubscriptionPlan.find({ subscriberRole: role }).sort({ displayOrder: 1, createdAt: 1 });
    res.json({ success: true, subscriberRole: role, plans });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// @desc    Create a new subscription plan
// @route   POST /api/admin/subscription-plans
router.post('/subscription-plans', protect, authorize('admin', 'subadmin'), checkPermission(['subscriptions', 'serviceSubscriptions']), async (req, res) => {
  try {
    const SubscriptionPlan = require('../models/SubscriptionPlan');
    const role = resolveAdminPlanRole(req);
    const {
      planId,
      name,
      badge,
      subtitle,
      description,
      regularMonthlyPrice = 0,
      price = 0,
      regularAnnualPrice = 0,
      annualPrice = 0,
      perVenueMonthlyPrice = 90,
      minVenues = 8,
      durationDays = 30,
      billingCycle = 'monthly',
      limits = {},
      features = [],
      isActive = true,
      isHighlighted = false,
      displayOrder = 0
    } = req.body;

    if (!name) {
      return res.status(400).json({ success: false, message: 'Plan name is required' });
    }

    const cleanPlanId = (planId || name).toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-').trim();

    const existing = await SubscriptionPlan.findOne({ planId: cleanPlanId, subscriberRole: role });
    if (existing) {
      return res.status(400).json({ success: false, message: `A plan with ID "${cleanPlanId}" already exists for ${role === 'vendor' ? 'Services' : 'Venues'}` });
    }

    const newPlan = await SubscriptionPlan.create({
      planId: cleanPlanId,
      subscriberRole: role,
      name,
      badge,
      subtitle,
      description,
      regularMonthlyPrice: Number(regularMonthlyPrice) || 0,
      price: Number(price) || 0,
      offerPrice: Number(price) || 0,
      regularAnnualPrice: Number(regularAnnualPrice) || 0,
      annualPrice: Number(annualPrice) || 0,
      annualOfferPrice: Number(annualPrice) || 0,
      perVenueMonthlyPrice: Number(perVenueMonthlyPrice) || 90,
      minVenues: Number(minVenues) || 8,
      durationDays: Number(durationDays) || 30,
      billingCycle,
      limits: {
        maxVenues: Number(limits.maxVenues) || 1,
        photosPerVenue: Number(limits.photosPerVenue) || 10,
        videosPerVenue: Number(limits.videosPerVenue) || 5,
        monthlyOnlineBookings: Number(limits.monthlyOnlineBookings) || 5,
        monthlyOfflineBookings: Number(limits.monthlyOfflineBookings) || 5,
        crm: limits.crm || 'Basic',
        dashboard: limits.dashboard || 'Basic',
        searchVisibility: limits.searchVisibility || 'Standard'
      },
      features: Array.isArray(features) ? features.filter(Boolean) : [],
      isActive: Boolean(isActive),
      isHighlighted: Boolean(isHighlighted),
      displayOrder: Number(displayOrder) || 0
    }, role);

    res.json({
      success: true,
      message: 'Subscription plan created successfully',
      plan: newPlan
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// @desc    Update a subscription plan (values, description, services, limits)
// @route   PUT /api/admin/subscription-plans/:id
router.put('/subscription-plans/:id', protect, authorize('admin', 'subadmin'), checkPermission(['subscriptions', 'serviceSubscriptions']), async (req, res) => {
  try {
    const SubscriptionPlan = require('../models/SubscriptionPlan');
    const role = (req.query?.role || req.body?.subscriberRole || req.body?.role) ? resolveAdminPlanRole(req) : null;
    const plan = await SubscriptionPlan.findById(req.params.id, role);
    if (!plan) {
      return res.status(404).json({ success: false, message: 'Subscription plan not found' });
    }

    const {
      name,
      badge,
      subtitle,
      description,
      regularMonthlyPrice,
      price,
      regularAnnualPrice,
      annualPrice,
      perVenueMonthlyPrice,
      minVenues,
      durationDays,
      billingCycle,
      limits,
      features,
      isActive,
      isHighlighted,
      displayOrder
    } = req.body;

    const updatedLimits = { ...(plan.limits || {}) };
    if (limits && typeof limits === 'object') {
      const numFields = ['maxVenues', 'photosPerVenue', 'videosPerVenue', 'mediaPhotosTotal', 'monthlyMediaVideos', 'monthlyMediaPhotos', 'monthlyOnlineBookings', 'monthlyOfflineBookings', 'monthlyPushNotifications', 'searchBoost'];
      numFields.forEach((f) => {
        if (limits[f] !== undefined) updatedLimits[f] = Number(limits[f]);
      });
      // Keep videosPerVenue and monthlyMediaVideos synchronized when only one is edited via Admin modal
      if (limits.videosPerVenue !== undefined && (limits.monthlyMediaVideos === undefined || Number(limits.monthlyMediaVideos) === Number(plan.limits?.monthlyMediaVideos))) {
        if (Number(limits.videosPerVenue) !== Number(plan.limits?.videosPerVenue)) {
          updatedLimits.monthlyMediaVideos = Number(limits.videosPerVenue);
        }
      } else if (limits.monthlyMediaVideos !== undefined && (limits.videosPerVenue === undefined || Number(limits.videosPerVenue) === Number(plan.limits?.videosPerVenue))) {
        if (Number(limits.monthlyMediaVideos) !== Number(plan.limits?.monthlyMediaVideos)) {
          updatedLimits.videosPerVenue = Number(limits.monthlyMediaVideos);
        }
      }
      const boolFields = ['allowNewListing', 'mediaIsMonthly', 'pushNotifications', 'allowEnquiries', 'allowCoupons', 'allowMultiStaff', 'allowRoleAccess', 'verifiedBadge', 'trustedBadge', 'socialMediaPromotion', 'profileAssistance', 'onboardingAssistance'];
      boolFields.forEach((f) => {
        if (limits[f] !== undefined) updatedLimits[f] = Boolean(limits[f]);
      });
      if (limits.monthlyPushNotifications !== undefined && limits.pushNotifications === undefined) {
        updatedLimits.pushNotifications = Number(limits.monthlyPushNotifications) > 0;
      }
      ['crm', 'dashboard', 'searchVisibility', 'promoTier', 'adsTier'].forEach((f) => {
        if (limits[f] !== undefined) updatedLimits[f] = limits[f];
      });
    }

    const updatePayload = {
      ...(name !== undefined && { name }),
      ...(badge !== undefined && { badge }),
      ...(subtitle !== undefined && { subtitle }),
      ...(description !== undefined && { description }),
      ...(regularMonthlyPrice !== undefined && { regularMonthlyPrice: Number(regularMonthlyPrice) || 0 }),
      ...(price !== undefined && { price: Number(price) || 0, offerPrice: Number(price) || 0 }),
      ...(regularAnnualPrice !== undefined && { regularAnnualPrice: Number(regularAnnualPrice) || 0 }),
      ...(annualPrice !== undefined && { annualPrice: Number(annualPrice) || 0, annualOfferPrice: Number(annualPrice) || 0 }),
      ...(perVenueMonthlyPrice !== undefined && { perVenueMonthlyPrice: Number(perVenueMonthlyPrice) || 90 }),
      ...(minVenues !== undefined && { minVenues: Number(minVenues) || 8 }),
      ...(durationDays !== undefined && { durationDays: Number(durationDays) || 30 }),
      ...(billingCycle !== undefined && { billingCycle }),
      limits: updatedLimits,
      ...(Array.isArray(features) && { features: features.filter(Boolean) }),
      ...(isActive !== undefined && { isActive: Boolean(isActive) }),
      ...(isHighlighted !== undefined && { isHighlighted: Boolean(isHighlighted) }),
      ...(displayOrder !== undefined && { displayOrder: Number(displayOrder) || 0 })
    };

    const updatedPlan = await SubscriptionPlan.findByIdAndUpdate(req.params.id, updatePayload, {}, plan.subscriberRole || role);
    if ((plan.subscriberRole || role) === 'vendor') {
      memoryCache.delByPrefix('services:');
      memoryCache.delByPrefix('public:vendor-services:');
    } else {
      memoryCache.delByPrefix('venues:');
    }

    res.json({
      success: true,
      message: `Plan "${updatedPlan?.name || plan.name}" updated successfully`,
      plan: updatedPlan || plan
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// @desc    Delete a subscription plan
// @route   DELETE /api/admin/subscription-plans/:id
router.delete('/subscription-plans/:id', protect, authorize('admin', 'subadmin'), checkPermission(['subscriptions', 'serviceSubscriptions']), async (req, res) => {
  try {
    const SubscriptionPlan = require('../models/SubscriptionPlan');
    const role = (req.query?.role || req.body?.subscriberRole) ? resolveAdminPlanRole(req) : null;
    const plan = await SubscriptionPlan.findById(req.params.id, role);
    if (!plan) {
      return res.status(404).json({ success: false, message: 'Plan not found' });
    }

    if (plan.planId === 'starter' || plan.planId === 'free') {
      return res.status(400).json({ success: false, message: 'Cannot delete default Free plan' });
    }

    await SubscriptionPlan.findByIdAndDelete(plan._id, plan.subscriberRole || role);
    res.json({ success: true, message: `Plan "${plan.name}" deleted successfully` });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// @desc    Reset all subscription plans to default from Plans.docx configuration (scoped by role)
// @route   POST /api/admin/subscription-plans/reset-defaults
router.post('/subscription-plans/reset-defaults', protect, authorize('admin', 'subadmin'), checkPermission(['subscriptions', 'serviceSubscriptions']), async (req, res) => {
  try {
    const SubscriptionPlan = require('../models/SubscriptionPlan');
    const role = resolveAdminPlanRole(req);
    await SubscriptionPlan.seedDefaultsIfEmpty(true, role);
    if (role === 'vendor') {
      memoryCache.delByPrefix('services:');
      memoryCache.delByPrefix('public:vendor-services:');
    } else {
      memoryCache.delByPrefix('venues:');
    }
    const plans = await SubscriptionPlan.find({ subscriberRole: role }).sort({ displayOrder: 1 });
    res.json({
      success: true,
      subscriberRole: role,
      message: `All ${role === 'vendor' ? 'Service' : 'Venue'} subscription plans have been reset to defaults`,
      plans
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// ==================== MEDIA POSTS MODERATION (ADMIN) ====================
// @desc    Get all venue media posts for moderation
// @route   GET /api/admin/media-posts
router.get('/media-posts', protect, authorize('admin', 'subadmin'), checkPermission('mediaPosts'), async (req, res) => {
  try {
    const MediaPost = require('../models/MediaPost');
    const Venue = require('../models/Venue');
    const { mediaType, search, venueId, venueType, state, city, startDate, endDate, sortBy = 'newest', page = 1, limit = 24 } = req.query;
    const filter = {};

    if (mediaType && mediaType !== 'all') filter.mediaType = mediaType;
    if (venueId && venueId !== 'all') filter.venue = venueId;

    // Filter by Venue Type / State / City via Venue collection
    const venueAttrConds = [];
    if (venueType && venueType !== 'all') {
      const vtCond = await buildVenueTypeFilterCondition(venueType);
      if (vtCond) venueAttrConds.push(vtCond);
    }
    if (state && state !== 'all') {
      venueAttrConds.push({ 'location.state': { $regex: String(state).trim(), $options: 'i' } });
    }
    if (city && city !== 'all') {
      venueAttrConds.push({ 'location.city': { $regex: String(city).trim(), $options: 'i' } });
    }
    if (venueAttrConds.length > 0) {
      const matchedByAttr = await Venue.find(
        venueAttrConds.length === 1 ? venueAttrConds[0] : { $and: venueAttrConds }
      ).select('_id');
      const attrIds = matchedByAttr.map((v) => v._id);
      if (venueId && venueId !== 'all') {
        const hasMatch = attrIds.some((id) => String(id) === String(venueId));
        if (!hasMatch) filter.venue = null;
      } else {
        filter.venue = { $in: attrIds };
      }
    }

    if (startDate || endDate) {
      filter.createdAt = {};
      if (startDate) {
        filter.createdAt.$gte = startOfDayIST(startDate);
      }
      if (endDate) {
        filter.createdAt.$lte = endOfDayIST(endDate);
      }
    }

    if (search && search.trim()) {
      const q = search.trim();
      const matchingVenues = await Venue.find({ businessName: { $regex: q, $options: 'i' } }).select('_id');
      const vIds = matchingVenues.map(v => v._id);
      filter.$or = [
        { title: { $regex: q, $options: 'i' } },
        { caption: { $regex: q, $options: 'i' } },
        { locationTag: { $regex: q, $options: 'i' } },
        { venue: { $in: vIds } }
      ];
    }

    let sortObj = { createdAt: -1 };
    if (sortBy === 'views') sortObj = { viewsCount: -1 };
    if (sortBy === 'likes') sortObj = { likesCount: -1 };

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const [posts, total, aggregateStats, allVenues] = await Promise.all([
      MediaPost.find(filter)
        .populate('venue', 'businessName sku venueType location images')
        .populate('owner', 'name email phone')
        .sort(sortObj)
        .skip(skip)
        .limit(parseInt(limit)),
      MediaPost.countDocuments(filter),
      MediaPost.aggregate([
        {
          $group: {
            _id: null,
            totalLikes: { $sum: '$likesCount' },
            totalViews: { $sum: '$viewsCount' },
            totalComments: { $sum: '$commentsCount' }
          }
        }
      ]),
      Venue.find().select('_id businessName venueType location.state location.city').sort('businessName').limit(200)
    ]);

    const stats = {
      totalPosts: total,
      totalLikes: aggregateStats[0]?.totalLikes || 0,
      totalViews: aggregateStats[0]?.totalViews || 0,
      totalComments: aggregateStats[0]?.totalComments || 0
    };

    res.json({
      success: true,
      posts,
      total,
      stats,
      venues: allVenues,
      page: parseInt(page),
      pages: Math.ceil(total / parseInt(limit))
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// @desc    Delete/Moderate a media post
// @route   DELETE /api/admin/media-posts/:id
router.delete('/media-posts/:id', protect, authorize('admin', 'subadmin'), checkPermission('mediaPosts'), async (req, res) => {
  try {
    const MediaPost = require('../models/MediaPost');
    const MediaEngagement = require('../models/MediaEngagement');
    const post = await MediaPost.findById(req.params.id);
    if (!post) {
      return res.status(404).json({ success: false, message: 'Post not found' });
    }

    await Promise.all([
      MediaPost.findByIdAndDelete(post._id),
      MediaEngagement.deleteMany({ post: post._id })
    ]);

    res.json({
      success: true,
      message: 'Post and associated engagements deleted successfully'
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// ==================== ADMIN VENUE REVIEWS MODERATION ====================
router.get('/venue-reviews', protect, authorize('admin', 'subadmin'), checkPermission('reviews'), async (req, res) => {
  try {
    const VenueReview = require('../models/VenueReview');
    const reviews = await VenueReview.find()
      .populate('venue', 'businessName sku location.city location.state')
      .populate('user', 'name email phone')
      .sort('-createdAt')
      .limit(500);
    res.json({ success: true, count: reviews.length, reviews });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.put('/venue-reviews/:id/status', protect, authorize('admin', 'subadmin'), checkPermission('reviews'), async (req, res) => {
  try {
    const VenueReview = require('../models/VenueReview');
    const Venue = require('../models/Venue');
    const { status } = req.body;
    if (!['approved', 'pending', 'rejected'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid review status' });
    }
    const rev = await VenueReview.findByIdAndUpdate(req.params.id, { status }, { new: true });
    if (!rev) return res.status(404).json({ success: false, message: 'Review not found' });

    const approved = await VenueReview.find({ venue: rev.venue, status: 'approved' }).select('rating');
    const reviewCount = approved.length;
    const avg = reviewCount > 0 ? Math.round((approved.reduce((s, r) => s + r.rating, 0) / reviewCount) * 10) / 10 : 0;
    await Venue.findByIdAndUpdate(rev.venue, { rating: avg, reviewCount });
    res.json({ success: true, review: rev });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.delete('/venue-reviews/:id', protect, authorize('admin', 'subadmin'), checkPermission('reviews'), async (req, res) => {
  try {
    const VenueReview = require('../models/VenueReview');
    const Venue = require('../models/Venue');
    const rev = await VenueReview.findById(req.params.id);
    if (!rev) return res.status(404).json({ success: false, message: 'Review not found' });
    const venueId = rev.venue;
    await rev.deleteOne();
    const approved = await VenueReview.find({ venue: venueId, status: 'approved' }).select('rating');
    const reviewCount = approved.length;
    const avg = reviewCount > 0 ? Math.round((approved.reduce((s, r) => s + r.rating, 0) / reviewCount) * 10) / 10 : 0;
    await Venue.findByIdAndUpdate(venueId, { rating: avg, reviewCount });
    res.json({ success: true, message: 'Venue review deleted' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;

