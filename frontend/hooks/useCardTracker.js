/**
 * useCardTracker - Custom hook for tracking card visibility and interactions
 * Uses measureInWindow for accurate viewport detection in all scroll contexts
 *
 * Impression logic (professional):
 *   - Card must be ≥ 50 % visible in BOTH dimensions
 *   - Card must remain visible for MIN_VISIBLE_TIME (1 s) before an impression fires
 *   - After a card scrolls away and returns, a new impression is only recorded
 *     once IMPRESSION_COOLDOWN (120 s) has elapsed since the last impression
 *
 * Dwell logic:
 *   - Dwell timer starts the instant the card enters the viewport
 *   - card_dwell event fires when the card exits (if dwell ≥ 500 ms)
 *   - Each enter/exit cycle produces its own dwell record
 *
 * @module hooks/useCardTracker
 */

import { useRef, useCallback, useEffect } from 'react';
import { Dimensions } from 'react-native';
import analyticsService from '../utils/AnalyticsService';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

/** Minimum time (ms) a card must be continuously visible before an impression counts */
const MIN_VISIBLE_TIME = 1000;

/** Cooldown (ms) between repeated impressions for the same card instance */
const IMPRESSION_COOLDOWN = 120000;

/**
 * Custom hook to track card visibility and user interactions.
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

  // Impression state
  const lastImpressionTime = useRef(0);   // timestamp of last recorded impression
  const impressionTimer = useRef(null);    // setTimeout id for delayed impression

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
        // ---- Card enters viewport ----
        isVisible.current = true;

        // Always start dwell tracking immediately
        analyticsService.trackCardEnter(trackingDataRef.current);

        // Schedule impression if cooldown has passed
        const cooldownPassed =
          lastImpressionTime.current === 0 ||
          (Date.now() - lastImpressionTime.current) >= IMPRESSION_COOLDOWN;

        if (cooldownPassed) {
          impressionTimer.current = setTimeout(() => {
            lastImpressionTime.current = Date.now();
            analyticsService.trackImpression({
              ...trackingDataRef.current,
              card_visible_pct: Math.round(visiblePct * 100) / 100,
            });
            impressionTimer.current = null;
          }, MIN_VISIBLE_TIME);
        }
      } else if (!isOnScreen && isVisible.current) {
        // ---- Card exits viewport ----
        isVisible.current = false;

        // Cancel pending impression if card left before MIN_VISIBLE_TIME
        if (impressionTimer.current) {
          clearTimeout(impressionTimer.current);
          impressionTimer.current = null;
        }

        // Fire dwell event (AnalyticsService filters out < 500 ms dwells)
        analyticsService.trackCardExit(trackingDataRef.current);
      }
    });
  }, [enabled]);

  const onLayout = useCallback(() => {
    if (!enabled) return;
    setTimeout(() => { checkVisibility(); }, 200);
  }, [enabled, checkVisibility]);

  useEffect(() => {
    return () => {
      // Cleanup on unmount
      if (impressionTimer.current) {
        clearTimeout(impressionTimer.current);
        impressionTimer.current = null;
      }
      if (autoTrackDwell && isVisible.current) {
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
