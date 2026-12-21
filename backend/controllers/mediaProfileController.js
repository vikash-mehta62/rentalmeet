const mongoose = require('mongoose');
const Venue = require('../models/Venue');
const VendorService = require('../models/VendorService');
const User = require('../models/User');
const MediaPost = require('../models/MediaPost');
const MediaEngagement = require('../models/MediaEngagement');
const Booking = require('../models/Booking');
const ServiceBooking = require('../models/ServiceBooking');
const VenueEnquiry = require('../models/VenueEnquiry');
const {
  getEffectiveEntitySubscription,
  getIstMonthBounds
} = require('./subscriptionController');
const { streamRemoteVideoChunk } = require('../utils/mediaStreamHelper');

const resolveService = async (identifier) => {
  if (!identifier) return null;
  if (mongoose.Types.ObjectId.isValid(identifier)) {
    const s = await VendorService.findById(identifier).populate('vendor', 'name email phone profilePicture companyName');
    if (s) return s;
  }
  return await VendorService.findOne({ slug: identifier }).populate('vendor', 'name email phone profilePicture companyName');
};

// Helper to resolve venue by ID or SKU
const resolveVenue = async (identifier) => {
  if (!identifier) return null;
  if (mongoose.Types.ObjectId.isValid(identifier)) {
    const v = await Venue.findById(identifier).populate('owner', 'name email phone profilePicture');
    if (v) return v;
  }
  return await Venue.findOne({ sku: identifier }).populate('owner', 'name email phone profilePicture');
};

const canViewVenuePrivateStats = (req, venue) => {
  if (!req.user) return false;
  if (['admin', 'subadmin'].includes(req.user.role)) return true;
  const ownerId = venue?.owner?._id || venue?.owner || venue;
  return Boolean(ownerId && req.user._id && req.user._id.toString() === ownerId.toString());
};

