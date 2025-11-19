import * as React from "react";
import { Text, StyleSheet, View, Pressable } from "react-native";
import {
  FontFamily,
  FontSize,
  Width,
  Padding,
  Height,
  Color,
  Gap,
} from "../GlobalStyles";

const ArrangeBar = ({ selectedCount = 2, onArrange }) => {
  return (
    <View style={styles.arrangeBar}>
      {/* Instruction text - now smaller (12px -> matching filter size) */}
      <Text style={styles.instructionText}>
        Select places and Sketch your map !
      </Text>

      {/* Arrange button */}
      <Pressable
        style={styles.arrangeButton}
        onPress={onArrange || (() => {
          // Navigate to Roadmap screen
          console.log("Navigate to Roadmap");
        })}
      >
        <Text style={styles.buttonText}>
          Arrange your map ({selectedCount} places)
        </Text>
      </Pressable>

      {/* Bottom line separator */}
      <View style={styles.separatorLine} />
    </View>
  );
};

const styles = StyleSheet.create({
  arrangeBar: {
    width: "100%",
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
    backgroundColor: Color.colorWhite,
  },
  instructionText: {
    fontSize: 12,  // Changed from 12.4 to 12 to match filter tabs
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
    fontSize: 14,  // Changed from 12.4 to 14 to match previous instruction text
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

export default ArrangeBar;