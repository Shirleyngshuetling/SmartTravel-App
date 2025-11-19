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

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const SIDE_PADDING = 20;
const GAP = 15;

const filters = ['All', 'Hotels', 'Food & Drinks', 'Entertainment', 'Tourism', 'Shopping',];

// === 1. 构建多城市数据结构 ===
const CITY_DATA = {
  Nottingham: {
    hotels: [
      { id: 'nh1', title: 'Grand Hotel', location: 'Nottingham, UK', rating: 4.85, image: 'https://images.unsplash.com/photo-1566073771259-6a8506099945?w=300&h=300&fit=crop', category: 'Hotels', tag: 'Hotel', openTime: 'Open 24 Hours', price: '$150' },
      { id: 'nh2', title: 'City Hub', location: 'Nottingham, UK', rating: 4.78, image: 'https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?w=300&h=300&fit=crop', category: 'Hotels', tag: 'Hotel', openTime: 'Open 24 Hours', price: '$120' },
      { id: 'nh3', title: 'Cozy Loft', location: 'Nottingham, UK', rating: 4.92, image: 'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?w=300&h=300&fit=crop', category: 'Hotels', tag: 'Apartment', openTime: 'Open · Closes 23:00', price: '$90' },
      { id: 'nh4', title: 'River Apt', location: 'Nottingham, UK', rating: 4.85, image: 'https://images.unsplash.com/photo-1493809842364-78817add7ffb?w=300&h=300&fit=crop', category: 'Hotels', tag: 'Apartment', openTime: 'Open · Closes 23:00', price: '$130' },
      { id: 'nh5', title: 'Boutique Inn', location: 'Nottingham, UK', rating: 4.88, image: 'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?w=300&h=300&fit=crop', category: 'Hotels', tag: 'Accommodation', openTime: 'Open · Closes 21:00', price: '$85' },
    ],
    food: [
      { id: 'nf1', title: 'Fine Dining', location: 'Nottingham, UK', rating: 4.88, image: 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=300&h=300&fit=crop', category: 'Food & Drinks', cuisine: 'French', openTime: 'Open · Closes 22:00', price: '$80-120' },
      { id: 'nf2', title: 'Italian Bistro', location: 'Nottingham, UK', rating: 4.90, image: 'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?w=300&h=300&fit=crop', category: 'Food & Drinks', cuisine: 'Italian', openTime: 'Open · Closes 21:00', price: '$40-60' },
      { id: 'nf3', title: 'Local Pub', location: 'Nottingham, UK', rating: 4.75, image: 'https://images.unsplash.com/photo-1414235077428-338989a2e8c0?w=300&h=300&fit=crop', category: 'Food & Drinks', cuisine: 'Bar', openTime: 'Open · Closes 01:00', price: '$20-40' },
    ],
    tourism: [
      { id: 'nt1', title: 'Nottingham Castle', location: 'Nottingham, UK', rating: 4.7, image: 'https://images.unsplash.com/photo-1587595431973-160550817ae0?w=300&h=300&fit=crop', category: 'Tourism', tag: 'Historical', openTime: 'Open · Closes 17:00' },
      { id: 'nt2', title: 'Old Market Sq', location: 'Nottingham, UK', rating: 4.8, image: 'https://images.unsplash.com/photo-1514565131-fce0801e5785?w=300&h=300&fit=crop', category: 'Tourism', tag: 'Historical', openTime: 'Open 24 Hours' },
      { id: 'nt3', title: 'Sherwood Forest', location: 'Edwinstowe, UK', rating: 4.9, image: 'https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?w=300&h=300&fit=crop', category: 'Tourism', tag: 'Nature', openTime: 'Open · Closes 18:00' },
    ],
    entertainment: [
       { id: 'ne1', title: 'Night Club Elite', location: 'Nottingham, UK', rating: 4.65, image: 'https://images.unsplash.com/photo-1566417713940-fe7c737a9ef2?w=300&h=300&fit=crop', category: 'Entertainment', tag: 'Nightlife', openTime: 'Open · Closes 04:00' },
       { id: 'ne2', title: 'Cinema City', location: 'Nottingham, UK', rating: 4.50, image: 'https://images.unsplash.com/photo-1517604931442-71053e3e2c28?w=300&h=300&fit=crop', category: 'Entertainment', tag: 'Movie', openTime: 'Open · Closes 01:00' },
    ],
    shopping: [
       { id: 'ns1', title: 'Victoria Centre', location: 'Nottingham, UK', rating: 4.70, image: 'https://images.unsplash.com/photo-1519817914152-22d216bb9170?w=300&h=300&fit=crop', category: 'Shopping', tag: 'Mall', openTime: 'Open · Closes 20:00' },
    ]
  },
  London: {
    hotels: [
      { id: 'lh1', title: 'The Ritz', location: 'London, UK', rating: 4.95, image: 'https://images.unsplash.com/photo-1578683010236-d716f9a3f461?w=300&h=300&fit=crop', category: 'Hotels', tag: 'Hotel', openTime: 'Open 24 Hours', price: '$600' },
      { id: 'lh2', title: 'Savoy Hotel', location: 'London, UK', rating: 4.90, image: 'https://images.unsplash.com/photo-1560625902-8a9d70104761?w=300&h=300&fit=crop', category: 'Hotels', tag: 'Hotel', openTime: 'Open 24 Hours', price: '$550' },
      { id: 'lh3', title: 'Hyde Park Apt', location: 'London, UK', rating: 4.80, image: 'https://images.unsplash.com/photo-1493809842364-78817add7ffb?w=300&h=300&fit=crop', category: 'Hotels', tag: 'Apartment', openTime: 'Open 24 Hours', price: '$250' },
      { id: 'lh4', title: 'Soho Loft', location: 'London, UK', rating: 4.75, image: 'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?w=300&h=300&fit=crop', category: 'Hotels', tag: 'Apartment', openTime: 'Open 24 Hours', price: '$200' },
    ],
    food: [
      { id: 'lf1', title: 'Sketch', location: 'London, UK', rating: 4.85, image: 'https://images.unsplash.com/photo-1559339352-11d035aa65de?w=300&h=300&fit=crop', category: 'Food & Drinks', cuisine: 'French', openTime: 'Open · Closes 23:00', price: '$150-200' },
      { id: 'lf2', title: 'Dishoom', location: 'London, UK', rating: 4.92, image: 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=300&h=300&fit=crop', category: 'Food & Drinks', cuisine: 'Indian', openTime: 'Open · Closes 22:30', price: '$40-60' },
      { id: 'lf3', title: 'The Shard Bar', location: 'London, UK', rating: 4.88, image: 'https://images.unsplash.com/photo-1514362545857-3bc16c4c7d1b?w=300&h=300&fit=crop', category: 'Food & Drinks', cuisine: 'Bar', openTime: 'Open · Closes 02:00', price: '$50-100' },
    ],
    tourism: [
      { id: 'lt1', title: 'London Eye', location: 'London, UK', rating: 4.80, image: 'https://images.unsplash.com/photo-1533552085888-0346377e8913?w=300&h=300&fit=crop', category: 'Tourism', tag: 'Landmark', openTime: 'Open · Closes 20:00' },
      { id: 'lt2', title: 'British Museum', location: 'London, UK', rating: 4.90, image: 'https://images.unsplash.com/photo-1563503268-c92c5567b55f?w=300&h=300&fit=crop', category: 'Tourism', tag: 'Historical', openTime: 'Open · Closes 17:00' },
      { id: 'lt3', title: 'Tower Bridge', location: 'London, UK', rating: 4.85, image: 'https://images.unsplash.com/photo-1513635269975-59663e0ac1ad?w=300&h=300&fit=crop', category: 'Tourism', tag: 'Landmark', openTime: 'Open 24 Hours' },
    ],
    entertainment: [
      { id: 'le1', title: 'Royal Opera', location: 'London, UK', rating: 4.90, image: 'https://images.unsplash.com/photo-1503095392237-73621391a0a1?w=300&h=300&fit=crop', category: 'Entertainment', tag: 'Show', openTime: 'Open · Closes 23:00' },
    ],
    shopping: [
      { id: 'ls1', title: 'Harrods', location: 'London, UK', rating: 4.90, image: 'https://images.unsplash.com/photo-1569683795645-b62e50fbf103?w=300&h=300&fit=crop', category: 'Shopping', tag: 'Luxury', openTime: 'Open · Closes 21:00' },
    ]
  }
};

// 修复: 给 route 添加默认值 {}，防止 undefined 报错
const ExploreScreen = ({ navigation, route = {} }) => {
  const [selectedFilter, setSelectedFilter] = useState('All');
  const [currentCity, setCurrentCity] = useState('Nottingham'); 
  const [isCityModalVisible, setCityModalVisible] = useState(false); 

  const { toggleFavorite, isFavorite } = useFavorites();
  const [isMapVisible, setIsMapVisible] = useState(true);
  const mapHeight = useRef(new Animated.Value(280)).current;
  const scrollViewRef = useRef(null);

  // === 监听路由参数，自动切换 Filter ===
  useEffect(() => {
    // 修复: 使用安全访问链，确保 route 和 params 存在
    const targetFilter = route?.params?.targetFilter;
    if (targetFilter) {
      setSelectedFilter(targetFilter);
      // 可选：滚动到顶部
      if (scrollViewRef.current) {
        scrollViewRef.current.scrollTo({ y: 0, animated: true });
      }
    }
  }, [route]); // 依赖项只需 route 变化即可

  const getCurrentCityMix = () => {
    const data = CITY_DATA[currentCity];
    return [
      ...data.tourism.slice(0, 1),
      ...data.hotels.slice(0, 1),
      ...data.food.slice(0, 1),
      ...data.entertainment.slice(0, 1),
      ...data.shopping.slice(0, 1),
    ];
  };

  const handleToggleFavorite = (placeId, placeData) => {
    toggleFavorite(placeId, placeData);
  };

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
    const cityData = CITY_DATA[currentCity];

    if (selectedFilter === 'All') {
      return [
        { title: `See what is popular in ${currentCity}!`, data: getCurrentCityMix() },
        { title: 'Find a comfortable hotel!', data: cityData.hotels.slice(0, 3), targetFilter: 'Hotels' },
        { title: 'Food & Drinks fuel your travel!', data: cityData.food.slice(0, 3), targetFilter: 'Food & Drinks' },
        { title: 'Grab some Places of Interest!', data: cityData.tourism.slice(0, 3), targetFilter: 'Tourism' },
        { title: 'Enjoy your life with Entertainment!', data: cityData.entertainment.slice(0, 3), targetFilter: 'Entertainment' },
        { title: 'Go shopping!', data: cityData.shopping.slice(0, 3), targetFilter: 'Shopping' },
      ];
    } else if (selectedFilter === 'Hotels') {
      return groupDataByTag(cityData.hotels, 'tag');
    } else if (selectedFilter === 'Food & Drinks') {
      return groupDataByTag(cityData.food, 'cuisine');
    } else if (selectedFilter === 'Entertainment') {
      return groupDataByTag(cityData.entertainment, 'tag');
    } else if (selectedFilter === 'Shopping') {
      return groupDataByTag(cityData.shopping, 'tag');
    } else if (selectedFilter === 'Tourism') {
      return groupDataByTag(cityData.tourism, 'tag');
    }
    return [];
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
        {getFilteredSections().map((section, sectionIndex) => (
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
        ))}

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