/**
 * ExploreScreen component - Main exploration screen for discovering places
 * @file ExploreScreen.js
 * @module screens/ExploreScreen
 * @description Main screen for exploring recommended places with filtering, search, and map integration
 */

import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Animated,
  Dimensions,
  Modal,
  TouchableWithoutFeedback,
  ActivityIndicator,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import WeatherEveningHot1 from '../assets/Weather-Evening-Hot-1.svg';
import MapSection from '../components/MapSection';
import RecommendationCard from '../components/RecommendationCard';
import BottomBar from '../components/BottomBar';
import { useFavorites } from '../contexts/FavoritesContext';
import {
  FontFamily,
  Color,
} from '../GlobalStyles';
import mockRecommendationsData from '../mockData/recommendationsResponse.json';

// Screen dimensions for responsive layout
const { width: SCREEN_WIDTH } = Dimensions.get('window');
const SIDE_PADDING = 20;
const GAP = 15;

// API configuration
const API_BASE_URL = Constants.expoConfig?.extra?.backendUrl || 'http://10.249.94.128:5000';
const TEST_MODE = Constants.expoConfig?.extra?.testModeFrontend === 'true';
const USER_ID = 'u0001'; // Fixed user ID

/**
 * Helper function to format category_type strings for display
 * @param {string|Array} categoryType - Raw category type (e.g., "historical_landmarks" or ["attraction", "museum"])
 * @returns {string} Formatted category type (e.g., "Historical Landmarks" or "Attraction")
 * @example
 * formatCategoryType("historical_landmarks"); // Returns "Historical Landmarks"
 * formatCategoryType(["attraction", "museum"]); // Returns "Attraction"
 */
const formatCategoryType = (categoryType) => {
  if (!categoryType) return 'Other';

  // If it's an array, take the first element
  if (Array.isArray(categoryType)) {
    if (categoryType.length === 0) return 'Other';
    categoryType = categoryType[0];
  }

  // Must be a string at this point
  if (typeof categoryType !== 'string') return 'Other';

  return categoryType
    .split('_')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
};

/**
 * ExploreScreen component - Main exploration interface
 * @component
 * @param {Object} props - Component props
 * @param {Object} props.navigation - React Navigation object for screen transitions
 * @param {Object} props.route - Route object containing parameters
 * @param {Object} props.route.params - Route parameters including targetFilter
 * @returns {JSX.Element} Explore screen UI
 * @example
 * // Basic usage
 * <ExploreScreen navigation={navigation} route={route} />
 */
