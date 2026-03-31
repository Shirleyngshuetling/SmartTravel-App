/**
 * ExploreScreen component - Main exploration screen for discovering places
 * Updated with SearchModal integration
 * @file ExploreScreen.js
 * @module screens/ExploreScreen
 */

import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  ScrollView,
  FlatList,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Animated,
  Dimensions,
  Modal,
  TouchableWithoutFeedback,
  ActivityIndicator,
  Alert,
  PanResponder,
  Platform,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
// WeatherEveningHot1 SVG replaced by dynamic Ionicons via getWeatherIcon()
import MapSection from '../components/MapSection';
import AnalyticsTrackedRecommendationCard from '../components/AnalyticsTrackedRecommendationCard';
import AnalyticsEventDebugPanel from '../components/AnalyticsEventDebugPanel';
import BottomNavigationBar from '../components/BottomNavigationBar';
import PlaceSearchModal from '../components/PlaceSearchModal';
import SearchResultCard from '../components/SearchResultCard';
import TripDateRangeModal from '../components/TripDateRangeModal';
import PlaceInsightsModal from '../components/PlaceInsightsModal';
import PlaceFeedbackModal from '../components/PlaceFeedbackModal';
import { useFavorites } from '../contexts/FavoritesContext';
import { useTripContext } from '../contexts/TripContext';
import { useAuth } from '../contexts/AuthContext';
import {
  FontFamily,
  Color,
} from '../GlobalStyles';
import { adjustColor, IconWallpaper } from '../utils/themeUtils';
import mockRecommendationsData from '../mockData/recommendationsResponse.json';
import analyticsService from '../utils/AnalyticsService';
import { useApiClient } from '../utils/apiClient';
import { usePlaces } from '../contexts/PlacesContext';
import { resolveImageUrl } from '../utils/imageUtils';
import { useTranslation } from 'react-i18next';
import { normalizeCuisineArray } from '../utils/placeDataNormalization';
import CITIES from '../utils/cities';

// Screen dimensions for responsive layout
const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const SIDE_PADDING = 20;
const GAP = 15;
const MAP_HORIZONTAL_MARGIN = 15;
const SEARCH_CARD_PAGE_WIDTH = SCREEN_WIDTH - MAP_HORIZONTAL_MARGIN * 2;
const BOTTOM_NAV_CLEARANCE = Platform.OS === 'ios' ? 92 : 80;
const SEARCH_TOP_AREA_ESTIMATE = 125;
const BROWSE_TOP_AREA_ESTIMATE = 255;
const MIN_MAP_HEIGHT = 200;

// Configurable display limits
const ITEMS_PER_SECTION = 6;          // Max items shown per category section on the "All" tab
const INFINITE_SCROLL_PAGE_SIZE = 20;  // POIs fetched per infinite-scroll page
const SCROLL_THRESHOLD = 400;          // px from bottom to trigger next page load

// API configuration
const API_BASE_URL = Constants.expoConfig?.extra?.backendUrl || 'http://10.249.94.128:5000';
const TEST_MODE = Constants.expoConfig?.extra?.testModeFrontend === 'true';

// Random chance of feedback modal
const FEEDBACK_MODAL_CHANCE = 0.5       // the chance of a feedback modal popping up after clicking on a place

const parsePointGeometry = (geom) => {
  if (!geom) return null;

  if (typeof geom === 'string') {
    const match = geom.match(/POINT\s*\(([-+]?\d*\.?\d+)\s+([-+]?\d*\.?\d+)\)/i);
    if (match) {
      const lon = Number(match[1]);
      const lat = Number(match[2]);
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        return { lat, lon };
      }
    }
  }

  if (typeof geom === 'object') {
    const lat = Number(geom.lat ?? geom.latitude ?? geom.y);
    const lon = Number(geom.lon ?? geom.longitude ?? geom.x);
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      return { lat, lon };
    }

    if (Array.isArray(geom.coordinates) && geom.coordinates.length >= 2) {
      const arrayLon = Number(geom.coordinates[0]);
      const arrayLat = Number(geom.coordinates[1]);
      if (Number.isFinite(arrayLat) && Number.isFinite(arrayLon)) {
        return { lat: arrayLat, lon: arrayLon };
      }
    }
  }

  return null;
};

const getPoiCoordinates = (poi) => {
  if (!poi) return null;

  const lat = Number(poi.lat ?? poi.latitude);
  const lon = Number(poi.lon ?? poi.longitude);
  if (Number.isFinite(lat) && Number.isFinite(lon)) {
    return { lat, lon };
  }

  return parsePointGeometry(poi.geom);
};

/**
 * Convert popularity score (0-1) to 5-star rating rounded to 1 decimal.
 * Matches the backend conversion in destinationService.js.
 * Only used for initial display before enrichment replaces it with backend value.
 */
const convertPopularityToRating = (score) => {
  if (score == null || isNaN(score)) return 0;
  const parsed = parseFloat(score);
  return Math.round(parsed * 5 * 10) / 10;
};

/**
 * Helper function to format tag strings for display
 */
const formatCategoryType = (categoryType) => {
  if (!categoryType) return 'Other';
  
  if (Array.isArray(categoryType)) {
    if (categoryType.length === 0) return 'Other';
    categoryType = categoryType[0];
  }
  
  if (typeof categoryType !== 'string') return 'Other';
  
  return categoryType
    .split('_')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
};

/**
 * Returns an Ionicons icon name based on weather condition string.
 */
const getWeatherIcon = (weather) => {
  if (!weather) return 'partly-sunny-outline';
  const w = weather.toLowerCase();
  if (w.includes('thunder') || w.includes('storm')) return 'thunderstorm-outline';
  if (w.includes('rain') || w.includes('drizzle') || w.includes('shower')) return 'rainy-outline';
  if (w.includes('snow') || w.includes('sleet') || w.includes('blizzard')) return 'snow-outline';
  if (w.includes('cloud') || w.includes('overcast')) return 'cloudy-outline';
  if (w.includes('fog') || w.includes('mist') || w.includes('haze')) return 'cloud-outline';
  if (w.includes('clear') || w.includes('sunny')) return 'sunny-outline';
  if (w.includes('partly') || w.includes('scattered')) return 'partly-sunny-outline';
  if (w.includes('wind')) return 'flag-outline';
  return 'partly-sunny-outline';
};

/**
 * ExploreScreen component - Main exploration interface
 */
