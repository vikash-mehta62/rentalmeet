'use client';

import AdminLayout from '@/components/admin/AdminLayout';
import PermissionGuard from '@/components/admin/PermissionGuard';
import AddVendorServiceForm from '@/components/vendor-form/AddVendorServiceForm';

export default function AdminAddVendorServicePage() {
  return (
    <AdminLayout title="+ Add Service" subtitle="Onboard and verify a new vendor service instantly">
      <PermissionGuard permission="addVendorService">
        <AddVendorServiceForm portalMode="admin" />
      </PermissionGuard>
    </AdminLayout>
  );
}
