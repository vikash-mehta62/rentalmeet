import { downloadBackendPdf } from '@/lib/backendPdf';

/**
 * Downloads the RentalMeet Subscription Tax Invoice PDF from backend
 * (identical across Website and Mobile App).
 */
export async function downloadSubscriptionInvoice(sub, ownerInfo = {}) {
  if (!sub || !sub._id) return;
  const rawSubRef = sub.subscriptionId || `SUB-${String(sub._id || '').slice(-8).toUpperCase()}`;
  return downloadBackendPdf({
    endpoint: `/subscription/${sub._id}/invoice`,
    filename: `Subscription-Invoice-${rawSubRef}.pdf`
  });
}
