const { buildBookingDateSequence, toDateKey } = require('./venuePricing');

const DEFAULT_HOLD_MINUTES = 10;
const SLOT_BUFFER_MINUTES = 30;

const normalizeSpaceRef = (space) => {
  if (!space || typeof space !== 'object') return { id: '', name: '' };
  const id = String(space.spaceId || space._id || '').trim();
  const name = String(space.name || '').trim().toLowerCase();
  return { id, name };
};

/**
 * Determine if two booking requests occupy overlapping physical areas.
 * - Two distinct named sub-areas (e.g. Skyline Boardroom vs Royal Crystal Hall) do NOT conflict.
 * - Whole-venue bookings (no sub-area specified) conflict with any booking on the venue.
 */
const spacesConflict = (reqSpace, existingSpace) => {
  const reqRef = normalizeSpaceRef(reqSpace);
  const exRef = normalizeSpaceRef(existingSpace);
  const reqHas = Boolean(reqRef.id || reqRef.name);
  const exHas = Boolean(exRef.id || exRef.name);
  if (!reqHas || !exHas) return true;
  if (reqRef.id && exRef.id && reqRef.id === exRef.id) return true;
  if (reqRef.name && exRef.name && reqRef.name === exRef.name) return true;
  return false;
};

/**
 * Parse "HH:MM" (or "HH:MM AM/PM") into minutes from midnight [0..1439].
 * Returns null if invalid or missing.
 */
const parseTimeToMinutes = (timeStr) => {
  if (!timeStr || typeof timeStr !== 'string') return null;
  const trimmed = timeStr.trim().toUpperCase();
  const ampmMatch = trimmed.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/);
  if (ampmMatch) {
    let h = Number(ampmMatch[1]);
    const m = Number(ampmMatch[2]);
    const period = ampmMatch[3];
    if (!Number.isFinite(h) || !Number.isFinite(m) || m > 59) return null;
    if (period === 'AM' && h === 12) h = 0;
    else if (period === 'PM' && h < 12) h += 12;
    return h * 60 + m;
  }

  const hhmmMatch = trimmed.match(/^(\d{1,2}):(\d{2})/);
  if (!hhmmMatch) return null;
  const h = Number(hhmmMatch[1]);
  const m = Number(hhmmMatch[2]);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h > 23 || m > 59) return null;
  return h * 60 + m;
};

/**
 * Determine if two booking/hold slots on the SAME date overlap.
 * Full-day / half-day / per-pax / missing times occupy the whole day.
 * Two hourly bookings allow same-day reuse when outside [start, end + buffer].
 */
const doSlotsConflict = (slotA = {}, slotB = {}, bufferMinutes = SLOT_BUFFER_MINUTES) => {
  const typeA = String(slotA.bookingType || '').toLowerCase();
  const typeB = String(slotB.bookingType || '').toLowerCase();

  if (typeA !== 'hourly' || typeB !== 'hourly') {
    return true;
  }

  const startA = parseTimeToMinutes(slotA.startTime);
  let endA = parseTimeToMinutes(slotA.endTime);
  const startB = parseTimeToMinutes(slotB.startTime);
  let endB = parseTimeToMinutes(slotB.endTime);

  if (startA === null || endA === null || startB === null || endB === null) {
    return true;
  }

  if (endA <= startA) endA += 24 * 60;
  if (endB <= startB) endB += 24 * 60;

  return startA < (endB + bufferMinutes) && startB < (endA + bufferMinutes);
};

/**
 * Check whether a venue is available for a requested booking/hold slot.
 * Uses Venue.activeHolds (in-document array — atomic, zero extra collection needed).
 */
