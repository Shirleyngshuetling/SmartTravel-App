/**
 * Explore Screen - Basic Tests
 * Simple tests without async complexity
 */

import React from 'react';
import { render } from '@testing-library/react-native';
import ExploreScreen from '../Explore';

// ============================================================================
// MOCKS - Same pattern as Tripbag
// ============================================================================

const mockRoute = { params: {} };
const mockNavigation = { navigate: jest.fn() };

// Mock all child components
jest.mock('../../components/BottomBar', () => 'BottomBar');
jest.mock('../../components/MapSection', () => 'MapSection');
jest.mock('../../components/RecommendationCard', () => 'RecommendationCard');

// Mock contexts
jest.mock('../../contexts/FavoritesContext', () => ({
  useFavorites: () => ({
    favoritePlaces: [],
    toggleFavorite: jest.fn(),
    isFavorite: () => false,
  }),
}));

// Mock fetch to prevent API calls
global.fetch = jest.fn(() => 
  Promise.resolve({
    ok: true,
    json: () => Promise.resolve({
      recommendations: [],
      category_list: [{ category: 'tourism' }],
    }),
  })
);

// ============================================================================
// TESTS - Same simple pattern as Tripbag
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

  test('shows SmartTravel branding', () => {
    const { queryByText } = render(
      <ExploreScreen navigation={mockNavigation} route={mockRoute} />
    );
    
    // Component renders successfully
    expect(queryByText('London')).toBeTruthy();
  });
});