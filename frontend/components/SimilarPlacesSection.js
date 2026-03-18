import * as React from "react";
import { useState } from "react";
import { StyleSheet, View, Pressable, Text, TouchableOpacity, LayoutAnimation, Platform, UIManager } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import PlaceCard from "./PlaceCard";
import { useTranslation } from 'react-i18next';
import {
  Color,
  Border,
  FontFamily,
  FontSize,
} from "../GlobalStyles";
import { LinearGradient } from "expo-linear-gradient";

// Enable layout animations for Android
if (Platform.OS === 'android') {
  if (UIManager.setLayoutAnimationEnabledExperimental) {
    UIManager.setLayoutAnimationEnabledExperimental(true);
  }
}

/**
 * RecommendationGauge component for showing match percentage
 * @component
 * @param {Object} props - Component props
 * @param {string} props.label - Gauge label
 * @param {number} props.value - Value from 0-10
 * @param {Function} props.onPress - Press handler
 * @param {boolean} props.isSelected - Whether gauge is selected
 * @returns {JSX.Element} Recommendation gauge UI
 */
const RecommendationGauge = ({ label, value, onPress, isSelected }) => {
  const { t } = useTranslation();
  const percentage = Math.min(Math.max(value, 0), 10) * 10;
  
  return (
    <TouchableOpacity style={styles.gaugeContainer} onPress={onPress} activeOpacity={0.7}>
      <View style={styles.gaugeHeader}>
        <Text style={styles.gaugeLabel}>{label}</Text>
        <Ionicons 
          name={isSelected ? "chevron-up" : "chevron-forward"} 
          size={12} 
          color="#666" 
        />
      </View>
      
      <View style={styles.gaugeTrack}>
        <LinearGradient
          colors={['#e0c3fc', '#8ec5fc']} 
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={[styles.gaugeFill, { width: `${percentage}%` }]}
        />
        <View style={[styles.gaugePointer, { left: `${percentage - 2}%` }]} />
      </View>
      
      <View style={styles.gaugeValueRow}>
        <Text style={styles.gaugeValueText}>Low</Text>
        <Text style={styles.gaugeValueText}>High</Text>
      </View>
    </TouchableOpacity>
  );
};

/**
 * DetailView component for showing expanded recommendation details
 * @component
 * @param {Object} props - Component props
 * @param {string} props.type - Type of detail view ('weather' or 'interest')
 * @returns {JSX.Element} Detail view UI
 */
const DetailView = ({ type }) => {
  if (type === 'weather') {
    return (
      <View style={styles.detailBox}>
        <View style={styles.detailRow}>
          <Ionicons name="sunny" size={16} color="#FDB813" />
          <Text style={styles.detailTitle}>{t("Current_Weather")}</Text>
          <Text style={styles.detailContent}>{t("Sunny_25C")}</Text>
        </View>
        <View style={styles.detailRow}>
          <Ionicons name="checkmark-circle-outline" size={16} color="#4CAF50" />
          <Text style={styles.detailTitle}>{t("Best_for")}</Text>
          <Text style={styles.detailContent}>{t("Sunny_Cloudy_days")}</Text>
        </View>
        <Text style={styles.detailNote}>{t("Perfect_match_note")}</Text>
      </View>
    );
  }

  if (type === 'interest') {
    return (
      <View style={styles.detailBox}>
        <View style={styles.tagGroup}>
          <Text style={styles.detailTitle}>{t("Place_Tags")}</Text>
          <View style={styles.tagRow}>
            {['Historic', 'Nature', 'Landmark'].map(tag => (
              <View key={tag} style={styles.tagBadge}>
                <Text style={styles.tagText}>{tag}</Text>
              </View>
            ))}
          </View>
        </View>
        <View style={[styles.tagGroup, { marginTop: 8 }]}>
          <Text style={styles.detailTitle}>{t("Your_Interests")}</Text>
          <View style={styles.tagRow}>
            {['Historic', 'Art', 'Nature'].map(tag => (
              <View key={tag} style={[styles.tagBadge, styles.userTagBadge]}>
                <Text style={[styles.tagText, styles.userTagText]}>{tag}</Text>
              </View>
            ))}
          </View>
        </View>
        <Text style={styles.detailNote}>{t("Matches_your_top_interests")}</Text>
      </View>
    );
  }

  return null;
};

