export const numberOr = (value, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export const roundMoney = (value) => Math.round(numberOr(value, 0) * 100) / 100;

export const normalizeFeeType = (value) => (value === 'fixed' ? 'fixed' : 'percentage');

const getDateDayIndex = (date) => {
  if (!date) return null;

  if (date instanceof Date) {
    return Number.isNaN(date.getTime()) ? null : date.getDay();
  }

  const text = String(date).trim();
  const dateOnly = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnly) {
    const [, year, month, day] = dateOnly;
    return new Date(Date.UTC(Number(year), Number(month) - 1, Number(day))).getUTCDay();
  }

  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? null : parsed.getDay();
};

export const isWeekendDate = (date) => {
  const day = getDateDayIndex(date);
  return day === 0 || day === 6;
};

export const getDateRateKey = (date) => (isWeekendDate(date) ? 'weekend' : 'weekday');

export const toLocalDateOnly = (value) => {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime())
      ? null
      : new Date(value.getFullYear(), value.getMonth(), value.getDate());
  }
  const text = String(value).trim();
  const ymd = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (ymd) {
    return new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]));
  }
  const d = new Date(text);
  return Number.isNaN(d.getTime()) ? null : new Date(d.getFullYear(), d.getMonth(), d.getDate());
};

export const getBookingDateList = (startDate, endDate) => {
  const start = toLocalDateOnly(startDate);
  if (!start) return [];
  const rawEnd = toLocalDateOnly(endDate);
  const end = rawEnd && rawEnd >= start ? rawEnd : start;

  const list = [];
  const cur = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  let safety = 0;
  while (cur <= end && safety < 60) {
    list.push(new Date(cur.getFullYear(), cur.getMonth(), cur.getDate()));
    cur.setDate(cur.getDate() + 1);
    safety += 1;
  }
  return list;
};

