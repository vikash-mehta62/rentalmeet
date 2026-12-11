import { downloadBackendPdf } from '@/lib/backendPdf';

/**
 * Downloads the official "Trusted by RentalMeet" Partner Certificate from backend
 * (identical across Website and Mobile App).
 */
export async function downloadPartnerCertificate(sub, ownerInfo = {}, venues = [], singleVenue = null) {
  if (!sub || !sub._id || sub.plan === 'starter' || sub.plan === 'free') return;
  const venueQuery = singleVenue?._id
    ? (sub.subscriberRole === 'vendor' || sub.service
        ? `?serviceId=${encodeURIComponent(singleVenue._id)}`
        : `?venueId=${encodeURIComponent(singleVenue._id)}`)
    : '';
  const suffix = singleVenue?.sku || singleVenue?.slug || sub._id;
  return downloadBackendPdf({
    endpoint: `/certificate/${sub._id}${venueQuery}`,
    filename: `RentalMeet-Partner-Certificate-${suffix}.pdf`
  });
}
