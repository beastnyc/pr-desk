// Calendar days as YYYY-MM-DD strings, worked in UTC so the Mini's time zone can't shift them.
export const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

const toDate = (day) => new Date(`${day}T12:00:00Z`);
const toDay = (d) => d.toISOString().slice(0, 10);

export function addDays(day, n) {
  const d = toDate(day);
  d.setUTCDate(d.getUTCDate() + n);
  return toDay(d);
}

// n working days after day, skipping Saturdays and Sundays.
export function addWorkingDays(day, n) {
  const d = toDate(day);
  let left = n;
  while (left > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6) left -= 1;
  }
  return toDay(d);
}
