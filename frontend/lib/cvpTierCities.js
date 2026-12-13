// Shared Tier-1, Tier-2, Tier-3 State & City Directory for RentalMeet CVP
// Aligned strictly with RentalMeet City Venue Partner (CVP) Official City Allocation Sheet

export const TIER_1_CITIES_BY_STATE = {
  'Delhi': ['Delhi (NCT)'],
  'Maharashtra': ['Mumbai', 'Pune'],
  'West Bengal': ['Kolkata'],
  'Tamil Nadu': ['Chennai'],
  'Karnataka': ['Bengaluru'],
  'Telangana': ['Hyderabad'],
  'Gujarat': ['Ahmedabad'],
};

// Exact 100 Tier-2 Cities grouped by country-state-city State/UT names
export const TIER_2_CITIES_BY_STATE = {
  'Andaman and Nicobar Islands': ['Port Blair'],
  'Andhra Pradesh': ['Visakhapatnam', 'Vijayawada', 'Guntur', 'Tirupati', 'Nellore', 'Kurnool'],
  'Arunachal Pradesh': ['Itanagar'],
  'Assam': ['Guwahati', 'Dibrugarh', 'Silchar'],
  'Bihar': ['Patna', 'Gaya', 'Muzaffarpur', 'Bhagalpur'],
  'Chandigarh': ['Chandigarh'],
  'Chhattisgarh': ['Raipur', 'Bilaspur', 'Durg-Bhilai'],
  'Dadra and Nagar Haveli and Daman and Diu': ['Silvassa'],
  'Goa': ['Panaji', 'Margao'],
  'Gujarat': ['Vadodara', 'Surat', 'Rajkot', 'Jamnagar', 'Bhavnagar'],
  'Haryana': ['Gurugram', 'Faridabad', 'Panipat', 'Karnal'],
  'Himachal Pradesh': ['Shimla', 'Dharamshala'],
  'Jammu and Kashmir': ['Jammu', 'Srinagar'],
  'Jharkhand': ['Ranchi', 'Jamshedpur', 'Dhanbad'],
  'Karnataka': ['Mangaluru', 'Mysuru', 'Hubballi-Dharwad', 'Belagavi', 'Davanagere', 'Kalaburagi'],
  'Kerala': ['Kochi', 'Kozhikode', 'Thrissur', 'Thiruvananthapuram', 'Kannur'],
  'Madhya Pradesh': ['Bhopal', 'Indore', 'Jabalpur', 'Gwalior', 'Ujjain'],
  'Maharashtra': ['Nashik', 'Nagpur', 'Chhatrapati Sambhajinagar', 'Kolhapur', 'Solapur', 'Amravati', 'Thane', 'Navi Mumbai'],
  'Manipur': ['Imphal'],
  'Meghalaya': ['Shillong'],
  'Mizoram': ['Aizawl'],
  'Nagaland': ['Kohima'],
  'Odisha': ['Bhubaneswar', 'Cuttack', 'Rourkela', 'Sambalpur'],
  'Punjab': ['Ludhiana', 'Amritsar', 'Jalandhar', 'Patiala'],
  'Rajasthan': ['Jaipur', 'Jodhpur', 'Udaipur', 'Kota', 'Ajmer'],
  'Sikkim': ['Gangtok'],
  'Tamil Nadu': ['Coimbatore', 'Madurai', 'Tiruchirappalli', 'Salem', 'Tiruppur', 'Erode'],
  'Telangana': ['Warangal', 'Karimnagar', 'Nizamabad'],
  'Tripura': ['Agartala'],
  'Uttar Pradesh': ['Lucknow', 'Kanpur', 'Varanasi', 'Agra', 'Prayagraj', 'Meerut', 'Bareilly', 'Gorakhpur'],
  'Uttarakhand': ['Dehradun', 'Haridwar'],
};

// States/UTs NOT eligible for Tier-3 allocation per official sheet:
// Delhi (exclusively Tier-1) and Chandigarh ("As per existing Tier-2 allocation")
const TIER_3_EXCLUDED_STATES = new Set(['Delhi', 'Chandigarh']);

const norm = (s = '') => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');

const TIER_1_ALL_NORM = new Set(
  [
    ...Object.values(TIER_1_CITIES_BY_STATE).flat(),
    'delhi', 'new delhi', 'central delhi', 'south delhi', 'north delhi', 'east delhi', 'west delhi',
    'bangalore', 'bangalore urban', 'mumbai suburban', 'calcutta', 'madras',
  ].map(norm)
);

const TIER_2_ALL_NORM = new Set(
  [
    ...Object.values(TIER_2_CITIES_BY_STATE).flat(),
    'gurgaon', 'allahabad', 'trivandrum', 'mysore', 'mangalore',
    'hubli', 'hubballi', 'dharwad', 'trichy', 'aurangabad',
    'cochin', 'calicut', 'baroda', 'vizag', 'banaras', 'durg', 'bhilai',
  ].map(norm)
);

export function getStatesForTier(tier, indiaStates = []) {
  if (tier === 'tier_1') {
    const allowed = new Set(Object.keys(TIER_1_CITIES_BY_STATE));
    return indiaStates.filter((s) => allowed.has(s.name));
  }
  if (tier === 'tier_2') {
    const allowed = new Set(Object.keys(TIER_2_CITIES_BY_STATE));
    return indiaStates.filter((s) => allowed.has(s.name));
  }
  // Tier-3: 34 active States & UTs (excludes Delhi & Chandigarh)
  return indiaStates.filter((s) => !TIER_3_EXCLUDED_STATES.has(s.name));
}

export function getCitiesForTierAndState(tier, stateName, allStateCities = []) {
  if (!stateName) return [];
  if (tier === 'tier_1') {
    return (TIER_1_CITIES_BY_STATE[stateName] || []).slice();
  }
  if (tier === 'tier_2') {
    return (TIER_2_CITIES_BY_STATE[stateName] || []).slice();
  }
  if (TIER_3_EXCLUDED_STATES.has(stateName)) {
    return [];
  }
  if (stateName === 'Lakshadweep') {
    return ['Kavaratti'];
  }
  // Tier-3: all remaining district headquarters & smaller towns in that state excluding Tier-1 and Tier-2
  const seen = new Set();
  const list = [];
  for (const c of allStateCities) {
    const name = typeof c === 'string' ? c : c?.name;
    if (!name) continue;
    const n = norm(name);
    if (TIER_1_ALL_NORM.has(n) || TIER_2_ALL_NORM.has(n) || seen.has(n)) continue;
    seen.add(n);
    list.push(name);
  }
  return list.sort((a, b) => a.localeCompare(b));
}