const ExploreScreen = ({ navigation, route = {} }) => {
  // Context hooks
  const {t } = useTranslation();
  const { toggleFavorite, isFavorite, favoritePlaces, addToTripbag, removeFromTripbag, clearFavorites } = useFavorites();
  const { currentCity, selectCity, startDate, endDate, updatePlanDates, activePlan } = useTripContext();
  const { apiFetch } = useApiClient();
  const { token } = useAuth();
  const { fetchPlaceDetails, cachePlaces, getPlace } = usePlaces();
  const [unit, setUnit] = useState('C'); // Default to Celsius
  
  // State management
  const [selectedFilter, setSelectedFilter] = useState('All');
  const [isCityModalVisible, setCityModalVisible] = useState(false);
  const [isCategoryDropdownVisible, setCategoryDropdownVisible] = useState(false);
  const [isSearchModalVisible, setSearchModalVisible] = useState(false);
  const [isDatePickerVisible, setDatePickerVisible] = useState(false);
  const [recommendedPlaces, setRecommendedPlaces] = useState([]);
  const [categoryFilters, setCategoryFilters] = useState(['All']);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const { temperatureUnit, convertTemp, setTemperatureUnit } = useTripContext();

  // Smart recommendations from tripbag
  const [smartRecommendations, setSmartRecommendations] = useState([]);
  const [recommendationContext, setRecommendationContext] = useState(null);
  const [isLoadingSmartRecs, setIsLoadingSmartRecs] = useState(false);

  // Weather alert recommendations
  const [weatherAlerts, setWeatherAlerts] = useState([]);

  // Sorting state
  const [sortMode, setSortMode] = useState('default'); // 'default' | 'rating' | 'price'
  const [isEnrichmentComplete, setIsEnrichmentComplete] = useState(false);

  // Infinite scroll state
  const [infiniteScrollPlaces, setInfiniteScrollPlaces] = useState([]);
  const [seenPlaceIds, setSeenPlaceIds] = useState(new Set());
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMorePages, setHasMorePages] = useState(true);

  // Refs for synchronous guards (prevents race conditions in scroll handler)
  const isLoadingMoreRef = useRef(false);
  const isLoadingRef = useRef(false);
  const smartRecsDebounceRef = useRef(null);
  const seenPlaceIdsRef = useRef(new Set());
  const hasMorePagesRef = useRef(true);
  const currentCityRef = useRef(currentCity);
  
  // Map visibility and animation (drag-to-resize)
  const [isMapVisible, setIsMapVisible] = useState(true);
  const mapHeight = useRef(new Animated.Value(280)).current;
  const currentMapHeight = useRef(280);
  const lastMapHeight = useRef(280);
  const mapDragRef = useRef(280);
  const mapMaxHeightRef = useRef(SCREEN_HEIGHT * 0.5);
  const scrollViewRef = useRef(null);

  useEffect(() => {
    mapHeight.addListener(({ value }) => {
      currentMapHeight.current = value;
    });
    return () => mapHeight.removeAllListeners();
  }, [mapHeight]);

  const mapPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        mapDragRef.current = currentMapHeight.current;
      },
      onPanResponderMove: (_, g) => {
        const maxH = mapMaxHeightRef.current;
        const h = Math.max(100, Math.min(maxH, mapDragRef.current + g.dy));
        mapHeight.setValue(h);
      },
      onPanResponderRelease: (_, g) => {
        const maxH = mapMaxHeightRef.current;
        const h = mapDragRef.current + g.dy;
        if (h < 140) {
          // Snap closed
          setIsMapVisible(false);
          Animated.timing(mapHeight, { toValue: 0, duration: 200, useNativeDriver: false }).start();
        } else {
          const snap = Math.max(MIN_MAP_HEIGHT, Math.min(maxH, h));
          lastMapHeight.current = snap;
          Animated.spring(mapHeight, { toValue: snap, useNativeDriver: false }).start();
        }
      },
    })
  ).current;

  const getMapMaxHeightForMode = useCallback((searchActive) => {
    const topAreaEstimate = searchActive ? SEARCH_TOP_AREA_ESTIMATE : BROWSE_TOP_AREA_ESTIMATE;
    return Math.max(260, SCREEN_HEIGHT - topAreaEstimate - BOTTOM_NAV_CLEARANCE);
  }, []);

  const getBalancedBrowseMapHeight = useCallback(() => {
    const browseMaxHeight = getMapMaxHeightForMode(false);
    return Math.max(MIN_MAP_HEIGHT, Math.round(browseMaxHeight * 0.5));
  }, [getMapMaxHeightForMode]);

  // Search-results overlay state
  const [searchMode, setSearchMode] = useState({ active: false, query: '', results: [], currentIndex: 0 });
  const searchCardListRef = useRef(null);

  const searchModeLocations = useMemo(() => {
    if (!searchMode.active) return [];

    const currentPoi = searchMode.results[searchMode.currentIndex];
    const coords = getPoiCoordinates(currentPoi);
    if (!currentPoi || !coords) return [];

    return [{
      id: currentPoi.id,
      name: currentPoi.name,
      coordinates: { latitude: coords.lat, longitude: coords.lon },
      type: 'poi',
      category: currentPoi.category,
      rating: currentPoi.rating,
    }];
  }, [searchMode.active, searchMode.results, searchMode.currentIndex]);

  const activeSearchLocation = useMemo(() => {
    if (!searchMode.active) return null;
    return getPoiCoordinates(searchMode.results[searchMode.currentIndex]);
  }, [searchMode.active, searchMode.results, searchMode.currentIndex]);

  useEffect(() => {
    const nextMax = getMapMaxHeightForMode(searchMode.active);
    mapMaxHeightRef.current = nextMax;

    if (lastMapHeight.current > nextMax) {
      lastMapHeight.current = nextMax;
    }

    if (currentMapHeight.current > nextMax) {
      mapHeight.setValue(nextMax);
      currentMapHeight.current = nextMax;
    }
  }, [searchMode.active, mapHeight, getMapMaxHeightForMode]);

  // AI Insights modal state
  const [insightsModalVisible, setInsightsModalVisible] = useState(false);
  const [selectedPlaceForInsights, setSelectedPlaceForInsights] = useState(null);
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [similarPlaces, setSimilarPlaces] = useState([]);
  const [isLoadingSimilarPlaces, setIsLoadingSimilarPlaces] = useState(false);

  // Weather state
  const [weatherData, setWeatherData] = useState(null);
  const [isWeatherDropdownVisible, setWeatherDropdownVisible] = useState(false);
  const [weatherRefreshKey, setWeatherRefreshKey] = useState(0);

  // Analytics tracking
  const [showDebugPanel, setShowDebugPanel] = useState(false);
  const visibilityCheckers = useRef(new Map());
  const lastVisibilityCheck = useRef(0);

  /**
   * Initialize analytics service with JWT token
   */
  useEffect(() => {
    if (token) {
      analyticsService.setAuthToken(token);
      analyticsService.initialize(); // Will extract user_id from JWT
    }
    // No shutdown on unmount — analytics is a global singleton that must
    // keep its batch timer running while the user is on other screens.
  }, [token]);

  /**
   * Sync active plan to analytics service.
   * When a plan is selected, events are tagged with its backendId.
   * When no plan is active (user just exploring by city), plan_id is null
   * and those events contribute to the user's general learned preferences.
   */
  useEffect(() => {
    analyticsService.setPlanId(activePlan?.backendId || null);
  }, [activePlan]);

  // Derive stable string keys from Date objects so useEffect deps work reliably
  const startDateStr = startDate ? `${startDate.getFullYear()}-${String(startDate.getMonth() + 1).padStart(2, '0')}-${String(startDate.getDate()).padStart(2, '0')}` : null;
  const endDateStr = endDate ? `${endDate.getFullYear()}-${String(endDate.getMonth() + 1).padStart(2, '0')}-${String(endDate.getDate()).padStart(2, '0')}` : null;

  /**
   * Fetch weather: uses selected date range if dates are set, otherwise today.
   */
  useEffect(() => {
    if (!currentCity) return;

    let cancelled = false;

    if (startDateStr && endDateStr) {
      // Fetch weather for the selected date range
      apiFetch(`${API_BASE_URL}/api/weather/range?city=${encodeURIComponent(currentCity)}&start_date=${startDateStr}&end_date=${endDateStr}`)
        .then((res) => {
          if (cancelled) return;
          const data = res?.results || res;
          setWeatherData({
            days: data.days || [],
            minTemp: data.min_temperature,
            maxTemp: data.max_temperature,
            isPlanDate: true,
          });
        })
        .catch((err) => {
          if (cancelled) return;
          console.warn('[Weather] range fetch failed:', err);
          setWeatherData(null);
        });
    } else {
      // No dates selected — fetch today's weather only
      apiFetch(`${API_BASE_URL}/api/weather/current?city=${encodeURIComponent(currentCity)}`)
        .then((res) => {
          if (cancelled) return;
          const data = res?.results || res;
          setWeatherData({
            days: [{
              date: data.date,
              weather: data.weather || 'Clear',
              temperature: data.temperature ?? null,
              description: data.weather || 'Clear',
              isAverage: false,
            }],
            minTemp: data.temperature,
            maxTemp: data.temperature,
            isPlanDate: false,
          });
        })
        .catch((err) => {
          if (cancelled) return;
          console.warn('[Weather] fetch failed:', err);
          setWeatherData(null);
        });
    }

    return () => { cancelled = true; };
  }, [currentCity, startDateStr, endDateStr, weatherRefreshKey]);

  /**
   * Fetch weather-alert recommendations when dates are selected.
   * Detects significant weather events and gets tailored recommendations.
   */
  useEffect(() => {
    if (!currentCity || !startDateStr || !endDateStr) {
      setWeatherAlerts([]);
      return;
    }

    let cancelled = false;

    apiFetch(`${API_BASE_URL}/api/feed/weather_alerts`, {
      method: 'POST',
      body: JSON.stringify({
        city: currentCity,
        start_date: startDateStr,
        end_date: endDateStr,
        plan_id: activePlan?.backendId || null,
      }),
    })
      .then(async (res) => {
        if (cancelled) return;
        const data = res?.results || res;
        const alerts = data.alerts || [];

        // Enrich each alert's recommendations with place details
        const enrichedAlerts = await Promise.all(
          alerts.map(async (alert) => {
            const enrichedRecs = await Promise.all(
              (alert.recommendations || []).map(async (rec) => {
                const baseItem = {
                  id: rec.place_id,
                  title: rec.name,
                  category: rec.category,
                  tag: formatCategoryType(rec.category),
                  displayCategory: formatCategoryType(rec.category),
                  prediction: rec.prediction,
                  image: 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=300&h=300&fit=crop',
                  rating: null,
                  location: currentCity,
                  city: currentCity,
                  cuisine: [],
                  openTime: null,
                  price: null,
                };
                return enrichWithDetails(baseItem);
              })
            );
            return { ...alert, recommendations: enrichedRecs };
          })
        );

        if (!cancelled) setWeatherAlerts(enrichedAlerts);
      })
      .catch((err) => {
        if (cancelled) return;
        console.warn('[WeatherAlerts] fetch failed:', err);
        setWeatherAlerts([]);
      });

    return () => { cancelled = true; };
  }, [currentCity, activePlan?.backendId, startDateStr, endDateStr, weatherRefreshKey]);

  /**
   * Trigger visibility checks for all registered cards (throttled to 250ms)
   */
  const triggerVisibilityChecks = useCallback(() => {
    const now = Date.now();
    if (now - lastVisibilityCheck.current < 250) return;
    lastVisibilityCheck.current = now;

    visibilityCheckers.current.forEach((checker) => {
      if (checker) checker();
    });
  }, []);

  /**
   * Handle ScrollView layout - sets the actual visible viewport bounds
   * using measureInWindow for absolute screen coordinates (matching the
   * coordinate system used by useCardTracker's measureInWindow calls).
   * The 80px bottom inset accounts for the absolute-positioned BottomBar (~70px)
   * and the collapsed AnalyticsDebugPanel (~60px) which overlap the ScrollView.
   */
  const handleScrollViewLayout = useCallback(() => {
    if (!scrollViewRef.current) return;

    scrollViewRef.current.measureInWindow((x, y, width, height) => {
      if (width === 0 || height === 0) return;
      const BOTTOM_OVERLAY = 80;
      analyticsService.setViewportBounds(y, y + height - BOTTOM_OVERLAY);

      // After layout update (e.g. map toggle), re-check all cards
      lastVisibilityCheck.current = 0;
      setTimeout(() => {
        triggerVisibilityChecks();
      }, 300);
    });
  }, [triggerVisibilityChecks]);

  /**
   * Handle vertical scroll events for analytics and infinite scroll
   */
  const handleScroll = useCallback((event) => {
    const { contentOffset, layoutMeasurement, contentSize } = event.nativeEvent;
    const scrollY = contentOffset.y;
    const viewportHeight = layoutMeasurement.height;
    const contentHeight = contentSize.height;

    // Track pixel-based scroll depth (bottom-most visible pixel)
    const scrollDepthPx = Math.max(0, scrollY + viewportHeight);
    analyticsService.trackScroll(scrollDepthPx, contentHeight);

    // Check visibility of all cards
    triggerVisibilityChecks();

    // Infinite scroll: load more when near the bottom (only on "All" tab)
    const distanceFromBottom = contentHeight - (scrollY + viewportHeight);
    if (distanceFromBottom < SCROLL_THRESHOLD && selectedFilter === 'All') {
      fetchMoreRecommendations();
    }
  }, [triggerVisibilityChecks, fetchMoreRecommendations, selectedFilter]);

  /**
   * Handle horizontal scroll events - triggers visibility checks for
   * cards that scroll into/out of view within horizontal ScrollViews
   */
  const handleHorizontalScroll = useCallback(() => {
    triggerVisibilityChecks();
  }, [triggerVisibilityChecks]);

  /**
   * Register or unregister a visibility checker for a card.
   * Pass null as checker to unregister (used on unmount).
   */
  const registerVisibilityChecker = useCallback((cardId, checker) => {
    if (checker) {
      visibilityCheckers.current.set(cardId, checker);
    } else {
      visibilityCheckers.current.delete(cardId);
    }
  }, []);

  /**
   * Transform a raw recommendation item from the API into the frontend format
   */
  const transformRecommendation = (item) => {
    const imageUrl = resolveImageUrl(item.image) || 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=300&h=300&fit=crop';

    const tags = Array.isArray(item.tags) ? item.tags : [];

    const primaryCategoryType = tags.length > 0
      ? formatCategoryType(tags[0])
      : 'Other';

    // If backend returned a Google rating (> 1, already 0-5 scale), use directly.
    // Otherwise treat as popularity_score (0-1) and convert to 0-5.
    const rating = item.rating > 1 ? item.rating : convertPopularityToRating(item.rating);

    const cuisineArray = normalizeCuisineArray(item.cuisine ?? item.poi_cuisines);

    return {
      id: item.id,
      title: item.title,
      location: item.location,
      rating,
      price: item.price && item.price !== 'None' ? item.price : null,
      image: imageUrl,
      category: item.category,
      categoryTypes: tags,
      displayCategory: primaryCategoryType,
      tag: primaryCategoryType,
      cuisine: cuisineArray,
      openTime: item.currentOpeningHours && item.currentOpeningHours !== 'None' ? item.currentOpeningHours : null,
      prediction: item.prediction,
      date: item.date,
      lat: parseFloat(item.lat) || 0,
      lon: parseFloat(item.lon) || 0,
      // POI metadata for analytics
      poi_tags: tags,
      poi_cuisines: cuisineArray,
      popularity_score: item.popularity_score || null,
      city: item.city || item.location || null,
    };
  };

  const transformSimilarDestination = useCallback((item) => {
    const tags = Array.isArray(item.tags) ? item.tags : [];
    const cuisineArray = normalizeCuisineArray(item.cuisine);

    let imageCandidate = null;
    if (Array.isArray(item.image_urls) && item.image_urls.length > 0) {
      imageCandidate = item.image_urls[0];
    } else if (typeof item.image_urls === 'string') {
      imageCandidate = item.image_urls.split(',')[0]?.trim();
    }

    return {
      id: item.id,
      title: item.place_name,
      location: currentCity,
      city: currentCity,
      rating: convertPopularityToRating(item.popularity_score),
      price: null,
      image: resolveImageUrl(imageCandidate) || 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=300&h=300&fit=crop',
      category: item.category,
      categoryTypes: tags,
      displayCategory: formatCategoryType(tags[0] || item.category),
      tag: formatCategoryType(tags[0] || item.category),
      cuisine: cuisineArray,
      openTime: null,
      prediction: null,
      lat: parseFloat(item.lat) || 0,
      lon: parseFloat(item.lon) || 0,
      poi_tags: tags,
      poi_cuisines: cuisineArray,
      popularity_score: item.popularity_score || null,
    };
  }, [currentCity]);

  /**
   * Enrich a transformed recommendation with place details from PlacesContext.
   * Fetches Google-enriched data (rating, opening hours, price, image) via cache-first strategy.
   */
  const enrichWithDetails = async (item) => {
    try {
      const details = await fetchPlaceDetails(item.id);

      return {
        ...item,
        title: item.title || details.place_name || details.name || item.title,
        // details.rating is already 0-5 (Google rating or popularity-derived) from backend
        rating: details.rating ?? item.rating,
        price: details.price && details.price !== 'None' ? details.price : item.price,
        openTime: details.opening_hours && details.opening_hours !== 'None' ? details.opening_hours : item.openTime,
        image: resolveImageUrl(details.images?.[0] || details.image) || item.image,
        cuisine: normalizeCuisineArray(details.cuisine).length > 0 ? normalizeCuisineArray(details.cuisine) : item.cuisine,
        tags: details.tags || item.tags,
        popularity_score: details.popularity_score || item.popularity_score,
      };
    } catch (error) {
      console.warn(`Could not enrich place ${item.id}:`, error.message);
      return item;
    }
  };

  /**
   * Fetches recommended places from backend API or use mock data
   */
  const fetchRecommendations = async (city, userId = null) => {
    const effectiveUserId = userId;

    // Determine the correct travel date for context:
    //   - Planning phase (active plan with a start date): use the plan's start
    //     date so the model sees the destination city on the planned trip date.
    //   - General / in-destination browsing (no plan): use today so the model
    //     sees the destination's live current context
    let travelDate = new Date().toISOString().split('T')[0];
    let travelEndDate = null;
    if (activePlan?.startDate) {
      const base = typeof activePlan.startDate === 'string'
        ? new Date(activePlan.startDate)
        : new Date(activePlan.startDate);
      travelDate = base.toISOString().split('T')[0];
    }
    if (endDate) {
      travelEndDate = new Date(endDate).toISOString().split('T')[0];
    }

    setIsLoading(true);
    isLoadingRef.current = true;
    setError(null);
    setIsEnrichmentComplete(false);

    // Reset infinite scroll state for fresh load
    setInfiniteScrollPlaces([]);
    hasMorePagesRef.current = true;
    setHasMorePages(true);
    isLoadingMoreRef.current = false;
    seenPlaceIdsRef.current = new Set();
    setSeenPlaceIds(new Set());

    try {
      let data;

      if (TEST_MODE) {
        console.log('Test Mode: Using mock data for recommendations');
        await new Promise(resolve => setTimeout(resolve, 500));
        data = mockRecommendationsData;
      } else {
        const planParam = activePlan?.backendId ? `&plan_id=${activePlan.backendId}` : '';
        const endDateParam = travelEndDate ? `&travel_end_date=${travelEndDate}` : '';
        // apiFetch returns parsed JSON directly (not a Response object)
        data = await apiFetch(
          `${API_BASE_URL}/api/feed/recommended?city=${city}&travel_date=${travelDate}${endDateParam}${planParam}`
        );
        
      }
      
      if (data.category_list && Array.isArray(data.category_list)) {
        const filters = ['All', ...data.category_list.map(cat => formatCategoryType(cat.category))];
        setCategoryFilters(filters);
      }
      
      const transformedData = data.recommendations.map(transformRecommendation);

      // Cache place data in PlacesContext so all card types (Tripbag, Insights, Nearby) can look them up
      cachePlaces(transformedData.map(p => ({
        id: p.id, prediction: p.prediction, lat: p.lat, lon: p.lon,
        category: p.category, cuisine: p.cuisine, tag: p.tag,
      })));

      // Track all initial place IDs so infinite scroll can exclude them
      const initialIds = new Set(transformedData.map(p => p.id));
      seenPlaceIdsRef.current = initialIds;
      setSeenPlaceIds(initialIds);

      // Show cards immediately with basic data, then enrich with Google details
      setRecommendedPlaces(transformedData);

      // Enrich all places with Google API details via PlacesContext (cached)
      Promise.all(transformedData.map(enrichWithDetails)).then(enriched => {
        setRecommendedPlaces(enriched);
        setIsEnrichmentComplete(true);
      });
    } catch (err) {
      console.error('Error fetching recommendations:', err);
      setError(err.message);
      setRecommendedPlaces([]);
      setCategoryFilters(['All']);
    } finally {
      setIsLoading(false);
      isLoadingRef.current = false;
    }
  };

  /**
   * Fetches the next page of recommendations for infinite scroll.
   * Sends already-seen place IDs so the backend returns completely new POIs.
   */
  const fetchMoreRecommendations = useCallback(async () => {
    // Use refs for all guards — state values in closures can be stale
    // Block infinite scroll while a sort is active — we only sort what's already loaded
    if (isLoadingMoreRef.current || !hasMorePagesRef.current || isLoadingRef.current || sortMode !== 'default') {
      return;
    }

    isLoadingMoreRef.current = true;
    setIsLoadingMore(true);

    // Snapshot city from ref (always current) — closure value may be stale
    const cityAtFetchTime = currentCityRef.current;

    let travelDate = new Date().toISOString().split('T')[0];
    let travelEndDate = null;
    if (activePlan?.startDate) {
      const base = typeof activePlan.startDate === 'string'
        ? new Date(activePlan.startDate)
        : new Date(activePlan.startDate);
      travelDate = base.toISOString().split('T')[0];
    }
    if (endDate) {
      travelEndDate = new Date(endDate).toISOString().split('T')[0];
    }

    try {
      const excludeIds = Array.from(seenPlaceIdsRef.current).join(',');
      // Use POST to send exclude_ids in body — avoids URL-length limits as the list grows
      const url = `${API_BASE_URL}/api/feed/recommended`;
      const data = await apiFetch(url, {
        method: 'POST',
        body: JSON.stringify({
          city: cityAtFetchTime,
          travel_date: travelDate,
          travel_end_date: travelEndDate,
          plan_id: activePlan?.backendId || null,
          exclude_ids: excludeIds,
          page_size: INFINITE_SCROLL_PAGE_SIZE,
        }),
      });

      // Discard results if the city changed while the request was in flight
      if (currentCityRef.current !== cityAtFetchTime) {
        return;
      }

      const newPlaces = (data.recommendations || []).map(transformRecommendation);

      if (newPlaces.length === 0) {
        hasMorePagesRef.current = false;
        setHasMorePages(false);
      } else {
        // Cache place data for infinite-scroll places
        cachePlaces(newPlaces.map(p => ({
          id: p.id, prediction: p.prediction, lat: p.lat, lon: p.lon,
          category: p.category, cuisine: p.cuisine, tag: p.tag,
        })));

        // Update ref immediately so next call sees updated IDs
        newPlaces.forEach(p => seenPlaceIdsRef.current.add(p.id));
        setSeenPlaceIds(new Set(seenPlaceIdsRef.current));

        // Show cards immediately, then enrich with Google details
        setInfiniteScrollPlaces(prev => [...prev, ...newPlaces]);

        Promise.all(newPlaces.map(enrichWithDetails)).then(enriched => {
          setInfiniteScrollPlaces(prev => {
            // Replace the newly added items with their enriched versions
            const existingCount = prev.length - enriched.length;
            return [...prev.slice(0, existingCount), ...enriched];
          });
        });
      }
    } catch (err) {
      console.error('Error fetching more recommendations:', err);
      // Don't set hasMorePages to false on error — user can retry by scrolling again
    } finally {
      isLoadingMoreRef.current = false;
      setIsLoadingMore(false);
    }
  }, [activePlan, apiFetch, sortMode]);

  /**
   * Fetch similar places for the currently focused search result.
   * While search mode is active, these cards replace the normal recommendation feed.
   */
  useEffect(() => {
    if (!searchMode.active) {
      setSimilarPlaces([]);
      setIsLoadingSimilarPlaces(false);
      return;
    }

    const currentSearchPoi = searchMode.results[searchMode.currentIndex];
    if (!currentSearchPoi?.id) {
      setSimilarPlaces([]);
      return;
    }

    let cancelled = false;
    setIsLoadingSimilarPlaces(true);

    apiFetch(`${API_BASE_URL}/api/destination/similar?id=${encodeURIComponent(currentSearchPoi.id)}`)
      .then(async (res) => {
        if (cancelled) return;

        const sourceTags = new Set(
          (Array.isArray(currentSearchPoi.tags) ? currentSearchPoi.tags : [])
            .map((tag) => String(tag).toLowerCase())
        );

        const baseItems = (Array.isArray(res) ? res : [])
          .map(transformSimilarDestination)
          .filter((item) => String(item.id) !== String(currentSearchPoi.id));

        const tagMatched = sourceTags.size > 0
          ? baseItems.filter((item) =>
              Array.isArray(item.categoryTypes) &&
              item.categoryTypes.some((tag) => sourceTags.has(String(tag).toLowerCase()))
            )
          : baseItems;

        const candidates = tagMatched.length > 0 ? tagMatched : baseItems;

        cachePlaces(candidates.map((p) => ({
          id: p.id,
          prediction: p.prediction,
          lat: p.lat,
          lon: p.lon,
          category: p.category,
          cuisine: p.cuisine,
          tag: p.tag,
        })));

        setSimilarPlaces(candidates);

        const enriched = await Promise.all(candidates.map(enrichWithDetails));
        if (!cancelled) {
          setSimilarPlaces(enriched);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        console.warn('Failed to load similar places for search mode:', err);
        setSimilarPlaces([]);
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingSimilarPlaces(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [searchMode.active, searchMode.currentIndex, searchMode.results, apiFetch, transformSimilarDestination]);

  // Fetch data when city changes
  useEffect(() => {
    currentCityRef.current = currentCity;
    fetchRecommendations(currentCity);
  }, [currentCity]);

  /**
   * Fetches smart recommendations based on places in tripbag
   */
  const fetchSmartRecommendations = async () => {
    if (!favoritePlaces || favoritePlaces.length === 0) {
      setSmartRecommendations([]);
      setRecommendationContext(null);
      return;
    }

    const savedPlaceIds = favoritePlaces.map(place => place.id);
    setIsLoadingSmartRecs(true);

    try {
      // apiFetch returns parsed JSON directly (not a Response object)
      const data = await apiFetch(`${API_BASE_URL}/api/tripbag/smart_recommend`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          saved_places: savedPlaceIds,
          ...(activePlan?.backendId && { plan_id: activePlan.backendId }),
        }),
      });
      
      setRecommendationContext({
        contextUsed: data.context_used,
        tripbagWeights: data.tripbag_weights,
      });
      
      // Build base items from ML response, then enrich via PlacesContext
      const baseItems = (data.recommendations || []).map(rec => ({
        id: rec.place_id,
        title: rec.name,
        category: rec.category,
        tag: formatCategoryType(Array.isArray(rec.tags) && rec.tags.length > 0 ? rec.tags[0] : null),
        categoryType: formatCategoryType(Array.isArray(rec.tags) && rec.tags.length > 0 ? rec.tags[0] : null),
        location: rec.city,
        city: rec.city,
        prediction: rec.prediction,
        image: 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=300&h=300&fit=crop',
        rating: null,
        cuisine: [],
        openTime: null,
        price: null,
        tags: null,
        popularity_score: null,
      }));

      // Cache place data for smart recommendations
      cachePlaces(baseItems.map(p => ({
        id: p.id, prediction: p.prediction, category: p.category, tag: p.tag,
      })));

      const enrichedItems = await Promise.all(baseItems.map(enrichWithDetails));

      setSmartRecommendations(enrichedItems);
    } catch (error) {
      console.error('Error fetching smart recommendations:', error);

      // Handle different error types with appropriate user messages
      let errorMessage = 'Failed to load recommendations. Please try again.';

      if (error.code === 'RATE_LIMIT_EXCEEDED') {
        errorMessage = 'Too many requests. Please wait a moment and try again.';
      } else if (error.code === 'ML_SERVICE_TIMEOUT' || error.status === 504) {
        errorMessage = 'The recommendation service is taking too long. Please try again.';
      } else if (error.code === 'ML_SERVICE_UNAVAILABLE' || error.status === 503) {
        errorMessage = 'Recommendations are temporarily unavailable. Please try again later.';
      } else if (error.code === 'NO_CANDIDATES_FOUND' || error.status === 404) {
        errorMessage = 'No suitable recommendations found. Try adding more places to your tripbag.';
      } else if (error.code === 'MISSING_REQUIRED_FIELDS' || error.status === 400) {
        errorMessage = 'Invalid request. Please refresh the app and try again.';
      } else if (error.status >= 500) {
        errorMessage = 'A server error occurred. Please try again later.';
      }

      // Show alert to user
      Alert.alert('Recommendations', errorMessage);

      setSmartRecommendations([]);
      setRecommendationContext(null);
    } finally {
      setIsLoadingSmartRecs(false);
    }
  };

  // Debounced fetch: waits 5s after the last tripbag change before requesting,
  // so rapid adds/removes are grouped into a single request.
  useEffect(() => {
    if (smartRecsDebounceRef.current) {
      clearTimeout(smartRecsDebounceRef.current);
    }
    smartRecsDebounceRef.current = setTimeout(() => {
      fetchSmartRecommendations();
    }, 5000);

    return () => {
      if (smartRecsDebounceRef.current) {
        clearTimeout(smartRecsDebounceRef.current);
      }
    };
  }, [favoritePlaces]);

  /**
   * Listens to route params and auto-switches the selected filter
   */
  useEffect(() => {
    const targetFilter = route?.params?.targetFilter;
    if (targetFilter) {
      setSelectedFilter(targetFilter);
      if (scrollViewRef.current) {
        scrollViewRef.current.scrollTo({ y: 0, animated: true });
      }
    }
  }, [route]);

  /**
   * Handle date range selection from DatePickerModal
   */
  const handleDateChange = useCallback(async (start, end) => {
    if (start && end && updatePlanDates) {
      try {
        await updatePlanDates(start, end);
        setWeatherRefreshKey(k => k + 1);
        setDatePickerVisible(false);
      } catch (error) {
        console.error('Failed to update dates:', error);
        Alert.alert(t('date_update_failed'), t('could_not_update_dates'));
      }
    }
  }, [updatePlanDates]);

  /**
   * Handle search from SearchModal
   */
  const handleSearch = (searchData) => {
    if (searchData.selectedPlace) {
      // Legacy fallback path: route selected place into map search mode.
      handleSearchSubmit(
        searchData.selectedPlace.name || '',
        [searchData.selectedPlace],
        0,
      );
      setSearchModalVisible(false);
      return;
    }
    const lowerQuery = searchData.query.toLowerCase();
    const filtered = recommendedPlaces.filter(p => {
      const title = (p.title ?? p.name ?? '').toLowerCase();
      const category = (p.displayCategory ?? p.category ?? '').toLowerCase();
      const tags = (Array.isArray(p.categoryTypes) ? p.categoryTypes.join(' ') : '').toLowerCase();
      return (
        title.includes(lowerQuery) ||
        category.includes(lowerQuery) ||
        tags.includes(lowerQuery) ||
        lowerQuery.includes(category)
      );
    });

  setSearchModalVisible(false);

  if (filtered.length > 0) {
    // Find the matching filter tab and switch to it
    const matchingFilter = categoryFilters.find(f => 
      f.toLowerCase().includes(lowerQuery) || lowerQuery.includes(f.toLowerCase())
    );
    if (matchingFilter && matchingFilter !== 'All') {
      setSelectedFilter(matchingFilter);
    }
  }
  
    // existing logic for typed searches
    if (searchData.query) {
      console.log('POI search:', searchData.query, 'in', searchData.destination);
    }
  };

  /**
   * Called when user submits a search query (presses Enter / search key).
   * Maximises the map and shows the swipeable result card strip.
   */
  const handleSearchSubmit = useCallback(
    (query, results, initialIndex = 0) => {
      if (!results || results.length === 0) return;

      const normalizedResults = results.map((item) => {
        const coords = getPoiCoordinates(item);
        if (!coords) return item;
        return { ...item, lat: coords.lat, lon: coords.lon };
      });

      const mappableResults = normalizedResults.filter((item) => getPoiCoordinates(item));
      if (mappableResults.length === 0) return;

      const initialSelectedId = normalizedResults[initialIndex]?.id;
      const mappedIndex = initialSelectedId != null
        ? mappableResults.findIndex((item) => String(item.id) === String(initialSelectedId))
        : -1;
      const startIndex = mappedIndex >= 0
        ? mappedIndex
        : Math.max(0, Math.min(initialIndex, mappableResults.length - 1));

      setSearchMode({ active: true, query, results: mappableResults, currentIndex: startIndex });

      // Expand map to max allowed height
      const maxH = mapMaxHeightRef.current;
      setIsMapVisible(true);
      Animated.spring(mapHeight, { toValue: maxH, useNativeDriver: false }).start();
      lastMapHeight.current = maxH;

        requestAnimationFrame(() => {
        searchCardListRef.current?.scrollToIndex({ index: startIndex, animated: false });
      });
    },
    [mapHeight],
  );

  const exitSearchMode = useCallback(() => {
    setSearchMode({ active: false, query: '', results: [], currentIndex: 0 });
    setSimilarPlaces([]);
    setIsLoadingSimilarPlaces(false);

    // When leaving search mode, restore a balanced split between map and list.
    const browseMaxHeight = getMapMaxHeightForMode(false);
    const balancedMapHeight = Math.min(getBalancedBrowseMapHeight(), browseMaxHeight);

    mapMaxHeightRef.current = browseMaxHeight;
    lastMapHeight.current = balancedMapHeight;
    setIsMapVisible(true);
    Animated.spring(mapHeight, {
      toValue: balancedMapHeight,
      useNativeDriver: false,
    }).start();
  }, [mapHeight, getMapMaxHeightForMode, getBalancedBrowseMapHeight]);

  /**
   * Handle card press - fires card_click analytics, opens AI Insights modal
   */
  const handleCardPress = useCallback((cardData) => {
    // Pass full card data so PlaceInsightsModal can display image, rating, etc.
    setSelectedPlaceForInsights(cardData);

    // Start modal dwell tracking
    const placeInfo = {
      id: cardData.id || cardData.place_id,
      name: cardData.title || cardData.name,
      displayCategory: cardData.displayCategory,
      tag: cardData.tag,
      surface: cardData.surface,
    };
    analyticsService.trackModalOpen(placeInfo);
    analyticsService.trackCardClickDeferred(cardData);
    setInsightsModalVisible(true);
  }, []);

  /**
   * Groups data by specified field
   */
  const groupDataByTag = (data, groupByField = 'tag') => {
    const groups = {};
    data.forEach(item => {
      const groupKey = item[groupByField] || 'Others';
      if (!groups[groupKey]) groups[groupKey] = [];
      groups[groupKey].push(item);
    });
    return Object.keys(groups).map(key => ({
      title: `${key}`,
      data: groups[key]
    }));
  };

  /**
   * Parse a price string like "10-20" or "15" into a numeric value for sorting.
   * Uses the lower bound of the range so cheapest sorts first.
   */
  const priceToNumber = (price) => {
    if (!price || price === 'None') return Infinity;
    const str = String(price);
    const num = parseFloat(str.split('-')[0]);
    return isNaN(num) ? Infinity : num;
  };

  /**
   * Apply the active sort mode to an array of places.
   * For price sort, places without a valid price are removed.
   */
  const applySortMode = (places) => {
    if (sortMode === 'default') return places;
    let sorted = [...places];
    if (sortMode === 'rating') {
      sorted.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
    } else if (sortMode === 'price') {
      sorted = sorted
        .filter(p => p.price && p.price !== 'None')
        .sort((a, b) => priceToNumber(a.price) - priceToNumber(b.price));
    }
    return sorted;
  };

  /**
   * Gets filtered sections based on selected filter
   */
  const getFilteredSections = () => {
    if (recommendedPlaces.length === 0 && infiniteScrollPlaces.length === 0) {
      return [];
    }

    if (selectedFilter === 'All') {
      const byCategory = {};

      categoryFilters.forEach(filter => {
        if (filter !== 'All' && !byCategory[filter]) {
          byCategory[filter] = [];
        }
      });

      // Bucket each place into only its primary category (first tag) to avoid duplicates
      recommendedPlaces
        .forEach(place => {
          const cat = place.displayCategory;
          if (cat && byCategory[cat]) {
            byCategory[cat].push(place);
          }
        });

      const sections = [];

      const seenIds = new Set();
      const popularMix = Object.values(byCategory)
        .filter(arr => arr.length > 0)
        .map(arr => arr.reduce((best, place) => {
          const score = place.popularity_score ?? 0;
          const bestScore = best.popularity_score ?? 0;
          return score > bestScore ? place : best;
        }))
        .filter(place => (place.popularity_score ?? 0) > 0)
        .filter(place => {
          if (seenIds.has(place.id)) return false;
          seenIds.add(place.id);
          return true;
        })
        .sort((a, b) => (b.popularity_score ?? 0) - (a.popularity_score ?? 0));
      
      if (popularMix.length > 0) {
        sections.push({
          title: t("See_what_is_popular_in", { city: currentCity }),
          data: popularMix
        });
      }

      Object.keys(byCategory).forEach(category => {
        if (byCategory[category].length > 0) {
          sections.push({ 
           title: t("Explore_category", { category: category }),
            data: byCategory[category].slice(0, ITEMS_PER_SECTION), 
            targetFilter: category
          });
        }
      });

      // Final fallback: if sectionization yields nothing, still show cards.
      if (sections.length === 0 && recommendedPlaces.length > 0) {
        sections.push({
          title: `Explore ${currentCity}`,
          data: recommendedPlaces.filter(p => p.rating >= 1).slice(0, ITEMS_PER_SECTION),
        });
      }

      // When sorting is active, flatten all places into a single sorted list
      // instead of showing categorized sections
      if (sortMode !== 'default') {
        const seen = new Set();
        const allPlaces = sections.flatMap(section => section.data).filter(place => {
          if (seen.has(place.id)) return false;
          seen.add(place.id);
          return true;
        });
        const sorted = applySortMode(allPlaces);
        if (sorted.length === 0) return [];
        const sortLabel = sortMode === 'rating' ? 'Top Rated' : 'Cheapest';
        return [{ title: `${sortLabel} in ${currentCity}`, data: sorted }];
      }

      return sections;
    } else {
      // Include both initial recommendations and infinite-scroll loaded places
      // so category filters always reflect all currently loaded POIs.
      const allLoadedPlaces = [...recommendedPlaces, ...infiniteScrollPlaces];
      const filtered = allLoadedPlaces
        .filter(place => place.rating >= 1)
        .filter(place => {
          if (place.displayCategory === selectedFilter) return true;
          if (Array.isArray(place.categoryTypes) &&
              place.categoryTypes.map(c => formatCategoryType(c)).includes(selectedFilter)) return true;
          if (Array.isArray(place.cuisine)) {
            return place.cuisine.includes(selectedFilter);
          }
          return false;
        })
        .map(place => {
          // If matched via a category/tag filter, override the displayed tag to always
          // match the active filter (avoids e.g. "Social Club" showing under "Pub" filter)
          const matchesCategoryFilter =
            place.displayCategory === selectedFilter ||
            (Array.isArray(place.categoryTypes) &&
             place.categoryTypes.map(c => formatCategoryType(c)).includes(selectedFilter));
          if (matchesCategoryFilter) {
            return { ...place, tag: selectedFilter };
          }
          return place;
        });
      
      const sorted = applySortMode(filtered);
      if (sorted.length === 0) {
        return [];
      }
      return groupDataByTag(sorted, 'tag');
    }
  };

  /**
   * Handles toggling favorite status for a place
   */
  const handleToggleFavorite = async (placeId, placeData) => {
    const isCurrentlyFavorite = isFavorite(placeId);

    if (isCurrentlyFavorite) {
      analyticsService.trackTripbagRemove(placeData || { id: placeId });
      const success = await removeFromTripbag(placeId);
      if (!success) {
        Alert.alert(t('error'), t('failed_remove_tripbag'));
      }
    } else {
      analyticsService.trackTripbagAdd(placeData || { id: placeId });
      const success = await addToTripbag(placeId, placeData);
      if (!success) {
        Alert.alert(t('error'), t('failed_add_tripbag'));
      }
    }
  };

  /**
   * Handles filter change and scrolls to top
   */
  const handleFilterChange = (filter) => {
    if (filter !== selectedFilter) {
      analyticsService.trackFilterClick(selectedFilter, filter);
    }
    setSelectedFilter(filter);
    if (scrollViewRef.current) {
        scrollViewRef.current.scrollTo({ y: 0, animated: true });
    }
  };

  /**
   * Toggles map visibility with animation
   */
  const toggleMapVisibility = () => {
    if (isMapVisible) {
      setIsMapVisible(false);
      Animated.timing(mapHeight, { toValue: 0, duration: 250, useNativeDriver: false }).start();
    } else {
      const reopenHeight = Math.max(MIN_MAP_HEIGHT, Math.min(lastMapHeight.current || 280, mapMaxHeightRef.current));
      lastMapHeight.current = reopenHeight;
      setIsMapVisible(true);
      mapHeight.setValue(100);
      Animated.spring(mapHeight, { toValue: reopenHeight, useNativeDriver: false }).start();
    }
  };

  // Swipe up/down gesture to show/hide map
  const mapSwipeResponder = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, gestureState) => {
      return Math.abs(gestureState.dy) > 10 && Math.abs(gestureState.dy) > Math.abs(gestureState.dx);
    },
    onPanResponderRelease: (_, gestureState) => {
      if (gestureState.dy < -30 && isMapVisible) {
        // Swipe up → hide map
        setIsMapVisible(false);
        Animated.timing(mapHeight, { toValue: 0, duration: 300, useNativeDriver: false }).start();
      } else if (gestureState.dy > 30 && !isMapVisible) {
        // Swipe down → show map
        const reopenHeight = Math.max(MIN_MAP_HEIGHT, Math.min(lastMapHeight.current || 280, mapMaxHeightRef.current));
        lastMapHeight.current = reopenHeight;
        setIsMapVisible(true);
        Animated.timing(mapHeight, { toValue: reopenHeight, duration: 300, useNativeDriver: false }).start();
      }
    },
  }), [isMapVisible]);

  // Calculate grid card width for responsive layout
  const gridCardWidth = (SCREEN_WIDTH - (SIDE_PADDING * 2) - GAP) / 2;

  const availableDropdownCategories = useMemo(() => {
    const allLoadedPlaces = [...recommendedPlaces, ...infiniteScrollPlaces];

    if (allLoadedPlaces.length === 0) {
      return categoryFilters;
    }

    const categorySet = new Set();

    const cuisineSet = new Set();

    allLoadedPlaces.forEach((place) => {
      if (Array.isArray(place.categoryTypes) && place.categoryTypes.length > 0) {
        place.categoryTypes.forEach((catType) => categorySet.add(formatCategoryType(catType)));
      } else if (place.displayCategory) {
        categorySet.add(place.displayCategory);
      }
      // Also collect individual cuisine values
      if (Array.isArray(place.cuisine)) {
        place.cuisine.filter(Boolean).forEach(c => cuisineSet.add(c));
      }
    });

    const sortedFilters = Array.from(new Set([
      ...Array.from(categorySet),
      ...Array.from(cuisineSet),
    ])).sort((a, b) => a.localeCompare(b));
    return ['All', ...sortedFilters];
  }, [recommendedPlaces, infiniteScrollPlaces, categoryFilters]);

  /**
   * Handles city change and resets UI state
   */
  const handleCityChange = (city) => {
    selectCity(city); // Use TripContext to sync city across app
    setCityModalVisible(false);
    setSelectedFilter('All');
    setSortMode('default');
    setIsEnrichmentComplete(false);
    // Reset infinite scroll on city change (fetchRecommendations will also reset)
    setInfiniteScrollPlaces([]);
    hasMorePagesRef.current = true;
    setHasMorePages(true);
    seenPlaceIdsRef.current = new Set();
    setSeenPlaceIds(new Set());
    // Clear favorites and smart recommendations from previous city
    clearFavorites();
    setSmartRecommendations([]);
    setRecommendationContext(null);
    if (scrollViewRef.current) {
      scrollViewRef.current.scrollTo({ y: 0, animated: false });
    }
  };

  const filteredSections = useMemo(() => getFilteredSections(), [recommendedPlaces, infiniteScrollPlaces, selectedFilter, categoryFilters, currentCity, sortMode]);

  const shuffleOrderRef = useRef(null);
  const prevShuffleKeyRef = useRef(null);

  /**
   * Combine weather alerts and regular sections into a single interleaved array.
   * Weather alerts are randomly distributed among regular sections to avoid
   * clustering multiple weather-based recommendations together.
   * The shuffle order is computed once and preserved until the underlying data changes.
   */
  const interleavedSections = useMemo(() => {
    if (selectedFilter !== 'All') {
      return filteredSections.map((section, index) => ({
        type: 'regular',
        key: `regular-${index}`,
        data: section,
      }));
    }

    if (weatherAlerts.length === 0) {
      return filteredSections.map((section, index) => ({
        type: 'regular',
        key: `regular-${index}`,
        data: section,
      }));
    }

    const totalLength = filteredSections.length + weatherAlerts.length;
    const shuffleKey = `${filteredSections.length}-${weatherAlerts.length}`;

    // Only regenerate shuffle order when the number of sections/alerts changes
    if (shuffleOrderRef.current === null || prevShuffleKeyRef.current !== shuffleKey) {
      const indices = Array.from({ length: totalLength }, (_, i) => i);
      for (let i = indices.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [indices[i], indices[j]] = [indices[j], indices[i]];
      }
      shuffleOrderRef.current = indices;
      prevShuffleKeyRef.current = shuffleKey;
    }

    // Build sections array in original order, then apply stored shuffle
    const allSections = [
      ...filteredSections.map((section, index) => ({
        type: 'regular',
        key: `regular-${index}`,
        data: section,
      })),
      ...weatherAlerts.map((alert, index) => ({
        type: 'weather',
        key: `weather-${index}`,
        data: alert,
      })),
    ];

    const shuffled = new Array(totalLength);
    for (let i = 0; i < totalLength; i++) {
      shuffled[shuffleOrderRef.current[i]] = allSections[i];
    }

    return shuffled;
  }, [filteredSections, weatherAlerts, selectedFilter]);

  return (
    <View style={styles.container}>
      {/* Search Modal */}
      <PlaceSearchModal
        visible={isSearchModalVisible}
        onClose={() => setSearchModalVisible(false)}
        onSearch={handleSearch}
        onSearchSubmit={handleSearchSubmit}
        onClearSearchMode={exitSearchMode}
      />

      {searchMode.active ? (
        <View style={styles.searchOnlyTopBar}>
          <SafeAreaView edges={['top']} style={styles.searchOnlySafeArea}>
            <TouchableOpacity
              style={[styles.searchContainer, styles.searchOnlySearchContainer]}
              onPress={() => setSearchModalVisible(true)}
              activeOpacity={0.8}
            >
              <Ionicons name="search" size={18} color="#ccc" />
              <Text style={styles.searchPlaceholder} numberOfLines={1}>
                {searchMode.query || `${t("Search")}...`}
              </Text>
              <TouchableOpacity
                onPress={(e) => {
                  e?.stopPropagation?.();
                  exitSearchMode();
                }}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="close-circle" size={16} color="#ccc" />
              </TouchableOpacity>
            </TouchableOpacity>
          </SafeAreaView>
        </View>
      ) : (
        <LinearGradient
          style={styles.topBar}
          locations={[0, 0.76]}
          colors={[activePlan?.iconColor || '#ae3cff', adjustColor(activePlan?.iconColor || '#ae3cff', 40)]}
        >
          <IconWallpaper plan={activePlan} />
          <SafeAreaView edges={['top']} style={styles.safeArea}>
            <Text style={styles.smarttravel}>SmartTravel</Text>
          </SafeAreaView>

          {/* Location, Weather, Search Bar */}
          <View style={styles.upperBar}>
            {/* Left: Location + Weather + Date */}
            <View style={styles.locationWeatherContainer}>
              {/* Row 1: City name + Weather */}
              <View style={styles.cityWeatherRow}>
                <TouchableOpacity
                  style={styles.locationRow}
                  onPress={() => setCityModalVisible(true)}
                >
                  <Text style={styles.locationText} numberOfLines={1}>{t(currentCity)}</Text>
                  <Ionicons name="caret-down" size={12} color={Color.colorLemonchiffon} style={{ marginLeft: 4 }} />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    if (weatherData?.days?.length > 0) {
                      setWeatherDropdownVisible(true);
                    } else {
                      setTemperatureUnit(prev => prev === 'C' ? 'F' : 'C');
                    }
                  }}
                  onLongPress={() => setTemperatureUnit(prev => prev === 'C' ? 'F' : 'C')}
                  style={styles.weatherButtonTop}
                  activeOpacity={0.7}
                >
                  <Ionicons name={getWeatherIcon(weatherData?.weather)} size={14} color={Color.colorLemonchiffon} />
                  <Text style={styles.weatherText}>
                    {weatherData && weatherData.minTemp != null && weatherData.maxTemp != null
                      ? weatherData.minTemp === weatherData.maxTemp
                        ? `${convertTemp(weatherData.minTemp, temperatureUnit)}°${temperatureUnit}`
                        : `${convertTemp(weatherData.minTemp, temperatureUnit)}-${convertTemp(weatherData.maxTemp, temperatureUnit)}°${temperatureUnit}`
                      : '—'}
                  </Text>
                  {weatherData?.isPlanDate && weatherData?.days?.length > 0 && (
                    <Ionicons name="chevron-down" size={10} color="rgba(255,255,255,0.7)" />
                  )}
                </TouchableOpacity>
              </View>

              {/* Row 2: Date selector (left-aligned) */}
              <TouchableOpacity
                onPress={() => setDatePickerVisible(true)}
                style={styles.dateRangeButtonTop}
              >
                <Ionicons name="calendar-outline" size={13} color="#fbfbfb" />
                <Text style={styles.dateRangeTextTop} numberOfLines={1}>
                  {startDate && endDate
                    ? `${startDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} - ${endDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`
                    : t('Dates')
                  }
                </Text>
              </TouchableOpacity>
            </View>

            {/* Right: Search Bar */}
            <TouchableOpacity
              style={styles.searchContainer}
              onPress={() => setSearchModalVisible(true)}
              activeOpacity={0.7}
            >
              <Ionicons name="search" size={18} color="#ccc" />
              <Text style={styles.searchPlaceholder} numberOfLines={1}>
                {`${t("Search")}...`}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Filter Scroll Bar with All as category dropdown trigger */}
          <View style={styles.filterControlsRow}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.filterScrollView}
              contentContainerStyle={styles.filterScrollContent}
            >
              {/* "All" button that also opens category dropdown */}
              <TouchableOpacity
                onPress={() => {
                  if (selectedFilter !== 'All') {
                    handleFilterChange('All');
                  }
                  setCategoryDropdownVisible(true);
                }}
                style={[
                  styles.filterButton,
                  styles.allFilterButton,
                  selectedFilter === 'All' && styles.filterButtonActive,
                ]}
              >
                <Ionicons name="grid-outline" size={13} color={selectedFilter === 'All' ? '#333' : Color.colorWhite} style={{ marginRight: 4 }} />
                <Text
                  style={[
                    styles.filterButtonText,
                    selectedFilter === 'All' && styles.filterButtonTextActive,
                  ]}
                >
                  All
                </Text>
                <Ionicons name="chevron-down" size={11} color={selectedFilter === 'All' ? '#333' : Color.colorWhite} style={{ marginLeft: 3 }} />
              </TouchableOpacity>
              {categoryFilters.filter(f => f !== 'All').map((filter) => (
                <TouchableOpacity
                  key={filter}
                  onPress={() => handleFilterChange(filter)}
                  style={[
                    styles.filterButton,
                    selectedFilter === filter && styles.filterButtonActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.filterButtonText,
                      selectedFilter === filter && styles.filterButtonTextActive,
                    ]}
                  >
                    {filter}
                  </Text>
                </TouchableOpacity>
              ))}

              {/* Sort pill - cycles through default -> rating -> price */}
              <TouchableOpacity
                onPress={() => {
                  setSortMode(prev =>
                    prev === 'default' ? 'rating' : prev === 'rating' ? 'price' : 'default'
                  );
                }}
                disabled={!isEnrichmentComplete}
                style={[
                  styles.filterButton,
                  styles.sortButton,
                  sortMode !== 'default' && styles.filterButtonActive,
                  !isEnrichmentComplete && { opacity: 0.4 },
                ]}
              >
                <Ionicons
                  name="swap-vertical"
                  size={14}
                  color={sortMode !== 'default' ? '#333' : Color.colorWhite}
                  style={{ marginRight: 4 }}
                />
                <Text
                  style={[
                    styles.filterButtonText,
                    sortMode !== 'default' && styles.filterButtonTextActive,
                  ]}
                >
                  {sortMode === 'rating' ? 'Top Rated' : sortMode === 'price' ? 'Cheapest' : 'Sort'}
                </Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </LinearGradient>
      )}

      {/* City Selection Modal */}
      <Modal
        visible={isCityModalVisible}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setCityModalVisible(false)}
      >
        <TouchableWithoutFeedback onPress={() => setCityModalVisible(false)}>
          <View style={styles.modalOverlay}>
            <TouchableWithoutFeedback>
              <View style={styles.modalContent}>
                <Text style={styles.modalTitle}>{t("Select_City")}</Text>
                <ScrollView style={{ maxHeight: 400 }} showsVerticalScrollIndicator={false}>
                  {CITIES.map((city) => (
                    <TouchableOpacity
                      key={city.name}
                      style={[
                        styles.cityOption,
                        currentCity === city.name && styles.cityOptionSelected
                      ]}
                      onPress={() => handleCityChange(city.name)}
                    >
                      <Text style={[
                        styles.cityOptionText,
                        currentCity === city.name && styles.cityOptionTextSelected,
                        currentCity === city.name && { color: activePlan?.iconColor || '#ae3cff' }
                      ]}>
                        {t(city.key)}
                      </Text>
                      {currentCity === city.name && (
                        <Ionicons name="checkmark" size={18} color={activePlan?.iconColor || '#ae3cff'} />
                      )}
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>

      {/* Category Dropdown Modal */}
      <Modal
        visible={isCategoryDropdownVisible}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setCategoryDropdownVisible(false)}
      >
        <TouchableWithoutFeedback onPress={() => setCategoryDropdownVisible(false)}>
          <View style={styles.categoryModalOverlay}>
            <TouchableWithoutFeedback>
              <View style={styles.categoryModalContent}>
                <Text style={styles.modalTitle}>Available Categories</Text>
                <ScrollView showsVerticalScrollIndicator={false}>
                  {availableDropdownCategories.map((category) => (
                    <TouchableOpacity
                      key={category}
                      style={[
                        styles.cityOption,
                        selectedFilter === category && styles.cityOptionSelected,
                      ]}
                      onPress={() => {
                        handleFilterChange(category);
                        setCategoryDropdownVisible(false);
                      }}
                    >
                      <Text
                        style={[
                          styles.cityOptionText,
                          selectedFilter === category && styles.cityOptionTextSelected,
                          selectedFilter === category && { color: activePlan?.iconColor || '#ae3cff' }
                        ]}
                      >
                        {category}
                      </Text>
                      {selectedFilter === category && (
                        <Ionicons name="checkmark" size={18} color={activePlan?.iconColor || '#ae3cff'} />
                      )}
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>

      {/* Weather Dropdown Modal */}
      <Modal
        visible={isWeatherDropdownVisible}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setWeatherDropdownVisible(false)}
      >
        <View style={styles.weatherModalOverlay}>
          <TouchableWithoutFeedback onPress={() => setWeatherDropdownVisible(false)}>
            <View style={StyleSheet.absoluteFill} />
          </TouchableWithoutFeedback>
          <View style={styles.weatherModalContent}>
            <Text style={styles.modalTitle}>Trip Weather</Text>
            <ScrollView showsVerticalScrollIndicator={true} nestedScrollEnabled={true} style={{ maxHeight: SCREEN_HEIGHT * 0.5 }}>
              {(() => {
                const forecastDays = weatherData?.days?.filter(d => !d.isAverage) || [];
                const hasAverages = weatherData?.days?.some(d => d.isAverage);
                return forecastDays.map((day, index) => {
                  const dayDate = new Date(day.date + 'T00:00:00');
                  const dayLabel = dayDate.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
                  const weatherIcon = day.weather === 'Rain' || day.weather === 'Drizzle'
                    ? 'rainy-outline'
                    : day.weather === 'Clouds'
                      ? 'cloudy-outline'
                      : day.weather === 'Thunderstorm'
                        ? 'thunderstorm-outline'
                        : day.weather === 'Snow'
                          ? 'snow-outline'
                          : 'sunny-outline';
                  const isLast = index === forecastDays.length - 1 && hasAverages;
                  return (
                    <View key={day.date} style={[styles.weatherDayRow, isLast && { borderBottomWidth: 0 }]}>
                      <View style={styles.weatherDayLeft}>
                        <Ionicons name={weatherIcon} size={18} color="#555" />
                        <Text style={styles.weatherDayLabel}>{dayLabel}</Text>
                      </View>
                      <View style={styles.weatherDayRight}>
                        <Text style={styles.weatherDayDesc}>{day.description}</Text>
                        {day.temperature != null && (
                          <Text style={styles.weatherDayTemp}>{convertTemp(day.temperature, temperatureUnit)}°{temperatureUnit}</Text>
                        )}
                      </View>
                    </View>
                  );
                });
              })()}
              {weatherData?.days?.some(d => d.isAverage) && (
                <View style={styles.weatherAverageSection}>
                  <Text style={styles.weatherAverageLabel}>Monthly Average</Text>
                  {weatherData.days.filter(d => d.isAverage).slice(0, 1).map((day) => (
                    <View key={day.date} style={[styles.weatherDayRow, { borderBottomWidth: 0 }]}>
                      <View style={styles.weatherDayLeft}>
                        <Ionicons name="thermometer-outline" size={18} color="#999" />
                        <Text style={styles.weatherDayLabelMuted}>
                          {new Date(day.date + 'T00:00:00').toLocaleDateString('en-US', { month: 'short' })} avg
                        </Text>
                      </View>
                      <View style={styles.weatherDayRight}>
                        {day.temperature != null && (
                          <Text style={styles.weatherDayTemp}>{convertTemp(day.temperature, temperatureUnit)}°{temperatureUnit}</Text>
                        )}
                      </View>
                    </View>
                  ))}
                </View>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Animated Map Section */}
      <Animated.View style={[styles.mapWrapper, { height: mapHeight }]}>
        <MapSection
          cityName={searchMode.active ? null : currentCity}
          recommendations={searchMode.active ? [] : recommendedPlaces}
          locations={searchMode.active ? searchModeLocations : []}
          focusLocation={
            searchMode.active && activeSearchLocation
              ? {
                  latitude: activeSearchLocation.lat,
                  longitude: activeSearchLocation.lon,
                  latitudeDelta: 0.01,
                  longitudeDelta: 0.01,
                }
              : null
          }
          highlightedPlaceId={
            searchMode.active ? searchMode.results[searchMode.currentIndex]?.id : null
          }
          onMarkerPress={(location) => analyticsService.trackMarkerClick(location)}
          onCalloutPress={(location) => {
            if (searchMode.active) {
              const r = searchMode.results.find((p) => String(p.id) === String(location.id));
              if (r) {
                setSelectedPlaceForInsights({ id: r.id, title: r.name, displayCategory: r.category, tag: r.category, ...r });
                setInsightsModalVisible(true);
              }
            } else {
              const placeData = recommendedPlaces.find(p => p.id === location.id);
              if (placeData) handleCardPress(placeData);
            }
          }}
        />

        {/* Search cards overlayed on top of map */}
        {searchMode.active && (
          <View style={styles.searchResultsOverlay}>
            <FlatList
              ref={searchCardListRef}
              data={searchMode.results}
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              keyExtractor={(item) => String(item.id)}
              onScrollToIndexFailed={(info) => {
                const fallbackOffset = Math.max(0, info.index) * SEARCH_CARD_PAGE_WIDTH;
                searchCardListRef.current?.scrollToOffset({ offset: fallbackOffset, animated: false });
              }}
              onMomentumScrollEnd={(e) => {
                const index = Math.round(e.nativeEvent.contentOffset.x / SEARCH_CARD_PAGE_WIDTH);
                setSearchMode((prev) => ({ ...prev, currentIndex: index }));
              }}
              renderItem={({ item, index }) => (
                <SearchResultCard
                  item={item}
                  viewportWidth={SEARCH_CARD_PAGE_WIDTH}
                  index={index}
                  total={searchMode.results.length}
                  isFavorite={isFavorite(item.id)}
                  onToggleFavorite={() => handleToggleFavorite(item.id, item)}
                  onPress={() => {
                    setSelectedPlaceForInsights({
                      id: item.id,
                      title: item.name,
                      name: item.name,
                      displayCategory: item.category || '',
                      tag: item.category || '',
                      image: item.image,
                      rating: item.rating,
                      city: item.city,
                      tags: item.tags,
                    });
                    analyticsService.trackModalOpen({ id: item.id, name: item.name });
                    setInsightsModalVisible(true);
                  }}
                  accentColor={activePlan?.iconColor || '#ae3cff'}
                />
              )}
            />
          </View>
        )}
      </Animated.View>

      {/* Map Drag Handle */}
      <View style={styles.swipeHandleContainer} {...mapPanResponder.panHandlers}>
        <TouchableOpacity
          onPress={toggleMapVisibility}
          style={styles.swipeHandleTouchable}
        >
          <Ionicons
            name={isMapVisible ? 'chevron-up' : 'chevron-down'}
            size={18}
            color="#bbb"
          />
        </TouchableOpacity>
      </View>

      {/* Main Content Scroll */}
      <ScrollView
        ref={scrollViewRef}
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        onScroll={handleScroll}
        onLayout={handleScrollViewLayout}
        scrollEventThrottle={16}
      >
        {searchMode.active ? (
          <View style={styles.section}>
            <View style={styles.sectionHeaderTouchable}>
              <Text style={styles.sectionTitle}>Similar places</Text>
            </View>

            {isLoadingSimilarPlaces ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator size="small" color={activePlan?.iconColor || '#ae3cff'} />
                <Text style={styles.loadingText}>Finding similar places...</Text>
              </View>
            ) : similarPlaces.length === 0 ? (
              <View style={styles.emptyContainer}>
                <Ionicons name="search-outline" size={40} color="#ccc" />
                <Text style={styles.emptyText}>No similar places found</Text>
              </View>
            ) : (
              <View style={styles.gridContainer}>
                {similarPlaces.map((item, itemIndex) => (
                  <AnalyticsTrackedRecommendationCard
                    key={`similar-${item.id}-${itemIndex}`}
                    cardData={item}
                    surface="search_similar"
                    rank={itemIndex}
                    isFavorite={isFavorite(item.id)}
                    onToggleFavorite={() => handleToggleFavorite(item.id, item)}
                    onVisibilityCheck={registerVisibilityChecker}
                    onPress={handleCardPress}
                    style={{
                      width: gridCardWidth,
                      marginBottom: 20,
                      marginRight: 0,
                    }}
                  />
                ))}
              </View>
            )}
          </View>
        ) : isLoading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={activePlan?.iconColor || '#ae3cff'} />
            <Text style={styles.loadingText}>{t("Loading_recommendations")}</Text>
          </View>
        ) : error ? (
          <View style={styles.errorContainer}>
            <Ionicons name="alert-circle-outline" size={48} color="#ff6b6b" />
            <Text style={styles.errorText}>{t("Failed_to_load_recommendations")}</Text>
            <Text style={styles.errorSubtext}>{error}</Text>
            <TouchableOpacity 
              style={[styles.retryButton, { backgroundColor: activePlan?.iconColor || '#ae3cff' }]}
              onPress={() => fetchRecommendations(currentCity)}
            >
              <Text style={styles.retryButtonText}>{t("Retry")}</Text>
            </TouchableOpacity>
          </View>
        ) : filteredSections.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Ionicons name="location-outline" size={48} color="#ccc" />
            <Text style={styles.emptyText}>{t("No_recommendations_available")}</Text>
            <Text style={styles.emptySubtext}>{t("Try_selecting_a_different_city_or_filter")}</Text>
          </View>
        ) : (
          <>
            {/* Smart Recommendations Section */}
            {smartRecommendations.length > 0 && selectedFilter === 'All' && (
              <View style={styles.section}>
                <View style={styles.tripbagHeader}>
                  <Ionicons name="sparkles" size={20} color={activePlan?.iconColor || "#ae3cff"} style={{ marginRight: 8 }} />
                  <Text style={styles.tripbagTitle}>{t("Based_off_your_Tripbag")}</Text>
                </View>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.cardsContainerHorizontal}
                  onScroll={handleHorizontalScroll}
                  scrollEventThrottle={250}
                >
                  {smartRecommendations.map((item, itemIndex) => (
                    <View key={`smart-${item.id}-${itemIndex}`} style={styles.smartCardContainer}>
                      <View style={styles.smartCardWrapper}>
                        <AnalyticsTrackedRecommendationCard
                          cardData={item}
                          surface="smart_recommendations"
                          rank={itemIndex}
                          isFavorite={isFavorite(item.id)}
                          onToggleFavorite={() => handleToggleFavorite(item.id, item)}
                          onVisibilityCheck={registerVisibilityChecker}
                          onPress={handleCardPress}
                        />
                      </View>
                    </View>
                  ))}
                </ScrollView>
              </View>
            )}

            {/* Interleaved Weather Alerts and Regular Sections */}
            {interleavedSections.map((sectionObj) => {
              if (sectionObj.type === 'weather') {
                const alert = sectionObj.data;
                return (
                  <View key={sectionObj.key} style={styles.section}>
                    <View style={styles.weatherAlertHeader}>
                      <Ionicons
                        name={
                          alert.weather === 'Rain' || alert.weather === 'Drizzle' ? 'rainy' :
                          alert.weather === 'Thunderstorm' ? 'thunderstorm' :
                          alert.weather === 'Snow' ? 'snow' : 'sunny'
                        }
                        size={20}
                        color="#e67e22"
                        style={{ marginRight: 8 }}
                      />
                      <Text style={styles.weatherAlertTitle}>{alert.label}</Text>
                    </View>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.cardsContainerHorizontal}
                      onScroll={handleHorizontalScroll}
                      scrollEventThrottle={250}
                    >
                      {alert.recommendations.map((rec, recIndex) => (
                        <View key={`walert-${sectionObj.key}-${rec.id}-${recIndex}`} style={styles.smartCardContainer}>
                          <AnalyticsTrackedRecommendationCard
                            cardData={rec}
                            surface="weather_alert"
                            rank={recIndex}
                            isFavorite={isFavorite(rec.id)}
                            onToggleFavorite={() => handleToggleFavorite(rec.id, rec)}
                            onVisibilityCheck={registerVisibilityChecker}
                            onPress={handleCardPress}
                          />
                        </View>
                      ))}
                    </ScrollView>
                  </View>
                );
              } else {
                // Regular section
                const section = sectionObj.data;
                const sectionIndex = filteredSections.indexOf(section);
                return (
                  <View key={sectionObj.key} style={styles.section}>
                    <TouchableOpacity
                      style={styles.sectionHeaderTouchable}
                      disabled={!section.targetFilter}
                      onPress={() => handleFilterChange(section.targetFilter)}
                    >
                      <Text style={styles.sectionTitle}>
                        {section.title}
                      </Text>
                      {section.targetFilter && (
                        <Ionicons
                          name="chevron-forward"
                          size={20}
                          color="#333"
                          style={{ marginLeft: 4, marginTop: 2 }}
                        />
                      )}
                    </TouchableOpacity>

                    {selectedFilter === 'All' && sortMode === 'default' ? (
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={styles.cardsContainerHorizontal}
                        onScroll={handleHorizontalScroll}
                        scrollEventThrottle={250}
                      >
                        {section.data.map((item, itemIndex) => (
                          <AnalyticsTrackedRecommendationCard
                            key={`${sectionIndex}-${item.id}-${itemIndex}`}
                            cardData={item}
                            surface={section.targetFilter || 'explore'}
                            rank={itemIndex}
                            isFavorite={isFavorite(item.id)}
                            onToggleFavorite={() => handleToggleFavorite(item.id, item)}
                            onVisibilityCheck={registerVisibilityChecker}
                            onPress={handleCardPress}
                          />
                        ))}
                      </ScrollView>
                    ) : (
                      <View style={styles.gridContainer}>
                        {section.data.map((item, itemIndex) => (
                          <AnalyticsTrackedRecommendationCard
                            key={`${sectionIndex}-${item.id}-${itemIndex}`}
                            cardData={item}
                            surface={selectedFilter}
                            rank={itemIndex}
                            isFavorite={isFavorite(item.id)}
                            onToggleFavorite={() => handleToggleFavorite(item.id, item)}
                            onVisibilityCheck={registerVisibilityChecker}
                            onPress={handleCardPress}
                            style={{
                                width: gridCardWidth,
                                marginBottom: 20,
                                marginRight: 0
                            }}
                          />
                        ))}
                      </View>
                    )}
                  </View>
                );
              }
            })}

            {/* Infinite Scroll Grid — new POIs loaded on demand (only on "All" tab) */}
            {selectedFilter === 'All' && sortMode === 'default' && infiniteScrollPlaces.length > 0 && (
              <View style={styles.section}>
                <View style={styles.sectionHeaderTouchable}>
                  <Text style={styles.sectionTitle}>{t("More_to_explore")}</Text>
                </View>
                <View style={styles.gridContainer}>
                  {infiniteScrollPlaces.map((item, itemIndex) => (
                    <AnalyticsTrackedRecommendationCard
                      key={`inf-${item.id}-${itemIndex}`}
                      cardData={item}
                      surface="infinite_scroll"
                      rank={recommendedPlaces.length + itemIndex}
                      isFavorite={isFavorite(item.id)}
                      onToggleFavorite={() => handleToggleFavorite(item.id, item)}
                      onVisibilityCheck={registerVisibilityChecker}
                      onPress={handleCardPress}
                      style={{
                        width: gridCardWidth,
                        marginBottom: 20,
                        marginRight: 0,
                      }}
                    />
                  ))}
                </View>
              </View>
            )}

            {/* Loading indicator for infinite scroll */}
            {selectedFilter === 'All' && isLoadingMore && (
              <View style={styles.loadingMoreContainer}>
                <ActivityIndicator size="small" color={activePlan?.iconColor || '#ae3cff'} />
                <Text style={styles.loadingMoreText}>{t("Loading_more_places")}</Text>
              </View>
            )}

            {/* End-of-feed indicator */}
            {selectedFilter === 'All' && !hasMorePages && infiniteScrollPlaces.length > 0 && (
              <View style={styles.endOfFeedContainer}>
                <Text style={styles.endOfFeedText}>{t("Youve_seen_all_the_places")}</Text>
              </View>
            )}
          </>
        )}

        <View style={styles.bottomSpacer} />
      </ScrollView>

      {/* Bottom Navigation Bar */}
      <BottomNavigationBar activeTab="Explore" />

      {/* Analytics Debug Panel */}
      <AnalyticsEventDebugPanel visible={showDebugPanel} />

      {/* Date Picker Modal */}
      <TripDateRangeModal
        visible={isDatePickerVisible}
        onClose={() => setDatePickerVisible(false)}
        onSelect={handleDateChange}
        initialStartDate={startDate}
        initialEndDate={endDate}
      />

      {/* AI Insights Modal */}
      <PlaceInsightsModal
        visible={insightsModalVisible}
        onClose={(activePlace) => {
          // Fire modal_dwell event before closing
          analyticsService.trackModalClose();
          setInsightsModalVisible(false);
          // Update selected place to whichever place was active when modal closed
          if (activePlace?.id) {
            setSelectedPlaceForInsights((prev) => ({
              ...prev,
              id: activePlace.id,
              place_id: activePlace.id,
              title: activePlace.name,
              name: activePlace.name,
              displayCategory: activePlace.category,
              tag: activePlace.category,
            }));
          }
          // Only show feedback modal if both pre and post visit ratings aren't already set
                    
          const hasBothRatings = activePlace?.preVisitInterest > 0 && activePlace?.postVisitRating > 0;
          if (!hasBothRatings && Math.random() < FEEDBACK_MODAL_CHANCE) {
            setShowFeedbackModal(true);
          }
        }}
        placeId={selectedPlaceForInsights?.id || selectedPlaceForInsights?.place_id}
        placeName={selectedPlaceForInsights?.title || selectedPlaceForInsights?.name}
        placeCategory={selectedPlaceForInsights?.displayCategory || selectedPlaceForInsights?.tag || ''}
        planId={activePlan?.backendId}
        placeData={selectedPlaceForInsights || {}}
        onNavigateToPlace={(placeId) => {
          // Close current modal (fires modal_dwell for previous place)
          analyticsService.trackModalClose();
          setInsightsModalVisible(false);
          // Find the place from recommendations
          const allPlaces = [...recommendedPlaces, ...smartRecommendations];
          const place = allPlaces.find(p => p.id === placeId || p.place_id === placeId);
          if (place) {
            setTimeout(() => {
              setSelectedPlaceForInsights(place);
              analyticsService.trackModalOpen({
                id: placeId,
                name: place.title || place.name,
                displayCategory: place.displayCategory,
                tag: place.tag,
                surface: place.surface,
              });
              setInsightsModalVisible(true);
            }, 300);
          }
        }}
      />

      {/* Feedback Modal - auto-shows after insights modal closes */}
      <PlaceFeedbackModal
        visible={showFeedbackModal}
        onClose={() => {
          setShowFeedbackModal(false);
          setSelectedPlaceForInsights(null);
        }}
        placeId={selectedPlaceForInsights?.id || selectedPlaceForInsights?.place_id}
        placeName={selectedPlaceForInsights?.title || selectedPlaceForInsights?.name}
        placeCategory={selectedPlaceForInsights?.displayCategory || selectedPlaceForInsights?.tag || ''}
      />
    </View>
  );
};

