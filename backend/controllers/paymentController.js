const Razorpay = require('razorpay');
const crypto = require('crypto');
const Booking = require('../models/Booking');
const ServiceBooking = require('../models/ServiceBooking');
const PaymentAttempt = require('../models/PaymentAttempt');
const Venue = require('../models/Venue');
const VendorService = require('../models/VendorService');
const PlatformSettings = require('../models/PlatformSettings');
const Coupon = require('../models/Coupon');
const User = require('../models/User');
const { calculateServiceConfirmationDeadline } = require('../utils/confirmationDeadline');
const { handleRefundWebhook, verifyWebhookSignature } = require('../utils/refundHelper');
const { checkVenueSlotAvailability, acquireVenueBookingHold, settleVenueBookingHold } = require('../utils/bookingAvailabilityHelper');
const { computeAuthoritativeVenueCheckout, getCapacityLimit } = require('../utils/venuePricing');
const { computeAuthoritativeServiceCheckout } = require('../utils/servicePricing');

const getHeaderValue = (req, headerName) => {
  const normalizedName = headerName.toLowerCase();
  const directValue = req.get?.(headerName) || req.headers?.[normalizedName] || req.headers?.[headerName];
  if (Array.isArray(directValue)) return directValue[0];
  if (directValue) return directValue;

  const rawHeaders = Array.isArray(req.rawHeaders) ? req.rawHeaders : [];
  for (let i = 0; i < rawHeaders.length; i += 2) {
    if (String(rawHeaders[i]).toLowerCase() === normalizedName) {
      return rawHeaders[i + 1];
    }
  }

  return undefined;
};

const getFirstHeaderValue = (req, headerNames) => {
  for (const headerName of headerNames) {
    const value = getHeaderValue(req, headerName);
    if (value) return value;
  }
  return undefined;
};

const getRazorpayHeaderNames = (req) => {
  const names = new Set();
  Object.keys(req.headers || {}).forEach((name) => {
    if (name.toLowerCase().includes('razorpay')) names.add(name);
  });

  const rawHeaders = Array.isArray(req.rawHeaders) ? req.rawHeaders : [];
  for (let i = 0; i < rawHeaders.length; i += 2) {
    const name = String(rawHeaders[i] || '');
    if (name.toLowerCase().includes('razorpay')) names.add(name);
  }

  return Array.from(names).sort();
};

