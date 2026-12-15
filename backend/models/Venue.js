const mongoose = require('mongoose');

// Helper function to generate SKU
const generateSKU = (businessName, city) => {
  // Convert to lowercase and remove special characters
  const cleanName = businessName
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, '-')
    .substring(0, 30); // Limit length
  
  const cleanCity = city
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, '-')
    .substring(0, 15);
  
  return `${cleanName}-${cleanCity}`;
};

// Helper function to ensure unique SKU
const ensureUniqueSKU = async (baseSKU) => {
  let sku = baseSKU;
  let counter = 1;
  
  // Check if SKU exists
  while (await mongoose.model('Venue').findOne({ sku })) {
    // Add random suffix if duplicate
    const randomSuffix = Math.floor(Math.random() * 9999);
    sku = `${baseSKU}-${randomSuffix}`;
    counter++;
    
    // Safety check - max 10 attempts
    if (counter > 10) {
      sku = `${baseSKU}-${Date.now()}`;
      break;
    }
  }
  
  return sku;
};

const venueSchema = new mongoose.Schema({
  owner: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  // Ambassador who listed the venue (if listed via Ambassador Program)
  ambassador: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    index: true
  },
  addedByAdmin: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    index: true
  },
  listingSource: {
    type: String,
    enum: ['owner', 'ambassador', 'admin', 'city_partner'],
    default: 'owner'
  },
  cityPartner: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'CityPartner',
    default: null,
    index: true
  },
  cityPartnerExecutive: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
    index: true
  },
  ambassadorListingApprovedAt: {
    type: Date
  },
  ambassadorProfitShareExpiresAt: {
    type: Date
  },
  ambassadorProgram: {
    type: String,
    enum: ['program_1', 'program_2', 'legacy'],
    default: 'program_1'
  },
  ambassadorReel: {
    url: { type: String, default: '' },
    publicId: { type: String, default: '' },
    status: {
      type: String,
      enum: ['none', 'pending', 'approved', 'rejected'],
      default: 'none'
    },
    rejectionReason: { type: String, default: '' },
    submittedAt: { type: Date },
    verifiedAt: { type: Date },
    verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
  },
  
  // SKU for URL-friendly unique identifier
  sku: {
    type: String,
    unique: true,
    sparse: true, // Allow null temporarily, will be set by pre-save hook
    index: true,
    immutable: true // Permanent SKU: once created, it cannot be modified to avoid broken SEO links
  },
  // Auto-generated human-readable Venue ID (e.g. RM-VEN-2026-0001)
  venueId: {
    type: String,
    unique: true,
    sparse: true,
    index: true,
    immutable: true
  },
  
  // STEP 1: Basic Information
  businessName: {
    type: String,
    required: true,
    trim: true
  },
  venueType: [{
    type: String,
    required: true,
    trim: true
    // No enum - accepts any venue type name from VenueType collection
  }],
  venueTypeIds: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'VenueType'
  }],
  foodType: {
    type: String,
    enum: ['Veg', 'Non Veg', 'Non-Veg', 'Both'],
    default: 'Veg',
    trim: true
  },
  description: {
    type: String,
    default: '',
    maxlength: 1000
  },
  capacity: {
    type: String,
    required: true,
    enum: [
      'Up to 10',
      '10-25',
      '25–50',
      '25-50',
      '50–100',
      '50-100',
      '100–150',
      '100-150',
      '150–200',
      '150-200',
      '200-300',
      '300-400',
      '400-500',
      '500-700',
      '700-1000',
      '1000-1500',
      '1500-2000',
      '2000+',
      '10-20',
      '20-30',
      '30-40',
      '40-50',
      '100-200',
      '500-600',
      '600-700',
      '700-800',
      '800-1000',
      'More than 2000'
    ]
  },
  areaSqft: {
    type: Number,
    required: true
  },
  startingPrice: {
    type: Number,
    default: 0,
    index: true
  },
  yearEstablished: {
    type: String,
    default: ''
  },
  floor: {
    type: String,
    default: 'Ground Floor'
  },
  seatingArrangements: [{
    type: String
  }],
  servicesAvailable: [{
    type: String
  }],
  rulesAndPolicies: {
    foodPolicy: { type: String, default: 'Both Allowed' },
    outsideVendors: { type: String, default: 'Allowed' },
    decoration: { type: String, default: 'Allowed' },
    musicNoise: { type: String, default: 'Restricted' },
    alcohol: { type: String, default: 'Not Allowed' },
    pets: { type: String, default: 'Not Allowed' }
  },
  cancellationPolicy: {
    policyType: { type: String, default: 'Flexible' },
    customNoticeDays: { type: Number, default: 7 },
    customRefundPercent: { type: Number, default: 50 },
    moreThanDays: { type: Number, default: 15 },
    moreThanDaysRefund: { type: Number, default: 100 },
    withinDays: { type: Number, default: 7 },
    withinDaysRefund: { type: Number, default: 50 },
    withinHours: { type: Number, default: 24 },
    withinHoursRefund: { type: Number, default: 20 },
    noShowRefund: { type: Number, default: 0 }
  },
  taxSettings: {
    taxType: { type: String, enum: ['GST Included', 'GST Extra', 'GST Not Applicable'], default: 'GST Included' },
    gstRate: { type: Number, default: 18 },
    gstin: { type: String, default: '' }
  },
  
  // STEP 2: Location
  location: {
    address: { type: String, required: true },
    landmark: { type: String, default: '' },
    state: { type: String, required: true },
    city: { type: String, required: true },
    village: { type: String }, // Optional field
    area: { type: String, default: '' },
    pincode: { type: String, default: '' },
    googleMapLink: { type: String, default: '' },
    geoLocation: {
      type: { type: String, enum: ['Point'] },
      coordinates: { type: [Number], default: undefined } // [lng, lat]
    },
    parkingDetails: {
      type: { type: String, enum: ['Free', 'Paid', 'Limited', 'None'], default: 'None' },
      carsCapacity: { type: Number, default: 0 },
      twoWheelerCapacity: { type: Number, default: 0 },
      carCharges: { type: Number, default: 0 },
      twoWheelerCharges: { type: Number, default: 0 },
      valetAvailable: { type: Boolean, default: false }
    },
    nearestBusAuto: String,
    nearestMetroTrain: String
  },
  
  // STEP 3: Amenities
  amenities: {
    basic: [{
      name: String,
      available: Boolean,
      type: { type: String, enum: ['Included', 'Paid'] },
      rate: Number,
      rateType: { type: String, enum: ['Fixed', 'Per Use', 'Per Unit', 'Per Hour', 'Per Person'], default: 'Fixed' },
      // Null/undefined means unlimited
      maxQuantity: { type: Number, min: 1, default: null }
    }],
    beverages: [{
      name: String,
      available: Boolean,
      ratePerUnit: Number,
      brand: String
    }],
    refreshmentFood: [{
      name: String,
      available: Boolean,
      ratePerPlate: Number,
      items: String
    }],
    lunchThalis: [{
      thaliType: {
        type: String
      },
      available: Boolean,
      categories: [{
        category: {
          type: String
        },
        ratePerPlate: { type: Number },
        numberOfItems: { type: Number },
        itemNames: { type: String }
      }]
    }],
    kitchenAccess: {
      available: Boolean,
      type: { type: String, enum: ['Included', 'Paid'] },
      charges: Number
    },
    diningArea: {
      available: Boolean,
      type: { type: String, enum: ['Included', 'Paid'] },
      charges: Number
    },
    additional: [{
      name: String,
      available: Boolean,
      type: { type: String, enum: ['Included', 'Paid'] },
      charges: Number
    }]
  },
  
  // STEP 4: Pricing & Availability
  pricing: {
    enabledOptions: {
      perHour: { type: Boolean, default: true },
      halfDay: { type: Boolean, default: false },
      fullDay: { type: Boolean, default: false }
    },
    perHour: {
      weekday: Number,
      weekend: Number
    },
    halfDay: {
      weekday: Number,
      weekend: Number
    },
    fullDay: {
      weekday: Number,
      weekend: Number
    },
    extraHourRate: {
      weekday: Number,
      weekend: Number
    },
    selectedPricingModels: [{ type: String }],
    onlyRent: {
      hourly: {
        rate: { type: Number, default: 0 },
        extraPerHour: { type: Number, default: 0 }
      },
      halfDay: {
        rate: { type: Number, default: 0 },
        extraPerHour: { type: Number, default: 0 }
      },
      fullDay: {
        rate: { type: Number, default: 0 },
        extraPerHour: { type: Number, default: 0 }
      }
    },
    rentWithAmenities: {
      hourly: {
        rate: { type: Number, default: 0 },
        extraPerHour: { type: Number, default: 0 }
      },
      halfDay: {
        rate: { type: Number, default: 0 },
        extraPerHour: { type: Number, default: 0 }
      },
      fullDay: {
        rate: { type: Number, default: 0 },
        extraPerHour: { type: Number, default: 0 }
      }
    },
    perPax: {
      withoutFood: {
        rate: { type: Number, default: 0 },
        minPax: { type: Number, default: 1 }
      },
      breakfastOnly: {
        rate: { type: Number, default: 0 },
        minPax: { type: Number, default: 1 }
      },
      breakfastLunch: {
        rate: { type: Number, default: 0 },
        minPax: { type: Number, default: 1 }
      },
      lunchOnly: {
        rate: { type: Number, default: 0 },
        minPax: { type: Number, default: 1 }
      },
      dinnerOnly: {
        rate: { type: Number, default: 0 },
        minPax: { type: Number, default: 1 }
      },
      allMeals: {
        rate: { type: Number, default: 0 },
        minPax: { type: Number, default: 1 }
      }
    },
    customPricing: {
      name: { type: String, default: '' },
      hourly: {
        rate: { type: Number, default: 0 },
        extraPerHour: { type: Number, default: 0 }
      },
      halfDay: {
        rate: { type: Number, default: 0 },
        extraPerHour: { type: Number, default: 0 }
      },
      fullDay: {
        rate: { type: Number, default: 0 },
        extraPerHour: { type: Number, default: 0 }
      },
      packages: [
        {
          name: { type: String, default: '' },
          description: { type: String, default: '' },
          capacity: { type: String, default: '' },
          photo: { type: String, default: '' },
          photos: [{ type: String }],
          hourlyRate: { type: Number, default: 0 },
          halfDayRate: { type: Number, default: 0 },
          fullDayRate: { type: Number, default: 0 }
        }
      ]
    }
  },
  
  // Custom Platform Fee (Optional - if not set, uses default from PlatformSettings)
  customPlatformFee: {
    enabled: {
      type: Boolean,
      default: false
    },
    feeType: {
      type: String,
      enum: ['fixed', 'percentage'],
      default: 'percentage'
    },
    feeValue: {
      type: Number,
      default: 5,
      min: 0
    },
    platformCGSTRate: {
      type: Number,
      default: 9,
      min: 0,
      max: 100
    },
    platformSGSTRate: {
      type: Number,
      default: 9,
      min: 0,
      max: 100
    }
  },
  
  // Custom GST Rate (Optional - if not set, uses default from PlatformSettings)
  customGST: {
    enabled: {
      type: Boolean,
      default: false
    },
    cgstRate: {
      type: Number,
      default: 9,
      min: 0,
      max: 100
    },
    sgstRate: {
      type: Number,
      default: 9,
      min: 0,
      max: 100
    },
    hsnCode: {
      type: String,
      default: ''
    },
    rate: {
      type: Number,
      default: 18,
      min: 0,
      max: 100
    }
  },
  
  availability: {
    openingTime: String,
    closingTime: String,
    // Dedicated online booking acceptance window
    onlineBookingSchedule: {
      enabled: { type: Boolean, default: false },
      openingTime: { type: String, default: '06:00' },
      closingTime: { type: String, default: '02:00' }
    },
    availableDays: [{
      type: String,
      enum: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
    }],
    advanceBookingRule: {
      type: String,
      default: '1 Day'
    },
    confirmationHours: {
      type: Number,
      default: 3,
      min: 0.5,
      max: 3
    }
  },
  
  // STEP 5: Photos
  images: [{
    url: String,
    category: {
      type: String,
      enum: [
        'Featured',
        'Exterior',
        'Interior',
        'Amenities',
        'Additional',
        'Front / Entrance',
        'Front/Entrance',
        'Main Hall / Space',
        'Main Hall',
        'Seating Area',
        'Parking',
        'Facilities',
        'Outdoor Area',
        'Other'
      ]
    },
    isFeatured: Boolean,
    uploadedAt: { type: Date, default: Date.now }
  }],
  
  // STEP 6: Owner & Authorized Documents
  ownerInfo: {
    fullName: String,
    email: String,
    mobile: String,
    alternatePhone: String,
    role: String,
    hasGST: {
      type: Boolean,
      default: false
    },
    gstNumber: String,
    gstCertificateUrl: String,
    gstCertificatePublicId: String,
    // Booking Authorised Person details
    authorisedPerson: {
      name: String,
      fullName: String,
      email: String,
      phone: String,
      mobile: String,
      alternatePhone: String,
      designation: String,
      role: String
    }
  },
  documents: {
    idProof: {
      type: { type: String, default: 'Both' },
      number: String,
      frontUrl: String,
      backUrl: String,
      aadhaarNumber: String,
      aadhaarFrontUrl: String,
      aadhaarBackUrl: String,
      aadhaarFrontPublicId: String,
      aadhaarBackPublicId: String,
      panNumber: String,
      panUrl: String,
      panPublicId: String,
      gstDocUrl: String,
      gstDocPublicId: String
    },
    selfieUrl: String,
    selfiePublicId: String,
    businessProof: {
      type: { type: String },
      documentUrl: String,
      publicId: String,
      otherSpecify: String
    },
    propertyProof: {
      type: { type: String },
      documentUrl: String,
      publicId: String,
      otherSpecify: String
    },
    applicableCertificates: {
      type: { type: String },
      documentUrl: String,
      publicId: String,
      otherSpecify: String
    },
    fireNOC: {
      url: String,
      publicId: String
    },
    fssai: {
      url: String,
      publicId: String
    },
    verified: {
      type: Boolean,
      default: false
    }
  },
  bankDetails: {
    accountHolderName: String,
    accountNumber: String, // Will be encrypted
    ifscCode: String,
    bankName: String,
    branchName: String,
    accountType: {
      type: String,
      enum: ['Savings', 'Current']
    },
    bankProofUrl: String,
    bankProofPublicId: String,
    razorpayAccountId: String,
    linkedAccountId: String,
    razorpayAccountStatus: String,
    razorpayAccountCreatedAt: Date,
    razorpayAccountSyncedAt: Date
  },
  
  // Social Media & Video Links (Tab 8)
  socialLinks: {
    instagram: { type: String, default: '' },
    facebook: { type: String, default: '' },
    youtube: [{ type: String }],
    website: { type: String, default: '' }
  },

  // Catering Facility (Tab 4)
  cateringFacility: {
    available: { type: Boolean, default: false },
    outsideCateringAllowed: { type: Boolean, default: false },
    beverages: [{
      name: String,
      available: Boolean,
      ratePerUnit: Number
    }],
    breakfast: [{
      name: String,
      available: Boolean,
      ratePerPlate: Number,
      items: String
    }],
    lunchDinner: [{
      name: String,
      available: Boolean,
      foodType: { type: String, enum: ['Veg', 'Non-Veg', 'Both'] },
      ratePerPlate: Number,
      items: String
    }]
  },

  // Additional Facilities (Tab 5)
  additionalFacilities: [{
    name: String,
    available: Boolean,
    type: { type: String, enum: ['Included', 'Paid'], default: 'Included' },
    charges: { type: Number, default: 0 },
    description: String
  }],
  
  // STEP 7 / Tab 10: Terms & Conditions
  termsAccepted: {
    type: Boolean,
    required: true
  },
  termsAcceptedDate: {
    type: Date,
    default: Date.now
  },
  
  // Status & Verification
  status: {
    type: String,
    enum: ['pending', 'provisional', 'approved', 'rejected', 'suspended', 'resubmitted'],
    default: 'pending'
  },
  isVerified: {
    type: Boolean,
    default: false
  },
  profileCompletion: {
    type: Number,
    default: 45
  },
  onboardingPhase: {
    type: Number,
    default: 1
  },
  isProvisional: {
    type: Boolean,
    default: false
  },
  rejectionReason: String,
  suspensionReason: String,
  statusReason: String,
  resubmittedAt: Date,
  rejectionHistory: [{
    reason:      { type: String },
    rejectedAt:  { type: Date, default: Date.now },
    rejectedBy:  { type: require('mongoose').Schema.Types.ObjectId, ref: 'User' }
  }],
  verificationTimeline: {
    applicationReview: Date,
    documentVerification: Date,
    siteVisit: Date,
    listingActivation: Date
  },

  // Audit Status History
  statusHistory: [{
    action: { type: String },
    status: { type: String },
    isActive: { type: Boolean },
    isBookingStopped: { type: Boolean },
    reason: { type: String },
    changedBy: {
      userId: { type: require('mongoose').Schema.Types.ObjectId, ref: 'User' },
      name: { type: String },
      email: { type: String },
      role: { type: String }
    },
    ipAddress: { type: String },
    timestamp: { type: Date, default: Date.now }
  }],

  // Stop Booking / Allow Booking toggle (Admin control)
  // Default: isBookingStopped: false (booking is allowed by default)
  isBookingStopped: {
    type: Boolean,
    default: false
  },
  stopBookingReason: {
    type: String,
    default: ''
  },
  stoppedBookingAt: {
    type: Date
  },

  // Ambassador remark / action note for Admin review
  ambassadorRemark: {
    type: String,
    trim: true,
    default: ''
  },
  ambassadorRemarkUpdatedAt: {
    type: Date,
    default: null
  },

  // Owner-controlled active/inactive toggle
  isActive: {
    type: Boolean,
    default: true
  },

  // Manually blocked dates (owner blocks specific dates)
  blockedDates: [{
    date: { type: Date, required: true },
    reason: { type: String, default: 'Blocked by owner' }
  }],

  // Temporary pre-payment checkout slot locks (auto-cleaned on expiry / booking completion)
  activeHolds: [{
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    dateKey: { type: String, required: true },
    bookingType: { type: String, enum: ['hourly', 'halfday', 'fullday', 'perpax', 'custom'], default: 'fullday' },
    startTime: { type: String, default: '' },
    endTime: { type: String, default: '' },
    spaceId: { type: String, default: '' },
    spaceName: { type: String, default: '' },
    razorpayOrderId: { type: String, default: '' },
    expiresAt: { type: Date, required: true }
  }],
  
  // Stats
  totalBookings: {
    type: Number,
    default: 0
  },
  totalEarnings: {
    type: Number,
    default: 0
  },
  rating: {
    type: Number,
    default: 0
  },
  reviewCount: {
    type: Number,
    default: 0
  }
  
}, {
  timestamps: true
});

