const express = require('express');
const {
  getNotifications,
  markAsRead,
  markAllAsRead,
  registerDeviceToken,
  logoutDeviceToken,
  getAdminCounts,
  sendManualNotification,
  getManualHistory,
  getPushHistory,
  getTopics,
  createTopic,
  deleteTopic,
  getTopicSubscribers,
  subscribeToTopic,
  unsubscribeFromTopic
} = require('../controllers/notificationController');
const { protect, authorize, checkPermission } = require('../middleware/auth');

const router = express.Router();

// Public Routes (Optional authentication/Guest support)
router.post('/register-device', registerDeviceToken);
router.post('/device/logout', logoutDeviceToken);

// User-Protected Routes (In-App notifications)
router.get('/', protect, getNotifications);
router.put('/read-all', protect, markAllAsRead);
router.put('/:id/read', protect, markAsRead);

// Admin/Subadmin-Protected Routes
router.get('/admin/counts', protect, authorize('admin'), checkPermission('notifications'), getAdminCounts);
router.post('/send-manual', protect, authorize('admin'), checkPermission('notifications'), sendManualNotification);
router.get('/manual-history', protect, authorize('admin'), checkPermission('notifications'), getManualHistory);
router.get('/history', protect, authorize('admin'), checkPermission('notifications'), getPushHistory);

// Topics Management (Admin/Subadmin)
router.get('/topics', protect, authorize('admin'), checkPermission('notifications'), getTopics);
router.post('/topics', protect, authorize('admin'), checkPermission('notifications'), createTopic);
router.delete('/topics/:id', protect, authorize('admin'), checkPermission('notifications'), deleteTopic);
router.get('/topics/:slug/subscribers', protect, authorize('admin'), checkPermission('notifications'), getTopicSubscribers);
router.post('/topics/:slug/subscribe', protect, authorize('admin'), checkPermission('notifications'), subscribeToTopic);
router.post('/topics/:slug/unsubscribe', protect, authorize('admin'), checkPermission('notifications'), unsubscribeFromTopic);

module.exports = router;
