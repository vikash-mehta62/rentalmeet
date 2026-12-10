'use client';

import { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import Link from 'next/link';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  MapPin, Navigation, RefreshCw, Star, Users,
  CheckCircle2, Info, X, ArrowRight, Crosshair
} from 'lucide-react';
import {
  TILE_URL_PRIMARY,
  TILE_URL_FALLBACK,
  TILE_ATTRIBUTION,
  INDIA_CENTER,
  escapeHtml,
  extractLatLngFromVenue,
  getVenueStartingPrice,
  getVenueStartingPriceInfo,
  formatPinPrice,
  getGoogleDirectionsUrl,
} from './mapHelpers';

const RADIUS_OPTIONS = [
  { label: 'All Area', value: 0 },
  { label: '5 km', value: 5 },
  { label: '10 km', value: 10 },
  { label: '25 km', value: 25 },
  { label: '50 km', value: 50 },
];

export default function VenueExplorerMap({
  venues = [],
  centerCoords = null, // { lat, lng }
  radiusKm = 0,
  onRadiusChange,
  searchAsMove = false,
  onSearchAsMoveChange,
  onBoundsChange,
  highlightedVenueId = null,
  selectedVenueId: controlledSelectedId = null,
  onSelectVenue,
  onHoverVenue,
  cityLabel = '',
  className = '',
  hideBottomPreview = false,
  totalMatched = null,
  hasMorePins = false,
  onLoadMorePins = null,
  loadingPins = false,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markersLayerRef = useRef(null);
  const userLayerRef = useRef(null);
  const tileFallbackRef = useRef(false);
  const skipNextMoveEndRef = useRef(false);
  const boundsTimerRef = useRef(null);
  const markerByIdRef = useRef(new Map());
  const prevActiveIdsRef = useRef({ sel: null, hov: null });

  const [mapReady, setMapReady] = useState(false);
  const [viewportTick, setViewportTick] = useState(0);
  const [internalSelectedId, setInternalSelectedId] = useState(null);
  const [cityCenter, setCityCenter] = useState(null);

  const activeSelectedId = controlledSelectedId !== null ? controlledSelectedId : internalSelectedId;
  const setActiveSelected = useCallback((id) => {
    setInternalSelectedId(id);
    onSelectVenue?.(id);
  }, [onSelectVenue]);

  const pinnedVenues = useMemo(() => {
    return (venues || [])
      .map((v) => {
        const coords = extractLatLngFromVenue(v);
        if (!coords) return null;
        return { venue: v, coords };
      })
      .filter(Boolean);
  }, [venues]);

  const selectedItem = useMemo(() => {
    if (!activeSelectedId) return null;
    return pinnedVenues.find((p) => String(p.venue._id) === String(activeSelectedId)) || null;
  }, [activeSelectedId, pinnedVenues]);

  // Free city center fallback via Nominatim when no pins exist yet for searched city
  useEffect(() => {
    if (centerCoords || pinnedVenues.length > 0 || !cityLabel) {
      setCityCenter(null);
      return;
    }
    let cancelled = false;
    const controller = new AbortController();
    fetch(
      `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=in&q=${encodeURIComponent(cityLabel)}`,
      { signal: controller.signal }
    )
      .then((r) => r.json())
      .then((rows) => {
        if (cancelled || !Array.isArray(rows) || !rows[0]) return;
        const lat = parseFloat(rows[0].lat);
        const lng = parseFloat(rows[0].lon);
        if (Number.isFinite(lat) && Number.isFinite(lng)) {
          setCityCenter({ lat, lng });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [cityLabel, centerCoords, pinnedVenues.length]);

  // Initialize Leaflet Map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [centerCoords?.lat ?? INDIA_CENTER.lat, centerCoords?.lng ?? INDIA_CENTER.lng],
      zoom: centerCoords ? 12 : INDIA_CENTER.zoom,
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

    map.on('click', () => {
      setActiveSelected(null);
    });

    mapRef.current = map;
    setMapReady(true);

    // Ensure proper size inside modals/drawers
    const t1 = setTimeout(() => map.invalidateSize(), 100);
    const t2 = setTimeout(() => map.invalidateSize(), 350);
    let ro = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        try { map.invalidateSize(); } catch {}
      });
      ro.observe(containerRef.current);
    }

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      if (boundsTimerRef.current) clearTimeout(boundsTimerRef.current);
      if (ro) ro.disconnect();
      map.remove();
      mapRef.current = null;
      markersLayerRef.current = null;
      userLayerRef.current = null;
      setMapReady(false);
    };
  }, []);

  // Track viewport changes for smooth pin clustering + optional "Search as I move map"
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const handleMoveEnd = () => {
      setViewportTick((t) => t + 1);
      if (skipNextMoveEndRef.current) {
        skipNextMoveEndRef.current = false;
        return;
      }
      if (!searchAsMove || !onBoundsChange) return;
      if (boundsTimerRef.current) clearTimeout(boundsTimerRef.current);
      boundsTimerRef.current = setTimeout(() => {
        const b = map.getBounds();
        const c = map.getCenter();
        onBoundsChange({
          neLat: Number(b.getNorthEast().lat.toFixed(6)),
          neLng: Number(b.getNorthEast().lng.toFixed(6)),
          swLat: Number(b.getSouthWest().lat.toFixed(6)),
          swLng: Number(b.getSouthWest().lng.toFixed(6)),
          centerLat: Number(c.lat.toFixed(6)),
          centerLng: Number(c.lng.toFixed(6)),
        });
      }, 350);
    };

    map.on('moveend', handleMoveEnd);
    return () => map.off('moveend', handleMoveEnd);
  }, [searchAsMove, onBoundsChange]);

  const fitMapToData = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    skipNextMoveEndRef.current = true;

    if (centerCoords) {
      const zoom = radiusKm >= 50 ? 9 : radiusKm >= 25 ? 10 : radiusKm >= 10 ? 11 : 12;
      map.flyTo([centerCoords.lat, centerCoords.lng], zoom, { duration: 0.6 });
      return;
    }

    if (pinnedVenues.length === 1) {
      const { coords } = pinnedVenues[0];
      map.flyTo([coords.lat, coords.lng], 13, { duration: 0.6 });
      return;
    }

    if (pinnedVenues.length > 1) {
      const latLngs = pinnedVenues.map(({ coords }) => [coords.lat, coords.lng]);
      map.fitBounds(L.latLngBounds(latLngs), { padding: [45, 45], maxZoom: 14 });
      return;
    }

    if (cityCenter) {
      map.flyTo([cityCenter.lat, cityCenter.lng], 11, { duration: 0.6 });
    }
  }, [centerCoords, radiusKm, pinnedVenues, cityCenter]);

  const prevFitKeyRef = useRef('');

  useEffect(() => {
    if (!mapReady) return;
    const fitKey = `${centerCoords?.lat || ''}:${centerCoords?.lng || ''}:${radiusKm}:${cityLabel}`;
    const shouldFitOnScopeChange = prevFitKeyRef.current !== fitKey;
    if (shouldFitOnScopeChange || (!searchAsMove && pinnedVenues.length > 0 && prevFitKeyRef.current === '')) {
      prevFitKeyRef.current = fitKey;
      fitMapToData();
    }
  }, [mapReady, centerCoords, radiusKm, cityLabel, cityCenter, searchAsMove, pinnedVenues.length, fitMapToData]);

  // Pan smoothly to controlled selected venue
  useEffect(() => {
    if (!mapReady || !controlledSelectedId || !mapRef.current) return;
    const match = pinnedVenues.find((p) => String(p.venue._id) === String(controlledSelectedId));
    if (match) {
      skipNextMoveEndRef.current = true;
      mapRef.current.panTo([match.coords.lat, match.coords.lng], { animate: true });
    }
  }, [mapReady, controlledSelectedId, pinnedVenues]);

  // Render GPS dot + Radius Circle
  useEffect(() => {
    const layer = userLayerRef.current;
    if (!layer || !mapReady) return;
    layer.clearLayers();

    if (!centerCoords) return;

    if (radiusKm > 0) {
      L.circle([centerCoords.lat, centerCoords.lng], {
        radius: radiusKm * 1000,
        color: '#2563EB',
        weight: 2,
        dashArray: '6 4',
        fillColor: '#2563EB',
        fillOpacity: 0.08,
      }).addTo(layer);
    }

    const gpsIcon = L.divIcon({
      className: 'rm-gps-icon',
      html: '<div style="width:16px;height:16px;border-radius:9999px;background:#2563EB;border:3px solid #fff;box-shadow:0 0 0 6px rgba(37,99,235,0.25);"></div>',
      iconSize: [16, 16],
      iconAnchor: [8, 8],
    });
    L.marker([centerCoords.lat, centerCoords.lng], { icon: gpsIcon, interactive: false }).addTo(layer);
  }, [mapReady, centerCoords, radiusKm]);

  // Render Viewport-Culled INR Price Markers or Smart Cluster Bubbles (zero hover rebuilds!)
  useEffect(() => {
    const layer = markersLayerRef.current;
    const map = mapRef.current;
    if (!layer || !map || !mapReady) return;
    layer.clearLayers();
    markerByIdRef.current.clear();

    const bounds = map.getBounds().pad(0.15);
    const zoom = map.getZoom();

    const visiblePins = pinnedVenues.filter(({ coords }) => bounds.contains([coords.lat, coords.lng]));

    const renderIndividualPin = ({ venue, coords }) => {
      const idStr = String(venue._id);
      const isSelected = idStr === String(activeSelectedId);
      const isHovered = idStr === String(highlightedVenueId);
      const active = isSelected || isHovered;
      const priceLabel = escapeHtml(formatPinPrice(getVenueStartingPrice(venue)));
      const dotColor = venue.isVerified ? '#10B981' : '#3B82F6';

      const pillHtml = `
        <div class="rm-pin-pill" style="
          display:inline-flex;align-items:center;gap:5px;
          padding:3px 9px;border-radius:9999px;
          font-size:11px;font-weight:800;white-space:nowrap;
          background:${active ? '#0F172A' : '#FFFFFF'};
          color:${active ? '#FFFFFF' : '#0F172A'};
          border:2px solid ${active ? '#F59F0A' : '#E2E8F0'};
          box-shadow:${active ? '0 8px 20px rgba(15,23,42,0.35)' : '0 2px 6px rgba(15,23,42,0.16)'};
          transform:${active ? 'scale(1.12)' : 'scale(1)'};
          cursor:pointer;
        ">
          <span style="width:7px;height:7px;border-radius:9999px;background:${dotColor};flex-shrink:0;"></span>
          <span>${priceLabel}</span>
        </div>
      `;

      const icon = L.divIcon({
        className: 'rm-price-marker',
        html: pillHtml,
        iconSize: [0, 0],
        iconAnchor: [28, 12],
      });

      const marker = L.marker([coords.lat, coords.lng], {
        icon,
        zIndexOffset: active ? 1000 : 0,
      });

      marker.on('mouseover', () => onHoverVenue?.(venue._id));
      marker.on('mouseout', () => onHoverVenue?.(null));
      marker.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        setActiveSelected(venue._id);
      });

      marker.addTo(layer);
      markerByIdRef.current.set(idStr, marker);
    };

    // Group nearby pins into lightweight cluster bubbles when >60 pins are visible
    if (visiblePins.length > 60 && zoom < 14) {
      const cellDeg = zoom <= 6 ? 1.8 : zoom <= 8 ? 0.55 : zoom <= 10 ? 0.16 : zoom <= 12 ? 0.045 : 0.015;
      const buckets = new Map();
      visiblePins.forEach((item) => {
        const key = `${Math.floor(item.coords.lat / cellDeg)}:${Math.floor(item.coords.lng / cellDeg)}`;
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key).push(item);
      });

      buckets.forEach((items) => {
        if (items.length === 1) {
          renderIndividualPin(items[0]);
          return;
        }
        const avgLat = items.reduce((s, it) => s + it.coords.lat, 0) / items.length;
        const avgLng = items.reduce((s, it) => s + it.coords.lng, 0) / items.length;
        const size = items.length >= 100 ? 42 : items.length >= 20 ? 36 : 32;

        const clusterIcon = L.divIcon({
          className: 'rm-cluster-marker',
          html: `
            <div style="
              width:${size}px;height:${size}px;border-radius:9999px;
              background:#0F172A;color:#FFFFFF;
              border:2.5px solid #F59F0A;
              box-shadow:0 3px 10px rgba(15,23,42,0.28);
              display:flex;align-items:center;justify-content:center;
              font-size:11px;font-weight:800;cursor:pointer;
            ">${items.length}</div>
          `,
          iconSize: [size, size],
          iconAnchor: [size / 2, size / 2],
        });

        const clusterMarker = L.marker([avgLat, avgLng], { icon: clusterIcon, zIndexOffset: 200 });
        clusterMarker.on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          const lats = items.map((it) => [it.coords.lat, it.coords.lng]);
          map.fitBounds(L.latLngBounds(lats), { padding: [50, 50], maxZoom: 15 });
        });
        clusterMarker.addTo(layer);
      });
      return;
    }

    visiblePins.slice(0, 75).forEach(renderIndividualPin);
  }, [mapReady, viewportTick, pinnedVenues, onHoverVenue, setActiveSelected]);

  // O(1) hover & selection styling without tearing down or rebuilding Leaflet markers
  useEffect(() => {
    const applyState = (id, active) => {
      if (!id) return;
      const marker = markerByIdRef.current.get(String(id));
      if (!marker) return;
      marker.setZIndexOffset(active ? 1000 : 0);
      const el = marker.getElement();
      const pill = el?.querySelector('.rm-pin-pill');
      if (!pill) return;
      pill.style.background = active ? '#0F172A' : '#FFFFFF';
      pill.style.color = active ? '#FFFFFF' : '#0F172A';
      pill.style.borderColor = active ? '#F59F0A' : '#E2E8F0';
      pill.style.transform = active ? 'scale(1.12)' : 'scale(1)';
    };

    const prev = prevActiveIdsRef.current;
    if (prev.sel && prev.sel !== activeSelectedId && prev.sel !== highlightedVenueId) applyState(prev.sel, false);
    if (prev.hov && prev.hov !== activeSelectedId && prev.hov !== highlightedVenueId) applyState(prev.hov, false);

    if (activeSelectedId) applyState(activeSelectedId, true);
    if (highlightedVenueId) applyState(highlightedVenueId, true);

    prevActiveIdsRef.current = { sel: activeSelectedId, hov: highlightedVenueId };
  }, [activeSelectedId, highlightedVenueId]);

  const triggerManualAreaSearch = () => {
    const map = mapRef.current;
    if (!map || !onBoundsChange) return;
    const b = map.getBounds();
    const c = map.getCenter();
    onBoundsChange({
      neLat: Number(b.getNorthEast().lat.toFixed(6)),
      neLng: Number(b.getNorthEast().lng.toFixed(6)),
      swLat: Number(b.getSouthWest().lat.toFixed(6)),
      swLng: Number(b.getSouthWest().lng.toFixed(6)),
      centerLat: Number(c.lat.toFixed(6)),
      centerLng: Number(c.lng.toFixed(6)),
    });
  };

  const selectedVenueImg = selectedItem
    ? (() => {
        if (selectedItem.venue.img) return selectedItem.venue.img;
        const img = selectedItem.venue.images?.[0];
        return typeof img === 'string' ? img : img?.url;
      })()
    : null;

  return (
    <div className={`relative w-full h-full overflow-hidden bg-slate-100 dark:bg-slate-900 ${className}`}>
      {/* Top Map Controls */}
      <div className="absolute top-3 left-3 right-14 z-[450] flex flex-wrap items-center gap-2 pointer-events-none">
        {onSearchAsMoveChange && (
          <label className="pointer-events-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 text-xs font-bold text-slate-800 dark:text-slate-100 shadow-md border border-slate-200 dark:border-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(searchAsMove)}
              onChange={(e) => onSearchAsMoveChange?.(e.target.checked)}
              className="rounded text-primary-500 focus:ring-primary-500"
            />
            <span>Search as I move map</span>
          </label>
        )}

        {!searchAsMove && onBoundsChange && (
          <button
            type="button"
            onClick={triggerManualAreaSearch}
            className="pointer-events-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow-md transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            Search This Area
          </button>
        )}

        {centerCoords && onRadiusChange && (
          <div className="pointer-events-auto flex items-center gap-1 bg-white dark:bg-slate-900 rounded-xl px-2 py-1 shadow-md border border-slate-200 dark:border-slate-700 overflow-x-auto max-w-full">
            <Crosshair className="w-3.5 h-3.5 text-blue-600 ml-1 shrink-0" />
            {RADIUS_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => onRadiusChange(opt.value)}
                className={`px-2 py-0.5 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  radiusKm === opt.value
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Bottom Status Badge & Re-center & Chunk Load More */}
      <div className="absolute bottom-3 left-3 z-[450] flex flex-wrap items-center gap-2 pointer-events-none">
        <span className="pointer-events-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 shadow-md border border-slate-200 dark:border-slate-700">
          <MapPin className="w-3.5 h-3.5 text-primary-500" />
          <span>
            {pinnedVenues.length}
            {totalMatched > pinnedVenues.length ? ` of ${totalMatched}` : ''} on map
          </span>
        </span>
        <button
          type="button"
          onClick={fitMapToData}
          className="pointer-events-auto px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 shadow-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          Re-center
        </button>
        {hasMorePins && onLoadMorePins && (
          <button
            type="button"
            disabled={loadingPins}
            onClick={onLoadMorePins}
            className="pointer-events-auto inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-white text-xs font-bold shadow-md cursor-pointer"
          >
            {loadingPins ? 'Loading...' : '+ Load 60 more'}
          </button>
        )}
      </div>

      {/* Leaflet Map Target */}
      <div ref={containerRef} className="w-full h-full min-h-[380px] z-0" />

      {/* Selected Venue Popover Card */}
      {!hideBottomPreview && selectedItem && (
        <div className="absolute bottom-14 left-3 right-3 sm:left-auto sm:right-3 sm:w-80 z-[460] bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden">
          <button
            type="button"
            onClick={() => setActiveSelected(null)}
            className="absolute top-2 right-2 z-10 w-7 h-7 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80 cursor-pointer"
            aria-label="Close preview"
          >
            <X className="w-3.5 h-3.5" />
          </button>

          <div className="relative h-28 sm:h-32 bg-slate-200 dark:bg-slate-800">
            {selectedVenueImg ? (
              <img src={selectedVenueImg} alt={selectedItem.venue.businessName} className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-slate-400 text-xs">No Photo</div>
            )}
            <div className="absolute top-2 left-2">
              {selectedItem.venue.isVerified ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold shadow">
                  <CheckCircle2 className="w-3 h-3" /> Verified
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-600 text-white text-[10px] font-bold shadow">
                  <Info className="w-3 h-3" /> Info
                </span>
              )}
            </div>
          </div>

          <div className="p-3.5 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <h4 className="font-bold text-sm text-slate-900 dark:text-white line-clamp-1">
                {selectedItem.venue.businessName}
              </h4>
              {Number(selectedItem.venue.rating || 0) > 0 ? (
                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[11px] font-bold shrink-0">
                  {Number(selectedItem.venue.rating).toFixed(1)}
                  <Star className="w-2.5 h-2.5 fill-current" />
                </span>
              ) : (
                <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-semibold shrink-0">
                  New
                </span>
              )}
            </div>

            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span className="truncate">
                {[selectedItem.venue.location?.area, selectedItem.venue.location?.city].filter(Boolean).join(', ')}
              </span>
              {selectedItem.venue.distanceKm !== null && selectedItem.venue.distanceKm !== undefined && (
                <span className="font-semibold text-blue-600 dark:text-blue-400 shrink-0 ml-2">
                  {selectedItem.venue.distanceKm} km
                </span>
              )}
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
              <div>
                {(() => {
                  const pInfo = getVenueStartingPriceInfo(selectedItem.venue);
                  return (
                    <>
                      <span className="text-base font-extrabold text-slate-900 dark:text-white">
                        {pInfo.amount > 0 ? pInfo.formatted : 'View'}
                      </span>
                      {pInfo.label && (
                        <span className="text-[11px] text-slate-500 ml-1">
                          {pInfo.label}
                        </span>
                      )}
                    </>
                  );
                })()}
                {selectedItem.venue.capacity && (
                  <p className="text-[11px] text-slate-400 flex items-center gap-1">
                    <Users className="w-3 h-3" /> {selectedItem.venue.capacity} Pax
                  </p>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                {getGoogleDirectionsUrl(selectedItem.venue) && (
                  <a
                    href={getGoogleDirectionsUrl(selectedItem.venue)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    title="Get Directions"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                  </a>
                )}
                <Link
                  href={`/venues/${selectedItem.venue.sku || selectedItem.venue._id}`}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-primary-500 hover:bg-primary-600 text-white text-xs font-bold shadow-sm transition-colors"
                >
                  View <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
