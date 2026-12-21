const express = require('express');
const router = express.Router();
const { protect, authorize, optionalAuth } = require('../middleware/auth');
const { logAudit } = require('../utils/auditLogger');
const Venue = require('../models/Venue');
const VendorService = require('../models/VendorService');
const Subscription = require('../models/Subscription');
const Booking = require('../models/Booking');
const OfflineBooking = require('../models/OfflineBooking');
const ServiceBooking = require('../models/ServiceBooking');
const VenueEnquiry = require('../models/VenueEnquiry');
const AmbassadorProfile = require('../models/AmbassadorProfile');
const PlatformSettings = require('../models/PlatformSettings');
const {
  generateVenueDossierPdf,
  generatePartnerCertificatePdf,
  generateSubscriptionInvoicePdf,
  generateBookingInvoicePdf,
  generateVenueQuotationPdf,
  generateInvitationPdf,
  generateEnquiryPdf,
  generateOfflineBookingPdf,
  generateServiceBookingPdf,
  generateServiceQuotationPdf,
  generateAmbassadorProfilePdf
} = require('../utils/pdfService');

function sendPdf(res, buffer, filename) {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Content-Length', buffer.length);
  return res.send(buffer);
}

// 1. Venue Dossier PDF (Sheet 09 - MMT A4)
router.get('/venue/:id', protect, async (req, res) => {
  try {
    const venue = await Venue.findById(req.params.id).populate('owner', 'name email phone').lean();
    if (!venue) return res.status(404).json({ success: false, message: 'Venue not found' });
    const isAdmin = ['admin', 'subadmin'].includes(req.user.role);
    const isOwner = String(venue.owner?._id || venue.owner) === String(req.user._id);
    if (!isAdmin && !isOwner) return res.status(403).json({ success: false, message: 'Not authorized' });

    const { safeDecryptBankDetails } = require('../utils/encryption');
    if (venue.bankDetails) venue.bankDetails = safeDecryptBankDetails(venue.bankDetails);
    const buf = await generateVenueDossierPdf(venue);
    logAudit(req, { category: 'VENUE', action: 'VENUE_PDF_DOWNLOADED', targetType: 'Venue', targetId: venue._id, targetName: venue.businessName });
    return sendPdf(res, buf, `${venue.sku || venue._id}-dossier.pdf`);
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// 2A. Verified Venue Certificate PDF (No subscription plan required once Verified)
router.get('/certificate/venue/:venueId', protect, async (req, res) => {
  try {
    const venue = await Venue.findById(req.params.venueId).populate('owner', 'name email phone').lean();
    if (!venue) return res.status(404).json({ success: false, message: 'Venue not found' });
    const isAdmin = ['admin', 'subadmin'].includes(req.user.role);
    const ownerId = String(venue.owner?._id || venue.owner || '');
    const isOwner = ownerId === String(req.user._id) || (req.user.staffOwner && ownerId === String(req.user.staffOwner));
    if (!isAdmin && !isOwner) return res.status(403).json({ success: false, message: 'Not authorized' });

    const verified = Boolean(venue.isVerified || Venue.calculateProfileCompletion?.(venue)?.isVerified);
    if (!verified) {
      return res.status(403).json({
        success: false,
        message: 'Venue must achieve Verified status (70%+ completion with photos & pricing) before generating certificate.'
      });
    }

    const buf = await generatePartnerCertificatePdf({ entityType: 'venue', owner: venue.owner, venue, venues: [venue] });
    logAudit(req, { category: 'VENUE', action: 'CERTIFICATE_PDF_DOWNLOADED', targetType: 'Venue', targetId: venue._id, targetName: venue.businessName });
    return sendPdf(res, buf, `RentalMeet-Verified-Certificate-${venue.sku || venue._id}.pdf`);
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// 2B. Verified Vendor Service Certificate PDF (No subscription plan required once Verified)
router.get('/certificate/service/:serviceId', protect, async (req, res) => {
  try {
    const svc = await VendorService.findById(req.params.serviceId).populate('vendor', 'name email phone companyName').lean();
    if (!svc) return res.status(404).json({ success: false, message: 'Service not found' });
    const isAdmin = ['admin', 'subadmin'].includes(req.user.role);
    const vendorId = String(svc.vendor?._id || svc.vendor || '');
    const isVendor = vendorId === String(req.user._id) || (req.user.staffOwner && vendorId === String(req.user.staffOwner));
    if (!isAdmin && !isVendor) return res.status(403).json({ success: false, message: 'Not authorized' });

    const verified = Boolean(svc.isVerified || VendorService.calculateProfileCompletion?.(svc)?.isVerified);
    if (!verified) {
      return res.status(403).json({
        success: false,
        message: 'Service must achieve Verified status (70%+ completion with photos & pricing) before generating certificate.'
      });
    }

    const mapped = {
      _id: svc._id,
      businessName: svc.title || svc.companyName || 'Vendor Service',
      sku: svc.slug || String(svc._id),
      venueId: svc.slug || String(svc._id).slice(-8).toUpperCase(),
      location: { city: svc.city || '', state: svc.state || '' },
      venueType: [svc.category || 'Vendor Service'],
      createdAt: svc.createdAt
    };
    const buf = await generatePartnerCertificatePdf({ entityType: 'service', owner: svc.vendor, venue: mapped, venues: [mapped] });
    logAudit(req, { category: 'VENUE', action: 'CERTIFICATE_PDF_DOWNLOADED', targetType: 'VendorService', targetId: svc._id, targetName: svc.title });
    return sendPdf(res, buf, `RentalMeet-Verified-Certificate-${svc.slug || svc._id}.pdf`);
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// 2. Partner Certificate PDF (Ornate A4 Landscape Certificate)
router.get('/certificate/:subscriptionId', protect, async (req, res) => {
  try {
    const sub = await Subscription.findById(req.params.subscriptionId).populate('owner', 'name email phone').lean();
    if (!sub) return res.status(404).json({ success: false, message: 'Subscription not found' });
    const isAdmin = ['admin', 'subadmin'].includes(req.user.role);
    const subOwnerId = String(sub.owner?._id || sub.owner);
    const isOwner = subOwnerId === String(req.user._id) || (req.user.staffOwner && subOwnerId === String(req.user.staffOwner));
    if (!isAdmin && !isOwner) return res.status(403).json({ success: false, message: 'Not authorized' });

    const ownerId = sub.owner?._id || sub.owner;
    const isVendorSub = sub.subscriberRole === 'vendor' || Boolean(req.query.serviceId || sub.service);

    let venue = null;
    let venues = [];
    let slugOrId = sub._id;

    if (isVendorSub) {
      const svcId = req.query.serviceId || sub.service;
      const svc = svcId ? await VendorService.findById(svcId).lean() : null;
      const svcs = svc ? [svc] : await VendorService.find({ vendor: ownerId }).lean();
      const mapSvcToEntity = (s) => ({
        _id: s._id,
        businessName: s.title || s.companyName || 'Vendor Service',
        sku: s.slug || String(s._id),
        location: { city: s.city || '', state: s.state || '' },
        venueType: [s.category || 'Vendor Service']
      });
      venue = svc ? mapSvcToEntity(svc) : (svcs[0] ? mapSvcToEntity(svcs[0]) : null);
      venues = svcs.map(mapSvcToEntity);
      slugOrId = venue?.sku || sub._id;
    } else {
      const targetVenueId = req.query.venueId || sub.venue;
      venue = targetVenueId ? await Venue.findById(targetVenueId).lean() : null;
      venues = venue ? [venue] : await Venue.find({ owner: ownerId }).lean();
      slugOrId = venue?.sku || sub._id;
    }

    const buf = await generatePartnerCertificatePdf({ subscription: sub, owner: sub.owner, venue, venues });
    logAudit(req, { category: 'VENUE', action: 'CERTIFICATE_PDF_DOWNLOADED', targetType: 'Subscription', targetId: sub._id });
    return sendPdf(res, buf, `RentalMeet-Partner-Certificate-${slugOrId}.pdf`);
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// 3. Subscription Invoice PDF (Sheet 04 - MMT A4)
router.get('/subscription/:id/invoice', protect, async (req, res) => {
  try {
    const [sub, settings] = await Promise.all([
      Subscription.findById(req.params.id).populate('owner', 'name email phone').lean(),
      PlatformSettings.findOne().lean()
    ]);
    if (!sub) return res.status(404).json({ success: false, message: 'Subscription not found' });
    const isAdmin = ['admin', 'subadmin'].includes(req.user.role);
    const subOwnerId = String(sub.owner?._id || sub.owner);
    const isOwner = subOwnerId === String(req.user._id) || (req.user.staffOwner && subOwnerId === String(req.user.staffOwner));
    if (!isAdmin && !isOwner) return res.status(403).json({ success: false, message: 'Not authorized' });

    const buf = await generateSubscriptionInvoicePdf({ subscription: sub, owner: sub.owner }, settings);
    logAudit(req, { category: 'PAYMENT', action: 'SUBSCRIPTION_INVOICE_PDF_DOWNLOADED', targetType: 'Subscription', targetId: sub._id });
    return sendPdf(res, buf, `Subscription-Invoice-${sub._id}.pdf`);
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// 4. Online Booking Invoice PDF (Sheet 01 Venue Invoice & Sheet 02 Platform Fee Invoice)
router.get('/booking/:id/invoice', protect, async (req, res) => {
  try {
    const [booking, settings] = await Promise.all([
      Booking.findById(req.params.id).populate('venue', 'businessName sku location owner ownerInfo taxSettings customGST images').populate('customer', 'name email phone').lean(),
      PlatformSettings.findOne().lean()
    ]);
    if (!booking) return res.status(404).json({ success: false, message: 'Booking not found' });
    const isAdmin = ['admin', 'subadmin'].includes(req.user.role);
    const isCustomer = String(booking.customer?._id || booking.customer) === String(req.user._id);
    const isOwner = String(booking.venue?.owner?._id || booking.venue?.owner) === String(req.user._id);
    if (!isAdmin && !isCustomer && !isOwner) return res.status(403).json({ success: false, message: 'Not authorized' });

    const invType = req.query.type === 'platform' ? 'platform' : 'venue';
    const buf = await generateBookingInvoicePdf(booking, invType, settings);
    logAudit(req, { category: 'BOOKING', action: 'BOOKING_INVOICE_PDF_DOWNLOADED', targetType: 'Booking', targetId: booking._id });
    return sendPdf(res, buf, `${invType === 'platform' ? 'PlatformInvoice' : 'VenueInvoice'}-${booking.bookingNumber || booking._id}.pdf`);
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// 5. Invitation Card PDF (Sheet 11 - A5)
router.get('/booking/:id/invitation', optionalAuth, async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id).populate('venue', 'businessName sku location images').populate('customer', 'name').lean();
    if (!booking) return res.status(404).json({ success: false, message: 'Booking not found' });
    const buf = await generateInvitationPdf(booking);
    return sendPdf(res, buf, `Invitation-${booking.bookingNumber || booking._id}.pdf`);
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// 6. Venue Quotation PDF (Sheet 07)
router.post('/venue-quotation', optionalAuth, async (req, res) => {
  try {
    const buf = await generateVenueQuotationPdf(req.body || {});
    return sendPdf(res, buf, `Quotation-${req.body?.quotationNumber || 'RentalMeet'}.pdf`);
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// 7. Enquiry Summary PDF (Sheet 08)
router.get('/enquiry/:id', protect, async (req, res) => {
  try {
    const enquiry = await VenueEnquiry.findById(req.params.id).populate('venue', 'businessName sku location owner').lean();
    if (!enquiry) return res.status(404).json({ success: false, message: 'Enquiry not found' });
    const isAdmin = ['admin', 'subadmin'].includes(req.user.role);
    const isCustomer = String(enquiry.customer?._id || enquiry.customer) === String(req.user._id);
    const isOwner = String(enquiry.venue?.owner?._id || enquiry.venue?.owner) === String(req.user._id);
    if (!isAdmin && !isCustomer && !isOwner) return res.status(403).json({ success: false, message: 'Not authorized' });

    const buf = await generateEnquiryPdf(enquiry);
    logAudit(req, { category: 'BOOKING', action: 'ENQUIRY_PDF_DOWNLOADED', targetType: 'VenueEnquiry', targetId: enquiry._id });
    return sendPdf(res, buf, `Enquiry-${enquiry.enquiryNumber || enquiry._id}.pdf`);
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// 8. Offline Booking Slip / Payment Receipt PDF (Sheet 05 & Sheet 06)
router.get('/offline-booking/:id', protect, async (req, res) => {
  try {
    const booking = await OfflineBooking.findById(req.params.id).populate('venue', 'businessName sku location owner').lean();
    if (!booking) return res.status(404).json({ success: false, message: 'Offline booking not found' });
    const isAdmin = ['admin', 'subadmin'].includes(req.user.role);
    const isOwner = String(booking.owner?._id || booking.owner) === String(req.user._id);
    const isCustomer = String(booking.customer?._id || booking.customer) === String(req.user._id);
    if (!isAdmin && !isOwner && !isCustomer) return res.status(403).json({ success: false, message: 'Not authorized' });

    const docType = req.query.type === 'receipt' ? 'receipt' : 'slip';
    const buf = await generateOfflineBookingPdf(booking, docType, {
      receiptNumber: req.query.receiptNumber,
      paymentId: req.query.paymentId
    });
    const refId = booking.bookingId || booking.bookingNumber || booking._id;
    logAudit(req, { category: 'BOOKING', action: 'OFFLINE_BOOKING_PDF_DOWNLOADED', targetType: 'OfflineBooking', targetId: booking._id });
    return sendPdf(res, buf, `${docType === 'receipt' ? 'Payment_Receipt' : 'Booking_Slip'}-${req.query.receiptNumber || refId}.pdf`);
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// 9. Service Booking / Invoice PDF (Sheet 03)
router.get('/service-booking/:id', protect, async (req, res) => {
  try {
    const [booking, settings] = await Promise.all([
      ServiceBooking.findById(req.params.id).populate('service', 'serviceName category').populate('customer', 'name email phone').lean(),
      PlatformSettings.findOne().lean()
    ]);
    if (!booking) return res.status(404).json({ success: false, message: 'Service booking not found' });
    const isAdmin = ['admin', 'subadmin'].includes(req.user.role);
    const isCustomer = String(booking.customer?._id || booking.customer) === String(req.user._id);
    const isVendor = String(booking.vendor?._id || booking.vendor) === String(req.user._id);
    if (!isAdmin && !isCustomer && !isVendor) return res.status(403).json({ success: false, message: 'Not authorized' });

    const docType = req.query.type === 'platform' ? 'platform' : (req.query.type === 'service' || req.query.type === 'invoice' ? 'service' : 'booking');
    const buf = await generateServiceBookingPdf(booking, docType, settings);
    const prefix = docType === 'platform' ? 'PlatformInvoice' : (docType === 'service' ? 'ServiceInvoice' : 'ServiceBooking');
    logAudit(req, { category: 'BOOKING', action: 'SERVICE_BOOKING_PDF_DOWNLOADED', targetType: 'ServiceBooking', targetId: booking._id });
    return sendPdf(res, buf, `${prefix}-${booking.bookingNumber || booking._id}.pdf`);
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// 10. Ambassador Profile PDF (Sheet 10)
router.get('/ambassador/:id', protect, authorize('admin', 'subadmin', 'ambassador'), async (req, res) => {
  try {
    const profile = await AmbassadorProfile.findById(req.params.id).populate('user', 'name email phone').lean();
    if (!profile) return res.status(404).json({ success: false, message: 'Ambassador not found' });
    const isAdmin = ['admin', 'subadmin'].includes(req.user.role);
    const isSelf = String(profile.user?._id || profile.user) === String(req.user._id);
    if (!isAdmin && !isSelf) return res.status(403).json({ success: false, message: 'Not authorized' });

    const buf = await generateAmbassadorProfilePdf(profile);
    logAudit(req, { category: 'SYSTEM', action: 'AMBASSADOR_PDF_DOWNLOADED', targetType: 'AmbassadorProfile', targetId: profile._id });
    return sendPdf(res, buf, `Ambassador-${profile.ambassadorId || profile._id}.pdf`);
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// 11. Service Quotation PDF (Sheet 07 Service)
router.post('/service-quotation', optionalAuth, async (req, res) => {
  try {
    const payload = { ...(req.body || {}) };
    if (payload.serviceId && (!payload.vendorCompany || !payload.serviceTitle || payload.serviceName === 'RentalMeet Event Service')) {
      try {
        const svc = await VendorService.findById(payload.serviceId).populate('vendor', 'name companyName').lean();
        if (svc) {
          payload.serviceTitle = payload.serviceTitle || svc.title;
          payload.serviceName = svc.title || payload.serviceName;
          payload.vendorCompany = payload.vendorCompany || svc.vendor?.companyName || svc.companyName || svc.vendor?.name || svc.title;
          payload.vendorName = payload.vendorName || svc.vendor?.name || svc.companyName || '';
          payload.serviceCategory = payload.serviceCategory || svc.category || '';
          payload.city = payload.city || svc.city || '';
        }
      } catch (_) {}
    }
    const buf = await generateServiceQuotationPdf(payload);
    return sendPdf(res, buf, `Service-Quotation-${payload.quotationNumber || 'RentalMeet'}.pdf`);
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
