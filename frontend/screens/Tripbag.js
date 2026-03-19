/**
 * Tripbag component - Saved places management
 * @file Tripbag.js
 */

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
  Alert,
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
import { usePlaces } from '../contexts/PlacesContext';
import { useTripContext } from '../contexts/TripContext';
import analyticsService from '../utils/AnalyticsService';
import { normalizeCuisineArray } from '../utils/placeDataNormalization';
import {
  FontFamily,
  Color,
} from "../GlobalStyles";

const Tripbag = () => {
  const navigation = useNavigation();

  useFonts({ 'OceanTrace': require('../assets/fonts/OceanTrace.ttf') });

  const { favoritePlaces, fetchTripbagByCity, removeFromTripbag } = useFavorites();
  const { getPlace } = usePlaces();
  const {
    currentCity,
    currentCityId,
    activePlan,
  } = useTripContext();

  const [activeFilter, setActiveFilter] = useState("All");
  const filterTabs = ['All', 'Hotels', 'Food & Drinks', 'Entertainment', 'Tourism', 'Shopping'];

  // AI Insights modal state
  const [insightsModalVisible, setInsightsModalVisible] = useState(false);
  const [selectedPlaceForInsights, setSelectedPlaceForInsights] = useState(null);
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);

  // Fetch tripbag items when city or plan changes
  useEffect(() => {
    const loadTripbag = async () => {
      const cityIdToUse = currentCityId || activePlan?.cityId || currentCity;
      if (!cityIdToUse) return;
      await fetchTripbagByCity(cityIdToUse);
    };
    loadTripbag();
  }, [currentCityId, activePlan?.cityId, currentCity, fetchTripbagByCity]);

  const parseOpeningHours = (openingHours) => {
    if (!openingHours || openingHours === 'None' || openingHours === 'NULL') {
      return { status: null, closeTime: null, isOpen: null };
    }
    if (typeof openingHours === 'string') {
      if (openingHours.includes('Closes')) {
        return { status: "Open", closeTime: openingHours.split('Closes')[1]?.trim(), isOpen: true };
      } else if (openingHours.includes('24 Hours')) {
        return { status: "24H", closeTime: "Always", isOpen: true };
      }
      return { status: "Open", closeTime: null, isOpen: true };
    }
    if (typeof openingHours === 'object') {
      const { openNow, weekdayDescriptions } = openingHours;
      if (!weekdayDescriptions || weekdayDescriptions.length === 0) {
        return { status: null, closeTime: null, isOpen: openNow };
      }
      const today = new Date().getDay();
      const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
      const todayHours = weekdayDescriptions.find(desc => desc.startsWith(dayNames[today]));
      if (todayHours) {
        const timeMatch = todayHours.match(/:\s*(.+)$/);
        if (timeMatch) {
          const timeStr = timeMatch[1].trim();
          if (timeStr.toLowerCase() === 'closed') return { status: "Closed", closeTime: null, isOpen: false };
          if (timeStr.toLowerCase().includes('open 24 hours')) return { status: "24H", closeTime: "Always", isOpen: true };
          const timeRange = timeStr.split('–').map(t => t.trim());
          if (timeRange.length === 2) {
            return {
              status: openNow ? "Open" : "Closed",
              closeTime: timeRange[1].replace(/\s*PM/g, 'PM').replace(/\s*AM/g, 'AM').replace(/:00/g, ''),
              isOpen: openNow
            };
          }
        }
      }
    }
    return { status: null, closeTime: null, isOpen: null };
  };

  const tripbagPlaces = (favoritePlaces || []).map(place => {
    const { status, closeTime } = parseOpeningHours(place.openTime);
    const cuisines = normalizeCuisineArray(place.cuisine);
    return {
      id: place.id,
      name: place.title,
      image: typeof place.image === 'string' ? { uri: place.image } : place.image,
      category: place.category,
      location: place.location,
      rating: place.rating,
      tag: place.tag,
      cuisine: cuisines,
      price: place.price,
      status: status,
      closeTime: closeTime,
      prediction: place.prediction ?? null,
    };
  });

  // Smart Recommend Grouping
  const getSmartRecommendSections = () => {
    if (activeFilter !== "All") return [];
    const groups = {};
    tripbagPlaces.forEach(place => {
      const isFood = place.category === 'Food & Drinks';
      const key = isFood ? (Array.isArray(place.cuisine) ? place.cuisine[0] : null) : place.tag;
      if (key) {
        if (!groups[key]) groups[key] = [];
        groups[key].push(place);
      }
    });
    const sections = [];
    Object.keys(groups).forEach(key => {
      if (groups[key].length >= 2) {
        sections.push({ category: key, places: groups[key], recommendedPlace: groups[key][0] });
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

  const handleDelete = async (placeId) => {
    Alert.alert('Remove from Tripbag', 'Are you sure?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          const placeData = favoritePlaces.find(p => p.id === placeId || p.place_id === placeId);
          analyticsService.trackTripbagRemove(placeData || { id: placeId }, 'tripbag');
          const success = await removeFromTripbag(placeId);
          if (!success) Alert.alert('Error', 'Failed to remove place from tripbag');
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
    const prediction = fullPlace?.prediction ?? getPlace(placeId)?.prediction ?? null;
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
      prediction,
    });
    setInsightsModalVisible(true);
  };

  const EmptyState = () => (
    <View style={styles.emptyContainer}>
      <Ionicons name="bag-outline" size={80} color="#d0d0d0" />
      <Text style={styles.emptyTitle}>Your Tripbag is empty</Text>
      <Text style={styles.emptyText}>Go to Explore to add some places!</Text>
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
            <Text style={styles.smarttravel}>SmartTravel</Text>
          </View>
        </SafeAreaView>

        <View style={styles.upperBar}>
          <View style={styles.locationWeatherContainer}>
            <View style={styles.locationRow}>
              <View style={styles.locationWithIcon}>
                <Ionicons name="location" size={14} color={Color.colorLemonchiffon} />
                <Text style={styles.locationText}>{currentCity}</Text>
              </View>
            </View>
          </View>

          <View style={styles.searchContainer}>
            <Ionicons name="search" size={18} color="#ccc" />
            <TextInput
              style={styles.searchInput}
              placeholder="Search your saved places"
              placeholderTextColor="#ccc"
            />
          </View>
        </View>
      </LinearGradient>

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
            {/* Filter Tabs */}
            <View style={styles.filterContainer}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {filterTabs.map((tab) => (
                  <Pressable
                    key={tab}
                    style={[styles.filterTab, activeFilter === tab && styles.activeFilterTab]}
                    onPress={() => setActiveFilter(tab)}
                  >
                    <Text style={[styles.filterText, activeFilter === tab && styles.activeFilterText]}>
                      {tab}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>

            {/* Main Content Scroll */}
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
            const hasBothRatings = activePlace?.preVisitInterest > 0 && activePlace?.postVisitRating > 0;
            if (!hasBothRatings) setShowFeedbackModal(true);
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
              const prediction = place.prediction ?? getPlace(placeId)?.prediction ?? null;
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
                  prediction,
                });
                setInsightsModalVisible(true);
              }, 300);
            }
          }}
        />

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

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f5f5f5" },
  topBar: { width: "100%", paddingBottom: 16 },
  safeArea: { alignItems: "center", justifyContent: "center", paddingTop: 6, paddingBottom: 12 },
  smarttravel: { fontSize: 20, fontFamily: "OceanTrace", color: Color.colorWhite, fontWeight: "500" },
  upperBar: { width: "100%", paddingHorizontal: 16, flexDirection: 'column', alignItems: 'stretch', justifyContent: 'flex-start' },
  locationWeatherContainer: { marginBottom: 8 },
  locationRow: { flexDirection: "row", alignItems: "center", width: '100%' },
  locationWithIcon: { flexDirection: "row", alignItems: "center", gap: 4 },
  locationText: { fontSize: 16, fontFamily: FontFamily.interSemiBold, fontWeight: "600", color: Color.colorLemonchiffon },
  searchContainer: { backgroundColor: Color.colorWhite, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, flexDirection: "row", alignItems: "center", width: '100%', marginTop: 8 },
  searchInput: { fontSize: 13, fontFamily: FontFamily.interRegular, color: Color.colorBlack, flex: 1, marginLeft: 8 },
  contentContainer: { flex: 1 },
  filterContainer: { paddingVertical: 12, backgroundColor: Color.colorWhite },
  filterTab: { paddingBottom: 6, marginRight: 24, marginLeft: 10, alignItems: 'center', justifyContent: 'center', minWidth: 40 },
  activeFilterTab: { borderBottomWidth: 2, borderBottomColor: Color.colorBlack },
  filterText: { fontSize: 13, fontFamily: FontFamily.interMedium, color: "#999", textAlign: 'center' },
  activeFilterText: { color: Color.colorBlack, fontWeight: "600" },
  scrollView: { flex: 1 },
  scrollContent: { paddingTop: 16, paddingBottom: 100 },
  otherPlacesContainer: { marginTop: 8 },
  emptyContainer: { flex: 1, alignItems: "center", justifyContent: "center", paddingTop: 100, paddingHorizontal: 40 },
  emptyTitle: { fontSize: 20, fontFamily: FontFamily.interSemiBold, color: Color.colorBlack, marginTop: 20, marginBottom: 8 },
  emptyText: { fontSize: 14, fontFamily: FontFamily.interRegular, color: "#999", textAlign: "center", lineHeight: 20 },
  bottomSpacer: { height: 20 },
});

export default Tripbag;
