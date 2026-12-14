const mongoose = require('mongoose');

const cityPartnerEnquirySchema = new mongoose.Schema({
  enquiryId: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    index: true
  },
  fullName: {
    type: String,
    required: true,
    trim: true
  },
  mobile: {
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
  state: {
    type: String,
    required: true,
    trim: true
  },
  city: {
    type: String,
    required: true,
    trim: true
  },
  sourceAction: {
    type: String,
    enum: ['apply_now', 'get_details'],
    default: 'apply_now'
  },
  status: {
    type: String,
    enum: ['new', 'contacted', 'applied', 'converted', 'closed'],
    default: 'new'
  },
  linkedApplication: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'CityPartnerApplication',
    default: null
  },
  adminNotes: {
    type: String,
    default: ''
  },
  reviewedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  reviewedAt: {
    type: Date,
    default: null
  }
}, {
  timestamps: true
});

cityPartnerEnquirySchema.index({ createdAt: -1 });
cityPartnerEnquirySchema.index({ email: 1 });
cityPartnerEnquirySchema.index({ mobile: 1 });

module.exports = mongoose.model('CityPartnerEnquiry', cityPartnerEnquirySchema);
