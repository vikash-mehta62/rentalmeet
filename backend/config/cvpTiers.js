// RentalMeet City Venue Partner (CVP) — Tier Configuration & Commercial Constants

const CVP_TIERS = {
  tier_1: {
    key: 'tier_1',
    code: 'A',
    name: 'A-Category (Tier-1) Metro City Venue Partner',
    shortName: 'Tier-1 Metro Partner',
    marketLabel: 'Major Metropolitan Business Markets (8 Priority Metro Hubs)',
    estimatedVenuePotential: '5,000+',
    illustrativeCities: ['Delhi', 'Mumbai', 'Kolkata', 'Chennai', 'Bengaluru', 'Hyderabad', 'Pune', 'Ahmedabad'],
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
    eligibleApplicants: ['Company', 'Partnership Firm', 'LLP', 'Private Limited Company']
  },
  tier_2: {
    key: 'tier_2',
    code: 'B',
    name: 'B-Category (Tier-2) Urban City Venue Partner',
    shortName: 'Tier-2 Urban Partner',
    marketLabel: 'Developing Urban Cities, State Capitals & District Centres (100+ Markets)',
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
    eligibleApplicants: ['Individual', 'Proprietorship', 'Partnership Firm', 'Private Limited Company', 'LLP', 'Society / NGO / Trust']
  },
  tier_3: {
    key: 'tier_3',
    code: 'C',
    name: 'C-Category (Tier-3) Town & Rural City Venue Partner',
    shortName: 'Tier-3 Town Partner',
    marketLabel: 'Smaller Cities, District Towns & Semi-Urban / Rural Markets',
    estimatedVenuePotential: '750+',
    illustrativeCities: ['Ujjain', 'Jabalpur', 'Gwalior', 'Sagar', 'Rewa', 'Kota', 'Udaipur', 'Ajmer'],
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
    eligibleApplicants: ['Individual', 'Proprietorship', 'Partnership Firm', 'Private Limited Company', 'LLP', 'Society / NGO / Trust']
  }
};

const normalizeCvpCity = (city = '') => String(city || '').trim().toLowerCase().replace(/\s+/g, ' ');
const normalizeCvpState = (state = '') => String(state || '').trim().toLowerCase().replace(/\s+/g, ' ');

const TIER_1_CITY_NAMES = new Set([
  'delhi', 'new delhi', 'central delhi', 'south delhi', 'north delhi', 'east delhi', 'west delhi',
  'mumbai', 'mumbai suburban', 'kolkata', 'chennai', 'bengaluru', 'bangalore', 'bangalore urban',
  'hyderabad', 'pune', 'ahmedabad'
]);

const TIER_2_CITY_NAMES = new Set([
  'visakhapatnam', 'vizag', 'vijayawada', 'guntur', 'tirupati', 'nellore', 'rajahmundry', 'kakinada', 'kurnool',
  'itanagar', 'guwahati', 'dibrugarh', 'silchar', 'jorhat', 'patna', 'gaya', 'bhagalpur', 'muzaffarpur',
  'darbhanga', 'purnia', 'chandigarh', 'raipur', 'bhilai', 'bilaspur', 'korba', 'durg',
  'panaji', 'margao', 'vasco da gama', 'surat', 'vadodara', 'baroda', 'rajkot', 'bhavnagar', 'jamnagar', 'gandhinagar', 'anand',
  'gurugram', 'gurgaon', 'faridabad', 'panipat', 'karnal', 'hisar', 'rohtak', 'ambala', 'panchkula',
  'shimla', 'dharamshala', 'solan', 'mandi', 'srinagar', 'jammu', 'ranchi', 'jamshedpur', 'dhanbad', 'bokaro steel city',
  'mysuru', 'mysore', 'mangaluru', 'mangalore', 'hubballi', 'hubli', 'belagavi', 'kalaburagi', 'davanagere', 'shivamogga',
  'kochi', 'cochin', 'thiruvananthapuram', 'trivandrum', 'kozhikode', 'calicut', 'thrissur', 'kollam', 'kannur', 'leh',
  'bhopal', 'indore', 'gwalior', 'jabalpur', 'ujjain', 'sagar', 'rewa', 'satna', 'ratlam', 'dewas',
  'nagpur', 'nashik', 'thane', 'navi mumbai', 'aurangabad', 'chhatrapati sambhajinagar', 'solapur', 'kolhapur', 'amravati', 'jalgaon', 'sangli',
  'imphal', 'shillong', 'aizawl', 'kohima', 'dimapur', 'bhubaneswar', 'cuttack', 'rourkela', 'sambalpur', 'brahmapur',
  'puducherry', 'ludhiana', 'amritsar', 'jalandhar', 'patiala', 'bathinda', 'mohali',
  'jaipur', 'jodhpur', 'udaipur', 'kota', 'ajmer', 'bikaner', 'alwar', 'bhilwara', 'gangtok',
  'coimbatore', 'madurai', 'tiruchirappalli', 'trichy', 'salem', 'erode', 'vellore', 'tiruppur', 'thoothukudi',
  'warangal', 'nizamabad', 'khammam', 'karimnagar', 'agartala',
  'lucknow', 'kanpur', 'noida', 'ghaziabad', 'agra', 'varanasi', 'prayagraj', 'allahabad', 'meerut', 'bareilly', 'aligarh', 'moradabad', 'gorakhpur', 'jhansi', 'mathura', 'ayodhya',
  'dehradun', 'haridwar', 'haldwani', 'rishikesh', 'roorkee', 'siliguri', 'durgapur', 'asansol', 'howrah', 'port blair'
]);

const validateCityForTier = (tierKey, cityName) => {
  const normCity = normalizeCvpCity(cityName);
  if (!normCity) return { valid: false, message: 'Preferred city is required.' };
  if (tierKey === 'tier_1') {
    if (!TIER_1_CITY_NAMES.has(normCity)) {
      return { valid: false, message: `${cityName} is not a Tier-1 Metro Hub. Please select a Tier-1 city (Delhi, Mumbai, Kolkata, Chennai, Bengaluru, Hyderabad, Pune, Ahmedabad) or choose Tier-2 / Tier-3.` };
    }
    return { valid: true };
  }
  if (tierKey === 'tier_2') {
    if (TIER_1_CITY_NAMES.has(normCity)) {
      return { valid: false, message: `${cityName} is a Tier-1 Metro Hub. Please select Tier-1 partnership level.` };
    }
    return { valid: true };
  }
  // tier_3
  if (TIER_1_CITY_NAMES.has(normCity)) {
    return { valid: false, message: `${cityName} is a Tier-1 Metro Hub. Please select Tier-1 partnership level.` };
  }
  if (TIER_2_CITY_NAMES.has(normCity)) {
    return { valid: false, message: `${cityName} is a Tier-2 Urban City. Please select Tier-2 partnership level.` };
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
  normalizeCvpCity,
  normalizeCvpState,
  getTierConfig
};
