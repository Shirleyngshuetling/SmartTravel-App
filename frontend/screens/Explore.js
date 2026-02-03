/**
 * ExploreScreen component - Main exploration screen for discovering places
 * Updated with SearchModal integration
 * @file ExploreScreen.js
 * @module screens/ExploreScreen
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
  Alert,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import WeatherEveningHot1 from '../assets/Weather-Evening-Hot-1.svg';
import MapSection from '../components/MapSection';
import RecommendationCard from '../components/RecommendationCard';
import BottomBar from '../components/BottomBar';
import SearchModal from '../components/SearchModal';
import { useFavorites } from '../contexts/FavoritesContext';
import { usePlanContext } from '../contexts/PlanContext';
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
 * ExploreScreen component - Main exploration interface
 */
const ExploreScreen = ({ navigation, route = {} }) => {
  // Context hooks
  const { toggleFavorite, isFavorite, favoritePlaces, addToTripbag, removeFromTripbag } = useFavorites();
  const { currentCity, selectCity } = usePlanContext();
  
  // State management
  const [selectedFilter, setSelectedFilter] = useState('All');
  const [isCityModalVisible, setCityModalVisible] = useState(false);
  const [isSearchModalVisible, setSearchModalVisible] = useState(false);
  const [recommendedPlaces, setRecommendedPlaces] = useState([]);
  const [categoryFilters, setCategoryFilters] = useState(['All']);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);

  // Smart recommendations from tripbag
  const [smartRecommendations, setSmartRecommendations] = useState([]);
  const [recommendationContext, setRecommendationContext] = useState(null);
  const [isLoadingSmartRecs, setIsLoadingSmartRecs] = useState(false);
  
  // Map visibility and animation
  const [isMapVisible, setIsMapVisible] = useState(true);
  const mapHeight = useRef(new Animated.Value(280)).current;
  const scrollViewRef = useRef(null);

  /**
   * Fetches recommended places from backend API or use mock data
   */
  const fetchRecommendations = async (city, userId = 'u0001', travelDate = '2025-12-10') => {
    setIsLoading(true);
    setError(null);
    
    try {
      let data;
      
      if (TEST_MODE) {
        console.log('🧪 Test Mode: Using mock data for recommendations');
        await new Promise(resolve => setTimeout(resolve, 500));
        data = mockRecommendationsData;
      } else {
        const response = await fetch(
          `${API_BASE_URL}/api/feed/recommended?user_id=${userId}&city=${city}&travel_date=${travelDate}`
        );
        
        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        data = await response.json();
      }
      
      if (data.category_list && Array.isArray(data.category_list)) {
        const filters = ['All', ...data.category_list.map(cat => formatCategoryType(cat.category))];
        setCategoryFilters(filters);
      }
      
      const transformedData = data.recommendations.map(item => {
        const imageUrl = item.image || 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=300&h=300&fit=crop';
        
        if (item.image && item.image !== '') {
          console.log(`Image for ${item.title}:`, item.image);
        }
        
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
      
      setRecommendationContext({
        contextUsed: data.context_used,
        tripbagWeights: data.tripbag_weights,
      });
      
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
      if (scrollViewRef.current) {
        scrollViewRef.current.scrollTo({ y: 0, animated: true });
      }
    }
  }, [route]);

  /**
   * Handle search from SearchModal
   */
  const handleSearch = (searchData) => {
    console.log('Search data:', searchData);
    // Update city if destination was selected
    if (searchData.destination) {
      setCurrentCity(searchData.destination);
    }
    // You can add more logic here to filter by dates, guests, etc.
  };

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
   * Gets filtered sections based on selected filter
   */
  const getFilteredSections = () => {
    if (recommendedPlaces.length === 0) {
      return [];
    }

    if (selectedFilter === 'All') {
      const byCategory = {};
      
      categoryFilters.forEach(filter => {
        if (filter !== 'All') {
          byCategory[filter] = [];
        }
      });

      recommendedPlaces.forEach(place => {
        if (place.categoryTypes && Array.isArray(place.categoryTypes)) {
          place.categoryTypes.forEach(catType => {
            const formattedCat = formatCategoryType(catType);
            if (byCategory[formattedCat]) {
              byCategory[formattedCat].push(place);
            }
          });
        }
        
        if (byCategory[place.displayCategory] && 
            !byCategory[place.displayCategory].some(p => p.id === place.id)) {
          byCategory[place.displayCategory].push(place);
        }
      });

      const sections = [];
      
      const popularMix = Object.values(byCategory)
        .filter(arr => arr.length > 0)
        .map(arr => arr[0]);
      
      if (popularMix.length > 0) {
        sections.push({
          title: `See what is popular in ${currentCity}!`,
          data: popularMix
        });
      }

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
   */
  const handleToggleFavorite = async (placeId, placeData) => {
    const isCurrentlyFavorite = isFavorite(placeId);
    
    if (isCurrentlyFavorite) {
      // Remove from backend tripbag
      const success = await removeFromTripbag('u0001', placeId);
      if (!success) {
        Alert.alert('Error', 'Failed to remove from tripbag');
      }
    } else {
      // Add to backend tripbag
      const success = await addToTripbag('u0001', placeId, placeData);
      if (!success) {
        Alert.alert('Error', 'Failed to add to tripbag');
      }
    }
  };

  /**
   * Handles filter change and scrolls to top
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
   */
  const handleCityChange = (city) => {
    selectCity(city); // Use PlanContext to sync city across app
    setCityModalVisible(false);
    setSelectedFilter('All'); 
    if (scrollViewRef.current) {
      scrollViewRef.current.scrollTo({ y: 0, animated: false });
    }
  };

  const filteredSections = getFilteredSections();

  return (
    <View style={styles.container}>
      {/* Search Modal */}
      <SearchModal
        visible={isSearchModalVisible}
        onClose={() => setSearchModalVisible(false)}
        onSearch={handleSearch}
      />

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

          {/* Clickable Search Container */}
          <TouchableOpacity 
            style={styles.searchContainer}
            onPress={() => setSearchModalVisible(true)}
            activeOpacity={0.7}
          >
            <Ionicons name="search" size={18} color="#ccc" />
            <Text style={styles.searchPlaceholder}>Where you want to go?</Text>
          </TouchableOpacity>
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

      {/* Animated Map Section */}
      <Animated.View style={[styles.mapWrapper, { height: mapHeight }]}>
        <MapSection city={currentCity} recommendations={recommendedPlaces} /> 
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
            {/* Smart Recommendations Section */}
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

        <View style={styles.bottomSpacer} />
      </ScrollView>

      {/* Bottom Navigation Bar */}
      <BottomBar activeTab="Explore" />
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
  searchPlaceholder: {
    fontSize: 13,
    fontFamily: FontFamily.interRegular,
    color: '#ccc',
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