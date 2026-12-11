'use client';

import VendorLayout from '@/components/vendor/VendorLayout';
import VendorPermissionGuard from '@/components/vendor/VendorPermissionGuard';
import SubscriptionPlansPortal from '@/components/subscription/SubscriptionPlansPortal';

export default function VendorSubscriptionPage() {
  return (
    <VendorLayout>
      <VendorPermissionGuard permission="subscription">
        <SubscriptionPlansPortal portalRole="vendor" />
      </VendorPermissionGuard>
    </VendorLayout>
  );
}
