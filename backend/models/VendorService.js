const mongoose = require('mongoose');

// ── Slug helper ───────────────────────────────────────────────────────────────
function buildSlug(title, city) {
  const base = [title, city]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')   // strip special chars
    .trim()
    .replace(/\s+/g, '-')           // spaces → hyphens
    .replace(/-+/g, '-');           // collapse multiple hyphens
  return base;
}

async function generateUniqueSlug(title, city, existingId = null) {
  const base = buildSlug(title, city);
  let slug = base;
  let i = 1;
  while (true) {
    const query = { slug };
    if (existingId) query._id = { $ne: existingId };
    const exists = await mongoose.model('VendorService').findOne(query).select('_id');
    if (!exists) return slug;
    slug = `${base}-${i++}`;
  }
}

const vendorServiceSchema = new mongoose.Schema({
  vendor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  listingSource: {
    type: String,
    enum: ['vendor', 'admin', 'ambassador', 'city_partner'],
    default: 'vendor'
  },
  addedByAdmin: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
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
  listedBy: {
    name:   String,
    role:   String,
    email:  String,
    phone:  String,
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
  },

  // Step 1 — Contact Info
  contactInfo: {
    fullName:        String,
    primaryMobile:   String,
    secondaryMobile: String,
    role:            { type: String, enum: ['owner', 'manager', 'representative'], default: 'owner' }
  },

  // Step 2 — Business Info
  title:           { type: String, required: true, trim: true },
  slug:            { type: String, unique: true, sparse: true, trim: true, lowercase: true },
  category:        { type: String, required: true },
  companyName:     String,
  brandName:       String,
  experienceYears: Number,
  description:     String,
  specialization:  [String],
  tags:            [String],

  // Step 3 — Address
  officeAddress:    String,
  state:            String,
  city:             String,
  area:             String,
  village:          String,
  pincode:          String,
  serviceableAreas: [String],
  website:          String,
  instagram:        String,
  facebook:         String,

  // Step 4 — Pricing
  startingPrice:     Number,
  minimumOrderPrice: Number,
  packages: [{
    sno:      Number,
    name:     String,
    price:    Number,
    unit:     String,
    minQty:   { type: Number, default: 1 },
    maxQty:   { type: Number, default: null }
  }],

  // Step 5 — Portfolio
  featuredImage:     String,
  images:            [String],
  videoLinks:        [String],
  previousWorkLinks: [String],

  // Step 6 — Documents
  businessDocs: {
    registrationCertificate: String,
    msme:         String,
    gst:          String,
    pan:          String,
    tradeLicense: String,
    fssai:        String
  },
  ownerDocs: {
    aadhaarFront: String,
    aadhaarBack:  String,
    pan:          String,
    selfie:       String
  },

  // Step 7 — Bank
  bankDetails: {
    accountHolderName: String,
    accountNumber:     String,
    ifsc:              String,
    bankName:          String,
    branchName:        String,
    accountType:       { type: String, enum: ['savings', 'current'], default: 'savings' },
    upiId:             String,
    proof:             String
  },

  // Step 8 — Availability
  availability: [{
    day:         String,
    isAvailable: { type: Boolean, default: true },
    startTime:   String,
    endTime:     String
  }],
  publicHoliday: {
    isAvailable: { type: Boolean, default: false },
    startTime:   String,
    endTime:     String
  },
  advanceBooking: {
    type: String,
    enum: ['same-day', '24h', '48h', '1week', 'custom'],
    default: '24h'
  },
  customAdvanceDays: Number,

  // Confirmation deadline hours
  confirmationHours: {
    type: Number,
    default: 3,
    min: 1,
    max: 3
  },

  // Terms
  termsAccepted: { type: Boolean, default: false },

  // Status
  status: {
    type: String,
    enum: ['draft', 'pending', 'approved', 'rejected', 'suspended', 'resubmitted'],
    default: 'draft'
  },
  rejectionReason: String,
  rejectionHistory: [{
    reason:     String,
    rejectedAt: { type: Date, default: Date.now },
    rejectedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
  }],
  resubmittedAt: Date,
  currentStep:     { type: Number, default: 1 },

  // Stats
  totalEnquiries: { type: Number, default: 0 },
  totalBookings:  { type: Number, default: 0 },
  isActive:       { type: Boolean, default: true },
  profileCompletion: { type: Number, default: 0 },
  isVerified:     { type: Boolean, default: false },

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

  // Owner-blocked dates
  blockedDates: [{
    date:   { type: Date, required: true },
    reason: { type: String, default: 'Blocked by vendor' }
  }],

  // Audit Status History
  statusHistory: [{
    action: { type: String },
    status: { type: String },
    isActive: { type: Boolean },
    isBookingStopped: { type: Boolean },
    reason: { type: String },
    changedBy: {
      userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      name: { type: String },
      email: { type: String },
      role: { type: String }
    },
    ipAddress: { type: String },
    timestamp: { type: Date, default: Date.now }
  }]
}, { timestamps: true });

