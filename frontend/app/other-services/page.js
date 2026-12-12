'use client';

import { useState, useEffect, useCallback, useRef, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { serviceCategories, categoryIconMap } from '@/data/serviceData';
import { useFavorites } from '@/lib/favorites';
import { shareItem } from '@/lib/share';
import OptimizedImage from '@/components/common/OptimizedImage';
import {
  X, Search, MapPin, Package, BadgeCheck, AlertCircle, Heart, Share2,
  ArrowRight, RotateCcw, SlidersHorizontal, Loader2, Sparkles, IndianRupee,
  Info, Briefcase
} from 'lucide-react';

const BUDGET_MAX = 1000000;
const LIMIT = 16;
const DEBOUNCE_MS = 350;

// ── Skeleton Card (4-Column Grid matching Venues Page) ────────────────────────
function ServiceCardSkeleton() {
  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden animate-pulse">
      <div className="h-48 w-full bg-slate-200 dark:bg-slate-800" />
      <div className="p-4 space-y-2.5">
        <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded w-3/4" />
        <div className="h-3 bg-slate-200 dark:bg-slate-800 rounded w-1/2" />
        <div className="h-3 bg-slate-200 dark:bg-slate-800 rounded w-2/3" />
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-between items-center">
          <div className="h-5 bg-slate-200 dark:bg-slate-800 rounded w-20" />
          <div className="h-8 bg-slate-200 dark:bg-slate-800 rounded-xl w-24" />
        </div>
      </div>
    </div>
  );
}