/**
 * SimilarPlacesSection component for showing recommended similar places
 * @component
 * @param {Object} props - Component props
 * @param {string} props.category - Place category
 * @param {Object} props.recommendedPlace - Main recommended place
 * @param {Array} props.similarPlaces - Array of similar places
 * @param {Function} props.onToggleCheckbox - Checkbox toggle handler
 * @param {Function} props.onDelete - Delete place handler
 * @param {Function} props.onSeeMore - See more places handler
 * @param {Function} props.onPlacePress - Place press handler for AI Insights
 * @returns {JSX.Element} Similar places section UI
 */
const SimilarPlacesSection = ({
  category,
  recommendedPlace,
  similarPlaces,
  onToggleCheckbox,
  onDelete,
  onSeeMore,
  onPlacePress,
}) => {
  const [isExpanded, setIsExpanded] = useState(true); 
  const [selectedDetail, setSelectedDetail] = useState(null); 

  // Recommendation scores for different criteria
  const recommendationReasons = {
    weather: 9.5, 
    interest: 8.0, 
  };

  /**
   * Toggles detail view for recommendation reasons
   * @param {string} type - Detail type ('weather' or 'interest')
   */
  const toggleDetail = (type) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setSelectedDetail(selectedDetail === type ? null : type);
  };

  return (
    <View style={styles.container}>
      <Pressable
        style={styles.header}
        onPress={() => {
          LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
          setIsExpanded(!isExpanded);
        }}
      >
        <View style={styles.headerContent}>
          <Text style={styles.headerText}>
            We find some similar {category} you picked!
          </Text>
          <Ionicons
            name={isExpanded ? "chevron-up" : "chevron-down"}
            size={20}
            color={Color.colorBlack}
          />
        </View>
        <Text style={styles.smartRecommend}>Smart Recommend</Text>
      </Pressable>

      {isExpanded && (
        <View style={styles.expandedContent}>
          {recommendedPlace && (
            <View style={styles.recommendedSection}>
              <View style={styles.cardContainer}>
                 {/* Pass onDelete and onSeeMore to PlaceCard */}
                 <PlaceCard
                    {...recommendedPlace}
                    onToggleCheckbox={() => onToggleCheckbox(recommendedPlace.id)}
                    onDelete={() => onDelete && onDelete(recommendedPlace.id)}
                    onSeeMore={onSeeMore}
                    onPress={onPlacePress}
                 />
              </View>
              
              <View style={styles.reasonsContainer}>
                <View style={styles.gaugesRow}>
                  <View style={styles.gaugeWrapper}>
                    <RecommendationGauge 
                      label="Weather Match" 
                      value={recommendationReasons.weather} 
                      onPress={() => toggleDetail('weather')}
                      isSelected={selectedDetail === 'weather'}
                    />
                  </View>
                  <View style={styles.gaugeWrapper}>
                    <RecommendationGauge 
                      label="Interest Match" 
                      value={recommendationReasons.interest} 
                      onPress={() => toggleDetail('interest')}
                      isSelected={selectedDetail === 'interest'}
                    />
                  </View>
                </View>

                {selectedDetail && (
                  <View style={styles.detailContainer}>
                    <DetailView type={selectedDetail} />
                  </View>
                )}
              </View>
            </View>
          )}

          <View style={styles.otherPlacesSection}>
            {similarPlaces.length > 1 && (
                 <Text style={styles.otherPlacesTitle}>
                    Other {category} options
                 </Text>
            )}
            {similarPlaces
              .filter(place => place.id !== recommendedPlace?.id)
              .map((place) => (
                <View key={place.id} style={styles.cardContainer}>
                    {/* Pass onDelete and onSeeMore to PlaceCard */}
                    <PlaceCard
                      {...place}
                      onToggleCheckbox={() => onToggleCheckbox(place.id)}
                      onDelete={() => onDelete && onDelete(place.id)}
                      onSeeMore={onSeeMore}
                      onPress={onPlacePress}
                    />
                </View>
              ))}
          </View>
        </View>
      )}
    </View>
  );
};

