import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useTripContext } from '../contexts/TripContext';

export const DEFAULT_THEME_COLOR = '#ae3cff';

/**
 * Hook that returns the user's active plan theme color (or default purple).
 * Use this in any component to get the dynamic theme color.
 */
export const useThemeColor = () => {
  const { activePlan } = useTripContext();
  const base = activePlan?.iconColor || DEFAULT_THEME_COLOR;
  return {
    primary: base,
    light: adjustColor(base, 40),
    dark: adjustColor(base, -30),
    veryLight: base + '15',
    bg: base + '10',
    pin: adjustColor(base, 30),        // slightly lighter for map pins (more saturated)
    accent: adjustColor(base, -15),    // slightly darker for dark-on-color text
    plan: activePlan,
  };
};

/**
 * Darken/lighten a hex color by amount (-30 = darker, +30 = lighter)
 */
export const adjustColor = (hex, amount) => {
  let c = (hex || DEFAULT_THEME_COLOR).replace('#', '');
  if (c.length === 3) c = c[0] + c[0] + c[1] + c[1] + c[2] + c[2];
  const num = parseInt(c, 16);
  const r = Math.min(255, Math.max(0, ((num >> 16) & 0xff) + amount));
  const g = Math.min(255, Math.max(0, ((num >> 8) & 0xff) + amount));
  const b = Math.min(255, Math.max(0, (num & 0xff) + amount));
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
};

// Pre-computed grid for emoji wallpaper effect
const WALLPAPER_GRID = (() => {
  const cols = 6;
  const rows = 4;
  const items = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const jitterX = Math.sin(r * 7 + c * 13) * 0.3;
      const jitterY = Math.cos(r * 11 + c * 5) * 0.3;
      items.push({
        key: `${r}-${c}`,
        left: `${(c / cols) * 100 + (jitterX * 100) / cols}%`,
        top: `${(r / rows) * 100 + (jitterY * 100) / rows}%`,
        rotation: Math.floor(Math.sin(r * 3 + c * 7) * 25),
        scale: 0.7 + Math.abs(Math.sin(r * 5 + c * 9)) * 0.6,
      });
    }
  }
  return items;
})();

/**
 * Renders scattered plan icons as a wallpaper background overlay.
 * Place this inside an absolute-fill container over a gradient.
 */
export const IconWallpaper = React.memo(({ plan, iconColor }) => {
  const iconName = plan?.icon || 'airplane';
  const IconLib =
    plan?.iconLib === 'MaterialCommunityIcons' ? MaterialCommunityIcons : Ionicons;
  const color = iconColor || 'white';

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {WALLPAPER_GRID.map((item) => (
        <View
          key={item.key}
          style={{
            position: 'absolute',
            left: item.left,
            top: item.top,
            transform: [{ rotate: `${item.rotation}deg` }, { scale: item.scale }],
            opacity: 0.12,
          }}
        >
          <IconLib name={iconName} size={22} color={color} />
        </View>
      ))}
    </View>
  );
});