const ExploreScreen = ({ navigation, route = {} }) => {
  // State management
  const [selectedFilter, setSelectedFilter] = useState('All');
  const [currentCity, setCurrentCity] = useState('London');
  const [isCityModalVisible, setCityModalVisible] = useState(false);
  const [recommendedPlaces, setRecommendedPlaces] = useState([]);
  const [categoryFilters, setCategoryFilters] = useState(['All']);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);

  // Smart recommendations from tripbag
  const [smartRecommendations, setSmartRecommendations] = useState([]);
  const [recommendationContext, setRecommendationContext] = useState(null);
  const [isLoadingSmartRecs, setIsLoadingSmartRecs] = useState(false);

  // Favorites context
  const { toggleFavorite, isFavorite, favoritePlaces } = useFavorites();

  // Map visibility and animation
  const [isMapVisible, setIsMapVisible] = useState(true);
  const mapHeight = useRef(new Animated.Value(280)).current;
  const scrollViewRef = useRef(null);

  /**
   * Fetches recommended places from backend API or use mock data
   * @async
   * @param {string} city - City to fetch recommendations for
   * @param {string} [userId='u0001'] - User ID for personalized recommendations
   * @param {string} [travelDate='2025-12-10'] - Travel date for recommendations
   * @returns {Promise<void>}
   * @throws {Error} If API request fails
   */
  const fetchRecommendations = async (city, userId = 'u0001', travelDate = '2025-12-10') => {
    setIsLoading(true);
    setError(null);

    try {
      let data;

      // Check if test mode is enabled
      if (TEST_MODE) {
        console.log('🧪 Test Mode: Using mock data for recommendations');
        // Simulate network delay
        await new Promise(resolve => setTimeout(resolve, 500));
        // Use mock data
        data = mockRecommendationsData;
      } else {
        // Fetch from real API
        const response = await fetch(
          `${API_BASE_URL}/api/feed/recommended?user_id=${userId}&city=${city}&travel_date=${travelDate}`
        );

        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);
        }

        data = await response.json();

      }

      
      // Extract category filters from category_list
      if (data.category_list && Array.isArray(data.category_list)) {
        const filters = ['All', ...data.category_list.map(cat => formatCategoryType(cat.category))];
        setCategoryFilters(filters);
      } else {
        setCategoryFilters(['All']);
      }


      // Transform API data to match component format
      const recs = Array.isArray(data.recommendations) ? data.recommendations : [];
      if (!Array.isArray(data.recommendations)) {
        console.warn('No recommendations array returned from API, falling back to empty list');
      }

      const transformedData = recs.map(item => {
        const imageUrl = item.image || 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=300&h=300&fit=crop';
        
        // Log image URLs for debugging
        if (item.image && item.image !== '') {
          console.log(`Image for ${item.title}:`, item.image);
        }



        // Get primary category_type for display
        const primaryCategoryType = item.category_type && item.category_type.length > 0
          ? formatCategoryType(item.category_type[0])
          : 'Other';

        return {
          id: item.id,
          title: item.title,
          location: item.location,
          rating: parseFloat(item.rating) || 0,
          price: item.price && item.price !== 'None' ? item.price : 'NULL',
          image: imageUrl,
          category: item.category,
          categoryTypes: item.category_type || [],
          displayCategory: primaryCategoryType,
          tag: primaryCategoryType,
          cuisine: 'NULL',
          openTime: item.currentOpeningHours && item.currentOpeningHours !== 'None' ? item.currentOpeningHours : null,
          confidence: item.confidence,
          date: item.date,
          lat: item.lat,
          lon: item.lon,
        };
      });

      setRecommendedPlaces(transformedData);
    } catch (err) {
      console.error('Error fetching recommendations:', err);
      setError(err.message);
      setRecommendedPlaces([]);
      setCategoryFilters(['All']);
    } finally {
      setIsLoading(false);
    }
  };

  // Fetch data when city changes
  useEffect(() => {
    fetchRecommendations(currentCity);
  }, [currentCity]);

  /**
   * Fetches smart recommendations based on places in tripbag
   * @async
   * @returns {Promise<void>}
   */
  const fetchSmartRecommendations = async () => {
    // Only fetch if we have places in the tripbag
    if (!favoritePlaces || favoritePlaces.length === 0) {
      setSmartRecommendations([]);
      setRecommendationContext(null);
      return;
    }

    // Extract place IDs from favorite places
    const savedPlaceIds = favoritePlaces.map(place => place.id);

    setIsLoadingSmartRecs(true);

    try {
      const response = await fetch(`${API_BASE_URL}/api/tripbag/smart_recommend`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          user_id: USER_ID,
          saved_places: savedPlaceIds,
        }),
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();

      // Store context information
      setRecommendationContext({
        contextUsed: data.context_used,
        tripbagWeights: data.tripbag_weights,
      });

      // Fetch full details for each recommendation
      const recommendationsWithDetails = await Promise.all(
        (data.recommendations || []).map(async (rec) => {
          try {
            const detailsResponse = await fetch(
              `${API_BASE_URL}/api/destination/details?id=${rec.place_id}`
            );

            if (detailsResponse.ok) {
              const details = await detailsResponse.json();

              return {
                id: rec.place_id,
                title: details.name || rec.name,
                category: details.category || rec.category,
                tag: formatCategoryType(details.category_type || rec.category_type),
                categoryType: formatCategoryType(details.category_type || rec.category_type),
                location: details.city || rec.city,
                city: details.city || rec.city,
                prediction: rec.prediction,
                image: details.images?.[0] || details.image || 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=300&h=300&fit=crop',
                rating: details.rating || null,
                cuisine: details.cuisine || null,
                openTime: details.opening_hours || null,
                price: details.price || null,
              };
            } else {
              // Fallback if details fetch fails
              return {
                id: rec.place_id,
                title: rec.name,
                category: rec.category,
                tag: formatCategoryType(rec.category_type),
                categoryType: formatCategoryType(rec.category_type),
                location: rec.city,
                city: rec.city,
                prediction: rec.prediction,
                image: 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=300&h=300&fit=crop',
                rating: null,
                cuisine: null,
                openTime: null,
                price: null,
              };
            }
          } catch (error) {
            console.error(`Error fetching details for ${rec.place_id}:`, error);
            // Return basic info on error
            return {
              id: rec.place_id,
              title: rec.name,
              category: rec.category,
              tag: formatCategoryType(rec.category_type),
              categoryType: formatCategoryType(rec.category_type),
              location: rec.city,
              city: rec.city,
              prediction: rec.prediction,
              image: 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=300&h=300&fit=crop',
              rating: null,
              cuisine: null,
              openTime: null,
              price: null,
            };
          }
        })
      );

      setSmartRecommendations(recommendationsWithDetails);
      console.log('Smart recommendations fetched:', recommendationsWithDetails.length);

    } catch (error) {
      console.error('Error fetching smart recommendations:', error);
      setSmartRecommendations([]);
    } finally {
      setIsLoadingSmartRecs(false);
    }
  };

  // Fetch smart recommendations when tripbag changes
  useEffect(() => {
    fetchSmartRecommendations();
  }, [favoritePlaces]);

  /**
   * Listens to route params and auto-switches the selected filter
   */
  useEffect(() => {
    const targetFilter = route?.params?.targetFilter;
    if (targetFilter) {
      setSelectedFilter(targetFilter);
      // Optional: scroll to top
      if (scrollViewRef.current) {
        scrollViewRef.current.scrollTo({ y: 0, animated: true });
      }
    }
  }, [route]); // Dependency only needs to watch route changes

  /**
   * Groups data by specified field (tag, category, etc.)
   * @param {Array} data - Array of place objects to group
   * @param {string} [groupByField='tag'] - Field to group by
   * @returns {Array} Array of grouped sections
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
   * Gets filtered sections based on selected filter
   * @returns {Array} Array of section objects for rendering
   */
  const getFilteredSections = () => {
    if (recommendedPlaces.length === 0) {
      return [];
    }

    if (selectedFilter === 'All') {
      // Group all places by their display category
      const byCategory = {};

      // Initialize categories based on available filters
      categoryFilters.forEach(filter => {
        if (filter !== 'All') {
          byCategory[filter] = [];
        }
      });

      recommendedPlaces.forEach(place => {
        // Add place to all its applicable category types
        if (place.categoryTypes && Array.isArray(place.categoryTypes)) {
          place.categoryTypes.forEach(catType => {
            const formattedCat = formatCategoryType(catType);
            if (byCategory[formattedCat]) {
              byCategory[formattedCat].push(place);
            }
          });
        }

        // Also add to display category if not already added
        if (byCategory[place.displayCategory] &&
          !byCategory[place.displayCategory].some(p => p.id === place.id)) {
          byCategory[place.displayCategory].push(place);
        }
      });

      const sections = [];

      // Add a mixed popular section with first item from each category
      const popularMix = Object.values(byCategory)
        .filter(arr => arr.length > 0)
        .map(arr => arr[0]);

      if (popularMix.length > 0) {
        sections.push({
          title: `See what is popular in ${currentCity}!`,
          data: popularMix
        });
      }

      // Add category sections for categories that have items
      Object.keys(byCategory).forEach(category => {
        if (byCategory[category].length > 0) {
          sections.push({
            title: `Explore ${category}`,
            data: byCategory[category].slice(0, 3),
            targetFilter: category
          });
        }
      });

      return sections;
    } else {
      // Filter by selected category - match against category_type array
      const filtered = recommendedPlaces.filter(place => {
        return place.categoryTypes.some(catType =>
          formatCategoryType(catType) === selectedFilter
        ) || place.displayCategory === selectedFilter;
      });

      if (filtered.length === 0) {
        return [];
      }
      return groupDataByTag(filtered, 'tag');
    }
  };

  /**
   * Handles toggling favorite status for a place
   * @param {string} placeId - ID of the place
   * @param {Object} placeData - Full place data object
   */
  const handleToggleFavorite = (placeId, placeData) => {
    toggleFavorite(placeId, placeData);
  };

  /**
   * Helper function to extract matched tags for a specific place
   * @param {Object} place - Place object
   * @returns {Array<string>} Array of matching tag names
   */
  const getMatchingTagsForPlace = (place) => {
    if (!recommendationContext || !recommendationContext.tripbagWeights) return [];

    const matchedTags = Object.keys(recommendationContext.tripbagWeights)
      .filter(key => key.startsWith('tag_'))
      .map(key => key.replace('tag_', ''));

    const placeCategoryType = place.categoryType?.toLowerCase() || '';

    // Filter tags that match this place's category_type
    return matchedTags.filter(tag => {
      const tagLower = tag.toLowerCase();
      return placeCategoryType === tagLower || placeCategoryType.includes(tagLower);
    }).map(tag => {
      // Capitalize for display
      return tag.charAt(0).toUpperCase() + tag.slice(1);
    });
  };

  /**
   * Handles filter change and scrolls to top
   * @param {string} filter - New filter to apply
   */
  const handleFilterChange = (filter) => {
    setSelectedFilter(filter);
    if (scrollViewRef.current) {
      scrollViewRef.current.scrollTo({ y: 0, animated: true });
    }
  };

  /**
   * Toggles map visibility with animation
   */
  const toggleMapVisibility = () => {
    const toValue = isMapVisible ? 0 : 280;
    setIsMapVisible(!isMapVisible);
    Animated.timing(mapHeight, {
      toValue,
      duration: 300,
      useNativeDriver: false,
    }).start();
  };

  // Calculate grid card width for responsive layout
  const gridCardWidth = (SCREEN_WIDTH - (SIDE_PADDING * 2) - GAP) / 2;

  /**
   * Handles city change and resets UI state
   * @param {string} city - New city to set
   */
  const handleCityChange = (city) => {
    setCurrentCity(city);
    setCityModalVisible(false);
    setSelectedFilter('All');
    if (scrollViewRef.current) {
      scrollViewRef.current.scrollTo({ y: 0, animated: false });
    }
  };

  const filteredSections = getFilteredSections();

  return (
    <View style={styles.container}>
      {/* Top Gradient Bar */}
      <LinearGradient
        style={styles.topBar}
        locations={[0, 0.76]}
        colors={['#ae3cff', Color.colorPlum]}
      >
        <SafeAreaView edges={['top']} style={styles.safeArea}>
          <Text style={styles.smarttravel}>SmartTravel</Text>
        </SafeAreaView>

        {/* Location, Weather, and Search Bar */}
        <View style={styles.upperBar}>
          <View style={styles.locationWeatherContainer}>
            <TouchableOpacity
              style={styles.locationRow}
              onPress={() => setCityModalVisible(true)}
            >
              <Text style={styles.locationText}>{currentCity}</Text>
              <Ionicons name="caret-down" size={12} color={Color.colorLemonchiffon} style={{ marginLeft: 4 }} />
            </TouchableOpacity>

            <View style={styles.weatherRow}>
              <WeatherEveningHot1 width={12} height={12} />
              <Text style={styles.weatherText}>25c</Text>
              <View style={styles.eventsContainer}>
                <Ionicons name="calendar" size={10} color={Color.colorLemonchiffon} />
                <Text style={styles.weatherText}>1688 events</Text>
              </View>
            </View>
          </View>

          <View style={styles.searchContainer}>
            <Ionicons name="search" size={18} color="#ccc" />
            <TextInput
              style={styles.searchInput}
              placeholder="Where you want to go?"
              placeholderTextColor="#ccc"
            />
          </View>
        </View>

        {/* Filter Scroll Bar */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.filterScrollView}
          contentContainerStyle={styles.filterScrollContent}
        >
          {categoryFilters.map((filter) => (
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
        </ScrollView>
      </LinearGradient>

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
                <Text style={styles.modalTitle}>Select City</Text>
                {['Nottingham', 'London'].map((city) => (
                  <TouchableOpacity
                    key={city}
                    style={[
                      styles.cityOption,
                      currentCity === city && styles.cityOptionSelected
                    ]}
                    onPress={() => handleCityChange(city)}
                  >
                    <Text style={[
                      styles.cityOptionText,
                      currentCity === city && styles.cityOptionTextSelected
                    ]}>
                      {city}
                    </Text>
                    {currentCity === city && (
                      <Ionicons name="checkmark" size={18} color={Color.colorPlum} />
                    )}
                  </TouchableOpacity>
                ))}
              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>

      {/* Animated Map Section - Shows ALL POIs regardless of filter */}
      <Animated.View style={[styles.mapWrapper, { height: mapHeight }]}>
        <MapSection 
          city={currentCity} 
          recommendations={recommendedPlaces.filter(place => 
            place.lat != null && 
            place.lon != null && 
            !isNaN(place.lat) && 
            !isNaN(place.lon)
          )}
        /> 
      </Animated.View>

      {/* Map Toggle Handle */}
      <View style={styles.swipeHandleContainer}>
        <TouchableOpacity
          onPress={toggleMapVisibility}
          style={styles.swipeHandleTouchable}
        >
          <View style={styles.swipeIndicator} />
        </TouchableOpacity>
      </View>

      {/* Main Content Scroll */}
      <ScrollView
        ref={scrollViewRef}
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {isLoading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={Color.colorPlum} />
            <Text style={styles.loadingText}>Loading recommendations...</Text>
          </View>
        ) : error ? (
          <View style={styles.errorContainer}>
            <Ionicons name="alert-circle-outline" size={48} color="#ff6b6b" />
            <Text style={styles.errorText}>Failed to load recommendations</Text>
            <Text style={styles.errorSubtext}>{error}</Text>
            <TouchableOpacity
              style={styles.retryButton}
              onPress={() => fetchRecommendations(currentCity)}
            >
              <Text style={styles.retryButtonText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : filteredSections.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Ionicons name="location-outline" size={48} color="#ccc" />
            <Text style={styles.emptyText}>No recommendations available</Text>
            <Text style={styles.emptySubtext}>Try selecting a different city or filter</Text>
          </View>
        ) : (
          <>
            {/* Smart Recommendations Section - Based on Tripbag */}
            {smartRecommendations.length > 0 && selectedFilter === 'All' && (
              <View style={styles.section}>
                <View style={styles.tripbagHeader}>
                  <Ionicons name="sparkles" size={20} color="#ae3cff" style={{ marginRight: 8 }} />
                  <Text style={styles.tripbagTitle}>Based off of your Tripbag</Text>
                </View>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.cardsContainerHorizontal}
                >
                  {smartRecommendations.map((item, itemIndex) => (
                    <View key={`smart-${item.id}-${itemIndex}`} style={styles.smartCardContainer}>
                      <View style={styles.smartCardWrapper}>
                        <RecommendationCard
                          {...item}
                          showPrice={true}
                          isFavorite={isFavorite(item.id)}
                          onToggleFavorite={() => handleToggleFavorite(item.id, item)}
                        />
                      </View>
                      {/* AI Match Score - Below the card */}
                      <View style={styles.aiScoreBadge}>
                        <Ionicons name="analytics" size={12} color="#ae3cff" />
                        <Text style={styles.aiScoreText}>AI Match: {item.prediction.toFixed(1)}</Text>
                      </View>
                    </View>
                  ))}
                </ScrollView>
              </View>
            )}

            {/* Regular Filtered Sections */}
            {filteredSections.map((section, sectionIndex) => (
              <View key={sectionIndex} style={styles.section}>

                {/* Section Header */}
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

                {/* Horizontal Scroll for "All" filter, Grid for specific filters */}
                {selectedFilter === 'All' ? (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.cardsContainerHorizontal}
                  >
                    {section.data.map((item, itemIndex) => (
                      <RecommendationCard
                        key={`${sectionIndex}-${item.id}-${itemIndex}`}
                        {...item}
                        showPrice={true}
                        isFavorite={isFavorite(item.id)}
                        onToggleFavorite={() => handleToggleFavorite(item.id, item)}
                      />
                    ))}
                  </ScrollView>
                ) : (
                  <View style={styles.gridContainer}>
                    {section.data.map((item, itemIndex) => (
                      <RecommendationCard
                        key={`${sectionIndex}-${item.id}-${itemIndex}`}
                        {...item}
                        style={{
                          width: gridCardWidth,
                          marginBottom: 20,
                          marginRight: 0 
                      }} 
                      isFavorite={isFavorite(item.id)}
                      onToggleFavorite={() => handleToggleFavorite(item.id, item)}
                    />
                  ))}
                </View>
              )}

            </View>
            ))}
          </>
        )}

        {/* Bottom spacing for scroll */}
        <View style={styles.bottomSpacer} />
      </ScrollView>

      {/* Bottom Navigation Bar */}
      <BottomBar activeTab="Explore" />
    </View>
  );
};

