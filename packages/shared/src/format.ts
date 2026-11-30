const BN_NUMBER = new Intl.NumberFormat('bn-IN');

export function formatBnNumber(value: number): string {
  return BN_NUMBER.format(value);
}

export function formatBnAmount(rupees: number): string {
  return `${formatBnNumber(rupees)} টাকা`;
}

export function formatBnDate(isoDate: string): string {
  const [year, month, day] = isoDate.slice(0, 10).split('-').map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day, 12));
  return new Intl.DateTimeFormat('bn-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(utc);
}

export function formatBnDateTime(iso: string): string {
  return new Intl.DateTimeFormat('bn-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(iso));
}

/** Identifiers stay in Latin digits. They are copied into the portal and the bank. */
export function formatIdentifier(value: string): string {
  return value;
}

export function daysLeftLabel(days: number): string {
  if (days < 0) {
    const overdue = formatBnNumber(Math.abs(days));
    return `${overdue} দিন দেরি হয়ে গেছে`;
  }
  if (days === 0) return 'আজই শেষ দিন';
  return `${formatBnNumber(days)} দিন বাকি`;
}

export function daysAtStepLabel(days: number): string {
  if (days <= 0) return 'আজ এই ধাপে এসেছে';
  return `এই ধাপে ${formatBnNumber(days)} দিন`;
}
