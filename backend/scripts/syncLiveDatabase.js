require('dotenv').config();
const path = require('path');
const mongoose = require('mongoose');
const Venue = require('../models/Venue');
const VenueType = require('../models/VenueType');
const VendorService = require('../models/VendorService');

let cscCities = [];
try {
  const { City } = require(path.resolve(__dirname, '../../frontend/node_modules/country-state-city'));
  cscCities = City.getCitiesOfCountry('IN') || [];
} catch {}

const norm = (s = '') => String(s || '').toLowerCase().replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ').trim();
const ALIASES = { bangalore: 'bengaluru', 'new delhi': 'delhi', gurgaon: 'gurugram', banaras: 'varanasi', baroda: 'vadodara', calcutta: 'kolkata', bombay: 'mumbai', poona: 'pune' };
const EXTRA_CITY = { bhopal: { lat: 23.2599, lng: 77.4126 }, indore: { lat: 22.7196, lng: 75.8577 }, jabalpur: { lat: 23.1815, lng: 79.9864 }, gwalior: { lat: 26.2183, lng: 78.1828 }, betul: { lat: 21.9006, lng: 77.8986 }, pandhurna: { lat: 21.5924, lng: 78.5236 } };
const cscMap = new Map();
for (const c of cscCities) {
  const k = norm(c.name);
  if (k && !cscMap.has(k)) cscMap.set(k, { lat: parseFloat(c.latitude), lng: parseFloat(c.longitude) });
}
const getCityCoords = (city) => {
  const r = norm(city);
  const k = ALIASES[r] || r;
  return EXTRA_CITY[k] || EXTRA_CITY[r] || cscMap.get(k) || cscMap.get(r) || { lat: 23.2599, lng: 77.4126 };
};

function computeStartingPrice(venue = {}) {
  const p = venue?.pricing || {};
  const vals = [
    p?.perHour?.weekday, p?.perHour?.weekend,
    p?.halfDay?.weekday, p?.halfDay?.weekend,
    p?.fullDay?.weekday, p?.fullDay?.weekend,
    p?.onlyRent?.hourly?.rate, p?.onlyRent?.halfDay?.rate, p?.onlyRent?.fullDay?.rate,
    p?.rentWithAmenities?.hourly?.rate, p?.rentWithAmenities?.halfDay?.rate, p?.rentWithAmenities?.fullDay?.rate,
    p?.customPricing?.hourly?.rate, p?.customPricing?.halfDay?.rate, p?.customPricing?.fullDay?.rate,
    ...Object.values(p?.perPax || {}).map((pkg) => pkg?.rate),
  ].map(Number).filter((n) => Number.isFinite(n) && n > 0);
  if (vals.length === 0) return Number(venue.startingPrice) > 0 ? Number(venue.startingPrice) : 0;
  return Math.min(...vals);
}

