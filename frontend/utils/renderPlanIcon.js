import React from 'react';
import { Ionicons } from '@expo/vector-icons';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { DEFAULT_THEME_COLOR } from './themeUtils';

/**
 * Renders a plan icon using the correct icon library.
 * @param {object} plan - Plan object with icon and iconLib fields
 * @param {number} size - Icon size
 * @param {string} [colorOverride] - Optional colour override (defaults to unified purple)
 */
export function renderPlanIcon(plan = {}, size = 22, colorOverride) {
  const safePlan = (plan && typeof plan === 'object') ? plan : {};
  const name =
    typeof safePlan.icon === 'string' && safePlan.icon.trim().length > 0
      ? safePlan.icon
      : 'airplane';
  const color = colorOverride ?? DEFAULT_THEME_COLOR;

  if (safePlan.iconLib === 'MaterialCommunityIcons') {
    return <MaterialCommunityIcons name={name} size={size} color={color} />;
  }
  return <Ionicons name={name} size={size} color={color} />;
}
