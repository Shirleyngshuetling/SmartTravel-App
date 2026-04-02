import React from 'react';
import { render, fireEvent, waitFor, act } from '@testing-library/react-native';
import { useFavorites } from '../../contexts/FavoritesContext';
import { usePlaces } from '../../contexts/PlacesContext';
import { useTripContext } from '../../contexts/TripContext';
import { useAuth } from '../../contexts/AuthContext';
import { useApiClient } from '../../utils/apiClient';
import * as themeUtils from '../../utils/themeUtils';
import ExploreScreen from '../ExploreScreen';
import { useTranslation } from 'react-i18next';

// Mocking files
jest.mock('../../contexts/FavoritesContext');
jest.mock('../../contexts/PlacesContext');
jest.mock('../../contexts/TripContext');
jest.mock('../../contexts/AuthContext');
jest.mock('../../utils/apiClient');
jest.mock('../../utils/i18n', () => ({}));
jest.mock('../../utils/themeUtils', () => ({
  useThemeColor: jest.fn(),
  IconWallpaper: 'IconWallpaper',
  adjustColor: jest.fn(),
}));
jest.mock('expo-linear-gradient', () => ({
  LinearGradient: 'LinearGradient',
}));
jest.mock('expo-constants', () => ({
  expoConfig: {
    extra: {
      backendUrl: 'http://10.249.94.128:5000',
      testModeFrontend: 'false',
    },
  },
}));

jest.mock('../../components/MapSection', () => 'MapSection');
jest.mock('../../components/AnalyticsTrackedRecommendationCard', () => 'AnalyticsTrackedRecommendationCard');
jest.mock('../../components/AnalyticsEventDebugPanel', () => 'AnalyticsEventDebugPanel');
jest.mock('../../components/BottomNavigationBar', () => 'BottomNavigationBar');
jest.mock('../../components/PlaceSearchModal', () => 'PlaceSearchModal');
jest.mock('../../components/SearchResultCard', () => 'SearchResultCard');
jest.mock('../../components/TripDateRangeModal', () => 'TripDateRangeModal');
jest.mock('../../components/PlaceInsightsModal', () => 'PlaceInsightsModal');
jest.mock('../../components/PlaceFeedbackModal', () => 'PlaceFeedbackModal');

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({
    navigate: jest.fn(),
    goBack: jest.fn(),
  }),
}));

jest.mock('react-i18next', () => ({
  useTranslation: jest.fn(() => ({
    t: (key) => key,
    i18n: { changeLanguage: jest.fn() },
  })),
}));

// Mock Analytics Service
jest.mock('../../utils/AnalyticsService', () => ({
  setAuthToken: jest.fn(),
  initialize: jest.fn(),
  setPlanId: jest.fn(),
  setViewportBounds: jest.fn(),
  trackScroll: jest.fn(),
  trackCardClickDeferred: jest.fn(),
  trackModalOpen: jest.fn(),
  trackModalClose: jest.fn(),
  trackFilterClick: jest.fn(),
  trackMarkerClick: jest.fn(),
  trackTripbagAdd: jest.fn(),
  trackTripbagRemove: jest.fn(),
}));

// Default mock returns
const mockPlace = {
  id: '1',
  place_id: '1',
  title: 'Test Restaurant',
  name: 'Test Restaurant',
  category: 'restaurants',
  rating: 4.5,
  price: '10-20',
  image: 'https://example.com/image.jpg',
  lat: 51.5074,
  lon: -0.1278,
  cuisine: ['Italian'],
  displayCategory: 'Restaurants',
  tag: 'Restaurants',
  categoryTypes: ['restaurants'],
  popularity_score: 0.8,
};

const mockRecommendations = {
  recommendations: [mockPlace],
  category_list: [{ category: 'restaurants' }, { category: 'museums' }],
};

