'use client';

import OwnerLayout from '@/components/owner/OwnerLayout';
import OwnerPermissionGuard from '@/components/owner/OwnerPermissionGuard';
import StaffManagementPortal from '@/components/staff/StaffManagementPortal';

export default function OwnerStaffPage() {
  return (
    <OwnerLayout>
      <OwnerPermissionGuard ownerOnly>
        <StaffManagementPortal portalRole="owner" />
      </OwnerPermissionGuard>
    </OwnerLayout>
  );
}
