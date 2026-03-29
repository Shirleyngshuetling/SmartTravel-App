import React from 'react';
import { Ionicons } from '@expo/vector-icons';
import { MaterialCommunityIcons } from '@expo/vector-icons';

/**
 * Renders a plan icon using the correct icon library.
 * @param {object} plan - Plan object with icon, iconLib, and iconColor fields
 * @param {number} size - Icon size
 * @param {string} [colorOverride] - Optional colour override (uses plan.iconColor by default)
 */
export function renderPlanIcon(plan = {}, size = 22, colorOverride) {
  const safePlan = (plan && typeof plan === 'object') ? plan : {};
  const name =
    typeof safePlan.icon === 'string' && safePlan.icon.trim().length > 0
      ? safePlan.icon
      : 'airplane';
  const color = colorOverride ?? safePlan.iconColor ?? '#ae3cff';

  if (safePlan.iconLib === 'MaterialCommunityIcons') {
    return <MaterialCommunityIcons name={name} size={size} color={color} />;
  }
  return <Ionicons name={name} size={size} color={color} />;
}
