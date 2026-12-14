'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuthStore } from '@/lib/store';
import ServiceForm from '@/components/vendor/ServiceForm';
import VendorLayout from '@/components/vendor/VendorLayout';
import { Lock, Sparkles, ArrowLeft } from 'lucide-react';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api';

export default function NewService() {
  const router = useRouter();
  const { token } = useAuthStore();
  const [checking, setChecking] = useState(true);
  const [requiresUpgrade, setRequiresUpgrade] = useState(false);

  useEffect(() => {
    if (!token) {
      router.push('/login');
      return;
    }
    checkLimit();
  }, [token]);

  const checkLimit = async () => {
    try {
      const [svcRes, subRes] = await Promise.all([
        fetch(`${API_BASE}/vendor/services`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${API_BASE}/subscription/my-status`, { headers: { Authorization: `Bearer ${token}` } })
      ]);
      const [svcData, subData] = await Promise.all([svcRes.json(), subRes.json()]);
      const count = svcData?.services?.length ?? 0;
      const canAddMore = subData?.limits?.allowNewListing || subData?.hasPaidAccountUnlock || count === 0;
      if (!canAddMore) {
        setRequiresUpgrade(true);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setChecking(false);
    }
  };

  if (checking) {
    return (
      <VendorLayout title="Add Service" subtitle="Checking subscription limits...">
        <div className="flex items-center justify-center py-16">
          <div className="w-12 h-12 border-4 border-primary-500 border-t-transparent rounded-full animate-spin" />
        </div>
      </VendorLayout>
    );
  }

  if (requiresUpgrade) {
    return (
      <VendorLayout title="Add New Service" subtitle="Additional service listings require a Paid Plan">
        <div className="max-w-2xl mx-auto bg-white rounded-3xl p-8 border border-amber-200 shadow-sm text-center space-y-5 mt-4">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-amber-400 to-rose-500 text-white flex items-center justify-center mx-auto shadow-lg">
            <Lock className="w-8 h-8" />
          </div>
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-extrabold bg-amber-100 text-amber-800 uppercase">
              <Sparkles className="w-3.5 h-3.5" /> Paid Plan Feature
            </span>
            <h2 className="text-2xl font-black text-slate-900">Unlock Multiple Service Listings</h2>
            <p className="text-sm text-slate-600">
              Your 1st Service listing is Free forever. Upgrade to any Paid Service Plan (Monthly, Quarterly, Half Yearly, or Yearly) to list unlimited additional services.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-3">
            <Link
              href="/vendor/subscription"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-sm"
            >
              <Sparkles className="w-4 h-4" /> Upgrade Service Plan
            </Link>
            <Link
              href="/vendor/services"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-sm"
            >
              <ArrowLeft className="w-4 h-4" /> Back to My Services
            </Link>
          </div>
        </div>
      </VendorLayout>
    );
  }

  return <ServiceForm />;
}
