const Device = require('../models/Device');
const Notification = require('../models/Notification');
const PushNotificationLog = require('../models/PushNotificationLog');
const firebase = require('../config/firebase');

/**
 * Register or update a device token. Handles guest-to-user migration if userId is provided.
 */
const registerDevice = async ({ deviceId, fcmToken, platform, userId = null, role = 'guest' }) => {
  try {
    if (!deviceId || !fcmToken) {
      throw new Error('deviceId and fcmToken are required');
    }

    const updateData = {
      fcmToken,
      platform: platform || 'web'
    };

    if (userId) {
      updateData.userId = userId;
      updateData.role = role;
      updateData.isGuest = false;
    } else {
      updateData.userId = null;
      updateData.role = 'guest';
      updateData.isGuest = true;
    }

    const device = await Device.findOneAndUpdate(
      { deviceId },
      updateData,
      { new: true, upsert: true }
    );

    console.log(`[PUSH SERVICE] Device registered: ${deviceId} for userId: ${userId || 'guest'} (role: ${role})`);
    return device;
  } catch (error) {
    console.error('[PUSH SERVICE] Error registering device:', error.message);
    throw error;
  }
};

/**
 * Migrate guest device to logged in user on authentication
 */
const migrateGuestTokenToUser = async (userId, role, deviceId) => {
  try {
    if (!userId || !deviceId) return null;

    const device = await Device.findOneAndUpdate(
      { deviceId },
      {
        userId,
        role,
        isGuest: false
      },
      { new: true }
    );

    if (device) {
      console.log(`[PUSH SERVICE] Migrated guest device ${deviceId} to user ${userId} (${role})`);
    }
    return device;
  } catch (error) {
    console.error('[PUSH SERVICE] Error migrating guest device:', error.message);
    return null;
  }
};

/**
 * Reset device to guest state on logout
 */
const logoutDevice = async (deviceId) => {
  try {
    if (!deviceId) return null;

    const device = await Device.findOneAndUpdate(
      { deviceId },
      {
        userId: null,
        role: 'guest',
        isGuest: true
      },
      { new: true }
    );

    if (device) {
      console.log(`[PUSH SERVICE] Device ${deviceId} logged out (reset to guest)`);
    }
    return device;
  } catch (error) {
    console.error('[PUSH SERVICE] Error logging out device:', error.message);
    return null;
  }
};

/**
 * Create in-app notification in database
 */
const createInAppNotification = async ({ userId, role, isForGuest, title, body, imageUrl = '', type = 'system', data = {} }) => {
  try {
    const notification = await Notification.create({
      title,
      body,
      imageUrl,
      userId,
      role,
      isForGuest,
      type,
      data
    });
    return notification;
  } catch (error) {
    console.error('[PUSH SERVICE] Error creating in-app notification:', error.message);
    return null;
  }
};

const deriveLogStatus = (pushResult, hasInApp = true) => {
  const successCount = Number(pushResult?.successCount || 0);
  const failureCount = Number(pushResult?.failureCount || 0);
  if (successCount > 0 && failureCount > 0) return 'partial';
  if (successCount > 0 || pushResult?.success === true) return 'sent';
  if (hasInApp) return 'in_app_only';
  return 'failed';
};

/**
 * Record push notification delivery & audit log across all senders (Admin, SubAdmin, Owner, Vendor, System)
 */
const recordPushLog = async ({
  title,
  body,
  imageUrl = '',
  link = '',
  sender = null,
  senderName = 'System',
  senderEmail = '',
  senderRole = 'system',
  source = 'system',
  targetType = 'user',
  targetValue = '',
  targetRole = '',
  venue = null,
  venueName = '',
  bookingNumber = '',
  recipientCount = 1,
  pushResult = {},
  hasInApp = true,
  legacyNotificationId = null,
  data = {}
}) => {
  try {
    if (!title || !body) return null;
    const successCount = Number(pushResult?.successCount || (pushResult?.success === true && targetType === 'topic' ? 1 : 0));
    const failureCount = Number(pushResult?.failureCount || 0);
    const status = deriveLogStatus(pushResult, hasInApp);
    return await PushNotificationLog.create({
      title,
      body,
      imageUrl: imageUrl || '',
      link: link || data?.link || '',
      sender: sender || null,
      senderName: senderName || 'System',
      senderEmail: senderEmail || '',
      senderRole: senderRole || 'system',
      source: source || 'system',
      targetType: targetType || 'user',
      targetValue: targetValue || '',
      targetRole: targetRole || '',
      venue: venue || null,
      venueName: venueName || '',
      bookingNumber: bookingNumber || data?.bookingNumber || '',
      recipientCount: Number(recipientCount || 1),
      successCount,
      failureCount,
      status,
      ...(legacyNotificationId ? { legacyNotificationId } : {}),
      data
    });
  } catch (error) {
    console.error('[PUSH LOG] Failed to record push notification log:', error.message);
    return null;
  }
};