/**
 * Stylesheet for ExploreScreen component
 */
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
  },
  topBar: {
    width: '100%',
    paddingBottom: 12,
  },
  searchOnlyTopBar: {
    width: '100%',
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#ececec',
  },
  searchOnlySafeArea: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 10,
  },
  searchOnlySearchContainer: {
    width: '100%',
    alignSelf: 'stretch',
    flex: 0,
    minWidth: 0,
  },
  safeArea: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 6,
    paddingBottom: 16,
  },
  smarttravel: {
    fontSize: 20,
    fontFamily: 'OceanTrace',
    color: Color.colorWhite,
    fontWeight: '500',
  },
  upperBar: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 12,
    gap: 10,
  },
  locationWeatherContainer: {
    flexShrink: 1,
  },
  cityWeatherRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 6,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
  },
  locationText: {
    fontSize: 16,
    fontFamily: FontFamily.interSemiBold,
    fontWeight: '700',
    color: Color.colorLemonchiffon,
  },
  weatherDateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  weatherText: {
    fontSize: 10,
    fontFamily: FontFamily.interSemiBold,
    fontWeight: '700',
    color: Color.colorLemonchiffon,
    flexShrink: 1,
  },
  dateRangeButtonTop: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: 7,
    paddingVertical: 3,
    gap: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    borderRadius: 14,
  },
  dateRangeTextTop: {
    fontSize: 10,
    fontFamily: FontFamily.interSemiBold,
    fontWeight: '700',
    color: Color.colorLemonchiffon,
  },
  searchContainer: {
    flex: 1,
    minWidth: 100,
    backgroundColor: Color.colorWhite,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
  },
  searchPlaceholder: {
    fontSize: 13,
    fontFamily: FontFamily.interRegular,
    color: '#ccc',
    marginLeft: 8,
    flex: 1,
  },
  filterScrollView: {
    flex: 1,
    paddingHorizontal: 16,
  },
  filterScrollContent: {
    gap: 8,
    paddingRight: 16,
  },
  filterControlsRow: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: 16,
  },
  dateRangeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1.5,
    marginRight: 8,
  },
  dateRangeText: {
    fontFamily: FontFamily.interSemiBold,
    fontWeight: '600',
    fontSize: 12,
  },
  filterButton: {
    backgroundColor: 'rgba(255, 255, 255, 0.3)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
  },
  sortButton: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 4,
  },
  allFilterButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  filterButtonActive: {
    backgroundColor: '#fef08a',
  },
  filterButtonText: {
    color: Color.colorWhite,
    fontFamily: FontFamily.interMedium,
    fontWeight: '600',
    fontSize: 12,
  },
  filterButtonTextActive: {
    color: '#333',
  },
  mapWrapper: {
    marginHorizontal: MAP_HORIZONTAL_MARGIN,
    marginTop: 6,
    backgroundColor: '#fff',
    overflow: 'hidden',
    borderRadius: 16,
  },
  swipeHandleContainer: {
    backgroundColor: '#fff',
    alignItems: 'center',
    paddingVertical: 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#e0e0e0',
  },
  swipeHandleTouchable: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    paddingHorizontal: 40,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingTop: 10,
  },
  section: {
    marginBottom: 24,
  },
  sectionHeaderTouchable: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SIDE_PADDING,
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#333',
    fontFamily: FontFamily.interSemiBold,
  },
  cardsContainerHorizontal: {
    paddingLeft: SIDE_PADDING,
    paddingRight: 8,
  },
  gridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    paddingHorizontal: SIDE_PADDING,
  },
  bottomSpacer: {
    height: 100,
  },
  // Search-results overlay
  searchResultsOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 6,
    zIndex: 5,
  },
  loadingMoreContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 20,
    gap: 10,
  },
  loadingMoreText: {
    fontSize: 14,
    color: '#999',
    fontFamily: FontFamily.interMedium,
  },
  endOfFeedContainer: {
    alignItems: 'center',
    paddingVertical: 20,
  },
  endOfFeedText: {
    fontSize: 14,
    color: '#bbb',
    fontFamily: FontFamily.interMedium,
  },
  tripbagHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SIDE_PADDING,
    marginBottom: 16,
  },
  tripbagTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#333',
    fontFamily: FontFamily.interSemiBold,
  },
  smartCardContainer: {
    marginRight: 15,
  },
  smartCardWrapper: {
    marginBottom: 8,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 60,
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
    color: '#666',
    fontFamily: FontFamily.interMedium,
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 60,
    paddingHorizontal: 40,
  },
  errorText: {
    marginTop: 16,
    fontSize: 18,
    fontWeight: '600',
    color: '#ff6b6b',
    fontFamily: FontFamily.interSemiBold,
    textAlign: 'center',
  },
  errorSubtext: {
    marginTop: 8,
    fontSize: 14,
    color: '#999',
    fontFamily: FontFamily.interRegular,
    textAlign: 'center',
  },
  retryButton: {
    marginTop: 24,
    backgroundColor: Color.colorPlum,
    paddingHorizontal: 32,
    paddingVertical: 12,
    borderRadius: 8,
  },
  retryButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    fontFamily: FontFamily.interSemiBold,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 60,
  },
  emptyText: {
    marginTop: 16,
    fontSize: 18,
    fontWeight: '600',
    color: '#999',
    fontFamily: FontFamily.interSemiBold,
  },
  emptySubtext: {
    marginTop: 8,
    fontSize: 14,
    color: '#bbb',
    fontFamily: FontFamily.interRegular,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-start',
    paddingTop: 100, 
    paddingLeft: 20,
  },
  modalContent: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    width: 200,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 5,
  },
  categoryModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-start',
    paddingTop: 100,
    paddingRight: 20,
    alignItems: 'flex-end',
  },
  categoryModalContent: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    width: 240,
    maxHeight: 360,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 5,
  },
  modalTitle: {
    fontSize: 14,
    color: '#999',
    marginBottom: 12,
    fontFamily: FontFamily.interMedium,
  },
  cityOption: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  cityOptionSelected: {
    backgroundColor: '#f9f9f9',
  },
  cityOptionText: {
    fontSize: 16,
    color: '#333',
    fontFamily: FontFamily.interMedium,
  },
  cityOptionTextSelected: {
    color: Color.colorPlum,
    fontWeight: '600',
  },
  weatherAlertHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SIDE_PADDING,
    marginBottom: 16,
  },
  weatherAlertTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#333',
    fontFamily: FontFamily.interSemiBold,
    flex: 1,
  },
  weatherButtonTop: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    paddingHorizontal: 7,
    paddingVertical: 3,
    gap: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    borderRadius: 14,
  },
  weatherModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-start',
    paddingTop: 100,
    paddingLeft: 20,
  },
  weatherModalContent: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    width: 280,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 5,
  },
  weatherDayRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  weatherDayLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  weatherDayRight: {
    alignItems: 'flex-end',
  },
  weatherDayLabel: {
    fontSize: 13,
    fontFamily: FontFamily.interMedium,
    color: '#333',
  },
  weatherDayLabelMuted: {
    fontSize: 13,
    fontFamily: FontFamily.interMedium,
    color: '#999',
  },
  weatherDayDesc: {
    fontSize: 12,
    fontFamily: FontFamily.interRegular,
    color: '#666',
    textTransform: 'capitalize',
  },
  weatherDayTemp: {
    fontSize: 14,
    fontFamily: FontFamily.interSemiBold,
    fontWeight: '600',
    color: '#333',
  },
  weatherAverageSection: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#e0e0e0',
  },
  weatherAverageLabel: {
    fontSize: 11,
    fontFamily: FontFamily.interMedium,
    color: '#999',
    marginBottom: 4,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
});

export default ExploreScreen;