/**
 * Tripbag component - Saved places management
 * @file Tripbag.js
 */

import { useState, useEffect } from "react";
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { renderPlanIcon } from '../utils/renderPlanIcon';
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
import BottomNavigationBar from "../components/BottomNavigationBar";
import TripbagPlaceCard from "../components/TripbagPlaceCard";
import PlaceInsightsModal from "../components/PlaceInsightsModal";
import PlaceFeedbackModal from "../components/PlaceFeedbackModal";
import { useFavorites } from '../contexts/FavoritesContext';
import { usePlaces } from '../contexts/PlacesContext';
import { useTripContext } from '../contexts/TripContext';
import analyticsService from '../utils/AnalyticsService';
import { normalizeCuisineArray } from '../utils/placeDataNormalization';
import { resolveImageUrl } from '../utils/imageUtils';
import { deriveOpeningHoursState, getClosingTimeFromDisplayText } from '../utils/openingHours';
import {
  FontFamily,
  Color,
} from "../GlobalStyles";
import { useTranslation } from 'react-i18next';
import { adjustColor, IconWallpaper, useThemeColor } from '../utils/themeUtils';

const TripbagScreen = () => {
  const { t } = useTranslation();
  const theme = useThemeColor();

  useFonts({ 'OceanTrace': require('../assets/fonts/OceanTrace.ttf') });

  const { favoritePlaces, fetchTripbagByCity, removeFromTripbag } = useFavorites();
  const { getPlace } = usePlaces(); // source of truth for place details
  const {
    currentCity,
    currentCityId,
    activePlan,
  } = useTripContext();

  const [activeFilter, setActiveFilter] = useState("All");

  const [searchQuery, setSearchQuery] = useState(""); //added state for search (trip bag search)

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
    const parsed = deriveOpeningHoursState(openingHours);

    if (!parsed.text && parsed.isOpen == null) {
      return { status: null, closeTime: null, isOpen: null };
    }

    if (parsed.text === 'Open 24 hours') {
      return { status: '24H', closeTime: 'Always', isOpen: true };
    }

    if (parsed.text === 'Closed' || parsed.isOpen === false) {
      return { status: 'Closed', closeTime: null, isOpen: false };
    }

    const closeTime = getClosingTimeFromDisplayText(parsed.text);
    return {
      status: parsed.isOpen === true ? 'Open' : null,
      closeTime,
      isOpen: parsed.isOpen,
    };
  };

  const tripbagPlaces = (favoritePlaces || []).map(place => {
    const details = getPlace(place.place_id) || {};
    const { status, closeTime } = parseOpeningHours(details.opening_hours);
    const cuisines = normalizeCuisineArray(details.cuisine?.length ? details.cuisine : place.cuisine);
    return {
      id: place.place_id,
      name: details.name || place.title || place.name,
      image: details.image
        ? { uri: resolveImageUrl(details.image) }
        : (typeof place.image === 'string' ? { uri: place.image } : place.image),
      category: details.category || place.category,
      location: details.address,
      rating: details.rating,
      tags: Array.isArray(details.tags) ? details.tags : [],
      tag: Array.isArray(details.tags) && details.tags.length > 0
        ? details.tags[0]
        : (place.displayCategory || place.tag || null),
      cuisine: cuisines,
      price: details.price,
      status,
      closeTime,
      prediction: place.prediction ?? null,
    };
  });

  // Count by first tag (one place = one category), take top 5
  const tagCount = {};
  tripbagPlaces.forEach(place => {
    const primary = place.tags[0];
    if (primary) tagCount[primary] = (tagCount[primary] || 0) + 1;
  });
  const topTags = Object.entries(tagCount)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([tag]) => tag);

  const filterTabs = ["All", ...topTags];

  const formatTabLabel = (tag) => {
    if (tag === "All") return t('All');
    return tag.charAt(0).toUpperCase() + tag.slice(1).replace(/_/g, ' ');
  };

  // Reset to "All" if the active tag dropped out of the top 5
  const effectiveFilter = filterTabs.includes(activeFilter) ? activeFilter : "All";

  const filteredPlaces = (effectiveFilter === "All"
    ? tripbagPlaces
    : tripbagPlaces.filter(place => place.tags[0] === effectiveFilter)
  ).filter(place => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      place.name?.toLowerCase().includes(q) ||
      place.category?.toLowerCase().includes(q) ||
      place.tags?.some(tag => tag.toLowerCase().includes(q)) ||
      place.cuisine?.some(c => c.toLowerCase().includes(q))
    );

    
  });

  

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
          if (!success) Alert.alert(t('error'), t('failed_remove_place_tripbag'));
        }
      },
    ]);
  };

  const handlePlacePress = (placeId, placeName, placeCategory) => {
    const minimalPlace = favoritePlaces.find(p => p.id === placeId || p.place_id === placeId);
    const details = getPlace(placeId) || {};
    const prediction = minimalPlace?.prediction ?? details.prediction ?? null;
    setSelectedPlaceForInsights({
      id: placeId,
      name: placeName,
      category: placeCategory,
      image: details.image || null,
      rating: details.rating,
      location: details.address,
      openTime: details.opening_hours,
      lat: details.lat ?? minimalPlace?.lat,
      lon: details.lon ?? minimalPlace?.lon,
      tag: Array.isArray(details.tags) && details.tags.length > 0 ? details.tags[0] : null,
      displayCategory: placeCategory,
      prediction,
    });
    setInsightsModalVisible(true);
  };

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
        colors={[theme.primary, theme.light]}
      >
        <IconWallpaper plan={theme.plan} />
        <SafeAreaView edges={['top']} style={styles.safeArea}>
          <View style={styles.headerRow}>
            <Text style={styles.smarttravel}>{t('SmartTravel')}</Text>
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
              placeholder={t('Search_your_saved_places')}
              placeholderTextColor="#ccc"
              value={searchQuery}
              onChangeText={setSearchQuery}
              returnKeyType="search"
            />
            {searchQuery.length > 0 && (
              <Pressable onPress={() => setSearchQuery("")}>
                <Ionicons name="close-circle" size={18} color="#ccc" />
              </Pressable>
            )}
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
                {filterTabs.map((tag) => (
                  <Pressable
                    key={tag}
                    style={[styles.filterTab, effectiveFilter === tag && styles.activeFilterTab]}
                    onPress={() => setActiveFilter(tag)}
                  >
                    <Text style={[styles.filterText, effectiveFilter === tag && styles.activeFilterText]}>
                      {formatTabLabel(tag)}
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
            {filteredPlaces.length === 0 && searchQuery.trim() ? (
            <View style={styles.emptyContainer}>
              <Ionicons name="search-outline" size={60} color="#d0d0d0" />
              <Text style={styles.emptyTitle}>No results found :c</Text>
              <Text style={styles.emptyText}>Try a different search term</Text>
            </View>
          ) : (
            filteredPlaces.map((place) => (
              <TripbagPlaceCard
                key={place.id}
                {...place}
                onDelete={() => handleDelete(place.id)}
                onPress={handlePlacePress}
              />
            ))
          )}

          <View style={styles.bottomSpacer} />
        </ScrollView>
      </>
    )}

        <BottomNavigationBar activeTab="Tripbag" />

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
            const minimalPlace = favoritePlaces.find(p => p.id === placeId || p.place_id === placeId);
            const details = getPlace(placeId) || {};
            if (minimalPlace || details.name) {
              const prediction = minimalPlace?.prediction ?? details.prediction ?? null;
              setTimeout(() => {
                setSelectedPlaceForInsights({
                  id: placeId,
                  name: details.name || minimalPlace?.name,
                  category: details.category || minimalPlace?.category,
                  image: details.image || null,
                  rating: details.rating,
                  location: details.address,
                  openTime: details.opening_hours,
                  lat: details.lat ?? minimalPlace?.lat,
                  lon: details.lon ?? minimalPlace?.lon,
                  tag: Array.isArray(details.tags) && details.tags.length > 0 ? details.tags[0] : null,
                  displayCategory: details.category || minimalPlace?.category,
                  prediction,
                });
                setInsightsModalVisible(true);
              }, 300);
            }
          }}
        />

        <PlaceFeedbackModal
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

export default TripbagScreen;
