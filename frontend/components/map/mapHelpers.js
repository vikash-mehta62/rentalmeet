import { getVenueStartingPrice as calcVenueStartingPrice } from '@/lib/venuePricing';

export const TILE_URL_PRIMARY = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}';
export const TILE_URL_FALLBACK = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const TILE_ATTRIBUTION = 'Tiles &copy; Esri &amp; OpenStreetMap contributors';

export const INDIA_CENTER = { lat: 22.9734, lng: 78.6569, zoom: 5 };

export function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function extractLatLngFromMapLink(link = '') {
  if (!link || typeof link !== 'string') return null;
  const patterns = [
    /@(-?\d+\.\d+),(-?\d+\.\d+)/,
    /[?&](?:q|ll|destination|center)=(-?\d+\.\d+),(-?\d+\.\d+)/,
    /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/,
  ];
  for (const re of patterns) {
    const m = link.match(re);
    if (m) {
      const lat = parseFloat(m[1]);
      const lng = parseFloat(m[2]);
      if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
        return { lat, lng };
      }
    }
  }
  return null;
}

export function extractLatLngFromVenue(venue) {
  if (!venue) return null;
  if (
    venue.coordinates &&
    Number.isFinite(Number(venue.coordinates.lat)) &&
    Number.isFinite(Number(venue.coordinates.lng))
  ) {
    return { lat: Number(venue.coordinates.lat), lng: Number(venue.coordinates.lng) };
  }
  const geo = venue.location?.geoLocation?.coordinates;
  if (Array.isArray(geo) && geo.length === 2 && Number.isFinite(Number(geo[0])) && Number.isFinite(Number(geo[1]))) {
    return { lat: Number(geo[1]), lng: Number(geo[0]) };
  }
  return extractLatLngFromMapLink(venue.location?.googleMapLink);
}

export function getVenueStartingPriceInfo(venue) {
  if (Number(venue?.minPrice) > 0) {
    const amt = Number(venue.minPrice);
    return {
      amount: amt,
      label: venue.priceLabel || '',
      formatted: `₹${Math.round(amt).toLocaleString('en-IN')}`,
    };
  }
  const info = calcVenueStartingPrice(venue || {});
  if (info?.amount > 0) return info;
  const fallback = Number(venue?.startingPrice);
  if (Number.isFinite(fallback) && fallback > 0) {
    return {
      amount: fallback,
      label: venue?.pricing?.mode === 'perPax' ? '/pax' : '',
      formatted: `₹${Math.round(fallback).toLocaleString('en-IN')}`,
    };
  }
  return { amount: 0, label: '', formatted: 'View' };
}

export function getVenueStartingPrice(venue) {
  const info = getVenueStartingPriceInfo(venue);
  return info.amount > 0 ? info.amount : null;
}

export function formatPinPrice(price) {
  if (!price || !Number.isFinite(price)) return 'View';
  return `₹${Math.round(price).toLocaleString('en-IN')}`;
}

export function getGoogleDirectionsUrl(venue) {
  const coords = extractLatLngFromVenue(venue);
  if (coords) {
    return `https://www.google.com/maps/dir/?api=1&destination=${coords.lat},${coords.lng}`;
  }
  if (venue?.location?.googleMapLink) {
    return venue.location.googleMapLink;
  }
  const queryParts = [
    venue?.businessName,
    venue?.location?.address,
    venue?.location?.area,
    venue?.location?.city,
    venue?.location?.state,
  ].filter(Boolean);
  if (queryParts.length > 0) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(queryParts.join(', '))}`;
  }
  return null;
}
