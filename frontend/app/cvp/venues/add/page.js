'use client';

import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import CvpLayout from '@/components/cvp/CvpLayout';
import FieldAddVenueForm from '@/components/venue-form/FieldAddVenueForm';

export default function CvpAddVenuePage() {
  return (
    <CvpLayout>
      <div className="mb-4">
        <Link
          href="/cvp/venues"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Venue Management
        </Link>
      </div>
      <FieldAddVenueForm portalMode="cvp" />
    </CvpLayout>
  );
}