/**
 * Stylesheet for ExploreScreen component
 * @type {Object}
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
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  locationWeatherContainer: {
    flex: 0.8,
    marginRight: 12,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  locationText: {
    fontSize: 16,
    fontFamily: FontFamily.interSemiBold,
    fontWeight: '700',
    color: Color.colorLemonchiffon,
  },
  weatherRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  weatherText: {
    fontSize: 10,
    fontFamily: FontFamily.interRegular,
    color: Color.colorLemonchiffon,
  },
  eventsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  searchContainer: {
    flex: 1.4,
    backgroundColor: Color.colorWhite,
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
  },
  searchInput: {
    fontSize: 13,
    fontFamily: FontFamily.interRegular,
    color: Color.colorBlack,
    flex: 1,
    marginLeft: 8,
  },
  filterScrollView: {
    marginTop: 12,
    paddingHorizontal: 16,
  },
  filterScrollContent: {
    gap: 8,
    paddingRight: 16,
  },
  filterButton: {
    backgroundColor: 'rgba(255, 255, 255, 0.3)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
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
    width: '100%',
    backgroundColor: '#fff',
    overflow: 'hidden',
  },
  swipeHandleContainer: {
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
    paddingVertical: 8,
    alignItems: 'center',
  },
  swipeHandleTouchable: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
  },
  swipeIndicator: {
    width: 40,
    height: 4,
    backgroundColor: '#ddd',
    borderRadius: 2,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingTop: 20,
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
  // Smart Recommendations from Tripbag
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
  aiScoreBadge: {
    backgroundColor: '#f5f0ff',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    borderWidth: 1,
    borderColor: '#e0d4ff',
  },
  aiScoreText: {
    color: '#ae3cff',
    fontSize: 11,
    fontWeight: '600',
    fontFamily: FontFamily.interSemiBold,
  },
  // Loading, Error, and Empty States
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
  // Modal Styles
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
});

export default ExploreScreen;