export const getMaxSelectableEndDate = (startDate, bookedDates = [], availableDays = []) => {
  const start = toLocalDateOnly(startDate);
  if (!start) return { maxDate: null, conflictDate: null };

  const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const bookedKeys = new Set(
    (bookedDates || [])
      .map(toLocalDateOnly)
      .filter(Boolean)
      .map((d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`)
  );

  let lastSafe = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const cur = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  for (let i = 1; i <= 60; i++) {
    cur.setDate(cur.getDate() + 1);
    const key = `${cur.getFullYear()}-${cur.getMonth()}-${cur.getDate()}`;
    const dayName = dayNames[cur.getDay()];
    const dayDisallowed = Array.isArray(availableDays) && availableDays.length > 0 && !availableDays.includes(dayName);
    if (bookedKeys.has(key) || dayDisallowed) {
      return {
        maxDate: lastSafe,
        conflictDate: new Date(cur.getFullYear(), cur.getMonth(), cur.getDate())
      };
    }
    lastSafe = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate());
  }
  return { maxDate: lastSafe, conflictDate: null };
};

export const positiveOr = (value, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

export const calculateProfileCompletion = (venue = {}) => {
  if (!venue) return 0;
  let score = 0;

  // 1. Basic Information (20%)
  if (venue.businessName) score += 5;
  if (venue.venueType && (Array.isArray(venue.venueType) ? venue.venueType.length > 0 : Boolean(venue.venueType))) score += 5;
  if (venue.capacity) score += 5;
  if (venue.foodType) score += 5;

  // 2. Location Details (15%)
  if (venue.location?.address) score += 5;
  if (venue.location?.city) score += 5;
  if (venue.location?.pincode && venue.location.pincode !== '000000') score += 5;

  // 3. Pricing Configuration (Mandatory 25%)
  const p = venue.pricing || {};
  const hasPricing = Boolean(
    (Number(p.perHour?.weekday) > 0 || Number(p.perHour?.weekend) > 0) ||
    (Number(p.halfDay?.weekday) > 0 || Number(p.halfDay?.weekend) > 0) ||
    (Number(p.fullDay?.weekday) > 0 || Number(p.fullDay?.weekend) > 0) ||
    (Number(p.onlyRent?.hourly?.rate) > 0 || Number(p.onlyRent?.halfDay?.rate) > 0 || Number(p.onlyRent?.fullDay?.rate) > 0) ||
    (Number(p.rentWithAmenities?.hourly?.rate) > 0 || Number(p.rentWithAmenities?.halfDay?.rate) > 0 || Number(p.rentWithAmenities?.fullDay?.rate) > 0) ||
    (Number(p.customPricing?.hourly?.rate) > 0 || Number(p.customPricing?.halfDay?.rate) > 0 || Number(p.customPricing?.fullDay?.rate) > 0) ||
    (p.perPax && Object.values(p.perPax).some(pkg => Number(pkg?.rate) > 0)) ||
    (Number(venue.startingPrice) > 0)
  );
  if (hasPricing) score += 25;

  // 4. Photos / Gallery (15%)
  const validImages = Array.isArray(venue.images) ? venue.images.filter(img => Boolean(typeof img === 'string' ? img.trim() : img?.url)) : [];
  const imgCount = validImages.length;
  const hasPhotos = imgCount >= 1;
  if (imgCount >= 1) score += 5;
  if (imgCount >= 3) score += 5;
  if (imgCount >= 5) score += 5;

  // 5. Verification / Bank Details / Facilities (25%)
  if (venue.documents?.verified) {
    score += 15;
    if (venue.bankDetails?.accountNumber || venue.bankDetails?.ifscCode) score += 5;
    if (venue.documents?.idProof?.number || venue.documents?.idProof?.frontUrl || venue.documents?.businessProof?.documentUrl) score += 5;
  } else {
    if (venue.bankDetails?.accountNumber || venue.bankDetails?.ifscCode) score += 5;
    if (venue.documents?.idProof?.number || venue.documents?.idProof?.frontUrl || venue.documents?.businessProof?.documentUrl) score += 10;
    if (venue.description && venue.description.length > 40) score += 5;
    if (venue.amenities?.basic?.some(a => a.available) || venue.additionalFacilities?.length > 0) score += 5;
  }

  let profileCompletion = Math.min(100, Math.max(0, score));

  // Strict Rule: If pricing is NOT configured, profile completion is capped at 65% so it can NEVER reach 70%
  if (!hasPricing || !hasPhotos) {
    profileCompletion = Math.min(65, profileCompletion);
  }

  return profileCompletion;
};

export const hasVenueConfiguredPhotos = (venue = {}) => {
  if (!venue || !Array.isArray(venue.images)) return false;
  return venue.images.some((img) => {
    const u = typeof img === 'string' ? img.trim() : String(img?.url || '').trim();
    return Boolean(u && u !== '/her-img2.jpg' && u !== '/hero-img.jpg');
  });
};

export const hasVenueConfiguredPricing = (venue = {}) => {
  if (!venue) return false;
  const p = venue.pricing || {};
  return Boolean(
    (Number(p.perHour?.weekday) > 0 || Number(p.perHour?.weekend) > 0) ||
    (Number(p.halfDay?.weekday) > 0 || Number(p.halfDay?.weekend) > 0) ||
    (Number(p.fullDay?.weekday) > 0 || Number(p.fullDay?.weekend) > 0) ||
    (Number(p.onlyRent?.hourly?.rate) > 0 || Number(p.onlyRent?.halfDay?.rate) > 0 || Number(p.onlyRent?.fullDay?.rate) > 0) ||
    (Number(p.rentWithAmenities?.hourly?.rate) > 0 || Number(p.rentWithAmenities?.halfDay?.rate) > 0 || Number(p.rentWithAmenities?.fullDay?.rate) > 0) ||
    (Number(p.customPricing?.hourly?.rate) > 0 || Number(p.customPricing?.halfDay?.rate) > 0 || Number(p.customPricing?.fullDay?.rate) > 0) ||
    (Array.isArray(p.customPricing?.packages) && p.customPricing.packages.some(sp => Number(sp?.hourlyRate) > 0 || Number(sp?.halfDayRate) > 0 || Number(sp?.fullDayRate) > 0)) ||
    (p.perPax && Object.values(p.perPax).some(pkg => Number(pkg?.rate) > 0)) ||
    (Number(venue.startingPrice) > 0) ||
    (Number(p.weekday) > 0 || Number(p.weekend) > 0)
  );
};

export const isVenueVerified = (venue = {}) => {
  if (!venue) return false;

  // Prefer authoritative verification flag computed by backend whenever present
  if (typeof venue.isVerified === 'boolean') {
    return venue.isVerified;
  }

  // Fallback for unsaved local preview drafts before backend computation
  const hasPricing = hasVenueConfiguredPricing(venue);
  if (!hasPricing || !hasVenueConfiguredPhotos(venue)) return false;
  const score = calculateProfileCompletion(venue);
  return score >= 70;
};

export const resolveCustomSpacePackage = (customPricing = {}, { customSpaceId, customSpaceName, selectedSpace } = {}) => {
  const packages = Array.isArray(customPricing?.packages) ? customPricing.packages : [];
  if (packages.length === 0) return null;

  const targetId = String(customSpaceId || selectedSpace?.spaceId || selectedSpace?._id || '').trim();
  const targetName = String(customSpaceName || selectedSpace?.name || '').trim().toLowerCase();

  if (targetId) {
    const byId = packages.find((p) => p && String(p._id || '') === targetId);
    if (byId) return byId;
  }
  if (targetName) {
    const byName = packages.find((p) => p && String(p.name || '').trim().toLowerCase() === targetName);
    if (byName) return byName;
  }
  return packages.find((p) => p && (Number(p.hourlyRate) > 0 || Number(p.halfDayRate) > 0 || Number(p.fullDayRate) > 0)) || null;
};

export const getVenueDurationBasePrice = (venue = {}, duration, date, options = {}) => {
  const pricing = venue?.pricing || {};
  const dayType = getDateRateKey(date);
  const hours = Math.max(1, parseInt(duration, 10) || 1);
  const { pricingModel, perPaxPackage, guestCount, customSpaceId, customSpaceName, selectedSpace } = options;

  const modelKey = String(pricingModel || '').toLowerCase().replace(/[\s_()\-]+/g, '');

  // 1. Per Pax Model Calculation
  if (modelKey === 'perpax' || pricingModel === 'Per Pax') {
    const perPaxConfig = pricing.perPax || {};
    const pkg = perPaxPackage || 'withoutFood';
    const resolvePerPaxConfig = (p) => {
      if (perPaxConfig[p]) return perPaxConfig[p];
      if ((p === 'breakfast' || p === 'onlyBreakfast') && perPaxConfig.breakfastOnly) return perPaxConfig.breakfastOnly;
      if (p === 'breakfastOnly' && (perPaxConfig.breakfast || perPaxConfig.onlyBreakfast)) return perPaxConfig.breakfast || perPaxConfig.onlyBreakfast;
      if ((p === 'breakfastLunch' || p === 'highTea') && (perPaxConfig.breakfastLunch || perPaxConfig.highTea)) return perPaxConfig.breakfastLunch || perPaxConfig.highTea;
      if ((p === 'lunch' || p === 'onlyLunch') && perPaxConfig.lunchOnly) return perPaxConfig.lunchOnly;
      if (p === 'lunchOnly' && (perPaxConfig.lunch || perPaxConfig.onlyLunch)) return perPaxConfig.lunch || perPaxConfig.onlyLunch;
      if ((p === 'dinner' || p === 'onlyDinner') && perPaxConfig.dinnerOnly) return perPaxConfig.dinnerOnly;
      if (p === 'dinnerOnly' && (perPaxConfig.dinner || perPaxConfig.onlyDinner)) return perPaxConfig.dinner || perPaxConfig.onlyDinner;
      if ((p === 'allMeals' || p === 'fullDayMeal') && (perPaxConfig.allMeals || perPaxConfig.fullDayMeal)) return perPaxConfig.allMeals || perPaxConfig.fullDayMeal;
      return perPaxConfig.withoutFood || {};
    };
    const pkgConfig = resolvePerPaxConfig(pkg);
    const rate = positiveOr(pkgConfig.rate, 0);
    const minPax = numberOr(pkgConfig.minPax, 1);
    const guests = Math.max(numberOr(guestCount, 1), minPax);
    if (rate > 0) {
      return roundMoney(rate * guests);
    }
  }

  // 2. Rent with Amenities Model Calculation
  if (modelKey === 'rentwithamenities' || modelKey === 'rentincludedamenities' || modelKey.includes('amenities') || pricingModel === 'Rent (Included Amenities)') {
    const rentAmenities = pricing.rentWithAmenities || {};
    if (hours === 1 || hours === 2) {
      const rate = positiveOr(rentAmenities.hourly?.rate, pricing.perHour?.[dayType]);
      if (rate > 0) return roundMoney(rate * hours);
    }
    if (hours === 4 || hours === 6) {
      const base = positiveOr(rentAmenities.halfDay?.rate, pricing.halfDay?.[dayType]);
      if (base > 0) {
        const extraHours = Math.max(0, hours - 6);
        const extraRate = positiveOr(rentAmenities.halfDay?.extraPerHour, positiveOr(rentAmenities.hourly?.extraPerHour, pricing.extraHourRate?.[dayType] || 0));
        return roundMoney(base + (extraHours * extraRate));
      }
    }
    if (hours === 8 || hours === 12) {
      const base = positiveOr(rentAmenities.fullDay?.rate, pricing.fullDay?.[dayType]);
      if (base > 0) {
        const extraHours = Math.max(0, hours - 12);
        const extraRate = positiveOr(rentAmenities.fullDay?.extraPerHour, positiveOr(rentAmenities.hourly?.extraPerHour, pricing.extraHourRate?.[dayType] || 0));
        return roundMoney(base + (extraHours * extraRate));
      }
    }
  }

  // 3. Only Rent Model Calculation
  if (modelKey === 'onlyrent' || pricingModel === 'Only Rent' || (!modelKey && pricing.onlyRent?.hourly?.rate)) {
    const onlyRent = pricing.onlyRent || {};
    if (hours === 1 || hours === 2) {
      const rate = positiveOr(onlyRent.hourly?.rate, pricing.perHour?.[dayType]);
      if (rate > 0) return roundMoney(rate * hours);
    }
    if (hours === 4 || hours === 6) {
      const base = positiveOr(onlyRent.halfDay?.rate, pricing.halfDay?.[dayType]);
      if (base > 0) {
        const extraHours = Math.max(0, hours - 6);
        const extraRate = positiveOr(onlyRent.halfDay?.extraPerHour, positiveOr(onlyRent.hourly?.extraPerHour, pricing.extraHourRate?.[dayType] || 0));
        return roundMoney(base + (extraHours * extraRate));
      }
    }
    if (hours === 8 || hours === 12) {
      const base = positiveOr(onlyRent.fullDay?.rate, pricing.fullDay?.[dayType]);
      if (base > 0) {
        const extraHours = Math.max(0, hours - 12);
        const extraRate = positiveOr(onlyRent.fullDay?.extraPerHour, positiveOr(onlyRent.hourly?.extraPerHour, pricing.extraHourRate?.[dayType] || 0));
        return roundMoney(base + (extraHours * extraRate));
      }
    }
  }

  // 4. Custom Price Model Calculation (supports multi-area customPricing.packages)
  const customModelKey = pricing.customPricing?.name ? String(pricing.customPricing.name).toLowerCase().replace(/[\s_()\-]+/g, '') : '';
  if (modelKey === 'custompricing' || modelKey === 'custompricemodel' || modelKey === 'custom' || (customModelKey && modelKey === customModelKey) || pricingModel === 'Custom Price Model') {
    const customPricing = pricing.customPricing || {};
    const matchedPkg = resolveCustomSpacePackage(customPricing, { customSpaceId, customSpaceName, selectedSpace });
    const hourlyRate = matchedPkg
      ? Number(matchedPkg.hourlyRate || 0)
      : positiveOr(customPricing.hourly?.rate, pricing.perHour?.[dayType]);
    const halfDayRate = matchedPkg
      ? Number(matchedPkg.halfDayRate || 0)
      : positiveOr(customPricing.halfDay?.rate, pricing.halfDay?.[dayType]);
    const fullDayRate = matchedPkg
      ? Number(matchedPkg.fullDayRate || 0)
      : positiveOr(customPricing.fullDay?.rate, pricing.fullDay?.[dayType]);

    if (hours === 1 || hours === 2) {
      if (hourlyRate > 0) return roundMoney(hourlyRate * hours);
      if (matchedPkg) return 0;
    }
    if (hours === 4 || hours === 6) {
      if (halfDayRate > 0) {
        const extraHours = Math.max(0, hours - 6);
        const extraRate = positiveOr(customPricing.halfDay?.extraPerHour, positiveOr(customPricing.hourly?.extraPerHour, pricing.extraHourRate?.[dayType] || 0));
        return roundMoney(halfDayRate + (extraHours * extraRate));
      }
      if (matchedPkg) return 0;
    }
    if (hours === 8 || hours === 12) {
      if (fullDayRate > 0) {
        const extraHours = Math.max(0, hours - 12);
        const extraRate = positiveOr(customPricing.fullDay?.extraPerHour, positiveOr(customPricing.hourly?.extraPerHour, pricing.extraHourRate?.[dayType] || 0));
        return roundMoney(fullDayRate + (extraHours * extraRate));
      }
      if (matchedPkg) return 0;
    }
  }

  // 5. Standard Hourly / Half Day / Full Day fallback
  if (hours === 1 || hours === 2) {
    const rate = positiveOr(pricing.perHour?.[dayType], positiveOr(pricing.rentWithAmenities?.hourly?.rate, pricing.onlyRent?.hourly?.rate || 0));
    return roundMoney(rate * hours);
  }
  if (hours === 4 || hours === 6) {
    const base = positiveOr(pricing.halfDay?.[dayType], positiveOr(pricing.rentWithAmenities?.halfDay?.rate, pricing.onlyRent?.halfDay?.rate || 0));
    if (base > 0) {
      const extraHours = Math.max(0, hours - 4);
      const extraRate = positiveOr(pricing.extraHourRate?.[dayType], 0);
      return roundMoney(base + (extraHours * extraRate));
    }
  }
  if (hours === 8 || hours === 12) {
    const base = positiveOr(pricing.fullDay?.[dayType], positiveOr(pricing.rentWithAmenities?.fullDay?.rate, pricing.onlyRent?.fullDay?.rate || 0));
    if (base > 0) {
      const extraHours = Math.max(0, hours - 8);
      const extraRate = positiveOr(pricing.extraHourRate?.[dayType], 0);
      return roundMoney(base + (extraHours * extraRate));
    }
  }

  // 5. Proportional / General Hourly fallback for other durations
  const perHourRate = positiveOr(pricing.perHour?.[dayType], positiveOr(pricing.rentWithAmenities?.hourly?.rate, pricing.onlyRent?.hourly?.rate || 0));
  if (perHourRate > 0) {
    return roundMoney(perHourRate * hours);
  }

  return 0;
};

export const normalizeCustomPlatformFee = (custom = {}, settings = {}) => {
  const feeType = normalizeFeeType(custom?.feeType);
  const feeValue = numberOr(
    custom?.feeValue,
    feeType === 'percentage' ? 5 : 0
  );
  const platformCGSTRate = numberOr(
    custom?.platformCGSTRate ?? custom?.cgstRate,
    numberOr(settings?.platformCGST, 9)
  );
  const platformSGSTRate = numberOr(
    custom?.platformSGSTRate ?? custom?.sgstRate,
    numberOr(settings?.platformSGST, 9)
  );

  return {
    enabled: Boolean(custom?.enabled),
    feeType,
    feeValue,
    platformCGSTRate,
    platformSGSTRate
  };
};

export const normalizeCustomGST = (custom = {}, settings = {}) => {
  const hasSplitRates = custom?.cgstRate !== undefined || custom?.sgstRate !== undefined;
  const legacyRate = numberOr(custom?.rate, 18);
  const cgstRate = hasSplitRates ? numberOr(custom?.cgstRate, 0) : legacyRate / 2;
  const sgstRate = hasSplitRates ? numberOr(custom?.sgstRate, 0) : legacyRate / 2;
  const hsnCode = custom?.hsnCode || settings?.venueHSN || '9973';

  return {
    enabled: Boolean(custom?.enabled),
    rate: numberOr(custom?.rate, cgstRate + sgstRate),
    cgstRate,
    sgstRate,
    hsnCode
  };
};

export const getPlatformSettingsFee = (settings = {}) => {
  const feeType = normalizeFeeType(settings?.platformFeeType || settings?.platformFee?.feeType);
  const feeValue = numberOr(
    settings?.platformFeeValue !== undefined
      ? settings.platformFeeValue
      : (settings?.platformFee?.feeValue ?? settings?.platformFeePercentage),
    5
  );
  return { feeType, feeValue };
};

export const getVenuePricingMeta = (venue = {}, settings = {}, subtotal = 0) => {
  const meta = venue?.publicPricingMeta || {};
  const custom = normalizeCustomPlatformFee(venue?.customPlatformFee, settings);
  const globalFee = getPlatformSettingsFee(settings);

  // Default fee type & value
  let platformFeeType = normalizeFeeType(
    meta.platformFeeType || (custom.enabled ? custom.feeType : globalFee.feeType)
  );
  let platformFeeValue = numberOr(
    meta.platformFeeValue !== undefined
      ? meta.platformFeeValue
      : (custom.enabled ? custom.feeValue : globalFee.feeValue),
    platformFeeType === 'percentage' ? 5 : 0
  );
  let platformCGSTRate = numberOr(meta.platformCGSTRate, custom.enabled ? custom.platformCGSTRate : numberOr(settings?.platformCGST, 9));
  let platformSGSTRate = numberOr(meta.platformSGSTRate, custom.enabled ? custom.platformSGSTRate : numberOr(settings?.platformSGST, 9));
  let platformFeeSource = meta.platformFeeSource || (custom.enabled ? 'venue' : 'global');
  let platformFeeSlab = null;
  const platformMultiplierRule = !custom.enabled && settings?.venueCustomMultiplierRule?.enabled ? settings.venueCustomMultiplierRule : null;

  // Slab matching if venue doesn't have custom override and slabs are enabled
  if (!custom.enabled && settings?.venueCostSlabsEnabled !== false && Array.isArray(settings?.venueCostSlabs) && settings.venueCostSlabs.length > 0 && subtotal > 0) {
    const cost = numberOr(subtotal, 0);
    const sortedSlabs = [...settings.venueCostSlabs].sort((a, b) => numberOr(a.minCost, 0) - numberOr(b.minCost, 0));
    const matchingSlab = sortedSlabs.find(slab => {
      const min = numberOr(slab.minCost, 0);
      const max = slab.maxCost !== null && slab.maxCost !== undefined && slab.maxCost !== '' && Number(slab.maxCost) > 0 ? Number(slab.maxCost) : Infinity;
      return cost >= min && cost <= max;
    });

    if (matchingSlab) {
      platformFeeType = normalizeFeeType(matchingSlab.feeType);
      platformFeeValue = numberOr(matchingSlab.feeValue, 5);
      platformCGSTRate = numberOr(matchingSlab.cgst, 9);
      platformSGSTRate = numberOr(matchingSlab.sgst, 9);
      platformFeeSource = 'slab';
      platformFeeSlab = matchingSlab.label || null;
    }
  }

  const explicitRawTaxType = venue?.taxSettings?.taxType || venue?.taxSettings?.gstType;
  const normalizeTaxType = (t) => {
    const val = String(t || '').trim();
    if (!val) return '';
    if (val === 'Not Applicable' || val === 'GST Not Applicable') return 'GST Not Applicable';
    if (val === 'Included (Inclusive)' || val === 'GST Included') return 'GST Included';
    if (val === 'Extra (Exclusive)' || val === 'GST Extra') return 'GST Extra';
    return val;
  };
  const normalizedExplicitTaxType = normalizeTaxType(explicitRawTaxType);
  const customGST = normalizeCustomGST(venue?.customGST, settings);
  const explicitZeroRate = !customGST.enabled && venue?.taxSettings?.gstRate !== undefined && venue?.taxSettings?.gstRate !== null && Number(venue.taxSettings.gstRate) === 0;

  let taxType = meta.taxType || normalizedExplicitTaxType || 'GST Extra';
  const venueHasGST = taxType !== 'GST Not Applicable' && !explicitZeroRate && (
    meta.venueHasGST !== undefined
      ? Boolean(meta.venueHasGST)
      : Boolean(
          normalizedExplicitTaxType ||
          venue?.ownerInfo?.hasGST ||
          venue?.ownerInfo?.gstNumber ||
          venue?.taxSettings?.gstin ||
          venue?.documents?.gstNumber ||
          customGST.enabled
        )
  );

  if (!venueHasGST) {
    taxType = 'GST Not Applicable';
  }
  const isTaxIncluded = venueHasGST && taxType === 'GST Included';
  const isTaxNotApplicable = !venueHasGST || taxType === 'GST Not Applicable';

  let totalRate = null;
  let hsnCode = meta.venueHSN || (customGST.enabled ? customGST.hsnCode : (settings?.venueHSN || '9973'));

  if (!isTaxNotApplicable) {
    if (customGST.enabled) {
      totalRate = customGST.cgstRate + customGST.sgstRate;
    } else if (venue?.taxSettings?.gstRate !== undefined && venue?.taxSettings?.gstRate !== null && venue?.taxSettings?.gstRate !== '') {
      totalRate = numberOr(venue.taxSettings.gstRate, null);
    }
    if (totalRate === null) {
      totalRate = numberOr(meta.venueCGSTRate, numberOr(settings?.venueCGST, 9)) + numberOr(meta.venueSGSTRate, numberOr(settings?.venueSGST, 9));
    }
  } else {
    totalRate = 0;
  }

  const venueCGSTRate = venueHasGST ? roundMoney(totalRate / 2) : 0;
  const venueSGSTRate = venueHasGST ? roundMoney(totalRate - venueCGSTRate) : 0;
  const gstRate = venueCGSTRate + venueSGSTRate;

  return {
    taxType,
    isTaxIncluded,
    isTaxNotApplicable,
    venueHasGST,
    venueCGSTRate,
    venueSGSTRate,
    gstRate,
    venueHSN: hsnCode,
    platformFeeSource,
    platformFeeType,
    platformFeeValue,
    platformFeePercentage: platformFeeType === 'percentage' ? platformFeeValue : 0,
    platformFeeSlab,
    platformMultiplierRule,
    platformCGSTRate,
    platformSGSTRate
  };
};

export const getVenueMultiDayBasePrice = (venue = {}, duration, startDate, endDate, options = {}) => {
  const isFullDay = String(duration) === '8' || String(duration) === '12';
  if (!isFullDay || !endDate) {
    return getVenueDurationBasePrice(venue, duration, startDate, options);
  }
  const dates = getBookingDateList(startDate, endDate);
  if (dates.length <= 1) {
    return getVenueDurationBasePrice(venue, duration, startDate, options);
  }
  return roundMoney(
    dates.reduce((sum, dt) => sum + getVenueDurationBasePrice(venue, duration, dt, options), 0)
  );
};

export const calculatePlatformFee = (subtotal, feeType, feeValue, multiplierRule = null) => {
  const cost = numberOr(subtotal, 0);
  const baseFee = normalizeFeeType(feeType) === 'fixed'
    ? roundMoney(feeValue)
    : roundMoney((cost * numberOr(feeValue, 0)) / 100);

  let extraMultiplierFee = 0;
  if (multiplierRule?.enabled && cost > numberOr(multiplierRule.thresholdAmount, 0) && numberOr(multiplierRule.stepAmount, 0) > 0) {
    const excess = cost - numberOr(multiplierRule.thresholdAmount, 0);
    const steps = Math.ceil(excess / numberOr(multiplierRule.stepAmount, 1000));
    const mult = numberOr(multiplierRule.multiplier, 1);
    extraMultiplierFee = steps * numberOr(multiplierRule.feePerStep, 0) * mult;
    if (multiplierRule.maxCap !== null && multiplierRule.maxCap !== undefined && Number(multiplierRule.maxCap) > 0) {
      extraMultiplierFee = Math.min(extraMultiplierFee, Number(multiplierRule.maxCap));
    }
  }

  return roundMoney(baseFee + extraMultiplierFee);
};

export const formatPlatformFeeLabel = (feeType, feeValue) => {
  const value = numberOr(feeValue, 0);
  return normalizeFeeType(feeType) === 'fixed'
    ? `Fixed Rs.${value.toLocaleString('en-IN')}`
    : `${value}%`;
};

/**
 * Checks if online bookings are currently open for a venue.
 * Handles normal daytime windows (e.g. 08:00 to 22:00) as well as
 * overnight windows (e.g. 06:00 to 02:00 next day).
 */
export const isOnlineBookingOpen = (availability) => {
  if (!availability) return true;

  const schedule = availability.onlineBookingSchedule?.enabled !== false && availability.onlineBookingSchedule?.openingTime
    ? availability.onlineBookingSchedule
    : {
        openingTime: availability.openingTime || '06:00',
        closingTime: availability.closingTime || '02:00'
      };

  const opening = schedule.openingTime || '06:00';
  const closing = schedule.closingTime || '02:00';

  const [openH, openM] = opening.split(':').map(Number);
  const [closeH, closeM] = closing.split(':').map(Number);

  const now = new Date();
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const openMinutes = openH * 60 + (openM || 0);
  const closeMinutes = closeH * 60 + (closeM || 0);

  if (openMinutes <= closeMinutes) {
    // Normal window, e.g., 08:00 (480) to 22:00 (1320)
    return currentMinutes >= openMinutes && currentMinutes <= closeMinutes;
  } else {
    // Overnight window, e.g., 06:00 (360) to 02:00 next day (120)
    // Active if >= 06:00 OR <= 02:00
    return currentMinutes >= openMinutes || currentMinutes <= closeMinutes;
  }
};

/**
 * Calculates the minimum selectable booking date based on venue's advance booking rule.
 * Rules supported: "1 Day", "2 Days", ..., "6 Days", "1 Week", "2 Weeks", ..., "4 Weeks"
 */
export const getMinAdvanceBookingDate = (advanceRule) => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);

  if (!advanceRule) {
    d.setDate(d.getDate() + 1);
    return d;
  }

  const text = String(advanceRule).toLowerCase().trim();
  let daysToAdd = 1;

  if (text.includes('week')) {
    const match = text.match(/\d+/);
    const weeks = match ? parseInt(match[0], 10) : 1;
    daysToAdd = weeks * 7;
  } else if (text.includes('day')) {
    const match = text.match(/\d+/);
    daysToAdd = match ? parseInt(match[0], 10) : 1;
  } else if (text.includes('48 hours')) {
    daysToAdd = 2;
  } else if (text.includes('24 hours')) {
    daysToAdd = 1;
  } else {
    daysToAdd = 1;
  }

  d.setDate(d.getDate() + daysToAdd);
  return d;
};

export const formatTime12Hour = (timeStr) => {
  if (!timeStr) return '';
  const [h, m] = timeStr.split(':').map(Number);
  const period = h < 12 ? 'AM' : 'PM';
  const h12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
  return `${String(h12).padStart(2, '0')}:${String(m || 0).padStart(2, '0')} ${period}`;
};

/**
 * Calculates the accurate minimum starting price across all enabled models:
 * hourly, halfDay, fullDay, onlyRent, rentWithAmenities, and perPax.
 */
export const getVenueStartingPrice = (venue = {}) => {
  const p = venue?.pricing || {};
  const candidates = [];

  // 1. Standard Rates
  if (Number(p?.perHour?.weekday) > 0) candidates.push({ val: Number(p.perHour.weekday), label: '/hour' });
  if (Number(p?.perHour?.weekend) > 0) candidates.push({ val: Number(p.perHour.weekend), label: '/hour' });
  if (Number(p?.halfDay?.weekday) > 0) candidates.push({ val: Number(p.halfDay.weekday), label: '/half day' });
  if (Number(p?.halfDay?.weekend) > 0) candidates.push({ val: Number(p.halfDay.weekend), label: '/half day' });
  if (Number(p?.fullDay?.weekday) > 0) candidates.push({ val: Number(p.fullDay.weekday), label: '/full day' });
  if (Number(p?.fullDay?.weekend) > 0) candidates.push({ val: Number(p.fullDay.weekend), label: '/full day' });

  // 2. onlyRent model
  const onlyRent = p?.onlyRent || {};
  if (Number(onlyRent.hourly?.rate) > 0) candidates.push({ val: Number(onlyRent.hourly.rate), label: '/hour' });
  if (Number(onlyRent.halfDay?.rate) > 0) candidates.push({ val: Number(onlyRent.halfDay.rate), label: '/half day' });
  if (Number(onlyRent.fullDay?.rate) > 0) candidates.push({ val: Number(onlyRent.fullDay.rate), label: '/full day' });

  // 3. rentWithAmenities model
  const rentWithAmenities = p?.rentWithAmenities || {};
  if (Number(rentWithAmenities.hourly?.rate) > 0) candidates.push({ val: Number(rentWithAmenities.hourly.rate), label: '/hour' });
  if (Number(rentWithAmenities.halfDay?.rate) > 0) candidates.push({ val: Number(rentWithAmenities.halfDay.rate), label: '/half day' });
  if (Number(rentWithAmenities.fullDay?.rate) > 0) candidates.push({ val: Number(rentWithAmenities.fullDay.rate), label: '/full day' });

  // 3b. customPricing model & sub-spaces/packages
  const customPricing = p?.customPricing || {};
  if (Number(customPricing.hourly?.rate) > 0) candidates.push({ val: Number(customPricing.hourly.rate), label: '/hour' });
  if (Number(customPricing.halfDay?.rate) > 0) candidates.push({ val: Number(customPricing.halfDay.rate), label: '/half day' });
  if (Number(customPricing.fullDay?.rate) > 0) candidates.push({ val: Number(customPricing.fullDay.rate), label: '/full day' });
  if (Array.isArray(customPricing.packages)) {
    customPricing.packages.forEach((sp) => {
      if (Number(sp?.hourlyRate) > 0) candidates.push({ val: Number(sp.hourlyRate), label: '/hour' });
      if (Number(sp?.halfDayRate) > 0) candidates.push({ val: Number(sp.halfDayRate), label: '/half day' });
      if (Number(sp?.fullDayRate) > 0) candidates.push({ val: Number(sp.fullDayRate), label: '/full day' });
    });
  }

  // 4. perPax model
  const perPax = p?.perPax || {};
  Object.values(perPax).forEach((pkg) => {
    if (Number(pkg?.rate) > 0) {
      candidates.push({ val: Number(pkg.rate), label: '/pax' });
    }
  });

  if (candidates.length === 0) {
    return { amount: 0, label: '', formatted: '₹0' };
  }

  // Find lowest price candidate > 0
  const minCandidate = candidates.reduce((min, curr) => (curr.val < min.val ? curr : min), candidates[0]);
  return {
    amount: minCandidate.val,
    label: minCandidate.label,
    formatted: `₹${minCandidate.val.toLocaleString('en-IN')}`
  };
};

export const isQuantityBasicAmenity = (amenity) => {
  const rateType = String(amenity?.rateType || '').trim();
  return ['Per Use', 'Per Unit', 'Per Hour', 'Per Person'].includes(rateType);
};

export const getAmenityQuantity = (category, item, quantities = {}, fallback = 0) => {
  if (!item) return fallback;
  const qMap = quantities || {};
  const has = (k) => k && qMap[k] !== undefined && qMap[k] !== null;

  if (category === 'basic') {
    const key = `basic_${item.name}`;
    return has(key) ? Math.max(0, numberOr(qMap[key], 0)) : (item.quantity !== undefined ? Math.max(0, numberOr(item.quantity, 0)) : fallback);
  }
  if (category === 'beverages') {
    for (const k of [`beverage_${item.name}`, `beverages_${item.name}`]) {
      if (has(k)) return Math.max(0, numberOr(qMap[k], 0));
    }
    return item.quantity !== undefined ? Math.max(0, numberOr(item.quantity, 0)) : fallback;
  }
  if (category === 'refreshmentFood') {
    for (const k of [`food_${item.name}`, `refreshmentFood_${item.name}`]) {
      if (has(k)) return Math.max(0, numberOr(qMap[k], 0));
    }
    return item.quantity !== undefined ? Math.max(0, numberOr(item.quantity, 0)) : fallback;
  }
  if (category === 'lunchThalis') {
    const tName = item.name || item.thaliType;
    const keys = [
      `thali_${item.name}`,
      `thali_${item.thaliType}_${item.category}`,
      `thali_${tName}`,
      `lunchThalis_${item.thaliType}_${item.category}`,
      `lunchThalis_${tName}_${item.category}`
    ];
    for (const k of keys) {
      if (has(k)) return Math.max(0, numberOr(qMap[k], 0));
    }
    return item.quantity !== undefined ? Math.max(0, numberOr(item.quantity, 0)) : fallback;
  }
  if (category === 'additional') {
    const key = `additional_${item.name}`;
    if (has(key)) return Math.max(0, numberOr(qMap[key], 0));
    return item.quantity !== undefined ? Math.max(0, numberOr(item.quantity, 0)) : fallback;
  }
  return fallback;
};

export const calculateSelectedAmenitiesTotal = (selectedAmenities = {}, quantities = {}) => {
  let total = 0;

  (selectedAmenities?.basic || []).forEach((amenity) => {
    const isPaid = amenity?.type ? amenity.type === 'Paid' : numberOr(amenity?.rate, 0) > 0;
    if (!isPaid) return;
    const rate = numberOr(amenity?.rate, 0);
    if (isQuantityBasicAmenity(amenity)) {
      const qty = getAmenityQuantity('basic', amenity, quantities, 0);
      total += roundMoney(rate * qty);
    } else {
      total += roundMoney(rate);
    }
  });

  (selectedAmenities?.beverages || []).forEach((bev) => {
    const qty = getAmenityQuantity('beverages', bev, quantities, 0);
    total += roundMoney(numberOr(bev?.ratePerUnit, 0) * qty);
  });

  (selectedAmenities?.refreshmentFood || []).forEach((food) => {
    const qty = getAmenityQuantity('refreshmentFood', food, quantities, 0);
    total += roundMoney(numberOr(food?.ratePerPlate, 0) * qty);
  });

  (selectedAmenities?.lunchThalis || []).forEach((thali) => {
    const qty = getAmenityQuantity('lunchThalis', thali, quantities, 0);
    total += roundMoney(numberOr(thali?.ratePerPlate, 0) * qty);
  });

  (selectedAmenities?.additional || []).forEach((fac) => {
    const isPaid = fac?.type ? fac.type === 'Paid' : numberOr(fac?.charges ?? fac?.rate, 0) > 0;
    if (!isPaid) return;
    const charges = numberOr(fac?.charges ?? fac?.rate, 0);
    const qty = getAmenityQuantity('additional', fac, quantities, 1);
    total += roundMoney(charges * qty);
  });

  return roundMoney(total);
};

export const buildSelectedAmenitiesPayload = (selectedAmenities = {}, quantities = {}, parkingOptions = null) => {
  const payload = {
    basic: (selectedAmenities?.basic || []).map((amenity) => {
      const isQty = isQuantityBasicAmenity(amenity);
      const qty = isQty ? getAmenityQuantity('basic', amenity, quantities, 1) : 1;
      const rate = numberOr(amenity?.rate, 0);
      const isPaid = amenity?.type ? amenity.type === 'Paid' : rate > 0;
      return {
        name: amenity.name,
        type: amenity.type,
        rate,
        rateType: amenity.rateType || 'Fixed',
        quantity: qty,
        total: isPaid ? roundMoney(rate * (isQty ? qty : 1)) : 0
      };
    }),
    beverages: (selectedAmenities?.beverages || []).map((bev) => {
      const qty = getAmenityQuantity('beverages', bev, quantities, 1);
      const ratePerUnit = numberOr(bev?.ratePerUnit, 0);
      return {
        name: bev.name,
        ratePerUnit,
        brand: bev.brand || '',
        quantity: qty,
        total: roundMoney(ratePerUnit * qty)
      };
    }),
    refreshmentFood: (selectedAmenities?.refreshmentFood || []).map((food) => {
      const qty = getAmenityQuantity('refreshmentFood', food, quantities, 1);
      const ratePerPlate = numberOr(food?.ratePerPlate, 0);
      return {
        name: food.name,
        ratePerPlate,
        items: food.items || '',
        quantity: qty,
        total: roundMoney(ratePerPlate * qty)
      };
    }),
    lunchThalis: (selectedAmenities?.lunchThalis || []).map((thali) => {
      const qty = getAmenityQuantity('lunchThalis', thali, quantities, 1);
      const ratePerPlate = numberOr(thali?.ratePerPlate, 0);
      const thaliType = thali.thaliType || thali.name || '';
      const category = thali.category || thali.foodType || '';
      return {
        thaliType,
        name: thali.name || thaliType,
        category,
        ratePerPlate,
        numberOfItems: thali.numberOfItems || 0,
        itemNames: thali.itemNames || '',
        quantity: qty,
        total: roundMoney(ratePerPlate * qty)
      };
    }),
    additional: (selectedAmenities?.additional || []).map((fac) => {
      const qty = getAmenityQuantity('additional', fac, quantities, 1);
      const charges = numberOr(fac?.charges ?? fac?.rate, 0);
      const isPaid = fac?.type ? fac.type === 'Paid' : charges > 0;
      return {
        ...fac,
        quantity: qty,
        total: isPaid ? roundMoney(charges * qty) : 0
      };
    })
  };

  if (parkingOptions) {
    payload.parking = {
      cars: Number(parkingOptions.cars || 0),
      twoWheelers: Number(parkingOptions.twoWheelers || 0),
      charges: numberOr(parkingOptions.charges, 0)
    };
  }

  return payload;
};

export const calculateVenueTaxesAndFees = ({ subtotal = 0, venue = {}, settings = {}, pricingMetaOverride = null }) => {
  const safeSubtotal = roundMoney(numberOr(subtotal, 0));
  const pricingMeta = pricingMetaOverride || getVenuePricingMeta(venue, settings || {}, safeSubtotal);
  const venueCGSTRate = numberOr(pricingMeta.venueCGSTRate, 0);
  const venueSGSTRate = numberOr(pricingMeta.venueSGSTRate, 0);
  const gstRate = venueCGSTRate + venueSGSTRate;
  const isTaxIncluded = Boolean(pricingMeta.isTaxIncluded);
  const isTaxNotApplicable = Boolean(pricingMeta.isTaxNotApplicable || gstRate <= 0);

  let netSubtotal = safeSubtotal;
  let venueCGST = 0;
  let venueSGST = 0;
  let gst = 0;
  let venuePayable = safeSubtotal;

  if (isTaxNotApplicable) {
    netSubtotal = safeSubtotal;
    venueCGST = 0;
    venueSGST = 0;
    gst = 0;
    venuePayable = safeSubtotal;
  } else if (isTaxIncluded) {
    netSubtotal = roundMoney(safeSubtotal / (1 + (gstRate / 100)));
    gst = roundMoney(safeSubtotal - netSubtotal);
    venueCGST = roundMoney(gst / 2);
    venueSGST = roundMoney(gst - venueCGST);
    venuePayable = safeSubtotal;
  } else {
    netSubtotal = safeSubtotal;
    venueCGST = roundMoney((safeSubtotal * venueCGSTRate) / 100);
    venueSGST = roundMoney((safeSubtotal * venueSGSTRate) / 100);
    gst = roundMoney(venueCGST + venueSGST);
    venuePayable = roundMoney(safeSubtotal + gst);
  }

  const platformFee = calculatePlatformFee(
    safeSubtotal,
    pricingMeta.platformFeeType,
    pricingMeta.platformFeeValue,
    pricingMeta.platformMultiplierRule
  );
  const platformCGSTRate = numberOr(pricingMeta.platformCGSTRate, 9);
  const platformSGSTRate = numberOr(pricingMeta.platformSGSTRate, 9);
  const platformFeeCGST = roundMoney((platformFee * platformCGSTRate) / 100);
  const platformFeeSGST = roundMoney((platformFee * platformSGSTRate) / 100);
  const platformFeeGST = roundMoney(platformFeeCGST + platformFeeSGST);
  const platformFeeTotal = roundMoney(platformFee + platformFeeGST);
  const total = roundMoney(venuePayable + platformFeeTotal);

  return {
    pricingMeta,
    subtotal: safeSubtotal,
    netSubtotal,
    taxType: pricingMeta.taxType,
    isTaxIncluded,
    isTaxNotApplicable,
    venueHasGST: Boolean(pricingMeta.venueHasGST),
    venueHSN: pricingMeta.venueHSN || '9973',
    venueCGSTRate,
    venueSGSTRate,
    gstRate,
    venueCGST,
    venueSGST,
    gst,
    venuePayable,
    platformFee,
    platformFeeSource: pricingMeta.platformFeeSource,
    platformFeeSlab: pricingMeta.platformFeeSlab,
    platformFeeType: pricingMeta.platformFeeType,
    platformFeeValue: pricingMeta.platformFeeValue,
    platformFeeRate: pricingMeta.platformFeeValue,
    platformFeePercentage: pricingMeta.platformFeePercentage,
    platformFeeLabel: formatPlatformFeeLabel(pricingMeta.platformFeeType, pricingMeta.platformFeeValue),
    platformFeeCGST,
    platformFeeSGST,
    platformFeeCGSTRate: platformCGSTRate,
    platformFeeSGSTRate: platformSGSTRate,
    platformCGSTRate,
    platformSGSTRate,
    platformFeeGST,
    platformFeeTotal,
    total
  };
};


