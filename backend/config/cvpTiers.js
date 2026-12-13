// RentalMeet City Venue Partner (CVP) — Tier Configuration & Commercial Constants
// Aligned with RentalMeet CVP Programme Brochure & Official 3-Tier City Allocation Sheet

const CVP_TIERS = {
  tier_1: {
    key: 'tier_1',
    code: 'A',
    name: 'A-Category (Tier-1) Metro City Venue Partner',
    shortName: 'Tier-1 Metro Partner',
    marketLabel: 'Major Metropolitan Business Markets (8 Priority Metro Hubs)',
    estimatedVenuePotential: '5,000+',
    illustrativeCities: ['Delhi (NCT)', 'Mumbai', 'Kolkata', 'Chennai', 'Bengaluru', 'Hyderabad', 'Pune', 'Ahmedabad'],
    refundableDeposit: 250000,
    nonRefundableFee: 50000,
    totalInvestment: 300000,
    minTeamSize: '5-15 members',
    bookingSharePercent: 30,
    subscriptionSharePercent: 20,
    monthlyTargets: {
      verifiedVenues: 500,
      verifiedVendors: 500,
      venueSubscriptions: 150,
      vendorSubscriptions: 150,
      totalAcquisitions: 1000,
      totalSubscriptions: 300
    },
    eligibleApplicants: ['Company / Firm / Organization', 'Private Limited Company', 'Partnership Firm', 'LLP', 'Proprietorship', 'Society / NGO / Trust'],
    ineligibleApplicants: ['Individual']
  },
  tier_2: {
    key: 'tier_2',
    code: 'B',
    name: 'B-Category (Tier-2) Urban City Venue Partner',
    shortName: 'Tier-2 Urban Partner',
    marketLabel: 'Approximately 100 Developing Urban Districts & State Capitals',
    estimatedVenuePotential: '2,500+',
    illustrativeCities: ['Bhopal', 'Indore', 'Jaipur', 'Lucknow', 'Kochi', 'Surat', 'Nagpur', 'Chandigarh'],
    refundableDeposit: 100000,
    nonRefundableFee: 25000,
    totalInvestment: 125000,
    minTeamSize: '5-10 members',
    bookingSharePercent: 30,
    subscriptionSharePercent: 20,
    monthlyTargets: {
      verifiedVenues: 250,
      verifiedVendors: 250,
      venueSubscriptions: 90,
      vendorSubscriptions: 90,
      totalAcquisitions: 500,
      totalSubscriptions: 180
    },
    eligibleApplicants: ['Company / Firm / Organization', 'Individual', 'Proprietorship', 'Partnership Firm', 'Private Limited Company', 'LLP', 'Society / NGO / Trust'],
    ineligibleApplicants: []
  },
  tier_3: {
    key: 'tier_3',
    code: 'C',
    name: 'C-Category (Tier-3) Town City Venue Partner',
    shortName: 'Tier-3 Town Partner',
    marketLabel: 'Remaining District Headquarters, Smaller Cities, Towns & Rural Markets',
    estimatedVenuePotential: '750+',
    illustrativeCities: ['Ujjain (Excluded - Tier-2)', 'Sagar', 'Rewa', 'Satna', 'Noida', 'Siliguri', 'Kavaratti', 'Jorhat'],
    refundableDeposit: 50000,
    nonRefundableFee: 10000,
    totalInvestment: 60000,
    minTeamSize: '2-5 members',
    bookingSharePercent: 30,
    subscriptionSharePercent: 20,
    monthlyTargets: {
      verifiedVenues: 100,
      verifiedVendors: 100,
      venueSubscriptions: 30,
      vendorSubscriptions: 30,
      totalAcquisitions: 200,
      totalSubscriptions: 60
    },
    eligibleApplicants: ['Company / Firm / Organization', 'Individual', 'Proprietorship', 'Partnership Firm', 'Private Limited Company', 'LLP', 'Society / NGO / Trust'],
    ineligibleApplicants: []
  }
};

const normalizeCvpCity = (city = '') => String(city || '').trim().toLowerCase().replace(/\s+/g, ' ');
const normalizeCvpState = (state = '') => String(state || '').trim().toLowerCase().replace(/\s+/g, ' ');

// Exact 8 Tier-1 Metro Hubs + common variants
const TIER_1_CITY_NAMES = new Set([
  'delhi', 'delhi (nct)', 'new delhi', 'central delhi', 'south delhi', 'north delhi', 'east delhi', 'west delhi',
  'mumbai', 'mumbai suburban', 'kolkata', 'calcutta', 'chennai', 'madras',
  'bengaluru', 'bangalore', 'bangalore urban', 'hyderabad', 'pune', 'ahmedabad'
]);

