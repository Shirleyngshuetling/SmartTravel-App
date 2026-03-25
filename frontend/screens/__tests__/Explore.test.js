/**
 * Explore Screen - Basic Tests
 * Tests after fixing useEffect dependency arrays
 */

import React from 'react';
import { render } from '@testing-library/react-native';
import ExploreScreen from '../ExploreScreen';

// ============================================================================
// MOCKS
// ============================================================================

const mockRoute = { params: {} };
const mockNavigation = { navigate: jest.fn() };

// Mock all child components
jest.mock('../../components/BottomNavigationBar', () => 'BottomNavigationBar');
jest.mock('../../components/MapSection', () => 'MapSection');
jest.mock('../../components/ExploreRecommendationCard', () => 'ExploreRecommendationCard');

// Mock contexts - return stable references
const mockToggleFavorite = jest.fn();
const mockIsFavorite = jest.fn(() => false);
const mockFavoritePlaces = []; // Stable empty array

jest.mock('../../contexts/FavoritesContext', () => ({
  useFavorites: () => ({
    favoritePlaces: mockFavoritePlaces, // Use stable reference
    toggleFavorite: mockToggleFavorite,
    isFavorite: mockIsFavorite,
  }),
}));

// Mock fetch - return resolved promise immediately
global.fetch = jest.fn(() =>
  Promise.resolve({
    ok: true,
    json: () => Promise.resolve({
      recommendations: [],
      category_list: [
        { category: 'tourism' },
        { category: 'restaurants' },
      ],
    }),
  })
);

// ============================================================================
// TESTS
// ============================================================================

describe('Explore - Basic Tests', () => {
  
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('renders without crashing', () => {
    const { getByText } = render(
      <ExploreScreen navigation={mockNavigation} route={mockRoute} />
    );
    
    expect(getByText('London')).toBeTruthy();
  });

  test('displays city name', () => {
    const { getByText } = render(
      <ExploreScreen navigation={mockNavigation} route={mockRoute} />
    );
    
    expect(getByText('London')).toBeTruthy();
  });



  test('displays All filter by default', () => {
    const { getByText } = render(
      <ExploreScreen navigation={mockNavigation} route={mockRoute} />
    );
    
    expect(getByText('All')).toBeTruthy();
  });

  test('renders BottomBar component', () => {
    const { UNSAFE_getByType } = render(
      <ExploreScreen navigation={mockNavigation} route={mockRoute} />
    );
    
    expect(UNSAFE_getByType('BottomNavigationBar')).toBeTruthy();
  });

  test('handles navigation prop', () => {
    const { getByText } = render(
      <ExploreScreen navigation={mockNavigation} route={mockRoute} />
    );
    
    // Should render successfully with navigation
    expect(getByText('London')).toBeTruthy();
  });

  test('handles empty route params', () => {
    const { getByText } = render(
      <ExploreScreen navigation={mockNavigation} route={{ params: {} }} />
    );
    
    expect(getByText('London')).toBeTruthy();
  });
});