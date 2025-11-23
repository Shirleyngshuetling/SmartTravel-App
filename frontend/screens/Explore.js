import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Platform,
  Animated,
  Alert,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import WeatherEveningHot1 from '../assets/Weather-Evening-Hot-1.svg';
import China from '../assets/china.svg';
import MapSection from '../components/MapSection';
import RecommendationCard from '../components/RecommendationCard';
import BottomBar from '../components/BottomBar';
import { useFavorites } from '../contexts/FavoritesContext';
import {
  FontFamily,
  Color,
} from '../GlobalStyles';

const filters = ['All', 'Hotels', 'Restaurants', 'Clubs', 'Shopping', 'Culture'];

const ExploreScreen = ({ navigation }) => {
  const [selectedFilter, setSelectedFilter] = useState('All');
  const { toggleFavorite, isFavorite } = useFavorites();
  
  // Map visibility state
  const [isMapVisible, setIsMapVisible] = useState(true);
  const mapHeight = useRef(new Animated.Value(280)).current;

  // State for fetched places data
  const [allPlaces, setAllPlaces] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  // Fetch recommendations on component load
  useEffect(() => {
    console.log('ExploreScreen useEffect is running');
    const fetchRecommendations = async () => {
      try {
        console.log('Starting fetch request');
        const res = await fetch('http://10.249.83.114:5000/api/feed/recommended?user_id=u0001&city=London&travel_date=2025-12-10', { method: 'GET' });
        console.log('Fetch completed:', res.status);
        
        if (res.ok) {
          const data = await res.json();
          console.log('Data received:', data);
          
          // Transform the API data to match your component's expected format
          const transformedPlaces = data.map((place, index) => ({
            id: place.id || String(index + 1),
            title: place.name || place.title || 'Unknown Place',
            location: place.location || place.city || 'Unknown Location',
            rating: place.rating || 4.5,
            price: place.price || 0,
            date: place.date || 'Available',
            image: place.image || place.image_url || 'https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?w=300&h=300&fit=crop',
            category: place.category || 'All',
          }));
          
          setAllPlaces(transformedPlaces);
          console.log('Transformed places:', transformedPlaces.length);
        } else {
          console.error('Fetch failed with status:', res.status);
          Alert.alert('Error', `Failed to fetch recommendations: ${res.status}`);
        }
      } catch (err) {
        console.error('Fetch error:', err);
        Alert.alert('Fetch error', String(err));
      } finally {
        setIsLoading(false);
      }
    };
    fetchRecommendations();
  }, []);

  // Sample data for recommendations (fallback)
  const fallbackPlaces = [
    {
      id: '1',
      title: 'Yosemite National Park',
      location: 'Groveland, California',
      rating: 4.91,
      price: 289,
      date: 'Oct 23 - 28',
      image: 'https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?w=300&h=300&fit=crop',
      category: 'All',
    },
    {
      id: '2',
      title: 'Mountain Resort',
      location: 'Groveland, California',
      rating: 4.91,
      price: 289,
      date: 'Oct 23 - 28',
      image: 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=300&h=300&fit=crop',
      category: 'All',
    },
    {
      id: '3',
      title: 'Lake View',
      location: 'Groveland, California',
      rating: 4.91,
      price: 289,
      date: 'Oct 23 - 28',
      image: 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=300&h=300&fit=crop',
      category: 'All',
    },
  ];

  const hotelPlaces = [
    {
      id: '4',
      title: 'Grand Hotel',
      location: 'Nottingham, UK',
      rating: 4.85,
      price: 150,
      date: 'Oct 31 - Nov 2',
      image: 'https://images.unsplash.com/photo-1566073771259-6a8506099945?w=300&h=300&fit=crop',
      category: 'Hotels',
    },
    {
      id: '5',
      title: 'Boutique Inn',
      location: 'Nottingham, UK',
      rating: 4.92,
      price: 180,
      date: 'Oct 31 - Nov 2',
      image: 'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?w=300&h=300&fit=crop',
      category: 'Hotels',
    },
    {
      id: '6',
      title: 'City Center Hotel',
      location: 'Nottingham, UK',
      rating: 4.78,
      price: 120,
      date: 'Oct 31 - Nov 2',
      image: 'https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?w=300&h=300&fit=crop',
      category: 'Hotels',
    },
  ];

  const restaurantPlaces = [
    {
      id: '7',
      title: 'Fine Dining',
      location: 'Nottingham, UK',
      rating: 4.88,
      price: 75,
      date: 'Oct 31',
      image: 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=300&h=300&fit=crop',
      category: 'Restaurants',
    },
    {
      id: '8',
      title: 'Italian Bistro',
      location: 'Nottingham, UK',
      rating: 4.90,
      price: 60,
      date: 'Oct 31',
      image: 'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?w=300&h=300&fit=crop',
      category: 'Restaurants',
    },
    {
      id: '9',
      title: 'Local Pub',
      location: 'Nottingham, UK',
      rating: 4.75,
      price: 40,
      date: 'Oct 31',
      image: 'https://images.unsplash.com/photo-1414235077428-338989a2e8c0?w=300&h=300&fit=crop',
      category: 'Restaurants',
    },
  ];

  const culturePlaces = [
    {
      id: '10',
      title: 'Machu Picchu',
      location: 'Cusco, Peru',
      rating: 4.91,
      price: 289,
      date: 'Oct 23 - 28',
      image: 'https://images.unsplash.com/photo-1587595431973-160550817ae0?w=300&h=300&fit=crop',
      category: 'Culture',
    },
    {
      id: '11',
      title: 'Great Wall',
      location: 'Beijing, China',
      rating: 4.91,
      price: 289,
      date: 'Oct 23 - 28',
      image: 'https://images.unsplash.com/photo-1508804185872-d7badad00f7d?w=300&h=300&fit=crop',
      category: 'Culture',
    },
    {
      id: '12',
      title: 'Colosseum',
      location: 'Rome, Italy',
      rating: 4.91,
      price: 289,
      date: 'Oct 23 - 28',
      image: 'https://images.unsplash.com/photo-1514565131-fce0801e5785?w=300&h=300&fit=crop',
      category: 'Culture',
    },
  ];

  const clubPlaces = [
    {
      id: '13',
      title: 'Night Club Elite',
      location: 'Nottingham, UK',
      rating: 4.65,
      price: 25,
      date: 'Oct 31',
      image: 'https://images.unsplash.com/photo-1566417713940-fe7c737a9ef2?w=300&h=300&fit=crop',
      category: 'Clubs',
    },
    {
      id: '14',
      title: 'Jazz Lounge',
      location: 'Nottingham, UK',
      rating: 4.80,
      price: 30,
      date: 'Oct 31',
      image: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=300&h=300&fit=crop',
      category: 'Clubs',
    },
  ];

  const shoppingPlaces = [
    {
      id: '15',
      title: 'Shopping Mall',
      location: 'Nottingham, UK',
      rating: 4.70,
      price: 0,
      date: 'Oct 31',
      image: 'https://images.unsplash.com/photo-1519817914152-22d216bb9170?w=300&h=300&fit=crop',
      category: 'Shopping',
    },
    {
      id: '16',
      title: 'Boutique Street',
      location: 'Nottingham, UK',
      rating: 4.82,
      price: 0,
      date: 'Oct 31',
      image: 'https://images.unsplash.com/photo-1441984904996-e0b6ba687e04?w=300&h=300&fit=crop',
      category: 'Shopping',
    },
  ];

  const handleToggleFavorite = (placeId, placeData) => {
    toggleFavorite(placeId, placeData);
  };

  const getFilteredSections = () => {
    // Use allPlaces from state (fetched data) or fallback if empty
    const placesToShow = allPlaces.length > 0 ? allPlaces : fallbackPlaces;
    
    if (selectedFilter === 'All') {
      return [
        { title: 'Place for you in Nottingham on 31 Oct !', data: placesToShow },
        { title: 'Go to see hotels!', data: hotelPlaces },
        { title: 'Go to see restaurants!', data: restaurantPlaces },
        { title: 'Go to see clubs!', data: clubPlaces },
        { title: 'Go to see shopping!', data: shoppingPlaces },
        { title: 'Go to see native culture!', data: culturePlaces },
      ];
    } else if (selectedFilter === 'Hotels') {
      return [{ title: 'Go to see hotels!', data: hotelPlaces }];
    } else if (selectedFilter === 'Restaurants') {
      return [{ title: 'Go to see restaurants!', data: restaurantPlaces }];
    } else if (selectedFilter === 'Clubs') {
      return [{ title: 'Go to see clubs!', data: clubPlaces }];
    } else if (selectedFilter === 'Shopping') {
      return [{ title: 'Go to see shopping!', data: shoppingPlaces }];
    } else if (selectedFilter === 'Culture') {
      return [{ title: 'Go to see native culture!', data: culturePlaces }];
    }
    return [];
  };

  // Toggle map visibility - Fixed to prevent flickering
  const toggleMapVisibility = () => {
    const toValue = isMapVisible ? 0 : 280;
    
    // Update state immediately before animation
    setIsMapVisible(!isMapVisible);
    
    Animated.timing(mapHeight, {
      toValue,
      duration: 300,
      useNativeDriver: false,
    }).start();
  };

  return (
    <View style={styles.container}>
      {/* Top Bar with Gradient */}
      <LinearGradient
        style={styles.topBar}
        locations={[0, 0.76]}
        colors={['#ae3cff', Color.colorPlum]}
      >
        <SafeAreaView edges={['top']} style={styles.safeArea}>
          <Text style={styles.smarttravel}>SmartTravel</Text>
        </SafeAreaView>

        {/* Location, Weather and Search Bar */}
        <View style={styles.upperBar}>
          <View style={styles.locationWeatherContainer}>
            <View style={styles.locationRow}>
              <Text style={styles.locationText}>Nottingham</Text>
              <Text style={styles.dateText}>Oct 31</Text>
            </View>
            <View style={styles.weatherRow}>
              <WeatherEveningHot1 width={10} height={10} />
              <Text style={styles.weatherText}>25c</Text>
              <China width={10} height={10} />
              <Text style={styles.weatherText}>National Day</Text>
            </View>
          </View>

          {/* Search Bar */}
          <View style={styles.searchContainer}>
            <Ionicons name="search" size={18} color="#ccc" />
            <TextInput
              style={styles.searchInput}
              placeholder="Where you want to go?"
              placeholderTextColor="#ccc"
            />
          </View>
        </View>

        {/* Filter Buttons */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.filterScrollView}
          contentContainerStyle={styles.filterScrollContent}
        >
          {filters.map((filter) => (
            <TouchableOpacity
              key={filter}
              onPress={() => setSelectedFilter(filter)}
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

      {/* Map Section with Animated Height */}
      <Animated.View style={[styles.mapWrapper, { height: mapHeight }]}>
        <MapSection />
      </Animated.View>

      {/* Swipe Handle - Only horizontal line, no arrow icon */}
      <View style={styles.swipeHandleContainer}>
        <TouchableOpacity 
          onPress={toggleMapVisibility}
          style={styles.swipeHandleTouchable}
        >
          <View style={styles.swipeIndicator} />
        </TouchableOpacity>
      </View>

      {/* Loading Indicator */}
      {isLoading && (
        <View style={styles.loadingContainer}>
          <Text style={styles.loadingText}>Loading recommendations...</Text>
        </View>
      )}

      {/* Scrollable Content */}
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {getFilteredSections().map((section, sectionIndex) => (
          <View key={sectionIndex} style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>{section.title}</Text>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.cardsContainer}
            >
              {section.data.map((item) => (
                <RecommendationCard
                  key={item.id}
                  {...item}
                  isFavorite={isFavorite(item.id)}
                  onToggleFavorite={() => handleToggleFavorite(item.id, item)}
                />
              ))}
            </ScrollView>
          </View>
        ))}

        <View style={styles.bottomSpacer} />
      </ScrollView>

      {/* Bottom Navigation Bar */}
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
    justifyContent: 'space-between',
  },
  locationText: {
    fontSize: 14,
    fontFamily: FontFamily.interSemiBold,
    fontWeight: '600',
    color: Color.colorLemonchiffon,
  },
  dateText: {
    fontSize: 12,
    fontFamily: FontFamily.interMedium,
    fontWeight: '500',
    color: Color.colorLemonchiffon,
  },
  weatherRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    justifyContent: 'space-between',
  },
  weatherText: {
    fontSize: 9,
    fontFamily: FontFamily.interRegular,
    color: Color.colorLemonchiffon,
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
    marginBottom: 32,
  },
  sectionHeader: {
    paddingHorizontal: 20,
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
    fontFamily: FontFamily.interSemiBold,
  },
  cardsContainer: {
    paddingLeft: 20,
    paddingRight: 8,
  },
  bottomSpacer: {
    height: 100,
  },
  loadingContainer: {
    padding: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    fontSize: 16,
    fontFamily: FontFamily.interMedium,
    color: '#666',
  },
});

export default ExploreScreen;