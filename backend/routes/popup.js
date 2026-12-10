const express = require('express');
const {
  getPublicPopup,
  getAdminPopup,
  saveAdminPopup,
  deleteAdminPopup
} = require('../controllers/popupController');
const { protect, authorize, checkPermission } = require('../middleware/auth');
const { upload } = require('../middleware/upload');

const router = express.Router();

// Public route for Home page
router.get('/', getPublicPopup);

// Admin routes
router.get('/admin', protect, authorize('admin', 'subadmin'), checkPermission('authImages'), getAdminPopup);
router.post('/admin', protect, authorize('admin', 'subadmin'), checkPermission('authImages'), upload.single('image'), saveAdminPopup);
router.delete('/admin', protect, authorize('admin', 'subadmin'), checkPermission('authImages'), deleteAdminPopup);

module.exports = router;
