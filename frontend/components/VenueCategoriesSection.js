'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowRight, Building2 } from 'lucide-react';
import { venueTypeToSlug } from '@/data/venueTypeData';
import { getIconForCategory } from '@/lib/venueCategories';
import { getVenueStartingPrice } from '@/lib/venuePricing';

// Alternating color palette — bg, icon bg, icon color, border
const CARD_COLORS = [
  { bg: 'bg-orange-50',  iconBg: 'bg-orange-400',  iconColor: 'text-white',      border: 'border-orange-200',  hover: 'hover:border-orange-400' },
  { bg: 'bg-pink-50',    iconBg: 'bg-pink-100',    iconColor: 'text-pink-500',   border: 'border-pink-200',    hover: 'hover:border-pink-400' },
  { bg: 'bg-blue-50',    iconBg: 'bg-blue-100',    iconColor: 'text-blue-500',   border: 'border-blue-200',    hover: 'hover:border-blue-400' },
  { bg: 'bg-purple-50',  iconBg: 'bg-purple-100',  iconColor: 'text-purple-500', border: 'border-purple-200',  hover: 'hover:border-purple-400' },
  { bg: 'bg-green-50',   iconBg: 'bg-green-100',   iconColor: 'text-green-600',  border: 'border-green-200',   hover: 'hover:border-green-400' },
  { bg: 'bg-yellow-50',  iconBg: 'bg-yellow-100',  iconColor: 'text-yellow-600', border: 'border-yellow-200',  hover: 'hover:border-yellow-400' },
  { bg: 'bg-red-50',     iconBg: 'bg-red-100',     iconColor: 'text-red-500',    border: 'border-red-200',     hover: 'hover:border-red-400' },
  { bg: 'bg-teal-50',    iconBg: 'bg-teal-100',    iconColor: 'text-teal-600',   border: 'border-teal-200',    hover: 'hover:border-teal-400' },
];

export default function VenueCategoriesSection() {
  const router = useRouter();
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      fetch(`${process.env.NEXT_PUBLIC_API_URL}/venue-types`, { cache: 'no-store' }).then(r => r.json()).catch(() => ({})),
      fetch(`${process.env.NEXT_PUBLIC_API_URL}/venues?limit=500`).then(r => r.json()).catch(() => ({})),
    ])
      .then(([typesRes, venuesRes]) => {
        const typeNames = typesRes?.success && Array.isArray(typesRes.venueTypes)
          ? typesRes.venueTypes.map(vt => vt.name).filter(Boolean)
          : [];

        const venues = venuesRes?.success && Array.isArray(venuesRes.venues) ? venuesRes.venues : [];
        const counts = {};
        const minPrices = {};

        venues.forEach((venue) => {
          const types = Array.isArray(venue.venueType)
            ? venue.venueType
            : venue.venueType
              ? [venue.venueType]
              : [];

          const startPriceObj = getVenueStartingPrice(venue);
          const vPrice = Number(startPriceObj?.amount || venue.startingPrice || 0);

          types.forEach((typeName) => {
            if (!typeName) return;
            counts[typeName] = (counts[typeName] || 0) + 1;
            if (vPrice > 0 && (!minPrices[typeName] || vPrice < minPrices[typeName])) {
              minPrices[typeName] = vPrice;
            }
          });
        });

        const merged = typeNames.map((name) => ({
          name,
          icon: getIconForCategory(name) || Building2,
          price: minPrices[name] || 0,
          count: counts[name] || 0,
        }));

        setCategories(merged);
      })
      .catch(() => setCategories([]))
      .finally(() => setLoading(false));
  }, []);

  return (
    <section className="py-5 lg:py-5 bg-white dark:bg-slate-950">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">

        {/* Header */}
        <div className="text-center mb-4">
          <p className="text-sm font-medium text-gray-500 dark:text-slate-400 uppercase tracking-wider mb-1">Browse by Category</p>
          <h2 className="font-serif text-xl sm:text-2xl lg:text-3xl font-bold text-gray-900 dark:text-slate-100 mb-2">
            Venue Categories
          </h2>
          <p className="text-sm text-gray-500 dark:text-slate-400 max-w-2xl mx-auto">
            Explore verified venue categories curated dynamically for meetings, celebrations, and corporate events.
          </p>
        </div>

        {/* Grid - Dynamic from DB */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3 sm:gap-4">
          {loading ? (
            Array.from({ length: 12 }).map((_, i) => (
              <div key={i} className="h-28 rounded-xl bg-gray-100 dark:bg-slate-800 animate-pulse" />
            ))
          ) : categories.length === 0 ? (
            <div className="col-span-full text-center py-6 text-sm text-gray-400">
              No venue categories available yet.
            </div>
          ) : (
            categories.slice(0, 12).map((cat, i) => {
              const Icon = cat.icon;
              const c = CARD_COLORS[i % CARD_COLORS.length];
              return (
                <button
                  key={cat.name}
                  onClick={() => router.push(`/venues/type/${venueTypeToSlug(cat.name)}`)}
                  className={`group flex flex-col items-center text-center gap-2 p-3.5 rounded-xl border ${c.border} ${c.bg} ${c.hover} hover:shadow-md transition-all duration-300 cursor-pointer`}
                >
                  <div className={`inline-flex items-center justify-center w-10 h-10 rounded-lg ${c.iconBg} ${c.iconColor} transition-colors duration-300 flex-shrink-0`}>
                    <Icon className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="font-semibold text-xs leading-tight text-gray-800 dark:text-slate-100">{cat.name}</p>
                    <p className="text-[10px] text-gray-400 dark:text-slate-500 mt-0.5">{cat.count} {cat.count === 1 ? 'venue' : 'venues'}</p>
                    {cat.price > 0 && (
                      <p className="text-[10px] text-primary-500 font-medium mt-0.5">From ₹{cat.price.toLocaleString('en-IN')}</p>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* View All */}
        <div className="text-center mt-5">
          <button
            onClick={() => router.push('/venues')}
                    className="inline-flex items-center gap-2 px-6 py-3 bg-[#F59F0A] hover:bg-[#D97706] text-white rounded-lg text-sm font-semibold transition-all duration-300"

          >
            Browse All Categories <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </section>
  );
}

