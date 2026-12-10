'use client';

import { useAuthStore } from '@/lib/store';
import Link from 'next/link';
import { ShieldAlert, ArrowLeft } from 'lucide-react';

const FALLBACK_ROUTE_PRIORITY = [
  ['dashboard', '/owner/dashboard'],
  ['venues', '/owner/venues'],
  ['addVenue', '/register-venue'],
  ['bookings', '/owner/bookings'],
  ['offlineBookings', '/owner/offline-bookings'],
  ['enquiries', '/owner/enquiries'],
  ['payments', '/owner/payments'],
  ['customers', '/owner/customers'],
  ['quotations', '/owner/quotation-downloads'],
  ['coupons', '/owner/coupons'],
  ['mediaProfile', '/owner/media-profile'],
  ['subscription', '/owner/subscription'],
  ['notifications', '/owner/push-notifications'],
  ['profile', '/owner/profile'],
];

export default function OwnerPermissionGuard({ permission, ownerOnly = false, children }) {
  const { user } = useAuthStore();

  // Primary venue owner has full access to all Owner Portal pages
  if (!user || user.role === 'owner') {
    return <>{children}</>;
  }

  if (user.role === 'owner_staff') {
    const perms = user.permissions || {};
    const firstAllowed = FALLBACK_ROUTE_PRIORITY.find(([k]) => Boolean(perms[k]))?.[1] || '/';

    let hasPermission = true;
    if (ownerOnly) {
      hasPermission = false;
    } else if (permission) {
      const required = Array.isArray(permission) ? permission : [permission];
      hasPermission = required.some((perm) => Boolean(perms[perm]));
    }

    if (hasPermission) {
      return <>{children}</>;
    }

    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-soft border border-gray-200 p-8 text-center">
          <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <ShieldAlert className="w-8 h-8 text-red-600" />
          </div>
          <h2 className="text-xl font-bold text-gray-800 mb-2">Access Restricted</h2>
          <p className="text-sm text-gray-600 mb-6">
            You do not have permission to view this page. Please ask your Venue Owner to grant access under Staff &amp; Rights.
          </p>
          <Link
            href={firstAllowed}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-primary-500 hover:bg-primary-600 text-white rounded-lg text-sm font-semibold transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Allowed Page
          </Link>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