// Create Razorpay Order
exports.createOrder = async (req, res) => {
  try {
    const { amount, bookingId, bookingType, targetTitle, targetId, bookingPayload } = req.body;
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount < 1) {
      return res.status(400).json({ success: false, message: 'Invalid payment amount' });
    }
    const isVenueCheckout = (bookingType || 'venue') === 'venue' && bookingPayload?.venue && bookingPayload?.bookingDate;
    const isServiceCheckout = bookingType === 'service' && bookingPayload?.serviceId;

    let preCheckDateKeys = null;
    const checkoutSpace = bookingPayload?.selectedSpace || bookingPayload?.priceBreakdown?.selectedSpace || null;
    if (isVenueCheckout) {
      const venueDoc = await Venue.findById(bookingPayload.venue);
      if (!venueDoc) {
        return res.status(404).json({ success: false, message: 'Venue not found' });
      }
      if (venueDoc.isBookingStopped) {
        return res.status(400).json({
          success: false,
          message: 'Online bookings are temporarily paused for this venue. Please contact support or try later.'
        });
      }
      const incomingGuests = Number(bookingPayload.customerDetails?.guestCount ?? bookingPayload.guestCount ?? bookingPayload.guests);
      const capacityLimit = getCapacityLimit(venueDoc.capacity);
      if (capacityLimit && Number.isFinite(incomingGuests) && incomingGuests > capacityLimit) {
        return res.status(400).json({
          success: false,
          code: 'CAPACITY_EXCEEDED',
          message: `Guest count (${incomingGuests}) cannot exceed maximum venue capacity (${capacityLimit}).`
        });
      }
      const avail = await checkVenueSlotAvailability({
        venueId: bookingPayload.venue,
        bookingDate: bookingPayload.bookingDate,
        endDate: bookingPayload.bookingType === 'fullday' ? bookingPayload.endDate : undefined,
        bookingType: bookingPayload.bookingType || 'fullday',
        startTime: bookingPayload.startTime || '',
        endTime: bookingPayload.endTime || '',
        selectedSpace: checkoutSpace,
        excludeUserIdForHold: req.user?._id || req.user?.id || null
      });
      if (!avail.available) {
        return res.status(409).json({
          success: false,
          code: avail.code || 'SLOT_UNAVAILABLE',
          message: avail.reason || 'Selected date/slot is no longer available.'
        });
      }
      preCheckDateKeys = avail.dateKeys;

      const settings = await PlatformSettings.getSettings();
      const { finalAmount } = await computeAuthoritativeVenueCheckout({
        venue: venueDoc,
        settings,
        body: bookingPayload,
        CouponModel: Coupon
      });
      const expectedPaise = Math.round(Number(finalAmount) * 100);
      const requestedPaise = Math.round(numericAmount * 100);
      if (requestedPaise + 100 < expectedPaise) {
        return res.status(400).json({
          success: false,
          code: 'AMOUNT_MISMATCH',
          expectedAmount: finalAmount,
          requestedAmount: numericAmount,
          message: `Payment amount verification failed: booking total is ₹${finalAmount.toLocaleString('en-IN')} but order requested ₹${numericAmount.toLocaleString('en-IN')}. Please refresh and try again.`
        });
      }
    } else if (isServiceCheckout) {
      const svcDoc = await VendorService.findById(bookingPayload.serviceId);
      if (!svcDoc) {
        return res.status(404).json({ success: false, message: 'Service not found' });
      }
      if (svcDoc.isBookingStopped) {
        return res.status(400).json({
          success: false,
          message: 'Online bookings are currently paused for this service. Please contact support or check back later.'
        });
      }
      const [settings, vendorUser] = await Promise.all([
        PlatformSettings.getSettings(),
        User.findById(svcDoc.vendor).select('gstNumber companyName businessInfo')
      ]);
      const { subtotal, finalTotal } = await computeAuthoritativeServiceCheckout({
        service: svcDoc,
        vendorUser,
        settings,
        body: bookingPayload,
        CouponModel: Coupon
      });
      if (svcDoc.minimumOrderPrice && subtotal > 0 && subtotal < svcDoc.minimumOrderPrice) {
        return res.status(400).json({
          success: false,
          message: `Minimum order amount for this service is ₹${svcDoc.minimumOrderPrice.toLocaleString('en-IN')}`
        });
      }
      const expectedPaise = Math.round(Number(finalTotal) * 100);
      const requestedPaise = Math.round(numericAmount * 100);
      if (requestedPaise + 100 < expectedPaise) {
        return res.status(400).json({
          success: false,
          code: 'AMOUNT_MISMATCH',
          expectedAmount: finalTotal,
          requestedAmount: numericAmount,
          message: `Payment amount verification failed: service total is ₹${finalTotal.toLocaleString('en-IN')} but order requested ₹${numericAmount.toLocaleString('en-IN')}. Please refresh and try again.`
        });
      }
    }

    const razorpay = new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
    const options = {
      amount: Math.round(amount * 100),
      currency: 'INR',
      receipt: `BK${Date.now().toString().slice(-10)}`,
      notes: { bookingId, bookingType: bookingType || 'venue' }
    };
    const order = await razorpay.orders.create(options);

    // Acquire 10-minute slot hold immediately after Razorpay order is created
    if (isVenueCheckout && preCheckDateKeys && (req.user?._id || req.user?.id)) {
      await acquireVenueBookingHold({
        venueId: bookingPayload.venue,
        userId: req.user._id || req.user.id,
        dateKeys: preCheckDateKeys,
        bookingType: bookingPayload.bookingType || 'fullday',
        startTime: bookingPayload.startTime || '',
        endTime: bookingPayload.endTime || '',
        selectedSpace: checkoutSpace,
        razorpayOrderId: order.id
      }).catch((holdErr) => {
        console.warn('[PAYMENT] Failed to acquire BookingHold:', holdErr.message);
      });
    }

    // Store amount on ServiceBooking for reference
    if (bookingType === 'service' && bookingId) {
      await ServiceBooking.findByIdAndUpdate(bookingId, { amount });
    }

    // Track initiated payment attempt for follow-up & webhook recovery
    let attemptId = null;
    try {
      const attempt = await PaymentAttempt.create({
        user: req.user?._id || req.user?.id || null,
        userSnapshot: {
          userId: req.user?.userId || '',
          name: req.user?.name || bookingPayload?.customerDetails?.name || bookingPayload?.customerInfo?.name || '',
          email: req.user?.email || bookingPayload?.customerDetails?.email || bookingPayload?.customerInfo?.email || '',
          phone: req.user?.phone || bookingPayload?.customerDetails?.phone || bookingPayload?.customerInfo?.phone || '',
          role: req.user?.role || ''
        },
        type: bookingType === 'service' ? 'service_booking' : 'venue_booking',
        status: 'initiated',
        targetTitle: targetTitle || (bookingType === 'service' ? 'Vendor Service Booking' : 'Venue Booking'),
        targetId: targetId ? String(targetId) : (bookingId ? String(bookingId) : ''),
        amount: Number(amount) || 0,
        currency: 'INR',
        razorpayOrderId: order.id,
        bookingId: bookingId || null,
        bookingPayload: bookingPayload || null
      });
      attemptId = attempt._id;
    } catch (trackErr) {
      console.warn('[PAYMENT] Failed to log PaymentAttempt:', trackErr.message);
    }

    res.json({ success: true, attemptId, order: { id: order.id, amount: order.amount, currency: order.currency } });
  } catch (error) {
    console.error('Create order error:', error);
    res.status(500).json({ success: false, message: 'Failed to create payment order', error: error.message });
  }
};