// Helper to calculate profile completion score (0-100%) and verification status
const calculateVenueProfileCompletion = (venue = {}) => {
  let score = 0;
  if (venue.businessName) score += 5;
  if (venue.venueType && (Array.isArray(venue.venueType) ? venue.venueType.length > 0 : Boolean(venue.venueType))) score += 5;
  if (venue.capacity) score += 5;
  if (venue.foodType) score += 5;

  if (venue.location?.address) score += 5;
  if (venue.location?.city) score += 5;
  if (venue.location?.pincode && venue.location.pincode !== '000000') score += 5;

  const p = venue.pricing || {};
  const hasPricing = Boolean(
    (p.perHour && (Number(p.perHour.weekday) > 0 || Number(p.perHour.weekend) > 0)) ||
    (p.halfDay && (Number(p.halfDay.weekday) > 0 || Number(p.halfDay.weekend) > 0)) ||
    (p.fullDay && (Number(p.fullDay.weekday) > 0 || Number(p.fullDay.weekend) > 0)) ||
    (p.onlyRent?.hourly?.rate > 0 || p.onlyRent?.halfDay?.rate > 0 || p.onlyRent?.fullDay?.rate > 0) ||
    (p.rentWithAmenities?.hourly?.rate > 0 || p.rentWithAmenities?.halfDay?.rate > 0 || p.rentWithAmenities?.fullDay?.rate > 0) ||
    (p.customPricing?.hourly?.rate > 0 || p.customPricing?.halfDay?.rate > 0 || p.customPricing?.fullDay?.rate > 0) ||
    (Array.isArray(p.customPricing?.packages) && p.customPricing.packages.some(sp => Number(sp?.hourlyRate) > 0 || Number(sp?.halfDayRate) > 0 || Number(sp?.fullDayRate) > 0)) ||
    (p.perPax && Object.values(p.perPax).some(pkg => Number(pkg?.rate) > 0)) ||
    (Number(venue.startingPrice) > 0)
  );
  if (hasPricing) score += 25;

  const validImages = Array.isArray(venue.images)
    ? venue.images.filter((img) => {
        const u = typeof img === 'string' ? img.trim() : String(img?.url || '').trim();
        return Boolean(u && u !== '/her-img2.jpg' && u !== '/hero-img.jpg');
      })
    : [];
  const imgCount = validImages.length;
  const hasPhotos = imgCount >= 1;
  if (imgCount >= 1) score += 5;
  if (imgCount >= 3) score += 5;
  if (imgCount >= 5) score += 5;

  if (venue.documents?.verified) {
    score += 15;
    if (venue.bankDetails?.accountNumber || venue.bankDetails?.ifscCode) score += 5;
    if (venue.documents?.idProof?.number || venue.documents?.idProof?.frontUrl || venue.documents?.businessProof?.documentUrl) score += 5;
  } else {
    if (venue.bankDetails?.accountNumber || venue.bankDetails?.ifscCode) score += 5;
    if (venue.documents?.idProof?.number || venue.documents?.idProof?.frontUrl || venue.documents?.businessProof?.documentUrl) score += 10;
    if (venue.description && venue.description.length > 40) score += 5;
    if (venue.amenities?.basic?.some(a => a.available) || venue.additionalFacilities?.length > 0) score += 5;
  }

  let profileCompletion = Math.min(100, Math.max(0, score));

  // Strict Rule: Pricing AND at least 1 photo are mandatory; without them completion is capped at 65% and cannot be Verified
  if (!hasPricing || !hasPhotos) {
    profileCompletion = Math.min(65, profileCompletion);
  }

  // Strict Rule: Verified requires pricing configured + at least 1 photo + profileCompletion >= 70
  const isVerified = Boolean(hasPricing && hasPhotos && profileCompletion >= 70);

  return { profileCompletion, isVerified };
};