const stripInternalLogFields = (data = {}) => {
  if (!data || typeof data !== 'object') return {};
  const { __skipLog, __logMeta, ...rest } = data;
  return rest;
};

/**
 * Send push & save in-app notification to a specific user
 */
const sendPushToUser = async (userId, title, body, type = 'system', data = {}, imageUrl = '') => {
  try {
    const cleanData = stripInternalLogFields(data);
    const meta = data?.__logMeta || {};

    // 1. Create In-App Notification
    await createInAppNotification({
      userId,
      title,
      body,
      imageUrl,
      type,
      data: cleanData
    });

    // 2. Fetch User's Devices
    const devices = await Device.find({ userId });
    const tokens = devices.map(d => d.fcmToken).filter(Boolean);

    let result;
    if (tokens.length > 0) {
      result = await firebase.sendToTokens(tokens, { title, body, imageUrl, data: cleanData });
    } else {
      console.log(`[PUSH SERVICE] No active device tokens found for user ${userId}`);
      result = { success: false, successCount: 0, failureCount: 0, reason: 'No tokens found' };
    }

    if (!data?.__skipLog) {
      await recordPushLog({
        title,
        body,
        imageUrl,
        link: cleanData?.link || '',
        sender: meta.sender || null,
        senderName: meta.senderName || 'System',
        senderEmail: meta.senderEmail || '',
        senderRole: meta.senderRole || 'system',
        source: meta.source || type || 'system',
        targetType: meta.targetType || 'user',
        targetValue: meta.targetValue || String(userId),
        targetRole: meta.targetRole || '',
        venue: meta.venue || null,
        venueName: meta.venueName || '',
        bookingNumber: meta.bookingNumber || cleanData?.bookingNumber || '',
        recipientCount: 1,
        pushResult: result,
        hasInApp: true,
        data: cleanData
      });
    }

    return result;
  } catch (error) {
    console.error(`[PUSH SERVICE] Error sending push to user ${userId}:`, error.message);
    return { success: false, error: error.message };
  }
};

/**
 * Send push & save in-app notifications to a group of users by role
 */
const sendPushToRole = async (role, title, body, type = 'system', data = {}, imageUrl = '') => {
  try {
    const cleanData = stripInternalLogFields(data);
    const meta = data?.__logMeta || {};

    // 1. Create In-App Notification for tracking (broad role level)
    await createInAppNotification({
      role,
      title,
      body,
      imageUrl,
      type,
      data: cleanData
    });

    // 2. Fetch Devices registered under this role
    const devices = await Device.find({ role });
    const tokens = devices.map(d => d.fcmToken).filter(Boolean);

    let result;
    if (tokens.length > 0) {
      result = await firebase.sendToTokens(tokens, { title, body, imageUrl, data: cleanData });
    } else {
      console.log(`[PUSH SERVICE] No active device tokens found for role ${role}`);
      result = { success: false, successCount: 0, failureCount: 0, reason: 'No tokens found' };
    }

    if (!data?.__skipLog) {
      await recordPushLog({
        title,
        body,
        imageUrl,
        link: cleanData?.link || '',
        sender: meta.sender || null,
        senderName: meta.senderName || 'System',
        senderEmail: meta.senderEmail || '',
        senderRole: meta.senderRole || 'system',
        source: meta.source || type || 'system',
        targetType: role,
        targetValue: role,
        targetRole: role,
        recipientCount: devices.length,
        pushResult: result,
        hasInApp: true,
        data: cleanData
      });
    }

    return result;
  } catch (error) {
    console.error(`[PUSH SERVICE] Error sending push to role ${role}:`, error.message);
    return { success: false, error: error.message };
  }
};

/**
 * Send push & save in-app notification to all guests
 */
