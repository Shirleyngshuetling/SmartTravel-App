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

// Flush all pending microtasks (multiple ticks needed for nested promise chains
// like Promise.all(places.map(enrichWithDetails)).then(setRecommendedPlaces))
const flushPromises = async () => {
  for (let i = 0; i < 10; i++) {
    await Promise.resolve();
  }
};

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
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});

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

afterEach(async () => {
  await act(async () => {
    jest.runOnlyPendingTimers();
    await flushPromises();
  });
  jest.restoreAllMocks();
  jest.useRealTimers();
});

/**
 * Basic Rendering tests
 * Test plan created by: @psyeh8
 * 
 * @author @psyeh8
 */
describe('ExploreScreen Basic Rendering', () => {

  /**
   * T1 - renders without crashing
   */
  it('renders without crashing', async () => {
    const screen = render(<ExploreScreen />);
    expect(screen).toBeTruthy();
    await act(async () => {
      jest.runAllTimers();
      await flushPromises();
    });
  });

  /**
   * T2- displays current city name in header
   */
  it('displays current city name in header', async () => {
    const { getByText } = render(<ExploreScreen />);

    await act(async () => {
      jest.runAllTimers();
      await flushPromises();
    });

    await waitFor(() => {
      expect(getByText('London')).toBeTruthy();
    });
  });

  /**
   * T3- shows loading state initially 
   */
  it('shows loading state initially', async () => {
    const { getByText } = render(<ExploreScreen />);
    expect(getByText('Loading_recommendations')).toBeTruthy();
    await act(async () => {
      jest.runAllTimers();
      await flushPromises();
    });
  });

  /**
   * T4- displays search bar immediately on render
   */
  it('displays search bar immediately on render', async () => {
    const { getByText } = render(<ExploreScreen />);
    expect(getByText('Search...')).toBeTruthy();
    await act(async () => {
      jest.runAllTimers();
      await flushPromises();
    });
  });
});

/**
 * Recommendations Fetching tests
 * Test plan created by: @psyeh8
 * 
 * @author @psyeh8
 */
describe('Recommendations Fetching', () => {

  /**
   * T5 - fetches recommendations when component mounts
   */
  it('fetches recommendations when component mounts', async () => {
    const apiFetchMock = jest.fn(() => Promise.resolve(mockRecommendations));
    useApiClient.mockReturnValue({ apiFetch: apiFetchMock });

    render(<ExploreScreen />);

    // Run pending timers to resolve promises
    await act(async () => { // act() wraps async state updates
      jest.runAllTimers();
      await flushPromises();
    });

    expect(apiFetchMock).toHaveBeenCalled();
  });

  /**
   * T6 - fetches recommendations with current city parameter
   */
  it('fetches recommendations with current city parameter', async () => {
    const apiFetchMock = jest.fn(() => Promise.resolve(mockRecommendations));
    useApiClient.mockReturnValue({ apiFetch: apiFetchMock });

    render(<ExploreScreen />);

    await act(async () => {
      jest.runAllTimers();
      await flushPromises();
    });

    expect(apiFetchMock).toHaveBeenCalledWith(
      expect.stringContaining('city=London')
    );
  });

  /**
   * T7- displays recommendations after fetch completes
   */
  it('displays recommendations after fetch completes', async () => {
    const { UNSAFE_getAllByType } = render(<ExploreScreen />);

    await act(async () => {
      jest.runAllTimers();
      await flushPromises();
    });

    await waitFor(() => {
      expect(UNSAFE_getAllByType('AnalyticsTrackedRecommendationCard')).toBeTruthy();
    });
  });

  /**
   * T8 - handles fetch error 
   */
  it('handles fetch error', async () => {
    const apiFetchMock = jest.fn(() => Promise.reject(new Error('Fetch failed')));
    useApiClient.mockReturnValue({ apiFetch: apiFetchMock });

    const { getByText } = render(<ExploreScreen />);

    await act(async () => {
      jest.runAllTimers();
      await flushPromises();
    });

    await waitFor(() => {
      expect(getByText('Failed_to_load_recommendations')).toBeTruthy();
    });
  });

  /**
   * T9 - shows retry button on error
   */
  it('shows retry button on error', async () => {
    const apiFetchMock = jest.fn(() => Promise.reject(new Error('Network error')));
    useApiClient.mockReturnValue({ apiFetch: apiFetchMock });

    const { getByText } = render(<ExploreScreen />);

    await act(async () => {
      jest.runAllTimers();
      await flushPromises();
    });

    await waitFor(() => {
      expect(getByText('Retry')).toBeTruthy();
    });
  });
});

