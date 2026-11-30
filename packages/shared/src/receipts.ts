/** Receipt numbers: a running serial per block and financial year, e.g. `001/2026-27`. */

const RECEIPT_NO = /^(\d+)\/\d{4}-\d{2}$/;

/** Numeric serial from `001/2026-27`, or `null` when the value is not a receipt number. */
export function parseReceiptSerial(applicationNo: string): number | null {
  const match = RECEIPT_NO.exec(applicationNo.trim());
  if (!match) return null;
  const serial = Number(match[1]);
  return Number.isSafeInteger(serial) ? serial : null;
}

/** `1, '2026-27'` -> `001/2026-27`; the serial keeps at least three digits. */
export function formatReceiptNo(serial: number, financialYear: string): string {
  return `${String(serial).padStart(3, '0')}/${financialYear}`;
}

/** Next serial from the numeric maximum, never from a text sort (`999` sorts after `1000`). */
export function nextReceiptSerial(existing: readonly string[]): number {
  let max = 0;
  for (const applicationNo of existing) {
    const serial = parseReceiptSerial(applicationNo);
    if (serial !== null && serial > max) max = serial;
  }
  return max + 1;
}