// Update Payment Attempt Status (cancelled / failed from frontend)
exports.updateAttemptStatus = async (req, res) => {
  try {
    const { attemptId, razorpayOrderId, razorpaySubscriptionId, status, failureReason } = req.body;
    if (!['failed', 'cancelled'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid status' });
    }

    const query = attemptId
      ? { _id: attemptId }
      : razorpayOrderId
      ? { razorpayOrderId }
      : razorpaySubscriptionId
      ? { razorpaySubscriptionId }
      : null;

    if (razorpayOrderId && (status === 'cancelled' || status === 'failed')) {
      await settleVenueBookingHold(razorpayOrderId);
    }

    if (!query) {
      return res.status(400).json({ success: false, message: 'Attempt identifier is required' });
    }

    const attempt = await PaymentAttempt.findOne(query);
    if (!attempt) {
      return res.json({ success: true, released: Boolean(razorpayOrderId), attempt: null });
    }

    // Never overwrite a paid attempt
    if (attempt.status === 'paid') {
      return res.json({ success: true, attempt });
    }

    attempt.status = status;
    if (failureReason) attempt.failureReason = String(failureReason).slice(0, 500);
    await attempt.save();

    if ((status === 'cancelled' || status === 'failed') && attempt.razorpayOrderId) {
      await settleVenueBookingHold(attempt.razorpayOrderId, 'released');
    }

    res.json({ success: true, attempt });
  } catch (error) {
    console.error('Update attempt status error:', error);
    res.status(500).json({ success: false, message: 'Failed to update attempt status' });
  }
};

// Verify Payment
exports.verifyPayment = async (req, res) => {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, bookingId, paidAmount, bookingType } = req.body;

    const sign = razorpay_order_id + '|' + razorpay_payment_id;
    const expectedSign = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET).update(sign.toString()).digest('hex');

    if (razorpay_signature !== expectedSign) {
      return res.status(400).json({ success: false, message: 'Invalid payment signature' });
    }

    // Handle ServiceBooking payment
    if (bookingType === 'service') {
      await PaymentAttempt.updateMany(
        { razorpayOrderId: razorpay_order_id },
        { $set: { status: 'paid', razorpayPaymentId: razorpay_payment_id } }
      ).catch(() => {});

      // New flow: verify payment first, create booking after verification
      if (!bookingId) {
        return res.json({
          success: true,
          message: 'Payment verified',
          payment: {
            razorpay_order_id,
            razorpay_payment_id,
            razorpay_signature
          }
        });
      }

      // Backward compatibility: old flow where booking existed before payment
      const booking = await ServiceBooking.findById(bookingId).populate('service');
      if (!booking) return res.status(404).json({ success: false, message: 'Service booking not found' });
      booking.paymentStatus = 'paid';
      booking.status = 'pending';
      const hours = booking.service?.confirmationHours || 3;
      booking.confirmationDeadline = calculateServiceConfirmationDeadline(booking.service, hours);
      booking.paymentDetails = { razorpay_order_id, razorpay_payment_id, razorpay_signature, paidAt: new Date() };
      await booking.save();
      return res.json({ success: true, message: 'Payment verified', booking });
    }

    // Handle venue Booking payment (existing logic)
    const booking = await Booking.findById(bookingId);
    if (!booking) return res.status(404).json({ success: false, message: 'Booking not found' });

    // Explicitly capture the payment so it can be refunded later if needed
    try {
      const razorpay = new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
      const payment = await razorpay.payments.fetch(razorpay_payment_id);
      console.log(`[PAYMENT] Payment status: ${payment.status} | captured: ${payment.captured}`);
      if (payment.status === 'authorized' && !payment.captured) {
        await razorpay.payments.capture(razorpay_payment_id, payment.amount, 'INR');
        console.log(`[PAYMENT] ✅ Payment captured: ${razorpay_payment_id}`);
      }
    } catch (captureErr) {
      // Non-fatal — log and continue. Payment may already be auto-captured.
      console.warn(`[PAYMENT] ⚠️  Capture attempt: ${captureErr.error?.description || captureErr.message}`);
    }

    if (!booking.paymentLedger) booking.paymentLedger = { transactions: [], adjustments: [] };
    if (!booking.paymentLedger.transactions) booking.paymentLedger.transactions = [];

    const txnAmount = paidAmount || booking.amount;
    const alreadyLogged = booking.paymentLedger.transactions.some((t) => t.txnId === razorpay_payment_id);
    if (!alreadyLogged) {
      booking.paymentLedger.transactions.push({
        txnId: razorpay_payment_id, type: 'payment', amount: txnAmount, status: 'completed',
        note: `Razorpay payment — Order: ${razorpay_order_id}`, date: new Date()
      });
    }

    const totalPaid = booking.paymentLedger.transactions
      .filter(t => ['payment', 'manual_payment'].includes(t.type) && t.status === 'completed')
      .reduce((s, t) => s + (t.amount || 0), 0);
    const totalRefunded = booking.paymentLedger.transactions
      .filter(t => ['refund', 'manual_refund'].includes(t.type) && t.status === 'completed')
      .reduce((s, t) => s + (t.amount || 0), 0);

    if (totalPaid - totalRefunded >= booking.amount) booking.paymentStatus = 'paid';
    booking.paymentDetails = { razorpay_order_id, razorpay_payment_id, razorpay_signature, paidAt: new Date() };
    await booking.save();
    await settleVenueBookingHold(razorpay_order_id, 'converted');

    await PaymentAttempt.updateMany(
      { razorpayOrderId: razorpay_order_id },
      { $set: { status: 'paid', razorpayPaymentId: razorpay_payment_id, createdRecordId: String(booking._id) } }
    ).catch(() => {});

    res.json({ success: true, message: 'Payment verified successfully', booking });
  } catch (error) {
    console.error('Verify payment error:', error);
    res.status(500).json({ success: false, message: 'Payment verification failed', error: error.message });
  }
};
exports.handleRazorpayWebhook = async (req, res) => {
  try {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!secret) {
      console.error('[RAZORPAY_WEBHOOK] RAZORPAY_WEBHOOK_SECRET is not configured');
      return res.status(500).json({ success: false, message: 'Webhook secret not configured' });
    }

    const signature = getFirstHeaderValue(req, ['x-razorpay-signature', 'x_razorpay_signature']);
    const eventId = getFirstHeaderValue(req, ['x-razorpay-event-id', 'x_razorpay_event_id']);
    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');

    if (!verifyWebhookSignature(rawBody, signature, secret)) {
      const expectedSignature = crypto
        .createHmac('sha256', secret)
        .update(rawBody)
        .digest('hex');
      console.warn('[RAZORPAY_WEBHOOK] Invalid webhook signature:', JSON.stringify({
        eventId,
        contentType: getHeaderValue(req, 'content-type'),
        hasSignature: Boolean(signature),
        signatureLength: signature ? String(signature).length : 0,
        expectedSignatureLength: expectedSignature.length,
        signaturePrefix: signature ? String(signature).slice(0, 8) : null,
        expectedSignaturePrefix: expectedSignature.slice(0, 8),
        razorpayHeaderNames: getRazorpayHeaderNames(req),
        rawBodyLength: rawBody.length,
        rawBodySha256: crypto.createHash('sha256').update(rawBody).digest('hex'),
        webhookSecretConfigured: Boolean(secret),
        webhookSecretLength: secret.length
      }));
      return res.status(400).json({ success: false, message: 'Invalid webhook signature' });
    }

    const payload = JSON.parse(rawBody.toString('utf8'));
    const refund = payload?.payload?.refund?.entity;
    const payment = payload?.payload?.payment?.entity;
    console.log('[RAZORPAY_WEBHOOK] Received webhook:', JSON.stringify({
      eventId,
      event: payload?.event,
      accountId: payload?.account_id,
      refund: refund ? {
        id: refund.id,
        paymentId: refund.payment_id,
        amount: refund.amount,
        status: refund.status,
        speedProcessed: refund.speed_processed,
        notes: refund.notes
      } : null,
      payment: payment ? {
        id: payment.id,
        orderId: payment.order_id,
        amount: payment.amount,
        status: payment.status,
        refundStatus: payment.refund_status
      } : null
    }, null, 2));
    if (process.env.RAZORPAY_WEBHOOK_DEBUG === 'true') {
      console.log('[RAZORPAY_WEBHOOK] Full payload:', JSON.stringify(payload, null, 2));
    }

    const result = await handleRefundWebhook(payload, eventId);

    // Handle Razorpay Recurring Subscription AutoPay Events
    const rzpSubEntity = payload?.payload?.subscription?.entity;
    const rzpPayEntity = payload?.payload?.payment?.entity;
    if (payload?.event === 'subscription.charged' && rzpSubEntity?.id) {
      try {
        const Subscription = require('../models/Subscription');
        const existingForPayment = rzpPayEntity?.id
          ? await Subscription.findOne({ 'paymentDetails.razorpay_payment_id': rzpPayEntity.id })
          : null;

        if (!existingForPayment) {
          const prevSub = await Subscription.findOne({ razorpaySubscriptionId: rzpSubEntity.id }).sort({ createdAt: -1 });
          if (prevSub) {
            const now = new Date();
            const durationDays = prevSub.billingCycle === 'annual' ? 365 : 30;
            const expiryDate = new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000);
            await Subscription.updateMany(
              { owner: prevSub.owner, status: 'active' },
              { $set: { status: 'expired' } }
            );
            const renewedSub = await Subscription.create({
              owner: prevSub.owner,
              subscriptionId: `SUB-RENEW-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`,
              plan: prevSub.plan,
              customVenuesCount: prevSub.customVenuesCount,
              billingCycle: prevSub.billingCycle,
              amount: prevSub.amount,
              taxAmount: prevSub.taxAmount,
              totalAmount: prevSub.totalAmount,
              status: 'active',
              startDate: now,
              expiryDate,
              paymentDetails: {
                razorpay_payment_id: rzpPayEntity?.id || null,
                paidAt: now
              },
              paymentStatus: 'paid',
              source: 'razorpay',
              autoRenew: true,
              razorpaySubscriptionId: rzpSubEntity.id,
              razorpayPlanId: prevSub.razorpayPlanId,
              autopayStatus: 'active'
            });
            await PaymentAttempt.updateMany(
              { razorpaySubscriptionId: rzpSubEntity.id },
              {
                $set: {
                  status: 'paid',
                  razorpayPaymentId: rzpPayEntity?.id || '',
                  createdRecordId: String(renewedSub._id)
                }
              }
            ).catch(() => {});
          } else {
            // Initial AutoPay payment where user refreshed before verifyAutopaySubscription ran
            const attempt = await PaymentAttempt.findOne({ razorpaySubscriptionId: rzpSubEntity.id }).sort({ createdAt: -1 });
            if (attempt?.bookingPayload?.ownerId) {
              const bp = attempt.bookingPayload;
              const now = new Date();
              const durationDays = bp.billingCycle === 'annual' ? 365 : 30;
              const expiryDate = new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000);
              await Subscription.updateMany(
                { owner: bp.ownerId, status: 'active' },
                { $set: { status: 'expired' } }
              );
              const recoveredSub = await Subscription.create({
                owner: bp.ownerId,
                subscriptionId: `SUB-WH-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`,
                plan: bp.plan,
                customVenuesCount: bp.customVenuesCount || null,
                billingCycle: bp.billingCycle || 'monthly',
                amount: bp.basePrice || 0,
                taxAmount: bp.taxAmount || 0,
                totalAmount: bp.totalAmount || attempt.amount || 0,
                status: 'active',
                startDate: now,
                expiryDate,
                paymentDetails: {
                  razorpay_payment_id: rzpPayEntity?.id || null,
                  paidAt: now
                },
                paymentStatus: 'paid',
                source: 'razorpay',
                autoRenew: true,
                razorpaySubscriptionId: rzpSubEntity.id,
                razorpayPlanId: bp.razorpayPlanId || null,
                autopayStatus: 'active'
              });
              attempt.status = 'paid';
              attempt.razorpayPaymentId = rzpPayEntity?.id || '';
              attempt.recoveredViaWebhook = true;
              attempt.createdRecordId = String(recoveredSub._id);
              await attempt.save();
            }
          }
        }
      } catch (subErr) {
        console.error('[RAZORPAY_WEBHOOK] subscription.charged error:', subErr);
      }
    } else if (['subscription.cancelled', 'subscription.halted'].includes(payload?.event) && rzpSubEntity?.id) {
      try {
        const Subscription = require('../models/Subscription');
        await Subscription.updateMany(
          { razorpaySubscriptionId: rzpSubEntity.id, status: 'active' },
          {
            $set: {
              autoRenew: false,
              autopayStatus: payload.event === 'subscription.halted' ? 'halted' : 'cancelled'
            }
          }
        );
      } catch (subErr) {
        console.error('[RAZORPAY_WEBHOOK] subscription status error:', subErr);
      }
    } else if (['payment.captured', 'order.paid'].includes(payload?.event) && rzpPayEntity?.id && rzpPayEntity?.order_id) {
      // Recover one-time Subscription, Venue Booking, or Service Booking if user refreshed/closed browser after paying
      try {
        const attempt = await PaymentAttempt.findOne({ razorpayOrderId: rzpPayEntity.order_id });
        if (attempt && attempt.status !== 'paid') {
          if (attempt.type === 'subscription' && attempt.bookingPayload?.ownerId) {
            const Subscription = require('../models/Subscription');
            const existingSub = await Subscription.findOne({ 'paymentDetails.razorpay_payment_id': rzpPayEntity.id });
            if (!existingSub) {
              const bp = attempt.bookingPayload;
              const now = new Date();
              const durationDays = bp.billingCycle === 'annual' ? 365 : 30;
              const expiryDate = new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000);
              await Subscription.updateMany(
                { owner: bp.ownerId, status: 'active' },
                { $set: { status: 'expired' } }
              );
              const recoveredSub = await Subscription.create({
                owner: bp.ownerId,
                subscriptionId: `SUB-WH-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`,
                plan: bp.plan,
                customVenuesCount: bp.customVenuesCount || null,
                billingCycle: bp.billingCycle || 'monthly',
                amount: bp.basePrice || 0,
                taxAmount: bp.taxAmount || 0,
                totalAmount: bp.totalAmount || attempt.amount || 0,
                status: 'active',
                startDate: now,
                expiryDate,
                paymentDetails: {
                  razorpay_order_id: rzpPayEntity.order_id,
                  razorpay_payment_id: rzpPayEntity.id,
                  paidAt: now
                },
                paymentStatus: 'paid',
                source: 'razorpay'
              });
              attempt.createdRecordId = String(recoveredSub._id);
              attempt.recoveredViaWebhook = true;
            } else {
              attempt.createdRecordId = String(existingSub._id);
            }
          } else if (attempt.type === 'venue_booking') {
            const existingBooking = await Booking.findOne({
              $or: [
                { 'paymentDetails.razorpay_payment_id': rzpPayEntity.id },
                { 'paymentDetails.razorpay_order_id': rzpPayEntity.order_id }
              ]
            });
            if (!existingBooking && attempt.bookingId) {
              const b = await Booking.findById(attempt.bookingId);
              if (b && b.paymentStatus !== 'paid') {
                if (!b.paymentLedger) b.paymentLedger = { transactions: [], adjustments: [] };
                if (!b.paymentLedger.transactions) b.paymentLedger.transactions = [];
                if (!b.paymentLedger.transactions.some((t) => t.txnId === rzpPayEntity.id)) {
                  b.paymentLedger.transactions.push({
                    txnId: rzpPayEntity.id,
                    type: 'payment',
                    amount: attempt.amount || b.amount,
                    status: 'completed',
                    note: `Webhook recovered — Order: ${rzpPayEntity.order_id}`,
                    date: new Date()
                  });
                }
                b.paymentStatus = 'paid';
                b.paymentDetails = {
                  razorpay_order_id: rzpPayEntity.order_id,
                  razorpay_payment_id: rzpPayEntity.id,
                  paidAt: new Date()
                };
                await b.save();
                attempt.createdRecordId = String(b._id);
                attempt.recoveredViaWebhook = true;
              }
            } else if (!existingBooking && attempt.bookingPayload?.venue && attempt.user) {
              const bp = attempt.bookingPayload;
              const { buildBookingDateSequence, calculateVenueOwnerPayout } = require('../utils/venuePricing');
              const resolvedDateSeq = buildBookingDateSequence(
                bp.bookingDate,
                bp.bookingType === 'fullday' ? bp.endDate : undefined,
                bp.bookingType
              );
              const recoveredAmt = attempt.amount || bp.amount;
              const recoveredPayout = bp.priceBreakdown
                ? calculateVenueOwnerPayout({ amount: recoveredAmt, priceBreakdown: bp.priceBreakdown })
                : recoveredAmt;
              const bookingNumber = `BK-WH-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
              const recoveredBooking = await Booking.create({
                bookingNumber,
                venue: bp.venue,
                customer: attempt.user,
                bookingDate: bp.bookingDate,
                endDate: bp.bookingType === 'fullday' && bp.endDate ? bp.endDate : bp.bookingDate,
                daysCount: bp.bookingType === 'fullday' ? resolvedDateSeq.daysCount : 1,
                bookedDateKeys: resolvedDateSeq.dateKeys,
                startTime: bp.startTime,
                endTime: bp.endTime,
                bookingType: bp.bookingType,
                amount: recoveredAmt,
                ownerEarnings: recoveredPayout,
                selectedAmenities: bp.selectedAmenities || { basic: [], beverages: [], refreshmentFood: [], lunchThalis: [], additional: [] },
                priceBreakdown: bp.priceBreakdown || { total: recoveredAmt },
                customerDetails: bp.customerDetails || attempt.userSnapshot,
                paymentStatus: 'paid',
                paymentDetails: {
                  razorpay_order_id: rzpPayEntity.order_id,
                  razorpay_payment_id: rzpPayEntity.id,
                  paidAt: new Date()
                },
                paymentLedger: {
                  totalDue: recoveredAmt,
                  totalPaid: recoveredAmt,
                  amountDue: 0,
                  refundDue: 0,
                  transactions: [{
                    txnId: rzpPayEntity.id,
                    type: 'payment',
                    amount: recoveredAmt,
                    status: 'completed',
                    note: `Webhook recovered — Order: ${rzpPayEntity.order_id}`,
                    date: new Date()
                  }],
                  adjustments: []
                }
              });
              attempt.createdRecordId = String(recoveredBooking._id);
              attempt.recoveredViaWebhook = true;
            }
            await settleVenueBookingHold(rzpPayEntity.order_id, 'converted');
          } else if (attempt.type === 'service_booking') {
            const existingSb = await ServiceBooking.findOne({ 'paymentDetails.razorpay_payment_id': rzpPayEntity.id });
            if (!existingSb && attempt.bookingId) {
              const sb = await ServiceBooking.findById(attempt.bookingId);
              if (sb && sb.paymentStatus !== 'paid') {
                sb.paymentStatus = 'paid';
                sb.status = 'pending';
                sb.paymentDetails = {
                  razorpay_order_id: rzpPayEntity.order_id,
                  razorpay_payment_id: rzpPayEntity.id,
                  paidAt: new Date()
                };
                await sb.save();
                attempt.createdRecordId = String(sb._id);
                attempt.recoveredViaWebhook = true;
              }
            } else if (!existingSb && attempt.bookingPayload?.service) {
              const bp = attempt.bookingPayload;
              const recoveredSb = await ServiceBooking.create({
                ...bp,
                user: attempt.user || bp.user || null,
                paymentStatus: 'paid',
                status: 'pending',
                amount: attempt.amount || bp.amount,
                paymentDetails: {
                  razorpay_order_id: rzpPayEntity.order_id,
                  razorpay_payment_id: rzpPayEntity.id,
                  paidAt: new Date()
                }
              });
              attempt.createdRecordId = String(recoveredSb._id);
              attempt.recoveredViaWebhook = true;
            }
          }

          attempt.status = 'paid';
          attempt.razorpayPaymentId = rzpPayEntity.id;
          await attempt.save();
        }
      } catch (whErr) {
        console.error('[RAZORPAY_WEBHOOK] payment recovery error:', whErr);
      }
    } else if (payload?.event === 'payment.failed' && rzpPayEntity?.order_id) {
      await settleVenueBookingHold(rzpPayEntity.order_id, 'released');
      await PaymentAttempt.updateMany(
        { razorpayOrderId: rzpPayEntity.order_id, status: { $ne: 'paid' } },
        {
          $set: {
            status: 'failed',
            razorpayPaymentId: rzpPayEntity.id || '',
            failureReason: rzpPayEntity.error_description || rzpPayEntity.error_reason || 'Payment failed'
          }
        }
      ).catch(() => {});
    }

    return res.status(200).json({ success: true, ...result });
  } catch (error) {
    console.error('[RAZORPAY_WEBHOOK] Error:', error);
    return res.status(500).json({ success: false, message: 'Webhook processing failed' });
  }
};