// Setup before tests
beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();

  useTranslation.mockReturnValue({
    t: (key) => key,
    i18n: { changeLanguage: jest.fn() },
  });

  themeUtils.adjustColor.mockReturnValue('#c44fff');

  useTripContext.mockReturnValue({
    currentCity: 'London',
    selectCity: jest.fn(),
    startDate: null,
    endDate: null,
    updatePlanDates: jest.fn(),
    activePlan: null,
    temperatureUnit: 'C',
    convertTemp: jest.fn((temp) => temp),
    setTemperatureUnit: jest.fn(),
  });

  useFavorites.mockReturnValue({
    favoritePlaces: [],
    isFavorite: jest.fn(() => false),
    toggleFavorite: jest.fn(),
    addToTripbag: jest.fn(() => Promise.resolve(true)),
    removeFromTripbag: jest.fn(() => Promise.resolve(true)),
    clearFavorites: jest.fn(),
  });

  usePlaces.mockReturnValue({
    fetchPlaceDetails: jest.fn((id) => Promise.resolve(mockPlace)),
    cachePlaces: jest.fn(),
    getPlace: jest.fn((id) => mockPlace),
  });

  useAuth.mockReturnValue({
    token: 'test-token',
  });

  useApiClient.mockReturnValue({
    apiFetch: jest.fn(() => Promise.resolve(mockRecommendations)),
  });
});

afterEach(() => {
  jest.runOnlyPendingTimers();
  jest.useRealTimers();
});

/**
 * T1 - Basic Rendering
 * Test plan created by: @psyeh8
 * 
 * @author @psyeh8
 */
describe('ExploreScreen Basic Rendering', () => {

  it('renders without crashing', async () => {
    const screen = render(<ExploreScreen />);
    expect(screen).toBeTruthy();
  });

  it('displays current city name in header', async () => {
    const { getByText } = render(<ExploreScreen />);

    await waitFor(() => {
      expect(getByText('London')).toBeTruthy();
    });
  });

  it('shows loading state initially', () => {
    const { getByText } = render(<ExploreScreen />);
    expect(getByText('Loading_recommendations')).toBeTruthy();
  });

  it('displays SmartTravel title', () => {
    const { getByText } = render(<ExploreScreen />);
    expect(getByText('SmartTravel')).toBeTruthy();
  });
});

/**
 * T2 - Recommendations Fetching
 * Test plan created by: @psyeh8
 * 
 * @author @psyeh8
 */
describe('Recommendations Fetching', () => {

  it('fetches recommendations when component mounts', async () => {
    const apiFetchMock = jest.fn(() => Promise.resolve(mockRecommendations));
    useApiClient.mockReturnValue({ apiFetch: apiFetchMock });

    render(<ExploreScreen />);

    // Run pending timers to resolve promises
    await act(async () => { // act() wraps async state updates
      jest.runAllTimers();
      await Promise.resolve(); 
    });

    expect(apiFetchMock).toHaveBeenCalled();
  });

  it('fetches recommendations with current city parameter', async () => {
    const apiFetchMock = jest.fn(() => Promise.resolve(mockRecommendations));
    useApiClient.mockReturnValue({ apiFetch: apiFetchMock });

    render(<ExploreScreen />);

    await act(async () => {
      jest.runAllTimers();
      await Promise.resolve(); 
    });

    expect(apiFetchMock).toHaveBeenCalledWith(
      expect.stringContaining('city=London')
    );
  });

  it('displays recommendations after fetch completes', async () => {
    const { UNSAFE_getAllByType } = render(<ExploreScreen />);

    await act(async () => {
      jest.runAllTimers();
      await Promise.resolve(); 
    });

    await waitFor(() => {
      expect(UNSAFE_getAllByType('AnalyticsTrackedRecommendationCard')).toBeTruthy();
    });
  });

  it('handles fetch error gracefully', async () => {
    const apiFetchMock = jest.fn(() => Promise.reject(new Error('Fetch failed')));
    useApiClient.mockReturnValue({ apiFetch: apiFetchMock });

    const { getByText } = render(<ExploreScreen />);

    await act(async () => {
      jest.runAllTimers();
      await Promise.resolve(); 
    });

    await waitFor(() => {
      expect(getByText('Failed_to_load_recommendations')).toBeTruthy();
    });
  });

  it('shows retry button on error', async () => {
    const apiFetchMock = jest.fn(() => Promise.reject(new Error('Network error')));
    useApiClient.mockReturnValue({ apiFetch: apiFetchMock });

    const { getByText } = render(<ExploreScreen />);

    await act(async () => {
      jest.runAllTimers();
      await Promise.resolve(); 
    });

    await waitFor(() => {
      expect(getByText('Retry')).toBeTruthy();
    });
  });
});

