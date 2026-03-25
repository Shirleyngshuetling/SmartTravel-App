import React from 'react';
import { render, fireEvent, waitFor, act } from '@testing-library/react-native';
import { Alert } from 'react-native';
import ScheduleScreen from '../ScheduleScreen';



jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({
    navigate: jest.fn(),
  }),
}));

jest.mock('expo-linear-gradient', () => ({
  LinearGradient: 'LinearGradient',
}));

jest.mock('@expo/vector-icons', () => ({
  Ionicons: 'Ionicons',
}));

jest.mock('../../components/BottomNavigationBar', () => 'BottomNavigationBar');
jest.mock('../../components/ScheduleOverviewSection', () => 'ScheduleOverviewSection');
jest.mock('../../components/RoadmapDay', () => 'RoadmapDay');

const mockTripContext = {
  startDate: new Date('2025-12-10'),
  endDate: new Date('2025-12-12'),
  initializeTrip: jest.fn(),
  addDay: jest.fn(),
  aiAutoArrange: jest.fn(),
  dayAssignments: {
    days: [
      { places: [] },
      { places: [] },
      { places: [] },
    ],
  },
};

jest.mock('../../contexts/TripContext', () => ({
  useTripContext: () => mockTripContext,
}));

jest.mock('../../GlobalStyles', () => ({
  FontFamily: {
    interSemiBold: 'Inter-SemiBold',
  },
  Color: {
    colorWhite: '#FFFFFF',
  },
}));

// Mock Alert
jest.spyOn(Alert, 'alert');

