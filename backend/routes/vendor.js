const express = require('express');
const router = express.Router();
const {
  protect,
  authorize,
  checkVendorPermission,
  resolveVendorScope
} = require('../middleware/auth');
const VendorProfile = require('../models/VendorProfile');
const VendorService = require('../models/VendorService');
const User = require('../models/User');
const { upload } = require('../middleware/upload');
const { uploadToStorage } = require('../config/storage');
const { logAudit, logStatusChange, extractClientIp } = require('../utils/auditLogger');
const memoryCache = require('../utils/cache');
const { sendWithdrawalStatusEmail } = require('../utils/emailService');
const {
  getEffectiveEntitySubscription,
  hasAnyPaidSubscription,
  getIstMonthBounds
} = require('../controllers/subscriptionController');

const invalidateServiceCache = () => {
  memoryCache.del('services:categories');
  memoryCache.delByPrefix('public:vendor-services:');
};

router.use(protect, authorize('vendor'));

// ── VENDOR STAFF MANAGEMENT (Primary Vendor only, before resolveVendorScope) ──
const ensurePrimaryVendor = (req, res, next) => {
  if (req.isVendorStaff || req.user.role !== 'vendor') {
    return res.status(403).json({
      success: false,
      message: 'Only the primary Vendor can manage staff accounts and access rights'
    });
  }
  return next();
};

const VENDOR_STAFF_ALLOWED_KEYS = [
  'dashboard', 'services', 'addService', 'mediaProfile', 'subscription',
  'bookings', 'offlineBookings', 'customers', 'notifications',
  'enquiries', 'payments', 'quotations', 'coupons', 'profile'
];

const pickVendorStaffPermissions = (raw = {}) => {
  const clean = {};
  VENDOR_STAFF_ALLOWED_KEYS.forEach((k) => {
    clean[k] = Boolean(raw?.[k]);
  });
  return clean;
};

