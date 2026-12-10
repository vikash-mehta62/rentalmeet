import toast from 'react-hot-toast';
import { downloadBackendPdf } from '@/lib/backendPdf';

/**
 * Downloads the Ambassador Profile PDF from backend
 * (identical across Website and Mobile App).
 */
export async function generateAmbassadorPDF(ambassador) {
  if (!ambassador || !ambassador._id) {
    toast.error('Ambassador details not available');
    return;
  }
  return downloadBackendPdf({
    endpoint: `/ambassador/${ambassador._id}`,
    filename: `Ambassador-${ambassador.ambassadorId || ambassador._id}.pdf`
  });
}
