const Notification = require('../models/Notification');
const Device = require('../models/Device');
const OfflineBooking = require('../models/OfflineBooking');
const MediaEngagement = require('../models/MediaEngagement');
const Booking = require('../models/Booking');
const ServiceBooking = require('../models/ServiceBooking');
const User = require('../models/User');
const firebase = require('../config/firebase');
const pushService = require('./pushNotificationService');

function buildAudienceRangeQuery(role, entityIds) {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  return { startOfToday, isVenue: role === 'owner' };
}

async function resolveBroadcastCustomerIds({ role, ownerId, entityIds, targetAudience }) {
  const { startOfToday, isVenue } = buildAudienceRangeQuery(role, entityIds);
  const customerIdSet = new Set();
  const addIds = (ids = []) => {
    for (const id of ids) {
      if (id) customerIdSet.add(String(id));
    }
  };

  if (targetAudience === 'active_bookings') {
    const onlineModel = isVenue ? Booking : ServiceBooking;
    const onlineQuery = isVenue
      ? {
          venue: { $in: entityIds },
          status: { $in: ['pending', 'confirmed'] },
          $or: [{ endDate: { $gte: startOfToday } }, { bookingDate: { $gte: startOfToday } }]
        }
      : {
          service: { $in: entityIds },
          status: { $in: ['pending', 'confirmed'] },
          eventDate: { $gte: startOfToday }
        };

    const offlineQuery = {
      targetType: isVenue ? 'venue' : 'service',
      [isVenue ? 'venue' : 'service']: { $in: entityIds },
      bookingStatus: { $in: ['Tentative', 'Confirmed'] },
      eventDate: { $gte: startOfToday }
    };

    const [onlineIds, offlineIds] = await Promise.all([
      onlineModel.find(onlineQuery).distinct('customer'),
      OfflineBooking.find(offlineQuery).distinct('customer')
    ]);
    addIds(onlineIds);
    addIds(offlineIds);
    return Array.from(customerIdSet);
  }

  if (targetAudience === 'followers') {
    const followerIds = await MediaEngagement.find({
      type: 'follow',
      $or: [{ owner: ownerId }, { venue: { $in: entityIds } }]
    }).distinct('user');
    addIds(followerIds);
    return Array.from(customerIdSet);
  }

  // 'all_customers'
  const onlineModel = isVenue ? Booking : ServiceBooking;
  const entityField = isVenue ? 'venue' : 'service';
  const queries = [
    onlineModel.find({ [entityField]: { $in: entityIds } }).distinct('customer'),
    OfflineBooking.find({ targetType: entityField, [entityField]: { $in: entityIds } }).distinct('customer'),
    MediaEngagement.find({ type: 'follow', $or: [{ owner: ownerId }, { venue: { $in: entityIds } }] }).distinct('user')
  ];
  if (isVenue) {
    queries.push(User.find({ registeredByVenue: { $in: entityIds }, role: 'customer' }).distinct('_id'));
  }

  const results = await Promise.all(queries);
  results.forEach(addIds);
  return Array.from(customerIdSet);
}

