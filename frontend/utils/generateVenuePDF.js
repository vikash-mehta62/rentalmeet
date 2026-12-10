import { downloadBackendPdf } from '@/lib/backendPdf';

export async function downloadVenuePDF(venue) {
  if (!venue?._id) return;
  return downloadBackendPdf({
    endpoint: `/venue/${venue._id}`,
    filename: `${venue.sku || venue._id}-dossier.pdf`
  });
}
