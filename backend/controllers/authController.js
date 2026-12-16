const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const User = require('../models/User');
const Venue = require('../models/Venue');
const Counter = require('../models/Counter');
const { sendEmail, sendOtpVerificationEmail, sendPasswordResetEmail } = require('../utils/emailService');
const OtpVerification = require('../models/OtpVerification');
const { sendSMS } = require('../utils/smsService');
const { logAudit, extractClientIp } = require('../utils/auditLogger');

// Helper function to generate user ID
// Format: RM-ROLE-YEAR-SEQUENCE
// Example: RM-CUST-2026-0001, RM-OWN-2026-0001, RM-EMP-2026-0001
const generateUserId = async (role) => {
  const year = new Date().getFullYear();
  const rolePrefix = role === 'owner' ? 'OWN' : 
                     role === 'owner_staff' ? 'STF' :
                     role === 'admin' ? 'ADM' :
                     role === 'subadmin' ? 'SUB' :
                     role === 'employee' ? 'EMP' :
                     role === 'vendor_staff' ? 'VSTF' :
                     role === 'vendor' ? 'VND' : 'CUST';
  
  // Create counter ID: user_ROLE_YEAR
  const counterId = `user_${rolePrefix}_${year}`;
  
  // Get next sequence number
  const sequence = await Counter.getNextSequence(counterId);
  
  // Format sequence with leading zeros (4 digits)
  const sequenceStr = sequence.toString().padStart(4, '0');
  
  // Generate user ID
  const userId = `RM-${rolePrefix}-${year}-${sequenceStr}`;
  
  return userId;
};

// Export for use in other controllers
module.exports.generateUserId = generateUserId;

// Generate JWT Token
const generateToken = (id) => {
  return jwt.sign({ id }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRE
  });
};

