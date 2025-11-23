import * as React from "react";
import { useState } from "react";
import { StyleSheet, View, Pressable, Text } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import PlaceCard from "./PlaceCard";
import {
  Padding,
  Color,
  Border,
  FontFamily,
  FontSize,
  Gap,
} from "../GlobalStyles";

const SimilarPlacesSection = ({
  category,
  recommendedPlace,
  similarPlaces,
  onToggleCheckbox,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);

  // Mock recommendation reasons - 后期可以从算法生成
  const recommendationReasons = {
    price: 10,
    weather: 10,
    destination: 8,
    interest: 7,
  };

  return (
    <View style={styles.container}>
      {/* Header - Collapsible */}
      <Pressable
        style={styles.header}
        onPress={() => setIsExpanded(!isExpanded)}
      >
        <View style={styles.headerContent}>
          <Text style={styles.headerText}>
            We find some similar {category} you picked!
          </Text>
          <Ionicons
            name={isExpanded ? "chevron-up" : "chevron-down"}
            size={24}
            color={Color.colorBlack}
          />
        </View>
        <Text style={styles.smartRecommend}>Smart Recommend</Text>
      </Pressable>

      {/* Expanded Content */}
      {isExpanded && (
        <View style={styles.expandedContent}>
          {/* Recommended Place Card */}
          {recommendedPlace && (
            <View style={styles.recommendedSection}>
              <PlaceCard
                {...recommendedPlace}
                onToggleCheckbox={() => onToggleCheckbox(recommendedPlace.id)}
              />
              
              {/* Recommendation Reasons */}
              <View style={styles.reasonsContainer}>
                <View style={styles.reasonsRow}>
                  <View style={styles.reasonItem}>
                    <Text style={styles.reasonLabel}>Price:</Text>
                    <Text style={styles.reasonValue}>{recommendationReasons.price}</Text>
                  </View>
                  <View style={styles.reasonItem}>
                    <Text style={styles.reasonLabel}>Weather:</Text>
                    <Text style={styles.reasonValue}>{recommendationReasons.weather}</Text>
                  </View>
                </View>
                <View style={styles.reasonsRow}>
                  <View style={styles.reasonItem}>
                    <Text style={styles.reasonLabel}>Destination:</Text>
                    <Text style={styles.reasonValue}>{recommendationReasons.destination}</Text>
                  </View>
                  <View style={styles.reasonItem}>
                    <Text style={styles.reasonLabel}>Interest:</Text>
                    <Text style={styles.reasonValue}>{recommendationReasons.interest}</Text>
                  </View>
                </View>
              </View>
            </View>
          )}

          {/* Other Similar Places */}
          <View style={styles.otherPlacesSection}>
            <Text style={styles.otherPlacesTitle}>
              Other {category} you picked
            </Text>
            {similarPlaces
              .filter(place => place.id !== recommendedPlace?.id)
              .map((place) => (
                <PlaceCard
                  key={place.id}
                  {...place}
                  onToggleCheckbox={() => onToggleCheckbox(place.id)}
                />
              ))}
          </View>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: "100%",
    backgroundColor: Color.colorWhite,
    marginBottom: 8,
  },
  header: {
    backgroundColor: "#f5f5f5",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: Border.br_10,
    marginHorizontal: 16,
    marginTop: 8,
  },
  headerContent: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4,
  },
  headerText: {
    flex: 1,
    fontSize: FontSize.fs_12,
    fontFamily: FontFamily.interMedium,
    fontWeight: "500",
    color: Color.colorBlack,
  },
  smartRecommend: {
    fontSize: FontSize.fs_12,
    fontFamily: FontFamily.interSemiBold,
    fontWeight: "600",
    color: "#ae3cff",
    marginTop: 4,
  },
  expandedContent: {
    paddingTop: 12,
  },
  recommendedSection: {
    marginBottom: 16,
  },
  reasonsContainer: {
    backgroundColor: Color.colorLightpink,
    borderRadius: Border.br_10,
    paddingVertical: 16,
    paddingHorizontal: 20,
    marginHorizontal: 16,
    marginTop: 8,
  },
  reasonsRow: {
    flexDirection: "row",
    justifyContent: "space-around",
    marginBottom: 12,
  },
  reasonItem: {
    alignItems: "center",
    flex: 1,
  },
  reasonLabel: {
    fontSize: FontSize.fs_10,
    fontFamily: FontFamily.interRegular,
    color: Color.colorWhite,
    marginBottom: 4,
  },
  reasonValue: {
    fontSize: FontSize.fs_18,
    fontFamily: FontFamily.interSemiBold,
    fontWeight: "600",
    color: Color.colorWhite,
  },
  otherPlacesSection: {
    paddingTop: 8,
  },
  otherPlacesTitle: {
    fontSize: FontSize.fs_12,
    fontFamily: FontFamily.interSemiBold,
    fontWeight: "600",
    color: Color.colorBlack,
    paddingHorizontal: 16,
    marginBottom: 8,
  },
});

export default SimilarPlacesSection;