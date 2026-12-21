const express = require('express');
const router = express.Router();
const {
  protect,
  optionalAuth,
  authorize,
  checkOwnerPermission,
  resolveOwnerScope,
  checkVendorPermission,
  resolveVendorScope
} = require('../middleware/auth');
const {
  getVenueMediaProfile,
  getVenuePosts,
  getServiceMediaProfile,
  getServicePosts,
  updateServiceBio,
  createMediaPost,
  toggleLikePost,
  addComment,
  addCommentReply,
  toggleCommentLike,
  toggleReplyLike,
  getFollowersList,
  getFollowingList,
  toggleSavePost,
  recordPostView,
  toggleFollowVenue,
  toggleFollowService,
  getOwnerMediaAnalytics,
  reportMediaPost,
  streamMediaPost,
  getCommonReelsFeed
} = require('../controllers/mediaProfileController');

const checkMediaPerm = (req, res, next) => {
  if (req.user?.role === 'vendor' || req.user?.role === 'vendor_staff') {
    return checkVendorPermission('mediaProfile')(req, res, next);
  }
  return checkOwnerPermission('mediaProfile')(req, res, next);
};

const resolveMediaScope = (req, res, next) => {
  if (req.user?.role === 'vendor' || req.user?.role === 'vendor_staff') {
    return resolveVendorScope(req, res, next);
  }
  return resolveOwnerScope(req, res, next);
};

// Public / Semi-public (with optional auth for like/save status)
router.get('/reels', optionalAuth, getCommonReelsFeed);
router.get('/posts/:postId/stream', streamMediaPost);
router.get('/venue/:idOrSku', optionalAuth, getVenueMediaProfile);
router.get('/venue/:idOrSku/posts', optionalAuth, getVenuePosts);
router.get('/venue/:idOrSku/followers', optionalAuth, getFollowersList);
router.get('/venue/:idOrSku/following', optionalAuth, getFollowingList);
router.get('/service/:idOrSlug', optionalAuth, getServiceMediaProfile);
router.get('/service/:idOrSlug/posts', optionalAuth, getServicePosts);
router.post('/posts/:postId/view', optionalAuth, recordPostView);
router.post('/posts/:postId/report', optionalAuth, reportMediaPost);

// Interaction endpoints (Logged-in users / customers / owners)
router.post('/posts/:postId/like', protect, toggleLikePost);
router.post('/posts/:postId/comment', protect, addComment);
router.post('/posts/:postId/comments/:commentId/reply', protect, addCommentReply);
router.post('/posts/:postId/comments/:commentId/like', protect, toggleCommentLike);
router.post('/posts/:postId/comments/:commentId/replies/:replyId/like', protect, toggleReplyLike);
router.post('/posts/:postId/save', protect, toggleSavePost);
router.post('/venue/:venueId/follow', protect, toggleFollowVenue);
router.post('/service/:serviceId/follow', protect, toggleFollowService);

// Owner & Vendor endpoints
router.post('/posts', protect, authorize('owner', 'owner_staff', 'vendor', 'vendor_staff'), checkMediaPerm, resolveMediaScope, createMediaPost);
router.put('/service/:idOrSlug/bio', protect, authorize('vendor', 'vendor_staff'), checkMediaPerm, resolveMediaScope, updateServiceBio);
router.get('/owner/analytics', protect, authorize('owner', 'owner_staff', 'vendor', 'vendor_staff'), checkMediaPerm, resolveMediaScope, getOwnerMediaAnalytics);
router.get('/owner/followers', protect, authorize('owner', 'owner_staff', 'vendor', 'vendor_staff'), checkMediaPerm, resolveMediaScope, getFollowersList);
router.get('/owner/following', protect, authorize('owner', 'owner_staff', 'vendor', 'vendor_staff'), checkMediaPerm, resolveMediaScope, getFollowingList);
router.get('/vendor/analytics', protect, authorize('vendor', 'vendor_staff'), checkMediaPerm, resolveMediaScope, getOwnerMediaAnalytics);

module.exports = router;
