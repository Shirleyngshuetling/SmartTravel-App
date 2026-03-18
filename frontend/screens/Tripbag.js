/**
 * Tripbag component - Saved places management and trip planning interface
 * @file Tripbag.js
 * @module screens/Tripbag
 * @description Screen for managing saved favorite places, organizing trips, and viewing recommendations
 */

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
  TouchableOpacity,
  Alert,
  Modal,
  TouchableWithoutFeedback,
  ActivityIndicator,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useFonts } from 'expo-font'; 
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation } from '@react-navigation/native';
import BottomBar from "../components/BottomBar";
import PlaceCard from "../components/PlaceCard";
import SimilarPlacesSection from "../components/SimilarPlacesSection"; 
import PlaceInsightsModal from "../components/PlaceInsightsModal";
import FeedbackModal from "../components/FeedbackModal";
import { useFavorites } from '../contexts/FavoritesContext';
import { useTripContext } from '../contexts/TripContext';
import analyticsService from '../utils/AnalyticsService';
import {
  FontFamily,
  Color,
} from "../GlobalStyles";
import { useTranslation } from 'react-i18next';

/**
 * Tripbag component - Main interface for managing saved places and trip planning
 * @component
 * @description Displays saved favorite places with filtering, organization, and smart recommendations
 * @returns {JSX.Element} Tripbag screen UI
 */
