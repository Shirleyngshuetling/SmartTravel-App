import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import ProfileScreen from '../ProfileScreen';

const mockApiFetch = jest.fn();
const mockFetchUserPlans = jest.fn();
const mockResetTripContext = jest.fn();
const mockClearFavorites = jest.fn();
const mockClearCache = jest.fn();
const mockLoadPlanCompletion = jest.fn();
const mockLogout = jest.fn();
const mockShutdown = jest.fn().mockResolvedValue(undefined);
const mockSetAuthToken = jest.fn();

// Mock dependencies
jest.mock('expo-linear-gradient', () => ({
  LinearGradient: 'LinearGradient',
}));

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));

jest.mock('@expo/vector-icons', () => ({
  Ionicons: 'Ionicons',
}));

jest.mock('../../components/BottomNavigationBar', () => 'BottomNavigationBar');

jest.mock('../../GlobalStyles', () => ({
  FontFamily: {
    interSemiBold: 'Inter-SemiBold',
    interRegular: 'Inter-Regular',
    interMedium: 'Inter-Medium',
  },
  Color: {
    colorPlum: '#8B5A8B',
    colorWhite: '#FFFFFF',
    colorBlack: '#000000',
  },
}));

jest.mock('../TripListScreen', () => ({
  categorizePlans: () => ({ past: [], current: [], future: [] }),
}));

jest.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { user_id: 42, username: 'user1', email: 'user1@travel.com' },
    isLoading: false,
    logout: mockLogout,
  }),
}));

jest.mock('../../utils/apiClient', () => ({
  useApiClient: () => ({
    apiFetch: mockApiFetch,
  }),
}));

jest.mock('../../contexts/TripContext', () => ({
  useTripContext: () => ({
    savedPlans: [],
    fetchUserPlans: mockFetchUserPlans,
    resetTripContext: mockResetTripContext,
  }),
}));

jest.mock('../../contexts/FavoritesContext', () => ({
  useFavorites: () => ({
    clearFavorites: mockClearFavorites,
  }),
}));

jest.mock('../../contexts/PlacesContext', () => ({
  usePlaces: () => ({
    clearCache: mockClearCache,
  }),
}));

jest.mock('../../contexts/VisitContext', () => ({
  useVisit: () => ({
    completedPlanIds: {},
    loadPlanCompletion: mockLoadPlanCompletion,
  }),
}));

jest.mock('../../utils/AnalyticsService', () => ({
  __esModule: true,
  default: {
    shutdown: mockShutdown,
    setAuthToken: mockSetAuthToken,
  },
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key, fallback) => {
      const map = {
        manage_account: 'Manage account',
        preferences: 'Preferences',
        privacy_and_support: 'Privacy and Support',
        personal_details: 'Personal details',
        security_settings: 'Security settings',
        language: 'Language',
        distance_units: 'Distance Units',
        temperature_units: 'Temperature units',
        currency: 'Currency',
        contact_customer_services: 'Contact Customer services',
        privacy_and_data_management: 'Privacy and data management',
      };
      return fallback || map[key] || key;
    },
  }),
}));

describe('Profile Component', () => {
  let mockNavigation;

  beforeEach(() => {
    mockNavigation = {
      navigate: jest.fn(),
      reset: jest.fn(),
    };

    mockApiFetch.mockResolvedValue({ image_data: null });
    jest.clearAllMocks();
  });

  it('renders key profile UI and user info', () => {
    const { getByText } = render(<ProfileScreen navigation={mockNavigation} />);

    expect(getByText('SmartTravel')).toBeTruthy();
    expect(getByText('user1')).toBeTruthy();
    expect(getByText('user1@travel.com')).toBeTruthy();
  });

  it('renders section headings and menu items', () => {
    const { getByText } = render(<ProfileScreen navigation={mockNavigation} />);

    expect(getByText('Manage account')).toBeTruthy();
    expect(getByText('Preferences')).toBeTruthy();
    expect(getByText('Privacy and Support')).toBeTruthy();

    expect(getByText('Personal details')).toBeTruthy();
    expect(getByText('Security settings')).toBeTruthy();
    expect(getByText('Language')).toBeTruthy();
    expect(getByText('Distance Units')).toBeTruthy();
    expect(getByText('Temperature units')).toBeTruthy();
    expect(getByText('Currency')).toBeTruthy();
    expect(getByText('Contact Customer services')).toBeTruthy();
    expect(getByText('Privacy and data management')).toBeTruthy();
  });

  it('renders BottomNavigationBar with Profile active tab', () => {
    const { UNSAFE_getByType } = render(<ProfileScreen navigation={mockNavigation} />);
    const bottomBar = UNSAFE_getByType('BottomNavigationBar');
    expect(bottomBar.props.activeTab).toBe('Profile');
  });

  it('loads plans and profile image on mount', async () => {
    render(<ProfileScreen navigation={mockNavigation} />);

    expect(mockFetchUserPlans).toHaveBeenCalledTimes(1);

    await waitFor(() => {
      expect(mockApiFetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/profile-image/get/42')
      );
    });
  });

  it('navigates to distance settings', () => {
    const { getByText } = render(<ProfileScreen navigation={mockNavigation} />);

    fireEvent.press(getByText('Distance Units'));
    expect(mockNavigation.navigate).toHaveBeenCalledWith('DistanceSettings');
  });

  it('navigates to temperature settings', () => {
    const { getByText } = render(<ProfileScreen navigation={mockNavigation} />);

    fireEvent.press(getByText('Temperature units'));
    expect(mockNavigation.navigate).toHaveBeenCalledWith('TemperatureSettings');
  });

  it('navigates to currency settings', () => {
    const { getByText } = render(<ProfileScreen navigation={mockNavigation} />);

    fireEvent.press(getByText('Currency'));
    expect(mockNavigation.navigate).toHaveBeenCalledWith('CurrencySettings');
  });

  it('navigates to personal settings with callback payload', () => {
    const { getByText } = render(<ProfileScreen navigation={mockNavigation} />);

    fireEvent.press(getByText('Personal details'));
    expect(mockNavigation.navigate).toHaveBeenCalledWith(
      'PersonalSettings',
      expect.objectContaining({
        userId: 42,
        onPhotoUpdate: expect.any(Function),
      })
    );
  });
});