const sanitizeVendorStaffProfile = (raw = {}, existing = {}) => {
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

router.get('/staff', ensurePrimaryVendor, async (req, res) => {
  try {
    const staff = await User.find({
      role: 'vendor_staff',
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

router.post('/staff', ensurePrimaryVendor, async (req, res) => {
  try {
    const paidUnlock = await hasAnyPaidSubscription(req.user._id, 'vendor');
    if (!paidUnlock) {
      return res.status(403).json({
        success: false,
        requiresUpgrade: true,
        limitReached: true,
        currentPlan: 'free',
        message: 'Multi Staff & Role-Based Access are unlocked on Paid Plans (Monthly ₹499 onwards). Please upgrade any service plan first.'
      });
    }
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

    const userId = await generateUserId('vendor_staff');
    const mergedProfile = sanitizeVendorStaffProfile({
      ...staffProfile,
      contactNumber: staffProfile?.contactNumber || cleanPhone
    });
    const staffUser = await User.create({
      userId,
      name: String(name).trim(),
      email: normalizedEmail,
      phone: cleanPhone,
      password,
      role: 'vendor_staff',
      staffOwner: req.user._id,
      staffDesignation: String(staffDesignation || '').trim(),
      staffProfile: mergedProfile,
      profilePicture: mergedProfile.photoUrl || undefined,
      address: mergedProfile.address || undefined,
      permissions: pickVendorStaffPermissions(permissions),
      isActive: true
    });

    const staffData = staffUser.toObject();
    delete staffData.password;
    res.status(201).json({ success: true, data: staffData, message: 'Staff member created successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.put('/staff/:id', ensurePrimaryVendor, async (req, res) => {
  try {
    const staffUser = await User.findOne({
      _id: req.params.id,
      role: 'vendor_staff',
      staffOwner: req.user._id,
      isDeleted: { $ne: true }
    }).select('+password');

    if (!staffUser) return res.status(404).json({ success: false, message: 'Staff member not found' });

    const { name, email, phone, password, staffDesignation, permissions, staffProfile } = req.body;
    if (email && email.toLowerCase().trim() !== staffUser.email) {
      const dup = await User.findOne({ email: email.toLowerCase().trim(), _id: { $ne: staffUser._id }, isDeleted: { $ne: true } });
      if (dup) return res.status(400).json({ success: false, message: 'Email already in use' });
      staffUser.email = email.toLowerCase().trim();
    }
    if (phone && phone.trim() !== staffUser.phone) {
      const dupPhone = await User.findOne({ phone: phone.trim(), _id: { $ne: staffUser._id }, isDeleted: { $ne: true } });
      if (dupPhone) return res.status(400).json({ success: false, message: 'Phone already in use' });
      staffUser.phone = phone.trim();
    }
    if (name !== undefined) staffUser.name = String(name).trim();
    if (staffDesignation !== undefined) staffUser.staffDesignation = String(staffDesignation).trim();
    if (permissions !== undefined) staffUser.permissions = pickVendorStaffPermissions(permissions);
    if (staffProfile !== undefined) {
      const existingProfile = typeof staffUser.staffProfile?.toObject === 'function'
        ? staffUser.staffProfile.toObject()
        : (staffUser.staffProfile || {});
      staffUser.staffProfile = sanitizeVendorStaffProfile(staffProfile, existingProfile);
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

router.patch('/staff/:id/toggle-status', ensurePrimaryVendor, async (req, res) => {
  try {
    const staffUser = await User.findOne({
      _id: req.params.id,
      role: 'vendor_staff',
      staffOwner: req.user._id,
      isDeleted: { $ne: true }
    });
    if (!staffUser) return res.status(404).json({ success: false, message: 'Staff member not found' });
    staffUser.isActive = !staffUser.isActive;
    await staffUser.save();
    const out = staffUser.toObject();
    delete out.password;
    res.json({ success: true, data: out, message: `Staff member ${staffUser.isActive ? 'activated' : 'deactivated'} successfully` });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.delete('/staff/:id', ensurePrimaryVendor, async (req, res) => {
  try {
    const deleted = await User.findOneAndDelete({
      _id: req.params.id,
      role: 'vendor_staff',
      staffOwner: req.user._id
    });
    if (!deleted) return res.status(404).json({ success: false, message: 'Staff member not found' });
    res.json({ success: true, message: 'Staff member deleted permanently' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// All subsequent routes support vendor_staff via resolveVendorScope + module permissions
router.use(resolveVendorScope);

// ── Dashboard Stats ───────────────────────────────────────────────────────────
router.get('/stats', checkVendorPermission('dashboard'), async (req, res) => {
  try {
    const ServiceBooking = require('../models/ServiceBooking');
    const [total, approved, pending, draft, allBookings] = await Promise.all([
      VendorService.countDocuments({ vendor: req.user.id }),
      VendorService.countDocuments({ vendor: req.user.id, status: 'approved' }),
      VendorService.countDocuments({ vendor: req.user.id, status: 'pending' }),
      VendorService.countDocuments({ vendor: req.user.id, status: 'draft' }),
      ServiceBooking.find({ vendor: req.user.id })
        .populate('service', 'title category')
        .populate('customer', 'name email phone city')
        .select('service customer customerDetails status paymentStatus pricing amount eventDate createdAt')
        .lean()
    ]);

    const serviceBookingStats = {
      total: allBookings.length,
      enquiry: allBookings.filter(b => b.status === 'enquiry').length,
      pending: allBookings.filter(b => b.status === 'pending').length,
      confirmed: allBookings.filter(b => b.status === 'confirmed').length,
      completed: allBookings.filter(b => b.status === 'completed').length,
      cancelled: allBookings.filter(b => b.status === 'cancelled').length,
      totalRevenue: Math.round(allBookings
        .filter(b => b.paymentStatus === 'paid' || ['confirmed', 'completed'].includes(b.status))
        .reduce((sum, b) => sum + Number(b.pricing?.total || b.amount || 0), 0))
    };

    const customerCounts = new Map();
    allBookings.forEach((b) => {
      const email = String(b.customer?.email || b.customerDetails?.email || '').trim().toLowerCase();
      const phone = String(b.customer?.phone || b.customerDetails?.phone || '').trim();
      const key = phone || email || (b.customer?._id ? String(b.customer._id) : String(b._id));
      customerCounts.set(key, (customerCounts.get(key) || 0) + 1);
    });
    const totalCustomers = customerCounts.size;
    let repeatCustomers = 0;
    customerCounts.forEach((c) => { if (c > 1) repeatCustomers += 1; });

    // Last 6 months trend
    const now = new Date();
    const monthBuckets = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      monthBuckets.push({
        key,
        label: d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }),
        bookings: 0,
        revenue: 0
      });
    }
    const bucketMap = new Map(monthBuckets.map(m => [m.key, m]));
    const serviceRank = {};
    allBookings.forEach((b) => {
      const dt = new Date(b.createdAt || b.eventDate);
      const bucket = !Number.isNaN(dt.getTime()) ? bucketMap.get(`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`) : null;
      const amt = Number(b.pricing?.total || b.amount || 0);
      if (bucket) {
        bucket.bookings += 1;
        if (b.paymentStatus === 'paid' || ['confirmed', 'completed'].includes(b.status)) bucket.revenue += amt;
      }
      if (b.service) {
        const sid = String(b.service._id);
        if (!serviceRank[sid]) serviceRank[sid] = { name: b.service.title || 'Service', bookings: 0, revenue: 0 };
        serviceRank[sid].bookings += 1;
        if (b.paymentStatus === 'paid' || ['confirmed', 'completed'].includes(b.status)) serviceRank[sid].revenue += amt;
      }
    });

    res.json({
      success: true,
      stats: {
        total,
        approved,
        pending,
        draft,
        serviceBookingStats,
        totalCustomers,
        repeatCustomers,
        newCustomers: Math.max(0, totalCustomers - repeatCustomers),
        crmCharts: {
          monthlyTrend: monthBuckets.map(m => ({ ...m, revenue: Math.round(m.revenue) })),
          topServices: Object.values(serviceRank).sort((a, b) => b.revenue - a.revenue || b.bookings - a.bookings).slice(0, 5)
        }
      }
    });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// ── Vendor Customers (Unique + Repeat) ────────────────────────────────────────
router.get('/customers', checkVendorPermission('customers'), async (req, res) => {
  try {
    const ServiceBooking = require('../models/ServiceBooking');
    const { filter = 'all', search = '', startDate, endDate } = req.query;
    const query = { vendor: req.user.id };
    if (startDate || endDate) {
      query.createdAt = {};
      if (startDate) query.createdAt.$gte = new Date(startDate);
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        query.createdAt.$lte = end;
      }
    }

    const bookings = await ServiceBooking.find(query)
      .populate('customer', 'name email phone city state')
      .populate('service', 'title category')
      .sort('-createdAt')
      .lean();

    const customerMap = {};
    bookings.forEach((b) => {
      const email = String(b.customer?.email || b.customerDetails?.email || '').trim().toLowerCase();
      const phone = String(b.customer?.phone || b.customerDetails?.phone || '').trim();
      const name = b.customer?.name || b.customerDetails?.name || 'Customer';
      const key = phone || email || (b.customer?._id ? String(b.customer._id) : String(b._id));

      if (!customerMap[key]) {
        const digits = phone.replace(/\D/g, '');
        customerMap[key] = {
          customerId: digits ? `CUST-${digits.slice(-6)}` : `CUST-${key.slice(-6).toUpperCase()}`,
          name,
          phone: phone || 'N/A',
          email: email || 'N/A',
          city: b.customer?.city || b.eventDetails?.city || 'N/A',
          totalBookings: 0,
          totalSpent: 0,
          services: new Set(),
          lastBookingDate: b.createdAt
        };
      }

      const rec = customerMap[key];
      rec.totalBookings += 1;
      rec.totalSpent += Number(b.pricing?.total || b.amount || 0);
      if (b.service?.title) rec.services.add(b.service.title);
      if (new Date(b.createdAt) > new Date(rec.lastBookingDate)) rec.lastBookingDate = b.createdAt;
    });

    let customers = Object.values(customerMap).map(c => ({
      ...c,
      services: Array.from(c.services)
    }));
    const totalCustomers = customers.length;
    const repeatCustomers = customers.filter(c => c.totalBookings > 1).length;

    if (filter === 'repeat') {
      customers = customers.filter(c => c.totalBookings > 1);
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      customers = customers.filter(c =>
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.customerId.toLowerCase().includes(q)
      );
    }
    customers.sort((a, b) => new Date(b.lastBookingDate) - new Date(a.lastBookingDate));

    res.json({
      success: true,
      customers,
      stats: { totalCustomers, repeatCustomers }
    });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// ── Profile ──────────────────────────────────────────────────────────────────

router.get('/profile', checkVendorPermission('profile'), async (req, res) => {
  try {
    let profile = await VendorProfile.findOne({ user: req.user.id });
    if (!profile) profile = await VendorProfile.create({ user: req.user.id });
    
    const user = await User.findById(req.user.id).select('name email phone gstNumber companyName panNumber address city state pincode profilePicture');
    
    // Sync GST details from User to profile if present
    if (user?.gstNumber && !profile.businessInfo?.gstNumber) {
      if (!profile.businessInfo) profile.businessInfo = {};
      profile.businessInfo.gstNumber = user.gstNumber;
      profile.businessInfo.hasGST = true;
      if (user.companyName && !profile.businessInfo.companyName) profile.businessInfo.companyName = user.companyName;
      if (user.panNumber && !profile.businessInfo.panNumber) profile.businessInfo.panNumber = user.panNumber;
      await profile.save();
    }

    res.json({ success: true, profile, user });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

router.put('/profile', checkVendorPermission('profile'), async (req, res) => {
  try {
    const allowed = ['basicInfo','businessInfo','address','online','pricing','portfolio',
                     'businessDocs','ownerDocs','bankDetails','availability','publicHoliday',
                     'bookingPolicy','termsAccepted','onboardingStep'];
    const update = {};
    allowed.forEach(k => { if (req.body[k] !== undefined) update[k] = req.body[k]; });
    
    const profile = await VendorProfile.findOneAndUpdate(
      { user: req.user.id }, { $set: update },
      { new: true, upsert: true, runValidators: false }
    );

    // Sync to User model
    const userUpdate = {};
    if (req.body.basicInfo?.fullName) userUpdate.name = req.body.basicInfo.fullName.trim();
    if (req.body.businessInfo?.gstNumber !== undefined) {
      userUpdate.gstNumber = (req.body.businessInfo.gstNumber || '').trim().toUpperCase();
    }
    if (req.body.businessInfo?.companyName !== undefined) {
      userUpdate.companyName = (req.body.businessInfo.companyName || '').trim();
    }
    if (req.body.businessInfo?.panNumber !== undefined) {
      userUpdate.panNumber = (req.body.businessInfo.panNumber || '').trim().toUpperCase();
    }
    if (req.body.address?.city) userUpdate.city = req.body.address.city;
    if (req.body.address?.state) userUpdate.state = req.body.address.state;
    if (req.body.address?.pincode) userUpdate.pincode = req.body.address.pincode;
    
    if (Object.keys(userUpdate).length > 0) {
      await User.findByIdAndUpdate(req.user.id, userUpdate);
    }

    const updatedUser = await User.findById(req.user.id).select('name email phone gstNumber companyName panNumber address city state pincode profilePicture');

    res.json({ success: true, profile, user: updatedUser });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

router.post('/profile/submit', checkVendorPermission('profile'), async (req, res) => {
  try {
    const profile = await VendorProfile.findOneAndUpdate(
      { user: req.user.id },
      { status: 'pending', submittedAt: new Date(), onboardingStep: 9 },
      { new: true }
    );
    res.json({ success: true, profile, message: 'Submitted for review!' });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// ── File Upload ───────────────────────────────────────────────────────────────

router.post('/upload', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ success: false, message: 'No file' });
    const result = await uploadToStorage(req.file.buffer, req.body.folder || 'vendors', {
      contentType: req.file.mimetype,
      originalName: req.file.originalname
    });
    res.json({
      success: true,
      url: result.secure_url,
      publicId: result.public_id,
      storage: result.storage || 's3'
    });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// ── Services ──────────────────────────────────────────────────────────────────

// GET all my services
router.get('/services', checkVendorPermission('services'), async (req, res) => {
  try {
    const services = await VendorService.find({ vendor: req.user.id }).sort('-createdAt');
    res.json({ success: true, services });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// GET single service
router.get('/services/:id', checkVendorPermission('services'), async (req, res) => {
  try {
    const service = await VendorService.findOne({ _id: req.params.id, vendor: req.user.id });
    if (!service) return res.status(404).json({ success: false, message: 'Not found' });
    res.json({ success: true, service });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// POST create service
router.post('/services', checkVendorPermission('addService'), async (req, res) => {
  try {
    const existingServiceCount = await VendorService.countDocuments({ vendor: req.user.id });
    if (existingServiceCount >= 1) {
      const paidUnlock = await hasAnyPaidSubscription(req.user.id, 'vendor');
      if (!paidUnlock) {
        return res.status(403).json({
          success: false,
          limitReached: true,
          requiresUpgrade: true,
          currentPlan: 'free',
          message: 'Free Plan includes 1 Service listing. Please subscribe to a Paid Plan (starting at ₹499/mo) on any service to unlock new service listings.'
        });
      }
    }
    const subInfo = await getEffectiveEntitySubscription({ userId: req.user.id, role: 'vendor' });
    const maxPhotos = subInfo.details?.limits?.photosPerVenue ?? 3;
    if (Array.isArray(req.body.images) && req.body.images.length > maxPhotos) {
      return res.status(403).json({
        success: false,
        limitReached: true,
        requiresUpgrade: maxPhotos < 20,
        maxPhotos,
        message: `Your ${subInfo.details?.name || 'Free Plan'} allows up to ${maxPhotos} profile photos per service. Please upgrade or reduce photos to continue.`
      });
    }
    const service = await VendorService.create({ ...req.body, vendor: req.user.id, status: 'draft' });
    invalidateServiceCache();
    res.status(201).json({ success: true, service });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// PUT update service
router.put('/services/:id', checkVendorPermission('services'), async (req, res) => {
  try {
    if (Array.isArray(req.body.images)) {
      const subInfo = await getEffectiveEntitySubscription({
        userId: req.user.id,
        role: 'vendor',
        serviceId: req.params.id
      });
      const maxPhotos = subInfo.details?.limits?.photosPerVenue ?? 3;
      if (req.body.images.length > maxPhotos) {
        return res.status(403).json({
          success: false,
          limitReached: true,
          requiresUpgrade: maxPhotos < 20,
          maxPhotos,
          message: `Your ${subInfo.details?.name || 'Free Plan'} allows maximum ${maxPhotos} profile photos for this service. Upgrade your plan to upload more photos.`
        });
      }
    }
    const service = await VendorService.findOneAndUpdate(
      { _id: req.params.id, vendor: req.user.id },
      { $set: req.body },
      { new: true, runValidators: false }
    );
    if (!service) return res.status(404).json({ success: false, message: 'Not found' });
    invalidateServiceCache();
    res.json({ success: true, service });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// DELETE service
router.delete('/services/:id', checkVendorPermission('services'), async (req, res) => {
  try {
    await VendorService.findOneAndDelete({ _id: req.params.id, vendor: req.user.id });
    invalidateServiceCache();
    res.json({ success: true, message: 'Deleted' });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// POST submit service for review
router.post('/services/:id/submit', checkVendorPermission('services'), async (req, res) => {
  try {
    const service = await VendorService.findOneAndUpdate(
      { _id: req.params.id, vendor: req.user.id },
      { status: 'pending' },
      { new: true }
    );
    if (!service) return res.status(404).json({ success: false, message: 'Not found' });
    invalidateServiceCache();
    res.json({ success: true, service, message: 'Submitted for review!' });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// PUT resubmit rejected service
router.put('/services/:id/resubmit', checkVendorPermission('services'), async (req, res) => {
  const clientIp = extractClientIp(req);
  try {
    const service = await VendorService.findOne({ _id: req.params.id, vendor: req.user.id });
    if (!service) return res.status(404).json({ success: false, message: 'Not found' });
    if (service.status !== 'rejected') return res.status(400).json({ success: false, message: 'Only rejected services can be resubmitted' });
    
    const previousState = { status: service.status };
    service.status = 'resubmitted';
    service.resubmittedAt = new Date();

    if (!service.statusHistory) service.statusHistory = [];
    service.statusHistory.push({
      action: 'SERVICE_RESUBMITTED_BY_VENDOR',
      status: 'resubmitted',
      isActive: service.isActive,
      reason: 'Re-submitted for review by vendor',
      changedBy: {
        userId: req.user._id,
        name: req.user.name,
        email: req.user.email,
        role: req.user.role
      },
      ipAddress: clientIp,
      timestamp: new Date()
    });

    await service.save();
    invalidateServiceCache();

    logStatusChange(req, {
      category: 'VENDOR',
      action: 'SERVICE_RESUBMITTED_BY_VENDOR',
      status: 'SUCCESS',
      targetType: 'VendorService',
      targetId: service._id,
      targetName: service.title,
      previousState,
      newState: { status: 'resubmitted' },
      reason: 'Re-submitted for review by vendor'
    });

    res.json({ success: true, service, message: 'Service resubmitted for review!' });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// PUT toggle service active/inactive
router.put('/services/:id/toggle-active', checkVendorPermission('services'), async (req, res) => {
  const clientIp = extractClientIp(req);
  try {
    const service = await VendorService.findOne({ _id: req.params.id, vendor: req.user.id });
    if (!service) return res.status(404).json({ success: false, message: 'Not found' });
    
    const previousState = { isActive: service.isActive };
    service.isActive = !service.isActive;

    if (!service.statusHistory) service.statusHistory = [];
    service.statusHistory.push({
      action: service.isActive ? 'SERVICE_ACTIVATED_BY_VENDOR' : 'SERVICE_DEACTIVATED_BY_VENDOR',
      status: service.status,
      isActive: service.isActive,
      reason: `Vendor toggled service ${service.isActive ? 'active' : 'inactive'}`,
      changedBy: {
        userId: req.user._id,
        name: req.user.name,
        email: req.user.email,
        role: req.user.role
      },
      ipAddress: clientIp,
      timestamp: new Date()
    });

    await service.save();
    invalidateServiceCache();

    logStatusChange(req, {
      category: 'VENDOR',
      action: service.isActive ? 'SERVICE_ACTIVATED_BY_VENDOR' : 'SERVICE_DEACTIVATED_BY_VENDOR',
      status: 'SUCCESS',
      targetType: 'VendorService',
      targetId: service._id,
      targetName: service.title,
      previousState,
      newState: { isActive: service.isActive },
      reason: `Vendor toggled service ${service.isActive ? 'active' : 'inactive'}`
    });

    res.json({ success: true, service, message: `Service ${service.isActive ? 'activated' : 'deactivated'}` });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// PUT block/unblock dates for a service
router.put('/services/:id/blocked-dates', checkVendorPermission('services'), async (req, res) => {
  try {
    const { blockedDates } = req.body;
    const service = await VendorService.findOneAndUpdate(
      { _id: req.params.id, vendor: req.user.id },
      { $set: { blockedDates } },
      { new: true }
    );
    if (!service) return res.status(404).json({ success: false, message: 'Not found' });
    invalidateServiceCache();
    res.json({ success: true, service, message: 'Blocked dates updated' });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// GET vendor's service bookings
router.get('/service-bookings', checkVendorPermission('bookings'), async (req, res) => {
  try {
    const ServiceBooking = require('../models/ServiceBooking');
    const { status, startDate, endDate } = req.query;
    const query = {
      vendor: req.user.id,
      status: status && status !== 'all' ? status : { $ne: 'enquiry' }
    };
    if (startDate || endDate) {
      query.createdAt = {};
      if (startDate) query.createdAt.$gte = new Date(startDate);
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        query.createdAt.$lte = end;
      }
    }
    const bookings = await ServiceBooking.find(query)
      .populate('service', 'title category')
      .sort('-createdAt');

    const [enquiryCount, pendingCount, confirmedCount, completedCount, cancelledCount] = await Promise.all([
      ServiceBooking.countDocuments({ vendor: req.user.id, status: 'enquiry' }),
      ServiceBooking.countDocuments({ vendor: req.user.id, status: 'pending' }),
      ServiceBooking.countDocuments({ vendor: req.user.id, status: 'confirmed' }),
      ServiceBooking.countDocuments({ vendor: req.user.id, status: 'completed' }),
      ServiceBooking.countDocuments({ vendor: req.user.id, status: 'cancelled' }),
    ]);

    const stats = {
      total:     enquiryCount + pendingCount + confirmedCount + completedCount + cancelledCount,
      enquiry:   enquiryCount,
      pending:   pendingCount,
      confirmed: confirmedCount,
      completed: completedCount,
      cancelled: cancelledCount,
    };
    res.json({ success: true, bookings, stats });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// GET vendor's payment summary for service bookings
router.get('/payments', checkVendorPermission('payments'), async (req, res) => {
  try {
    const ServiceBooking = require('../models/ServiceBooking');
    const { status, startDate, endDate, page = 1, limit = 20 } = req.query;
    const filter = {
      vendor: req.user.id
    };
    if (status === 'cancelled') {
      filter.status = 'cancelled';
    } else if (status && status !== 'all') {
      filter.paymentStatus = status;
    }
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
      ServiceBooking.find(filter)
        .populate('service', 'title category')
        .sort('-createdAt')
        .skip(skip)
        .limit(parseInt(limit)),
      ServiceBooking.countDocuments(filter)
    ]);

    const allBookings = await ServiceBooking.find({ vendor: req.user.id }).select('status paymentStatus pricing amount refundDetails');
    const paidList = allBookings.filter(b => b.paymentStatus === 'paid');
    const pendingList = allBookings.filter(b => b.paymentStatus === 'pending');
    const failedList = allBookings.filter(b => b.paymentStatus === 'failed');
    const refundedList = allBookings.filter(b => b.paymentStatus === 'refunded');
    const cancelledList = allBookings.filter(b => b.status === 'cancelled');
    const otherList = allBookings.filter(b => !['paid', 'pending', 'failed', 'refunded'].includes(b.paymentStatus));
    const stats = {
      total: allBookings.length,
      totalRevenue: paidList.reduce((s, b) => s + (b.pricing?.total || b.amount || 0), 0),
      totalRefunded: refundedList.reduce((s, b) => s + (b.refundDetails?.refundAmount || b.pricing?.total || b.amount || 0), 0),
      paid: paidList.length,
      pending: pendingList.length,
      failed: failedList.length,
      refunded: refundedList.length,
      other: otherList.length,
      cancelled: cancelledList.length,
    };

    res.json({ success: true, bookings, total, totalPages: Math.ceil(total / parseInt(limit)), stats });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// ─── Vendor: Wallet Summary & Withdrawal Requests ────────────────────────────
async function computeVendorWallet(vendorId) {
  const ServiceBooking = require('../models/ServiceBooking');
  const WithdrawalRequest = require('../models/WithdrawalRequest');
  const PlatformSettings = require('../models/PlatformSettings');

  const [paidBookings, withdrawals, profile, serviceWithBank, vendorUser, platformSettings] = await Promise.all([
    ServiceBooking.find({
      vendor: vendorId,
      paymentStatus: 'paid',
      status: { $in: ['pending', 'confirmed', 'completed'] }
    })
      .select('bookingNumber status pricing amount serviceSnapshot walletStatus createdAt eventDate settlementStatus')
      .lean(),
    WithdrawalRequest.find({ user: vendorId, role: 'vendor' })
      .sort({ createdAt: -1 })
      .lean(),
    VendorProfile.findOne({ user: vendorId }).select('bankDetails').lean(),
    VendorService.findOne({
      vendor: vendorId,
      $or: [
        { 'bankDetails.accountNumber': { $exists: true, $ne: '' } },
        { 'bankDetails.upiId': { $exists: true, $ne: '' } }
      ]
    }).select('bankDetails').lean(),
    User.findById(vendorId).select('name email phone').lean(),
    PlatformSettings.getSettings()
  ]);

  let pendingBalance = 0;
  let completedBalance = 0;
  let pendingCount = 0;
  let completedCount = 0;
  let totalPlatformFeeDeducted = 0;
  let totalVendorFeeDeducted = 0;

  for (const b of paidBookings) {
    const total = Number(b.pricing?.total ?? b.amount ?? 0);
    const fee = Number(b.pricing?.platformFee ?? 0);
    const feeGst = Number(b.pricing?.platformFeeGST ?? 0);
    const vendorFee = Number(b.pricing?.vendorPlatformFee ?? 0);
    const vendorFeeGst = Number(b.pricing?.vendorPlatformFeeGST ?? 0);
    const netEarning = Math.max(total - fee - feeGst - vendorFee - vendorFeeGst, 0);
    totalPlatformFeeDeducted += (fee + feeGst);
    totalVendorFeeDeducted += (vendorFee + vendorFeeGst);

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

  const profileBank = profile?.bankDetails;
  const serviceBank = serviceWithBank?.bankDetails;
  const primaryBank = (profileBank?.accountNumber || profileBank?.upiId)
    ? profileBank
    : ((serviceBank?.accountNumber || serviceBank?.upiId) ? serviceBank : null);

  return {
    wallet: {
      pendingBalance,
      completedBalance,
      withdrawableBalance,
      reservedAmount,
      totalWithdrawn,
      totalPlatformFeeDeducted: Math.round(totalPlatformFeeDeducted),
      totalVendorFeeDeducted: Math.round(totalVendorFeeDeducted),
      pendingCount,
      completedCount
    },
    serviceVendorCostSlabs: (platformSettings?.serviceVendorCostSlabsEnabled !== false)
      ? (platformSettings?.serviceVendorCostSlabs || []).filter((s) => s && s.isActive !== false)
      : [],
    serviceFeeConfig: {
      defaultFeePct: Number(platformSettings?.servicePlatformFee ?? 5),
      cgst: Number(platformSettings?.servicePlatformCGST ?? 9),
      sgst: Number(platformSettings?.servicePlatformSGST ?? 9),
      categoryRates: platformSettings?.serviceCategoryRates || []
    },
    withdrawals,
    bankDetails: primaryBank,
    vendorUser: vendorUser ? { name: vendorUser.name, email: vendorUser.email } : null
  };
}

router.get('/wallet', checkVendorPermission('payments'), async (req, res) => {
  try {
    const data = await computeVendorWallet(req.user._id);
    res.json({ success: true, ...data });
  } catch (e) {
    console.error('Vendor wallet error:', e);
    res.status(500).json({ success: false, message: e.message });
  }
});

router.post('/wallet/withdraw', checkVendorPermission('payments'), async (req, res) => {
  try {
    const WithdrawalRequest = require('../models/WithdrawalRequest');
    const requestedAmount = Math.round(Number(req.body.amount || 0));
    if (!requestedAmount || requestedAmount <= 0) {
      return res.status(400).json({ success: false, message: 'Valid withdrawal amount is required' });
    }

    const { wallet, bankDetails, vendorUser } = await computeVendorWallet(req.user._id);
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
      accountHolderName: req.body.accountHolderName || bankDetails?.accountHolderName || vendorUser?.name || req.user.name || '',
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
      role: 'vendor',
      amount: requestedAmount,
      status: 'pending',
      bankSnapshot
    });

    logAudit(req, {
      category: 'PAYMENT',
      action: 'VENDOR_WITHDRAWAL_REQUESTED',
      targetType: 'WithdrawalRequest',
      targetId: request._id,
      details: { amount: requestedAmount, requestNumber: request.requestNumber }
    });

    const targetEmail = vendorUser?.email || req.user.email;
    const targetName = vendorUser?.name || req.user.name;
    if (targetEmail) {
      sendWithdrawalStatusEmail({
        userEmail: targetEmail,
        userName: targetName,
        role: 'vendor',
        withdrawal: request,
        eventType: 'requested'
      }).catch(() => {});
    }

    const refreshed = await computeVendorWallet(req.user._id);
    res.status(201).json({
      success: true,
      message: `Withdrawal request #${request.requestNumber} submitted for ₹${requestedAmount.toLocaleString('en-IN')}`,
      request,
      ...refreshed
    });
  } catch (e) {
    console.error('Vendor withdraw request error:', e);
    res.status(500).json({ success: false, message: e.message });
  }
});

// GET vendor's service quotation downloads
router.get('/service-quotation-downloads', checkVendorPermission('quotations'), async (req, res) => {
  try {
    const ServiceQuotationDownload = require('../models/ServiceQuotationDownload');
    const records = await ServiceQuotationDownload.find({ vendor: req.user.id })
      .populate('service', 'title category city state')
      .sort('-downloadedAt');
    res.json({ success: true, records });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// ── Service Coupons (vendor) ──────────────────────────────────────────────────
router.get('/service-coupons', checkVendorPermission('coupons'), async (req, res) => {
  try {
    const paidUnlock = await hasAnyPaidSubscription(req.user.id, 'vendor');
    if (!paidUnlock) {
      return res.json({
        success: true,
        requiresUpgrade: true,
        currentPlan: 'free',
        coupons: []
      });
    }
    const Coupon = require('../models/Coupon');
    const coupons = await Coupon.find({ serviceVendor: req.user.id })
      .populate('service', 'title category')
      .sort('-createdAt');
    res.json({ success: true, requiresUpgrade: false, coupons });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

router.post('/service-coupons', checkVendorPermission('coupons'), async (req, res) => {
  try {
    const Coupon = require('../models/Coupon');
    const Counter = require('../models/Counter');
    const { serviceId, code, discountType, discountValue, maxDiscount, minBookingAmount, maxUses, expiryDate } = req.body;
    const svc = await VendorService.findOne({ _id: serviceId, vendor: req.user.id });
    if (!svc) return res.status(404).json({ success: false, message: 'Service not found' });

    const subInfo = await getEffectiveEntitySubscription({
      userId: req.user.id,
      role: 'vendor',
      serviceId
    });
    if (!subInfo?.details?.limits?.allowCoupons) {
      return res.status(403).json({
        success: false,
        requiresUpgrade: true,
        limitReached: true,
        currentPlan: subInfo?.plan || 'free',
        message: 'Discount Coupons are unlocked on Paid Plans (Monthly ₹499 onwards). Please upgrade this service plan to create coupons.'
      });
    }

    const year = new Date().getFullYear();
    const seq = await Counter.getNextSequence(`quotation_${year}`);
    const quotationNumber = `QT-${year}-${seq.toString().padStart(6, '0')}`;
    const coupon = await Coupon.create({
      code: code.toUpperCase().trim(), service: serviceId, serviceVendor: req.user.id,
      owner: req.user.id, discountType, discountValue: Number(discountValue),
      maxDiscount: maxDiscount ? Number(maxDiscount) : null,
      minBookingAmount: minBookingAmount ? Number(minBookingAmount) : 0,
      maxUses: maxUses ? Number(maxUses) : null,
      expiryDate: expiryDate || null, quotationNumber
    });
    res.status(201).json({ success: true, coupon });
  } catch (e) {
    if (e.code === 11000) return res.status(400).json({ success: false, message: 'Coupon code already exists' });
    res.status(500).json({ success: false, message: e.message });
  }
});

// ── Vendor Enquiries (Service Enquiries) ─────────────────────────────────────
router.get('/enquiries', checkVendorPermission('enquiries'), async (req, res) => {
  try {
    const ServiceBooking = require('../models/ServiceBooking');
    const paidUnlock = await hasAnyPaidSubscription(req.user.id, 'vendor');
    if (!paidUnlock) {
      const lockedCount = await ServiceBooking.countDocuments({ vendor: req.user.id, status: 'enquiry' });
      return res.json({
        success: true,
        requiresUpgrade: true,
        currentPlan: 'free',
        lockedCount,
        enquiries: []
      });
    }
    const enquiries = await ServiceBooking.find({ vendor: req.user.id, status: 'enquiry' })
      .populate('service', 'title category city state slug')
      .populate('customer', 'name email phone')
      .sort('-createdAt');
    res.json({ success: true, requiresUpgrade: false, enquiries });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

router.put('/enquiries/:id/status', checkVendorPermission('enquiries'), async (req, res) => {
  try {
    const paidUnlock = await hasAnyPaidSubscription(req.user.id, 'vendor');
    if (!paidUnlock) {
      return res.status(403).json({
        success: false,
        requiresUpgrade: true,
        currentPlan: 'free',
        message: 'Enquiry access is unlocked on Paid Plans (Monthly ₹499 onwards).'
      });
    }
    const ServiceBooking = require('../models/ServiceBooking');
    const booking = await ServiceBooking.findOne({ _id: req.params.id, vendor: req.user.id });
    if (!booking) return res.status(404).json({ success: false, message: 'Enquiry not found' });
    if (req.body.status) booking.status = req.body.status;
    if (req.body.notes !== undefined) {
      if (!booking.customerInfo) booking.customerInfo = {};
      booking.customerInfo.notes = req.body.notes;
    }
    await booking.save();
    res.json({ success: true, message: 'Enquiry updated successfully', enquiry: booking });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

// ── Vendor Push Notifications (100/200/300/500 per month) ────────────────────
router.post('/push-notifications', checkVendorPermission('notifications'), async (req, res) => {
  try {
    const { title, body, targetAudience = 'all_customers', serviceId, actionLink, imageUrl } = req.body;
    const subInfo = await getEffectiveEntitySubscription({
      userId: req.user.id,
      role: 'vendor',
      serviceId: serviceId || null
    });
    const monthlyLimit = Number(subInfo?.details?.limits?.monthlyPushNotifications ?? 0);
    if (!subInfo?.details?.limits?.pushNotifications || monthlyLimit <= 0) {
      return res.status(403).json({
        success: false,
        requiresUpgrade: true,
        currentPlan: subInfo?.plan || 'free',
        requiredPlan: 'monthly',
        message: 'Push Notifications are unlocked on Paid Plans (Monthly ₹499 onwards: 100–500/month). Please upgrade this service plan.'
      });
    }
    if (!title || !body) {
      return res.status(400).json({ success: false, message: 'Title and message body are required' });
    }

    const ServiceBooking = require('../models/ServiceBooking');
    const OfflineBooking = require('../models/OfflineBooking');
    const MediaEngagement = require('../models/MediaEngagement');
    const Notification = require('../models/Notification');
    const Device = require('../models/Device');
    const firebase = require('../config/firebase');
    const pushService = require('../utils/pushNotificationService');

    const services = await VendorService.find({ vendor: req.user.id });
    const targetServiceIds = serviceId ? [serviceId] : services.map(s => s._id);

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
        ServiceBooking.find({
          service: { $in: targetServiceIds },
          status: { $in: ['pending', 'confirmed'] },
          eventDate: { $gte: startOfToday }
        }).distinct('customer'),
        OfflineBooking.find({
          targetType: 'service',
          service: { $in: targetServiceIds },
          bookingStatus: { $in: ['Tentative', 'Confirmed'] },
          eventDate: { $gte: startOfToday }
        }).distinct('customer')
      ]);
      addIds(onlineUpcoming);
      addIds(offlineUpcoming);
    } else if (targetAudience === 'followers') {
      const followerIds = await MediaEngagement.find({
        type: 'follow',
        $or: [{ owner: req.user._id }, { venue: { $in: targetServiceIds } }]
      }).distinct('user');
      addIds(followerIds);
    } else {
      const [onlineCustomers, offlineCustomers, followerIds] = await Promise.all([
        ServiceBooking.find({ service: { $in: targetServiceIds } }).distinct('customer'),
        OfflineBooking.find({ targetType: 'service', service: { $in: targetServiceIds } }).distinct('customer'),
        MediaEngagement.find({
          type: 'follow',
          $or: [{ owner: req.user._id }, { venue: { $in: targetServiceIds } }]
        }).distinct('user')
      ]);
      addIds(onlineCustomers);
      addIds(offlineCustomers);
      addIds(followerIds);
    }

    const validCustomerIds = Array.from(customerIdSet);
    if (validCustomerIds.length === 0) {
      return res.status(400).json({
        success: false,
        noRecipients: true,
        message: 'No eligible customers found for this service and audience yet.'
      });
    }

    const { monthStart, monthEnd } = getIstMonthBounds();
    const sentHistory = await Notification.find({
      userId: req.user._id,
      role: 'vendor_sent_history',
      createdAt: { $gte: monthStart, $lt: monthEnd },
      ...(serviceId ? { 'data.serviceId': String(serviceId) } : {})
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
        message: `Monthly Push Notification quota reached (${usedThisMonth}/${monthlyLimit} used this month on ${subInfo.details.name}).`
      });
    }

    const selectedServiceObj = serviceId
      ? services.find(s => String(s._id) === String(serviceId))
      : null;

    if (validCustomerIds.length > 0) {
      const notifs = validCustomerIds.map(uid => ({
        title: title.trim(),
        body: body.trim(),
        imageUrl: imageUrl || '',
        userId: uid,
        role: 'user',
        type: 'vendor_broadcast',
        data: {
          link: actionLink || '/services',
          vendorId: req.user._id,
          serviceId: serviceId ? String(serviceId) : null
        }
      }));
      await Notification.insertMany(notifs, { ordered: false }).catch(() => {});
    }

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
            link: actionLink || '/services',
            vendorId: String(req.user._id),
            serviceId: serviceId ? String(serviceId) : ''
          }
        }).catch((e) => ({ success: false, successCount: 0, failureCount: 0, error: e.message }));
      }
    }

    const historyDoc = await Notification.create({
      title: title.trim(),
      body: body.trim(),
      imageUrl: imageUrl || '',
      userId: req.user._id,
      role: 'vendor_sent_history',
      type: 'vendor_broadcast',
      data: {
        targetAudience,
        deliveredCount: validCustomerIds.length,
        successCount: pushResult.successCount || 0,
        failureCount: pushResult.failureCount || 0,
        serviceId: serviceId ? String(serviceId) : null,
        serviceName: selectedServiceObj?.title || '',
        actionLink: actionLink || ''
      }
    });

    await pushService.recordPushLog({
      title: title.trim(),
      body: body.trim(),
      imageUrl: imageUrl || '',
      link: actionLink || '/services',
      sender: req.user._id,
      senderName: req.user.name || req.user.email || 'Vendor',
      senderEmail: req.user.email || '',
      senderRole: 'vendor',
      source: 'vendor_broadcast',
      targetType: targetAudience,
      targetValue: selectedServiceObj?.title || targetAudience,
      targetRole: 'customer',
      recipientCount: validCustomerIds.length,
      pushResult,
      hasInApp: validCustomerIds.length > 0,
      legacyNotificationId: historyDoc._id,
      data: {
        targetAudience,
        deliveredCount: validCustomerIds.length,
        serviceId: serviceId ? String(serviceId) : null
      }
    }).catch(() => {});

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
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

router.get('/push-notifications', checkVendorPermission('notifications'), async (req, res) => {
  try {
    const serviceId = req.query.serviceId || null;
    const subInfo = await getEffectiveEntitySubscription({
      userId: req.user.id,
      role: 'vendor',
      serviceId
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
      Notification.find({ userId: req.user._id, role: 'vendor_sent_history' }).sort('-createdAt').limit(50),
      Notification.find({
        userId: req.user._id,
        role: 'vendor_sent_history',
        createdAt: { $gte: monthStart, $lt: monthEnd },
        ...(serviceId ? { 'data.serviceId': String(serviceId) } : {})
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
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

router.put('/service-coupons/:id', checkVendorPermission('coupons'), async (req, res) => {
  try {
    const Coupon = require('../models/Coupon');
    const coupon = await Coupon.findOne({ _id: req.params.id, serviceVendor: req.user.id });
    if (!coupon) return res.status(404).json({ success: false, message: 'Not found' });
    ['discountType','discountValue','maxDiscount','minBookingAmount','maxUses','expiryDate','isActive'].forEach(f => {
      if (req.body[f] !== undefined) coupon[f] = req.body[f];
    });
    if (req.body.isActive === true) { coupon.activatedAt = new Date(); coupon.deactivatedAt = null; }
    else if (req.body.isActive === false) coupon.deactivatedAt = new Date();
    await coupon.save();
    res.json({ success: true, coupon });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

router.delete('/service-coupons/:id', checkVendorPermission('coupons'), async (req, res) => {
  try {
    const Coupon = require('../models/Coupon');
    await Coupon.findOneAndDelete({ _id: req.params.id, serviceVendor: req.user.id });
    res.json({ success: true });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

module.exports = router;
