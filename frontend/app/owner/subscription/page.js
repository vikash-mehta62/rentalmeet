'use client';

import OwnerLayout from '@/components/owner/OwnerLayout';
import OwnerPermissionGuard from '@/components/owner/OwnerPermissionGuard';
import SubscriptionPlansPortal from '@/components/subscription/SubscriptionPlansPortal';

export default function OwnerSubscriptionPage() {
  return (
    <OwnerLayout>
      <OwnerPermissionGuard permission="subscription">
        <SubscriptionPlansPortal portalRole="owner" />
      </OwnerPermissionGuard>
    </OwnerLayout>
  );
}
