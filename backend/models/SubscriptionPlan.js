const mongoose = require('mongoose');
const PlatformSettings = require('./PlatformSettings');
const { getDefaultPlansByRole, normalizePlanKey } = require('../config/subscriptionPlans');

const normalizeRole = (role) => {
  const r = String(role || '').toLowerCase();
  return r === 'vendor' || r === 'service' || r === 'vendor_staff' ? 'vendor' : 'owner';
};

function getDefaults(role = 'owner') {
  const r = normalizeRole(role);
  const baseMap = getDefaultPlansByRole(r);
  const fixedIds = r === 'vendor'
    ? {
        free: '674000000000000000000101',
        monthly: '674000000000000000000102',
        quarterly: '674000000000000000000103',
        half_yearly: '674000000000000000000104',
        yearly: '674000000000000000000105'
      }
    : {
        free: '674000000000000000000001',
        monthly: '674000000000000000000002',
        quarterly: '674000000000000000000003',
        half_yearly: '674000000000000000000004',
        yearly: '674000000000000000000005'
      };
  return ['free', 'monthly', 'quarterly', 'half_yearly', 'yearly'].map((key) => ({
    ...baseMap[key],
    _id: fixedIds[key],
    subscriberRole: r
  }));
}

class SubscriptionPlanAdapter {
  static _fieldFor(role = 'owner') {
    return normalizeRole(role) === 'vendor' ? 'vendorSubscriptionPlans' : 'subscriptionPlans';
  }

  static async _getPlans(role = 'owner') {
    const r = normalizeRole(role);
    const field = this._fieldFor(r);
    const baseMap = getDefaultPlansByRole(r);
    const settings = await PlatformSettings.getSettings();
    const existing = Array.isArray(settings[field]) ? settings[field] : [];
    const hasLegacy = existing.some((p) => ['starter', 'pro', 'business', 'custom'].includes(p?.planId));

    // Also auto-upgrade untouched mixed or wrong-entity default copy cleanly
    const wrongEntityRegex = r === 'vendor' ? /\bvenues?\b/i : /\bservices?\b/i;
    const hasMixedCopy = existing.some((p) => {
      const text = `${p?.subtitle || ''} ${p?.description || ''} ${(p?.features || []).join(' ')}`;
      return text.includes('Venue / Service') || wrongEntityRegex.test(text);
    });

    if (existing.length === 0 || hasLegacy) {
      const defs = getDefaults(r);
      settings[field] = defs;
      settings.markModified(field);
      await settings.save();
      return defs;
    }

    if (hasMixedCopy) {
      const freshMap = getDefaultPlansByRole(r);
      const migrated = existing.map((p, idx) => {
        const key = normalizePlanKey(p.planId || p.id);
        const fresh = freshMap[key];
        if (!fresh) return { ...p, subscriberRole: r };
        const pSub = `${p?.subtitle || ''}`;
        const pDesc = `${p?.description || ''}`;
        const pFeats = (p?.features || []).join(' ');
        return {
          ...fresh,
          ...p,
          subscriberRole: r,
          subtitle: pSub.includes('Venue / Service') || wrongEntityRegex.test(pSub) ? fresh.subtitle : p.subtitle,
          description: pDesc.includes('Venue / Service') || wrongEntityRegex.test(pDesc) ? fresh.description : p.description,
          features: pFeats.includes('Venue / Service') || wrongEntityRegex.test(pFeats) ? fresh.features : p.features,
          _id: p._id || fresh._id || String(idx + 1)
        };
      });
      settings[field] = migrated;
      settings.markModified(field);
      await settings.save();
      return migrated;
    }

    return existing.map((p, idx) => {
      const base = baseMap[p.planId] || baseMap[normalizePlanKey(p.planId)] || baseMap.free;
      const limits = { ...(base.limits || {}), ...(p.limits || {}) };
      const isFree = p.planId === 'free' || p.planId === 'starter';
      if (limits.monthlyOnlineBookings === null || limits.monthlyOnlineBookings === undefined) {
        limits.monthlyOnlineBookings = isFree ? 3 : 999999;
      }
      if (r === 'vendor') {
        limits.monthlyOfflineBookings = 0;
      } else if (limits.monthlyOfflineBookings === null || limits.monthlyOfflineBookings === undefined) {
        limits.monthlyOfflineBookings = isFree ? 3 : 999999;
      }
      if (limits.pushNotifications === undefined) {
        limits.pushNotifications = !isFree;
      }
      const cleanFeatures = r === 'vendor'
        ? (Array.isArray(p.features) ? p.features : base.features || [])
            .filter((f) => !/offline\s*booking/i.test(String(f || '')))
            .map((f) => String(f || '').replace(/Online\s*&\s*Offline\s*Bookings/gi, 'Online Bookings'))
        : (p.features || base.features);
      return {
        ...base,
        ...p,
        features: cleanFeatures,
        subscriberRole: r,
        _id: p._id || p.planId || String(idx + 1),
        isActive: p.isActive !== undefined ? p.isActive : true,
        displayOrder: p.displayOrder !== undefined ? p.displayOrder : idx + 1,
        limits
      };
    });
  }

