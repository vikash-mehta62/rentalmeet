'use client';

import { useAuthStore } from '@/lib/store';
import Link from 'next/link';
import { ShieldAlert, ArrowLeft } from 'lucide-react';

const FALLBACK_ROUTE_PRIORITY = [
  ['dashboard', '/vendor/dashboard'],
  ['services', '/vendor/services'],
  ['bookings', '/vendor/bookings'],
  ['offlineBookings', '/vendor/offline-bookings'],
  ['enquiries', '/vendor/enquiries'],
  ['payments', '/vendor/payments'],
  ['customers', '/vendor/customers'],
  ['quotations', '/vendor/quotation-downloads'],
  ['coupons', '/vendor/coupons'],
  ['mediaProfile', '/vendor/media-profile'],
  ['subscription', '/vendor/subscription'],
  ['notifications', '/vendor/push-notifications'],
  ['profile', '/vendor/profile'],
];

export default function VendorPermissionGuard({ permission, vendorOnly = false, children }) {
  const { user } = useAuthStore();

  if (!user || user.role === 'vendor') {
    return <>{children}</>;
  }

  if (user.role === 'vendor_staff') {
    const perms = user.permissions || {};
    const firstAllowed = FALLBACK_ROUTE_PRIORITY.find(([k]) => Boolean(perms[k]))?.[1] || '/';

    let hasPermission = true;
    if (vendorOnly) {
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
            You do not have permission to view this page. Please ask your Primary Vendor to grant access under Staff &amp; Rights.
          </p>
          <Link
            href={firstAllowed}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-primary-500 hover:bg-primary-600 text-white rounded-lg text-sm font-semibold transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Go Back
          </Link>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
