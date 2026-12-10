const mongoose = require('mongoose');

const pushNotificationLogSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true
    },
    body: {
      type: String,
      required: true,
      trim: true
    },
    imageUrl: {
      type: String,
      default: ''
    },
    link: {
      type: String,
      default: ''
    },
    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true
    },
    senderName: {
      type: String,
      default: 'System'
    },
    senderEmail: {
      type: String,
      default: ''
    },
    senderRole: {
      type: String,
      default: 'system',
      index: true
    },
    source: {
      type: String,
      default: 'system',
      index: true
    },
    targetType: {
      type: String,
      default: 'user',
      index: true
    },
    targetValue: {
      type: String,
      default: ''
    },
    targetRole: {
      type: String,
      default: ''
    },
    venue: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Venue',
      default: null
    },
    venueName: {
      type: String,
      default: ''
    },
    bookingNumber: {
      type: String,
      default: ''
    },
    recipientCount: {
      type: Number,
      default: 1
    },
    successCount: {
      type: Number,
      default: 0
    },
    failureCount: {
      type: Number,
      default: 0
    },
    status: {
      type: String,
      enum: ['sent', 'partial', 'in_app_only', 'failed'],
      default: 'in_app_only',
      index: true
    },
    legacyNotificationId: {
      type: mongoose.Schema.Types.ObjectId
    },
    data: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    }
  },
  { timestamps: true }
);

pushNotificationLogSchema.index({ createdAt: -1 }, { name: 'idx_push_log_created' });
pushNotificationLogSchema.index({ senderRole: 1, createdAt: -1 }, { name: 'idx_push_log_sender_role' });
pushNotificationLogSchema.index({ source: 1, createdAt: -1 }, { name: 'idx_push_log_source' });
pushNotificationLogSchema.index({ targetType: 1, createdAt: -1 }, { name: 'idx_push_log_target_type' });
pushNotificationLogSchema.index(
  { legacyNotificationId: 1 },
  {
    unique: true,
    partialFilterExpression: { legacyNotificationId: { $type: 'objectId' } },
    name: 'uniq_push_log_legacy_id'
  }
);

module.exports = mongoose.model('PushNotificationLog', pushNotificationLogSchema);
