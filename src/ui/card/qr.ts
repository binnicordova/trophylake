import { create } from 'qrcode';

/** Quiet zone in modules on each side (the QR spec asks for 4). */
export const QR_QUIET = 4;

/**
 * The QR code for `value` as one SVG path of 1×1 module squares, in a viewBox of `size` modules
 * (quiet zone included). One path keeps the card to a single SVG node.
 */
export function qrPath(value: string): { d: string; size: number } {
  const { modules } = create(value, { errorCorrectionLevel: 'M' });
  const n = modules.size;
  let d = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (modules.get(r, c)) d += `M${c + QR_QUIET} ${r + QR_QUIET}h1v1h-1z`;
    }
  }
  return { d, size: n + QR_QUIET * 2 };
}
