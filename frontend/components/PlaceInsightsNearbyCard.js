/**
 * @fileoverview PlaceInsightsNearbyCard - Card for nearby places list in PlaceInsightsModal
 * Matches Figma: tick icon | image | stacked info (Name, Type, Hours, Location) | star rating
 */

import React from 'react';
import { View, Text, Image, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FontFamily } from '../GlobalStyles';
import { deriveOpeningHoursState } from '../utils/openingHours';

const PLACEHOLDER_IMAGE = 'https://images.unsplash.com/photo-1518391846015-55a9cc003b25?w=300&q=60';

function parseHoursSimple(hours) {
  if (!hours || hours === 'None' || hours === 'NULL') return null;

  const { text, isOpen } = deriveOpeningHoursState(hours);
  if (text) return text;
  if (isOpen === true) return 'Open now';
  if (isOpen === false) return 'Closed';
  return null;
}

export default function PlaceInsightsNearbyCard({ place, onPress, cardRef, onLayout }) {
  const imageUrl = place.image_urls || place.image || PLACEHOLDER_IMAGE;
  const firstImage =
    typeof imageUrl === 'string' && imageUrl.includes(',')
      ? imageUrl.split(',')[0].trim()
      : imageUrl;

  const name = place.place_name || place.name || 'Unknown';
  const category = (place.category || place.displayCategory || '').split(';')[0].trim();
  const rating = place.place_rating || place.rating;
  const address = place.address || place.location || '';
  const hoursText = parseHoursSimple(place.opening_hours || place.openTime);

  return (
    <TouchableOpacity
      ref={cardRef}
      style={s.card}
      onPress={() => onPress?.(place)}
      onLayout={onLayout}
      activeOpacity={0.7}
    >
      {/* Background container */}
      <View style={s.inner}>
        {/* Image */}
        <Image source={{ uri: firstImage }} style={s.img} resizeMode="cover" />

        {/* Info block */}
        <View style={s.info}>
          <Text style={s.name} numberOfLines={1}>{name}</Text>
          <View style={s.metaRow}>
            <Text style={s.type} numberOfLines={1}>{category}</Text>
          </View>
          {hoursText && (
            <Text
              style={[
                s.hours,
                hoursText === 'Open now' && { color: '#419600' },
                hoursText === 'Closed' && { color: '#ff4444' },
              ]}
              numberOfLines={1}
            >
              {hoursText}
            </Text>
          )}
          {address ? (
            <Text style={s.location} numberOfLines={1}>{address}</Text>
          ) : null}
        </View>

        {/* Star rating (top-right of info area) */}
        {rating != null && (
          <View style={s.ratingWrap}>
            <Ionicons name="star" size={10} color="#000000" />
            <Text style={s.ratingVal}>{rating}</Text>
          </View>
        )}
      </View>
    </TouchableOpacity>
  );
}

const s = StyleSheet.create({
  card: {
    marginBottom: 8,
  },
  inner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f4f4f4',
    borderRadius: 10,
    padding: 8,
    minHeight: 110,
  },
  img: {
    width: 100,
    height: 90,
    borderRadius: 6,
    backgroundColor: '#ddd',
    marginRight: 10,
  },
  info: {
    flex: 1,
    justifyContent: 'center',
    paddingVertical: 2,
  },
  name: {
    fontSize: 13,
    fontWeight: '600',
    color: '#000',
    fontFamily: FontFamily.interSemiBold,
    marginBottom: 3,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 2,
  },
  type: {
    fontSize: 10,
    color: '#555',
    fontFamily: FontFamily.interRegular,
  },
  hours: {
    fontSize: 10,
    color: '#419600',
    fontFamily: FontFamily.interRegular,
    marginBottom: 2,
  },
  location: {
    fontSize: 9,
    color: '#888',
    fontFamily: FontFamily.interRegular,
  },
  ratingWrap: {
    position: 'absolute',
    top: 10,
    right: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  ratingVal: {
    fontSize: 10,
    color: '#222',
    fontWeight: '600',
    fontFamily: FontFamily.interMedium,
  },
});
