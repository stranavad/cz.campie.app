import qrcode from 'qrcode';

// Error correction a printed or photographed QR platba still reads with.
const QR_OPTIONS = { margin: 2, errorCorrectionLevel: 'M' } as const;

/**
 * Draw a QR platba as a PNG buffer, for an email inline attachment.
 * @param qrPlatba the payment descriptor
 */
export function qrPlatbaPng(qrPlatba: string): Promise<Buffer> {
  return qrcode.toBuffer(qrPlatba, { ...QR_OPTIONS, type: 'png', width: 320 });
}

/**
 * Draw a QR platba as a PNG data URL, for an in-browser email preview.
 * @param qrPlatba the payment descriptor
 */
export function qrPlatbaDataUrl(qrPlatba: string): Promise<string> {
  return qrcode.toDataURL(qrPlatba, { ...QR_OPTIONS, width: 224 });
}