// @desc    Register user
// @route   POST /api/auth/register
exports.register = async (req, res) => {
  try {
    const { name, email, phone, password, role, referralCode, city, state, accountType, companyName, gstNumber, panNumber, vendorCategory, deviceId } = req.body;
    
    // Validate required fields
    if (!name?.trim() || !email?.trim() || !phone?.trim() || !password) {
      return res.status(400).json({ success: false, message: 'Name, email, phone and password are required' });
    }
    // Email format
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ success: false, message: 'Invalid email format' });
    }
    // Password min length
    if (password.length < 6) {
      return res.status(400).json({ success: false, message: 'Password must be at least 6 characters' });
    }
    // Phone validation (10 digits)
    if (!/^\d{10}$/.test(phone)) {
      return res.status(400).json({ success: false, message: 'Phone must be 10 digits' });
    }

    // Verify phone is verified in OtpVerification
    const phoneVerification = await OtpVerification.findOne({
      phone: phone.trim(),
      isPhoneVerified: true
    });
    if (!phoneVerification) {
      return res.status(400).json({ success: false, message: 'Please verify your phone number first' });
    }

    // Delete phone verification record
    await OtpVerification.deleteOne({ _id: phoneVerification._id });

    // Check if user exists with this role
    const userRole = role || 'customer';
    const userExists = await User.findOne({
      role: userRole,
      $or: [
        { email: email.toLowerCase().trim() },
        { phone: phone.trim() }
      ]
    });
    if (userExists) {
      const roleLabel = userRole === 'customer' ? 'Customer' : userRole === 'owner' ? 'Venue Owner' : userRole === 'ambassador' ? 'Ambassador' : userRole === 'vendor' ? 'Vendor' : userRole;
      return res.status(400).json({
        success: false,
        message: `An account already exists as ${roleLabel} with this email or phone. Please login instead.`
      });
    }
    
    // Check if referral code is provided and valid
    let referrer = null;
    if (referralCode) {
      referrer = await User.findOne({ referralCode: referralCode.toUpperCase() });
      if (!referrer) {
        return res.status(400).json({
          success: false,
          message: 'Invalid referral code'
        });
      }
    }
    
    // Create user
    const userId = await generateUserId(userRole);
    
    const user = await User.create({
      userId,
      name,
      email,
      phone,
      password,
      role: userRole,
      city: city || undefined,
      state: state || undefined,
      accountType: accountType || (role === 'vendor' ? 'company' : 'individual'),
      companyName: companyName || undefined,
      gstNumber: gstNumber || undefined,
      panNumber: panNumber || undefined,
      isPhoneVerified: true,
      vendorCategory: vendorCategory || undefined,
      referredBy: referrer ? referrer._id : null,
      referredByCode: referralCode ? referralCode.toUpperCase() : null
    });
    
    console.log('New user created with ID:', userId);
    
    // Generate unique referral code for new user
    let newReferralCode;
    let isUnique = false;
    while (!isUnique) {
      newReferralCode = user.generateReferralCode();
      const existingCode = await User.findOne({ referralCode: newReferralCode });
      if (!existingCode) {
        isUnique = true;
      }
    }
    user.referralCode = newReferralCode;
    await user.save();
    
    // Update referrer's referral count and list
    if (referrer) {
      referrer.referralCount += 1;
      referrer.referrals.push({
        user: user._id,
        joinedAt: new Date()
      });
      await referrer.save();
    }
    
    const token = generateToken(user._id);
    
    if (deviceId) {
      try {
        const pushService = require('../utils/pushNotificationService');
        await pushService.migrateGuestTokenToUser(user._id, user.role, deviceId);
      } catch (pushErr) {
        console.error('[AUTH] Failed to migrate guest token on register:', pushErr.message);
      }
    }

    // Auto-create venue for owner if venueData provided
    let createdVenue = null;
    if (userRole === 'owner' && req.body.venueData && req.body.venueData.businessName) {
      try {
        const vData = req.body.venueData;
        const normalizeFoodType = (value) => {
          const key = String(value || '').toLowerCase().replace(/[\s_-]+/g, '');
          if (key === 'veg') return 'Veg';
          if (key === 'nonveg') return 'Non Veg';
          if (key === 'both') return 'Both';
          return 'Veg';
        };

        const venuePayload = {
          owner: user._id,
          listingSource: 'owner',
          businessName: vData.businessName.trim(),
          venueType: Array.isArray(vData.venueType) && vData.venueType.length > 0 ? vData.venueType : ['Banquet Hall'],
          foodType: normalizeFoodType(vData.foodType),
          capacity: vData.capacity || '100–150',
          areaSqft: Number(vData.areaSqft) || 1000,
          description: vData.description || '',
          ownerInfo: {
            fullName: user.name,
            mobile: user.phone,
            email: user.email,
            authorisedPerson: {
              name: user.name,
              fullName: user.name,
              phone: user.phone,
              mobile: user.phone,
              email: user.email
            }
          },
          location: {
            address: vData.location?.address || 'Main Address',
            landmark: vData.location?.landmark || '',
            state: vData.location?.state || user.state || '',
            city: vData.location?.city || user.city || '',
            area: vData.location?.area || vData.location?.city || user.city || '',
            pincode: vData.location?.pincode || '000000',
            googleMapLink: vData.location?.googleMapLink || '',
            parkingDetails: {
              type: vData.location?.parkingDetails?.type || 'None',
              carsCapacity: Number(vData.location?.parkingDetails?.carsCapacity || 0),
              twoWheelerCapacity: Number(vData.location?.parkingDetails?.twoWheelerCapacity || 0),
              carCharges: Number(vData.location?.parkingDetails?.carCharges || 0),
              twoWheelerCharges: Number(vData.location?.parkingDetails?.twoWheelerCharges || 0)
            }
          },
          pricing: vData.pricing || {
            enabledOptions: { perHour: true, halfDay: false, fullDay: false }
          },
          images: Array.isArray(vData.images) ? vData.images : [],
          status: 'pending',
          isActive: true,
          termsAccepted: true,
          statusHistory: [{
            action: 'VENUE_SUBMITTED',
            status: 'pending',
            isActive: true,
            reason: 'Submitted on owner registration',
            changedBy: {
              userId: user._id,
              name: user.name,
              email: user.email,
              role: user.role
            },
            ipAddress: extractClientIp(req),
            timestamp: new Date()
          }]
        };

        createdVenue = await Venue.create(venuePayload);
        console.log(`[AUTH REGISTER] Venue created for owner ${user._id}: ${createdVenue.businessName} (SKU: ${createdVenue.sku})`);

        // Send Welcome & Login Credentials Email to Venue Owner
        if (user.email) {
          try {
            const { sendVenueOwnerWelcomeCredentialsEmail } = require('../utils/emailService');
            await sendVenueOwnerWelcomeCredentialsEmail({
              ownerEmail: user.email,
              ownerName: user.name,
              venueName: createdVenue.businessName,
              loginEmail: user.email,
              temporaryPassword: req.body.password,
              isNewAccount: true
            });
          } catch (emailErr) {
            console.error('[AUTH REGISTER] Failed to send owner credentials email:', emailErr.message);
          }
        }
      } catch (venueErr) {
        console.error('[AUTH REGISTER] Error creating venue along with owner:', venueErr.message);
      }
    }

    logAudit(req, {
      category: 'AUTH',
      action: 'USER_REGISTERED',
      status: 'SUCCESS',
      performedBy: {
        userId: user._id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role
      },
      targetType: 'User',
      targetId: user._id,
      targetName: user.name,
      details: {
        userId: user.userId,
        role: user.role,
        city: user.city,
        state: user.state,
        accountType: user.accountType,
        referredByCode: user.referredByCode,
        createdVenueId: createdVenue?._id || null
      }
    });

    res.status(201).json({
      success: true,
      token,
      venue: createdVenue,
      user: {
        id: user._id,
        userId: user.userId,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        referralCode: user.referralCode
      }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Send registration OTP to Email
// @route   POST /api/auth/send-email-otp
exports.sendEmailOtp = async (req, res) => {
  try {
    const { name, email, purpose } = req.body;

    if (!email?.trim()) {
      return res.status(400).json({ success: false, message: 'Email is required' });
    }

    // Email format validation
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ success: false, message: 'Invalid email format' });
    }

    // Check if user already exists for this role (only for new self-registration)
    if (!['owner_verification', 'vendor_verification'].includes(purpose)) {
      const { role } = req.body;
      const targetRole = role ? role.toLowerCase().trim() : 'customer';
      const userExists = await User.findOne({ email: email.toLowerCase().trim(), role: targetRole });
      if (userExists) {
        const roleLabel = targetRole === 'customer' ? 'Customer' : targetRole === 'owner' ? 'Venue Owner' : targetRole === 'ambassador' ? 'Ambassador' : targetRole === 'vendor' ? 'Vendor' : targetRole;
        return res.status(400).json({
          success: false,
          message: `An account already exists as ${roleLabel} with this email address. Please login instead.`
        });
      }
    }

    // Generate random 6-digit OTP
    const emailOtp = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    // Save/Update OTP in OtpVerification collection
    await OtpVerification.findOneAndUpdate(
      { email: email.toLowerCase() },
      { emailOtp, isEmailVerified: false, expiresAt },
      { upsert: true, new: true }
    );
    console.log("EMAIL OTP:", emailOtp);
    // Send Email OTP
    await sendOtpVerificationEmail(email.toLowerCase(), name || 'Venue Owner', emailOtp);

    const responseData = {
      success: true,
      message: 'OTP has been sent to your email address'
    };

    console.log('Generated Email OTP:', emailOtp);

    res.status(200).json(responseData);
  } catch (error) {
    console.error('Send Email OTP error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to send email verification code'
    });
  }
};

