const cron = require('node-cron');
const Razorpay = require('razorpay');
const Booking = require('../models/Booking');
const User = require('../models/User');
const {
  calculateVenueConfirmationDeadline,
  calculateServiceConfirmationDeadline
} = require('./confirmationDeadline');
const { normalizeRefundAttempt } = require('./refundHelper');
const { sendBookingNotifications } = require('./bookingNotificationHelper');
const Subscription = require('../models/Subscription');
const ServiceBooking = require('../models/ServiceBooking');
const Notification = require('../models/Notification');
const {
  sendSubscriptionExpiryReminderEmail,
  sendUpcomingEventReminderEmail
} = require('./emailService');

/**
 * Process refund via Razorpay — refund goes back to original payment source
 * (UPI → UPI, card → card, netbanking → bank account, wallet → wallet)
 * Razorpay handles routing automatically via payment_id
 */
const getRefundableAmount = (booking) => {
  const candidates = [
    booking.paymentLedger?.totalPaid,
    booking.amount,
    booking.pricing?.total
  ].map(Number).filter((amount) => Number.isFinite(amount) && amount > 0);

  return candidates[0] || 0;
};

const processRefund = async (booking, options = {}) => {
  if (!booking.paymentDetails?.razorpay_payment_id) {
    console.log(`[CRON-REFUND] ⚠️  No payment ID for booking ${booking.bookingNumber}`);
    return { success: false, reason: 'No Razorpay payment ID found' };
  }

  const refundAmt = Number(options.refundAmount ?? getRefundableAmount(booking));
  const refundReason = options.reason || 'Auto-cancel: confirmation timeout';

  if (!refundAmt || refundAmt <= 0) {
    console.log(`[CRON-REFUND] ⏭️  No refundable amount for booking ${booking.bookingNumber}`);
    return { success: false, reason: 'No refundable amount' };
  }

  console.log(`[CRON-REFUND] 🔄 Processing refund for ${booking.bookingNumber}`);
  console.log(`[CRON-REFUND] Payment ID : ${booking.paymentDetails.razorpay_payment_id}`);
  console.log(`[CRON-REFUND] Amount     : ₹${refundAmt} (${Math.round(refundAmt * 100)} paise)`);
  console.log(`[CRON-REFUND] Reason     : ${refundReason}`);
  console.log(`[CRON-REFUND] RZP Key    : ${process.env.RAZORPAY_KEY_ID}`);

  try {
    const razorpay = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID,
      key_secret: process.env.RAZORPAY_KEY_SECRET
    });

    const refund = await razorpay.payments.refund(
      booking.paymentDetails.razorpay_payment_id,
      {
        amount: Math.round(refundAmt * 100),
        speed: 'normal',
        notes: {
          bookingNumber: booking.bookingNumber,
          reason: refundReason,
          refundAmount: refundAmt
        }
      }
    );

    console.log(`[CRON-REFUND] ✅ Success — refund ID: ${refund.id} | speed: ${refund.speed}`);
    return { success: true, ...normalizeRefundAttempt(refund, refundReason), speed: refund.speed };
  } catch (err) {
    console.error(`[CRON-REFUND] ❌ Failed for ${booking.bookingNumber}:`);
    console.error(`[CRON-REFUND]    Code   : ${err.error?.code || err.statusCode || 'N/A'}`);
    console.error(`[CRON-REFUND]    Message: ${err.error?.description || err.message}`);
    return { success: false, reason: err.error?.description || err.message };
  }
};

/**
 * Runs every minute — auto-cancel pending bookings past their confirmation deadline
 * and trigger full refund to original payment source
 */