const Tripbag = () => {
  const { t } = useTranslation();
  const navigation = useNavigation();
  
  // Load custom fonts
  const [fontsLoaded, fontError] = useFonts({
    'OceanTrace': require('../assets/fonts/OceanTrace.ttf'),
  });

  // Context hooks for favorites and trip management
  const { favoritePlaces, toggleFavorite, fetchTripbagByCity, isLoading: isTripbagLoading, removeFromTripbag } = useFavorites();
  const { 
    addPlaceToTrip,
    currentCity,
    currentCityId,
    activePlan, 
    savedPlans,
    isLoadingPlans,
    getActivePlanName, 
    getPlansForCity,
    switchToPlan,
    fetchUserPlans,
  } = useTripContext();

  // State management
  const [activeFilter, setActiveFilter] = useState("All");
  // Translated Filter Tabs using underscores
  const filterTabs = [t('All'), t('Hotels'), t('Food_Drinks'), t('Entertainment'), t('Tourism'), t('Shopping')];

  // Track selected places for arrangement
  const [selectedForArrange, setSelectedForArrange] = useState({});
  
  // Plan switcher modal
  const [isPlanModalVisible, setPlanModalVisible] = useState(false);

  // AI Insights modal state
  const [insightsModalVisible, setInsightsModalVisible] = useState(false);
  const [selectedPlaceForInsights, setSelectedPlaceForInsights] = useState(null);
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);

  // Fetch plans when modal opens
  useEffect(() => {
    if (isPlanModalVisible) {
      fetchUserPlans();
    }
  }, [isPlanModalVisible]);

  // Fetch tripbag items when city or plan changes
  useEffect(() => {
    const loadTripbag = async () => {
      const cityIdToUse = currentCityId || activePlan?.cityId || currentCity;
      
      if (!cityIdToUse) {
        console.log('[TRIPBAG] No city info available - skipping fetch');
        return;
      }
      
      console.log('[TRIPBAG] Loading items for city:', cityIdToUse);
      await fetchTripbagByCity(cityIdToUse);
    };
    
    loadTripbag();
  }, [currentCityId, activePlan?.cityId, currentCity, fetchTripbagByCity]);

  // === 1. Data Transformation Logic ===
  
  /**
   * Parses opening hours object and returns formatted data
   * @param {Object|string} openingHours - Opening hours from Google Places API
   * @returns {Object} {status: string|null, closeTime: string|null, isOpen: boolean|null}
   */
  const parseOpeningHours = (openingHours) => {
    if (!openingHours || openingHours === 'None' || openingHours === 'NULL') {
      return { status: null, closeTime: null, isOpen: null };
    }

    if (typeof openingHours === 'string') {
      if (openingHours.includes('Closes')) {
        return {
          status: t('Open'),
          closeTime: openingHours.split('Closes')[1]?.trim(),
          isOpen: true
        };
      } else if (openingHours.includes('24 Hours')) {
        return {
          status: "24H",
          closeTime: t('Always'),
          isOpen: true
        };
      } else {
        return {
          status: t('Open'),
          closeTime: null,
          isOpen: true
        };
      }
    }

    if (typeof openingHours === 'object') {
      const { openNow, weekdayDescriptions } = openingHours;
      
      if (!weekdayDescriptions || weekdayDescriptions.length === 0) {
        return { status: null, closeTime: null, isOpen: openNow };
      }

      const today = new Date().getDay();
      // Translated Day Names
      const dayNames = [t('Sunday'), t('Monday'), t('Tuesday'), t('Wednesday'), t('Thursday'), t('Friday'), t('Saturday')];
      const todayName = dayNames[today];

      const todayHours = weekdayDescriptions.find(desc => desc.startsWith(todayName));
      
      if (todayHours) {
        const timeMatch = todayHours.match(/:\s*(.+)$/);
        if (timeMatch) {
          const timeStr = timeMatch[1].trim();
          
          if (timeStr.toLowerCase() === 'closed') {
            return { status: t('Closed'), closeTime: null, isOpen: false };
          }
          if (timeStr.toLowerCase().includes('open 24 hours')) {
            return { status: "24H", closeTime: t('Always'), isOpen: true };
          }
          
          const timeRange = timeStr.split('–').map(t => t.trim());
          if (timeRange.length === 2) {
            const closeTimeFormatted = timeRange[1]
              .replace(/\s*PM/g, 'PM')
              .replace(/\s*AM/g, 'AM')
              .replace(/:00/g, '');
            
            return {
              status: openNow ? t('Open') : t('Closed'),
              closeTime: closeTimeFormatted,
              isOpen: openNow
            };
          }
        }
      }
    }

    return { status: null, closeTime: null, isOpen: null };
  };

  /**
   * Transforms favorite places data to match PlaceCard component format
   */
  const tripbagPlaces = (favoritePlaces || []).map(place => {
    const { status, closeTime, isOpen } = parseOpeningHours(place.openTime);
    const rawPrice = place.price; 
    
    return {
      id: place.id,
      name: place.title,
      image: typeof place.image === 'string' ? { uri: place.image } : place.image,
      category: place.category, 
      location: place.location,
      rating: place.rating,
      tag: place.tag,         
      cuisine: place.cuisine, 
      price: rawPrice,        
      status: status,
      closeTime: closeTime,
      checked: selectedForArrange[place.id] || false,
    };
  });

  /**
   * Groups places for smart recommendations based on category similarity
   */
  const getSmartRecommendSections = () => {
    if (activeFilter !== "All") return [];

    const groups = {};
    tripbagPlaces.forEach(place => {
      const isFood = place.category === 'Food & Drinks';
      const key = isFood ? place.cuisine : place.tag;

      if (key) {
        if (!groups[key]) groups[key] = [];
        groups[key].push(place);
      }
    });

    const sections = [];
    Object.keys(groups).forEach(key => {
      if (groups[key].length >= 2) {
        sections.push({
          category: key, 
          places: groups[key],
          recommendedPlace: groups[key][0], 
        });
      }
    });

    return sections;
  };

  const smartRecommendSections = getSmartRecommendSections();

  const getPlacesNotInSmartRecommend = () => {
    if (activeFilter !== "All") return [];
    const placesInSmartRecommend = new Set();
    smartRecommendSections.forEach(section => {
      section.places.forEach(place => placesInSmartRecommend.add(place.id));
    });
    return tripbagPlaces.filter(place => !placesInSmartRecommend.has(place.id));
  };

  const remainingPlaces = getPlacesNotInSmartRecommend();

  const getFilteredPlaces = () => {
    if (activeFilter === "All") return tripbagPlaces;
    return tripbagPlaces.filter(place => place.category === activeFilter);
  };

  const filteredPlaces = getFilteredPlaces();

  const toggleCheckbox = (placeId) => {
    setSelectedForArrange(prev => ({
      ...prev,
      [placeId]: !prev[placeId],
    }));
  };

  const handleDelete = async (placeId) => {
    Alert.alert(t('Remove_from_Tripbag'), t('Are_you_sure?'), [
      { text: t('Cancel'), style: 'cancel' },
      {
        text: t('Remove'),
        style: 'destructive',
        onPress: async () => {
          const placeData = favoritePlaces.find(p => p.id === placeId || p.place_id === placeId);
          analyticsService.trackTripbagRemove(placeData || { id: placeId }, 'tripbag');
          const success = await removeFromTripbag(placeId);
          if (!success) {
            Alert.alert(t('Error'), t('Failed_to_remove_place_from_tripbag'));
          }
        }
      },
    ]);
  };

  const handleSeeMore = (category) => {
    if (!category) return;
    navigation.navigate('Explore', { targetFilter: category });
  };

  const handlePlacePress = (placeId, placeName, placeCategory) => {
    const fullPlace = favoritePlaces.find(p => p.id === placeId || p.place_id === placeId);
    setSelectedPlaceForInsights({
      id: placeId,
      name: placeName,
      category: placeCategory,
      image: typeof fullPlace?.image === 'string' ? fullPlace.image : fullPlace?.image?.uri,
      rating: fullPlace?.rating,
      location: fullPlace?.location,
      openTime: fullPlace?.openTime,
      lat: fullPlace?.lat,
      lon: fullPlace?.lon,
      tag: fullPlace?.tag,
      displayCategory: placeCategory,
    });
    setInsightsModalVisible(true);
  };

  const handleArrangeMap = () => {
    const selectedPlaceIds = Object.keys(selectedForArrange).filter(id => selectedForArrange[id]);
    
    if (selectedPlaceIds.length === 0) {
      Alert.alert(t('No_Places_Selected'), t('Please_select_places_to_arrange.'));
      return;
    }
    
    const selectedPlaces = favoritePlaces.filter(place => 
      selectedPlaceIds.includes(place.id)
    );
    
    analyticsService.trackArrangeClick(selectedPlaceIds);

    selectedPlaces.forEach(place => {
      addPlaceToTrip(place);
    });

    navigation.navigate('Roadmap');
  };

  const selectedCount = Object.values(selectedForArrange).filter(Boolean).length;

  /**
   * Empty state component when no places are saved
   */
  const EmptyState = () => (
    <View style={styles.emptyContainer}>
      <Ionicons name="bag-outline" size={80} color="#d0d0d0" />
      <Text style={styles.emptyTitle}>{t('Your_Tripbag_is_empty')}</Text>
      <Text style={styles.emptyText}>{t('Go_to_Explore_to_add_some_places')}</Text>
    </View>
  );

  return (
    <View style={styles.container}>
      {/* Top Gradient Bar */}
      <LinearGradient
        style={styles.topBar}
        locations={[0, 0.76]}
        colors={["#ae3cff", Color.colorPlum]}
      >
        <SafeAreaView edges={['top']} style={styles.safeArea}>
          <View style={styles.headerRow}>
            <Text style={styles.smarttravel}>{t('SmartTravel')}</Text>
          </View>
        </SafeAreaView>

        {/* Location and Search Bar */}
        <View style={styles.upperBar}>
          <View style={styles.locationWeatherContainer}>
            <View style={styles.locationRow}>
              <View style={styles.locationWithIcon}>
                <Ionicons name="location" size={14} color={Color.colorLemonchiffon} />
                <Text style={styles.locationText}>{currentCity}</Text>
              </View>

              <TouchableOpacity
                style={styles.planSwitcher}
                onPress={() => setPlanModalVisible(true)}
              >
                <Text style={styles.planSwitcherText} numberOfLines={1}>
                  {getActivePlanName()}
                </Text>
                <Ionicons name="chevron-down" size={14} color="#fff" />
              </TouchableOpacity>
            </View>
          </View>
          
          <View style={styles.searchContainer}>
            <Ionicons name="search" size={18} color="#ccc" />
            <TextInput
              style={styles.searchInput}
              placeholder={t('Make_your_final_decision')}
              placeholderTextColor="#ccc"
            />
          </View>
        </View>
      </LinearGradient>

      {/* Plan Switcher Modal */}
      <Modal
        visible={isPlanModalVisible}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setPlanModalVisible(false)}
      >
        <TouchableWithoutFeedback onPress={() => setPlanModalVisible(false)}>
          <View style={styles.modalOverlay}>
            <TouchableWithoutFeedback>
              <View style={styles.planModalContent}>
                <View style={styles.modalHeader}>
                  <Text style={styles.modalTitle}>{t('Your_Travel_Plans')}</Text>
                  <TouchableOpacity onPress={() => fetchUserPlans()} style={styles.refreshButton}>
                    <Ionicons name="refresh" size={18} color="#ae3cff" />
                  </TouchableOpacity>
                </View>
                
                {isLoadingPlans ? (
                  <View style={styles.loadingContainer}>
                    <ActivityIndicator size="small" color="#ae3cff" />
                    <Text style={styles.loadingText}>{t('Loading_plans...')}</Text>
                  </View>
                ) : savedPlans.length === 0 ? (
                  <View style={styles.emptyPlansContainer}>
                    <Ionicons name="map-outline" size={40} color="#ccc" />
                    <Text style={styles.emptyPlansText}>{t('No_plans_found')}</Text>
                    <Text style={styles.emptyPlansSubtext}>{t('Create_your_first_travel_plan!')}</Text>
                  </View>
                ) : (
                  <ScrollView style={styles.plansList} showsVerticalScrollIndicator={false}>
                    {savedPlans.map((plan) => (
                      <TouchableOpacity
                        key={plan.id}
                        style={[
                          styles.planOption,
                          activePlan?.id === plan.id && styles.planOptionSelected
                        ]}
                        onPress={() => {
                          switchToPlan(plan.id);
                          setPlanModalVisible(false);
                        }}
                      >
                        <View style={[styles.planOptionIcon, { backgroundColor: (plan.iconColor || '#ae3cff') + '20' }]}>
                          <Ionicons 
                            name={plan.icon || 'airplane'} 
                            size={18} 
                            color={plan.iconColor || '#ae3cff'} 
                          />
                        </View>
                        <View style={styles.planOptionContent}>
                          <Text style={[
                            styles.planOptionText,
                            activePlan?.id === plan.id && styles.planOptionTextSelected
                          ]} numberOfLines={1}>
                            {plan.name}
                          </Text>
                          <Text style={styles.planOptionCity}>{plan.city}{plan.country ? `, ${plan.country}` : ''}</Text>
                        </View>
                        {activePlan?.id === plan.id && (
                          <Ionicons name="checkmark-circle" size={20} color="#ae3cff" />
                        )}
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                )}
                
                <View style={styles.planModalDivider} />
                
                <TouchableOpacity
                  style={styles.newPlanOption}
                  onPress={() => {
                    setPlanModalVisible(false);
                    navigation.navigate('NamePage', { selectedCity: currentCity });
                  }}
                >
                  <View style={[styles.planOptionIcon, { backgroundColor: '#e8f5e9' }]}>
                    <Ionicons name="add" size={20} color="#4caf50" />
                  </View>
                  <Text style={styles.newPlanText}>{t('Create_New_Plan')}</Text>
                  <Ionicons name="chevron-forward" size={18} color="#999" />
                </TouchableOpacity>
              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>

      {/* Main Content Area */}
      <KeyboardAvoidingView
        style={styles.contentContainer}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        {tripbagPlaces.length === 0 ? (
          <ScrollView style={styles.scrollView} contentContainerStyle={styles.scrollContent}>
            <EmptyState />
          </ScrollView>
        ) : (
          <>
            <View style={styles.headerSection}>
              <Text style={styles.selectionText}>
                {t('Select_places_and_Sketch_your_map')}
              </Text>
              <TouchableOpacity style={styles.arrangeButton} onPress={handleArrangeMap}>
                <Text style={styles.arrangeButtonText}>
                  {t('Arrange_your_map', { count: selectedCount })}
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.filterContainer}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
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
              </ScrollView>
            </View>

            <ScrollView
              style={styles.scrollView}
              contentContainerStyle={styles.scrollContent}
              showsVerticalScrollIndicator={false}
            >
              {activeFilter === "All" && smartRecommendSections.map((section, index) => (
                 <SimilarPlacesSection
                    key={index}
                    category={section.category}
                    recommendedPlace={section.recommendedPlace}
                    similarPlaces={section.places}
                    onToggleCheckbox={toggleCheckbox}
                    onDelete={handleDelete}
                    onSeeMore={handleSeeMore}
                    onPlacePress={handlePlacePress}
                 />
              ))}

              {activeFilter === "All" && remainingPlaces.length > 0 && (
                 <View style={styles.otherPlacesContainer}>
                    {remainingPlaces.map((place) => (
                      <PlaceCard
                        key={place.id}
                        {...place}
                        onToggleCheckbox={() => toggleCheckbox(place.id)}
                        onDelete={() => handleDelete(place.id)}
                        onSeeMore={handleSeeMore}
                        onPress={handlePlacePress}
                      />
                    ))}
                 </View>
              )}

              {activeFilter !== "All" && (
                <>
                  {filteredPlaces.map((place) => (
                    <PlaceCard
                      key={place.id}
                      {...place}
                      onToggleCheckbox={() => toggleCheckbox(place.id)}
                      onDelete={() => handleDelete(place.id)}
                      onSeeMore={handleSeeMore}
                      onPress={handlePlacePress}
                    />
                  ))}
                </>
              )}
              
              <View style={styles.bottomSpacer} />
            </ScrollView>
          </>
        )}

        <BottomBar activeTab="Tripbag" />

        <PlaceInsightsModal
          visible={insightsModalVisible}
          onClose={(activePlace) => {
            setInsightsModalVisible(false);
            if (activePlace?.id) {
              setSelectedPlaceForInsights((prev) => ({
                ...prev,
                id: activePlace.id,
                name: activePlace.name,
                category: activePlace.category,
                displayCategory: activePlace.category,
              }));
            }
            // Only show feedback modal if both pre and post visit ratings aren't already set
            const hasBothRatings = activePlace?.preVisitInterest > 0 && activePlace?.postVisitRating > 0;
            if (!hasBothRatings) {
              setShowFeedbackModal(true);
            }
          }}
          placeId={selectedPlaceForInsights?.id}
          placeName={selectedPlaceForInsights?.name}
          placeCategory={selectedPlaceForInsights?.category || selectedPlaceForInsights?.displayCategory || ''}
          planId={activePlan?.backendId}
          placeData={selectedPlaceForInsights || {}}
          onNavigateToPlace={(placeId) => {
            setInsightsModalVisible(false);
            const place = favoritePlaces.find(p => p.id === placeId || p.place_id === placeId);
            if (place) {
              setTimeout(() => {
                setSelectedPlaceForInsights({
                  id: placeId,
                  name: place.name,
                  category: place.category,
                  image: typeof place.image === 'string' ? place.image : place.image?.uri,
                  rating: place.rating,
                  location: place.location,
                  openTime: place.openTime,
                  lat: place.lat,
                  lon: place.lon,
                  tag: place.tag,
                  displayCategory: place.category,
                });
                setInsightsModalVisible(true);
              }, 300);
            }
          }}
        />

        {/* Feedback Modal - auto-shows after insights modal closes */}
        <FeedbackModal
          visible={showFeedbackModal}
          onClose={() => {
            setShowFeedbackModal(false);
            setSelectedPlaceForInsights(null);
          }}
          placeId={selectedPlaceForInsights?.id}
          placeName={selectedPlaceForInsights?.name}
          placeCategory={selectedPlaceForInsights?.category || ''}
        />
      </KeyboardAvoidingView>
    </View>
  );
};

