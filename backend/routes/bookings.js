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
const { protect, authorize } = require('../middleware/auth');
const Booking = require('../models/Booking');
const Venue = require('../models/Venue');

const router = express.Router();

// Public: get booked dates for a venue by SKU
router.get('/booked-dates/:sku', async (req, res) => {
  try {
    const venue = await Venue.findOne({ sku: req.params.sku }).select('_id blockedDates');
    if (!venue) return res.json({ success: true, dates: [] });

    const { buildBookingDateSequence } = require('../utils/venuePricing');
    const OfflineBooking = require('../models/OfflineBooking');
    const [bookings, offlineBookings] = await Promise.all([
      Booking.find({
        venue: venue._id,
        status: { $in: ['confirmed', 'pending'] }
      }).select('bookingDate endDate bookingType bookedDateKeys'),
      OfflineBooking.find({
        venue: venue._id,
        bookingStatus: { $in: ['Confirmed', 'Tentative'] }
      }).select('eventDate')
    ]);

    const bookedDates = [];
    bookings.forEach((b) => {
      if (Array.isArray(b.bookedDateKeys) && b.bookedDateKeys.length > 0) {
        b.bookedDateKeys.forEach((key) => {
          bookedDates.push(new Date(`${key}T00:00:00`));
        });
      } else if (b.endDate && b.bookingDate) {
        const seq = buildBookingDateSequence(b.bookingDate, b.endDate, b.bookingType || 'fullday');
        if (seq.dateKeys.length > 0) {
          seq.dateKeys.forEach((key) => bookedDates.push(new Date(`${key}T00:00:00`)));
        } else {
          bookedDates.push(b.bookingDate);
        }
      } else if (b.bookingDate) {
        bookedDates.push(b.bookingDate);
      }
    });
    const offlineDates = offlineBookings.map(b => b.eventDate);
    const blockedDates = (venue.blockedDates || []).map(b => b.date);

    res.json({ success: true, dates: [...bookedDates, ...offlineDates, ...blockedDates] });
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
  .get(getBookings)
  .post(createBooking); // Remove authorize - any logged in user can book

router.get('/:id', getBooking);
router.put('/:id/status', authorize('owner', 'admin'), updateBookingStatus);
router.put('/:id/modify', modifyBooking);
router.put('/:id/cancel', cancelBooking);
router.put('/:id/approve-soon', authorize('owner', 'admin'), approveSoon);

module.exports = router;
