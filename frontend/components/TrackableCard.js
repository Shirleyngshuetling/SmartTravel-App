/**
 * TrackableCard - Wrapper for RecommendationCard with analytics tracking
 * Automatically tracks impressions, clicks, and dwell time
 * @module components/TrackableCard
 */

import React from 'react';
import { View } from 'react-native';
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

  return (
    <View
      ref={cardRef}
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
    </View>
  );
};

export default TrackableCard;
