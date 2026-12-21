const toPlain = (value) => {
  if (!value) return {};
  if (typeof value.toObject === 'function') {
    return value.toObject({ virtuals: false, versionKey: false });
  }
  return value;
};

const numberOr = (value, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const positiveOr = (value, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const roundMoney = (value) => Math.round(numberOr(value, 0) * 100) / 100;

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

const toDateKey = (value) => {
  if (!value) return null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    const dateOnly = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (dateOnly) return trimmed;
  }
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  // Use local calendar date when time component exists (matches IST client pickers),
  // or UTC date when stored at exact UTC midnight.
  const isUtcMidnight = d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0 && d.getUTCMilliseconds() === 0;
  const year = isUtcMidnight ? d.getUTCFullYear() : d.getFullYear();
  const month = String((isUtcMidnight ? d.getUTCMonth() : d.getMonth()) + 1).padStart(2, '0');
  const day = String(isUtcMidnight ? d.getUTCDate() : d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const buildBookingDateSequence = (bookingDate, endDate, bookingType) => {
  const startKey = toDateKey(bookingDate);
  if (!startKey) return { daysCount: 1, dateKeys: [], startKey: null, endKey: null };

  const endKeyCandidate = bookingType === 'fullday' && endDate ? toDateKey(endDate) : startKey;
  const endKey = endKeyCandidate && endKeyCandidate >= startKey ? endKeyCandidate : startKey;

  const [sy, sm, sd] = startKey.split('-').map(Number);
  const [ey, em, ed] = endKey.split('-').map(Number);
  const cur = new Date(Date.UTC(sy, sm - 1, sd));
  const last = new Date(Date.UTC(ey, em - 1, ed));

  const dateKeys = [];
  let safety = 0;
  while (cur <= last && safety < 60) {
    const y = cur.getUTCFullYear();
    const m = String(cur.getUTCMonth() + 1).padStart(2, '0');
    const d = String(cur.getUTCDate()).padStart(2, '0');
    dateKeys.push(`${y}-${m}-${d}`);
    cur.setUTCDate(cur.getUTCDate() + 1);
    safety += 1;
  }

  return {
    daysCount: Math.max(1, dateKeys.length),
    dateKeys,
    startKey,
    endKey: dateKeys[dateKeys.length - 1] || startKey
  };
};

const isWeekendDate = (date) => {
  const day = getDateDayIndex(date);
  return day === 0 || day === 6;
};

const normalizeFeeType = (value) => (value === 'fixed' ? 'fixed' : 'percentage');

const normalizeCustomPlatformFee = (customPlatformFee = {}, settings = {}) => {
  const custom = toPlain(customPlatformFee);
  const platformSettings = toPlain(settings);
  const feeType = normalizeFeeType(custom.feeType);
  const feeValue = numberOr(
    custom.feeValue,
    feeType === 'percentage' ? 5 : 0
  );
  const platformCGSTRate = numberOr(
    custom.platformCGSTRate ?? custom.cgstRate,
    numberOr(platformSettings.platformCGST, 9)
  );
  const platformSGSTRate = numberOr(
    custom.platformSGSTRate ?? custom.sgstRate,
    numberOr(platformSettings.platformSGST, 9)
  );

  return {
    enabled: Boolean(custom.enabled),
    feeType,
    feeValue,
    platformCGSTRate,
    platformSGSTRate
  };
};

const normalizeCustomGST = (customGST = {}, settings = {}) => {
  const custom = toPlain(customGST);
  const platformSettings = toPlain(settings);
  const legacyRate = numberOr(custom.rate, 18);
  const hasSplitRates = custom.cgstRate !== undefined || custom.sgstRate !== undefined;
  const cgstRate = hasSplitRates
    ? numberOr(custom.cgstRate, 0)
    : legacyRate / 2;
  const sgstRate = hasSplitRates
    ? numberOr(custom.sgstRate, 0)
    : legacyRate / 2;
  const hsnCode = custom.hsnCode || platformSettings.venueHSN || '9973';

  return {
    enabled: Boolean(custom.enabled),
    rate: numberOr(custom.rate, cgstRate + sgstRate),
    cgstRate,
    sgstRate,
    hsnCode
  };
};

const matchCostSlab = (rawSlabs = [], subtotal = 0) => {
  const slabs = [...(rawSlabs || [])]
    .filter(slab => slab && slab.isActive !== false)
    .sort((a, b) => numberOr(a.minCost, 0) - numberOr(b.minCost, 0));
  if (!Array.isArray(slabs) || slabs.length === 0 || subtotal <= 0) return null;
  const cost = numberOr(subtotal, 0);
  return slabs.find(slab => {
    const min = numberOr(slab.minCost, 0);
    const max = slab.maxCost !== null && slab.maxCost !== undefined && slab.maxCost !== '' && Number(slab.maxCost) > 0 ? Number(slab.maxCost) : Infinity;
    return cost >= min && cost <= max;
  }) || null;
};

const getVenueOwnerPlatformFeeConfig = (settings, subtotal = 0) => {
  const platformSettings = toPlain(settings);
  const matchingSlab = platformSettings.venueOwnerCostSlabsEnabled === false
    ? null
    : matchCostSlab(platformSettings.venueOwnerCostSlabs, subtotal);
  if (!matchingSlab) {
    return {
      source: 'none',
      slabLabel: null,
      type: 'percentage',
      value: 0,
      cgstRate: numberOr(platformSettings.platformCGST, 9),
      sgstRate: numberOr(platformSettings.platformSGST, 9)
    };
  }
  return {
    source: 'owner_slab',
    slabLabel: matchingSlab.label || '',
    type: normalizeFeeType(matchingSlab.feeType),
    value: numberOr(matchingSlab.feeValue, 0),
    cgstRate: numberOr(matchingSlab.cgst, 9),
    sgstRate: numberOr(matchingSlab.sgst, 9)
  };
};

const getVenuePlatformFeeConfig = (venue, settings, subtotal = 0) => {
  const value = toPlain(venue);
  const platformSettings = toPlain(settings);
  const custom = normalizeCustomPlatformFee(value.customPlatformFee, platformSettings);

  // 1. Venue-specific custom platform fee override
  if (custom.enabled) {
    return {
      source: 'venue',
      type: custom.feeType,
      value: custom.feeValue,
      cgstRate: custom.platformCGSTRate,
      sgstRate: custom.platformSGSTRate
    };
  }

  // 2. Category-wise / Cost-slab-wise platform fee
  const slabsEnabled = platformSettings.venueCostSlabsEnabled !== false;
  const multiplierRule = platformSettings.venueCustomMultiplierRule?.enabled ? platformSettings.venueCustomMultiplierRule : null;
  const matchingSlab = slabsEnabled ? matchCostSlab(platformSettings.venueCostSlabs, subtotal) : null;

  if (matchingSlab) {
    return {
      source: 'slab',
      slabLabel: matchingSlab.label || '',
      type: normalizeFeeType(matchingSlab.feeType),
      value: numberOr(matchingSlab.feeValue, 5),
      cgstRate: numberOr(matchingSlab.cgst, 9),
      sgstRate: numberOr(matchingSlab.sgst, 9),
      multiplierRule
    };
  }

  // 3. Fallback to default global platform fee
  const type = normalizeFeeType(platformSettings.platformFeeType);
  const fallbackValue = platformSettings.platformFeeValue !== undefined
    ? platformSettings.platformFeeValue
    : platformSettings.platformFeePercentage;

  return {
    source: 'global',
    type,
    value: numberOr(fallbackValue, 5),
    cgstRate: numberOr(platformSettings.platformCGST, 9),
    sgstRate: numberOr(platformSettings.platformSGST, 9),
    multiplierRule
  };
};

const calculatePlatformFeeAmount = (subtotal, feeConfig) => {
  const config = feeConfig || { type: 'percentage', value: 0 };
  const cost = numberOr(subtotal, 0);
  const baseFee = config.type === 'fixed'
    ? roundMoney(config.value)
    : roundMoney((cost * numberOr(config.value, 0)) / 100);

  let extraMultiplierFee = 0;
  const rule = config.multiplierRule;
  if (rule?.enabled && cost > numberOr(rule.thresholdAmount, 0) && numberOr(rule.stepAmount, 0) > 0) {
    const excess = cost - numberOr(rule.thresholdAmount, 0);
    const steps = Math.ceil(excess / numberOr(rule.stepAmount, 1000));
    const mult = numberOr(rule.multiplier, 1);
    extraMultiplierFee = steps * numberOr(rule.feePerStep, 0) * mult;
    if (rule.maxCap !== null && rule.maxCap !== undefined && Number(rule.maxCap) > 0) {
      extraMultiplierFee = Math.min(extraMultiplierFee, Number(rule.maxCap));
    }
  }

  return roundMoney(baseFee + extraMultiplierFee);
};

const normalizeVenueTaxType = (rawType) => {
  const t = String(rawType || '').trim();
  if (!t) return '';
  if (t === 'Not Applicable' || t === 'GST Not Applicable') return 'GST Not Applicable';
  if (t === 'Included (Inclusive)' || t === 'GST Included') return 'GST Included';
  if (t === 'Extra (Exclusive)' || t === 'GST Extra') return 'GST Extra';
  return t;
};

const getVenueGSTConfig = (venue, settings) => {
  const value = toPlain(venue);
  const platformSettings = toPlain(settings);
  const explicitRawType = value.taxSettings?.taxType || value.taxSettings?.gstType;
  const normalizedExplicitType = normalizeVenueTaxType(explicitRawType);
  const taxType = normalizedExplicitType || 'GST Extra';
  const customEnabled = Boolean(value.customGST?.enabled);
  const explicitZeroRate = !customEnabled && value.taxSettings?.gstRate !== undefined && value.taxSettings?.gstRate !== null && Number(value.taxSettings.gstRate) === 0;

  if (taxType === 'GST Not Applicable' || explicitZeroRate) {
    return {
      hasGST: false,
      taxType: 'GST Not Applicable',
      isTaxIncluded: false,
      isTaxNotApplicable: true,
      cgstRate: 0,
      sgstRate: 0,
      totalRate: 0,
      hsnCode: value.taxSettings?.hsnCode || platformSettings.venueHSN || '9973'
    };
  }

  // Strict GST check: Venue must be registered under GST or explicitly configured tax settings
  const hasGST = Boolean(
    normalizedExplicitType ||
    value.ownerInfo?.hasGST ||
    value.ownerInfo?.gstNumber ||
    value.taxSettings?.gstin ||
    value.documents?.gstNumber ||
    customEnabled
  );

  if (!hasGST) {
    return {
      hasGST: false,
      taxType: 'GST Not Applicable',
      isTaxIncluded: false,
      isTaxNotApplicable: true,
      cgstRate: 0,
      sgstRate: 0,
      totalRate: 0,
      hsnCode: value.taxSettings?.hsnCode || platformSettings.venueHSN || '9973'
    };
  }

  let totalRate = null;
  let hsnCode = value.taxSettings?.hsnCode || platformSettings.venueHSN || '9973';

  if (customEnabled) {
    const custom = normalizeCustomGST(value.customGST, platformSettings);
    totalRate = custom.cgstRate + custom.sgstRate;
    hsnCode = custom.hsnCode;
  } else if (value.taxSettings?.gstRate !== undefined && value.taxSettings?.gstRate !== null && value.taxSettings?.gstRate !== '') {
    totalRate = numberOr(value.taxSettings.gstRate, null);
  }

  if (totalRate === null) {
    const cgstRate = numberOr(platformSettings.venueCGST, 9);
    const sgstRate = numberOr(platformSettings.venueSGST, 9);
    totalRate = cgstRate + sgstRate;
  }

  const cgstRate = roundMoney(totalRate / 2);
  const sgstRate = roundMoney(totalRate - cgstRate);

  return {
    hasGST: true,
    taxType,
    isTaxIncluded: taxType === 'GST Included',
    isTaxNotApplicable: false,
    cgstRate,
    sgstRate,
    totalRate,
    hsnCode
  };
};

const parseTimeToMinutes = (value) => {
  if (!value) return null;
  const text = String(value).trim();
  const match = text.match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
  if (!match) return null;

  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const period = match[3]?.toUpperCase();
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;

  if (period === 'PM' && hours < 12) hours += 12;
  if (period === 'AM' && hours === 12) hours = 0;

  return hours * 60 + minutes;
};

const getDurationHours = ({ bookingType, startTime, endTime, fallback }) => {
  const fallbackHours = numberOr(fallback, 0);
  if (bookingType === 'halfday') return fallbackHours || 4;
  if (bookingType === 'fullday') return fallbackHours || 8;

  const startMinutes = parseTimeToMinutes(startTime);
  const endMinutes = parseTimeToMinutes(endTime);
  if (startMinutes !== null && endMinutes !== null) {
    let diff = endMinutes - startMinutes;
    if (diff <= 0) diff += 24 * 60;
    return Math.max(1, roundMoney(diff / 60));
  }

  return fallbackHours || 1;
};

const resolveCustomSpacePackage = (customPricing = {}, { customSpaceId, customSpaceName, selectedSpace } = {}) => {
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

const calculateBasePrice = ({ venue, bookingType, bookingDate, durationHours, pricingModel, perPaxPackage, guestCount, customSpaceId, customSpaceName, selectedSpace }) => {
  const value = toPlain(venue);
  const dayType = isWeekendDate(bookingDate) ? 'weekend' : 'weekday';
  const pricing = value.pricing || {};

  // Normalize model key
  const modelKey = String(pricingModel || '').toLowerCase().replace(/[\s_()\-]+/g, '');

  // 1. Per Pax Model Calculation
  if (modelKey === 'perpax' || bookingType === 'per_pax' || bookingType === 'perpax') {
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

  const isHalfDay = bookingType === 'halfday' || (!bookingType && (durationHours === 4 || durationHours === 6));
  const isFullDay = bookingType === 'fullday' || (!bookingType && (durationHours === 8 || durationHours === 12));
  const isHourly = bookingType === 'hourly' || (!isHalfDay && !isFullDay);

  // 2. Rent with Amenities Model Calculation
  if (modelKey === 'rentwithamenities' || modelKey === 'rentincludedamenities' || modelKey.includes('amenities')) {
    const rentAmenities = pricing.rentWithAmenities || {};
    if (isHourly) {
      const rate = positiveOr(rentAmenities.hourly?.rate, pricing.perHour?.[dayType]);
      if (rate > 0) return roundMoney(rate * numberOr(durationHours, 1));
    }
    if (isHalfDay) {
      const base = positiveOr(rentAmenities.halfDay?.rate, pricing.halfDay?.[dayType]);
      if (base > 0) {
        const extraHours = Math.max(0, numberOr(durationHours, 6) - 6);
        const extraRate = positiveOr(rentAmenities.halfDay?.extraPerHour, positiveOr(rentAmenities.hourly?.extraPerHour, pricing.extraHourRate?.[dayType] || 0));
        return roundMoney(base + (extraHours * extraRate));
      }
    }
    if (isFullDay) {
      const base = positiveOr(rentAmenities.fullDay?.rate, pricing.fullDay?.[dayType]);
      if (base > 0) {
        const extraHours = Math.max(0, numberOr(durationHours, 12) - 12);
        const extraRate = positiveOr(rentAmenities.fullDay?.extraPerHour, positiveOr(rentAmenities.hourly?.extraPerHour, pricing.extraHourRate?.[dayType] || 0));
        return roundMoney(base + (extraHours * extraRate));
      }
    }
  }

  // 3. Only Rent Model Calculation
  if (modelKey === 'onlyrent' || (!modelKey && pricing.onlyRent?.hourly?.rate)) {
    const onlyRent = pricing.onlyRent || {};
    if (isHourly) {
      const rate = positiveOr(onlyRent.hourly?.rate, pricing.perHour?.[dayType]);
      if (rate > 0) return roundMoney(rate * numberOr(durationHours, 1));
    }
    if (isHalfDay) {
      const base = positiveOr(onlyRent.halfDay?.rate, pricing.halfDay?.[dayType]);
      if (base > 0) {
        const extraHours = Math.max(0, numberOr(durationHours, 6) - 6);
        const extraRate = positiveOr(onlyRent.halfDay?.extraPerHour, positiveOr(onlyRent.hourly?.extraPerHour, pricing.extraHourRate?.[dayType] || 0));
        return roundMoney(base + (extraHours * extraRate));
      }
    }
    if (isFullDay) {
      const base = positiveOr(onlyRent.fullDay?.rate, pricing.fullDay?.[dayType]);
      if (base > 0) {
        const extraHours = Math.max(0, numberOr(durationHours, 12) - 12);
        const extraRate = positiveOr(onlyRent.fullDay?.extraPerHour, positiveOr(onlyRent.hourly?.extraPerHour, pricing.extraHourRate?.[dayType] || 0));
        return roundMoney(base + (extraHours * extraRate));
      }
    }
  }

  // 4. Custom Price Model Calculation (supports multi-area customPricing.packages)
  const customModelKey = pricing.customPricing?.name ? String(pricing.customPricing.name).toLowerCase().replace(/[\s_()\-]+/g, '') : '';
  if (modelKey === 'custompricing' || modelKey === 'custompricemodel' || modelKey === 'custom' || (customModelKey && modelKey === customModelKey)) {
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

    if (isHourly) {
      if (hourlyRate > 0) return roundMoney(hourlyRate * numberOr(durationHours, 1));
      if (matchedPkg) return 0;
    }
    if (isHalfDay) {
      if (halfDayRate > 0) {
        const extraHours = Math.max(0, numberOr(durationHours, 6) - 6);
        const extraRate = positiveOr(customPricing.halfDay?.extraPerHour, positiveOr(customPricing.hourly?.extraPerHour, pricing.extraHourRate?.[dayType] || 0));
        return roundMoney(halfDayRate + (extraHours * extraRate));
      }
      if (matchedPkg) return 0;
    }
    if (isFullDay) {
      if (fullDayRate > 0) {
        const extraHours = Math.max(0, numberOr(durationHours, 12) - 12);
        const extraRate = positiveOr(customPricing.fullDay?.extraPerHour, positiveOr(customPricing.hourly?.extraPerHour, pricing.extraHourRate?.[dayType] || 0));
        return roundMoney(fullDayRate + (extraHours * extraRate));
      }
      if (matchedPkg) return 0;
    }
  }

  // 5. Standard Hourly / Half Day / Full Day fallback
  if (isHourly) {
    const rate = positiveOr(pricing.perHour?.[dayType], positiveOr(pricing.rentWithAmenities?.hourly?.rate, pricing.onlyRent?.hourly?.rate || 0));
    return roundMoney(rate * numberOr(durationHours, 1));
  }
  if (bookingType === 'halfday') {
    const base = positiveOr(pricing.halfDay?.[dayType], positiveOr(pricing.rentWithAmenities?.halfDay?.rate, pricing.onlyRent?.halfDay?.rate || 0));
    if (base > 0) {
      const extraHours = Math.max(0, numberOr(durationHours, 4) - 4);
      const extraRate = positiveOr(pricing.extraHourRate?.[dayType], 0);
      return roundMoney(base + (extraHours * extraRate));
    }
  }
  if (bookingType === 'fullday') {
    const base = positiveOr(pricing.fullDay?.[dayType], positiveOr(pricing.rentWithAmenities?.fullDay?.rate, pricing.onlyRent?.fullDay?.rate || 0));
    if (base > 0) {
      const extraHours = Math.max(0, numberOr(durationHours, 8) - 8);
      const extraRate = positiveOr(pricing.extraHourRate?.[dayType], 0);
      return roundMoney(base + (extraHours * extraRate));
    }
  }

  // 5. Proportional fallback
  const perHourRate = positiveOr(pricing.perHour?.[dayType], positiveOr(pricing.rentWithAmenities?.hourly?.rate, pricing.onlyRent?.hourly?.rate || 0));
  if (perHourRate > 0) {
    return roundMoney(perHourRate * numberOr(durationHours, 1));
  }

  return 0;
};

const isQuantityBasicRateType = (rateType) =>
  ['Per Use', 'Per Unit', 'Per Hour', 'Per Person'].includes(String(rateType || '').trim());

const findByNameCI = (list = [], name = '') => {
  const target = String(name || '').trim().toLowerCase();
  if (!target || !Array.isArray(list)) return null;
  return list.find((item) => String(item?.name || '').trim().toLowerCase() === target) || null;
};

const resolveLunchThaliRate = (venueObj = {}, thali = {}) => {
  const targetNames = [thali.name, thali.thaliType]
    .map((s) => String(s || '').trim().toLowerCase())
    .filter(Boolean);

  // 1. New cateringFacility.lunchDinner structure
  const lunchDinner = venueObj?.cateringFacility?.lunchDinner || [];
  for (const cand of lunchDinner) {
    const cname = String(cand?.name || '').trim().toLowerCase();
    if (cname && targetNames.includes(cname)) {
      return numberOr(cand.ratePerPlate, thali.ratePerPlate ?? 0);
    }
  }

  // 2. Legacy amenities.lunchThalis nested structure (thaliType + categories[])
  const legacyThalis = venueObj?.amenities?.lunchThalis || [];
  const catLower = String(thali.category || '').trim().toLowerCase();
  for (const lt of legacyThalis) {
    const ltName = String(lt?.thaliType || lt?.type || '').trim().toLowerCase();
    for (const c of lt?.categories || []) {
      const catName = String(c?.category || '').trim().toLowerCase();
      const combined = `${ltName} (${catName})`;
      if (
        (targetNames.includes(combined)) ||
        (targetNames.includes(ltName) && (!catLower || catLower === catName))
      ) {
        return numberOr(c?.ratePerPlate, thali.ratePerPlate ?? 0);
      }
    }
  }

  return numberOr(thali.ratePerPlate ?? thali.rate, 0);
};

const calculateAmenitiesTotal = (selectedAmenities, venue) => {
  if (!selectedAmenities) return 0;
  const value = toPlain(venue);
  let total = 0;

  // 1. Basic Amenities (Paid: Fixed OR Per Use / Per Unit / Per Hour / Per Person)
  if (Array.isArray(selectedAmenities.basic)) {
    for (const a of selectedAmenities.basic) {
      if (!a) continue;
      const dbBasic = findByNameCI(value?.amenities?.basic, a.name);
      const isPaid = dbBasic ? dbBasic.type === 'Paid' : (a.type === 'Paid' || a.charges > 0 || a.rate > 0);
      if (!isPaid) continue;

      const rateType = dbBasic?.rateType || a.rateType || 'Fixed';
      const unitRate = dbBasic
        ? numberOr(dbBasic.rate ?? dbBasic.charges, 0)
        : numberOr(a.charges ?? a.rate, 0);

      if (isQuantityBasicRateType(rateType)) {
        const qty = a.quantity !== undefined ? Math.max(0, numberOr(a.quantity, 0)) : 1;
        total += roundMoney(unitRate * qty);
      } else {
        const fallbackAmt = dbBasic ? unitRate : numberOr(a.charges ?? a.rate ?? a.total, 0);
        total += roundMoney(fallbackAmt);
      }
    }
  }

  // 2. Beverages
  if (Array.isArray(selectedAmenities.beverages)) {
    const dbBevs = [...(value?.cateringFacility?.beverages || []), ...(value?.amenities?.beverages || [])];
    for (const b of selectedAmenities.beverages) {
      if (!b) continue;
      const dbBev = findByNameCI(dbBevs, b.name);
      const qty = b.quantity !== undefined ? Math.max(0, numberOr(b.quantity, 0)) : 1;
      const rate = dbBev ? numberOr(dbBev.ratePerUnit ?? dbBev.rate, 0) : numberOr(b.ratePerUnit ?? b.rate, 0);
      total += roundMoney(qty * rate);
    }
  }

  // 3. Refreshment Food (Breakfast)
  if (Array.isArray(selectedAmenities.refreshmentFood)) {
    const dbFoods = [...(value?.cateringFacility?.breakfast || []), ...(value?.amenities?.refreshmentFood || [])];
    for (const f of selectedAmenities.refreshmentFood) {
      if (!f) continue;
      const dbFood = findByNameCI(dbFoods, f.name);
      const plates = (f.plates ?? f.quantity) !== undefined ? Math.max(0, numberOr(f.plates ?? f.quantity, 0)) : 1;
      const rate = dbFood ? numberOr(dbFood.ratePerPlate ?? dbFood.rate, 0) : numberOr(f.ratePerPlate ?? f.rate, 0);
      total += roundMoney(plates * rate);
    }
  }

  // 4. Lunch Thalis / Buffets
  if (Array.isArray(selectedAmenities.lunchThalis)) {
    for (const t of selectedAmenities.lunchThalis) {
      if (!t) continue;
      const plates = (t.plates ?? t.quantity) !== undefined ? Math.max(0, numberOr(t.plates ?? t.quantity, 0)) : 1;
      const rate = resolveLunchThaliRate(value, t);
      total += roundMoney(plates * rate);
    }
  }

  // 5. Additional Facilities
  if (Array.isArray(selectedAmenities.additional)) {
    const dbAdd = [...(value?.additionalFacilities || []), ...(value?.amenities?.additional || [])];
    for (const fac of selectedAmenities.additional) {
      if (!fac) continue;
      const dbFac = findByNameCI(dbAdd, fac.name);
      const isPaid = dbFac ? dbFac.type === 'Paid' : (fac.type === 'Paid' || fac.charges > 0);
      if (!isPaid) continue;
      const charges = dbFac ? numberOr(dbFac.charges ?? dbFac.rate, 0) : numberOr(fac.charges ?? fac.rate, 0);
      const qty = fac.quantity !== undefined ? Math.max(0, numberOr(fac.quantity, 0)) : 1;
      total += roundMoney(charges * qty);
    }
  }

  return roundMoney(total);
};

const calculateVenueBookingPrice = ({
  venue,
  settings,
  bookingDate,
  endDate,
  startTime,
  endTime,
  bookingType,
  selectedAmenities,
  durationHours: explicitDurationHours,
  basePriceOverride,
  platformFeeConfig: platformFeeConfigOverride,
  venueGSTConfig: venueGSTConfigOverride,
  pricingModel,
  perPaxPackage,
  guestCount,
  customSpaceId,
  customSpaceName,
  selectedSpace
}) => {
  const value = toPlain(venue);
  const resolvedSelectedPkg = resolveCustomSpacePackage(value?.pricing?.customPricing, {
    customSpaceId,
    customSpaceName,
    selectedSpace
  });
  const dateSeq = buildBookingDateSequence(bookingDate, endDate, bookingType);
  const daysCount = bookingType === 'fullday' ? dateSeq.daysCount : 1;
  const singleDayHours = getDurationHours({
    bookingType,
    startTime,
    endTime,
    fallback: explicitDurationHours
  });
  const durationHours = bookingType === 'fullday' && daysCount > 1
    ? roundMoney(singleDayHours * daysCount)
    : singleDayHours;

  let basePrice = 0;
  if (basePriceOverride !== undefined) {
    basePrice = roundMoney(basePriceOverride);
  } else if (bookingType === 'fullday' && daysCount > 1 && dateSeq.dateKeys.length > 0) {
    basePrice = roundMoney(
      dateSeq.dateKeys.reduce(
        (sum, dateKey) =>
          sum +
          calculateBasePrice({
            venue,
            bookingType,
            bookingDate: dateKey,
            durationHours: singleDayHours,
            pricingModel,
            perPaxPackage,
            guestCount,
            customSpaceId,
            customSpaceName,
            selectedSpace
          }),
        0
      )
    );
  } else {
    basePrice = calculateBasePrice({ venue, bookingType, bookingDate, durationHours: singleDayHours, pricingModel, perPaxPackage, guestCount, customSpaceId, customSpaceName, selectedSpace });
  }
  const amenitiesTotal = calculateAmenitiesTotal(selectedAmenities, venue);
  const subtotal = roundMoney(basePrice + amenitiesTotal);
  const venueGSTConfig = venueGSTConfigOverride || getVenueGSTConfig(venue, settings);
  const isTaxIncluded = venueGSTConfig.taxType === 'GST Included';
  const isTaxNotApplicable = venueGSTConfig.taxType === 'GST Not Applicable' || !venueGSTConfig.hasGST;

  let netSubtotal = subtotal;
  let venueCGST = 0;
  let venueSGST = 0;
  let gst = 0;
  let venuePayable = subtotal;

  if (isTaxNotApplicable) {
    netSubtotal = subtotal;
    venueCGST = 0;
    venueSGST = 0;
    gst = 0;
    venuePayable = subtotal;
  } else if (isTaxIncluded) {
    // Rental rates ALREADY INCLUDE GST -> Break down GST internally without adding to customer total!
    netSubtotal = roundMoney(subtotal / (1 + (venueGSTConfig.totalRate / 100)));
    gst = roundMoney(subtotal - netSubtotal);
    venueCGST = roundMoney(gst / 2);
    venueSGST = roundMoney(gst - venueCGST);
    venuePayable = subtotal; // Venue receives gross subtotal (inclusive of GST)
  } else {
    // GST Extra -> Add GST on top of subtotal!
    netSubtotal = subtotal;
    venueCGST = roundMoney((subtotal * numberOr(venueGSTConfig.cgstRate, 0)) / 100);
    venueSGST = roundMoney((subtotal * numberOr(venueGSTConfig.sgstRate, 0)) / 100);
    gst = roundMoney(venueCGST + venueSGST);
    venuePayable = roundMoney(subtotal + gst);
  }

  const platformFeeConfig = platformFeeConfigOverride || getVenuePlatformFeeConfig(venue, settings, subtotal);
  const platformFee = calculatePlatformFeeAmount(subtotal, platformFeeConfig);
  const platformFeeCGSTRate = numberOr(platformFeeConfig.cgstRate, numberOr(toPlain(settings).platformCGST, 9));
  const platformFeeSGSTRate = numberOr(platformFeeConfig.sgstRate, numberOr(toPlain(settings).platformSGST, 9));
  const platformFeeCGST = roundMoney((platformFee * platformFeeCGSTRate) / 100);
  const platformFeeSGST = roundMoney((platformFee * platformFeeSGSTRate) / 100);
  const platformFeeGST = roundMoney(platformFeeCGST + platformFeeSGST);
  const platformFeeTotal = roundMoney(platformFee + platformFeeGST);

  // Venue Owner Platform Fee Deduction (deducted from owner wallet payout, NOT charged to customer)
  const ownerPlatformFeeConfig = getVenueOwnerPlatformFeeConfig(settings, subtotal);
  const ownerPlatformFee = calculatePlatformFeeAmount(subtotal, ownerPlatformFeeConfig);
  const ownerPlatformFeeCGSTRate = ownerPlatformFee > 0 ? numberOr(ownerPlatformFeeConfig.cgstRate, 9) : 0;
  const ownerPlatformFeeSGSTRate = ownerPlatformFee > 0 ? numberOr(ownerPlatformFeeConfig.sgstRate, 9) : 0;
  const ownerPlatformFeeCGST = ownerPlatformFee > 0 ? roundMoney((ownerPlatformFee * ownerPlatformFeeCGSTRate) / 100) : 0;
  const ownerPlatformFeeSGST = ownerPlatformFee > 0 ? roundMoney((ownerPlatformFee * ownerPlatformFeeSGSTRate) / 100) : 0;
  const ownerPlatformFeeGST = roundMoney(ownerPlatformFeeCGST + ownerPlatformFeeSGST);
  const ownerPlatformFeeTotal = roundMoney(ownerPlatformFee + ownerPlatformFeeGST);

  const total = roundMoney(venuePayable + platformFeeTotal);

  return {
    basePrice,
    amenitiesTotal,
    subtotal,
    durationHours,
    daysCount,
    bookedDateKeys: dateSeq.dateKeys,
    netSubtotal,
    taxType: venueGSTConfig.taxType || 'GST Extra',
    isTaxIncluded,
    isTaxNotApplicable,
    venuePayable,
    venueHasGST: Boolean(venueGSTConfig.hasGST),
    venueCGST,
    venueCGSTRate: numberOr(venueGSTConfig.cgstRate, 0),
    venueSGST,
    venueSGSTRate: numberOr(venueGSTConfig.sgstRate, 0),
    venueHSN: venueGSTConfig.hsnCode || '9973',
    gst,
    gstRate: numberOr(venueGSTConfig.cgstRate, 0) + numberOr(venueGSTConfig.sgstRate, 0),
    platformFee,
    platformFeeSource: platformFeeConfig.source || 'snapshot',
    platformFeeSlab: platformFeeConfig.slabLabel || null,
    platformFeeType: platformFeeConfig.type,
    platformFeeValue: numberOr(platformFeeConfig.value, 0),
    platformFeeRate: numberOr(platformFeeConfig.value, 0),
    platformFeePercentage: platformFeeConfig.type === 'percentage' ? numberOr(platformFeeConfig.value, 0) : 0,
    platformFeeCGST,
    platformFeeCGSTRate,
    platformFeeSGST,
    platformFeeSGSTRate,
    platformFeeGST,
    platformFeeTotal,
    ownerPlatformFee,
    ownerPlatformFeeSource: ownerPlatformFeeConfig.source || 'none',
    ownerPlatformFeeSlab: ownerPlatformFeeConfig.slabLabel || null,
    ownerPlatformFeeType: ownerPlatformFeeConfig.type,
    ownerPlatformFeeValue: numberOr(ownerPlatformFeeConfig.value, 0),
    ownerPlatformFeeCGST,
    ownerPlatformFeeCGSTRate,
    ownerPlatformFeeSGST,
    ownerPlatformFeeSGSTRate,
    ownerPlatformFeeGST,
    ownerPlatformFeeTotal,
    pricingModel: pricingModel || null,
    perPaxPackage: perPaxPackage || null,
    selectedSpace:
      String(pricingModel || '').toLowerCase().includes('custom') && resolvedSelectedPkg
        ? {
            spaceId: String(resolvedSelectedPkg._id || ''),
            name: resolvedSelectedPkg.name || '',
            description: resolvedSelectedPkg.description || '',
            capacity: resolvedSelectedPkg.capacity || '',
            photo: resolvedSelectedPkg.photo || '',
            hourlyRate: Number(resolvedSelectedPkg.hourlyRate || 0),
            halfDayRate: Number(resolvedSelectedPkg.halfDayRate || 0),
            fullDayRate: Number(resolvedSelectedPkg.fullDayRate || 0)
          }
        : null,
    guestCount: guestCount || null,
    discount: 0,
    couponCode: null,
    total
  };
};

/**
 * Shared authoritative checkout calculator used by both Razorpay order creation and booking creation.
 * Ensures pre-payment order amount, coupon discount, and post-payment verification always agree.
 */
const computeAuthoritativeVenueCheckout = async ({ venue, settings, body = {}, CouponModel = null }) => {
  const pb = body.priceBreakdown || {};
  const incomingSelectedSpace = pb.selectedSpace || body.selectedSpace || null;
  const bookingType = body.bookingType || 'fullday';
  const serverPrice = calculateVenueBookingPrice({
    venue,
    settings,
    bookingDate: body.bookingDate,
    endDate: bookingType === 'fullday' ? body.endDate : undefined,
    startTime: body.startTime,
    endTime: body.endTime,
    bookingType,
    selectedAmenities: body.selectedAmenities || {},
    durationHours: pb.durationHours,
    pricingModel: pb.pricingModel || body.pricingModel || body.selectedPricingModel,
    perPaxPackage: pb.perPaxPackage || body.perPaxPackage,
    guestCount: body.guestCount || body.guests,
    customSpaceId: body.customSpaceId,
    customSpaceName: body.customSpaceName,
    selectedSpace: incomingSelectedSpace
  });

  const preCouponAmount = serverPrice.total;
  let appliedCoupon = null;
  let discountAmount = 0;
  let finalAmount = preCouponAmount;

  const rawCouponCode = body.couponCode ? String(body.couponCode).toUpperCase().trim() : '';
  const venueId = venue?._id || body.venue || null;

  if (rawCouponCode && CouponModel) {
    let coupon = venueId
      ? await CouponModel.findOne({ code: rawCouponCode, venue: venueId, isActive: true })
      : null;
    if (!coupon) {
      coupon = await CouponModel.findOne({ code: rawCouponCode, venue: null, isActive: true });
    }
    if (coupon) {
      const now = new Date();
      const expired = coupon.expiryDate && now > new Date(coupon.expiryDate);
      const limitReached = coupon.maxUses !== null && coupon.maxUses !== undefined && coupon.usedCount >= coupon.maxUses;
      const belowMin = preCouponAmount < numberOr(coupon.minBookingAmount, 0);

      if (!expired && !limitReached && !belowMin) {
        const appliesTo = coupon.appliesTo || 'total';
        let applicableAmount = preCouponAmount;
        if (appliesTo === 'platformFee') applicableAmount = serverPrice.platformFeeTotal || 0;
        else if (appliesTo === 'amenities') applicableAmount = serverPrice.amenitiesTotal || 0;
        else if (appliesTo === 'baseAmount') applicableAmount = serverPrice.basePrice || 0;

        if (coupon.discountType === 'percentage') {
          discountAmount = (applicableAmount * coupon.discountValue) / 100;
          if (coupon.maxDiscount) discountAmount = Math.min(discountAmount, coupon.maxDiscount);
        } else {
          discountAmount = Math.min(coupon.discountValue, applicableAmount);
        }
        discountAmount = Math.round(discountAmount);
        finalAmount = Math.max(1, preCouponAmount - discountAmount);
        appliedCoupon = coupon;
      }
    }
  }

  return {
    serverPrice,
    preCouponAmount,
    appliedCoupon,
    discountAmount,
    discountAppliesTo: appliedCoupon ? (appliedCoupon.appliesTo || 'total') : null,
    finalAmount
  };
};

const calculateVenueOwnerPayout = (booking) => {
  const pb = booking?.priceBreakdown || {};
  const subtotal = numberOr(pb.subtotal, 0);
  const venueGst = numberOr(pb.gst, 0);
  const isTaxIncluded = Boolean(pb.isTaxIncluded || pb.taxType === 'GST Included');
  const isTaxNotApplicable = Boolean(pb.isTaxNotApplicable || pb.taxType === 'GST Not Applicable');
  const venueGross = numberOr(
    pb.venuePayable,
    isTaxIncluded || isTaxNotApplicable ? subtotal : roundMoney(subtotal + venueGst)
  );
  const discount = numberOr(pb.discount ?? booking?.coupon?.discountAmount, 0);
  const discountAppliesTo = pb.discountAppliesTo || booking?.coupon?.appliesTo || 'total';
  const venueDiscount = discountAppliesTo === 'platformFee' ? 0 : discount;
  const platformDiscount = discountAppliesTo === 'platformFee' ? discount : 0;
  const platformTotal = numberOr(pb.platformFeeTotal, numberOr(pb.platformFee, 0) + numberOr(pb.platformFeeGST, 0));
  const ownerPlatformFeeTotal = numberOr(
    pb.ownerPlatformFeeTotal,
    numberOr(pb.ownerPlatformFee, 0) + numberOr(pb.ownerPlatformFeeGST, 0)
  );
  const paidAmount = numberOr(booking?.amount, venueGross + platformTotal - discount);
  const platformDue = Math.max(0, platformTotal - platformDiscount);
  const venueShareAfterDiscount = Math.max(0, venueGross - venueDiscount);
  const collectedAfterPlatform = Math.max(0, paidAmount - platformDue);
  const grossOwnerShare = Math.min(venueShareAfterDiscount, collectedAfterPlatform);

  return Math.round(Math.max(0, grossOwnerShare - ownerPlatformFeeTotal));
};

const getCapacityLimit = (capacity) => {
  const text = String(capacity || '').trim();
  if (!text || text.toLowerCase().includes('more than')) return null;
  const values = text.match(/\d+/g)?.map(Number).filter(Number.isFinite) || [];
  return values.length ? Math.max(...values) : null;
};

const isOnlineBookingOpen = (availability) => {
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
    return currentMinutes >= openMinutes && currentMinutes <= closeMinutes;
  } else {
    return currentMinutes >= openMinutes || currentMinutes <= closeMinutes;
  }
};

const formatTime12Hour = (timeStr) => {
  if (!timeStr) return '';
  const [h, m] = timeStr.split(':').map(Number);
  const period = h < 12 ? 'AM' : 'PM';
  const h12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
  return `${String(h12).padStart(2, '0')}:${String(m || 0).padStart(2, '0')} ${period}`;
};

module.exports = {
  numberOr,
  matchCostSlab,
  getVenueOwnerPlatformFeeConfig,
  positiveOr,
  roundMoney,
  normalizeCustomPlatformFee,
  normalizeCustomGST,
  getVenuePlatformFeeConfig,
  calculatePlatformFeeAmount,
  getVenueGSTConfig,
  getDurationHours,
  toDateKey,
  buildBookingDateSequence,
  calculateVenueBookingPrice,
  computeAuthoritativeVenueCheckout,
  calculateAmenitiesTotal,
  calculateVenueOwnerPayout,
  getCapacityLimit,
  isOnlineBookingOpen,
  formatTime12Hour
};