/**
 * Stylesheet for Tripbag component
 * @type {Object}
 */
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
    flexDirection: 'column',
    alignItems: 'stretch',
    justifyContent: 'flex-start',
  },
  locationWeatherContainer: {
    marginBottom: 8,
  },
  locationRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: 'space-between',
    width: '100%',
  },
  locationWithIcon: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  locationText: {
    fontSize: 16,
    fontFamily: FontFamily.interSemiBold,
    fontWeight: "600",
    color: Color.colorLemonchiffon,
  },
  searchContainer: {
    backgroundColor: Color.colorWhite,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    width: '100%',
    marginTop: 8,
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
    paddingVertical: 12,
    backgroundColor: Color.colorWhite,
  },
  filterTab: {
    paddingBottom: 6, 
    marginRight: 24,
    marginLeft: 10, 
    alignItems: 'center', 
    justifyContent: 'center',
    minWidth: 40, 
  },
  activeFilterTab: {
    borderBottomWidth: 2,
    borderBottomColor: Color.colorBlack,
  },
  filterText: {
    fontSize: 13,
    fontFamily: FontFamily.interMedium,
    color: "#999",
    textAlign: 'center',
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
  otherPlacesContainer: {
    marginTop: 8,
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
  bottomSpacer: {
    height: 20,
  },
  // Plan Switcher
  planSwitcher: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 6,
    gap: 6,
    maxWidth: 160,
    marginLeft: 0,
  },
  planSwitcherText: {
    color: '#fff',
    fontSize: 12,
    fontFamily: FontFamily.interMedium,
    fontWeight: '500',
  },
  // Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-start',
    paddingTop: 100,
    alignItems: 'flex-end',
    paddingRight: 20,
  },
  planModalContent: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    width: 280,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  modalTitle: {
    fontSize: 14,
    color: '#999',
    marginBottom: 12,
    fontFamily: FontFamily.interMedium,
  },
  planOption: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: 10,
    marginBottom: 4,
    gap: 12,
  },
  planOptionSelected: {
    backgroundColor: '#f9f5ff',
  },
  planOptionIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  planOptionContent: {
    flex: 1,
  },
  planOptionText: {
    fontSize: 15,
    color: '#333',
    fontFamily: FontFamily.interMedium,
  },
  planOptionCity: {
    fontSize: 12,
    color: '#999',
    marginTop: 2,
  },
  planOptionTextSelected: {
    color: '#ae3cff',
    fontWeight: '600',
  },
  planModalDivider: {
    height: 1,
    backgroundColor: '#e0e0e0',
    marginVertical: 12,
  },
  newPlanOption: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 8,
    gap: 12,
  },
  newPlanText: {
    flex: 1,
    fontSize: 15,
    color: '#4caf50',
    fontFamily: FontFamily.interMedium,
    fontWeight: '500',
  },
  // New styles for loading and empty states
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  refreshButton: {
    padding: 4,
  },
  loadingContainer: {
    paddingVertical: 30,
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 8,
    fontSize: 13,
    color: '#999',
  },
  emptyPlansContainer: {
    paddingVertical: 30,
    alignItems: 'center',
  },
  emptyPlansText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#333',
    marginTop: 12,
  },
  emptyPlansSubtext: {
    fontSize: 13,
    color: '#999',
    marginTop: 4,
  },
  plansList: {
    maxHeight: 250,
  },
});

export default Tripbag;