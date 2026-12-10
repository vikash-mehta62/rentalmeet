const express = require('express');
const router = express.Router();
const { protect, optionalAuth, authorize, checkOwnerPermission, resolveOwnerScope } = require('../middleware/auth');
const {
  getVenueMediaProfile,
  getVenuePosts,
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
  getOwnerMediaAnalytics,
  reportMediaPost,
  streamMediaPost
} = require('../controllers/mediaProfileController');

// Public / Semi-public (with optional auth for like/save status)
router.get('/posts/:postId/stream', streamMediaPost);
router.get('/venue/:idOrSku', optionalAuth, getVenueMediaProfile);
router.get('/venue/:idOrSku/posts', optionalAuth, getVenuePosts);
router.get('/venue/:idOrSku/followers', optionalAuth, getFollowersList);
router.get('/venue/:idOrSku/following', optionalAuth, getFollowingList);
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

// Owner-only endpoints
router.post('/posts', protect, authorize('owner'), checkOwnerPermission('mediaProfile'), resolveOwnerScope, createMediaPost);
router.get('/owner/analytics', protect, authorize('owner'), checkOwnerPermission('mediaProfile'), resolveOwnerScope, getOwnerMediaAnalytics);
router.get('/owner/followers', protect, authorize('owner'), checkOwnerPermission('mediaProfile'), resolveOwnerScope, getFollowersList);
router.get('/owner/following', protect, authorize('owner'), checkOwnerPermission('mediaProfile'), resolveOwnerScope, getFollowingList);

module.exports = router;
