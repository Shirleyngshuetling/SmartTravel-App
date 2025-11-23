import * as React from "react";
import { Text, StyleSheet, View, Pressable } from "react-native";
import {
  FontFamily,
  Color,
} from "../GlobalStyles";

const ArrangeBar = ({ selectedCount = 0, onArrange }) => {
  if (selectedCount === 0) return null;
  
  return (
    <View style={styles.arrangeBar}>
      {/* Instruction text */}
      <Text style={styles.instructionText}>
        Select places and Sketch your map!
      </Text>

      {/* Arrange button */}
      <Pressable
        style={styles.arrangeButton}
        onPress={onArrange}
      >
        <Text style={styles.buttonText}>
          Arrange your map ({selectedCount} place{selectedCount !== 1 ? 's' : ''})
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

export default ArrangeBar;