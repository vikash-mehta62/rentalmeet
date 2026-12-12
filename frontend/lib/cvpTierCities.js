// Shared Tier-1, Tier-2, Tier-3 State & City Directory for RentalMeet CVP

export const TIER_1_CITIES_BY_STATE = {
  'Delhi': ['Delhi'],
  'Gujarat': ['Ahmedabad'],
  'Karnataka': ['Bengaluru'],
  'Maharashtra': ['Mumbai', 'Pune'],
  'Tamil Nadu': ['Chennai'],
  'Telangana': ['Hyderabad'],
  'West Bengal': ['Kolkata'],
};

export const TIER_2_CITIES_BY_STATE = {
  'Andhra Pradesh': ['Visakhapatnam', 'Vijayawada', 'Guntur', 'Tirupati', 'Nellore', 'Rajahmundry', 'Kakinada', 'Kurnool'],
  'Arunachal Pradesh': ['Itanagar'],
  'Assam': ['Guwahati', 'Dibrugarh', 'Silchar', 'Jorhat'],
  'Bihar': ['Patna', 'Gaya', 'Bhagalpur', 'Muzaffarpur', 'Darbhanga', 'Purnia'],
  'Chandigarh': ['Chandigarh'],
  'Chhattisgarh': ['Raipur', 'Bhilai', 'Bilaspur', 'Korba', 'Durg'],
  'Goa': ['Panaji', 'Margao', 'Vasco da Gama'],
  'Gujarat': ['Surat', 'Vadodara', 'Rajkot', 'Bhavnagar', 'Jamnagar', 'Gandhinagar', 'Anand'],
  'Haryana': ['Gurugram', 'Faridabad', 'Panipat', 'Karnal', 'Hisar', 'Rohtak', 'Ambala', 'Panchkula'],
  'Himachal Pradesh': ['Shimla', 'Dharamshala', 'Solan', 'Mandi'],
  'Jammu and Kashmir': ['Srinagar', 'Jammu'],
  'Jharkhand': ['Ranchi', 'Jamshedpur', 'Dhanbad', 'Bokaro Steel City'],
  'Karnataka': ['Mysuru', 'Mangaluru', 'Hubballi', 'Belagavi', 'Kalaburagi', 'Davanagere', 'Shivamogga'],
  'Kerala': ['Kochi', 'Thiruvananthapuram', 'Kozhikode', 'Thrissur', 'Kollam', 'Kannur'],
  'Ladakh': ['Leh'],
  'Madhya Pradesh': ['Bhopal', 'Indore', 'Gwalior', 'Jabalpur', 'Ujjain', 'Sagar', 'Rewa', 'Satna', 'Ratlam', 'Dewas'],
  'Maharashtra': ['Nagpur', 'Nashik', 'Thane', 'Navi Mumbai', 'Aurangabad', 'Solapur', 'Kolhapur', 'Amravati', 'Jalgaon', 'Sangli'],
  'Manipur': ['Imphal'],
  'Meghalaya': ['Shillong'],
  'Mizoram': ['Aizawl'],
  'Nagaland': ['Kohima', 'Dimapur'],
  'Odisha': ['Bhubaneswar', 'Cuttack', 'Rourkela', 'Sambalpur', 'Brahmapur'],
  'Puducherry': ['Puducherry'],
  'Punjab': ['Ludhiana', 'Amritsar', 'Jalandhar', 'Patiala', 'Bathinda', 'Mohali'],
  'Rajasthan': ['Jaipur', 'Jodhpur', 'Udaipur', 'Kota', 'Ajmer', 'Bikaner', 'Alwar', 'Bhilwara'],
  'Sikkim': ['Gangtok'],
  'Tamil Nadu': ['Coimbatore', 'Madurai', 'Tiruchirappalli', 'Salem', 'Erode', 'Vellore', 'Tiruppur', 'Thoothukudi'],
  'Telangana': ['Warangal', 'Nizamabad', 'Khammam', 'Karimnagar'],
  'Tripura': ['Agartala'],
  'Uttar Pradesh': ['Lucknow', 'Kanpur', 'Noida', 'Ghaziabad', 'Agra', 'Varanasi', 'Prayagraj', 'Meerut', 'Bareilly', 'Aligarh', 'Moradabad', 'Gorakhpur', 'Jhansi', 'Mathura', 'Ayodhya'],
  'Uttarakhand': ['Dehradun', 'Haridwar', 'Haldwani', 'Rishikesh', 'Roorkee'],
  'West Bengal': ['Siliguri', 'Durgapur', 'Asansol', 'Howrah'],
  'Andaman and Nicobar Islands': ['Port Blair'],
};

const norm = (s = '') => String(s || '').trim().toLowerCase();

const TIER_1_ALL_NORM = new Set(
  [
    ...Object.values(TIER_1_CITIES_BY_STATE).flat(),
    'new delhi', 'central delhi', 'south delhi', 'north delhi', 'east delhi', 'west delhi',
    'bangalore', 'bangalore urban', 'mumbai suburban', 'calcutta', 'madras'
  ].map(norm)
);

const TIER_2_ALL_NORM = new Set(
  [
    ...Object.values(TIER_2_CITIES_BY_STATE).flat(),
    'gurgaon', 'allahabad', 'trivandrum', 'mysore', 'mangalore', 'hubli', 'trichy',
    'chhatrapati sambhajinagar', 'cochin', 'calicut', 'baroda', 'vizag', 'banaras'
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
  return indiaStates;
}

export function getCitiesForTierAndState(tier, stateName, allStateCities = []) {
  if (!stateName) return [];
  if (tier === 'tier_1') {
    return (TIER_1_CITIES_BY_STATE[stateName] || []).slice();
  }
  if (tier === 'tier_2') {
    return (TIER_2_CITIES_BY_STATE[stateName] || []).slice();
  }
  // Tier-3: all other smaller towns & districts in that state excluding Tier-1 and Tier-2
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