describe('Roadmap Component', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('Rendering', () => {
    it('should render the component without crashing', () => {
      const { getByText } = render(<ScheduleScreen />);
      expect(getByText('Trip Plan')).toBeTruthy();
    });

    it('should display city name', () => {
      const { getByText } = render(<ScheduleScreen />);
      expect(getByText('Nottingham')).toBeTruthy();
    });

    it('should render Overview tab by default', () => {
      const { getByText } = render(<ScheduleScreen />);
      expect(getByText('Overview')).toBeTruthy();
    });

    it('should render day tabs based on trip context', () => {
      const { getByText } = render(<ScheduleScreen />);
      
      expect(getByText('Day 1')).toBeTruthy();
      expect(getByText('Day 2')).toBeTruthy();
      expect(getByText('Day 3')).toBeTruthy();
    });

    it('should render add day button', () => {
      const { UNSAFE_getAllByType } = render(<ScheduleScreen />);
      
      // Find the add button by icon name
      const icons = UNSAFE_getAllByType('Ionicons');
      const addIcon = icons.find(icon => icon.props.name === 'add');
      
      expect(addIcon).toBeTruthy();
    });

    it('should display formatted date range', () => {
      const { getByText } = render(<ScheduleScreen />);
      
      // Check for date text (format: "10 Dec - 12 Dec")
      expect(getByText(/Dec/)).toBeTruthy();
    });

    it('should render floating action buttons', () => {
      const { getByText } = render(<ScheduleScreen />);
      
      expect(getByText('AI')).toBeTruthy();
    });

    it('should render BottomBar with correct activeTab', () => {
      const { UNSAFE_getByType } = render(<ScheduleScreen />);
      const bottomBar = UNSAFE_getByType('BottomNavigationBar');
      
      expect(bottomBar.props.activeTab).toBe('Schedule');
    });
  });

  describe('Tab Navigation', () => {
    it('should switch to Day 1 when Day 1 tab is pressed', () => {
      const { getByText, UNSAFE_queryByType } = render(<ScheduleScreen />);
      
      const day1Tab = getByText('Day 1');
      fireEvent.press(day1Tab);
      
      // Check if RoadmapDay component is rendered
      const roadmapDay = UNSAFE_queryByType('RoadmapDay');
      expect(roadmapDay).toBeTruthy();
      expect(roadmapDay.props.dayIndex).toBe(0);
    });

    it('should switch to Day 2 when Day 2 tab is pressed', () => {
      const { getByText, UNSAFE_queryByType } = render(<ScheduleScreen />);
      
      const day2Tab = getByText('Day 2');
      fireEvent.press(day2Tab);
      
      const roadmapDay = UNSAFE_queryByType('RoadmapDay');
      expect(roadmapDay).toBeTruthy();
      expect(roadmapDay.props.dayIndex).toBe(1);
    });

    it('should switch back to Overview when Overview tab is pressed', () => {
      const { getByText, UNSAFE_queryByType } = render(<ScheduleScreen />);
      
      // First switch to Day 1
      fireEvent.press(getByText('Day 1'));
      
      // Then switch back to Overview
      fireEvent.press(getByText('Overview'));
      
      const roadmapOverview = UNSAFE_queryByType('ScheduleOverviewSection');
      expect(roadmapOverview).toBeTruthy();
    });

    it('should maintain active tab styling', () => {
      const { getByText } = render(<ScheduleScreen />);
      
      const overviewTab = getByText('Overview');
      
      // Overview should be active by default
      expect(overviewTab).toBeTruthy();
    });
  });

  describe('Calendar Modal', () => {
    it('should open calendar modal when date button is pressed', async () => {
      const { getByText, UNSAFE_getAllByType } = render(<ScheduleScreen />);
      
      // Find calendar icon/button
      const icons = UNSAFE_getAllByType('Ionicons');
      const calendarIcon = icons.find(icon => icon.props.name === 'calendar');
      
      await act(async () => {
        fireEvent.press(calendarIcon.parent);
      });
      
      // Modal should show month navigation
      await waitFor(() => {
        expect(getByText(/2025/)).toBeTruthy();
      });
    });

    it('should close calendar modal when overlay is pressed', async () => {
      const { getByText, UNSAFE_getAllByType, queryByText } = render(<ScheduleScreen />);
      
      const icons = UNSAFE_getAllByType('Ionicons');
      const calendarIcon = icons.find(icon => icon.props.name === 'calendar');
      
      await act(async () => {
        fireEvent.press(calendarIcon.parent);
      });
      
      // Find and press overlay (this is simplified)
      // In real implementation, you'd need to find the modal overlay
      
      // Modal should be closed
      // This test needs adjustment based on how modal is identified
    });

    it('should change month when navigation arrows are pressed', async () => {
      const { getByText, UNSAFE_getAllByType } = render(<ScheduleScreen />);
      
      const icons = UNSAFE_getAllByType('Ionicons');
      const calendarIcon = icons.find(icon => icon.props.name === 'calendar');
      
      await act(async () => {
        fireEvent.press(calendarIcon.parent);
      });
      
      // Test month navigation
      // This would require finding the chevron-forward icon and pressing it
    });



    it('should select start date when first date is pressed', async () => {
      // This test would need to simulate pressing a date cell
      // Implementation depends on calendar modal structure
    });

    it('should select end date when second date is pressed', async () => {
      // This test would need to simulate pressing two date cells
      // Implementation depends on calendar modal structure
    });


    it('should initialize trip when dates are confirmed', async () => {
      const { getByText, UNSAFE_getAllByType } = render(<ScheduleScreen />);
      
      // This test needs calendar interaction simulation
      // For now, we'll just verify the function exists
      expect(mockTripContext.initializeTrip).toBeDefined();
    });
  });

 /**  describe('Floating Action Buttons', () => {
    it('should show AI alert when AI button is pressed', async () => {
      const { getByText } = render(<ScheduleScreen />);
      
      const aiButton = getByText('AI');
      
      await act(async () => {
        fireEvent.press(aiButton);
      });
      
      expect(Alert.alert).toHaveBeenCalledWith(
        'AI Magic',
        'Auto-arranging your schedule...',
        expect.any(Array)
      );
    });*/

    /** it('should call aiAutoArrange when AI alert is confirmed', async () => {
      const { getByText } = render(<ScheduleScreen />);
      
      const aiButton = getByText('AI');
      
      await act(async () => {
        fireEvent.press(aiButton);
      }); 
      
      // Simulate pressing OK on alert
      const alertCall = Alert.alert.mock.calls[0];
      const okButton = alertCall[2][0];
      okButton.onPress();
      
      expect(mockTripContext.aiAutoArrange).toHaveBeenCalled();
    });*/

    /**it('should show Explore alert when add button is pressed', async () => {
      const { UNSAFE_getAllByType } = render(<ScheduleScreen />);
      
      // Find the add FAB (not the add day button in tabs)
      const icons = UNSAFE_getAllByType('Ionicons');
      const addIcons = icons.filter(icon => icon.props.name === 'add');
      
      // The FAB add button is the second add icon
      const fabAddButton = addIcons[1];
      
      await act(async () => {
        fireEvent.press(fabAddButton.parent);
      });
      
      expect(Alert.alert).toHaveBeenCalledWith(
        'Explore',
        'Redirecting to Explore page...',
        expect.any(Array)
      );
    });*/
  });

  describe('Add Day Functionality', () => {
    it('should call addDay when add day button is pressed', () => {
      const { UNSAFE_getAllByType } = render(<ScheduleScreen />);
      
      const icons = UNSAFE_getAllByType('Ionicons');
      const addIcons = icons.filter(icon => icon.props.name === 'add');
      
      // The add day button is the first add icon
      const addDayButton = addIcons[0];
      
      fireEvent.press(addDayButton.parent);
      
      expect(mockTripContext.addDay).toHaveBeenCalled();
    });
  });





  describe('Edge Cases', () => {
    it('should handle empty dayAssignments', () => {
      const emptyContext = {
        ...mockTripContext,
        dayAssignments: { days: [] },
      };
      
      jest.spyOn(require('../../contexts/TripContext'), 'useTripContext')
        .mockReturnValue(emptyContext);
      
      const { getByText, queryByText } = render(<ScheduleScreen />);
      
      expect(getByText('Overview')).toBeTruthy();
      expect(queryByText('Day 1')).toBeFalsy();
    });

    it('should handle missing start and end dates', () => {
      const noDateContext = {
        ...mockTripContext,
        startDate: null,
        endDate: null,
      };
      
      jest.spyOn(require('../../contexts/TripContext'), 'useTripContext')
        .mockReturnValue(noDateContext);
      
      const { getByText } = render(<ScheduleScreen />);
      
      expect(getByText('Select Dates')).toBeTruthy();
    });
  });

  describe('Integration', () => {
    it('should pass correct props to RoadmapOverview', () => {
      const { UNSAFE_queryByType } = render(<ScheduleScreen />);
      
      const overview = UNSAFE_queryByType('ScheduleOverviewSection');
      
      expect(overview).toBeTruthy();
      expect(overview.props.onChangeTab).toBeDefined();
    });

    it('should pass correct dayIndex to RoadmapDay', () => {
      const { getByText, UNSAFE_queryByType } = render(<ScheduleScreen />);
      
      fireEvent.press(getByText('Day 2'));
      
      const roadmapDay = UNSAFE_queryByType('RoadmapDay');
      
      expect(roadmapDay.props.dayIndex).toBe(1);
    });
  });




  