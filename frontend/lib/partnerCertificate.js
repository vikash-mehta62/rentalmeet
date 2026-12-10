import { downloadBackendPdf } from '@/lib/backendPdf';

export async function downloadPartnerCertificate(sub, ownerInfo = {}, venues = [], singleVenue = null) {
  if (!sub || sub.plan === 'starter' || !sub._id) return;
  const venueIdParam = singleVenue?._id ? `?venueId=${encodeURIComponent(singleVenue._id)}` : '';
  return downloadBackendPdf({
    endpoint: `/certificate/${sub._id}${venueIdParam}`,
    filename: `RentalMeet-Partner-Certificate-${singleVenue?.sku || sub._id}.pdf`
  });
}
