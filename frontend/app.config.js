import dotenv from 'dotenv';
import path from 'path';

// Load .env from project root (one level up from frontend folder)
dotenv.config({ path: path.resolve(__dirname, '../.env') });

export default {
  expo: {
    name: "SmartTravel",
    slug: "smart-travel-app",
    version: "1.0.0",
    orientation: "portrait",
    icon: "./assets/icon.png",
    userInterfaceStyle: "light",
    splash: {
      image: "./assets/splash.png",
      resizeMode: "contain",
      backgroundColor: "#ffffff"
    },
    updates: {
      fallbackToCacheTimeout: 0
    },
    assetBundlePatterns: [
      "**/*"
    ],
    ios: {
      supportsTablet: true,
      bundleIdentifier: "com.smarttravel.app"
    },
    android: {
      adaptiveIcon: {
        foregroundImage: "./assets/adaptive-icon.png",
        backgroundColor: "#FFFFFF"
      },
      package: "com.smarttravel.app"
    },
    web: {
      favicon: "./assets/favicon.png"
    },
    plugins: [
      "expo-font"
    ],
    extra: {
      backendUrl: process.env.BACKEND_URL || 'http://10.249.82.158:5000',
      mlServiceUrl: process.env.ML_SERVICE_URL || 'http://localhost:8000',
      testModeFrontend: process.env.TEST_MODE_FRONTEND || 'false',
      openRouteServiceKey: process.env.OPENROUTESERVICE_API_KEY || '',
    }
  }
};
