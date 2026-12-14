'use client';

import { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import Link from 'next/link';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useAuthStore } from '@/lib/store';
import {
  TILE_URL_PRIMARY,
  TILE_URL_FALLBACK,
  TILE_ATTRIBUTION,
  INDIA_CENTER,
  escapeHtml,
} from '@/components/map/mapHelpers';
import {
  MapPin,
  Crosshair,
  Search,
  RefreshCw,
  CheckCircle2,
  PlusCircle,
  ExternalLink,
  Navigation,
  Building2,
  Compass,
  Clock,
  Sparkles,
  Loader2,
  AlertCircle
} from 'lucide-react';

const RADIUS_CHIPS = [
  { label: '2 km', value: 2 },
  { label: '5 km', value: 5 },
  { label: '10 km', value: 10 },
  { label: '25 km', value: 25 },
  { label: 'All Area', value: 0 },
];

export default function AmbassadorNearbyMapClient({ mode = 'ambassador' }) {
  const { token } = useAuthStore();
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const markersLayerRef = useRef(null);
  const userLayerRef = useRef(null);
  const tileFallbackRef = useRef(false);

  const [mapReady, setMapReady] = useState(false);
  const [center, setCenter] = useState(null); // { lat, lng, label? }
  const [gpsStatus, setGpsStatus] = useState('detecting'); // 'detecting' | 'ready' | 'denied' | 'manual'
  const [radiusKm, setRadiusKm] = useState(5);
  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'rentalmeet' | 'mine' | 'unlisted'
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [areaSearch, setAreaSearch] = useState('');
  const [searchingArea, setSearchingArea] = useState(false);

  const [loadingMapData, setLoadingMapData] = useState(false);
  const [summary, setSummary] = useState({
    rentalMeetCount: 0,
    myListedCount: 0,
    unlistedNearbyCount: 0,
    totalNearbyCount: 0,
    osmStatus: 'ok'
  });
  const [rentalMeetVenues, setRentalMeetVenues] = useState([]);
  const [unlistedVenues, setUnlistedVenues] = useState([]);
  const [selectedPin, setSelectedPin] = useState(null); // { kind: 'rentalmeet' | 'unlisted', data }

  // Initialize Leaflet Map
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [INDIA_CENTER.lat, INDIA_CENTER.lng],
      zoom: 5,
      zoomControl: false,
      preferCanvas: true,
    });

    L.control.zoom({ position: 'topright' }).addTo(map);

    const tileLayer = L.tileLayer(TILE_URL_PRIMARY, {
      attribution: TILE_ATTRIBUTION,
      maxZoom: 19,
    });
    tileLayer.on('tileerror', () => {
      if (!tileFallbackRef.current) {
        tileFallbackRef.current = true;
        tileLayer.setUrl(TILE_URL_FALLBACK);
      }
    });
    tileLayer.addTo(map);

    markersLayerRef.current = L.layerGroup().addTo(map);
    userLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    setMapReady(true);

    const t1 = setTimeout(() => map.invalidateSize(), 150);
    let ro = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        try { map.invalidateSize(); } catch {}
      });
      ro.observe(mapContainerRef.current);
    }

    return () => {
      clearTimeout(t1);
      if (ro) ro.disconnect();
      map.remove();
      mapRef.current = null;
      markersLayerRef.current = null;
      userLayerRef.current = null;
      setMapReady(false);
    };
  }, []);

  const detectLiveLocation = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsStatus('denied');
      setCenter((prev) => prev || { lat: 23.2599, lng: 77.4126, label: 'Bhopal (Default Center)' });
      return;
    }
    setGpsStatus('detecting');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsStatus('ready');
        setCenter({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          label: 'Your Live GPS Location'
        });
      },
      () => {
        setGpsStatus('denied');
        setCenter((prev) => prev || { lat: 23.2599, lng: 77.4126, label: 'Default Center (Enable GPS or Search Area)' });
      },
      { enableHighAccuracy: true, timeout: 9000, maximumAge: 30000 }
    );
  }, []);

  useEffect(() => {
    detectLiveLocation();
  }, [detectLiveLocation]);

  const fetchNearbyMapData = useCallback(async () => {
    if (!token || !center) return;
    setLoadingMapData(true);
    try {
      const qs = new URLSearchParams({
        lat: String(center.lat),
        lng: String(center.lng),
        radiusKm: String(radiusKm),
        includeOsm: 'true'
      });
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/ambassador/nearby-map?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const json = await res.json();
      if (json.success) {
        setSummary(json.summary || {});
        setRentalMeetVenues(json.rentalMeetVenues || []);
        setUnlistedVenues(json.unlistedNearbyVenues || []);
      }
    } catch (err) {
      console.error('Error loading nearby map:', err);
    } finally {
      setLoadingMapData(false);
    }
  }, [token, center, radiusKm]);

  useEffect(() => {
    fetchNearbyMapData();
  }, [fetchNearbyMapData]);

  const handleSearchArea = async (e) => {
    e.preventDefault();
    const q = areaSearch.trim();
    if (!q) return;
    setSearchingArea(true);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=in&q=${encodeURIComponent(q)}`
      );
      const rows = await res.json();
      if (Array.isArray(rows) && rows[0]) {
        const lat = parseFloat(rows[0].lat);
        const lng = parseFloat(rows[0].lon);
        if (Number.isFinite(lat) && Number.isFinite(lng)) {
          setGpsStatus('manual');
          setCenter({ lat, lng, label: rows[0].display_name?.split(',').slice(0, 2).join(', ') || q });
          setSelectedPin(null);
        }
      }
    } catch {}
    finally {
      setSearchingArea(false);
    }
  };

  const availableCategories = useMemo(() => {
    const counts = new Map();
    const baseList = filterMode === 'unlisted'
      ? (unlistedVenues || []).map((u) => u.suggestedVenueType || 'Venue')
      : filterMode === 'rentalmeet' || filterMode === 'mine'
        ? (rentalMeetVenues || []).filter((v) => filterMode !== 'mine' || v.isListedByMe).map((v) => v.venueType?.[0] || 'Venue')
        : [
            ...(rentalMeetVenues || []).map((v) => v.venueType?.[0] || 'Venue'),
            ...(unlistedVenues || []).map((u) => u.suggestedVenueType || 'Venue')
          ];
    baseList.forEach((cat) => counts.set(cat, (counts.get(cat) || 0) + 1));
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [rentalMeetVenues, unlistedVenues, filterMode]);

  const visibleItems = useMemo(() => {
    const rmList = (rentalMeetVenues || []).map((v) => ({
      kind: 'rentalmeet',
      id: `rm-${v._id}`,
      name: v.businessName,
      category: v.venueType?.[0] || 'Venue',
      subtitle: [v.venueType?.[0], v.location?.area || v.location?.city].filter(Boolean).join(' • '),
      distanceKm: v.distanceKm,
      coords: v.coordinates,
      isMine: v.isListedByMe,
      data: v
    }));
    const unList = (unlistedVenues || []).map((u) => ({
      kind: 'unlisted',
      id: u.id,
      name: u.name,
      category: u.suggestedVenueType || 'Venue',
      subtitle: [u.suggestedVenueType, u.address || u.city].filter(Boolean).join(' • '),
      distanceKm: u.distanceKm,
      coords: u.coordinates,
      isMine: false,
      data: u
    }));

    let merged = filterMode === 'rentalmeet'
      ? rmList
      : filterMode === 'mine'
        ? rmList.filter((i) => i.isMine)
        : filterMode === 'unlisted'
          ? unList
          : [...rmList, ...unList].sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999));

    if (categoryFilter !== 'all') {
      merged = merged.filter((i) => i.category === categoryFilter);
    }
    return merged;
  }, [rentalMeetVenues, unlistedVenues, filterMode, categoryFilter]);

  // Center map & draw blue user marker + radius ring
  useEffect(() => {
    const map = mapRef.current;
    const uLayer = userLayerRef.current;
    if (!mapReady || !map || !uLayer || !center) return;

    uLayer.clearLayers();

    if (radiusKm > 0) {
      L.circle([center.lat, center.lng], {
        radius: radiusKm * 1000,
        color: '#2563EB',
        weight: 1.5,
        fillColor: '#3B82F6',
        fillOpacity: 0.06,
        dashArray: '6 4',
      }).addTo(uLayer);
    }

    const pulseIcon = L.divIcon({
      className: 'amb-user-gps',
      html: `
        <div style="position:relative;width:22px;height:22px;display:flex;align-items:center;justify-content:center;">
          <span style="position:absolute;width:22px;height:22px;border-radius:9999px;background:rgba(37,99,235,0.28);"></span>
          <span style="width:12px;height:12px;border-radius:9999px;background:#2563EB;border:2.5px solid #FFFFFF;box-shadow:0 2px 6px rgba(0,0,0,0.35);"></span>
        </div>
      `,
      iconSize: [22, 22],
      iconAnchor: [11, 11],
    });
    L.marker([center.lat, center.lng], { icon: pulseIcon, zIndexOffset: 1200 })
      .bindTooltip(center.label || 'Current Location', { direction: 'top' })
      .addTo(uLayer);

    const zoom = radiusKm === 2 ? 14 : radiusKm === 5 ? 13 : radiusKm === 10 ? 12 : radiusKm === 25 ? 11 : 11;
    map.flyTo([center.lat, center.lng], zoom, { duration: 0.6 });
  }, [mapReady, center, radiusKm]);

  // Draw OYO-style RM pins + unlisted nearby pins
  useEffect(() => {
    const map = mapRef.current;
    const mLayer = markersLayerRef.current;
    if (!mapReady || !map || !mLayer) return;

    mLayer.clearLayers();

    visibleItems.forEach((item) => {
      if (!item.coords) return;
      const isSelected = selectedPin?.id === item.id;
      const safeName = escapeHtml(item.name.length > 18 ? `${item.name.slice(0, 16)}..` : item.name);

      let html = '';
      if (item.kind === 'rentalmeet') {
        const bg = item.isMine ? '#059669' : '#0F172A';
        const badgeBg = item.isMine ? '#D1FAE5' : '#F59E0B';
        const badgeColor = item.isMine ? '#065F46' : '#0F172A';
        const border = isSelected ? '#F59E0B' : '#FFFFFF';
        const tag = item.isMine ? 'RM ★' : 'RM';
        html = `
          <div style="display:inline-flex;align-items:center;gap:5px;padding:3px 8px 3px 4px;border-radius:9999px;background:${bg};color:#FFFFFF;border:2px solid ${border};box-shadow:${isSelected ? '0 8px 20px rgba(0,0,0,0.4)' : '0 3px 10px rgba(15,23,42,0.28)'};font-size:11px;font-weight:800;white-space:nowrap;transform:${isSelected ? 'scale(1.12)' : 'scale(1)'};cursor:pointer;">
            <span style="padding:1px 6px;border-radius:9999px;background:${badgeBg};color:${badgeColor};font-weight:900;font-size:10px;letter-spacing:0.3px;">${tag}</span>
            <span>${safeName}</span>
          </div>
        `;
      } else {
        html = `
          <div style="display:inline-flex;align-items:center;gap:4px;padding:3px 8px;border-radius:9999px;background:${isSelected ? '#FFFBEB' : '#FFFFFF'};color:#475569;border:1.5px dashed ${isSelected ? '#D97706' : '#94A3B8'};box-shadow:0 2px 6px rgba(15,23,42,0.16);font-size:10px;font-weight:700;white-space:nowrap;transform:${isSelected ? 'scale(1.1)' : 'scale(1)'};cursor:pointer;">
            <span style="width:6px;height:6px;border-radius:9999px;background:#94A3B8;"></span>
            <span>${safeName}</span>
          </div>
        `;
      }

      const icon = L.divIcon({
        className: 'amb-map-pin',
        html,
        iconSize: [0, 0],
        iconAnchor: [35, 12],
      });

      const marker = L.marker([item.coords.lat, item.coords.lng], {
        icon,
        zIndexOffset: isSelected ? 1100 : item.kind === 'rentalmeet' ? 500 : 100,
      });

      marker.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        setSelectedPin(item);
      });

      marker.addTo(mLayer);
    });
  }, [mapReady, visibleItems, selectedPin]);

  const buildPrefillUrl = (osmPlace) => {
    const gLink = `https://www.google.com/maps?q=${osmPlace.coordinates.lat},${osmPlace.coordinates.lng}`;
    const qs = new URLSearchParams({
      venueName: osmPlace.name || '',
      address: osmPlace.address || '',
      city: osmPlace.city || '',
      state: osmPlace.state || '',
      pincode: osmPlace.pincode || '',
      googleMapLink: gLink,
      venueType: osmPlace.suggestedVenueType || '',
      lat: String(osmPlace.coordinates.lat),
      lng: String(osmPlace.coordinates.lng),
    });
    return mode === 'cvp' ? `/cvp/venues?prefill=1&${qs.toString()}` : `/ambassador/add-venue?${qs.toString()}`;
  };

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Top Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-amber-900 text-white p-5 sm:p-6 rounded-3xl shadow-lg flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/20 text-amber-300 border border-amber-400/30 text-[11px] font-bold uppercase tracking-wider mb-2">
            <Compass className="w-3.5 h-3.5" /> Field Acquisition Map
          </div>
          <h1 className="text-xl sm:text-2xl font-black">Nearby Venues &amp; RentalMeet Live Radar</h1>
          <p className="text-xs text-slate-300 mt-1 max-w-2xl">
            Discover all commercial venues around your live location. Branded <span className="font-bold text-amber-300">RM</span> pins highlight properties already listed on RentalMeet, while dashed pins highlight unlisted venues you can pitch and onboard right away.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={detectLiveLocation}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm transition-all"
          >
            <Crosshair className={`w-4 h-4 ${gpsStatus === 'detecting' ? 'animate-spin' : ''}`} />
            {gpsStatus === 'detecting' ? 'Detecting GPS...' : 'Use My Live GPS'}
          </button>
          <button
            type="button"
            onClick={fetchNearbyMapData}
            disabled={loadingMapData}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition-all"
          >
            <RefreshCw className={`w-4 h-4 ${loadingMapData ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Live Counts Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <p className="text-[11px] font-bold text-slate-500">Total Nearby Venues</p>
          <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">{summary.totalNearbyCount || 0}</p>
          <p className="text-[10px] text-slate-400 mt-0.5">{radiusKm > 0 ? `Within ${radiusKm} km radius` : 'Across map coordinates'}</p>
        </div>
        <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-bold text-amber-800 dark:text-amber-300">Listed on RentalMeet</p>
            <span className="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 font-black text-[9px]">RM</span>
          </div>
          <p className="text-2xl font-black text-amber-700 dark:text-amber-300 mt-1">{summary.rentalMeetCount || 0}</p>
          <p className="text-[10px] text-amber-700/80 dark:text-amber-400 mt-0.5">Active &amp; in-review RM properties</p>
        </div>
        <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300">Listed by You</p>
            <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white font-black text-[9px]">RM ★</span>
          </div>
          <p className="text-2xl font-black text-emerald-700 dark:text-emerald-300 mt-1">{summary.myListedCount || 0}</p>
          <p className="text-[10px] text-emerald-700/80 dark:text-emerald-400 mt-0.5">Onboarded under your account</p>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <p className="text-[11px] font-bold text-slate-500">Unlisted Prospects Nearby</p>
          <p className="text-2xl font-black text-blue-600 mt-1">{summary.unlistedNearbyCount || 0}</p>
          <p className="text-[10px] text-slate-400 mt-0.5">
            {summary.osmStatus === 'unavailable' ? 'Map POI feed unavailable right now' : 'Hotels, banquet halls & event venues'}
          </p>
        </div>
      </div>

      {/* Controls: Search Area + Radius + Pin Filter */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <form onSubmit={handleSearchArea} className="flex items-center gap-2 flex-1 max-w-md">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={areaSearch}
              onChange={(e) => setAreaSearch(e.target.value)}
              placeholder="Jump to locality or city (e.g. MP Nagar, Bhopal)"
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
          </div>
          <button
            type="submit"
            disabled={searchingArea}
            className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-700 text-white text-xs font-bold hover:opacity-90"
          >
            {searchingArea ? '...' : 'Go'}
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
            {RADIUS_CHIPS.map((r) => (
              <button
                key={r.value}
                type="button"
                onClick={() => setRadiusKm(r.value)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                  radiusKm === r.value ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
            {[
              { key: 'all', label: 'All' },
              { key: 'rentalmeet', label: 'RM Listed' },
              { key: 'mine', label: 'My Venues' },
              { key: 'unlisted', label: 'Unlisted' },
            ].map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setFilterMode(f.key)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                  filterMode === f.key ? 'bg-amber-500 text-slate-950 shadow-sm' : 'text-slate-500'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {gpsStatus === 'denied' && (
        <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>Browser location access was denied or unavailable. Search a locality above or allow GPS permission and click <strong>Use My Live GPS</strong>.</span>
        </div>
      )}

      {/* Category Filter Strip (when multiple categories present) */}
      {availableCategories.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5 px-1">
          <span className="text-[11px] font-bold text-slate-500 mr-1">Category:</span>
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all ${
              categoryFilter === 'all'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
            }`}
          >
            All Categories
          </button>
          {availableCategories.map(([cat, cnt]) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all ${
                categoryFilter === cat
                  ? 'bg-amber-500 text-slate-950 border-amber-500'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              }`}
            >
              {cat} ({cnt})
            </button>
          ))}
        </div>
      )}

      {/* Split Map + List View */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden relative">
          <div ref={mapContainerRef} className="w-full h-[460px] sm:h-[540px] z-10" />

          {loadingMapData && (
            <div className="absolute top-3 left-3 z-[400] px-3 py-1.5 rounded-full bg-slate-900/85 text-white text-[11px] font-bold flex items-center gap-1.5 shadow-md">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" /> Scanning nearby venues...
            </div>
          )}

          {/* Legend */}
          <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/70 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-4 text-[11px]">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300">
              <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-slate-950 font-black text-[9px]">RM</span>
              Already Listed on RentalMeet
            </span>
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300">
              <span className="px-1.5 py-0.5 rounded-full bg-emerald-600 text-white font-black text-[9px]">RM ★</span>
              Listed by You
            </span>
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-600 dark:text-slate-400">
              <span className="w-3 h-3 rounded-full border border-dashed border-slate-500 bg-white inline-block" />
              Unlisted Venue (Ready to Pitch)
            </span>
          </div>
        </div>

        {/* Right Panel: Selected Pin Detail + Nearby List */}
        <div className="lg:col-span-4 space-y-4">
          {selectedPin && (
            <div className="p-4 rounded-3xl bg-white dark:bg-slate-900 border-2 border-amber-400 shadow-md space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5 mb-1">
                    {selectedPin.kind === 'rentalmeet' ? (
                      <>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${selectedPin.isMine ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'}`}>
                          {selectedPin.isMine ? 'RM ★ Listed by You' : 'RM Listed on RentalMeet'}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${selectedPin.data.isVerified ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-600'}`}>
                          {selectedPin.data.isVerified ? 'Verified' : `${selectedPin.data.profileCompletion || 0}% Complete`}
                        </span>
                      </>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 text-[10px] font-bold">
                        Unlisted Prospect • {selectedPin.data.suggestedVenueType}
                      </span>
                    )}
                  </div>
                  <h3 className="text-sm font-black text-slate-900 dark:text-white">{selectedPin.name}</h3>
                </div>
                {selectedPin.distanceKm !== null && (
                  <span className="text-[11px] font-bold text-blue-600 whitespace-nowrap">{selectedPin.distanceKm} km</span>
                )}
              </div>

              <p className="text-xs text-slate-500">
                {selectedPin.kind === 'rentalmeet'
                  ? [selectedPin.data.location?.address, selectedPin.data.location?.area, selectedPin.data.location?.city].filter(Boolean).join(', ')
                  : (selectedPin.data.address || selectedPin.data.city || 'Nearby commercial venue')}
              </p>

              <div className="flex flex-wrap gap-2 pt-1">
                {selectedPin.kind === 'rentalmeet' ? (
                  <>
                    {selectedPin.data.sku && selectedPin.data.status === 'approved' && (
                      <Link
                        href={`/venues/${selectedPin.data.sku}`}
                        target="_blank"
                        className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold"
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> View Listing
                      </Link>
                    )}
                    <a
                      href={`https://www.google.com/maps/dir/?api=1&destination=${selectedPin.coords.lat},${selectedPin.coords.lng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold"
                    >
                      <Navigation className="w-3.5 h-3.5" /> Directions
                    </a>
                  </>
                ) : (
                  <>
                    <Link
                      href={buildPrefillUrl(selectedPin.data)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-black"
                    >
                      <PlusCircle className="w-3.5 h-3.5" /> Pitch &amp; List This Venue
                    </Link>
                    <a
                      href={`https://www.google.com/maps/dir/?api=1&destination=${selectedPin.coords.lat},${selectedPin.coords.lng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold"
                    >
                      <Navigation className="w-3.5 h-3.5" /> Go
                    </a>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Scrollable Nearby Venue List */}
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden flex flex-col max-h-[430px]">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider">
                Nearby Venues ({visibleItems.length})
              </h3>
              <span className="text-[10px] text-slate-400">Sorted by distance</span>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 overflow-y-auto flex-1">
              {visibleItems.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  No venues found within this radius. Try increasing radius to 10 km or 25 km.
                </div>
              ) : (
                visibleItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSelectedPin(item);
                      if (mapRef.current && item.coords) {
                        mapRef.current.flyTo([item.coords.lat, item.coords.lng], 15, { duration: 0.45 });
                      }
                    }}
                    className={`w-full text-left p-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors flex items-start justify-between gap-2 ${
                      selectedPin?.id === item.id ? 'bg-amber-50/70 dark:bg-amber-950/20' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 mb-0.5">
                        {item.kind === 'rentalmeet' ? (
                          <span className={`px-1.5 py-0.5 rounded text-[9px] font-black ${item.isMine ? 'bg-emerald-600 text-white' : 'bg-amber-500 text-slate-950'}`}>
                            {item.isMine ? 'RM ★' : 'RM'}
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 text-[9px] font-bold">
                            Unlisted
                          </span>
                        )}
                        <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{item.name}</p>
                      </div>
                      <p className="text-[11px] text-slate-500 truncate">{item.subtitle || 'Venue'}</p>
                    </div>
                    {item.distanceKm !== null && (
                      <span className="text-[11px] font-bold text-slate-500 whitespace-nowrap">{item.distanceKm} km</span>
                    )}
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
