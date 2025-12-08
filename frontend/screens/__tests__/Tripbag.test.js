import React from 'react';
import { render } from '@testing-library/react-native';
import Tripbag from '../Tripbag';

// Mocks are handled in expoSetup.js
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn() }),
}));
jest.mock('../../components/BottomBar', () => 'BottomBar');
jest.mock('../../components/PlaceCard', () => 'PlaceCard');
jest.mock('../../components/SimilarPlacesSection', () => 'SimilarPlacesSection');
jest.mock('../../contexts/FavoritesContext', () => ({
  useFavorites: () => ({
    favoritePlaces: [],
    toggleFavorite: jest.fn(),
  }),
}));
jest.mock('../../contexts/TripContext', () => ({
  useTripContext: () => ({
    addPlaceToTrip: jest.fn(),
  }),
}));

describe('Tripbag - Basic Tests', () => {
  test('renders without crashing', () => {
    const { getByText } = render(<Tripbag />);
    expect(getByText('SmartTravel')).toBeTruthy();
  });

  test('shows empty state when no favorites', () => {
    const { getByText } = render(<Tripbag />);
    // Fix: Use the actual text from the component
    expect(getByText(/Your Tripbag is empty/i)).toBeTruthy();
    expect(getByText(/Go to Explore to add some places/i)).toBeTruthy();
  });

  test('displays search input', () => {
    const { getByPlaceholderText } = render(<Tripbag />);
    // Filter tabs are hidden when empty, but search is always there
    expect(getByPlaceholderText('Make your final decision')).toBeTruthy();
  });
});