async function main() {
  await mongoose.connect(process.env.MONGODB_URI);
  console.log('Connected to MongoDB');

  const vtDocs = await VenueType.find({}).lean();
  const vtById = new Map(vtDocs.map((t) => [String(t._id), t]));
  const vtByLower = new Map(vtDocs.map((t) => [String(t.name || '').trim().toLowerCase(), t]));

  const resolveVtDoc = (name = '') => {
    const k = name.trim().toLowerCase();
    if (vtByLower.has(k)) return vtByLower.get(k);
    if (k === 'play zone' || k === 'play zones' || k === 'turf') return vtByLower.get('turf & club');
    if (k === 'marriage garden' || k === 'wedding') return vtByLower.get('wedding venue');
    if (k === 'banquet halls') return vtByLower.get('banquet hall');
    if (k === 'auditoriums') return vtByLower.get('auditorium');
    return null;
  };

  const venues = await Venue.find({}).select('_id businessName venueType venueTypeIds capacity pricing startingPrice location').lean();
  const ops = [];
  let fixedRawIds = 0;
  let fixedPlural = 0;
  let syncedVtIds = 0;
  let normalizedCaps = 0;
  let updatedStartPrices = 0;
  let filledGeo = 0;

  for (const v of venues) {
    const updateSet = {};
    let changed = false;

    // 1. Normalize venueType (resolve raw ObjectIds, fix plural "Banquet Halls", dedupe)
    const rawTypes = Array.isArray(v.venueType)
      ? v.venueType.flatMap((x) => String(x || '').split(','))
      : String(v.venueType || '').split(',');

    const cleanedTypes = [];
    const seenType = new Set();
    let typeChanged = false;

    for (const part of rawTypes) {
      let t = part.trim();
      if (!t) continue;
      if (/^[0-9a-fA-F]{24}$/.test(t) && vtById.has(t)) {
        t = vtById.get(t).name;
        fixedRawIds++;
        typeChanged = true;
      }
      if (t.toLowerCase() === 'banquet halls') {
        t = 'Banquet Hall';
        fixedPlural++;
        typeChanged = true;
      }
      if (!seenType.has(t.toLowerCase())) {
        seenType.add(t.toLowerCase());
        cleanedTypes.push(t);
      } else {
        typeChanged = true;
      }
    }

    if (typeChanged) {
      updateSet.venueType = cleanedTypes;
      changed = true;
    }

    // 2. Sync venueTypeIds
    const desiredIds = [];
    const seenIds = new Set();
    for (const tName of cleanedTypes) {
      const vt = resolveVtDoc(tName);
      if (vt && !seenIds.has(String(vt._id))) {
        seenIds.add(String(vt._id));
        desiredIds.push(vt._id);
      }
    }
    const existingIds = (v.venueTypeIds || []).map(String);
    if (
      desiredIds.length > 0 &&
      (desiredIds.length !== existingIds.length || desiredIds.some((id) => !existingIds.includes(String(id))))
    ) {
      updateSet.venueTypeIds = desiredIds;
      syncedVtIds++;
      changed = true;
    }

    // 3. Normalize Unicode en-dash in capacity -> standard hyphen '-'
    if (typeof v.capacity === 'string' && v.capacity.includes('\u2013')) {
      updateSet.capacity = v.capacity.replace(/\u2013/g, '-');
      normalizedCaps++;
      changed = true;
    }

    // 4. Sync startingPrice
    const computedPrice = computeStartingPrice(v);
    if (computedPrice > 0 && Number(v.startingPrice || 0) !== computedPrice) {
      updateSet.startingPrice = computedPrice;
      updatedStartPrices++;
      changed = true;
    }

    // 5. Fill geoLocation if missing on non-approved / pending venues too
    const coords = v.location?.geoLocation?.coordinates;
    if (!Array.isArray(coords) || coords.length !== 2) {
      const base = getCityCoords(v.location?.city);
      let h = 0;
      for (const ch of String(v._id)) h = ((h << 5) - h + ch.charCodeAt(0)) | 0;
      const ang = ((Math.abs(h) % 360) * Math.PI) / 180;
      const rad = 0.002 + ((Math.abs(h >> 8) % 100) / 100) * 0.018;
      updateSet['location.geoLocation'] = {
        type: 'Point',
        coordinates: [Number((base.lng + Math.cos(ang) * rad).toFixed(6)), Number((base.lat + Math.sin(ang) * rad).toFixed(6))],
      };
      filledGeo++;
      changed = true;
    }

    if (changed) {
      ops.push({ updateOne: { filter: { _id: v._id }, update: { $set: updateSet } } });
    }
  }

  if (ops.length > 0) {
    await Venue.bulkWrite(ops, { ordered: false });
  }

  // 6. Sync VendorService typo ("Logistic & Support" -> "Logistics & Support")
  const vsRes = await VendorService.updateMany(
    { category: 'Logistic & Support' },
    { $set: { category: 'Logistics & Support' } }
  );

  console.log({
    totalVenuesChecked: venues.length,
    venuesModified: ops.length,
    fixedRawIds,
    fixedPlural,
    syncedVtIds,
    normalizedCaps,
    updatedStartPrices,
    filledGeo,
    vendorServiceTypoFixed: vsRes.modifiedCount,
  });

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
