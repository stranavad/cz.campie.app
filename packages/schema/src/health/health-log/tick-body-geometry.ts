// Shared anatomical SVG silhouette geometry (viewBox 0 0 200 400) used by both the interactive
// zdravotník Tick body map (apps/app) and the printable departure Tick slip PDF (apps/api) so stored
// percentage coordinates (xPct, yPct) always land on the exact same body spot on screen and on paper.
export const TICK_BODY_VIEWBOX_WIDTH = 200;
export const TICK_BODY_VIEWBOX_HEIGHT = 400;
export const TICK_BODY_VIEWBOX = `0 0 ${TICK_BODY_VIEWBOX_WIDTH} ${TICK_BODY_VIEWBOX_HEIGHT}` as const;

export const TICK_BODY_OUTLINE_PATH =
  'M 90 74 C 82 77 70 80 62 86 C 53 93 48 112 44 136 L 35 190 C 33 198 29 208 31 216 C 33 222 39 224 43 218 L 49 202 L 60 144 C 62 134 65 128 67 126 L 70 166 C 70 176 66 192 65 206 C 64 226 67 264 69 294 L 72 362 L 62 378 C 59 383 62 387 69 387 L 85 385 C 89 384 90 379 90 370 L 94 294 L 99 228 C 100 224 100 224 101 228 L 106 294 L 110 370 C 110 379 111 384 115 385 L 131 387 C 138 387 141 383 138 378 L 128 362 L 131 294 C 133 264 136 226 135 206 C 134 192 130 176 130 166 L 133 126 C 135 128 138 134 140 144 L 151 202 L 157 218 C 161 224 167 222 169 216 C 171 208 167 198 165 190 L 156 136 C 152 112 147 93 138 86 C 130 80 118 77 110 74 Z';

/**
 * Convert stored Tick percentage coordinates (0..100) into SVG viewBox coordinates (0..200 x 0..400).
 * @param xPct horizontal percentage on the silhouette
 * @param yPct vertical percentage on the silhouette
 */
export function tickPctToSvgCoords(xPct: number, yPct: number): { readonly cx: number; readonly cy: number } {
  return {
    cx: Math.round(((xPct * TICK_BODY_VIEWBOX_WIDTH) / 100) * 100) / 100,
    cy: Math.round(((yPct * TICK_BODY_VIEWBOX_HEIGHT) / 100) * 100) / 100,
  };
}
