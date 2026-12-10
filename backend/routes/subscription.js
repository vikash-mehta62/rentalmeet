const express = require('express');
const router = express.Router();
const { protect, authorize, checkOwnerPermission, resolveOwnerScope } = require('../middleware/auth');
const {
  getPlans,
  getOwnerSubscriptionStatus,
  getOwnerSubscriptionHistory,
  createSubscriptionOrder,
  verifySubscriptionPayment,
  createAutopaySubscription,
  verifyAutopaySubscription,
  cancelAutopaySubscription
} = require('../controllers/subscriptionController');

// Public: view all subscription plans
router.get('/plans', getPlans);

// Private (Owner + permitted owner_staff)
router.get('/my-status', protect, authorize('owner'), resolveOwnerScope, getOwnerSubscriptionStatus);
router.get('/my-history', protect, authorize('owner'), checkOwnerPermission('subscription'), resolveOwnerScope, getOwnerSubscriptionHistory);
router.post('/create-order', protect, authorize('owner'), checkOwnerPermission('subscription'), resolveOwnerScope, createSubscriptionOrder);
router.post('/verify', protect, authorize('owner'), checkOwnerPermission('subscription'), resolveOwnerScope, verifySubscriptionPayment);
router.post('/verify-payment', protect, authorize('owner'), checkOwnerPermission('subscription'), resolveOwnerScope, verifySubscriptionPayment);
router.post('/create-autopay', protect, authorize('owner'), checkOwnerPermission('subscription'), resolveOwnerScope, createAutopaySubscription);
router.post('/verify-autopay', protect, authorize('owner'), checkOwnerPermission('subscription'), resolveOwnerScope, verifyAutopaySubscription);
router.post('/cancel-autopay', protect, authorize('owner'), checkOwnerPermission('subscription'), resolveOwnerScope, cancelAutopaySubscription);

module.exports = router;
