import * as React from "react";
import { StyleSheet, View, Pressable, Text } from "react-native";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import {
  Padding,
  Color,
  Border,
  Height,
  FontFamily,
  FontSize,
  Width,
  Gap,
} from "../GlobalStyles";

const PlaceCard = ({
  name,
  image,
  category,
  estimatedTime,
  status,
  closeTime,
  purchase,
  price,
  preferences,
  checked,
  onToggleCheckbox,
}) => {
  return (
    <View style={styles.cardWrapper}>
      <View style={styles.card}>
        {/* Image and Checkbox Container */}
        <View style={styles.imageContainer}>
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
        </View>

        {/* Content Container */}
        <View style={styles.contentContainer}>
          <View style={styles.infoSection}>
            {/* Name */}
            <Text style={styles.name}>{name}</Text>

            {/* Category and Time Info */}
            <Text style={styles.category}>{category}</Text>
            <Text style={styles.estimatedTime}>{estimatedTime}</Text>
            
            {/* Status */}
            <Text style={styles.status}>
              <Text style={styles.openText}>{status}</Text>
              <Text style={styles.closeText}> · Closes {closeTime}</Text>
            </Text>

            {/* Purchase Info (if exists) */}
            {purchase && (
              <Text style={styles.purchase}>{purchase}</Text>
            )}

            {/* Price */}
            <Text style={styles.price}>{price}</Text>

            {/* Preferences */}
            <Text style={styles.preferences}>{preferences}</Text>
          </View>

          {/* Action Buttons */}
          <View style={styles.buttonContainer}>
            <Pressable style={[styles.button, styles.deleteButton]}>
              <Text style={styles.deleteButtonText}>Delete</Text>
            </Pressable>
            <Pressable style={[styles.button, styles.shareButton]}>
              <Text style={styles.shareButtonText}>Share</Text>
            </Pressable>
            <Pressable style={[styles.button, styles.seeMoreButton]}>
              <Text style={styles.seeMoreButtonText}>See more like this</Text>
            </Pressable>
          </View>
        </View>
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
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: "#f8f8f8",
    borderRadius: Border.br_10,
    borderWidth: 0,
    borderColor: "#e0e0e0",
  },
  imageContainer: {
    width: 154,
    height: 136,
    borderRadius: Border.br_4_1,
    overflow: "hidden",
    position: "relative",
    marginRight: 12,
  },
  image: {
    width: "100%",
    height: "100%",
    borderRadius: Border.br_4_1,
  },
  checkboxContainer: {
    position: "absolute",
    top: 8,
    left: 8,
    width: 24,
    height: 24,
    backgroundColor: "rgba(255, 255, 255, 0.7)",
    borderRadius: 6,
    justifyContent: "center",
    alignItems: "center",
    overflow: "hidden",
    transform: [{ scale: 0.85 }],
  },
  contentContainer: {
    flex: 1,
    justifyContent: "space-between",
  },
  infoSection: {
    flex: 1,
  },
  name: {
    fontSize: FontSize.fs_12,
    fontFamily: FontFamily.interSemiBold,
    fontWeight: "600",
    color: Color.colorBlack,
    marginBottom: 4,
  },
  category: {
    fontSize: FontSize.fs_8,
    fontFamily: FontFamily.interRegular,
    color: Color.colorBlack,
    marginBottom: 2,
  },
  estimatedTime: {
    fontSize: FontSize.fs_8,
    fontFamily: FontFamily.interRegular,
    color: Color.colorBlack,
    marginBottom: 2,
  },
  status: {
    fontSize: FontSize.fs_8,
    fontFamily: FontFamily.interRegular,
    marginBottom: 4,
  },
  openText: {
    color: Color.colorGreen,
  },
  closeText: {
    color: Color.colorBlack,
  },
  purchase: {
    fontSize: FontSize.fs_10,
    fontFamily: FontFamily.interMedium,
    fontWeight: "500",
    color: Color.colorBlack,
    marginBottom: 4,
  },
  price: {
    fontSize: FontSize.fs_18,
    fontFamily: FontFamily.interSemiBold,
    fontWeight: "600",
    color: Color.colorBlack,
    marginBottom: 6,
  },
  preferences: {
    fontSize: FontSize.fs_6,
    fontFamily: FontFamily.interRegular,
    color: Color.colorDimgray100,
    marginBottom: 8,
  },
  buttonContainer: {
    flexDirection: "row",
    gap: Gap.gap_5,
    //flexWrap: "wrap",
  },
  button: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: Border.br_10_3,
    borderWidth: 0.3,
    borderStyle: "solid",
    justifyContent: "center",
    alignItems: "center",
  },
  deleteButton: {
    borderColor: Color.colorGray200,
    backgroundColor: Color.colorWhite,
  },
  deleteButtonText: {
    fontSize: FontSize.fs_8_2,
    fontFamily: FontFamily.interRegular,
    color: Color.colorGray200,
  },
  shareButton: {
    borderColor: Color.colorBlack,
    backgroundColor: Color.colorWhite,
  },
  shareButtonText: {
    fontSize: FontSize.fs_8_2,
    fontFamily: FontFamily.interRegular,
    color: Color.colorBlack,
  },
  seeMoreButton: {
    borderColor: Color.colorGray200,
    backgroundColor: Color.colorWhite,
    flexShrink: 1,
  },
  seeMoreButtonText: {
    fontSize: FontSize.fs_8_2,
    fontFamily: FontFamily.interRegular,
    color: Color.colorGray200,
  },
});

export default PlaceCard;