const path = require('path');

let _cscMap = null;
const normCityKey = (s = '') =>
  String(s || '').toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ').trim();

const CITY_ALIASES = {
  bangalore: 'bengaluru',
  'new delhi': 'delhi',
  gurgaon: 'gurugram',
  banaras: 'varanasi',
  baroda: 'vadodara',
  calcutta: 'kolkata',
  bombay: 'mumbai',
  poona: 'pune',
  cochin: 'kochi',
};

const QUICK_CITY_COORDS = {
  bhopal: { lat: 23.2599, lng: 77.4126 },
  indore: { lat: 22.7196, lng: 75.8577 },
  jabalpur: { lat: 23.1815, lng: 79.9864 },
  gwalior: { lat: 26.2183, lng: 78.1828 },
  ujjain: { lat: 23.1765, lng: 75.7885 },
  bengaluru: { lat: 12.9716, lng: 77.5946 },
  mumbai: { lat: 19.076, lng: 72.8777 },
  delhi: { lat: 28.6139, lng: 77.209 },
  hyderabad: { lat: 17.385, lng: 78.4867 },
  pune: { lat: 18.5204, lng: 73.8567 },
  chennai: { lat: 13.0827, lng: 80.2707 },
  kolkata: { lat: 22.5726, lng: 88.3639 },
  ahmedabad: { lat: 23.0225, lng: 72.5714 },
  jaipur: { lat: 26.9124, lng: 75.7873 },
  lucknow: { lat: 26.8467, lng: 80.9462 },
  nagpur: { lat: 21.1458, lng: 79.0882 },
  raipur: { lat: 21.2514, lng: 81.6296 },
  patna: { lat: 25.5941, lng: 85.1376 },
  chandigarh: { lat: 30.7333, lng: 76.7794 },
  surat: { lat: 21.1702, lng: 72.8311 },
};

function getCscCityMap() {
  if (_cscMap) return _cscMap;
  _cscMap = new Map();
  try {
    const { City } = require(path.resolve(__dirname, '../../frontend/node_modules/country-state-city'));
    for (const c of City.getCitiesOfCountry('IN') || []) {
      const k = normCityKey(c.name);
      const lat = parseFloat(c.latitude);
      const lng = parseFloat(c.longitude);
      if (k && Number.isFinite(lat) && Number.isFinite(lng) && !_cscMap.has(k)) {
        _cscMap.set(k, { lat, lng });
      }
    }
  } catch {}
  return _cscMap;
}

function getFallbackCoordsForCity(city = '', seedId = '') {
  const raw = normCityKey(city);
  if (!raw) return null;
  const canonical = CITY_ALIASES[raw] || raw;
  const base =
    QUICK_CITY_COORDS[canonical] ||
    QUICK_CITY_COORDS[raw] ||
    getCscCityMap().get(canonical) ||
    getCscCityMap().get(raw);
  if (!base) return null;

  let h = 0;
  const s = String(seedId || city);
  for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  const ang = ((Math.abs(h) % 360) * Math.PI) / 180;
  const rad = 0.002 + ((Math.abs(h >> 8) % 100) / 100) * 0.015;
  return {
    type: 'Point',
    coordinates: [
      Number((base.lng + Math.cos(ang) * rad).toFixed(6)),
      Number((base.lat + Math.sin(ang) * rad).toFixed(6)),
    ],
  };
}

function normalizeCapacityValue(cap) {
  if (typeof cap !== 'string') return cap;
  return cap.replace(/\u2013|\u2014/g, '-').trim();
}

function computeVenueStartingPrice(venue = {}) {
  const p = venue?.pricing || {};
  const vals = [
    p?.perHour?.weekday, p?.perHour?.weekend,
    p?.halfDay?.weekday, p?.halfDay?.weekend,
    p?.fullDay?.weekday, p?.fullDay?.weekend,
    p?.onlyRent?.hourly?.rate, p?.onlyRent?.halfDay?.rate, p?.onlyRent?.fullDay?.rate,
    p?.rentWithAmenities?.hourly?.rate, p?.rentWithAmenities?.halfDay?.rate, p?.rentWithAmenities?.fullDay?.rate,
    p?.customPricing?.hourly?.rate, p?.customPricing?.halfDay?.rate, p?.customPricing?.fullDay?.rate,
    ...(Array.isArray(p?.customPricing?.packages)
      ? p.customPricing.packages.flatMap((sp) => [sp?.hourlyRate, sp?.halfDayRate, sp?.fullDayRate])
      : []),
    ...Object.values(p?.perPax || {}).map((pkg) => pkg?.rate),
  ]
    .map(Number)
    .filter((n) => Number.isFinite(n) && n > 0);
  if (vals.length === 0) {
    return Number(venue.startingPrice) > 0 ? Number(venue.startingPrice) : 0;
  }
  return Math.min(...vals);
}

const SERVICE_CATEGORY_NORMALIZE_MAP = {
  'logistic & support': 'Logistics & Support',
  'logistics & support': 'Logistics & Support',
  'security & bouncer': 'Security',
  'security services': 'Security',
  'celebrity / artist': 'Celebrity',
};

