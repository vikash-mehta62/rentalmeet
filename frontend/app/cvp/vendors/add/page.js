'use client';

import CvpLayout from '@/components/cvp/CvpLayout';
import AddVendorServiceForm from '@/components/vendor-form/AddVendorServiceForm';

export default function CvpAddVendorPage() {
  return (
    <CvpLayout>
      <AddVendorServiceForm portalMode="cvp" />
    </CvpLayout>
  );
}