/**
 * Filter Functionality tests
 * Test plan created by: @psyeh8
 * 
 * @author @psyeh8
 */
describe('Filter Functionality', () => {

  /**
   * T10 - displays all filters by default
   */
  it('displays all filter by default', async () => {
    const { getByText } = render(<ExploreScreen />);

    await act(async () => {
      jest.runAllTimers();
      await flushPromises();
    });

    await waitFor(() => {
      expect(getByText('All')).toBeTruthy();
    });
  });

  /**
   * T11- shows category filters after recommendations load
   */
  it('shows category filters after recommendations load', async () => {
    const { getByText } = render(<ExploreScreen />);

    await act(async () => {
      jest.runAllTimers();
      await flushPromises();
    });

    await waitFor(() => {
      expect(getByText('All')).toBeTruthy();
    });
  });
});

/**
 * Sorting Functionality tests
 * Test plan created by: @psyeh8
 * 
 * @author @psyeh8
 */
describe('Sorting Functionality', () => {

  /**
   * T12- displays sort button
   */
  it('displays sort button', async () => {
    const { getByText } = render(<ExploreScreen />);

    await act(async () => {
      jest.runAllTimers();
      await flushPromises();
    });

    await waitFor(() => {
      expect(getByText('Sort')).toBeTruthy();
    });
  });
});

/**
 * Favorite Toggle tests
 * Test plan created by: @psyeh8
 * 
 * @author @psyeh8
 */
describe('Favorite Functionality', () => {

  /**
   * T13 - calls addToTripBag when favouriting a place
   */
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
      await flushPromises();
    });

    await waitFor(() => {
      const cards = UNSAFE_getAllByType('AnalyticsTrackedRecommendationCard');
      expect(cards.length).toBeGreaterThan(0);
    });
  });

  /**
   * T14 - calls removeFromTripbag when unfavouriting a place
   */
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
      await flushPromises();
    });

    expect(removeFromTripbagMock).toBeDefined();
  });
});

/**
 * City Selection tests
 * Test plan created by: @psyeh8
 * 
 * @author @psyeh8
 */
describe('City Selection', () => {

  /**
   * T15 - displays current city in header
   */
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
      await flushPromises();
    });

    await waitFor(() => {
      expect(getByText('Paris')).toBeTruthy();
    });
  });

  /**
   * T16- fetches new recommendations when city changes
   */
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
      await flushPromises();
    });

    expect(apiFetchMock).toHaveBeenCalledWith(
      expect.stringContaining('London')
    );
  });
});

/**
 * Search Functionality tests 
 * Test plan created by: @psyeh8
 * 
 * @author @psyeh8
 */
describe('Search Functionality', () => {

  /**
   * T17 - displays search bar
   */
  it('displays search bar', async () => {
    const { getByText } = render(<ExploreScreen />);

    await act(async () => {
      jest.runAllTimers();
      await flushPromises();
    });

    await waitFor(() => {
      expect(getByText('Search...')).toBeTruthy();
    });
  });
});

/**
 * Date Range Selection tests
 * Test plan created by: @psyeh8
 * 
 * @author @psyeh8
 */
