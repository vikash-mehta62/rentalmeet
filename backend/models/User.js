const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
  userId: {
    type: String,
    unique: true,
    sparse: true // Allows existing users without userId
  },
  name: {
    type: String,
    required: true,
    trim: true
  },
  email: {
    type: String,
    required: true,
    lowercase: true,
    trim: true
  },
  phone: {
    type: String,
    required: true,
    trim: true
  },
  alternatePhone: {
    type: String
  },
  // Offline customer tracking
  isOfflineCreated: {
    type: Boolean,
    default: false
  },
  registrationSource: {
    type: String,
    default: 'ONLINE'
  },
  registeredByVenue: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Venue'
  },
  registeredByVenueName: {
    type: String
  },
  role: {
    type: String,
    enum: ['owner', 'owner_staff', 'vendor_staff', 'admin', 'subadmin', 'customer', 'employee', 'vendor', 'ambassador', 'city_partner', 'cvp_executive'],
    default: 'customer'
  },
  assignedCityPartner: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'CityPartner',
    default: null,
    index: true
  },
  cvpPrincipalUser: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
    index: true
  },
  cvpTeamRole: {
    type: String,
    enum: [
      'principal',
      'venue_executive',
      'vendor_executive',
      'coordinator',
      'ambassador',
      'team_lead',
      'operations_manager',
      'field_executive',
      'partnership_manager',
      'business_development',
      'venue_coordinator',
      'marketing_executive',
      ''
    ],
    default: ''
  },
  cvpStatus: {
    type: String,
    enum: ['active', 'on_leave', 'inactive'],
    default: 'active'
  },
  joiningDate: {
    type: Date,
    default: null
  },
  password: {
    type: String,
    required: true,
    select: false
  },
  resetPasswordToken: {
    type: String,
    select: false
  },
  resetPasswordExpire: {
    type: Date,
    select: false
  },
  address: {
    type: String
  },
  city: {
    type: String
  },
  state: {
    type: String
  },
  pincode: {
    type: String
  },
  profilePicture: {
    type: String
  },
  isActive: {
    type: Boolean,
    default: true
  },
  // Account deletion (soft delete with 30-day recovery)
  isDeleted: {
    type: Boolean,
    default: false
  },
  deletedAt: {
    type: Date,
    default: null
  },
  // Audit Status History
  statusHistory: [{
    action: { type: String },
    role: { type: String },
    isActive: { type: Boolean },
    isDeleted: { type: Boolean },
    reason: { type: String },
    changedBy: {
      userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      name: { type: String },
      email: { type: String },
      role: { type: String }
    },
    ipAddress: { type: String },
    timestamp: { type: Date, default: Date.now }
  }],
  // KYC Documents (mandatory for customers to book)
  kyc: {
    idProof: {
      type: String,   // S3 URL (front side)
      default: null
    },
    idProofBack: {
      type: String,   // S3 URL (back side - Aadhaar, Voter ID)
      default: null
    },
    idProofType: {
      type: String,
      enum: ['Aadhaar', 'PAN', 'Passport', 'Voter ID', 'Driving License'],
      default: null
    },
    selfie: {
      type: String,   // S3 URL (real-time selfie)
      default: null
    },
    addressProof: {
      type: String,   // S3 URL (address proof)
      default: null
    },
    verifiedAt: {
      type: Date,
      default: null
    }
  },
  // SubAdmin Permissions (only for subadmin role)
  permissions: {
    dashboard:            { type: Boolean, default: false },
    // Venues section
    venues:               { type: Boolean, default: false },
    addVenue:             { type: Boolean, default: false },
    venueTypes:           { type: Boolean, default: false },
    bookings:             { type: Boolean, default: false },
    offlineBookings:      { type: Boolean, default: false },
    payments:             { type: Boolean, default: false },
    coupons:              { type: Boolean, default: false },
    quotations:           { type: Boolean, default: false },
    subscriptions:        { type: Boolean, default: false },
    mediaPosts:           { type: Boolean, default: false },
    // Vendors section
    vendorServices:       { type: Boolean, default: false },
    addVendorService:     { type: Boolean, default: false },
    vendorPayments:       { type: Boolean, default: false },
    vendorCoupons:        { type: Boolean, default: false },
    serviceBookings:      { type: Boolean, default: false },
    serviceSubscriptions: { type: Boolean, default: false },
    serviceQuotations:    { type: Boolean, default: false },
    // System section
    heroSlides:           { type: Boolean, default: false },
    users:                { type: Boolean, default: false },
    employees:            { type: Boolean, default: false },
    subadmins:            { type: Boolean, default: false },
    expenses:             { type: Boolean, default: false },
    finance:              { type: Boolean, default: false },
    revenue:              { type: Boolean, default: false },
    reports:              { type: Boolean, default: false },
    reviews:              { type: Boolean, default: false },
    platformSettings:     { type: Boolean, default: false },
    faqs:                 { type: Boolean, default: false },
    blogs:                { type: Boolean, default: false },
    chatbot:              { type: Boolean, default: false },
    settings:             { type: Boolean, default: false },
    notifications:        { type: Boolean, default: false },
    emailMarketing:       { type: Boolean, default: false },
    analytics:            { type: Boolean, default: false },
    authImages:           { type: Boolean, default: false },
    ambassadors:          { type: Boolean, default: false },
    cityPartners:         { type: Boolean, default: false },
  },
  financeRole: {
    type: String,
    enum: ['', 'super_admin', 'finance_compliance', 'operations_support'],
    default: ''
  },
  // Referral System
  referralCode: {
    type: String,
    unique: true,
    sparse: true // Allows null values to be non-unique
  },
  referredBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  referredByCode: {
    type: String
  },
  referralCount: {
    type: Number,
    default: 0
  },
  referrals: [{
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    joinedAt: {
      type: Date,
      default: Date.now
    }
  }],
  
  // Account type — individual or company
  accountType: {
    type: String,
    enum: ['individual', 'company'],
    default: 'individual'
  },
  // Vendor-specific
  vendorCategory: {
    type: String,
    trim: true
  },

  // GST & Business Details (for all users)
  gstNumber: {
    type: String,
    uppercase: true,
    trim: true
  },
  companyName: {
    type: String,
    trim: true
  },
  panNumber: {
    type: String,
    uppercase: true,
    trim: true
  },

  razorpayAccountId: String,
  linkedAccountId: String,
  razorpayAccountStatus: String,
  razorpayAccountSyncedAt: Date,
  
  // Employee-specific fields
  employeeDetails: {
    title: {
      type: String,
      enum: ['Mr', 'Mrs', 'Ms', 'Dr', 'Prof'],
    },
    fatherOrHusbandName: {
      type: String
    },
    dateOfBirth: {
      type: Date
    },
    gender: {
      type: String,
      enum: ['Male', 'Female', 'Other']
    },
    maritalStatus: {
      type: String,
      enum: ['Single', 'Married', 'Divorced', 'Widowed']
    },
    bloodGroup: {
      type: String,
      enum: ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']
    },
    qualification: {
      tenth: {
        board: String,
        year: Number,
        percentage: Number,
        certificate: String // URL
      },
      twelfth: {
        board: String,
        year: Number,
        percentage: Number,
        certificate: String // URL
      },
      graduation: {
        degree: String,
        university: String,
        year: Number,
        percentage: Number,
        certificate: String // URL
      },
      postGraduation: {
        degree: String,
        university: String,
        year: Number,
        percentage: Number,
        certificate: String // URL
      }
    },
    photo: {
      type: String // URL
    },
    position: {
      type: String
    },
    department: {
      type: String
    },
    employmentType: {
      type: String,
      enum: ['Permanent', 'Contract'],
      default: 'Permanent'
    },
    salary: {
      type: Number // For permanent employees
    },
    contractDetails: {
      paymentType: {
        type: String,
        enum: ['perLead', 'overall']
      },
      amount: Number
    },
    joiningDate: {
      type: Date
    },
    reportingManager: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    previousExperience: {
      type: Number, // in years
      default: 0
    },
    documents: {
      aadhaarNumber: {
        type: String
      },
      aadhaarFront: {
        type: String // URL
      },
      aadhaarBack: {
        type: String // URL
      },
      panNumber: {
        type: String
      },
      panCard: {
        type: String // URL
      },
      gstNumber: {
        type: String,
        uppercase: true,
        trim: true
      },
      companyName: {
        type: String,
        trim: true
      }
    },
    bankDetails: {
      accountHolderName: String,
      accountNumber: String,
      ifscCode: String,
      bankName: String,
      branchName: String
    },
    emergencyContact: {
      name: String,
      relationship: String,
      phone: String
    }
  }
}, {
  timestamps: true
});