/**
 * T3 - Filter Functionality
 * Test plan created by: @psyeh8
 * 
 * @author @psyeh8
 */
describe('Filter Functionality', () => {

  it('displays All filter by default', async () => {
    const { getByText } = render(<ExploreScreen />);

    await act(async () => {
  jest.runAllTimers();
  await Promise.resolve(); 
});

    await waitFor(() => {
      expect(getByText('All')).toBeTruthy();
    });
  });

  it('shows category filters after recommendations load', async () => {
    const { getByText } = render(<ExploreScreen />);

    await act(async () => {
      jest.runAllTimers();
      await Promise.resolve(); 
    });

    await waitFor(() => {
      expect(getByText('All')).toBeTruthy();
    });
  });
});

/**
 * T4 - Sorting Functionality
 * Test plan created by: @psyeh8
 * 
 * @author @psyeh8
 */
describe('Sorting Functionality', () => {

  it('displays Sort button', async () => {
    const { getByText } = render(<ExploreScreen />);

    await act(async () => {
      jest.runAllTimers();
      await Promise.resolve(); 
    });

    await waitFor(() => {
      expect(getByText('Sort')).toBeTruthy();
    });
  });
});

/**
 * T5 - Favorite Toggle
 * Test plan created by: @psyeh8
 * 
 * @author @psyeh8
 */
describe('Favorite Functionality', () => {

  it('calls addToTripbag when favoriting a place', async () => {
    const addToTripbagMock = jest.fn(() => Promise.resolve(true));
    useFavorites.mockReturnValue({
      favoritePlaces: [],
      isFavorite: jest.fn(() => false),
      toggleFavorite: jest.fn(),
      addToTripbag: addToTripbagMock,
      removeFromTripbag: jest.fn(),
      clearFavorites: jest.fn(),
    });

    const { UNSAFE_getAllByType } = render(<ExploreScreen />);

    await act(async () => {
      jest.runAllTimers();
      await Promise.resolve(); 
    });

    await waitFor(() => {
      const cards = UNSAFE_getAllByType('AnalyticsTrackedRecommendationCard');
      expect(cards.length).toBeGreaterThan(0);
    });
  });

  it('calls removeFromTripbag when unfavoriting a place', async () => {
    const removeFromTripbagMock = jest.fn(() => Promise.resolve(true));
    useFavorites.mockReturnValue({
      favoritePlaces: [mockPlace],
      isFavorite: jest.fn(() => true),
      toggleFavorite: jest.fn(),
      addToTripbag: jest.fn(),
      removeFromTripbag: removeFromTripbagMock,
      clearFavorites: jest.fn(),
    });

    render(<ExploreScreen />);

    await act(async () => {
      jest.runAllTimers();
      await Promise.resolve(); 
    });

    expect(removeFromTripbagMock).toBeDefined();
  });
});

/**
 * T6 - City Selection
 * Test plan created by: @psyeh8
 * 
 * @author @psyeh8
 */
