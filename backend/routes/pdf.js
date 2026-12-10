const express = require('express');
const router = express.Router();
const { protect, optionalAuth } = require('../middleware/auth');
const { logAudit } = require('../utils/auditLogger');
const Venue = require('../models/Venue');
const Subscription = require('../models/Subscription');
const Booking = require('../models/Booking');
const OfflineBooking = require('../models/OfflineBooking');
const ServiceBooking = require('../models/ServiceBooking');
const VenueEnquiry = require('../models/VenueEnquiry');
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
  generateServiceQuotationPdf
} = require('../utils/pdfService');

function sendPdf(res, buffer, filename) {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Content-Length', buffer.length);
  return res.send(buffer);
}

// 1. Venue Dossier PDF
router.get('/venue/:id', protect, async (req, res) => {
  try {
    const venue = await Venue.findById(req.params.id).populate('owner', 'name email phone').lean();
    if (!venue) return res.status(404).json({ success: false, message: 'Venue not found' });
    const isAdmin = ['admin', 'subadmin'].includes(req.user.role);
    const isOwner = String(venue.owner?._id || venue.owner) === String(req.user._id);
    if (!isAdmin && !isOwner) return res.status(403).json({ success: false, message: 'Not authorized' });

    const buf = await generateVenueDossierPdf(venue);
    logAudit(req, { category: 'VENUE', action: 'VENUE_PDF_DOWNLOADED', targetType: 'Venue', targetId: venue._id, targetName: venue.businessName });
    return sendPdf(res, buf, `${venue.sku || venue._id}-dossier.pdf`);
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// 2. Partner Certificate PDF
router.get('/certificate/:subscriptionId', protect, async (req, res) => {
  try {
    const sub = await Subscription.findById(req.params.subscriptionId).populate('owner', 'name email phone').lean();
    if (!sub) return res.status(404).json({ success: false, message: 'Subscription not found' });
    const isAdmin = ['admin', 'subadmin'].includes(req.user.role);
    const isOwner = String(sub.owner?._id || sub.owner) === String(req.user._id);
    if (!isAdmin && !isOwner) return res.status(403).json({ success: false, message: 'Not authorized' });

    const venue = req.query.venueId ? await Venue.findById(req.query.venueId).lean() : null;
    const venues = venue ? [venue] : await Venue.find({ owner: sub.owner?._id || sub.owner }).lean();
    const buf = await generatePartnerCertificatePdf({ subscription: sub, owner: sub.owner, venue, venues });
    logAudit(req, { category: 'VENUE', action: 'CERTIFICATE_PDF_DOWNLOADED', targetType: 'Subscription', targetId: sub._id });
    return sendPdf(res, buf, `RentalMeet-Partner-Certificate-${venue?.sku || sub._id}.pdf`);
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// 3. Subscription Invoice PDF
router.get('/subscription/:id/invoice', protect, async (req, res) => {
  try {
    const sub = await Subscription.findById(req.params.id).populate('owner', 'name email phone').lean();
    if (!sub) return res.status(404).json({ success: false, message: 'Subscription not found' });
    const isAdmin = ['admin', 'subadmin'].includes(req.user.role);
    const isOwner = String(sub.owner?._id || sub.owner) === String(req.user._id);
    if (!isAdmin && !isOwner) return res.status(403).json({ success: false, message: 'Not authorized' });

    const buf = await generateSubscriptionInvoicePdf({ subscription: sub, owner: sub.owner });
    logAudit(req, { category: 'PAYMENT', action: 'SUBSCRIPTION_INVOICE_PDF_DOWNLOADED', targetType: 'Subscription', targetId: sub._id });
    return sendPdf(res, buf, `Subscription-Invoice-${sub._id}.pdf`);
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// 4. Online Booking Invoice PDF
router.get('/booking/:id/invoice', protect, async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id).populate('venue', 'businessName sku location owner').populate('customer', 'name email phone').lean();
    if (!booking) return res.status(404).json({ success: false, message: 'Booking not found' });
    const buf = await generateBookingInvoicePdf(booking);
    logAudit(req, { category: 'BOOKING', action: 'BOOKING_INVOICE_PDF_DOWNLOADED', targetType: 'Booking', targetId: booking._id });
    return sendPdf(res, buf, `Invoice-${booking.bookingNumber || booking._id}.pdf`);
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// 5. Invitation Card PDF
router.get('/booking/:id/invitation', optionalAuth, async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id).populate('venue', 'businessName sku location').populate('customer', 'name').lean();
    if (!booking) return res.status(404).json({ success: false, message: 'Booking not found' });
    const buf = await generateInvitationPdf(booking);
    return sendPdf(res, buf, `Invitation-${booking.bookingNumber || booking._id}.pdf`);
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// 6. Venue Quotation PDF
router.post('/venue-quotation', optionalAuth, async (req, res) => {
  try {
    const buf = await generateVenueQuotationPdf(req.body || {});
    return sendPdf(res, buf, `Quotation-${req.body?.quotationNumber || 'RentalMeet'}.pdf`);
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// 7. Enquiry PDF
router.get('/enquiry/:id', protect, async (req, res) => {
  try {
    const enquiry = await VenueEnquiry.findById(req.params.id).populate('venue', 'businessName sku').lean();
    if (!enquiry) return res.status(404).json({ success: false, message: 'Enquiry not found' });
    const buf = await generateEnquiryPdf(enquiry);
    return sendPdf(res, buf, `Enquiry-${enquiry._id}.pdf`);
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// 8. Offline Booking PDF
router.get('/offline-booking/:id', protect, async (req, res) => {
  try {
    const booking = await OfflineBooking.findById(req.params.id).populate('venue', 'businessName sku').lean();
    if (!booking) return res.status(404).json({ success: false, message: 'Offline booking not found' });
    const buf = await generateOfflineBookingPdf(booking);
    return sendPdf(res, buf, `Offline-Booking-${booking.bookingNumber || booking._id}.pdf`);
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// 9 & 10. Service Booking / Invoice PDF
router.get('/service-booking/:id', protect, async (req, res) => {
  try {
    const booking = await ServiceBooking.findById(req.params.id).populate('service', 'serviceName category').populate('customer', 'name email phone').lean();
    if (!booking) return res.status(404).json({ success: false, message: 'Service booking not found' });
    const isInvoice = req.query.type === 'invoice';
    const buf = await generateServiceBookingPdf(booking, isInvoice);
    return sendPdf(res, buf, `${isInvoice ? 'Service-Invoice' : 'Service-Booking'}-${booking.bookingNumber || booking._id}.pdf`);
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// 11. Service Quotation PDF
router.post('/service-quotation', optionalAuth, async (req, res) => {
  try {
    const buf = await generateServiceQuotationPdf(req.body || {});
    return sendPdf(res, buf, `Service-Quotation-${req.body?.quotationNumber || 'RentalMeet'}.pdf`);
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
