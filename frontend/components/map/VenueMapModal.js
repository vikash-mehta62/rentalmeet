'use client';

import { useState, useEffect, useMemo, useCallback, memo } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  X, MapPin, Navigation, Star, Users, CheckCircle2, Info, ArrowRight,
  Crosshair, Building2, Layers, Search, SlidersHorizontal, RotateCcw
} from 'lucide-react';
import {
  extractLatLngFromVenue,
  getVenueStartingPriceInfo,
  getGoogleDirectionsUrl,
} from './mapHelpers';
import { parseVenueTypes, DEFAULT_CATEGORY_ITEMS } from '@/lib/venueCategories';

const VenueExplorerMap = dynamic(() => import('./VenueExplorerMap'), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full flex items-center justify-center bg-slate-100 dark:bg-slate-900 text-xs font-semibold text-slate-500">
      Loading Map Explorer...
    </div>
  ),
});

const QUICK_MAP_CITIES = ['Bhopal', 'Indore', 'Jabalpur', 'Gwalior', 'Jaipur', 'Delhi', 'Mumbai', 'Bengaluru'];

const CAPACITY_OPTIONS = [
  { label: 'Any Capacity', value: '' },
  { label: '10-25 persons', value: '10-25' },
  { label: '25-50 persons', value: '25-50' },
  { label: '50-100 persons', value: '50-100' },
  { label: '100-200 persons', value: '100-200' },
  { label: '200-500 persons', value: '200-500' },
  { label: '500+ persons', value: '500' },
];

