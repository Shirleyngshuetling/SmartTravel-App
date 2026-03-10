// Mock all expo modules globally
jest.mock('expo-font', () => ({
  useFonts: () => [true, null],
}));

jest.mock('expo-constants', () => ({
  default: {
    expoConfig: {
      extra: {
        backendUrl: 'http://localhost:5000',
        testModeFrontend: 'true',
      },
    },
  },
}));

jest.mock('expo-linear-gradient', () => ({
  LinearGradient: ({ children, ...props }) => {
    const { View } = require('react-native');
    return children;
  },
}));

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children, ...props }) => {
    const { View } = require('react-native');
    return children;
  },
}));

jest.mock('@expo/vector-icons', () => ({
  Ionicons: () => 'Icon',
}));