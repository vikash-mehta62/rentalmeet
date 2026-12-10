'use client';

import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPin, Navigation, ExternalLink } from 'lucide-react';
import {
  TILE_URL_PRIMARY,
  TILE_URL_FALLBACK,
  TILE_ATTRIBUTION,
  escapeHtml,
  extractLatLngFromVenue,
  getGoogleDirectionsUrl,
} from './mapHelpers';

export default function VenueDetailMap({ venue }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const fallbackRef = useRef(false);

  const directCoords = extractLatLngFromVenue(venue);
  const [resolvedCoords, setResolvedCoords] = useState(directCoords);
  const [geocodedApprox, setGeocodedApprox] = useState(false);

  useEffect(() => {
    const exact = extractLatLngFromVenue(venue);
    if (exact) {
      setResolvedCoords(exact);
      setGeocodedApprox(false);
      return;
    }
    const queryParts = [venue?.location?.area, venue?.location?.city, venue?.location?.state].filter(Boolean);
    if (queryParts.length === 0) return;

    let cancelled = false;
    fetch(
      `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=in&q=${encodeURIComponent(queryParts.join(', '))}`
    )
      .then((r) => r.json())
      .then((rows) => {
        if (cancelled || !Array.isArray(rows) || !rows[0]) return;
        const lat = parseFloat(rows[0].lat);
        const lng = parseFloat(rows[0].lon);
        if (Number.isFinite(lat) && Number.isFinite(lng)) {
          setResolvedCoords({ lat, lng });
          setGeocodedApprox(true);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [venue?._id, venue?.location?.city, venue?.location?.area, venue?.location?.state, venue?.location?.googleMapLink]);

  useEffect(() => {
    if (!containerRef.current || !resolvedCoords) return;

    if (mapRef.current) {
      mapRef.current.remove();
      mapRef.current = null;
    }

    const map = L.map(containerRef.current, {
      center: [resolvedCoords.lat, resolvedCoords.lng],
      zoom: geocodedApprox ? 13 : 15,
      zoomControl: false,
    });
    L.control.zoom({ position: 'topright' }).addTo(map);

    const tile = L.tileLayer(TILE_URL_PRIMARY, { attribution: TILE_ATTRIBUTION, maxZoom: 19 });
    tile.on('tileerror', () => {
      if (!fallbackRef.current) {
        fallbackRef.current = true;
        tile.setUrl(TILE_URL_FALLBACK);
      }
    });
    tile.addTo(map);

    const safeName = escapeHtml(venue?.businessName || 'Venue Location');
    const pinIcon = L.divIcon({
      className: 'rm-detail-pin',
      html: `<div style="display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:9999px;background:#0F172A;color:#fff;font-size:12px;font-weight:700;border:2px solid #F59F0A;box-shadow:0 8px 20px rgba(0,0,0,0.3);white-space:nowrap;">
        <span style="width:8px;height:8px;border-radius:9999px;background:#F59F0A;"></span>
        <span>${safeName}</span>
      </div>`,
      iconSize: [0, 0],
      iconAnchor: [55, 16],
    });
    L.marker([resolvedCoords.lat, resolvedCoords.lng], { icon: pinIcon }).addTo(map);

    const t = setTimeout(() => map.invalidateSize(), 150);
    mapRef.current = map;

    return () => {
      clearTimeout(t);
      map.remove();
      mapRef.current = null;
    };
  }, [resolvedCoords, geocodedApprox, venue?.businessName]);

  const directionsUrl = getGoogleDirectionsUrl(venue);

  if (!resolvedCoords) return null;

  return (
    <div className="mt-4 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800">
      <div ref={containerRef} className="w-full h-56 sm:h-64 z-0" />
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/80 border-t border-slate-200 dark:border-slate-700 text-xs">
        <span className="text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
          <MapPin className="w-3.5 h-3.5 text-primary-500" />
          {geocodedApprox
            ? `Approximate area pin (${[venue?.location?.area, venue?.location?.city].filter(Boolean).join(', ')})`
            : `Exact GPS Pin (${resolvedCoords.lat.toFixed(5)}, ${resolvedCoords.lng.toFixed(5)})`}
        </span>
        {directionsUrl && (
          <a
            href={directionsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 font-bold text-primary-600 dark:text-primary-400 hover:underline"
          >
            <Navigation className="w-3.5 h-3.5" />
            Get Directions (Google Maps)
            <ExternalLink className="w-3 h-3" />
          </a>
        )}
      </div>
    </div>
  );
}
