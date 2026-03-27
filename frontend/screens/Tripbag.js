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
import BottomBar from "../components/BottomBar";
import PlaceCard from "../components/PlaceCard";
import PlaceInsightsModal from "../components/PlaceInsightsModal";
import FeedbackModal from "../components/FeedbackModal";
import { useFavorites } from '../contexts/FavoritesContext';
import { usePlaces } from '../contexts/PlacesContext';
import { useTripContext } from '../contexts/TripContext';
import analyticsService from '../utils/AnalyticsService';
import { normalizeCuisineArray } from '../utils/placeDataNormalization';
import { resolveImageUrl } from '../utils/imageUtils';
import {
  FontFamily,
  Color,
} from "../GlobalStyles";
import { useTranslation } from 'react-i18next';
import { getThemeColors } from '../utils/theme';

const Tripbag = () => {
  const { t } = useTranslation();

  useFonts({ 'OceanTrace': require('../assets/fonts/OceanTrace.ttf') });

  const { favoritePlaces, fetchTripbagByCity, removeFromTripbag } = useFavorites();
  const { getPlace } = usePlaces(); // source of truth for place details
  const {
    currentCity,
    currentCityId,
    activePlan,
    theme,
  } = useTripContext();
  const themeColors = getThemeColors(theme);

  const [activeFilter, setActiveFilter] = useState("All");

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
        return { status: openNow ? "Open" : "Closed", closeTime: null, isOpen: openNow };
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
            // Extract end time and clean it up
            const endTime = timeRange[1]
              .replace(/\s*(AM|PM)/g, '$1')
              .replace(/:00/g, '');
            return {
              status: openNow ? "Open" : "Closed",
              closeTime: endTime,
              isOpen: openNow
            };
          }
          // Handle single time value (fallback)
          return {
            status: openNow ? "Open" : "Closed",
            closeTime: timeStr.replace(/\s*(AM|PM)/g, '$1').replace(/:00/g, ''),
            isOpen: openNow
          };
        }
      }
    }
    return { status: null, closeTime: null, isOpen: null };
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

  const filteredPlaces = effectiveFilter === "All"
    ? tripbagPlaces
    : tripbagPlaces.filter(place => place.tags[0] === effectiveFilter);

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
          if (!success) Alert.alert('Error', 'Failed to remove place from tripbag');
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
      <Ionicons name="bag-outline" size={80} color={themeColors.text.tertiary} />
      <Text style={[styles.emptyTitle, { color: themeColors.text.primary }]}>{t('Your_Tripbag_is_empty')}</Text>
      <Text style={[styles.emptyText, { color: themeColors.text.secondary }]}>{t('Go_to_Explore_to_add_some_places')}</Text>
    </View>
  );

  return (
    <View style={[styles.container, { backgroundColor: themeColors.background.primary }]}>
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
              style={[styles.searchInput, { color: themeColors.text.primary, backgroundColor: themeColors.background.secondary }]}
              placeholder="Search your saved places"
              placeholderTextColor={themeColors.text.tertiary}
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
                {filterTabs.map((tag) => (
                  <Pressable
                    key={tag}
                    style={[
                      styles.filterTab,
                      { backgroundColor: themeColors.background.secondary },
                      effectiveFilter === tag && { backgroundColor: themeColors.interactive.primary }
                    ]}
                    onPress={() => setActiveFilter(tag)}
                  >
                    <Text style={[
                      styles.filterText,
                      { color: themeColors.text.secondary },
                      effectiveFilter === tag && { color: themeColors.text.inverse }
                    ]}>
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
              {filteredPlaces.map((place) => (
                <PlaceCard
                  key={place.id}
                  {...place}
                  onDelete={() => handleDelete(place.id)}
                  onPress={handlePlacePress}
                />
              ))}
              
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
  container: { flex: 1 },
  topBar: { width: "100%", paddingBottom: 16 },
  safeArea: { alignItems: "center", justifyContent: "center", paddingTop: 6, paddingBottom: 12 },
  smarttravel: { fontSize: 20, fontFamily: "OceanTrace", color: Color.colorWhite, fontWeight: "500" },
  upperBar: { width: "100%", paddingHorizontal: 16, flexDirection: 'column', alignItems: 'stretch', justifyContent: 'flex-start' },
  locationWeatherContainer: { marginBottom: 8 },
  locationRow: { flexDirection: "row", alignItems: "center", width: '100%' },
  locationWithIcon: { flexDirection: "row", alignItems: "center", gap: 4 },
  locationText: { fontSize: 16, fontFamily: FontFamily.interSemiBold, fontWeight: "600", color: Color.colorLemonchiffon },
  searchContainer: { borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, flexDirection: "row", alignItems: "center", width: '100%', marginTop: 8 },
  searchInput: { fontSize: 13, fontFamily: FontFamily.interRegular, flex: 1, marginLeft: 8 },
  contentContainer: { flex: 1 },
  filterContainer: { paddingVertical: 12 },
  filterTab: { paddingBottom: 6, marginRight: 24, marginLeft: 10, alignItems: 'center', justifyContent: 'center', minWidth: 40, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
  filterText: { fontSize: 13, fontFamily: FontFamily.interMedium, textAlign: 'center' },
  scrollView: { flex: 1 },
  scrollContent: { paddingTop: 16, paddingBottom: 100 },
  otherPlacesContainer: { marginTop: 8 },
  emptyContainer: { flex: 1, alignItems: "center", justifyContent: "center", paddingTop: 100, paddingHorizontal: 40 },
  emptyTitle: { fontSize: 20, fontFamily: FontFamily.interSemiBold, marginTop: 20, marginBottom: 8 },
  emptyText: { fontSize: 14, fontFamily: FontFamily.interRegular, textAlign: "center", lineHeight: 20 },
  bottomSpacer: { height: 20 },
});

export default Tripbag;