  static async _savePlans(plans, role = 'owner') {
    const field = this._fieldFor(role);
    const settings = await PlatformSettings.getSettings();
    settings[field] = plans;
    settings.markModified(field);
    await settings.save();
    return plans;
  }

  static async countDocuments(filter = {}) {
    const role = filter?.subscriberRole || filter?.role || 'owner';
    const plans = await this._getPlans(role);
    return plans.length;
  }

  static async seedDefaultsIfEmpty(force = false, role = 'owner') {
    const r = normalizeRole(role);
    const field = this._fieldFor(r);
    const settings = await PlatformSettings.getSettings();
    if (force || !settings[field] || settings[field].length === 0) {
      const defs = getDefaults(r);
      settings[field] = defs;
      settings.markModified(field);
      await settings.save();
      return defs;
    }
    return this._getPlans(r);
  }

  static find(filter = {}) {
    const role = filter?.subscriberRole || filter?.role || 'owner';
    const promise = (async () => {
      let plans = await this._getPlans(role);
      if (filter && typeof filter === 'object') {
        if (filter.isActive !== undefined) {
          plans = plans.filter((p) => (p.isActive !== undefined ? p.isActive === filter.isActive : filter.isActive === true));
        }
        if (filter.planId) {
          plans = plans.filter((p) => p.planId === filter.planId);
        }
      }
      return plans;
    })();

    promise.sort = function (sortField) {
      return (async () => {
        const plans = await promise;
        if (sortField === 'displayOrder' || (sortField && typeof sortField === 'object' && sortField.displayOrder)) {
          return [...plans].sort((a, b) => (Number(a.displayOrder) || 0) - (Number(b.displayOrder) || 0));
        }
        return plans;
      })();
    };

    return promise;
  }

  static async findOne(filter = {}) {
    const role = filter?.subscriberRole || filter?.role || 'owner';
    const plans = await this._getPlans(role);
    if (filter.planId) {
      const exact = plans.find((p) => p.planId === filter.planId && (filter.isActive === undefined || p.isActive === filter.isActive));
      if (exact) return exact;
      const mapped = normalizePlanKey(filter.planId);
      return plans.find((p) => p.planId === mapped && (filter.isActive === undefined || p.isActive === filter.isActive)) || null;
    }
    if (filter._id) {
      return plans.find((p) => String(p._id) === String(filter._id)) || null;
    }
    return plans[0] || null;
  }

  static async findById(id, role = null) {
    if (role) {
      const plans = await this._getPlans(role);
      return plans.find((p) => String(p._id) === String(id) || p.planId === String(id)) || null;
    }
    for (const candidate of ['owner', 'vendor']) {
      const plans = await this._getPlans(candidate);
      const hit = plans.find((p) => String(p._id) === String(id) || p.planId === String(id));
      if (hit) return hit;
    }
    return null;
  }

  static async create(planData, role = null) {
    const r = normalizeRole(role || planData?.subscriberRole || planData?.role || 'owner');
    const plans = await this._getPlans(r);
    const newDoc = {
      ...planData,
      subscriberRole: r,
      _id: planData._id || new mongoose.Types.ObjectId().toString(),
      createdAt: new Date(),
      updatedAt: new Date()
    };
    plans.push(newDoc);
    await this._savePlans(plans, r);
    return newDoc;
  }

  static async findByIdAndUpdate(id, update, options = {}, role = null) {
    const rolesToCheck = role ? [normalizeRole(role)] : ['owner', 'vendor'];
    for (const r of rolesToCheck) {
      const plans = await this._getPlans(r);
      const idx = plans.findIndex((p) => String(p._id) === String(id) || p.planId === String(id));
      if (idx !== -1) {
        const existing = plans[idx];
        const updateData = update.$set ? update.$set : update;
        const updatedDoc = {
          ...existing,
          ...updateData,
          subscriberRole: r,
          updatedAt: new Date()
        };
        plans[idx] = updatedDoc;
        await this._savePlans(plans, r);
        return updatedDoc;
      }
    }
    return null;
  }

  static async findByIdAndDelete(id, role = null) {
    const rolesToCheck = role ? [normalizeRole(role)] : ['owner', 'vendor'];
    for (const r of rolesToCheck) {
      const plans = await this._getPlans(r);
      const idx = plans.findIndex((p) => String(p._id) === String(id) || p.planId === String(id));
      if (idx !== -1) {
        const removed = plans.splice(idx, 1)[0];
        await this._savePlans(plans, r);
        return removed;
      }
    }
    return null;
  }
}

module.exports = SubscriptionPlanAdapter;
