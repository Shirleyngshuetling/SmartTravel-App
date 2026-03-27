/**
 * Theme configuration for the SmartTravel app
 * Defines color schemes, typography, and spacing for light and dark modes
 */

export const themes = {
  light: {
    // Background colors
    background: {
      primary: '#ffffff',
      secondary: '#f8f8f8',
      tertiary: '#f0f0f0',
      card: '#ffffff',
      modal: '#ffffff',
    },

    // Text colors
    text: {
      primary: '#333333',
      secondary: '#666666',
      tertiary: '#888888',
      inverse: '#ffffff',
      accent: '#ae3cff',
    },

    // Border colors
    border: {
      light: '#e0e0e0',
      medium: '#cccccc',
      dark: '#999999',
      accent: '#ae3cff',
    },

    // Status colors
    status: {
      success: '#419600',
      error: '#ff4444',
      warning: '#ffaa00',
      info: '#0099cc',
    },

    // Interactive elements
    interactive: {
      primary: '#ae3cff',
      secondary: '#6b4c9a',
      disabled: '#cccccc',
      pressed: '#8b2fc9',
    },

    // Shadows
    shadow: {
      color: 'rgba(0, 0, 0, 0.1)',
      opacity: 0.1,
    },
  },

  dark: {
    // Background colors
    background: {
      primary: '#121212',
      secondary: '#1e1e1e',
      tertiary: '#2a2a2a',
      card: '#1e1e1e',
      modal: '#2a2a2a',
    },

    // Text colors
    text: {
      primary: '#ffffff',
      secondary: '#cccccc',
      tertiary: '#888888',
      inverse: '#121212',
      accent: '#d79fff',
    },

    // Border colors
    border: {
      light: '#404040',
      medium: '#555555',
      dark: '#777777',
      accent: '#d79fff',
    },

    // Status colors
    status: {
      success: '#66bb6a',
      error: '#ff6b6b',
      warning: '#ffb74d',
      info: '#64b5f6',
    },

    // Interactive elements
    interactive: {
      primary: '#d79fff',
      secondary: '#ae3cff',
      disabled: '#555555',
      pressed: '#e8b5ff',
    },

    // Shadows
    shadow: {
      color: 'rgba(0, 0, 0, 0.3)',
      opacity: 0.3,
    },
  },
};

/**
 * Get theme colors based on theme name
 * @param {string} themeName - 'light' or 'dark'
 * @returns {Object} Theme color configuration
 */
export const getThemeColors = (themeName) => {
  return themes[themeName] || themes.light;
};

/**
 * Create themed styles for a component
 * @param {Function} styleCreator - Function that returns styles based on theme
 * @returns {Object} Themed styles
 */
export const createThemedStyles = (styleCreator) => {
  return (theme) => styleCreator(getThemeColors(theme));
};

/**
 * Common themed style utilities
 */
export const commonStyles = {
  // Screen containers
  screenContainer: (theme) => ({
    flex: 1,
    backgroundColor: getThemeColors(theme).background.primary,
  }),

  // Cards
  card: (theme) => ({
    backgroundColor: getThemeColors(theme).background.card,
    borderRadius: 12,
    padding: 16,
    marginVertical: 8,
    marginHorizontal: 16,
    shadowColor: getThemeColors(theme).shadow.color,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: getThemeColors(theme).shadow.opacity,
    shadowRadius: 4,
    elevation: 3,
  }),

  // Text styles
  heading1: (theme) => ({
    fontSize: 24,
    fontFamily: 'Inter-SemiBold',
    color: getThemeColors(theme).text.primary,
  }),

  heading2: (theme) => ({
    fontSize: 20,
    fontFamily: 'Inter-SemiBold',
    color: getThemeColors(theme).text.primary,
  }),

  body: (theme) => ({
    fontSize: 16,
    fontFamily: 'Inter-Regular',
    color: getThemeColors(theme).text.primary,
  }),

  caption: (theme) => ({
    fontSize: 14,
    fontFamily: 'Inter-Regular',
    color: getThemeColors(theme).text.secondary,
  }),

  // Buttons
  primaryButton: (theme) => ({
    backgroundColor: getThemeColors(theme).interactive.primary,
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
  }),

  primaryButtonText: (theme) => ({
    color: getThemeColors(theme).text.inverse,
    fontSize: 16,
    fontFamily: 'Inter-SemiBold',
  }),

  secondaryButton: (theme) => ({
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: getThemeColors(theme).interactive.primary,
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
  }),

  secondaryButtonText: (theme) => ({
    color: getThemeColors(theme).interactive.primary,
    fontSize: 16,
    fontFamily: 'Inter-SemiBold',
  }),

  // Input fields
  input: (theme) => ({
    backgroundColor: getThemeColors(theme).background.secondary,
    borderWidth: 1,
    borderColor: getThemeColors(theme).border.light,
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 16,
    fontSize: 16,
    color: getThemeColors(theme).text.primary,
    fontFamily: 'Inter-Regular',
  }),

  // Separators
  separator: (theme) => ({
    height: 1,
    backgroundColor: getThemeColors(theme).border.light,
    marginVertical: 8,
  }),
};