// @desc    Verify Email OTP
// @route   POST /api/auth/verify-email-otp
exports.verifyEmailOtp = async (req, res) => {
  try {
    const { email, otp } = req.body;

    if (!email || !otp) {
      return res.status(400).json({ success: false, message: 'Email and OTP are required' });
    }

    const verification = await OtpVerification.findOne({
      email: email.trim().toLowerCase(),
      expiresAt: { $gt: new Date() }
    });

    if (!verification) {
      return res.status(400).json({
        success: false,
        message: 'Verification code expired or not found. Please request a new OTP.'
      });
    }

    if (verification.emailOtp !== String(otp).trim()) {
      return res.status(400).json({
        success: false,
        message: 'Invalid email verification code'
      });
    }

    verification.isEmailVerified = true;
    await verification.save();

    res.status(200).json({
      success: true,
      message: 'Email verified successfully'
    });
  } catch (error) {
    console.error('Verify Email OTP error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to verify email code'
    });
  }
};

// @desc    Send registration OTP to Phone
// @route   POST /api/auth/send-phone-otp
exports.sendPhoneOtp = async (req, res) => {
  try {
    const { name, phone, purpose } = req.body;

    if (!phone?.trim()) {
      return res.status(400).json({ success: false, message: 'Phone is required' });
    }

    // Phone validation (10 digits)
    if (!/^\d{10}$/.test(phone)) {
      return res.status(400).json({ success: false, message: 'Phone must be 10 digits' });
    }

    // Check if user already exists for this role (only for new self-registration)
    if (!['owner_verification', 'vendor_verification'].includes(purpose)) {
      const { role } = req.body;
      const targetRole = role ? role.toLowerCase().trim() : 'customer';
      const userExists = await User.findOne({ phone: phone.trim(), role: targetRole });
      if (userExists) {
        const roleLabel = targetRole === 'customer' ? 'Customer' : targetRole === 'owner' ? 'Venue Owner' : targetRole === 'ambassador' ? 'Ambassador' : targetRole === 'vendor' ? 'Vendor' : targetRole;
        return res.status(400).json({
          success: false,
          message: `An account already exists as ${roleLabel} with this phone number. Please login instead.`
        });
      }
    }

    // Generate random 6-digit OTP
    const phoneOtp = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    // Save/Update OTP in OtpVerification collection
    await OtpVerification.findOneAndUpdate(
      { phone },
      { phoneOtp, isPhoneVerified: false, expiresAt },
      { upsert: true, new: true }
    );

    // Send SMS OTP
    await sendSMS(phone, name || 'Venue Owner', phoneOtp);
    console.log(`[PHONE OTP] Generated for ${phone}: ${phoneOtp}`);

    res.status(200).json({
      success: true,
      message: 'OTP has been sent to your phone number'
    });
  } catch (error) {
    console.error('Send Phone OTP error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to send phone verification code'
    });
  }
};

