const IST_TIMEZONE = 'Asia/Kolkata';

function getKolkataDateString(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function getKolkataDayRange(now = new Date()) {
  const dateStr = getKolkataDateString(now);
  const start = new Date(`${dateStr}T00:00:00.000+05:30`);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  return { dateStr, start, end, timezone: IST_TIMEZONE };
}

export function getKolkataMonthRange(now = new Date()) {
  const dateStr = getKolkataDateString(now);
  const [yearStr, monthStr] = dateStr.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);

  const startStr = `${yearStr}-${monthStr}-01T00:00:00.000+05:30`;
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  const endStr = `${nextYear}-${String(nextMonth).padStart(2, '0')}-01T00:00:00.000+05:30`;

  return {
    monthStr: `${yearStr}-${monthStr}`,
    start: new Date(startStr),
    end: new Date(endStr),
    timezone: IST_TIMEZONE,
  };
}
