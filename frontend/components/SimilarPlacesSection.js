import * as React from "react";
import { useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import PlaceCard from "./PlaceCard";
import {
  Color,
  Border,
  FontFamily,
  FontSize,
} from "../GlobalStyles";

const SimilarPlacesSection = ({
  category,
  recommendedPlace,
  similarPlaces,
  onToggleCheckbox,
}) => {

  const recommendationReasons = {
  };

  return (
    <View style={styles.container}>
      <Pressable
        style={styles.header}
      >
        <View style={styles.headerContent}>
          <Text style={styles.headerText}>
            We find some similar {category} you picked!
          </Text>
          <Ionicons
            name={isExpanded ? "chevron-up" : "chevron-down"}
            color={Color.colorBlack}
          />
        </View>
        <Text style={styles.smartRecommend}>Smart Recommend</Text>
      </Pressable>

      {isExpanded && (
        <View style={styles.expandedContent}>
          {recommendedPlace && (
            <View style={styles.recommendedSection}>
              <PlaceCard
                {...recommendedPlace}
                onToggleCheckbox={() => onToggleCheckbox(recommendedPlace.id)}
              />
              
              <View style={styles.reasonsContainer}>
                  </View>
                  </View>
                </View>
                  </View>
              </View>
            </View>
          )}

          <View style={styles.otherPlacesSection}>
            <Text style={styles.otherPlacesTitle}>
            </Text>
            {similarPlaces
              .filter(place => place.id !== recommendedPlace?.id)
              .map((place) => (
                <PlaceCard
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
  },
  header: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: Border.br_10,
    marginHorizontal: 16,
  },
  headerContent: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  headerText: {
    flex: 1,
    fontSize: FontSize.fs_12,
    fontFamily: FontFamily.interMedium,
    fontWeight: "500",
    color: Color.colorBlack,
  },
  smartRecommend: {
    fontFamily: FontFamily.interSemiBold,
    color: "#ae3cff",
  },
  expandedContent: {
  },
  recommendedSection: {
  },
  reasonsContainer: {
    marginHorizontal: 16,
    marginTop: 8,
  },
    flexDirection: "row",
  },
    flex: 1,
  },
    marginBottom: 4,
  },
    fontFamily: FontFamily.interSemiBold,
  },
  otherPlacesSection: {
  },
  otherPlacesTitle: {
    fontFamily: FontFamily.interSemiBold,
    paddingHorizontal: 16,
    marginBottom: 8,
  },
});

export default SimilarPlacesSection;