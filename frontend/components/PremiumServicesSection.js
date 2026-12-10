'use client';

import { useRouter } from 'next/navigation';
import { useState, useEffect, useCallback } from 'react';
import OptimizedImage from '@/components/common/OptimizedImage';
import { serviceCategories } from '@/data/serviceData';
import {
  Utensils, Sparkles, Camera, Music, Flower2, Truck, Shield,
  Package, Star, MapPin, CheckCircle2, ArrowRight, Building2, Info, Briefcase,
  Search, SlidersHorizontal, RotateCcw, X
} from 'lucide-react';

const CATEGORY_ICONS = {
  'Catering': Utensils,
  'Catering & Food': Utensils,
  'Makeup & Beauty': Sparkles,
  'Photography': Camera,
  'Photography & Video': Camera,
  'Entertainment': Music,
  'Entertainment & Music': Music,
  'Decor & Floral': Flower2,
  'Decoration & Flowers': Flower2,
  'Security': Shield,
  'Security & Bouncer': Shield,
  'Security Services': Shield,
  'Celebrity': Package,
  'Celebrity / Artist': Package,
  'Logistics & Support': Truck,
  'Logistic & Support': Truck,
  'Event Management': Package,
  'AV & Tech Equipment': Package,
  'Transportation': Truck,
  'Cleaning Services': Package,
  'Other': Package,
};

const CATEGORY_FALLBACK_IMAGES = {
  'Catering': 'https://images.unsplash.com/photo-1555244162-803834f70033?w=800&q=80',
  'Catering & Food': 'https://images.unsplash.com/photo-1555244162-803834f70033?w=800&q=80',
  'Makeup & Beauty': 'https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?w=800&q=80',
  'Photography': 'https://images.unsplash.com/photo-1516035069371-29a1b244cc32?w=800&q=80',
  'Photography & Video': 'https://images.unsplash.com/photo-1516035069371-29a1b244cc32?w=800&q=80',
  'Entertainment': 'https://images.unsplash.com/photo-1492684223066-81342ee5ff30?w=800&q=80',
  'Entertainment & Music': 'https://images.unsplash.com/photo-1492684223066-81342ee5ff30?w=800&q=80',
  'Decor & Floral': 'https://images.unsplash.com/photo-1464366400600-7168b8af9bc3?w=800&q=80',
  'Decoration & Flowers': 'https://images.unsplash.com/photo-1464366400600-7168b8af9bc3?w=800&q=80',
  'Security': 'https://images.unsplash.com/photo-1582139329536-e7284fece509?w=800&q=80',
  'Security & Bouncer': 'https://images.unsplash.com/photo-1582139329536-e7284fece509?w=800&q=80',
  'Security Services': 'https://images.unsplash.com/photo-1582139329536-e7284fece509?w=800&q=80',
  'Celebrity': 'https://images.unsplash.com/photo-1540575467063-178a50c2df87?w=800&q=80',
  'Celebrity / Artist': 'https://images.unsplash.com/photo-1540575467063-178a50c2df87?w=800&q=80',
  'Logistics & Support': 'https://images.unsplash.com/photo-1544620347-c4fd4a3d5957?w=800&q=80',
  'Logistic & Support': 'https://images.unsplash.com/photo-1544620347-c4fd4a3d5957?w=800&q=80',
  'Event Management': 'https://images.unsplash.com/photo-1511578314322-379afb476865?w=800&q=80',
  'AV & Tech Equipment': 'https://images.unsplash.com/photo-1558618666-fcd25c85cd64?w=800&q=80',
  'Transportation': 'https://images.unsplash.com/photo-1544620347-c4fd4a3d5957?w=800&q=80',
  'Cleaning Services': 'https://images.unsplash.com/photo-1581578731548-c64695cc6952?w=800&q=80',
  'Other': 'https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?w=800&q=80',
};

