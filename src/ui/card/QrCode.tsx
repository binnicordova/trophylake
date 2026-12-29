import { memo, useMemo } from 'react';
import Svg, { Path, Rect } from 'react-native-svg';
import { colors } from '../theme';
import { qrPath } from './qr';

/** A scannable QR code: ink modules on paper, with the 4-module quiet zone. */
export const QrCode = memo(function QrCode({ value, size }: { value: string; size: number }) {
  const qr = useMemo(() => qrPath(value), [value]);
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${qr.size} ${qr.size}`} accessibilityLabel="QR code to Trophy Lake on Google Play">
      <Rect x={0} y={0} width={qr.size} height={qr.size} fill={colors.paper} />
      <Path d={qr.d} fill={colors.ink} />
    </Svg>
  );
});
