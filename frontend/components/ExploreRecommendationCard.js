import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { FontFamily } from '../GlobalStyles';
import { deriveOpeningHoursState } from '../utils/openingHours';
import { useTranslation } from 'react-i18next';


const IMAGE_HEIGHT = 160;
const FALLBACK_IMAGE = 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=300&h=300&fit=crop';

/**
 * ExploreRecommendationCard component for displaying recommended places
 * @component
 * @param {Object} props - Component props
 * @param {string} props.category - Place category
 * @param {string} props.title - Place title/name
 * @param {string} props.location - Place location
 * @param {string} props.rating - Place rating
 * @param {string} props.tag - Place tag/category
 * @param {string|string[]} props.cuisine - Cuisine type(s)
 * @param {string} props.openTime - Opening hours
 * @param {string} props.price - Price information
 * @param {string} props.image - Image URL
 * @param {boolean} props.isFavorite - Whether place is favorited
 * @param {Function} props.onToggleFavorite - Favorite toggle handler
 * @param {Object} props.style - Additional styles
 * @param {boolean} [props.showPrice=true] - Whether to show price
 * @returns {JSX.Element} Recommendation card UI
 */
export default function ExploreRecommendationCard({
  title,
  location,
  rating,
  tag,
  cuisine,
  openTime,
  price,
  image,
  isFavorite,
  onToggleFavorite,
  style,
  showPrice = true,
}) {
  const [imageError, setImageError] = useState(false);

  const label = Array.isArray(cuisine) ? (cuisine.find(Boolean) || tag) : (cuisine || tag);

  /**
   * Renders opening time with status styling
   * @param {Object|string} openingHours - Opening hours data
   * @returns {JSX.Element|null} Formatted time UI
   */
  const renderOpenTime = (openingHours) => {
    const { text, isOpen } = deriveOpeningHoursState(openingHours);
    
    if (!text) return null;
    
    const statusColor = isOpen === true ? styles.statusGreen : isOpen === false ? styles.statusRed : styles.statusBlack;
    
    return (
      <Text style={statusColor}>
        {text}
      </Text>
    );
  };

  /**
   * Formats price range for display
   * @param {string} priceRange - Price range (e.g., "10-20")
   * @returns {string|null} Formatted price string
   */
  const formatPrice = (priceRange) => {
    if (!priceRange || priceRange === 'None' || priceRange === 'NULL') {
      return null;
    }
    
    // Handle "10-20" format
    if (priceRange.includes('-')) {
      const [min, max] = priceRange.split('-');
      return `£${min}-£${max}`;
    }
    
    // Handle single price
    return `£${priceRange}`;
  };

  /**
   * Renders information line with label, time, and optional price
   * @param {string} labelText - Label text
   * @param {Object|string} openingHours - Opening hours data
   * @param {string} priceRange - Price range (optional)
   * @returns {JSX.Element} Information line UI
   */
  const renderInfoLine = (labelText, openingHours, priceRange = null) => {
    const timeElement = renderOpenTime(openingHours);
    const priceFormatted = showPrice && priceRange ? formatPrice(priceRange) : null;
    
    return (
      <View style={styles.rowLine}>
        <View style={styles.infoLeft}>
          <Text style={styles.infoText} numberOfLines={1}>
            {labelText}
            {labelText && timeElement && (
              <Text style={{color: '#ccc'}}> | </Text>
            )}
            {timeElement}
          </Text>
        </View>
        {priceFormatted && (
          <Text style={styles.priceText} numberOfLines={1}>{priceFormatted}</Text>
        )}
      </View>
    );
  };

  return (
    <View style={[styles.cardContainer, style]}>
      
      <View style={styles.imageWrapper}>
        <Image 
          source={imageError ? FALLBACK_IMAGE : image}
          style={styles.image}
          contentFit="cover"
          cachePolicy="disk"
          recyclingKey={image}
          onError={() => setImageError(true)}
        />

        <TouchableOpacity style={styles.favoriteButton} onPress={onToggleFavorite}>
          <Ionicons
            name={isFavorite ? 'heart' : 'heart-outline'}
            size={20}
            color={isFavorite ? '#ff6b6b' : '#fff'}
          />
        </TouchableOpacity>

        <View style={styles.overlay}>
          <View style={styles.locationRow}>
            <Text style={styles.location} numberOfLines={1}>
              {location}
            </Text>
            <View style={styles.ratingContainer}>
              <Text style={styles.rating}>{rating}</Text>
              <Ionicons name="star" size={10} color="#000" />
            </View>
          </View>
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
        </View>
      </View>

      <View style={styles.bottomInfoContainer}>
        {(label || openTime || price) && (
          <View style={styles.infoGroup}>
            {renderInfoLine(label, openTime, price)}
          </View>
        )}
      </View>
    </View>
  );
}

/**
 * Stylesheet for ExploreRecommendationCard component
 * @type {Object}
 */
const styles = StyleSheet.create({
  cardContainer: {
    width: 180,
    marginRight: 15,
    marginBottom: 4,
  },
  imageWrapper: {
    width: '100%',
    height: IMAGE_HEIGHT,
    borderRadius: 12, 
    overflow: 'hidden',
    backgroundColor: '#e0e0e0',
    position: 'relative',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  image: {
    width: '100%',
    height: '100%',
  },
  favoriteButton: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: 'rgba(0, 0, 0, 0.2)',
    borderRadius: 20,
    padding: 5,
    zIndex: 10,
  },
  overlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderBottomLeftRadius: 12,
    borderBottomRightRadius: 12,
  },
  locationRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 2,
  },
  location: {
    fontSize: 9,
    color: '#555',
    fontFamily: FontFamily.interRegular,
    flex: 1,
    marginRight: 4,
  },
  ratingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  rating: {
    marginLeft: 2,
    fontSize: 10,
    color: '#000',
    fontFamily: FontFamily.interMedium,
    fontWeight: '700',
  },
  title: {
    fontSize: 14,
    color: '#333',
    fontFamily: FontFamily.interMedium,
    fontWeight: '600',
  },
  bottomInfoContainer: {
    marginTop: 8,
    paddingHorizontal: 2,
  },
  infoGroup: {
    gap: 2,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  infoLeft: {
    flex: 1,
    marginRight: 8,
  },
rowLine: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  infoText: {
    fontSize: 11,
    color: '#666',
    fontFamily: FontFamily.interRegular,
  },
  statusGreen: {
    color: '#5bcd6eff',
    fontWeight: '600',
    fontSize: 11,
  },
  statusRed: {
    color: '#ff4444',
    fontWeight: '600',
    fontSize: 11,
  },
  statusBlack: {
    color: '#333',
    fontWeight: '400',
    fontSize: 11,
  },
  priceText: {
    fontSize: 12,
    color: '#333',
    fontFamily: FontFamily.interBold,
    fontWeight: '700',
  },
});