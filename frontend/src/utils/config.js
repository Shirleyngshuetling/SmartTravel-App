import { Platform } from "react-native";

// 🧠 Detect correct IP depending on platform
let baseIP;

// For Android emulator
if (Platform.OS === "android") {
  baseIP = "10.0.2.2";
}
// For iOS simulator
else if (Platform.OS === "ios") {
  baseIP = "localhost";
}
// For physical device (replace with your machine's local IP)
else {
  baseIP = "192.168.1.100"; // 👉 replace with your computer’s IP
}

export const API_URL = `http://${baseIP}:5000`;   // backend Node API
export const ML_URL = `http://${baseIP}:8000`;    // ML service FastAPI