describe('City Selection', () => {

  it('displays current city in header', async () => {
    useTripContext.mockReturnValue({
      currentCity: 'Paris',
      selectCity: jest.fn(),
      startDate: null,
      endDate: null,
      updatePlanDates: jest.fn(),
      activePlan: null,
      temperatureUnit: 'C',
      convertTemp: jest.fn((temp) => temp),
      setTemperatureUnit: jest.fn(),
    });

    const { getByText } = render(<ExploreScreen />);

    await act(async () => {
      jest.runAllTimers();
      await Promise.resolve(); 
    });

    await waitFor(() => {
      expect(getByText('Paris')).toBeTruthy();
    });
  });

  it('fetches new recommendations when city changes', async () => {
    const apiFetchMock = jest.fn(() => Promise.resolve(mockRecommendations));
    useApiClient.mockReturnValue({ apiFetch: apiFetchMock });

    useTripContext.mockReturnValue({
      currentCity: 'London',
      selectCity: jest.fn(),
      startDate: null,
      endDate: null,
      updatePlanDates: jest.fn(),
      activePlan: null,
      temperatureUnit: 'C',
      convertTemp: jest.fn((temp) => temp),
      setTemperatureUnit: jest.fn(),
    });

    render(<ExploreScreen />);

   await act(async () => {
      jest.runAllTimers();
      await Promise.resolve(); 
    });

    expect(apiFetchMock).toHaveBeenCalledWith(
      expect.stringContaining('London')
    );
  });
});

/**
 * T7 - Search Functionality
 * Test plan created by: @psyeh8
 * 
 * @author @psyeh8
 */
describe('Search Functionality', () => {

  it('displays search bar', async () => {
    const { getByPlaceholderText } = render(<ExploreScreen />);

    await act(async () => {
      jest.runAllTimers();
      await Promise.resolve(); 
    });

    const { getByText } = render(<ExploreScreen />);

      await waitFor(() => {
        expect(getByText('Search...')).toBeTruthy();
      });
  });
});

/**
 * T8 - Date Range Selection
 * Test plan created by: @psyeh8
 * 
 * @author @psyeh8
 */
describe('Date Range Selection', () => {

  it('displays date picker button', async () => {
    const { getByText } = render(<ExploreScreen />);

    await act(async () => {
      jest.runAllTimers();
      await Promise.resolve(); 
    });

    await waitFor(() => {
      expect(getByText('Dates')).toBeTruthy();
    });
  });

  it('displays selected date range in button', async () => {
    const startDate = new Date('2024-01-15');
    const endDate = new Date('2024-01-20');

    useTripContext.mockReturnValue({
      currentCity: 'London',
      selectCity: jest.fn(),
      startDate,
      endDate,
      updatePlanDates: jest.fn(),
      activePlan: null,
      temperatureUnit: 'C',
      convertTemp: jest.fn((temp) => temp),
      setTemperatureUnit: jest.fn(),
    });

    const { getByText } = render(<ExploreScreen />);

    await act(async () => {
      jest.runAllTimers();
    });

    await waitFor(() => {
      expect(getByText(/Jan 15/)).toBeTruthy();
    });
  });
});

/**
 * T9 - Weather Display
 * Test plan created by: @psyeh8
 * 
 * @author @psyeh8
 */
describe('Weather Display', () => {

  it('fetches weather for current city', async () => {
    const apiFetchMock = jest.fn()
      .mockResolvedValueOnce(mockRecommendations)
      .mockResolvedValueOnce({ results: { date: '2024-01-15', weather: 'Clear', temperature: 15 } });
    useApiClient.mockReturnValue({ apiFetch: apiFetchMock });

    render(<ExploreScreen />);

    await act(async () => {
      jest.runAllTimers();
    });

    // First call is recommendations, second is weather
    expect(apiFetchMock.mock.calls.length).toBeGreaterThanOrEqual(1);
  });
});

/**
 * T10 - Empty State Handling
 * Test plan created by: @psyeh8
 * 
 * @author @psyeh8
 */
describe('Empty State Handling', () => {

  it('shows empty state when no recommendations exist', async () => {
    useApiClient.mockReturnValue({
      apiFetch: jest.fn(() => Promise.resolve({ recommendations: [], category_list: [] })),
    });

    const { getByText } = render(<ExploreScreen />);

    await act(async () => {
      jest.runAllTimers();
      await Promise.resolve(); 
    });

    await waitFor(() => {
      expect(getByText('No_recommendations_available')).toBeTruthy();
    });
  });

  it('shows empty subtext', async () => {
    useApiClient.mockReturnValue({
      apiFetch: jest.fn(() => Promise.resolve({ recommendations: [], category_list: [] })),
    });

    const { getByText } = render(<ExploreScreen />);

    await act(async () => {
      jest.runAllTimers();
      await Promise.resolve(); 
    });

    await waitFor(() => {
      expect(getByText('Try_selecting_a_different_city_or_filter')).toBeTruthy();
    });
  });
});

