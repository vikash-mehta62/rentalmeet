const mongoose = require('mongoose');
const PlatformSettings = require('./PlatformSettings');
const { SUBSCRIPTION_PLANS, normalizePlanKey } = require('../config/subscriptionPlans');

function getDefaults() {
  const fixedIds = {
    free: '674000000000000000000001',
    monthly: '674000000000000000000002',
    quarterly: '674000000000000000000003',
    half_yearly: '674000000000000000000004',
    yearly: '674000000000000000000005'
  };
  return ['free', 'monthly', 'quarterly', 'half_yearly', 'yearly'].map((key) => ({
    ...SUBSCRIPTION_PLANS[key],
    _id: fixedIds[key]
  }));
}

class SubscriptionPlanAdapter {
  static async _getPlans() {
    const settings = await PlatformSettings.getSettings();
    const existing = Array.isArray(settings.subscriptionPlans) ? settings.subscriptionPlans : [];
    const hasLegacy = existing.some((p) => ['starter', 'pro', 'business', 'custom'].includes(p?.planId));
    if (existing.length === 0 || hasLegacy) {
      const defs = getDefaults();
      settings.subscriptionPlans = defs;
      settings.markModified('subscriptionPlans');
      await settings.save();
      return defs;
    }
    return existing.map((p, idx) => {
      const base = SUBSCRIPTION_PLANS[p.planId] || SUBSCRIPTION_PLANS[normalizePlanKey(p.planId)] || SUBSCRIPTION_PLANS.free;
      const limits = { ...(base.limits || {}), ...(p.limits || {}) };
      const isFree = p.planId === 'free' || p.planId === 'starter';
      if (limits.monthlyOnlineBookings === null || limits.monthlyOnlineBookings === undefined) {
        limits.monthlyOnlineBookings = isFree ? 3 : 999999;
      }
      if (limits.monthlyOfflineBookings === null || limits.monthlyOfflineBookings === undefined) {
        limits.monthlyOfflineBookings = isFree ? 3 : 999999;
      }
      if (limits.pushNotifications === undefined) {
        limits.pushNotifications = !isFree;
      }
      return {
        ...base,
        ...p,
        _id: p._id || p.planId || String(idx + 1),
        isActive: p.isActive !== undefined ? p.isActive : true,
        displayOrder: p.displayOrder !== undefined ? p.displayOrder : idx + 1,
        limits
      };
    });
  }

  static async _savePlans(plans) {
    const settings = await PlatformSettings.getSettings();
    settings.subscriptionPlans = plans;
    settings.markModified('subscriptionPlans');
    await settings.save();
    return plans;
  }

  static async countDocuments() {
    const plans = await this._getPlans();
    return plans.length;
  }

  static async seedDefaultsIfEmpty(force = false) {
    const settings = await PlatformSettings.getSettings();
    if (force || !settings.subscriptionPlans || settings.subscriptionPlans.length === 0) {
      const defs = getDefaults();
      settings.subscriptionPlans = defs;
      settings.markModified('subscriptionPlans');
      await settings.save();
      return defs;
    }
    return settings.subscriptionPlans;
  }

  static find(filter = {}) {
    const promise = (async () => {
      let plans = await this._getPlans();
      if (filter && typeof filter === 'object') {
        if (filter.isActive !== undefined) {
          plans = plans.filter(p => (p.isActive !== undefined ? p.isActive === filter.isActive : filter.isActive === true));
        }
        if (filter.planId) {
          plans = plans.filter(p => p.planId === filter.planId);
        }
      }
      return plans;
    })();

    promise.sort = function (sortField) {
      return (async () => {
        const plans = await promise;
        if (sortField === 'displayOrder') {
          return [...plans].sort((a, b) => (Number(a.displayOrder) || 0) - (Number(b.displayOrder) || 0));
        }
        return plans;
      })();
    };

    return promise;
  }

  static async findOne(filter = {}) {
    const plans = await this._getPlans();
    if (filter.planId) {
      const exact = plans.find(p => p.planId === filter.planId);
      if (exact) return exact;
      const mapped = normalizePlanKey(filter.planId);
      return plans.find(p => p.planId === mapped) || null;
    }
    if (filter._id) {
      return plans.find(p => String(p._id) === String(filter._id)) || null;
    }
    return plans[0] || null;
  }

  static async findById(id) {
    const plans = await this._getPlans();
    return plans.find(p => String(p._id) === String(id) || p.planId === String(id)) || null;
  }

  static async create(planData) {
    const plans = await this._getPlans();
    const newDoc = {
      ...planData,
      _id: planData._id || new mongoose.Types.ObjectId().toString(),
      createdAt: new Date(),
      updatedAt: new Date()
    };
    plans.push(newDoc);
    await this._savePlans(plans);
    return newDoc;
  }

  static async findByIdAndUpdate(id, update, options = {}) {
    const plans = await this._getPlans();
    const idx = plans.findIndex(p => String(p._id) === String(id) || p.planId === String(id));
    if (idx === -1) return null;

    const existing = plans[idx];
    const updateData = update.$set ? update.$set : update;
    const updatedDoc = {
      ...existing,
      ...updateData,
      updatedAt: new Date()
    };
    plans[idx] = updatedDoc;
    await this._savePlans(plans);
    return updatedDoc;
  }

  static async findByIdAndDelete(id) {
    const plans = await this._getPlans();
    const idx = plans.findIndex(p => String(p._id) === String(id) || p.planId === String(id));
    if (idx === -1) return null;
    const removed = plans.splice(idx, 1)[0];
    await this._savePlans(plans);
    return removed;
  }
}

module.exports = SubscriptionPlanAdapter;
