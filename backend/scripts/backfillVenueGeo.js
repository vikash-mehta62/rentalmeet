require('dotenv').config();
const path = require('path');
const mongoose = require('mongoose');
const Venue = require('../models/Venue');

let cscCityList = [];
try {
  const { City } = require(path.resolve(__dirname, '../../frontend/node_modules/country-state-city'));
  cscCityList = City.getCitiesOfCountry('IN') || [];
} catch (err) {
  console.warn('country-state-city not loaded from frontend/node_modules:', err.message);
}

const CITY_ALIASES = {
  bangalore: 'bengaluru',
  'new delhi': 'delhi',
  gurgaon: 'gurugram',
  banaras: 'varanasi',
  benares: 'varanasi',
  allahabad: 'prayagraj',
  calcutta: 'kolkata',
  bombay: 'mumbai',
  madras: 'chennai',
  trivandrum: 'thiruvananthapuram',
  baroda: 'vadodara',
  mysore: 'mysuru',
  poona: 'pune',
  cawnpore: 'kanpur',
  cochin: 'kochi',
  mangalore: 'mangaluru',
  pondicherry: 'puducherry',
  simla: 'shimla',
  gauhati: 'guwahati',
  narmadapuram: 'hoshangabad',
};

const HARDCODED_CITY_COORDS = {
  bhopal: { lat: 23.2599, lng: 77.4126 },
  indore: { lat: 22.7196, lng: 75.8577 },
  jabalpur: { lat: 23.1815, lng: 79.9864 },
  gwalior: { lat: 26.2183, lng: 78.1828 },
  ujjain: { lat: 23.1765, lng: 75.7885 },
  itarsi: { lat: 22.6152, lng: 77.7669 },
  sehore: { lat: 23.2032, lng: 77.0844 },
  betul: { lat: 21.9006, lng: 77.8986 },
  vidisha: { lat: 23.5251, lng: 77.8081 },
  raisen: { lat: 23.3315, lng: 77.7822 },
  rewa: { lat: 24.5373, lng: 81.3042 },
  satna: { lat: 24.6005, lng: 80.8322 },
  sagar: { lat: 23.8388, lng: 78.7378 },
  dewas: { lat: 22.9676, lng: 76.0534 },
  ratlam: { lat: 23.3315, lng: 75.0367 },
  katni: { lat: 23.8343, lng: 80.3894 },
  chhindwara: { lat: 22.0574, lng: 78.9382 },
  khajuraho: { lat: 24.8318, lng: 79.9199 },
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
  gaya: { lat: 24.7914, lng: 85.0002 },
  kolhapur: { lat: 16.705, lng: 74.2433 },
  barmer: { lat: 25.7521, lng: 71.3967 },
  noida: { lat: 28.5355, lng: 77.391 },
  gurugram: { lat: 28.4595, lng: 77.0266 },
  surat: { lat: 21.1702, lng: 72.8311 },
  udaipur: { lat: 24.5854, lng: 73.7125 },
  jodhpur: { lat: 26.2389, lng: 73.0243 },
  kota: { lat: 25.2138, lng: 75.8648 },
  kanpur: { lat: 26.4499, lng: 80.3319 },
  varanasi: { lat: 25.3176, lng: 82.9739 },
  agra: { lat: 27.1767, lng: 78.0081 },
  chandigarh: { lat: 30.7333, lng: 76.7794 },
  vadodara: { lat: 22.3072, lng: 73.1812 },
  bhubaneswar: { lat: 20.2961, lng: 85.8245 },
};

const normName = (s = '') =>
  String(s || '')
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const cscMap = new Map();
for (const c of cscCityList) {
  const key = normName(c.name);
  const lat = parseFloat(c.latitude);
  const lng = parseFloat(c.longitude);
  if (key && Number.isFinite(lat) && Number.isFinite(lng) && !cscMap.has(key)) {
    cscMap.set(key, { lat, lng });
  }
}

function lookupOfflineCityCoords(city = '') {
  const raw = normName(city);
  if (!raw) return null;
  const canonical = CITY_ALIASES[raw] || raw;
  if (HARDCODED_CITY_COORDS[canonical]) return HARDCODED_CITY_COORDS[canonical];
  if (HARDCODED_CITY_COORDS[raw]) return HARDCODED_CITY_COORDS[raw];
  if (cscMap.has(canonical)) return cscMap.get(canonical);
  if (cscMap.has(raw)) return cscMap.get(raw);
  const firstWord = canonical.split(' ')[0];
  if (firstWord && firstWord.length >= 4) {
    if (HARDCODED_CITY_COORDS[firstWord]) return HARDCODED_CITY_COORDS[firstWord];
    if (cscMap.has(firstWord)) return cscMap.get(firstWord);
  }
  return null;
}