async function handlePartnerPushBroadcast({
  req,
  res,
  role,
  entities,
  entityId,
  entityName,
  targetAudience = 'all_customers',
  title,
  body,
  actionLink,
  imageUrl,
  getEffectiveEntitySubscription,
  getIstMonthBounds
}) {
  const isVenue = role === 'owner';
  const idField = isVenue ? 'venueId' : 'serviceId';
  const defaultLink = isVenue ? '/venues' : '/services';
  const historyRole = isVenue ? 'owner_sent_history' : 'vendor_sent_history';
  const broadcastType = isVenue ? 'owner_broadcast' : 'vendor_broadcast';

  const subInfo = await getEffectiveEntitySubscription({
    userId: req.user._id || req.user.id,
    role,
    [idField]: entityId || null
  });

  const monthlyLimit = Number(subInfo?.details?.limits?.monthlyPushNotifications ?? 0);
  if (!subInfo?.details?.limits?.pushNotifications || monthlyLimit <= 0) {
    return res.status(403).json({
      success: false,
      requiresUpgrade: true,
      currentPlan: subInfo?.plan || 'free',
      requiredPlan: 'monthly',
      message: isVenue
        ? 'Push Notifications are unlocked on Paid Plans (Monthly ₹499 onwards: 100–500/month). Please upgrade this venue plan.'
        : 'Push Notifications are unlocked on Paid Plans (Monthly ₹499 onwards: 100–500/month). Please upgrade this service plan.'
    });
  }

  if (!title || !body) {
    return res.status(400).json({ success: false, message: 'Title and message body are required' });
  }

  const targetEntityIds = entityId ? [entityId] : entities.map((e) => e._id);
  const validCustomerIds = await resolveBroadcastCustomerIds({
    role,
    ownerId: req.user._id,
    entityIds: targetEntityIds,
    targetAudience
  });

  if (validCustomerIds.length === 0) {
    return res.status(400).json({
      success: false,
      noRecipients: true,
      message: isVenue
        ? 'No eligible customers found for this venue and selected audience yet. Customers are added automatically from online bookings, offline bookings, or venue followers.'
        : 'No eligible customers found for this service and audience yet.'
    });
  }

  const { monthStart, monthEnd } = getIstMonthBounds();
  const sentHistory = await Notification.find({
    userId: req.user._id,
    role: historyRole,
    createdAt: { $gte: monthStart, $lt: monthEnd },
    ...(entityId ? { [`data.${idField}`]: String(entityId) } : {})
  })
    .select('data.deliveredCount')
    .lean();

  const usedThisMonth = (sentHistory || []).reduce((sum, n) => sum + Number(n?.data?.deliveredCount ?? 1), 0);
  const chargeCount = Math.max(1, validCustomerIds.length);
  if (usedThisMonth >= monthlyLimit || usedThisMonth + chargeCount > monthlyLimit) {
    return res.status(403).json({
      success: false,
      limitReached: true,
      requiresUpgrade: true,
      currentPlan: subInfo?.plan || 'monthly',
      monthlyLimit,
      usedThisMonth,
      remainingThisMonth: Math.max(0, monthlyLimit - usedThisMonth),
      message: `Monthly Push Notification quota reached (${usedThisMonth}/${monthlyLimit} used this month on ${subInfo.details.name}).`
    });
  }

  const trimmedTitle = title.trim();
  const trimmedBody = body.trim();
  const link = actionLink || defaultLink;

  const notifsToInsert = validCustomerIds.map((uid) => ({
    title: trimmedTitle,
    body: trimmedBody,
    imageUrl: imageUrl || '',
    userId: uid,
    role: 'user',
    type: broadcastType,
    data: {
      link,
      [isVenue ? 'ownerId' : 'vendorId']: req.user._id,
      [idField]: entityId ? String(entityId) : null
    }
  }));
  await Notification.insertMany(notifsToInsert, { ordered: false }).catch(() => {});

  let pushResult = { success: false, successCount: 0, failureCount: 0, reason: 'No tokens found' };
  const devices = await Device.find({ userId: { $in: validCustomerIds } });
  const tokens = devices.map((d) => d.fcmToken).filter(Boolean);
  if (tokens.length > 0) {
    pushResult = await firebase
      .sendToTokens(tokens, {
        title: trimmedTitle,
        body: trimmedBody,
        imageUrl: imageUrl || '',
        data: {
          link,
          [isVenue ? 'ownerId' : 'vendorId']: String(req.user._id),
          [idField]: entityId ? String(entityId) : ''
        }
      })
      .catch((e) => ({ success: false, successCount: 0, failureCount: 0, error: e.message }));
  }

  const historyDoc = await Notification.create({
    title: trimmedTitle,
    body: trimmedBody,
    imageUrl: imageUrl || '',
    userId: req.user._id,
    role: historyRole,
    type: broadcastType,
    data: {
      targetAudience,
      deliveredCount: validCustomerIds.length,
      successCount: pushResult.successCount || 0,
      failureCount: pushResult.failureCount || 0,
      [idField]: entityId ? String(entityId) : null,
      [isVenue ? 'venueName' : 'serviceName']: entityName || '',
      actionLink: actionLink || ''
    }
  });

  await pushService
    .recordPushLog({
      title: trimmedTitle,
      body: trimmedBody,
      imageUrl: imageUrl || '',
      link,
      sender: req.user._id,
      senderName: req.user.name || req.user.email || (isVenue ? 'Venue Owner' : 'Vendor'),
      senderEmail: req.user.email || '',
      senderRole: role,
      source: broadcastType,
      targetType: targetAudience,
      targetValue: entityName || targetAudience,
      targetRole: 'customer',
      ...(isVenue ? { venue: entityId || null, venueName: entityName || '' } : {}),
      recipientCount: validCustomerIds.length,
      pushResult,
      hasInApp: true,
      legacyNotificationId: historyDoc._id,
      data: {
        targetAudience,
        deliveredCount: validCustomerIds.length,
        [idField]: entityId ? String(entityId) : null
      }
    })
    .catch(() => {});

  return res.json({
    success: true,
    message: `Notification sent to ${validCustomerIds.length} customer(s) (${pushResult.successCount || 0} FCM device push, ${validCustomerIds.length} in-app)!`,
    deliveredCount: validCustomerIds.length,
    fcmSuccessCount: pushResult.successCount || 0,
    fcmFailureCount: pushResult.failureCount || 0,
    usedThisMonth: usedThisMonth + chargeCount,
    monthlyLimit,
    notification: historyDoc
  });
}

module.exports = {
  resolveBroadcastCustomerIds,
  handlePartnerPushBroadcast
};