export default function PremiumServicesSection() {
  const router = useRouter();
  const [vendorServices, setVendorServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [cityInput, setCityInput] = useState('');
  const [cityFilter, setCityFilter] = useState('');
  const [sortBy, setSortBy] = useState('recommended');
  const [verifiedOnly, setVerifiedOnly] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setSearchTerm(searchInput.trim()), 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    const t = setTimeout(() => setCityFilter(cityInput.trim()), 300);
    return () => clearTimeout(t);
  }, [cityInput]);

  const fetchServices = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ limit: '16' });
      if (selectedCategory) params.set('category', selectedCategory);
      if (searchTerm) params.set('search', searchTerm);
      if (cityFilter) params.set('city', cityFilter);
      if (sortBy && sortBy !== 'recommended') params.set('sort', sortBy);

      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/vendor-services?${params.toString()}`);
      const d = await res.json();
      if (d.success && Array.isArray(d.services)) {
        setVendorServices(d.services);
      }
    } catch (err) {
      console.error('Error fetching vendor services:', err);
    } finally {
      setLoading(false);
    }
  }, [selectedCategory, searchTerm, cityFilter, sortBy]);

  useEffect(() => {
    fetchServices();
  }, [fetchServices]);

  const displayedServices = verifiedOnly
    ? vendorServices.filter((svc) => svc.isVerified)
    : vendorServices;

  const hasFilters = Boolean(selectedCategory || searchTerm || cityFilter || sortBy !== 'recommended' || verifiedOnly);

  const buildMoreUrl = () => {
    const params = new URLSearchParams();
    if (selectedCategory) params.set('category', selectedCategory);
    if (searchTerm) params.set('search', searchTerm);
    if (cityFilter) params.set('city', cityFilter);
    const qs = params.toString();
    return qs ? `/other-services?${qs}` : '/other-services';
  };

  return (
    <section className="py-6 lg:py-8 bg-gray-50 dark:bg-slate-900">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">

        {/* Section Header */}
        <div className="text-center mb-5">
          <p className="text-sm font-medium text-gray-500 dark:text-slate-400 uppercase tracking-wider mb-1">
            Premium Vendor Services
          </p>
          <h2 className="font-serif text-2xl sm:text-3xl lg:text-4xl font-bold text-gray-900 dark:text-slate-100 mb-2">
            Complete Your Event
          </h2>
          <p className="text-sm text-gray-500 dark:text-slate-400 max-w-2xl mx-auto">
            Book trusted & verified event professionals for catering, photography, decor, DJ, makeup, and security — all at transparent prices.
          </p>
        </div>

        {/* Vendor Category Pills + Filter & More Bar */}
        <div className="mb-6 bg-white dark:bg-slate-800/90 rounded-2xl border border-gray-200/80 dark:border-slate-700 p-3 sm:p-4 shadow-sm space-y-3">
          {/* Horizontal Category Chips (Mobile-first swipeable) */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
            <button
              type="button"
              onClick={() => setSelectedCategory('')}
              className={`shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                selectedCategory === ''
                  ? 'bg-[#F59F0A] text-white border-[#F59F0A] shadow-sm'
                  : 'bg-gray-50 dark:bg-slate-900 text-gray-700 dark:text-slate-200 border-gray-200 dark:border-slate-700 hover:border-amber-300'
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              All Services
            </button>
            {serviceCategories.map((cat) => {
              const CatIcon = cat.icon || Package;
              const isSel = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(isSel ? '' : cat.id)}
                  className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer"
                  style={{
                    backgroundColor: isSel ? cat.iconColor : cat.bg,
                    borderColor: isSel ? cat.iconColor : cat.border,
                    color: isSel ? '#ffffff' : cat.iconColor,
                  }}
                >
                  <CatIcon className="w-3.5 h-3.5" />
                  {cat.label}
                </button>
              );
            })}
          </div>

          {/* Search, City, Verified, Sort & Filter/More */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-center pt-2 border-t border-gray-100 dark:border-slate-700/70">
            <div className="lg:col-span-4 relative flex items-center bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-xl px-3 py-2">
              <Search className="w-4 h-4 text-primary-500 mr-2 shrink-0" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search catering, photographer, decor..."
                className="w-full bg-transparent text-xs sm:text-sm text-gray-800 dark:text-slate-100 placeholder-gray-400 outline-none"
              />
              {searchInput && (
                <button type="button" onClick={() => setSearchInput('')} className="text-gray-400 hover:text-gray-600 ml-1">
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="lg:col-span-3 relative flex items-center bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-xl px-3 py-2">
              <MapPin className="w-4 h-4 text-primary-500 mr-2 shrink-0" />
              <input
                type="text"
                value={cityInput}
                onChange={(e) => setCityInput(e.target.value)}
                placeholder="City (e.g. Bhopal, Jaipur)"
                className="w-full bg-transparent text-xs sm:text-sm text-gray-800 dark:text-slate-100 placeholder-gray-400 outline-none"
              />
              {cityInput && (
                <button type="button" onClick={() => setCityInput('')} className="text-gray-400 hover:text-gray-600 ml-1">
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="lg:col-span-2">
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                aria-label="Sort vendor services"
                className="w-full bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs sm:text-sm font-semibold text-gray-700 dark:text-slate-200 outline-none cursor-pointer"
              >
                <option value="recommended">Recommended</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
                <option value="newest">Newest</option>
              </select>
            </div>

            <div className="lg:col-span-3 flex items-center justify-between sm:justify-end gap-2">
              <button
                type="button"
                onClick={() => setVerifiedOnly((v) => !v)}
                className={`inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                  verifiedOnly
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-gray-50 dark:bg-slate-900 text-gray-700 dark:text-slate-200 border-gray-200 dark:border-slate-700 hover:border-emerald-400'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Verified
              </button>

              {hasFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategory('');
                    setSearchInput('');
                    setSearchTerm('');
                    setCityInput('');
                    setCityFilter('');
                    setSortBy('recommended');
                    setVerifiedOnly(false);
                  }}
                  className="p-2 rounded-xl border border-gray-200 dark:border-slate-700 text-gray-500 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                  title="Reset service filters"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}

              <button
                type="button"
                onClick={() => router.push(buildMoreUrl())}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-primary-600 hover:bg-slate-800 text-white text-xs font-bold whitespace-nowrap transition-colors shadow-xs"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Filter &amp; More
              </button>
            </div>
          </div>
        </div>

        {/* Actual Vendor Services Grid (4 Columns on Desktop, up to 16 cards max) */}
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="bg-gray-200 dark:bg-slate-800 rounded-xl h-72 animate-pulse" />
            ))}
          </div>
        ) : displayedServices.length === 0 ? (
          <div className="text-center py-10 bg-white dark:bg-slate-800 rounded-2xl border border-gray-100 dark:border-slate-700">
            <Package className="w-12 h-12 mx-auto text-gray-300 dark:text-slate-600 mb-2" />
            <p className="text-gray-500 dark:text-slate-400 text-sm font-medium">No vendor services match your selected filter.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
            {displayedServices.map((svc) => {
              const Icon = CATEGORY_ICONS[svc.category] || Package;
              const cardImage = svc.featuredImage || svc.images?.[0] || CATEGORY_FALLBACK_IMAGES[svc.category] || '/hero-img.jpg';
              const targetUrl = svc.slug
                ? `/other-services/${svc.slug}`
                : `/other-services/${svc._id}`;
              const companyName = svc.companyName || svc.vendor?.companyName || svc.vendor?.name || 'Verified Vendor';
              const locationText = [svc.city, svc.state].filter(Boolean).join(', ') || 'Available on request';

              return (
                <div
                  key={svc._id}
                  onClick={() => router.push(targetUrl)}
                  className="group bg-white dark:bg-slate-800 rounded-xl overflow-hidden border border-gray-100 dark:border-slate-700 shadow-sm hover:shadow-xl hover:-translate-y-0.5 transition-all duration-300 cursor-pointer flex flex-col justify-between"
                >
                  {/* Card Image & Badges */}
                  <div className="relative aspect-[16/10] overflow-hidden bg-gray-100 dark:bg-slate-700">
                    <OptimizedImage
                      src={cardImage}
                      alt={svc.title}
                      fill
                      quality={65}
                      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" />

                    {/* Top-Left Category Badge */}
                    <div className="absolute top-2.5 left-2.5">
                      <span className="inline-flex items-center gap-1 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm text-[11px] font-semibold text-gray-800 dark:text-slate-100 px-2 py-0.5 rounded-full shadow-sm">
                        <Icon className="h-3 w-3 text-primary-500" />
                        {svc.category}
                      </span>
                    </div>

                    {/* Top-Right Verified / Info Badge */}
                    <div className="absolute top-2.5 right-2.5">
                      {svc.isVerified ? (
                        <span className="inline-flex items-center gap-1 bg-emerald-600 text-white text-[11px] font-bold px-2 py-0.5 rounded-full shadow-sm">
                          <CheckCircle2 className="h-3 w-3" />
                          Verified
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 bg-slate-800/85 text-white text-[11px] font-bold px-2 py-0.5 rounded-full shadow-sm">
                          <Info className="h-3 w-3 text-amber-300" />
                          Info
                        </span>
                      )}
                    </div>

                    {/* Bottom City Overlay */}
                    <div className="absolute bottom-2 left-2.5 flex items-center gap-1 text-white text-xs font-medium drop-shadow-sm">
                      <MapPin className="h-3.5 w-3.5 text-primary-400" />
                      <span>{locationText}</span>
                    </div>
                  </div>

                  {/* Card Content */}
                  <div className="p-3.5 flex flex-col flex-1 justify-between">
                    <div>
                      {/* Service Title */}
                      <h3 className="font-serif text-sm sm:text-base font-bold text-gray-900 dark:text-slate-100 group-hover:text-primary-500 transition-colors line-clamp-1 mb-1">
                        {svc.title}
                      </h3>

                      {/* Vendor / Company Name + Experience */}
                      <div className="flex items-center justify-between gap-1.5 text-xs text-gray-500 dark:text-slate-400 mb-1.5">
                        <div className="flex items-center gap-1 min-w-0">
                          <Building2 className="h-3 w-3 text-gray-400 shrink-0" />
                          <span className="truncate font-medium">{companyName}</span>
                        </div>
                        {Number(svc.experienceYears) > 0 && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 text-[10px] font-bold shrink-0">
                            <Briefcase className="w-2.5 h-2.5" />
                            {svc.experienceYears}+ Yrs Exp
                          </span>
                        )}
                      </div>

                      {svc.specialization?.length > 0 && (
                        <div className="flex flex-wrap gap-1 mb-1">
                          {svc.specialization.slice(0, 2).map((sp, i) => (
                            <span key={i} className="text-[10px] bg-primary-50 dark:bg-primary-950/40 text-primary-700 dark:text-primary-300 px-1.5 py-0.5 rounded-full font-semibold">
                              {sp}
                            </span>
                          ))}
                          {svc.specialization.length > 2 && (
                            <span className="text-[10px] text-gray-400 font-semibold self-center">
                              +{svc.specialization.length - 2}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Rating & Pricing Row */}
                    <div className="pt-2 border-t border-gray-100 dark:border-slate-700/60 mt-2 flex items-end justify-between">
                      <div>
                        {svc.startingPrice > 0 ? (
                          <>
                            <span className="text-[10px] text-gray-400 dark:text-slate-500 block leading-tight">
                              Starting from
                            </span>
                            <div className="text-sm font-bold text-primary-600 dark:text-primary-400">
                              ₹{Number(svc.startingPrice).toLocaleString('en-IN')}{' '}
                              <span className="text-[10px] font-normal text-gray-500">onwards</span>
                            </div>
                          </>
                        ) : (
                          <span className="text-xs font-semibold text-gray-600 dark:text-slate-300">
                            Price on request
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1 bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 px-2 py-0.5 rounded text-xs font-bold">
                        <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                        <span>{svc.rating ? Number(svc.rating).toFixed(1) : '5.0'}</span>
                      </div>
                    </div>

                    {/* Action Button */}
                    <div className="mt-3">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          router.push(targetUrl);
                        }}
                        className="w-full py-1.5 px-3 bg-gray-50 dark:bg-slate-700/50 hover:bg-primary-50 dark:hover:bg-primary-950/30 border border-gray-200 dark:border-slate-600 hover:border-primary-400 text-gray-800 dark:text-slate-200 hover:text-primary-600 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 transition-all"
                      >
                        <span>View Details</span>
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    </div>

                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* View All Button */}
        <div className="text-center mt-6">
          <button
            onClick={() => router.push('/other-services')}
            className="inline-flex items-center gap-2 px-6 py-3 bg-[#F59F0A] hover:bg-[#D97706] text-white rounded-lg text-sm font-semibold transition-all duration-300 shadow-md hover:shadow-lg"
          >
            Explore All Vendor Services <ArrowRight className="w-4 h-4" />
          </button>
        </div>

      </div>
    </section>
  );
}
