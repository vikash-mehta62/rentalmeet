'use client';

import { useState, useEffect, useRef, useCallback, Suspense } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Search, Filter, MapPin, Users, Star, X,
  Building2, Monitor, Landmark, BedDouble, UtensilsCrossed,
  School, PartyPopper, GraduationCap, Leaf, Laptop, BookOpen,
  Home, Flower2, TreePine, Coffee, Projector, AlertCircle, Utensils, Car,
  SlidersHorizontal, Calendar, Heart, Share2, ShieldCheck, Info, Check, CheckCircle2,
  Briefcase, Presentation, Sparkles, Wifi, ArrowRight, RotateCcw, Loader2, Map as MapIcon
} from 'lucide-react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import CityAutocomplete from '@/components/CityAutocomplete';
import { getVenueStartingPrice, isVenueVerified, calculateProfileCompletion } from '@/lib/venuePricing';
import { DEFAULT_CATEGORY_ITEMS, formatVenueCategoryItems, parseVenueTypes } from '@/lib/venueCategories';
import { useFavorites, toggleVenueFavorite } from '@/lib/favorites';
import { shareItem } from '@/lib/share';
import OptimizedImage from '@/components/common/OptimizedImage';
import { VenueTrustBadges, VenueCardAmenitiesRow } from '@/components/common/VenueTrustBadges';

const VenueMapModal = dynamic(() => import('@/components/map/VenueMapModal'), {
  ssr: false,
});

const LIMIT = 16;
const DEBOUNCE_MS = 350;


const FOOD_TYPE_OPTIONS = [
  { label: 'All Food Types', value: '' },
  { label: 'Veg', value: 'Veg' },
  { label: 'Non-Veg', value: 'Non-Veg' },
  { label: 'Both', value: 'Both' },
];

function getVenueFoodType(venue) {
  return venue?.foodType || 'Veg';
}

function getFoodTypeIcon(foodType) {
  if (foodType === 'Veg') return Leaf;
  if (foodType === 'Non Veg' || foodType === 'Non-Veg') return UtensilsCrossed;
  return Utensils;
}



