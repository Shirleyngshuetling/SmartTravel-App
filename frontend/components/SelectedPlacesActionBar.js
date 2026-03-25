import * as React from "react";
import { Text, StyleSheet, View, Pressable } from "react-native";
import {
  FontFamily,
  Color,
} from "../GlobalStyles";
import { useTranslation } from "react-i18next";
/**
 * ArrangeBar component that shows when places are selected for arrangement
 * @component
 * @param {Object} props - Component props
 * @param {number} [props.selectedCount=0] - Number of selected places
 * @param {Function} props.onArrange - Callback function when arrange button is pressed
 * @returns {JSX.Element} Arrange bar UI or null if no places selected
 */
const SelectedPlacesActionBar = ({ selectedCount = 0, onArrange }) => {
  const { t } = useTranslation();
  if (selectedCount === 0) return null;
  
  return (
    <View style={styles.arrangeBar}>
      {/* Instruction text */}
      <Text style={styles.instructionText}>
        {t("selectPlacesAndSketchYourMap")}
      </Text>

      {/* Arrange button */}
      <Pressable
        style={styles.arrangeButton}
        onPress={onArrange}
      >
        <Text style={styles.buttonText}>
          {t("arrangeYourMap", { count: selectedCount })}
        </Text>
      </Pressable>

      {/* Bottom line separator */}
      <View style={styles.separatorLine} />
    </View>
  );
};

/**
 * Stylesheet for ArrangeBar component
 * @type {Object}
 */
const styles = StyleSheet.create({
  arrangeBar: {
    width: "100%",
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
    backgroundColor: Color.colorWhite,
  },
  instructionText: {
    fontSize: 12,
    fontFamily: FontFamily.interMedium,
    fontWeight: "500",
    color: Color.colorBlack,
    textAlign: "left",
    marginBottom: 10,
  },
  arrangeButton: {
    width: "100%",
    height: 44,
    backgroundColor: Color.colorLightpink,
    borderRadius: 22,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 8,
  },
  buttonText: {
    fontSize: 14,
    fontFamily: FontFamily.interSemiBold,
    fontWeight: "600",
    color: Color.colorLemonchiffon,
    textAlign: "center",
  },
  separatorLine: {
    width: "100%",
    height: 1,
    backgroundColor: Color.colorGainsboro,
  },
});

export default SelectedPlacesActionBar;