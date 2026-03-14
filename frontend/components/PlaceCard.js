import * as React from "react";
import { StyleSheet, View, Pressable, Text } from "react-native";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import {
  Color,
  FontFamily,
} from "../GlobalStyles";

/**
 * Convert popularity score (0-1) to 5-star rating rounded to nearest 0.5.
 * Matches the same conversion used in ExploreScreen for RecommendationCard.
 */
const convertPopularityToRating = (score) => {
  if (score == null || isNaN(score)) return 0;
  const parsed = parseFloat(score);
  return Math.round(parsed * 5 * 2) / 2;
};

const getCuisineLabel = (cuisine) => {
  if (Array.isArray(cuisine)) {
    return cuisine.find(Boolean) || null;
  }
  if (typeof cuisine === 'string' && cuisine.trim()) {
    return cuisine.trim();
  }
  return null;
};

const PlaceCard = ({
  id,        // Place ID for AI Insights
  name,
  image,
  category,
  location,
  rating: rawRating,
  status,
  closeTime,
  tag,
  cuisine,
  price,
  checked,
  onToggleCheckbox,
  onDelete,
  onSeeMore,
  onPress,   // New: callback for opening AI Insights modal
}) => {
  // Scale 0-1 popularity score to 0-5 star rating
  const rating = rawRating != null && rawRating <= 1
    ? convertPopularityToRating(rawRating)
    : rawRating;

  const isFood = category === 'Food & Drinks';
  const isHotel = category === 'Hotels';
  const isBasic = !isFood && !isHotel;

  const renderMetaRow = () => {
    const label = isFood ? getCuisineLabel(cuisine) : tag;
    const hasOpeningInfo = status && closeTime;
    
    // Determine status color
    const getStatusColor = () => {
      if (status === 'Open') return '#4CD964';
      if (status === 'Closed') return '#FF3B30';
      if (status === '24H') return '#4CD964';
      return '#333';
    };
    
    return (
      <View style={styles.metaRow}>
        {label ? (
          <>
            <Text style={styles.labelText}>{label}</Text>
            {hasOpeningInfo && <Text style={styles.divider}> | </Text>}
          </>
        ) : null}

        {hasOpeningInfo && (
          <Text style={styles.statusText}>
            <Text style={{ color: getStatusColor(), fontWeight: '600' }}>{status}</Text>
            {closeTime && closeTime !== 'Always' && (
              <Text style={{ color: '#333' }}> · Closes {closeTime}</Text>
            )}
            {closeTime === 'Always' && (
              <Text style={{ color: '#333' }}> · Open 24 hours</Text>
            )}
          </Text>
        )}
      </View>
    );
  };

  const renderPriceRow = () => {
    if (isBasic) return null;
    if (price) {
      return (
        <Text style={styles.priceText}>{price}</Text>
      );
    }
    return null;
  };

  return (
    <View style={styles.cardWrapper}>
      <View style={styles.card}>
        <Pressable 
          style={styles.imageContainer}
          onPress={() => onPress && onPress(id, name, category)}
        >
          <Image
            style={styles.image}
            contentFit="cover"
            source={image}
          />
          <View style={styles.checkboxContainer}>
            <Pressable onPress={onToggleCheckbox}>
              <Ionicons 
                name={checked ? "checkbox" : "square-outline"} 
                size={24} 
                color={checked ? "#575757ff" : "rgba(239, 239, 239, 0)"}
              />
            </Pressable>
          </View>
        </Pressable>

        <Pressable 
          style={styles.contentContainer}
          onPress={() => onPress && onPress(id, name, category)}
        >
          <View style={styles.infoSection}>
            <Text style={styles.name} numberOfLines={1}>{name}</Text>

            <View style={styles.locationRateRow}>
              <Text style={styles.location} numberOfLines={1}>{location}</Text>
              {rating && !isNaN(rating) && rating > 0 && (
                <View style={styles.ratingBox}>
                  <Ionicons name="star" size={10} color="#000" />
                  <Text style={styles.ratingText}>{rating}</Text>
                </View>
              )}
            </View>
            
            {renderMetaRow()}
            {renderPriceRow()}
          </View>

          {/* Action Buttons */}
          <View style={styles.buttonContainer}>
            <Pressable style={[styles.button, styles.deleteButton]} onPress={onDelete}>
              <Text style={styles.deleteButtonText}>Delete</Text>
            </Pressable>
            
            <Pressable 
              style={[styles.button, styles.seeMoreButton]} 
              onPress={() => onSeeMore && onSeeMore(category)}
            >
              <Text style={styles.seeMoreButtonText}>See more like this</Text>
            </Pressable>
          </View>
        </Pressable>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  cardWrapper: {
    width: "100%",
    paddingHorizontal: 16,
    paddingVertical: 6,
    backgroundColor: Color.colorWhite,
  },
  card: {
    width: "100%",
    flexDirection: "row",
    padding: 12,
    backgroundColor: "#fff",
    borderRadius: 12,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
    borderWidth: 1,
    borderColor: "#f0f0f0",
  },
  imageContainer: {
    width: 130,
    height: 110,
    borderRadius: 8,
    overflow: "hidden",
    position: "relative",
    marginRight: 12,
    backgroundColor: "#e0e0e0",
  },
  image: {
    width: "100%",
    height: "100%",
  },
  checkboxContainer: {
    position: "absolute",
    top: 6,
    left: 6,
    borderRadius: 4,
    backgroundColor: "rgba(255,255,255,0.5)",
  },
  contentContainer: {
    flex: 1,
    justifyContent: "space-between",
    paddingVertical: 2,
  },
  infoSection: {
    flex: 1,
  },
  name: {
    fontSize: 15,
    fontFamily: FontFamily.interSemiBold,
    fontWeight: "600",
    color: Color.colorBlack,
    marginBottom: 4,
  },
  locationRateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  location: {
    fontSize: 11,
    fontFamily: FontFamily.interRegular,
    color: "#666",
    flex: 1,
    marginRight: 8,
  },
  ratingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  ratingText: {
    fontSize: 11,
    fontFamily: FontFamily.interMedium,
    fontWeight: "600",
    color: "#000",
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    marginBottom: 4, 
  },
  labelText: {
    fontSize: 11,
    fontFamily: FontFamily.interMedium,
    color: "#333",
  },
  divider: {
    fontSize: 11,
    color: "#ccc",
    marginHorizontal: 2,
  },
  statusText: {
    fontSize: 11,
    fontFamily: FontFamily.interRegular,
  },
  priceText: {
    fontSize: 13,
    fontFamily: FontFamily.interBold,
    color: "#333",
    marginTop: 2, 
  },
  buttonContainer: {
    flexDirection: "row",
    gap: 8,
    marginTop: 8,
  },
  button: {
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 12,
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  deleteButton: {
    borderColor: "#e0e0e0",
    backgroundColor: "#fff",
  },
  deleteButtonText: {
    fontSize: 9,
    fontFamily: FontFamily.interRegular,
    color: "#FF3B30", 
  },
  // Removed Share Button Styles
  seeMoreButton: {
    borderColor: "#e0e0e0",
    backgroundColor: "#fff",
  },
  seeMoreButtonText: {
    fontSize: 9,
    fontFamily: FontFamily.interRegular,
    color: "#666",
  },
});

export default PlaceCard;