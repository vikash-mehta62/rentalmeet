'use client';

import { ShieldCheck, Award, Info, Wifi, Car, Wind, Sparkles, Utensils, Coffee } from 'lucide-react';

export function hasVenueActiveSubscription(venue) {
  if (!venue) return false;
  if (typeof venue.hasActiveSubscription === 'boolean') return venue.hasActiveSubscription;
  const plan = String(venue.ownerPlan || '').toLowerCase();
  return Boolean(plan && plan !== 'starter' && plan !== 'free');
}

/**
 * Justdial-inspired Verified & Trusted Badges
 * - `Trusted` is rendered when venue owner holds an active paid subscription
 * - `Verified` is rendered when venue passes profile/verification checks
 */
export function VenueTrustBadges({ venue, verified, showInfoFallback = true, size = 'sm', className = '' }) {
  const isVerified = typeof verified === 'boolean' ? verified : Boolean(venue?.isVerified);
  const isTrusted = hasVenueActiveSubscription(venue);

  const isMd = size === 'md';
  const pillCls = isMd
    ? 'px-2.5 py-1 text-[11px] gap-1.5 rounded-full'
    : 'px-2 py-0.5 text-[10px] gap-1 rounded-full';
  const iconCls = isMd ? 'w-3.5 h-3.5' : 'w-3 h-3';

  return (
    <div className={`inline-flex flex-wrap items-center gap-1.5 ${className}`}>
      {isTrusted && (
        <span
          title="Trusted Partner — Priority Verified Subscription"
          className={`inline-flex items-center font-extrabold tracking-wide uppercase bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 text-slate-950 border border-amber-200 shadow-md backdrop-blur-xs ${pillCls}`}
        >
          <Award className={`${iconCls} text-slate-950 stroke-[2.5]`} />
          <span>Trusted</span>
        </span>
      )}

      {isVerified ? (
        <span
          title="RentalMeet Verified Venue"
          className={`inline-flex items-center font-bold bg-gradient-to-r from-[#0076D7] to-[#005BB5] text-white border border-sky-300/60 shadow-md backdrop-blur-xs ${pillCls}`}
        >
          <ShieldCheck className={`${iconCls} text-white stroke-[2.5]`} />
          <span>Verified</span>
        </span>
      ) : (
        showInfoFallback && (
          <span
            title="Listed for Information — not yet fully verified"
            className={`inline-flex items-center font-bold bg-slate-700/90 text-white border border-slate-400/40 shadow-md backdrop-blur-xs ${pillCls}`}
          >
            <Info className={iconCls} />
            <span>Info</span>
          </span>
        )
      )}
    </div>
  );
}

/**
 * Computes consistent amenities list & remaining "+N more" count for venue cards.
 */
export function getVenueAmenitiesMeta(venue = {}) {
  const basic = Array.isArray(venue.amenities?.basic)
    ? venue.amenities.basic.filter((a) => a && a.available !== false && a.name)
    : [];
  const beverages = Array.isArray(venue.amenities?.beverages)
    ? venue.amenities.beverages.filter((b) => b && (b.name || typeof b === 'string'))
    : [];
  const refreshment = Array.isArray(venue.amenities?.refreshmentFood)
    ? venue.amenities.refreshmentFood.filter((f) => f && (f.name || typeof f === 'string'))
    : [];
  const thalis = Array.isArray(venue.amenities?.lunchThalis)
    ? venue.amenities.lunchThalis.filter((t) => t && (t.type || t.thaliType || t.name || typeof t === 'string'))
    : [];
  const additional = Array.isArray(venue.amenities?.additional)
    ? venue.amenities.additional.filter((a) => a && (a.name || typeof a === 'string'))
    : [];
  const hasKitchen = venue.amenities?.kitchenAccess?.available ? 1 : 0;
  const hasDining = venue.amenities?.diningArea?.available ? 1 : 0;
  const hasParking =
    venue.location?.parkingDetails?.type && venue.location.parkingDetails.type !== 'None' ? 1 : 0;

  const names = [
    ...basic.map((a) => a.name),
    ...beverages.map((b) => (typeof b === 'string' ? b : b.name)),
    ...refreshment.map((f) => (typeof f === 'string' ? f : f.name)),
    ...thalis.map((t) => (typeof t === 'string' ? t : t.type || t.thaliType || t.name)),
    ...additional.map((a) => (typeof a === 'string' ? a : a.name)),
  ].filter(Boolean);

  if (hasKitchen) names.push('Kitchen Access');
  if (hasDining) names.push('Dining Area');
  if (hasParking) names.push(`${venue.location.parkingDetails.type} Parking`);

  const uniqueNames = Array.from(new Set(names));
  const computedCount = uniqueNames.length;
  const totalCount =
    typeof venue.amenitiesCount === 'number' && venue.amenitiesCount > computedCount
      ? venue.amenitiesCount
      : computedCount;

  return {
    totalCount,
    names: uniqueNames,
    hasWifi: uniqueNames.some((n) => /wi-?fi|internet/i.test(n)),
    hasAc: uniqueNames.some((n) => /\bac\b|air\s*cond/i.test(n)),
    hasCatering: beverages.length + refreshment.length + thalis.length > 0,
    hasParking: Boolean(hasParking),
  };
}

export function VenueCardAmenitiesRow({ venue, foodType, FoodIcon }) {
  const meta = getVenueAmenitiesMeta(venue);
  // 3 compact feature icons are displayed + food badge = up to 4 highlighted items
  const shownSlots = 3;
  const extraCount = Math.max(0, meta.totalCount - shownSlots);

  return (
    <div
      className="flex flex-wrap items-center gap-2 text-gray-500 dark:text-slate-400"
      title={meta.names.length > 0 ? meta.names.join(', ') : 'Standard venue amenities'}
    >
      <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300" title={meta.hasWifi ? 'Wi-Fi Available' : 'Connectivity'}>
        <Wifi className="w-3.5 h-3.5" />
      </span>
      <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300" title={meta.hasParking ? 'Parking Available' : 'Air Conditioning & Comfort'}>
        {meta.hasParking ? <Car className="w-3.5 h-3.5" /> : <Wind className="w-3.5 h-3.5" />}
      </span>
      <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300" title={meta.hasCatering ? 'Beverages & Refreshments' : 'Event Facilities'}>
        {meta.hasCatering ? <Coffee className="w-3.5 h-3.5" /> : <Sparkles className="w-3.5 h-3.5" />}
      </span>
      {foodType && FoodIcon && (
        <span className="inline-flex items-center gap-1 bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-300 border border-emerald-100 dark:border-emerald-800 px-2 py-0.5 rounded-full text-xs font-semibold">
          <FoodIcon className="w-3.5 h-3.5" />
          {foodType}
        </span>
      )}
      {extraCount > 0 ? (
        <span className="text-xs font-semibold text-primary-600 dark:text-primary-400">
          +{extraCount} more
        </span>
      ) : meta.totalCount > 0 ? (
        <span className="text-xs font-medium text-gray-500 dark:text-slate-400">
          {meta.totalCount} amenities
        </span>
      ) : null}
    </div>
  );
}
