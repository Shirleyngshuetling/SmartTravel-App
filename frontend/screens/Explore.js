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

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const SIDE_PADDING = 20;
const GAP = 15;

const API_BASE_URL = Constants.expoConfig?.extra?.backendUrl || 'http://10.249.94.128:5000';

const filters = ['All', 'Hotels', 'Food & Drinks', 'Entertainment', 'Tourism', 'Shopping',];

// Category mapping for API data
const CATEGORY_FILTER_MAP = {
  'tourism': 'Tourism',
  'amenity': 'Food & Drinks',
  'leisure': 'Entertainment',
  'historic': 'Tourism',
  'shop': 'Shopping',
};

// Tag generation based on category
const generateTag = (category) => {
  const tagMap = {
    'tourism': 'Attraction',
    'amenity': 'Restaurant',
    'leisure': 'Activity',
    'historic': 'Historical',
    'shop': 'Store',
  };
  return tagMap[category] || 'NULL';
};

const ExploreScreen = ({ navigation, route = {} }) => {
  const [selectedFilter, setSelectedFilter] = useState('All');
  const [currentCity, setCurrentCity] = useState('London'); 
  const [isCityModalVisible, setCityModalVisible] = useState(false); 
  const [recommendedPlaces, setRecommendedPlaces] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);

  const { toggleFavorite, isFavorite } = useFavorites();
  const [isMapVisible, setIsMapVisible] = useState(true);
  const mapHeight = useRef(new Animated.Value(280)).current;
  const scrollViewRef = useRef(null);

  // Fetch recommendations from API
  const fetchRecommendations = async (city, userId = 'u0001', travelDate = '2025-12-10') => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await fetch(
        `${API_BASE_URL}/api/feed/recommended?user_id=${userId}&city=${city}&travel_date=${travelDate}`
      );
      
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      
      const data = await response.json();
      
      // Transform API data to match component format
      // Prefer API-provided fields (tag, cuisine, openTime/open_time) when present,
      // otherwise fall back to generated/default values.
      const transformedData = data.map(item => {
        const imageUrl = item.image || 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=300&h=300&fit=crop';
        
        // Log image URLs for debugging
        if (item.image && item.image !== '') {
          console.log(`Image for ${item.title}:`, item.image);
        }
        
        return {
          id: item.id,
          title: item.title,
          location: item.location,
          rating: item.rating || 0,
          price: (item.price === 0 || item.price) ? (typeof item.price === 'number' ? `$${item.price}` : item.price) : 'NULL',
          image: imageUrl,
          category: CATEGORY_FILTER_MAP[item.category] || 'Tourism',
          originalCategory: item.category,
          tag: item.tag || generateTag(item.category),
          cuisine: item.cuisine || 'NULL',
          openTime: item.openTime || item.open_time || 'NULL',
          confidence: item.confidence,
          date: item.date,
        };
      });
      
      setRecommendedPlaces(transformedData);
    } catch (err) {
      console.error('Error fetching recommendations:', err);
      setError(err.message);
      setRecommendedPlaces([]);
    } finally {
      setIsLoading(false);
    }
  };

  // Fetch data when city changes
  useEffect(() => {
    fetchRecommendations(currentCity);
  }, [currentCity]);

  // === Listen to route params and auto-switch the selected filter ===
  useEffect(() => {
    // Fix: use optional chaining to ensure route and params exist
    const targetFilter = route?.params?.targetFilter;
    if (targetFilter) {
      setSelectedFilter(targetFilter);
      // Optional: scroll to top
      if (scrollViewRef.current) {
        scrollViewRef.current.scrollTo({ y: 0, animated: true });
      }
    }
  }, [route]); // Dependency only needs to watch route changes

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

  const getFilteredSections = () => {
    if (recommendedPlaces.length === 0) {
      return [];
    }

    if (selectedFilter === 'All') {
      // Group all places by category for "All" view
      const byCategory = {
        Tourism: [],
        Hotels: [],
        'Food & Drinks': [],
        Entertainment: [],
        Shopping: [],
      };

      recommendedPlaces.forEach(place => {
        if (byCategory[place.category]) {
          byCategory[place.category].push(place);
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

      // Add category sections
      if (byCategory.Hotels.length > 0) {
        sections.push({ 
          title: 'Find a comfortable hotel!', 
          data: byCategory.Hotels.slice(0, 3), 
          targetFilter: 'Hotels' 
        });
      }
      if (byCategory['Food & Drinks'].length > 0) {
        sections.push({ 
          title: 'Food & Drinks fuel your travel!', 
          data: byCategory['Food & Drinks'].slice(0, 3), 
          targetFilter: 'Food & Drinks' 
        });
      }
      if (byCategory.Tourism.length > 0) {
        sections.push({ 
          title: 'Grab some Places of Interest!', 
          data: byCategory.Tourism.slice(0, 3), 
          targetFilter: 'Tourism' 
        });
      }
      if (byCategory.Entertainment.length > 0) {
        sections.push({ 
          title: 'Enjoy your life with Entertainment!', 
          data: byCategory.Entertainment.slice(0, 3), 
          targetFilter: 'Entertainment' 
        });
      }
      if (byCategory.Shopping.length > 0) {
        sections.push({ 
          title: 'Go shopping!', 
          data: byCategory.Shopping.slice(0, 3), 
          targetFilter: 'Shopping' 
        });
      }

      return sections;
    } else {
      // Filter by selected category
      const filtered = recommendedPlaces.filter(place => place.category === selectedFilter);
      if (filtered.length === 0) {
        return [];
      }
      return groupDataByTag(filtered, 'tag');
    }
  };

  const handleToggleFavorite = (placeId, placeData) => {
    toggleFavorite(placeId, placeData);
  };

  const handleFilterChange = (filter) => {
    setSelectedFilter(filter);
    if (scrollViewRef.current) {
        scrollViewRef.current.scrollTo({ y: 0, animated: true });
    }
  };

  const toggleMapVisibility = () => {
    const toValue = isMapVisible ? 0 : 280;
    setIsMapVisible(!isMapVisible);
    Animated.timing(mapHeight, {
      toValue,
      duration: 300,
      useNativeDriver: false,
    }).start();
  };

  const gridCardWidth = (SCREEN_WIDTH - (SIDE_PADDING * 2) - GAP) / 2;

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
      <LinearGradient
        style={styles.topBar}
        locations={[0, 0.76]}
        colors={['#ae3cff', Color.colorPlum]}
      >
        <SafeAreaView edges={['top']} style={styles.safeArea}>
          <Text style={styles.smarttravel}>SmartTravel</Text>
        </SafeAreaView>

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

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.filterScrollView}
          contentContainerStyle={styles.filterScrollContent}
        >
          {filters.map((filter) => (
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

      <Animated.View style={[styles.mapWrapper, { height: mapHeight }]}>
        <MapSection city={currentCity} /> 
      </Animated.View>

      <View style={styles.swipeHandleContainer}>
        <TouchableOpacity 
          onPress={toggleMapVisibility}
          style={styles.swipeHandleTouchable}
        >
          <View style={styles.swipeIndicator} />
        </TouchableOpacity>
      </View>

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
          filteredSections.map((section, sectionIndex) => (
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
                  {section.data.map((item) => (
                    <RecommendationCard
                      key={item.id}
                      {...item}
                      showPrice={false} 
                      isFavorite={isFavorite(item.id)}
                      onToggleFavorite={() => handleToggleFavorite(item.id, item)}
                    />
                  ))}
                </ScrollView>
              ) : (
                <View style={styles.gridContainer}>
                  {section.data.map((item) => (
                    <RecommendationCard
                      key={item.id}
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
          ))
        )}

        <View style={styles.bottomSpacer} />
      </ScrollView>

      <BottomBar activeTab="Explore" />
    </View>
  );
};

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