const startAutoCancelCron = () => {
  cron.schedule('* * * * *', async () => {
    try {
      const now = new Date();

      const expiredBookings = await Booking.find({
        status: 'pending',
        confirmationDeadline: { $lte: now }
      })
      .populate({
        path: 'venue',
        select: 'businessName availability owner',
        populate: { path: 'owner', select: 'name email phone' }
      })
      .populate('customer', 'name email phone');

      if (expiredBookings.length > 0) {
        console.log(`[CRON] ${expiredBookings.length} expired booking(s) to auto-cancel`);

        for (const booking of expiredBookings) {
          if (booking.createdAt) {
            const workingHoursDeadline = calculateVenueConfirmationDeadline(
              booking.venue?.availability,
              booking.venue?.availability?.confirmationHours,
              booking.createdAt
            );

            if (
              workingHoursDeadline > now &&
              (!booking.confirmationDeadline || workingHoursDeadline > booking.confirmationDeadline)
            ) {
              booking.confirmationDeadline = workingHoursDeadline;
              await booking.save();
              console.log(`[CRON] Extended ${booking.bookingNumber} to working-hour deadline ${workingHoursDeadline.toISOString()}`);
              continue;
            }
          }

          const refundAmount = booking.paymentStatus === 'paid' ? getRefundableAmount(booking) : 0;
          const refundPolicy = 'Full refund - auto-cancel: owner confirmation timeout';
          let refundResult = { success: false, reason: 'Payment not completed' };

          if (booking.paymentStatus === 'paid' && refundAmount > 0) {
            refundResult = await processRefund(booking, { refundAmount, reason: refundPolicy });
          }
          // If paymentStatus is 'pending' — no money was captured, nothing to refund

          booking.status = 'cancelled';
          booking.cancellationReason = 'Auto-cancelled: owner did not confirm within the required time';
          booking.cancelledByRole = 'system';
          booking.cancellationType = 'auto';
          booking.refundDetails = {
            refundAmount,
            refundStatus: booking.paymentStatus !== 'paid'
              ? 'pending'
              : refundResult.success ? refundResult.refundStatus : 'failed',
            refundId: refundResult.refundId || null,
            refundedAt: refundResult.success ? refundResult.refundedAt : null,
            refundReason: refundPolicy
          };

          if (booking.paymentStatus === 'paid' && refundResult.success && refundResult.refundStatus === 'processed') {
            booking.paymentStatus = 'refunded';
          }

          if (refundResult.success) {
            if (!booking.paymentLedger) booking.paymentLedger = { transactions: [], adjustments: [] };
            if (!booking.paymentLedger.transactions) booking.paymentLedger.transactions = [];
            const existingRefundTxn = booking.paymentLedger.transactions.find((txn) => txn.txnId === refundResult.refundId);
            if (existingRefundTxn) {
              existingRefundTxn.status = refundResult.ledgerStatus;
              existingRefundTxn.amount = refundAmount;
              existingRefundTxn.note = refundPolicy;
            } else {
              booking.paymentLedger.transactions.push({
                txnId: refundResult.refundId,
                type: 'refund',
                amount: refundAmount,
                status: refundResult.ledgerStatus,
                note: refundPolicy,
                date: new Date()
              });
            }
          }
          // If refund failed, keep paymentStatus = 'paid' so admin can retry manually

          await booking.save();

          try {
            await sendBookingNotifications(booking, 'cancelled', { bookingType: 'venue' });
          } catch (notifyErr) {
            console.error('[CRON] Failed to send venue auto-cancel notifications:', notifyErr.message);
          }

          console.log(
            `[CRON] Cancelled ${booking.bookingNumber} | ` +
            `Payment: ${booking.paymentStatus} | ` +
            `RefundAmount: ₹${refundAmount} | ` +
            `Refund: ${refundResult.success ? refundResult.refundId : refundResult.reason}`
          );
        }
      }

      const ServiceBooking = require('../models/ServiceBooking');
      const expiredServices = await ServiceBooking.find({
        status: 'pending',
        confirmationDeadline: { $lte: now }
      })
      .populate('service', 'title availability confirmationHours')
      .populate('vendor', 'name email phone companyName')
      .populate('customer', 'name email phone');

      if (expiredServices.length > 0) {
        console.log(`[CRON] ${expiredServices.length} expired service booking(s) to auto-cancel`);

        for (const booking of expiredServices) {
          const deadlineBase = booking.paymentDetails?.paidAt || booking.createdAt;
          if (deadlineBase) {
            const workingHoursDeadline = calculateServiceConfirmationDeadline(
              booking.service,
              booking.service?.confirmationHours,
              deadlineBase
            );

            if (
              workingHoursDeadline > now &&
              (!booking.confirmationDeadline || workingHoursDeadline > booking.confirmationDeadline)
            ) {
              booking.confirmationDeadline = workingHoursDeadline;
              await booking.save();
              console.log(`[CRON] Extended Service Booking ${booking.bookingNumber} to working-hour deadline ${workingHoursDeadline.toISOString()}`);
              continue;
            }
          }

          const refundAmount = booking.paymentStatus === 'paid' ? getRefundableAmount(booking) : 0;
          const refundPolicy = 'Full refund - auto-cancel: vendor confirmation timeout';
          let refundResult = { success: false, reason: 'Payment not completed' };

          if (booking.paymentStatus === 'paid' && refundAmount > 0) {
            refundResult = await processRefund(booking, { refundAmount, reason: refundPolicy });
          }

          booking.status = 'cancelled';
          booking.cancellationReason = 'Auto-cancelled: vendor did not confirm within the required time';
          booking.cancelledByRole = 'system';
          booking.cancellationType = 'auto';
          booking.refundDetails = {
            refundAmount,
            refundStatus: booking.paymentStatus !== 'paid'
              ? 'pending'
              : refundResult.success ? refundResult.refundStatus : 'failed',
            refundId: refundResult.refundId || null,
            refundedAt: refundResult.success ? refundResult.refundedAt : null,
            refundReason: refundPolicy
          };

          if (booking.paymentStatus === 'paid' && refundResult.success && refundResult.refundStatus === 'processed') {
            booking.paymentStatus = 'refunded';
          }

          await booking.save();

          try {
            await sendBookingNotifications(booking, 'cancelled', { bookingType: 'service' });
          } catch (notifyErr) {
            console.error('[CRON] Failed to send service auto-cancel notifications:', notifyErr.message);
          }

          console.log(
            `[CRON] Cancelled Service Booking ${booking.bookingNumber} | ` +
            `Payment: ${booking.paymentStatus} | ` +
            `RefundAmount: ₹${refundAmount} | ` +
            `Refund: ${refundResult.success ? refundResult.refundId : refundResult.reason}`
          );
        }
      }
    } catch (err) {
      console.error('[CRON] Auto-cancel cron error:', err.message);
    }
  });

  console.log('[CRON] Auto-cancel cron started (every minute)');
};