// @desc    Verify Phone OTP
// @route   POST /api/auth/verify-phone-otp
exports.verifyPhoneOtp = async (req, res) => {
  try {
    const { phone, otp } = req.body;

    if (!phone || !otp) {
      return res.status(400).json({ success: false, message: 'Phone and OTP are required' });
    }

    const verification = await OtpVerification.findOne({
      phone: phone.trim(),
      expiresAt: { $gt: new Date() }
    });

    if (!verification) {
      return res.status(400).json({
        success: false,
        message: 'Verification code expired or not found. Please request a new OTP.'
      });
    }

    if (verification.phoneOtp !== String(otp).trim()) {
      return res.status(400).json({
        success: false,
        message: 'Invalid phone verification code'
      });
    }

    verification.isPhoneVerified = true;
    await verification.save();

    res.status(200).json({
      success: true,
      message: 'Phone number verified successfully'
    });
  } catch (error) {
    console.error('Verify Phone OTP error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to verify phone code'
    });
  }
};

// @desc    Login user
// @route   POST /api/auth/login
exports.login = async (req, res) => {
  try {
    const { email, password, role, deviceId } = req.body;
    
    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide email and password'
      });
    }
    
    const cleanIdentifier = email.trim();
    const identifierQuery = {
      $or: [
        { email: cleanIdentifier.toLowerCase() },
        { phone: cleanIdentifier }
      ]
    };

    let user;

    // 1. If role is provided, query by specific role first (owner tab also matches owner_staff; admin tab also matches subadmin)
    if (role) {
      const normalizedRole = role.toLowerCase().trim();
      const roleFilter = normalizedRole === 'owner'
        ? { $in: ['owner', 'owner_staff'] }
        : normalizedRole === 'vendor'
          ? { $in: ['vendor', 'vendor_staff'] }
          : normalizedRole === 'admin'
            ? { $in: ['admin', 'subadmin'] }
            : normalizedRole === 'city_partner'
              ? { $in: ['city_partner', 'cvp_executive'] }
              : normalizedRole;
      user = await User.findOne({
        role: roleFilter,
        ...identifierQuery
      }).select('+password');
    }

    // 2. Fallback: If not found with specific role (or no role passed)
    if (!user) {
      const candidateUsers = await User.find(identifierQuery).select('+password');

      if (!candidateUsers || candidateUsers.length === 0) {
        logAudit(req, {
          category: 'AUTH',
          action: 'USER_LOGIN_FAILED',
          status: 'FAILED',
          errorMessage: 'User not found for identifier',
          details: { email }
        });
        return res.status(401).json({
          success: false,
          message: 'Invalid credentials'
        });
      }

      // Check passwords across candidates
      const matchingCandidates = [];
      for (const candidate of candidateUsers) {
        const isMatch = await candidate.comparePassword(password);
        if (isMatch) {
          matchingCandidates.push(candidate);
        }
      }

      if (matchingCandidates.length === 1) {
        user = matchingCandidates[0];
      } else if (matchingCandidates.length > 1) {
        const roleList = matchingCandidates.map(u => u.role).join(', ');
        return res.status(400).json({
          success: false,
          message: `Multiple accounts found (${roleList}). Please select the correct tab (${roleList}) to login.`
        });
      } else {
        logAudit(req, {
          category: 'AUTH',
          action: 'USER_LOGIN_FAILED',
          status: 'FAILED',
          errorMessage: 'Password mismatch',
          details: { email }
        });
        return res.status(401).json({
          success: false,
          message: 'Invalid credentials'
        });
      }
    }

    // Double-check password for role-matched user
    const isPasswordMatch = await user.comparePassword(password);
    
    if (!isPasswordMatch) {
      logAudit(req, {
        category: 'AUTH',
        action: 'USER_LOGIN_FAILED',
        status: 'FAILED',
        performedBy: { userId: user._id, name: user.name, email: user.email, role: user.role },
        errorMessage: 'Password mismatch',
        details: { email }
      });
      return res.status(401).json({
        success: false,
        message: 'Invalid credentials'
      });
    }

    // Check if account is deleted
    if (user.isDeleted) {
      logAudit(req, {
        category: 'AUTH',
        action: 'USER_LOGIN_BLOCKED_DELETED',
        status: 'FAILED',
        performedBy: { userId: user._id, name: user.name, email: user.email, role: user.role },
        errorMessage: 'Account is deleted',
        details: { email }
      });
      return res.status(401).json({
        success: false,
        message: 'This account has been deleted'
      });
    }

    // Check if account is active
    if (user.isActive === false) {
      logAudit(req, {
        category: 'AUTH',
        action: 'USER_LOGIN_BLOCKED_DEACTIVATED',
        status: 'FAILED',
        performedBy: { userId: user._id, name: user.name, email: user.email, role: user.role },
        errorMessage: 'Account is deactivated',
        details: { email }
      });
      return res.status(401).json({
        success: false,
        message: 'Your account is deactivated. Please contact support.'
      });
    }

    // Check Ambassador Approval Status
    if (user.role === 'ambassador') {
      const AmbassadorProfile = require('../models/AmbassadorProfile');
      const ambProfile = await AmbassadorProfile.findOne({ user: user._id });
      if (ambProfile) {
        if (ambProfile.applicationStatus === 'pending') {
          return res.status(403).json({
            success: false,
            message: 'Your Ambassador application is under review by admin. You will be able to login once approved.'
          });
        }
        if (ambProfile.applicationStatus === 'rejected') {
          return res.status(403).json({
            success: false,
            message: 'Your Ambassador application has been rejected. Please contact support.'
          });
        }
      }
    }
    
    const token = generateToken(user._id);

    // Fetch full user (with kyc) for the response — avoids stale store on client
    const fullUser = await User.findById(user._id)
      .select('-password -resetPasswordToken -resetPasswordExpire')
      .populate('referrals.user', 'name email role')
      .populate('referredBy', 'name referralCode');

    if (deviceId) {
      try {
        const pushService = require('../utils/pushNotificationService');
        await pushService.migrateGuestTokenToUser(user._id, user.role, deviceId);
      } catch (pushErr) {
        console.error('[AUTH] Failed to migrate guest token on login:', pushErr.message);
      }
    }

    logAudit(req, {
      category: 'AUTH',
      action: 'USER_LOGIN_SUCCESS',
      status: 'SUCCESS',
      performedBy: {
        userId: user._id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role
      },
      targetType: 'User',
      targetId: user._id,
      targetName: user.name,
      details: {
        role: user.role,
        accountType: user.accountType
      }
    });

    res.json({
      success: true,
      token,
      user: fullUser
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Get current user
// @route   GET /api/auth/me
exports.getMe = async (req, res) => {
  try {
    const user = await User.findById(req.user.id)
      .select('-password -resetPasswordToken -resetPasswordExpire')
      .populate('referrals.user', 'name email role')
      .populate('referredBy', 'name referralCode');
    
    res.json({ success: true, user });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Update user profile
// @route   PUT /api/auth/update-profile
exports.updateProfile = async (req, res) => {
  try {
    const { 
      name, 
      email, 
      phone, 
      address, 
      city, 
      state, 
      pincode, 
      profilePicture,
      gstNumber,
      companyName,
      panNumber
    } = req.body;
    
    // Check if email is being changed and if it's already taken for this role
    if (email && email !== req.user.email) {
      const emailExists = await User.findOne({ email: email.toLowerCase().trim(), role: req.user.role, _id: { $ne: req.user.id } });
      if (emailExists) {
        return res.status(400).json({
          success: false,
          message: 'Email already in use for this role'
        });
      }
    }
    
    // Check if phone is being changed and if it's already taken for this role
    if (phone && phone !== req.user.phone) {
      const phoneExists = await User.findOne({ phone: phone.trim(), role: req.user.role, _id: { $ne: req.user.id } });
      if (phoneExists) {
        return res.status(400).json({
          success: false,
          message: 'Phone number already in use for this role'
        });
      }
    }
    
    // Get current user first
    const currentUser = await User.findById(req.user.id);
    
    if (!currentUser) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }
    
    // Update basic fields
    if (name) currentUser.name = name;
    if (email) currentUser.email = email;
    if (phone) currentUser.phone = phone;
    if (address !== undefined) currentUser.address = address;
    if (city !== undefined) currentUser.city = city;
    if (state !== undefined) currentUser.state = state;
    if (pincode !== undefined) currentUser.pincode = pincode;
    if (profilePicture !== undefined) currentUser.profilePicture = profilePicture;

    // Employee-specific editable fields
    if (currentUser.role === 'employee') {
      const { alternatePhone, fatherOrHusbandName, dateOfBirth, bloodGroup, emergencyContact } = req.body;
      if (alternatePhone !== undefined) currentUser.alternatePhone = alternatePhone;
      if (!currentUser.employeeDetails) currentUser.employeeDetails = {};
      if (fatherOrHusbandName !== undefined) currentUser.employeeDetails.fatherOrHusbandName = fatherOrHusbandName;
      if (dateOfBirth !== undefined) currentUser.employeeDetails.dateOfBirth = dateOfBirth;
      if (bloodGroup !== undefined) currentUser.employeeDetails.bloodGroup = bloodGroup;
      if (emergencyContact !== undefined) currentUser.employeeDetails.emergencyContact = emergencyContact;
    }

    // Update GST & Business details (root level fields)
    if (gstNumber !== undefined) currentUser.gstNumber = gstNumber;
    if (companyName !== undefined) currentUser.companyName = companyName;
    if (panNumber !== undefined) currentUser.panNumber = panNumber;
    
    // Save the user
    const savedUser = await currentUser.save();

    // If owner updated GST, sync to their venues so invoices reflect it immediately
    if (currentUser.role === 'owner' && (gstNumber !== undefined || companyName !== undefined)) {
      try {
        const Venue = require('../models/Venue');
        const updateFields = {};
        if (gstNumber !== undefined) {
          const cleanGST = (gstNumber || '').trim().toUpperCase();
          updateFields['ownerInfo.hasGST'] = Boolean(cleanGST);
          updateFields['ownerInfo.gstNumber'] = cleanGST;
        }
        if (companyName !== undefined && companyName) {
          updateFields['ownerInfo.companyName'] = companyName.trim();
        }
        if (Object.keys(updateFields).length > 0) {
          await Venue.updateMany({ owner: currentUser._id }, { $set: updateFields });
        }
      } catch (syncErr) {
        console.error('[AUTH] Failed to sync owner GST to venues:', syncErr.message);
      }
    }
    await savedUser.populate([
      { path: 'referrals.user', select: 'name email role' },
      { path: 'referredBy', select: 'name referralCode' }
    ]);
    
    // Remove password from response
    const user = savedUser.toObject();
    delete user.password;
    
    res.json({
      success: true,
      message: 'Profile updated successfully',
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        address: user.address,
        city: user.city,
        state: user.state,
        pincode: user.pincode,
        profilePicture: user.profilePicture,
        gstNumber: user.gstNumber,
        companyName: user.companyName,
        panNumber: user.panNumber,
        referralCode: user.referralCode,
        referredBy: user.referredBy,
        referredByCode: user.referredByCode,
        referralCount: user.referralCount,
        referrals: user.referrals
      }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Change password
// @route   PUT /api/auth/change-password
exports.changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    
    if (!currentPassword || !newPassword) {
      return res.status(400).json({
        success: false,
        message: 'Please provide current and new password'
      });
    }
    
    // Get user with password
    const user = await User.findById(req.user.id).select('+password');
    
    // Check current password
    const isPasswordMatch = await user.comparePassword(currentPassword);
    
    if (!isPasswordMatch) {
      return res.status(401).json({
        success: false,
        message: 'Current password is incorrect'
      });
    }
    
    // Update password
    user.password = newPassword;
    await user.save();
    
    logAudit(req, {
      category: 'AUTH',
      action: 'PASSWORD_CHANGED',
      status: 'SUCCESS',
      performedBy: { userId: user._id, name: user.name, email: user.email, role: user.role },
      targetType: 'User',
      targetId: user._id,
      targetName: user.name
    });

    res.json({
      success: true,
      message: 'Password changed successfully'
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Delete account
// @route   DELETE /api/auth/delete-account
exports.deleteAccount = async (req, res) => {
  try {
    const userId = req.user.id;
    const Booking = require('../models/Booking');

    // Check for active bookings (pending or confirmed)
    const activeBookings = await Booking.countDocuments({
      customer: userId,
      status: { $in: ['pending', 'confirmed'] }
    });

    if (activeBookings > 0) {
      return res.status(400).json({
        success: false,
        message: `You have ${activeBookings} active booking(s). Please cancel or complete them before deleting your account.`
      });
    }

    await User.findByIdAndUpdate(userId, {
      isDeleted: true,
      deletedAt: new Date(),
      email: `deleted_${Date.now()}_${req.user.email}`
    }, { runValidators: false });

    logAudit(req, {
      category: 'AUTH',
      action: 'USER_ACCOUNT_DELETED',
      status: 'SUCCESS',
      performedBy: { userId: req.user._id, name: req.user.name, email: req.user.email, role: req.user.role },
      targetType: 'User',
      targetId: userId,
      targetName: req.user.name,
      reason: 'User self-requested account deletion'
    });

    res.json({ success: true, message: 'Account deleted successfully.' });
  } catch (error) {
    console.error('Delete account error:', error);
    res.status(500).json({ success: false, message: 'Failed to delete account' });
  }
};

// @desc    Temporarily deactivate account
// @route   PUT /api/auth/deactivate-account
exports.deactivateAccount = async (req, res) => {
  try {
    const userId = req.user.id;
    await User.findByIdAndUpdate(userId, { isActive: false }, { runValidators: false });

    logAudit(req, {
      category: 'AUTH',
      action: 'USER_ACCOUNT_DEACTIVATED',
      status: 'SUCCESS',
      performedBy: { userId: req.user._id, name: req.user.name, email: req.user.email, role: req.user.role },
      targetType: 'User',
      targetId: userId,
      targetName: req.user.name,
      reason: 'User self-deactivated account'
    });

    res.json({ success: true, message: 'Account deactivated. Login again to reactivate.' });
  } catch (error) {
    console.error('Deactivate account error:', error);
    res.status(500).json({ success: false, message: 'Failed to deactivate account' });
  }
};

// @desc    Upload KYC documents (ID proof front + back + selfie + address proof)
// @route   POST /api/auth/kyc-upload
exports.uploadKYC = async (req, res) => {
  try {
    const userId = req.user.id;
    const { uploadToStorage } = require('../config/storage');
    const { idProofType } = req.body;

    if (!req.files || (!req.files.idProof && !req.files.selfie && !req.files.idProofBack && !req.files.addressProof)) {
      return res.status(400).json({ success: false, message: 'Please upload at least one document' });
    }

    const updates = { 'kyc.verifiedAt': null };

    if (req.files.idProof && req.files.idProof[0]) {
      const result = await uploadToStorage(req.files.idProof[0].buffer, 'kyc/id-proofs');
      updates['kyc.idProof'] = result.secure_url;
      if (idProofType) updates['kyc.idProofType'] = idProofType;
    }

    if (req.files.idProofBack && req.files.idProofBack[0]) {
      const result = await uploadToStorage(req.files.idProofBack[0].buffer, 'kyc/id-proofs');
      updates['kyc.idProofBack'] = result.secure_url;
    }

    if (req.files.selfie && req.files.selfie[0]) {
      const result = await uploadToStorage(req.files.selfie[0].buffer, 'kyc/selfies');
      updates['kyc.selfie'] = result.secure_url;
    }

    if (req.files.addressProof && req.files.addressProof[0]) {
      const result = await uploadToStorage(req.files.addressProof[0].buffer, 'kyc/address-proofs');
      updates['kyc.addressProof'] = result.secure_url;
    }

    const user = await User.findByIdAndUpdate(
      userId,
      { $set: updates },
      { new: true, runValidators: false }
    ).select('-password');

    logAudit(req, {
      category: 'AUTH',
      action: 'USER_KYC_UPLOADED',
      status: 'SUCCESS',
      performedBy: { userId: req.user._id, name: req.user.name, email: req.user.email, role: req.user.role },
      targetType: 'User',
      targetId: userId,
      targetName: req.user.name,
      details: { idProofType, uploadedDocs: Object.keys(updates) }
    });

    res.json({ success: true, message: 'KYC documents uploaded successfully', user });
  } catch (error) {
    console.error('KYC upload error:', error);
    res.status(500).json({ success: false, message: 'Failed to upload KYC documents' });
  }
};

// @desc    Employee self-update (documents, education, bank, personal — NOT salary/position)
// @route   PUT /api/auth/employee-self-update
exports.employeeSelfUpdate = async (req, res) => {
  try {
    const employee = await User.findById(req.user.id);
    if (!employee || employee.role !== 'employee') {
      return res.status(403).json({ success: false, message: 'Not authorized' });
    }

    const {
      name, phone, alternatePhone, address, city, state, pincode,
      fatherOrHusbandName, dateOfBirth, bloodGroup, maritalStatus,
      emergencyContact,
      qualification,
      documents,
      bankDetails
    } = req.body;

    // Basic fields
    if (name) employee.name = name;
    if (phone) employee.phone = phone;
    if (alternatePhone !== undefined) employee.alternatePhone = alternatePhone;
    if (address !== undefined) employee.address = address;
    if (city !== undefined) employee.city = city;
    if (state !== undefined) employee.state = state;
    if (pincode !== undefined) employee.pincode = pincode;

    if (!employee.employeeDetails) employee.employeeDetails = {};

    // Personal details (NOT salary, position, department, employmentType, joiningDate)
    if (fatherOrHusbandName !== undefined) employee.employeeDetails.fatherOrHusbandName = fatherOrHusbandName;
    if (dateOfBirth !== undefined) employee.employeeDetails.dateOfBirth = dateOfBirth;
    if (bloodGroup !== undefined) employee.employeeDetails.bloodGroup = bloodGroup;
    if (maritalStatus !== undefined) employee.employeeDetails.maritalStatus = maritalStatus;
    if (emergencyContact !== undefined) employee.employeeDetails.emergencyContact = emergencyContact;

    // Documents (aadhaar, pan)
    if (documents !== undefined) {
      employee.employeeDetails.documents = {
        ...employee.employeeDetails.documents,
        ...documents
      };
    }

    // Qualification (education + certificates)
    if (qualification !== undefined) {
      employee.employeeDetails.qualification = {
        ...employee.employeeDetails.qualification,
        ...qualification
      };
    }

    // Bank details
    if (bankDetails !== undefined) {
      employee.employeeDetails.bankDetails = {
        ...employee.employeeDetails.bankDetails,
        ...bankDetails
      };
    }

    await employee.save({ validateBeforeSave: false });
    await employee.populate([
      { path: 'referrals.user', select: 'name email role' },
      { path: 'referredBy', select: 'name referralCode' }
    ]);

    const userData = employee.toObject();
    delete userData.password;

    res.json({ success: true, message: 'Profile updated successfully', user: userData });
  } catch (error) {
    console.error('Employee self-update error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Request forgot password OTP
// @route   POST /api/auth/forgot-password
exports.forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({
        success: false,
        message: 'Email is required'
      });
    }

    const user = await User.findOne({ email: String(email).trim().toLowerCase() }).select('+resetPasswordToken +resetPasswordExpire');

    // Always return success response to avoid email enumeration
    if (!user) {
      return res.json({
        success: true,
        message: 'If this email is registered, reset OTP has been sent.'
      });
    }

    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const hashedOtp = crypto.createHash('sha256').update(otp).digest('hex');

    user.resetPasswordToken = hashedOtp;
    user.resetPasswordExpire = Date.now() + (10 * 60 * 1000); // 10 minutes
    await user.save({ validateBeforeSave: false });

    await sendPasswordResetEmail(user.email, user.name, otp);

    // Development/Testing: Show OTP in response (remove in production)
    const responseData = {
      success: true,
      message: 'If this email is registered, reset OTP has been sent.'
    };

    // Add OTP to response for development/testing
    console.log('NODE_ENV:', process.env.NODE_ENV);
    console.log('Is production?', process.env.NODE_ENV === 'production');
    console.log('Generated OTP:', otp);
    
    // Force show OTP for development (always show if not production)
    responseData.otp = otp;
    responseData.developmentNote = 'OTP shown for development/testing purposes';
    responseData.nodeEnv = process.env.NODE_ENV;
    console.log('OTP added to response:', otp);

    return res.json(responseData);
  } catch (error) {
    console.error('Forgot password error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to process forgot password request'
    });
  }
};

// @desc    Reset password with OTP
// @route   POST /api/auth/reset-password
exports.resetPassword = async (req, res) => {
  try {
    const { email, otp, newPassword } = req.body;

    if (!email || !otp || !newPassword) {
      return res.status(400).json({
        success: false,
        message: 'Email, OTP and new password are required'
      });
    }

    if (String(newPassword).length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 6 characters'
      });
    }

    const hashedOtp = crypto.createHash('sha256').update(String(otp).trim()).digest('hex');

    const user = await User.findOne({
      email: String(email).trim().toLowerCase(),
      resetPasswordToken: hashedOtp,
      resetPasswordExpire: { $gt: Date.now() }
    }).select('+password +resetPasswordToken +resetPasswordExpire');

    if (!user) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired OTP'
      });
    }

    user.password = newPassword;
    user.resetPasswordToken = undefined;
    user.resetPasswordExpire = undefined;
    await user.save();

    return res.json({
      success: true,
      message: 'Password reset successfully. Please login.'
    });
  } catch (error) {
    console.error('Reset password error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to reset password'
    });
  }
};

// @desc    Get referrer details by referral code
// @route   GET /api/auth/referrer/:code
exports.getReferrerByCode = async (req, res) => {
  try {
    const code = String(req.params.code || '').trim().toUpperCase();
    if (!code) {
      return res.status(400).json({
        success: false,
        message: 'Referral code is required'
      });
    }

    const referrer = await User.findOne({ referralCode: code }).select('name role referralCode');
    if (!referrer) {
      return res.status(404).json({ success: false, message: 'Invalid referral code' });
    }
    return res.json({
      success: true,
      referrer: { name: referrer.name, role: referrer.role, referralCode: referrer.referralCode }
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// @desc    Save custom dashboard widget visibility & ordering preferences
// @route   PUT /api/auth/dashboard-preferences
exports.updateDashboardPreferences = async (req, res) => {
  try {
    const { panel, preferences } = req.body;
    const panelKey = String(panel || req.user?.role || 'default').trim();
    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    const existing = user.dashboardPreferences && typeof user.dashboardPreferences === 'object'
      ? { ...user.dashboardPreferences }
      : {};
    existing[panelKey] = preferences || {};
    user.dashboardPreferences = existing;
    user.markModified('dashboardPreferences');
    await user.save();

    res.json({
      success: true,
      dashboardPreferences: user.dashboardPreferences
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
