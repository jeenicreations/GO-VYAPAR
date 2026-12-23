/**
 * Format integer paise into Indian Rupee currency string (e.g. ₹17,916.67).
 */
export function formatINR(paise: number, showSign = false): string {
  const isNeg = paise < 0;
  const abs = Math.abs(Math.round(paise));
  const rupees = Math.floor(abs / 100);
  const dec = String(abs % 100).padStart(2, '0');
  const rStr = String(rupees);
  let formatted = '';
  if (rStr.length > 3) {
    const last3 = rStr.slice(-3);
    const rest = rStr.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    formatted = `${rest},${last3}`;
  } else {
    formatted = rStr;
  }
  const prefix = isNeg ? '-₹' : showSign ? '+₹' : '₹';
  return `${prefix}${formatted}.${dec}`;
}

/**
 * Format integer minutes as HH:MM without wrapping past 24 hours (e.g. 173:07).
 */
export function formatDurationHHMM(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Format integer minutes as readable text (e.g. 2h 00m).
 */
export function formatDurationHuman(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}m`;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

/**
 * Format 24h HH:MM into local 12-hour format (e.g. 09:30 AM).
 */
export function format12Hour(hhmm: string | null): string {
  if (!hhmm) return '--';
  const match = hhmm.match(/(\d{1,2}):(\d{2})/);
  if (!match) return hhmm;
  let h = Number(match[1]);
  const m = match[2];
  const suffix = h >= 12 ? 'PM' : 'AM';
  h = h % 12;
  if (h === 0) h = 12;
  return `${String(h).padStart(2, '0')}:${m} ${suffix}`;
}

/**
 * Format YYYY-MM-DD as readable date (e.g. 23 Dec 2026).
 */
export function formatDateShort(isoDate: string): string {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  return `${String(d).padStart(2, '0')} ${months[m - 1]} ${y}`;
}

/**
 * Format YYYY-MM as Month Year (e.g. December 2026).
 */
export function formatMonthYear(ym: string): string {
  const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym;
  return `${months[m - 1]} ${y}`;
}

/**
 * Shift a YYYY-MM string by delta months.
 */
export function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/**
 * Shift a YYYY-MM-DD string by delta days.
 */
export function shiftDate(iso: string, deltaDays: number): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

/**
 * Compute inclusive day count between two YYYY-MM-DD dates.
 */
export function inclusiveDayCount(startDate: string, endDate: string): number {
  const [y1, m1, d1] = startDate.split('-').map(Number);
  const [y2, m2, d2] = endDate.split('-').map(Number);
  const a = Date.UTC(y1, m1 - 1, d1);
  const b = Date.UTC(y2, m2 - 1, d2);
  return Math.floor((b - a) / 86400000) + 1;
}

/**
 * Convert integer paise to Indian English words (for Payslip PDF).
 */
export function amountInWordsINR(paise: number): string {
  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const twoDigits = (n: number): string => {
    if (n < 20) return ones[n];
    return tens[Math.floor(n / 10)] + (n % 10 ? ' ' + ones[n % 10] : '');
  };
  const threeDigits = (n: number): string => {
    const h = Math.floor(n / 100);
    const rem = n % 100;
    return (h ? ones[h] + ' Hundred' + (rem ? ' ' : '') : '') + (rem ? twoDigits(rem) : '');
  };

  const integerToWords = (num: number): string => {
    if (num === 0) return 'Zero';
    let n = num;
    const parts: string[] = [];
    const crore = Math.floor(n / 10000000);
    n %= 10000000;
    const lakh = Math.floor(n / 100000);
    n %= 100000;
    const thousand = Math.floor(n / 1000);
    n %= 1000;
    if (crore) parts.push(`${integerToWords(crore)} Crore`);
    if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
    if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
    if (n) parts.push(threeDigits(n));
    return parts.join(' ');
  };

  const abs = Math.abs(Math.round(paise));
  const rupees = Math.floor(abs / 100);
  const p = abs % 100;
  const prefix = paise < 0 ? 'Minus ' : '';
  const rPart = `${integerToWords(rupees)} Rupee${rupees === 1 ? '' : 's'}`;
  const pPart = p > 0 ? ` and ${twoDigits(p)} Paise` : '';
  return `${prefix}${rPart}${pPart} Only`;
}

/**
 * Prevent CSV/Excel formula injection on user-supplied text cells.
 */
export function sanitizeSpreadsheetText(value: unknown): string {
  const s = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(s)) {
    return `'${s}`;
  }
  return s;
}

/**
 * Validate Google Meet URL strictly on exact meet.google.com HTTPS host.
 */
export function isValidMeetUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && u.hostname === 'meet.google.com';
  } catch {
    return false;
  }
}

/**
 * Mask phone number for unauthorized viewers.
 */
export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 4) return '****';
  return `${'•'.repeat(Math.max(0, digits.length - 4))}${digits.slice(-4)}`;
}

/**
 * Build initials from full name.
 */
export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'GV';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/**
 * Greeting based on local hour (Asia/Kolkata).
 */
export function getGreetingKey(hour: number): 'goodMorning' | 'goodAfternoon' | 'goodEvening' {
  if (hour < 12) return 'goodMorning';
  if (hour < 17) return 'goodAfternoon';
  return 'goodEvening';
}