// ── Card Skeleton ──────────────────────────────────────────────────────────
function VenueCardSkeleton() {
  return (
    <div className="flex h-full flex-col overflow-hidden rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm animate-pulse">
      <div className="aspect-[16/10] w-full bg-slate-200 dark:bg-slate-800" />
      <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 dark:bg-slate-800/40">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="h-10 bg-slate-200 dark:bg-slate-700 rounded" />
        ))}
      </div>
      <div className="flex flex-1 flex-col p-4 space-y-3">
        <div className="h-5 bg-slate-200 dark:bg-slate-800 rounded w-3/4" />
        <div className="h-3.5 bg-slate-200 dark:bg-slate-800 rounded w-1/2" />
        <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded w-1/3" />
        <div className="grid grid-cols-2 gap-2 pt-2">
          <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded" />
          <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded" />
        </div>
        <div className="pt-4 mt-auto border-t border-slate-100 dark:border-slate-800 flex justify-between items-center">
          <div className="h-6 bg-slate-200 dark:bg-slate-800 rounded w-24" />
          <div className="flex gap-2">
            <div className="h-8 bg-slate-200 dark:bg-slate-800 rounded w-16" />
            <div className="h-8 bg-slate-200 dark:bg-slate-800 rounded w-16" />
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Modern Venue Card Component ────────────────────────────────────────────
function VenueCard({ venue, isFavorite, onToggleFavorite, selectedType = '' }) {
  const images = (venue.images || [])
    .map(img => (typeof img === 'string' ? img : img?.url))
    .filter(Boolean);

  const mainImage = images[0] || '/her-img2.jpg';

  const foodType = getVenueFoodType(venue);
  const FoodIcon = getFoodTypeIcon(foodType);
  const startingPrice = getVenueStartingPrice(venue);
  const currentPrice = startingPrice.amount;
  const verified = isVenueVerified(venue);
  const { primary: primaryVenueType, extraCount: extraVenueTypesCount, list: allVenueTypes } = parseVenueTypes(venue, selectedType);

  const venueLink = `/venues/${venue.sku || venue._id}`;
  const numericRating = Number(venue.rating || 0);
  const reviewsCount = Number(venue.reviewCount || 0);
  const hasRealRating = numericRating > 0;
  const ratingLabel = numericRating >= 4.5
    ? 'Excellent'
    : numericRating >= 4.0
    ? 'Very Good'
    : numericRating >= 3.0
    ? 'Good'
    : 'Rated';

  // Strikethrough pricing estimate
  const crossedPrice = currentPrice > 0 ? Math.round(currentPrice * 1.25) : 0;

  return (
    <div className="group flex h-full flex-col overflow-hidden rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm transition-all duration-300 hover:shadow-xl hover:-translate-y-1">
      {/* 16:10 Main Image Container */}
      <div className="relative aspect-[16/10] overflow-hidden bg-slate-100 dark:bg-slate-800">
        <Link href={venueLink} className="block absolute inset-0">
          <OptimizedImage
            src={mainImage}
            alt={venue.businessName}
            fill
            quality={65}
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
            className="h-full w-full cursor-pointer object-cover transition-transform duration-500 group-hover:scale-105"
          />
        </Link>

        {/* Top-Left Badges (Justdial-style Trusted & Verified) */}
        <div className="absolute left-3 top-3 z-10">
          <VenueTrustBadges venue={venue} verified={verified} showInfoFallback size="sm" />
        </div>

        {/* Top-Right Action Buttons: Share & Favorite */}
        <div className="absolute right-3 top-3 z-10 flex items-center gap-1.5">
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              const url = typeof window !== 'undefined' ? `${window.location.origin}/venues/${venue.sku || venue._id}` : '';
              shareItem({
                title: venue.businessName,
                text: `Check out ${venue.businessName} on RentalMeet!`,
                url
              });
            }}
            className="h-8 w-8 rounded-full shadow-md flex items-center justify-center transition-all active:scale-95 cursor-pointer bg-white/85 dark:bg-slate-900/85 text-slate-600 dark:text-slate-300 hover:text-primary-600 backdrop-blur-xs"
            aria-label="Share Venue"
            title="Share Venue"
          >
            <Share2 className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onToggleFavorite(venue);
            }}
            className={`h-8 w-8 rounded-full shadow-md flex items-center justify-center transition-all active:scale-95 cursor-pointer ${
              isFavorite
                ? 'bg-red-50 text-red-500'
                : 'bg-white/85 dark:bg-slate-900/85 text-slate-600 dark:text-slate-300 hover:text-red-500 backdrop-blur-xs'
            }`}
            aria-label="Toggle Favorite"
            title="Toggle Favorite"
          >
            <Heart className={`h-4 w-4 ${isFavorite ? 'fill-current' : ''}`} />
          </button>
        </div>
      </div>

      {/* Card Body */}
      <div className="flex flex-1 flex-col p-4 sm:p-5">
        {/* 1. Venue Name First */}
        <div className="mb-1.5 flex items-start justify-between gap-2">
          <Link href={venueLink}>
            <h3 className="line-clamp-1 font-serif text-base sm:text-lg font-bold leading-snug text-slate-900 dark:text-white transition-colors hover:text-primary-600">
              {venue.businessName}
            </h3>
          </Link>
        </div>

        {/* 2. Venue Type (+N more badge if multiple) */}
        <div className="mb-2 flex flex-wrap items-center gap-1.5" title={allVenueTypes.join(', ')}>
          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/50 text-[11px] font-semibold">
            {primaryVenueType}
          </span>
          {extraVenueTypesCount > 0 && (
            <span
              title={allVenueTypes.join(', ')}
              className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10px] font-bold"
            >
              +{extraVenueTypesCount} more
            </span>
          )}
        </div>

        {/* Location */}
        <div className="mb-2.5 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
          <MapPin className="h-3.5 w-3.5 flex-shrink-0 text-primary-500" />
          <span className="line-clamp-1">
            {[venue.location?.area, venue.location?.city].filter(Boolean).join(', ') || 'Location unavailable'}
          </span>
        </div>

        {/* Rating Row */}
        <div className="mb-3.5 flex items-center gap-2 min-h-[20px]">
          {hasRealRating ? (
            <>
              <span className="flex h-5 items-center gap-1 rounded-sm border-none bg-green-600 px-1.5 text-white text-[11px] font-bold">
                <span>{numericRating.toFixed(1)}</span>
                <Star className="h-2.5 w-2.5 fill-current" />
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {reviewsCount > 0 ? `(${reviewsCount} ${reviewsCount === 1 ? 'Rating' : 'Ratings'}) • ` : ''}{ratingLabel}
              </span>
            </>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-sm bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              <Star className="h-3 w-3 text-amber-500" /> No reviews yet
            </span>
          )}
        </div>

        {/* Key Features (2x2 Grid) + Homepage-Style Amenities Icons & "+N more" */}
        <div className="mb-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs text-slate-600 dark:text-slate-300">
          <div className="flex items-center gap-1.5 truncate">
            <Users className="h-3.5 w-3.5 text-primary-500 flex-shrink-0" />
            <span className="truncate">{venue.capacity ? `${venue.capacity} Pax` : 'Flexible Capacity'}</span>
          </div>
          <div className="flex items-center gap-1.5 truncate">
            <FoodIcon className="h-3.5 w-3.5 text-primary-500 flex-shrink-0" />
            <span className="truncate">{foodType}</span>
          </div>
          <div className="flex items-center gap-1.5 truncate">
            <Wifi className="h-3.5 w-3.5 text-primary-500 flex-shrink-0" />
            <span className="truncate">Free Wifi</span>
          </div>
          <div className="flex items-center gap-1.5 truncate">
            {venue.location?.parkingDetails?.type && venue.location.parkingDetails.type !== 'None' ? (
              <>
                <Car className="h-3.5 w-3.5 text-primary-500 flex-shrink-0" />
                <span className="truncate">{venue.location.parkingDetails.type} Parking</span>
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5 text-primary-500 flex-shrink-0" />
                <span className="truncate">AC &amp; Amenities</span>
              </>
            )}
          </div>
        </div>
        <div className="mb-4">
          <VenueCardAmenitiesRow venue={venue} />
        </div>

        {/* Bottom Price & Action Row */}
        <div className="mt-auto pt-3 border-t border-slate-100 dark:border-slate-800">
          <div className="mb-3">
            {currentPrice > 0 ? (
              <>
                <div className="flex items-baseline gap-2">
                  <span className="text-xl font-extrabold text-slate-900 dark:text-white">
                    {startingPrice.formatted}
                  </span>
                  <span className="text-xs text-slate-400 font-medium">
                    /{startingPrice.label ? startingPrice.label.replace(/^\//, '') : 'hr'}
                  </span>
                  {crossedPrice > 0 && (
                    <span className="text-xs text-slate-400 line-through">
                      ₹{crossedPrice.toLocaleString('en-IN')}
                    </span>
                  )}
                  <span className="text-[11px] font-bold text-orange-600 bg-orange-50 dark:bg-orange-950/40 px-1.5 py-0.5 rounded">
                    20% off
                  </span>
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  + Applicable taxes &amp; fees 
                </div>
              </>
            ) : (
              <div>
                <div className="flex items-baseline gap-2">
                  <span className="text-base font-extrabold text-slate-800 dark:text-slate-200">
                    Price on Request
                  </span>
                </div>
                <div className="text-[10px] font-medium text-amber-600 dark:text-amber-400 mt-0.5">
                  Pricing details pending from venue
                </div>
              </div>
            )}
          </div>

          <div className="flex gap-2">
            <Link
              href={venueLink}
              className="flex-1 py-2 text-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors shadow-2xs"
            >
              View Details
            </Link>
            <Link
              href={venueLink}
              className="flex-1 py-2 text-center rounded-xl bg-green-600 hover:bg-green-700 text-white text-xs font-bold transition-colors shadow-xs shadow-green-600/20"
            >
              Book Now
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Main Page Content ──────────────────────────────────────────────────────
function BrowseVenuesContent() {
  const searchParams = useSearchParams();

  const [venues, setVenues] = useState([]);
  const [loading, setLoading] = useState(true);
  const [initialLoaded, setInitialLoaded] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(null);
  const [hasMore, setHasMore] = useState(true);
  const [totalVenues, setTotalVenues] = useState(0);
  const [venueTypes, setVenueTypes] = useState([]);
  const pageRef = useRef(1);

  useEffect(() => {
    fetch(`${process.env.NEXT_PUBLIC_API_URL}/venue-types`, { cache: 'no-store' })
      .then(r => r.json())
      .then(d => { if (d.success && Array.isArray(d.venueTypes)) setVenueTypes(d.venueTypes); })
      .catch(e => console.error('Error fetching venue types:', e));
  }, []);

  const categoryItems = venueTypes.length > 0 ? formatVenueCategoryItems(venueTypes) : [];
  const isInitialLoading = !initialLoaded || (loading && venues.length === 0);

  // Search & Filter State
  const [searchInput, setSearchInput] = useState(() => {
    const s = searchParams.get('search') || searchParams.get('q') || searchParams.get('query') || '';
    return s.trim();
  });
  const [searchTerm, setSearchTerm] = useState(() => {
    const s = searchParams.get('search') || searchParams.get('q') || searchParams.get('query') || '';
    return s.trim();
  });
  const [cityInput, setCityInput] = useState(() => {
    const loc = searchParams.get('location') || searchParams.get('city');
    return loc ? loc.trim() : '';
  });
  const [cityFilter, setCityFilter] = useState(() => {
    const loc = searchParams.get('location') || searchParams.get('city');
    return loc ? loc.trim() : '';
  });
  const [selectedCategory, setSelectedCategory] = useState(() => {
    return searchParams.get('venueType') || searchParams.get('type') || searchParams.get('category') || '';
  });
  const [foodTypeFilter, setFoodTypeFilter] = useState(() => searchParams.get('foodType') || '');
  const [personsFilter, setPersonsFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');

  // More Filters Drawer State
  const [moreFiltersOpen, setMoreFiltersOpen] = useState(false);
  const [capacityRange, setCapacityRange] = useState([10, 1000]);
  const [priceRange, setPriceRange] = useState(25000);
  const [sortBy, setSortBy] = useState('recommended');
  const [mapModalOpen, setMapModalOpen] = useState(false);
  const [userCoords, setUserCoords] = useState(null);

  useEffect(() => {
    const viewParam = searchParams.get('view');
    if (viewParam === 'map' || viewParam === 'split') {
      setMapModalOpen(true);
    }
  }, [searchParams]);

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem('rm_user_location');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.lat && parsed?.lng) {
          setUserCoords({ lat: parsed.lat, lng: parsed.lng });
          return;
        }
      }
    } catch {}
    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      navigator.permissions.query({ name: 'geolocation' }).then((perm) => {
        if (perm.state === 'granted') {
          navigator.geolocation.getCurrentPosition(
            (pos) => setUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
            () => {},
            { maximumAge: 300000, timeout: 4000 }
          );
        }
      }).catch(() => {});
    }
  }, []);

  const handleEnableNearMe = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setSortBy('nearest');
      },
      () => {}
    );
  };

  // Global Favorites state & hook
  const { isVenueFav, toggleVenue } = useFavorites();

  // Sync debounced search (skip if value is already identical)
  useEffect(() => {
    if (searchInput === searchTerm) return;
    const t = setTimeout(() => setSearchTerm(searchInput), DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [searchInput, searchTerm]);

  // Sync debounced city (skip if value is already identical)
  useEffect(() => {
    if (cityInput === cityFilter) return;
    const t = setTimeout(() => setCityFilter(cityInput), DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [cityInput, cityFilter]);

  // Sync filters from URL parameters if navigated via link
  const didInitRef = useRef(false);
  useEffect(() => {
    if (!didInitRef.current) {
      didInitRef.current = true;
      return;
    }
    const q = searchParams.get('search') || searchParams.get('q') || searchParams.get('query');
    const loc = searchParams.get('location') || searchParams.get('city');
    const vt = searchParams.get('venueType') || searchParams.get('type') || searchParams.get('category');
    const ft = searchParams.get('foodType');
    const cap = searchParams.get('capacity') || searchParams.get('persons');
    const d = searchParams.get('date');

    if (q !== null) {
      setSearchInput(q.trim());
      setSearchTerm(q.trim());
    }
    if (loc !== null) {
      setCityInput(loc.trim());
      setCityFilter(loc.trim());
    }
    if (vt !== null) setSelectedCategory(vt);
    if (ft !== null) setFoodTypeFilter(ft);
    if (cap !== null) setPersonsFilter(cap);
    if (d !== null) setDateFilter(d);
  }, [searchParams]);

  const sentinelRef = useRef(null);
  const abortRef = useRef(null);
  const isFetchingRef = useRef(false);

  const openMapModal = useCallback(() => {
    setMapModalOpen(true);
  }, []);

  const fetchVenues = useCallback(async (pageNum, reset) => {
    if (!reset && isFetchingRef.current) return;
    if (abortRef.current) abortRef.current.abort();

    const controller = new AbortController();
    abortRef.current = controller;
    isFetchingRef.current = true;

    if (reset) {
      setLoading(true);
      setError(null);
    } else {
      setLoadingMore(true);
    }

    try {
      const params = new URLSearchParams({ page: String(pageNum), limit: String(LIMIT) });
      if (searchTerm) params.set('search', searchTerm);
      if (cityFilter) params.set('city', cityFilter);
      if (selectedCategory) params.set('venueType', selectedCategory);
      if (foodTypeFilter) params.set('foodType', foodTypeFilter);
      if (priceRange && priceRange < 25000) params.set('maxPrice', priceRange);
      if (personsFilter) params.set('capacity', personsFilter);
      else if (capacityRange[1] < 1000) params.set('maxCapacity', String(capacityRange[1]));
      if (dateFilter) params.set('date', dateFilter);
      if (sortBy) params.set('sort', sortBy);
      if (userCoords?.lat && userCoords?.lng) {
        params.set('lat', String(userCoords.lat));
        params.set('lng', String(userCoords.lng));
      }

      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/venues?${params}`, { signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();

      if (data.success) {
        const sorted = data.venues || [];

        setVenues((prev) => {
          if (reset) return sorted;
          const existingIds = new Set(prev.map((v) => String(v._id || v.sku)));
          const uniqueNew = sorted.filter((v) => !existingIds.has(String(v._id || v.sku)));
          return [...prev, ...uniqueNew];
        });
        const tot = data.totalVenues || data.total || 0;
        setTotalVenues(tot);
        const totalPgs = data.totalPages || data.pages || Math.ceil(tot / LIMIT);
        setHasMore(pageNum < totalPgs);
        pageRef.current = pageNum;
        setInitialLoaded(true);
      }
    } catch (err) {
      if (err.name !== 'AbortError') setError('Failed to load venues. Please try again.');
    } finally {
      if (!controller.signal.aborted) {
        isFetchingRef.current = false;
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, [searchTerm, cityFilter, selectedCategory, foodTypeFilter, priceRange, personsFilter, capacityRange, dateFilter, sortBy, userCoords]);

  useEffect(() => {
    pageRef.current = 1;
    setHasMore(true);
    fetchVenues(1, true);
  }, [fetchVenues]);

  // Infinite scroll observer
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && hasMore && !loadingMore && !loading && venues.length > 0) {
        fetchVenues(pageRef.current + 1, false);
      }
    }, { rootMargin: '300px', threshold: 0 });
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, loadingMore, loading, venues.length, fetchVenues]);

  const resetFilters = () => {
    setSearchInput('');
    setSearchTerm('');
    setCityInput('');
    setCityFilter('');
    setSelectedCategory('');
    setFoodTypeFilter('');
    setPersonsFilter('');
    setDateFilter('');
    setCapacityRange([10, 1000]);
    setPriceRange(25000);
  };

  const hasActiveFilters = Boolean(
    searchTerm || cityFilter || selectedCategory || foodTypeFilter || personsFilter || dateFilter || priceRange < 25000 || capacityRange[0] > 10 || capacityRange[1] < 1000
  );

  return (
    <div className="min-h-screen bg-[#F8F9FA] dark:bg-slate-950">
      <Navbar />

      <main className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-24 sm:pt-28 pb-20 transition-all">
        
        {/* ── 1. VENUE CATEGORIES HORIZONTAL CAROUSEL / PILLS ───────────────── */}
        <section className="mb-7">
          <div className="mb-3.5 flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary-100 dark:bg-primary-950/60 text-primary-600">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-serif text-2xl font-bold sm:text-3xl text-slate-900 dark:text-white">
                Venue Categories
              </h1>
            </div>
          </div>

          <div className="overflow-x-auto pb-2 scrollbar-none">
            <div
              className="grid gap-2.5"
              style={{
                gridTemplateColumns: `repeat(${categoryItems.length + 1}, minmax(76px, 1fr))`,
                minWidth: `${(categoryItems.length + 1) * 82}px`
              }}
            >
              {/* All Venues Button */}
              <button
                type="button"
                onClick={() => setSelectedCategory('')}
                className={`flex aspect-square flex-col items-center justify-center gap-2 rounded-2xl border-2 px-2 transition-all cursor-pointer ${
                  selectedCategory === ''
                    ? 'border-primary-600 bg-primary-600 text-white shadow-lg scale-102 ring-2 ring-primary-500/20'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-primary-400 hover:bg-primary-50/50'
                }`}
              >
                {loading && selectedCategory === '' ? (
                  <Loader2 className="h-6 w-6 animate-spin" />
                ) : (
                  <Building2 className="h-6 w-6" />
                )}
                <span className="px-1 text-center text-[11px] font-bold leading-tight">
                  All Venues
                </span>
              </button>

              {categoryItems.map((cat) => {
                const IconComponent = cat.icon || Building2;
                const isSelected = selectedCategory === cat.id;

                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategory(isSelected ? '' : cat.id)}
                    className={`flex aspect-square flex-col items-center justify-center gap-2 rounded-2xl border-2 px-2 transition-all cursor-pointer ${
                      isSelected ? 'scale-105 shadow-md' : 'hover:brightness-95'
                    }`}
                    style={{
                      backgroundColor: isSelected ? cat.iconColor : cat.bg,
                      borderColor: isSelected ? cat.iconColor : cat.border,
                      color: isSelected ? '#ffffff' : cat.iconColor
                    }}
                  >
                    {loading && isSelected ? (
                      <Loader2 className="h-6 w-6 animate-spin" />
                    ) : (
                      <IconComponent className="h-6 w-6" />
                    )}
                    <span className="px-1 text-center text-[11px] font-bold leading-tight">
                      {cat.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* ── 2. UNIFIED SEARCH & FILTER BAR CARD ────────────────────────────── */}
        <section className="mb-8">
          <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-md p-2 sm:p-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2">
              
              {/* 1. Venue Name Search */}
              <div className="flex items-center px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60">
                <Search className="mr-2.5 h-4 w-4 flex-shrink-0 text-primary-500" />
                <input
                  type="text"
                  placeholder="Search venue name..."
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  className="w-full bg-transparent text-xs sm:text-sm text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none"
                />
                {searchInput && (
                  <button onClick={() => setSearchInput('')} className="text-slate-400 hover:text-slate-600">
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* 2. City / Location Input */}
              <div className="flex items-center px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60">
                <MapPin className="mr-2.5 h-4 w-4 flex-shrink-0 text-primary-500" />
                <input
                  type="text"
                  placeholder="Location (Bhopal, Indore...)"
                  value={cityInput}
                  onChange={(e) => setCityInput(e.target.value)}
                  className="w-full bg-transparent text-xs sm:text-sm text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none"
                />
                {cityInput && (
                  <button onClick={() => { setCityInput(''); setCityFilter(''); }} className="text-slate-400 hover:text-slate-600">
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* 3. Venue Type Select */}
              <div className="flex items-center px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60">
                <Building2 className="mr-2.5 h-4 w-4 flex-shrink-0 text-primary-500" />
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  className="w-full bg-transparent text-xs sm:text-sm text-slate-800 dark:text-slate-100 focus:outline-none cursor-pointer"
                >
                  <option value="" className="dark:bg-slate-900">All Venue Types</option>
                  {categoryItems.map((cat) => (
                    <option key={cat.id} value={cat.id} className="dark:bg-slate-900">
                      {cat.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* 4. Food Type Select */}
              <div className="flex items-center px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60">
                <Utensils className="mr-2.5 h-4 w-4 flex-shrink-0 text-primary-500" />
                <select
                  value={foodTypeFilter}
                  onChange={(e) => setFoodTypeFilter(e.target.value)}
                  className="w-full bg-transparent text-xs sm:text-sm text-slate-800 dark:text-slate-100 focus:outline-none cursor-pointer"
                >
                  {FOOD_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.label} value={opt.value} className="dark:bg-slate-900">
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* 5. Persons Input */}
              <div className="flex items-center px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60">
                <Users className="mr-2.5 h-4 w-4 flex-shrink-0 text-primary-500" />
                <input
                  type="number"
                  min="1"
                  placeholder="Persons (e.g. 100)"
                  value={personsFilter}
                  onChange={(e) => setPersonsFilter(e.target.value)}
                  className="w-full bg-transparent text-xs sm:text-sm text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none"
                />
              </div>

              {/* 6. Event Date Input */}
              <div className="flex items-center px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60">
                <Calendar className="mr-2.5 h-4 w-4 flex-shrink-0 text-primary-500" />
                <input
                  type="date"
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                  className="w-full bg-transparent text-xs sm:text-sm text-slate-800 dark:text-slate-100 focus:outline-none cursor-pointer"
                />
              </div>

            </div>
          </div>
        </section>

        {/* ── 3. LISTING HEADER & MORE FILTERS TRIGGER ───────────────────────── */}
        <section className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <p className="text-sm font-medium text-slate-600 dark:text-slate-400" data-testid="text-room-count">
            {isInitialLoading || loading ? (
              <span className="flex items-center gap-2 text-primary-600 font-semibold">
                <Loader2 className="h-4 w-4 animate-spin text-primary-500" />
                {selectedCategory ? `Loading ${selectedCategory} venues...` : 'Loading venues...'}
              </span>
            ) : (
              <>Showing {selectedCategory ? `${selectedCategory} ` : 'curated '}venues</>
            )}
          </p>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Explore on Map Popup Trigger */}
            <button
              type="button"
              onClick={openMapModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-xs font-bold shadow-xs transition-colors cursor-pointer"
            >
              <MapIcon className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
              Explore on Map
            </button>

            <button
              type="button"
              onClick={handleEnableNearMe}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                userCoords
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-800 hover:bg-slate-50'
              }`}
              title="Use GPS location for nearest venues"
            >
              <MapPin className="h-3.5 w-3.5 text-primary-500" />
              {userCoords ? 'Nearby Active' : 'Nearby'}
            </button>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 outline-none cursor-pointer"
              aria-label="Sort venues"
            >
              <option value="recommended">Recommended</option>
              <option value="nearest">Nearest First</option>
              <option value="rating">Top Rated</option>
              <option value="popular">Most Booked</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
              <option value="newest">Newest</option>
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-red-500 hover:text-red-600 bg-red-50 dark:bg-red-950/40 rounded-xl transition-colors cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Clear Filters
              </button>
            )}

            <button
              type="button"
              onClick={() => setMoreFiltersOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-xs transition-colors cursor-pointer"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-primary-500" />
              More Filters
              {(priceRange < 25000 || capacityRange[0] > 10 || capacityRange[1] < 1000) && (
                <span className="ml-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-primary-100 text-primary-700">
                  Active
                </span>
              )}
            </button>
          </div>
        </section>

        {/* ── 4. ERROR MESSAGE ───────────────────────────────────────────────── */}
        {error && (
          <div className="mb-6 flex items-center justify-between rounded-2xl bg-red-50 p-4 border border-red-200 text-red-700">
            <div className="flex items-center gap-2.5">
              <AlertCircle className="h-5 w-5 flex-shrink-0" />
              <span className="text-sm font-medium">{error}</span>
            </div>
            <button
              type="button"
              onClick={() => fetchVenues(1, true)}
              className="text-xs font-bold underline cursor-pointer"
            >
              Try Again
            </button>
          </div>
        )}

        {/* ── 5. VENUES GRID VIEW ────────────────────────────────────────────── */}
        {isInitialLoading || loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {[...Array(8)].map((_, i) => (
              <VenueCardSkeleton key={i} />
            ))}
          </div>
        ) : venues.length === 0 ? (
          <div className="py-20 text-center rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 shadow-sm">
            <Building2 className="mx-auto mb-4 h-14 w-14 text-slate-300 dark:text-slate-700" />
            <h3 className="mb-2 text-lg font-bold text-slate-800 dark:text-slate-100 font-serif">
              No venues found
            </h3>
            <p className="mb-6 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              We couldn't find any venues matching your active filters. Try adjusting your search term, category or clearing filters.
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary-600 hover:bg-primary-700 text-white font-bold text-xs shadow-md transition-all cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" /> Clear All Filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {venues.map((venue) => (
              <VenueCard
                key={venue._id}
                venue={venue}
                selectedType={selectedCategory}
                isFavorite={isVenueFav(venue._id) || isVenueFav(venue.sku)}
                onToggleFavorite={() => toggleVenue(venue)}
              />
            ))}
          </div>
        )}

        {/* Sentinel for Infinite Scroll */}
        <div ref={sentinelRef} className="h-2 mt-8" />

        {loadingMore && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 mt-6">
            {[...Array(4)].map((_, i) => (
              <VenueCardSkeleton key={`more-${i}`} />
            ))}
          </div>
        )}

        {!loading && !loadingMore && !hasMore && venues.length > 0 && (
          <div className="py-12 mt-8 text-center border-t border-slate-200 dark:border-slate-800">
            <p className="text-sm text-slate-400">
              You have reached the end of available venues
            </p>
          </div>
        )}
      </main>

      {/* ── 6. "MORE FILTERS" SLIDE-OVER DRAWER MODAL ───────────────────────── */}
      {moreFiltersOpen && (
        <div className="fixed inset-0 z-[120] flex justify-end">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs transition-opacity"
            onClick={() => setMoreFiltersOpen(false)}
          />

          {/* Drawer Content */}
          <div className="relative w-full max-w-md bg-white dark:bg-slate-900 h-full p-6 shadow-2xl flex flex-col justify-between overflow-y-auto z-10 animate-in slide-in-from-right duration-200">
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="h-4 w-4 text-primary-600" />
                  <h3 className="font-serif text-lg font-bold text-slate-900 dark:text-white">
                    More Filters
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setMoreFiltersOpen(false)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="py-6 space-y-6">
                {/* Max Price Slider */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      Price Budget
                    </label>
                    <span className="text-xs font-bold text-primary-600">
                      {priceRange >= 25000 ? 'Any Budget' : `Up to ₹${priceRange.toLocaleString('en-IN')}/hr`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min="500"
                    max="25000"
                    step="500"
                    value={priceRange}
                    onChange={(e) => setPriceRange(Number(e.target.value))}
                    className="w-full accent-primary-600 cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] text-slate-400 mt-1">
                    <span>₹500</span>
                    <span>₹10,000</span>
                    <span>₹25,000+</span>
                  </div>
                </div>

                {/* Capacity Range */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      Guest Capacity
                    </label>
                    <span className="text-xs font-bold text-primary-600">
                      {capacityRange[0]} - {capacityRange[1] >= 1000 ? '1000+' : capacityRange[1]} Pax
                    </span>
                  </div>
                  <input
                    type="range"
                    min="10"
                    max="1000"
                    step="25"
                    value={capacityRange[1]}
                    onChange={(e) => setCapacityRange([capacityRange[0], Number(e.target.value)])}
                    className="w-full accent-primary-600 cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] text-slate-400 mt-1">
                    <span>10 Guests</span>
                    <span>500 Guests</span>
                    <span>1,000+ Guests</span>
                  </div>
                </div>

                {/* Food Type filter pills */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
                    Allowed Food Preference
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {FOOD_TYPE_OPTIONS.map((opt) => {
                      const isSel = foodTypeFilter === opt.value;
                      return (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() => setFoodTypeFilter(opt.value)}
                          className={`py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                            isSel
                              ? 'bg-primary-600 text-white shadow-xs'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Actions */}
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center gap-3">
              <button
                type="button"
                onClick={resetFilters}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                Reset Filters
              </button>
              <button
                type="button"
                onClick={() => setMoreFiltersOpen(false)}
                className="flex-1 py-2.5 rounded-xl bg-primary-600 hover:bg-primary-700 text-white text-xs font-bold transition-colors shadow-md shadow-primary-500/20 cursor-pointer"
              >
                Apply Filters
              </button>
            </div>
          </div>
        </div>
      )}

      <Footer />

      {/* Explore Venues Map Popup Modal (Completely Isolated Filters + Chunked Viewport API) */}
      <VenueMapModal
        open={mapModalOpen}
        onClose={() => setMapModalOpen(false)}
        categories={categoryItems}
        initialCategory={selectedCategory}
        initialCity={cityFilter}
        initialSearch={searchTerm}
        initialFoodType={foodTypeFilter}
        initialCapacity={personsFilter}
        initialDate={dateFilter}
        initialSort={sortBy}
        initialCoords={userCoords}
      />

      {/* Goibibo / MakeMyTrip Style Mobile Floating Explore Map Button */}
      {!mapModalOpen && (
        <div className="md:hidden fixed bottom-5 left-1/2 -translate-x-1/2 z-50">
          <button
            type="button"
            onClick={openMapModal}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-slate-900 dark:bg-primary-600 text-white text-xs font-bold shadow-2xl border border-white/15 active:scale-95 transition-transform cursor-pointer"
          >
            <MapIcon className="w-4 h-4 text-amber-400" />
            <span>Explore on Map</span>
          </button>
        </div>
      )}
    </div>
  );
}

export default function BrowseVenues() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#F8F9FA] dark:bg-slate-950">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-primary-500 border-t-transparent" />
        </div>
      }
    >
      <BrowseVenuesContent />
    </Suspense>
  );
}
