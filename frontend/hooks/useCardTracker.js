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
 * Custom hook to track card visibility and user interactions.
 * Requires ≥ 50 % of the card to be visible in both dimensions to fire
 * a card_impression event. Also computes card_visible_pct for each check.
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

  const trackingKey = `${cardData.id}_${surface}_${rank}`;

  const trackingDataRef = useRef(null);
  trackingDataRef.current = {
    ...cardData,
    place_id: cardData.place_id || cardData.id,
    surface,
    rank,
    trackingKey,
  };

  const checkVisibility = useCallback(() => {
    if (!enabled || !cardRef.current) return;

    cardRef.current.measureInWindow((x, y, width, height) => {
      if (x === undefined || y === undefined || width === 0 || height === 0) return;

      const vTop = analyticsService.viewportTop;
      const vBottom = analyticsService.viewportBottom;

      // Visible portion in each dimension
      const visibleWidth = Math.min(x + width, SCREEN_WIDTH) - Math.max(x, 0);
      const visibleHeight = Math.min(y + height, vBottom) - Math.max(y, vTop);

      // Card visible percentage (area-based, 0-1)
      const cardArea = width * height;
      const visibleArea = Math.max(visibleWidth, 0) * Math.max(visibleHeight, 0);
      const visiblePct = cardArea > 0 ? visibleArea / cardArea : 0;

      // ≥ 50 % in both dimensions to count as on-screen
      const isOnScreen =
        visibleWidth >= width * 0.5 &&
        visibleHeight >= height * 0.5;

      if (isOnScreen && !isVisible.current) {
        isVisible.current = true;

        if (!hasTrackedImpression.current) {
          hasTrackedImpression.current = true;
          analyticsService.trackImpression({
            ...trackingDataRef.current,
            card_visible_pct: Math.round(visiblePct * 100) / 100,
          });
        }
      } else if (!isOnScreen && isVisible.current) {
        isVisible.current = false;
        if (hasTrackedImpression.current) {
          analyticsService.trackCardExit(trackingDataRef.current);
        }
      }
    });
  }, [enabled]);

  const onLayout = useCallback(() => {
    if (!enabled) return;
    setTimeout(() => { checkVisibility(); }, 200);
  }, [enabled, checkVisibility]);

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
    isVisible: isVisible.current,
  };
};

export default useCardTracker;
