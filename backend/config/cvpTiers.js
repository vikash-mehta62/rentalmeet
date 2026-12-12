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

const getTierConfig = (tierKey = 'tier_2') => {
  return CVP_TIERS[tierKey] || CVP_TIERS.tier_2;
};

module.exports = {
  CVP_TIERS,
  normalizeCvpCity,
  normalizeCvpState,
  getTierConfig
};
