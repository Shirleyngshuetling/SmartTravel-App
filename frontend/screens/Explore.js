import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Animated,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import WeatherEveningHot1 from '../assets/Weather-Evening-Hot-1.svg';
import MapSection from '../components/MapSection';
import RecommendationCard from '../components/RecommendationCard';
import BottomBar from '../components/BottomBar';
import { useFavorites } from '../contexts/FavoritesContext';
import {
  FontFamily,
  Color,
} from '../GlobalStyles';


  const [selectedFilter, setSelectedFilter] = useState('All');
  const { toggleFavorite, isFavorite } = useFavorites();
  const [isMapVisible, setIsMapVisible] = useState(true);
  const mapHeight = useRef(new Animated.Value(280)).current;

      try {
        
          
          
        }
      } catch (err) {
      } finally {
        setIsLoading(false);
      }
    };



  };

  const getFilteredSections = () => {
    
    if (selectedFilter === 'All') {
    }
    return [];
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
            <View style={styles.weatherRow}>
              <Text style={styles.weatherText}>25c</Text>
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

      <Animated.View style={[styles.mapWrapper, { height: mapHeight }]}>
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
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
          <View key={sectionIndex} style={styles.section}>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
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
    fontFamily: FontFamily.interSemiBold,
    color: Color.colorLemonchiffon,
  },
  weatherRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  weatherText: {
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
  },
    marginBottom: 16,
  },
  sectionTitle: {
    fontWeight: 'bold',
    color: '#333',
    fontFamily: FontFamily.interSemiBold,
  },
    paddingRight: 8,
  },
  bottomSpacer: {
    height: 100,
  },
  loadingContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
    fontSize: 16,
    fontFamily: FontFamily.interMedium,
  },
});

export default ExploreScreen;