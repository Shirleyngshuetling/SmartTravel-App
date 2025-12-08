import * as React from "react";
import { StyleSheet, View, Pressable, Text } from "react-native";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import {
  Color,
  FontFamily,
} from "../GlobalStyles";

const PlaceCard = ({
  name,
  image,
  category,
  status,
  closeTime,
  price,
  checked,
  onToggleCheckbox,
}) => {
  return (
    <View style={styles.cardWrapper}>
      <View style={styles.card}>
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

        <View style={styles.contentContainer}>
          <View style={styles.infoSection}>
            

          </View>

          <View style={styles.buttonContainer}>
              <Text style={styles.deleteButtonText}>Delete</Text>
            </Pressable>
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
  },
  imageContainer: {
    overflow: "hidden",
    position: "relative",
    marginRight: 12,
  },
  image: {
    width: "100%",
    height: "100%",
  },
  checkboxContainer: {
    position: "absolute",
  },
  contentContainer: {
    flex: 1,
    justifyContent: "space-between",
  },
  infoSection: {
    flex: 1,
  },
  name: {
    fontFamily: FontFamily.interSemiBold,
    fontWeight: "600",
    color: Color.colorBlack,
    marginBottom: 4,
  },
  },
    fontFamily: FontFamily.interRegular,
  },
  },
    fontFamily: FontFamily.interMedium,
    marginBottom: 4,
  },
  },
    fontFamily: FontFamily.interRegular,
  },
  buttonContainer: {
    flexDirection: "row",
  },
  button: {
    justifyContent: "center",
    alignItems: "center",
  },
  deleteButton: {
  },
  deleteButtonText: {
    fontFamily: FontFamily.interRegular,
  },
  seeMoreButton: {
  },
  seeMoreButtonText: {
    fontFamily: FontFamily.interRegular,
  },
});

export default PlaceCard;