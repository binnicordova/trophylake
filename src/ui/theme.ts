// Shared UI design tokens. Scene colours come from the season palette (`src/scene/palette.ts`),
// so UI drawn over the lake should take season colours from there, not from here.
// The design pack's UI tokens (design §1). The HUD, the result card and later screens (collection,
// shop) all read them from here.
export const colors = {
  paper: '#FFF7EA',
  paperSunk: '#F3E5CC',
  line: '#E2CFAF',
  night: '#14303A',
  /** `night` at 45%: behind bottom sheets and the catch card. */
  scrim: 'rgba(20, 48, 58, 0.45)',
  /** Text over the light lake, the HUD and the debug screen. */
  ink: '#1E2A32',
  inkMuted: '#52606B',
  ember: '#F5913E',
  lake: '#1C6A74',
  coin: '#F2C14E',
  /** Tension bar zones (§4): SLACK dots, SWEET SPOT solid, EASY stripes, SNAP zigzag. */
  slack: '#7FB2E5',
  sweet: '#FFE08A',
  easy: '#F5913E',
  snap: '#8E2C7A',
} as const;
