const IST_TIMEZONE = 'Asia/Kolkata';
const IST_OFFSET_MS = 330 * 60 * 1000; // UTC +05:30

/**
 * Returns YYYY-MM-DD in India Standard Time (Asia/Kolkata) regardless of server timezone.
 */
function toISTDateKey(value = new Date()) {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  }
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const ist = new Date(d.getTime() + IST_OFFSET_MS);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const day = String(ist.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function todayISTKey() {
  return toISTDateKey(new Date());
}

/**
 * Returns { year, month (0-11), day (1-31), dayOfWeek (0-6), hours, minutes } in IST.
 */
function getISTComponents(value = new Date()) {
  const d = value instanceof Date ? value : new Date(value);
  const ist = new Date(d.getTime() + IST_OFFSET_MS);
  return {
    year: ist.getUTCFullYear(),
    month: ist.getUTCMonth(),
    day: ist.getUTCDate(),
    dayOfWeek: ist.getUTCDay(),
    hours: ist.getUTCHours(),
    minutes: ist.getUTCMinutes(),
    seconds: ist.getUTCSeconds()
  };
}

/**
 * Returns UTC Date representing 00:00:00.000 IST for the given Date or YYYY-MM-DD string.
 */
function startOfDayIST(value = new Date()) {
  const key = toISTDateKey(value);
  if (!key) return null;
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0) - IST_OFFSET_MS);
}

/**
 * Returns UTC Date representing 23:59:59.999 IST for the given Date or YYYY-MM-DD string.
 */
function endOfDayIST(value = new Date()) {
  const key = toISTDateKey(value);
  if (!key) return null;
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 23, 59, 59, 999) - IST_OFFSET_MS);
}

function addDaysIST(value = new Date(), deltaDays = 0) {
  const baseStart = startOfDayIST(value);
  if (!baseStart) return null;
  return new Date(baseStart.getTime() + Number(deltaDays || 0) * 24 * 60 * 60 * 1000);
}

function startOfMonthIST(value = new Date()) {
  const { year, month } = getISTComponents(value);
  return new Date(Date.UTC(year, month, 1, 0, 0, 0, 0) - IST_OFFSET_MS);
}

function endOfMonthIST(value = new Date()) {
  const { year, month } = getISTComponents(value);
  return new Date(Date.UTC(year, month + 1, 0, 23, 59, 59, 999) - IST_OFFSET_MS);
}

function startOfYearIST(value = new Date()) {
  const { year } = getISTComponents(value);
  return new Date(Date.UTC(year, 0, 1, 0, 0, 0, 0) - IST_OFFSET_MS);
}

function endOfYearIST(value = new Date()) {
  const { year } = getISTComponents(value);
  return new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999) - IST_OFFSET_MS);
}

function startOfWeekIST(value = new Date()) {
  const { dayOfWeek } = getISTComponents(value);
  return addDaysIST(value, -dayOfWeek);
}

function endOfWeekIST(value = new Date()) {
  const { dayOfWeek } = getISTComponents(value);
  return endOfDayIST(addDaysIST(value, 6 - dayOfWeek));
}

function getISTYear(value = new Date()) {
  return getISTComponents(value).year;
}

function formatDateIST(value, options = { day: '2-digit', month: 'short', year: 'numeric' }) {
  if (!value) return '';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-IN', { timeZone: IST_TIMEZONE, ...options });
}

function formatTimeIST(value, options = { hour: '2-digit', minute: '2-digit', hour12: true }) {
  if (!value) return '';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-IN', { timeZone: IST_TIMEZONE, ...options });
}

function formatDateTimeIST(
  value,
  options = { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true }
) {
  if (!value) return '';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-IN', { timeZone: IST_TIMEZONE, ...options });
}

module.exports = {
  IST_TIMEZONE,
  IST_OFFSET_MS,
  toISTDateKey,
  todayISTKey,
  getISTComponents,
  startOfDayIST,
  endOfDayIST,
  addDaysIST,
  startOfMonthIST,
  endOfMonthIST,
  startOfYearIST,
  endOfYearIST,
  startOfWeekIST,
  endOfWeekIST,
  getISTYear,
  formatDateIST,
  formatTimeIST,
  formatDateTimeIST
};
