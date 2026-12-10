const mongoose = require('mongoose');

const emailMarketingContactSchema = new mongoose.Schema({
  name: {
    type: String,
    trim: true,
    default: ''
  },
  email: {
    type: String,
    required: true,
    lowercase: true,
    trim: true,
    unique: true
  },
  phone: {
    type: String,
    trim: true,
    default: ''
  },
  roleLabel: {
    type: String,
    trim: true,
    default: 'external'
  },
  city: {
    type: String,
    trim: true,
    default: ''
  },
  tag: {
    type: String,
    trim: true,
    default: 'general'
  },
  source: {
    type: String,
    enum: ['manual', 'csv'],
    default: 'manual'
  },
  isSubscribed: {
    type: Boolean,
    default: true
  },
  addedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  }
}, { timestamps: true });

const emailCampaignLogSchema = new mongoose.Schema({
  subject: {
    type: String,
    required: true,
    trim: true
  },
  htmlBody: {
    type: String,
    required: true
  },
  targetType: {
    type: String,
    default: 'mixed'
  },
  targetRoles: [String],
  includedExternal: {
    type: Boolean,
    default: false
  },
  totalRecipients: {
    type: Number,
    default: 0
  },
  sentCount: {
    type: Number,
    default: 0
  },
  failedCount: {
    type: Number,
    default: 0
  },
  sampleRecipients: [String],
  attachmentNames: [String],
  sentBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  }
}, { timestamps: true });

module.exports = {
  EmailMarketingContact: mongoose.models.EmailMarketingContact || mongoose.model('EmailMarketingContact', emailMarketingContactSchema),
  EmailCampaignLog: mongoose.models.EmailCampaignLog || mongoose.model('EmailCampaignLog', emailCampaignLogSchema)
};