const sendPushToGuests = async (title, body, type = 'system', data = {}, imageUrl = '') => {
  try {
    const cleanData = stripInternalLogFields(data);
    const meta = data?.__logMeta || {};

    await createInAppNotification({
      isForGuest: true,
      title,
      body,
      imageUrl,
      type,
      data: cleanData
    });

    const devices = await Device.find({ isGuest: true });
    const tokens = devices.map(d => d.fcmToken).filter(Boolean);

    let result;
    if (tokens.length > 0) {
      result = await firebase.sendToTokens(tokens, { title, body, imageUrl, data: cleanData });
    } else {
      console.log('[PUSH SERVICE] No active guest tokens found');
      result = { success: false, successCount: 0, failureCount: 0, reason: 'No tokens found' };
    }

    if (!data?.__skipLog) {
      await recordPushLog({
        title,
        body,
        imageUrl,
        link: cleanData?.link || '',
        sender: meta.sender || null,
        senderName: meta.senderName || 'System',
        senderEmail: meta.senderEmail || '',
        senderRole: meta.senderRole || 'system',
        source: meta.source || type || 'system',
        targetType: 'guests',
        targetValue: 'Guests',
        targetRole: 'guest',
        recipientCount: devices.length,
        pushResult: result,
        hasInApp: true,
        data: cleanData
      });
    }

    return result;
  } catch (error) {
    console.error('[PUSH SERVICE] Error sending push to guests:', error.message);
    return { success: false, error: error.message };
  }
};

/**
 * Send push to all registered devices (Both guests and users)
 */
const sendPushToAll = async (title, body, type = 'system', data = {}, imageUrl = '') => {
  try {
    const cleanData = stripInternalLogFields(data);
    const meta = data?.__logMeta || {};

    await createInAppNotification({
      role: 'all',
      title,
      body,
      imageUrl,
      type,
      data: cleanData
    });

    const devices = await Device.find({});
    const tokens = devices.map(d => d.fcmToken).filter(Boolean);

    let result;
    if (tokens.length > 0) {
      result = await firebase.sendToTokens(tokens, { title, body, imageUrl, data: cleanData });
    } else {
      console.log('[PUSH SERVICE] No active device tokens found in system');
      result = { success: false, successCount: 0, failureCount: 0, reason: 'No tokens found' };
    }

    if (!data?.__skipLog) {
      await recordPushLog({
        title,
        body,
        imageUrl,
        link: cleanData?.link || '',
        sender: meta.sender || null,
        senderName: meta.senderName || 'System',
        senderEmail: meta.senderEmail || '',
        senderRole: meta.senderRole || 'system',
        source: meta.source || type || 'system',
        targetType: 'all',
        targetValue: 'All Devices',
        targetRole: 'all',
        recipientCount: devices.length,
        pushResult: result,
        hasInApp: true,
        data: cleanData
      });
    }

    return result;
  } catch (error) {
    console.error('[PUSH SERVICE] Error sending push to all:', error.message);
    return { success: false, error: error.message };
  }
};

/**
 * Broadcast to a topic and sync in-app log
 */
const sendPushToTopic = async (topicSlug, title, body, data = {}, imageUrl = '') => {
  try {
    const cleanData = stripInternalLogFields(data);
    const meta = data?.__logMeta || {};

    await createInAppNotification({
      role: `topic:${topicSlug}`,
      title,
      body,
      imageUrl,
      type: 'system',
      data: cleanData
    });

    const result = await firebase.sendToTopic(topicSlug, { title, body, imageUrl, data: cleanData });

    if (!data?.__skipLog) {
      await recordPushLog({
        title,
        body,
        imageUrl,
        link: cleanData?.link || '',
        sender: meta.sender || null,
        senderName: meta.senderName || 'System',
        senderEmail: meta.senderEmail || '',
        senderRole: meta.senderRole || 'system',
        source: meta.source || 'topic',
        targetType: 'topic',
        targetValue: topicSlug,
        targetRole: 'topic',
        recipientCount: 1,
        pushResult: result,
        hasInApp: true,
        data: cleanData
      });
    }

    return result;
  } catch (error) {
    console.error(`[PUSH SERVICE] Error sending push to topic ${topicSlug}:`, error.message);
    return { success: false, error: error.message };
  }
};

/**
 * Handle subscription of tokens matching a list of user IDs to a topic slug
 */
