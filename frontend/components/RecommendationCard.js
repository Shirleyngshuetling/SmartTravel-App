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
const PLACEHOLDER_IMAGE = 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=300&h=300&fit=crop';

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
  showPrice = true, // 新增属性，默认为 true
}) {

  const [imageError, setImageError] = React.useState(false);
  const [imageLoaded, setImageLoaded] = React.useState(false);

  // Use placeholder if no image or if image failed to load
  const imageUri = (!image || imageError) ? PLACEHOLDER_IMAGE : image;

  const isFood = category === 'Food & Drinks';
  const isHotel = category === 'Hotels';
  const isBasic = !isFood && !isHotel;

  const renderOpenTime = (timeString) => {
    if (!timeString) return null;
    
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
        <Image 
          source={{ uri: imageUri }} 
          style={styles.image}
          onLoad={() => setImageLoaded(true)}
          onError={(error) => {
            console.log('Image load error for:', title, error.nativeEvent.error);
            setImageError(true);
          }}
          defaultSource={require('../assets/adaptive-icon.png')}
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
            {/* 只有当 showPrice 为 true 且 price 存在时才显示 */}
            {showPrice && price && (
              <Text style={styles.priceText} numberOfLines={1}>{price}</Text>
            )}
          </View>
        )}

        {isHotel && (
          <View style={styles.infoGroup}>
             {renderInfoLine(tag, openTime)}
             {/* 只有当 showPrice 为 true 且 price 存在时才显示 */}
             {showPrice && price && (
               <Text style={styles.priceText} numberOfLines={1}>{price}</Text>
             )}
          </View>
        )}

      </View>
    </View>
  );
}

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