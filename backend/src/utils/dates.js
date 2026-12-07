// Calendar dates travel as "YYYY-MM-DD" strings everywhere (API, database `date` columns), never as
// JavaScript Date objects: a Date drags a time zone along and shifts the day.

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// "Today" for the PEOPLE using the app, not for the server. The host (Render) runs in UTC, where
// 23:30 in São Paulo is already tomorrow; using the server date would file late dinners under the
// wrong day.
export function todayIn(timeZone, now = new Date()) {
  // the "en-CA" locale formats dates as YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function isRealDate(value) {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

// Pure calendar arithmetic (UTC, so no daylight-saving surprises): addDays('2026-12-31', 1) -> '2027-01-01'
export function addDays(value, days) {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

export function isValidTimeZone(timeZone) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}
