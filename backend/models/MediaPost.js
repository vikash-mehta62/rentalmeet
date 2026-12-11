const mongoose = require('mongoose');

const commentReplySchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  name: {
    type: String,
    required: true,
    trim: true
  },
  avatar: {
    type: String
  },
  isOwnerReply: {
    type: Boolean,
    default: false
  },
  comment: {
    type: String,
    required: true,
    trim: true,
    maxlength: 500
  },
  likes: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  }],
  createdAt: {
    type: Date,
    default: Date.now
  }
});

const commentSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  name: {
    type: String,
    required: true,
    trim: true
  },
  avatar: {
    type: String
  },
  isOwnerComment: {
    type: Boolean,
    default: false
  },
  comment: {
    type: String,
    required: true,
    trim: true,
    maxlength: 500
  },
  likes: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  }],
  replies: [commentReplySchema],
  createdAt: {
    type: Date,
    default: Date.now
  }
});

const mediaPostSchema = new mongoose.Schema({
  targetType: {
    type: String,
    enum: ['venue', 'service'],
    default: 'venue',
    index: true
  },
  venue: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Venue',
    required: false,
    default: null,
    index: true
  },
  service: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'VendorService',
    required: false,
    default: null,
    index: true
  },
  owner: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  mediaType: {
    type: String,
    enum: ['photo', 'video'],
    required: true,
    default: 'photo'
  },
  mediaUrl: {
    type: String,
    required: true
  },
  thumbnailUrl: {
    type: String
  },
  title: {
    type: String,
    trim: true,
    maxlength: 120
  },
  caption: {
    type: String,
    trim: true,
    maxlength: 2000
  },
  hashtags: [{
    type: String,
    trim: true
  }],
  locationTag: {
    type: String,
    trim: true
  },
  bookingUrl: {
    type: String,
    trim: true
  },
  status: {
    type: String,
    enum: ['published', 'draft', 'archived'],
    default: 'published',
    index: true
  },
  likesCount: {
    type: Number,
    default: 0
  },
  commentsCount: {
    type: Number,
    default: 0
  },
  viewsCount: {
    type: Number,
    default: 0
  },
  savesCount: {
    type: Number,
    default: 0
  },
  comments: [commentSchema]
}, {
  timestamps: true
});

mediaPostSchema.index({ venue: 1, mediaType: 1, createdAt: -1 });
mediaPostSchema.index({ owner: 1, createdAt: -1 });

module.exports = mongoose.model('MediaPost', mediaPostSchema);