venueSchema.statics.calculateProfileCompletion = calculateVenueProfileCompletion;

venueSchema.pre('save', async function (next) {
  // Generate SKU ONLY if new or SKU does not exist (SKU is permanently fixed to protect SEO and URL indexing)
  if (!this.sku) {
    const baseSKU = generateSKU(this.businessName, this.location?.city || '');
    this.sku = await ensureUniqueSKU(baseSKU);
  }

  // Generate permanent sequential Venue ID (RM-VEN-YEAR-XXXX) if missing
  if (!this.venueId) {
    try {
      const Counter = require('./Counter');
      const year = new Date().getFullYear();
      const seq = await Counter.getNextSequence(`venue_${year}`);
      this.venueId = `RM-VEN-${year}-${String(seq).padStart(4, '0')}`;
    } catch (idErr) {
      this.venueId = `RM-VEN-${Date.now().toString().slice(-6)}`;
    }
  }

  const {
    normalizeCapacityValue,
    computeVenueStartingPrice,
    getFallbackCoordsForCity,
  } = require('../utils/venueSyncHelper');

  // Normalize capacity en-dash to hyphen so filter enums always match
  if (this.capacity) {
    this.capacity = normalizeCapacityValue(this.capacity);
  }

  // Ensure venueType names & venueTypeIds are always cleanly synced (no raw ObjectId strings)
  try {
    const { resolveVenueTypes } = require('../utils/venueTypeHelper');
    const resolved = await resolveVenueTypes({ venueType: this.venueType, venueTypeIds: this.venueTypeIds });
    if (resolved) {
      if (resolved.venueType.length > 0) this.venueType = resolved.venueType;
      if (resolved.venueTypeIds.length > 0) this.venueTypeIds = resolved.venueTypeIds;
    }
  } catch (vtErr) {}

  // Sync startingPrice across all pricing models for accurate sort/filter
  try {
    const sp = computeVenueStartingPrice(this);
    if (sp > 0) this.startingPrice = sp;
  } catch (priceErr) {}

  // Sync 2dsphere geoLocation (exact map link first -> keep existing pin -> city fallback so every venue stays pinned)
  try {
    const { extractGeoPointFromMapLink } = require('../utils/bookingAvailabilityHelper');
    const pt = extractGeoPointFromMapLink(this.location?.googleMapLink);
    if (pt) {
      this.location = this.location || {};
      this.location.geoLocation = pt;
    } else if (!this.location?.geoLocation?.coordinates?.length && this.location?.city) {
      const fbPt = getFallbackCoordsForCity(this.location.city, this._id);
      if (fbPt) {
        this.location = this.location || {};
        this.location.geoLocation = fbPt;
      } else {
        this.location.geoLocation = undefined;
      }
    }
  } catch (geoErr) {}

  // Calculate profile completion score (0-100%) and verified flag automatically
  try {
    const { profileCompletion, isVerified } = calculateVenueProfileCompletion(this);
    this.profileCompletion = profileCompletion;
    this.isVerified = isVerified;
  } catch (compErr) {
    // Non-blocking
  }

  next();
});