const DesktopVenueRow = memo(function DesktopVenueRow({ v, isSelected, onSelect, onHover, selectedType = '' }) {
  const img = v.img || (typeof v.images?.[0] === 'string' ? v.images[0] : v.images?.[0]?.url);
  const coords = extractLatLngFromVenue(v);
  const { primary, extraCount } = parseVenueTypes(v, selectedType);
  const priceInfo = getVenueStartingPriceInfo(v);

  return (
    <div
      onMouseEnter={() => onHover(v._id)}
      onMouseLeave={() => onHover(null)}
      onClick={() => {
        if (coords) onSelect(v._id);
      }}
      className={`group flex gap-3 p-2.5 rounded-2xl bg-white dark:bg-slate-900 border transition-colors cursor-pointer ${
        isSelected
          ? 'border-primary-500 ring-2 ring-primary-500/20 shadow-md'
          : 'border-slate-200/80 dark:border-slate-800 hover:border-primary-400 hover:shadow-sm'
      }`}
    >
      <div className="relative w-24 h-24 rounded-xl overflow-hidden bg-slate-200 dark:bg-slate-800 shrink-0">
        {img ? (
          <img src={img} alt={v.businessName} loading="lazy" decoding="async" className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-[10px] text-slate-400">No Photo</div>
        )}
        <div className="absolute top-1.5 left-1.5">
          {v.isVerified ? (
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-bold">
              <CheckCircle2 className="w-2.5 h-2.5" /> Verified
            </span>
          ) : (
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-blue-600 text-white text-[9px] font-bold">
              <Info className="w-2.5 h-2.5" /> Info
            </span>
          )}
        </div>
      </div>

      <div className="flex-1 min-w-0 flex flex-col justify-between">
        <div>
          <div className="flex items-start justify-between gap-1.5">
            <h4 className="font-serif font-bold text-sm text-slate-900 dark:text-white line-clamp-1">
              {v.businessName}
            </h4>
            {Number(v.rating || 0) > 0 ? (
              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold shrink-0">
                {Number(v.rating).toFixed(1)}
                <Star className="w-2.5 h-2.5 fill-current" />
              </span>
            ) : (
              <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-semibold shrink-0">
                New
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 mt-1">
            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 truncate max-w-[140px]">
              {primary}
            </span>
            {extraCount > 0 && (
              <span className="text-[10px] font-bold text-slate-500">+{extraCount}</span>
            )}
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-1">
            {[v.location?.area, v.location?.city].filter(Boolean).join(', ')}
            {v.distanceKm !== null && v.distanceKm !== undefined ? ` • ${v.distanceKm} km` : ''}
          </p>
        </div>

        <div className="flex items-center justify-between pt-1.5 mt-1 border-t border-slate-100 dark:border-slate-800">
          <div>
            <span className="text-sm font-extrabold text-slate-900 dark:text-white">
              {priceInfo.amount > 0 ? priceInfo.formatted : 'View'}
            </span>
            {priceInfo.label && (
              <span className="text-[10px] text-slate-400 ml-0.5">
                {priceInfo.label}
              </span>
            )}
          </div>

          <Link
            href={`/venues/${v.sku || v._id}`}
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-primary-500 hover:bg-primary-600 text-white text-[11px] font-bold"
          >
            Book <ArrowRight className="w-3 h-3" />
          </Link>
        </div>
      </div>
    </div>
  );
});

export default function VenueMapModal({
  open = false,
  onClose,
  categories = null,
  initialCategory = '',
  initialCity = '',
  initialSearch = '',
  initialFoodType = '',
  initialCapacity = '',
  initialDate = '',
  initialSort = 'recommended',
  initialCoords = null,
}) {
  // Completely isolated local map states (never mutates outer /venues page!)
  const [mapCategory, setMapCategory] = useState('');
  const [mapCityInput, setMapCityInput] = useState('');
  const [mapCity, setMapCity] = useState('');
  const [mapSearchInput, setMapSearchInput] = useState('');
  const [mapSearch, setMapSearch] = useState('');
  const [mapFoodType, setMapFoodType] = useState('');
  const [mapCapacity, setMapCapacity] = useState('');
  const [mapDate, setMapDate] = useState('');
  const [mapSort, setMapSort] = useState('recommended');
  const [mapUserCoords, setMapUserCoords] = useState(null);
  const [mapRadiusKm, setMapRadiusKm] = useState(0);
  const [searchAsMove, setSearchAsMove] = useState(true);
  const [mapBounds, setMapBounds] = useState(null);
  const [showMobileFilters, setShowMobileFilters] = useState(false);

  const [venues, setVenues] = useState([]);
  const [mapTotal, setMapTotal] = useState(0);
  const [mapPage, setMapPage] = useState(1);
  const [mapHasMore, setMapHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const [selectedVenueId, setSelectedVenueId] = useState(null);
  const [highlightedVenueId, setHighlightedVenueId] = useState(null);
  const [listLimit, setListLimit] = useState(30);

  // Sync initial snapshot ONLY when modal transitions to open
  useEffect(() => {
    if (!open) return;
    setMapCategory(initialCategory || '');
    setMapCityInput(initialCity || '');
    setMapCity(initialCity || '');
    setMapSearchInput(initialSearch || '');
    setMapSearch(initialSearch || '');
    setMapFoodType(initialFoodType || '');
    setMapCapacity(initialCapacity || '');
    setMapDate(initialDate || '');
    setMapSort(initialSort || 'recommended');
    setMapUserCoords(initialCoords || null);
    setMapRadiusKm(initialCoords && !initialCity ? 25 : 0);
    setSearchAsMove(true);
    setMapBounds(null);
    setSelectedVenueId(null);
    setHighlightedVenueId(null);
    setListLimit(30);
    setShowMobileFilters(false);
  }, [open]);

  // Debounce city & search inputs inside modal
  useEffect(() => {
    if (mapCityInput === mapCity) return;
    const t = setTimeout(() => {
      setMapCity(mapCityInput.trim());
      if (mapCityInput.trim()) setMapRadiusKm(0);
      setMapBounds(null);
    }, 350);
    return () => clearTimeout(t);
  }, [mapCityInput, mapCity]);

  useEffect(() => {
    if (mapSearchInput === mapSearch) return;
    const t = setTimeout(() => {
      setMapSearch(mapSearchInput.trim());
      setMapBounds(null);
    }, 350);
    return () => clearTimeout(t);
  }, [mapSearchInput, mapSearch]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);

  const handleUseMyGps = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setMapUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setMapCityInput('');
        setMapCity('');
        setMapRadiusKm(25);
        setMapBounds(null);
        setMapSort('nearest');
      },
      () => {}
    );
  }, []);

  const buildMapParams = useCallback(() => {
    const params = new URLSearchParams();
    if (mapCategory) params.set('venueType', mapCategory);
    if (mapCity) params.set('city', mapCity);
    if (mapSearch) params.set('search', mapSearch);
    if (mapFoodType) params.set('foodType', mapFoodType);
    if (mapCapacity) params.set('capacity', mapCapacity);
    if (mapDate) params.set('date', mapDate);
    if (mapSort) params.set('sort', mapSort);
    if (mapUserCoords?.lat && mapUserCoords?.lng) {
      params.set('lat', String(mapUserCoords.lat));
      params.set('lng', String(mapUserCoords.lng));
      if (mapRadiusKm > 0) params.set('radiusKm', String(mapRadiusKm));
    }
    if (searchAsMove && mapBounds) {
      params.set('neLat', String(mapBounds.neLat));
      params.set('neLng', String(mapBounds.neLng));
      params.set('swLat', String(mapBounds.swLat));
      params.set('swLng', String(mapBounds.swLng));
    }
    return params;
  }, [mapCategory, mapCity, mapSearch, mapFoodType, mapCapacity, mapDate, mapSort, mapUserCoords, mapRadiusKm, searchAsMove, mapBounds]);

  // Fetch chunk (60 pins max) ONLY when modal is open AND Venue Type is selected
  useEffect(() => {
    if (!open || !mapCategory) {
      if (!mapCategory) {
        setVenues([]);
        setMapTotal(0);
        setMapHasMore(false);
        setMapPage(1);
      }
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    const params = buildMapParams();
    params.set('page', '1');
    params.set('limit', '60');

    fetch(`${process.env.NEXT_PUBLIC_API_URL}/venues/map-pins?${params}`, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.success && Array.isArray(data.venues)) {
          setVenues(data.venues);
          setMapTotal(data.total || data.venues.length);
          setMapHasMore(Boolean(data.hasMore));
          setMapPage(1);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [open, mapCategory, buildMapParams]);

  const handleLoadMorePins = useCallback(() => {
    if (!open || !mapCategory || !mapHasMore || loadingMore) return;
    const nextPage = mapPage + 1;
    setLoadingMore(true);
    const params = buildMapParams();
    params.set('page', String(nextPage));
    params.set('limit', '60');

    fetch(`${process.env.NEXT_PUBLIC_API_URL}/venues/map-pins?${params}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.success && Array.isArray(data.venues)) {
          setVenues((prev) => {
            const seen = new Set(prev.map((v) => String(v._id)));
            const fresh = data.venues.filter((v) => !seen.has(String(v._id)));
            return [...prev, ...fresh];
          });
          setMapTotal(data.total || 0);
          setMapHasMore(Boolean(data.hasMore));
          setMapPage(nextPage);
        }
      })
      .catch(() => {})
      .finally(() => setLoadingMore(false));
  }, [open, mapCategory, mapHasMore, loadingMore, mapPage, buildMapParams]);

  const pinnedCount = useMemo(
    () => venues.filter((v) => extractLatLngFromVenue(v)).length,
    [venues]
  );

  const categoryOptions = useMemo(
    () => (Array.isArray(categories) && categories.length > 0 ? categories : []),
    [categories]
  );

  if (!open) return null;

  const hasCategoryScope = Boolean(mapCategory);
  const locationLabel = mapCity || (mapRadiusKm > 0 && mapUserCoords ? `Near Me (${mapRadiusKm} km)` : '');

  return (
    <div className="fixed inset-0 z-[130] bg-black/70 flex items-center justify-center sm:p-4 lg:p-6">
      <div className="relative w-full h-full sm:h-[92vh] sm:max-w-[1400px] bg-white dark:bg-slate-950 sm:rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden">
        {/* Popup Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 py-3 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-amber-100 dark:bg-amber-950/50 text-amber-600 flex items-center justify-center shrink-0">
              <MapPin className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-serif text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate">
                Explore Venues on Map
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {!hasCategoryScope
                  ? 'Select Location & Venue Type to load map pins'
                  : loading
                  ? `Loading ${mapCategory}${locationLabel ? ` in ${locationLabel}` : ''}...`
                  : `${mapCategory}${locationLabel ? ` • ${locationLabel}` : ''} • Showing ${pinnedCount} of ${mapTotal || venues.length} venues`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {hasCategoryScope && (
              <button
                type="button"
                onClick={() => setShowMobileFilters((s) => !s)}
                className="lg:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-amber-500" />
                Filters
              </button>
            )}

            <button
              type="button"
              onClick={handleUseMyGps}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                mapUserCoords && mapRadiusKm > 0
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
              }`}
            >
              <Crosshair className="w-3.5 h-3.5 text-primary-500" />
              <span className="hidden sm:inline">{mapUserCoords && mapRadiusKm > 0 ? `GPS (${mapRadiusKm} km)` : 'Use My GPS'}</span>
              <span className="sm:hidden">{mapUserCoords && mapRadiusKm > 0 ? 'GPS On' : 'Near Me'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
              aria-label="Close Map Explorer"
            >
              <X className="w-4 h-4" />
              <span className="hidden sm:inline">Close</span>
            </button>
          </div>
        </div>

        {/* Independent Map Filters + Category Strip (inside popup only!) */}
        {hasCategoryScope && (
          <div className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 shrink-0">
            {/* Row 1: Category Switcher */}
            <div className="flex items-center gap-1.5 px-4 sm:px-6 py-2 overflow-x-auto scrollbar-none">
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 shrink-0 mr-1">
                <Layers className="w-3.5 h-3.5 text-amber-500" />
                Type:
              </span>
              {categoryOptions.map((cat) => {
                const active = mapCategory.toLowerCase() === cat.id.toLowerCase();
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setMapBounds(null);
                      setMapCategory(cat.id);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                      active
                        ? 'bg-slate-900 text-white dark:bg-amber-500 dark:text-slate-950'
                        : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-amber-400'
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>

            {/* Row 2: Dedicated Map Search, City, Food, Capacity, Sort Filters */}
            <div className={`${showMobileFilters ? 'grid' : 'hidden lg:grid'} grid-cols-2 lg:grid-cols-6 gap-2 px-4 sm:px-6 pb-2.5 pt-0.5`}>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={mapSearchInput}
                  onChange={(e) => setMapSearchInput(e.target.value)}
                  placeholder="Venue or area..."
                  className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-100 outline-none focus:border-amber-500"
                />
              </div>

              <div className="relative">
                <MapPin className="w-3.5 h-3.5 text-amber-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={mapCityInput}
                  onChange={(e) => setMapCityInput(e.target.value)}
                  placeholder="Filter by city..."
                  className="w-full pl-8 pr-6 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-100 outline-none focus:border-amber-500"
                />
                {mapCityInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setMapCityInput('');
                      setMapCity('');
                      setMapBounds(null);
                    }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              <select
                value={mapFoodType}
                onChange={(e) => {
                  setMapFoodType(e.target.value);
                  setMapBounds(null);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 outline-none cursor-pointer"
              >
                <option value="">All Food Types</option>
                <option value="Veg">Veg Only</option>
                <option value="Non-Veg">Non-Veg</option>
                <option value="Both">Veg &amp; Non-Veg</option>
              </select>

              <select
                value={mapCapacity}
                onChange={(e) => {
                  setMapCapacity(e.target.value);
                  setMapBounds(null);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 outline-none cursor-pointer"
              >
                {CAPACITY_OPTIONS.map((opt) => (
                  <option key={opt.label} value={opt.value}>{opt.label}</option>
                ))}
              </select>

              <select
                value={mapSort}
                onChange={(e) => setMapSort(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 outline-none cursor-pointer"
              >
                <option value="recommended">Recommended</option>
                <option value="nearest">Nearest First</option>
                <option value="rating">Top Rated</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
              </select>

              <button
                type="button"
                onClick={() => {
                  setMapCategory('');
                  setMapBounds(null);
                }}
                className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" /> Change Location/Type
              </button>
            </div>
          </div>
        )}

        {/* Popup Main Body: Require Venue Type + Location Gate OR Split Map View */}
        {!hasCategoryScope ? (
          <div className="flex-1 overflow-y-auto p-4 sm:p-8 flex items-center justify-center bg-slate-50 dark:bg-slate-950">
            <div className="w-full max-w-3xl bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xl p-5 sm:p-7 space-y-5">
              <div className="text-center space-y-1">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 text-xs font-bold">
                  <MapPin className="w-3.5 h-3.5" /> Fast Chunked Map Explorer
                </span>
                <h3 className="font-serif text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
                  Select Location &amp; Venue Type
                </h3>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-lg mx-auto">
                  Choose your city or current GPS location and select a venue category to load fast map pins cleanly.
                </p>
              </div>

              {/* Step 1: Location Selection (City input + Current GPS + Quick Cities) */}
              <div className="space-y-3 p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    1. Choose Location / Current GPS
                  </span>
                  <button
                    type="button"
                    onClick={handleUseMyGps}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer border transition-colors ${
                      mapUserCoords && mapRadiusKm > 0
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:border-emerald-500'
                    }`}
                  >
                    <Crosshair className="w-3.5 h-3.5" />
                    {mapUserCoords && mapRadiusKm > 0
                      ? `Current Location Active (${mapRadiusKm} km)`
                      : 'Use My Current Location'}
                  </button>
                </div>

                <div className="relative">
                  <MapPin className="w-4 h-4 text-amber-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={mapCityInput}
                    onChange={(e) => {
                      setMapCityInput(e.target.value);
                      if (e.target.value.trim()) setMapRadiusKm(0);
                    }}
                    placeholder="Type city name (e.g. Bhopal, Indore, Jaipur, Delhi)..."
                    className="w-full pl-9 pr-8 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm text-slate-800 dark:text-slate-100 outline-none focus:border-amber-500"
                  />
                  {mapCityInput && (
                    <button
                      type="button"
                      onClick={() => {
                        setMapCityInput('');
                        setMapCity('');
                      }}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {QUICK_MAP_CITIES.map((city) => {
                    const active = mapCity.toLowerCase() === city.toLowerCase();
                    return (
                      <button
                        key={city}
                        type="button"
                        onClick={() => {
                          const next = active ? '' : city;
                          setMapCityInput(next);
                          setMapCity(next);
                          if (next) setMapRadiusKm(0);
                        }}
                        className={`px-3 py-1 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                          active
                            ? 'bg-blue-600 text-white'
                            : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-blue-400'
                        }`}
                      >
                        {city}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Step 2: Select Venue Type (Uses c.id, c.label, c.icon!) */}
              <div className="space-y-2.5">
                <span className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                  2. Select Venue Type to Open Map
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                  {categoryOptions.map((cat) => {
                    const IconComp = cat.icon || Building2;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => {
                          setMapBounds(null);
                          setMapCategory(cat.id);
                        }}
                        className="flex items-center gap-2.5 p-3 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-amber-500 hover:bg-amber-50/50 dark:hover:bg-amber-950/30 text-left transition-all cursor-pointer group"
                      >
                        <span
                          className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-transform group-hover:scale-105"
                          style={{ backgroundColor: cat.bg, color: cat.iconColor }}
                        >
                          <IconComp className="w-4 h-4" />
                        </span>
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-100 line-clamp-2">
                          {cat.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex flex-col lg:flex-row relative">
            {/* Desktop Left List */}
            <div className="hidden lg:flex lg:w-[390px] xl:w-[420px] flex-col border-r border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 overflow-y-auto p-3 space-y-2.5 shrink-0">
              {loading && venues.length === 0 ? (
                <div className="py-16 text-center text-xs font-semibold text-slate-500">
                  Loading venues in this area...
                </div>
              ) : venues.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-center px-4">
                  <Building2 className="w-10 h-10 text-slate-300 mb-2" />
                  <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">No {mapCategory} found here</p>
                  <p className="text-xs text-slate-400 mt-1">Zoom out, switch city, or expand radius to see more venues.</p>
                </div>
              ) : (
                <>
                  {venues.slice(0, listLimit).map((v) => (
                    <DesktopVenueRow
                      key={v._id}
                      v={v}
                      isSelected={String(v._id) === String(selectedVenueId)}
                      onSelect={setSelectedVenueId}
                      onHover={setHighlightedVenueId}
                      selectedType={mapCategory}
                    />
                  ))}
                  {venues.length > listLimit && (
                    <button
                      type="button"
                      onClick={() => setListLimit((n) => n + 30)}
                      className="w-full py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 cursor-pointer"
                    >
                      Show more in list ({venues.length - listLimit} more)
                    </button>
                  )}
                  {mapHasMore && (
                    <button
                      type="button"
                      disabled={loadingMore}
                      onClick={handleLoadMorePins}
                      className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
                    >
                      {loadingMore ? 'Loading next chunk...' : `Load next 60 pins (${mapTotal - venues.length} remaining)`}
                    </button>
                  )}
                </>
              )}
            </div>

            {/* Right Map (Full width on Mobile, Flex-1 on Desktop) */}
            <div className="flex-1 min-h-0 relative">
              <VenueExplorerMap
                venues={venues}
                centerCoords={mapUserCoords}
                radiusKm={mapRadiusKm}
                onRadiusChange={(r) => {
                  setMapBounds(null);
                  setMapRadiusKm(r);
                }}
                searchAsMove={searchAsMove}
                onSearchAsMoveChange={(checked) => {
                  setSearchAsMove(checked);
                  if (!checked) setMapBounds(null);
                }}
                onBoundsChange={(b) => setMapBounds(b)}
                highlightedVenueId={highlightedVenueId}
                selectedVenueId={selectedVenueId}
                onSelectVenue={setSelectedVenueId}
                onHoverVenue={setHighlightedVenueId}
                cityLabel={mapCity || mapSearch}
                totalMatched={mapTotal}
                hasMorePins={mapHasMore}
                onLoadMorePins={handleLoadMorePins}
                loadingPins={loadingMore}
                className="h-full"
              />
            </div>

            {/* Mobile Bottom Horizontal Swipeable Cards Carousel */}
            {venues.length > 0 && (
              <div className="lg:hidden absolute bottom-12 left-0 right-0 z-[470] px-3 pointer-events-none">
                <div className="flex gap-2.5 overflow-x-auto pb-2 snap-x snap-mandatory scrollbar-none pointer-events-auto">
                  {venues.slice(0, 20).map((v) => {
                    const img = v.img || (typeof v.images?.[0] === 'string' ? v.images[0] : v.images?.[0]?.url);
                    const priceInfo = getVenueStartingPriceInfo(v);
                    const isSel = String(v._id) === String(selectedVenueId);
                    const dirUrl = getGoogleDirectionsUrl(v);
                    return (
                      <div
                        key={v._id}
                        onClick={() => extractLatLngFromVenue(v) && setSelectedVenueId(v._id)}
                        className={`snap-center shrink-0 w-[285px] bg-white dark:bg-slate-900 rounded-2xl p-2.5 shadow-xl border flex gap-2.5 transition-all ${
                          isSel ? 'border-primary-500 ring-2 ring-primary-500/30' : 'border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        <div className="relative w-20 h-20 rounded-xl overflow-hidden bg-slate-200 shrink-0">
                          {img && <img src={img} alt={v.businessName} loading="lazy" decoding="async" className="w-full h-full object-cover" />}
                          <span className={`absolute top-1 left-1 px-1.5 py-0.5 rounded text-[8px] font-bold text-white ${v.isVerified ? 'bg-emerald-600' : 'bg-blue-600'}`}>
                            {v.isVerified ? 'Verified' : 'Info'}
                          </span>
                        </div>
                        <div className="flex-1 min-w-0 flex flex-col justify-between">
                          <div>
                            <h4 className="font-bold text-xs text-slate-900 dark:text-white truncate">{v.businessName}</h4>
                            <p className="text-[10px] text-slate-500 truncate">
                              {[v.location?.area, v.location?.city].filter(Boolean).join(', ')}
                            </p>
                            {v.capacity && (
                              <p className="text-[10px] text-slate-400 flex items-center gap-1 mt-0.5">
                                <Users className="w-2.5 h-2.5" /> {v.capacity} Pax
                              </p>
                            )}
                          </div>
                          <div className="flex items-center justify-between gap-1 pt-1">
                            <div className="truncate">
                              <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                                {priceInfo.amount > 0 ? priceInfo.formatted : 'View'}
                              </span>
                              {priceInfo.label && (
                                <span className="text-[9px] text-slate-400 ml-0.5">{priceInfo.label}</span>
                              )}
                            </div>
                            <div className="flex items-center gap-1">
                              {dirUrl && (
                                <a
                                  href={dirUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600"
                                >
                                  <Navigation className="w-3 h-3" />
                                </a>
                              )}
                              <Link
                                href={`/venues/${v.sku || v._id}`}
                                onClick={(e) => e.stopPropagation()}
                                className="px-2.5 py-1 rounded-lg bg-primary-500 text-white text-[10px] font-bold"
                              >
                                View
                              </Link>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
