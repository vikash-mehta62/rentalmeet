import { downloadBackendPdf } from '@/lib/backendPdf';

export async function downloadSubscriptionInvoice(sub) {
  if (!sub?._id) return;
  return downloadBackendPdf({
    endpoint: `/subscription/${sub._id}/invoice`,
    filename: `Subscription-Invoice-${sub._id}.pdf`
  });
}
