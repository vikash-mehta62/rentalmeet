import { downloadBackendPdf } from '@/lib/backendPdf';

/**
 * Downloads the official "Verified by RentalMeet" Certificate from backend
 * once a Venue or Vendor Service is Verified (no paid subscription plan required).
 */
export async function downloadVerifiedCertificate({ type = 'venue', entity = null } = {}) {
  if (!entity?._id) return false;
  const normalizedType = type === 'service' ? 'service' : 'venue';
  const suffix = entity.sku || entity.slug || entity._id;
  return downloadBackendPdf({
    endpoint: `/certificate/${normalizedType}/${entity._id}`,
    filename: `RentalMeet-Verified-Certificate-${suffix}.pdf`
  });
}

/**
 * Backwards-compatible helper: prefers direct Verified Venue/Service certificate
 * when entity is passed, otherwise falls back to subscription-based certificate.
 */
export async function downloadPartnerCertificate(sub, ownerInfo = {}, venues = [], singleVenue = null) {
  const target = singleVenue || (Array.isArray(venues) && venues.length === 1 ? venues[0] : null);
  const isService = sub?.subscriberRole === 'vendor' || Boolean(sub?.service);

  if (target?._id) {
    return downloadVerifiedCertificate({
      type: isService ? 'service' : 'venue',
      entity: target
    });
  }

  if (!sub || !sub._id) return false;
  const venueQuery = singleVenue?._id
    ? (isService
        ? `?serviceId=${encodeURIComponent(singleVenue._id)}`
        : `?venueId=${encodeURIComponent(singleVenue._id)}`)
    : '';
  const suffix = singleVenue?.sku || singleVenue?.slug || sub._id;
  return downloadBackendPdf({
    endpoint: `/certificate/${sub._id}${venueQuery}`,
    filename: `RentalMeet-Verified-Certificate-${suffix}.pdf`
  });
}