// Automatic calculation & data sync on findOneAndUpdate / findByIdAndUpdate
venueSchema.pre('findOneAndUpdate', async function (next) {
  try {
    const update = this.getUpdate();
    if (!update) return next();

    const {
      normalizeCapacityValue,
      computeVenueStartingPrice,
      getFallbackCoordsForCity,
    } = require('../utils/venueSyncHelper');

    const target = update.$set || update;

    if (target.capacity) {
      target.capacity = normalizeCapacityValue(target.capacity);
    }

    const docToUpdate = update.$set ? { ...update.$set } : { ...update };
    const existing = await this.model.findOne(this.getQuery()).lean();
    if (existing) {
      const merged = { ...existing, ...docToUpdate };
      if (docToUpdate.location) merged.location = { ...existing.location, ...docToUpdate.location };
      if (docToUpdate.pricing) merged.pricing = { ...existing.pricing, ...docToUpdate.pricing };
      if (docToUpdate.documents) merged.documents = { ...existing.documents, ...docToUpdate.documents };
      if (docToUpdate.bankDetails) merged.bankDetails = { ...existing.bankDetails, ...docToUpdate.bankDetails };

      if (docToUpdate.venueType || docToUpdate.venueTypeIds) {
        try {
          const { resolveVenueTypes } = require('../utils/venueTypeHelper');
          const resolved = await resolveVenueTypes({
            venueType: merged.venueType,
            venueTypeIds: merged.venueTypeIds,
          });
          if (resolved) {
            if (resolved.venueType.length > 0) {
              target.venueType = resolved.venueType;
              merged.venueType = resolved.venueType;
            }
            if (resolved.venueTypeIds.length > 0) {
              target.venueTypeIds = resolved.venueTypeIds;
              merged.venueTypeIds = resolved.venueTypeIds;
            }
          }
        } catch {}
      }

      const sp = computeVenueStartingPrice(merged);
      if (sp > 0) {
        target.startingPrice = sp;
        merged.startingPrice = sp;
      }

      // Sync geoLocation if link/city updated or missing
      try {
        const { extractGeoPointFromMapLink } = require('../utils/bookingAvailabilityHelper');
        const mapLink = docToUpdate['location.googleMapLink'] || merged.location?.googleMapLink;
        const pt = extractGeoPointFromMapLink(mapLink);
        const cityVal = docToUpdate['location.city'] || merged.location?.city;
        if (pt) {
          if (update.$set && docToUpdate.location) {
            update.$set.location = { ...docToUpdate.location, geoLocation: pt };
          } else {
            target['location.geoLocation'] = pt;
          }
        } else if (!merged.location?.geoLocation?.coordinates?.length && cityVal) {
          const fbPt = getFallbackCoordsForCity(cityVal, existing._id);
          if (fbPt) {
            if (update.$set && docToUpdate.location) {
              update.$set.location = { ...docToUpdate.location, geoLocation: fbPt };
            } else {
              target['location.geoLocation'] = fbPt;
            }
          }
        }
      } catch {}

      const { profileCompletion, isVerified } = calculateVenueProfileCompletion(merged);
      target.profileCompletion = profileCompletion;
      target.isVerified = isVerified;
    }
  } catch (err) {
    // Non-blocking
  }
  next();
});

