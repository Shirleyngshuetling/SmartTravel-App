import React from 'react';

export const DEFAULT_THEME_COLOR = '#8c6cdd';  //#9a7ce6

const FIXED_THEME = {
  primary: DEFAULT_THEME_COLOR,
  light: adjustColor(DEFAULT_THEME_COLOR, 40),
  dark: adjustColor(DEFAULT_THEME_COLOR, -30),
  veryLight: DEFAULT_THEME_COLOR + '15',
  bg: DEFAULT_THEME_COLOR + '10',
  pin: adjustColor(DEFAULT_THEME_COLOR, 30),
  accent: adjustColor(DEFAULT_THEME_COLOR, -15),
  plan: null,
};

/**
 * Returns the unified purple theme. Per-plan color theming has been removed —
 * every screen now shares the same palette.
 */
export const useThemeColor = () => FIXED_THEME;

/**
 * Darken/lighten a hex color by amount (-30 = darker, +30 = lighter)
 */
export function adjustColor(hex, amount) {
  let c = (hex || DEFAULT_THEME_COLOR).replace('#', '');
  if (c.length === 3) c = c[0] + c[0] + c[1] + c[1] + c[2] + c[2];
  const num = parseInt(c, 16);
  const r = Math.min(255, Math.max(0, ((num >> 16) & 0xff) + amount));
  const g = Math.min(255, Math.max(0, ((num >> 8) & 0xff) + amount));
  const b = Math.min(255, Math.max(0, (num & 0xff) + amount));
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

/**
 * Kept as a no-op for backward compatibility — the watercolor background
 * images replace the previous per-plan icon wallpaper effect.
 */
export const IconWallpaper = React.memo(() => null);
