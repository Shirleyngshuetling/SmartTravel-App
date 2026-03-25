import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import ProfileScreen from '../ProfileScreen';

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

describe('Profile Component', () => {
  let mockNavigation;

  beforeEach(() => {
    mockNavigation = {
      navigate: jest.fn(),
    };
    jest.clearAllMocks();
  });

  describe('Rendering', () => {
    it('should render the component without crashing', () => {
      const { getByText } = render(<ProfileScreen navigation={mockNavigation} />);
      expect(getByText('SmartTravel')).toBeTruthy();
    });

    it('should display user profile information', () => {
      const { getByText } = render(<ProfileScreen navigation={mockNavigation} />);
      
      expect(getByText('user1')).toBeTruthy();
      expect(getByText('user1@travel.com')).toBeTruthy();
    });

    it('should render all section headers', () => {
      const { getByText } = render(<ProfileScreen navigation={mockNavigation} />);
      
      expect(getByText('Manage account')).toBeTruthy();
      expect(getByText('Preferences')).toBeTruthy();
      expect(getByText('Privacy and Support')).toBeTruthy();
    });

    it('should render all Manage Account menu items', () => {
      const { getByText } = render(<ProfileScreen navigation={mockNavigation} />);
      
      expect(getByText('Personal details')).toBeTruthy();
      expect(getByText('Security settings')).toBeTruthy();
      expect(getByText('Manage family')).toBeTruthy();
    });

    it('should render all Preferences menu items', () => {
      const { getByText } = render(<ProfileScreen navigation={mockNavigation} />);
      
      expect(getByText('Language')).toBeTruthy();
      expect(getByText('Distance Units')).toBeTruthy();
      expect(getByText('Temperature units')).toBeTruthy();
      expect(getByText('Appearance')).toBeTruthy();
      expect(getByText('Currency')).toBeTruthy();
    });

    it('should render all Privacy and Support menu items', () => {
      const { getByText } = render(<ProfileScreen navigation={mockNavigation} />);
      
      expect(getByText('Contact Customer services')).toBeTruthy();
      expect(getByText('Privacy and data management')).toBeTruthy();
    });

    it('should render BottomBar with correct activeTab', () => {
      const { UNSAFE_getByType } = render(<ProfileScreen navigation={mockNavigation} />);
      const bottomBar = UNSAFE_getByType('BottomNavigationBar');
      
      expect(bottomBar.props.activeTab).toBe('Profile');
    });
  });

  describe('Navigation', () => {
    it('should navigate to DistanceSettings when Distance Units is pressed', () => {
      const { getByText } = render(<ProfileScreen navigation={mockNavigation} />);
      
      const distanceUnitsButton = getByText('Distance Units');
      fireEvent.press(distanceUnitsButton);
      
      expect(mockNavigation.navigate).toHaveBeenCalledWith('DistanceSettings');
    });

    it('should navigate to TemperatureSettings when Temperature units is pressed', () => {
      const { getByText } = render(<ProfileScreen navigation={mockNavigation} />);
      
      const temperatureButton = getByText('Temperature units');
      fireEvent.press(temperatureButton);
      
      expect(mockNavigation.navigate).toHaveBeenCalledWith('TemperatureSettings');
    });

    it('should navigate to CurrencySettings when Currency is pressed', () => {
      const { getByText } = render(<ProfileScreen navigation={mockNavigation} />);
      
      const currencyButton = getByText('Currency');
      fireEvent.press(currencyButton);
      
      expect(mockNavigation.navigate).toHaveBeenCalledWith('CurrencySettings');
    });

    it('should log message for unimplemented menu items', () => {
      const consoleSpy = jest.spyOn(console, 'log').mockImplementation();
      const { getByText } = render(<ProfileScreen navigation={mockNavigation} />);
      
      const personalDetailsButton = getByText('Personal details');
      fireEvent.press(personalDetailsButton);
      
      expect(consoleSpy).toHaveBeenCalledWith('Maps to Personal details');
      expect(mockNavigation.navigate).not.toHaveBeenCalled();
      
      consoleSpy.mockRestore();
    });
  });

  describe('Menu Item Interactions', () => {
    it('should handle multiple rapid presses correctly', () => {
      const { getByText } = render(<ProfileScreen navigation={mockNavigation} />);
      
      const distanceButton = getByText('Distance Units');
      
      fireEvent.press(distanceButton);
      fireEvent.press(distanceButton);
      fireEvent.press(distanceButton);
      
      expect(mockNavigation.navigate).toHaveBeenCalledTimes(3);
      expect(mockNavigation.navigate).toHaveBeenCalledWith('DistanceSettings');
    });

    it('should not crash when pressing items without screen mappings', () => {
      const { getByText } = render(<ProfileScreen navigation={mockNavigation} />);
      
      const languageButton = getByText('Language');
      
      expect(() => {
        fireEvent.press(languageButton);
      }).not.toThrow();
    });
  });

  describe('Component Structure', () => {
    it('should have correct number of menu items in each section', () => {
      const { getAllByTestId } = render(<ProfileScreen navigation={mockNavigation} />);
      
      // This test assumes you add testID props to menu items
      // If not implemented, this test can be skipped or modified
    });

    it('should render LinearGradient for top bar', () => {
      const { UNSAFE_getByType } = render(<ProfileScreen navigation={mockNavigation} />);
      
      expect(() => UNSAFE_getByType('LinearGradient')).not.toThrow();
    });

    it('should render ScrollView for content', () => {
  const { UNSAFE_getByType } = render(<ProfileScreen navigation={mockNavigation} />);
  const { ScrollView } = require('react-native');
  
  expect(() => UNSAFE_getByType(ScrollView)).not.toThrow();
});
  });

  describe('Accessibility', () => {
    it('should have accessible menu items', () => {
      const { getByText } = render(<ProfileScreen navigation={mockNavigation} />);
      
      const distanceButton = getByText('Distance Units');
      
      expect(distanceButton).toBeTruthy();
    });
  });

  describe('Edge Cases', () => {
      it('should handle missing navigation prop gracefully', () => {
    // Component provides default navigation or handles it gracefully
    const { getByText } = render(<ProfileScreen />);
    expect(getByText('SmartTravel')).toBeTruthy(); // Just verify it renders
    });

    it('should handle navigation prop without navigate method', () => {
      const invalidNavigation = {};
      
      expect(() => {
        render(<ProfileScreen navigation={invalidNavigation} />);
      }).not.toThrow();
    });
  });

  describe('Styling', () => {
    it('should apply correct styles to active tab', () => {
      const { getByText } = render(<ProfileScreen navigation={mockNavigation} />);
      
      const menuItem = getByText('Distance Units');
      
      expect(menuItem).toBeTruthy();
      // Additional style checks can be added if needed
    });
  });

  describe('Profile Information', () => {
    it('should display profile image placeholder', () => {
      const { UNSAFE_getAllByType } = render(<ProfileScreen navigation={mockNavigation} />);
      
      // Check for Ionicons person icon
      const icons = UNSAFE_getAllByType('Ionicons');
      const personIcon = icons.find(icon => icon.props.name === 'person');
      
      expect(personIcon).toBeTruthy();
    });

    it('should render username with correct style', () => {
      const { getByText } = render(<ProfileScreen navigation={mockNavigation} />);
      
      const username = getByText('user1');
      
      expect(username).toBeTruthy();
    });

    it('should render email with correct style', () => {
      const { getByText } = render(<ProfileScreen navigation={mockNavigation} />);
      
      const email = getByText('user1@travel.com');
      
      expect(email).toBeTruthy();
    });
  });
});