const calculateVendorServiceCompletion = (svc = {}) => {
  let score = 0;
  if (svc.title && svc.category && (svc.city || svc.officeAddress)) score += 15;
  if (svc.contactInfo?.primaryMobile || svc.description) score += 10;
  if (Number(svc.experienceYears) > 0 || (Array.isArray(svc.specialization) && svc.specialization.length > 0)) score += 10;
  const hasPricing = Number(svc.startingPrice) > 0 || (Array.isArray(svc.packages) && svc.packages.length > 0);
  if (hasPricing) score += 20;
  const hasPhotos = Boolean(svc.featuredImage) || (Array.isArray(svc.images) && svc.images.length > 0);
  if (hasPhotos) score += 15;
  const hasDocs = Boolean(
    svc.ownerDocs?.aadhaarFront || svc.ownerDocs?.pan || svc.ownerDocs?.selfie ||
    svc.businessDocs?.gst || svc.businessDocs?.pan || svc.businessDocs?.msme || svc.businessDocs?.registrationCertificate
  );
  if (hasDocs) score += 15;
  const hasBank = Boolean(svc.bankDetails?.accountNumber || svc.bankDetails?.upiId);
  if (hasBank) score += 15;

  let profileCompletion = Math.min(100, score);
  // Strict Rule: Pricing AND at least 1 photo are mandatory for Verified status
  if (!hasPricing || !hasPhotos) {
    profileCompletion = Math.min(65, profileCompletion);
  }
  const isVerified = Boolean(hasPricing && hasPhotos && profileCompletion >= 70);
  return { profileCompletion, isVerified };
};

vendorServiceSchema.statics.calculateProfileCompletion = calculateVendorServiceCompletion;

// ── Auto-generate slug on create / title/city change (via .save()) ──────────
vendorServiceSchema.pre('save', async function (next) {
  try {
    const { normalizeServiceCategory } = require('../utils/venueSyncHelper');
    if (this.category) this.category = normalizeServiceCategory(this.category);
  } catch {}
  if (this.isNew || this.isModified('title') || this.isModified('city') || !this.slug) {
    this.slug = await generateUniqueSlug(this.title, this.city, this._id);
  }
  const { profileCompletion, isVerified } = calculateVendorServiceCompletion(this);
  this.profileCompletion = profileCompletion;
  this.isVerified = isVerified;
  next();
});

// ── Also handle findOneAndUpdate / findByIdAndUpdate ─────────────────────────
// Recalculates slug, profileCompletion, and isVerified on every update.
vendorServiceSchema.pre('findOneAndUpdate', async function (next) {
  try {
    const update = this.getUpdate();
    if (!update) return next();

    const target = update.$set || update;
    if (target.category) {
      try {
        const { normalizeServiceCategory } = require('../utils/venueSyncHelper');
        target.category = normalizeServiceCategory(target.category);
      } catch {}
    }

    const docToUpdate = update.$set ? { ...update.$set } : { ...update };
    const doc = await this.model.findOne(this.getQuery()).lean();
    if (doc) {
      const title = docToUpdate.title || doc.title;
      const city = docToUpdate.city || doc.city;
      if (docToUpdate.title || docToUpdate.city || !doc.slug) {
        const newSlug = await generateUniqueSlug(title, city, doc._id);
        if (update.$set) update.$set.slug = newSlug;
        else update.slug = newSlug;
      }

      const merged = { ...doc, ...docToUpdate };
      const { profileCompletion, isVerified } = calculateVendorServiceCompletion(merged);
      if (update.$set) {
        update.$set.profileCompletion = profileCompletion;
        update.$set.isVerified = isVerified;
      } else {
        update.profileCompletion = profileCompletion;
        update.isVerified = isVerified;
      }
    }
  } catch {
    // Non-blocking
  }
  next();
});

// Performance Indexes
vendorServiceSchema.index({ status: 1, isActive: 1, createdAt: -1 }, { name: 'idx_services_public_browse' });
vendorServiceSchema.index({ category: 1, status: 1, isActive: 1, createdAt: -1 }, { name: 'idx_services_category_browse' });
vendorServiceSchema.index({ city: 1, status: 1, isActive: 1 }, { name: 'idx_services_city_browse' });
vendorServiceSchema.index({ vendor: 1, status: 1, createdAt: -1 }, { name: 'idx_services_vendor_status' });

// Auto-invalidate service discovery cache on any write mutation
const invalidateServiceCache = () => {
  try {
    require('../utils/cache').delByPrefix('services:');
  } catch {}
};
['save', 'findOneAndUpdate', 'updateOne', 'updateMany', 'deleteOne', 'findOneAndDelete'].forEach((hook) => {
  vendorServiceSchema.post(hook, invalidateServiceCache);
});

module.exports = mongoose.model('VendorService', vendorServiceSchema);