// High-Performance Indexes for 20k - 50k Venues Scalability
venueSchema.index({ owner: 1 });
venueSchema.index({ status: 1 });
venueSchema.index({ 'location.city': 1 });
venueSchema.index({ venueType: 1 });
venueSchema.index({ venueTypeIds: 1 });
venueSchema.index({ foodType: 1 });

// 1. Primary Public Browse Index (Verified First -> Profile Score -> Newest)
venueSchema.index(
  { status: 1, isActive: 1, isVerified: -1, profileCompletion: -1, createdAt: -1 },
  { name: 'idx_venues_browse_verified_first' }
);

// 2. City Filter Browse Index
venueSchema.index(
  { 'location.city': 1, status: 1, isActive: 1, isVerified: -1, profileCompletion: -1 },
  { name: 'idx_venues_city_browse' }
);

// 3. Category / VenueType Browse Index
venueSchema.index(
  { venueType: 1, status: 1, isActive: 1, isVerified: -1, profileCompletion: -1 },
  { name: 'idx_venues_type_browse' }
);

// 4. City + Category Combined Index
venueSchema.index(
  { 'location.city': 1, venueType: 1, status: 1, isActive: 1, isVerified: -1 },
  { name: 'idx_venues_city_type_browse' }
);

// 5. Owner Venues Dashboard Index
venueSchema.index(
  { owner: 1, status: 1, createdAt: -1 },
  { name: 'idx_venues_owner_status_created' }
);

