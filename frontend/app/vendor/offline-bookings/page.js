'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import VendorLayout from '@/components/vendor/VendorLayout';
import { BookOpen, Info } from 'lucide-react';

export default function VendorOfflineBookingsDisabledPage() {
  const router = useRouter();

  useEffect(() => {
    const t = setTimeout(() => {
      router.replace('/vendor/bookings');
    }, 1200);
    return () => clearTimeout(t);
  }, [router]);

  return (
    <VendorLayout title="Online Bookings" subtitle="Offline bookings are not applicable for Service Vendors">
      <div className="max-w-xl mx-auto mt-8 bg-white rounded-3xl border border-slate-200 p-8 text-center space-y-4 shadow-sm">
        <div className="w-14 h-14 rounded-2xl bg-sky-50 text-sky-600 flex items-center justify-center mx-auto">
          <Info className="w-7 h-7" />
        </div>
        <h2 className="text-xl font-black text-slate-900">Offline Bookings Disabled for Vendors</h2>
        <p className="text-sm text-slate-600">
          Offline bookings are only supported for Venue Owners. Please manage all service bookings from Online Bookings.
        </p>
        <Link
          href="/vendor/bookings"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary-500 hover:bg-primary-600 text-white text-sm font-bold transition-colors"
        >
          <BookOpen className="w-4 h-4" /> Go to Online Bookings
        </Link>
      </div>
    </VendorLayout>
  );
}