// ── Compact Vertical Vendor Card (Matching VenueCard 4-Column Grid) ───────────
function VendorCard({ svc }) {
  const router = useRouter();
  const { isServiceFav, toggleService } = useFavorites();
  const cat = categoryIconMap[svc.category];
  const Icon = cat?.icon ?? Package;
  const serviceImages = [svc.featuredImage, ...(svc.images || [])].filter(Boolean);
  const href = `/other-services/${svc.slug || svc._id}`;

  return (
    <div
      onClick={() => router.push(href)}
      className="group bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 overflow-hidden flex flex-col hover:shadow-xl hover:-translate-y-1 transition-all duration-300 cursor-pointer"
    >
      {/* Top Image */}
      <div className="relative h-48 w-full overflow-hidden bg-slate-100 dark:bg-slate-800">
        {serviceImages[0] ? (
          <OptimizedImage
            src={serviceImages[0]}
            alt={svc.title}
            fill
            quality={65}
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-slate-100 dark:bg-slate-800">
            <Package className="w-12 h-12 text-slate-300 dark:text-slate-600" />
          </div>
        )}

        {/* Top-Left Category & Booking Paused Pills */}
        <div className="absolute top-2.5 left-2.5 flex flex-wrap gap-1.5 z-10">
          <span className="bg-white/95 dark:bg-slate-900/95 text-slate-800 dark:text-slate-100 text-[10px] font-bold px-2.5 py-1 rounded-full flex items-center gap-1 shadow-sm">
            <Icon className="w-3 h-3" style={{ color: cat?.iconColor || '#e11d48' }} />
            {cat?.label || svc.category}
          </span>
          {svc.isBookingStopped && (
            <span className="bg-rose-600 text-white text-[10px] font-bold px-2 py-1 rounded-full shadow-sm">
              Paused
            </span>
          )}
        </div>

        {/* Top-Right Share & Favorite */}
        <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5 z-10">
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              const url = typeof window !== 'undefined' ? `${window.location.origin}${href}` : '';
              shareItem({ title: svc.title, text: `Check out ${svc.title} on RentalMeet!`, url });
            }}
            className="w-7 h-7 rounded-full bg-white/95 text-slate-600 hover:text-primary-600 shadow-md flex items-center justify-center transition-all active:scale-95"
            aria-label="Share service"
          >
            <Share2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              toggleService(svc);
            }}
            className={`w-7 h-7 rounded-full shadow-md flex items-center justify-center transition-all active:scale-95 ${
              isServiceFav(svc._id) || isServiceFav(svc.slug)
                ? 'bg-red-50 text-red-500'
                : 'bg-white/95 text-slate-600 hover:text-red-500'
            }`}
            aria-label="Toggle favorite"
          >
            <Heart className={`w-3.5 h-3.5 ${isServiceFav(svc._id) || isServiceFav(svc.slug) ? 'fill-current' : ''}`} />
          </button>
        </div>

        {/* Trusted / Verified / Info Pills Bottom Left */}
        <div className="absolute bottom-2.5 left-2.5 flex flex-wrap items-center gap-1.5">
          {svc.isTrusted && (
            <span className="inline-flex items-center gap-1 bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 text-slate-950 text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full shadow-sm border border-amber-200">
              Trusted
            </span>
          )}
          {svc.isVerified ? (
            <span className="inline-flex items-center gap-1 bg-emerald-600/95 text-white text-[10px] font-bold px-2 py-0.5 rounded-full shadow-sm">
              <BadgeCheck className="w-3 h-3" /> Verified
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 bg-slate-800/85 text-white text-[10px] font-bold px-2 py-0.5 rounded-full shadow-sm">
              <Info className="w-3 h-3 text-amber-300" /> Info
            </span>
          )}
        </div>
      </div>

      {/* Card Body */}
      <div className="flex-1 p-4 flex flex-col justify-between space-y-3">
        <div className="space-y-1.5">
          <h3 className="font-serif text-base font-bold text-slate-900 dark:text-white leading-snug line-clamp-1 group-hover:text-primary-600 transition-colors">
            {svc.title}
          </h3>
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <p className="flex items-center gap-1 line-clamp-1 min-w-0">
              <MapPin className="w-3.5 h-3.5 text-primary-500 flex-shrink-0" />
              <span className="truncate">{[svc.city, svc.state].filter(Boolean).join(', ') || 'Location on request'}</span>
            </p>
            {Number(svc.experienceYears) > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 text-[10px] font-bold flex-shrink-0 border border-amber-200/70 dark:border-amber-800/50">
                <Briefcase className="w-2.5 h-2.5" />
                {svc.experienceYears}+ Yrs Exp
              </span>
            )}
          </div>

          {svc.specialization?.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-1">
              {svc.specialization.slice(0, 3).map((s, i) => (
                <span key={i} className="text-[10px] bg-primary-50 dark:bg-primary-950/40 text-primary-700 dark:text-primary-300 border border-primary-100 dark:border-primary-900 px-2 py-0.5 rounded-full font-semibold">
                  {s}
                </span>
              ))}
              {svc.specialization.length > 3 && (
                <span className="text-[10px] text-slate-400 font-semibold self-center">
                  +{svc.specialization.length - 3}
                </span>
              )}
            </div>
          )}
        </div>

        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
          <div>
            {svc.startingPrice ? (
              <div>
                <span className="text-base font-black text-slate-900 dark:text-white">
                  ₹{Number(svc.startingPrice).toLocaleString('en-IN')}
                </span>
                <span className="text-[10px] text-slate-400 ml-1">onwards</span>
              </div>
            ) : (
              <span className="text-xs font-semibold text-slate-500">Price on request</span>
            )}
          </div>

          <span className="px-3 py-1.5 rounded-xl bg-primary-600 group-hover:bg-primary-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors">
            {svc.isBookingStopped ? 'View Details' : 'Book Now'}
          </span>
        </div>
      </div>
    </div>
  );
}

