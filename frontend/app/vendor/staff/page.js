'use client';

import VendorLayout from '@/components/vendor/VendorLayout';
import VendorPermissionGuard from '@/components/vendor/VendorPermissionGuard';
import StaffManagementPortal from '@/components/staff/StaffManagementPortal';

export default function VendorStaffPage() {
  return (
    <VendorLayout>
      <VendorPermissionGuard vendorOnly>
        <StaffManagementPortal portalRole="vendor" />
      </VendorPermissionGuard>
    </VendorLayout>
  );
}
