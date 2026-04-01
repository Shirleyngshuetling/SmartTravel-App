import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';

import { useFavorites } from '../../contexts/FavoritesContext';
import { usePlaces } from '../../contexts/PlacesContext';
import { useTripContext } from '../../contexts/TripContext';
import * as themeUtils from '../../utils/themeUtils';
import TripbagScreen from '../TripbagScreen';
import { useTranslation } from 'react-i18next';

// Mocking files
jest.mock('../../contexts/FavoritesContext');
jest.mock('../../contexts/PlacesContext');
jest.mock('../../contexts/TripContext');
jest.mock('../../utils/i18n', () => ({}));
jest.mock('../../utils/themeUtils', () => ({
  useThemeColor: jest.fn(),
  IconWallpaper: 'IconWallpaper', 
  adjustColor: jest.fn(),         
}));
jest.mock('expo-linear-gradient', () => ({
  LinearGradient: 'LinearGradient',
}));

jest.mock('../../components/TripbagPlaceCard', () => 'TripbagPlaceCard');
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

useTripContext.mockReturnValue({
  currentCity: 'London',
  currentCityId: 'london-123',
  activePlan: null,
});

useFavorites.mockReturnValue({
  favoritePlaces: [],
  fetchTripbagByCity: jest.fn(),
  removeFromTripbag: jest.fn(),
});

usePlaces.mockReturnValue({
  getPlace: jest.fn(),
});

//Some default values to mock
const defaultTranslation = { t: (key) => key };
const defaultTheme = { primary: '#000', light: '#fff' };
const defaultTrip = {
  currentCity: 'London',
  currentCityId: 'london-123',
  activePlan: null,
};



const mockFavorites = (places = []) => {
  useFavorites.mockReturnValue({
    favoritePlaces: places,
    fetchTripbagByCity: jest.fn(),
    removeFromTripbag: jest.fn(),
  });
};

const mockPlacesContext = (places) => {
  usePlaces.mockReturnValue({
    getPlace: (id) => {
      const place = places.find(p => p.place_id === id);
      return place ? { ...place, tags: [place.tag] } : {};
    },
  });
};

// SetUp before the tests just to use defaults
beforeEach(() => {
  jest.clearAllMocks();

  useTranslation.mockReturnValue({
    t: (key) => key,
    i18n: { changeLanguage: jest.fn() },
  });

  themeUtils.useThemeColor.mockImplementation(() => ({
    primary: '#000',
    light: '#fff',
    plan: null,
  }));

  useTripContext.mockReturnValue({
    currentCity: 'London',
    currentCityId: 'london-123',
    activePlan: null,
  });
});

/**
 * T1 - Basic Rendering
 * Test plan created by: @psyeh8
 * 
 * @author @psyeh8
 */
describe('Basic Rendering', () => {

  it('renders without crashing', () => {
    mockFavorites([]);
    mockPlacesContext([]);

    const screen = render(<TripbagScreen />);
    expect(screen).toBeTruthy();
  });

  it('shows empty state when no places exist', () => {
    mockFavorites([]);
    mockPlacesContext([]);

    const { getByText } = render(<TripbagScreen />);

    expect(getByText('Your_Tripbag_is_empty')).toBeTruthy();
    expect(getByText('Go_to_Explore_to_add_some_places')).toBeTruthy();
  });

  it('displays current city in header', () => {
    mockFavorites([]);
    mockPlacesContext([]);

    const { getByText } = render(<TripbagScreen />);
    expect(getByText('London')).toBeTruthy();
  });
});

/**
 * T2 - Tripbag filtering
 * Test plan created by: @psyeh8
 * 
 * @author @psyeh8
 */
describe('Filtering', () => {

  const places = [
    { place_id: '1', title: 'Burger', tag: 'restaurants' },
    { place_id: '2', title: 'Museum', tag: 'museums' },
  ];

  it('shows all places by default', () => {
    mockFavorites(places);
    mockPlacesContext(places);

    const { UNSAFE_getAllByType } = render(<TripbagScreen />); //found this in other test files for frontend -> apparently in react-testing-library, the prefix UNSAFE_ is a bit of a warning sign. It works, but it's "unsafe" as it relies on internal component types rather than how a user actually interacting with the screen.

    expect(UNSAFE_getAllByType('TripbagPlaceCard')).toHaveLength(2);
  });

  it('filters places when category is selected', async () => {
    mockFavorites(places);
    mockPlacesContext(places);

    const { getByText, UNSAFE_getAllByType } = render(<TripbagScreen />);

    fireEvent.press(getByText('Restaurants'));

    await waitFor(() => {
      expect(UNSAFE_getAllByType('TripbagPlaceCard')).toHaveLength(1);
    });
  });
});