function normalizeServiceCategory(cat) {
  if (typeof cat !== 'string') return cat;
  const clean = cat.trim();
  return SERVICE_CATEGORY_NORMALIZE_MAP[clean.toLowerCase()] || clean;
}

const SERVICE_CATEGORY_ALIASES = {
  'catering': ['Catering', 'Catering & Food'],
  'makeup & beauty': ['Makeup & Beauty'],
  'photography': ['Photography', 'Photography & Video'],
  'entertainment': ['Entertainment', 'Entertainment & Music'],
  'decor & floral': ['Decor & Floral', 'Decoration & Flowers'],
  'security': ['Security', 'Security & Bouncer', 'Security Services'],
  'celebrity': ['Celebrity', 'Celebrity / Artist'],
  'logistics & support': ['Logistics & Support', 'Logistic & Support'],
};

function getServiceCategoryAliases(cat = '') {
  const clean = String(cat || '').trim();
  if (!clean) return [];
  const canonical = SERVICE_CATEGORY_NORMALIZE_MAP[clean.toLowerCase()] || clean;
  return SERVICE_CATEGORY_ALIASES[canonical.toLowerCase()] || [clean];
}

function buildServiceCategoryFilter(cat = '') {
  const clean = String(cat || '').trim();
  if (!clean || clean === 'all') return null;
  const aliases = getServiceCategoryAliases(clean);
  return aliases.length > 1
    ? { $in: aliases }
    : { $regex: clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
}

function syncPricingLegacyRates(pricing = {}, { overwriteExisting = false } = {}) {
  const p = pricing && typeof pricing === 'object' ? pricing : {};
  const minPosRate = (vals) => {
    const positives = (vals || []).map(Number).filter((n) => Number.isFinite(n) && n > 0);
    return positives.length > 0 ? Math.min(...positives) : 0;
  };
  const hasPositiveModelRates = (m) => Boolean(m && (
    Number(m.hourly?.rate) > 0 ||
    Number(m.halfDay?.rate) > 0 ||
    Number(m.fullDay?.rate) > 0 ||
    (Array.isArray(m.packages) && m.packages.some((sp) => Number(sp?.hourlyRate) > 0 || Number(sp?.halfDayRate) > 0 || Number(sp?.fullDayRate) > 0))
  ));
  const cp = p.customPricing;
  const customFlatModel = cp
    ? {
        hourly: {
          rate: Number(cp.hourly?.rate || 0) || minPosRate((cp.packages || []).map((sp) => sp?.hourlyRate)),
          extraPerHour: Number(cp.hourly?.extraPerHour || 0)
        },
        halfDay: {
          rate: Number(cp.halfDay?.rate || 0) || minPosRate((cp.packages || []).map((sp) => sp?.halfDayRate)),
          extraPerHour: Number(cp.halfDay?.extraPerHour || 0)
        },
        fullDay: {
          rate: Number(cp.fullDay?.rate || 0) || minPosRate((cp.packages || []).map((sp) => sp?.fullDayRate)),
          extraPerHour: Number(cp.fullDay?.extraPerHour || 0)
        }
      }
    : null;
  const baseRateModel =
    (hasPositiveModelRates(p.onlyRent) && p.onlyRent) ||
    (hasPositiveModelRates(p.rentWithAmenities) && p.rentWithAmenities) ||
    (hasPositiveModelRates(cp) && customFlatModel) ||
    p.onlyRent ||
    p.rentWithAmenities ||
    customFlatModel;

  if (!baseRateModel) return p;

  if (overwriteExisting || !p.perHour || (!p.perHour.weekday && !p.perHour.weekend)) {
    p.perHour = {
      weekday: Number(baseRateModel.hourly?.rate || 0),
      weekend: Number(baseRateModel.hourly?.rate || 0)
    };
  }
  if (overwriteExisting || !p.extraHourRate || (!p.extraHourRate.weekday && !p.extraHourRate.weekend)) {
    p.extraHourRate = {
      weekday: Number(baseRateModel.hourly?.extraPerHour || 0),
      weekend: Number(baseRateModel.hourly?.extraPerHour || 0)
    };
  }
  if (overwriteExisting || (baseRateModel.halfDay?.rate && (!p.halfDay || !p.halfDay.weekday))) {
    p.halfDay = {
      weekday: Number(baseRateModel.halfDay?.rate || 0),
      weekend: Number(baseRateModel.halfDay?.rate || 0)
    };
  }
  if (overwriteExisting || (baseRateModel.fullDay?.rate && (!p.fullDay || !p.fullDay.weekday))) {
    p.fullDay = {
      weekday: Number(baseRateModel.fullDay?.rate || 0),
      weekend: Number(baseRateModel.fullDay?.rate || 0)
    };
  }
  p.enabledOptions = {
    perHour: !!(baseRateModel.hourly?.rate),
    halfDay: !!(baseRateModel.halfDay?.rate),
    fullDay: !!(baseRateModel.fullDay?.rate)
  };
  return p;
}

module.exports = {
  getFallbackCoordsForCity,
  normalizeCapacityValue,
  computeVenueStartingPrice,
  normalizeServiceCategory,
  getServiceCategoryAliases,
  buildServiceCategoryFilter,
  syncPricingLegacyRates,
};