const checkVenueSlotAvailability = async ({
  venueId,
  bookingDate,
  endDate,
  bookingType = 'fullday',
  startTime = '',
  endTime = '',
  selectedSpace = null,
  excludeOrderId = null,
  excludeUserIdForHold = null,
  venueDoc = null
}) => {
  if (!venueId || !bookingDate) {
    return { available: true, reason: null };
  }

  const Venue = require('../models/Venue');
  const Booking = require('../models/Booking');
  const OfflineBooking = require('../models/OfflineBooking');

  const dateSeq = buildBookingDateSequence(
    bookingDate,
    bookingType === 'fullday' ? endDate : undefined,
    bookingType
  );
  const requestedKeys = dateSeq.dateKeys.length > 0
    ? dateSeq.dateKeys
    : [toDateKey(bookingDate)].filter(Boolean);
  const requestedKeySet = new Set(requestedKeys);

  if (requestedKeySet.size === 0) {
    return { available: true, reason: null };
  }

  const targetStart = new Date(bookingDate);
  const targetEnd = bookingType === 'fullday' && endDate ? new Date(endDate) : new Date(bookingDate);
  const startRange = new Date(targetStart);
  startRange.setDate(startRange.getDate() - 62);
  const endRange = new Date(targetEnd);
  endRange.setDate(endRange.getDate() + 2);

  const now = new Date();
  const venuePromise = (venueDoc && Array.isArray(venueDoc.activeHolds))
    ? Promise.resolve(venueDoc)
    : Venue.findById(venueId).select('blockedDates activeHolds isBookingStopped stopBookingReason status isActive');

  const bookingFilter = {
    venue: venueId,
    bookingDate: { $gte: startRange, $lte: endRange },
    status: { $in: ['confirmed', 'pending'] }
  };
  if (excludeOrderId) {
    bookingFilter['paymentDetails.razorpay_order_id'] = { $ne: excludeOrderId };
  }

  const [resolvedVenue, existingBookings, existingOffline] = await Promise.all([
    venuePromise,
    Booking.find(bookingFilter).select('bookingDate endDate bookingType startTime endTime bookedDateKeys priceBreakdown.selectedSpace').lean(),
    OfflineBooking.find({
      venue: venueId,
      eventDate: { $gte: new Date(targetStart.getTime() - 2 * 86400000), $lte: endRange },
      bookingStatus: { $in: ['Confirmed', 'Tentative'] }
    }).select('eventDate').lean()
  ]);

  if (!resolvedVenue || resolvedVenue.status !== 'approved' || resolvedVenue.isActive === false) {
    return { available: false, reason: 'This venue is currently not available for bookings.', code: 'VENUE_INACTIVE' };
  }
  if (resolvedVenue.isBookingStopped) {
    return {
      available: false,
      reason: resolvedVenue.stopBookingReason || 'Bookings are currently paused for this venue.',
      code: 'BOOKING_PAUSED'
    };
  }

  const blockedHit = (resolvedVenue.blockedDates || []).some((b) => {
    const k = toDateKey(b.date);
    return k && requestedKeySet.has(k);
  });
  if (blockedHit) {
    return { available: false, reason: 'Selected date is blocked by the venue owner.', code: 'DATE_BLOCKED' };
  }

  const offlineHit = existingOffline.some((b) => {
    const k = toDateKey(b.eventDate);
    return k && requestedKeySet.has(k);
  });
  if (offlineHit) {
    return { available: false, reason: 'This venue already has an offline booking on the selected date.', code: 'OFFLINE_BOOKED' };
  }

  const reqSlot = { bookingType, startTime, endTime };
  const reqAreaLabel = selectedSpace?.name ? String(selectedSpace.name).trim() : '';
  const bookingConflict = existingBookings.some((b) => {
    const keys = Array.isArray(b.bookedDateKeys) && b.bookedDateKeys.length > 0
      ? b.bookedDateKeys
      : buildBookingDateSequence(b.bookingDate, b.endDate, b.bookingType || 'fullday').dateKeys;
    const sharesDate = keys.some((k) => requestedKeySet.has(k));
    if (!sharesDate) return false;
    if (!spacesConflict(selectedSpace, b.priceBreakdown?.selectedSpace)) return false;
    return doSlotsConflict(reqSlot, {
      bookingType: b.bookingType,
      startTime: b.startTime,
      endTime: b.endTime
    });
  });

  if (bookingConflict) {
    return {
      available: false,
      reason: reqAreaLabel
        ? `Area "${reqAreaLabel}" is already booked for the selected date/time slot.`
        : 'This venue is already booked for the selected date/time slot.',
      code: 'ALREADY_BOOKED'
    };
  }

  const activeHolds = (resolvedVenue.activeHolds || []).filter((h) => {
    if (!h.expiresAt || new Date(h.expiresAt) <= now) return false;
    if (excludeOrderId && h.razorpayOrderId === excludeOrderId) return false;
    if (excludeUserIdForHold && String(h.user) === String(excludeUserIdForHold)) return false;
    return true;
  });

  const holdConflict = activeHolds.some((h) =>
    requestedKeySet.has(h.dateKey) &&
    spacesConflict(selectedSpace, { spaceId: h.spaceId, name: h.spaceName }) &&
    doSlotsConflict(reqSlot, { bookingType: h.bookingType, startTime: h.startTime, endTime: h.endTime })
  );
  if (holdConflict) {
    return {
      available: false,
      reason: reqAreaLabel
        ? `Another customer is currently completing checkout for "${reqAreaLabel}" on this slot. Please wait a few minutes or pick another area.`
        : 'Another customer is currently completing checkout for this date/time slot. Please wait a few minutes or choose another slot.',
      code: 'SLOT_HELD'
    };
  }

  return { available: true, dateKeys: requestedKeys };
};

