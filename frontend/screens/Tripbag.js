import * as React from "react";
import { useState, useEffect } from "react";
import { Ionicons } from "@expo/vector-icons";
import {
  ScrollView,
  Text,
  StyleSheet,
  View,
  TextInput,
  Pressable,
  Platform,
  KeyboardAvoidingView,
  Image,
  TouchableOpacity,
  Alert,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useFonts } from 'expo-font'; 
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation } from '@react-navigation/native';
import BottomBar from "../components/BottomBar";
import { useFavorites } from '../contexts/FavoritesContext';
import { useTripContext } from '../contexts/TripContext';
import {
  FontFamily,
  Color,
} from "../GlobalStyles";

const Tripbag = () => {
  const navigation = useNavigation();
  const [fontsLoaded, fontError] = useFonts({
    'OceanTrace': require('../assets/fonts/OceanTrace.ttf'),
  });

  const { favoritePlaces, toggleFavorite, isFavorite } = useFavorites();
  const { addPlaceToTrip } = useTripContext();

  useEffect(() => {
    if (fontError) {
      console.error('fontError:', fontError);
    }
  }, [fontError]);

  // Filter state
  const [activeFilter, setActiveFilter] = useState("All");
  const filterTabs = ["All", "Hotel", "Restaurant", "Shopping"];

  // State for checkbox selection (for arrange map)
  const [selectedForArrange, setSelectedForArrange] = useState({});

  // State for collapsing "Other places" sections in Smart Recommend
  const [collapsedSections, setCollapsedSections] = useState({});

  // Convert favorite places to Tripbag format
  const tripbagPlaces = (favoritePlaces || []).map(place => ({
    id: place.id,
    name: place.title,
    image: { uri: place.image },
    category: place.category,
    priceRange: `$ ${place.price > 0 ? `1-${place.price}` : 'Free to go'}`,
    estimatedTime: place.date,
    status: "Open",
    closeTime: "18:00",
    price: place.price,
    priceDisplay: `$ ${place.price.toFixed(2)}`,
    preferences: place.location,
    checked: selectedForArrange[place.id] || false,
    type: place.category.toLowerCase(),
    rating: place.rating,
    purchase: place.purchase || "",
  }));

  // Filter places
  const getFilteredPlaces = () => {
    if (activeFilter === "All") {
      return tripbagPlaces;
    }
    
    const filterMap = {
      "Hotel": ["hotels", "hotel"],
      "Restaurant": ["restaurant", "restaurants", "cafe"],
      "Shopping": ["shopping", "supermarket", "clubs", "club"],
    };

    return tripbagPlaces.filter(place => 
      filterMap[activeFilter]?.some(type => 
        place.type.toLowerCase().includes(type)
      )
    );
  };

  const filteredPlaces = getFilteredPlaces();

  // Group places by category for Smart Recommend
  const groupPlacesByCategory = () => {
    const groups = {};
    tripbagPlaces.forEach(place => {
      const category = place.type;
      if (!groups[category]) {
        groups[category] = [];
      }
      groups[category].push(place);
    });
    return groups;
  };

  // Get Smart Recommend sections
  const getSmartRecommendSections = () => {
    if (activeFilter !== "All") {
      return [];
    }

    const grouped = groupPlacesByCategory();
    const sections = [];

    Object.keys(grouped).forEach(category => {
      if (grouped[category].length >= 2) {
        const categoryName = category.charAt(0).toUpperCase() + category.slice(1);
        sections.push({
          category: categoryName,
          places: grouped[category],
          recommendedPlace: grouped[category][0],
        });
      }
    });

    return sections;
  };

  const smartRecommendSections = getSmartRecommendSections();

  // Initialize collapsed sections - default all collapsed
  useEffect(() => {
    const initialCollapsedState = {};
    smartRecommendSections.forEach((_, index) => {
      if (collapsedSections[index] === undefined) {
        initialCollapsedState[index] = true; // Default collapsed
      }
    });
    if (Object.keys(initialCollapsedState).length > 0) {
      setCollapsedSections(prev => ({ ...prev, ...initialCollapsedState }));
    }
  }, [smartRecommendSections.length]);

  // Get places that are NOT in smart recommend sections (for All filter)
  const getPlacesNotInSmartRecommend = () => {
    if (activeFilter !== "All") {
      return [];
    }

    // 如果没有Smart Recommend，返回空（因为会在其他地方显示所有地点）
    if (smartRecommendSections.length === 0) {
      return [];
    }

    const placesInSmartRecommend = new Set();
    smartRecommendSections.forEach(section => {
      section.places.forEach(place => {
        placesInSmartRecommend.add(place.id);
      });
    });

    return tripbagPlaces.filter(place => !placesInSmartRecommend.has(place.id));
  };

  const remainingPlaces = getPlacesNotInSmartRecommend();

  const toggleCheckbox = (placeId) => {
    setSelectedForArrange(prev => ({
      ...prev,
      [placeId]: !prev[placeId],
    }));
  };

  const toggleSectionCollapse = (sectionIndex) => {
    setCollapsedSections(prev => ({
      ...prev,
      [sectionIndex]: !prev[sectionIndex],
    }));
  };

  const handleDelete = (placeId) => {
    const placeData = favoritePlaces.find(p => p.id === placeId);
    if (placeData) {
      toggleFavorite(placeId, placeData);
    }
  };

  // Handle arrange button - add selected places to trip and navigate to Roadmap
  const handleArrangeMap = () => {
    const selectedPlaceIds = Object.keys(selectedForArrange).filter(id => selectedForArrange[id]);
    
    if (selectedPlaceIds.length === 0) {
      Alert.alert(
        'No Places Selected',
        'Please select at least one place to create your roadmap.',
        [{ text: 'OK' }]
      );
      return;
    }

    // Add selected places to trip context
    const selectedPlaces = favoritePlaces.filter(place => 
      selectedPlaceIds.includes(place.id)
    );
    
    selectedPlaces.forEach(place => {
      addPlaceToTrip(place);
    });

    // Navigate to Roadmap
    navigation.navigate('Roadmap');
  };

  const selectedCount = Object.values(selectedForArrange).filter(Boolean).length;

  // Empty state component
  const EmptyState = () => (
    <View style={styles.emptyContainer}>
      <Ionicons name="bag-outline" size={80} color="#d0d0d0" />
      <Text style={styles.emptyTitle}>Your Tripbag is empty</Text>
      <Text style={styles.emptyText}>
        Start adding places from Explore to plan your trip!
      </Text>
    </View>
  );

  return (
    <View style={styles.container}>
      {/* Top Bar with Gradient */}
      <LinearGradient
        style={styles.topBar}
        locations={[0, 0.76]}
        colors={["#ae3cff", Color.colorPlum]}
      >
        <SafeAreaView edges={['top']} style={styles.safeArea}>
          <Text style={styles.smarttravel}>SmartTravel</Text>
        </SafeAreaView>

        {/* Location and Search Bar */}
        <View style={styles.upperBar}>
          <View style={styles.locationWeatherContainer}>
            <View style={styles.locationRow}>
              <View style={styles.locationWithIcon}>
                <Ionicons name="location" size={14} color={Color.colorLemonchiffon} />
                <Text style={styles.locationText}>Nottingham</Text>
              </View>
              <Text style={styles.dateText}>Oct 31</Text>
            </View>
          </View>
          
          {/* Search Bar */}
          <View style={styles.searchContainer}>
            <Ionicons name="search" size={18} color="#ccc" />
            <TextInput
              style={styles.searchInput}
              placeholder="Make your final decision"
              placeholderTextColor="#ccc"
            />
          </View>
        </View>
      </LinearGradient>

      <KeyboardAvoidingView
        style={styles.contentContainer}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        {/* Content Area */}
        {tripbagPlaces.length === 0 ? (
          <ScrollView style={styles.scrollView} contentContainerStyle={styles.scrollContent}>
            <EmptyState />
          </ScrollView>
        ) : (
          <>
            {/* Selection Info and Arrange Button */}
            <View style={styles.headerSection}>
              <Text style={styles.selectionText}>
                Select places and Sketch your map !
              </Text>
              <TouchableOpacity 
                style={styles.arrangeButton}
                onPress={handleArrangeMap}
              >
                <Text style={styles.arrangeButtonText}>
                  Arrange your map ({selectedCount} places)
                </Text>
              </TouchableOpacity>
            </View>

            {/* Filter Tabs */}
            <View style={styles.filterContainer}>
              {filterTabs.map((tab) => (
                <Pressable
                  key={tab}
                  style={[
                    styles.filterTab,
                    activeFilter === tab && styles.activeFilterTab
                  ]}
                  onPress={() => setActiveFilter(tab)}
                >
                  <Text
                    style={[
                      styles.filterText,
                      activeFilter === tab && styles.activeFilterText,
                    ]}
                  >
                    {tab}
                  </Text>
                </Pressable>
              ))}
            </View>

            {/* Scrollable Content */}
            <ScrollView
              style={styles.scrollView}
              contentContainerStyle={styles.scrollContent}
              showsVerticalScrollIndicator={false}
            >
              {/* Smart Recommend Sections - Only in All filter */}
              {smartRecommendSections.map((section, index) => (
                <View key={index} style={styles.smartRecommendSection}>
                  <Text style={styles.smartRecommendTitle}>
                    We find some similar {section.category} you picked!
                  </Text>

                  {/* Recommended Place Card */}
                  <View style={styles.recommendedCardWrapper}>
                    <Text style={styles.recommendLabel}>SMART RECOMMEND</Text>
                    <PlaceCard
                      place={section.recommendedPlace}
                      onToggleCheckbox={() => toggleCheckbox(section.recommendedPlace.id)}
                      onDelete={() => handleDelete(section.recommendedPlace.id)}
                      isRecommended={true}
                    />

                    {/* Recommendation Info */}
                    <View style={styles.recommendInfo}>
                      <View style={styles.infoRow}>
                        <View style={styles.infoItem}>
                          <Ionicons name="cash-outline" size={16} color="#666" />
                          <Text style={styles.infoLabel}>Price</Text>
                          <Text style={styles.infoValue}>$$</Text>
                        </View>
                        <View style={styles.infoItem}>
                          <Ionicons name="sunny-outline" size={16} color="#666" />
                          <Text style={styles.infoLabel}>Weather</Text>
                          <Text style={styles.infoValue}>Good</Text>
                        </View>
                      </View>
                      <View style={styles.infoRow}>
                        <View style={styles.infoItem}>
                          <Ionicons name="navigate-outline" size={16} color="#666" />
                          <Text style={styles.infoLabel}>Destination</Text>
                          <Text style={styles.infoValue}>Near</Text>
                        </View>
                        <View style={styles.infoItem}>
                          <Ionicons name="star-outline" size={16} color="#666" />
                          <Text style={styles.infoLabel}>Interest</Text>
                          <Text style={styles.infoValue}>High</Text>
                        </View>
                      </View>
                    </View>
                  </View>

                  {/* Other places in category with collapse toggle */}
                  {section.places.length > 1 && (
                    <View style={styles.otherPlacesSection}>
                      <TouchableOpacity 
                        style={styles.collapseHeader}
                        onPress={() => toggleSectionCollapse(index)}
                      >
                        <Text style={styles.otherPlacesTitle}>
                          Other {section.category} you picked ({section.places.length - 1})
                        </Text>
                        <Ionicons 
                          name={collapsedSections[index] ? "chevron-down" : "chevron-up"} 
                          size={20} 
                          color="#666" 
                        />
                      </TouchableOpacity>
                      
                      {!collapsedSections[index] && (
                        <>
                          {section.places.slice(1).map(place => (
                            <PlaceCard
                              key={place.id}
                              place={place}
                              onToggleCheckbox={() => toggleCheckbox(place.id)}
                              onDelete={() => handleDelete(place.id)}
                            />
                          ))}
                        </>
                      )}
                    </View>
                  )}
                </View>
              ))}

              {/* Remaining places in All filter (not in smart recommend) */}
              {activeFilter === "All" && remainingPlaces.length > 0 && (
                <View style={styles.otherPlacesSection}>
                  <Text style={styles.otherPlacesTitle}>
                    Other places you picked
                  </Text>
                  {remainingPlaces.map((place) => (
                    <PlaceCard
                      key={place.id}
                      place={place}
                      onToggleCheckbox={() => toggleCheckbox(place.id)}
                      onDelete={() => handleDelete(place.id)}
                    />
                  ))}
                </View>
              )}

              {/* All filter without Smart Recommend - 显示所有地点 */}
              {activeFilter === "All" && smartRecommendSections.length === 0 && (
                <>
                  {tripbagPlaces.map((place) => (
                    <PlaceCard
                      key={place.id}
                      place={place}
                      onToggleCheckbox={() => toggleCheckbox(place.id)}
                      onDelete={() => handleDelete(place.id)}
                    />
                  ))}
                </>
              )}

              {/* All filtered places (when not All filter) */}
              {activeFilter !== "All" && (
                <>
                  {filteredPlaces.map((place) => (
                    <PlaceCard
                      key={place.id}
                      place={place}
                      onToggleCheckbox={() => toggleCheckbox(place.id)}
                      onDelete={() => handleDelete(place.id)}
                    />
                  ))}
                </>
              )}
              
              <View style={styles.bottomSpacer} />
            </ScrollView>
          </>
        )}

        {/* Bottom Navigation Bar */}
        <BottomBar activeTab="Tripbag" />
      </KeyboardAvoidingView>
    </View>
  );
};