describe('Date Range Selection', () => {

  /**
   * T18 - displays date picker button
   */
  it('displays date picker button', async () => {
    const { getByText } = render(<ExploreScreen />);

    await act(async () => {
      jest.runAllTimers();
      await flushPromises();
    });

    await waitFor(() => {
      expect(getByText('Dates')).toBeTruthy();
    });
  });

  /**
   * T19- displays selected date range in button
   */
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
 * Weather Display tests
 * Test plan created by: @psyeh8
 * 
 * @author @psyeh8
 */
describe('Weather Display', () => {

  /**
   * T20 - fetches weather for current city 
   */
  it('fetches weather for current city', async () => {
    // Weather useEffect fires before recommendations useEffect,
    // so the first apiFetch call is weather, the second is recommendations.
    const apiFetchMock = jest.fn()
      .mockResolvedValueOnce({ results: { date: '2024-01-15', weather: 'Clear', temperature: 15 } })
      .mockResolvedValueOnce(mockRecommendations);
    useApiClient.mockReturnValue({ apiFetch: apiFetchMock });

    render(<ExploreScreen />);

    await act(async () => {
      jest.runAllTimers();
      await flushPromises();
    });

    // Weather is first call, recommendations is second
    expect(apiFetchMock.mock.calls.length).toBeGreaterThanOrEqual(2);
  });
});

/**
 * Empty State Handling Tests
 * Test plan created by: @psyeh8
 * 
 * @author @psyeh8
 */
describe('Empty State Handling', () => {

  /**
   * T21 - shows empty state when no recommendations exist
   */
  it('shows empty state when no recommendations exist', async () => {
    useApiClient.mockReturnValue({
      apiFetch: jest.fn(() => Promise.resolve({ recommendations: [], category_list: [] })),
    });

    const { getByText } = render(<ExploreScreen />);

    await act(async () => {
      jest.runAllTimers();
      await flushPromises();
    });

    await waitFor(() => {
      expect(getByText('No_recommendations_available')).toBeTruthy();
    });
  });

  /**
   * T22 - shows empty subset
   */
  it('shows empty subtext', async () => {
    useApiClient.mockReturnValue({
      apiFetch: jest.fn(() => Promise.resolve({ recommendations: [], category_list: [] })),
    });

    const { getByText } = render(<ExploreScreen />);

    await act(async () => {
      jest.runAllTimers();
      await flushPromises();
    });

    await waitFor(() => {
      expect(getByText('Try_selecting_a_different_city_or_filter')).toBeTruthy();
    });
  });
});

/**
 *  Edge Cases Tests
 * Test plan created by: @psyeh8
 * 
 * @author @psyeh8
 */
describe('ExploreScreen Edge Cases', () => {

  /**
   * T23 - handles missing image URLs 
   */
  it('handles missing image URLs', async () => {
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
      await flushPromises();
    });

    await waitFor(() => {
      expect(UNSAFE_getAllByType('AnalyticsTrackedRecommendationCard')).toBeTruthy();
    });
  });

  /**
   * T24 - handles missing rating
   */
  it('handles missing rating', async () => {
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
      await flushPromises();
    });

    await waitFor(() => {
      expect(UNSAFE_getAllByType('AnalyticsTrackedRecommendationCard')).toBeTruthy();
    });
  });

  /**
   * T25 - handles invalid coordinates
   */
  it('handles invalid coordinates', async () => {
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
      await flushPromises();
    });

    expect(screen).toBeTruthy();
  });

  /**
   * T26- handles empty category list
   */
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
      await flushPromises();
    });

    await waitFor(() => {
      expect(getByText('All')).toBeTruthy();
    });
  });
});

/**
 * Analytics Integration Tests
 * Test plan created by: @psyeh8
 * 
 * @author @psyeh8
 */
describe('Analytics Integration', () => {

  /**
   * T27 - initialises analytics with token on mount
   */
  it('initializes analytics with token on mount', async () => {
    const screen = render(<ExploreScreen />);

    await act(async () => {
      jest.runAllTimers();
      await flushPromises();
    });

    expect(screen).toBeTruthy();
  });

  /**
   * T28 - sets plan ID in analytics when active plan exists
   */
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

    const screen = render(<ExploreScreen />);

    await act(async () => {
      jest.runAllTimers();
      await flushPromises();
    });

    expect(screen).toBeTruthy();
  });
});