/**
 * Runs daily at midnight — permanently delete accounts soft-deleted 30+ days ago
 */
const startAutoDeleteCron = () => {
  cron.schedule('0 0 * * *', async () => {
    try {
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - 30);

      const result = await User.deleteMany({
        isDeleted: true,
        deletedAt: { $lte: cutoff }
      });

      if (result.deletedCount > 0) {
        console.log(`[CRON] Permanently deleted ${result.deletedCount} user account(s) (30-day rule)`);
      }
    } catch (err) {
      console.error('[CRON] Auto-delete cron error:', err.message);
    }
  }, { timezone: 'Asia/Kolkata' });
  console.log('[CRON] Auto-delete cron started (daily midnight IST)');
};

/**
 * Subscription Expiry & Renewal Reminders (7d / 3d / 1d / 0d expired)
 * Exported directly for testability + invoked by 6-hourly cron.
 */
const runSubscriptionExpiryReminders = async () => {
  const now = new Date();
  const activeSubs = await Subscription.find({
    status: 'active',
    plan: { $ne: 'starter' },
    expiryDate: { $ne: null }
  }).populate('owner', 'name email');

  let checked = 0;
  let notified = 0;

  for (const sub of activeSubs) {
    checked += 1;
    const expTime = new Date(sub.expiryDate).getTime();
    const msLeft = expTime - now.getTime();
    const daysLeft = Math.ceil(msLeft / (1000 * 60 * 60 * 24));
    const ownerEmail = sub.owner?.email;
    const ownerName = sub.owner?.name;

    let triggerBucket = null;
    if (msLeft <= 0) {
      sub.status = 'expired';
      if (!sub.notificationSentExpired) {
        triggerBucket = 0;
        sub.notificationSentExpired = true;
      }
      await sub.save();
    } else if (daysLeft <= 1 && !sub.notificationSent1Day) {
      triggerBucket = 1;
      sub.notificationSent1Day = true;
      await sub.save();
    } else if (daysLeft <= 3 && !sub.notificationSent3Days) {
      triggerBucket = 3;
      sub.notificationSent3Days = true;
      await sub.save();
    } else if (daysLeft <= 7 && !sub.notificationSent7Days) {
      triggerBucket = 7;
      sub.notificationSent7Days = true;
      await sub.save();
    }

    if (triggerBucket !== null) {
      notified += 1;
      if (ownerEmail) {
        await sendSubscriptionExpiryReminderEmail({
          ownerEmail,
          ownerName,
          subscription: sub,
          daysLeft: triggerBucket
        }).catch(() => {});
      }
      if (sub.owner?._id) {
        await Notification.create({
          userId: sub.owner._id,
          role: 'owner',
          type: 'subscription',
          title: triggerBucket === 0 ? 'Subscription Expired' : `Plan Expiring in ${triggerBucket} Day${triggerBucket === 1 ? '' : 's'}`,
          body: triggerBucket === 0
            ? `Your ${String(sub.plan || '').toUpperCase()} subscription has expired. Renew now to restore priority visibility and Trusted status.`
            : `Your ${String(sub.plan || '').toUpperCase()} subscription expires in ${triggerBucket} day${triggerBucket === 1 ? '' : 's'}.`,
          data: { subscriptionId: sub.subscriptionId, daysLeft: triggerBucket }
        }).catch(() => {});
      }
    }
  }

  return { checked, notified };
};

