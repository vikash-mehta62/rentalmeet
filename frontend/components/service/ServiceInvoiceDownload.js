'use client';

import React from 'react';
import { FileText } from 'lucide-react';
import { downloadBackendPdf } from '@/lib/backendPdf';

export default function ServiceInvoiceDownload({ booking: b, userRole = 'customer' }) {
  if (!b || b.status !== 'completed') return null;

  const [loading, setLoading] = React.useState({ service: false, platform: false });
  const bookingRef = b.bookingNumber || b._id?.slice(-8).toUpperCase() || 'N/A';

  const generatePDF = async (type) => {
    if (!b?._id) return;
    setLoading(p => ({ ...p, [type]: true }));
    try {
      await downloadBackendPdf({
        endpoint: `/service-booking/${b._id}?type=${type}`,
        filename: `${type === 'service' ? 'ServiceInvoice' : 'PlatformInvoice'}-${bookingRef}.pdf`
      });
    } finally {
      setLoading(p => ({ ...p, [type]: false }));
    }
  };

  return (
    <div className="flex items-center gap-2 flex-wrap">
      <button
        onClick={() => generatePDF('service')}
        disabled={loading.service}
        className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-xs font-semibold transition-colors disabled:opacity-60"
      >
        <FileText className="w-3.5 h-3.5" />
        {loading.service ? 'Generating...' : 'Service Invoice'}
      </button>
      <button
        onClick={() => generatePDF('platform')}
        disabled={loading.platform}
        className="flex items-center gap-1.5 px-3 py-1.5 bg-sky-500 hover:bg-sky-600 text-white rounded-lg text-xs font-semibold transition-colors disabled:opacity-60"
      >
        <FileText className="w-3.5 h-3.5" />
        {loading.platform ? 'Generating...' : 'Platform Invoice'}
      </button>
    </div>
  );
}
