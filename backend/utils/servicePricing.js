/**
 * Shared vendor-service pricing utility matching venuePricing slab architecture.
 */

function matchServiceCostSlab(amount, slabs = []) {
  const numAmount = Number(amount) || 0;
  if (!Array.isArray(slabs) || slabs.length === 0) return null;

  const sorted = [...slabs]
    .filter((s) => s && s.isActive !== false)
    .sort((a, b) => Number(a.minCost || 0) - Number(b.minCost || 0));

  return (
    sorted.find((slab) => {
      const min = Number(slab.minCost || 0);
      const hasMax =
        slab.maxCost !== null &&
        slab.maxCost !== undefined &&
        slab.maxCost !== '' &&
        Number(slab.maxCost) > 0;
      const max = hasMax ? Number(slab.maxCost) : Infinity;
      return numAmount >= min && numAmount <= max;
    }) || null
  );
}

function calculateMultiplierExtra(amount, rule) {
  if (!rule?.enabled) return 0;
  const threshold = Number(rule.thresholdAmount || 0);
  const stepAmount = Number(rule.stepAmount || 0);
  if (amount <= threshold || stepAmount <= 0) return 0;

  const excess = amount - threshold;
  const steps = Math.ceil(excess / stepAmount);
  let extra = steps * Number(rule.feePerStep || 0) * Number(rule.multiplier || 1);
  if (rule.maxCap !== null && rule.maxCap !== undefined && rule.maxCap !== '' && Number(rule.maxCap) > 0) {
    extra = Math.min(extra, Number(rule.maxCap));
  }
  return Math.max(0, extra);
}

function getServicePlatformFeeConfig({ subtotal, category, platformSettings }) {
  const amt = Math.max(0, Number(subtotal) || 0);
  const catRate = (platformSettings?.serviceCategoryRates || []).find((r) => r.category === category);

  const slabsEnabled = platformSettings?.serviceCostSlabsEnabled !== false;
  const matchedSlab = slabsEnabled
    ? matchServiceCostSlab(amt, platformSettings?.serviceCostSlabs || [])
    : null;

  let feeType = 'percentage';
  let feeValue = Number(catRate?.platformFee ?? platformSettings?.servicePlatformFee ?? 5);
  let cgstRate = Number(catRate?.platformCGST ?? platformSettings?.servicePlatformCGST ?? platformSettings?.platformCGST ?? 9);
  let sgstRate = Number(catRate?.platformSGST ?? platformSettings?.servicePlatformSGST ?? platformSettings?.platformSGST ?? 9);
  let slabLabel = slabsEnabled ? 'Global / Category Fallback' : 'Cost Slabs Inactive';

  if (matchedSlab) {
    feeType = matchedSlab.feeType === 'fixed' ? 'fixed' : 'percentage';
    feeValue = Number(matchedSlab.feeValue ?? 0);
    cgstRate = Number(matchedSlab.cgst ?? cgstRate);
    sgstRate = Number(matchedSlab.sgst ?? sgstRate);
    slabLabel = matchedSlab.label || `Slab ₹${Number(matchedSlab.minCost || 0).toLocaleString('en-IN')}+`;
  }

  const baseFee = feeType === 'fixed' ? feeValue : (amt * feeValue) / 100;
  const extraFee = slabsEnabled ? calculateMultiplierExtra(amt, platformSettings?.serviceCustomMultiplierRule) : 0;
  const platformFee = Math.round(Math.max(0, baseFee + extraFee));
  const platformFeeCGST = Math.round((platformFee * cgstRate) / 100);
  const platformFeeSGST = Math.round((platformFee * sgstRate) / 100);
  const platformFeeGST = platformFeeCGST + platformFeeSGST;

  return {
    slabLabel,
    feeType,
    feeValue,
    platformFeePct: feeType === 'percentage' ? feeValue : 0,
    platformCgstPct: cgstRate,
    platformSgstPct: sgstRate,
    platformFee,
    platformFeeCGST,
    platformFeeSGST,
    platformFeeGST
  };
}

function getServiceVendorFeeConfig({ subtotal, platformSettings }) {
  const amt = Math.max(0, Number(subtotal) || 0);
  const enabled = platformSettings?.serviceVendorCostSlabsEnabled !== false;
  const matchedSlab = enabled
    ? matchServiceCostSlab(amt, platformSettings?.serviceVendorCostSlabs || [])
    : null;

  if (!matchedSlab) {
    return {
      slabLabel: enabled ? 'None' : 'Inactive',
      feeType: 'percentage',
      feeValue: 0,
      cgstRate: 9,
      sgstRate: 9,
      vendorPlatformFee: 0,
      vendorPlatformFeeCGST: 0,
      vendorPlatformFeeSGST: 0,
      vendorPlatformFeeGST: 0
    };
  }

  const feeType = matchedSlab.feeType === 'fixed' ? 'fixed' : 'percentage';
  const feeValue = Number(matchedSlab.feeValue || 0);
  const cgstRate = Number(matchedSlab.cgst ?? 9);
  const sgstRate = Number(matchedSlab.sgst ?? 9);
  const vendorPlatformFee = Math.round(
    Math.max(0, feeType === 'fixed' ? feeValue : (amt * feeValue) / 100)
  );
  const vendorPlatformFeeCGST = vendorPlatformFee > 0 ? Math.round((vendorPlatformFee * cgstRate) / 100) : 0;
  const vendorPlatformFeeSGST = vendorPlatformFee > 0 ? Math.round((vendorPlatformFee * sgstRate) / 100) : 0;

  return {
    slabLabel: matchedSlab.label || `Slab ₹${Number(matchedSlab.minCost || 0).toLocaleString('en-IN')}+`,
    feeType,
    feeValue,
    cgstRate,
    sgstRate,
    vendorPlatformFee,
    vendorPlatformFeeCGST,
    vendorPlatformFeeSGST,
    vendorPlatformFeeGST: vendorPlatformFeeCGST + vendorPlatformFeeSGST
  };
}

function calculateServicePricing({ subtotal, service, vendorHasGST, platformSettings }) {
  const amt = Math.max(0, Number(subtotal) || 0);
  const category = service?.category;
  const catRate = (platformSettings?.serviceCategoryRates || []).find((r) => r.category === category);

  const safeCgstPct = vendorHasGST ? Number(catRate?.cgst ?? platformSettings?.serviceCGST ?? 9) : 0;
  const safeSgstPct = vendorHasGST ? Number(catRate?.sgst ?? platformSettings?.serviceSGST ?? 9) : 0;
  const safeServiceCGST = Math.round((amt * safeCgstPct) / 100);
  const safeServiceSGST = Math.round((amt * safeSgstPct) / 100);

  const customerFee = getServicePlatformFeeConfig({ subtotal: amt, category, platformSettings });
  const vendorFee = getServiceVendorFeeConfig({ subtotal: amt, platformSettings });

  const serviceTotal = amt + safeServiceCGST + safeServiceSGST;
  const platformTotal = customerFee.platformFee + customerFee.platformFeeGST;
  const serverTotal = serviceTotal + platformTotal;

  return {
    subtotal: amt,
    safeCgstPct,
    safeSgstPct,
    safeServiceCGST,
    safeServiceSGST,
    serviceTotal,
    ...customerFee,
    vendorFee,
    platformTotal,
    serverTotal
  };
}

module.exports = {
  matchServiceCostSlab,
  calculateMultiplierExtra,
  getServicePlatformFeeConfig,
  getServiceVendorFeeConfig,
  calculateServicePricing
};
