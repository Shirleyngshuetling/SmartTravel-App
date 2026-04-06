import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { TouchableOpacity, View } from 'react-native';
import ScheduleScreen from '../ScheduleScreen';

const mockNavigation = {
  navigate: jest.fn(),
};

const mockTripContext = {
  startDate: new Date('2025-12-10'),
  endDate: new Date('2025-12-12'),
  updatePlanDates: jest.fn(),
  addDay: jest.fn().mockResolvedValue(undefined),
  aiAutoArrange: jest.fn(),
  dayAssignments: {
    days: [[], [], []],
    unscheduled: [],
  },
  loadPlanSchedule: jest.fn(),
  getActivePlanName: jest.fn(() => 'My Test Plan'),
  currentCity: 'Nottingham',
  activePlan: {
    id: 'plan-local-1',
    city: 'Nottingham',
    iconColor: '#ae3cff',
  },
  fetchPlanDetails: jest.fn(),
  fetchUserPlans: jest.fn(),
  savedPlans: [],
  isLoadingPlans: false,
  switchToPlan: jest.fn(),
  saveStatus: 'saved',
  retrySave: jest.fn(),
  addPlaceToTrip: jest.fn(),
  movePlace: jest.fn(),
};

const mockVisitContext = {
  isVisitActive: false,
  visitedPlaceIds: {},
  completedDays: {},
  loadVisitData: jest.fn(),
  loadPlanCompletion: jest.fn(),
  isPlanCompleted: jest.fn(() => false),
  isPaused: false,
  endTrip: jest.fn(),
  reopenPlan: jest.fn(),
};

const mockFetchTripbagByCity = jest.fn();

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => mockNavigation,
  useRoute: () => ({ params: {} }),
}));

jest.mock('expo-linear-gradient', () => ({
  LinearGradient: 'LinearGradient',
}));

jest.mock('@expo/vector-icons', () => ({
  Ionicons: 'Ionicons',
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key, fallback) => {
      const labels = {
        days: 'Days',
        tripbag_nav: 'Tripbag',
      };
      return fallback || labels[key] || key;
    },
  }),
}));

jest.mock('../../contexts/TripContext', () => ({
  useTripContext: () => mockTripContext,
}));

jest.mock('../../contexts/VisitContext', () => ({
  useVisit: () => mockVisitContext,
}));

jest.mock('../../contexts/FavoritesContext', () => ({
  useFavorites: () => ({
    favoritePlaces: [],
    fetchTripbagByCity: mockFetchTripbagByCity,
    isLoading: false,
  }),
}));

jest.mock('../../contexts/PlacesContext', () => ({
  usePlaces: () => ({
    getPlace: jest.fn(() => null),
  }),
}));

jest.mock('../../components/BottomNavigationBar', () => 'BottomNavigationBar');
jest.mock('../../components/ScheduleOverviewSection', () => 'ScheduleOverviewSection');
jest.mock('../../components/RoadmapDay', () => 'RoadmapDay');
jest.mock('../../components/MapSection', () => 'MapSection');
jest.mock('../../components/SaveStatusIndicator', () => 'SaveStatusIndicator');
jest.mock('../../components/ItineraryCalendarExportModal', () => 'ItineraryCalendarExportModal');

jest.mock('../../utils/AnalyticsService', () => ({
  __esModule: true,
  default: {
    trackRoadmapOpen: jest.fn(),
    trackRoadmapClose: jest.fn(),
    trackItineraryAdd: jest.fn(),
    trackAiSortUsed: jest.fn(),
  },
}));

jest.mock('../../utils/themeUtils', () => ({
  adjustColor: (value) => value,
  IconWallpaper: () => null,
  DEFAULT_THEME_COLOR: '#ae3cff',
}));

describe('Roadmap Component', () => {
  const triggerPageLayout = (screen) => {
    const layoutTarget = screen
      .UNSAFE_getAllByType(View)
      .find((node) => typeof node.props.onLayout === 'function');

    fireEvent(layoutTarget, 'layout', {
      nativeEvent: {
        layout: {
          width: 390,
          height: 700,
        },
      },
    });
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders key schedule UI', () => {
    const screen = render(<ScheduleScreen />);
    triggerPageLayout(screen);

    expect(screen.getByText('Nottingham')).toBeTruthy();
    expect(screen.getByText('Overview')).toBeTruthy();
    expect(screen.getByText('Day 1')).toBeTruthy();
    expect(screen.getByText('Day 2')).toBeTruthy();
    expect(screen.getByText('Day 3')).toBeTruthy();
  });

  it('renders BottomNavigationBar with Schedule active tab', () => {
    const { UNSAFE_getByType } = render(<ScheduleScreen />);
    const bottomBar = UNSAFE_getByType('BottomNavigationBar');

    expect(bottomBar.props.activeTab).toBe('Schedule');
  });

  it('switches to day tab and renders RoadmapDay with correct index', () => {
    const screen = render(<ScheduleScreen />);
    triggerPageLayout(screen);

    fireEvent.press(screen.getByText('Day 2'));

    const roadmapDay = screen.UNSAFE_getByType('RoadmapDay');
    expect(roadmapDay.props.dayIndex).toBe(1);
  });

  it('switches back to overview and renders ScheduleOverviewSection', () => {
    const screen = render(<ScheduleScreen />);
    triggerPageLayout(screen);

    fireEvent.press(screen.getByText('Day 1'));
    fireEvent.press(screen.getByText('Overview'));

    expect(screen.UNSAFE_getByType('ScheduleOverviewSection')).toBeTruthy();
  });

  it('calls addDay when add icon is pressed', async () => {
    const screen = render(<ScheduleScreen />);
    triggerPageLayout(screen);

    const addButton = screen
      .UNSAFE_getAllByType(TouchableOpacity)
      .find((touchable) => {
        const addIcons = touchable.findAll(
          (node) => node.type === 'Ionicons' && node.props.name === 'add'
        );
        return addIcons.length > 0;
      });

    await addButton.props.onPress();

    await waitFor(() => {
      expect(mockTripContext.addDay).toHaveBeenCalledTimes(1);
    });
  });

  it('loads plans on mount', async () => {
    render(<ScheduleScreen />);

    await waitFor(() => {
      expect(mockTripContext.fetchUserPlans).toHaveBeenCalledTimes(1);
    });
  });
});
