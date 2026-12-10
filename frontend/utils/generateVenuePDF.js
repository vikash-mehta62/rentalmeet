import toast from 'react-hot-toast';
import { downloadBackendPdf } from '@/lib/backendPdf';

/**
 * Downloads the official Venue Dossier PDF from backend
 * (identical across Website and Mobile App).
 */
export async function downloadVenuePDF(venue, platformSettings = null) {
  if (!venue || !venue._id) {
    toast.error('Venue details not available');
    return;
  }
  return downloadBackendPdf({
    endpoint: `/venue/${venue._id}`,
    filename: `${venue.sku || venue._id}-dossier.pdf`
  });
}
