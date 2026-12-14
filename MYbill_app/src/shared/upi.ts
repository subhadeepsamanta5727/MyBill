export interface UpiQrParams {
  upiId: string;
  payeeName: string;
  amountPaise: number;
  invoiceNumber: string;
  note?: string;
}

/**
 * Builds standard UPI intent URI (`upi://pay`) directly without a payment gateway SDK.
 */
export function buildUpiUri(params: UpiQrParams): string {
  const amountRupees = (Math.max(0, Math.round(params.amountPaise)) / 100).toFixed(2);
  const pairs: [string, string][] = [
    ['pa', params.upiId.trim()],
    ['pn', params.payeeName.trim()],
    ['am', amountRupees],
    ['cu', 'INR'],
    ['tn', (params.note ?? `Bill ${params.invoiceNumber}`).slice(0, 50)],
    ['tr', params.invoiceNumber.slice(0, 35)],
  ];
  const query = pairs.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  return `upi://pay?${query}`;
}