/**
 * Atomically acquire 10-minute checkout holds on Venue.activeHolds.
 */
const acquireVenueBookingHold = async ({
  venueId,
  userId,
  dateKeys,
  bookingType = 'fullday',
  startTime = '',
  endTime = '',
  selectedSpace = null,
  razorpayOrderId,
  ttlMinutes = DEFAULT_HOLD_MINUTES
}) => {
  if (!venueId || !userId || !Array.isArray(dateKeys) || dateKeys.length === 0 || !razorpayOrderId) return [];
  const Venue = require('../models/Venue');
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlMinutes * 60 * 1000);

  // Clean up expired holds and this user's prior active holds on this venue first
  await Venue.updateOne(
    { _id: venueId },
    {
      $pull: {
        activeHolds: {
          $or: [
            { expiresAt: { $lte: now } },
            { user: userId }
          ]
        }
      }
    }
  );

  const docs = dateKeys.map((dateKey) => ({
    user: userId,
    dateKey,
    bookingType,
    startTime: startTime || '',
    endTime: endTime || '',
    spaceId: String(selectedSpace?.spaceId || selectedSpace?._id || ''),
    spaceName: String(selectedSpace?.name || ''),
    razorpayOrderId,
    expiresAt
  }));

  await Venue.updateOne(
    { _id: venueId },
    { $push: { activeHolds: { $each: docs } } }
  );

  return docs;
};

/**
 * Remove active holds linked to a Razorpay order (on booking confirmation, cancel, or payment failure).
 */
const settleVenueBookingHold = async (razorpayOrderId) => {
  if (!razorpayOrderId) return;
  const Venue = require('../models/Venue');
  await Venue.updateMany(
    { 'activeHolds.razorpayOrderId': razorpayOrderId },
    { $pull: { activeHolds: { razorpayOrderId } } }
  ).catch(() => {});
};

/**
 * Extract valid [lng, lat] GeoJSON Point from Google Maps link.
 */
const extractGeoPointFromMapLink = (link = '') => {
  if (!link || typeof link !== 'string') return null;
  const patterns = [
    /@(-?\d+\.\d+),(-?\d+\.\d+)/,
    /[?&](?:q|ll|destination|center)=(-?\d+\.\d+),(-?\d+\.\d+)/,
    /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/
  ];
  for (const re of patterns) {
    const m = link.match(re);
    if (m) {
      const lat = parseFloat(m[1]);
      const lng = parseFloat(m[2]);
      if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
        return { type: 'Point', coordinates: [lng, lat] };
      }
    }
  }
  return null;
};

/**
 * Find venue IDs that are unavailable for the given YYYY-MM-DD date string.
 */
