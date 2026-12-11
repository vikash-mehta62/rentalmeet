/**
 * Migrate all existing Subscriptions & PlatformSettings.subscriptionPlans to V2 (5-Tier Venue-wise & Service-wise).
 * Usage: node backend/scripts/migrateSubscriptionsV2.js [--dry-run]
 */
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const mongoose = require('mongoose');
const Subscription = require('../models/Subscription');
const SubscriptionPlan = require('../models/SubscriptionPlan');
const Venue = require('../models/Venue');
const PlatformSettings = require('../models/PlatformSettings');
const { SUBSCRIPTION_PLANS, normalizePlanKey, LEGACY_PLAN_MAP } = require('../config/subscriptionPlans');

const DRY_RUN = process.argv.includes('--dry-run');

async function run() {
  const mongoUri = process.env.MONGO_URI || process.env.MONGODB_URI;
  if (!mongoUri) {
    console.error('MONGO_URI is not set');
    process.exit(1);
  }

  await mongoose.connect(mongoUri);
  console.log(`[MigrateV2] Connected to DB (${DRY_RUN ? 'DRY RUN' : 'LIVE'})`);

  // 1. Replace PlatformSettings.subscriptionPlans with the 5 new V2 tiers
  const v2Plans = Object.values(SUBSCRIPTION_PLANS).map((p) => ({
    ...p,
    planId: p.id,
    updatedAt: new Date()
  }));

  if (!DRY_RUN) {
    await PlatformSettings.updateMany(
      {},
      { $set: { subscriptionPlans: v2Plans } }
    );
    await SubscriptionPlan.seedDefaultsIfEmpty();
  }

  // 2. Migrate existing subscriptions -> normalize plan keys & attach Owner subscriptions to their 1st venue
  const allSubs = await Subscription.find({}).sort({ createdAt: -1 });
  const firstVenueCache = new Map();

  let legacyPlanUpdated = 0;
  let attachedToFirstVenue = 0;
  let ownersWithoutVenue = 0;
  let duplicateExpired = 0;
  const activeFirstVenueSeen = new Set();

  for (const sub of allSubs) {
    let changed = false;
    const rawPlan = String(sub.plan || 'free').trim().toLowerCase();
    const mappedPlan = LEGACY_PLAN_MAP[rawPlan] || normalizePlanKey(rawPlan);

    if (sub.plan !== mappedPlan) {
      sub.plan = mappedPlan;
      legacyPlanUpdated++;
      changed = true;
    }

    if (!sub.billingCycle || ['starter', 'pro', 'business', 'custom', 'annual'].includes(sub.billingCycle)) {
      sub.billingCycle = mappedPlan;
      changed = true;
    }

    if (!sub.subscriberRole) {
      sub.subscriberRole = sub.service ? 'vendor' : 'owner';
      changed = true;
    }

    // Attach owner account-level subscriptions to owner's 1st venue (by createdAt asc)
    if (sub.subscriberRole === 'owner' && !sub.venue && !sub.service && sub.owner) {
      const ownerKey = String(sub.owner);
      let firstVenue = firstVenueCache.get(ownerKey);
      if (firstVenue === undefined) {
        firstVenue = await Venue.findOne({ owner: sub.owner }).sort({ createdAt: 1 }).select('_id businessName').lean();
        firstVenueCache.set(ownerKey, firstVenue || null);
      }

      if (firstVenue) {
        sub.venue = firstVenue._id;
        sub.targetType = 'venue';
        attachedToFirstVenue++;
        changed = true;

        // If owner had multiple legacy active rows, keep only newest as active on the 1st venue
        if (sub.status === 'active') {
          const vk = String(firstVenue._id);
          if (activeFirstVenueSeen.has(vk)) {
            sub.status = 'expired';
            duplicateExpired++;
          } else {
            activeFirstVenueSeen.add(vk);
          }
        }
      } else {
        ownersWithoutVenue++;
      }
    } else if (sub.subscriberRole === 'owner' && sub.venue && sub.status === 'active') {
      const vk = String(sub.venue);
      if (activeFirstVenueSeen.has(vk)) {
        sub.status = 'expired';
        duplicateExpired++;
        changed = true;
      } else {
        activeFirstVenueSeen.add(vk);
      }
    }

    if (changed && !DRY_RUN) {
      await sub.save();
    }
  }

  console.log(JSON.stringify({
    success: true,
    dryRun: DRY_RUN,
    plansSeeded: v2Plans.length,
    totalSubscriptionsScanned: allSubs.length,
    legacyPlanUpdated,
    attachedToFirstVenue,
    ownersWithoutVenue,
    duplicateExpired
  }, null, 2));

  await mongoose.disconnect();
}

run().catch((err) => {
  console.error('[MigrateV2] Error:', err);
  process.exit(1);
});