/**
 * Stylesheet for SimilarPlacesSection component
 * @type {Object}
 */
const styles = StyleSheet.create({
  container: {
    width: "100%",
    backgroundColor: "transparent",
    marginBottom: 16,
  },
  header: {
    backgroundColor: "#fff",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: Border.br_10,
    marginHorizontal: 16,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
    zIndex: 1,
  },
  headerContent: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 2,
  },
  headerText: {
    flex: 1,
    fontSize: FontSize.fs_12,
    fontFamily: FontFamily.interMedium,
    fontWeight: "500",
    color: Color.colorBlack,
  },
  smartRecommend: {
    fontSize: 10,
    fontFamily: FontFamily.interSemiBold,
    fontWeight: "700",
    color: "#ae3cff",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  expandedContent: {
    marginTop: -10, 
    paddingTop: 20, 
    paddingBottom: 8,
    backgroundColor: "#f9f9f9",
    borderBottomLeftRadius: 16,
    borderBottomRightRadius: 16,
    marginHorizontal: 16,
  },
  recommendedSection: {
    marginBottom: 8,
  },
  cardContainer: {
    paddingHorizontal: 0, 
  },
  reasonsContainer: {
    backgroundColor: "#fff",
    borderRadius: 12,
    padding: 12,
    marginHorizontal: 16,
    marginTop: 8,
    borderWidth: 1,
    borderColor: "#f0f0f0",
  },
  gaugesRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
  },
  gaugeWrapper: {
    flex: 1,
  },
  gaugeContainer: {
    marginBottom: 4,
  },
  gaugeHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  gaugeLabel: {
    fontSize: 11,
    fontFamily: FontFamily.interMedium,
    color: "#333",
  },
  gaugeTrack: {
    height: 8,
    backgroundColor: "#eee",
    borderRadius: 4,
    position: "relative",
    overflow: "hidden",
  },
  gaugeFill: {
    height: "100%",
    borderRadius: 4,
  },
  gaugePointer: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: 2,
    backgroundColor: "#ae3cff",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.3,
    shadowRadius: 1,
  },
  gaugeValueRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  gaugeValueText: {
    fontSize: 8,
    color: "#999",
  },
  detailContainer: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#f0f0f0",
  },
  detailBox: {
    gap: 6,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  detailTitle: {
    fontSize: 11,
    fontFamily: FontFamily.interSemiBold,
    color: "#333",
  },
  detailContent: {
    fontSize: 11,
    fontFamily: FontFamily.interRegular,
    color: "#555",
  },
  detailNote: {
    fontSize: 10,
    fontStyle: 'italic',
    color: "#888",
    marginTop: 4,
  },
  tagGroup: {
    gap: 4,
  },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
  },
  tagBadge: {
    backgroundColor: "#f0f0f0",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  userTagBadge: {
    backgroundColor: "#e8f5e9", 
  },
  tagText: {
    fontSize: 10,
    color: "#555",
  },
  userTagText: {
    color: "#2e7d32",
  },
  otherPlacesSection: {
    marginTop: 12,
  },
  otherPlacesTitle: {
    fontSize: 11,
    fontFamily: FontFamily.interSemiBold,
    color: "#666",
    paddingHorizontal: 16,
    marginBottom: 8,
  },
});

export default SimilarPlacesSection;