// ── Main Content ──────────────────────────────────────────────────────────────
function OtherServicesContent() {
  const searchParams = useSearchParams();

  // Mode: grouped (all categories with 4 cards + View More) OR flat filtered/category view
  const [groupedSections, setGroupedSections] = useState([]);
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(null);
  const [hasMore, setHasMore] = useState(true);
  const pageRef = useRef(1);

  const [selectedCategory, setSelectedCategory] = useState(() => searchParams.get('category') || '');
  const [searchInput, setSearchInput] = useState(() => searchParams.get('search') || '');
  const [search, setSearch] = useState(() => searchParams.get('search') || '');
  const [cityInput, setCityInput] = useState(() => searchParams.get('location') || searchParams.get('city') || '');
  const [cityFilter, setCityFilter] = useState(() => searchParams.get('location') || searchParams.get('city') || '');
  const [maxPrice, setMaxPrice] = useState(BUDGET_MAX);
  const [sortBy, setSortBy] = useState('recommended');
  const [moreFiltersOpen, setMoreFiltersOpen] = useState(false);

  const sentinelRef = useRef(null);
  const abortRef = useRef(null);
  const isFetchingRef = useRef(false);

  // Debounce search & city inputs
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    const t = setTimeout(() => setCityFilter(cityInput.trim()), DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [cityInput]);

  const hasActiveFilters = Boolean(selectedCategory || search || cityFilter || maxPrice < BUDGET_MAX || sortBy !== 'recommended');
  const isGroupedMode = !selectedCategory && !search && !cityFilter && maxPrice >= BUDGET_MAX && sortBy === 'recommended';

  const fetchServices = useCallback(async (pageNum, reset) => {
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
      if (isGroupedMode) {
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/vendor-services?grouped=true`, {
          signal: controller.signal,
          cache: 'no-store'
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (data.success) {
          setGroupedSections(data.grouped || []);
          setServices([]);
          setHasMore(false);
        }
      } else {
        const params = new URLSearchParams({ limit: LIMIT, page: pageNum, sort: sortBy });
        if (selectedCategory) params.set('category', selectedCategory);
        if (search) params.set('search', search);
        if (cityFilter) params.set('city', cityFilter);
        if (maxPrice < BUDGET_MAX) params.set('maxPrice', String(maxPrice));

        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/vendor-services?${params}`, {
          signal: controller.signal,
          cache: 'no-store'
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (data.success) {
          const incoming = data.services || [];
          setServices(prev => (reset ? incoming : [...prev, ...incoming]));
          const totalPgs = data.totalPages || Math.ceil((data.total || 0) / LIMIT);
          setHasMore(pageNum < totalPgs);
          pageRef.current = pageNum;
        }
      }
    } catch (err) {
      if (err.name !== 'AbortError') setError('Failed to load vendor services. Please try again.');
    } finally {
      if (!controller.signal.aborted) {
        isFetchingRef.current = false;
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, [isGroupedMode, selectedCategory, search, cityFilter, maxPrice, sortBy]);

  useEffect(() => {
    pageRef.current = 1;
    setHasMore(!isGroupedMode);
    fetchServices(1, true);
  }, [fetchServices, isGroupedMode]);

  // Infinite scroll for filtered / single-category mode
  useEffect(() => {
    if (isGroupedMode) return;
    const el = sentinelRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && hasMore && !loadingMore && !loading) {
        fetchServices(pageRef.current + 1, false);
      }
    }, { rootMargin: '300px', threshold: 0 });
    observer.observe(el);
    return () => observer.disconnect();
  }, [isGroupedMode, hasMore, loadingMore, loading, fetchServices]);

  const resetFilters = () => {
    setSearchInput('');
    setSearch('');
    setCityInput('');
    setCityFilter('');
    setSelectedCategory('');
    setMaxPrice(BUDGET_MAX);
    setSortBy('recommended');
  };

  const handleSelectCategoryAndScroll = (catId) => {
    setSelectedCategory(catId);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] dark:bg-slate-950">
      <Navbar />

      <main className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-24 sm:pt-28 pb-20">

        {/* ── 1. VENDOR CATEGORIES HORIZONTAL CAROUSEL / PILLS (Same as Venues) ── */}
        <section className="mb-7">
          <div className="mb-3.5 flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary-100 dark:bg-primary-950/60 text-primary-600">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-serif text-2xl font-bold sm:text-3xl text-slate-900 dark:text-white">
                Vendor Categories
              </h1>
            </div>
          </div>

          <div className="overflow-x-auto pb-2 scrollbar-none">
            <div
              className="grid gap-2.5"
              style={{
                gridTemplateColumns: `repeat(${serviceCategories.length + 1}, minmax(82px, 1fr))`,
                minWidth: `${(serviceCategories.length + 1) * 88}px`
              }}
            >
              {/* All Vendors Button */}
              <button
                type="button"
                onClick={() => setSelectedCategory('')}
                className={`flex aspect-square flex-col items-center justify-center gap-2 rounded-2xl border-2 px-2 transition-all cursor-pointer ${
                  selectedCategory === ''
                    ? 'border-primary-600 bg-primary-600 text-white shadow-lg scale-102 ring-2 ring-primary-500/20'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-primary-400 hover:bg-primary-50/50'
                }`}
              >
                <Package className="h-6 w-6" />
                <span className="px-1 text-center text-[11px] font-bold leading-tight">
                  All Vendors
                </span>
              </button>

              {serviceCategories.map((cat) => {
                const IconComponent = cat.icon || Package;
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
                    <IconComponent className="h-6 w-6" />
                    <span className="px-1 text-center text-[11px] font-bold leading-tight">
                      {cat.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* ── 2. UNIFIED HORIZONTAL SEARCH & FILTER BAR CARD (Same as Venues) ── */}
        <section className="mb-8">
          <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-md p-2 sm:p-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">

              {/* Search Vendor */}
              <div className="flex items-center px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60">
                <Search className="mr-2.5 h-4 w-4 flex-shrink-0 text-primary-500" />
                <input
                  type="text"
                  placeholder="Search vendor or service..."
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  className="w-full bg-transparent text-xs sm:text-sm text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none"
                />
                {searchInput && (
                  <button type="button" onClick={() => setSearchInput('')} className="text-slate-400 hover:text-slate-600">
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* Location / City */}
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
                  <button type="button" onClick={() => { setCityInput(''); setCityFilter(''); }} className="text-slate-400 hover:text-slate-600">
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* Category Select */}
              <div className="flex items-center px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60">
                <Package className="mr-2.5 h-4 w-4 flex-shrink-0 text-primary-500" />
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  className="w-full bg-transparent text-xs sm:text-sm text-slate-800 dark:text-slate-100 focus:outline-none cursor-pointer"
                >
                  <option value="" className="dark:bg-slate-900">All Vendor Categories</option>
                  {serviceCategories.map((cat) => (
                    <option key={cat.id} value={cat.id} className="dark:bg-slate-900">
                      {cat.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Budget Select */}
              <div className="flex items-center px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60">
                <IndianRupee className="mr-2.5 h-4 w-4 flex-shrink-0 text-primary-500" />
                <select
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(Number(e.target.value))}
                  className="w-full bg-transparent text-xs sm:text-sm text-slate-800 dark:text-slate-100 focus:outline-none cursor-pointer"
                >
                  <option value={BUDGET_MAX} className="dark:bg-slate-900">Any Budget</option>
                  <option value={10000} className="dark:bg-slate-900">Up to ₹10,000</option>
                  <option value={25000} className="dark:bg-slate-900">Up to ₹25,000</option>
                  <option value={50000} className="dark:bg-slate-900">Up to ₹50,000</option>
                  <option value={100000} className="dark:bg-slate-900">Up to ₹1,00,000</option>
                  <option value={250000} className="dark:bg-slate-900">Up to ₹2,50,000</option>
                </select>
              </div>

            </div>
          </div>
        </section>

        {/* ── 3. LISTING HEADER & SORT / FILTER CONTROLS ─────────────────────── */}
        <section className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-wrap">
            {loading ? (
              <span className="flex items-center gap-2 text-sm font-medium text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin text-primary-500" />
                Loading verified vendors...
              </span>
            ) : selectedCategory ? (
              <>
                <button
                  type="button"
                  onClick={() => setSelectedCategory('')}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-xs font-bold text-slate-700 dark:text-slate-200"
                >
                  ← All Categories
                </button>
                <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                  {categoryIconMap[selectedCategory]?.label || selectedCategory} Vendors
                </p>
              </>
            ) : (
              <p className="text-sm font-medium text-slate-600 dark:text-slate-400">
                Showing verified event vendors by category
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 outline-none cursor-pointer"
              aria-label="Sort vendor services"
            >
              <option value="recommended">Recommended</option>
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
            <button type="button" onClick={() => fetchServices(1, true)} className="text-xs font-bold underline">
              Try Again
            </button>
          </div>
        )}

        {/* ── 5. CONTENT: GROUPED BY CATEGORY (4 PER ROW + VIEW MORE) OR FILTERED GRID ── */}
        {loading ? (
          <div className="space-y-10">
            {[0, 1].map((g) => (
              <div key={g} className="space-y-4">
                <div className="h-7 w-48 bg-slate-200 dark:bg-slate-800 rounded-lg animate-pulse" />
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                  {[...Array(4)].map((_, i) => <ServiceCardSkeleton key={i} />)}
                </div>
              </div>
            ))}
          </div>
        ) : isGroupedMode ? (
          groupedSections.length === 0 ? (
            <div className="text-center py-20 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800">
              <Package className="w-14 h-14 text-slate-300 mx-auto mb-3" />
              <h3 className="font-bold text-slate-700 dark:text-slate-200 mb-1">No vendor services available yet</h3>
              <p className="text-xs text-slate-500">Check back soon for curated event vendors.</p>
            </div>
          ) : (
            <div className="space-y-12">
              {groupedSections.map((group) => {
                const catMeta = categoryIconMap[group.category] || {
                  label: group.category,
                  icon: Package,
                  bg: '#F1F5F9',
                  iconColor: '#E11D48',
                  border: '#CBD5E1'
                };
                const CatIcon = catMeta.icon || Package;

                return (
                  <section key={group.category} className="space-y-4">
                    {/* Category Heading + View More */}
                    <div className="flex items-center justify-between gap-3 pb-2 border-b border-slate-200/80 dark:border-slate-800">
                      <div className="flex items-center gap-3">
                        <div
                          className="w-9 h-9 rounded-xl flex items-center justify-center border"
                          style={{ backgroundColor: catMeta.bg, borderColor: catMeta.border, color: catMeta.iconColor }}
                        >
                          <CatIcon className="w-4.5 h-4.5" />
                        </div>
                        <div>
                          <h2 className="font-serif text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
                            {catMeta.label}
                          </h2>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleSelectCategoryAndScroll(group.category)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-primary-500 hover:text-primary-600 text-xs font-bold text-slate-700 dark:text-slate-200 shadow-xs transition-all cursor-pointer"
                      >
                        <span>View More</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* 4 Listing Cards Row */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                      {group.services.slice(0, 4).map((svc) => (
                        <VendorCard key={svc._id} svc={svc} />
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          )
        ) : services.length === 0 ? (
          <div className="text-center py-20 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800">
            <Package className="w-14 h-14 text-slate-300 mx-auto mb-3" />
            <h3 className="font-bold text-slate-700 dark:text-slate-200 mb-2">No vendors found</h3>
            <p className="text-xs text-slate-500 mb-4">Try clearing filters or searching another city or category.</p>
            <button
              type="button"
              onClick={resetFilters}
              className="px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-xl text-xs font-bold"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
              {services.map((svc) => (
                <VendorCard key={svc._id} svc={svc} />
              ))}
            </div>

            {hasMore && (
              <div ref={sentinelRef} className="mt-10 flex justify-center">
                {loadingMore && (
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 py-4">
                    <Loader2 className="h-4 w-4 animate-spin text-primary-500" />
                    Loading more vendors...
                  </div>
                )}
              </div>
            )}

            {!hasMore && (
              <div className="py-10 mt-8 text-center border-t border-slate-200 dark:border-slate-800">
                <p className="text-sm text-slate-400">
                  You have reached the end of available vendors
                </p>
              </div>
            )}
          </>
        )}
      </main>

      {/* More Filters Drawer */}
      {moreFiltersOpen && (
        <div className="fixed inset-0 z-[120] flex justify-end">
          <div className="fixed inset-0 bg-black/50 backdrop-blur-xs" onClick={() => setMoreFiltersOpen(false)} />
          <div className="relative w-full max-w-sm bg-white dark:bg-slate-900 h-full shadow-2xl p-6 flex flex-col justify-between overflow-y-auto z-10">
            <div className="space-y-6">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4">
                <h3 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-primary-500" />
                  Filter Vendors
                </h3>
                <button type="button" onClick={() => setMoreFiltersOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 uppercase mb-2">
                  Max Starting Budget: {maxPrice >= BUDGET_MAX ? 'Any' : `₹${maxPrice.toLocaleString('en-IN')}`}
                </label>
                <input
                  type="range"
                  min={5000}
                  max={BUDGET_MAX}
                  step={5000}
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(Number(e.target.value))}
                  className="w-full accent-primary-600"
                />
                <div className="flex justify-between text-[10px] text-slate-400 mt-1">
                  <span>₹5,000</span>
                  <span>₹10,00,000+</span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 uppercase mb-2">
                  Categories
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {serviceCategories.map((cat) => {
                    const active = selectedCategory === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setSelectedCategory(active ? '' : cat.id)}
                        className={`px-3 py-2 rounded-xl text-xs font-bold border text-left transition-all ${
                          active
                            ? 'bg-primary-600 text-white border-primary-600'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {cat.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex gap-2">
              <button
                type="button"
                onClick={() => { resetFilters(); setMoreFiltersOpen(false); }}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => setMoreFiltersOpen(false)}
                className="flex-1 py-2.5 rounded-xl bg-primary-600 text-white text-xs font-bold"
              >
                Apply Filters
              </button>
            </div>
          </div>
        </div>
      )}

      <Footer />
    </div>
  );
}

export default function OtherServicesPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center text-sm text-slate-500">Loading vendors...</div>}>
      <OtherServicesContent />
    </Suspense>
  );
}