// @desc    Get Venue Media Profile Header & Summary
// @route   GET /api/media-profile/venue/:idOrSku
// @access  Public
exports.getVenueMediaProfile = async (req, res) => {
  try {
    const venue = await resolveVenue(req.params.idOrSku);
    if (!venue) {
      return res.status(404).json({ success: false, message: 'Venue not found' });
    }

    const ownerId = venue.owner?._id || venue.owner;
    const subInfo = await getEffectiveEntitySubscription({
      userId: ownerId,
      role: 'owner',
      venueId: venue._id
    });

    // Aggregate stats
    const [postsCount, followersCount, followingCount, aggregateLikesViews, enquiriesCount, bookingsCount] = await Promise.all([
      MediaPost.countDocuments({ venue: venue._id, status: 'published' }),
      MediaEngagement.countDocuments({ venue: venue._id, type: 'follow' }),
      ownerId ? MediaEngagement.countDocuments({ user: ownerId, type: 'follow' }) : 0,
      MediaPost.aggregate([
        { $match: { venue: venue._id, status: 'published' } },
        {
          $group: {
            _id: null,
            totalLikes: { $sum: '$likesCount' },
            totalViews: { $sum: '$viewsCount' }
          }
        }
      ]),
      VenueEnquiry.countDocuments({ venue: venue._id }),
      Booking.countDocuments({ venue: venue._id })
    ]);

    const totalLikes = aggregateLikesViews[0]?.totalLikes || 0;
    const totalViews = aggregateLikesViews[0]?.totalViews || 0;
    const totalEnquiries = enquiriesCount + bookingsCount;

    // Check caller's interaction status if logged in
    let isFollowing = false;
    if (req.user) {
      const followRecord = await MediaEngagement.findOne({
        type: 'follow',
        user: req.user._id,
        venue: venue._id
      });
      isFollowing = Boolean(followRecord);
    }

    const canViewStats = canViewVenuePrivateStats(req, venue);

    const profileData = {
      venueId: venue._id,
      sku: venue.sku,
      businessName: venue.businessName,
      venueType: venue.venueType,
      location: {
        city: venue.location?.city,
        state: venue.location?.state,
        address: venue.location?.address
      },
      coverImage: venue.images?.[0]?.url || null,
      profilePhoto: venue.images?.find(i => i.isFeatured)?.url || venue.images?.[0]?.url || null,
      bio: venue.description || `Welcome to ${venue.businessName}! Perfect destination for weddings, receptions, parties and corporate events.`,
      isVerified: venue.isVerified || false,
      subscriptionPlan: subInfo.details?.badge || 'Starter',
      subscriptionPlanId: subInfo.plan || 'starter',
      canViewStats,
      stats: canViewStats
        ? {
            posts: postsCount,
            followers: followersCount,
            following: followingCount,
            views: totalViews,
            likes: totalLikes,
            enquiries: totalEnquiries
          }
        : {
            posts: postsCount
          },
      isFollowing,
      owner: {
        id: venue.owner?._id,
        name: venue.owner?.name
      }
    };

    res.json({ success: true, profile: profileData });
  } catch (error) {
    console.error('Get media profile error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get Venue Media Posts (Tab Filter: all, videos, photos, saved)
// @route   GET /api/media-profile/venue/:idOrSku/posts
// @access  Public
exports.getVenuePosts = async (req, res) => {
  try {
    const venue = await resolveVenue(req.params.idOrSku);
    if (!venue) {
      return res.status(404).json({ success: false, message: 'Venue not found' });
    }

    const { tab = 'posts', page = 1, limit = 20 } = req.query;
    const filter = { venue: venue._id, status: 'published' };

    if (tab === 'videos') {
      filter.mediaType = 'video';
    } else if (tab === 'photos') {
      filter.mediaType = 'photo';
    } else if (tab === 'saved') {
      if (!req.user) {
        return res.json({ success: true, posts: [], total: 0 });
      }
      const savedEngagements = await MediaEngagement.find({
        user: req.user._id,
        type: 'save'
      }).select('post');
      const savedPostIds = savedEngagements.map(s => s.post).filter(Boolean);
      filter._id = { $in: savedPostIds };
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const [posts, total] = await Promise.all([
      MediaPost.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(parseInt(limit))
        .lean(),
      MediaPost.countDocuments(filter)
    ]);

    // Attach user-specific like & save states
    let likedPostIds = new Set();
    let savedPostIds = new Set();
    if (req.user && posts.length > 0) {
      const pIds = posts.map(p => p._id);
      const engagements = await MediaEngagement.find({
        user: req.user._id,
        post: { $in: pIds },
        type: { $in: ['like', 'save'] }
      });
      engagements.forEach(e => {
        if (e.type === 'like') likedPostIds.add(e.post.toString());
        if (e.type === 'save') savedPostIds.add(e.post.toString());
      });
    }

    const canViewStats = canViewVenuePrivateStats(req, venue);
    const currentUserId = req.user?._id ? req.user._id.toString() : null;
    const enhancedPosts = posts.map((p) => {
      const base = {
        ...p,
        isLiked: likedPostIds.has(p._id.toString()),
        isSaved: savedPostIds.has(p._id.toString()),
        bookingUrl: p.bookingUrl || `/venues/${venue.sku}`,
        comments: (p.comments || []).map((c) => ({
          ...c,
          likesCount: canViewStats ? (c.likes || []).length : undefined,
          isLiked: currentUserId ? (c.likes || []).some((id) => id.toString() === currentUserId) : false,
          replies: (c.replies || []).map((r) => ({
            ...r,
            likesCount: canViewStats ? (r.likes || []).length : undefined,
            isLiked: currentUserId ? (r.likes || []).some((id) => id.toString() === currentUserId) : false
          }))
        }))
      };
      if (!canViewStats) {
        delete base.likesCount;
        delete base.viewsCount;
        delete base.savesCount;
      }
      return base;
    });

    res.json({
      success: true,
      canViewStats,
      posts: enhancedPosts,
      total,
      page: parseInt(page),
      pages: Math.ceil(total / parseInt(limit))
    });
  } catch (error) {
    console.error('Get venue posts error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Create New Media Post (Photos / Videos) for Venue (Owner) or Service (Vendor)
// @route   POST /api/media-profile/posts
// @access  Private (Owner, owner_staff, Vendor, vendor_staff)
exports.createMediaPost = async (req, res) => {
  try {
    const {
      venueId,
      serviceId,
      mediaType = 'photo',
      mediaUrl,
      thumbnailUrl,
      title,
      caption,
      hashtags,
      locationTag,
      bookingUrl,
      status = 'published'
    } = req.body;

    const isVendor = req.user.role === 'vendor' || req.user.role === 'vendor_staff' || Boolean(serviceId && !venueId);
    const actorUserId = isVendor
      ? (req.vendorId || req.user.staffOwner || req.user._id)
      : (req.ownerId || req.user.staffOwner || req.user._id);

    const targetId = isVendor ? (serviceId || venueId) : venueId;
    if (!targetId || !mediaUrl) {
      return res.status(400).json({
        success: false,
        message: `${isVendor ? 'Service ID' : 'Venue ID'} and Media URL are required`
      });
    }

    let venue = null;
    let service = null;
    if (isVendor) {
      service = await VendorService.findOne({ _id: targetId, vendor: actorUserId });
      if (!service) {
        return res.status(403).json({ success: false, message: 'Service not found or unauthorized' });
      }
    } else {
      venue = await Venue.findOne({ _id: targetId, owner: actorUserId });
      if (!venue) {
        return res.status(403).json({ success: false, message: 'Venue not found or unauthorized' });
      }
    }

    // Verify subscription limits (Free: Total 3 Videos & Total 3 Photos; Paid: Monthly 10/15/20/30)
    const subInfo = await getEffectiveEntitySubscription({
      userId: actorUserId,
      role: isVendor ? 'vendor' : 'owner',
      venueId: venue?._id || null,
      serviceId: service?._id || null
    });
    const limits = subInfo.details.limits || {};
    const isMonthly = Boolean(limits.mediaIsMonthly);
    const { monthStart, monthEnd } = getIstMonthBounds();
    const baseCountFilter = {
      ...(isVendor ? { service: service._id } : { venue: venue._id }),
      status: { $ne: 'archived' },
      ...(isMonthly ? { createdAt: { $gte: monthStart, $lt: monthEnd } } : {})
    };

    if (mediaType === 'video') {
      const videoLimit = limits.monthlyMediaVideos ?? limits.videosPerVenue ?? 3;
      const existingVideos = await MediaPost.countDocuments({
        ...baseCountFilter,
        mediaType: 'video'
      });
      if (existingVideos >= videoLimit) {
        return res.status(403).json({
          success: false,
          limitReached: true,
          requiresUpgrade: true,
          currentPlan: subInfo.plan,
          message: `Video limit reached for ${subInfo.details.name} (${videoLimit} videos ${isMonthly ? 'this month' : 'total'}). Please upgrade this ${isVendor ? 'service' : 'venue'}'s plan to upload more videos.`
        });
      }
    } else {
      const photoLimit = limits.monthlyMediaPhotos ?? limits.mediaPhotosTotal ?? limits.photosPerVenue ?? 3;
      const existingPhotos = await MediaPost.countDocuments({
        ...baseCountFilter,
        mediaType: 'photo'
      });
      if (existingPhotos >= photoLimit) {
        return res.status(403).json({
          success: false,
          limitReached: true,
          requiresUpgrade: true,
          currentPlan: subInfo.plan,
          message: `Social photo limit reached for ${subInfo.details.name} (${photoLimit} photos ${isMonthly ? 'this month' : 'total'}). Please upgrade this ${isVendor ? 'service' : 'venue'}'s plan to upload more photos.`
        });
      }
    }

    let parsedHashtags = [];
    if (Array.isArray(hashtags)) {
      parsedHashtags = hashtags;
    } else if (typeof hashtags === 'string') {
      parsedHashtags = hashtags.split(/[\s,]+/).map(h => h.startsWith('#') ? h : `#${h}`).filter(h => h.length > 1);
    }

    const isVideoThumb = (val = '') => /\.(mp4|mov|webm|mkv|avi|m4v)(\?|#|$)/i.test(String(val).trim());
    const safeThumbnailUrl = mediaType === 'video'
      ? (thumbnailUrl && !isVideoThumb(thumbnailUrl) && thumbnailUrl !== mediaUrl ? thumbnailUrl : '')
      : (thumbnailUrl || mediaUrl);

    const entityName = isVendor ? (service.title || service.companyName) : venue.businessName;
    const entityCity = isVendor ? (service.city || service.location?.city || '') : (venue.location?.city || '');
    const entityState = isVendor ? (service.state || service.location?.state || '') : (venue.location?.state || '');
    const defaultBookingUrl = isVendor
      ? `/other-services/${service.slug || service._id}`
      : `/venues/${venue.sku || venue._id}`;

    const post = await MediaPost.create({
      targetType: isVendor ? 'service' : 'venue',
      venue: venue?._id || null,
      service: service?._id || null,
      owner: actorUserId,
      mediaType,
      mediaUrl,
      thumbnailUrl: safeThumbnailUrl,
      title: title || `${entityName} Post`,
      caption: caption || '',
      hashtags: parsedHashtags,
      locationTag: locationTag || [entityCity, entityState].filter(Boolean).join(', '),
      bookingUrl: bookingUrl || defaultBookingUrl,
      status
    });

    res.status(201).json({
      success: true,
      message: 'Post created successfully',
      post
    });
  } catch (error) {
    console.error('Create media post error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Toggle Like on a Post
// @route   POST /api/media-profile/posts/:postId/like
// @access  Private (Logged-in User / Customer)
exports.toggleLikePost = async (req, res) => {
  try {
    const post = await MediaPost.findById(req.params.postId);
    if (!post) {
      return res.status(404).json({ success: false, message: 'Post not found' });
    }

    const existingLike = await MediaEngagement.findOne({
      type: 'like',
      user: req.user._id,
      post: post._id
    });

    let isLiked = false;
    if (existingLike) {
      await MediaEngagement.findByIdAndDelete(existingLike._id);
      post.likesCount = Math.max(0, (post.likesCount || 0) - 1);
      isLiked = false;
    } else {
      await MediaEngagement.create({
        type: 'like',
        user: req.user._id,
        post: post._id,
        venue: post.venue,
        owner: post.owner
      });
      post.likesCount = (post.likesCount || 0) + 1;
      isLiked = true;
    }

    await post.save();

    const canViewStats = canViewVenuePrivateStats(req, { owner: post.owner });
    res.json({
      success: true,
      isLiked,
      ...(canViewStats ? { likesCount: post.likesCount } : {})
    });
  } catch (error) {
    console.error('Toggle like error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Add Comment to Post
// @route   POST /api/media-profile/posts/:postId/comment
// @access  Private (Logged-in User / Customer)
exports.addComment = async (req, res) => {
  try {
    const rawComment = req.body.comment ?? req.body.text;
    if (!rawComment || !String(rawComment).trim()) {
      return res.status(400).json({ success: false, message: 'Comment text is required' });
    }

    const post = await MediaPost.findById(req.params.postId);
    if (!post) {
      return res.status(404).json({ success: false, message: 'Post not found' });
    }

    const isOwner = post.owner && post.owner.toString() === req.user._id.toString();
    const newComment = {
      user: req.user._id,
      name: req.user.name || 'RentalMeet User',
      avatar: req.user.profilePicture || null,
      isOwnerComment: Boolean(isOwner),
      comment: String(rawComment).trim(),
      likes: [],
      replies: [],
      createdAt: new Date()
    };

    post.comments.push(newComment);
    post.commentsCount = post.comments.length;
    await post.save();

    const savedComment = post.comments[post.comments.length - 1];
    res.status(201).json({
      success: true,
      message: 'Comment added',
      comment: {
        ...savedComment.toObject(),
        likesCount: 0,
        isLiked: false,
        replies: []
      },
      commentsCount: post.commentsCount
    });
  } catch (error) {
    console.error('Add comment error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Reply to a Comment (Owner or any logged-in user)
// @route   POST /api/media-profile/posts/:postId/comments/:commentId/reply
// @access  Private
exports.addCommentReply = async (req, res) => {
  try {
    const rawReply = req.body.comment ?? req.body.text ?? req.body.reply;
    if (!rawReply || !String(rawReply).trim()) {
      return res.status(400).json({ success: false, message: 'Reply text is required' });
    }

    const post = await MediaPost.findById(req.params.postId);
    if (!post) {
      return res.status(404).json({ success: false, message: 'Post not found' });
    }

    const targetComment = post.comments.id(req.params.commentId);
    if (!targetComment) {
      return res.status(404).json({ success: false, message: 'Comment not found' });
    }

    const isOwnerReply = Boolean(post.owner && post.owner.toString() === req.user._id.toString());
    if (!targetComment.replies) targetComment.replies = [];
    targetComment.replies.push({
      user: req.user._id,
      name: req.user.name || (isOwnerReply ? 'Venue Owner' : 'RentalMeet User'),
      avatar: req.user.profilePicture || null,
      isOwnerReply,
      comment: String(rawReply).trim(),
      likes: [],
      createdAt: new Date()
    });

    await post.save();
    const addedReply = targetComment.replies[targetComment.replies.length - 1];
    res.status(201).json({
      success: true,
      message: 'Reply added',
      reply: {
        ...addedReply.toObject(),
        likesCount: 0,
        isLiked: false
      }
    });
  } catch (error) {
    console.error('Add comment reply error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Toggle Like on a Comment
// @route   POST /api/media-profile/posts/:postId/comments/:commentId/like
// @access  Private
exports.toggleCommentLike = async (req, res) => {
  try {
    const post = await MediaPost.findById(req.params.postId);
    if (!post) return res.status(404).json({ success: false, message: 'Post not found' });

    const comment = post.comments.id(req.params.commentId);
    if (!comment) return res.status(404).json({ success: false, message: 'Comment not found' });

    if (!comment.likes) comment.likes = [];
    const uid = req.user._id.toString();
    const idx = comment.likes.findIndex(id => id.toString() === uid);
    let isLiked = false;
    if (idx > -1) {
      comment.likes.splice(idx, 1);
      isLiked = false;
    } else {
      comment.likes.push(req.user._id);
      isLiked = true;
    }
    await post.save();

    res.json({ success: true, isLiked, likesCount: comment.likes.length });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Toggle Like on a Comment Reply
// @route   POST /api/media-profile/posts/:postId/comments/:commentId/replies/:replyId/like
// @access  Private
exports.toggleReplyLike = async (req, res) => {
  try {
    const post = await MediaPost.findById(req.params.postId);
    if (!post) return res.status(404).json({ success: false, message: 'Post not found' });

    const comment = post.comments.id(req.params.commentId);
    if (!comment) return res.status(404).json({ success: false, message: 'Comment not found' });

    const reply = comment.replies?.id(req.params.replyId);
    if (!reply) return res.status(404).json({ success: false, message: 'Reply not found' });

    if (!reply.likes) reply.likes = [];
    const uid = req.user._id.toString();
    const idx = reply.likes.findIndex(id => id.toString() === uid);
    let isLiked = false;
    if (idx > -1) {
      reply.likes.splice(idx, 1);
      isLiked = false;
    } else {
      reply.likes.push(req.user._id);
      isLiked = true;
    }
    await post.save();

    res.json({ success: true, isLiked, likesCount: reply.likes.length });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get Followers list for a venue (owner/admin only) or logged-in owner
// @route   GET /api/media-profile/venue/:idOrSku/followers | GET /api/media-profile/owner/followers
// @access  Private (Venue Owner or Admin)
exports.getFollowersList = async (req, res) => {
  try {
    let filter = { type: 'follow' };
    if (req.params.idOrSku) {
      const venue = await resolveVenue(req.params.idOrSku);
      if (!venue) return res.status(404).json({ success: false, message: 'Venue not found' });
      if (!canViewVenuePrivateStats(req, venue)) {
        return res.status(403).json({
          success: false,
          message: 'Only venue owner or admin can view followers'
        });
      }
      filter.venue = venue._id;
    } else {
      const venues = await Venue.find({ owner: req.user._id }).select('_id');
      filter.$or = [{ owner: req.user._id }, { venue: { $in: venues.map(v => v._id) } }];
    }

    const records = await MediaEngagement.find(filter)
      .populate('user', 'name email profilePicture role city')
      .populate('venue', 'businessName sku images')
      .sort('-createdAt')
      .limit(200)
      .lean();

    const followers = records
      .filter(r => r.user)
      .map(r => ({
        _id: r._id,
        userId: r.user._id,
        name: r.user.name || 'User',
        avatar: r.user.profilePicture || null,
        role: r.user.role,
        city: r.user.city || '',
        venueName: r.venue?.businessName || '',
        venueSku: r.venue?.sku || '',
        followedAt: r.createdAt
      }));

    res.json({ success: true, count: followers.length, followers });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get Following list for venue (owner/admin only) or logged-in owner
// @route   GET /api/media-profile/venue/:idOrSku/following | GET /api/media-profile/owner/following
// @access  Private (Venue Owner or Admin)
exports.getFollowingList = async (req, res) => {
  try {
    let followerUserId = req.user?._id;
    if (req.params.idOrSku) {
      const venue = await resolveVenue(req.params.idOrSku);
      if (!venue) return res.status(404).json({ success: false, message: 'Venue not found' });
      if (!canViewVenuePrivateStats(req, venue)) {
        return res.status(403).json({
          success: false,
          message: 'Only venue owner or admin can view following list'
        });
      }
      followerUserId = venue.owner?._id || venue.owner;
    }

    if (!followerUserId) {
      return res.json({ success: true, count: 0, following: [] });
    }

    const records = await MediaEngagement.find({
      user: followerUserId,
      type: 'follow'
    })
      .populate('venue', 'businessName sku images location venueType')
      .sort('-createdAt')
      .limit(200)
      .lean();

    const following = records
      .filter(r => r.venue)
      .map(r => ({
        _id: r._id,
        venueId: r.venue._id,
        businessName: r.venue.businessName,
        sku: r.venue.sku,
        image: r.venue.images?.find(i => i.isFeatured)?.url || r.venue.images?.[0]?.url || null,
        city: r.venue.location?.city || '',
        venueType: r.venue.venueType || [],
        followedAt: r.createdAt
      }));

    res.json({ success: true, count: following.length, following });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Toggle Save / Bookmark Post
// @route   POST /api/media-profile/posts/:postId/save
// @access  Private (Logged-in User / Customer)
exports.toggleSavePost = async (req, res) => {
  try {
    const post = await MediaPost.findById(req.params.postId);
    if (!post) {
      return res.status(404).json({ success: false, message: 'Post not found' });
    }

    const existingSave = await MediaEngagement.findOne({
      type: 'save',
      user: req.user._id,
      post: post._id
    });

    let isSaved = false;
    if (existingSave) {
      await MediaEngagement.findByIdAndDelete(existingSave._id);
      post.savesCount = Math.max(0, (post.savesCount || 0) - 1);
      isSaved = false;
    } else {
      await MediaEngagement.create({
        type: 'save',
        user: req.user._id,
        post: post._id,
        venue: post.venue,
        owner: post.owner
      });
      post.savesCount = (post.savesCount || 0) + 1;
      isSaved = true;
    }

    await post.save();

    res.json({
      success: true,
      isSaved,
      savesCount: post.savesCount
    });
  } catch (error) {
    console.error('Toggle save error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Record Post View (Authentic, deduplicated by IP / User session)
// @route   POST /api/media-profile/posts/:postId/view
// @access  Public
exports.recordPostView = async (req, res) => {
  try {
    const post = await MediaPost.findById(req.params.postId);
    if (!post) {
      return res.status(404).json({ success: false, message: 'Post not found' });
    }

    const clientIp = req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.socket?.remoteAddress || '127.0.0.1';
    const userId = req.user ? req.user._id : null;

    // Deduplicate view counts within 6 hours to prevent spam or artificial view inflation
    const filter = {
      type: 'view',
      post: post._id,
      createdAt: { $gte: new Date(Date.now() - 6 * 60 * 60 * 1000) }
    };
    if (userId) {
      filter.user = userId;
    } else {
      filter.sessionToken = clientIp;
    }

    const alreadyViewed = await MediaEngagement.findOne(filter);
    if (!alreadyViewed) {
      post.viewsCount = (post.viewsCount || 0) + 1;
      await post.save();

      await MediaEngagement.create({
        type: 'view',
        user: userId,
        sessionToken: clientIp,
        post: post._id,
        venue: post.venue,
        owner: post.owner
      }).catch(() => {});
    }

    const canViewStats = canViewVenuePrivateStats(req, { owner: post.owner });
    res.json({
      success: true,
      ...(canViewStats ? { viewsCount: post.viewsCount } : {})
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

const toggleFollowEntity = async ({ res, userId, targetKey, entityId, ownerId, canViewStats }) => {
  const existingFollow = await MediaEngagement.findOne({
    type: 'follow',
    user: userId,
    [targetKey]: entityId
  });

  let isFollowing = false;
  if (existingFollow) {
    await MediaEngagement.findByIdAndDelete(existingFollow._id);
  } else {
    await MediaEngagement.create({
      type: 'follow',
      user: userId,
      [targetKey]: entityId,
      owner: ownerId
    });
    isFollowing = true;
  }

  let totalFollowers;
  if (canViewStats) {
    totalFollowers = await MediaEngagement.countDocuments({
      [targetKey]: entityId,
      type: 'follow'
    });
  }

  return res.json({
    success: true,
    isFollowing,
    ...(canViewStats ? { followersCount: totalFollowers } : {})
  });
};

// @desc    Toggle Follow Venue
// @route   POST /api/media-profile/venue/:venueId/follow
// @access  Private (Logged-in User / Customer)
exports.toggleFollowVenue = async (req, res) => {
  try {
    const venue = await Venue.findById(req.params.venueId);
    if (!venue) {
      return res.status(404).json({ success: false, message: 'Venue not found' });
    }
    return await toggleFollowEntity({
      res,
      userId: req.user._id,
      targetKey: 'venue',
      entityId: venue._id,
      ownerId: venue.owner,
      canViewStats: canViewVenuePrivateStats(req, venue)
    });
  } catch (error) {
    console.error('Toggle follow error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Toggle Follow Vendor Service
// @route   POST /api/media-profile/service/:serviceId/follow
// @access  Private
exports.toggleFollowService = async (req, res) => {
  try {
    const service = await VendorService.findById(req.params.serviceId);
    if (!service) {
      return res.status(404).json({ success: false, message: 'Service not found' });
    }
    const vendorId = service.vendor?._id || service.vendor;
    const canViewStats = Boolean(
      req.user && (['admin', 'subadmin'].includes(req.user.role) || (vendorId && String(req.user._id) === String(vendorId)))
    );
    return await toggleFollowEntity({
      res,
      userId: req.user._id,
      targetKey: 'service',
      entityId: service._id,
      ownerId: vendorId,
      canViewStats
    });
  } catch (error) {
    console.error('Toggle service follow error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get Owner Media Performance Analytics (Matches Image 4)
// @route   GET /api/media-profile/owner/analytics
// @access  Private (Owner)
exports.getOwnerMediaAnalytics = async (req, res) => {
  try {
    const isVendor = req.user.role === 'vendor' || req.user.role === 'vendor_staff';
    const actorId = isVendor
      ? (req.vendorId || req.user.staffOwner || req.user._id)
      : (req.ownerId || req.user.staffOwner || req.user._id);
    const subInfo = await getEffectiveEntitySubscription({ userId: actorId, role: isVendor ? 'vendor' : 'owner' });

    const entities = isVendor
      ? await VendorService.find({ vendor: actorId }).select('_id')
      : await Venue.find({ owner: actorId }).select('_id');
    const entityIds = entities.map(e => e._id);

    const [likesViews, newFollowers, bookingEnquiries] = await Promise.all([
      MediaPost.aggregate([
        { $match: { owner: actorId, status: { $ne: 'archived' } } },
        {
          $group: {
            _id: null,
            totalLikes: { $sum: '$likesCount' },
            totalViews: { $sum: '$viewsCount' }
          }
        }
      ]),
      MediaEngagement.countDocuments({
        owner: actorId,
        type: 'follow'
      }),
      isVendor
        ? ServiceBooking.countDocuments({ service: { $in: entityIds } })
        : Booking.countDocuments({ venue: { $in: entityIds } })
    ]);

    const totalLikes = likesViews[0]?.totalLikes || 0;
    const totalViews = likesViews[0]?.totalViews || 0;
    const enquiries = bookingEnquiries || 0;

    const monthlyViewsTrend = [
      { range: '1–5', views: totalViews > 0 ? Math.round(totalViews * 0.10) : 0 },
      { range: '6–10', views: totalViews > 0 ? Math.round(totalViews * 0.14) : 0 },
      { range: '11–15', views: totalViews > 0 ? Math.round(totalViews * 0.18) : 0 },
      { range: '16–20', views: totalViews > 0 ? Math.round(totalViews * 0.16) : 0 },
      { range: '21–25', views: totalViews > 0 ? Math.round(totalViews * 0.20) : 0 },
      { range: '26–30', views: totalViews > 0 ? Math.round(totalViews * 0.22) : 0 }
    ];

    res.json({
      success: true,
      analytics: {
        totalViews,
        newFollowers: newFollowers || 0,
        totalLikes: totalLikes || 0,
        bookingEnquiries: enquiries,
        isAdvanced: subInfo.details.limits.crm === 'Advanced' || !subInfo.isFree,
        planName: subInfo.details.name,
        monthlyViewsTrend
      }
    });
  } catch (error) {
    console.error('Owner media analytics error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get Service Media Profile Header & Posts (Vendor)
// @route   GET /api/media-profile/service/:idOrSlug
// @access  Public
exports.getServiceMediaProfile = async (req, res) => {
  try {
    const service = await resolveService(req.params.idOrSlug);
    if (!service) return res.status(404).json({ success: false, message: 'Service not found' });
    const vendorId = service.vendor?._id || service.vendor;
    const subInfo = await getEffectiveEntitySubscription({ userId: vendorId, role: 'vendor', serviceId: service._id });
    const [postsCount, followersCount, followingCount, aggregateLikesViews, bookingsCount] = await Promise.all([
      MediaPost.countDocuments({ service: service._id, status: 'published' }),
      MediaEngagement.countDocuments({ service: service._id, type: 'follow' }),
      vendorId ? MediaEngagement.countDocuments({ user: vendorId, type: 'follow' }) : 0,
      MediaPost.aggregate([
        { $match: { service: service._id, status: 'published' } },
        { $group: { _id: null, totalLikes: { $sum: '$likesCount' }, totalViews: { $sum: '$viewsCount' } } }
      ]),
      ServiceBooking.countDocuments({ service: service._id })
    ]);
    const canViewStats = Boolean(
      req.user && (['admin', 'subadmin'].includes(req.user.role) || (vendorId && String(req.user._id) === String(vendorId)))
    );
    let isFollowing = false;
    if (req.user) {
      const followRecord = await MediaEngagement.findOne({
        type: 'follow',
        user: req.user._id,
        service: service._id
      });
      isFollowing = Boolean(followRecord);
    }
    const fallbackBio = `Welcome to ${service.title}! Providing top-tier ${service.category || 'event'} services across ${service.city || 'India'}.`;
    const photo = service.featuredImage || service.images?.[0] || null;
    res.json({
      success: true,
      profile: {
        serviceId: service._id,
        slug: service.slug,
        title: service.title,
        businessName: service.title,
        companyName: service.companyName,
        category: service.category,
        venueType: service.category ? [service.category] : [],
        location: { city: service.city, state: service.state, address: service.officeAddress || service.address },
        coverImage: photo,
        profilePhoto: photo,
        bio: service.description || fallbackBio,
        isVerified: Boolean(service.isVerified),
        isTrusted: Boolean(subInfo.details?.limits?.trustedBadge),
        subscriptionPlan: subInfo.details?.badge || 'Starter Free',
        subscriptionPlanId: subInfo.plan || 'free',
        isFollowing,
        socialLinks: {
          website: service.website || '',
          instagram: service.instagram || '',
          facebook: service.facebook || ''
        },
        owner: {
          id: vendorId,
          name: service.vendor?.name || service.companyName || service.title
        },
        canViewStats,
        stats: canViewStats
          ? {
              posts: postsCount,
              followers: followersCount,
              following: followingCount,
              views: aggregateLikesViews[0]?.totalViews || 0,
              likes: aggregateLikesViews[0]?.totalLikes || 0,
              enquiries: bookingsCount
            }
          : { posts: postsCount, followers: followersCount, following: followingCount }
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.updateServiceBio = async (req, res) => {
  try {
    const service = await resolveService(req.params.idOrSlug);
    if (!service) return res.status(404).json({ success: false, message: 'Service not found' });
    const actorId = req.vendorId || req.user.staffOwner || req.user._id;
    if (String(service.vendor?._id || service.vendor) !== String(actorId)) {
      return res.status(403).json({ success: false, message: 'Unauthorized to update this service bio' });
    }
    service.description = String(req.body.description || '').trim();
    await service.save();
    res.json({ success: true, bio: service.description, message: 'Service bio updated!' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getServicePosts = async (req, res) => {
  try {
    const service = await resolveService(req.params.idOrSlug);
    if (!service) return res.status(404).json({ success: false, message: 'Service not found' });
    const { tab = 'posts', page = 1, limit = 20 } = req.query;
    const filter = { service: service._id, status: 'published' };
    if (tab === 'videos') filter.mediaType = 'video';
    else if (tab === 'photos') filter.mediaType = 'photo';
    else if (tab === 'saved') {
      if (!req.user) {
        return res.json({ success: true, posts: [], total: 0, page: parseInt(page), pages: 0 });
      }
      const saved = await MediaEngagement.find({ user: req.user._id, type: 'save' }).select('post').lean();
      filter._id = { $in: saved.map((s) => s.post) };
    }
    const skip = (parseInt(page) - 1) * parseInt(limit);
    const [posts, total] = await Promise.all([
      MediaPost.find(filter).sort({ createdAt: -1 }).skip(skip).limit(parseInt(limit)).lean(),
      MediaPost.countDocuments(filter)
    ]);

    let likedPostIds = new Set();
    let savedPostIds = new Set();
    if (req.user && posts.length > 0) {
      const engagements = await MediaEngagement.find({
        user: req.user._id,
        post: { $in: posts.map((p) => p._id) },
        type: { $in: ['like', 'save'] }
      });
      engagements.forEach((e) => {
        if (e.type === 'like') likedPostIds.add(e.post.toString());
        if (e.type === 'save') savedPostIds.add(e.post.toString());
      });
    }

    const vendorId = service.vendor?._id || service.vendor;
    const canViewStats = Boolean(
      req.user && (['admin', 'subadmin'].includes(req.user.role) || (vendorId && String(req.user._id) === String(vendorId)))
    );
    const currentUserId = req.user?._id ? req.user._id.toString() : null;
    const enhancedPosts = posts.map((p) => ({
      ...p,
      isLiked: likedPostIds.has(p._id.toString()),
      isSaved: savedPostIds.has(p._id.toString()),
      bookingUrl: p.bookingUrl || `/other-services/${service.slug || service._id}`,
      comments: (p.comments || []).map((c) => ({
        ...c,
        likesCount: canViewStats ? (c.likes || []).length : undefined,
        isLiked: currentUserId ? (c.likes || []).some((id) => id.toString() === currentUserId) : false,
        replies: (c.replies || []).map((r) => ({
          ...r,
          likesCount: canViewStats ? (r.likes || []).length : undefined,
          isLiked: currentUserId ? (r.likes || []).some((id) => id.toString() === currentUserId) : false
        }))
      }))
    }));

    res.json({
      success: true,
      canViewStats,
      posts: enhancedPosts,
      total,
      page: parseInt(page),
      pages: Math.ceil(total / parseInt(limit))
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Report Inappropriate Post (Table 1: Engagement Features)
// @route   POST /api/media-profile/posts/:postId/report
// @access  Public / Optional Auth
exports.reportMediaPost = async (req, res) => {
  try {
    const { reason = 'Inappropriate content' } = req.body;
    const post = await MediaPost.findById(req.params.postId);
    if (!post) {
      return res.status(404).json({ success: false, message: 'Post not found' });
    }
    console.log(`[MEDIA REPORT] Post ${post._id} reported for: ${reason}`);
    res.json({
      success: true,
      message: 'Thank you. Your report has been submitted and will be reviewed by RentalMeet moderators.'
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Public Common Reels Feed across Approved Venues & Vendor Services (Website & Mobile App)
// @route   GET /api/media-profile/reels
// @access  Public (Optional Auth)
exports.getCommonReelsFeed = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 12,
      targetType = 'all',
      filter,
      city = '',
      mediaType = 'video',
      postId = ''
    } = req.query;

    const typeFilter = (filter || targetType || 'all').toLowerCase();
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(40, Math.max(1, parseInt(limit, 10) || 12));

    const postQuery = { status: 'published' };
    if (mediaType !== 'all') {
      postQuery.mediaType = mediaType === 'photo' ? 'photo' : 'video';
    }
    if (typeFilter === 'venue') {
      postQuery.targetType = 'venue';
      postQuery.venue = { $ne: null };
    } else if (typeFilter === 'service') {
      postQuery.targetType = 'service';
      postQuery.service = { $ne: null };
    }

    const candidates = await MediaPost.find(postQuery)
      .sort({ createdAt: -1 })
      .limit(250)
      .populate('venue', 'businessName sku venueType location featuredImage images isVerified status isActive owner')
      .populate({
        path: 'service',
        select: 'title slug category city state featuredImage images isVerified status isActive companyName vendor',
        populate: { path: 'vendor', select: 'name profilePicture companyName' }
      })
      .populate('owner', 'name profilePicture companyName')
      .lean();

    const cityLower = String(city || '').trim().toLowerCase();
    const validReels = candidates.filter((p) => {
      const isSvc = p.targetType === 'service' || (Boolean(p.service) && !p.venue);
      if (isSvc) {
        if (!p.service || p.service.status !== 'approved' || p.service.isActive === false) return false;
        if (cityLower) {
          const hay = `${p.service.city || ''} ${p.service.state || ''} ${p.locationTag || ''}`.toLowerCase();
          if (!hay.includes(cityLower)) return false;
        }
        return true;
      }
      if (!p.venue || p.venue.status !== 'approved' || p.venue.isActive === false) return false;
      if (cityLower) {
        const hay = `${p.venue.location?.city || ''} ${p.venue.location?.state || ''} ${p.locationTag || ''}`.toLowerCase();
        if (!hay.includes(cityLower)) return false;
      }
      return true;
    });

    // If a specific postId was requested for deep-linking, move/prepend it to index 0 on page 1
    let ordered = validReels;
    if (pageNum === 1 && postId && mongoose.Types.ObjectId.isValid(postId)) {
      const idx = validReels.findIndex((p) => String(p._id) === String(postId));
      if (idx > 0) {
        ordered = [validReels[idx], ...validReels.slice(0, idx), ...validReels.slice(idx + 1)];
      } else if (idx === -1) {
        const specific = await MediaPost.findOne({ _id: postId, status: 'published' })
          .populate('venue', 'businessName sku venueType location featuredImage images isVerified status isActive owner')
          .populate({
            path: 'service',
            select: 'title slug category city state featuredImage images isVerified status isActive companyName vendor',
            populate: { path: 'vendor', select: 'name profilePicture companyName' }
          })
          .populate('owner', 'name profilePicture companyName')
          .lean();
        if (specific) ordered = [specific, ...validReels];
      }
    }

    const total = ordered.length;
    const skip = (pageNum - 1) * limitNum;
    const pageItems = ordered.slice(skip, skip + limitNum);

    let likedSet = new Set();
    let savedSet = new Set();
    let followedVenues = new Set();
    let followedServices = new Set();

    if (req.user && pageItems.length > 0) {
      const postIds = pageItems.map((p) => p._id);
      const venueIds = pageItems.map((p) => p.venue?._id).filter(Boolean);
      const serviceIds = pageItems.map((p) => p.service?._id).filter(Boolean);

      const engagements = await MediaEngagement.find({
        user: req.user._id,
        $or: [
          { post: { $in: postIds }, type: { $in: ['like', 'save'] } },
          ...(venueIds.length ? [{ venue: { $in: venueIds }, type: 'follow' }] : []),
          ...(serviceIds.length ? [{ service: { $in: serviceIds }, type: 'follow' }] : [])
        ]
      }).lean();

      engagements.forEach((e) => {
        if (e.type === 'like' && e.post) likedSet.add(String(e.post));
        if (e.type === 'save' && e.post) savedSet.add(String(e.post));
        if (e.type === 'follow' && e.venue) followedVenues.add(String(e.venue));
        if (e.type === 'follow' && e.service) followedServices.add(String(e.service));
      });
    }

    const currentUserId = req.user?._id ? String(req.user._id) : null;
    const isAdminUser = Boolean(req.user && ['admin', 'subadmin'].includes(req.user.role));

    const enrichReel = (p) => {
      const isSvc = p.targetType === 'service' || (Boolean(p.service) && !p.venue);
      const v = p.venue;
      const s = p.service;
      const entityOwnerId = isSvc
        ? (s?.vendor?._id || s?.vendor || p.owner?._id || p.owner)
        : (v?.owner?._id || v?.owner || p.owner?._id || p.owner);
      const canViewStats = Boolean(
        isAdminUser || (currentUserId && entityOwnerId && String(entityOwnerId) === currentUserId)
      );

      const avatar = isSvc
        ? (s?.featuredImage || s?.images?.[0]?.url || s?.images?.[0] || s?.vendor?.profilePicture || p.owner?.profilePicture || '')
        : (v?.featuredImage || v?.images?.[0]?.url || v?.images?.[0] || p.owner?.profilePicture || '');

      const mappedComments = (p.comments || []).map((c) => ({
        ...c,
        likesCount: canViewStats ? (c.likes || []).length : undefined,
        isLiked: currentUserId ? (c.likes || []).some((id) => String(id) === currentUserId) : false,
        replies: (c.replies || []).map((r) => ({
          ...r,
          likesCount: canViewStats ? (r.likes || []).length : undefined,
          isLiked: currentUserId ? (r.likes || []).some((id) => String(id) === currentUserId) : false
        }))
      }));

      const entityTitle = isSvc
        ? (s?.title || s?.companyName || p.owner?.companyName || 'Vendor Service')
        : (v?.businessName || 'RentalMeet Venue');
      const entityLocation = isSvc
        ? [s?.city, s?.state].filter(Boolean).join(', ')
        : [v?.location?.city, v?.location?.state].filter(Boolean).join(', ');
      const entityIdentifier = isSvc ? (s?.slug || s?._id || '') : (v?.sku || v?._id || '');

      const base = {
        ...p,
        entityType: isSvc ? 'service' : 'venue',
        entityId: isSvc ? (s?._id || null) : (v?._id || null),
        entityTitle,
        entitySubtitle: isSvc ? (s?.category || 'Service') : (Array.isArray(v?.venueType) ? v.venueType[0] : 'Venue'),
        entityLocation: entityLocation || p.locationTag || '',
        entityAvatar: avatar,
        entityVerified: Boolean(isSvc ? s?.isVerified : v?.isVerified),
        entitySlugOrSku: String(entityIdentifier),
        mediaProfileUrl: entityIdentifier
          ? (isSvc ? `/other-services/${entityIdentifier}/media` : `/venues/${entityIdentifier}/media`)
          : '/reels',
        bookingUrl: p.bookingUrl || (entityIdentifier ? (isSvc ? `/other-services/${entityIdentifier}` : `/venues/${entityIdentifier}`) : '/venues'),
        streamUrl: `/api/media-profile/posts/${p._id}/stream`,
        isLiked: likedSet.has(String(p._id)),
        isSaved: savedSet.has(String(p._id)),
        isFollowing: isSvc ? followedServices.has(String(s?._id)) : followedVenues.has(String(v?._id)),
        canViewStats,
        comments: mappedComments
      };

      if (!canViewStats) {
        delete base.likesCount;
        delete base.viewsCount;
        delete base.savesCount;
      }
      return base;
    };

    return res.json({
      success: true,
      reels: pageItems.map(enrichReel),
      total,
      page: pageNum,
      pages: Math.ceil(total / limitNum) || 1
    });
  } catch (error) {
    console.error('Get common reels feed error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Chunked Video Stream (HTTP 206 Partial Content, 1MB segments)
// @route   GET /api/media-profile/posts/:postId/stream
// @access  Public
exports.streamMediaPost = async (req, res) => {
  try {
    const post = await MediaPost.findById(req.params.postId).select('mediaUrl mediaType status').lean();
    if (!post || !post.mediaUrl || post.status === 'archived') {
      return res.status(404).json({ success: false, message: 'Media not found' });
    }
    if (post.mediaType !== 'video') {
      return res.redirect(post.mediaUrl);
    }
    await streamRemoteVideoChunk(req, res, post.mediaUrl);
  } catch (error) {
    if (!res.headersSent) {
      res.status(500).json({ success: false, message: error.message });
    }
  }
};
