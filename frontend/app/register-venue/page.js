'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/lib/store';
import Navbar from '@/components/Navbar';
import OwnerVenueEditModal from '@/components/venue/OwnerVenueEditModal';
import VenueLimitUpgradeModal from '@/components/owner/VenueLimitUpgradeModal';
import { Building2, Plus } from 'lucide-react';

export default function RegisterVenue() {
  const router = useRouter();
  const { user, token } = useAuthStore();
  const [hydrated, setHydrated] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [limitModalOpen, setLimitModalOpen] = useState(false);
  const [subStatus, setSubStatus] = useState(null);
  const [checkingLimit, setCheckingLimit] = useState(true);

  useEffect(() => {
    setHydrated(true);
  }, []);

  const checkVenueQuota = async (openModalOnPass = false) => {
    setCheckingLimit(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/subscription/my-status`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data?.success) {
        setSubStatus(data);
        const maxVenues = data.limits?.maxVenues ?? data.subscription?.details?.limits?.maxVenues ?? 1;
        const usedVenues = data.usage?.venuesCount ?? data.venuesCount ?? 0;
        if (maxVenues < 99999 && usedVenues >= maxVenues) {
          setLimitModalOpen(true);
          setModalOpen(false);
          return false;
        }
      }
      if (openModalOnPass) {
        setLimitModalOpen(false);
        setModalOpen(true);
      }
      return true;
    } catch {
      if (openModalOnPass) setModalOpen(true);
      return true;
    } finally {
      setCheckingLimit(false);
    }
  };

  // Protect route - only logged-in owners can access
  useEffect(() => {
    if (!hydrated) return;
    if (!token) {
      alert('Please login first to register your venue');
      router.push('/login');
      return;
    }
    
    const canAccess = user?.role === 'owner' || (user?.role === 'owner_staff' && Boolean(user?.permissions?.addVenue || user?.permissions?.venues));
    if (!canAccess) {
      alert('You do not have permission to register venues');
      router.push(user?.role === 'owner_staff' ? '/owner/dashboard' : '/');
      return;
    }

    checkVenueQuota(true);
  }, [hydrated, token, user, router]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 via-white to-orange-50">
      <Navbar />

      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-16 pt-[120px]">
        <div className="bg-white rounded-3xl shadow-xl p-8 md:p-12 text-center border border-gray-100 max-w-2xl mx-auto">
          <div className="w-16 h-16 bg-primary-100 text-primary-600 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <Building2 className="w-8 h-8" />
          </div>
          
          <h1 className="text-3xl font-bold font-heading text-dark-800 mb-2">
            Register Your <span className="text-primary-600">Venue</span>
          </h1>
          <p className="text-gray-600 mb-6 text-sm">
            List your venue on RentalMeet with our quick 10-section single-tab save process.
          </p>

          <button
            type="button"
            disabled={checkingLimit}
            onClick={() => checkVenueQuota(true)}
            className="inline-flex items-center gap-2 px-6 py-3.5 bg-primary-600 hover:bg-primary-700 text-white rounded-xl font-bold text-sm shadow-lg shadow-primary-500/25 transition-all transform hover:-translate-y-0.5 cursor-pointer disabled:opacity-60"
          >
            <Plus className="w-5 h-5" />
            {checkingLimit ? 'Checking Plan Limit...' : 'Open Venue Registration Form'}
          </button>
        </div>
      </div>

      {/* 10-Tab Registration Modal */}
      {modalOpen && (
        <OwnerVenueEditModal
          isOpen={modalOpen}
          venue={null}
          onClose={() => {
            setModalOpen(false);
            router.push('/owner/venues');
          }}
          onSaveSuccess={() => {
            router.push('/owner/venues');
          }}
        />
      )}

      <VenueLimitUpgradeModal
        isOpen={limitModalOpen}
        initialSubStatus={subStatus}
        onClose={() => {
          setLimitModalOpen(false);
          router.push('/owner/venues');
        }}
        onUpgraded={async () => {
          await checkVenueQuota(true);
        }}
      />
    </div>
  );
}