const getUnavailableVenueIdsForDate = async (dateStr) => {
  const dateKey = toDateKey(dateStr);
  if (!dateKey) return [];

  const Venue = require('../models/Venue');
  const Booking = require('../models/Booking');
  const OfflineBooking = require('../models/OfflineBooking');

  const dayStart = new Date(`${dateKey}T00:00:00.000Z`);
  const dayEnd = new Date(`${dateKey}T23:59:59.999Z`);
  const prevDay = new Date(dayStart.getTime() - 86400000);
  const nextDay = new Date(dayEnd.getTime() + 86400000);
  const now = new Date();

  const [bookings, offlineBookings, venuesWithBlocksOrHolds] = await Promise.all([
    Booking.find({
      status: { $in: ['confirmed', 'pending'] },
      $or: [
        { bookedDateKeys: dateKey },
        { bookingDate: { $lte: dayEnd }, endDate: { $gte: dayStart } },
        { bookingDate: { $gte: prevDay, $lte: nextDay }, bookingType: { $ne: 'hourly' } }
      ]
    }).select('venue bookingType bookingDate endDate bookedDateKeys priceBreakdown.selectedSpace').lean(),
    OfflineBooking.find({
      eventDate: { $gte: prevDay, $lte: nextDay },
      bookingStatus: { $in: ['Confirmed', 'Tentative'] }
    }).select('venue eventDate').lean(),
    Venue.find({
      status: 'approved',
      isActive: true,
      $or: [
        { 'blockedDates.date': { $gte: prevDay, $lte: nextDay } },
        { activeHolds: { $elemMatch: { dateKey, expiresAt: { $gt: now }, bookingType: { $ne: 'hourly' } } } }
      ]
    }).select('_id blockedDates activeHolds').lean()
  ]);

  const unavailable = new Set();

  const areaBookedByVenue = new Map();
  bookings.forEach((b) => {
    if (String(b.bookingType || '').toLowerCase() === 'hourly') return;
    const keys = Array.isArray(b.bookedDateKeys) && b.bookedDateKeys.length > 0
      ? b.bookedDateKeys
      : buildBookingDateSequence(b.bookingDate, b.endDate, b.bookingType || 'fullday').dateKeys;
    if (!keys.includes(dateKey)) return;
    const vid = String(b.venue);
    const sp = normalizeSpaceRef(b.priceBreakdown?.selectedSpace);
    if (!sp.id && !sp.name) {
      unavailable.add(vid);
    } else {
      if (!areaBookedByVenue.has(vid)) areaBookedByVenue.set(vid, new Set());
      areaBookedByVenue.get(vid).add(sp.id || sp.name);
    }
  });

  if (areaBookedByVenue.size > 0) {
    const multiAreaVenues = await Venue.find({
      _id: { $in: Array.from(areaBookedByVenue.keys()) }
    }).select('_id pricing.customPricing.packages pricing.customPricing.spaces').lean();
    multiAreaVenues.forEach((v) => {
      const vid = String(v._id);
      const pkgs = Array.isArray(v.pricing?.customPricing?.packages) && v.pricing.customPricing.packages.length > 0
        ? v.pricing.customPricing.packages
        : (Array.isArray(v.pricing?.customPricing?.spaces) ? v.pricing.customPricing.spaces : []);
      if (pkgs.length <= 1 || areaBookedByVenue.get(vid).size >= pkgs.length) {
        unavailable.add(vid);
      }
    });
  }

  offlineBookings.forEach((b) => {
    if (toDateKey(b.eventDate) === dateKey) unavailable.add(String(b.venue));
  });

  venuesWithBlocksOrHolds.forEach((v) => {
    const hasBlock = (v.blockedDates || []).some((bd) => toDateKey(bd.date) === dateKey);
    const hasWholeVenueHold = (v.activeHolds || []).some(
      (h) =>
        h.dateKey === dateKey &&
        new Date(h.expiresAt) > now &&
        String(h.bookingType || '').toLowerCase() !== 'hourly' &&
        !h.spaceId &&
        !h.spaceName
    );
    if (hasBlock || hasWholeVenueHold) unavailable.add(String(v._id));
  });

  return Array.from(unavailable);
};

module.exports = {
  DEFAULT_HOLD_MINUTES,
  SLOT_BUFFER_MINUTES,
  parseTimeToMinutes,
  normalizeSpaceRef,
  spacesConflict,
  doSlotsConflict,
  checkVenueSlotAvailability,
  acquireVenueBookingHold,
  settleVenueBookingHold,
  extractGeoPointFromMapLink,
  getUnavailableVenueIdsForDate
};
