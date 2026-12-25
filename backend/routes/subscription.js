const express = require('express');
const router = express.Router();
const {
  protect,
  authorize,
  checkOwnerPermission,
  resolveOwnerScope,
  checkVendorPermission,
  resolveVendorScope
} = require('../middleware/auth');
const {
  getPlans,
  getOwnerSubscriptionStatus,
  getOwnerSubscriptionHistory,
  createSubscriptionOrder,
  verifySubscriptionPayment,
  createAutopaySubscription,
  verifyAutopaySubscription,
  cancelAutopaySubscription,
  validateSubscriptionCoupon
} = require('../controllers/subscriptionController');

const resolveSubscriberScope = (req, res, next) => {
  if (req.user?.role === 'vendor' || req.user?.role === 'vendor_staff') {
    return resolveVendorScope(req, res, next);
  }
  return resolveOwnerScope(req, res, next);
};

const checkSubscriberPermission = (req, res, next) => {
  if (req.user?.role === 'vendor' || req.user?.role === 'vendor_staff') {
    return checkVendorPermission('subscription')(req, res, next);
  }
  return checkOwnerPermission('subscription')(req, res, next);
};

// Public: view all 5-tier subscription plans
router.get('/plans', getPlans);

// Private (Owner/owner_staff OR Vendor/vendor_staff)
router.get('/my-status', protect, authorize('owner', 'owner_staff', 'vendor', 'vendor_staff'), resolveSubscriberScope, getOwnerSubscriptionStatus);
router.get('/my-history', protect, authorize('owner', 'owner_staff', 'vendor', 'vendor_staff'), checkSubscriberPermission, resolveSubscriberScope, getOwnerSubscriptionHistory);
router.post('/validate-coupon', protect, authorize('owner', 'owner_staff', 'vendor', 'vendor_staff'), checkSubscriberPermission, resolveSubscriberScope, validateSubscriptionCoupon);
router.post('/create-order', protect, authorize('owner', 'owner_staff', 'vendor', 'vendor_staff'), checkSubscriberPermission, resolveSubscriberScope, createSubscriptionOrder);
router.post('/verify', protect, authorize('owner', 'owner_staff', 'vendor', 'vendor_staff'), checkSubscriberPermission, resolveSubscriberScope, verifySubscriptionPayment);
router.post('/verify-payment', protect, authorize('owner', 'owner_staff', 'vendor', 'vendor_staff'), checkSubscriberPermission, resolveSubscriberScope, verifySubscriptionPayment);
router.post('/create-autopay', protect, authorize('owner', 'owner_staff', 'vendor', 'vendor_staff'), checkSubscriberPermission, resolveSubscriberScope, createAutopaySubscription);
router.post('/verify-autopay', protect, authorize('owner', 'owner_staff', 'vendor', 'vendor_staff'), checkSubscriberPermission, resolveSubscriberScope, verifyAutopaySubscription);
router.post('/cancel-autopay', protect, authorize('owner', 'owner_staff', 'vendor', 'vendor_staff'), checkSubscriberPermission, resolveSubscriberScope, cancelAutopaySubscription);

module.exports = router;
