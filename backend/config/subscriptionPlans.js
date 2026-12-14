// RentalMeet Venue-wise & Vendor/Service-wise 5-Tier Subscription Plans (per Plans.docx)

const LEGACY_PLAN_MAP = {
  starter: 'free',
  pro: 'monthly',
  business: 'yearly',
  custom: 'yearly'
};

const normalizePlanKey = (planKey = 'free') => {
  const k = String(planKey || 'free').trim().toLowerCase();
  return LEGACY_PLAN_MAP[k] || (['free', 'monthly', 'quarterly', 'half_yearly', 'yearly'].includes(k) ? k : 'free');
};

const PAID_PLAN_KEYS = ['monthly', 'quarterly', 'half_yearly', 'yearly'];

function buildPlansForEntity(entityType = 'venue') {
  const isService = entityType === 'service';
  const E = isService ? 'Service' : 'Venue';
  const Es = isService ? 'Services' : 'Venues';
  const subscriberRole = isService ? 'vendor' : 'owner';
  const offlineLimitFree = isService ? 0 : 3;
  const offlineLimitPaid = isService ? 0 : 999999;
  const bookingFeaturePaid = isService
    ? 'Unlimited Online Bookings + Direct Enquiries'
    : 'Unlimited Online & Offline Bookings + Direct Enquiries';

  return {
    free: {
      planId: 'free',
      id: 'free',
      subscriberRole,
      name: 'Free Plan',
      badge: 'Starter Free',
      subtitle: `1st ${E} listing free forever`,
      description: `Start listing your 1st ${E.toLowerCase()} free on RentalMeet with standard search listing and verified ${E.toLowerCase()} badge.`,
      regularMonthlyPrice: 0,
      price: 0,
      offerPrice: 0,
      regularAnnualPrice: 0,
      annualPrice: 0,
      annualOfferPrice: 0,
      interval: 'free',
      durationDays: 3650,
      billingCycle: 'free',
      discountPercent: 0,
      limits: {
        maxVenues: 1,
        allowNewListing: false,
        photosPerVenue: 3,
        videosPerVenue: 3, // Social Post (Videos): Total 3
        mediaPhotosTotal: 3, // Social Post (Photos): Total 3
        monthlyMediaVideos: 3,
        monthlyMediaPhotos: 3,
        mediaIsMonthly: false,
        monthlyOnlineBookings: 3,
        monthlyOfflineBookings: offlineLimitFree,
        monthlyPushNotifications: 0,
        pushNotifications: false,
        allowEnquiries: false,
        allowCoupons: false,
        allowMultiStaff: false,
        allowRoleAccess: false,
        verifiedBadge: true,
        trustedBadge: false,
        searchBoost: 0,
        promoTier: 'none',
        adsTier: 'none',
        socialMediaPromotion: false,
        profileAssistance: false,
        onboardingAssistance: false,
        crm: 'Limited',
        dashboard: 'Basic',
        searchVisibility: 'Standard'
      },
      features: [
        `1st ${E} Listing (Free)`,
        `Up to 3 ${E} Profile Photos`,
        'Social Post: Total 3 Videos & 3 Photos',
        `Standard Search Listing & Verified ${E} Badge`,
        'Limited CRM & Basic Dashboard',
        '3 Online Bookings / Month',
        ...(isService ? [] : ['3 Offline Bookings / Month'])
      ],
      displayOrder: 1,
      isHighlighted: false,
      isActive: true
    },

    monthly: {
      planId: 'monthly',
      id: 'monthly',
      subscriberRole,
      name: 'Monthly Plan',
      badge: '50% OFF',
      subtitle: `1 Month ${E} Growth Pack (Rs. 499 vs Rs. 1,000)`,
      description: `Unlock Trusted ${E} Badge, Search Ranking boost, Unlimited bookings, 100 Push Notifications/month, Coupons, Enquiries, and Multi-Staff access.`,
      regularMonthlyPrice: 1000,
      price: 499,
      offerPrice: 499,
      regularAnnualPrice: 1000,
      annualPrice: 499,
      annualOfferPrice: 499,
      interval: 'month',
      durationDays: 30,
      billingCycle: 'monthly',
      discountPercent: 50,
      limits: {
        maxVenues: 99999,
        allowNewListing: true,
        photosPerVenue: 7,
        videosPerVenue: 10,
        mediaPhotosTotal: 10,
        monthlyMediaVideos: 10,
        monthlyMediaPhotos: 10,
        mediaIsMonthly: true,
        monthlyOnlineBookings: 999999,
        monthlyOfflineBookings: offlineLimitPaid,
        monthlyPushNotifications: 100,
        pushNotifications: true,
        allowEnquiries: true,
        allowCoupons: true,
        allowMultiStaff: true,
        allowRoleAccess: true,
        verifiedBadge: true,
        trustedBadge: true,
        searchBoost: 15,
        promoTier: 'limited',
        adsTier: 'limited',
        socialMediaPromotion: true,
        profileAssistance: true,
        onboardingAssistance: true,
        crm: 'Advanced',
        dashboard: 'Advanced',
        searchVisibility: 'Ranked + Limited Promo'
      },
      features: [
        `Free Base Listing + Unlock New ${E} Listings`,
        `Up to 7 ${E} Profile Photos`,
        '10 Social Videos & 10 Social Photos / Month',
        `Search Ranking Boost + Verified & Trusted ${E} Badge`,
        `Limited Homepage Promotion, ${E} Highlights & Digital Ads`,
        '100 Push Notifications / Month',
        'Advanced CRM, Customer Insights & GST Invoices',
        bookingFeaturePaid,
        'Discount Coupon Manager & Social Media Promotion',
        'Multi Staff Manager & Role-Based Dashboard Access',
        `${E} Profile & Onboarding Assistance`
      ],
      displayOrder: 2,
      isHighlighted: false,
      isActive: true
    },

    quarterly: {
      planId: 'quarterly',
      id: 'quarterly',
      subscriberRole,
      name: 'Quarterly Plan',
      badge: 'Popular • 50% OFF',
      subtitle: `3 Months ${E} Accelerator Pack (Rs. 1,499 vs Rs. 3,000)`,
      description: `Expanded ${E.toLowerCase()} media gallery, 200 monthly push notifications, Unlimited bookings, and full team management for 3 months.`,
      regularMonthlyPrice: 3000,
      price: 1499,
      offerPrice: 1499,
      regularAnnualPrice: 3000,
      annualPrice: 1499,
      annualOfferPrice: 1499,
      interval: 'quarter',
      durationDays: 90,
      billingCycle: 'quarterly',
      discountPercent: 50,
      limits: {
        maxVenues: 99999,
        allowNewListing: true,
        photosPerVenue: 10,
        videosPerVenue: 15,
        mediaPhotosTotal: 15,
        monthlyMediaVideos: 15,
        monthlyMediaPhotos: 15,
        mediaIsMonthly: true,
        monthlyOnlineBookings: 999999,
        monthlyOfflineBookings: offlineLimitPaid,
        monthlyPushNotifications: 200,
        pushNotifications: true,
        allowEnquiries: true,
        allowCoupons: true,
        allowMultiStaff: true,
        allowRoleAccess: true,
        verifiedBadge: true,
        trustedBadge: true,
        searchBoost: 25,
        promoTier: 'limited',
        adsTier: 'limited',
        socialMediaPromotion: true,
        profileAssistance: true,
        onboardingAssistance: true,
        crm: 'Advanced',
        dashboard: 'Advanced',
        searchVisibility: 'High Search Ranking'
      },
      features: [
        `Free Base Listing + Unlock New ${E} Listings`,
        `Up to 10 ${E} Profile Photos`,
        '15 Social Videos & 15 Social Photos / Month',
        `Search Ranking Boost + Verified & Trusted ${E} Badge`,
        `Limited Homepage Promotion, ${E} Highlights & Digital Ads`,
        '200 Push Notifications / Month',
        'Advanced CRM + Branded Quotations & GST Invoices',
        bookingFeaturePaid,
        'Discount Coupon Manager & Social Media Promotion',
        'Multi Staff Manager & Role-Based Dashboard Access',
        `${E} Profile & Onboarding Assistance`
      ],
      displayOrder: 3,
      isHighlighted: true,
      isActive: true
    },

    half_yearly: {
      planId: 'half_yearly',
      id: 'half_yearly',
      subscriberRole,
      name: 'Half Yearly Plan',
      badge: 'Priority • 50% OFF',
      subtitle: `6 Months ${E} Priority Pack (Rs. 4,499 vs Rs. 9,000)`,
      description: `Priority homepage placement, priority ${E.toLowerCase()} campaigns & digital ads, 15 profile photos, 20 monthly videos/photos, and 300 push notifications/month.`,
      regularMonthlyPrice: 9000,
      price: 4499,
      offerPrice: 4499,
      regularAnnualPrice: 9000,
      annualPrice: 4499,
      annualOfferPrice: 4499,
      interval: 'half_year',
      durationDays: 180,
      billingCycle: 'half_yearly',
      discountPercent: 50,
      limits: {
        maxVenues: 99999,
        allowNewListing: true,
        photosPerVenue: 15,
        videosPerVenue: 20,
        mediaPhotosTotal: 20,
        monthlyMediaVideos: 20,
        monthlyMediaPhotos: 20,
        mediaIsMonthly: true,
        monthlyOnlineBookings: 999999,
        monthlyOfflineBookings: offlineLimitPaid,
        monthlyPushNotifications: 300,
        pushNotifications: true,
        allowEnquiries: true,
        allowCoupons: true,
        allowMultiStaff: true,
        allowRoleAccess: true,
        verifiedBadge: true,
        trustedBadge: true,
        searchBoost: 40,
        promoTier: 'priority',
        adsTier: 'priority',
        socialMediaPromotion: true,
        profileAssistance: true,
        onboardingAssistance: true,
        crm: 'Advanced',
        dashboard: 'Advanced',
        searchVisibility: 'Priority Placement'
      },
      features: [
        `Free Base Listing + Unlock New ${E} Listings`,
        `Up to 15 ${E} Profile Photos`,
        '20 Social Videos & 20 Social Photos / Month',
        `Priority Search Ranking + Verified & Trusted ${E} Badge`,
        `Priority Homepage Promotion, ${E} Highlights & Digital Ads`,
        '300 Push Notifications / Month',
        'Advanced CRM, Event Reminders & GST Export',
        bookingFeaturePaid,
        'Discount Coupon Manager & Social Media Promotion',
        'Multi Staff Manager & Role-Based Dashboard Access',
        `Dedicated Support + ${E} Profile & Onboarding Assistance`
      ],
      displayOrder: 4,
      isHighlighted: false,
      isActive: true
    },

    yearly: {
      planId: 'yearly',
      id: 'yearly',
      subscriberRole,
      name: 'Yearly Plan',
      badge: 'Best Value • 50% OFF',
      subtitle: `12 Months ${E} Flagship Pack (Rs. 5,999 vs Rs. 12,000)`,
      description: `Maximum visibility across all ${Es.toLowerCase()} with 20 profile photos, 30 monthly videos/photos, 500 push notifications/month, top Priority campaigns & full CRM.`,
      regularMonthlyPrice: 12000,
      price: 5999,
      offerPrice: 5999,
      regularAnnualPrice: 12000,
      annualPrice: 5999,
      annualOfferPrice: 5999,
      interval: 'year',
      durationDays: 365,
      billingCycle: 'yearly',
      discountPercent: 50,
      limits: {
        maxVenues: 99999,
        allowNewListing: true,
        photosPerVenue: 20,
        videosPerVenue: 30,
        mediaPhotosTotal: 30,
        monthlyMediaVideos: 30,
        monthlyMediaPhotos: 30,
        mediaIsMonthly: true,
        monthlyOnlineBookings: 999999,
        monthlyOfflineBookings: offlineLimitPaid,
        monthlyPushNotifications: 500,
        pushNotifications: true,
        allowEnquiries: true,
        allowCoupons: true,
        allowMultiStaff: true,
        allowRoleAccess: true,
        verifiedBadge: true,
        trustedBadge: true,
        searchBoost: 60,
        promoTier: 'priority',
        adsTier: 'priority',
        socialMediaPromotion: true,
        profileAssistance: true,
        onboardingAssistance: true,
        crm: 'Advanced',
        dashboard: 'Advanced',
        searchVisibility: 'Top Priority Placement'
      },
      features: [
        `Free Base Listing + Unlock New ${E} Listings`,
        `Up to 20 ${E} Profile Photos`,
        '30 Social Videos & 30 Social Photos / Month',
        `Top Priority Search Ranking + Verified & Trusted ${E} Badge`,
        `Priority Homepage Promotion, ${E} Highlights & Digital Ads`,
        '500 Push Notifications / Month',
        'Advanced CRM, Repeat Customer Analytics & GST Reports',
        bookingFeaturePaid,
        'Discount Coupon Manager & Social Media Promotion',
        'Multi Staff Manager & Role-Based Dashboard Access',
        `Dedicated Relationship Manager + ${E} Profile Assistance`
      ],
      displayOrder: 5,
      isHighlighted: false,
      isActive: true
    }
  };
}

const SUBSCRIPTION_PLANS = buildPlansForEntity('venue');
const VENDOR_SUBSCRIPTION_PLANS = buildPlansForEntity('service');

const getDefaultPlansByRole = (role = 'owner') =>
  String(role || '').toLowerCase() === 'vendor' || String(role || '').toLowerCase() === 'service'
    ? VENDOR_SUBSCRIPTION_PLANS
    : SUBSCRIPTION_PLANS;

module.exports = {
  SUBSCRIPTION_PLANS,
  VENDOR_SUBSCRIPTION_PLANS,
  getDefaultPlansByRole,
  LEGACY_PLAN_MAP,
  PAID_PLAN_KEYS,
  normalizePlanKey
};