// PlaceCard Component - HORIZONTAL LAYOUT (图片在左，信息在右)
const PlaceCard = ({ place, onToggleCheckbox, onDelete, isRecommended = false }) => {
  return (
    <View style={styles.placeCard}>
      {/* Image Section with Checkbox */}
      <View style={styles.imageSection}>
        <Image source={place.image} style={styles.placeImage} />
        <TouchableOpacity 
          style={styles.checkboxOverlay}
          onPress={onToggleCheckbox}
        >
          <View style={[
            styles.checkbox,
            place.checked && styles.checkboxChecked
          ]}>
            {place.checked && (
              <Ionicons name="checkmark" size={14} color="#fff" />
            )}
          </View>
        </TouchableOpacity>
      </View>

      {/* Info Section */}
      <View style={styles.infoSection}>
        <View style={styles.placeInfo}>
          <Text style={styles.placeName} numberOfLines={1}>{place.name}</Text>
          <Text style={styles.placeCategory} numberOfLines={1}>
            {place.category} · {place.priceRange}
          </Text>
          <Text style={styles.placeTime} numberOfLines={1}>Estimated {place.estimatedTime}</Text>
          <View style={styles.placeStatusRow}>
            <Text style={styles.statusText}>{place.status}</Text>
            <Text style={styles.closeTime}> · Closes {place.closeTime}</Text>
          </View>
          
          {place.purchase && (
            <Text style={styles.purchaseInfo} numberOfLines={1}>{place.purchase}</Text>
          )}
          
          <Text style={styles.placePrice}>{place.priceDisplay}</Text>
        </View>

        {/* Action Buttons - 修改为自适应宽度 */}
        <View style={styles.actionButtons}>
          <TouchableOpacity style={styles.actionButton} onPress={onDelete}>
            <Text style={styles.actionButtonText} numberOfLines={1}>Delete</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.actionButton}>
            <Text style={styles.actionButtonText} numberOfLines={1}>Share</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.actionButton}>
            <Text style={styles.actionButtonText} numberOfLines={1}>See more like this</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f5f5f5",
  },
  topBar: {
    width: "100%",
    paddingBottom: 16,
  },
  safeArea: {
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 6,
    paddingBottom: 12,
  },
  smarttravel: {
    fontSize: 20,
    fontFamily: "OceanTrace",
    color: Color.colorWhite,
    fontWeight: "500",
  },
  upperBar: {
    width: "100%",
    paddingHorizontal: 16,
  },
  locationWeatherContainer: {
    marginBottom: 12,
  },
  locationRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  locationWithIcon: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  locationText: {
    fontSize: 14,
    fontFamily: FontFamily.interSemiBold,
    fontWeight: "600",
    color: Color.colorLemonchiffon,
  },
  dateText: {
    fontSize: 12,
    fontFamily: FontFamily.interMedium,
    fontWeight: "500",
    color: Color.colorLemonchiffon,
  },
  searchContainer: {
    backgroundColor: Color.colorWhite,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
  },
  searchInput: {
    fontSize: 13,
    fontFamily: FontFamily.interRegular,
    color: Color.colorBlack,
    flex: 1,
    marginLeft: 8,
  },
  contentContainer: {
    flex: 1,
  },
  headerSection: {
    backgroundColor: Color.colorWhite,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
  },
  selectionText: {
    fontSize: 15,
    fontFamily: FontFamily.interSemiBold,
    color: Color.colorBlack,
    marginBottom: 12,
  },
  arrangeButton: {
    backgroundColor: "#ffb7c5",
    borderRadius: 25,
    paddingVertical: 14,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  arrangeButtonText: {
    fontSize: 15,
    fontFamily: FontFamily.interSemiBold,
    color: Color.colorWhite,
    fontWeight: "600",
    textAlign: "center",
  },
  filterContainer: {
    flexDirection: "row",
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: Color.colorWhite,
    gap: 16,
  },
  filterTab: {
    paddingBottom: 4,
  },
  activeFilterTab: {
    borderBottomWidth: 2,
    borderBottomColor: Color.colorBlack,
  },
  filterText: {
    fontSize: 13,
    fontFamily: FontFamily.interMedium,
    color: "#999",
  },
  activeFilterText: {
    color: Color.colorBlack,
    fontWeight: "600",
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingTop: 16,
    paddingBottom: 100,
  },
  emptyContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 100,
    paddingHorizontal: 40,
  },
  emptyTitle: {
    fontSize: 20,
    fontFamily: FontFamily.interSemiBold,
    color: Color.colorBlack,
    marginTop: 20,
    marginBottom: 8,
  },
  emptyText: {
    fontSize: 14,
    fontFamily: FontFamily.interRegular,
    color: "#999",
    textAlign: "center",
    lineHeight: 20,
  },
  smartRecommendSection: {
    marginBottom: 24,
  },
  smartRecommendTitle: {
    fontSize: 15,
    fontFamily: FontFamily.interSemiBold,
    color: Color.colorBlack,
    marginBottom: 12,
    paddingHorizontal: 20,
  },
  recommendedCardWrapper: {
    backgroundColor: "#fef5ff",
    marginHorizontal: 16,
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  recommendLabel: {
    fontSize: 10,
    fontFamily: FontFamily.interSemiBold,
    color: "#d79fff",
    marginBottom: 8,
    letterSpacing: 1,
  },
  recommendInfo: {
    marginTop: 12,
    gap: 8,
  },
  infoRow: {
    flexDirection: "row",
    gap: 16,
  },
  infoItem: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  infoLabel: {
    fontSize: 11,
    fontFamily: FontFamily.interRegular,
    color: "#666",
  },
  infoValue: {
    fontSize: 12,
    fontFamily: FontFamily.interSemiBold,
    color: "#333",
  },
  otherPlacesSection: {
    paddingHorizontal: 20,
  },
  collapseHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 8,
    marginBottom: 8,
  },
  otherPlacesTitle: {
    fontSize: 13,
    fontFamily: FontFamily.interMedium,
    color: "#666",
  },
  
  // PlaceCard Styles - HORIZONTAL LAYOUT (加长卡片)
  placeCard: {
    backgroundColor: Color.colorWhite,
    borderRadius: 12,
    marginHorizontal: 0,
    marginBottom: 16,
    padding: 14,
    flexDirection: "row",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
    minHeight: 190,  // 增加最小高度从170到190
  },
  imageSection: {
    position: "relative",
    marginRight: 14,
  },
  placeImage: {
    width: 170,  // 增加宽度从150到160
    height: 160,  // 增加高度从150到160
    borderRadius: 8,
    backgroundColor: "#e0e0e0",
  },
  checkboxOverlay: {
    position: "absolute",
    top: 8,
    left: 8,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: "#fff",
    backgroundColor: "rgba(255, 255, 255, 0.3)",
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxChecked: {
    backgroundColor: "#4CAF50",
    borderColor: "#4CAF50",
  },
  infoSection: {
    flex: 1,
    justifyContent: "space-between",
  },
  placeInfo: {
    flex: 1,
  },
  placeName: {
    fontSize: 16,
    fontFamily: FontFamily.interSemiBold,
    color: Color.colorBlack,
    marginBottom: 4,
  },
  placeCategory: {
    fontSize: 11,
    fontFamily: FontFamily.interRegular,
    color: "#666",
    marginBottom: 2,
  },
  placeTime: {
    fontSize: 11,
    fontFamily: FontFamily.interRegular,
    color: "#666",
    marginBottom: 4,
  },
  placeStatusRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 4,
  },
  statusText: {
    fontSize: 11,
    fontFamily: FontFamily.interSemiBold,
    color: "#4CAF50",
  },
  closeTime: {
    fontSize: 11,
    fontFamily: FontFamily.interRegular,
    color: "#666",
  },
  purchaseInfo: {
    fontSize: 10,
    fontFamily: FontFamily.interRegular,
    color: "#666",
    marginBottom: 4,
  },
  placePrice: {
    fontSize: 18,
    fontFamily: FontFamily.interSemiBold,
    color: Color.colorBlack,
    marginTop: 4,
  },
  // 修改按钮样式 - 自适应宽度，文字一行显示
  actionButtons: {
    flexDirection: "row",
    gap: 10,
    marginTop: 10,

  },
  actionButton: {
    backgroundColor: Color.colorWhite,
    borderWidth: 1,
    borderColor: "#e0e0e0",
    borderRadius: 10,
    paddingVertical: 7,
    paddingHorizontal: 3,
    alignItems: "center",
    justifyContent: "center",
    minWidth: 12,
    flexShrink: 1,  // 允许按钮收缩
  },
  actionButtonText: {
    fontSize: 8,
    fontFamily: FontFamily.interMedium,
    color: "#666",
    textAlign: "center",
  },
  bottomSpacer: {
    height: 20,
  },
});

export default Tripbag;