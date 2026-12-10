import toast from 'react-hot-toast';
import { useAuthStore } from '@/lib/store';

export async function downloadBackendPdf({ endpoint, method = 'GET', body = null, filename = 'document.pdf', token = null }) {
  const authToken = token || (typeof window !== 'undefined' ? useAuthStore.getState()?.token : null);
  const toastId = toast.loading('Generating PDF...');
  try {
    const headers = {
      'x-client-platform': 'web'
    };
    if (authToken) headers.Authorization = `Bearer ${authToken}`;
    if (body) headers['Content-Type'] = 'application/json';

    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/pdf${endpoint}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined
    });

    if (!res.ok) {
      let msg = 'Failed to generate PDF';
      try {
        const err = await res.json();
        if (err?.message) msg = err.message;
      } catch (_) {}
      throw new Error(msg);
    }

    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
    toast.success('PDF downloaded!', { id: toastId });
    return true;
  } catch (err) {
    toast.error(err.message || 'PDF download failed', { id: toastId });
    return false;
  }
}
