/**
 * SearchResultCard - Swipeable card displayed over the map after a search submission.
 * Shows place image, name, category, rating, and a favourite toggle.
 */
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

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const CARD_HORIZONTAL_MARGIN = 16;

const PLACEHOLDER_IMAGE =
  'https://images.unsplash.com/photo-1518391846015-55a9cc003b25?w=400&q=70';

export default function SearchResultCard({
  item,
  isFavorite,
  onToggleFavorite,
  onPress,
  viewportWidth = SCREEN_WIDTH,
  accentColor = '#ae3cff',
  index,
  total,
}) {
  const cardWidth = viewportWidth - CARD_HORIZONTAL_MARGIN * 2;

  const imageUri =
    (typeof item.image === 'string' && item.image) ||
    PLACEHOLDER_IMAGE;

  const firstImage = imageUri.includes(',')
    ? imageUri.split(',')[0].trim()
    : imageUri;

  return (
    // Outer wrapper is full paging-width so FlatList paging snaps correctly
    <View style={[styles.pageWrapper, { width: viewportWidth }]}> 
      <TouchableOpacity style={[styles.card, { width: cardWidth }]} onPress={onPress} activeOpacity={0.85}>
        {/* Image */}
        <View style={styles.imageWrapper}>
          <Image source={{ uri: firstImage }} style={styles.image} resizeMode="cover" />
        </View>

        {/* Info */}
        <View style={styles.info}>
          <View style={styles.topRow}>
            <Text style={styles.name} numberOfLines={2}>{item.name}</Text>
            <TouchableOpacity
              onPress={(e) => { e.stopPropagation(); onToggleFavorite(); }}
              style={styles.heartBtn}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons
                name={isFavorite ? 'heart' : 'heart-outline'}
                size={22}
                color={isFavorite ? '#ff6b6b' : '#bbb'}
              />
            </TouchableOpacity>
          </View>

          <View style={styles.metaRow}>
            {item.tags ? (
              <View style={[styles.categoryBadge, { backgroundColor: accentColor + '22' }]}>
                <Text style={[styles.categoryText, { color: accentColor }]}>
                  {item.tags}
                </Text>
              </View>
            ) : null}
            {item.rating != null && (
              <View style={styles.ratingRow}>
                <Ionicons name="star" size={12} color="##333" />
                <Text style={styles.ratingText}>{item.rating}</Text>
              </View>
            )}
          </View>

          {item.city ? (
            <View style={styles.locationRow}>
              <Ionicons name="location-outline" size={12} color="#999" />
              <Text style={styles.locationText} numberOfLines={1}>{item.city}</Text>
            </View>
          ) : null}

          {/* Pagination indicator */}
          {total > 1 && (
            <View style={styles.paginationRow}>
              {Array.from({ length: Math.min(total, 8) }).map((_, i) => (
                <View
                  key={i}
                  style={[
                    styles.dot,
                    i === index && styles.dotActive,
                    i === index && { backgroundColor: accentColor },
                  ]}
                />
              ))}
              {total > 8 && (
                <Text style={styles.paginationMore}>+{total - 8}</Text>
              )}
            </View>
          )}
        </View>

        {/* Tap hint */}
        <View style={styles.tapHint}>
          <Ionicons name="information-circle-outline" size={14} color="#ccc" />
          <Text style={styles.tapHintText}>Tap for details</Text>
        </View>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  pageWrapper: {
    paddingHorizontal: CARD_HORIZONTAL_MARGIN,
    paddingVertical: 10,
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 16,
    flexDirection: 'row',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 6,
    borderWidth: 1,
    borderColor: '#f0f0f0',
  },
  imageWrapper: {
    paddingLeft: 10,
    paddingVertical: 10,
    justifyContent: 'center',
  },
  image: {
    width: 110,
    height: 100,
    borderRadius: 12,
    backgroundColor: '#e0e0e0',
  },
  info: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    justifyContent: 'space-between',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  name: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    color: '#1a1a1a',
    lineHeight: 20,
  },
  heartBtn: {
    marginTop: 1,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
  },
  categoryBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 20,
  },
  categoryText: {
    fontSize: 11,
    fontWeight: '600',
  },
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  ratingText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#555',
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginTop: 4,
  },
  locationText: {
    fontSize: 11,
    color: '#999',
    flex: 1,
  },
  paginationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 8,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#ddd',
  },
  dotActive: {
    width: 16,
    borderRadius: 4,
  },
  paginationMore: {
    fontSize: 10,
    color: '#bbb',
    marginLeft: 2,
  },
  tapHint: {
    position: 'absolute',
    bottom: 8,
    right: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  tapHintText: {
    fontSize: 10,
    color: '#ccc',
  },
});
