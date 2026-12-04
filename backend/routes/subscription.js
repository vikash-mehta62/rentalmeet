const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/auth');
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

// Private (Owner only)
router.get('/my-status', protect, authorize('owner'), getOwnerSubscriptionStatus);
router.get('/my-history', protect, authorize('owner'), getOwnerSubscriptionHistory);
router.post('/create-order', protect, authorize('owner'), createSubscriptionOrder);
router.post('/verify', protect, authorize('owner'), verifySubscriptionPayment);
router.post('/verify-payment', protect, authorize('owner'), verifySubscriptionPayment);
router.post('/create-autopay', protect, authorize('owner'), createAutopaySubscription);
router.post('/verify-autopay', protect, authorize('owner'), verifyAutopaySubscription);
router.post('/cancel-autopay', protect, authorize('owner'), cancelAutopaySubscription);

module.exports = router;