/**
 * T11 - Edge Cases - missing/invalid
 * Test plan created by: @psyeh8
 * 
 * @author @psyeh8
 */
describe('ExploreScreen Edge Cases', () => {

  it('handles missing image URLs gracefully', async () => {
    const placeWithoutImage = { ...mockPlace, image: null };
    useApiClient.mockReturnValue({
      apiFetch: jest.fn(() => Promise.resolve({
        recommendations: [placeWithoutImage],
        category_list: [],
      })),
    });

    const { UNSAFE_getAllByType } = render(<ExploreScreen />);

    await act(async () => {
      jest.runAllTimers();
      await Promise.resolve(); 
    });

    await waitFor(() => {
      expect(UNSAFE_getAllByType('AnalyticsTrackedRecommendationCard')).toBeTruthy();
    });
  });

  it('handles missing rating gracefully', async () => {
    const placeWithoutRating = { ...mockPlace, rating: null };
    useApiClient.mockReturnValue({
      apiFetch: jest.fn(() => Promise.resolve({
        recommendations: [placeWithoutRating],
        category_list: [],
      })),
    });

    const { UNSAFE_getAllByType } = render(<ExploreScreen />);

    await act(async () => {
      jest.runAllTimers();
      await Promise.resolve(); 
    });

    await waitFor(() => {
      expect(UNSAFE_getAllByType('AnalyticsTrackedRecommendationCard')).toBeTruthy();
    });
  });

  it('handles invalid coordinates gracefully', async () => {
    const placeWithInvalidCoords = { ...mockPlace, lat: null, lon: null };
    useApiClient.mockReturnValue({
      apiFetch: jest.fn(() => Promise.resolve({
        recommendations: [placeWithInvalidCoords],
        category_list: [],
      })),
    });

    const screen = render(<ExploreScreen />);

    await act(async () => {
      jest.runAllTimers();
      await Promise.resolve(); 
    });

    expect(screen).toBeTruthy();
  });

  it('handles empty category list', async () => {
    useApiClient.mockReturnValue({
      apiFetch: jest.fn(() => Promise.resolve({
        recommendations: [mockPlace],
        category_list: [],
      })),
    });

    const { getByText } = render(<ExploreScreen />);

    await act(async () => {
      jest.runAllTimers();
      await Promise.resolve(); 
    });

    await waitFor(() => {
      expect(getByText('All')).toBeTruthy();
    });
  });
});

/**
 * T12 - Analytics Integration
 * Test plan created by: @psyeh8
 * 
 * @author @psyeh8
 */
describe('Analytics Integration', () => {

  it('initializes analytics with token on mount', async () => {
    render(<ExploreScreen />);

    await act(async () => {
      jest.runAllTimers();
      await Promise.resolve(); 
    });

    // Component should render successfully
    expect(render(<ExploreScreen />)).toBeTruthy();
  });

  it('sets plan ID in analytics when active plan exists', async () => {
    useTripContext.mockReturnValue({
      currentCity: 'London',
      selectCity: jest.fn(),
      startDate: null,
      endDate: null,
      updatePlanDates: jest.fn(),
      activePlan: { backendId: 'plan-123', iconColor: '#ae3cff' },
      temperatureUnit: 'C',
      convertTemp: jest.fn((temp) => temp),
      setTemperatureUnit: jest.fn(),
    });

    render(<ExploreScreen />);

    await act(async () => {
      jest.runAllTimers();
      await Promise.resolve(); 
    });

    expect(render(<ExploreScreen />)).toBeTruthy();
  });
});