function extractCoordsFromUrlOrHtml(text = '') {
  if (!text || typeof text !== 'string') return null;
  const patterns = [
    /@(-?\d+\.\d+),(-?\d+\.\d+)/,
    /[?&](?:q|ll|destination|center|sll)=(-?\d+\.\d+)(?:,|%2C)(-?\d+\.\d+)/i,
    /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/,
    /!2d(-?\d+\.\d+)!3d(-?\d+\.\d+)/,
    /!1d(-?\d+\.\d+)!2d(-?\d+\.\d+)/,
  ];
  for (let i = 0; i < patterns.length; i++) {
    const m = text.match(patterns[i]);
    if (m) {
      let a = parseFloat(m[1]);
      let b = parseFloat(m[2]);
      // For !2dLNG!3dLAT and !1dLNG!2dLAT Google puts lng first! Swap if India bounds match (lat 6..38, lng 68..98)
      if (i >= 3) {
        const tmp = a;
        a = b;
        b = tmp;
      }
      if (Number.isFinite(a) && Number.isFinite(b) && a >= 5 && a <= 38 && b >= 67 && b <= 98) {
        return { lat: a, lng: b };
      }
    }
  }
  return null;
}

function deterministicJitter(idStr = '', baseLat, baseLng) {
  let hash = 0;
  const s = String(idStr);
  for (let i = 0; i < s.length; i++) {
    hash = ((hash << 5) - hash + s.charCodeAt(i)) | 0;
  }
  const angle = ((Math.abs(hash) % 360) * Math.PI) / 180;
  const radiusDeg = 0.0025 + ((Math.abs(hash >> 8) % 100) / 100) * 0.028; // ~280m to ~3.3km spread
  return {
    lat: Number((baseLat + Math.sin(angle) * radiusDeg).toFixed(6)),
    lng: Number((baseLng + Math.cos(angle) * radiusDeg).toFixed(6)),
  };
}

async function resolveShortUrl(url) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 3500);
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: ac.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; RentalMeetGeoBot/1.0)' },
    });
    const fromUrl = extractCoordsFromUrlOrHtml(res.url || '');
    if (fromUrl) return fromUrl;
    const ct = res.headers.get('content-type') || '';
    if (ct.includes('text/html')) {
      const html = await res.text();
      const fromHtml = extractCoordsFromUrlOrHtml(html.slice(0, 60000));
      if (fromHtml) return fromHtml;
    }
  } catch {} finally {
    clearTimeout(timer);
  }
  return null;
}

async function geocodeNominatim(query) {
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=in&q=${encodeURIComponent(query)}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'RentalMeetVenuePlatform/1.0 (contact@rentalmeet.com)' },
    });
    const rows = await res.json();
    if (Array.isArray(rows) && rows[0]) {
      const lat = parseFloat(rows[0].lat);
      const lng = parseFloat(rows[0].lon);
      if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= 5 && lat <= 38 && lng >= 67 && lng <= 98) {
        return { lat, lng };
      }
    }
  } catch {}
  return null;
}

