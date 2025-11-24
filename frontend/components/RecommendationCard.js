import React from 'react';
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  StyleSheet,
  Dimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FontFamily } from '../GlobalStyles';

const { width } = Dimensions.get('window');

export default function RecommendationCard({
  title,
  location,
  rating,
  price,
  date,
  image,
  isFavorite,
  onToggleFavorite,
  style,
}) {
  return (
    <View style={[styles.card, style]}>
      <Image source={{ uri: image }} style={styles.image} />

      {/* Heart Button */}
      <TouchableOpacity style={styles.favoriteButton} onPress={onToggleFavorite}>
        <Ionicons
          name={isFavorite ? 'heart' : 'heart-outline'}
          size={20}
          color={isFavorite ? '#ff6b6b' : '#fff'}
        />
      </TouchableOpacity>

      <View style={styles.content}>
        <View style={styles.locationRow}>
          <Text style={styles.location} numberOfLines={1}>
            {location}
          </Text>
          <View style={styles.ratingContainer}>
            <Ionicons name="star" size={12} color="#000" />
            <Text style={styles.rating}>{rating}</Text>
          </View>
        </View>

        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>

        <View style={styles.footer}>
          <Text style={styles.date}>{date}</Text>
        </View>

        <View style={styles.priceRow}>
          <Text style={styles.price}>${price}</Text>
          <Text style={styles.nightText}> night</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: 160,
    backgroundColor: '#fff',
    borderRadius: 12,
    marginRight: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  image: {
    width: '100%',
    height: 160,
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    backgroundColor: '#e0e0e0',
  },
  favoriteButton: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: 'rgba(0, 0, 0, 0.3)',
    borderRadius: 20,
    padding: 6,
    zIndex: 10,
  },
  content: {
    padding: 12,
  },
  locationRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  location: {
    fontSize: 11,
    color: '#666',
    fontFamily: FontFamily.interRegular,
    flex: 1,
  },
  ratingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 4,
  },
  rating: {
    marginLeft: 2,
    fontSize: 11,
    color: '#000',
    fontFamily: FontFamily.interMedium,
    fontWeight: '600',
  },
  title: {
    fontSize: 13,
    color: '#333',
    fontFamily: FontFamily.interMedium,
    fontWeight: '500',
    marginBottom: 4,
  },
  footer: {
    marginBottom: 4,
  },
  date: {
    fontSize: 11,
    color: '#666',
    fontFamily: FontFamily.interRegular,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  price: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#333',
    fontFamily: FontFamily.interSemiBold,
  },
  nightText: {
    fontSize: 11,
    color: '#666',
    fontFamily: FontFamily.interRegular,
  },
});