// Custom per-user dashboard widget visibility & ordering
userSchema.add({
  dashboardPreferences: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
  },
  staffOwner: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
    index: true
  },
  staffDesignation: {
    type: String,
    trim: true,
    default: ''
  },
  'permissions.mediaProfile':    { type: Boolean, default: false },
  'permissions.subscription':    { type: Boolean, default: false },
  'permissions.offlineBookings': { type: Boolean, default: false },
  'permissions.customers':       { type: Boolean, default: false },
  'permissions.enquiries':       { type: Boolean, default: false },
  'permissions.profile':         { type: Boolean, default: false },
  'permissions.services':        { type: Boolean, default: false },
  'permissions.addService':      { type: Boolean, default: false },
  staffProfile: {
    fatherOrHusbandName: { type: String, trim: true, default: '' },
    dob: { type: Date, default: null },
    contactNumber: { type: String, trim: true, default: '' },
    emergencyContactName: { type: String, trim: true, default: '' },
    emergencyContactPhone: { type: String, trim: true, default: '' },
    emergencyContactRelation: { type: String, trim: true, default: '' },
    address: { type: String, trim: true, default: '' },
    photoUrl: { type: String, trim: true, default: '' },
    aadhaarNumber: { type: String, trim: true, default: '' },
    aadhaarDocUrl: { type: String, trim: true, default: '' },
    salary: { type: Number, default: 0 },
    joiningDate: { type: Date, default: null }
  }
});

// Hash password before saving
userSchema.pre('save', async function(next) {
  if (!this.isModified('password')) return next();
  this.password = await bcrypt.hash(this.password, 12);
  next();
});

// Generate unique referral code
userSchema.methods.generateReferralCode = function() {
  const prefix = this.role === 'owner' ? 'OWN' : 
                 this.role === 'employee' ? 'EMP' :
                 this.role === 'ambassador' ? 'AMB' :
                 this.role === 'subadmin' ? 'SUB' : 'USR';
  const randomStr = Math.random().toString(36).substring(2, 8).toUpperCase();
  return `${prefix}${randomStr}`;
};

// Compare password method
userSchema.methods.comparePassword = async function(candidatePassword) {
  return await bcrypt.compare(candidatePassword, this.password);
};


// Compound indexes for role-scoped uniqueness: same phone/email can exist across different roles
userSchema.index({ email: 1, role: 1 }, { unique: true });
userSchema.index({ phone: 1, role: 1 }, { unique: true });

module.exports = mongoose.model('User', userSchema);
