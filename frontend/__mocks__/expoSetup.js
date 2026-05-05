// Mock all expo modules globally
jest.mock('expo-font', () => ({
  useFonts: () => [true, null],
}));

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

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

jest.mock('expo-device', () => ({
  osName: 'iOS',
  osVersion: '17.0',
  modelName: 'Jest Simulator',
  brand: 'Apple',
  manufacturer: 'Apple',
  deviceType: 1,
  isDevice: false,
}));

jest.mock('expo-image-picker', () => ({
  requestMediaLibraryPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  launchImageLibraryAsync: jest.fn(async () => ({ canceled: true, assets: [] })),
  MediaTypeOptions: {
    Images: 'Images',
  },
}));

jest.mock('expo-calendar', () => ({
  EntityTypes: {
    EVENT: 'event',
  },
  CalendarAccessLevel: {
    OWNER: 'owner',
  },
  getCalendarsAsync: jest.fn(async () => []),
  getSourcesAsync: jest.fn(async () => []),
  getDefaultCalendarAsync: jest.fn(async () => null),
  createCalendarAsync: jest.fn(async () => 'mock-calendar-id'),
  requestCalendarPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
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