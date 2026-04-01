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
    icon: "./appPhoto/V1_logo.png",
    userInterfaceStyle: "light",
    splash: {
      image: "./appPhoto/V1_logo.png",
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
        foregroundImage: "./appPhoto/V1_logo_adaptive.JPG",
        backgroundColor: "#FFFFFF"
      },
      package: "com.smarttravel.app",
      permissions: [
        "ACCESS_COARSE_LOCATION",
        "ACCESS_FINE_LOCATION",
        "INTERNET"
      ],
      config: {
        googleMaps: {
          apiKey: process.env.GOOGLE_MAPS_ANDROID_API_KEY || ""
        }
      },
      usesCleartextTraffic: true // Allow HTTP requests (needed for tile servers)
    },
    web: {
      favicon: "./appPhoto/V1_logo.png"
    },
    plugins: [
      "expo-font"
    ],
    extra: {
      backendUrl: process.env.BACKEND_URL || 'http://10.249.82.158:5000',
      mlServiceUrl: process.env.ML_SERVICE_URL || 'http://localhost:8000',
      testModeFrontend: process.env.TEST_MODE_FRONTEND || 'false',
      openRouteServiceKey: process.env.OPENROUTESERVICE_API_KEY || '',
      // Tile server URL - for production use a commercial provider or self-hosted tiles
      // Options: Mapbox, Maptiler, Thunderforest, or self-hosted OSM tiles
      // OSM volunteer tiles should only be used for development/testing
      tileServerUrl: process.env.TILE_SERVER_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    }
  }
};
