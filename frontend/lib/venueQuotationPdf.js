import { downloadBackendPdf } from '@/lib/backendPdf';
import {
  calculatePlatformFee,
  formatPlatformFeeLabel,
  getVenuePricingMeta,
  numberOr
} from '@/lib/venuePricing';

export async function fetchSequentialQuotationNumber() {
  try {
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/venues/generate-quotation-number`);
    const data = await res.json();
    if (data?.success && data.quotationNumber) {
      return data.quotationNumber;
    }
  } catch (_) {}
  return `QT-${new Date().getFullYear()}-ESTIMATE`;
}

export function computeVenueQuotationSummary({ venue, pricing = {}, platformSettings = null }) {
  const baseAmount = (pricing.basePrice || 0) + (pricing.amenitiesTotal || 0);
  const pricingMeta = getVenuePricingMeta(venue, platformSettings, baseAmount);

  const isTaxIncluded =
    pricing.isTaxIncluded ||
    pricingMeta.isTaxIncluded ||
    venue?.taxSettings?.taxType === 'GST Included';
  const isTaxNotApplicable =
    pricing.isTaxNotApplicable ||
    pricingMeta.isTaxNotApplicable ||
    venue?.taxSettings?.taxType === 'GST Not Applicable';

  const cgstRate = pricing.venueCGSTRate ?? pricingMeta.venueCGSTRate;
  const sgstRate = pricing.venueSGSTRate ?? pricingMeta.venueSGSTRate;
  const totalRate = cgstRate + sgstRate;

  let netAmount = baseAmount;
  let venueCGST = 0;
  let venueSGST = 0;
  let venueTotal = baseAmount;

  if (isTaxNotApplicable) {
    netAmount = baseAmount;
    venueCGST = 0;
    venueSGST = 0;
    venueTotal = baseAmount;
  } else if (isTaxIncluded) {
    netAmount = Math.round((baseAmount / (1 + totalRate / 100)) * 100) / 100;
    const gst = Math.round((baseAmount - netAmount) * 100) / 100;
    venueCGST = pricing.venueCGST ?? Math.round((gst / 2) * 100) / 100;
    venueSGST = pricing.venueSGST ?? Math.round((gst - venueCGST) * 100) / 100;
    venueTotal = baseAmount;
  } else {
    netAmount = baseAmount;
    venueCGST = pricing.venueCGST ?? Math.round(((baseAmount * cgstRate) / 100) * 100) / 100;
    venueSGST = pricing.venueSGST ?? Math.round(((baseAmount * sgstRate) / 100) * 100) / 100;
    venueTotal = Math.round((baseAmount + venueCGST + venueSGST) * 100) / 100;
  }

  const feeType = pricing.platformFeeType || pricingMeta.platformFeeType;
  const feeValue = numberOr(pricing.platformFeeValue ?? pricing.platformFeeRate, pricingMeta.platformFeeValue);
  const platformFee =
    pricing.platformFee !== undefined
      ? numberOr(pricing.platformFee, 0)
      : calculatePlatformFee(baseAmount, feeType, feeValue, pricingMeta.platformMultiplierRule);
  const platformCgstRate = pricing.platformFeeCGSTRate ?? pricingMeta.platformCGSTRate;
  const platformSgstRate = pricing.platformFeeSGSTRate ?? pricingMeta.platformSGSTRate;
  const platformCGST = pricing.platformFeeCGST ?? (platformFee * platformCgstRate) / 100;
  const platformSGST = pricing.platformFeeSGST ?? (platformFee * platformSgstRate) / 100;
  const platformTotal = platformFee + platformCGST + platformSGST;
  const feeLabel = formatPlatformFeeLabel(feeType, feeValue);

  const couponDiscount = pricing.discount || 0;
  const grandTotal = Math.max(0, venueTotal + platformTotal - couponDiscount);

  return {
    venueInvoice: {
      baseAmount,
      netAmount,
      cgst: venueCGST,
      sgst: venueSGST,
      cgstRate,
      sgstRate,
      isTaxIncluded,
      isTaxNotApplicable,
      total: venueTotal
    },
    platformInvoice: {
      platformFee,
      cgst: platformCGST,
      sgst: platformSGST,
      cgstRate: platformCgstRate,
      sgstRate: platformSgstRate,
      feeType,
      feeValue,
      feeLabel,
      total: platformTotal
    },
    couponDiscount,
    grandTotal
  };
}

export async function recordVenueQuotationAction({
  venue,
  formData = {},
  pricing = {},
  quotationNumber,
  grandTotal,
  action = 'download',
  token = null
}) {
  if (!venue?._id) return;
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;

    await fetch(`${process.env.NEXT_PUBLIC_API_URL}/venues/${venue._id}/quotation-download`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        quotationNumber,
        action,
        totalAmount: grandTotal,
        venueSnapshot: {
          businessName: venue.businessName,
          sku: venue.sku,
          city: venue.location?.city,
          state: venue.location?.state,
          address: venue.location?.address,
          capacity: venue.capacity
        },
        customerSnapshot: {
          name: formData.customerName,
          email: formData.customerEmail,
          phone: formData.customerPhone,
          eventType: formData.eventType,
          guestCount: formData.guestCount ? Number(formData.guestCount) : undefined,
          specialRequirements: formData.specialRequirements
        },
        bookingSnapshot: {
          date: formData.bookingDate || formData.date,
          startTime: formData.startTime,
          endTime: formData.endTime,
          bookingType: formData.bookingType,
          duration: formData.duration
        },
        priceSnapshot: {
          basePrice: pricing.basePrice || 0,
          amenitiesTotal: pricing.amenitiesTotal || 0,
          subtotal: pricing.subtotal || (pricing.basePrice || 0) + (pricing.amenitiesTotal || 0),
          gst: pricing.gst || 0,
          platformFee: pricing.platformFee || 0,
          platformFeeGST: pricing.platformFeeGST || 0,
          discount: pricing.discount || 0,
          grandTotal
        }
      })
    });
  } catch (_) {}
}

export async function downloadDirectVenueQuotationPdf({
  venue,
  formData = {},
  pricing = {},
  platformSettings = null,
  quotationNumber = null,
  token = null
}) {
  if (!venue) return false;
  const resolvedQuotationNumber = quotationNumber || (await fetchSequentialQuotationNumber());
  const { venueInvoice, platformInvoice, couponDiscount, grandTotal } = computeVenueQuotationSummary({
    venue,
    pricing,
    platformSettings
  });

  const spaceName = formData.selectedSpace?.name || pricing.selectedSpace?.name || '';
  const eventDate = formData.bookingDate || formData.date;
  const slotDetail = `${eventDate || ''} • ${formData.startTime || ''} to ${formData.endTime || ''}`.trim();

  const items = [
    {
      label: `${venue.businessName || 'Venue'}${spaceName ? ` (${spaceName})` : ''} — Space Rental`,
      detail: slotDetail,
      base: pricing.basePrice || 0,
      gst: venueInvoice.cgst + venueInvoice.sgst,
      amount: (pricing.basePrice || 0) + (venueInvoice.isTaxIncluded ? 0 : venueInvoice.cgst + venueInvoice.sgst)
    }
  ];

  if ((pricing.amenitiesTotal || 0) > 0) {
    items.push({
      label: 'Selected Amenities & Catering',
      detail: 'Customized Package',
      base: pricing.amenitiesTotal,
      gst: 0,
      amount: pricing.amenitiesTotal
    });
  }

  if ((platformInvoice.platformFee || 0) > 0) {
    items.push({
      label: `Platform Facilitation Fee (${platformInvoice.feeLabel})`,
      detail: 'Online Portal & GST',
      base: platformInvoice.platformFee,
      gst: platformInvoice.cgst + platformInvoice.sgst,
      amount: platformInvoice.total
    });
  }

  if (couponDiscount > 0) {
    items.push({
      label: `Coupon Discount${pricing.couponCode ? ` (${pricing.couponCode})` : ''}`,
      detail: 'Promotional Discount',
      base: -couponDiscount,
      gst: 0,
      amount: -couponDiscount
    });
  }

  const ok = await downloadBackendPdf({
    endpoint: '/venue-quotation',
    method: 'POST',
    body: {
      quotationNumber: resolvedQuotationNumber || 'QT-RM',
      customerName: formData.customerName || 'Valued Customer',
      customerPhone: formData.customerPhone || 'N/A',
      customerEmail: formData.customerEmail || 'N/A',
      guestCount: formData.guestCount || 'N/A',
      venueName: `${venue.businessName || 'RentalMeet Partner'}${spaceName ? ` (${spaceName})` : ''}`,
      eventDate,
      slotLabel: `${formData.startTime || ''} ${formData.endTime ? 'to ' + formData.endTime : ''}`.trim() || venue.location?.city || 'India',
      city: venue.location?.city || 'India',
      baseAmount: Math.max(0, (venueInvoice.netAmount || 0) + (platformInvoice.platformFee || 0) - couponDiscount),
      gstAmount: (venueInvoice.cgst || 0) + (venueInvoice.sgst || 0) + (platformInvoice.cgst || 0) + (platformInvoice.sgst || 0),
      totalAmount: grandTotal,
      items
    },
    filename: `RentalMeet_Quotation_${resolvedQuotationNumber || 'Estimate'}.pdf`,
    token
  });

  if (ok) {
    await recordVenueQuotationAction({
      venue,
      formData,
      pricing,
      quotationNumber: resolvedQuotationNumber,
      grandTotal,
      action: 'download',
      token
    });
  }

  return ok;
}
