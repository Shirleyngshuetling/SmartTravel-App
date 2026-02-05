/**
 * TrackableCard - Wrapper for RecommendationCard with analytics tracking
 * Automatically tracks impressions, clicks, and dwell time
 * @module components/TrackableCard
 */

import React from 'react';
import { View, TouchableOpacity } from 'react-native';
import RecommendationCard from './RecommendationCard';
import useCardTracker from '../hooks/useCardTracker';

/**
 * TrackableCard component with built-in analytics
 * @param {Object} props - Component props
 * @param {Object} props.cardData - Full card data
 * @param {string} props.surface - UI surface name (e.g., 'explore', 'trending')
 * @param {number} props.rank - Position in the recommendation list
 * @param {Function} props.onPress - Click handler
 * @param {Function} props.onToggleFavorite - Favorite toggle handler
 * @param {boolean} props.isFavorite - Favorite status
 * @param {Object} props.style - Additional styles
 * @param {Function} props.onVisibilityCheck - Callback for visibility checking
 * @returns {JSX.Element} Trackable card component
 */
const TrackableCard = ({
  cardData,
  surface = 'explore',
  rank = 0,
  onPress,
  onToggleFavorite,
  isFavorite,
  style,
  onVisibilityCheck,
}) => {
  const { cardRef, onLayout, onCardClick, checkVisibility } = useCardTracker(cardData, {
    surface,
    rank,
    enabled: true,
  });

  // Unique instance key for visibility registration (avoids collision when
  // the same place appears in different sections)
  const instanceKey = `${cardData.id}_${surface}_${rank}`;

  // Register visibility checker with parent; clean up on unmount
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

  const handleCardPress = () => {
    onCardClick();
    if (onPress) {
      onPress(cardData);
    }
  };

  return (
    <TouchableOpacity
      ref={cardRef}
      activeOpacity={0.8}
      onPress={handleCardPress}
      onLayout={onLayout}
    >
      <View>
        <RecommendationCard
          {...cardData}
          isFavorite={isFavorite}
          onToggleFavorite={onToggleFavorite}
          style={style}
        />
      </View>
    </TouchableOpacity>
  );
};

export default TrackableCard;