const startSubscriptionReminderCron = () => {
  cron.schedule('0 */6 * * *', async () => {
    try {
      const res = await runSubscriptionExpiryReminders();
      if (res.notified > 0) {
        console.log(`[CRON] Subscription expiry reminders sent: ${res.notified}/${res.checked}`);
      }
    } catch (err) {
      console.error('[CRON] Subscription reminder cron error:', err.message);
    }
  }, { timezone: 'Asia/Kolkata' });
  console.log('[CRON] Subscription expiry reminder cron started (every 6 hours IST)');
};

/**
 * 24-Hour Upcoming Event Reminders (Venues + Vendor Services)
 * Sends email once to Customer & Owner/Vendor ~24h before event date.
 */
const runUpcomingEventReminders = async () => {
  const now = new Date();
  const windowEnd = new Date(now.getTime() + 26 * 60 * 60 * 1000);

  const [venueBookings, serviceBookings] = await Promise.all([
    Booking.find({
      status: 'confirmed',
      reminder24hSent: { $ne: true },
      bookingDate: { $gte: now, $lte: windowEnd }
    })
      .populate('customer', 'name email')
      .populate({
        path: 'venue',
        select: 'businessName owner',
        populate: { path: 'owner', select: 'name email' }
      }),
    ServiceBooking.find({
      status: 'confirmed',
      reminder24hSent: { $ne: true },
      eventDate: { $gte: now, $lte: windowEnd }
    })
      .populate('customer', 'name email')
      .populate('vendor', 'name email')
      .populate('service', 'title')
  ]);

  let sentCount = 0;

  for (const vb of venueBookings) {
    vb.reminder24hSent = true;
    await vb.save();
    await sendUpcomingEventReminderEmail({ booking: vb, bookingType: 'venue' }).catch(() => {});
    sentCount += 1;
  }

  for (const sb of serviceBookings) {
    sb.reminder24hSent = true;
    await sb.save();
    await sendUpcomingEventReminderEmail({ booking: sb, bookingType: 'service' }).catch(() => {});
    sentCount += 1;
  }

  return {
    venueCount: venueBookings.length,
    serviceCount: serviceBookings.length,
    sentCount
  };
};

const startEventReminderCron = () => {
  cron.schedule('0 */2 * * *', async () => {
    try {
      const res = await runUpcomingEventReminders();
      if (res.sentCount > 0) {
        console.log(`[CRON] 24h upcoming event reminders sent: ${res.sentCount}`);
      }
    } catch (err) {
      console.error('[CRON] Event reminder cron error:', err.message);
    }
  }, { timezone: 'Asia/Kolkata' });
  console.log('[CRON] 24h event reminder cron started (every 2 hours IST)');
};

module.exports = {
  startAutoCancelCron,
  startAutoDeleteCron,
  runSubscriptionExpiryReminders,
  startSubscriptionReminderCron,
  runUpcomingEventReminders,
  startEventReminderCron
};
