const mongoose = require('mongoose');
const Venue = require('../models/Venue');
const User = require('../models/User');
const { uploadToStorage } = require('../config/storage');
const { encrypt } = require('../utils/encryption');
const { sendVenueSubmissionEmail, sendVenueOwnerWelcomeCredentialsEmail } = require('../utils/emailService');
const { logAudit, logStatusChange, logSubmissionAttempt, extractClientIp } = require('../utils/auditLogger');
const memoryCache = require('../utils/cache');
const { resolveVenueTypes, getVenueSeoKeywords, buildVenueTypeQueryRegex, buildVenueTypeFilterCondition } = require('../utils/venueTypeHelper');
const { getUnavailableVenueIdsForDate, extractGeoPointFromMapLink } = require('../utils/bookingAvailabilityHelper');

const normalizeFoodType = (value) => {
  const key = String(value || '').toLowerCase().replace(/[\s_-]+/g, '');
  if (key === 'veg') return 'Veg';
  if (key === 'nonveg') return 'Non Veg';
  if (key === 'both') return 'Both';
  return '';
};

// @desc    Create new venue
// @route   POST /api/venues
exports.createVenue = async (req, res) => {
  const clientIp = extractClientIp(req);
  const venueData = req.body;
  const venueName = venueData?.businessName || 'Unnamed Venue';

  try {
    console.log('=== VENUE CREATION DEBUG ===');
    console.log('1. User:', req.user?.name, '(', req.user?.email, ') Role:', req.user?.role, 'IP:', clientIp);
    console.log('2. Requester ID:', req.user?.id);
    
    // Log submission attempt to safeguard all request payload data
    logSubmissionAttempt(req, {
      category: 'VENUE',
      action: 'VENUE_SUBMISSION_ATTEMPT',
      targetType: 'Venue',
      targetName: venueName,
      payload: venueData,
      status: 'ATTEMPT'
    });

    console.log('3. Received data keys:', Object.keys(venueData || {}));
    console.log('4. Business Name:', venueData?.businessName);
    console.log('5. City:', venueData?.location?.city);
    
    // Encrypt bank account number
    if (venueData.bankDetails && venueData.bankDetails.accountNumber) {
      venueData.bankDetails.accountNumber = encrypt(venueData.bankDetails.accountNumber);
    }
    
    let ownerUser = null;
    let autoPassword = null;
    let isNewAccount = false;

    // Check SubAdmin permission if request is from a subadmin
    if (req.user.role === 'subadmin') {
      const perms = req.user.permissions || {};
      const hasPerm = typeof perms.addVenue === 'boolean' ? perms.addVenue : perms.venues === true;
      if (!hasPerm) {
        return res.status(403).json({
          success: false,
          message: "You don't have permission to add new venues"
        });
      }
    }

    // Check if this is an Admin or City Venue Partner / Executive onboarding a venue for an owner
    const isAdminOnboarding = (req.user.role === 'admin' || req.user.role === 'subadmin') && venueData.ownerInfo && (venueData.ownerInfo.mobile || venueData.ownerInfo.email);
    const isCvpOnboarding = req.user.role === 'city_partner' || req.user.role === 'cvp_executive';

    // Set Owner & Ambassador or Admin/CVP Onboarding
    let ambassadorProfileRef = null;
    if (req.user.role === 'ambassador' || isAdminOnboarding || isCvpOnboarding) {
      if (req.user.role === 'ambassador') {
      const AmbassadorProfile = require('../models/AmbassadorProfile');
      const ambProfile = await AmbassadorProfile.findOne({ user: req.user.id });
      ambassadorProfileRef = ambProfile;
      if (ambProfile) {
        const approvedTime = ambProfile.verifiedAt ? new Date(ambProfile.verifiedAt).getTime() : new Date(ambProfile.createdAt).getTime();
        const daysSinceApproval = Math.floor((Date.now() - approvedTime) / (1000 * 60 * 60 * 24));
        const totalSubmitted = ambProfile.totalVenuesSubmitted || 0;
        
        if ((ambProfile.applicationStatus === 'approved' || ambProfile.status === 'approved') && totalSubmitted === 0 && daysSinceApproval > 30) {
          ambProfile.isActive = false;
          ambProfile.deactivationReason = `Auto-deactivated: No venue listed within 30 days of approval (${daysSinceApproval} days inactive)`;
          ambProfile.deactivatedAt = ambProfile.deactivatedAt || new Date();
          
          if (!ambProfile.statusHistory) ambProfile.statusHistory = [];
          ambProfile.statusHistory.push({
            action: 'AUTO_DEACTIVATE_30_DAYS',
            status: ambProfile.applicationStatus,
            isActive: false,
            reason: ambProfile.deactivationReason,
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

          // Log failure with complete request payload preserved
          logAudit(req, {
            category: 'AMBASSADOR',
            action: 'AMBASSADOR_AUTO_DEACTIVATED',
            status: 'FAILED',
            targetType: 'AmbassadorProfile',
            targetId: ambProfile._id,
            targetName: req.user.name,
            reason: ambProfile.deactivationReason,
            errorMessage: 'Ambassador auto-deactivated due to 30-day inactivity rule',
            details: {
              daysSinceApproval,
              totalSubmitted,
              submittedPayload: venueData
            }
          });

          return res.status(403).json({
            success: false,
            message: 'Your Ambassador account has been auto-deactivated because no venue was listed within 30 days of approval. Please contact support to reactivate.'
          });
        }
        
        if (ambProfile.isActive === false) {
          const blockReason = ambProfile.deactivationReason || 'Your Ambassador account is deactivated/blocked. Please contact support.';
          
          // Log submission failure with full payload
          logAudit(req, {
            category: 'AMBASSADOR',
            action: 'VENUE_SUBMISSION_BLOCKED_INACTIVE_AMBASSADOR',
            status: 'FAILED',
            targetType: 'AmbassadorProfile',
            targetId: ambProfile._id,
            targetName: req.user.name,
            reason: blockReason,
            errorMessage: blockReason,
            details: { submittedPayload: venueData }
          });

          return res.status(403).json({
            success: false,
            message: blockReason
          });
        }
      }
    }

      const ownerInfo = venueData.ownerInfo || {};
      const ownerMobile = (ownerInfo.mobile || '').trim();
      const ownerEmail = (ownerInfo.email || '').trim().toLowerCase();
      const ownerName = (ownerInfo.fullName || venueData.businessName + ' Owner').trim();

      if (!ownerMobile && !ownerEmail) {
        logAudit(req, {
          category: 'VENUE',
          action: 'VENUE_SUBMISSION_VALIDATION_FAILED',
          status: 'FAILED',
          targetType: 'Venue',
          targetName: venueName,
          errorMessage: 'Venue owner contact information (mobile or email) is required',
          details: { submittedPayload: venueData }
        });

        return res.status(400).json({
          success: false,
          message: 'Venue owner contact information (mobile or email) is required to onboard a venue.'
        });
      }

      // Look up existing owner user by mobile or email (scoped to owner role)
      if (ownerMobile) {
        ownerUser = await User.findOne({ phone: ownerMobile, role: 'owner' });
      }
      if (!ownerUser && ownerEmail) {
        ownerUser = await User.findOne({ email: ownerEmail, role: 'owner' });
      }

      if (ownerUser) {
        // Upgrade customer to owner role if needed
        if (ownerUser.role === 'customer') {
          ownerUser.role = 'owner';
          if (!ownerUser.statusHistory) ownerUser.statusHistory = [];
          ownerUser.statusHistory.push({
            action: 'ROLE_UPGRADE_TO_OWNER',
            role: 'owner',
            isActive: ownerUser.isActive,
            reason: isCvpOnboarding
              ? `Upgraded during venue onboarding by ${req.user.role === 'cvp_executive' ? 'Venue Executive' : 'City Partner'} (${req.user.name})`
              : isAdminOnboarding
                ? `Upgraded during venue onboarding by Admin (${req.user.name})`
                : 'Upgraded during venue onboarding by ambassador',
            changedBy: {
              userId: req.user._id,
              name: req.user.name,
              email: req.user.email,
              role: req.user.role
            },
            ipAddress: clientIp,
            timestamp: new Date()
          });
          await ownerUser.save();
        }
        console.log(`[VENUE ONBOARDING] Linked venue to existing Owner user: ${ownerUser._id} (${ownerUser.phone || ownerUser.email})`);
      } else {
        // Auto-create new Owner account
        isNewAccount = true;
        const fallbackEmail = ownerEmail || `owner.${ownerMobile || Date.now()}@rentalmeet.com`;
        autoPassword = `RM@${(ownerMobile || '1234567890').slice(-4)}${Math.floor(100 + Math.random() * 900)}`;
        const creatorLabel = isCvpOnboarding
          ? `${req.user.role === 'cvp_executive' ? 'Venue Executive' : 'City Partner'} (${req.user.name})`
          : isAdminOnboarding
            ? `Admin (${req.user.name})`
            : `Ambassador (${req.user.name})`;

        ownerUser = await User.create({
          name: ownerName,
          phone: ownerMobile || undefined,
          email: fallbackEmail,
          password: autoPassword,
          role: 'owner',
          isPhoneVerified: true,
          isEmailVerified: !!ownerEmail,
          statusHistory: [{
            action: 'ACCOUNT_AUTO_CREATED_ON_VENUE_ONBOARD',
            role: 'owner',
            isActive: true,
            reason: `Auto-created during venue registration by ${creatorLabel}`,
            changedBy: {
              userId: req.user._id,
              name: req.user.name,
              email: req.user.email,
              role: req.user.role
            },
            ipAddress: clientIp,
            timestamp: new Date()
          }]
        });
        console.log(`[VENUE ONBOARDING] ✨ Auto-created new Owner Account: ID=${ownerUser._id}, Phone=${ownerUser.phone}, Email=${ownerUser.email}`);
      }

      venueData.owner = ownerUser._id;
      if (req.user.role === 'ambassador') {
        venueData.ambassador = req.user.id;
        venueData.listingSource = 'ambassador';
        venueData.onboardingPhase = 1;
        venueData.isProvisional = true;
        // Also attribute to CityPartner if this Ambassador is linked to a CVP territory
        try {
          const { resolveListingCvpAttribution } = require('../utils/cvpLedgerService');
          const cvpAttr = await resolveListingCvpAttribution(req.user);
          if (cvpAttr) {
            venueData.cityPartner = cvpAttr.cityPartner;
            venueData.cityPartnerExecutive = cvpAttr.cityPartnerExecutive;
          }
        } catch {}
        const { syncAmbassadorMonthlyPlan, toISTMonthKey } = require('../utils/ambassadorRewardHelper');
        if (ambassadorProfileRef) {
          await syncAmbassadorMonthlyPlan(ambassadorProfileRef);
          const curMonth = toISTMonthKey(new Date());
          if (!ambassadorProfileRef.royaltyProgramLockedMonth) {
            ambassadorProfileRef.royaltyProgramLockedMonth = curMonth;
            await ambassadorProfileRef.save({ validateBeforeSave: false });
          }
        }
        venueData.ambassadorProgram = ambassadorProfileRef?.royaltyProgram || 'program_1';
        if (req.body.ambassadorReelUrl && String(req.body.ambassadorReelUrl).trim()) {
          venueData.ambassadorReel = {
            url: String(req.body.ambassadorReelUrl).trim(),
            publicId: String(req.body.ambassadorReelPublicId || '').trim(),
            status: 'pending',
            submittedAt: new Date()
          };
        }
      } else if (isCvpOnboarding) {
        venueData.listingSource = 'city_partner';
        venueData.onboardingPhase = 1;
        venueData.isProvisional = false;
        venueData.status = 'pending';
        try {
          const { resolveListingCvpAttribution } = require('../utils/cvpLedgerService');
          const cvpAttr = await resolveListingCvpAttribution(req.user);
          if (cvpAttr) {
            venueData.cityPartner = cvpAttr.cityPartner;
            venueData.cityPartnerExecutive = cvpAttr.cityPartnerExecutive;
          }
        } catch {}
      } else {
        venueData.listingSource = 'admin';
        venueData.addedByAdmin = req.user._id || req.user.id;
        venueData.onboardingPhase = 1;
        venueData.isProvisional = false;
        venueData.status = venueData.status || 'approved';
      }
      if (!venueData.ownerInfo.authorisedPerson) {
        venueData.ownerInfo.authorisedPerson = {
          name: ownerName,
          fullName: ownerName,
          phone: ownerMobile,
          mobile: ownerMobile,
          email: ownerEmail
        };
      }
    } else {
      venueData.owner = req.user.id;
      // Enforce subscription plan venue listing & photo limits for owners
      try {
        const {
          hasAnyPaidSubscription,
          getEffectiveEntitySubscription
        } = require('./subscriptionController');
        const currentVenuesCount = await Venue.countDocuments({ owner: req.user.id });
        const paidUnlock = currentVenuesCount >= 1 ? await hasAnyPaidSubscription(req.user.id, 'owner') : false;
        if (currentVenuesCount >= 1 && !paidUnlock) {
          const subInfo = await getEffectiveEntitySubscription({ userId: req.user.id, role: 'owner' });
          return res.status(403).json({
            success: false,
            limitReached: true,
            requiresUpgrade: true,
            currentPlan: subInfo.plan || 'free',
            currentPlanName: subInfo.details?.name || 'Free Plan',
            maxVenues: 1,
            currentVenuesCount,
            message: 'Free Plan allows 1 Venue listing. Please subscribe to a Paid Plan (starting at ₹499/mo) on any venue to unlock new venue listings.'
          });
        }
        const photoSub = await getEffectiveEntitySubscription({ userId: req.user.id, role: 'owner' });
        const maxPhotos = photoSub.details?.limits?.photosPerVenue ?? 3;
        if (Array.isArray(venueData.images) && venueData.images.length > maxPhotos) {
          return res.status(403).json({
            success: false,
            limitReached: true,
            requiresUpgrade: true,
            currentPlan: photoSub.plan || 'free',
            maxPhotos,
            message: `Your ${photoSub.details?.name || 'Free Plan'} allows up to ${maxPhotos} profile photos per venue. Please upgrade or reduce photos to continue.`
          });
        }
      } catch (subErr) {
        console.error('Subscription venue limit check error:', subErr.message);
      }
    }
    console.log('11. Owner set:', venueData.owner);

    // Normalization & Defaults for Phase-1 and general submissions
    venueData.foodType = normalizeFoodType(venueData.foodType) || 'Veg';

    if (venueData.termsAccepted === undefined) {
      venueData.termsAccepted = true;
    }

    venueData.location = venueData.location || {};
    if (!venueData.location.area) venueData.location.area = venueData.location.city || '';
    if (!venueData.location.landmark) venueData.location.landmark = venueData.location.address || '';
    if (!venueData.location.pincode) venueData.location.pincode = '000000';
    if (!venueData.location.googleMapLink) venueData.location.googleMapLink = '';

    if (venueData.location.parkingDetails) {
      const pd = venueData.location.parkingDetails;
      venueData.location.parkingDetails = {
        type: pd.type || 'None',
        carsCapacity: Number(pd.carsCapacity || pd.cars?.capacity || 0),
        twoWheelerCapacity: Number(pd.twoWheelerCapacity || pd.twoWheelers?.capacity || 0),
        carCharges: Number(pd.carCharges || pd.cars?.chargePerVehicle || 0),
        twoWheelerCharges: Number(pd.twoWheelerCharges || pd.twoWheelers?.chargePerVehicle || 0),
        valetAvailable: Boolean(pd.valetAvailable || pd.valetParking)
      };
    } else {
      venueData.location.parkingDetails = {
        type: 'None',
        carsCapacity: 0,
        twoWheelerCapacity: 0,
        carCharges: 0,
        twoWheelerCharges: 0
      };
    }
    delete venueData.location.parkingAvailability;
    delete venueData.parkingDetails;

    if (!venueData.description || !venueData.description.trim()) {
      const city = venueData.location?.city || '';
      const state = venueData.location?.state || '';
      const locStr = [city, state].filter(Boolean).join(', ');
      const vType = Array.isArray(venueData.venueType) && venueData.venueType.length > 0
        ? venueData.venueType.join(' / ')
        : 'Venue';
      venueData.description = `${venueData.businessName} is a premier ${vType.toLowerCase()}${locStr ? ` located in ${locStr}` : ''}. Featuring spacious event areas, modern amenities, and dedicated hospitality, it is ideal for weddings, conferences, banquets, and celebrations.`;
    }

    // Auto-map pricing breakdown to legacy rates
    const { syncPricingLegacyRates } = require('../utils/venueSyncHelper');
    venueData.pricing = syncPricingLegacyRates(venueData.pricing || {});
    
    // Resolve canonical venueType names & ObjectId references
    if (venueData.venueType || venueData.venueTypeIds) {
      const resolvedTypes = await resolveVenueTypes({
        venueType: venueData.venueType,
        venueTypeIds: venueData.venueTypeIds
      });
      if (resolvedTypes) {
        venueData.venueType = resolvedTypes.venueType;
        venueData.venueTypeIds = resolvedTypes.venueTypeIds;
      }
    }

    // Attach initial status history
    venueData.statusHistory = [{
      action: isAdminOnboarding
        ? 'ADMIN_VENUE_CREATED'
        : isCvpOnboarding
          ? 'CVP_VENUE_SUBMITTED'
          : 'VENUE_SUBMITTED',
      status: venueData.status || (isAdminOnboarding ? 'approved' : 'pending'),
      isActive: true,
      reason: isAdminOnboarding
        ? `Onboarded directly by Admin: ${req.user.name} (${req.user.email})`
        : isCvpOnboarding
          ? `Onboarded by ${req.user.role === 'cvp_executive' ? (req.user.cvpTeamRole || 'Venue Executive') : 'City Partner'}: ${req.user.name} (${req.user.email || req.user.phone})`
          : (req.user.role === 'ambassador' ? `Submitted by Ambassador: ${req.user.name} (${req.user.email || req.user.phone})` : 'Submitted by Owner'),
      changedBy: {
        userId: req.user._id,
        name: req.user.name,
        email: req.user.email,
        role: req.user.role
      },
      ipAddress: clientIp,
      timestamp: new Date()
    }];

    // Create venue
    console.log('12. Creating venue in database...');
    const venue = await Venue.create(venueData);
    memoryCache.delByPrefix('venues:');

    if (req.user.role === 'ambassador') {
      try {
        const AmbassadorProfile = require('../models/AmbassadorProfile');
        await AmbassadorProfile.findOneAndUpdate(
          { user: req.user.id },
          { $inc: { totalVenuesSubmitted: 1 } }
        );
      } catch (err) {
        console.error('Error updating ambassador profile count:', err);
      }

      // Send Welcome & Login Credentials Email to Venue Owner
      if (ownerUser && ownerUser.email) {
        try {
          await sendVenueOwnerWelcomeCredentialsEmail({
            ownerEmail: ownerUser.email,
            ownerName: ownerUser.name,
            venueName: venue.businessName,
            ambassadorName: req.user.name,
            ambassadorPhone: req.user.phone,
            loginEmail: ownerUser.email,
            temporaryPassword: autoPassword,
            isNewAccount
          });
        } catch (emailErr) {
          console.error('[EMAIL] Failed to send owner credentials email:', emailErr.message);
        }
      }
    } else if ((isAdminOnboarding || isCvpOnboarding) && ownerUser && ownerUser.email) {
      try {
        const senderRoleLabel = isAdminOnboarding
          ? `RentalMeet Admin (${req.user.name})`
          : `${req.user.role === 'cvp_executive' ? 'RentalMeet Venue Executive' : 'RentalMeet City Partner'} (${req.user.name})`;
        await sendVenueOwnerWelcomeCredentialsEmail({
          ownerEmail: ownerUser.email,
          ownerName: ownerUser.name,
          venueName: venue.businessName,
          ambassadorName: senderRoleLabel,
          ambassadorPhone: req.user.phone || '',
          loginEmail: ownerUser.email,
          temporaryPassword: autoPassword,
          isNewAccount
        });
      } catch (emailErr) {
        console.error('[EMAIL] Failed to send owner credentials email on onboarding:', emailErr.message);
      }
    }

    // Global audit log on successful creation
    logAudit(req, {
      category: 'VENUE',
      action: isAdminOnboarding ? 'ADMIN_VENUE_CREATED' : isCvpOnboarding ? 'CVP_VENUE_CREATED' : 'VENUE_CREATED',
      status: 'SUCCESS',
      targetType: 'Venue',
      targetId: venue._id,
      targetName: venue.businessName,
      performedBy: {
        userId: req.user._id,
        name: req.user.name,
        email: req.user.email,
        role: req.user.role
      },
      newState: { status: venue.status, isActive: venue.isActive, sku: venue.sku },
      details: {
        sku: venue.sku,
        ownerId: venue.owner,
        ownerEmail: ownerUser?.email,
        ownerPhone: ownerUser?.phone,
        ambassadorId: venue.ambassador || null,
        cityPartnerId: venue.cityPartner || null,
        cityPartnerExecutiveId: venue.cityPartnerExecutive || null,
        city: venue.location?.city,
        area: venue.location?.area,
        listingSource: venue.listingSource,
        adminDetails: isAdminOnboarding ? {
          adminId: req.user._id,
          adminName: req.user.name,
          adminEmail: req.user.email,
          adminRole: req.user.role
        } : null
      }
    });

    console.log('13. Venue created successfully! ID:', venue._id, 'SKU:', venue.sku);
    console.log('   - ID:', venue._id);
    console.log('   - SKU:', venue.sku);
    console.log('   - Status:', venue.status);
    console.log('   - Amenities saved:', {
      basic: venue.amenities?.basic?.length || 0,
      beverages: venue.amenities?.beverages?.length || 0,
      food: venue.amenities?.refreshmentFood?.length || 0,
      thalis: venue.amenities?.lunchThalis?.length || 0
    });
    console.log('   - Images saved:', venue.images?.length || 0);
    console.log('   - Bank details encrypted:', !!venue.bankDetails?.accountNumber);
    
    // Notify Admin if ambassador or CVP/executive submitted a remark on the venue
    if ((req.user.role === 'ambassador' || isCvpOnboarding) && venue.ambassadorRemark && venue.ambassadorRemark.trim()) {
      try {
        const Notification = require('../models/Notification');
        if (!venue.ambassadorRemarkUpdatedAt) {
          venue.ambassadorRemarkUpdatedAt = new Date();
          await venue.save({ validateBeforeSave: false });
        }
        await Notification.create({
          role: 'admin',
          type: 'venue_remark',
          title: `Ambassador Remark: ${venue.businessName}`,
          body: `${req.user.name || 'Ambassador'}: ${venue.ambassadorRemark.trim()}`,
          data: {
            venueId: venue._id,
            sku: venue.sku,
            ambassadorName: req.user.name,
            remark: venue.ambassadorRemark.trim()
          }
        });
      } catch (notifErr) {
        console.error('Failed to create admin remark notification:', notifErr.message);
      }
    }

    // Send confirmation email to submitter
    try {
      if (req.user.email) {
        await sendVenueSubmissionEmail(req.user.email, venueData.businessName);
        console.log('14. Confirmation email sent to submitter');
      }
    } catch (emailError) {
      console.log('14. Submitter email send failed (non-critical):', emailError.message);
    }
    
    res.status(201).json({
      success: true,
      message: isAdminOnboarding
        ? 'Venue successfully created by Admin! Owner login credentials generated.'
        : isCvpOnboarding
          ? 'Venue onboarded and submitted for Admin approval! Owner login credentials generated.'
          : (req.user.role === 'ambassador'
              ? 'Venue provisionally submitted! Owner credentials generated.'
              : 'Venue submitted successfully. You will receive confirmation within 24-48 hours.'),
      venue,
      ownerCredentials: (req.user.role === 'ambassador' || isAdminOnboarding || isCvpOnboarding) && ownerUser ? {
        isNewAccount,
        loginId: ownerUser.email,
        email: ownerUser.email,
        phone: ownerUser.phone,
        name: ownerUser.name,
        password: autoPassword || '(Existing account password)',
        loginUrl: `${process.env.FRONTEND_URL || 'https://rentalmeet.com'}/login?role=owner`
      } : undefined
    });
  } catch (error) {
    console.error('=== VENUE CREATION ERROR ===');
    console.error('Error:', error.message);
    console.error('Stack:', error.stack);

    // Record complete failure audit log with full submitted payload
    logAudit(req, {
      category: 'VENUE',
      action: 'VENUE_CREATION_FAILED_EXCEPTION',
      status: 'FAILED',
      targetType: 'Venue',
      targetName: venueName,
      errorMessage: error.message,
      details: {
        errorStack: error.stack,
        submittedPayload: venueData
      }
    });

    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Upload venue images
// @route   POST /api/venues/:id/images
exports.uploadImages = async (req, res) => {
  try {
    const venue = await Venue.findById(req.params.id);
    
    if (!venue) {
      return res.status(404).json({
        success: false,
        message: 'Venue not found'
      });
    }
    
    // Check ownership
    if (venue.owner.toString() !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Not authorized'
      });
    }
    
    const files = req.files;
    const { category, isFeatured } = req.body;
    
    // Validate image count against venue's subscription plan (3 / 7 / 10 / 15 / 20)
    const currentImageCount = venue.images.length;
    let maxPhotosAllowed = 20;
    if (req.user.role !== 'admin' && req.user.role !== 'subadmin') {
      try {
        const { getEffectiveEntitySubscription } = require('./subscriptionController');
        const subInfo = await getEffectiveEntitySubscription({
          userId: venue.owner,
          role: 'owner',
          venueId: venue._id
        });
        maxPhotosAllowed = subInfo.details?.limits?.photosPerVenue ?? 3;
      } catch (_) {
        maxPhotosAllowed = 3;
      }
    }
    if (currentImageCount + files.length > maxPhotosAllowed) {
      return res.status(403).json({
        success: false,
        limitReached: true,
        requiresUpgrade: maxPhotosAllowed < 20,
        maxPhotos: maxPhotosAllowed,
        message: `Photo limit reached: Your active plan allows maximum ${maxPhotosAllowed} profile photos for this venue. Upgrade plan to upload more photos.`
      });
    }
    
    // Upload to configured storage
    const uploadPromises = files.map(file =>
      uploadToStorage(file.buffer, `venues/${venue._id}`, {
        contentType: file.mimetype,
        originalName: file.originalname
      })
    );
    
    const uploadedImages = await Promise.all(uploadPromises);
    
    // Add to venue
    const newImages = uploadedImages.map(result => ({
      url: result.secure_url,
      publicId: result.public_id,
      category: category || 'Interior',
      isFeatured: isFeatured || false
    }));
    
    venue.images.push(...newImages);
    await venue.save();
    memoryCache.delByPrefix('venues:');

    if (venue.ambassador && venue.status === 'approved') {
      try {
        const { processVenueApprovalReward } = require('../utils/ambassadorRewardHelper');
        await processVenueApprovalReward(venue._id);
      } catch (rewardErr) {
        console.error('[AMBASSADOR] Error checking reward eligibility on venue update:', rewardErr.message);
      }
    }
    
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.json({
      success: true,
      message: 'Images uploaded successfully',
      images: newImages
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// Fields to NEVER expose on public routes
const PUBLIC_VENUE_EXCLUDE = '-documents -bankDetails -ownerInfo.gstNumber -ownerInfo.panNumber -ownerInfo.fullName -activeHolds';

// Slim projection for public listing cards (includes compact amenities fields for "+N more" count)
const PUBLIC_VENUE_LIST_SELECT =
  'sku businessName venueType location.city location.area location.state location.parkingDetails location.googleMapLink location.geoLocation capacity foodType images pricing startingPrice rating reviewCount isVerified profileCompletion isBookingStopped bookingStopReason amenities.basic.name amenities.basic.available amenities.beverages.name amenities.refreshmentFood.name amenities.lunchThalis.type amenities.lunchThalis.thaliType amenities.additional.name amenities.kitchenAccess.available amenities.diningArea.available owner createdAt';

const PUBLIC_VENUE_MAP_SELECT =
  'sku businessName venueType location.city location.area location.state location.googleMapLink location.geoLocation capacity images pricing startingPrice rating isVerified profileCompletion';

function computeSlimStartingPrice(venue = {}) {
  const p = venue?.pricing || {};
  const candidates = [];
  if (Number(p?.perHour?.weekday) > 0) candidates.push({ val: Number(p.perHour.weekday), label: '/hour' });
  if (Number(p?.perHour?.weekend) > 0) candidates.push({ val: Number(p.perHour.weekend), label: '/hour' });
  if (Number(p?.halfDay?.weekday) > 0) candidates.push({ val: Number(p.halfDay.weekday), label: '/half day' });
  if (Number(p?.halfDay?.weekend) > 0) candidates.push({ val: Number(p.halfDay.weekend), label: '/half day' });
  if (Number(p?.fullDay?.weekday) > 0) candidates.push({ val: Number(p.fullDay.weekday), label: '/full day' });
  if (Number(p?.fullDay?.weekend) > 0) candidates.push({ val: Number(p.fullDay.weekend), label: '/full day' });
  const onlyRent = p?.onlyRent || {};
  if (Number(onlyRent.hourly?.rate) > 0) candidates.push({ val: Number(onlyRent.hourly.rate), label: '/hour' });
  if (Number(onlyRent.halfDay?.rate) > 0) candidates.push({ val: Number(onlyRent.halfDay.rate), label: '/half day' });
  if (Number(onlyRent.fullDay?.rate) > 0) candidates.push({ val: Number(onlyRent.fullDay.rate), label: '/full day' });
  const rwa = p?.rentWithAmenities || {};
  if (Number(rwa.hourly?.rate) > 0) candidates.push({ val: Number(rwa.hourly.rate), label: '/hour' });
  if (Number(rwa.halfDay?.rate) > 0) candidates.push({ val: Number(rwa.halfDay.rate), label: '/half day' });
  if (Number(rwa.fullDay?.rate) > 0) candidates.push({ val: Number(rwa.fullDay.rate), label: '/full day' });
  const cp = p?.customPricing || {};
  if (Number(cp.hourly?.rate) > 0) candidates.push({ val: Number(cp.hourly.rate), label: '/hour' });
  if (Number(cp.halfDay?.rate) > 0) candidates.push({ val: Number(cp.halfDay.rate), label: '/half day' });
  if (Number(cp.fullDay?.rate) > 0) candidates.push({ val: Number(cp.fullDay.rate), label: '/full day' });
  if (Array.isArray(cp.packages)) {
    cp.packages.forEach((sp) => {
      if (Number(sp?.hourlyRate) > 0) candidates.push({ val: Number(sp.hourlyRate), label: '/hour' });
      if (Number(sp?.halfDayRate) > 0) candidates.push({ val: Number(sp.halfDayRate), label: '/half day' });
      if (Number(sp?.fullDayRate) > 0) candidates.push({ val: Number(sp.fullDayRate), label: '/full day' });
    });
  }
  Object.values(p?.perPax || {}).forEach((pkg) => {
    if (Number(pkg?.rate) > 0) candidates.push({ val: Number(pkg.rate), label: '/pax' });
  });
  if (candidates.length === 0) {
    const fb = Number(venue?.startingPrice);
    if (Number.isFinite(fb) && fb > 0) return { amount: fb, label: p?.mode === 'perPax' ? '/pax' : '' };
    return { amount: 0, label: '' };
  }
  const min = candidates.reduce((a, b) => (b.val < a.val ? b : a), candidates[0]);
  return { amount: min.val, label: min.label };
}

async function buildPublicVenueFilterQuery(reqQuery = {}) {
  const {
    state,
    city,
    location,
    venueType,
    capacity,
    guests,
    maxCapacity,
    date,
    bookingDate,
    foodType,
    minPrice,
    maxPrice,
    search,
    ids,
    neLat,
    neLng,
    swLat,
    swLng
  } = reqQuery;

  let query = {};
  const andConditions = [];

  if (ids) {
    const idArray = String(ids).split(',').map(s => s.trim()).filter(Boolean);
    const validIds = idArray.filter(id => id.match(/^[0-9a-fA-F]{24}$/)).map(id => new mongoose.Types.ObjectId(id));
    andConditions.push({
      $or: [
        { _id: { $in: validIds } },
        { sku: { $in: idArray } }
      ]
    });
  }

  if (search) {
    const searchRegex = { $regex: String(search).trim(), $options: 'i' };
    andConditions.push({
      $or: [
        { businessName: searchRegex },
        { 'location.city': searchRegex },
        { 'location.area': searchRegex },
        { 'location.address': searchRegex }
      ]
    });
  }

  const cleanState = state ? String(state).trim() : '';
  if (cleanState) {
    andConditions.push({ 'location.state': { $regex: cleanState, $options: 'i' } });
  }
  const cleanCity = city ? String(city).trim().split(',')[0].trim() : '';
  const cleanLoc = location ? String(location).trim().split(',')[0].trim() : '';

  if (cleanCity && cleanLoc) {
    andConditions.push({ 'location.city': { $regex: cleanCity, $options: 'i' } });
    if (cleanLoc.toLowerCase() !== cleanCity.toLowerCase()) {
      const locRegex = { $regex: cleanLoc, $options: 'i' };
      andConditions.push({
        $or: [
          { 'location.area': locRegex },
          { 'location.address': locRegex }
        ]
      });
    }
  } else if (cleanCity) {
    andConditions.push({ 'location.city': { $regex: cleanCity, $options: 'i' } });
  } else if (cleanLoc) {
    const locRegex = { $regex: cleanLoc, $options: 'i' };
    andConditions.push({
      $or: [
        { 'location.city': locRegex },
        { 'location.area': locRegex },
        { 'location.address': locRegex }
      ]
    });
  }

  if (andConditions.length > 0) {
    query.$and = [...(query.$and || []), ...andConditions];
  }

  if (venueType) {
    const vtCond = await buildVenueTypeFilterCondition(venueType);
    if (vtCond) {
      query.$and = [...(query.$and || []), vtCond];
    }
  }

  const capQuery = capacity || guests;
  if (capQuery) {
    const capStr = String(capQuery).trim().replace(/\u2013/g, '-');
    const capEnums = Venue.schema.path('capacity')?.enumValues || [];

    const parseBucketBounds = (label = '') => {
      const lower = String(label).toLowerCase().replace(/\u2013/g, '-');
      if (lower.includes('up to 10')) return [0, 10];
      if (lower.includes('more than') || lower.includes('+')) {
        const n = Number((lower.match(/\d+/) || [0])[0]);
        return [n, Infinity];
      }
      const nums = lower.match(/\d+/g)?.map(Number).filter(Number.isFinite) || [];
      if (nums.length === 1) return [nums[0], Infinity];
      if (nums.length >= 2) return [nums[0], Math.max(...nums)];
      return null;
    };

    if (/^\d+$/.test(capStr)) {
      const minGuests = Number(capStr);
      const matchingCaps = capEnums.filter((label) => {
        const b = parseBucketBounds(label);
        return b ? b[1] >= minGuests : false;
      });
      if (matchingCaps.length > 0) query.capacity = { $in: matchingCaps };
    } else if (/^\d+\s*-\s*\d+$/.test(capStr) || /\+$/.test(capStr)) {
      const reqBounds = parseBucketBounds(capStr);
      const matchingCaps = reqBounds
        ? capEnums.filter((label) => {
            const b = parseBucketBounds(label);
            return b && b[1] >= reqBounds[0] && b[0] <= reqBounds[1];
          })
        : [];
      if (matchingCaps.length > 0) {
        query.capacity = { $in: matchingCaps };
      } else {
        query.capacity = capStr;
      }
    } else {
      query.capacity = capStr;
    }
  } else if (maxCapacity && Number(maxCapacity) > 0 && Number(maxCapacity) < 1000) {
    const capMax = Number(maxCapacity);
    const capEnums = Venue.schema.path('capacity')?.enumValues || [];
    const matchingCaps = capEnums.filter((label) => {
      const lower = String(label).toLowerCase().replace(/\u2013/g, '-');
      if (lower.includes('up to 10')) return capMax >= 10;
      const nums = lower.match(/\d+/g)?.map(Number).filter(Number.isFinite) || [];
      return nums.length > 0 && nums[0] <= capMax;
    });
    if (matchingCaps.length > 0) query.capacity = { $in: matchingCaps };
  }

  const requestedDate = date || bookingDate;
  if (requestedDate) {
    const unavailableIds = await getUnavailableVenueIdsForDate(requestedDate);
    if (unavailableIds.length > 0) {
      query.$and = [...(query.$and || []), { _id: { $nin: unavailableIds } }];
    }
  }

  const normalizedFoodType = normalizeFoodType(foodType);
  if (normalizedFoodType) {
    if (normalizedFoodType === 'Veg') {
      query.$and = [
        ...(query.$and || []),
        {
          $or: [
            { foodType: 'Veg' },
            { foodType: 'Both' },
            { foodType: { $exists: false } },
            { foodType: null },
            { foodType: '' }
          ]
        }
      ];
    } else if (normalizedFoodType === 'Non Veg') {
      query.$and = [
        ...(query.$and || []),
        {
          $or: [
            { foodType: 'Non Veg' },
            { foodType: 'Both' }
          ]
        }
      ];
    } else {
      query.foodType = normalizedFoodType;
    }
  }

  if (minPrice || maxPrice) {
    const priceCond = {};
    if (minPrice && Number(minPrice) > 0) priceCond.$gte = Number(minPrice);
    if (maxPrice && Number(maxPrice) > 0) {
      priceCond.$gt = priceCond.$gte ? undefined : 0;
      priceCond.$lte = Number(maxPrice);
      if (priceCond.$gt === undefined) delete priceCond.$gt;
    }
    if (Object.keys(priceCond).length > 0) {
      query.startingPrice = priceCond;
    }
  }

  const boxNeLat = neLat !== undefined && neLat !== '' ? parseFloat(neLat) : NaN;
  const boxNeLng = neLng !== undefined && neLng !== '' ? parseFloat(neLng) : NaN;
  const boxSwLat = swLat !== undefined && swLat !== '' ? parseFloat(swLat) : NaN;
  const boxSwLng = swLng !== undefined && swLng !== '' ? parseFloat(swLng) : NaN;
  const hasBounds = [boxNeLat, boxNeLng, boxSwLat, boxSwLng].every(Number.isFinite);
  if (hasBounds) {
    query['location.geoLocation'] = {
      $geoWithin: {
        $box: [
          [boxSwLng, boxSwLat],
          [boxNeLng, boxNeLat]
        ]
      }
    };
  }

  query.status = 'approved';
  query.isActive = true;

  return { query, requestedDate };
}

const trimCardImages = (images = [], maxCount = 5) => {
  if (!Array.isArray(images) || images.length === 0) return [];
  const featuredIdx = images.findIndex((img) => img && typeof img === 'object' && img.isFeatured);
  if (featuredIdx > 0) {
    const ordered = [images[featuredIdx], ...images.filter((_, i) => i !== featuredIdx)];
    return ordered.slice(0, maxCount);
  }
  return images.slice(0, maxCount);
};

const extractCoordsFromMapLink = (link = '') => {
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
        return { lat, lng };
      }
    }
  }
  return null;
};

const haversineKm = (lat1, lng1, lat2, lng2) => {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

const PLAN_PRIORITY_SCORE = {
  yearly: 800,
  half_yearly: 600,
  quarterly: 350,
  monthly: 200,
  custom: 800,
  enterprise: 800,
  business: 600,
  pro: 200,
  starter: 0,
  free: 0
};

const isPaidSubscriptionPlan = (plan) => {
  const key = String(plan || '').toLowerCase().trim();
  return Boolean(key && key !== 'starter' && key !== 'free');
};

// @desc    Get all venues (with filters and pagination)
// @route   GET /api/venues
exports.getVenues = async (req, res) => {
  try {
    const {
      lat,
      lng,
      radiusKm,
      sort = 'recommended',
      page = 1,
      limit = 12
    } = req.query;

    const { query, requestedDate } = await buildPublicVenueFilterQuery(req.query);
    
    const pageNum = Math.max(1, parseInt(page) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit) || 12));
    const skip = (pageNum - 1) * limitNum;

    const userLat = lat !== undefined && lat !== '' ? parseFloat(lat) : null;
    const userLng = lng !== undefined && lng !== '' ? parseFloat(lng) : null;
    const hasGeo = Number.isFinite(userLat) && Number.isFinite(userLng);
    const detectedCity = String(
      req.headers['cf-ipcity'] || req.headers['x-vercel-ip-city'] || req.headers['x-geo-city'] || ''
    ).trim().toLowerCase();

    // Pre-sort baseline query
    let sortOption = { isVerified: -1, profileCompletion: -1, createdAt: -1 };
    if (sort === 'rating') {
      sortOption = { isVerified: -1, rating: -1, reviewCount: -1, createdAt: -1 };
    } else if (sort === 'newest') {
      sortOption = { isVerified: -1, createdAt: -1 };
    } else if (sort === 'price_asc') {
      sortOption = { startingPrice: 1, isVerified: -1 };
    } else if (sort === 'price_desc') {
      sortOption = { startingPrice: -1, isVerified: -1 };
    }

    const useSmartRank = ['recommended', 'nearest', 'popular'].includes(sort) || hasGeo;
    const candidateLimit = useSmartRank ? Math.min(120, Math.max(60, pageNum * limitNum * 2)) : limitNum;

    const poolKey = `venues:pool:v6:${JSON.stringify({
      query,
      sortKey: sort === 'rating' || sort === 'newest' || sort === 'price_asc' || sort === 'price_desc' ? sort : 'default',
      skip: useSmartRank ? 0 : skip,
      candidateLimit,
      includePopular: sort === 'popular',
      geoSeed: hasGeo && sort === 'nearest' ? `${userLat.toFixed(2)},${userLng.toFixed(2)}` : null
    })}`;

    const { data: poolData, cacheState } = await memoryCache.getOrSWR(
      poolKey,
      async () => {
        const [totalVenues, baseVenues, geoNearVenues] = await Promise.all([
          Venue.countDocuments(query),
          Venue.find(query)
            .select(PUBLIC_VENUE_LIST_SELECT)
            .sort(sortOption)
            .skip(useSmartRank ? 0 : skip)
            .limit(candidateLimit)
            .lean(),
          hasGeo && sort === 'nearest'
            ? Venue.find({
                ...query,
                'location.geoLocation': {
                  $nearSphere: {
                    $geometry: { type: 'Point', coordinates: [userLng, userLat] },
                    $maxDistance: 150000
                  }
                }
              })
                .select(PUBLIC_VENUE_LIST_SELECT)
                .limit(60)
                .lean()
                .catch(() => [])
            : Promise.resolve([])
        ]);

        let rawVenues = baseVenues;
        if (Array.isArray(geoNearVenues) && geoNearVenues.length > 0) {
          const seenIds = new Set(baseVenues.map((v) => String(v._id)));
          const extras = geoNearVenues.filter((v) => !seenIds.has(String(v._id)));
          if (extras.length > 0) rawVenues = [...baseVenues, ...extras];
        }

        const Booking = require('../models/Booking');
        const Coupon = require('../models/Coupon');
        const Subscription = require('../models/Subscription');
        const candidateIds = rawVenues.map(v => v._id);
        const ownerIds = Array.from(new Set(rawVenues.map(v => v.owner).filter(Boolean).map(String)));
        const now = new Date();

        const { normalizePlanKey } = require('../config/subscriptionPlans');
        const { loadDbPlansMap, buildMergedPlanDetails } = require('./subscriptionController');

        const [activeSubs, activeCoupons, preBookingStats, ownerPlansMap] = candidateIds.length > 0
          ? await Promise.all([
              (candidateIds.length > 0 || ownerIds.length > 0)
                ? Subscription.find({
                    $or: [
                      { venue: { $in: candidateIds } },
                      { owner: { $in: ownerIds }, venue: null, service: null, subscriberRole: { $ne: 'vendor' } }
                    ],
                    status: 'active'
                  })
                    .select('owner venue plan expiryDate')
                    .lean()
                : [],
              Coupon.find({
                venue: { $in: candidateIds },
                isActive: true,
                $or: [{ expiryDate: null }, { expiryDate: { $gt: now } }]
              })
                .select('venue code discountType discountValue maxDiscount maxUses usedCount')
                .lean(),
              sort === 'popular'
                ? Booking.aggregate([
                    { $match: { venue: { $in: candidateIds } } },
                    { $group: { _id: '$venue', totalBookings: { $sum: 1 }, totalRevenue: { $sum: '$amount' } } }
                  ])
                : [],
              loadDbPlansMap('owner')
            ])
          : [[], [], [], {}];

        const venuePlanMap = {};
        const unassignedOwnerPlanMap = {};
        activeSubs.forEach(sub => {
          if (sub.expiryDate && new Date(sub.expiryDate) <= now) return;
          const normPlan = normalizePlanKey(sub.plan);
          const score = PLAN_PRIORITY_SCORE[normPlan] || 0;
          if (sub.venue) {
            const vKey = String(sub.venue);
            if (!venuePlanMap[vKey] || score > venuePlanMap[vKey].score) {
              venuePlanMap[vKey] = { plan: normPlan, score };
            }
          } else if (sub.owner) {
            const oKey = String(sub.owner);
            if (!unassignedOwnerPlanMap[oKey] || score > unassignedOwnerPlanMap[oKey].score) {
              unassignedOwnerPlanMap[oKey] = { plan: normPlan, score };
            }
          }
        });

        const couponMap = {};
        activeCoupons.forEach(c => {
          if (c.maxUses !== null && c.usedCount >= c.maxUses) return;
          const key = c.venue.toString();
          if (!couponMap[key]) couponMap[key] = [];
          couponMap[key].push({
            code: c.code,
            discountType: c.discountType,
            discountValue: c.discountValue,
            maxDiscount: c.maxDiscount
          });
        });

        const statsMap = {};
        preBookingStats.forEach(s => { statsMap[s._id.toString()] = s; });

        const items = rawVenues.map(v => {
          const idStr = v._id.toString();
          const s = statsMap[idStr];
          const coupons = couponMap[idStr] || [];
          const venuePlanObj = venuePlanMap[idStr]
            || (v.owner ? unassignedOwnerPlanMap[String(v.owner)] : null)
            || { plan: 'free', score: 0 };
          const planLimits = buildMergedPlanDetails(venuePlanObj.plan, ownerPlansMap, 'owner').limits || {};
          const geoCoords = v.location?.geoLocation?.coordinates;
          const coords = Array.isArray(geoCoords) && geoCoords.length === 2
            ? { lng: geoCoords[0], lat: geoCoords[1] }
            : extractCoordsFromMapLink(v.location?.googleMapLink);
          const obj = {
            ...v,
            images: trimCardImages(v.images, 5),
            totalBookings: s ? s.totalBookings : 0,
            totalRevenue: s ? s.totalRevenue : 0,
            activeCoupons: coupons,
            activeCouponCount: coupons.length,
            ownerPlan: venuePlanObj.plan,
            venuePlan: venuePlanObj.plan,
            hasActiveSubscription: isPaidSubscriptionPlan(venuePlanObj.plan),
            isTrusted: Boolean(planLimits.trustedBadge),
            promoTier: planLimits.promoTier || 'none',
            searchBoost: Number(planLimits.searchBoost || 0),
            _planScore: venuePlanObj.score,
            _coords: coords
          };
          if (typeof obj.profileCompletion !== 'number' || obj.isVerified === undefined) {
            const comp = Venue.calculateProfileCompletion ? Venue.calculateProfileCompletion(obj) : null;
            if (comp) {
              obj.profileCompletion = comp.profileCompletion;
              obj.isVerified = comp.isVerified;
            }
          }
          const hasPhotos = Array.isArray(obj.images) && obj.images.some(img => Boolean(typeof img === 'string' ? img.trim() : img?.url));
          if (!hasPhotos) {
            obj.isVerified = false;
            obj.profileCompletion = Math.min(65, Number(obj.profileCompletion || 0));
          }
          return obj;
        });

        return { totalVenues, items };
      },
      { freshTtl: requestedDate ? 5 : 30, staleTtl: requestedDate ? 15 : 120 }
    );

    // 2. Ultra-fast (<1ms) in-memory geo distance & smart ranking
    let ranked = poolData.items.map(item => {
      const distanceKm = hasGeo && item._coords
        ? Number(haversineKm(userLat, userLng, item._coords.lat, item._coords.lng).toFixed(1))
        : null;

      let rankScore = 0;
      if (item.hasActiveSubscription) rankScore += 10000;
      if (item.isVerified) rankScore += 5000;
      if (!item.isBookingStopped) rankScore += 500;
      if (Array.isArray(item.images) && item.images.some(img => Boolean(typeof img === 'string' ? img.trim() : img?.url))) {
        rankScore += 200;
      }
      rankScore += item._planScore || 0;
      if (distanceKm !== null) {
        if (distanceKm <= 5) rankScore += 35;
        else if (distanceKm <= 15) rankScore += 25;
        else if (distanceKm <= 35) rankScore += 15;
        else rankScore += Math.max(0, 10 - distanceKm / 25);
      } else if (detectedCity && item.location?.city?.toLowerCase().includes(detectedCity)) {
        rankScore += 30;
      }
      const reviewConfidence = Math.min(1, (item.reviewCount || 0) / 5);
      rankScore += (item.rating || 0) * reviewConfidence * 4;
      rankScore += (item.profileCompletion || 0) * 0.1;

      const { _planScore, _coords, ...clean } = item;
      return {
        ...clean,
        coordinates: _coords || null,
        distanceKm,
        _rankScore: rankScore
      };
    });

    const maxRadiusKm = radiusKm !== undefined && radiusKm !== '' ? parseFloat(radiusKm) : 0;
    const isRadiusFiltered = hasGeo && Number.isFinite(maxRadiusKm) && maxRadiusKm > 0;
    if (isRadiusFiltered) {
      ranked = ranked.filter((v) => v.distanceKm !== null && v.distanceKm <= maxRadiusKm);
    }
    const effectiveTotal = isRadiusFiltered ? ranked.length : poolData.totalVenues;

    if (useSmartRank) {
      if (sort === 'nearest' && hasGeo) {
        ranked.sort((a, b) => {
          const subDiff = Number(Boolean(b.hasActiveSubscription)) - Number(Boolean(a.hasActiveSubscription));
          if (subDiff !== 0) return subDiff;
          const verDiff = Number(Boolean(b.isVerified)) - Number(Boolean(a.isVerified));
          if (verDiff !== 0) return verDiff;
          if (a.distanceKm !== null && b.distanceKm !== null && a.distanceKm !== b.distanceKm) {
            return a.distanceKm - b.distanceKm;
          }
          if (a.distanceKm !== null) return -1;
          if (b.distanceKm !== null) return 1;
          return (b._rankScore || 0) - (a._rankScore || 0);
        });
      } else if (sort === 'popular') {
        ranked.sort((a, b) => {
          const subDiff = Number(Boolean(b.hasActiveSubscription)) - Number(Boolean(a.hasActiveSubscription));
          if (subDiff !== 0) return subDiff;
          const verDiff = Number(Boolean(b.isVerified)) - Number(Boolean(a.isVerified));
          if (verDiff !== 0) return verDiff;
          return (b.totalBookings - a.totalBookings) || ((b._rankScore || 0) - (a._rankScore || 0));
        });
      } else {
        ranked.sort((a, b) => {
          const subDiff = Number(Boolean(b.hasActiveSubscription)) - Number(Boolean(a.hasActiveSubscription));
          if (subDiff !== 0) return subDiff;
          const verDiff = Number(Boolean(b.isVerified)) - Number(Boolean(a.isVerified));
          if (verDiff !== 0) return verDiff;
          return (b._rankScore || 0) - (a._rankScore || 0);
        });
      }
      ranked = ranked.slice(skip, skip + limitNum);
    }

    const venuesWithStats = ranked.map(({ _rankScore, ...rest }) => rest);

    res.set('X-Cache', cacheState);
    res.set('Cache-Control', 'private, no-cache, must-revalidate');
    res.json({
      success: true,
      count: venuesWithStats.length,
      total: effectiveTotal,
      page: pageNum,
      pages: Math.ceil(effectiveTotal / limitNum),
      venues: venuesWithStats
    });
  } catch (error) {
    console.error('Get venues error:', error);
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Get chunked filtered venues with map coordinates (MakeMyTrip viewport/radius chunking for 1L+ scale)
// @route   GET /api/venues/map-pins
exports.getMapPins = async (req, res) => {
  try {
    const {
      lat,
      lng,
      radiusKm,
      sort = 'recommended',
      page = 1,
      limit = 60,
    } = req.query;
    const { query, requestedDate } = await buildPublicVenueFilterQuery(req.query);

    const userLat = lat !== undefined && lat !== '' ? parseFloat(lat) : null;
    const userLng = lng !== undefined && lng !== '' ? parseFloat(lng) : null;
    const hasGeo = Number.isFinite(userLat) && Number.isFinite(userLng);
    const maxRadiusKm = radiusKm !== undefined && radiusKm !== '' ? parseFloat(radiusKm) : 0;

    // DB-level radius filter via 2dsphere index so queries remain fast at 1L–2L+ venues
    if (hasGeo && Number.isFinite(maxRadiusKm) && maxRadiusKm > 0) {
      const radiusCond = {
        'location.geoLocation': {
          $geoWithin: {
            $centerSphere: [[userLng, userLat], maxRadiusKm / 6378.1]
          }
        }
      };
      if (query['location.geoLocation']) {
        const boxCond = { 'location.geoLocation': query['location.geoLocation'] };
        delete query['location.geoLocation'];
        query.$and = [...(query.$and || []), boxCond, radiusCond];
      } else {
        query['location.geoLocation'] = radiusCond['location.geoLocation'];
      }
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const chunkLimit = Math.min(100, Math.max(10, parseInt(limit, 10) || 60));
    const skip = (pageNum - 1) * chunkLimit;

    let sortOption = { isVerified: -1, profileCompletion: -1, createdAt: -1 };
    if (sort === 'rating') sortOption = { isVerified: -1, rating: -1, reviewCount: -1 };
    else if (sort === 'newest') sortOption = { isVerified: -1, createdAt: -1 };
    else if (sort === 'price_asc') sortOption = { startingPrice: 1, isVerified: -1 };
    else if (sort === 'price_desc') sortOption = { startingPrice: -1, isVerified: -1 };

    const cacheKey = `venues:mapChunk:v1:${JSON.stringify({ query, sort, pageNum, chunkLimit })}`;
    const { data: chunkData, cacheState } = await memoryCache.getOrSWR(
      cacheKey,
      async () => {
        const [total, docs] = await Promise.all([
          Venue.countDocuments(query),
          Venue.find(query)
            .select(PUBLIC_VENUE_MAP_SELECT)
            .sort(sortOption)
            .skip(skip)
            .limit(chunkLimit)
            .lean(),
        ]);

        const mapped = docs.map((v) => {
          const geoCoords = v.location?.geoLocation?.coordinates;
          const coords =
            Array.isArray(geoCoords) && geoCoords.length === 2 && (geoCoords[0] !== 0 || geoCoords[1] !== 0)
              ? { lng: geoCoords[0], lat: geoCoords[1] }
              : extractCoordsFromMapLink(v.location?.googleMapLink);
          const imgs = trimCardImages(v.images, 1);
          const firstRaw = imgs[0];
          const firstImg = typeof firstRaw === 'string' ? firstRaw : (firstRaw?.url || '');
          const img = firstImg && !firstImg.startsWith('data:') ? firstImg : '';

          let isVerified = Boolean(v.isVerified);
          if (typeof v.profileCompletion !== 'number' || v.isVerified === undefined) {
            const comp = Venue.calculateProfileCompletion ? Venue.calculateProfileCompletion(v) : null;
            if (comp) isVerified = Boolean(comp.isVerified);
          }
          if (!img) isVerified = false;
          const priceInfo = computeSlimStartingPrice(v);

          return {
            _id: v._id,
            sku: v.sku,
            businessName: v.businessName,
            venueType: v.venueType,
            location: {
              city: v.location?.city || '',
              area: v.location?.area || '',
              state: v.location?.state || '',
            },
            capacity: v.capacity,
            img,
            minPrice: priceInfo.amount,
            priceLabel: priceInfo.label,
            rating: v.rating || 0,
            isVerified,
            coordinates: coords || null,
          };
        });

        return { total, venues: mapped };
      },
      { freshTtl: requestedDate ? 5 : 45, staleTtl: requestedDate ? 15 : 180 }
    );

    let pins = chunkData.venues.map((v) => ({
      ...v,
      distanceKm:
        hasGeo && v.coordinates
          ? Number(haversineKm(userLat, userLng, v.coordinates.lat, v.coordinates.lng).toFixed(1))
          : null,
    }));

    if (sort === 'nearest' && hasGeo) {
      pins.sort((a, b) => {
        if (a.distanceKm !== null && b.distanceKm !== null) return a.distanceKm - b.distanceKm;
        if (a.distanceKm !== null) return -1;
        if (b.distanceKm !== null) return 1;
        return 0;
      });
    }

    res.set('X-Cache', cacheState);
    res.set('Cache-Control', 'private, no-cache, must-revalidate');
    res.json({
      success: true,
      total: chunkData.total,
      count: pins.length,
      page: pageNum,
      hasMore: skip + pins.length < chunkData.total,
      venues: pins,
    });
  } catch (error) {
    console.error('Get map pins error:', error);
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Get unique locations (cities and areas)
// @route   GET /api/venues/locations/all
exports.getLocations = async (req, res) => {
  try {
    const cached = memoryCache.get('venues:locations');
    if (cached) {
      res.set('X-Cache', 'HIT');
      res.set('Cache-Control', 'public, max-age=120, stale-while-revalidate=300');
      return res.json(cached);
    }

    const venues = await Venue.find(
      { status: 'approved', isActive: true },
      'location.city location.area'
    ).lean();
    
    const citySet = new Set();
    const locationsByCity = {};
    venues.forEach(venue => {
      const city = venue.location?.city;
      const area = venue.location?.area;
      if (city) citySet.add(city);
      if (city && area) {
        if (!locationsByCity[city]) {
          locationsByCity[city] = new Set();
        }
        locationsByCity[city].add(area);
      }
    });
    
    // Convert Sets to Arrays
    const locationsArray = Object.keys(locationsByCity).map(city => ({
      city,
      areas: Array.from(locationsByCity[city]).sort()
    }));

    const payload = {
      success: true,
      cities: Array.from(citySet).sort(),
      locations: locationsArray
    };

    memoryCache.set('venues:locations', payload, 300);
    res.set('X-Cache', 'MISS');
    res.set('Cache-Control', 'public, max-age=120, stale-while-revalidate=300');
    res.json(payload);
  } catch (error) {
    console.error('Get locations error:', error);
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

const OYO_DEFAULT_CITIES = [
  { city: 'Bangalore', state: 'Karnataka', lat: 12.9716, lng: 77.5946 },
  { city: 'Chennai', state: 'Tamil Nadu', lat: 13.0827, lng: 80.2707 },
  { city: 'Delhi', state: 'Delhi', lat: 28.6139, lng: 77.2090 },
  { city: 'Gurgaon', state: 'Haryana', lat: 28.4595, lng: 77.0266 },
  { city: 'Hyderabad', state: 'Telangana', lat: 17.3850, lng: 78.4867 },
  { city: 'Kolkata', state: 'West Bengal', lat: 22.5726, lng: 88.3639 },
  { city: 'Mumbai', state: 'Maharashtra', lat: 19.0760, lng: 72.8777 },
  { city: 'Noida', state: 'Uttar Pradesh', lat: 28.5355, lng: 77.3910 },
  { city: 'Pune', state: 'Maharashtra', lat: 18.5204, lng: 73.8567 },
];

// @desc    Get popular cities dynamically ranked by current location (or OYO defaults + live DB venues) + top localities
// @route   GET /api/venues/popular-cities
exports.getPopularCities = async (req, res) => {
  try {
    const { lat, lng, city: queryCity, state: queryState, limit = 8 } = req.query;
    const limitNum = Math.min(12, Math.max(4, parseInt(limit, 10) || 8));

    const headerCity = String(
      queryCity ||
      req.headers['cf-ipcity'] ||
      req.headers['x-vercel-ip-city'] ||
      req.headers['x-geo-city'] ||
      ''
    ).trim();

    const userLat = lat !== undefined && lat !== '' ? parseFloat(lat) : null;
    const userLng = lng !== undefined && lng !== '' ? parseFloat(lng) : null;
    const hasGeo = Number.isFinite(userLat) && Number.isFinite(userLng);

    const baseData = await memoryCache.getOrSWR(
      'venues:popular_cities:base:v2',
      async () => {
        const venues = await Venue.find(
          { status: 'approved', isActive: true },
          'location.city location.state location.area location.geoLocation location.googleMapLink isVerified'
        ).lean();

        const cityMap = new Map();
        for (const v of venues) {
          const rawCity = String(v.location?.city || '').trim();
          if (!rawCity) continue;
          const key = rawCity.toLowerCase();

          let entry = cityMap.get(key);
          if (!entry) {
            entry = {
              city: rawCity,
              state: String(v.location?.state || '').trim(),
              venueCount: 0,
              verifiedCount: 0,
              latSum: 0,
              lngSum: 0,
              coordCount: 0,
              areaCounts: new Map(),
            };
            cityMap.set(key, entry);
          }

          entry.venueCount += 1;
          if (v.isVerified) entry.verifiedCount += 1;
          if (!entry.state && v.location?.state) entry.state = String(v.location.state).trim();

          const rawArea = String(v.location?.area || '')
            .replace(/^[-,\s]+|[-,\s]+$/g, '')
            .trim();
          if (rawArea && rawArea.length >= 2 && rawArea.length <= 36 && rawArea.toLowerCase() !== key) {
            entry.areaCounts.set(rawArea, (entry.areaCounts.get(rawArea) || 0) + 1);
          }

          const geoCoords = v.location?.geoLocation?.coordinates;
          const coords = Array.isArray(geoCoords) && geoCoords.length === 2
            ? { lat: geoCoords[1], lng: geoCoords[0] }
            : extractCoordsFromMapLink(v.location?.googleMapLink);

          if (coords) {
            entry.latSum += coords.lat;
            entry.lngSum += coords.lng;
            entry.coordCount += 1;
          }
        }

        const defaultLatLngMap = new Map();
        OYO_DEFAULT_CITIES.forEach((d) => defaultLatLngMap.set(d.city.toLowerCase(), d));

        const list = Array.from(cityMap.values()).map((entry) => {
          const fallbackGeo = defaultLatLngMap.get(entry.city.toLowerCase());
          const centroidLat = entry.coordCount > 0 ? entry.latSum / entry.coordCount : (fallbackGeo?.lat ?? null);
          const centroidLng = entry.coordCount > 0 ? entry.lngSum / entry.coordCount : (fallbackGeo?.lng ?? null);
          const localities = Array.from(entry.areaCounts.entries())
            .sort((a, b) => b[1] - a[1])
            .slice(0, 8)
            .map(([area]) => area);

          return {
            city: entry.city,
            state: entry.state || fallbackGeo?.state || '',
            venueCount: entry.venueCount,
            verifiedCount: entry.verifiedCount,
            lat: centroidLat,
            lng: centroidLng,
            localities,
          };
        });

        return { list, mapByKey: Object.fromEntries(list.map((c) => [c.city.toLowerCase(), c])) };
      },
      { freshTtl: 120, staleTtl: 300 }
    );

    const { list, mapByKey } = baseData.data;

    let mode = 'default';
    let targetState = String(queryState || '').trim().toLowerCase();
    const headerCityLower = headerCity.toLowerCase();
    if (!targetState && headerCityLower && mapByKey[headerCityLower]?.state) {
      targetState = mapByKey[headerCityLower].state.toLowerCase();
    }

    let selected = [];

    if (hasGeo) {
      const withDist = list.map((c) => {
        const dist = c.lat !== null && c.lng !== null
          ? Number(haversineKm(userLat, userLng, c.lat, c.lng).toFixed(1))
          : null;
        return { ...c, distanceKm: dist };
      });

      const scoreCity = (c) => {
        const sameStateBonus = targetState && (c.state || '').toLowerCase() === targetState ? 30 : 0;
        const inventoryScore = Math.log2((c.venueCount || 0) + 1) * 28 + Math.log2((c.verifiedCount || 0) + 1) * 14;
        const distPenalty = (c.distanceKm || 0) * 0.22;
        return sameStateBonus + inventoryScore - distPenalty;
      };
      const nearby = withDist
        .filter((c) => {
          if (c.distanceKm === null || c.distanceKm > 350) return false;
          if (headerCityLower && c.city.toLowerCase() === headerCityLower) return true;
          return c.venueCount >= 3;
        })
        .sort((a, b) => {
          const aExact = (headerCityLower && a.city.toLowerCase() === headerCityLower) || a.distanceKm <= 25 ? 1 : 0;
          const bExact = (headerCityLower && b.city.toLowerCase() === headerCityLower) || b.distanceKm <= 25 ? 1 : 0;
          if (aExact !== bExact) return bExact - aExact;
          if (aExact && bExact) return a.distanceKm - b.distanceKm;
          return scoreCity(b) - scoreCity(a);
        });

      if (nearby.length > 0) {
        mode = 'nearby';
        selected = nearby.slice(0, limitNum);
      }
    }

    // If GPS matched fewer than limitNum cities (e.g. some nearby cities lack coordinates), add same-state top cities before national fallback
    if ((selected.length === 0 || (mode === 'nearby' && selected.length < limitNum)) && (headerCityLower || targetState)) {
      const seenSoFar = new Set(selected.map((c) => c.city.toLowerCase()));
      const sameState = list
        .filter((c) => {
          const cCity = c.city.toLowerCase();
          if (seenSoFar.has(cCity)) return false;
          const cState = (c.state || '').toLowerCase();
          return (headerCityLower && cCity === headerCityLower) || (targetState && cState === targetState);
        })
        .sort((a, b) => {
          if (headerCityLower && a.city.toLowerCase() === headerCityLower) return -1;
          if (headerCityLower && b.city.toLowerCase() === headerCityLower) return 1;
          const aScore = (a.venueCount || 0) + (a.verifiedCount || 0) * 3;
          const bScore = (b.venueCount || 0) + (b.verifiedCount || 0) * 3;
          return bScore - aScore;
        });

      if (sameState.length > 0) {
        if (selected.length === 0) mode = headerCityLower ? 'nearby' : 'state';
        selected = [...selected, ...sameState.slice(0, limitNum - selected.length)];
      }
    }

    // Default / fallback fill: combine OYO flagship metros + highest-inventory active DB cities
    const seenKeys = new Set(selected.map((c) => c.city.toLowerCase()));
    if (selected.length < limitNum) {
      if (mode === 'default') {
        // Put OYO metro hubs with active DB venues or default entries first, alongside top DB cities
        for (const oyo of OYO_DEFAULT_CITIES) {
          if (selected.length >= limitNum) break;
          const k = oyo.city.toLowerCase();
          if (!seenKeys.has(k)) {
            seenKeys.add(k);
            const dbEntry = mapByKey[k];
            selected.push({
              city: oyo.city,
              state: dbEntry?.state || oyo.state,
              venueCount: dbEntry?.venueCount || 0,
              verifiedCount: dbEntry?.verifiedCount || 0,
              lat: dbEntry?.lat ?? oyo.lat,
              lng: dbEntry?.lng ?? oyo.lng,
              distanceKm: null,
              localities: dbEntry?.localities || [],
            });
          }
        }
      }
      const dbTop = [...list].sort((a, b) => (b.verifiedCount - a.verifiedCount) || (b.venueCount - a.venueCount));
      for (const c of dbTop) {
        if (selected.length >= limitNum) break;
        const k = c.city.toLowerCase();
        if (!seenKeys.has(k)) {
          seenKeys.add(k);
          selected.push({ ...c, distanceKm: null });
        }
      }
    }

    const oyoDefaults = OYO_DEFAULT_CITIES.map((d) => {
      const dbEntry = mapByKey[d.city.toLowerCase()];
      return {
        city: d.city,
        state: dbEntry?.state || d.state,
        venueCount: dbEntry?.venueCount || 0,
        distanceKm: null,
        isCurrent: false,
        localities: dbEntry?.localities || [],
      };
    });

    res.set('Cache-Control', 'private, max-age=60');
    res.json({
      success: true,
      mode,
      detectedCity: headerCity || selected[0]?.city || null,
      cities: selected.map((c, idx) => ({
        city: c.city,
        state: c.state,
        venueCount: c.venueCount,
        distanceKm: c.distanceKm ?? null,
        isCurrent:
          (hasGeo && c.distanceKm !== null && c.distanceKm <= 25 && idx === 0) ||
          Boolean(headerCityLower && c.city.toLowerCase() === headerCityLower),
        localities: c.localities || [],
      })),
      oyoDefaults,
    });
  } catch (error) {
    console.error('getPopularCities error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get single venue by SKU
// @route   GET /api/venues/sku/:sku
exports.getVenueBySKU = async (req, res) => {
  try {
    const cacheKey = `venues:sku:v3:${req.params.sku}`;
    const cached = memoryCache.get(cacheKey);
    if (cached) {
      res.set('X-Cache', 'HIT');
      res.set('Cache-Control', 'private, no-cache, must-revalidate');
      return res.json(cached);
    }

    const venueObj = await Venue.findOne({ sku: req.params.sku })
      .select(PUBLIC_VENUE_EXCLUDE)
      .populate('owner', 'name email phone')
      .lean();
    
    if (!venueObj) {
      return res.status(404).json({
        success: false,
        message: 'Venue not found'
      });
    }

    try {
      const Subscription = require('../models/Subscription');
      const { normalizePlanKey } = require('../config/subscriptionPlans');
      const { loadDbPlansMap, buildMergedPlanDetails } = require('./subscriptionController');
      const now = new Date();
      let activeSub = await Subscription.findOne({
        venue: venueObj._id,
        status: 'active',
        $or: [{ expiryDate: null }, { expiryDate: { $gt: now } }]
      })
        .select('plan')
        .sort('-createdAt')
        .lean();
      if (!activeSub && venueObj.owner?._id) {
        activeSub = await Subscription.findOne({
          owner: venueObj.owner._id,
          venue: null,
          service: null,
          subscriberRole: { $ne: 'vendor' },
          status: 'active',
          $or: [{ expiryDate: null }, { expiryDate: { $gt: now } }]
        })
          .select('plan')
          .sort('-createdAt')
          .lean();
      }
      const ownerPlansMap = await loadDbPlansMap('owner');
      const normPlan = normalizePlanKey(activeSub?.plan || 'free');
      const limits = buildMergedPlanDetails(normPlan, ownerPlansMap, 'owner').limits || {};
      venueObj.ownerPlan = normPlan;
      venueObj.venuePlan = normPlan;
      venueObj.hasActiveSubscription = isPaidSubscriptionPlan(normPlan);
      venueObj.isTrusted = Boolean(limits.trustedBadge);
      venueObj.promoTier = limits.promoTier || 'none';
    } catch (_) {
      venueObj.ownerPlan = 'free';
      venueObj.venuePlan = 'free';
      venueObj.hasActiveSubscription = false;
      venueObj.isTrusted = false;
      venueObj.promoTier = 'none';
    }

    if (typeof venueObj.profileCompletion !== 'number' || venueObj.isVerified === undefined) {
      const comp = Venue.calculateProfileCompletion ? Venue.calculateProfileCompletion(venueObj) : null;
      if (comp) {
        venueObj.profileCompletion = comp.profileCompletion;
        venueObj.isVerified = comp.isVerified;
      }
    }
    if (!Array.isArray(venueObj.images) || !venueObj.images.some(img => Boolean(typeof img === 'string' ? img.trim() : img?.url))) {
      venueObj.isVerified = false;
      venueObj.profileCompletion = Math.min(65, Number(venueObj.profileCompletion || 0));
    }

    try {
      venueObj.seoKeywords = await getVenueSeoKeywords(venueObj);
    } catch (_) {
      venueObj.seoKeywords = [];
    }

    try {
      const PlatformSettings = require('../models/PlatformSettings');
      const { getVenueGSTConfig } = require('../utils/venuePricing');
      const [settings, gstSource] = await Promise.all([
        PlatformSettings.getSettings(),
        Venue.findById(venueObj._id)
          .select('ownerInfo.hasGST ownerInfo.gstNumber documents.gstNumber taxSettings customGST')
          .lean()
      ]);
      const gstConfig = getVenueGSTConfig(gstSource || venueObj, settings);
      venueObj.publicPricingMeta = {
        venueHasGST: Boolean(gstConfig.hasGST),
        taxType: gstConfig.taxType,
        isTaxIncluded: Boolean(gstConfig.isTaxIncluded),
        isTaxNotApplicable: Boolean(gstConfig.isTaxNotApplicable),
        venueCGSTRate: Number(gstConfig.cgstRate || 0),
        venueSGSTRate: Number(gstConfig.sgstRate || 0),
        venueHSN: gstConfig.hsnCode || '9973'
      };
    } catch (_) {}
    
    const payload = { success: true, venue: venueObj };
    memoryCache.set(cacheKey, payload, 20, 60);
    res.set('X-Cache', 'MISS');
    res.set('Cache-Control', 'private, no-cache, must-revalidate');
    res.json(payload);
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Get single venue by ID
// @route   GET /api/venues/:id
exports.getVenue = async (req, res) => {
  try {
    const venue = await Venue.findById(req.params.id)
      .select(PUBLIC_VENUE_EXCLUDE)
      .populate('owner', 'name email phone');
    
    if (!venue) {
      return res.status(404).json({
        success: false,
        message: 'Venue not found'
      });
    }

    const venueObj = venue.toObject ? venue.toObject() : venue;
    try {
      const Subscription = require('../models/Subscription');
      const { normalizePlanKey } = require('../config/subscriptionPlans');
      const { loadDbPlansMap, buildMergedPlanDetails } = require('./subscriptionController');
      const now = new Date();
      let activeSub = await Subscription.findOne({
        venue: venueObj._id,
        status: 'active',
        $or: [{ expiryDate: null }, { expiryDate: { $gt: now } }]
      })
        .select('plan')
        .sort('-createdAt')
        .lean();
      if (!activeSub && venueObj.owner?._id) {
        activeSub = await Subscription.findOne({
          owner: venueObj.owner._id,
          venue: null,
          service: null,
          subscriberRole: { $ne: 'vendor' },
          status: 'active',
          $or: [{ expiryDate: null }, { expiryDate: { $gt: now } }]
        })
          .select('plan')
          .sort('-createdAt')
          .lean();
      }
      const ownerPlansMap = await loadDbPlansMap('owner');
      const normPlan = normalizePlanKey(activeSub?.plan || 'free');
      const limits = buildMergedPlanDetails(normPlan, ownerPlansMap, 'owner').limits || {};
      venueObj.ownerPlan = normPlan;
      venueObj.venuePlan = normPlan;
      venueObj.hasActiveSubscription = isPaidSubscriptionPlan(normPlan);
      venueObj.isTrusted = Boolean(limits.trustedBadge);
      venueObj.promoTier = limits.promoTier || 'none';
    } catch (_) {
      venueObj.ownerPlan = 'free';
      venueObj.venuePlan = 'free';
      venueObj.hasActiveSubscription = false;
      venueObj.isTrusted = false;
      venueObj.promoTier = 'none';
    }
    if (typeof venueObj.profileCompletion !== 'number' || venueObj.isVerified === undefined) {
      const comp = Venue.calculateProfileCompletion ? Venue.calculateProfileCompletion(venueObj) : null;
      if (comp) {
        venueObj.profileCompletion = comp.profileCompletion;
        venueObj.isVerified = comp.isVerified;
      }
    }
    if (!Array.isArray(venueObj.images) || !venueObj.images.some(img => Boolean(typeof img === 'string' ? img.trim() : img?.url))) {
      venueObj.isVerified = false;
      venueObj.profileCompletion = Math.min(65, Number(venueObj.profileCompletion || 0));
    }

    try {
      const PlatformSettings = require('../models/PlatformSettings');
      const { getVenueGSTConfig } = require('../utils/venuePricing');
      const [settings, gstSource] = await Promise.all([
        PlatformSettings.getSettings(),
        Venue.findById(venueObj._id)
          .select('ownerInfo.hasGST ownerInfo.gstNumber documents.gstNumber taxSettings customGST')
          .lean()
      ]);
      const gstConfig = getVenueGSTConfig(gstSource || venueObj, settings);
      venueObj.publicPricingMeta = {
        venueHasGST: Boolean(gstConfig.hasGST),
        taxType: gstConfig.taxType,
        isTaxIncluded: Boolean(gstConfig.isTaxIncluded),
        isTaxNotApplicable: Boolean(gstConfig.isTaxNotApplicable),
        venueCGSTRate: Number(gstConfig.cgstRate || 0),
        venueSGSTRate: Number(gstConfig.sgstRate || 0),
        venueHSN: gstConfig.hsnCode || '9973'
      };
    } catch (_) {}
    
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.json({
      success: true,
      venue: venueObj
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Get single venue by ID — full data for edit (owner/admin only)
// @route   GET /api/venues/:id/edit
exports.getVenueForEdit = async (req, res) => {
  try {
    if (req.user.role === 'ambassador') {
      return res.status(403).json({
        success: false,
        message: 'Ambassadors have view-only access. Only the Venue Owner or Administrator can edit venue listings.'
      });
    }

    const venue = await Venue.findById(req.params.id)
      .populate('owner', 'name email phone');

    if (!venue) {
      return res.status(404).json({ success: false, message: 'Venue not found' });
    }

    // Only owner or admin can access full data
    if (venue.owner?._id?.toString() !== req.user.id && req.user.role !== 'admin' && req.user.role !== 'subadmin') {
      return res.status(403).json({ success: false, message: 'Not authorized' });
    }

    const venueObj = venue.toObject();

    // Decrypt bank account number if encrypted
    if (venueObj.bankDetails?.accountNumber) {
      try {
        const { decrypt } = require('../utils/encryption');
        const decrypted = decrypt(venueObj.bankDetails.accountNumber);
        if (decrypted) venueObj.bankDetails.accountNumber = decrypted;
      } catch {
        // If decryption fails, leave as-is (may already be plain)
      }
    }

    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.json({ success: true, venue: venueObj });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.updateVenue = async (req, res) => {
  try {
    if (req.user.role === 'ambassador') {
      return res.status(403).json({
        success: false,
        message: 'Ambassadors have view-only access. Only the Venue Owner or Administrator can edit venue listings.'
      });
    }

    let venue = await Venue.findById(req.params.id);
    
    if (!venue) {
      return res.status(404).json({
        success: false,
        message: 'Venue not found'
      });
    }
    
    // Check ownership
    if (venue.owner?.toString() !== req.user.id && req.user.role !== 'admin' && req.user.role !== 'subadmin') {
      return res.status(403).json({
        success: false,
        message: 'Not authorized'
      });
    }
    
    // Check if this update should transition status to 'resubmitted'
    const previousStatus = venue.status;
    const isOwnerOrAmbassador = req.user.role !== 'admin' && req.user.role !== 'subadmin';
    const isFinalSubmit = Boolean(req.body.isFinalSubmit || req.body.isResubmit);
    const shouldResubmit = isOwnerOrAmbassador && (isFinalSubmit || venue.status === 'rejected');

    // Prevent status tampering by non-admin users
    if (isOwnerOrAmbassador) {
      delete req.body.status;
      delete req.body.owner;
      delete req.body.sku; // SKU is permanent once created for SEO integrity
      if (shouldResubmit) {
        req.body.status = 'resubmitted';
        req.body.resubmittedAt = new Date();
      }
    }
    
    // Encrypt bank details if updated (only if not already encrypted)
    if (req.body.bankDetails && req.body.bankDetails.accountNumber &&
        !req.body.bankDetails.accountNumber.startsWith('U2FsdGVk')) {
      req.body.bankDetails.accountNumber = encrypt(req.body.bankDetails.accountNumber);
    }

    if (req.body.foodType) {
      req.body.foodType = normalizeFoodType(req.body.foodType) || req.body.foodType;
    }

    if (req.body.venueType !== undefined || req.body.venueTypeIds !== undefined) {
      const resolvedTypes = await resolveVenueTypes({
        venueType: req.body.venueType,
        venueTypeIds: req.body.venueTypeIds
      });
      if (resolvedTypes) {
        req.body.venueType = resolvedTypes.venueType;
        req.body.venueTypeIds = resolvedTypes.venueTypeIds;
      }
    }

    if (req.body.location?.parkingDetails) {
      const pd = req.body.location.parkingDetails;
      req.body.location.parkingDetails = {
        type: pd.type || 'None',
        carsCapacity: Number(pd.carsCapacity || pd.cars?.capacity || 0),
        twoWheelerCapacity: Number(pd.twoWheelerCapacity || pd.twoWheelers?.capacity || 0),
        carCharges: Number(pd.carCharges || pd.cars?.chargePerVehicle || 0),
        twoWheelerCharges: Number(pd.twoWheelerCharges || pd.twoWheelers?.chargePerVehicle || 0),
        valetAvailable: Boolean(pd.valetAvailable || pd.valetParking)
      };
    }
    if (req.body.location) delete req.body.location.parkingAvailability;
    delete req.body.parkingDetails;

    if (isOwnerOrAmbassador && Array.isArray(req.body.images)) {
      try {
        const { getEffectiveEntitySubscription } = require('./subscriptionController');
        const subInfo = await getEffectiveEntitySubscription({
          userId: venue.owner,
          role: 'owner',
          venueId: venue._id
        });
        const maxPhotos = subInfo.details?.limits?.photosPerVenue ?? 3;
        if (req.body.images.length > maxPhotos) {
          return res.status(403).json({
            success: false,
            limitReached: true,
            requiresUpgrade: maxPhotos < 20,
            maxPhotos,
            message: `Your ${subInfo.details?.name || 'Free Plan'} allows up to ${maxPhotos} profile photos for this venue. Please upgrade your plan to add more photos.`
          });
        }
      } catch (_) {}
    }

    venue.set(req.body);

    if (isOwnerOrAmbassador) {
      if (!venue.statusHistory) venue.statusHistory = [];
      const clientIp = extractClientIp(req);

      if (shouldResubmit) {
        venue.status = 'resubmitted';
        venue.resubmittedAt = new Date();
        venue.statusHistory.push({
          action: 'VENUE_RESUBMITTED_BY_OWNER',
          status: 'resubmitted',
          isActive: venue.isActive,
          reason: req.body.editReason || `Venue edited by ${req.user.role} from '${previousStatus}' status and re-submitted for Admin Review`,
          changedBy: {
            userId: req.user._id || req.user.id,
            name: req.user.name,
            email: req.user.email,
            role: req.user.role
          },
          ipAddress: clientIp,
          timestamp: new Date()
        });

        logStatusChange(req, {
          category: 'VENUE',
          action: 'VENUE_RESUBMITTED_BY_OWNER',
          status: 'SUCCESS',
          targetType: 'Venue',
          targetId: venue._id,
          targetName: venue.businessName,
          previousState: { status: previousStatus },
          newState: { status: 'resubmitted' },
          reason: req.body.editReason || `Venue edited by ${req.user.role} from '${previousStatus}' status and re-submitted for Admin Review`
        });
      } else {
        venue.statusHistory.push({
          action: 'VENUE_UPDATED_BY_OWNER',
          status: venue.status,
          isActive: venue.isActive,
          reason: `Venue details updated${req.body.tabName ? ` (${req.body.tabName})` : ''}`,
          changedBy: {
            userId: req.user._id || req.user.id,
            name: req.user.name,
            email: req.user.email,
            role: req.user.role
          },
          ipAddress: clientIp,
          timestamp: new Date()
        });

        logStatusChange(req, {
          category: 'VENUE',
          action: 'VENUE_UPDATED_BY_OWNER',
          status: 'SUCCESS',
          targetType: 'Venue',
          targetId: venue._id,
          targetName: venue.businessName,
          previousState: { status: previousStatus },
          newState: { status: venue.status },
          reason: `Venue details updated${req.body.tabName ? ` (${req.body.tabName})` : ''}`
        });
      }
    }

    await venue.save();
    memoryCache.delByPrefix('venues:');

    if (venue.ambassador && venue.status === 'approved') {
      try {
        const { processVenueApprovalReward } = require('../utils/ambassadorRewardHelper');
        await processVenueApprovalReward(venue._id);
      } catch (rewardErr) {
        console.error('[AMBASSADOR] Error checking reward eligibility on venue update:', rewardErr.message);
      }
    }
    
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.json({
      success: true,
      message: 'Venue updated successfully',
      venue
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Delete venue
// @route   DELETE /api/venues/:id
exports.deleteVenue = async (req, res) => {
  try {
    if (req.user.role === 'ambassador') {
      return res.status(403).json({
        success: false,
        message: 'Ambassadors cannot delete venue listings.'
      });
    }

    const venue = await Venue.findById(req.params.id);
    
    if (!venue) {
      return res.status(404).json({
        success: false,
        message: 'Venue not found'
      });
    }
    
    // Check ownership
    if (venue.owner?.toString() !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Not authorized'
      });
    }
    
    await venue.deleteOne();
    memoryCache.delByPrefix('venues:');
    
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.json({
      success: true,
      message: 'Venue deleted successfully'
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Get owner's or ambassador's venues
// @route   GET /api/venues/my-venues
exports.getMyVenues = async (req, res) => {
  try {
    const query = req.user.role === 'ambassador'
      ? { ambassador: req.user.id }
      : { owner: req.user.id };
    const venues = await Venue.find(query)
      .populate('owner', 'name email phone')
      .sort('-createdAt');
    
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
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

// @desc    Get public platform settings (for booking calculations)
// @route   GET /api/venues/platform-settings/public
exports.getPublicPlatformSettings = async (req, res) => {
  try {
    const PlatformSettings = require('../models/PlatformSettings');
    const settings = await PlatformSettings.getSettings();
    const platformFeeType = settings.platformFeeType || 'percentage';
    const platformFeeValue = settings.platformFeeValue ?? settings.platformFeePercentage ?? 5;
    
    // Return only the necessary fields for booking calculations
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.json({
      success: true,
      settings: {
        gstRate: settings.gstRate ?? 18,
        platformFee: {
          feeType: platformFeeType,
          feeValue: platformFeeValue
        },
        venueCGST: settings.venueCGST ?? 9,
        venueSGST: settings.venueSGST ?? 9,
        venueHSN: settings.venueHSN || '',
        platformCGST: settings.platformCGST ?? 9,
        platformSGST: settings.platformSGST ?? 9,
        // Also expose flat fields for BookingForm compatibility
        platformFeeType,
        platformFeeValue,
        platformFeePercentage: platformFeeType === 'percentage' ? platformFeeValue : 0,
        gstInvoiceSignature: settings.gstInvoiceSignature || null,
        platformInvoiceSignature: settings.platformInvoiceSignature || null,
        venueCostSlabsEnabled: settings.venueCostSlabsEnabled !== false,
        venueCostSlabs: settings.venueCostSlabs || [],
        venueOwnerCostSlabs: settings.venueOwnerCostSlabs || [],
        venueCustomMultiplierRule: settings.venueCustomMultiplierRule || null
      }
    });
  } catch (error) {
    console.error('Error fetching public platform settings:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch platform settings'
    });
  }
};
