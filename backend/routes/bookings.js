const express = require('express');
const {
  createBooking,
  getBookings,
  getBooking,
  updateBookingStatus,
  cancelBooking,
  approveSoon,
  modifyBooking
} = require('../controllers/bookingController');
const { protect, authorize, checkOwnerPermission, resolveOwnerScope } = require('../middleware/auth');
const Booking = require('../models/Booking');
const Venue = require('../models/Venue');

const router = express.Router();

// Public: get booked dates for a venue by SKU (supports optional ?spaceId=...&spaceName=... for multi-area venues)
router.get('/booked-dates/:sku', async (req, res) => {
  try {
    const venue = await Venue.findOne({ sku: req.params.sku }).select('_id blockedDates activeHolds');
    if (!venue) return res.json({ success: true, dates: [], hourlySlots: [] });

    const { buildBookingDateSequence, toDateKey } = require('../utils/venuePricing');
    const { spacesConflict } = require('../utils/bookingAvailabilityHelper');
    const OfflineBooking = require('../models/OfflineBooking');
    const now = new Date();
    const reqSpace = (req.query.spaceId || req.query.spaceName)
      ? { spaceId: String(req.query.spaceId || ''), name: String(req.query.spaceName || '') }
      : null;

    const [bookings, offlineBookings] = await Promise.all([
      Booking.find({
        venue: venue._id,
        status: { $in: ['confirmed', 'pending'] }
      }).select('bookingDate endDate bookingType startTime endTime bookedDateKeys priceBreakdown.selectedSpace'),
      OfflineBooking.find({
        venue: venue._id,
        bookingStatus: { $in: ['Confirmed', 'Tentative'] }
      }).select('eventDate')
    ]);

    const bookedDates = [];
    const hourlySlots = [];
    bookings.forEach((b) => {
      if (reqSpace && !spacesConflict(reqSpace, b.priceBreakdown?.selectedSpace)) return;
      const keys = Array.isArray(b.bookedDateKeys) && b.bookedDateKeys.length > 0
        ? b.bookedDateKeys
        : (b.endDate && b.bookingDate
            ? buildBookingDateSequence(b.bookingDate, b.endDate, b.bookingType || 'fullday').dateKeys
            : [toDateKey(b.bookingDate)].filter(Boolean));
      if (String(b.bookingType || '').toLowerCase() === 'hourly') {
        keys.forEach((key) => {
          hourlySlots.push({ dateKey: key, bookingType: 'hourly', startTime: b.startTime, endTime: b.endTime });
        });
      } else {
        keys.forEach((key) => bookedDates.push(new Date(`${key}T00:00:00`)));
      }
    });
    (venue.activeHolds || []).forEach((h) => {
      if (!h.expiresAt || new Date(h.expiresAt) <= now) return;
      if (reqSpace && !spacesConflict(reqSpace, { spaceId: h.spaceId, name: h.spaceName })) return;
      if (String(h.bookingType || '').toLowerCase() === 'hourly') {
        hourlySlots.push({ dateKey: h.dateKey, bookingType: 'hourly', startTime: h.startTime, endTime: h.endTime, isHold: true });
      } else if (h.dateKey) {
        bookedDates.push(new Date(`${h.dateKey}T00:00:00`));
      }
    });
    const offlineDates = offlineBookings.map(b => b.eventDate);
    const blockedDates = (venue.blockedDates || []).map(b => b.date);

    res.json({ success: true, dates: [...bookedDates, ...offlineDates, ...blockedDates], hourlySlots });
  } catch (e) {
    res.json({ success: false, dates: [] });
  }
});

router.use(protect);

// Customer: Get my venue draft enquiries
router.get('/venue-enquiries/my', async (req, res) => {
  try {
    const VenueEnquiry = require('../models/VenueEnquiry');
    const userEmail = (req.user.email || '').toLowerCase().trim();
    const query = userEmail 
      ? { $or: [{ customer: req.user._id }, { 'customerDetails.email': new RegExp(`^${userEmail}$`, 'i') }] }
      : { customer: req.user._id };

    const enquiries = await VenueEnquiry.find(query)
      .populate('venue', 'businessName sku images location pricing availability')
      .sort('-createdAt');
    res.json({ success: true, enquiries });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.route('/')
  .get(checkOwnerPermission('bookings'), resolveOwnerScope, getBookings)
  .post(createBooking); // Remove authorize - any logged in user can book

router.get('/:id', checkOwnerPermission('bookings'), resolveOwnerScope, getBooking);
router.put('/:id/status', authorize('owner', 'admin'), checkOwnerPermission('bookings'), resolveOwnerScope, updateBookingStatus);
router.put('/:id/modify', modifyBooking);
router.put('/:id/cancel', checkOwnerPermission('bookings'), resolveOwnerScope, cancelBooking);
router.put('/:id/approve-soon', authorize('owner', 'admin'), checkOwnerPermission('bookings'), resolveOwnerScope, approveSoon);

module.exports = router;