// Exact 100 Tier-2 Cities + standard aliases (Durg-Bhilai, Hubballi-Dharwad, Chhatrapati Sambhajinagar)
const TIER_2_CITY_NAMES = new Set([
  // Madhya Pradesh (5)
  'bhopal', 'indore', 'jabalpur', 'gwalior', 'ujjain',
  // Rajasthan (5)
  'jaipur', 'jodhpur', 'udaipur', 'kota', 'ajmer',
  // Uttar Pradesh (8)
  'lucknow', 'kanpur', 'varanasi', 'banaras', 'agra', 'prayagraj', 'allahabad', 'meerut', 'bareilly', 'gorakhpur',
  // Uttarakhand (2)
  'dehradun', 'haridwar',
  // Punjab (4)
  'ludhiana', 'amritsar', 'jalandhar', 'patiala',
  // Chandigarh (1)
  'chandigarh',
  // Haryana (4)
  'gurugram', 'gurgaon', 'faridabad', 'panipat', 'karnal',
  // Jammu & Kashmir (2)
  'jammu', 'srinagar',
  // Himachal Pradesh (2)
  'shimla', 'dharamshala',
  // Jharkhand (3)
  'ranchi', 'jamshedpur', 'dhanbad',
  // Bihar (4)
  'patna', 'gaya', 'muzaffarpur', 'bhagalpur',
  // Odisha (4)
  'bhubaneswar', 'cuttack', 'rourkela', 'sambalpur',
  // Chhattisgarh (3)
  'raipur', 'bilaspur', 'durg-bhilai', 'durg', 'bhilai',
  // Kerala (5)
  'kochi', 'cochin', 'kozhikode', 'calicut', 'thrissur', 'thiruvananthapuram', 'trivandrum', 'kannur',
  // Tamil Nadu (6)
  'coimbatore', 'madurai', 'tiruchirappalli', 'trichy', 'salem', 'tiruppur', 'erode',
  // Andhra Pradesh (6)
  'visakhapatnam', 'vizag', 'vijayawada', 'guntur', 'tirupati', 'nellore', 'kurnool',
  // Karnataka (6)
  'mangaluru', 'mangalore', 'mysuru', 'mysore', 'hubballi-dharwad', 'hubballi', 'hubli', 'dharwad', 'belagavi', 'davanagere', 'kalaburagi',
  // Telangana (3)
  'warangal', 'karimnagar', 'nizamabad',
  // North East (8)
  'agartala', 'guwahati', 'dibrugarh', 'silchar', 'shillong', 'imphal', 'aizawl', 'kohima', 'gangtok', 'itanagar',
  // Gujarat (5)
  'vadodara', 'baroda', 'surat', 'rajkot', 'jamnagar', 'bhavnagar',
  // Maharashtra (8)
  'nashik', 'nagpur', 'chhatrapati sambhajinagar', 'aurangabad', 'kolhapur', 'solapur', 'amravati', 'thane', 'navi mumbai',
  // Goa & UTs (4)
  'panaji', 'margao', 'port blair', 'silvassa'
]);

const validateCityForTier = (tierKey, cityName, stateName = '') => {
  const normCity = normalizeCvpCity(cityName);
  const normState = normalizeCvpState(stateName);
  if (!normCity) return { valid: false, message: 'Preferred city is required.' };

  if (tierKey === 'tier_1') {
    if (!TIER_1_CITY_NAMES.has(normCity)) {
      return { valid: false, message: `${cityName} is not a Tier-1 Metro Hub. Tier-1 is strictly for Delhi (NCT), Mumbai, Kolkata, Chennai, Bengaluru, Hyderabad, Pune, and Ahmedabad.` };
    }
    return { valid: true };
  }

  if (tierKey === 'tier_2') {
    if (TIER_1_CITY_NAMES.has(normCity)) {
      return { valid: false, message: `${cityName} is a Tier-1 Metro Hub. Please select Tier-1 partnership level.` };
    }
    if (!TIER_2_CITY_NAMES.has(normCity)) {
      return { valid: false, message: `${cityName} falls under Tier-3 (Remaining District Headquarters & Towns). Please select Tier-3 partnership level or choose an official Tier-2 city.` };
    }
    return { valid: true };
  }

  // tier_3
  if (normState === 'delhi' || TIER_1_CITY_NAMES.has(normCity)) {
    return { valid: false, message: `${cityName} is a Tier-1 Metro Hub. Please select Tier-1 partnership level.` };
  }
  if (normState === 'chandigarh' || TIER_2_CITY_NAMES.has(normCity)) {
    return { valid: false, message: `${cityName} is allocated under Tier-2 Urban Cities. Please select Tier-2 partnership level.` };
  }
  return { valid: true };
};

const validateApplicantForTier = (tierKey, applicantType = '') => {
  const cleanType = String(applicantType || '').trim();
  if (tierKey === 'tier_1' && cleanType.toLowerCase() === 'individual') {
    return {
      valid: false,
      message: 'Individual applicants are not eligible for Level 1 (A-Category Tier-1) Metro Partnership. Please select Tier-2/Tier-3, or apply as a Company, LLP, or Partnership Firm.'
    };
  }
  return { valid: true };
};

const getTierConfig = (tierKey = 'tier_2') => {
  return CVP_TIERS[tierKey] || CVP_TIERS.tier_2;
};

module.exports = {
  CVP_TIERS,
  TIER_1_CITY_NAMES,
  TIER_2_CITY_NAMES,
  validateCityForTier,
  validateApplicantForTier,
  normalizeCvpCity,
  normalizeCvpState,
  getTierConfig
};