const subscribeUsersToTopic = async (userIds, topicSlug) => {
  try {
    const devices = await Device.find({ userId: { $in: userIds } });
    const tokens = devices.map(d => d.fcmToken).filter(Boolean);
    
    if (tokens.length > 0) {
      await firebase.subscribeToTopic(tokens, topicSlug);
      // Update local devices record
      await Device.updateMany(
        { userId: { $in: userIds } },
        { $addToSet: { topics: topicSlug } }
      );
    }
    return { success: true };
  } catch (error) {
    console.error(`[PUSH SERVICE] Topic subscription error:`, error.message);
    return { success: false, error: error.message };
  }
};

/**
 * Handle unsubscription of users from a topic slug
 */
const unsubscribeUsersFromTopic = async (userIds, topicSlug) => {
  try {
    const devices = await Device.find({ userId: { $in: userIds } });
    const tokens = devices.map(d => d.fcmToken).filter(Boolean);
    
    if (tokens.length > 0) {
      await firebase.unsubscribeFromTopic(tokens, topicSlug);
      // Update local devices record
      await Device.updateMany(
        { userId: { $in: userIds } },
        { $pull: { topics: topicSlug } }
      );
    }
    return { success: true };
  } catch (error) {
    console.error(`[PUSH SERVICE] Topic unsubscription error:`, error.message);
    return { success: false, error: error.message };
  }
};

/**
 * Send push notifications for booking status change events
 */
const sendBookingPushNotification = async (booking, event, actor = null) => {
  try {
    if (!booking) return;

    const isServiceBooking = !booking.venue;
    const customerId = booking.customer?._id || booking.customer;
    const providerId = isServiceBooking
      ? (booking.vendor?._id || booking.vendor)
      : (booking.venue?.owner?._id || booking.venue?.owner);
    const bookingNum = booking.bookingNumber || booking.quotationNumber || booking._id?.toString()?.slice(-8)?.toUpperCase();
    const businessName = isServiceBooking
      ? (booking.service?.title || booking.serviceSnapshot?.title || booking.title || 'Service')
      : (booking.venue?.businessName || 'Venue');
    const reviewerLabel = isServiceBooking ? 'vendor' : 'owner';

    const actorRole = actor?.role || (event === 'created' || event === 'enquiry' ? 'system' : (isServiceBooking ? 'vendor' : 'owner'));
    const actorName = actor?.name || (actorRole === 'system' ? 'System' : businessName);
    const baseLogMeta = {
      sender: actor?._id || null,
      senderName: actorName,
      senderEmail: actor?.email || '',
      senderRole: ['admin', 'subadmin', 'owner', 'vendor'].includes(actorRole) ? actorRole : 'system',
      source: isServiceBooking ? 'service_booking' : 'booking',
      venue: booking.venue?._id || booking.venue || null,
      venueName: businessName,
      bookingNumber: bookingNum
    };

    const payloadData = {
      bookingId: booking._id.toString(),
      bookingNumber: bookingNum,
      type: isServiceBooking ? 'service' : 'venue',
      link: isServiceBooking ? '/customer/service-bookings' : '/customer/bookings',
      __logMeta: { ...baseLogMeta, targetRole: 'customer', targetValue: booking.customer?.name || 'Customer' }
    };
    const providerPayloadData = {
      ...payloadData,
      link: isServiceBooking ? '/vendor/bookings' : '/owner/bookings',
      __logMeta: { ...baseLogMeta, targetRole: reviewerLabel, targetValue: businessName }
    };

    const notifyCustomer = async (title, body) => {
      if (!customerId) return;
      await sendPushToUser(customerId, title, body, 'booking', payloadData);
    };

    const notifyProvider = async (title, body) => {
      if (!providerId) return;
      await sendPushToUser(providerId, title, body, 'booking', providerPayloadData);
    };

    switch (event) {
      case 'enquiry':
        await notifyCustomer(
          'Service Enquiry Received',
          `Your enquiry for "${businessName}" (Enquiry: #${bookingNum}) has been received.`
        );
        await notifyProvider(
          'New Service Enquiry',
          `You have received a new enquiry for "${businessName}" (Enquiry: #${bookingNum}).`
        );
        break;

      case 'created':
        await notifyCustomer(
          'Booking Initiated! 📅',
          `Your booking request for "${businessName}" (Booking: #${bookingNum}) is pending ${reviewerLabel} confirmation.`
        );
        await notifyProvider(
          'New Booking Request! 🔔',
          `You have received a new booking request for "${businessName}" (Booking: #${bookingNum}).`
        );
        break;

      case 'confirmed':
        await notifyCustomer(
          'Booking Confirmed! 🎉',
          `Great news! Your booking for "${businessName}" (Booking: #${bookingNum}) has been confirmed.`
        );
        await notifyProvider(
          'Booking Confirmed',
          `Booking #${bookingNum} for "${businessName}" has been confirmed.`
        );
        break;

      case 'completed':
        await notifyCustomer(
          'Booking Completed! Check-out Successful',
          `Thank you for using RentalMeet. Your booking for "${businessName}" (Booking: #${bookingNum}) is complete.`
        );
        await notifyProvider(
          'Booking Completed!',
          `The event for Booking #${bookingNum} has concluded successfully. Settlement will be initiated shortly.`
        );
        break;

      case 'cancelled': {
        const reason = booking.cancellationReason || 'Cancelled by user/admin';
        await notifyCustomer(
          'Booking Cancelled ❌',
          `Your booking for "${businessName}" (Booking: #${bookingNum}) was cancelled. Reason: ${reason}`
        );
        await notifyProvider(
          'Booking Cancelled ❌',
          `Booking #${bookingNum} for "${businessName}" was cancelled. Reason: ${reason}`
        );
        break;
      }

      case 'modified':
        await notifyCustomer(
          'Booking Modified ✏️',
          `Your booking #${bookingNum} details have been updated.`
        );
        await notifyProvider(
          'Booking Modified',
          `Booking #${bookingNum} for "${businessName}" has been updated.`
        );
        break;

      case 'approve_soon':
        await notifyCustomer(
          'Confirmation Window Extended ⏳',
          `The ${reviewerLabel} needs more time. The confirmation window for Booking #${bookingNum} has been extended.`
        );
        await notifyProvider(
          'Confirmation Window Extended',
          `You extended the confirmation window for Booking #${bookingNum}.`
        );
        break;

      default:
        console.log(`[PUSH SERVICE] Unknown booking event: ${event}`);
    }
  } catch (error) {
    console.error('[PUSH SERVICE] Error sending booking notification:', error.message);
  }
};