/**
 * T3 - Tripbag Search
 * Test plan created by: @psyeh8
 * 
 * @author @psyeh8
 */
describe('Search', () => {

  const places = [
    { place_id: '1', title: 'Pizza', cuisine: ['Italian'], tag: 'restaurants' },
    { place_id: '2', title: 'Sushi', cuisine: ['Japanese'], tag: 'restaurants' },
  ];

  it('filters by name', async () => {
    mockFavorites(places);
    mockPlacesContext(places);

    const { getByPlaceholderText, UNSAFE_getAllByType } = render(<TripbagScreen />);

    fireEvent.changeText(getByPlaceholderText('Search your saved places'), 'Pizza');

    await waitFor(() => {
      expect(UNSAFE_getAllByType('TripbagPlaceCard')).toHaveLength(1);
    });
  });

  it('filters by cuisine', async () => {
    mockFavorites(places);
    mockPlacesContext(places);

    const { getByPlaceholderText, UNSAFE_getAllByType } = render(<TripbagScreen />);

    fireEvent.changeText(getByPlaceholderText('Search your saved places'), 'Japanese');

    await waitFor(() => {
      expect(UNSAFE_getAllByType('TripbagPlaceCard')).toHaveLength(1);
    });
  });
});

/**
 * T4 - Fetch Logic
 * Test plan created by: @psyeh8
 * 
 * @author @psyeh8
 */
describe('Fetching', () => {

  it('fetches using currentCityId', async () => {
    const fetchMock = jest.fn();

    useTripContext.mockReturnValue({
      currentCity: 'London',
      currentCityId: 'london-123',
      activePlan: null,
    });

    useFavorites.mockReturnValue({
      favoritePlaces: [],
      fetchTripbagByCity: fetchMock,
      removeFromTripbag: jest.fn(),
    });

    usePlaces.mockReturnValue({ getPlace: jest.fn() });

    render(<TripbagScreen />);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith('london-123');
    });
  });

});

/**
 * T5 - Edge Cases
 * Test plan created by: @psyeh8
 * 
 * @author @psyeh8
 */
describe('Tripbag Edge Cases', () => {

  it('handles missing image', () => {
    const places = [{ place_id: '1', title: 'No Image', tag: 'restaurants' }];

    mockFavorites(places);
    mockPlacesContext(places);

    const { UNSAFE_getByType } = render(<TripbagScreen />);
    expect(UNSAFE_getByType('TripbagPlaceCard')).toBeTruthy();
  });

  it('handles case-insensitive search', async () => {
    const places = [{ place_id: '1', title: 'FRENCH BISTRO', tag: 'restaurants' }];

    mockFavorites(places);
    mockPlacesContext(places);

    const { getByPlaceholderText, UNSAFE_getAllByType } = render(<TripbagScreen />);

    fireEvent.changeText(getByPlaceholderText('Search your saved places'), 'french');

    await waitFor(() => {
      expect(UNSAFE_getAllByType('TripbagPlaceCard')).toHaveLength(1);
    });
  });
});

/**
 * T6 - Translations
 * Test plan created by: @psyeh8
 * 
 * @author @psyeh8
 */
describe('Tripbag Translations', () => {

  it('uses translated text', () => {
    mockFavorites([]);
    mockPlacesContext([]);
  
    const { getByText } = render(<TripbagScreen />);
    expect(getByText('Your_Tripbag_is_empty')).toBeTruthy();
  });

  it('handles custom translation', () => {
    useTranslation.mockReturnValue({
      t: (key) => key === 'Your_Tripbag_is_empty' ? 'Empty!' : key,
      i18n: { changeLanguage: jest.fn() },
    });
    mockFavorites([]);
    mockPlacesContext([]);

    const { getByText } = render(<TripbagScreen />);
    expect(getByText('Empty!')).toBeTruthy();
  });

});
