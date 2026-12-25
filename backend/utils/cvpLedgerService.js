const CityPartner = require('../models/CityPartner');
const CityPartnerLedger = require('../models/CityPartnerLedger');
const Venue = require('../models/Venue');
const VendorService = require('../models/VendorService');

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

const getIstMonthKey = (date = new Date()) => {
  const ist = new Date(new Date(date).getTime() + IST_OFFSET_MS);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
};

const getIstMonthBounds = (refDate = new Date()) => {
  const istNow = new Date(refDate.getTime() + IST_OFFSET_MS);
  const y = istNow.getUTCFullYear();
  const m = istNow.getUTCMonth();
  const startUtc = new Date(Date.UTC(y, m, 1, 0, 0, 0, 0) - IST_OFFSET_MS);
  const endUtc = new Date(Date.UTC(y, m + 1, 1, 0, 0, 0, 0) - IST_OFFSET_MS);
  return { monthStart: startUtc, monthEnd: endUtc, monthKey: `${y}-${String(m + 1).padStart(2, '0')}` };
};

/**
 * Checks if a CityPartner is within their active 3-year bond period (starting from bondStartDate / activatedAt).
 */
function isCvpBondActive(partner, referenceDate = new Date()) {
  if (!partner) return false;
  const startRaw = partner.bondStartDate || partner.activatedAt || partner.createdAt;
  let endDate = partner.bondEndDate ? new Date(partner.bondEndDate) : null;
  if (!endDate && startRaw) {
    const start = new Date(startRaw);
    const years = Math.max(1, Number(partner.bondYears || 3));
    endDate = new Date(start);
    endDate.setFullYear(endDate.getFullYear() + years);
  }
  if (!endDate || Number.isNaN(endDate.getTime())) return true;
  return new Date(referenceDate) <= endDate;
}

/**
 * Resolve CityPartner attribution when a listing (Venue or VendorService) is created.
 * Only attributes to a CityPartner if the acting user IS a CityPartner principal,
 * a CVP Executive (`assignedCityPartner`), or a CVP-linked Ambassador (`assignedCityPartner`).
 * Independent owners, vendors, admins, and unlinked ambassadors get null (zero mix-up).
 */
async function resolveListingCvpAttribution(userDoc) {
  if (!userDoc || !userDoc._id) return null;
  const role = String(userDoc.role || '').toLowerCase();

  let partner = null;
  if (role === 'city_partner') {
    partner = await CityPartner.findOne({ user: userDoc._id, status: 'active' }).select('_id user city state').lean();
  } else if ((role === 'cvp_executive' || role === 'ambassador') && userDoc.assignedCityPartner) {
    partner = await CityPartner.findOne({ _id: userDoc.assignedCityPartner, status: 'active' }).select('_id user city state').lean();
  }

  if (!partner) return null;
  return {
    cityPartner: partner._id,
    cityPartnerExecutive: userDoc._id,
    listingSource: role === 'ambassador' ? 'ambassador' : 'city_partner'
  };
}

/**
 * Credit 30% of Booking Platform Fee to the attributed CityPartner.
 * Idempotent via unique index on (cityPartner, sourceType, referenceId).
 */
