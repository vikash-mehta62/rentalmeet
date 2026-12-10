'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Users, Star, ArrowRight, Leaf, UtensilsCrossed, Utensils, CheckCircle2, Info, Share2, Heart } from 'lucide-react';
import { getVenueStartingPrice, isVenueVerified } from '@/lib/venuePricing';
import { parseVenueTypes } from '@/lib/venueCategories';
import { useFavorites } from '@/lib/favorites';
import { shareItem } from '@/lib/share';
import OptimizedImage from '@/components/common/OptimizedImage';
import { VenueTrustBadges, VenueCardAmenitiesRow } from '@/components/common/VenueTrustBadges';

function getFoodTypeIcon(foodType) {
  if (foodType === 'Veg') return Leaf;
  if (foodType === 'Non Veg') return UtensilsCrossed;
  return Utensils;
}

function getVenueTypeLabel(venue) {
  if (Array.isArray(venue?.venueType)) {
    return venue.venueType.join(', ') || 'Venue';
  }
  return venue?.venueType || 'Venue';
}

function getCapacityLabel(venue) {
  return venue?.capacity ? `${venue.capacity} persons` : 'Capacity on request';
}

export default function FeaturedVenues() {
  const router = useRouter();
  const [venues, setVenues] = useState([]);
  const [loading, setLoading] = useState(true);
  const { isVenueFav, toggleVenue } = useFavorites();

  const fetchFeaturedVenues = async (loc = null) => {
    try {
      const params = new URLSearchParams({ limit: '24', sort: loc?.lat ? 'nearest' : 'recommended' });
      if (loc?.city) params.set('city', loc.city);
      if (loc?.lat && loc?.lng) {
        params.set('lat', String(loc.lat));
        params.set('lng', String(loc.lng));
      }

      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/venues?${params.toString()}`);
      const data = await response.json();
      if (data.success && Array.isArray(data.venues)) {
        // Respect backend smart ranking (GPS distance / Network city + Verified + Plan Tier + Rating)
        setVenues(data.venues.slice(0, 24));
      }
    } catch (error) {
      console.error('Error fetching venues:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let initialLoc = null;
    try {
      const saved = sessionStorage.getItem('rm_user_location');
      if (saved) initialLoc = JSON.parse(saved);
    } catch {}

    // Fetch immediately on mount — never block UI waiting on GPS hardware
    fetchFeaturedVenues(initialLoc);

    if (!initialLoc?.lat && typeof navigator !== 'undefined' && navigator.permissions?.query) {
      navigator.permissions.query({ name: 'geolocation' }).then((perm) => {
        if (perm.state === 'granted') {
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              const gpsLoc = { lat: pos.coords.latitude, lng: pos.coords.longitude, city: initialLoc?.city || '' };
              try { sessionStorage.setItem('rm_user_location', JSON.stringify(gpsLoc)); } catch {}
              fetchFeaturedVenues(gpsLoc);
            },
            () => {},
            { maximumAge: 300000, timeout: 4000 }
          );
        }
      }).catch(() => {});
    }

    const onLocChange = (e) => {
      const detail = e?.detail || null;
      fetchFeaturedVenues(detail);
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('rm-location-change', onLocChange);
      return () => window.removeEventListener('rm-location-change', onLocChange);
    }
  }, []);

  if (loading) {
    return (
      <section className="py-6 px-4 sm:px-6 bg-gradient-to-br from-blue-50 via-white to-indigo-50 dark:from-slate-900 dark:via-slate-900 dark:to-slate-900">
        <div className="max-w-7xl mx-auto">
          <div className="text-center mb-5">
            <p className="text-sm font-medium text-gray-500 dark:text-slate-400 uppercase tracking-wider mb-1">Our Venues</p>
            <h2 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-gray-900 dark:text-slate-100" style={{ fontFamily: 'Georgia, serif' }}>
              Featured Venues at RentalMeet
            </h2>
            <p className="mt-2 text-sm text-gray-600 dark:text-slate-300 max-w-2xl mx-auto">
              Discover our handpicked selection of premium venues designed to make every meeting and event exceptional.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
              <div key={i} className="bg-gray-200 dark:bg-slate-800 rounded-2xl h-80 animate-pulse"></div>
            ))}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="py-6 px-4 sm:px-6">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="text-center mb-5">
          <p className="text-sm font-medium text-gray-500 dark:text-slate-400 uppercase tracking-wider mb-1">Our Venues</p>
          <h2 className="font-serif text-2xl sm:text-3xl lg:text-4xl font-bold text-gray-900 dark:text-slate-100">
            Featured Venues at RentalMeet
          </h2>
          <p className="mt-2 text-sm text-gray-600 dark:text-slate-300 max-w-2xl mx-auto">
            Discover our handpicked selection of verified venues ranked by location, rating &amp; quality.
          </p>
        </div>

        {/* Venues Grid — 4x6 Cards (4 Columns on Desktop) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
          {venues.map((venue) => {
            const featuredImage = venue.images?.find((img) => img.isFeatured)?.url || venue.images?.[0]?.url || '/hero-img.jpg';
            const foodType = venue.foodType || 'Veg';
            const FoodIcon = getFoodTypeIcon(foodType);
            const { primary: primaryVenueType, extraCount: extraVenueTypesCount, list: allVenueTypes } = parseVenueTypes(venue);
            const capacityLabel = getCapacityLabel(venue);
            
            return (
              <div
                key={venue._id}
                onClick={() => router.push(`/venues/${venue.sku}`)}
                className="group relative flex flex-col justify-between bg-white dark:bg-slate-900 rounded-xl overflow-hidden shadow-md hover:shadow-xl transition-all duration-300 cursor-pointer border border-transparent dark:border-slate-800"
              >
                {/* Image Container */}
                <div className="relative h-48 overflow-hidden bg-gray-200 dark:bg-slate-800">
                  <OptimizedImage
                    src={featuredImage}
                    alt={venue.businessName}
                    fill
                    quality={65}
                    sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                  />

                  {/* Watermark */}
                  <div className="watermark-logo">
                    <img src="/logo.png" alt="" draggable={false} />
                  </div>

                  {/* Capacity Badge */}
                  <div className="absolute top-3 left-3 bg-white dark:bg-slate-900 px-3 py-1 rounded-full flex items-center gap-1.5 shadow-md">
                    <Users className="w-3.5 h-3.5 text-gray-800 dark:text-slate-200" />
                    <span className="text-xs font-bold text-gray-900 dark:text-slate-100">
                      {capacityLabel}
                    </span>
                  </div>

                  {/* Top-Right Action Buttons: Share & Favorite */}
                  <div className="absolute top-3 right-3 flex items-center gap-1.5 z-10">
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
                      className="h-8 w-8 rounded-full shadow-md flex items-center justify-center transition-all active:scale-95 cursor-pointer bg-white/90 dark:bg-slate-900/90 text-slate-700 dark:text-slate-300 hover:text-primary-600 backdrop-blur-xs"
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
                        toggleVenue(venue);
                      }}
                      className={`h-8 w-8 rounded-full shadow-md flex items-center justify-center transition-all active:scale-95 cursor-pointer ${
                        isVenueFav(venue._id) || isVenueFav(venue.sku)
                          ? 'bg-red-50 text-red-500'
                          : 'bg-white/90 dark:bg-slate-900/90 text-slate-700 dark:text-slate-300 hover:text-red-500 backdrop-blur-xs'
                      }`}
                      aria-label="Toggle Favorite"
                      title="Toggle Favorite"
                    >
                      <Heart className={`h-4 w-4 ${isVenueFav(venue._id) || isVenueFav(venue.sku) ? 'fill-current' : ''}`} />
                    </button>
                  </div>

                  {/* Verified & Trusted Badges Overlay */}
                  <div className="absolute bottom-3 right-3 z-10">
                    <VenueTrustBadges venue={venue} verified={isVenueVerified(venue)} showInfoFallback size="sm" />
                  </div>

                  {/* Coupon Badge — bottom-left overlay */}
                  {venue.activeCoupons?.length > 0 && (
                    <div className="absolute bottom-3 left-3">
                      <span className="inline-flex items-center gap-1 bg-green-500 text-white text-[10px] font-bold px-2 py-1 rounded-full shadow-md">
                        🏷️ Save {venue.activeCoupons[0].discountType === 'percentage'
                          ? `${venue.activeCoupons[0].discountValue}%${venue.activeCoupons[0].maxDiscount ? ` (max ₹${venue.activeCoupons[0].maxDiscount})` : ''}`
                          : `₹${venue.activeCoupons[0].discountValue}`} off
                      </span>
                    </div>
                  )}
                </div>

                {/* Content */}
                <div className="p-4 flex flex-col flex-1 justify-between">
                  <div>
                    {/* 1. Venue Name First */}
                    <h3 className="font-serif text-lg font-semibold text-gray-900 dark:text-slate-100 mb-1.5 line-clamp-1 group-hover:text-primary-500 transition-colors">
                      {venue.businessName}
                    </h3>

                    {/* 2. Venue Type (+N badge when multiple) & Capacity */}
                    <div className="flex flex-wrap items-center gap-1.5 mb-2" title={allVenueTypes.join(', ')}>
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
                      <span className="text-xs text-gray-500 dark:text-slate-400">
                        • {capacityLabel}
                      </span>
                    </div>

                    {/* 3. Address row */}
                    <p className="text-xs text-gray-500 dark:text-slate-400 mb-2 line-clamp-1">
                      {[venue.location?.area, venue.location?.city, venue.location?.state].filter(Boolean).join(', ') || venue.location?.address || 'Address not available'}
                    </p>
                  </div>

                  {/* Amenities Icons */}
                  <div className="mb-3">
                    <VenueCardAmenitiesRow venue={venue} foodType={foodType} FoodIcon={FoodIcon} />
                  </div>

                  {/* Price and Button */}
                  <div className="flex items-end justify-between pt-3 border-t border-gray-100 dark:border-slate-800">
                    <div>
                      <p className="text-xs text-gray-500 dark:text-slate-400 mb-0.5">Starting from</p>
                      {(() => {
                        const startingPrice = getVenueStartingPrice(venue);
                        return (
                          <p className="text-lg font-bold text-[#F59F0A]">
                            {startingPrice.amount > 0 ? (
                              <>
                                {startingPrice.formatted}
                                {startingPrice.label && (
                                  <span className="text-xs font-normal text-gray-500 dark:text-slate-400 ml-1">
                                    {startingPrice.label}
                                  </span>
                                )}
                              </>
                            ) : (
                              'Price on request'
                            )}
                          </p>
                        );
                      })()}
                    </div>
                    <button className="bg-[#F59F0A] hover:bg-[#D97706] text-white font-semibold px-4 py-2 rounded-lg transition-all duration-300 text-sm whitespace-nowrap">
                      View Details
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* View All Button */}
        <div className="text-center mt-5">
          <button
            onClick={() => router.push('/venues')}
            className="inline-flex items-center gap-2 px-6 py-3 bg-[#F59F0A] hover:bg-[#D97706] text-white rounded-lg text-sm font-semibold transition-all duration-300"
          >
            View All Venues <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </section>
  );
}




