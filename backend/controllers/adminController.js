const Venue = require('../models/Venue');
const Booking = require('../models/Booking');
const CommissionSettings = require('../models/CommissionSettings');
const TermsConditions = require('../models/TermsConditions');
const {
  sendVenueApprovalEmail,
  sendVenueRejectionEmail,
  sendAmbassadorStatusEmail,
  sendAmbassadorPayoutStatusEmail
} = require('../utils/emailService');
const User = require('../models/User');
const { normalizeCustomPlatformFee, normalizeCustomGST } = require('../utils/venuePricing');
const { logAudit, logStatusChange, extractClientIp } = require('../utils/auditLogger');
const { encrypt } = require('../utils/encryption');
const memoryCache = require('../utils/cache');
const { resolveVenueTypes, buildVenueTypeQueryRegex } = require('../utils/venueTypeHelper');
const {
  startOfDayIST,
  endOfDayIST,
  addDaysIST,
  startOfMonthIST,
  endOfMonthIST,
  startOfYearIST,
  endOfYearIST
} = require('../utils/istDate');

// @desc    Get pending venues
// @route   GET /api/admin/venues/pending
exports.getPendingVenues = async (req, res) => {
  try {
    const venues = await Venue.find({ status: 'pending' })
      .populate('owner', 'name email phone')
      .sort('-createdAt');
    
    res.json({
      success: true,
      count: venues.length,
      venues
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Approve venue
// @route   PUT /api/admin/venues/:id/approve
exports.approveVenue = async (req, res) => {
  const clientIp = extractClientIp(req);
  try {
    const { 
      customPlatformFee, 
      customGST, 
      customCommission 
    } = req.body;
    
    const venue = await Venue.findById(req.params.id).populate('owner');
    
    if (!venue) {
      return res.status(404).json({
        success: false,
        message: 'Venue not found'
      });
    }
    
    const previousState = { status: venue.status, isActive: venue.isActive };
    venue.status = 'approved';
    venue.verificationTimeline = venue.verificationTimeline || {};
    venue.verificationTimeline.listingActivation = new Date();
    venue.rejectionReason = undefined; // clear on approval
    
    // Set custom settings if provided
    if (customPlatformFee) {
      venue.customPlatformFee = normalizeCustomPlatformFee(customPlatformFee);
    }
    if (customGST) {
      venue.customGST = normalizeCustomGST(customGST);
    }
    if (customCommission) {
      venue.customCommission = customCommission;
    }

    if (!venue.statusHistory) venue.statusHistory = [];
    venue.statusHistory.push({
      action: 'VENUE_APPROVED',
      status: 'approved',
      isActive: venue.isActive,
      reason: req.body.reason || 'Approved by administrator',
      changedBy: {
        userId: req.user._id,
        name: req.user.name,
        email: req.user.email,
        role: req.user.role
      },
      ipAddress: clientIp,
      timestamp: new Date()
    });
    
    if (venue.termsAccepted === undefined || venue.termsAccepted === null) {
      venue.termsAccepted = true;
    }

    await venue.save();
    memoryCache.delByPrefix('venues:');

    logStatusChange(req, {
      category: 'VENUE',
      action: 'VENUE_APPROVED',
      status: 'SUCCESS',
      targetType: 'Venue',
      targetId: venue._id,
      targetName: venue.businessName,
      previousState,
      newState: { status: 'approved', isActive: venue.isActive },
      reason: req.body.reason || 'Approved by administrator',
      details: { sku: venue.sku, owner: venue.owner?._id, customPlatformFee, customCommission }
    });

    // If venue was listed by an ambassador, process listing reward & daily challenge bonus
    if (venue.ambassador) {
      try {
        const { processVenueApprovalReward } = require('../utils/ambassadorRewardHelper');
        await processVenueApprovalReward(venue._id);
      } catch (rewardErr) {
        console.error('[AMBASSADOR] Error processing listing reward:', rewardErr.message);
      }
    }
    
    // Send approval email
    try {
      if (venue.owner?.email) {
        await sendVenueApprovalEmail(venue.owner.email, venue.businessName);
      }
    } catch (emailError) {
      console.error('[EMAIL] Failed to send venue approval email:', emailError.message);
    }
    
    res.json({
      success: true,
      message: 'Venue approved successfully',
      venue
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Reject venue
// @route   PUT /api/admin/venues/:id/reject
exports.rejectVenue = async (req, res) => {
  const clientIp = extractClientIp(req);
  try {
    const { reason } = req.body;
    
    const venue = await Venue.findById(req.params.id).populate('owner');
    
    if (!venue) {
      return res.status(404).json({
        success: false,
        message: 'Venue not found'
      });
    }
    
    const previousState = { status: venue.status, isActive: venue.isActive };
    venue.status = 'rejected';
    venue.rejectionReason = reason;
    if (!venue.rejectionHistory) venue.rejectionHistory = [];
    venue.rejectionHistory.push({ reason, rejectedAt: new Date(), rejectedBy: req.user?.id });

    if (!venue.statusHistory) venue.statusHistory = [];
    venue.statusHistory.push({
      action: 'VENUE_REJECTED',
      status: 'rejected',
      isActive: venue.isActive,
      reason: reason || 'Rejected by administrator',
      changedBy: {
        userId: req.user._id,
        name: req.user.name,
        email: req.user.email,
        role: req.user.role
      },
      ipAddress: clientIp,
      timestamp: new Date()
    });

    if (venue.termsAccepted === undefined || venue.termsAccepted === null) {
      venue.termsAccepted = true;
    }

    await venue.save();

    logStatusChange(req, {
      category: 'VENUE',
      action: 'VENUE_REJECTED',
      status: 'SUCCESS',
      targetType: 'Venue',
      targetId: venue._id,
      targetName: venue.businessName,
      previousState,
      newState: { status: 'rejected', rejectionReason: reason },
      reason: reason || 'Rejected by administrator'
    });
    
    // Send rejection email
    try {
      if (venue.owner?.email) {
        await sendVenueRejectionEmail(venue.owner.email, venue.businessName, reason);
      }
    } catch (emailError) {
      console.error('[EMAIL] Failed to send venue rejection email:', emailError.message);
    }
    
    res.json({
      success: true,
      message: 'Venue rejected',
      venue
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Suspend venue
// @route   PUT /api/admin/venues/:id/suspend
exports.suspendVenue = async (req, res) => {
  const clientIp = extractClientIp(req);
  try {
    const { reason } = req.body;
    
    const venue = await Venue.findById(req.params.id);
    
    if (!venue) {
      return res.status(404).json({
        success: false,
        message: 'Venue not found'
      });
    }
    
    const previousState = { status: venue.status, isActive: venue.isActive };
    venue.status = 'suspended';
    venue.suspensionReason = reason;

    if (!venue.statusHistory) venue.statusHistory = [];
    venue.statusHistory.push({
      action: 'VENUE_SUSPENDED',
      status: 'suspended',
      isActive: venue.isActive,
      reason: reason || 'Suspended by administrator',
      changedBy: {
        userId: req.user._id,
        name: req.user.name,
        email: req.user.email,
        role: req.user.role
      },
      ipAddress: clientIp,
      timestamp: new Date()
    });

    if (venue.termsAccepted === undefined || venue.termsAccepted === null) {
      venue.termsAccepted = true;
    }

    await venue.save();

    logStatusChange(req, {
      category: 'VENUE',
      action: 'VENUE_SUSPENDED',
      status: 'SUCCESS',
      targetType: 'Venue',
      targetId: venue._id,
      targetName: venue.businessName,
      previousState,
      newState: { status: 'suspended', suspensionReason: reason },
      reason: reason || 'Suspended by administrator'
    });
    
    res.json({
      success: true,
      message: 'Venue suspended',
      venue
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Activate/Reactivate venue (unsuspend)
// @route   PUT /api/admin/venues/:id/activate
exports.activateVenue = async (req, res) => {
  const clientIp = extractClientIp(req);
  try {
    const venue = await Venue.findById(req.params.id);
    
    if (!venue) {
      return res.status(404).json({
        success: false,
        message: 'Venue not found'
      });
    }
    
    const previousState = { status: venue.status, isActive: venue.isActive };
    venue.status = 'approved';
    venue.suspensionReason = undefined; // Clear suspension reason

    if (!venue.statusHistory) venue.statusHistory = [];
    venue.statusHistory.push({
      action: 'VENUE_ACTIVATED',
      status: 'approved',
      isActive: venue.isActive,
      reason: 'Activated / unsuspended by administrator',
      changedBy: {
        userId: req.user._id,
        name: req.user.name,
        email: req.user.email,
        role: req.user.role
      },
      ipAddress: clientIp,
      timestamp: new Date()
    });

    if (venue.termsAccepted === undefined || venue.termsAccepted === null) {
      venue.termsAccepted = true;
    }

    await venue.save();

    logStatusChange(req, {
      category: 'VENUE',
      action: 'VENUE_ACTIVATED',
      status: 'SUCCESS',
      targetType: 'Venue',
      targetId: venue._id,
      targetName: venue.businessName,
      previousState,
      newState: { status: 'approved' },
      reason: 'Activated / unsuspended by administrator'
    });

    // If venue was listed by an ambassador, process listing reward
    if (venue.ambassador) {
      try {
        const { processVenueApprovalReward } = require('../utils/ambassadorRewardHelper');
        await processVenueApprovalReward(venue._id);
      } catch (rewardErr) {
        console.error('[AMBASSADOR] Error processing listing reward on activate:', rewardErr.message);
      }
    }
    
    res.json({
      success: true,
      message: 'Venue activated successfully',
      venue
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Update venue status (approve, reject, suspend, pending, resubmitted) with reason
// @route   PUT /api/admin/venues/:id/status
exports.updateVenueStatus = async (req, res) => {
  const clientIp = extractClientIp(req);
  try {
    const { status, reason } = req.body;
    const validStatuses = ['approved', 'rejected', 'suspended', 'pending', 'resubmitted'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ success: false, message: `Invalid status. Allowed: ${validStatuses.join(', ')}` });
    }

    const venue = await Venue.findById(req.params.id).populate('owner');
    if (!venue) {
      return res.status(404).json({ success: false, message: 'Venue not found' });
    }

    const previousStatus = venue.status;
    const previousState = { status: venue.status, isActive: venue.isActive };
    venue.status = status;

    if (status === 'approved') {
      venue.rejectionReason = undefined;
      venue.suspensionReason = undefined;
      venue.statusReason = undefined;
      venue.verificationTimeline = venue.verificationTimeline || {};
      venue.verificationTimeline.listingActivation = venue.verificationTimeline.listingActivation || new Date();

      try {
        if (venue.owner?.email) {
          await sendVenueApprovalEmail(venue.owner.email, venue.businessName);
        }
      } catch (e) {
        console.error('[EMAIL] Failed to send venue approval email:', e.message);
      }
    } else if (status === 'rejected') {
      venue.rejectionReason = reason || '';
      venue.statusReason = reason || '';
      if (!venue.rejectionHistory) venue.rejectionHistory = [];
      venue.rejectionHistory.push({ reason: reason || '', rejectedAt: new Date(), rejectedBy: req.user?.id });

      try {
        if (venue.owner?.email) {
          await sendVenueRejectionEmail(venue.owner.email, venue.businessName, reason || 'Venue does not meet requirements');
        }
      } catch (e) {
        console.error('[EMAIL] Failed to send venue rejection email:', e.message);
      }
    } else if (status === 'suspended') {
      venue.suspensionReason = reason || '';
      venue.statusReason = reason || '';
    } else {
      venue.statusReason = reason || '';
    }

    if (!venue.statusHistory) venue.statusHistory = [];
    venue.statusHistory.push({
      action: `VENUE_STATUS_${status.toUpperCase()}`,
      status,
      isActive: venue.isActive,
      reason: reason || `Status changed to ${status}`,
      changedBy: {
        userId: req.user._id,
        name: req.user.name,
        email: req.user.email,
        role: req.user.role
      },
      ipAddress: clientIp,
      timestamp: new Date()
    });

    if (venue.termsAccepted === undefined || venue.termsAccepted === null) {
      venue.termsAccepted = true;
    }

    await venue.save();

    if (venue.ambassador && venue.status === 'approved') {
      try {
        const { processVenueApprovalReward } = require('../utils/ambassadorRewardHelper');
        await processVenueApprovalReward(venue._id);
      } catch (rewardErr) {
        console.error('[AMBASSADOR] Error processing listing reward:', rewardErr.message);
      }
    }

    logStatusChange(req, {
      category: 'VENUE',
      action: `VENUE_STATUS_${status.toUpperCase()}`,
      status: 'SUCCESS',
      targetType: 'Venue',
      targetId: venue._id,
      targetName: venue.businessName,
      previousState,
      newState: { status: venue.status, isActive: venue.isActive, reason },
      reason: reason || `Status changed to ${status}`
    });

    res.json({
      success: true,
      message: `Venue status updated to ${status} successfully`,
      venue
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Toggle or update Stop Booking status for a venue
// @route   PUT /api/admin/venues/:id/booking-status
exports.updateVenueBookingStatus = async (req, res) => {
  const clientIp = extractClientIp(req);
  try {
    const { isBookingStopped, stopBookingReason } = req.body;
    const venue = await Venue.findById(req.params.id);
    if (!venue) {
      return res.status(404).json({ success: false, message: 'Venue not found' });
    }

    const previousState = { isBookingStopped: venue.isBookingStopped, stopBookingReason: venue.stopBookingReason };
    const stopped = Boolean(isBookingStopped);
    venue.isBookingStopped = stopped;
    venue.stopBookingReason = stopped ? (stopBookingReason || 'Bookings temporarily stopped by administration') : '';
    venue.stoppedBookingAt = stopped ? new Date() : null;

    if (!venue.statusHistory) venue.statusHistory = [];
    venue.statusHistory.push({
      action: stopped ? 'VENUE_BOOKING_STOPPED' : 'VENUE_BOOKING_RESUMED',
      status: venue.status,
      isActive: venue.isActive,
      isBookingStopped: stopped,
      reason: venue.stopBookingReason,
      changedBy: {
        userId: req.user._id,
        name: req.user.name,
        email: req.user.email,
        role: req.user.role
      },
      ipAddress: clientIp,
      timestamp: new Date()
    });

    if (venue.termsAccepted === undefined || venue.termsAccepted === null) {
      venue.termsAccepted = true;
    }

    await venue.save();

    logStatusChange(req, {
      category: 'VENUE',
      action: stopped ? 'VENUE_BOOKING_STOPPED' : 'VENUE_BOOKING_RESUMED',
      status: 'SUCCESS',
      targetType: 'Venue',
      targetId: venue._id,
      targetName: venue.businessName,
      previousState,
      newState: { isBookingStopped: stopped, stopBookingReason: venue.stopBookingReason },
      reason: venue.stopBookingReason
    });

    res.json({
      success: true,
      message: stopped ? 'Venue bookings have been stopped successfully 🚫' : 'Venue bookings are now allowed / active ✅',
      venue
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Update venue custom settings (GST, Platform Fee, Commission)
// @route   PUT /api/admin/venues/:id/settings
exports.updateVenueSettings = async (req, res) => {
  try {
    const { 
      customPlatformFee, 
      customGST, 
      customCommission 
    } = req.body;
    
    const venue = await Venue.findById(req.params.id);
    
    if (!venue) {
      return res.status(404).json({
        success: false,
        message: 'Venue not found'
      });
    }
    
    // Update custom settings
    if (customPlatformFee !== undefined) {
      venue.customPlatformFee = normalizeCustomPlatformFee(customPlatformFee);
    }
    if (customGST !== undefined) {
      venue.customGST = normalizeCustomGST(customGST);
    }
    if (customCommission !== undefined) {
      venue.customCommission = customCommission;
    }
    
    if (venue.termsAccepted === undefined || venue.termsAccepted === null) {
      venue.termsAccepted = true;
    }

    await venue.save();
    
    res.json({
      success: true,
      message: 'Venue settings updated successfully',
      venue
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Admin Quick Edit Venue
// @route   PUT /api/admin/venues/:id/quick-edit
exports.adminQuickEditVenue = async (req, res) => {
  try {
    const venue = await Venue.findById(req.params.id);
    if (!venue) {
      return res.status(404).json({ success: false, message: 'Venue not found' });
    }

    const {
      businessName,
      description,
      areaSqft,
      capacity,
      foodType,
      venueType,
      yearEstablished,
      floor,
      seatingArrangements,
      servicesAvailable,
      rulesAndPolicies,
      cancellationPolicy,
      taxSettings,
      socialLinks,
      status,
      rejectionReason,
      suspensionReason,
      statusReason,
      isBookingStopped,
      stopBookingReason,
      location,
      pricing,
      availability,
      amenities,
      catering,
      cateringFacility,
      additionalFacilities,
      customPlatformFee,
      customGST,
      customCommission,
      ownerInfo,
      documents,
      images,
      bankDetails
    } = req.body;

    // Basic details
    if (businessName !== undefined) venue.businessName = businessName;
    if (description !== undefined) venue.description = description;
    if (areaSqft !== undefined) venue.areaSqft = Number(areaSqft) || 0;
    if (capacity !== undefined) venue.capacity = capacity;
    if (foodType !== undefined) venue.foodType = foodType;
    if (yearEstablished !== undefined) venue.yearEstablished = yearEstablished;
    if (floor !== undefined) venue.floor = floor;
    if (seatingArrangements !== undefined) venue.seatingArrangements = seatingArrangements;
    if (servicesAvailable !== undefined) venue.servicesAvailable = servicesAvailable;
    if (rulesAndPolicies !== undefined) venue.rulesAndPolicies = rulesAndPolicies;
    if (cancellationPolicy !== undefined) venue.cancellationPolicy = cancellationPolicy;
    if (taxSettings && typeof taxSettings === 'object') {
      const rawType = String(taxSettings.taxType || taxSettings.gstType || '').trim();
      const mappedType =
        rawType === 'Not Applicable' ? 'GST Not Applicable'
        : rawType === 'Included (Inclusive)' ? 'GST Included'
        : rawType === 'Extra (Exclusive)' ? 'GST Extra'
        : ['GST Included', 'GST Extra', 'GST Not Applicable'].includes(rawType) ? rawType
        : (venue.taxSettings?.taxType || 'GST Not Applicable');
      const nextRate = mappedType === 'GST Not Applicable'
        ? 0
        : (taxSettings.gstRate !== undefined && taxSettings.gstRate !== '' ? Number(taxSettings.gstRate) || 0 : (venue.taxSettings?.gstRate ?? 18));
      venue.taxSettings = {
        taxType: mappedType,
        gstRate: nextRate,
        gstin: (taxSettings.gstin !== undefined ? String(taxSettings.gstin).trim().toUpperCase() : (venue.taxSettings?.gstin || ''))
      };
    }
    if (socialLinks !== undefined) venue.socialLinks = socialLinks;

    if (venueType !== undefined || req.body.venueTypeIds !== undefined) {
      const resolved = await resolveVenueTypes({
        venueType,
        venueTypeIds: req.body.venueTypeIds
      });
      if (resolved) {
        venue.venueType = resolved.venueType;
        venue.venueTypeIds = resolved.venueTypeIds;
      } else {
        venue.venueType = Array.isArray(venueType) ? venueType : [venueType].filter(Boolean);
      }
    }
    if (status !== undefined) venue.status = status;
    if (rejectionReason !== undefined) venue.rejectionReason = rejectionReason;
    if (suspensionReason !== undefined) venue.suspensionReason = suspensionReason;
    if (statusReason !== undefined) venue.statusReason = statusReason;
    if (isBookingStopped !== undefined) {
      venue.isBookingStopped = Boolean(isBookingStopped);
      venue.stoppedBookingAt = venue.isBookingStopped ? new Date() : null;
    }
    if (stopBookingReason !== undefined) venue.stopBookingReason = stopBookingReason;

    // Location
    if (location && typeof location === 'object') {
      if (!venue.location) venue.location = {};
      if (location.address !== undefined) venue.location.address = location.address;
      if (location.landmark !== undefined) venue.location.landmark = location.landmark;
      if (location.city !== undefined) venue.location.city = location.city;
      if (location.state !== undefined) venue.location.state = location.state;
      if (location.stateCode !== undefined) venue.location.stateCode = location.stateCode;
      if (location.pincode !== undefined) venue.location.pincode = location.pincode;
      if (location.area !== undefined) venue.location.area = location.area;
      if (location.village !== undefined) venue.location.village = location.village;
      if (location.googleMapLink !== undefined) venue.location.googleMapLink = location.googleMapLink;
      if (location.nearestMetro !== undefined) venue.location.nearestMetro = location.nearestMetro;
      if (location.nearestBusStop !== undefined) venue.location.nearestBusStop = location.nearestBusStop;
      if (location.nearestRailway !== undefined) venue.location.nearestRailway = location.nearestRailway;
      if (location.nearestBusAuto !== undefined) venue.location.nearestBusAuto = location.nearestBusAuto;
      if (location.nearestMetroTrain !== undefined) venue.location.nearestMetroTrain = location.nearestMetroTrain;
      if (location.parkingDetails !== undefined) {
        const pd = location.parkingDetails;
        venue.location.parkingDetails = {
          type: pd.type || 'None',
          carsCapacity: Number(pd.carsCapacity || pd.cars?.capacity || 0),
          twoWheelerCapacity: Number(pd.twoWheelerCapacity || pd.twoWheelers?.capacity || 0),
          carCharges: Number(pd.carCharges || pd.cars?.chargePerVehicle || 0),
          twoWheelerCharges: Number(pd.twoWheelerCharges || pd.twoWheelers?.chargePerVehicle || 0),
          valetAvailable: Boolean(pd.valetAvailable || pd.valetParking)
        };
      }
    }

    // Pricing
    if (pricing && typeof pricing === 'object') {
      if (!venue.pricing) venue.pricing = {};
      if (pricing.perHour) {
        if (!venue.pricing.perHour) venue.pricing.perHour = {};
        if (pricing.perHour.weekday !== undefined) venue.pricing.perHour.weekday = Number(pricing.perHour.weekday) || 0;
        if (pricing.perHour.weekend !== undefined) venue.pricing.perHour.weekend = Number(pricing.perHour.weekend) || 0;
      }
      if (pricing.halfDay) {
        if (!venue.pricing.halfDay) venue.pricing.halfDay = {};
        if (pricing.halfDay.weekday !== undefined) venue.pricing.halfDay.weekday = Number(pricing.halfDay.weekday) || 0;
        if (pricing.halfDay.weekend !== undefined) venue.pricing.halfDay.weekend = Number(pricing.halfDay.weekend) || 0;
      }
      if (pricing.fullDay) {
        if (!venue.pricing.fullDay) venue.pricing.fullDay = {};
        if (pricing.fullDay.weekday !== undefined) venue.pricing.fullDay.weekday = Number(pricing.fullDay.weekday) || 0;
        if (pricing.fullDay.weekend !== undefined) venue.pricing.fullDay.weekend = Number(pricing.fullDay.weekend) || 0;
      }
      if (pricing.extraHourRate) {
        if (!venue.pricing.extraHourRate) venue.pricing.extraHourRate = {};
        if (pricing.extraHourRate.weekday !== undefined) venue.pricing.extraHourRate.weekday = Number(pricing.extraHourRate.weekday) || 0;
        if (pricing.extraHourRate.weekend !== undefined) venue.pricing.extraHourRate.weekend = Number(pricing.extraHourRate.weekend) || 0;
      }
      if (pricing.enabledOptions) {
        venue.pricing.enabledOptions = { ...venue.pricing.enabledOptions, ...pricing.enabledOptions };
      }
      if (pricing.advanceBookingRule !== undefined) venue.pricing.advanceBookingRule = pricing.advanceBookingRule;
      if (pricing.confirmationHours !== undefined) venue.pricing.confirmationHours = Number(pricing.confirmationHours) || 3;
      if (pricing.availableDays !== undefined) venue.pricing.availableDays = pricing.availableDays;
      if (pricing.selectedPricingModels !== undefined) venue.pricing.selectedPricingModels = pricing.selectedPricingModels;
      if (pricing.onlyRent !== undefined) venue.pricing.onlyRent = pricing.onlyRent;
      if (pricing.rentWithAmenities !== undefined) venue.pricing.rentWithAmenities = pricing.rentWithAmenities;
      if (pricing.perPax !== undefined) venue.pricing.perPax = pricing.perPax;
      if (pricing.customPricing !== undefined) venue.pricing.customPricing = pricing.customPricing;
      if (pricing.package !== undefined) venue.pricing.package = pricing.package;
      if (!pricing.perHour && !pricing.halfDay && !pricing.fullDay) {
        const { syncPricingLegacyRates } = require('../utils/venueSyncHelper');
        syncPricingLegacyRates(venue.pricing, { overwriteExisting: true });
      } else {
        const { syncPricingLegacyRates } = require('../utils/venueSyncHelper');
        syncPricingLegacyRates(venue.pricing, { overwriteExisting: false });
      }
    }

    // Availability
    if (availability && typeof availability === 'object') {
      if (!venue.availability) venue.availability = {};
      if (availability.openingTime !== undefined) venue.availability.openingTime = availability.openingTime;
      if (availability.closingTime !== undefined) venue.availability.closingTime = availability.closingTime;
      if (availability.advanceBookingRule !== undefined) venue.availability.advanceBookingRule = availability.advanceBookingRule;
      if (availability.confirmationHours !== undefined) venue.availability.confirmationHours = Number(availability.confirmationHours) || 3;
      if (availability.availableDays !== undefined) venue.availability.availableDays = availability.availableDays;
      if (availability.onlineBookingSchedule) {
        venue.availability.onlineBookingSchedule = {
          ...venue.availability.onlineBookingSchedule,
          ...availability.onlineBookingSchedule
        };
      }
    }

    // Amenities
    if (amenities && typeof amenities === 'object') {
      if (!venue.amenities) venue.amenities = {};
      if (amenities.basic !== undefined) venue.amenities.basic = amenities.basic;
      if (amenities.additional !== undefined) venue.amenities.additional = amenities.additional;
      if (amenities.features !== undefined) venue.amenities.features = amenities.features;
      if (amenities.beverages !== undefined) venue.amenities.beverages = amenities.beverages;
      if (amenities.refreshmentFood !== undefined) venue.amenities.refreshmentFood = amenities.refreshmentFood;
      if (amenities.lunchThalis !== undefined) {
        if (Array.isArray(amenities.lunchThalis)) {
          // Keep only items that have thaliType or valid category structure
          venue.amenities.lunchThalis = amenities.lunchThalis.filter(t => t && (t.thaliType || t.name));
        } else {
          venue.amenities.lunchThalis = [];
        }
      }
      if (amenities.kitchenAccess !== undefined) venue.amenities.kitchenAccess = amenities.kitchenAccess;
      if (amenities.diningArea !== undefined) venue.amenities.diningArea = amenities.diningArea;
    }

    // Catering / Catering Facility
    if (cateringFacility !== undefined) {
      venue.cateringFacility = cateringFacility;
    } else if (catering !== undefined) {
      venue.cateringFacility = catering;
    }

    // Additional Facilities
    if (additionalFacilities !== undefined) venue.additionalFacilities = additionalFacilities;

    // Custom Fee & GST
    if (customPlatformFee !== undefined) {
      venue.customPlatformFee = normalizeCustomPlatformFee(customPlatformFee);
    }
    if (customGST !== undefined) {
      venue.customGST = normalizeCustomGST(customGST);
    }
    if (customCommission !== undefined) {
      venue.customCommission = customCommission;
    }

    // Owner Info & Authorised Person
    if (ownerInfo && typeof ownerInfo === 'object') {
      if (!venue.ownerInfo) venue.ownerInfo = {};
      if (ownerInfo.fullName !== undefined) venue.ownerInfo.fullName = ownerInfo.fullName;
      if (ownerInfo.email !== undefined) venue.ownerInfo.email = ownerInfo.email;
      if (ownerInfo.mobile !== undefined) venue.ownerInfo.mobile = ownerInfo.mobile;
      if (ownerInfo.alternatePhone !== undefined) venue.ownerInfo.alternatePhone = ownerInfo.alternatePhone;
      if (ownerInfo.role !== undefined) venue.ownerInfo.role = ownerInfo.role;
      if (ownerInfo.hasGST !== undefined) venue.ownerInfo.hasGST = ownerInfo.hasGST;
      if (ownerInfo.gstNumber !== undefined) venue.ownerInfo.gstNumber = ownerInfo.gstNumber;
      if (ownerInfo.authorisedPerson) {
        const ap = ownerInfo.authorisedPerson;
        venue.ownerInfo.authorisedPerson = {
          ...venue.ownerInfo.authorisedPerson,
          ...ap,
          name: ap.name || ap.fullName || venue.ownerInfo?.authorisedPerson?.name || '',
          fullName: ap.fullName || ap.name || venue.ownerInfo?.authorisedPerson?.fullName || '',
          phone: ap.phone || ap.mobile || venue.ownerInfo?.authorisedPerson?.phone || '',
          mobile: ap.mobile || ap.phone || venue.ownerInfo?.authorisedPerson?.mobile || '',
          alternatePhone: ap.alternatePhone !== undefined ? ap.alternatePhone : (venue.ownerInfo?.authorisedPerson?.alternatePhone || ''),
          designation: ap.designation || ap.role || venue.ownerInfo?.authorisedPerson?.designation || '',
        };
      }

      // Sync owner details with linked User account
      if (venue.owner && (ownerInfo.fullName || ownerInfo.mobile || ownerInfo.email)) {
        try {
          const User = require('../models/User');
          const userUpdates = {};
          if (ownerInfo.fullName) userUpdates.name = ownerInfo.fullName.trim();
          if (ownerInfo.mobile) userUpdates.phone = ownerInfo.mobile.trim();
          if (ownerInfo.email) userUpdates.email = ownerInfo.email.trim().toLowerCase();
          if (Object.keys(userUpdates).length > 0) {
            await User.findByIdAndUpdate(venue.owner, userUpdates);
          }
        } catch (syncErr) {
          console.warn('Could not sync linked User account for owner:', syncErr.message);
        }
      }
    }

    // Documents
    if (documents && typeof documents === 'object') {
      if (!venue.documents) venue.documents = {};
      if (documents.idProof) {
        venue.documents.idProof = {
          ...venue.documents.idProof,
          ...documents.idProof,
          number: documents.idProof.number || documents.idProof.aadhaarNumber || venue.documents?.idProof?.number || '',
          aadhaarNumber: documents.idProof.aadhaarNumber || documents.idProof.number || venue.documents?.idProof?.aadhaarNumber || '',
          aadhaarFrontUrl: documents.idProof.aadhaarFrontUrl || documents.idProof.frontUrl || venue.documents?.idProof?.aadhaarFrontUrl || '',
          aadhaarBackUrl: documents.idProof.aadhaarBackUrl || documents.idProof.backUrl || venue.documents?.idProof?.aadhaarBackUrl || '',
          panNumber: documents.idProof.panNumber || venue.documents?.idProof?.panNumber || '',
          panUrl: documents.idProof.panUrl || venue.documents?.idProof?.panUrl || ''
        };
      }
      if (documents.businessProof) {
        venue.documents.businessProof = {
          ...venue.documents.businessProof,
          ...documents.businessProof,
          type: documents.businessProof.type || venue.documents?.businessProof?.type || '',
          documentUrl: documents.businessProof.documentUrl || documents.businessProof.url || venue.documents?.businessProof?.documentUrl || '',
          otherSpecify: documents.businessProof.otherSpecify !== undefined ? documents.businessProof.otherSpecify : (venue.documents?.businessProof?.otherSpecify || '')
        };
      }
      if (documents.propertyProof) {
        venue.documents.propertyProof = {
          ...venue.documents.propertyProof,
          ...documents.propertyProof
        };
      }
      if (documents.applicableCertificates) {
        venue.documents.applicableCertificates = {
          ...venue.documents.applicableCertificates,
          ...documents.applicableCertificates
        };
      }
      if (documents.selfieUrl !== undefined) {
        venue.documents.selfieUrl = documents.selfieUrl;
      }
      if (documents.fireNOC) {
        venue.documents.fireNOC = {
          ...venue.documents.fireNOC,
          ...documents.fireNOC
        };
      }
      if (documents.fssai) {
        venue.documents.fssai = {
          ...venue.documents.fssai,
          ...documents.fssai
        };
      }
      if (documents.gstCertificate || documents.gstDocUrl) {
        venue.documents.gstDocUrl = documents.gstDocUrl || documents.gstCertificate?.url || venue.documents?.gstDocUrl || '';
      }
    }

    // Images
    if (images !== undefined && Array.isArray(images)) {
      venue.images = images.map(img => ({
        url: typeof img === 'string' ? img : img.url,
        category: typeof img === 'string' ? 'Exterior' : (img.category || 'Exterior'),
        isFeatured: typeof img === 'string' ? false : Boolean(img.isFeatured),
        uploadedAt: (typeof img === 'object' && img.uploadedAt) ? img.uploadedAt : new Date()
      }));
    }

    // Bank Details
    if (bankDetails && typeof bankDetails === 'object') {
      if (!venue.bankDetails) venue.bankDetails = {};
      if (bankDetails.accountHolderName !== undefined) venue.bankDetails.accountHolderName = bankDetails.accountHolderName;
      if (bankDetails.accountNumber !== undefined) {
        if (bankDetails.accountNumber && !bankDetails.accountNumber.startsWith('U2FsdGVk')) {
          venue.bankDetails.accountNumber = encrypt(bankDetails.accountNumber);
        } else {
          venue.bankDetails.accountNumber = bankDetails.accountNumber;
        }
      }
      if (bankDetails.ifscCode !== undefined) venue.bankDetails.ifscCode = bankDetails.ifscCode;
      if (bankDetails.bankName !== undefined) venue.bankDetails.bankName = bankDetails.bankName;
      if (bankDetails.branchName !== undefined) venue.bankDetails.branchName = bankDetails.branchName;
      if (bankDetails.accountType !== undefined) venue.bankDetails.accountType = bankDetails.accountType;
      if (bankDetails.bankProofUrl !== undefined) venue.bankDetails.bankProofUrl = bankDetails.bankProofUrl;
    }

    if (venue.termsAccepted === undefined || venue.termsAccepted === null) {
      venue.termsAccepted = true;
    }

    await venue.save();
    memoryCache.delByPrefix('venues:');

    if (venue.ambassador && venue.status === 'approved') {
      try {
        const { processVenueApprovalReward } = require('../utils/ambassadorRewardHelper');
        await processVenueApprovalReward(venue._id);
      } catch (rewardErr) {
        console.error('[AMBASSADOR] Error checking reward eligibility on admin quick-edit:', rewardErr.message);
      }
    }

    const { safeDecryptBankDetails } = require('../utils/encryption');
    const venueObj = venue.toObject ? venue.toObject() : { ...venue };
    if (venueObj.bankDetails) venueObj.bankDetails = safeDecryptBankDetails(venueObj.bankDetails);

    res.json({
      success: true,
      message: 'Venue details updated successfully! ✅',
      venue: venueObj
    });
  } catch (error) {
    console.error('Admin quick edit venue error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get commission settings
// @route   GET /api/admin/commission
// DEPRECATED: Commission feature is disabled
exports.getCommissionSettings = async (req, res) => {
  try {
    res.json({
      success: true,
      message: 'Commission feature disabled. Owners/vendors receive full amount minus platform fee.',
      settings: {
        commissionRate: 0
      },
      stats: {
        totalCommission: 0,
        totalBookings: 0,
        averageCommission: 0
      }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Update commission rate
// @route   PUT /api/admin/commission
// DEPRECATED: Commission feature is disabled
exports.updateCommissionRate = async (req, res) => {
  try {
    res.json({
      success: true,
      message: 'Commission feature is disabled. Rate is fixed at 0%.',
      settings: { commissionRate: 0 }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Get platform settings (GST, Platform Fee & Commission)
// @route   GET /api/admin/platform-settings
exports.getPlatformSettings = async (req, res) => {
  try {
    const PlatformSettings = require('../models/PlatformSettings');
    
    // Get current settings (only one document)
    const settings = await PlatformSettings.getSettings();
    
    const settingsObj = settings.toObject();
    const platformFeeValue = settingsObj.platformFeeValue ?? settingsObj.platformFeePercentage ?? 5;
    settingsObj.platformFeeType = settingsObj.platformFeeType || 'percentage';
    settingsObj.platformFeeValue = platformFeeValue;
    settingsObj.platformFeePercentage = settingsObj.platformFeeType === 'percentage' ? platformFeeValue : 0;
    if (!settingsObj.venueCostSlabs || settingsObj.venueCostSlabs.length === 0) {
      settingsObj.venueCostSlabs = PlatformSettings.DEFAULT_VENUE_COST_SLABS;
    }
    if (!settingsObj.venueOwnerCostSlabs || settingsObj.venueOwnerCostSlabs.length === 0) {
      settingsObj.venueOwnerCostSlabs = PlatformSettings.DEFAULT_VENUE_OWNER_COST_SLABS;
    }
    if (!settingsObj.serviceCostSlabs || settingsObj.serviceCostSlabs.length === 0) {
      settingsObj.serviceCostSlabs = PlatformSettings.DEFAULT_SERVICE_COST_SLABS;
    }
    if (!settingsObj.serviceVendorCostSlabs || settingsObj.serviceVendorCostSlabs.length === 0) {
      settingsObj.serviceVendorCostSlabs = PlatformSettings.DEFAULT_SERVICE_VENDOR_COST_SLABS;
    }
    
    res.json({
      success: true,
      settings: settingsObj
    });
  } catch (error) {
    console.error('Platform settings fetch error:', error);
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Update platform settings (GST, Platform Fee & Commission)
// @route   PUT /api/admin/platform-settings
exports.updatePlatformSettings = async (req, res) => {
  try {
    const PlatformSettings = require('../models/PlatformSettings');
    const { uploadToStorage } = require('../config/storage');
    const { 
      gstRate, platformFeeType, platformFeeValue, platformFeePercentage,
      venueCGST, venueSGST, venueHSN, platformCGST, platformSGST,
      venueCostSlabsEnabled, venueOwnerCostSlabsEnabled,
      venueCostSlabs, venueOwnerCostSlabs, venueCustomMultiplierRule,
      // Service fields
      serviceCGST, serviceSGST, serviceHSN, servicePlatformFee, servicePlatformCGST, servicePlatformSGST, serviceCategoryRates,
      serviceCostSlabsEnabled, serviceVendorCostSlabsEnabled,
      serviceCostSlabs, serviceVendorCostSlabs, serviceCustomMultiplierRule
    } = req.body;
    const parseBoolFlag = (v) => v === true || v === 'true';
    
    const feeValue = platformFeeValue !== undefined ? platformFeeValue : platformFeePercentage;
    let settings = await PlatformSettings.findOne();
    const pickSettingsSnapshot = (s) => (s ? {
      venueCostSlabsEnabled: s.venueCostSlabsEnabled,
      venueCostSlabs: s.venueCostSlabs,
      venueOwnerCostSlabsEnabled: s.venueOwnerCostSlabsEnabled,
      venueOwnerCostSlabs: s.venueOwnerCostSlabs,
      serviceCostSlabsEnabled: s.serviceCostSlabsEnabled,
      serviceCostSlabs: s.serviceCostSlabs,
      serviceVendorCostSlabsEnabled: s.serviceVendorCostSlabsEnabled,
      serviceVendorCostSlabs: s.serviceVendorCostSlabs,
      platformFeeValue: s.platformFeeValue,
      servicePlatformFee: s.servicePlatformFee
    } : null);
    const prevSnapshot = pickSettingsSnapshot(settings);
    
    if (settings) {
      settings.gstRate = gstRate !== undefined ? gstRate : settings.gstRate;
      settings.platformFeeType = platformFeeType || settings.platformFeeType;
      settings.platformFeeValue = feeValue !== undefined ? feeValue : settings.platformFeeValue;
      settings.platformFeePercentage = (settings.platformFeeType === 'percentage' && feeValue !== undefined)
        ? feeValue
        : settings.platformFeePercentage;
      settings.venueCGST = venueCGST !== undefined ? venueCGST : settings.venueCGST;
      settings.venueSGST = venueSGST !== undefined ? venueSGST : settings.venueSGST;
      settings.venueHSN = venueHSN !== undefined ? venueHSN : settings.venueHSN;
      settings.platformCGST = platformCGST !== undefined ? platformCGST : settings.platformCGST;
      settings.platformSGST = platformSGST !== undefined ? platformSGST : settings.platformSGST;
      // Service settings
      if (serviceCGST !== undefined) settings.serviceCGST = serviceCGST;
      if (serviceSGST !== undefined) settings.serviceSGST = serviceSGST;
      if (serviceHSN !== undefined) settings.serviceHSN = serviceHSN;
      if (servicePlatformFee !== undefined) settings.servicePlatformFee = servicePlatformFee;
      if (servicePlatformCGST !== undefined) settings.servicePlatformCGST = servicePlatformCGST;
      if (servicePlatformSGST !== undefined) settings.servicePlatformSGST = servicePlatformSGST;
      if (serviceCategoryRates !== undefined) settings.serviceCategoryRates = typeof serviceCategoryRates === 'string' ? JSON.parse(serviceCategoryRates) : serviceCategoryRates;
      if (venueCostSlabsEnabled !== undefined) settings.venueCostSlabsEnabled = parseBoolFlag(venueCostSlabsEnabled);
      if (venueOwnerCostSlabsEnabled !== undefined) settings.venueOwnerCostSlabsEnabled = parseBoolFlag(venueOwnerCostSlabsEnabled);
      if (venueCostSlabs !== undefined) settings.venueCostSlabs = typeof venueCostSlabs === 'string' ? JSON.parse(venueCostSlabs) : venueCostSlabs;
      if (venueOwnerCostSlabs !== undefined) settings.venueOwnerCostSlabs = typeof venueOwnerCostSlabs === 'string' ? JSON.parse(venueOwnerCostSlabs) : venueOwnerCostSlabs;
      if (venueCustomMultiplierRule !== undefined) settings.venueCustomMultiplierRule = typeof venueCustomMultiplierRule === 'string' ? JSON.parse(venueCustomMultiplierRule) : venueCustomMultiplierRule;
      if (serviceCostSlabsEnabled !== undefined) settings.serviceCostSlabsEnabled = parseBoolFlag(serviceCostSlabsEnabled);
      if (serviceVendorCostSlabsEnabled !== undefined) settings.serviceVendorCostSlabsEnabled = parseBoolFlag(serviceVendorCostSlabsEnabled);
      if (serviceCostSlabs !== undefined) settings.serviceCostSlabs = typeof serviceCostSlabs === 'string' ? JSON.parse(serviceCostSlabs) : serviceCostSlabs;
      if (serviceVendorCostSlabs !== undefined) settings.serviceVendorCostSlabs = typeof serviceVendorCostSlabs === 'string' ? JSON.parse(serviceVendorCostSlabs) : serviceVendorCostSlabs;
      if (serviceCustomMultiplierRule !== undefined) settings.serviceCustomMultiplierRule = typeof serviceCustomMultiplierRule === 'string' ? JSON.parse(serviceCustomMultiplierRule) : serviceCustomMultiplierRule;
      
      if (req.files) {
        if (req.files.gstInvoiceSignature?.[0]) {
          const result = await uploadToStorage(req.files.gstInvoiceSignature[0].buffer, 'signatures');
          settings.gstInvoiceSignature = result.secure_url;
        }
        if (req.files.platformInvoiceSignature?.[0]) {
          const result = await uploadToStorage(req.files.platformInvoiceSignature[0].buffer, 'signatures');
          settings.platformInvoiceSignature = result.secure_url;
        }
      }
      settings.updatedBy = req.user.id;
      await settings.save();
    } else {
      const newSettings = {
        gstRate: gstRate ?? 18, platformFeeType: platformFeeType || 'percentage',
        platformFeeValue: feeValue ?? 5,
        platformFeePercentage: (platformFeeType || 'percentage') === 'percentage' ? (feeValue ?? 5) : 0,
        venueCGST: venueCGST ?? 9, venueSGST: venueSGST ?? 9, venueHSN: venueHSN || '',
        platformCGST: platformCGST ?? 9, platformSGST: platformSGST ?? 9,
        serviceCGST: serviceCGST ?? 9, serviceSGST: serviceSGST ?? 9,
        serviceHSN: serviceHSN || '', servicePlatformFee: servicePlatformFee ?? 5,
        servicePlatformCGST: servicePlatformCGST ?? 9, servicePlatformSGST: servicePlatformSGST ?? 9,
        serviceCategoryRates: serviceCategoryRates ? (typeof serviceCategoryRates === 'string' ? JSON.parse(serviceCategoryRates) : serviceCategoryRates) : [],
        venueCostSlabsEnabled: venueCostSlabsEnabled !== undefined ? parseBoolFlag(venueCostSlabsEnabled) : true,
        venueOwnerCostSlabsEnabled: venueOwnerCostSlabsEnabled !== undefined ? parseBoolFlag(venueOwnerCostSlabsEnabled) : true,
        venueCostSlabs: venueCostSlabs ? (typeof venueCostSlabs === 'string' ? JSON.parse(venueCostSlabs) : venueCostSlabs) : PlatformSettings.DEFAULT_VENUE_COST_SLABS,
        venueOwnerCostSlabs: venueOwnerCostSlabs ? (typeof venueOwnerCostSlabs === 'string' ? JSON.parse(venueOwnerCostSlabs) : venueOwnerCostSlabs) : PlatformSettings.DEFAULT_VENUE_OWNER_COST_SLABS,
        venueCustomMultiplierRule: venueCustomMultiplierRule ? (typeof venueCustomMultiplierRule === 'string' ? JSON.parse(venueCustomMultiplierRule) : venueCustomMultiplierRule) : undefined,
        serviceCostSlabsEnabled: serviceCostSlabsEnabled !== undefined ? parseBoolFlag(serviceCostSlabsEnabled) : true,
        serviceVendorCostSlabsEnabled: serviceVendorCostSlabsEnabled !== undefined ? parseBoolFlag(serviceVendorCostSlabsEnabled) : true,
        serviceCostSlabs: serviceCostSlabs ? (typeof serviceCostSlabs === 'string' ? JSON.parse(serviceCostSlabs) : serviceCostSlabs) : PlatformSettings.DEFAULT_SERVICE_COST_SLABS,
        serviceVendorCostSlabs: serviceVendorCostSlabs ? (typeof serviceVendorCostSlabs === 'string' ? JSON.parse(serviceVendorCostSlabs) : serviceVendorCostSlabs) : PlatformSettings.DEFAULT_SERVICE_VENDOR_COST_SLABS,
        serviceCustomMultiplierRule: serviceCustomMultiplierRule ? (typeof serviceCustomMultiplierRule === 'string' ? JSON.parse(serviceCustomMultiplierRule) : serviceCustomMultiplierRule) : undefined,
        updatedBy: req.user.id
      };
      if (req.files) {
        if (req.files.gstInvoiceSignature?.[0]) {
          const result = await uploadToStorage(req.files.gstInvoiceSignature[0].buffer, 'signatures');
          newSettings.gstInvoiceSignature = result.secure_url;
        }
        if (req.files.platformInvoiceSignature?.[0]) {
          const result = await uploadToStorage(req.files.platformInvoiceSignature[0].buffer, 'signatures');
          newSettings.platformInvoiceSignature = result.secure_url;
        }
      }
      settings = await PlatformSettings.create(newSettings);
    }

    memoryCache.del('public:service-platform-settings');
    try {
      const AuditLog = require('../models/AuditLog');
      await AuditLog.create({
        category: 'SETTINGS',
        action: 'PLATFORM_SETTINGS_UPDATED',
        status: 'SUCCESS',
        performedBy: {
          userId: req.user?._id,
          name: req.user?.name || 'Admin',
          email: req.user?.email || '',
          role: req.user?.role || 'admin'
        },
        targetType: 'PlatformSettings',
        targetId: String(settings._id),
        targetName: 'Platform Fee & Commission Slabs',
        previousState: prevSnapshot,
        newState: pickSettingsSnapshot(settings),
        reason: String(req.body.auditNote || 'Updated Platform Fee / Commission Slabs via Platform Settings'),
        ipAddress: req.ip || '',
        requestPath: req.originalUrl || '',
        requestMethod: req.method || ''
      });
    } catch (auditErr) {
      console.warn('[PLATFORM_SETTINGS] Audit log write warning:', auditErr.message);
    }
    res.json({ success: true, message: 'Platform settings updated successfully', settings });
  } catch (error) {
    console.error('Platform settings update error:', error);
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Get earnings report
// @route   GET /api/admin/earnings
exports.getEarningsReport = async (req, res) => {
  try {
    const bookings = await Booking.find({ status: 'completed' });
    
    const totalRevenue = bookings.reduce((sum, booking) => sum + booking.amount, 0);
    const totalCommission = bookings.reduce((sum, booking) => sum + booking.commission, 0);
    const totalOwnerEarnings = bookings.reduce((sum, booking) => sum + booking.ownerEarnings, 0);
    
    res.json({
      success: true,
      report: {
        totalBookings: bookings.length,
        totalRevenue,
        totalCommission,
        totalOwnerEarnings
      }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Get dashboard stats
// @route   GET /api/admin/stats
exports.getDashboardStats = async (req, res) => {
  try {
    const QuotationDownload = require('../models/QuotationDownload');
    const ServiceBooking = require('../models/ServiceBooking');
    const VendorService = require('../models/VendorService');

    const totalVenues = await Venue.countDocuments();
    const pendingVenues = await Venue.countDocuments({ status: 'pending' });
    const approvedVenues = await Venue.countDocuments({ status: 'approved' });
    const rejectedVenues = await Venue.countDocuments({ status: 'rejected' });
    const suspendedVenues = await Venue.countDocuments({ status: 'suspended' });

    // Exclude admin/subadmin from user counts
    const nonAdminFilter = { role: { $nin: ['admin', 'subadmin'] } };
    const totalUsers = await User.countDocuments(nonAdminFilter);
    const totalOwners = await User.countDocuments({ role: 'owner' });
    const totalCustomers = await User.countDocuments({ role: 'customer' });

    const totalBookings = await Booking.countDocuments();
    const pendingBookings = await Booking.countDocuments({ status: 'pending' });
    const confirmedBookings = await Booking.countDocuments({ status: 'confirmed' });
    const completedBookings = await Booking.countDocuments({ status: 'completed' });
    const totalQuotationDownloads = await QuotationDownload.countDocuments();
    const totalServiceBookings = await ServiceBooking.countDocuments();
    const serviceBookingEnquiries = await ServiceBooking.countDocuments({ status: 'enquiry' });
    const pendingServiceBookings = await ServiceBooking.countDocuments({ status: 'pending' });
    const completedServiceBookings = await ServiceBooking.countDocuments({ status: 'completed' });

    // Vendor service stats
    const totalVendorServices = await VendorService.countDocuments();
    const pendingVendorServices = await VendorService.countDocuments({ status: 'pending' });
    const approvedVendorServices = await VendorService.countDocuments({ status: 'approved' });
    const totalVendors = await User.countDocuments({ role: 'vendor' });
    const cancelledBookings = await Booking.countDocuments({ status: 'cancelled' });
    const cancelledServiceBookings = await ServiceBooking.countDocuments({ status: 'cancelled' });
    const confirmedServiceBookings = await ServiceBooking.countDocuments({ status: 'confirmed' });
    const totalServiceQuotationDownloads = await (async () => {
      try {
        const ServiceQuotationDownload = require('../models/ServiceQuotationDownload');
        return await ServiceQuotationDownload.countDocuments();
      } catch { return 0; }
    })();

    const revenueData = await Booking.aggregate([
      { $match: { status: { $in: ['completed', 'confirmed'] } } },
      { $group: { _id: null, total: { $sum: '$amount' } } }
    ]);
    const totalRevenue = revenueData.length > 0 ? revenueData[0].total : 0;

    const OfflineBooking = require('../models/OfflineBooking');
    const [
      offlineTotal,
      offlineConfirmed,
      offlineTentative,
      offlineCompleted,
      offlineCancelled,
      offlineRevenueData,
      repeatOnlineAgg,
      uniqueOnlineAgg,
      allRecentOnlineBookings,
      allRecentOfflineBookings,
      allRecentServiceBookings
    ] = await Promise.all([
      OfflineBooking.countDocuments(),
      OfflineBooking.countDocuments({ bookingStatus: 'Confirmed' }),
      OfflineBooking.countDocuments({ bookingStatus: 'Tentative' }),
      OfflineBooking.countDocuments({ bookingStatus: 'Completed' }),
      OfflineBooking.countDocuments({ bookingStatus: 'Cancelled' }),
      OfflineBooking.aggregate([
        { $match: { bookingStatus: { $in: ['Confirmed', 'Completed'] } } },
        { $group: { _id: null, total: { $sum: '$totalAmount' } } }
      ]),
      Booking.aggregate([
        { $group: { _id: '$customer', count: { $sum: 1 } } },
        { $match: { _id: { $ne: null }, count: { $gt: 1 } } },
        { $count: 'repeatCount' }
      ]),
      Booking.aggregate([
        { $group: { _id: '$customer', count: { $sum: 1 } } },
        { $match: { _id: { $ne: null } } },
        { $count: 'uniqueCount' }
      ]),
      Booking.find({ createdAt: { $gte: new Date(new Date().setMonth(new Date().getMonth() - 5, 1)) } })
        .select('amount status createdAt bookingDate venue')
        .populate('venue', 'businessName location.city')
        .lean(),
      OfflineBooking.find({ createdAt: { $gte: new Date(new Date().setMonth(new Date().getMonth() - 5, 1)) } })
        .select('totalAmount bookingStatus createdAt eventDate')
        .lean(),
      ServiceBooking.find({ createdAt: { $gte: new Date(new Date().setMonth(new Date().getMonth() - 5, 1)) } })
        .select('pricing amount status createdAt')
        .lean()
    ]);
    const offlineRevenue = offlineRevenueData.length > 0 ? offlineRevenueData[0].total : 0;
    const repeatCustomers = repeatOnlineAgg[0]?.repeatCount || 0;
    const uniqueBookedCustomers = uniqueOnlineAgg[0]?.uniqueCount || 0;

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
        serviceBookings: 0,
        revenue: 0
      });
    }
    const bucketMap = new Map(monthBuckets.map(m => [m.key, m]));
    const venueRank = {};
    const cityRank = {};

    allRecentOnlineBookings.forEach((b) => {
      const dt = new Date(b.createdAt || b.bookingDate);
      const bObj = !Number.isNaN(dt.getTime()) ? bucketMap.get(`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`) : null;
      if (bObj) {
        bObj.onlineBookings += 1;
        if (['confirmed', 'completed'].includes(b.status)) bObj.revenue += Number(b.amount || 0);
      }
      if (b.venue) {
        const vid = String(b.venue._id);
        if (!venueRank[vid]) venueRank[vid] = { name: b.venue.businessName || 'Venue', bookings: 0, revenue: 0 };
        venueRank[vid].bookings += 1;
        if (['confirmed', 'completed'].includes(b.status)) venueRank[vid].revenue += Number(b.amount || 0);
        const city = b.venue.location?.city;
        if (city) cityRank[city] = (cityRank[city] || 0) + 1;
      }
    });
    allRecentOfflineBookings.forEach((b) => {
      const dt = new Date(b.createdAt || b.eventDate);
      const bObj = !Number.isNaN(dt.getTime()) ? bucketMap.get(`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`) : null;
      if (bObj) {
        bObj.offlineBookings += 1;
        if (['Confirmed', 'Completed'].includes(b.bookingStatus)) bObj.revenue += Number(b.totalAmount || 0);
      }
    });
    allRecentServiceBookings.forEach((b) => {
      const dt = new Date(b.createdAt);
      const bObj = !Number.isNaN(dt.getTime()) ? bucketMap.get(`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`) : null;
      if (bObj) {
        bObj.serviceBookings += 1;
        if (['confirmed', 'completed'].includes(b.status)) bObj.revenue += Number(b.pricing?.total || b.amount || 0);
      }
    });

    const extraStats = {
      uniqueBookedCustomers,
      repeatCustomers,
      offlineBookings: {
        total: offlineTotal,
        confirmed: offlineConfirmed,
        tentative: offlineTentative,
        completed: offlineCompleted,
        cancelled: offlineCancelled,
        revenue: Math.round(offlineRevenue)
      },
      crmCharts: {
        monthlyTrend: monthBuckets.map(m => ({ ...m, revenue: Math.round(m.revenue) })),
        onlineVsOffline: [
          { name: 'Online Venue', value: totalBookings, revenue: Math.round(totalRevenue) },
          { name: 'Offline Venue', value: offlineTotal, revenue: Math.round(offlineRevenue) },
          { name: 'Vendor Services', value: totalServiceBookings, revenue: 0 }
        ],
        topVenues: Object.values(venueRank).sort((a, b) => b.revenue - a.revenue || b.bookings - a.bookings).slice(0, 5),
        topCities: Object.entries(cityRank).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value).slice(0, 5)
      }
    };

    res.json({
      success: true,
      stats: {
        totalVenues, pendingVenues, approvedVenues, rejectedVenues, suspendedVenues,
        totalUsers, totalOwners, totalCustomers, totalVendors,
        totalBookings, pendingBookings, confirmedBookings, completedBookings, cancelledBookings, cancelledServiceBookings,
        totalRevenue, totalQuotationDownloads, totalServiceQuotationDownloads,
        totalServiceBookings, serviceBookingEnquiries, confirmedServiceBookings, pendingServiceBookings, completedServiceBookings,
        totalVendorServices, pendingVendorServices, approvedVendorServices,
        ...extraStats
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get all users
// @route   GET /api/admin/users
exports.getAllUsers = async (req, res) => {
  try {
    const { role, status, state, city, search, startDate, endDate, page = 1, limit = 12, export: isExport } = req.query;
    const query = {};
    if (role && role !== 'all') query.role = role;
    if (status === 'active') query.isActive = true;
    else if (status === 'inactive') query.isActive = false;
    if (state && state !== 'all') query.state = { $regex: String(state).trim(), $options: 'i' };
    if (city && city !== 'all') query.city = { $regex: String(city).trim(), $options: 'i' };
    if (startDate || endDate) {
      query.createdAt = {};
      if (startDate) query.createdAt.$gte = new Date(startDate);
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        query.createdAt.$lte = end;
      }
    }
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
        { phone: { $regex: search, $options: 'i' } },
        { userId: { $regex: search, $options: 'i' } },
      ];
    }

    if (isExport === 'true') {
      const users = await User.find(query)
        .select('-password -employeeDetails.bankDetails -employeeDetails.documents -gstNumber -panNumber')
        .populate('referredBy', 'name email')
        .populate('referrals.user', 'name email role')
        .sort('-createdAt');
      
      const bookingCounts = await Booking.aggregate([
        { $group: { _id: '$customer', count: { $sum: 1 } } }
      ]);
      const bookingCountMap = {};
      bookingCounts.forEach(b => {
        if (b._id) bookingCountMap[b._id.toString()] = b.count;
      });

      const Venue = require('../models/Venue');
      const venueCounts = await Venue.aggregate([
        { $group: { _id: '$owner', count: { $sum: 1 } } }
      ]);
      const venueCountMap = {};
      venueCounts.forEach(v => {
        if (v._id) venueCountMap[v._id.toString()] = v.count;
      });

      const usersWithStats = users.map(u => {
        const obj = u.toObject();
        obj.bookingCount = bookingCountMap[u._id.toString()] || 0;
        obj.venueCount = venueCountMap[u._id.toString()] || 0;
        return obj;
      });

      return res.json({ success: true, users: usersWithStats });
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const [users, total] = await Promise.all([
      User.find(query)
        .select('-password -employeeDetails.bankDetails -employeeDetails.documents -gstNumber -panNumber')
        .populate('referredBy', 'name email')
        .populate('referrals.user', 'name email role')
        .sort('-createdAt')
        .skip(skip)
        .limit(parseInt(limit)),
      User.countDocuments(query)
    ]);

    // Stats (always full dataset)
    const [totalCustomers, activeCustomers, totalOwners, activeOwners] = await Promise.all([
      User.countDocuments({ role: 'customer' }),
      User.countDocuments({ role: 'customer', isActive: true }),
      User.countDocuments({ role: 'owner' }),
      User.countDocuments({ role: 'owner', isActive: true }),
    ]);

    // Get booking counts per user in one query
    const bookingCounts = await Booking.aggregate([
      { $group: { _id: '$customer', count: { $sum: 1 } } }
    ]);
    const bookingCountMap = {};
    bookingCounts.forEach(b => {
      if (b._id) bookingCountMap[b._id.toString()] = b.count;
    });

    // Get venue counts per owner in one query
    const Venue = require('../models/Venue');
    const venueCounts = await Venue.aggregate([
      { $group: { _id: '$owner', count: { $sum: 1 } } }
    ]);
    const venueCountMap = {};
    venueCounts.forEach(v => {
      if (v._id) venueCountMap[v._id.toString()] = v.count;
    });

    const usersWithStats = users.map(u => {
      const obj = u.toObject();
      obj.bookingCount = bookingCountMap[u._id.toString()] || 0;
      obj.venueCount = venueCountMap[u._id.toString()] || 0;
      return obj;
    });

    res.json({
      success: true,
      count: usersWithStats.length,
      total,
      totalPages: Math.ceil(total / parseInt(limit)),
      currentPage: parseInt(page),
      users: usersWithStats,
      globalStats: { totalCustomers, activeCustomers, totalOwners, activeOwners }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Get single user
// @route   GET /api/admin/users/:id
exports.getUser = async (req, res) => {
  try {
    const user = await User.findById(req.params.id)
      .select('-password -employeeDetails.bankDetails -employeeDetails.documents')
      .populate('referredBy', 'name email')
      .populate('referrals.user', 'name email role');
    
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }
    
    res.json({
      success: true,
      user
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Update user status
// @route   PUT /api/admin/users/:id/status
exports.updateUserStatus = async (req, res) => {
  const clientIp = extractClientIp(req);
  try {
    const { isActive, reason } = req.body;
    
    const user = await User.findById(req.params.id);
    
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }
    
    // Prevent deactivating admin users
    if (user.role === 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Cannot modify admin user status'
      });
    }
    
    const previousState = { isActive: user.isActive, role: user.role };
    user.isActive = Boolean(isActive);

    if (!user.statusHistory) user.statusHistory = [];
    user.statusHistory.push({
      action: user.isActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
      role: user.role,
      isActive: user.isActive,
      reason: reason || `User ${user.isActive ? 'activated' : 'deactivated'} by admin`,
      changedBy: {
        userId: req.user._id,
        name: req.user.name,
        email: req.user.email,
        role: req.user.role
      },
      ipAddress: clientIp,
      timestamp: new Date()
    });

    await user.save();

    // If user is ambassador, keep AmbassadorProfile.isActive in sync
    if (user.role === 'ambassador') {
      try {
        const AmbassadorProfile = require('../models/AmbassadorProfile');
        const ambProfile = await AmbassadorProfile.findOne({ user: user._id });
        if (ambProfile) {
          ambProfile.isActive = user.isActive;
          if (!user.isActive) {
            ambProfile.deactivatedAt = new Date();
            ambProfile.deactivationReason = reason || 'Deactivated by admin';
          } else {
            ambProfile.deactivatedAt = undefined;
            ambProfile.deactivationReason = undefined;
            ambProfile.verifiedAt = new Date(); // renew grace period
          }

          if (!ambProfile.statusHistory) ambProfile.statusHistory = [];
          ambProfile.statusHistory.push({
            action: user.isActive ? 'AMBASSADOR_ACTIVATED_VIA_USER' : 'AMBASSADOR_DEACTIVATED_VIA_USER',
            status: ambProfile.applicationStatus,
            isActive: ambProfile.isActive,
            reason: reason || `Updated via User status change to ${user.isActive ? 'active' : 'inactive'}`,
            changedBy: {
              userId: req.user._id,
              name: req.user.name,
              email: req.user.email,
              role: req.user.role
            },
            ipAddress: clientIp,
            timestamp: new Date()
          });

          await ambProfile.save();
        }
      } catch (ambSyncErr) {
        console.error('Error synchronizing ambassador profile on user status change:', ambSyncErr.message);
      }
    }

    logStatusChange(req, {
      category: 'USER',
      action: user.isActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
      status: 'SUCCESS',
      targetType: 'User',
      targetId: user._id,
      targetName: user.name,
      previousState,
      newState: { isActive: user.isActive, role: user.role },
      reason: reason || `User status changed to ${user.isActive ? 'active' : 'inactive'}`
    });
    
    res.json({
      success: true,
      message: `User ${user.isActive ? 'activated' : 'deactivated'} successfully`,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        isActive: user.isActive
      }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Admin reset user password
// @route   PUT /api/admin/users/:id/reset-password
exports.resetUserPassword = async (req, res) => {
  try {
    const { newPassword } = req.body;
    if (!newPassword || newPassword.length < 6) {
      return res.status(400).json({ success: false, message: 'Password must be at least 6 characters' });
    }
    const user = await User.findById(req.params.id).select('+password');
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    if (user.role === 'admin') return res.status(403).json({ success: false, message: 'Cannot reset admin password' });
    user.password = newPassword; // pre-save hook will hash it
    await user.save();
    res.json({ success: true, message: 'Password updated successfully' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get all bookings with pagination and filters
// @route   GET /api/admin/bookings
exports.getAllBookings = async (req, res) => {
  try {
    const { 
      page = 1, 
      limit = 10, 
      status, 
      venue, 
      search,
      statsVenue, // Separate venue filter for stats
      venueType, // Venue type filter
      state,
      city,
      startDate,
      endDate,
      source, // 'all' | 'owner' | 'ambassador'
      listingSource,
      ambassador,
      export: isExport
    } = req.query;

    // Build query for bookings
    let query = {};
    
    if (status && status !== 'all') {
      query.status = status;
    }

    if (startDate || endDate) {
      query.createdAt = {};
      if (startDate) {
        query.createdAt.$gte = startOfDayIST(startDate);
      }
      if (endDate) {
        query.createdAt.$lte = endOfDayIST(endDate);
      }
    }
    
    if (venue && venue !== 'all') {
      query.venue = venue;
    }

    const intersectVenueIds = (ids) => {
      if (query.venue && query.venue.$in) {
        const set = new Set(ids.map(String));
        query.venue = { $in: query.venue.$in.filter(id => set.has(String(id))) };
      } else if (query.venue && typeof query.venue === 'string') {
        const set = new Set(ids.map(String));
        query.venue = set.has(String(query.venue)) ? query.venue : { $in: [] };
      } else {
        query.venue = { $in: ids };
      }
    };
    
    // Source filter (ambassador vs direct owner)
    const sourceFilter = source || listingSource;
    if (sourceFilter === 'ambassador') {
      const ambVenues = await Venue.find({
        $or: [{ listingSource: 'ambassador' }, { ambassador: { $exists: true, $ne: null } }]
      }).select('_id');
      intersectVenueIds(ambVenues.map(v => v._id));
    } else if (sourceFilter === 'owner') {
      const ownerVenues = await Venue.find({
        listingSource: { $ne: 'ambassador' },
        ambassador: null
      }).select('_id');
      intersectVenueIds(ownerVenues.map(v => v._id));
    }

    if (ambassador) {
      const ambVenues = await Venue.find({ ambassador }).select('_id');
      intersectVenueIds(ambVenues.map(v => v._id));
    }
    
    // Venue type & Location (State -> City) filters
    if ((venueType && venueType !== 'all') || (state && state !== 'all') || (city && city !== 'all')) {
      const vQuery = {};
      if (venueType && venueType !== 'all') vQuery.venueType = buildVenueTypeQueryRegex(venueType);
      if (state && state !== 'all') vQuery['location.state'] = { $regex: String(state).trim(), $options: 'i' };
      if (city && city !== 'all') vQuery['location.city'] = { $regex: String(city).trim(), $options: 'i' };
      const matchedVenues = await Venue.find(vQuery).select('_id');
      intersectVenueIds(matchedVenues.map(v => v._id));
    }
    
    if (search) {
      // Search in customer name, email, or venue name
      const customers = await User.find({
        $or: [
          { name: { $regex: search, $options: 'i' } },
          { email: { $regex: search, $options: 'i' } }
        ]
      }).select('_id');
      
      const venues = await Venue.find({
        businessName: { $regex: search, $options: 'i' }
      }).select('_id');
      
      query.$or = [
        { bookingNumber: { $regex: search, $options: 'i' } },
        { customer: { $in: customers.map(c => c._id) } },
        { venue: { $in: venues.map(v => v._id) } }
      ];
    }

    const venuePopulate = {
      path: 'venue',
      select: 'businessName location images owner ambassador listingSource venueType sku',
      populate: [
        { path: 'owner', select: 'name email phone' },
        { path: 'ambassador', select: 'name email phone referralCode' }
      ]
    };

    if (isExport === 'true') {
      const bookings = await Booking.find(query)
        .populate(venuePopulate)
        .populate('customer', 'name email phone')
        .sort('-createdAt');
      return res.json({ success: true, bookings });
    }

    // Get total count for pagination
    const totalBookings = await Booking.countDocuments(query);
    
    // Calculate pagination
    const skip = (page - 1) * limit;
    const totalPages = Math.ceil(totalBookings / limit);
    
    // Fetch paginated bookings
    const bookings = await Booking.find(query)
      .populate(venuePopulate)
      .populate('customer', 'name email phone')
      .sort('-createdAt')
      .skip(skip)
      .limit(parseInt(limit));

    // Calculate stats (filtered by statsVenue and venueType if provided)
    let statsQuery = {};
    if (statsVenue && statsVenue !== 'all') {
      statsQuery.venue = statsVenue;
    }
    
    // Apply venue type filter to stats
    if (venueType && venueType !== 'all') {
      const venuesWithType = await Venue.find({
        venueType: venueType
      }).select('_id');
      
      if (statsQuery.venue) {
        // If statsVenue is already filtered, combine with venue type
        statsQuery.venue = { $in: venuesWithType.map(v => v._id), $eq: statsQuery.venue };
      } else {
        statsQuery.venue = { $in: venuesWithType.map(v => v._id) };
      }
    }

    const stats = {
      total: await Booking.countDocuments(statsQuery),
      pending: await Booking.countDocuments({ ...statsQuery, status: 'pending' }),
      confirmed: await Booking.countDocuments({ ...statsQuery, status: 'confirmed' }),
      completed: await Booking.countDocuments({ ...statsQuery, status: 'completed' }),
      cancelled: await Booking.countDocuments({ ...statsQuery, status: 'cancelled' })
    };
    
    res.json({
      success: true,
      count: bookings.length,
      totalBookings,
      totalPages,
      currentPage: parseInt(page),
      bookings,
      stats
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Get single booking
// @route   GET /api/admin/bookings/:id
exports.getBooking = async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id)
      .populate('venue', 'businessName location images owner')
      .populate('customer', 'name email phone')
      .populate({
        path: 'venue',
        populate: {
          path: 'owner',
          select: 'name email phone'
        }
      });
    
    if (!booking) {
      return res.status(404).json({
        success: false,
        message: 'Booking not found'
      });
    }
    
    res.json({
      success: true,
      booking
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Get all payments with server-side filtering & stats
// @route   GET /api/admin/payments?status=&dateFilter=&from=&to=&fyYear=&year=&search=
exports.getAllPayments = async (req, res) => {
  try {
    const { status, type = 'all', excludeType = '', dateFilter, from, to, fyYear, year, search, page = 1, limit = 10, export: isExport } = req.query;

    // ── Build date range (strictly in IST / Asia/Kolkata) ─────────────────────
    let dateMatch = {};
    const now = new Date();

    if (dateFilter === 'today') {
      dateMatch = { createdAt: { $gte: startOfDayIST(now), $lte: endOfDayIST(now) } };
    } else if (dateFilter === 'week') {
      dateMatch = { createdAt: { $gte: startOfDayIST(addDaysIST(now, -7)) } };
    } else if (dateFilter === 'month') {
      dateMatch = { createdAt: { $gte: startOfMonthIST(now), $lte: endOfMonthIST(now) } };
    } else if (dateFilter === 'year' && year) {
      const y = parseInt(year);
      dateMatch = { createdAt: { $gte: startOfDayIST(`${y}-01-01`), $lte: endOfDayIST(`${y}-12-31`) } };
    } else if (dateFilter === 'fy' && fyYear) {
      // fyYear = "2025" means Apr 2025 – Mar 2026
      const y = parseInt(fyYear);
      dateMatch = { createdAt: { $gte: startOfDayIST(`${y}-04-01`), $lte: endOfDayIST(`${y + 1}-03-31`) } };
    } else if (dateFilter === 'custom' && from && to) {
      dateMatch = { createdAt: { $gte: startOfDayIST(from), $lte: endOfDayIST(to) } };
    }

    // ── Build filter (fetch all matching date range to compute global stats) ──
    const filter = { paymentStatus: { $exists: true }, ...dateMatch };

    // ── Fetch Venue Bookings ──────────────────────────────────────────────────
    let venuePayments = await Booking.find(filter)
      .populate('venue', 'businessName location owner images')
      .populate('customer', 'name email phone')
      .populate({ path: 'venue', populate: { path: 'owner', select: 'name email phone' } })
      .sort('-createdAt')
      .lean();

    venuePayments = venuePayments.map(p => ({
      ...p,
      bookingType: 'venue',
      commission: Number(p.commission ?? p.priceBreakdown?.platformFeeTotal ?? p.platformInvoice?.total ?? 0)
    }));

    // ── Fetch Vendor Service Bookings ─────────────────────────────────────────
    const ServiceBooking = require('../models/ServiceBooking');
    let servicePayments = await ServiceBooking.find(filter)
      .populate('service', 'title category companyName city state')
      .populate('vendor', 'name email phone')
      .populate('customer', 'name email phone')
      .sort('-createdAt')
      .lean();

    servicePayments = servicePayments.map(p => {
      const vendorGets = Number(
        p.vendorEarnings ??
        p.paymentMeta?.vendorPayout ??
        p.pricing?.vendorPayout ??
        Math.max(0, Number(p.pricing?.subtotal || 0) - Number(p.coupon?.discountAmount || 0))
      );
      const serviceFeeTotal = Number(p.pricing?.platformFee || 0) + Number(p.pricing?.platformFeeGST || 0);
      return {
        ...p,
        bookingType: 'service',
        bookingDate: p.bookingDate || p.eventDate,
        ownerEarnings: vendorGets,
        vendorEarnings: vendorGets,
        commission: serviceFeeTotal
      };
    });

    // ── Fetch Paid/Pending Subscription Payments ──────────────────────────────
    const Subscription = require('../models/Subscription');
    const subFilter = {
      ...dateMatch,
      $or: [{ totalAmount: { $gt: 0 } }, { amount: { $gt: 0 } }, { paymentStatus: { $in: ['paid', 'pending', 'failed'] } }]
    };
    const rawSubs = await Subscription.find(subFilter)
      .populate('owner', 'name email phone userId companyName')
      .sort('-createdAt')
      .lean();
    const subscriptionPayments = rawSubs.map((s) => {
      const subRef = s.subscriptionId || `SUB-${String(s._id).slice(-6).toUpperCase()}`;
      const payId =
        s.paymentDetails?.razorpay_payment_id ||
        (s.paymentStatus === 'paid' ? `PAY-${subRef}` : '');
      const ordId =
        s.paymentDetails?.razorpay_order_id ||
        s.razorpaySubscriptionId ||
        (s.paymentStatus === 'paid' ? `ORD-${subRef}` : '');
      const baseAmt = Number(s.amount || 0);
      const taxAmt = Number(s.taxAmount ?? Math.round(baseAmt * 0.18));
      const totAmt = Number(s.totalAmount || (baseAmt + taxAmt) || 0);
      return {
        _id: s._id,
        bookingType: 'subscription',
        bookingNumber: subRef,
        subscriptionId: subRef,
        plan: s.plan,
        planName: s.planName || `${String(s.plan || 'Pro').toUpperCase()} Plan Subscription`,
        billingCycle: s.billingCycle || 'monthly',
        customVenuesCount: s.customVenuesCount || null,
        startDate: s.startDate || s.createdAt,
        expiryDate: s.expiryDate || null,
        source: s.source || 'razorpay',
        adminNote: s.adminNote || '',
        cancelReason: s.cancelReason || '',
        razorpaySubscriptionId: s.razorpaySubscriptionId || null,
        owner: s.owner || null,
        customer: s.owner
          ? { _id: s.owner._id, name: s.owner.name, email: s.owner.email, phone: s.owner.phone, userId: s.owner.userId, companyName: s.owner.companyName }
          : null,
        venue: {
          businessName: s.planName || `${String(s.plan || 'Pro').toUpperCase()} Plan Subscription`,
          location: { city: s.billingCycle || 'monthly' }
        },
        subBaseAmount: baseAmt,
        taxAmount: taxAmt,
        totalAmount: totAmt,
        amount: totAmt,
        ownerEarnings: 0,
        commission: totAmt,
        status: s.status || 'active',
        settlementStatus: 'not_applicable',
        paymentStatus: s.paymentStatus === 'free' ? 'paid' : (s.paymentStatus || 'pending'),
        paymentDetails: {
          razorpay_payment_id: payId,
          razorpay_order_id: ordId,
          razorpay_signature: s.paymentDetails?.razorpay_signature || '',
          paidAt: s.paymentDetails?.paidAt || s.startDate || s.createdAt
        },
        priceBreakdown: {
          basePrice: baseAmt,
          gst: taxAmt,
          platformFee: baseAmt,
          platformFeeGST: taxAmt,
          platformFeeTotal: totAmt,
        },
        createdAt: s.createdAt,
      };
    });

    // ── Combine payment arrays ────────────────────────────────────────────────
    const excludedTypes = String(excludeType || '').split(',').map(s => s.trim()).filter(Boolean);
    let payments = [
      ...(excludedTypes.includes('venue') ? [] : venuePayments),
      ...(excludedTypes.includes('service') ? [] : servicePayments),
      ...(excludedTypes.includes('subscription') ? [] : subscriptionPayments)
    ];
    
    // Sort combined array by createdAt
    payments.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    // ── Search filter (in-memory — name/email/paymentId) ─────────────────────
    if (search) {
      const q = search.toLowerCase();
      payments = payments.filter(p =>
        p.paymentDetails?.razorpay_payment_id?.toLowerCase().includes(q) ||
        p.paymentDetails?.razorpay_order_id?.toLowerCase().includes(q) ||
        p.subscriptionId?.toLowerCase().includes(q) ||
        p.plan?.toLowerCase().includes(q) ||
        p.customer?.name?.toLowerCase().includes(q) ||
        p.customer?.email?.toLowerCase().includes(q) ||
        (p.customerInfo?.name?.toLowerCase().includes(q)) ||
        (p.customerInfo?.email?.toLowerCase().includes(q)) ||
        p.venue?.businessName?.toLowerCase().includes(q) ||
        p.service?.title?.toLowerCase().includes(q) ||
        p.service?.companyName?.toLowerCase().includes(q) ||
        p.vendor?.name?.toLowerCase().includes(q) ||
        p.bookingNumber?.toLowerCase().includes(q)
      );
    }

    const typeCounts = {
      all: payments.length,
      venue: payments.filter(p => p.bookingType === 'venue').length,
      service: payments.filter(p => p.bookingType === 'service').length,
      subscription: payments.filter(p => p.bookingType === 'subscription').length,
    };

    if (type && type !== 'all') {
      payments = payments.filter(p => p.bookingType === type);
    }

    // ── Compute stats from filtered set ──────────────────────────────────────
    const paidPayments = payments.filter(p => p.paymentStatus === 'paid');
    const refundedPayments = payments.filter(p => p.paymentStatus === 'refunded');
    const pendingPayments = payments.filter(p => p.paymentStatus === 'pending');
    const failedPayments = payments.filter(p => p.paymentStatus === 'failed');
    const otherPayments = payments.filter(p => !['paid', 'refunded', 'pending', 'failed'].includes(p.paymentStatus));
    const cancelledBookings = payments.filter(p => p.status === 'cancelled');

    const stats = {
      total:          payments.length,
      typeCounts,
      paid:           paidPayments.length,
      pending:        pendingPayments.length,
      failed:         failedPayments.length,
      refunded:       refundedPayments.length,
      other:          otherPayments.length,
      cancelled:      cancelledBookings.length,
      totalRevenue:   paidPayments.reduce((s, p) => s + (p.amount || 0), 0),
      refundedAmount: refundedPayments.reduce((s, p) => s + (p.refundDetails?.refundAmount || p.amount || 0), 0),
      pendingAmount:  pendingPayments.reduce((s, p) => s + (p.amount || 0), 0),
      cancelledAmount: cancelledBookings.reduce((s, p) => s + (p.amount || 0), 0),
      ownerEarnings:  paidPayments.reduce((s, p) => s + (p.ownerEarnings || 0), 0),
      totalPlatformFee: paidPayments.reduce((s, p) => {
        if (p.bookingType === 'venue' || p.bookingType === 'subscription') {
          return s + (p.priceBreakdown?.platformFee || p.platformInvoice?.platformFee || 0);
        }
        return s + (p.pricing?.platformFee || 0);
      }, 0),
      totalPlatformGST: paidPayments.reduce((s, p) => {
        if (p.bookingType === 'venue' || p.bookingType === 'subscription') {
          return s + (p.priceBreakdown?.platformFeeGST || (p.platformInvoice ? (p.platformInvoice.cgst || 0) + (p.platformInvoice.sgst || 0) : 0) || 0);
        }
        return s + (p.pricing?.platformFeeGST || 0);
      }, 0),
      totalPlatformRevenue: paidPayments.reduce((s, p) => {
        if (p.bookingType === 'venue' || p.bookingType === 'subscription') {
          return s + (p.priceBreakdown?.platformFeeTotal || p.platformInvoice?.total || 0);
        }
        const platformFee = p.pricing?.platformFee || 0;
        const platformGST = p.pricing?.platformFeeGST || 0;
        return s + (platformFee + platformGST);
      }, 0),
    };

    // ── Filter display payments (show all statuses on 'all', incl. cancelled & refunded) ──
    let displayPayments = payments;
    if (status === 'cancelled') {
      displayPayments = displayPayments.filter(p => p.status === 'cancelled');
    } else if (status && status !== 'all') {
      displayPayments = displayPayments.filter(p => p.paymentStatus === status);
    }

    if (isExport === 'true') {
      res.set('Cache-Control', 'no-store');
      return res.json({ success: true, count: displayPayments.length, payments: displayPayments, stats });
    }

    const limitNum = parseInt(limit || 10);
    const pageNum = parseInt(page || 1);
    const skip = (pageNum - 1) * limitNum;

    const total = displayPayments.length;
    const paginatedPayments = displayPayments.slice(skip, skip + limitNum);

    res.set('Cache-Control', 'no-store');
    res.json({
      success: true,
      count: paginatedPayments.length,
      payments: paginatedPayments,
      total,
      totalPages: Math.ceil(total / limitNum),
      currentPage: pageNum,
      stats
    });

  } catch (error) {
    console.error('getAllPayments error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get single payment
// @route   GET /api/admin/payments/:id
exports.getPayment = async (req, res) => {
  try {
    const payment = await Booking.findById(req.params.id)
      .populate('venue', 'businessName location owner')
      .populate('customer', 'name email phone')
      .populate({
        path: 'venue',
        populate: {
          path: 'owner',
          select: 'name email phone'
        }
      });
    
    if (!payment) {
      return res.status(404).json({
        success: false,
        message: 'Payment not found'
      });
    }

    // Backfill ledger if needed
    const txns = payment.paymentLedger?.transactions || [];
    const hasPaidTxn = txns.some(t => ['payment', 'manual_payment'].includes(t.type) && t.status === 'completed');
    if (!hasPaidTxn && payment.paymentStatus === 'paid' && payment.paymentDetails?.razorpay_payment_id) {
      if (!payment.paymentLedger) payment.paymentLedger = { transactions: [], adjustments: [] };
      if (!payment.paymentLedger.transactions) payment.paymentLedger.transactions = [];
      payment.paymentLedger.transactions.push({
        txnId: payment.paymentDetails.razorpay_payment_id,
        type: 'payment',
        amount: payment.amount,
        status: 'completed',
        note: `Razorpay — Order: ${payment.paymentDetails.razorpay_order_id || 'N/A'}`,
        date: payment.paymentDetails.paidAt || payment.updatedAt
      });
      payment.markModified('paymentLedger');
      await payment.save({ validateBeforeSave: false });
    }
    
    res.json({
      success: true,
      payment
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Get reports and analytics
// @route   GET /api/admin/reports
exports.getReports = async (req, res) => {
  try {
    const { range, startDate, endDate } = req.query;
    const VendorService = require('../models/VendorService');
    const ServiceBooking = require('../models/ServiceBooking');

    let queryStartDate, queryEndDate;
    if (startDate && endDate) {
      queryStartDate = new Date(startDate);
      queryEndDate = new Date(endDate);
    } else {
      queryEndDate = new Date();
      queryStartDate = new Date();
      switch (range) {
        case 'week':   queryStartDate.setDate(queryStartDate.getDate() - 7); break;
        case 'month':  queryStartDate.setMonth(queryStartDate.getMonth() - 1); break;
        case 'quarter':queryStartDate.setMonth(queryStartDate.getMonth() - 3); break;
        case 'year':   queryStartDate.setFullYear(queryStartDate.getFullYear() - 1); break;
        default:       queryStartDate = new Date(0);
      }
    }

    const dateFilter = { createdAt: { $gte: queryStartDate, $lte: queryEndDate } };

    // ── Venue Bookings ──────────────────────────────────────────────────────
    const allBookings = await Booking.find(dateFilter)
      .populate({
        path: 'venue',
        select: 'businessName location owner bankDetails',
        populate: { path: 'owner', select: 'name email' }
      })
      .populate('customer', 'name email');
    const paidBookings = allBookings.filter(b => b.paymentStatus === 'paid');

    console.log(`📊 Reports Debug - Total Bookings: ${allBookings.length}, Paid: ${paidBookings.length}`);
    
    const totalRevenue = paidBookings.reduce((s, b) => s + (b.amount || 0), 0);
    const venuePlatformFeeTotal = paidBookings.reduce((s, b) => s + (b.priceBreakdown?.platformFeeTotal || 0), 0);
    const ownerEarnings = paidBookings.reduce((s, b) => {
      console.log(`  Booking ${b.bookingNumber}: ownerEarnings = ${b.ownerEarnings || 0}`);
      return s + (b.ownerEarnings || 0);
    }, 0);
    const venueGSTTotal = paidBookings.reduce((s, b) => s + (b.priceBreakdown?.gst || 0), 0);
    const discountTotal = paidBookings.reduce((s, b) => s + (b.priceBreakdown?.discount || 0), 0);
    
    console.log(`💰 Total Owner Earnings: ₹${ownerEarnings}`);

    // ── Service Bookings ────────────────────────────────────────────────────
    const allSvcBookings = await ServiceBooking.find(dateFilter).populate('vendor', 'name email').populate('service', 'title category');
    const paidSvcBookings = allSvcBookings.filter(b => b.paymentStatus === 'paid');
    const svcRevenue = paidSvcBookings.reduce((s, b) => s + (b.amount || 0), 0);
    
    // Calculate service platform fee total (platformFee + platformFeeGST)
    const svcPlatformFeeTotal = paidSvcBookings.reduce((s, b) => {
      const platformFee = b.pricing?.platformFee || 0;
      const platformFeeGST = b.pricing?.platformFeeGST || 0;
      return s + platformFee + platformFeeGST;
    }, 0);

    const getSvcPayout = (b) => {
      const pricing = b.pricing || {};
      const subtotal = pricing.subtotal || 0;
      const serviceCGST = pricing.serviceCGST || pricing.serviceCgst || (pricing.cgstPct ? Math.round(subtotal * pricing.cgstPct / 100) : 0);
      const serviceSGST = pricing.serviceSGST || pricing.serviceSgst || (pricing.sgstPct ? Math.round(subtotal * pricing.sgstPct / 100) : 0);
      const serviceTotal = subtotal + serviceCGST + serviceSGST;
      const discount = b.coupon?.discountAmount || pricing.discount || 0;
      // phase2 work: check for coupon sponsorship type
      // const isVendorSponsored = b.coupon?.isVendorSponsored || false;
      // if (isVendorSponsored) {
      //   return Math.round(Math.max(0, serviceTotal - discount));
      // } else {
      //   return Math.round(serviceTotal);
      // }
      return Math.round(Math.max(0, serviceTotal - discount));
    };

    // Calculate vendor earnings (respecting coupon sponsorship, excluding platform fee + platform fee GST)
    const vendorEarnings = paidSvcBookings.reduce((s, b) => {
      return s + getSvcPayout(b);
    }, 0);

    // Calculate service GST collected (with percentage fallback)
    const serviceGSTTotal = paidSvcBookings.reduce((s, b) => {
      const subtotal = b.pricing?.subtotal || 0;
      const serviceCGST = b.pricing?.serviceCGST || b.pricing?.serviceCgst || (b.pricing?.cgstPct ? Math.round(subtotal * b.pricing.cgstPct / 100) : 0);
      const serviceSGST = b.pricing?.serviceSGST || b.pricing?.serviceSgst || (b.pricing?.sgstPct ? Math.round(subtotal * b.pricing.sgstPct / 100) : 0);
      return s + serviceCGST + serviceSGST;
    }, 0);

    // Combined platform fee (venue + service)
    const totalPlatformFee = venuePlatformFeeTotal + svcPlatformFeeTotal;

    // ── Settlements Calculations ──────────────────────────────────────────────
    const settledVenueBookings = paidBookings.filter(b => b.settlementStatus === 'settled');
    const venueSettled = settledVenueBookings.reduce((s, b) => s + (b.ownerEarnings || 0), 0);
    const pendingVenueBookings = paidBookings.filter(b => b.settlementStatus !== 'settled');
    const venuePending = pendingVenueBookings.reduce((s, b) => s + (b.ownerEarnings || 0), 0);

    const settledSvcBookings = paidSvcBookings.filter(b => b.settlementStatus === 'settled');
    const serviceSettled = settledSvcBookings.reduce((s, b) => s + getSvcPayout(b), 0);
    const pendingSvcBookings = paidSvcBookings.filter(b => b.settlementStatus !== 'settled');
    const servicePending = pendingSvcBookings.reduce((s, b) => s + getSvcPayout(b), 0);

    // Build unified settlement records for all completed & paid bookings in the range
    const maskAccountNumber = (accNum) => {
      if (!accNum) return 'N/A';
      const str = String(accNum);
      if (str.length <= 4) return str;
      return 'X'.repeat(str.length - 4) + str.slice(-4);
    };

    const VendorProfile = require('../models/VendorProfile');
    const vendorProfiles = await VendorProfile.find({});
    const vendorProfileMap = {};
    vendorProfiles.forEach(vp => {
      if (vp.user) {
        vendorProfileMap[vp.user.toString()] = vp.bankDetails;
      }
    });

    const venueRecords = paidBookings
      .filter(b => b.status === 'completed')
      .map(b => {
        let bankDetails = null;
        if (b.venue?.bankDetails) {
          let rawAccountNumber = b.venue.bankDetails.accountNumber;
          if (rawAccountNumber) {
            try {
              const { decrypt } = require('../utils/encryption');
              rawAccountNumber = decrypt(rawAccountNumber);
            } catch (err) {
              // already decrypted or fallback
            }
          }
          bankDetails = {
            accountHolderName: b.venue.bankDetails.accountHolderName,
            accountNumber: maskAccountNumber(rawAccountNumber),
            ifscCode: b.venue.bankDetails.ifscCode,
            bankName: b.venue.bankDetails.bankName,
            branchName: b.venue.bankDetails.branchName,
            accountType: b.venue.bankDetails.accountType
          };
        }
        return {
          id: b._id,
          bookingNumber: b.bookingNumber,
          type: 'venue',
          businessName: b.venue?.businessName || 'N/A',
          partnerName: b.venue?.owner?.name || 'N/A',
          partnerEmail: b.venue?.owner?.email || 'N/A',
          totalAmount: b.amount || 0,
          payoutAmount: b.ownerEarnings || Math.max(0, (b.amount || 0) - (b.priceBreakdown?.platformFeeTotal || 0)),
          settlementStatus: b.settlementStatus || 'unsettled',
          settlementDetails: b.settlementDetails || {},
          completedAt: b.settlementDetails?.settledAt || b.updatedAt,
          createdAt: b.createdAt,
          bankDetails
        };
      });

    const serviceRecords = paidSvcBookings
      .filter(b => b.status === 'completed')
      .map(b => {
        const vendorId = b.vendor?._id?.toString() || b.vendor?.toString();
        const vendorBankDetails = vendorId ? vendorProfileMap[vendorId] : null;
        let bankDetails = null;
        if (vendorBankDetails) {
          bankDetails = {
            accountHolderName: vendorBankDetails.accountHolderName,
            accountNumber: maskAccountNumber(vendorBankDetails.accountNumber || vendorBankDetails.accountNumberCard),
            ifscCode: vendorBankDetails.ifscCode || vendorBankDetails.ifsc,
            bankName: vendorBankDetails.bankName,
            branchName: vendorBankDetails.branchName,
            accountType: vendorBankDetails.accountType
          };
        }
        return {
          id: b._id,
          bookingNumber: b.bookingNumber,
          type: 'service',
          businessName: b.serviceSnapshot?.title || b.service?.title || 'N/A',
          partnerName: b.vendor?.name || 'N/A',
          partnerEmail: b.vendor?.email || 'N/A',
          totalAmount: Number(b.pricing?.total ?? b.amount ?? 0),
          payoutAmount: getSvcPayout(b),
          settlementStatus: b.settlementStatus || 'unsettled',
          settlementDetails: b.settlementDetails || {},
          completedAt: b.settlementDetails?.settledAt || b.updatedAt,
          createdAt: b.createdAt,
          bankDetails
        };
      });

    const settlementRecords = [...venueRecords, ...serviceRecords]
      .sort((a, b) => new Date(b.completedAt) - new Date(a.completedAt));

    // ── Users ───────────────────────────────────────────────────────────────
    const [totalUsers, customers, owners, vendors, newUsers] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ role: 'customer' }),
      User.countDocuments({ role: 'owner' }),
      User.countDocuments({ role: 'vendor' }),
      User.countDocuments({ ...dateFilter })
    ]);

    // ── Venues ──────────────────────────────────────────────────────────────
    const [totalVenues, approvedVenues, pendingVenues, rejectedVenues] = await Promise.all([
      Venue.countDocuments(),
      Venue.countDocuments({ status: 'approved' }),
      Venue.countDocuments({ status: 'pending' }),
      Venue.countDocuments({ status: 'rejected' })
    ]);

    // ── Vendor Services ─────────────────────────────────────────────────────
    const [totalServices, approvedServices] = await Promise.all([
      VendorService.countDocuments(),
      VendorService.countDocuments({ status: 'approved' })
    ]);

    // ── Top Venues by Revenue ───────────────────────────────────────────────
    const venueRevenueMap = {};
    paidBookings.forEach(b => {
      const id = b.venue?._id?.toString();
      if (!id) return;
      if (!venueRevenueMap[id]) venueRevenueMap[id] = { name: b.venue.businessName, city: b.venue.location?.city, revenue: 0, bookings: 0 };
      venueRevenueMap[id].revenue += b.amount || 0;
      venueRevenueMap[id].bookings += 1;
    });
    const topVenues = Object.values(venueRevenueMap).sort((a, b) => b.revenue - a.revenue).slice(0, 5);

    // ── Top Owners by Earnings ──────────────────────────────────────────────
    const ownerEarningsMap = {};
    paidBookings.forEach(b => {
      const ownerId = b.venue?.owner?._id?.toString() || b.venue?.owner?.toString();
      if (!ownerId) return;
      if (!ownerEarningsMap[ownerId]) ownerEarningsMap[ownerId] = { earnings: 0, bookings: 0 };
      ownerEarningsMap[ownerId].earnings += b.ownerEarnings || 0;
      ownerEarningsMap[ownerId].bookings += 1;
    });
    const ownerIds = Object.keys(ownerEarningsMap);
    const ownerUsers = ownerIds.length ? await User.find({ _id: { $in: ownerIds } }, 'name email') : [];
    const topOwners = ownerUsers.map(u => ({
      name: u.name, email: u.email,
      earnings: ownerEarningsMap[u._id.toString()]?.earnings || 0,
      bookings: ownerEarningsMap[u._id.toString()]?.bookings || 0
    })).sort((a, b) => b.earnings - a.earnings).slice(0, 5);

    // ── Top Vendors by Service Revenue ─────────────────────────────────────
    const vendorRevenueMap = {};
    paidSvcBookings.forEach(b => {
      const id = b.vendor?._id?.toString();
      if (!id) return;
      if (!vendorRevenueMap[id]) vendorRevenueMap[id] = { name: b.vendor.name, email: b.vendor.email, revenue: 0, bookings: 0 };
      vendorRevenueMap[id].revenue += b.amount || 0;
      vendorRevenueMap[id].bookings += 1;
    });
    const topVendors = Object.values(vendorRevenueMap).sort((a, b) => b.revenue - a.revenue).slice(0, 5);

    // ── Top Services by Revenue ─────────────────────────────────────────────
    const serviceRevenueMap = {};
    paidSvcBookings.forEach(b => {
      const id = b.service?._id?.toString();
      if (!id) return;
      if (!serviceRevenueMap[id]) serviceRevenueMap[id] = {
        title: b.service.title || b.serviceSnapshot?.title || 'Unknown',
        category: b.service.category || b.serviceSnapshot?.category || '',
        vendor: b.vendor?.name || '',
        revenue: 0, bookings: 0
      };
      serviceRevenueMap[id].revenue += b.amount || 0;
      serviceRevenueMap[id].bookings += 1;
    });
    const topServices = Object.values(serviceRevenueMap).sort((a, b) => b.revenue - a.revenue).slice(0, 5);

    // ── Service Payment breakdown ───────────────────────────────────────────
    const svcPayGroups = { paid: 0, paidAmt: 0, pending: 0, pendingAmt: 0, failed: 0, failedAmt: 0 };
    allSvcBookings.forEach(b => {
      const a = b.amount || 0;
      if (b.paymentStatus === 'paid')    { svcPayGroups.paid++;    svcPayGroups.paidAmt += a; }
      if (b.paymentStatus === 'pending') { svcPayGroups.pending++; svcPayGroups.pendingAmt += a; }
      if (b.paymentStatus === 'failed')  { svcPayGroups.failed++;  svcPayGroups.failedAmt += a; }
    });

    // ── Service Bookings by status ──────────────────────────────────────────
    const svcByStatus = {
      total: allSvcBookings.length,
      enquiry: allSvcBookings.filter(b => b.status === 'enquiry').length,
      confirmed: allSvcBookings.filter(b => b.status === 'confirmed').length,
      cancelled: allSvcBookings.filter(b => b.status === 'cancelled').length,
      paid: paidSvcBookings.length
    };

    const paymentGroups = { paid: 0, paidAmt: 0, pending: 0, pendingAmt: 0, failed: 0, failedAmt: 0, refunded: 0, refundedAmt: 0 };
    allBookings.forEach(b => {
      const s = b.paymentStatus;
      const a = b.amount || 0;
      if (s === 'paid')     { paymentGroups.paid++;     paymentGroups.paidAmt += a; }
      if (s === 'pending')  { paymentGroups.pending++;  paymentGroups.pendingAmt += a; }
      if (s === 'failed')   { paymentGroups.failed++;   paymentGroups.failedAmt += a; }
      if (s === 'refunded') { paymentGroups.refunded++; paymentGroups.refundedAmt += (b.refundDetails?.refundAmount || a); }
    });

    // ── Subscriptions, Expenses, Direct Liabilities & Tax (P&L / CA View) ─────
    const Subscription = require('../models/Subscription');
    const Expense = require('../models/Expense');
    const Liability = require('../models/Liability');
    const AmbassadorPayout = require('../models/AmbassadorPayout');

    const expenseDateFilter = { expenseDate: { $gte: queryStartDate, $lte: queryEndDate } };
    const [paidSubs, periodExpenses, periodLiabs, periodAmbPayouts] = await Promise.all([
      Subscription.find({ ...dateFilter, paymentStatus: 'paid' }).populate('owner', 'name email').lean(),
      Expense.find(expenseDateFilter).lean(),
      Liability.find(dateFilter).lean(),
      AmbassadorPayout.find({ ...dateFilter, status: { $ne: 'rejected' } }).lean(),
    ]);

    const subscriptionBase = paidSubs.reduce((s, x) => s + Number(x.amount || 0), 0);
    const subscriptionGST = paidSubs.reduce((s, x) => s + Number(x.taxAmount || 0), 0);
    const subscriptionRevenue = paidSubs.reduce((s, x) => s + Number(x.totalAmount ?? x.amount ?? 0), 0);

    const subPlanMap = {};
    paidSubs.forEach((s) => {
      const planKey = s.plan || 'pro';
      if (!subPlanMap[planKey]) subPlanMap[planKey] = { plan: planKey, count: 0, revenue: 0 };
      subPlanMap[planKey].count += 1;
      subPlanMap[planKey].revenue += Number(s.totalAmount ?? s.amount ?? 0);
    });
    const subscriptionsByPlan = Object.values(subPlanMap).sort((a, b) => b.revenue - a.revenue);

    const totalExpenses = periodExpenses.reduce((s, e) => s + Number(e.amount || 0), 0);
    const expenseGSTInput = periodExpenses.reduce((s, e) => s + Number(e.gstAmount || 0), 0);
    const directLiabilities =
      periodLiabs.reduce((s, l) => s + Number(l.totalAmount || 0), 0) +
      periodAmbPayouts.reduce((s, a) => s + Number(a.amount || 0), 0);

    const totalPlatformIncome = Math.round(totalPlatformFee + subscriptionRevenue);
    const netProfit = Math.round(totalPlatformIncome - totalExpenses - directLiabilities);
    const profitMarginPct = totalPlatformIncome > 0 ? Number(((netProfit / totalPlatformIncome) * 100).toFixed(1)) : 0;

    // Platform fee GST (separate from Booking/Venue GST)
    const platformFeeGST =
      paidBookings.reduce((s, b) => s + Number(b.priceBreakdown?.platformFeeGST || 0), 0) +
      paidSvcBookings.reduce((s, b) => s + Number(b.pricing?.platformFeeGST || 0), 0);

    // City-wise revenue & bookings breakdown
    const cityMap = {};
    paidBookings.forEach((b) => {
      const city = b.venue?.location?.city || 'Other';
      if (!cityMap[city]) cityMap[city] = { city, bookings: 0, gmv: 0, platformFee: 0 };
      cityMap[city].bookings += 1;
      cityMap[city].gmv += Number(b.amount || 0);
      cityMap[city].platformFee += Number(b.priceBreakdown?.platformFeeTotal || 0);
    });
    const cityBreakdown = Object.values(cityMap).sort((a, b) => b.gmv - a.gmv).slice(0, 8);

    // Monthly Trend (GMV vs Platform Income vs Expenses vs Net)
    const monthBuckets = {};
    const addMonthBucket = (dt) => {
      const d = new Date(dt);
      if (Number.isNaN(d.getTime())) return null;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (!monthBuckets[key]) {
        monthBuckets[key] = {
          key,
          label: d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }),
          gmv: 0,
          platformIncome: 0,
          expenses: 0,
          bookings: 0,
        };
      }
      return monthBuckets[key];
    };
    paidBookings.forEach((b) => {
      const m = addMonthBucket(b.createdAt);
      if (!m) return;
      m.gmv += Number(b.amount || 0);
      m.platformIncome += Number(b.priceBreakdown?.platformFeeTotal || 0);
      m.bookings += 1;
    });
    paidSvcBookings.forEach((b) => {
      const m = addMonthBucket(b.createdAt);
      if (!m) return;
      m.gmv += Number(b.amount || 0);
      m.platformIncome += Number(b.pricing?.platformFee || 0) + Number(b.pricing?.platformFeeGST || 0);
      m.bookings += 1;
    });
    paidSubs.forEach((s) => {
      const m = addMonthBucket(s.createdAt);
      if (!m) return;
      m.platformIncome += Number(s.totalAmount ?? s.amount ?? 0);
    });
    periodExpenses.forEach((e) => {
      const m = addMonthBucket(e.expenseDate || e.createdAt);
      if (!m) return;
      m.expenses += Number(e.amount || 0);
    });
    const monthlyTrend = Object.values(monthBuckets)
      .sort((a, b) => a.key.localeCompare(b.key))
      .slice(-12)
      .map((m) => ({
        ...m,
        gmv: Math.round(m.gmv),
        platformIncome: Math.round(m.platformIncome),
        expenses: Math.round(m.expenses),
        net: Math.round(m.platformIncome - m.expenses),
      }));

    // Settlement Aging Buckets (0-7d, 8-30d, 30+d overdue)
    const nowMs = Date.now();
    const aging = { d0_7Count: 0, d0_7Amount: 0, d8_30Count: 0, d8_30Amount: 0, d30PlusCount: 0, d30PlusAmount: 0 };
    [...pendingVenueBookings.map((b) => ({ amt: b.ownerEarnings || 0, dt: b.createdAt })), ...pendingSvcBookings.map((b) => ({ amt: getSvcPayout(b), dt: b.createdAt }))].forEach((p) => {
      const days = Math.floor((nowMs - new Date(p.dt).getTime()) / (1000 * 60 * 60 * 24));
      if (days <= 7) { aging.d0_7Count += 1; aging.d0_7Amount += p.amt; }
      else if (days <= 30) { aging.d8_30Count += 1; aging.d8_30Amount += p.amt; }
      else { aging.d30PlusCount += 1; aging.d30PlusAmount += p.amt; }
    });

    const ambPending = periodAmbPayouts.filter((a) => ['pending', 'processing'].includes(a.status)).reduce((s, a) => s + Number(a.amount || 0), 0);
    const ambPaid = periodAmbPayouts.filter((a) => a.status === 'completed').reduce((s, a) => s + Number(a.amount || 0), 0);

    res.json({
      success: true,
      reports: {
        revenue: {
          total: totalRevenue,
          platformFee: Math.round(totalPlatformFee),
          venuePlatformFee: Math.round(venuePlatformFeeTotal),
          servicePlatformFee: Math.round(svcPlatformFeeTotal),
          subscriptionRevenue: Math.round(subscriptionRevenue),
          subscriptionBase: Math.round(subscriptionBase),
          subscriptionGST: Math.round(subscriptionGST),
          subscriptionCount: paidSubs.length,
          subscriptionsByPlan,
          totalPlatformIncome,
          ownerEarnings: Math.round(ownerEarnings),
          vendorEarnings: Math.round(vendorEarnings),
          venueGST: Math.round(venueGSTTotal),
          serviceGST: Math.round(serviceGSTTotal),
          discountGiven: Math.round(discountTotal),
          serviceRevenue: svcRevenue,
          grandTotal: Math.round(totalRevenue + svcRevenue + subscriptionRevenue),
          average: paidBookings.length > 0 ? Math.round(totalRevenue / paidBookings.length) : 0
        },
        profitLoss: {
          totalPlatformIncome,
          bookingFeeIncome: Math.round(totalPlatformFee),
          subscriptionIncome: Math.round(subscriptionRevenue),
          totalExpenses: Math.round(totalExpenses),
          directLiabilities: Math.round(directLiabilities),
          netProfit,
          profitMarginPct,
        },
        taxSummary: {
          platformFeeGST: Math.round(platformFeeGST),
          subscriptionGST: Math.round(subscriptionGST),
          venueBookingGST: Math.round(venueGSTTotal),
          serviceBookingGST: Math.round(serviceGSTTotal),
          totalOutputGST: Math.round(platformFeeGST + subscriptionGST),
          expenseGSTInput: Math.round(expenseGSTInput),
          netGstPayableEstimate: Math.round(Math.max(0, platformFeeGST + subscriptionGST - expenseGSTInput)),
        },
        monthlyTrend,
        cityBreakdown,
        bookings: {
          total: allBookings.length,
          completed: allBookings.filter(b => b.status === 'completed').length,
          confirmed: allBookings.filter(b => b.status === 'confirmed').length,
          pending: allBookings.filter(b => b.status === 'pending').length,
          cancelled: allBookings.filter(b => b.status === 'cancelled').length,
          serviceTotal: allSvcBookings.length,
          servicePaid: paidSvcBookings.length
        },
        venues: { total: totalVenues, approved: approvedVenues, pending: pendingVenues, rejected: rejectedVenues, avgBookings: approvedVenues > 0 ? Math.round(allBookings.length / approvedVenues) : 0 },
        users: { total: totalUsers, customers, owners, vendors, newInPeriod: newUsers },
        services: { total: totalServices, approved: approvedServices },
        payments: {
          paid: paymentGroups.paid, paidAmount: paymentGroups.paidAmt,
          pending: paymentGroups.pending, pendingAmount: paymentGroups.pendingAmt,
          failed: paymentGroups.failed, failedAmount: paymentGroups.failedAmt,
          refunded: paymentGroups.refunded, refundedAmount: paymentGroups.refundedAmt
        },
        topVenues,
        topOwners,
        topVendors,
        topServices,
        svcByStatus,
        svcPayments: {
          paid: svcPayGroups.paid, paidAmount: svcPayGroups.paidAmt,
          pending: svcPayGroups.pending, pendingAmount: svcPayGroups.pendingAmt,
          failed: svcPayGroups.failed, failedAmount: svcPayGroups.failedAmt
        },
        settlements: {
          totalSettled: Math.round(venueSettled + serviceSettled),
          totalPending: Math.round(venuePending + servicePending),
          venueSettled: Math.round(venueSettled),
          venuePending: Math.round(venuePending),
          serviceSettled: Math.round(serviceSettled),
          servicePending: Math.round(servicePending),
          venueFailedCount: allBookings.filter(b => b.settlementStatus === 'failed').length,
          serviceFailedCount: allSvcBookings.filter(b => b.settlementStatus === 'failed').length,
          ambassadorPaid: Math.round(ambPaid),
          ambassadorPending: Math.round(ambPending),
          aging: {
            d0_7Count: aging.d0_7Count, d0_7Amount: Math.round(aging.d0_7Amount),
            d8_30Count: aging.d8_30Count, d8_30Amount: Math.round(aging.d8_30Amount),
            d30PlusCount: aging.d30PlusCount, d30PlusAmount: Math.round(aging.d30PlusAmount),
          },
          records: settlementRecords
        }
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};


// @desc    Get terms and conditions
// @route   GET /api/admin/terms
exports.getTermsConditions = async (req, res) => {
  try {
    let terms = await TermsConditions.findOne().sort('-createdAt');
    
    // Create default terms if none exist
    if (!terms) {
      terms = await TermsConditions.create({
        bookingTerms: [
          { point: 'This quotation is valid for 7 days from the date of issue.', order: 1 },
          { point: 'This is a booking request and not a confirmed booking. Final confirmation subject to venue owner approval.', order: 2 },
          { point: 'Payment to be made after venue owner confirmation through RentalMeet platform.', order: 3 },
          { point: 'Cancellation policy: Full refund if cancelled 48 hours before booking date, 50% refund if cancelled 24 hours before, no refund for same-day cancellations.', order: 4 },
          { point: 'Customer is responsible for any damages to the venue property during the event.', order: 5 }
        ],
        cancellationPolicy: 'Full refund if cancelled 48 hours before booking date, 50% refund if cancelled 24 hours before, no refund for same-day cancellations.',
        paymentTerms: 'Payment to be made after venue owner confirmation through RentalMeet platform.',
        quotationValidity: 7
      });
    }
    
    res.json({
      success: true,
      terms
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Update terms and conditions
// @route   PUT /api/admin/terms
exports.updateTermsConditions = async (req, res) => {
  try {
    const { bookingTerms, cancellationPolicy, paymentTerms, quotationValidity, venueOnboardingTerms, vendorOnboardingTerms } = req.body;
    const latest = await TermsConditions.findOne().sort('-createdAt').lean();

    const terms = await TermsConditions.create({
      bookingTerms: bookingTerms !== undefined ? bookingTerms : (latest?.bookingTerms || []),
      cancellationPolicy: cancellationPolicy !== undefined ? cancellationPolicy : latest?.cancellationPolicy,
      paymentTerms: paymentTerms !== undefined ? paymentTerms : latest?.paymentTerms,
      quotationValidity: quotationValidity !== undefined ? quotationValidity : latest?.quotationValidity,
      venueOnboardingTerms: venueOnboardingTerms !== undefined ? venueOnboardingTerms : latest?.venueOnboardingTerms,
      vendorOnboardingTerms: vendorOnboardingTerms !== undefined ? vendorOnboardingTerms : latest?.vendorOnboardingTerms,
      updatedBy: req.user.id
    });
    
    res.json({
      success: true,
      message: 'Terms and conditions updated successfully',
      terms
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// Hero Slides Management
const HeroSlide = require('../models/HeroSlide');
const { uploadToStorage } = require('../config/storage');

// @desc    Get all hero slides
// @route   GET /api/admin/hero-slides
exports.getAllHeroSlides = async (req, res) => {
  try {
    const slides = await HeroSlide.find().sort({ order: 1 });
    res.json({
      success: true,
      data: slides
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Create hero slide
// @route   POST /api/admin/hero-slides
exports.createHeroSlide = async (req, res) => {
  try {
    const { 
      title = '', 
      subtitle = '', 
      description = '', 
      buttonText = 'Browse Venues', 
      buttonLink = '/venues', 
      order = 0,
      mediaType = 'image',
      videoUrl = '',
      mobileVideoUrl = '',
      imageOpacity = 100,
      overlayOpacity = 50
    } = req.body;

    const file = req.file || (req.files?.image?.[0]) || (req.files?.video?.[0]) || (req.files?.media?.[0]);
    const mobileImageFile = req.files?.mobileImage?.[0];
    const mobileVideoFile = req.files?.mobileVideo?.[0];

    let imageUrl = req.body.image || '';
    let mobileImageUrl = req.body.mobileImage || '';
    let finalVideoUrl = videoUrl || (typeof req.body.video === 'string' ? req.body.video : '');
    let finalMobileVideoUrl = mobileVideoUrl || (typeof req.body.mobileVideo === 'string' ? req.body.mobileVideo : '');

    if (file) {
      const isVideo = file.mimetype.startsWith('video/') || /\.(mp4|webm|ogg|mov)$/i.test(file.originalname);
      const folder = isVideo ? 'hero-videos' : 'hero-slides';
      const result = await uploadToStorage(file.buffer, folder, {
        contentType: file.mimetype,
        originalName: file.originalname
      });
      if (isVideo || mediaType === 'video') {
        finalVideoUrl = result.secure_url;
      } else {
        imageUrl = result.secure_url;
      }
    }

    if (mobileImageFile) {
      const resMobImg = await uploadToStorage(mobileImageFile.buffer, 'hero-slides', {
        contentType: mobileImageFile.mimetype,
        originalName: mobileImageFile.originalname
      });
      mobileImageUrl = resMobImg.secure_url;
    }

    if (mobileVideoFile) {
      const resMobVid = await uploadToStorage(mobileVideoFile.buffer, 'hero-videos', {
        contentType: mobileVideoFile.mimetype,
        originalName: mobileVideoFile.originalname
      });
      finalMobileVideoUrl = resMobVid.secure_url;
    }

    if (mediaType === 'image' && !imageUrl) {
      return res.status(400).json({
        success: false,
        message: 'Image is required for image slide'
      });
    }

    if (mediaType === 'video' && !finalVideoUrl) {
      return res.status(400).json({
        success: false,
        message: 'Video file or video URL is required for video slide'
      });
    }

    const slide = await HeroSlide.create({
      title: title ? title.trim() : '',
      subtitle: subtitle ? subtitle.trim() : '',
      description: description ? description.trim() : '',
      mediaType: mediaType || 'image',
      image: imageUrl,
      mobileImage: mobileImageUrl,
      video: finalVideoUrl,
      mobileVideo: finalMobileVideoUrl,
      imageOpacity: imageOpacity !== undefined ? Number(imageOpacity) : 100,
      overlayOpacity: overlayOpacity !== undefined ? Number(overlayOpacity) : 50,
      buttonText: buttonText || 'Browse Venues',
      buttonLink: buttonLink || '/venues',
      order: order !== undefined ? Number(order) : 0,
      isActive: req.body.isActive === 'false' || req.body.isActive === false ? false : true
    });

    memoryCache.del('public:hero-slides');
    res.status(201).json({
      success: true,
      data: slide
    });
  } catch (error) {
    console.error('Error creating hero slide:', error);
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Update hero slide
// @route   PUT /api/admin/hero-slides/:id
exports.updateHeroSlide = async (req, res) => {
  try {
    const { 
      title, 
      subtitle, 
      description, 
      buttonText, 
      buttonLink, 
      order, 
      isActive,
      mediaType,
      videoUrl,
      video,
      mobileVideoUrl,
      mobileVideo,
      mobileImage,
      imageOpacity,
      overlayOpacity
    } = req.body;
    
    const slide = await HeroSlide.findById(req.params.id);
    if (!slide) {
      return res.status(404).json({
        success: false,
        message: 'Hero slide not found'
      });
    }

    // Update fields (title is optional, can be set to empty string)
    if (title !== undefined) slide.title = title ? title.trim() : '';
    if (subtitle !== undefined) slide.subtitle = subtitle ? subtitle.trim() : '';
    if (description !== undefined) slide.description = description ? description.trim() : '';
    if (buttonText !== undefined) slide.buttonText = buttonText;
    if (buttonLink !== undefined) slide.buttonLink = buttonLink;
    if (order !== undefined) slide.order = Number(order);
    if (isActive !== undefined) slide.isActive = isActive === 'true' || isActive === true;
    if (mediaType !== undefined) slide.mediaType = mediaType;
    if (imageOpacity !== undefined) slide.imageOpacity = Number(imageOpacity);
    if (overlayOpacity !== undefined) slide.overlayOpacity = Number(overlayOpacity);

    const file = req.file || (req.files?.image?.[0]) || (req.files?.video?.[0]) || (req.files?.media?.[0]);
    const mobileImageFile = req.files?.mobileImage?.[0];
    const mobileVideoFile = req.files?.mobileVideo?.[0];

    if (file) {
      const isVideo = file.mimetype.startsWith('video/') || /\.(mp4|webm|ogg|mov)$/i.test(file.originalname);
      const folder = isVideo ? 'hero-videos' : 'hero-slides';
      const result = await uploadToStorage(file.buffer, folder, {
        contentType: file.mimetype,
        originalName: file.originalname
      });
      if (isVideo || (mediaType || slide.mediaType) === 'video') {
        slide.video = result.secure_url;
      } else {
        slide.image = result.secure_url;
      }
    }

    if (mobileImageFile) {
      const resMobImg = await uploadToStorage(mobileImageFile.buffer, 'hero-slides', {
        contentType: mobileImageFile.mimetype,
        originalName: mobileImageFile.originalname
      });
      slide.mobileImage = resMobImg.secure_url;
    } else if (mobileImage !== undefined) {
      slide.mobileImage = String(mobileImage || '').trim();
    }

    if (mobileVideoFile) {
      const resMobVid = await uploadToStorage(mobileVideoFile.buffer, 'hero-videos', {
        contentType: mobileVideoFile.mimetype,
        originalName: mobileVideoFile.originalname
      });
      slide.mobileVideo = resMobVid.secure_url;
    } else if (mobileVideoUrl !== undefined) {
      slide.mobileVideo = String(mobileVideoUrl || '').trim();
    } else if (mobileVideo !== undefined) {
      slide.mobileVideo = String(mobileVideo || '').trim();
    }

    if (videoUrl !== undefined && videoUrl.trim()) {
      slide.video = videoUrl.trim();
    } else if (video !== undefined && video.trim()) {
      slide.video = video.trim();
    }

    await slide.save();
    memoryCache.del('public:hero-slides');

    res.json({
      success: true,
      data: slide
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Delete hero slide
// @route   DELETE /api/admin/hero-slides/:id
exports.deleteHeroSlide = async (req, res) => {
  try {
    const slide = await HeroSlide.findById(req.params.id);
    if (!slide) {
      return res.status(404).json({
        success: false,
        message: 'Hero slide not found'
      });
    }

    await slide.deleteOne();
    memoryCache.del('public:hero-slides');

    res.json({
      success: true,
      message: 'Hero slide deleted successfully'
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Get active hero slides (public)
// @route   GET /api/hero-slides
exports.getActiveHeroSlides = async (req, res) => {
  try {
    const cached = memoryCache.get('public:hero-slides');
    if (cached) {
      res.set('X-Cache', 'HIT');
      res.set('Cache-Control', 'public, max-age=120, stale-while-revalidate=300');
      return res.json(cached);
    }
    const slides = await HeroSlide.find({ isActive: true }).sort({ order: 1 }).lean();
    const payload = { success: true, data: slides };
    memoryCache.set('public:hero-slides', payload, 120);
    res.set('X-Cache', 'MISS');
    res.set('Cache-Control', 'public, max-age=120, stale-while-revalidate=300');
    res.json(payload);
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// Contact Settings Management
const ContactSettings = require('../models/ContactSettings');

// @desc    Get contact settings
// @route   GET /api/admin/contact-settings
exports.getContactSettings = async (req, res) => {
  try {
    let settings = await ContactSettings.findOne();
    
    // Create default settings if none exist
    if (!settings) {
      settings = await ContactSettings.create({
        address: 'G-137, Gautam Nagar, Near Chokak Bridge, Bhopal',
        phone: '+91 8423796767',
        email: 'booking@rentalmeet.com',
        availability: '24/7 Available',
        filterSettings: {
          capacityMin: 10,
          capacityMax: 1000,
          priceMin: 1000,
          priceMax: 1000000
        }
      });
    }
    
    res.json({
      success: true,
      data: settings
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Update contact settings
// @route   PUT /api/admin/contact-settings
exports.updateContactSettings = async (req, res) => {
  try {
    const { address, address2, phone, phone2, email, email2, availability, socialMedia, filterSettings } = req.body;
    
    let settings = await ContactSettings.findOne();
    
    if (!settings) {
      // Create new if doesn't exist
      settings = await ContactSettings.create(req.body);
    } else {
      // Update existing
      if (address !== undefined) settings.address = address;
      if (address2 !== undefined) settings.address2 = address2;
      if (phone !== undefined) settings.phone = phone;
      if (phone2 !== undefined) settings.phone2 = phone2;
      if (email !== undefined) settings.email = email;
      if (email2 !== undefined) settings.email2 = email2;
      if (availability !== undefined) settings.availability = availability;
      if (socialMedia) settings.socialMedia = socialMedia;
      if (filterSettings) settings.filterSettings = filterSettings;
      
      await settings.save();
    }
    
    memoryCache.del('public:contact-settings');
    res.json({
      success: true,
      data: settings,
      message: 'Contact settings updated successfully'
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Get contact settings (public)
// @route   GET /api/contact-settings
exports.getPublicContactSettings = async (req, res) => {
  try {
    const cached = memoryCache.get('public:contact-settings');
    if (cached) {
      res.set('X-Cache', 'HIT');
      res.set('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
      return res.json(cached);
    }
    let settings = await ContactSettings.findOne().lean();
    
    if (!settings) {
      settings = {
        address: 'G-137, Gautam Nagar, Near Chokak Bridge, Bhopal',
        phone: '+91 8423796767',
        email: 'booking@rentalmeet.com',
        availability: '24/7 Available',
        socialMedia: {},
        filterSettings: {
          capacityMin: 10,
          capacityMax: 1000,
          priceMin: 1000,
          priceMax: 1000000
        }
      };
    }
    
    const payload = { success: true, data: settings };
    memoryCache.set('public:contact-settings', payload, 300);
    res.set('X-Cache', 'MISS');
    res.set('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
    res.json(payload);
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// Employee Management
const { generateUserId } = require('./authController');

// @desc    Get all employees
// @route   GET /api/admin/employees
exports.getAllEmployees = async (req, res) => {
  try {
    const employees = await User.find({ role: 'employee' })
      .select('-password')
      .populate('referredBy', 'name email userId')
      .populate({
        path: 'referrals.user',
        select: 'name email userId role'
      })
      .sort({ createdAt: -1 });

    const employeesWithEarnings = await Promise.all(employees.map(async (emp) => {
      if (!emp.employeeDetails) emp.employeeDetails = {};
      if (!emp.employeeDetails.photo) {
        emp.employeeDetails.photo = '/images/employee-placeholder.svg';
        await User.updateOne(
          { _id: emp._id, $or: [{ 'employeeDetails.photo': { $exists: false } }, { 'employeeDetails.photo': '' }, { 'employeeDetails.photo': null }] },
          { $set: { 'employeeDetails.photo': '/images/employee-placeholder.svg' } }
        ).catch(() => {});
      }
      const obj = emp.toObject();
      const details = obj.employeeDetails || {};
      if (details.employmentType === 'Permanent') {
        obj.earning = details.salary || 0;
      } else {
        obj.earning = details.contractDetails?.amount || 0;
      }
      return obj;
    }));

    res.json({
      success: true,
      count: employeesWithEarnings.length,
      data: employeesWithEarnings
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Create employee
// @route   POST /api/admin/employees
exports.createEmployee = async (req, res) => {
  try {
    const { name, email, phone, alternatePhone, address, city, state, pincode, password, employeeDetails } = req.body;

    const photoUrl = String(employeeDetails?.photo || '').trim();
    if (!photoUrl || photoUrl === '/images/employee-placeholder.svg') {
      return res.status(400).json({
        success: false,
        message: 'Employee profile photo is mandatory'
      });
    }

    // Check if user already exists
    const existingUser = await User.findOne({ $or: [{ email }, { phone }] });
    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: 'User with this email or phone already exists'
      });
    }

    // Generate userId for employee with EMP prefix
    const userId = await generateUserId('employee');

    // Create employee
    const employee = await User.create({
      userId,
      name,
      email,
      phone,
      alternatePhone,
      address,
      city,
      state,
      pincode,
      password,
      role: 'employee',
      isVerified: true, // Auto-verify employees
      employeeDetails: employeeDetails || {}
    });

    // Generate unique referral code for employee
    let newReferralCode;
    let isUnique = false;
    while (!isUnique) {
      newReferralCode = employee.generateReferralCode();
      const existingCode = await User.findOne({ referralCode: newReferralCode });
      if (!existingCode) {
        isUnique = true;
      }
    }
    employee.referralCode = newReferralCode;
    await employee.save();

    // Remove password from response
    const employeeData = employee.toObject();
    delete employeeData.password;

    res.status(201).json({
      success: true,
      data: employeeData,
      message: 'Employee created successfully'
    });
  } catch (error) {
    console.error('Create employee error:', error);
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Update employee
// @route   PUT /api/admin/employees/:id
exports.updateEmployee = async (req, res) => {
  try {
    const { name, email, phone, alternatePhone, address, city, state, pincode, password, employeeDetails } = req.body;

    const employee = await User.findById(req.params.id);
    if (!employee || employee.role !== 'employee') {
      return res.status(404).json({
        success: false,
        message: 'Employee not found'
      });
    }

    const updatedPhoto = String(employeeDetails?.photo || employee.employeeDetails?.photo || '').trim();
    if (!updatedPhoto || updatedPhoto === '/images/employee-placeholder.svg') {
      return res.status(400).json({
        success: false,
        message: 'Employee profile photo is mandatory when updating'
      });
    }

    // Check if email/phone is being changed and already exists
    if (email && email !== employee.email) {
      const existingEmail = await User.findOne({ email, _id: { $ne: req.params.id } });
      if (existingEmail) {
        return res.status(400).json({
          success: false,
          message: 'Email already in use'
        });
      }
    }

    if (phone && phone !== employee.phone) {
      const existingPhone = await User.findOne({ phone, _id: { $ne: req.params.id } });
      if (existingPhone) {
        return res.status(400).json({
          success: false,
          message: 'Phone already in use'
        });
      }
    }

    // Update fields
    if (name) employee.name = name;
    if (email) employee.email = email;
    if (phone) employee.phone = phone;
    if (alternatePhone !== undefined) employee.alternatePhone = alternatePhone;
    if (address !== undefined) employee.address = address;
    if (city !== undefined) employee.city = city;
    if (state !== undefined) employee.state = state;
    if (pincode !== undefined) employee.pincode = pincode;
    if (password) employee.password = password; // Will be hashed by pre-save hook
    
    // Update employee details
    if (employeeDetails) {
      employee.employeeDetails = {
        ...employee.employeeDetails,
        ...employeeDetails
      };
    }

    await employee.save({ validateBeforeSave: false });

    const employeeData = employee.toObject();
    delete employeeData.password;

    res.json({
      success: true,
      data: employeeData,
      message: 'Employee updated successfully'
    });
  } catch (error) {
    console.error('Update employee error:', error);
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Delete employee
// @route   DELETE /api/admin/employees/:id
exports.deleteEmployee = async (req, res) => {
  try {
    const employee = await User.findById(req.params.id);
    if (!employee || employee.role !== 'employee') {
      return res.status(404).json({
        success: false,
        message: 'Employee not found'
      });
    }

    await employee.deleteOne();

    res.json({
      success: true,
      message: 'Employee deleted successfully'
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Toggle employee status
// @route   PUT /api/admin/employees/:id/status
exports.toggleEmployeeStatus = async (req, res) => {
  try {
    const { isActive } = req.body;

    const employee = await User.findById(req.params.id);
    if (!employee || employee.role !== 'employee') {
      return res.status(404).json({
        success: false,
        message: 'Employee not found'
      });
    }

    employee.isActive = isActive;
    await employee.save();

    res.json({
      success: true,
      data: employee,
      message: `Employee ${isActive ? 'activated' : 'deactivated'} successfully`
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// ==================== SUBADMIN MANAGEMENT ====================

// @desc    Get all subadmins
// @route   GET /api/admin/subadmins
exports.getAllSubAdmins = async (req, res) => {
  try {
    const subadmins = await User.find({ role: 'subadmin' })
      .select('-password')
      .sort({ createdAt: -1 });

    res.json({
      success: true,
      count: subadmins.length,
      data: subadmins
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Create subadmin
// @route   POST /api/admin/subadmins
exports.createSubAdmin = async (req, res) => {
  try {
    const { name, email, phone, alternatePhone, address, city, state, pincode, password, permissions } = req.body;

    // Check if user already exists
    const existingUser = await User.findOne({ $or: [{ email }, { phone }] });
    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: 'User with this email or phone already exists'
      });
    }

    // Generate userId for subadmin with SUB prefix
    const userId = await generateUserId('subadmin');

    // Generate unique referral code
    const tempSubadmin = new User({ role: 'subadmin' });
    let newReferralCode;
    let isUnique = false;
    while (!isUnique) {
      newReferralCode = tempSubadmin.generateReferralCode();
      const existingCode = await User.findOne({ referralCode: newReferralCode });
      if (!existingCode) {
        isUnique = true;
      }
    }

    // Create subadmin with all data including referral code (single save)
    const subadmin = await User.create({
      userId,
      name,
      email,
      phone,
      alternatePhone,
      address,
      city,
      state,
      pincode,
      password,
      role: 'subadmin',
      isActive: true,
      permissions: permissions || {},
      referralCode: newReferralCode
    });

    // Remove password from response
    const subadminData = subadmin.toObject();
    delete subadminData.password;

    res.status(201).json({
      success: true,
      data: subadminData,
      message: 'SubAdmin created successfully'
    });
  } catch (error) {
    console.error('Create subadmin error:', error);
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Update subadmin
// @route   PUT /api/admin/subadmins/:id
exports.updateSubAdmin = async (req, res) => {
  try {
    const { name, email, phone, alternatePhone, address, city, state, pincode, password, permissions } = req.body;

    // Find subadmin with password field
    const subadmin = await User.findById(req.params.id).select('+password');
    if (!subadmin || subadmin.role !== 'subadmin') {
      return res.status(404).json({
        success: false,
        message: 'SubAdmin not found'
      });
    }

    // Check if email/phone is being changed and already exists
    if (email && email !== subadmin.email) {
      const existingEmail = await User.findOne({ email, _id: { $ne: req.params.id } });
      if (existingEmail) {
        return res.status(400).json({
          success: false,
          message: 'Email already in use'
        });
      }
    }

    if (phone && phone !== subadmin.phone) {
      const existingPhone = await User.findOne({ phone, _id: { $ne: req.params.id } });
      if (existingPhone) {
        return res.status(400).json({
          success: false,
          message: 'Phone already in use'
        });
      }
    }

    // Update fields
    if (name) subadmin.name = name;
    if (email) subadmin.email = email;
    if (phone) subadmin.phone = phone;
    if (alternatePhone !== undefined) subadmin.alternatePhone = alternatePhone;
    if (address !== undefined) subadmin.address = address;
    if (city !== undefined) subadmin.city = city;
    if (state !== undefined) subadmin.state = state;
    if (pincode !== undefined) subadmin.pincode = pincode;
    if (password && password.trim() !== '') subadmin.password = password; // Will be hashed by pre-save hook
    if (permissions !== undefined) subadmin.permissions = permissions;

    await subadmin.save();

    const subadminData = subadmin.toObject();
    delete subadminData.password;

    res.json({
      success: true,
      data: subadminData,
      message: 'SubAdmin updated successfully'
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Delete subadmin
// @route   DELETE /api/admin/subadmins/:id
exports.deleteSubAdmin = async (req, res) => {
  try {
    const subadmin = await User.findById(req.params.id);
    if (!subadmin || subadmin.role !== 'subadmin') {
      return res.status(404).json({
        success: false,
        message: 'SubAdmin not found'
      });
    }

    await subadmin.deleteOne();

    res.json({
      success: true,
      message: 'SubAdmin deleted successfully'
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Toggle subadmin status
// @route   PUT /api/admin/subadmins/:id/status
exports.toggleSubAdminStatus = async (req, res) => {
  try {
    const { isActive } = req.body;

    const subadmin = await User.findById(req.params.id);
    if (!subadmin || subadmin.role !== 'subadmin') {
      return res.status(404).json({
        success: false,
        message: 'SubAdmin not found'
      });
    }

    subadmin.isActive = isActive;
    await subadmin.save();

    res.json({
      success: true,
      data: subadmin,
      message: `SubAdmin ${isActive ? 'activated' : 'deactivated'} successfully`
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Get top venues performance analytics
// @route   GET /api/admin/payments/venue-analytics
exports.getVenueAnalytics = async (req, res) => {
  try {
    const { period = 'all' } = req.query;

    // Build date filter (strictly in IST / Asia/Kolkata)
    let dateMatch = {};
    const now = new Date();
    if (period === 'today') {
      dateMatch = { createdAt: { $gte: startOfDayIST(now) } };
    } else if (period === 'week') {
      dateMatch = { createdAt: { $gte: startOfDayIST(addDaysIST(now, -7)) } };
    } else if (period === 'month') {
      dateMatch = { createdAt: { $gte: startOfMonthIST(now) } };
    } else if (period === 'year') {
      dateMatch = { createdAt: { $gte: startOfYearIST(now) } };
    }

    const topVenues = await Booking.aggregate([
      { $match: { ...dateMatch } },
      {
        $group: {
          _id: '$venue',
          totalBookings:  { $sum: 1 },
          totalRevenue:   { $sum: '$amount' },
          paidRevenue:    { $sum: { $cond: [{ $eq: ['$paymentStatus', 'paid'] }, '$amount', 0] } },
          confirmedCount: { $sum: { $cond: [{ $eq: ['$status', 'confirmed'] }, 1, 0] } },
          completedCount: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
          cancelledCount: { $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, 1, 0] } },
          pendingCount:   { $sum: { $cond: [{ $eq: ['$status', 'pending'] }, 1, 0] } },
          ownerEarnings:  { $sum: '$ownerEarnings' },
          avgBookingValue:{ $avg: '$amount' },
        }
      },
      { $sort: { totalBookings: -1 } },
      { $limit: 10 },
      {
        $lookup: {
          from: 'venues',
          localField: '_id',
          foreignField: '_id',
          as: 'venue'
        }
      },
      { $unwind: { path: '$venue', preserveNullAndEmptyArrays: true } },
      {
        $project: {
          _id: 1,
          totalBookings: 1,
          totalRevenue: 1,
          paidRevenue: 1,
          confirmedCount: 1,
          completedCount: 1,
          cancelledCount: 1,
          pendingCount: 1,
          ownerEarnings: 1,
          avgBookingValue: 1,
          'venue.businessName': 1,
          'venue.location.city': 1,
          'venue.location.area': 1,
          'venue.images': 1,
          'venue.status': 1,
        }
      }
    ]);

    // Overall summary
    const summary = await Booking.aggregate([
      { $match: { ...dateMatch } },
      {
        $group: {
          _id: null,
          totalBookings: { $sum: 1 },
          totalRevenue:  { $sum: '$amount' },
          paidRevenue:   { $sum: { $cond: [{ $eq: ['$paymentStatus', 'paid'] }, '$amount', 0] } },
          uniqueVenues:  { $addToSet: '$venue' },
        }
      },
      {
        $project: {
          totalBookings: 1,
          totalRevenue: 1,
          paidRevenue: 1,
          uniqueVenueCount: { $size: '$uniqueVenues' }
        }
      }
    ]);

    res.set('Cache-Control', 'no-store');
    res.json({
      success: true,
      topVenues,
      summary: summary[0] || { totalBookings: 0, totalRevenue: 0, paidRevenue: 0, uniqueVenueCount: 0 }
    });
  } catch (error) {
    console.error('Venue analytics error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Settle venue booking payout manually or retry automatic
// @route   POST /api/admin/bookings/:id/settle
exports.settleBookingManual = async (req, res) => {
  try {
    const { method, transactionId, remarks } = req.body;
    const { settleBooking } = require('../utils/settlementHelper');

    const isManualSettlement = method === 'manual';
    const booking = await settleBooking(req.params.id, 'venue', {
      method: method || 'automatic',
      transactionId,
      remarks
    });

    const automaticSettlementFailed = !isManualSettlement && booking.settlementStatus === 'failed';

    res.status(automaticSettlementFailed ? 400 : 200).json({
      success: !automaticSettlementFailed,
      message: automaticSettlementFailed
        ? booking.settlementDetails?.remarks || 'Automatic settlement failed'
        : isManualSettlement ? 'Booking settled manually' : 'Automatic settlement processed',
      booking
    });
  } catch (error) {
    console.error('Settle booking error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Settle service booking payout manually or retry automatic
// @route   POST /api/admin/service-bookings/:id/settle
exports.settleServiceBookingManual = async (req, res) => {
  try {
    const { method, transactionId, remarks } = req.body;
    const { settleBooking } = require('../utils/settlementHelper');

    const isManualSettlement = method === 'manual';
    const booking = await settleBooking(req.params.id, 'service', {
      method: method || 'automatic',
      transactionId,
      remarks
    });

    const automaticSettlementFailed = !isManualSettlement && booking.settlementStatus === 'failed';

    res.status(automaticSettlementFailed ? 400 : 200).json({
      success: !automaticSettlementFailed,
      message: automaticSettlementFailed
        ? booking.settlementDetails?.remarks || 'Automatic service settlement failed'
        : isManualSettlement ? 'Service booking settled manually' : 'Automatic service settlement processed',
      booking
    });
  } catch (error) {
    console.error('Settle service booking error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// ==========================================
// AMBASSADOR MANAGEMENT (ADMIN)
// ==========================================

// @desc    Get all ambassadors
// @route   GET /api/admin/ambassadors
exports.getAllAmbassadors = async (req, res) => {
  try {
    const AmbassadorProfile = require('../models/AmbassadorProfile');
    const User = require('../models/User');
    const { status, level, activity, state, city, startDate, endDate, search, page = 1, limit = 15 } = req.query;

    const query = {};
    if (state && state !== 'all') {
      query['addressDetails.state'] = { $regex: String(state).trim(), $options: 'i' };
    }
    if (city && city !== 'all') {
      query['addressDetails.city'] = { $regex: String(city).trim(), $options: 'i' };
    }
    if (startDate || endDate) {
      query.createdAt = {};
      if (startDate) {
        query.createdAt.$gte = startOfDayIST(startDate);
      }
      if (endDate) {
        query.createdAt.$lte = endOfDayIST(endDate);
      }
    }
    if (status && status !== 'all') {
      query.$or = [
        { applicationStatus: status },
        { status: status }
      ];
    }
    if (level && level !== 'all') {
      const levelRegex = new RegExp(`^${level}`, 'i');
      query.$or = [
        { assignedLevel: levelRegex },
        { level: levelRegex }
      ];
    }

    if (search && search.trim()) {
      const s = search.trim();
      const regex = new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      const matchingUsers = await User.find({
        $or: [
          { name: regex },
          { email: regex },
          { phone: regex }
        ]
      }).select('_id');
      const matchingUserIds = matchingUsers.map(u => u._id);

      const searchConditions = [
        { ambassadorId: regex },
        { 'personalInfo.fullName': regex },
        { 'personalInfo.email': regex },
        { 'personalInfo.mobileNumber': regex },
        { 'addressDetails.city': regex },
        { 'addressDetails.state': regex },
        { user: { $in: matchingUserIds } }
      ];

      if (query.$or) {
        query.$and = [
          { $or: query.$or },
          { $or: searchConditions }
        ];
        delete query.$or;
      } else {
        query.$or = searchConditions;
      }
    }

    const pageNum = Math.max(1, parseInt(page) || 1);
    const limitNum = Math.max(1, parseInt(limit) || 15);
    const total = await AmbassadorProfile.countDocuments(query);
    const totalPages = Math.ceil(total / limitNum) || 1;
    const skip = (pageNum - 1) * limitNum;

    const profiles = await AmbassadorProfile.find(query)
      .populate('user', 'name email phone city state referralCode createdAt role')
      .populate('verifiedBy', 'name email')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limitNum);

    const now = new Date();

    const enrichedProfiles = await Promise.all(profiles.map(async (p) => {
      const pObj = p.toObject();
      const appStatus = p.applicationStatus || p.status || 'pending';
      pObj.status = appStatus;
      pObj.applicationStatus = appStatus;
      pObj.level = p.assignedLevel || p.level || 'LV.1 Venue Explorer';

      // Application Date & Approval Date
      pObj.applicationDate = p.createdAt;
      pObj.approvalDate = p.verifiedAt || null;

      // Active / Inactive Status based on 30-day rule:
      // If an Ambassador does not list even 1 venue within 30 days of approval, their ID is blocked/deactivated automatically.
      let isActive = p.isActive !== false;
      let activityStatus = 'active';
      let inactivityReason = p.deactivationReason || '';
      let daysSinceApproval = 0;
      let daysRemaining = 30;

      if (appStatus === 'approved') {
        const approvedTime = p.verifiedAt ? new Date(p.verifiedAt).getTime() : new Date(p.createdAt).getTime();
        daysSinceApproval = Math.floor((now.getTime() - approvedTime) / (1000 * 60 * 60 * 24));
        daysRemaining = Math.max(0, 30 - daysSinceApproval);

        const totalSubmitted = p.totalVenuesSubmitted || 0;
        if (totalSubmitted === 0 && daysSinceApproval > 30) {
          isActive = false;
          activityStatus = 'inactive_auto_blocked';
          inactivityReason = `Auto-deactivated: No venue listed within 30 days of approval (${daysSinceApproval} days inactive)`;
          if (p.isActive !== false) {
            await AmbassadorProfile.findByIdAndUpdate(p._id, {
              isActive: false,
              deactivationReason: inactivityReason,
              deactivatedAt: p.deactivatedAt || now
            });
          }
        } else if (p.isActive === false) {
          activityStatus = 'inactive_admin_blocked';
          inactivityReason = p.deactivationReason || 'Blocked by administrator';
        } else {
          isActive = true;
          activityStatus = totalSubmitted > 0 ? 'active' : 'active_grace_period';
        }
      } else if (appStatus === 'rejected') {
        isActive = false;
        activityStatus = 'rejected';
        inactivityReason = p.rejectionReason || 'Application rejected';
      } else {
        isActive = false;
        activityStatus = 'pending_review';
      }

      pObj.isActive = isActive;
      pObj.activityStatus = activityStatus;
      pObj.inactivityReason = inactivityReason;
      pObj.daysSinceApproval = daysSinceApproval;
      pObj.daysRemaining = daysRemaining;

      return pObj;
    }));

    // Overview Stats
    const totalAll = await AmbassadorProfile.countDocuments({});
    const approvedCount = await AmbassadorProfile.countDocuments({ $or: [{ applicationStatus: 'approved' }, { status: 'approved' }] });
    const pendingCount = await AmbassadorProfile.countDocuments({ $or: [{ applicationStatus: 'pending' }, { status: 'pending' }] });
    const rejectedCount = await AmbassadorProfile.countDocuments({ $or: [{ applicationStatus: 'rejected' }, { status: 'rejected' }] });

    res.json({
      success: true,
      count: enrichedProfiles.length,
      total,
      totalCount: total,
      pages: totalPages,
      totalPages,
      currentPage: pageNum,
      stats: {
        total: totalAll,
        approved: approvedCount,
        pending: pendingCount,
        rejected: rejectedCount
      },
      ambassadors: enrichedProfiles
    });
  } catch (error) {
    console.error('Get all ambassadors error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get single ambassador details
// @route   GET /api/admin/ambassadors/:id
exports.getAmbassadorDetails = async (req, res) => {
  try {
    const AmbassadorProfile = require('../models/AmbassadorProfile');
    const AmbassadorReward = require('../models/AmbassadorReward');
    const { decrypt } = require('../utils/encryption');

    const profile = await AmbassadorProfile.findById(req.params.id)
      .populate('user', 'name email phone city state referralCode createdAt role')
      .populate('verifiedBy', 'name email');

    if (!profile) {
      return res.status(404).json({ success: false, message: 'Ambassador profile not found' });
    }

    const venues = await Venue.find({ ambassador: profile.user?._id })
      .select('businessName sku location status totalBookings totalEarnings createdAt')
      .sort({ createdAt: -1 });

    const rewards = await AmbassadorReward.find({ ambassador: profile.user?._id })
      .sort({ createdAt: -1 })
      .limit(20);

    const profileObj = profile.toObject();
    const appStatus = profile.applicationStatus || profile.status || 'pending';
    profileObj.status = appStatus;
    profileObj.applicationStatus = appStatus;
    profileObj.level = profile.assignedLevel || profile.level || 'LV.1 Venue Explorer';
    profileObj.applicationDate = profile.createdAt;
    profileObj.approvalDate = profile.verifiedAt || null;

    const now = new Date();
    const approvedTime = profile.verifiedAt ? new Date(profile.verifiedAt).getTime() : new Date(profile.createdAt).getTime();
    const daysSinceApproval = Math.floor((now.getTime() - approvedTime) / (1000 * 60 * 60 * 24));
    const daysRemaining = Math.max(0, 30 - daysSinceApproval);
    const totalSubmitted = profile.totalVenuesSubmitted || 0;

    let isActive = profile.isActive !== false;
    let activityStatus = 'active';
    let inactivityReason = profile.deactivationReason || '';

    if (appStatus === 'approved') {
      if (totalSubmitted === 0 && daysSinceApproval > 30) {
        isActive = false;
        activityStatus = 'inactive_auto_blocked';
        inactivityReason = `Auto-deactivated: No venue listed within 30 days of approval (${daysSinceApproval} days inactive)`;
      } else if (profile.isActive === false) {
        activityStatus = 'inactive_admin_blocked';
        inactivityReason = profile.deactivationReason || 'Blocked by administrator';
      } else {
        isActive = true;
        activityStatus = totalSubmitted > 0 ? 'active' : 'active_grace_period';
      }
    } else if (appStatus === 'rejected') {
      isActive = false;
      activityStatus = 'rejected';
      inactivityReason = profile.rejectionReason || 'Application rejected';
    } else {
      isActive = false;
      activityStatus = 'pending_review';
    }

    profileObj.isActive = isActive;
    profileObj.activityStatus = activityStatus;
    profileObj.inactivityReason = inactivityReason;
    profileObj.daysSinceApproval = daysSinceApproval;
    profileObj.daysRemaining = daysRemaining;

    if (profileObj.bankDetails?.accountNumber) {
      try {
        profileObj.bankDetails.accountNumber = decrypt(profileObj.bankDetails.accountNumber);
      } catch {}
    }

    res.json({
      success: true,
      ambassador: profileObj,
      venues,
      rewards
    });
  } catch (error) {
    console.error('Get ambassador details error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Update ambassador application status (Approve / Reject / Assign ID & Level / Toggle Active)
// @route   PUT /api/admin/ambassadors/:id/status
exports.updateAmbassadorStatus = async (req, res) => {
  const clientIp = extractClientIp(req);
  try {
    const AmbassadorProfile = require('../models/AmbassadorProfile');
    const User = require('../models/User');
    const {
      status,
      ambassadorId,
      assignedLevel,
      level,
      badge,
      cityPartnerCode,
      rejectionReason,
      isActive,
      deactivationReason
    } = req.body;

    const profile = await AmbassadorProfile.findById(req.params.id);
    if (!profile) {
      return res.status(404).json({ success: false, message: 'Ambassador not found' });
    }

    const previousState = {
      applicationStatus: profile.applicationStatus,
      isActive: profile.isActive,
      level: profile.assignedLevel || profile.level,
      badge: profile.badge,
      deactivationReason: profile.deactivationReason
    };

    const targetStatus = status || req.body.applicationStatus;
    if (targetStatus) {
      profile.applicationStatus = targetStatus;
      profile.status = targetStatus;
    }
    if (ambassadorId) profile.ambassadorId = ambassadorId;
    
    const targetLevel = assignedLevel || level;
    if (targetLevel) {
      profile.assignedLevel = targetLevel;
      profile.level = targetLevel;
    }
    
    if (badge) profile.badge = badge;
    if (cityPartnerCode) profile.cityPartnerCode = cityPartnerCode;
    if (rejectionReason) profile.rejectionReason = rejectionReason;

    let actionName = 'AMBASSADOR_STATUS_UPDATED';

    if (isActive !== undefined) {
      profile.isActive = Boolean(isActive);
      if (profile.isActive === false) {
        actionName = 'AMBASSADOR_DEACTIVATED';
        profile.deactivatedAt = new Date();
        profile.deactivationReason = deactivationReason || 'Deactivated by administrator';
      } else {
        actionName = 'AMBASSADOR_ACTIVATED';
        profile.deactivatedAt = undefined;
        profile.deactivationReason = undefined;
        // Refresh verifiedAt on re-activation so 30-day grace period is renewed
        profile.verifiedAt = new Date();
      }

      // Keep user.isActive synchronized
      if (profile.user) {
        await User.findByIdAndUpdate(profile.user, { isActive: profile.isActive });
      }
    }

    if (targetStatus === 'approved') {
      actionName = 'AMBASSADOR_APPROVED';
      if (!profile.verifiedAt) {
        profile.verifiedAt = new Date();
      }
      profile.verifiedBy = req.user._id;

      // Upgrade user role to ambassador in User collection
      if (profile.user) {
        await User.findByIdAndUpdate(profile.user, { role: 'ambassador', isActive: true });
        console.log(`[AMBASSADOR APPROVAL] Upgraded user ${profile.user} role to 'ambassador'`);
      }
    } else if (targetStatus === 'rejected') {
      actionName = 'AMBASSADOR_REJECTED';
    }

    // Push into status history
    if (!profile.statusHistory) profile.statusHistory = [];
    profile.statusHistory.push({
      action: actionName,
      status: profile.applicationStatus,
      isActive: profile.isActive,
      reason: profile.deactivationReason || rejectionReason || '',
      changedBy: {
        userId: req.user._id,
        name: req.user.name,
        email: req.user.email,
        role: req.user.role
      },
      ipAddress: clientIp,
      timestamp: new Date()
    });

    await profile.save({ validateBeforeSave: false });

    const shouldNotifyAmbStatus =
      (targetStatus && targetStatus !== previousState.applicationStatus && ['approved', 'rejected'].includes(targetStatus)) ||
      (isActive !== undefined && Boolean(isActive) === false && previousState.isActive !== false);
    if (shouldNotifyAmbStatus) {
      const ambUser = profile.user ? await User.findById(profile.user).select('name email').lean().catch(() => null) : null;
      sendAmbassadorStatusEmail({
        email: profile.personalInfo?.email || ambUser?.email,
        name: profile.personalInfo?.fullName || ambUser?.name,
        ambassadorId: profile.ambassadorId,
        status: profile.applicationStatus,
        level: profile.assignedLevel || profile.level,
        badge: profile.badge,
        reason: profile.deactivationReason || rejectionReason,
        isActive: profile.isActive
      }).catch(() => {});
    }

    // Global audit log entry
    logStatusChange(req, {
      category: 'AMBASSADOR',
      action: actionName,
      status: 'SUCCESS',
      targetType: 'AmbassadorProfile',
      targetId: profile._id,
      targetName: profile.personalInfo?.fullName || profile.ambassadorId || 'Ambassador',
      previousState,
      newState: {
        applicationStatus: profile.applicationStatus,
        isActive: profile.isActive,
        level: profile.assignedLevel,
        badge: profile.badge,
        deactivationReason: profile.deactivationReason
      },
      reason: profile.deactivationReason || rejectionReason || '',
      details: {
        ambassadorId: profile.ambassadorId,
        userId: profile.user,
        cityPartnerCode: profile.cityPartnerCode
      }
    });

    const profileObj = profile.toObject();
    profileObj.status = profile.applicationStatus || targetStatus;
    profileObj.level = profile.assignedLevel || targetLevel;
    profileObj.applicationDate = profile.createdAt;
    profileObj.approvalDate = profile.verifiedAt || null;

    res.json({
      success: true,
      message: `Ambassador profile updated successfully`,
      ambassador: profileObj
    });
  } catch (error) {
    console.error('Update ambassador status error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get all ambassador payout requests
// @route   GET /api/admin/ambassador-payouts
exports.getAllAmbassadorPayouts = async (req, res) => {
  try {
    const AmbassadorPayout = require('../models/AmbassadorPayout');
    const { status } = req.query;

    const query = {};
    if (status && status !== 'all') {
      query.status = status;
    }

    const payouts = await AmbassadorPayout.find(query)
      .populate('ambassador', 'name email phone referralCode')
      .populate('profile', 'ambassadorId assignedLevel badge personalInfo bankDetails')
      .sort({ createdAt: -1 });

    res.json({
      success: true,
      count: payouts.length,
      payouts
    });
  } catch (error) {
    console.error('Get all ambassador payouts error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Update ambassador payout status (Complete / Reject)
// @route   PUT /api/admin/ambassador-payouts/:id/status
exports.updateAmbassadorPayoutStatus = async (req, res) => {
  try {
    const AmbassadorPayout = require('../models/AmbassadorPayout');
    const AmbassadorProfile = require('../models/AmbassadorProfile');
    const { status, transactionReference, rejectionReason, notes } = req.body;

    const payout = await AmbassadorPayout.findById(req.params.id);
    if (!payout) {
      return res.status(404).json({ success: false, message: 'Payout request not found' });
    }

    const prevStatus = payout.status;
    payout.status = status;
    payout.processedBy = req.user._id;
    payout.processedAt = new Date();
    if (transactionReference) payout.transactionReference = transactionReference;
    if (rejectionReason) payout.rejectionReason = rejectionReason;
    if (notes) payout.notes = notes;

    await payout.save();

    // If rejected (and wasn't already rejected), refund the amount back to ambassador's wallet once
    if (status === 'rejected' && prevStatus !== 'rejected') {
      await AmbassadorProfile.findByIdAndUpdate(payout.profile, {
        $inc: { walletBalance: payout.amount }
      });
    }

    if (['completed', 'rejected'].includes(status)) {
      const AmbassadorProfile = require('../models/AmbassadorProfile');
      AmbassadorProfile.findById(payout.profile)
        .populate('user', 'name email')
        .lean()
        .then((prof) => {
          const email = prof?.personalInfo?.email || prof?.user?.email;
          const name = prof?.personalInfo?.fullName || prof?.user?.name;
          return sendAmbassadorPayoutStatusEmail({ email, name, payout, eventType: status });
        })
        .catch(() => {});
    }

    res.json({
      success: true,
      message: `Payout request marked as ${status}`,
      payout
    });
  } catch (error) {
    console.error('Update ambassador payout status error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Verify or Reject Ambassador Venue Reel (+Rs. 100 Bonus for Royalty Program 2)
// @route   PUT /api/admin/venues/:id/reel-verify
// @access  Private (Admin)
exports.verifyAmbassadorReel = async (req, res) => {
  try {
    const action = String(req.body.action || req.body.status || '').toLowerCase();
    const reason = String(req.body.reason || req.body.rejectionReason || '').trim();

    if (!['approve', 'approved', 'reject', 'rejected'].includes(action)) {
      return res.status(400).json({ success: false, message: 'Invalid action. Use approve or reject.' });
    }

    const venue = await Venue.findById(req.params.id);
    if (!venue) {
      return res.status(404).json({ success: false, message: 'Venue not found' });
    }
    if (!venue.ambassadorReel?.url) {
      return res.status(400).json({ success: false, message: 'No ambassador reel submitted for this venue.' });
    }

    const isApprove = action === 'approve' || action === 'approved';
    venue.ambassadorReel.status = isApprove ? 'approved' : 'rejected';
    venue.ambassadorReel.rejectionReason = isApprove ? '' : (reason || 'Reel did not meet verification guidelines.');
    venue.ambassadorReel.verifiedAt = new Date();
    venue.ambassadorReel.verifiedBy = req.user._id;
    await venue.save({ validateBeforeSave: false });

    let rewardResult = null;
    if (isApprove && venue.ambassador && venue.ambassadorProgram === 'program_2' && venue.status === 'approved') {
      const { processVenueReelReward } = require('../utils/ambassadorRewardHelper');
      rewardResult = await processVenueReelReward(venue._id);
    }

    logAudit(req, {
      category: 'VENUE',
      action: isApprove ? 'AMBASSADOR_REEL_VERIFIED' : 'AMBASSADOR_REEL_REJECTED',
      status: 'SUCCESS',
      targetType: 'Venue',
      targetId: venue._id,
      targetName: venue.businessName,
      reason: isApprove ? 'Reel verified by Admin' : venue.ambassadorReel.rejectionReason,
      details: { program: venue.ambassadorProgram, reelUrl: venue.ambassadorReel.url, rewardResult }
    });

    res.json({
      success: true,
      message: isApprove
        ? (rewardResult?.success ? 'Reel verified & ₹100 bonus credited to Ambassador!' : 'Reel verified successfully!')
        : 'Reel rejected.',
      ambassadorReel: venue.ambassadorReel,
      rewardResult
    });
  } catch (error) {
    console.error('Verify ambassador reel error:', error);
    res.status(500).json({ success: false, message: error.message || 'Failed to verify reel' });
  }
};



