/**
 * AnalyticsTrackedRecommendationCard - Wrapper for ExploreRecommendationCard with analytics tracking
 * Automatically tracks impressions, clicks, and dwell time
 * @module components/AnalyticsTrackedRecommendationCard
 */

import React from 'react';
import { View, TouchableOpacity } from 'react-native';
import ExploreRecommendationCard from './ExploreRecommendationCard';
import useCardTracker from '../hooks/useCardTracker';

/**
 * AnalyticsTrackedRecommendationCard component with built-in analytics
 * @param {Object} props - Component props
 * @param {Object} props.cardData - Full card data
 * @param {string} props.surface - UI surface name (e.g., 'explore', 'trending')
 * @param {number} props.rank - Position in the recommendation list
 * @param {Function} props.onPress - Press handler (opens PlaceInsightsModal)
 * @param {Function} props.onToggleFavorite - Favorite toggle handler
 * @param {boolean} props.isFavorite - Favorite status
 * @param {Object} props.style - Additional styles
 * @param {Function} props.onVisibilityCheck - Callback for visibility checking
 * @returns {JSX.Element} Trackable card component
 */
const AnalyticsTrackedRecommendationCard = ({
  cardData,
  surface = 'explore',
  rank = 0,
  onPress,
  onToggleFavorite,
  isFavorite,
  style,
  onVisibilityCheck,
}) => {
  const { cardRef, onLayout, checkVisibility } = useCardTracker(cardData, {
    surface,
    rank,
    enabled: true,
  });

  const instanceKey = `${cardData.id}_${surface}_${rank}`;

  React.useEffect(() => {
    if (onVisibilityCheck) {
      onVisibilityCheck(instanceKey, checkVisibility);
    }
    return () => {
      if (onVisibilityCheck) {
        onVisibilityCheck(instanceKey, null);
      }
    };
  }, [onVisibilityCheck, instanceKey, checkVisibility]);

  const handlePress = () => {
    if (onPress) {
      onPress(cardData);
    }
  };

  return (
    <View
      ref={cardRef}
      onLayout={onLayout}
    >
      <TouchableOpacity activeOpacity={0.85} onPress={handlePress}>
        <ExploreRecommendationCard
          {...cardData}
          isFavorite={isFavorite}
          onToggleFavorite={onToggleFavorite}
          style={style}
        />
      </TouchableOpacity>
    </View>
  );
};

export default AnalyticsTrackedRecommendationCard;
