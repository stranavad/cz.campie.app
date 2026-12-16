// How Czech readers write dates and money, for pages, emails and documents alike.

/**
 * Write a calendar date as Czech readers write it.
 * @param date YYYY-MM-DD
 */
export function czechDate(date: string): string {
  const [year, month, day] = date.split('-').map(Number);

  return `${day}. ${month}. ${year}`;
}

/**
 * Write the Prague date and time of an instant as Czech readers do.
 * @param instant the instant, or its ISO string
 */
export function czechDateTime(instant: Date | string): string {
  return new Intl.DateTimeFormat('cs-CZ', {
    timeZone: 'Europe/Prague',
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(instant));
}

const MEBIBYTE = 1024 * 1024;
const GIBIBYTE = 1024 * MEBIBYTE;
const TENTH_MEBIBYTE = MEBIBYTE / 10;

/**
 * Write whole CZK as Czech readers write money.
 * @param amount whole CZK
 */
export function czk(amount: number): string {
  return `${new Intl.NumberFormat('cs-CZ').format(amount)} Kč`;
}

/**
 * Write a byte count in MB or GB as Czech readers write storage usage.
 * @param bytes non-negative byte count
 */
export function czechStorageSize(bytes: number): string {
  if (bytes <= 0) {
    return '0 MB';
  }

  if (bytes < TENTH_MEBIBYTE) {
    return '< 0,1 MB';
  }

  if (bytes >= GIBIBYTE) {
    return `${new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: 2 }).format(bytes / GIBIBYTE)} GB`;
  }

  return `${new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: 1 }).format(bytes / MEBIBYTE)} MB`;
}
