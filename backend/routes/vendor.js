const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/auth');
const VendorProfile = require('../models/VendorProfile');
const VendorService = require('../models/VendorService');
const User = require('../models/User');
const { upload } = require('../middleware/upload');
const { uploadToStorage } = require('../config/storage');
const { logAudit, logStatusChange, extractClientIp } = require('../utils/auditLogger');
const memoryCache = require('../utils/cache');

const invalidateServiceCache = () => {
  memoryCache.del('services:categories');
  memoryCache.delByPrefix('public:vendor-services:');
};

router.use(protect, authorize('vendor'));

// ── Dashboard Stats ───────────────────────────────────────────────────────────
router.get('/stats', async (req, res) => {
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
router.get('/customers', async (req, res) => {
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

router.get('/profile', async (req, res) => {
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

router.put('/profile', async (req, res) => {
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

router.post('/profile/submit', async (req, res) => {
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
router.get('/services', async (req, res) => {
  try {
    const services = await VendorService.find({ vendor: req.user.id }).sort('-createdAt');
    res.json({ success: true, services });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// GET single service
router.get('/services/:id', async (req, res) => {
  try {
    const service = await VendorService.findOne({ _id: req.params.id, vendor: req.user.id });
    if (!service) return res.status(404).json({ success: false, message: 'Not found' });
    res.json({ success: true, service });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// POST create service
router.post('/services', async (req, res) => {
  try {
    const existingServiceCount = await VendorService.countDocuments({ vendor: req.user.id });
    if (existingServiceCount >= 1) {
      return res.status(400).json({ success: false, message: 'You can only add a maximum of one service.' });
    }
    const service = await VendorService.create({ ...req.body, vendor: req.user.id, status: 'draft' });
    invalidateServiceCache();
    res.status(201).json({ success: true, service });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// PUT update service
router.put('/services/:id', async (req, res) => {
  try {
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
router.delete('/services/:id', async (req, res) => {
  try {
    await VendorService.findOneAndDelete({ _id: req.params.id, vendor: req.user.id });
    invalidateServiceCache();
    res.json({ success: true, message: 'Deleted' });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// POST submit service for review
router.post('/services/:id/submit', async (req, res) => {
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
router.put('/services/:id/resubmit', async (req, res) => {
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
router.put('/services/:id/toggle-active', async (req, res) => {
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
router.put('/services/:id/blocked-dates', async (req, res) => {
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
router.get('/service-bookings', async (req, res) => {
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
router.get('/payments', async (req, res) => {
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

// GET vendor's service quotation downloads
router.get('/service-quotation-downloads', async (req, res) => {
  try {
    const ServiceQuotationDownload = require('../models/ServiceQuotationDownload');
    const records = await ServiceQuotationDownload.find({ vendor: req.user.id })
      .populate('service', 'title category city state')
      .sort('-downloadedAt');
    res.json({ success: true, records });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// ── Service Coupons (vendor) ──────────────────────────────────────────────────
router.get('/service-coupons', async (req, res) => {
  try {
    const Coupon = require('../models/Coupon');
    const coupons = await Coupon.find({ serviceVendor: req.user.id })
      .populate('service', 'title category')
      .sort('-createdAt');
    res.json({ success: true, coupons });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

router.post('/service-coupons', async (req, res) => {
  try {
    const Coupon = require('../models/Coupon');
    const VendorService = require('../models/VendorService');
    const Counter = require('../models/Counter');
    const { serviceId, code, discountType, discountValue, maxDiscount, minBookingAmount, maxUses, expiryDate } = req.body;
    const svc = await VendorService.findOne({ _id: serviceId, vendor: req.user.id });
    if (!svc) return res.status(404).json({ success: false, message: 'Service not found' });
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

router.put('/service-coupons/:id', async (req, res) => {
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

router.delete('/service-coupons/:id', async (req, res) => {
  try {
    const Coupon = require('../models/Coupon');
    await Coupon.findOneAndDelete({ _id: req.params.id, serviceVendor: req.user.id });
    res.json({ success: true });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

module.exports = router;
