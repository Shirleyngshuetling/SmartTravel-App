import React from 'react';
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FontFamily } from '../GlobalStyles';

const IMAGE_HEIGHT = 160;

/**
 * RecommendationCard component for displaying recommended places
 * @component
 * @param {Object} props - Component props
 * @param {string} props.category - Place category
 * @param {string} props.title - Place title/name
 * @param {string} props.location - Place location
 * @param {string} props.rating - Place rating
 * @param {string} props.tag - Place tag/category
 * @param {string} props.cuisine - Cuisine type
 * @param {string} props.openTime - Opening hours
 * @param {string} props.price - Price information
 * @param {string} props.image - Image URL
 * @param {boolean} props.isFavorite - Whether place is favorited
 * @param {Function} props.onToggleFavorite - Favorite toggle handler
 * @param {Object} props.style - Additional styles
 * @param {boolean} [props.showPrice=true] - Whether to show price
 * @returns {JSX.Element} Recommendation card UI
 */
export default function RecommendationCard({
  category,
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
  showPrice = true, // New property, default true
}) {

  const isFood = category === 'Food & Drinks';
  const isHotel = category === 'Hotels';
  const isBasic = !isFood && !isHotel;

  /**
   * Renders opening time with status styling
   * @param {string} timeString - Time string to render
   * @returns {JSX.Element|null} Formatted time UI
   */
  const renderOpenTime = (timeString) => {
    if (!timeString || typeof timeString !== 'string') return null;
    
    if (timeString.includes(' · ')) {
      const [status, time] = timeString.split(' · ');
      return (
        <Text>
          <Text style={styles.statusGreen}>{status}</Text>
          <Text style={styles.statusBlack}> · {time}</Text>
        </Text>
      );
    }
    
    return (
       <Text style={timeString.startsWith('Open') ? styles.statusGreen : styles.statusBlack}>
          {timeString}
       </Text>
    );
  };

  /**
   * Renders information line with label and time
   * @param {string} labelText - Label text
   * @param {string} timeString - Time string
   * @returns {JSX.Element} Information line UI
   */
  const renderInfoLine = (labelText, timeString) => {
    return (
      <View style={styles.rowLine}>
        <Text style={styles.infoText} numberOfLines={1}>
          {labelText} <Text style={{color: '#ccc'}}>|</Text> {renderOpenTime(timeString)}
        </Text>
      </View>
    );
  };

  return (
    <View style={[styles.cardContainer, style]}>
      
      <View style={styles.imageWrapper}>
        <Image source={{ uri: image }} style={styles.image} />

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
              <Ionicons name="star" size={10} color="#000" />
              <Text style={styles.rating}>{rating}</Text>
            </View>
          </View>
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
        </View>
      </View>

      <View style={styles.bottomInfoContainer}>
        
        {isBasic && (
           <View style={styles.basicInfo}>
              {renderInfoLine(tag, openTime)}
           </View>
        )}

        {isFood && (
          <View style={styles.infoGroup}>
            {renderInfoLine(cuisine, openTime)}
            {/* Only show price when showPrice is true and price exists */}
            {showPrice && price && (
              <Text style={styles.priceText} numberOfLines={1}>{price}</Text>
            )}
          </View>
        )}

        {isHotel && (
          <View style={styles.infoGroup}>
             {renderInfoLine(tag, openTime)}
             {/* Only show price when showPrice is true and price exists */}
             {showPrice && price && (
               <Text style={styles.priceText} numberOfLines={1}>{price}</Text>
             )}
          </View>
        )}

      </View>
    </View>
  );
}

/**
 * Stylesheet for RecommendationCard component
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
  basicInfo: {},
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
  statusBlack: {
    color: '#333',
    fontWeight: '400',
    fontSize: 11,
  },
  priceText: {
    fontSize: 14,
    color: '#333',
    fontFamily: FontFamily.interBold,
    fontWeight: '700',
    marginTop: 4,
  },
});