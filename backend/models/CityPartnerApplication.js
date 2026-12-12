const mongoose = require('mongoose');

const docSchema = new mongoose.Schema({
  url: { type: String, default: '' },
  publicId: { type: String, default: '' },
  fileName: { type: String, default: '' }
}, { _id: false });

const cityPartnerApplicationSchema = new mongoose.Schema({
  applicationId: {
    type: String,
    required: true,
    unique: true,
    index: true // e.g. RM-CVP-2026-0001
  },
  // Section 1: Partnership Selection
  tier: {
    type: String,
    enum: ['tier_1', 'tier_2', 'tier_3'],
    required: true,
    default: 'tier_2'
  },

  // Section 2: Applicant Details
  applicantType: {
    type: String,
    enum: [
      'Company / Firm / Organization',
      'Individual',
      'Proprietorship',
      'Partnership Firm',
      'Private Limited Company',
      'LLP',
      'Society / NGO / Trust'
    ],
    required: true
  },
  fullName: { type: String, required: true, trim: true },
  organizationName: { type: String, trim: true, default: '' },
  mobile: { type: String, required: true, trim: true },
  whatsapp: { type: String, trim: true, default: '' },
  email: { type: String, required: true, lowercase: true, trim: true, index: true },
  address: { type: String, required: true, trim: true },
  state: { type: String, required: true, trim: true },
  city: { type: String, required: true, trim: true },
  pincode: { type: String, required: true, trim: true },

  // Section 3: Business & Professional Background
  currentOccupation: { type: String, required: true, trim: true },
  experienceYears: {
    type: String,
    enum: ['No experience', '1-2 years', '3-5 years', '5-10 years', 'More than 10 years'],
    required: true
  },
  sectors: [{ type: String }],
  motivation: { type: String, required: true, trim: true },

  // Section 4: Proposed Territory
  preferredState: { type: String, required: true, trim: true },
  preferredCity: { type: String, required: true, trim: true },
  normalizedPreferredState: { type: String, index: true },
  normalizedPreferredCity: { type: String, index: true },
  operatingAreas: { type: String, trim: true, default: '' },
  estimatedVenues: {
    type: String,
    enum: ['Below 500', '500-1,000', '1,000-2,500', '2,500-5,000', 'More than 5,000'],
    default: '500-1,000'
  },
  hasLocalContacts: { type: Boolean, default: true },

  // Section 5: Financial & Investment Capacity
  investmentTimeline: {
    type: String,
    enum: ['Yes, immediately', 'Yes, within 15 days', 'Yes, within 30 days', 'Need discussion'],
    required: true
  },
  investmentSource: {
    type: String,
    enum: ['Self-funded', 'Business funds', 'Partner / Investor', 'Bank finance'],
    required: true
  },
  officeSpace: {
    type: String,
    enum: ['Owned', 'Rented', 'No'],
    default: 'Owned'
  },

  // Section 6: Team & Operational Capacity
  proposedTeamSize: {
    type: String,
    enum: ['1-2 members', '3-5 members', '6-10 members', '11-15 members', 'Will recruit after approval'],
    required: true
  },
  startTimeline: {
    type: String,
    enum: ['Immediately', 'Within 15 days', 'Within 30 days', 'Within 45 days'],
    default: 'Within 15 days'
  },

  // Section 7: KYC & Business Documents
  documents: {
    applicantPhoto: docSchema,
    panCard: docSchema,
    identityProof: docSchema,
    businessRegistration: docSchema,
    gstCertificate: docSchema,
    addressProof: docSchema,
    companyProfile: docSchema,
    officePhoto: docSchema
  },

  // Section 8: Declaration
  declarationAccepted: { type: Boolean, required: true, default: true },

  // Admin Review Workflow
  status: {
    type: String,
    enum: [
      'submitted',
      'under_review',
      'docs_verified',
      'interview_scheduled',
      'loi_sent',
      'payment_pending',
      'approved',
      'rejected'
    ],
    default: 'submitted',
    index: true
  },
  adminNotes: { type: String, default: '' },
  rejectionReason: { type: String, default: '' },
  loiSentAt: { type: Date, default: null },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  reviewedAt: { type: Date, default: null },
  activatedPartner: { type: mongoose.Schema.Types.ObjectId, ref: 'CityPartner', default: null }
}, {
  timestamps: true
});

module.exports = mongoose.model('CityPartnerApplication', cityPartnerApplicationSchema);
