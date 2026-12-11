'use client';

import dynamic from 'next/dynamic';

const AmbassadorNearbyMapClient = dynamic(
  () => import('@/components/ambassador/AmbassadorNearbyMapClient'),
  {
    ssr: false,
    loading: () => (
      <div className="py-24 text-center">
        <div className="w-9 h-9 border-4 border-primary-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
        <p className="text-xs font-bold text-slate-500">Loading Nearby Venues Map...</p>
      </div>
    ),
  }
);

export default function AmbassadorNearbyMapPage() {
  return <AmbassadorNearbyMapClient />;
}
