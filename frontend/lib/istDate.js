export const IST_TIMEZONE = 'Asia/Kolkata';

const IST_KEY_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: IST_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * Returns YYYY-MM-DD strictly in India Standard Time (Asia/Kolkata).
 */
export function toISTDateKey(value = new Date()) {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  }
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return IST_KEY_FORMATTER.format(d);
}

export function todayISTKey() {
  return toISTDateKey(new Date());
}

/**
 * Shifts a YYYY-MM-DD string by N calendar days using UTC noon arithmetic (safe from DST/local TZ).
 */
export function shiftISTDateKey(dateKey, deltaDays = 0) {
  const [y, m, d] = String(dateKey || todayISTKey()).split('-').map(Number);
  if (!y || !m || !d) return todayISTKey();
  const dt = new Date(Date.UTC(y, m - 1, d + Number(deltaDays || 0), 12, 0, 0));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

/**
 * Computes { start, end } YYYY-MM-DD ranges strictly in IST.
 */
export function getISTDateRange(filter, customStart = '', customEnd = '') {
  const todayStr = todayISTKey();
  if (filter === 'today') return { start: todayStr, end: todayStr };
  if (filter === 'yesterday') {
    const yest = shiftISTDateKey(todayStr, -1);
    return { start: yest, end: yest };
  }
  if (filter === '7days') return { start: shiftISTDateKey(todayStr, -7), end: todayStr };
  if (filter === '30days') return { start: shiftISTDateKey(todayStr, -30), end: todayStr };
  if (filter === 'thisMonth') {
    const [y, m] = todayStr.split('-');
    return { start: `${y}-${m}-01`, end: todayStr };
  }
  if (filter === 'custom') return { start: customStart || '', end: customEnd || '' };
  return { start: '', end: '' };
}

export function formatDateIST(
  value,
  options = { day: '2-digit', month: 'short', year: 'numeric' }
) {
  if (!value) return '';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-IN', { timeZone: IST_TIMEZONE, ...options });
}

export function formatTimeIST(
  value,
  options = { hour: '2-digit', minute: '2-digit', hour12: true }
) {
  if (!value) return '';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-IN', { timeZone: IST_TIMEZONE, ...options });
}

export function formatDateTimeIST(
  value,
  options = {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }
) {
  if (!value) return '';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-IN', { timeZone: IST_TIMEZONE, ...options });
}
