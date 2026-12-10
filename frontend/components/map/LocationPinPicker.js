'use client';

import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPin, Locate, Search } from 'lucide-react';
import {
  TILE_URL_PRIMARY,
  TILE_URL_FALLBACK,
  TILE_ATTRIBUTION,
  INDIA_CENTER,
  extractLatLngFromMapLink,
} from './mapHelpers';

export default function LocationPinPicker({
  googleMapLink = '',
  city = '',
  state = '',
  onPickLocation,
  className = '',
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const fallbackRef = useRef(false);

  const parsedCoords = extractLatLngFromMapLink(googleMapLink);
  const [coords, setCoords] = useState(parsedCoords);
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    const next = extractLatLngFromMapLink(googleMapLink);
    if (next && (!coords || Math.abs(next.lat - coords.lat) > 0.00001 || Math.abs(next.lng - coords.lng) > 0.00001)) {
      setCoords(next);
    }
  }, [googleMapLink]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initial = coords || INDIA_CENTER;
    const map = L.map(containerRef.current, {
      center: [initial.lat, initial.lng],
      zoom: coords ? 15 : 5,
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

    map.on('click', (e) => {
      const lat = Number(e.latlng.lat.toFixed(6));
      const lng = Number(e.latlng.lng.toFixed(6));
      const link = `https://www.google.com/maps?q=${lat},${lng}`;
      setCoords({ lat, lng });
      onPickLocation?.({ lat, lng, googleMapLink: link });
    });

    const t = setTimeout(() => map.invalidateSize(), 150);
    mapRef.current = map;

    return () => {
      clearTimeout(t);
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !coords) return;

    const pinIcon = L.divIcon({
      className: 'rm-picker-pin',
      html: '<div style="width:26px;height:26px;border-radius:9999px;background:#F59F0A;border:3px solid #0F172A;box-shadow:0 4px 12px rgba(0,0,0,0.35);cursor:grab;"></div>',
      iconSize: [26, 26],
      iconAnchor: [13, 13],
    });

    if (!markerRef.current) {
      const marker = L.marker([coords.lat, coords.lng], { icon: pinIcon, draggable: true }).addTo(map);
      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        const lat = Number(pos.lat.toFixed(6));
        const lng = Number(pos.lng.toFixed(6));
        const link = `https://www.google.com/maps?q=${lat},${lng}`;
        setCoords({ lat, lng });
        onPickLocation?.({ lat, lng, googleMapLink: link });
      });
      markerRef.current = marker;
    } else {
      markerRef.current.setLatLng([coords.lat, coords.lng]);
    }

    map.flyTo([coords.lat, coords.lng], Math.max(map.getZoom(), 14), { duration: 0.5 });
  }, [coords]);

  const handleUseGps = () => {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        const link = `https://www.google.com/maps?q=${lat},${lng}`;
        setCoords({ lat, lng });
        onPickLocation?.({ lat, lng, googleMapLink: link });
        setLocating(false);
      },
      () => setLocating(false),
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleCenterCity = async () => {
    const q = [city, state].filter(Boolean).join(', ');
    if (!q || !mapRef.current) return;
    setLocating(true);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=in&q=${encodeURIComponent(q)}`
      );
      const rows = await res.json();
      if (Array.isArray(rows) && rows[0]) {
        const lat = parseFloat(rows[0].lat);
        const lng = parseFloat(rows[0].lon);
        if (Number.isFinite(lat) && Number.isFinite(lng)) {
          mapRef.current.flyTo([lat, lng], 13, { duration: 0.6 });
        }
      }
    } catch {}
    setLocating(false);
  };

  return (
    <div className={`rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-50 dark:bg-slate-800/40 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-700">
        <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
          <MapPin className="w-3.5 h-3.5 text-primary-500" />
          Click anywhere on map or drag pin to set GPS coordinates
        </span>
        <div className="flex items-center gap-2">
          {city && (
            <button
              type="button"
              onClick={handleCenterCity}
              disabled={locating}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              <Search className="w-3 h-3" /> Jump to {city}
            </button>
          )}
          <button
            type="button"
            onClick={handleUseGps}
            disabled={locating}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-primary-500 hover:bg-primary-600 text-white text-xs font-bold"
          >
            <Locate className="w-3 h-3" /> {locating ? 'Locating...' : 'My GPS'}
          </button>
        </div>
      </div>

      <div ref={containerRef} className="w-full h-52 sm:h-60 cursor-crosshair z-0" />

      <div className="px-3 py-1.5 text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-700">
        <span>
          {coords
            ? `Pinned: ${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)}`
            : 'No GPS pin selected yet — click on map to drop pin'}
        </span>
        <span className="text-emerald-600 font-semibold">Auto-syncs Google Map Link</span>
      </div>
    </div>
  );
}