async function main() {
  await mongoose.connect(process.env.MONGODB_URI);
  console.log('Connected to MongoDB');

  const venues = await Venue.find({ status: 'approved', isActive: true })
    .select('_id businessName location')
    .lean();

  const missing = venues.filter((v) => {
    const c = v.location?.geoLocation?.coordinates;
    return !(Array.isArray(c) && c.length === 2 && Number.isFinite(Number(c[0])) && Number.isFinite(Number(c[1])) && (Number(c[0]) !== 0 || Number(c[1]) !== 0));
  });

  console.log(`Total venues: ${venues.length}, Missing geoLocation: ${missing.length}`);

  const bulkOps = [];
  let resolvedFromUrl = 0;
  let resolvedFromCity = 0;
  let resolvedFromNominatim = 0;

  // Step 1: Parse embedded coords in link OR follow short map URLs in parallel batches
  const shortLinkVenues = [];
  const remaining = [];

  for (const v of missing) {
    const link = v.location?.googleMapLink || '';
    const direct = extractCoordsFromUrlOrHtml(link);
    if (direct) {
      resolvedFromUrl++;
      bulkOps.push({
        updateOne: {
          filter: { _id: v._id },
          update: { $set: { 'location.geoLocation': { type: 'Point', coordinates: [direct.lng, direct.lat] } } },
        },
      });
    } else if (link.includes('maps.app.goo.gl') || link.includes('goo.gl/maps')) {
      shortLinkVenues.push(v);
    } else {
      remaining.push(v);
    }
  }

  console.log(`Direct URL coords: ${resolvedFromUrl}, Short goo.gl links to resolve: ${shortLinkVenues.length}`);

  const BATCH_SIZE = 30;
  for (let i = 0; i < shortLinkVenues.length; i += BATCH_SIZE) {
    const batch = shortLinkVenues.slice(i, i + BATCH_SIZE);
    const results = await Promise.all(
      batch.map(async (v) => ({
        v,
        coords: await resolveShortUrl(v.location.googleMapLink),
      }))
    );
    for (const { v, coords } of results) {
      if (coords) {
        resolvedFromUrl++;
        bulkOps.push({
          updateOne: {
            filter: { _id: v._id },
            update: { $set: { 'location.geoLocation': { type: 'Point', coordinates: [coords.lng, coords.lat] } } },
          },
        });
      } else {
        remaining.push(v);
      }
    }
    if ((i + BATCH_SIZE) % 150 === 0 || i + BATCH_SIZE >= shortLinkVenues.length) {
      console.log(`Processed goo.gl ${Math.min(i + BATCH_SIZE, shortLinkVenues.length)}/${shortLinkVenues.length} (found ${resolvedFromUrl} exact pins)`);
    }
  }

  // Step 2: Geocode missing city centroids (offline first, Nominatim for any unknowns)
  const cityCache = new Map();
  const unknownCityKeys = new Set();

  for (const v of remaining) {
    const cityKey = `${normName(v.location?.city)}|${normName(v.location?.state)}`;
    if (!cityCache.has(cityKey)) {
      const offline = lookupOfflineCityCoords(v.location?.city);
      if (offline) {
        cityCache.set(cityKey, offline);
      } else if (v.location?.city) {
        unknownCityKeys.add(`${v.location.city}|${v.location.state || ''}`);
      }
    }
  }

  console.log(`Offline cities matched: ${cityCache.size}, Unknown cities for Nominatim: ${unknownCityKeys.size}`);

  for (const rawKey of unknownCityKeys) {
    const [city, state] = rawKey.split('|');
    const q = [city, state, 'India'].filter(Boolean).join(', ');
    const coords = await geocodeNominatim(q);
    if (coords) {
      resolvedFromNominatim++;
      cityCache.set(`${normName(city)}|${normName(state)}`, coords);
    }
    await new Promise((r) => setTimeout(r, 350));
  }

  // Step 3: Assign area/city coordinates with deterministic spread so pins don't overlap on top of each other
  let fallbackIndiaCount = 0;
  for (const v of remaining) {
    const cityKey = `${normName(v.location?.city)}|${normName(v.location?.state)}`;
    let base = cityCache.get(cityKey) || lookupOfflineCityCoords(v.location?.city) || lookupOfflineCityCoords(v.location?.state);
    if (!base) {
      base = { lat: 23.2599, lng: 77.4126 }; // India / MP fallback
      fallbackIndiaCount++;
    } else {
      resolvedFromCity++;
    }
    const spread = deterministicJitter(v._id, base.lat, base.lng);
    bulkOps.push({
      updateOne: {
        filter: { _id: v._id },
        update: { $set: { 'location.geoLocation': { type: 'Point', coordinates: [spread.lng, spread.lat] } } },
      },
    });
  }

  if (bulkOps.length > 0) {
    const res = await Venue.bulkWrite(bulkOps, { ordered: false });
    console.log('MongoDB bulkWrite modifiedCount:', res.modifiedCount);
  }

  console.log({
    totalMissingBefore: missing.length,
    resolvedFromUrl,
    resolvedFromCity,
    resolvedFromNominatim,
    fallbackIndiaCount,
    totalUpdated: bulkOps.length,
  });

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('Backfill failed:', err);
  process.exit(1);
});