/**
 * Send push notification for booking payout settlements
 */
const sendSettlementPushNotification = async (booking, type, isSuccess, details = {}) => {
  try {
    if (!booking) return;

    let beneficiaryId = null;
    let businessName = '';
    const bookingNum = booking.bookingNumber;

    if (type === 'venue') {
      beneficiaryId = booking.venue?.owner?._id || booking.venue?.owner;
      businessName = booking.venue?.businessName || 'Venue';
    } else if (type === 'service') {
      beneficiaryId = booking.vendor?._id || booking.vendor;
      businessName = booking.service?.title || booking.serviceSnapshot?.title || booking.title || 'Service';
    }

    if (!beneficiaryId) return;

    const payloadData = {
      bookingId: booking._id.toString(),
      bookingNumber: bookingNum,
      settlementStatus: isSuccess ? 'settled' : 'failed',
      __logMeta: {
        senderName: 'System Settlement',
        senderRole: 'system',
        source: 'settlement',
        venue: booking.venue?._id || booking.venue || null,
        venueName: businessName,
        bookingNumber: bookingNum,
        targetRole: type === 'service' ? 'vendor' : 'owner',
        targetValue: businessName
      }
    };

    if (isSuccess) {
      await sendPushToUser(
        beneficiaryId,
        'Payout Settlement Completed! 💰',
        `Your payout of ₹${details.amount} for Booking #${bookingNum} (${businessName}) has been processed and credited to your registered bank account.`,
        'settlement',
        payloadData
      );
    } else {
      await sendPushToUser(
        beneficiaryId,
        'Payout Settlement Failed ⚠️',
        `Payout of ₹${details.amount} for Booking #${bookingNum} failed. Reason: ${details.remarks || 'Incomplete bank details'}. Please update your profile bank details.`,
        'settlement',
        payloadData
      );
    }
  } catch (error) {
    console.error('[PUSH SERVICE] Error sending settlement notification:', error.message);
  }
};

module.exports = {
  registerDevice,
  migrateGuestTokenToUser,
  logoutDevice,
  createInAppNotification,
  recordPushLog,
  sendPushToUser,
  sendPushToRole,
  sendPushToGuests,
  sendPushToAll,
  sendPushToTopic,
  subscribeUsersToTopic,
  unsubscribeUsersFromTopic,
  sendBookingPushNotification,
  sendSettlementPushNotification
};