async function creditCvpBookingShare({ booking, bookingType = 'venue' }) {
  try {
    if (!booking || !booking._id) return null;

    let entity = null;
    if (bookingType === 'service') {
      const svcId = booking.service?._id || booking.service;
      if (svcId) {
        entity = await VendorService.findById(svcId).select('_id cityPartner cityPartnerExecutive city title').lean();
      }
    } else {
      const venId = booking.venue?._id || booking.venue;
      if (venId) {
        entity = await Venue.findById(venId).select('_id cityPartner cityPartnerExecutive location.city businessName').lean();
      }
    }

    if (!entity || !entity.cityPartner) return null;

    const partner = await CityPartner.findOne({ _id: entity.cityPartner, status: 'active' })
      .select('_id user bookingSharePercent city partnerId bondYears bondStartDate bondEndDate activatedAt createdAt')
      .lean();
    if (!partner) return null;
    if (!isCvpBondActive(partner)) {
      console.log(`[CVP_LEDGER] Skipping booking share: 3-year bond expired for ${partner.partnerId}`);
      return null;
    }

    const platformFeeBase = Number(
      booking.platformFee ??
      booking.priceBreakdown?.platformFee ??
      booking.platformInvoice?.platformFee ??
      booking.pricing?.platformFee ??
      booking.servicePlatformFee ??
      0
    );
    if (!Number.isFinite(platformFeeBase) || platformFeeBase <= 0) return null;

    const sharePercent = Number(partner.bookingSharePercent ?? 30);
    const partnerEarning = Math.round(platformFeeBase * (sharePercent / 100));
    if (partnerEarning <= 0) return null;

    const sourceType = bookingType === 'service' ? 'service_booking_share_30' : 'booking_share_30';
    const doc = await CityPartnerLedger.create({
      cityPartner: partner._id,
      partnerUser: partner.user,
      executiveUser: entity.cityPartnerExecutive || null,
      sourceType,
      direction: 'credit',
      referenceModel: bookingType === 'service' ? 'ServiceBooking' : 'Booking',
      referenceId: booking._id,
      venue: bookingType === 'venue' ? entity._id : null,
      service: bookingType === 'service' ? entity._id : null,
      city: bookingType === 'service' ? (entity.city || partner.city) : (entity.location?.city || partner.city),
      monthKey: getIstMonthKey(),
      grossBaseAmount: platformFeeBase,
      sharePercent,
      amount: partnerEarning,
      status: 'credited',
      description: `${sharePercent}% platform fee share for booking ${booking.bookingNumber || String(booking._id).slice(-6)}`
    });
    return doc;
  } catch (err) {
    if (err.code === 11000) return null; // Already credited idempotently
    console.error('[CVP_LEDGER] Booking share credit error:', err.message);
    return null;
  }
}

/**
 * Credit 20% of Paid Subscription Fee (base amount before GST) to the attributed CityPartner.
 * Idempotent via unique index on (cityPartner, sourceType, referenceId).
 */
async function creditCvpSubscriptionShare({ subscription }) {
  try {
    if (!subscription || !subscription._id) return null;
    if (subscription.plan === 'free' || subscription.paymentStatus !== 'paid') return null;
    if (subscription.includeInRevenue === false) return null;

    const baseSubAmount = Number(subscription.amount || 0);
    if (!Number.isFinite(baseSubAmount) || baseSubAmount <= 0) return null;

    let entity = null;
    let isService = false;
    if (subscription.service) {
      entity = await VendorService.findById(subscription.service).select('_id cityPartner cityPartnerExecutive city title').lean();
      isService = true;
    } else if (subscription.venue) {
      entity = await Venue.findById(subscription.venue).select('_id cityPartner cityPartnerExecutive location.city businessName').lean();
    }

    if (!entity || !entity.cityPartner) return null;

    const partner = await CityPartner.findOne({ _id: entity.cityPartner, status: 'active' })
      .select('_id user subscriptionSharePercent city partnerId bondYears bondStartDate bondEndDate activatedAt createdAt')
      .lean();
    if (!partner) return null;
    if (!isCvpBondActive(partner)) {
      console.log(`[CVP_LEDGER] Skipping subscription share: 3-year bond expired for ${partner.partnerId}`);
      return null;
    }

    const sharePercent = Number(partner.subscriptionSharePercent ?? 20);
    const partnerEarning = Math.round(baseSubAmount * (sharePercent / 100));
    if (partnerEarning <= 0) return null;

    const doc = await CityPartnerLedger.create({
      cityPartner: partner._id,
      partnerUser: partner.user,
      executiveUser: entity.cityPartnerExecutive || null,
      sourceType: 'subscription_share_20',
      direction: 'credit',
      referenceModel: 'Subscription',
      referenceId: subscription._id,
      venue: !isService ? entity._id : null,
      service: isService ? entity._id : null,
      subscription: subscription._id,
      city: isService ? (entity.city || partner.city) : (entity.location?.city || partner.city),
      monthKey: getIstMonthKey(),
      grossBaseAmount: baseSubAmount,
      sharePercent,
      amount: partnerEarning,
      status: 'credited',
      description: `${sharePercent}% subscription share (${subscription.plan}) for ${isService ? entity.title : entity.businessName}`
    });
    return doc;
  } catch (err) {
    if (err.code === 11000) return null;
    console.error('[CVP_LEDGER] Subscription share credit error:', err.message);
    return null;
  }
}

module.exports = {
  getIstMonthKey,
  getIstMonthBounds,
  isCvpBondActive,
  resolveListingCvpAttribution,
  creditCvpBookingShare,
  creditCvpSubscriptionShare
};
