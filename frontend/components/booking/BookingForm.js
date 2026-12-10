'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import { useAuthStore } from '@/lib/store';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import DatePicker from 'react-datepicker';
import 'react-datepicker/dist/react-datepicker.css';
import { 
  Clock, IndianRupee, X, CheckCircle, Send, Car
} from 'lucide-react';
import Image from 'next/image';
import QuotationView from './QuotationView';
import { trackCustomEvent } from '@/lib/analytics';
import { calculatePlatformFee, formatPlatformFeeLabel, getVenuePricingMeta, isWeekendDate, numberOr, roundMoney, getMinAdvanceBookingDate, isOnlineBookingOpen, formatTime12Hour, getVenueDurationBasePrice, getVenueMultiDayBasePrice, getMaxSelectableEndDate, getBookingDateList } from '@/lib/venuePricing';

function getCapacityLimit(capacity) {
  const text = String(capacity || '').trim();
  if (!text || text.toLowerCase().includes('more than')) return null;
  const values = text.match(/\d+/g)?.map(Number).filter(Number.isFinite) || [];
  return values.length ? Math.max(...values) : null;
}

export default function BookingForm({ 
  venue, 
  initialData = {}, 
  initialAmenities = {}, 
  initialQuantities = {}, 
  initialEnquiryData = null,
  isEnquiryMode = false,
  onClose 
}) {
  const router = useRouter();
  const { user, token } = useAuthStore();
  const capacityLimit = getCapacityLimit(venue?.capacity);
  const [submitting, setSubmitting] = useState(false);
  const [showQuotation, setShowQuotation] = useState(false);
  const [bookingSuccess, setBookingSuccess] = useState(null); // { bookingNumber, bookingId }
  const [enquirySuccess, setEnquirySuccess] = useState(null); // { enquiryNumber, id }
  const [offHoursModalOpen, setOffHoursModalOpen] = useState(false);
  const [pendingEnquiryPayload, setPendingEnquiryPayload] = useState(null);
  const [terms, setTerms] = useState(null);
  const [bookedDates, setBookedDates] = useState([]);
  const [platformSettings, setPlatformSettings] = useState({
    gstRate: 18,
    venueCGST: 9,
    venueSGST: 9,
    venueHSN: '9973',
    platformCGST: 9,
    platformSGST: 9,
    platformFeeType: 'percentage',
    platformFeeValue: 5,
    venueCostSlabs: [],
    venueCustomMultiplierRule: null
  });
  
  // Fetch terms and conditions and platform settings
  useEffect(() => {
    fetchTerms();
    fetchPlatformSettings();
  }, []);

  const fetchTerms = async () => {
    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/terms`);
      const data = await response.json();
      if (data.success) {
        setTerms(data.terms);
      }
    } catch (error) {
      console.error('Error fetching terms:', error);
    }
  };

  const fetchPlatformSettings = async () => {
    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/venues/platform-settings/public`);
      const data = await response.json();
      if (data.success && data.settings) {
        const feeType = data.settings.platformFeeType || data.settings.platformFee?.feeType || 'percentage';
        const feeValue = numberOr(
          data.settings.platformFeeValue ?? data.settings.platformFee?.feeValue ?? data.settings.platformFeePercentage,
          5
        );
        setPlatformSettings({
          ...data.settings,
          gstRate: numberOr(data.settings.gstRate, 18),
          venueCGST: numberOr(data.settings.venueCGST, 9),
          venueSGST: numberOr(data.settings.venueSGST, 9),
          venueHSN: data.settings.venueHSN || '9973',
          platformCGST: numberOr(data.settings.platformCGST, 9),
          platformSGST: numberOr(data.settings.platformSGST, 9),
          platformFeeType: feeType,
          platformFeeValue: feeValue,
          venueCostSlabs: Array.isArray(data.settings.venueCostSlabs) ? data.settings.venueCostSlabs : [],
          venueCustomMultiplierRule: data.settings.venueCustomMultiplierRule || null
        });
      }
    } catch (error) {
      console.error('Error fetching platform settings:', error);
    }
  };
  
  // Map duration to booking type
  const mapDurationToBookingType = (duration) => {
    if (!duration) return '';
    const hours = parseInt(duration);
    if (hours === 1 || hours === 2) return 'hourly';
    if (hours === 4 || hours === 6) return 'halfday';
    if (hours === 8 || hours === 12) return 'fullday';
    return 'hourly';
  };

  // Calculate end time from start time and duration (returns 12-hour format)
  const calculateEndTime = (startTime, duration) => {
    if (!startTime || !duration) return '';
    const [hours, minutes] = startTime.split(':');
    const startDate = new Date();
    startDate.setHours(parseInt(hours), parseInt(minutes), 0);
    startDate.setHours(startDate.getHours() + parseInt(duration));
    
    // Convert to 12-hour format
    let endHours = startDate.getHours();
    let endMinutes = startDate.getMinutes();
    const ampm = endHours >= 12 ? 'PM' : 'AM';
    endHours = endHours % 12;
    endHours = endHours ? endHours : 12; // 0 should be 12
    const endMinutesStr = endMinutes < 10 ? '0' + endMinutes : endMinutes;
    
    return `${endHours}:${endMinutesStr} ${ampm}`;
  };
  
  // Format date from Date object to YYYY-MM-DD string
  const formatDateForInput = (date) => {
    if (!date) return '';
    if (date instanceof Date) {
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    }
    return date;
  };

  const parseDateInput = (value) => {
    if (!value) return null;
    const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (match) {
      return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    }
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  };

  // Get first enabled duration for this venue
  const getDefaultDuration = () => {
    if (initialData?.duration) return String(initialData.duration);
    const opts = venue?.pricing?.enabledOptions || {};
    if (opts.perHour) return '1';
    if (opts.halfDay) return '4';
    if (opts.fullDay) return '8';
    if (Number(venue?.pricing?.perHour?.weekday) > 0 || Number(venue?.pricing?.perHour?.weekend) > 0) return '1';
    if (Number(venue?.pricing?.halfDay?.weekday) > 0 || Number(venue?.pricing?.halfDay?.weekend) > 0) return '4';
    if (Number(venue?.pricing?.fullDay?.weekday) > 0 || Number(venue?.pricing?.fullDay?.weekend) > 0) return '8';
    return '4';
  };

  // Form state - Initialize with passed data
  const [formData, setFormData] = useState({
    bookingType: initialEnquiryData?.bookingDetails?.bookingType || mapDurationToBookingType(getDefaultDuration()),
    duration: initialEnquiryData?.bookingDetails?.duration || getDefaultDuration(),
    bookingDate: formatDateForInput(initialData?.date || initialEnquiryData?.bookingDetails?.bookingDate || initialEnquiryData?.bookingDetails?.date) || '',
    endDate: formatDateForInput(initialData?.endDate || initialEnquiryData?.bookingDetails?.endDate) || '',
    startTime: initialData?.startTime || initialEnquiryData?.bookingDetails?.startTime || '',
    endTime: calculateEndTime(initialData?.startTime || initialEnquiryData?.bookingDetails?.startTime, initialEnquiryData?.bookingDetails?.duration || getDefaultDuration()) || initialData?.endTime || initialEnquiryData?.bookingDetails?.endTime || '',
    isWeekend: isWeekendDate(initialData?.date || initialEnquiryData?.bookingDetails?.bookingDate || initialEnquiryData?.bookingDetails?.date),
    customerName: initialEnquiryData?.customerDetails?.name || user?.name || '',
    customerEmail: initialEnquiryData?.customerDetails?.email || user?.email || '',
    customerPhone: initialEnquiryData?.customerDetails?.phone || user?.phone || '',
    eventType: initialEnquiryData?.customerDetails?.eventType || '',
    guestCount: initialData?.guestCount || initialEnquiryData?.customerDetails?.guestCount || '',
    specialRequirements: initialEnquiryData?.customerDetails?.specialRequirements || initialEnquiryData?.notes || '',
    pricingModel: initialData?.pricingModel || venue?.pricing?.selectedPricingModels?.[0] || 'Rent with Amenities',
    perPaxPackage: initialData?.perPaxPackage || 'withoutFood',
    selectedSpace: initialData?.selectedSpace || (Array.isArray(venue?.pricing?.customPricing?.packages) && venue.pricing.customPricing.packages.length > 0 ? venue.pricing.customPricing.packages[0] : null),
    parkingCars: initialData?.parkingCars || 0,
    parkingTwoWheelers: initialData?.parkingTwoWheelers || 0,
    acceptTerms: false
  });

  const buildBookedDatesQuery = (space) => {
    const sp = space || formData.selectedSpace;
    const params = new URLSearchParams();
    if (sp?.spaceId || sp?._id) params.set('spaceId', String(sp.spaceId || sp._id));
    if (sp?.name) params.set('spaceName', String(sp.name));
    const qs = params.toString();
    return qs ? `?${qs}` : '';
  };

  const fetchBookedDates = async (space = formData.selectedSpace) => {
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/bookings/booked-dates/${venue.sku}${buildBookedDatesQuery(space)}`);
      const data = await res.json();
      if (data.success && data.dates) {
        setBookedDates(data.dates.map(d => new Date(d)));
      }
    } catch (e) { /* silently fail */ }
  };

  useEffect(() => {
    if (venue?.sku) fetchBookedDates(formData.selectedSpace);
  }, [venue?.sku, formData.selectedSpace?.spaceId, formData.selectedSpace?.name]);

  const syncedEnquiryIdRef = useRef(null);
  const syncedInitialRef = useRef(false);

  // Keep formData in sync only on initial mount or when an enquiry ID actually changes
  useEffect(() => {
    if (initialEnquiryData) {
      const enqKey = initialEnquiryData._id || 'enquiry';
      if (syncedEnquiryIdRef.current === enqKey) return;
      syncedEnquiryIdRef.current = enqKey;
      const bd = initialEnquiryData.bookingDetails || {};
      const cd = initialEnquiryData.customerDetails || {};
      const rawDate = bd.bookingDate || bd.date;
      const duration = bd.duration || getDefaultDuration();
      const startTime = bd.startTime || '';
      setFormData(prev => ({
        ...prev,
        bookingType: bd.bookingType || mapDurationToBookingType(duration),
        duration: String(duration),
        bookingDate: formatDateForInput(rawDate) || prev.bookingDate,
        endDate: formatDateForInput(bd.endDate) || prev.endDate || '',
        startTime: startTime || prev.startTime,
        endTime: calculateEndTime(startTime, duration) || bd.endTime || prev.endTime,
        isWeekend: isWeekendDate(rawDate),
        customerName: cd.name || prev.customerName || user?.name || '',
        customerEmail: cd.email || prev.customerEmail || user?.email || '',
        customerPhone: cd.phone || prev.customerPhone || user?.phone || '',
        eventType: cd.eventType || bd.purpose || prev.eventType,
        guestCount: cd.guestCount || bd.guests || prev.guestCount,
        specialRequirements: cd.specialRequirements || initialEnquiryData.notes || prev.specialRequirements,
        pricingModel: bd.pricingModel || initialEnquiryData?.priceBreakdown?.pricingModel || prev.pricingModel,
        perPaxPackage: bd.perPaxPackage || initialEnquiryData?.priceBreakdown?.perPaxPackage || prev.perPaxPackage
      }));
    } else if (!syncedInitialRef.current && (initialData?.date || initialData?.startTime || initialData?.selectedSpace)) {
      syncedInitialRef.current = true;
      setFormData(prev => ({
        ...prev,
        bookingDate: formatDateForInput(initialData.date) || prev.bookingDate,
        endDate: formatDateForInput(initialData.endDate) || prev.endDate || '',
        startTime: initialData.startTime || prev.startTime,
        duration: initialData.duration || prev.duration,
        guestCount: initialData.guestCount || prev.guestCount,
        isWeekend: isWeekendDate(initialData.date),
        pricingModel: initialData.pricingModel || prev.pricingModel,
        perPaxPackage: initialData.perPaxPackage || prev.perPaxPackage,
        selectedSpace: initialData.selectedSpace !== undefined ? initialData.selectedSpace : prev.selectedSpace,
        parkingCars: initialData.parkingCars || prev.parkingCars,
        parkingTwoWheelers: initialData.parkingTwoWheelers || prev.parkingTwoWheelers
      }));
    }
  }, [initialEnquiryData, initialData]);

  // Use amenities and quantities passed from parent (venue details page)
  // Memoize to prevent recreating references on every render (which caused calculatePrice loop)
  const selectedAmenities = useMemo(() => ({
    basic: initialAmenities?.basic || [],
    beverages: initialAmenities?.beverages || [],
    refreshmentFood: initialAmenities?.refreshmentFood || [],
    lunchThalis: initialAmenities?.lunchThalis || [],
    additional: initialAmenities?.additional || []
  }), [initialAmenities]);
  const quantities = useMemo(() => initialQuantities || {}, [initialQuantities]);

  const [calculatedPrice, setCalculatedPrice] = useState({
    basePrice: 0,
    amenitiesTotal: 0,
    subtotal: 0,
    gst: 0,
    gstRate: 18,
    platformFee: 0,
    discount: 0,
    total: 0
  });

  // Coupon state
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [couponLoading, setCouponLoading] = useState(false);

  // Calculate base price
  const calculateBasePrice = (type, isWeekendDay, duration = formData.duration) => {
    const isFullDay = (type === 'fullday' || String(duration) === '8' || String(duration) === '12') && formData.pricingModel !== 'Per Pax';
    if (isFullDay && formData.bookingDate && formData.endDate) {
      return getVenueMultiDayBasePrice(venue, duration, formData.bookingDate, formData.endDate, {
        pricingModel: formData.pricingModel,
        perPaxPackage: formData.perPaxPackage,
        selectedSpace: formData.selectedSpace,
        guestCount: formData.guestCount
      });
    }
    return getVenueDurationBasePrice(venue, duration, formData.bookingDate, {
      pricingModel: formData.pricingModel,
      perPaxPackage: formData.perPaxPackage,
      selectedSpace: formData.selectedSpace,
      guestCount: formData.guestCount
    });
  };

  // Calculate parking charges
  const calculateParkingCharges = () => {
    const pd = venue?.location?.parkingDetails;
    if (!pd || pd.type === 'None') return 0;
    let charges = 0;
    const cars = Number(formData.parkingCars || 0);
    const twoWheelers = Number(formData.parkingTwoWheelers || 0);
    if (cars > 0 && (pd.type === 'Paid' || Number(pd.carCharges || 0) > 0)) {
      charges += cars * Number(pd.carCharges || 0);
    }
    if (twoWheelers > 0 && (pd.type === 'Paid' || Number(pd.twoWheelerCharges || 0) > 0)) {
      charges += twoWheelers * Number(pd.twoWheelerCharges || 0);
    }
    return charges;
  };

  // Calculate amenities total
  const calculateAmenitiesTotal = () => {
    let total = 0;

    // Basic amenities (paid ones)
    if (selectedAmenities.basic) {
      selectedAmenities.basic.forEach(amenity => {
        if (amenity.type === 'Paid') {
          if (amenity.rateType === 'Per Use') {
            // For Per Use items, multiply by quantity
            const qty = quantities[`basic_${amenity.name}`] || 0;
            total += (amenity.rate || 0) * qty;
          } else {
            // For Fixed items, just add the rate
            total += amenity.rate || 0;
          }
        }
      });
    }

    // Beverages (per unit * quantity)
    if (selectedAmenities.beverages) {
      selectedAmenities.beverages.forEach(beverage => {
        const qty = quantities[`beverage_${beverage.name}`] || 0;
        total += (beverage.ratePerUnit || 0) * qty;
      });
    }

    // Refreshment Food (per plate * quantity)
    if (selectedAmenities.refreshmentFood) {
      selectedAmenities.refreshmentFood.forEach(food => {
        const qty = quantities[`food_${food.name}`] || 0;
        total += (food.ratePerPlate || 0) * qty;
      });
    }

    // Lunch Thalis (per plate * quantity) - New Structure
    if (selectedAmenities.lunchThalis) {
      selectedAmenities.lunchThalis.forEach(thali => {
        const key = `thali_${thali.thaliType}_${thali.category}`;
        const qty = quantities[key] || 0;
        total += (thali.ratePerPlate || 0) * qty;
      });
    }

    // Additional facilities (paid ones)
    if (selectedAmenities.additional) {
      selectedAmenities.additional.forEach(facility => {
        if (facility.type === 'Paid') {
          total += facility.charges || 0;
        }
      });
    }

    // Kitchen access
    if (venue.amenities?.kitchenAccess?.available && venue.amenities.kitchenAccess.type === 'Paid') {
      total += venue.amenities.kitchenAccess.charges || 0;
    }

    // Dining area
    if (venue.amenities?.diningArea?.available && venue.amenities.diningArea.type === 'Paid') {
      total += venue.amenities.diningArea.charges || 0;
    }

    return total;
  };

  // Update total price with GST and Platform Fee
  useEffect(() => {
    if (formData.bookingType || formData.pricingModel === 'Per Pax') {
      const basePrice = calculateBasePrice(formData.bookingType, formData.isWeekend, formData.duration);
      const parkingCharges = calculateParkingCharges();
      const amenitiesTotal = calculateAmenitiesTotal();
      const subtotal = basePrice + amenitiesTotal;
      const pricingMeta = getVenuePricingMeta(venue, platformSettings, subtotal);
      const venueCGSTRate = pricingMeta.venueCGSTRate;
      const venueSGSTRate = pricingMeta.venueSGSTRate;
      const gstRate = venueCGSTRate + venueSGSTRate;
      const isTaxIncluded = pricingMeta.isTaxIncluded || venue?.taxSettings?.taxType === 'GST Included';
      const isTaxNotApplicable = pricingMeta.isTaxNotApplicable || venue?.taxSettings?.taxType === 'GST Not Applicable';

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
        // GST Included in subtotal
        netSubtotal = roundMoney(subtotal / (1 + (gstRate / 100)));
        gst = roundMoney(subtotal - netSubtotal);
        venueCGST = roundMoney(gst / 2);
        venueSGST = roundMoney(gst - venueCGST);
        venuePayable = subtotal; // No extra tax on venue portion
      } else {
        // GST Extra
        netSubtotal = subtotal;
        venueCGST = roundMoney((subtotal * venueCGSTRate) / 100);
        venueSGST = roundMoney((subtotal * venueSGSTRate) / 100);
        gst = roundMoney(venueCGST + venueSGST);
        venuePayable = roundMoney(subtotal + gst);
      }

      const platformFee = calculatePlatformFee(
        subtotal,
        pricingMeta.platformFeeType,
        pricingMeta.platformFeeValue,
        pricingMeta.platformMultiplierRule
      );

      // Platform Fee GST (CGST + SGST on platform fee)
      const platformCGSTRate = pricingMeta.platformCGSTRate;
      const platformSGSTRate = pricingMeta.platformSGSTRate;
      const platformFeeCGST = roundMoney((platformFee * platformCGSTRate) / 100);
      const platformFeeSGST = roundMoney((platformFee * platformSGSTRate) / 100);
      const platformFeeGST = roundMoney(platformFeeCGST + platformFeeSGST);
      const platformFeeTotal = roundMoney(platformFee + platformFeeGST);

      const rawTotal = venuePayable + platformFeeTotal;
      const total = roundMoney(rawTotal);

      let couponDiscount = 0;
      let couponMinNotMetReason = null;
      if (appliedCoupon) {
        const minReq = Number(appliedCoupon.minBookingAmount || 0);
        if (minReq > 0 && total < minReq) {
          couponDiscount = 0;
          couponMinNotMetReason = `Min ₹${minReq.toLocaleString('en-IN')} required`;
        } else if (appliedCoupon.discountType) {
          const appliesTo = appliedCoupon.appliesTo || 'total';
          let applicableAmount = total;
          if (appliesTo === 'platformFee') applicableAmount = platformFeeTotal;
          else if (appliesTo === 'amenities') applicableAmount = amenitiesTotal;
          else if (appliesTo === 'baseAmount') applicableAmount = basePrice;

          let rawDiscount = appliedCoupon.discountType === 'percentage'
            ? (applicableAmount * Number(appliedCoupon.discountValue || 0)) / 100
            : Math.min(Number(appliedCoupon.discountValue || 0), applicableAmount);
          if (appliedCoupon.discountType === 'percentage' && appliedCoupon.maxDiscount) {
            rawDiscount = Math.min(rawDiscount, Number(appliedCoupon.maxDiscount));
          }
          couponDiscount = Math.round(rawDiscount);
        } else {
          couponDiscount = Number(appliedCoupon.discountAmount || 0);
        }
      }

      setCalculatedPrice({
        basePrice,
        amenitiesTotal,
        parkingCharges,
        subtotal,
        durationHours: Math.max(1, parseInt(formData.duration) || 1),
        netSubtotal,
        taxType: pricingMeta.taxType || (isTaxIncluded ? 'GST Included' : isTaxNotApplicable ? 'GST Not Applicable' : 'GST Extra'),
        isTaxIncluded,
        isTaxNotApplicable,
        venuePayable,
        // Venue GST
        venueCGST,
        venueCGSTRate,
        venueSGST,
        venueSGSTRate,
        venueHSN: pricingMeta.venueHSN,
        gst,
        gstRate,
        // Platform Fee
        platformFee,
        platformFeeSource: pricingMeta.platformFeeSource,
        platformFeeType: pricingMeta.platformFeeType,
        platformFeeValue: pricingMeta.platformFeeValue,
        platformFeeRate: pricingMeta.platformFeeValue,
        platformFeePercentage: pricingMeta.platformFeePercentage,
        platformFeeCGST,
        platformFeeCGSTRate: platformCGSTRate,
        platformFeeSGST,
        platformFeeSGSTRate: platformSGSTRate,
        platformFeeGST,
        platformFeeTotal,
        platformCGSTRate,
        platformSGSTRate,
        pricingModel: formData.pricingModel,
        perPaxPackage: formData.perPaxPackage,
        selectedSpace: formData.selectedSpace || null,
        guestCount: Number(formData.guestCount || 1),
        discount: couponDiscount,
        couponCode: couponDiscount > 0 ? (appliedCoupon?.code || null) : null,
        couponMinNotMetReason,
        total: couponDiscount > 0 ? Math.max(1, roundMoney(total - couponDiscount)) : total
      });
    }
  }, [formData.bookingType, formData.duration, formData.isWeekend, formData.bookingDate, formData.endDate, formData.pricingModel, formData.perPaxPackage, formData.selectedSpace, formData.guestCount, formData.parkingCars, formData.parkingTwoWheelers, selectedAmenities, quantities, platformSettings, venue, appliedCoupon]);

  const checkIfWeekend = (dateString) => {
    return isWeekendDate(dateString);
  };

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    
    // If start time changes, recalculate end time based on duration
    if (name === 'startTime' && formData.duration) {
      const newEndTime = calculateEndTime(value, formData.duration);
      setFormData(prev => ({
        ...prev,
        startTime: value,
        endTime: newEndTime
      }));
    } else {
      setFormData(prev => ({
        ...prev,
        [name]: type === 'checkbox' ? checked : value
      }));
    }
  };

  const handleDateChange = (e) => {
    const selectedDate = e.target.value;
    const isWeekendDay = checkIfWeekend(selectedDate);
    const { maxDate } = getMaxSelectableEndDate(selectedDate, bookedDates, venue?.availability?.availableDays || []);
    const maxIso = maxDate ? formatDateForInput(maxDate) : '';
    setFormData(prev => {
      let nextEnd = prev.endDate;
      if (prev.bookingType === 'fullday' && prev.pricingModel !== 'Per Pax') {
        if (!nextEnd || nextEnd < selectedDate) nextEnd = selectedDate;
        else if (maxIso && nextEnd > maxIso) nextEnd = maxIso;
      } else {
        nextEnd = '';
      }
      return {
        ...prev,
        bookingDate: selectedDate,
        endDate: nextEnd,
        isWeekend: isWeekendDay
      };
    });
  };

  const handleDurationChange = (hours) => {
    const bookingType = mapDurationToBookingType(hours);
    const endTime = calculateEndTime(formData.startTime, hours);
    setFormData(prev => ({ 
      ...prev, 
      duration: hours,
      bookingType: bookingType,
      endTime: endTime,
      endDate: bookingType === 'fullday' ? (prev.endDate || prev.bookingDate) : ''
    }));
  };

  const applyCoupon = async () => {
    if (!couponInput.trim()) return;
    if (!venue._id) return;
    const baseTotal = (calculatedPrice.venuePayable ?? (calculatedPrice.isTaxIncluded || calculatedPrice.isTaxNotApplicable ? calculatedPrice.subtotal : calculatedPrice.subtotal + calculatedPrice.gst)) + calculatedPrice.platformFeeTotal;
    setCouponLoading(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/coupons/validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({
          code: couponInput,
          venueId: venue._id,
          bookingAmount: baseTotal,
          baseAmount: calculatedPrice.basePrice,
          amenitiesTotal: calculatedPrice.amenitiesTotal,
          platformFee: calculatedPrice.platformFeeTotal
        })
      });
      const data = await res.json();
      if (data.success) {
        setAppliedCoupon({ ...data.coupon, discountAmount: data.discountAmount });
        toast.success(`Coupon applied! You save ₹${data.discountAmount}`);
      } else {
        toast.error(data.message || 'Invalid coupon');
      }
    } catch {
      toast.error('Could not apply coupon');
    } finally {
      setCouponLoading(false);
    }
  };

  const removeCoupon = () => {
    setAppliedCoupon(null);
    setCouponInput('');
  };



  // Initialize Razorpay Payment
  const initializeRazorpay = () => {
    return new Promise((resolve) => {
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });
  };

  // Handle Razorpay Payment
  const handlePayment = async (bookingData, amount) => {
    try {
      // Load Razorpay script
      const res = await initializeRazorpay();
      if (!res) {
        toast.error('Razorpay SDK failed to load');
        return;
      }

      // Create order
      const orderResponse = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/payment/create-order`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          amount: amount,
          bookingType: 'venue',
          targetTitle: venue?.businessName || 'Venue Booking',
          targetId: venue?._id || '',
          bookingPayload: bookingData
        })
      });

      const orderData = await orderResponse.json();

      if (!orderData.success) {
        toast.error(orderData.message || 'Failed to create payment order');
        trackCustomEvent('payment_failed', { venueId: venue._id, amount, reason: orderData.code || 'order_creation_failed' }, 'conversion');
        return;
      }

      // Track website payment_initiated conversion event
      trackCustomEvent('payment_initiated', { venueId: venue._id, amount, orderId: orderData.order?.id }, 'conversion');

      // Razorpay options
      const options = {
        key: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
        amount: orderData.order.amount,
        currency: orderData.order.currency,
        name: 'RentalMeet',
        description: `Booking Payment - ${venue.businessName}`,
        order_id: orderData.order.id,
        handler: async function (response) {
          // Verify and create booking
          try {
            setSubmitting(true);
            const verifyResponse = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/bookings`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
              },
              body: JSON.stringify({
                ...bookingData,
                paymentDetails: {
                  razorpay_order_id: response.razorpay_order_id,
                  razorpay_payment_id: response.razorpay_payment_id,
                  razorpay_signature: response.razorpay_signature
                }
              })
            });

            const verifyData = await verifyResponse.json();

            if (verifyData.success) {
              // Track website payment_success conversion event
              trackCustomEvent('payment_success', { bookingNumber: verifyData.booking?.bookingNumber, amount }, 'conversion');
              toast.success('Payment successful! Booking confirmed 🎉');
              setSubmitting(false);
              setBookingSuccess({
                bookingNumber: verifyData.booking?.bookingNumber || '',
                bookingId: verifyData.booking?._id || ''
              });
            } else {
              trackCustomEvent('payment_failed', { venueId: venue._id, amount, reason: verifyData.message }, 'conversion');
              toast.error(verifyData.message || 'Payment verification failed');
              setSubmitting(false);
            }
          } catch (error) {
            console.error('Payment verification error:', error);
            trackCustomEvent('payment_failed', { venueId: venue._id, amount, reason: 'exception' }, 'conversion');
            toast.error('Payment verification failed');
            setSubmitting(false);
          }
        },
        prefill: {
          name: formData.customerName,
          email: formData.customerEmail,
          contact: formData.customerPhone
        },
        theme: {
          color: '#F59F0A'
        },
        modal: {
          ondismiss: () => {
            fetch(`${process.env.NEXT_PUBLIC_API_URL}/payment/attempt-status`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
              body: JSON.stringify({
                attemptId: orderData.attemptId,
                razorpayOrderId: orderData.order?.id,
                status: 'cancelled',
                failureReason: 'User closed Razorpay checkout'
              })
            }).catch(() => {});
            trackCustomEvent('payment_failed', { venueId: venue._id, amount, reason: 'cancelled' }, 'conversion');
          }
        }
      };

      const paymentObject = new window.Razorpay(options);
      paymentObject.on('payment.failed', (resp) => {
        fetch(`${process.env.NEXT_PUBLIC_API_URL}/payment/attempt-status`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            attemptId: orderData.attemptId,
            razorpayOrderId: orderData.order?.id,
            status: 'failed',
            failureReason: resp?.error?.description || 'Payment failed'
          })
        }).catch(() => {});
        trackCustomEvent('payment_failed', { venueId: venue._id, amount, reason: resp?.error?.description || 'failed' }, 'conversion');
      });
      paymentObject.open();
    } catch (error) {
      console.error('Payment error:', error);
      toast.error('Payment initialization failed');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (venue?.isBookingStopped) {
      toast.error(venue.stopBookingReason || 'Bookings are currently paused for this venue by administration.');
      return;
    }

    if (!formData.bookingType || !formData.bookingDate || !formData.startTime || !formData.endTime || !formData.guestCount) {
      toast.error('Please fill all required fields');
      return;
    }
    const guestCount = Number(formData.guestCount);
    if (!Number.isFinite(guestCount) || guestCount < 1) {
      toast.error('Please enter a valid guest count');
      return;
    }
    if (capacityLimit && guestCount > capacityLimit) {
      toast.error(`Guest count cannot exceed ${capacityLimit}`);
      return;
    }
    if (!formData.acceptTerms) {
      toast.error('Please accept terms and conditions');
      return;
    }
    
    // If user is not logged in, save booking data and redirect to login
    if (!token) {
      const pendingBooking = {
        venueId: venue._id,
        venueSku: venue.sku,
        venueName: venue.businessName,
        formData: formData,
        selectedAmenities: selectedAmenities,
        quantities: quantities,
        calculatedPrice: calculatedPrice,
        timestamp: new Date().toISOString()
      };
      
      localStorage.setItem('pendingBooking', JSON.stringify(pendingBooking));
      toast.success('Please login to complete your booking');
      router.push(`/login?redirect=/venues/${venue.sku}`);
      return;
    }

    setSubmitting(true);

    try {
      // Prepare amenities with quantities and prices - filter out empty arrays
      const amenitiesWithDetails = {
        basic: selectedAmenities.basic?.length > 0 ? selectedAmenities.basic.map(amenity => ({
          name: amenity.name,
          type: amenity.type,
          rate: amenity.rate || 0,
          rateType: amenity.rateType || 'Fixed',
          quantity: amenity.rateType === 'Per Use' ? (quantities[`basic_${amenity.name}`] || 1) : 1,
          total: amenity.rateType === 'Per Use' 
            ? (amenity.rate || 0) * (quantities[`basic_${amenity.name}`] || 1)
            : (amenity.rate || 0)
        })) : [],
        beverages: selectedAmenities.beverages?.length > 0 ? selectedAmenities.beverages.map(bev => ({
          name: bev.name,
          ratePerUnit: bev.ratePerUnit || 0,
          brand: bev.brand || '',
          quantity: quantities[`beverage_${bev.name}`] || 1,
          total: (bev.ratePerUnit || 0) * (quantities[`beverage_${bev.name}`] || 1)
        })) : [],
        refreshmentFood: selectedAmenities.refreshmentFood?.length > 0 ? selectedAmenities.refreshmentFood.map(food => ({
          name: food.name,
          ratePerPlate: food.ratePerPlate || 0,
          items: food.items || '',
          quantity: quantities[`food_${food.name}`] || 1,
          total: (food.ratePerPlate || 0) * (quantities[`food_${food.name}`] || 1)
        })) : [],
        lunchThalis: selectedAmenities.lunchThalis?.length > 0 ? selectedAmenities.lunchThalis.map(thali => ({
          thaliType: thali.thaliType,
          category: thali.category,
          ratePerPlate: thali.ratePerPlate || 0,
          numberOfItems: thali.numberOfItems || 0,
          itemNames: thali.itemNames || '',
          quantity: quantities[`thali_${thali.thaliType}_${thali.category}`] || 1,
          total: (thali.ratePerPlate || 0) * (quantities[`thali_${thali.thaliType}_${thali.category}`] || 1)
        })) : [],
        additional: selectedAmenities.additional?.length > 0 ? selectedAmenities.additional : [],
        parking: {
          cars: Number(formData.parkingCars || 0),
          twoWheelers: Number(formData.parkingTwoWheelers || 0),
          charges: calculatedPrice.parkingCharges || 0
        }
      };

      const isMultiDayFullDay = formData.bookingType === 'fullday' && formData.pricingModel !== 'Per Pax';
      const resolvedEndDate = isMultiDayFullDay && formData.endDate ? formData.endDate : formData.bookingDate;
      const daysCount = isMultiDayFullDay ? Math.max(1, getBookingDateList(formData.bookingDate, resolvedEndDate).length) : 1;

      const bookingData = {
        venue: venue._id,
        bookingDate: formData.bookingDate,
        endDate: resolvedEndDate,
        daysCount,
        startTime: formData.startTime,
        endTime: formData.endTime,
        bookingType: formData.pricingModel === 'Per Pax' ? 'perpax' : formData.bookingType,
        pricingModel: formData.pricingModel,
        perPaxPackage: formData.perPaxPackage,
        selectedSpace: formData.selectedSpace || null,
        guestCount: Number(formData.guestCount),
        // Send pre-coupon total — backend will apply coupon and compute finalAmount
        amount: (calculatedPrice.venuePayable ?? (calculatedPrice.isTaxIncluded || calculatedPrice.isTaxNotApplicable ? calculatedPrice.subtotal : calculatedPrice.subtotal + calculatedPrice.gst)) + calculatedPrice.platformFeeTotal,
        amenitiesTotal: calculatedPrice.amenitiesTotal,
        selectedAmenities: amenitiesWithDetails,
        priceBreakdown: {
          ...calculatedPrice,
          parkingCharges: calculatedPrice.parkingCharges || 0,
          pricingModel: formData.pricingModel,
          perPaxPackage: formData.perPaxPackage,
          selectedSpace: formData.selectedSpace || null,
          guestCount: Number(formData.guestCount),
          // Store the actual discount and final total for reference
          discount: calculatedPrice.discount || 0,
          total: calculatedPrice.total
        },
        couponCode: calculatedPrice.discount > 0 ? (appliedCoupon?.code || null) : null,
        customerDetails: {
          name: formData.customerName,
          email: formData.customerEmail,
          phone: formData.customerPhone,
          eventType: formData.eventType,
          guestCount: Number(formData.guestCount),
          specialRequirements: formData.specialRequirements,
          gstNumber: user?.gstNumber || '',
          companyName: user?.companyName || ''
        }
      };

      // Build enquiry payload for off-hours draft option
      const enquiryPayload = {
        customerId: user?._id || null,
        pricingModel: formData.pricingModel,
        perPaxPackage: formData.perPaxPackage,
        customerDetails: {
          name: formData.customerName,
          email: formData.customerEmail,
          phone: formData.customerPhone,
          company: user?.companyName || '',
          gstin: user?.gstNumber || '',
          eventType: formData.eventType,
          guestCount: Number(formData.guestCount),
          specialRequirements: formData.specialRequirements
        },
        bookingDetails: {
          date: formData.bookingDate,
          bookingDate: formData.bookingDate,
          endDate: resolvedEndDate,
          daysCount,
          startTime: formData.startTime,
          endTime: formData.endTime,
          duration: formData.duration,
          bookingType: formData.pricingModel === 'Per Pax' ? 'perpax' : formData.bookingType,
          pricingModel: formData.pricingModel,
          perPaxPackage: formData.perPaxPackage,
          guests: Number(formData.guestCount),
          purpose: formData.eventType,
          specialRequests: formData.specialRequirements
        },
        selectedAmenities: amenitiesWithDetails,
        estimatedAmount: calculatedPrice.total,
        priceBreakdown: {
          ...calculatedPrice,
          parkingCharges: calculatedPrice.parkingCharges || 0,
          pricingModel: formData.pricingModel,
          perPaxPackage: formData.perPaxPackage,
          guestCount: Number(formData.guestCount),
          discount: calculatedPrice.discount || 0,
          total: calculatedPrice.total
        },
        notes: formData.specialRequirements
      };

      // Check online booking schedule at confirmation time
      const isBookingOpen = isOnlineBookingOpen(venue?.availability);
      if (!isBookingOpen) {
        setSubmitting(false);
        setPendingEnquiryPayload(enquiryPayload);
        setOffHoursModalOpen(true);
        return;
      }

      // Online Booking KYC check
      if (user?.role === 'customer' && (!user?.kyc?.idProof || !user?.kyc?.selfie)) {
        toast.error('Please complete your KYC verification to book a venue.');
        setSubmitting(false);
        onClose();
        router.push('/customer/profile?tab=kyc');
        return;
      }

      // Check slot availability pre-check (area-aware for multi-area venues)
      const bookedDatesRes = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/bookings/booked-dates/${venue.sku}${buildBookedDatesQuery(formData.selectedSpace)}`);
      const bookedDatesData = await bookedDatesRes.json();
      if (bookedDatesData.success && bookedDatesData.dates) {
        const rangeDates = getBookingDateList(formData.bookingDate, resolvedEndDate);
        const isBooked = bookedDatesData.dates.some(d => {
          const date = new Date(d);
          return rangeDates.some(rd =>
            date.getFullYear() === rd.getFullYear() &&
            date.getMonth() === rd.getMonth() &&
            date.getDate() === rd.getDate()
          );
        });
        const toMin = (s) => {
          const [hh, mm] = String(s || '').split(':').map(Number);
          return Number.isFinite(hh) ? hh * 60 + (mm || 0) : null;
        };
        const hasHourlyOverlap = formData.bookingType === 'hourly' && Array.isArray(bookedDatesData.hourlySlots) && rangeDates.some((rd) => {
          const rdKey = `${rd.getFullYear()}-${String(rd.getMonth() + 1).padStart(2, '0')}-${String(rd.getDate()).padStart(2, '0')}`;
          const reqStart = toMin(formData.startTime);
          let reqEnd = toMin(formData.endTime);
          if (reqStart === null || reqEnd === null) return false;
          if (reqEnd <= reqStart) reqEnd += 1440;
          return bookedDatesData.hourlySlots.some((sl) => {
            if (sl.dateKey !== rdKey) return false;
            const sStart = toMin(sl.startTime);
            let sEnd = toMin(sl.endTime);
            if (sStart === null || sEnd === null) return true;
            if (sEnd <= sStart) sEnd += 1440;
            return reqStart < (sEnd + 30) && sStart < (reqEnd + 30);
          });
        });
        if (isBooked || hasHourlyOverlap) {
          toast.error('This venue is already booked or reserved for the selected date/time slot! Please pick another date or time.');
          setSubmitting(false);
          return;
        }
      }

      setSubmitting(false);
      await handlePayment(bookingData, bookingData.priceBreakdown.total);
    } catch (error) {
      console.error('Booking error:', error);
      toast.error('Something went wrong');
      setSubmitting(false);
    }
  };

  const handleSendEnquiryFromPrompt = async () => {
    if (!pendingEnquiryPayload) return;
    setSubmitting(true);
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/venues/sku/${venue.sku}/enquiry`, {
        method: 'POST',
        headers,
        body: JSON.stringify(pendingEnquiryPayload)
      });

      const data = await res.json();
      setSubmitting(false);
      setOffHoursModalOpen(false);

      if (data.success) {
        setEnquirySuccess({
          enquiryNumber: data.enquiry?.enquiryNumber || 'ENQ-SUBMITTED',
          id: data.enquiry?._id
        });
        toast.success('Booking enquiry draft submitted successfully! 📋');
      } else {
        toast.error(data.message || 'Failed to submit enquiry');
      }
    } catch (err) {
      console.error('Enquiry submission error:', err);
      setSubmitting(false);
      toast.error('Failed to submit enquiry');
    }
  };

  if (enquirySuccess) {
    return (
      <div className="fixed inset-0 z-[200] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-md text-center p-8 border border-gray-100 dark:border-slate-800">
          <div className="w-20 h-20 bg-amber-100 dark:bg-amber-900/30 rounded-full flex items-center justify-center mx-auto mb-5">
            <Send className="w-10 h-10 text-amber-600 dark:text-amber-400" />
          </div>
          <h2 className="text-2xl font-black text-gray-900 dark:text-slate-100 mb-2">Enquiry Sent!</h2>
          <p className="text-sm text-gray-500 dark:text-slate-400 mb-1">Your enquiry reference number is</p>
          <p className="text-xl font-black text-amber-600 bg-amber-50 dark:bg-amber-950/40 rounded-xl px-4 py-2 inline-block mb-4 tracking-wider border border-amber-200 dark:border-amber-800">
            {enquirySuccess.enquiryNumber}
          </p>
          <p className="text-xs text-gray-500 dark:text-slate-400 mb-6 leading-relaxed">
            The venue owner has received your requirements and will reach out to you. When online booking is open, you can complete the booking in one click from your draft.
          </p>
          <div className="flex flex-col gap-3">
            <button
              onClick={() => { onClose(); router.push('/customer/enquiries'); }}
              className="w-full py-3 bg-primary-500 hover:bg-primary-600 text-white rounded-xl font-bold text-sm transition-colors shadow-lg shadow-primary-200 dark:shadow-none"
            >
              View My Enquiries
            </button>
            <button
              onClick={onClose}
              className="w-full py-3 bg-gray-100 dark:bg-slate-800 hover:bg-gray-200 dark:hover:bg-slate-700 text-gray-700 dark:text-slate-200 rounded-xl font-bold text-sm transition-colors"
            >
              Back to Venue
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (bookingSuccess) {
    return (
      <div className="fixed inset-0 z-[200] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-sm text-center p-8">
          <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-5">
            <CheckCircle className="w-11 h-11 text-green-600" />
          </div>
          <h2 className="text-2xl font-black text-gray-900 dark:text-slate-100 mb-2">Booking Confirmed!</h2>
          <p className="text-sm text-gray-500 mb-1">Your booking number is</p>
          <p className="text-xl font-black text-primary-600 bg-primary-50 rounded-xl px-4 py-2 inline-block mb-4 tracking-wider">
            {bookingSuccess.bookingNumber}
          </p>
          <p className="text-xs text-gray-400 mb-6">Payment successful. The venue owner will confirm your booking shortly.</p>
          <div className="flex flex-col gap-3">
            <button
              onClick={() => { onClose(); router.push('/customer/bookings'); }}
              className="w-full py-3 bg-primary-500 hover:bg-primary-600 text-white rounded-xl font-bold text-sm transition-colors"
            >
              Manage Bookings
            </button>
            <button
              onClick={onClose}
              className="w-full py-3 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl font-bold text-sm transition-colors"
            >
              Back to Venue
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (submitting) {
    return (
      <div className="fixed inset-0 z-[250] bg-black/70 backdrop-blur-md flex flex-col items-center justify-center p-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-sm text-center p-8 flex flex-col items-center">
          <div className="w-16 h-16 border-4 border-primary-500 border-t-transparent rounded-full animate-spin mb-6"></div>
          <h2 className="text-xl font-bold text-gray-900 dark:text-slate-100 mb-2">
            Processing Your Request
          </h2>
          <p className="text-sm text-gray-500">
            Please do not close this window or refresh the page...
          </p>
        </div>
      </div>
    );
  }

  if (showQuotation) {
    return (
      <QuotationView
        venue={venue}
        formData={formData}
        selectedAmenities={selectedAmenities}
        quantities={quantities}
        calculatedPrice={calculatedPrice}
        onClose={() => setShowQuotation(false)}
        onConfirm={handleSubmit}
        token={token}
      />
    );
  }

  return (
    <div className="fixed inset-0 z-[150] bg-white dark:bg-slate-950 overflow-y-auto">
      {/* Header - Fixed at top */}
      <div className="sticky top-0 z-10 bg-white dark:bg-slate-900 border-b border-gray-200 dark:border-slate-800 px-4 py-3 md:px-6 md:py-4 flex items-center justify-between shadow-sm">
        <div className="flex items-center gap-3">
          <Image src="/logo.png" alt="RentalMeet" width={120} height={36} className="h-8 w-auto object-contain" />
          <div>
            <h2 className="text-lg md:text-xl font-bold text-dark-800 dark:text-slate-100">
              Book Venue
            </h2>
            <p className="text-xs text-gray-500 dark:text-slate-400">{venue.businessName}</p>
          </div>
        </div>
        <button onClick={onClose} className="p-2 hover:bg-gray-100 dark:hover:bg-slate-800 rounded-lg transition-colors">
          <X className="w-6 h-6" />
        </button>
      </div>

      {/* Form Content - Scrollable */}
      <form onSubmit={(e) => { e.preventDefault(); setShowQuotation(true); }} className="max-w-4xl mx-auto px-4 py-6 md:px-6 md:py-8">
        <div className="space-y-6">

          {/* Off-hours banner */}
          {isEnquiryMode && (
            <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 rounded-xl p-4 flex items-start gap-3">
              <Clock className="w-5 h-5 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-bold text-amber-900 dark:text-amber-200">Online Booking is currently closed for this venue</p>
                <p className="text-xs text-amber-700 dark:text-amber-300 mt-0.5">
                  Your requirements will be submitted directly as an Enquiry Draft to the venue owner without immediate payment. You and the owner will receive full records, and you can complete the booking in 1-click once online booking opens!
                </p>
              </div>
            </div>
          )}

          {/* Pricing Model Selector (if multiple available or perPax offered) */}
          {(() => {
            const customModelLabel = venue.pricing?.customPricing?.name || 'Custom Price Model';
            const normalizeModel = (m) => {
              const k = String(m || '').toLowerCase().replace(/[\s_()\-]+/g, '');
              if (k === 'onlyrent') return 'Only Rent';
              if (k === 'rentwithamenities' || k === 'rentincludedamenities' || k.includes('amenities')) return 'Rent with Amenities';
              if (k === 'perpax') return 'Per Pax';
              if (k === 'custompricing' || k === 'custompricemodel' || k === 'custom' || (venue.pricing?.customPricing?.name && m?.toLowerCase() === venue.pricing.customPricing.name.toLowerCase())) {
                return customModelLabel;
              }
              return m;
            };
            const rawModels = (venue.pricing?.selectedPricingModels || []).map(normalizeModel);
            const hasPerPaxRates = Object.values(venue.pricing?.perPax || {}).some(pkg => Number(pkg?.rate) > 0);
            const hasCustomRates =
              Number(venue.pricing?.customPricing?.hourly?.rate) > 0 ||
              Number(venue.pricing?.customPricing?.halfDay?.rate) > 0 ||
              Number(venue.pricing?.customPricing?.fullDay?.rate) > 0 ||
              (Array.isArray(venue.pricing?.customPricing?.packages) && venue.pricing.customPricing.packages.some(sp => Number(sp?.hourlyRate) > 0 || Number(sp?.halfDayRate) > 0 || Number(sp?.fullDayRate) > 0));
            const models = [...new Set([...rawModels, ...(hasPerPaxRates ? ['Per Pax'] : []), ...(hasCustomRates ? [customModelLabel] : [])])];
            if (models.length <= 1) return null;
            const currentModelNorm = normalizeModel(formData.pricingModel);
            return (
              <div className="bg-slate-50 dark:bg-slate-800/40 p-4 rounded-xl border border-slate-200 dark:border-slate-700">
                <label className="block text-sm font-semibold text-dark-700 dark:text-slate-200 mb-2">
                  Select Pricing Model *
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {models.map((model) => (
                    <button
                      key={model}
                      type="button"
                      onClick={() => setFormData(prev => {
                        const pkgs = Array.isArray(venue.pricing?.customPricing?.packages) ? venue.pricing.customPricing.packages : [];
                        const nextSpace = model === customModelLabel
                          ? (prev.selectedSpace || (pkgs.length > 0 ? { ...pkgs[0], spaceId: pkgs[0]._id || '0' } : null))
                          : prev.selectedSpace;
                        return { ...prev, pricingModel: model, selectedSpace: nextSpace };
                      })}
                      className={`px-3.5 py-2.5 rounded-lg text-xs md:text-sm font-semibold border-2 transition-all text-center ${
                        currentModelNorm === model
                          ? 'border-primary-500 bg-primary-50 text-primary-700 dark:bg-primary-950/40 dark:text-primary-300'
                          : 'border-slate-200 dark:border-slate-700 hover:border-primary-200 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {model}
                    </button>
                  ))}
                </div>
              </div>
            );
          })()}

          {/* Custom Area Selector (for multi-area Custom Price Model) */}
          {(formData.pricingModel === 'Custom Price Model' ||
            (venue.pricing?.customPricing?.name && formData.pricingModel === venue.pricing.customPricing.name)) &&
            Array.isArray(venue.pricing?.customPricing?.packages) &&
            venue.pricing.customPricing.packages.length > 0 && (
              <div className="bg-purple-50/60 dark:bg-slate-800/40 p-4 rounded-xl border border-purple-200 dark:border-slate-700 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="block text-sm font-bold text-purple-950 dark:text-purple-200">
                      Select Bookable Area *
                    </label>
                    <p className="text-xs text-purple-700 dark:text-purple-400">
                      Choose the area you want to book (price updates automatically)
                    </p>
                  </div>
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-purple-100 text-purple-800">
                    {venue.pricing.customPricing.packages.length} Areas Available
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {venue.pricing.customPricing.packages.map((sp, spIdx) => {
                    const isSelected =
                      formData.selectedSpace &&
                      ((sp._id && formData.selectedSpace._id === sp._id) ||
                        (sp.name && formData.selectedSpace.name === sp.name));
                    return (
                      <button
                        key={sp._id || spIdx}
                        type="button"
                        onClick={() =>
                          setFormData((prev) => ({
                            ...prev,
                            selectedSpace: { ...sp, spaceId: sp._id || String(spIdx) }
                          }))
                        }
                        className={`flex items-start gap-3 p-3 rounded-xl border-2 text-left transition-all ${
                          isSelected
                            ? 'border-purple-600 bg-white dark:bg-slate-900 ring-2 ring-purple-500/20 shadow-sm'
                            : 'border-purple-200/70 dark:border-slate-700 bg-white/80 dark:bg-slate-900/60 hover:border-purple-400'
                        }`}
                      >
                        {sp.photo && (
                          <img
                            src={sp.photo}
                            alt={sp.name || 'Space'}
                            className="w-16 h-16 rounded-lg object-cover border border-purple-100 flex-shrink-0"
                          />
                        )}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-bold text-xs text-slate-900 dark:text-white truncate">
                              {sp.name || `Area #${spIdx + 1}`}
                            </span>
                            {isSelected && (
                              <span className="text-[10px] font-bold text-purple-600 bg-purple-100 px-1.5 py-0.5 rounded">✓ Selected</span>
                            )}
                          </div>
                          {sp.capacity && (
                            <span className="text-[10px] font-semibold text-slate-500 block">Capacity: {sp.capacity}</span>
                          )}
                          {sp.description && (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 mt-0.5">{sp.description}</p>
                          )}
                          <div className="flex flex-wrap gap-2 mt-1.5 text-[10px] font-bold text-primary-700 dark:text-primary-400">
                            {Number(sp.hourlyRate) > 0 && <span>Hr: ₹{Number(sp.hourlyRate).toLocaleString('en-IN')}</span>}
                            {Number(sp.halfDayRate) > 0 && <span>Half: ₹{Number(sp.halfDayRate).toLocaleString('en-IN')}</span>}
                            {Number(sp.fullDayRate) > 0 && <span>Full: ₹{Number(sp.fullDayRate).toLocaleString('en-IN')}</span>}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

          {/* If Per Pax is active, show Meal Package selection */}
          {formData.pricingModel === 'Per Pax' ? (
            <div className="bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/50 rounded-xl p-4">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <label className="block text-sm font-bold text-dark-800 dark:text-slate-100">
                    Select Meal / Food Package *
                  </label>
                  <p className="text-xs text-slate-500">Rate is charged per person based on your guest count</p>
                </div>
                <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200">
                  Per Pax Rates
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {[
                  { key: 'withoutFood', aliases: ['withoutFood'], label: 'Without Food' },
                  { key: 'breakfastOnly', aliases: ['breakfastOnly', 'breakfast', 'onlyBreakfast'], label: 'Only Breakfast' },
                  { key: 'breakfastLunch', aliases: ['breakfastLunch', 'highTea'], label: 'Breakfast + Lunch' },
                  { key: 'lunchOnly', aliases: ['lunchOnly', 'lunch', 'onlyLunch'], label: 'Only Lunch' },
                  { key: 'dinnerOnly', aliases: ['dinnerOnly', 'dinner', 'onlyDinner'], label: 'Only Dinner' },
                  { key: 'allMeals', aliases: ['allMeals', 'fullDayMeal'], label: 'All Meals (B+L+D)' }
                ].map(({ key, aliases, label }) => {
                  let pkgConfig = null;
                  for (const a of aliases) {
                    if (venue.pricing?.perPax?.[a]) {
                      pkgConfig = venue.pricing.perPax[a];
                      break;
                    }
                  }
                  const rate = Number(pkgConfig?.rate || 0);
                  const minPax = Number(pkgConfig?.minPax || 1);
                  const hasAnyRates = Object.values(venue.pricing?.perPax || {}).some(p => Number(p?.rate) > 0);
                  if (rate <= 0 && key !== 'withoutFood' && hasAnyRates) {
                    return null;
                  }
                  const isSelected = aliases.includes(formData.perPaxPackage);
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setFormData(prev => ({ ...prev, perPaxPackage: key }))}
                      className={`p-3 rounded-xl border-2 text-left transition-all ${
                        isSelected
                          ? 'border-primary-500 bg-white dark:bg-slate-900 shadow-sm ring-2 ring-primary-500/20'
                          : 'border-slate-200 dark:border-slate-700 bg-white/60 dark:bg-slate-800/50 hover:border-primary-300'
                      }`}
                    >
                      <p className="font-semibold text-xs text-slate-800 dark:text-slate-200">{label}</p>
                      <p className="text-primary-600 font-bold text-sm md:text-base mt-0.5">
                        {rate > 0 ? `₹${rate.toLocaleString()} / pax` : 'Not Offered'}
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5">Min: {minPax} pax</p>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            /* Duration Selection */
            <div>
              <label className="block text-sm font-semibold text-dark-700 dark:text-slate-200 mb-3">Select Duration *</label>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {(() => {
                  const opts = venue.pricing?.enabledOptions || {};
                  const hasExplicit = opts.perHour || opts.halfDay || opts.fullDay;
                  const options = [];
                  if (opts.perHour || (!hasExplicit && (Number(venue.pricing?.perHour?.weekday) > 0 || Number(venue.pricing?.perHour?.weekend) > 0))) {
                    options.push({ hours: '1', label: '1h' });
                    options.push({ hours: '2', label: '2h' });
                  }
                  if (opts.halfDay || (!hasExplicit && (Number(venue.pricing?.halfDay?.weekday) > 0 || Number(venue.pricing?.halfDay?.weekend) > 0))) {
                    options.push({ hours: '4', label: 'Half Day' });
                  }
                  if (opts.fullDay || (!hasExplicit && (Number(venue.pricing?.fullDay?.weekday) > 0 || Number(venue.pricing?.fullDay?.weekend) > 0))) {
                    options.push({ hours: '8', label: 'Full Day' });
                  }
                  return options.map(({ hours, label }) => {
                    const bookingType = mapDurationToBookingType(hours);
                    const displayPrice = calculateBasePrice(bookingType, formData.isWeekend, hours);
                    return (
                      <button
                        key={hours}
                        type="button"
                        onClick={() => handleDurationChange(hours)}
                        className={`p-3 border-2 rounded-xl text-center transition-all ${
                          formData.duration === hours ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20' : 'border-gray-200 dark:border-slate-700 hover:border-primary-300'
                        }`}
                      >
                        <p className="font-semibold text-sm md:text-base dark:text-slate-100">{label}</p>
                        <p className="text-primary-600 font-bold text-base md:text-lg">₹{displayPrice.toLocaleString('en-IN')}</p>
                      </button>
                    );
                  });
                })()}
              </div>
            </div>
          )}

          {/* Date & Time (Start & End Date for Full Day) */}
          {(() => {
            const isFullDayMulti = formData.bookingType === 'fullday' && formData.pricingModel !== 'Per Pax';
            const parsedStart = parseDateInput(formData.bookingDate);
            const { maxDate: maxEndDate, conflictDate } = isFullDayMulti && parsedStart
              ? getMaxSelectableEndDate(parsedStart, bookedDates, venue?.availability?.availableDays || [])
              : { maxDate: null, conflictDate: null };
            const selectedDaysCount = isFullDayMulti && parsedStart
              ? getBookingDateList(parsedStart, parseDateInput(formData.endDate) || parsedStart).length
              : 1;

            return (
              <div className="space-y-3">
                <div className={`grid grid-cols-1 ${isFullDayMulti ? 'md:grid-cols-3' : 'md:grid-cols-2'} gap-4`}>
                  <div>
                    <label className="block text-sm font-semibold text-dark-700 dark:text-slate-200 mb-2">
                      {isFullDayMulti ? 'Start Date *' : 'Select Date *'}
                    </label>
                    <DatePicker
                      selected={parsedStart}
                      onChange={(date) => {
                        if (!date) return;
                        const iso = formatDateForInput(date);
                        handleDateChange({ target: { value: iso } });
                      }}
                      minDate={getMinAdvanceBookingDate(venue?.availability?.advanceBookingRule)}
                      filterDate={(date) => {
                        const dayNames = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
                        const dayName = dayNames[date.getDay()];
                        const availableDays = venue?.availability?.availableDays || [];
                        if (availableDays.length > 0 && !availableDays.includes(dayName)) return false;
                        return !bookedDates.some(bd =>
                          bd.getFullYear() === date.getFullYear() &&
                          bd.getMonth() === date.getMonth() &&
                          bd.getDate() === date.getDate()
                        );
                      }}
                      dateFormat="dd/MM/yyyy"
                      placeholderText="Pick a date"
                      className="w-full px-4 py-3 text-sm border border-gray-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-primary-500 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                      required
                    />
                    {formData.isWeekend && (
                      <p className="text-xs text-orange-600 mt-1.5 font-medium">⚠ Weekend rates apply</p>
                    )}
                  </div>

                  {isFullDayMulti && (
                    <div>
                      <label className="block text-sm font-semibold text-dark-700 dark:text-slate-200 mb-2">
                        End Date * {selectedDaysCount > 1 && <span className="text-primary-600">({selectedDaysCount} days)</span>}
                      </label>
                      <DatePicker
                        selected={parseDateInput(formData.endDate) || parsedStart}
                        onChange={(date) => {
                          if (!date) return;
                          setFormData(prev => ({ ...prev, endDate: formatDateForInput(date) }));
                        }}
                        minDate={parsedStart || getMinAdvanceBookingDate(venue?.availability?.advanceBookingRule)}
                        maxDate={maxEndDate || undefined}
                        disabled={!parsedStart}
                        filterDate={(date) => {
                          const dayNames = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
                          const dayName = dayNames[date.getDay()];
                          const availableDays = venue?.availability?.availableDays || [];
                          if (availableDays.length > 0 && !availableDays.includes(dayName)) return false;
                          if (maxEndDate && date > maxEndDate) return false;
                          return !bookedDates.some(bd =>
                            bd.getFullYear() === date.getFullYear() &&
                            bd.getMonth() === date.getMonth() &&
                            bd.getDate() === date.getDate()
                          );
                        }}
                        dateFormat="dd/MM/yyyy"
                        placeholderText={parsedStart ? 'Pick end date' : 'Select start date first'}
                        className="w-full px-4 py-3 text-sm border border-gray-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-primary-500 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 disabled:opacity-50"
                        required
                      />
                      {conflictDate && maxEndDate && (
                        <p className="text-xs text-amber-600 mt-1.5 font-medium">
                          Booked on {conflictDate.toLocaleDateString('en-IN')} — max end date capped at {maxEndDate.toLocaleDateString('en-IN')}.
                        </p>
                      )}
                    </div>
                  )}

                  <div>
                    <label className="block text-sm font-semibold text-dark-700 dark:text-slate-200 mb-2">Start Time *</label>
                    <select 
                      name="startTime" 
                      value={formData.startTime} 
                      onChange={handleChange} 
                      className="w-full px-4 py-3 text-sm border border-gray-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-primary-500 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100" 
                      required
                    >
                      <option value="">Select start time</option>
                      {(() => {
                        const opening = venue.availability?.openingTime || '09:00';
                        const closing = venue.availability?.closingTime || '22:00';
                        const [openH, openM] = opening.split(':').map(Number);
                        const [closeH, closeM] = closing.split(':').map(Number);
                        const openMins = openH * 60 + openM;
                        const closeMins = closeH * 60 + closeM;
                        const slots = [];
                        for (let m = openMins; m < closeMins; m += 30) {
                          const h = Math.floor(m / 60);
                          const min = m % 60;
                          const val = `${String(h).padStart(2,'0')}:${String(min).padStart(2,'0')}`;
                          const period = h < 12 ? 'AM' : 'PM';
                          const h12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
                          const label = `${String(h12).padStart(2,'0')}:${String(min).padStart(2,'0')} ${period}`;
                          slots.push(<option key={val} value={val}>{label}</option>);
                        }
                        return slots;
                      })()}
                    </select>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Parking Requirements (if venue offers parking) */}
          {venue.location?.parkingDetails && venue.location.parkingDetails.type && venue.location.parkingDetails.type !== 'None' && (() => {
            const pd = venue.location.parkingDetails;
            const isPaid = pd.type === 'Paid';
            return (
              <div className="bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 rounded-xl p-4">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <Car className="w-5 h-5 text-primary-500" />
                    <h4 className="font-semibold text-sm text-dark-800 dark:text-slate-100">
                      Vehicle Parking ({pd.type})
                    </h4>
                  </div>
                  {isPaid ? (
                    <span className="text-xs bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 px-2.5 py-0.5 rounded-full font-medium">Chargeable Parking</span>
                  ) : (
                    <span className="text-xs bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300 px-2.5 py-0.5 rounded-full font-medium">{pd.type} Parking</span>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Cars {isPaid || Number(pd.carCharges || 0) > 0 ? `(₹${pd.carCharges || 0} / vehicle)` : '(Free)'}
                      {pd.carsCapacity > 0 && <span className="text-slate-400 ml-1">Capacity: {pd.carsCapacity}</span>}
                    </label>
                    <input
                      type="number"
                      name="parkingCars"
                      min="0"
                      max={pd.carsCapacity || undefined}
                      value={formData.parkingCars || 0}
                      onChange={handleChange}
                      className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-primary-500 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                      placeholder="Number of cars"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Two-Wheelers {isPaid || Number(pd.twoWheelerCharges || 0) > 0 ? `(₹${pd.twoWheelerCharges || 0} / vehicle)` : '(Free)'}
                      {pd.twoWheelerCapacity > 0 && <span className="text-slate-400 ml-1">Capacity: {pd.twoWheelerCapacity}</span>}
                    </label>
                    <input
                      type="number"
                      name="parkingTwoWheelers"
                      min="0"
                      max={pd.twoWheelerCapacity || undefined}
                      value={formData.parkingTwoWheelers || 0}
                      onChange={handleChange}
                      className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-primary-500 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                      placeholder="Number of two-wheelers"
                    />
                  </div>
                </div>

                {isPaid && (
                  <div className="mt-3 p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
                    <span>ℹ️</span>
                    <span><strong>Parking charges are payable directly at the venue:</strong> Parking fee will be paid on-spot to the venue management during your event and is <u>not charged online</u> in this booking.</span>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Customer Details */}
          <div className="border-t pt-6 border-gray-200 dark:border-slate-800">
            <h3 className="text-lg font-bold mb-4 text-dark-800 dark:text-slate-100">Your Details</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold mb-2 dark:text-slate-200">Full Name *</label>
                <input type="text" name="customerName" value={formData.customerName} onChange={handleChange} className="w-full px-4 py-3 text-sm border rounded-lg focus:ring-2 focus:ring-primary-500 bg-white dark:bg-slate-800 border-gray-300 dark:border-slate-700 text-slate-900 dark:text-slate-100" required />
              </div>
              <div>
                <label className="block text-sm font-semibold mb-2 dark:text-slate-200">Email *</label>
                <input type="email" name="customerEmail" value={formData.customerEmail} onChange={handleChange} className="w-full px-4 py-3 text-sm border rounded-lg focus:ring-2 focus:ring-primary-500 bg-white dark:bg-slate-800 border-gray-300 dark:border-slate-700 text-slate-900 dark:text-slate-100" required />
              </div>
              <div>
                <label className="block text-sm font-semibold mb-2 dark:text-slate-200">Phone *</label>
                <input type="tel" name="customerPhone" value={formData.customerPhone} onChange={handleChange} maxLength={10} className="w-full px-4 py-3 text-sm border rounded-lg focus:ring-2 focus:ring-primary-500 bg-white dark:bg-slate-800 border-gray-300 dark:border-slate-700 text-slate-900 dark:text-slate-100" required />
              </div>
              <div>
                <label className="block text-sm font-semibold mb-2 dark:text-slate-200">Event Type *</label>
                <select name="eventType" value={formData.eventType} onChange={handleChange} className="w-full px-4 py-3 text-sm border rounded-lg focus:ring-2 focus:ring-primary-500 bg-white dark:bg-slate-800 border-gray-300 dark:border-slate-700 text-slate-900 dark:text-slate-100" required>
                  <option value="">Select event type</option>
                  {venue.venueType?.map((type, idx) => (
                    <option key={idx} value={type}>{type}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-semibold mb-2 dark:text-slate-200">Guest Count *</label>
                <input type="number" name="guestCount" value={formData.guestCount} onChange={handleChange} min="1" max={capacityLimit || undefined} className="w-full px-4 py-3 text-sm border rounded-lg focus:ring-2 focus:ring-primary-500 bg-white dark:bg-slate-800 border-gray-300 dark:border-slate-700 text-slate-900 dark:text-slate-100" required />
                <p className="text-xs text-gray-500 dark:text-slate-400 mt-1">Capacity: {venue.capacity}</p>
              </div>
              <div>
                <label className="block text-sm font-semibold mb-2 dark:text-slate-200">Special Requirements</label>
                <textarea name="specialRequirements" value={formData.specialRequirements} onChange={handleChange} rows="3" className="w-full px-4 py-3 text-sm border rounded-lg focus:ring-2 focus:ring-primary-500 bg-white dark:bg-slate-800 border-gray-300 dark:border-slate-700 text-slate-900 dark:text-slate-100" placeholder="Any special requests..." />
              </div>
            </div>
          </div>

          {/* Price Summary */}
          <div className="bg-gradient-to-br from-primary-50 to-blue-50 dark:from-slate-800 dark:to-slate-800 border-2 border-primary-200 dark:border-slate-700 rounded-xl p-6">
            <h3 className="text-base font-bold mb-4 text-slate-900 dark:text-slate-100">Price Summary</h3>
            <div className="space-y-2 text-sm mb-4 text-slate-900 dark:text-slate-200">
              <div className="flex justify-between">
                <span>
                  {formData.pricingModel === 'Per Pax'
                    ? 'Package Booking (Per Pax):'
                    : formData.selectedSpace?.name
                    ? `Venue Rental (${formData.selectedSpace.name}):`
                    : 'Venue Rental:'}
                </span>
                <span className="font-semibold">₹{calculatedPrice.basePrice.toLocaleString()}</span>
              </div>
              {calculatedPrice.amenitiesTotal > 0 && (
                <div className="flex justify-between">
                  <span>Amenities & Services:</span>
                  <span className="font-semibold">₹{calculatedPrice.amenitiesTotal.toLocaleString()}</span>
                </div>
              )}
              {calculatedPrice.parkingCharges > 0 && (
                <div className="flex justify-between items-center text-xs p-2 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                  <span>Estimated Parking Fee <span className="text-[10px] block text-amber-700 dark:text-amber-400">(Payable directly at venue)</span>:</span>
                  <span className="font-semibold">₹{calculatedPrice.parkingCharges.toLocaleString()} <span className="font-normal text-[10px]">(On-Spot)</span></span>
                </div>
              )}
              <div className="flex justify-between border-t pt-2">
                <span>{calculatedPrice.isTaxIncluded ? 'Subtotal (Incl. GST):' : 'Subtotal:'}</span>
                <span className="font-semibold">₹{calculatedPrice.subtotal.toLocaleString()}</span>
              </div>
              {calculatedPrice.gst > 0 && calculatedPrice.isTaxIncluded && (
                <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs space-y-1">
                  <div className="flex justify-between text-emerald-800 dark:text-emerald-300 font-semibold">
                    <span>GST Included in Rent ({calculatedPrice.gstRate || (calculatedPrice.venueCGSTRate * 2)}%):</span>
                    <span>₹{calculatedPrice.gst.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between text-[11px] text-gray-500 dark:text-slate-400">
                    <span>Net Base: ₹{(calculatedPrice.netSubtotal || 0).toLocaleString()}</span>
                    <span>CGST ({calculatedPrice.venueCGSTRate}%): ₹{(calculatedPrice.venueCGST || 0).toLocaleString()} | SGST ({calculatedPrice.venueSGSTRate}%): ₹{(calculatedPrice.venueSGST || 0).toLocaleString()}</span>
                  </div>
                  <span className="text-[10px] text-emerald-600 dark:text-emerald-400 block italic">✓ No additional venue tax added</span>
                </div>
              )}
              {calculatedPrice.gst > 0 && !calculatedPrice.isTaxIncluded && !calculatedPrice.isTaxNotApplicable && (
                <>
                  <div className="flex justify-between text-xs text-gray-500">
                    <span>Venue CGST ({calculatedPrice.venueCGSTRate || 9}%):</span>
                    <span>+₹{(calculatedPrice.venueCGST || 0).toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between text-xs text-gray-500">
                    <span>Venue SGST ({calculatedPrice.venueSGSTRate || 9}%):</span>
                    <span>+₹{(calculatedPrice.venueSGST || 0).toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-medium">Venue GST Total (Extra):</span>
                    <span className="font-semibold text-blue-600">+₹{calculatedPrice.gst.toLocaleString()}</span>
                  </div>
                </>
              )}
              <div className="flex justify-between text-xs text-gray-500">
                <span>Platform Fee ({formatPlatformFeeLabel(calculatedPrice.platformFeeType, calculatedPrice.platformFeeValue)}):</span>
                <span>₹{(calculatedPrice.platformFee || 0).toLocaleString()}</span>
              </div>
              <div className="flex justify-between text-xs text-gray-500">
                <span>Platform CGST ({calculatedPrice.platformFeeCGSTRate || 9}%):</span>
                <span>₹{(calculatedPrice.platformFeeCGST || 0).toLocaleString()}</span>
              </div>
              <div className="flex justify-between text-xs text-gray-500">
                <span>Platform SGST ({calculatedPrice.platformFeeSGSTRate || 9}%):</span>
                <span>₹{(calculatedPrice.platformFeeSGST || 0).toLocaleString()}</span>
              </div>
              <div className="flex justify-between">
                <span className="font-medium">Platform Fee Total:</span>
                <span className="font-semibold text-purple-600">₹{(calculatedPrice.platformFeeTotal || 0).toLocaleString()}</span>
              </div>
              {appliedCoupon && (
                <div className="flex justify-between text-green-600">
                  <span>Coupon ({appliedCoupon.code}){appliedCoupon.appliesTo && appliedCoupon.appliesTo !== 'total' ? ` — on ${
                    appliedCoupon.appliesTo === 'platformFee' ? 'Platform Fee' :
                    appliedCoupon.appliesTo === 'amenities' ? 'Amenities' :
                    appliedCoupon.appliesTo === 'baseAmount' ? 'Base Amount' : ''
                  }` : ''}:</span>
                  <span className="font-semibold">
                    {calculatedPrice.couponMinNotMetReason
                      ? `₹0 (${calculatedPrice.couponMinNotMetReason})`
                      : `-₹${(calculatedPrice.discount || 0).toLocaleString()}`}
                  </span>
                </div>
              )}
            </div>

            {/* Coupon Input */}
            {token && !isEnquiryMode && (
              <div className="mb-4">
                {appliedCoupon ? (
                  <div className={`flex items-center justify-between border rounded-lg px-3 py-2 ${calculatedPrice.couponMinNotMetReason ? 'bg-amber-50 border-amber-200' : 'bg-green-50 border-green-200'}`}>
                    <span className={`text-sm font-semibold ${calculatedPrice.couponMinNotMetReason ? 'text-amber-700' : 'text-green-700'}`}>
                      {calculatedPrice.couponMinNotMetReason
                        ? `⚠️ ${appliedCoupon.code}: ${calculatedPrice.couponMinNotMetReason}`
                        : `🎉 ${appliedCoupon.code} applied`}
                    </span>
                    <button onClick={removeCoupon} className="text-xs text-red-500 hover:text-red-700 font-medium">Remove</button>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={couponInput}
                      onChange={e => setCouponInput(e.target.value.toUpperCase())}
                      placeholder="Enter coupon code"
                      className="flex-1 px-3 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-primary-500 bg-white dark:bg-slate-800 uppercase"
                    />
                    <button
                      type="button"
                      onClick={applyCoupon}
                      disabled={couponLoading || !couponInput.trim()}
                      className="px-4 py-2 bg-primary-600 text-white text-sm font-semibold rounded-lg hover:bg-primary-700 disabled:opacity-50 transition-colors"
                    >
                      {couponLoading ? '...' : 'Apply'}
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-between items-center pt-4 border-t-2 border-primary-300">
              <span className="text-base font-bold">Estimated Total:</span>
              <div className="text-right">
                <p className="text-2xl md:text-3xl font-bold text-primary-600 flex items-center">
                  <IndianRupee className="w-6 h-6" />₹{calculatedPrice.total.toLocaleString()}
                </p>
                <p className="text-xs text-gray-600">{formData.isWeekend ? 'Weekend rate' : 'Weekday rate'}</p>
              </div>
            </div>
          </div>

          {/* Terms & Conditions */}
          {terms && (
            <div className="bg-gray-50 dark:bg-slate-800/40 rounded-xl p-6 border border-gray-200 dark:border-slate-700">
              <h3 className="text-base font-bold text-gray-900 dark:text-slate-100 mb-4">Terms & Conditions:</h3>
              <ul className="space-y-2 text-sm text-gray-700 dark:text-slate-300">
                {terms.bookingTerms?.map((term, index) => (
                  <li key={index} className="flex gap-2">
                    <span className="text-primary-500 font-bold flex-shrink-0">•</span>
                    <span>{term.point}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Accept Terms Checkbox */}
          <div className="flex items-start gap-3">
            <input 
              type="checkbox" 
              name="acceptTerms" 
              checked={formData.acceptTerms} 
              onChange={handleChange} 
              className="w-5 h-5 rounded border-2 border-gray-300 text-primary-500 focus:ring-2 focus:ring-primary-500 focus:ring-offset-0 cursor-pointer mt-0.5" 
              required 
            />
            <label className="text-sm text-gray-700 dark:text-slate-300">
              I agree to the booking terms and conditions, cancellation policy, and understand that this is a booking request subject to venue owner approval.
            </label>
          </div>
        </div>

        {/* Action Buttons - Fixed at bottom */}
        <div className="sticky bottom-0 bg-white dark:bg-slate-900 border-t border-gray-200 dark:border-slate-800 px-4 py-4 md:px-6 md:py-5 flex gap-3 shadow-lg">
          <button 
            type="button" 
            onClick={onClose} 
            className="px-6 py-3 border-2 border-gray-300 dark:border-slate-700 rounded-xl text-base font-semibold hover:bg-gray-50 dark:hover:bg-slate-800 transition-colors"
          >
            Cancel
          </button>
          <button 
            type="button"
            onClick={() => {
              if (!formData.bookingType || !formData.bookingDate || !formData.startTime || !formData.endTime || !formData.guestCount || !formData.acceptTerms) {
                toast.error('Please fill all required fields and accept terms');
                return;
              }
              const guestCount = Number(formData.guestCount);
              if (!Number.isFinite(guestCount) || guestCount < 1) {
                toast.error('Please enter a valid guest count');
                return;
              }
              if (capacityLimit && guestCount > capacityLimit) {
                toast.error(`Guest count cannot exceed ${capacityLimit}`);
                return;
              }
              setShowQuotation(true);
            }}
            disabled={!calculatedPrice.total}
            className={`flex-1 px-6 py-3 rounded-xl text-base font-semibold flex items-center justify-center gap-2 transition-all ${
              !calculatedPrice.total 
                ? 'bg-gray-300 cursor-not-allowed' 
                : 'bg-white dark:bg-slate-800 border-2 border-primary-500 text-primary-600 hover:bg-primary-50 dark:hover:bg-primary-900/20'
            }`}
          >
            <CheckCircle className="w-5 h-5" />
            Generate Quotation
          </button>
          <button 
            type="submit"
            onClick={handleSubmit}
            disabled={!calculatedPrice.total || submitting}
            className={`flex-1 px-6 py-3 rounded-xl text-base font-semibold flex items-center justify-center gap-2 transition-all ${
              !calculatedPrice.total || submitting
                ? 'bg-gray-300 cursor-not-allowed' 
                : 'bg-primary-500 text-white hover:bg-primary-600 shadow-lg shadow-primary-200 dark:shadow-none'
            }`}
          >
            {submitting ? (
              <>
                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                Processing...
              </>
            ) : (
              <>
                <CheckCircle className="w-5 h-5" />
                Confirm Booking
              </>
            )}
          </button>
        </div>
      </form>

      {/* Off-Hours Confirmation Prompt Modal */}
      {offHoursModalOpen && (
        <div className="fixed inset-0 z-[200] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-md p-6 border border-gray-100 dark:border-slate-800 text-center">
            <div className="w-16 h-16 bg-amber-100 dark:bg-amber-900/30 rounded-full flex items-center justify-center mx-auto mb-4">
              <Clock className="w-8 h-8 text-amber-600 dark:text-amber-400" />
            </div>
            <h3 className="text-xl font-bold text-gray-900 dark:text-slate-100 mb-2">Online Booking is Closed</h3>
            <p className="text-xs text-gray-600 dark:text-slate-400 mb-4 leading-relaxed">
              Online bookings for <strong>{venue.businessName}</strong> are accepted between{' '}
              <span className="font-semibold text-gray-800 dark:text-slate-200">
                {formatTime12Hour(venue.availability?.onlineBookingSchedule?.openingTime || venue.availability?.openingTime || '06:00')} – {formatTime12Hour(venue.availability?.onlineBookingSchedule?.closingTime || venue.availability?.closingTime || '02:00')}
              </span>.
              <br /><br />
              Would you like to send this request as a <strong>Booking Enquiry Draft</strong> directly to the venue owner?
            </p>
            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                disabled={submitting}
                onClick={handleSendEnquiryFromPrompt}
                className="w-full py-3 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white rounded-xl font-bold text-sm transition-all shadow-md flex items-center justify-center gap-2"
              >
                {submitting ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                    Sending Enquiry Draft...
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    Send Booking Enquiry
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setOffHoursModalOpen(false)}
                className="w-full py-2.5 bg-gray-100 dark:bg-slate-800 hover:bg-gray-200 dark:hover:bg-slate-700 text-gray-700 dark:text-slate-300 rounded-xl font-semibold text-xs transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

