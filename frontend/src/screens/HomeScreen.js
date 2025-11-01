import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet } from "react-native";
import { API_URL } from "./src/utils/config";

export default function HomeScreen() {
  const [message, setMessage] = useState("Loading...");

  useEffect(() => {
    fetch(`${API_URL}/`)
      .then((res) => res.text())
      .then(setMessage)
      .catch((err) => setMessage("Error: " + err.message));
  }, []);

  return (
    <View style={styles.container}>
      <Text style={styles.text}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: "center", alignItems: "center" },
  text: { fontSize: 18 }
});
