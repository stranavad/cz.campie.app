import { describe, expect, it } from 'vitest';

import { accentColourSchema, apcaContrast, brandColours, contrastRatio, DARK_SURFACE } from './brand-colours.ts';

const WHITE = '#ffffff';
const BLACK = '#000000';
const AA = 4.5;
// APCA minimum for bold button/UI text is 45; choosing the better of black/white achieves at least 54 everywhere.
const MIN_APCA = 54;

// Every colour on a grid of 16 steps per channel, 4096 in all, the extremes included.
const GRID = Array.from({ length: 16 ** 3 }, (_, index) => {
  const channel = (shift: number) => (((index >> shift) & 15) * 17).toString(16).padStart(2, '0');

  return `#${channel(8)}${channel(4)}${channel(0)}`;
});

describe('contrastRatio', () => {
  it('measures as WCAG defines it', () => {
    expect(contrastRatio(BLACK, WHITE)).toBeCloseTo(21, 5);
    expect(contrastRatio(WHITE, WHITE)).toBeCloseTo(1, 5);
    expect(contrastRatio('#767676', WHITE)).toBeCloseTo(4.54, 2);
  });
});

describe('apcaContrast', () => {
  it('scores white much higher than black on midtone greens and blues', () => {
    expect(apcaContrast(WHITE, '#2b8a4e')).toBeGreaterThan(70);
    expect(apcaContrast(BLACK, '#2b8a4e')).toBeLessThan(40);
    expect(apcaContrast(WHITE, '#3b82f6')).toBeGreaterThan(65);
    expect(apcaContrast(BLACK, '#3b82f6')).toBeLessThan(45);
  });

  it('scores black much higher than white on bright yellows and light greens', () => {
    expect(apcaContrast(BLACK, '#ffd60a')).toBeGreaterThan(80);
    expect(apcaContrast(WHITE, '#ffd60a')).toBeLessThan(30);
    expect(apcaContrast(BLACK, '#4ade80')).toBeGreaterThan(70);
    expect(apcaContrast(WHITE, '#4ade80')).toBeLessThan(40);
  });
});

describe('brandColours', () => {
  it('makes text on any accent perceptually readable (APCA >= 54), and the accent as text on white meet WCAG AA', () => {
    const unreadable = GRID.filter((accent) => {
      const { onAccent, accentText } = brandColours(accent);

      return apcaContrast(onAccent, accent) < MIN_APCA || contrastRatio(accentText, WHITE) < AA;
    });

    expect(unreadable).toEqual([]);
  });

  it('makes the dark theme accent read on the dark surface, and text on it perceptually readable (APCA >= 54)', () => {
    const unreadable = GRID.filter((accent) => {
      const { darkAccent, onDarkAccent } = brandColours(accent);

      return contrastRatio(darkAccent, DARK_SURFACE) < AA || apcaContrast(onDarkAccent, darkAccent) < MIN_APCA;
    });

    expect(unreadable).toEqual([]);
  });

  it('keeps a light accent for the dark theme and lightens a dark one', () => {
    expect(brandColours('#ffd60a').darkAccent).toBe('#ffd60a');
    expect(brandColours('#1d3557').darkAccent).not.toBe('#1d3557');
  });

  it('writes white on dark and saturated midtone accents, and black on light ones', () => {
    expect(brandColours('#1d3557').onAccent).toBe(WHITE);
    expect(brandColours('#2b8a4e').onAccent).toBe(WHITE);
    expect(brandColours('#3b82f6').onAccent).toBe(WHITE);
    expect(brandColours('#e5534b').onAccent).toBe(WHITE);
    expect(brandColours('#ffd60a').onAccent).toBe(BLACK);
    expect(brandColours('#f4b63f').onAccent).toBe(BLACK);
    expect(brandColours('#4ade80').onAccent).toBe(BLACK);
  });

  it('keeps an accent that is already readable on white as text, and darkens a light one', () => {
    expect(brandColours('#1d3557').accentText).toBe('#1d3557');
    expect(brandColours('#ffd60a').accentText).not.toBe('#ffd60a');
  });
});

describe('accentColourSchema', () => {
  it('takes a hex colour, trimmed and lowercased', () => {
    expect(accentColourSchema.parse(' #1D3557 ')).toBe('#1d3557');
  });

  it.each(['1d3557', '#1d355', '#1d35577', 'red', '#1d3557; background: url(x)'])('rejects %s', (input) => {
    expect(accentColourSchema.safeParse(input).error?.issues).toEqual([
      expect.objectContaining({ message: 'accent_colour_invalid' }),
    ]);
  });
});
