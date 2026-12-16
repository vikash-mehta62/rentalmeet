/**
 * Normalize website / social handle values into safe external https URLs.
 */
export function normalizeExternalUrl(raw, platform = 'website') {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  const clean = s.replace(/^@/, '');
  if (platform === 'instagram') {
    if (clean.toLowerCase().includes('instagram.com')) return `https://${clean}`;
    return `https://instagram.com/${clean}`;
  }
  if (platform === 'facebook') {
    if (clean.toLowerCase().includes('facebook.com')) return `https://${clean}`;
    return `https://facebook.com/${clean}`;
  }
  return `https://${clean}`;
}