// 6. Food Type Filter Index
venueSchema.index(
  { foodType: 1, status: 1, isActive: 1, isVerified: -1 },
  { name: 'idx_venues_food_browse' }
);

// 7. Text Search Index for Fast Multi-term Keyword Search
venueSchema.index(
  { businessName: 'text', 'location.city': 'text', 'location.area': 'text' },
  { weights: { businessName: 10, 'location.city': 5, 'location.area': 3 }, name: 'idx_venues_text_search' }
);

// 8. Rating & Newest Sort Indexes (avoids blocking in-memory SORT)
venueSchema.index(
  { status: 1, isActive: 1, isVerified: -1, rating: -1, reviewCount: -1, createdAt: -1 },
  { name: 'idx_venues_browse_rating' }
);
venueSchema.index(
  { status: 1, isActive: 1, isVerified: -1, createdAt: -1 },
  { name: 'idx_venues_browse_newest' }
);
venueSchema.index(
  { 'location.geoLocation': '2dsphere' },
  { sparse: true, name: 'idx_venues_geo_2dsphere' }
);

// Auto-invalidate venue discovery cache on any write mutation
const invalidateVenueCache = () => {
  try {
    require('../utils/cache').delByPrefix('venues:');
  } catch {}
};
['save', 'findOneAndUpdate', 'updateOne', 'updateMany', 'deleteOne', 'findOneAndDelete'].forEach((hook) => {
  venueSchema.post(hook, invalidateVenueCache);
});

module.exports = mongoose.model('Venue', venueSchema);
