/**
 * useCardTracker - Custom hook for tracking card visibility and interactions
 * Uses measureInWindow for accurate viewport detection in all scroll contexts
 * @module hooks/useCardTracker
 */

import { useRef, useCallback, useEffect } from 'react';
import { Dimensions } from 'react-native';
import analyticsService from '../utils/AnalyticsService';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

/**
 * Custom hook to track card visibility and user interactions
 * Uses measureInWindow for absolute screen position detection,
 * works correctly for both vertical and horizontal ScrollViews.
 *
 * @param {Object} cardData - Card data including id, title, etc.
 * @param {Object} options - Tracking options
 * @returns {Object} Tracking handlers and ref
 */
const useCardTracker = (cardData, options = {}) => {
  const {
    surface = 'explore',
    rank = 0,
    enabled = true,
    autoTrackDwell = true,
  } = options;

  const cardRef = useRef(null);
  const isVisible = useRef(false);
  const hasTrackedImpression = useRef(false);

  // Unique tracking key for this card instance (handles same place in different sections)
  const trackingKey = `${cardData.id}_${surface}_${rank}`;

  // Keep tracking data in a ref to avoid stale closures in cleanup
  const trackingDataRef = useRef(null);
  trackingDataRef.current = {
    ...cardData,
    place_id: cardData.place_id || cardData.id,
    surface,
    rank,
    trackingKey,
    city_id: cardData.city_id || cardData.location || 1
  };

  /**
   * Check visibility using measureInWindow (absolute screen position).
   * Called on initial layout and repeatedly during scroll events.
   * Uses viewport bounds from analyticsService (set by the parent ScrollView's
   * onLayout) to accurately detect the visible content area, excluding areas
   * behind the top bar, map, bottom bar, and debug panel.
   */
  const checkVisibility = useCallback(() => {
    if (!enabled || !cardRef.current) return;

    cardRef.current.measureInWindow((x, y, width, height) => {
      if (x === undefined || y === undefined || width === 0 || height === 0) return;

      // Use viewport bounds set by the parent ScrollView layout
      const vTop = analyticsService.viewportTop;
      const vBottom = analyticsService.viewportBottom;

      const isOnScreen =
        x + width > 0 &&
        x < SCREEN_WIDTH &&
        y + height > vTop &&
        y < vBottom;

      if (isOnScreen && !isVisible.current) {
        // Card entered viewport
        isVisible.current = true;

        if (!hasTrackedImpression.current) {
          hasTrackedImpression.current = true;
          analyticsService.trackImpression(trackingDataRef.current);
        }
      } else if (!isOnScreen && isVisible.current) {
        // Card left viewport - track dwell
        isVisible.current = false;
        if (hasTrackedImpression.current) {
          analyticsService.trackCardExit(trackingDataRef.current);
        }
      }
    });
  }, [enabled]);

  /**
   * Handle card layout - trigger initial visibility check after positioning
   */
  const onLayout = useCallback(() => {
    if (!enabled) return;
    // Delay to ensure view is fully positioned on screen
    setTimeout(() => {
      checkVisibility();
    }, 200);
  }, [enabled, checkVisibility]);

  /**
   * Handle card click
   */
  const onCardClick = useCallback(() => {
    if (!enabled) return;
    analyticsService.trackClick(trackingDataRef.current);
  }, [enabled]);

  /**
   * Cleanup on unmount - track dwell time for any visible card
   */
  useEffect(() => {
    return () => {
      if (autoTrackDwell && hasTrackedImpression.current) {
        analyticsService.trackCardExit(trackingDataRef.current);
      }
    };
  }, []);

  return {
    cardRef,
    onLayout,
    checkVisibility,
    onCardClick,
    isVisible: isVisible.current
  };
};

export default useCardTracker;
