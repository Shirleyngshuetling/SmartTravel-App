import React from 'react';
import { Ionicons } from '@expo/vector-icons';
import { MaterialCommunityIcons } from '@expo/vector-icons';

/**
 * Renders a plan icon using the correct icon library.
 * @param {object} plan - Plan object with icon, iconLib, and iconColor fields
 * @param {number} size - Icon size
 * @param {string} [colorOverride] - Optional colour override (uses plan.iconColor by default)
 */
export function renderPlanIcon(plan, size, colorOverride) {
  const name = plan.icon || 'airplane';
  const color = colorOverride ?? plan.iconColor ?? '#ae3cff';

  if (plan.iconLib === 'MaterialCommunityIcons') {
    return <MaterialCommunityIcons name={name} size={size} color={color} />;
  }
  return <Ionicons name={name} size={size} color={color} />;
}
