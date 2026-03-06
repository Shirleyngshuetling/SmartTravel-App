/**
 * @fileoverview PlaceInsightsModal - Redesigned AI-powered place detail panel
 * Matches Figma design: Hero image → Place info → Online Search → Nearby (all scrollable)
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Animated,
  Dimensions,
  Image,
  Platform,
  Linking,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Constants from 'expo-constants';
import { FontFamily } from '../GlobalStyles';
import {
  SEARCH_ENGINE_LIST,
  CONTENT_CATEGORIES,
  openExternalSearch,
  buildSearchQuery,
} from '../utils/ExternalSearchService';
import MapSection from './MapSection';
import NearbyPlaceCard from './NearbyPlaceCard';
import { useFavorites } from '../contexts/FavoritesContext';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const API_BASE_URL = Constants.expoConfig?.extra?.backendUrl || 'http://10.249.94.128:5000';
const HERO_HEIGHT = 250;

/* ─────────────── Category icon mapping for content cards ─────────────── */
const CATEGORY_ICONS = {
  Reviews: 'chatbubbles-outline',
  Food: 'restaurant-outline',
  Tips: 'bulb-outline',
  Photos: 'images-outline',
  Vlogs: 'videocam-outline',
  History: 'library-outline',
  Events: 'calendar-outline',
  Transport: 'bus-outline',
  Shopping: 'bag-handle-outline',
  Nightlife: 'wine-outline',
};

/* ─────────────── Match Score Badge (frosted pill, top-right) ─────────────── */
const MatchScoreBadge = ({ percentage }) => (
  <View style={matchStyles.outer}>
    <View style={matchStyles.pill}>
      <Ionicons name="sparkles" size={12} color="#fff" />
      <Text style={matchStyles.pct}>{percentage}%</Text>
      <Text style={matchStyles.label}>match</Text>
    </View>
  </View>
);

const matchStyles = StyleSheet.create({
  outer: { position: 'absolute', top: 14, right: 14, zIndex: 5 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(174,60,255,0.75)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.3)',
  },
  pct: {
    fontSize: 14,
    fontWeight: '700',
    color: '#fff',
    fontFamily: FontFamily.interSemiBold,
  },
  label: {
    fontSize: 10,
    fontWeight: '400',
    color: 'rgba(255,255,255,0.85)',
    fontFamily: FontFamily.interRegular,
  },
});

/* ─────────────── Opening Hours Parser ─────────────── */
function parseOpeningHours(openingHours) {
  if (!openingHours || openingHours === 'None' || openingHours === 'NULL') {
    return { text: 'Whole day', isOpen: null };
  }
  if (typeof openingHours === 'string') {
    const isOpen = openingHours.toLowerCase().includes('open');
    return { text: openingHours, isOpen };
  }
  if (typeof openingHours === 'object') {
    const { openNow, weekdayDescriptions } = openingHours;
    if (!weekdayDescriptions || weekdayDescriptions.length === 0) {
      return { text: 'Whole day', isOpen: openNow };
    }
    const today = new Date().getDay();
    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const todayHours = weekdayDescriptions.find((d) => d.startsWith(dayNames[today]));
    if (todayHours) {
      const timeMatch = todayHours.match(/:\s*(.+)$/);
      if (timeMatch) {
        const t = timeMatch[1].trim();
        if (t.toLowerCase() === 'closed') return { text: 'Closed', isOpen: false };
        if (t.toLowerCase().includes('open 24 hours')) return { text: 'Open 24 hours', isOpen: true };
        const simplified = t
          .replace(/\s*AM/g, 'AM').replace(/\s*PM/g, 'PM')
          .replace(/\s*–\s*/g, '-').replace(/\s*-\s*/g, '-')
          .replace(/:00/g, '');
        return { text: simplified, isOpen: openNow };
      }
    }
  }
  return { text: 'Whole day', isOpen: null };
}

/* ─────────────── Map Navigation Helper ─────────────── */
function openMapsNavigation(lat, lon, label) {
  const encoded = encodeURIComponent(label || '');
  const url = Platform.select({
    ios: `maps:0,0?q=${encoded}&ll=${lat},${lon}`,
    android: `geo:${lat},${lon}?q=${lat},${lon}(${encoded})`,
    default: `https://www.google.com/maps/search/?api=1&query=${lat},${lon}`,
  });
  Linking.openURL(url).catch((err) => console.error('Failed to open maps:', err));
}

/* ═══════════════════════════════════════════════════════
   MAIN COMPONENT
   ═══════════════════════════════════════════════════════ */
const PlaceInsightsModal = ({
  visible,
  onClose,
  placeId,
  placeName,
  placeCategory,
  planId,
  onNavigateToPlace,
  placeData = {},
}) => {
  const [loading, setLoading] = useState(true);
  const [insights, setInsights] = useState(null);
  const [error, setError] = useState(null);
  const [details, setDetails] = useState(null);
  const [functionTab, setFunctionTab] = useState('search'); // 'search' | 'nearby'
  const [nearbyPlaces, setNearbyPlaces] = useState([]);
  const [loadingNearby, setLoadingNearby] = useState(false);
  const [selectedEngine, setSelectedEngine] = useState('google');
  const [selectedCategory, setSelectedCategory] = useState('Reviews');

  // Internal navigation state — for opening a nearby place's insight
  const [internalPlaceId, setInternalPlaceId] = useState(null);
  const [internalPlaceName, setInternalPlaceName] = useState(null);
  const [internalPlaceCategory, setInternalPlaceCategory] = useState(null);
  const [internalPlaceData, setInternalPlaceData] = useState(null);

  const slideAnim = useRef(new Animated.Value(SCREEN_HEIGHT)).current;
  const nearbyFetched = useRef(false);
  const scrollRef = useRef(null);
  const searchSectionY = useRef(0);
  const nearbySectionY = useRef(0);
  const infoCardY = useRef(0);

  // Favorites hook for like button
  const { isFavorite, addToTripbag, removeFromTripbag } = useFavorites();

  // Use internal state if navigating to a nearby place, else use props
  const activePlaceId = internalPlaceId || placeId;
  const activePlaceName = internalPlaceName || placeName;
  const activePlaceCategory = internalPlaceCategory || placeCategory;
  const activeData = internalPlaceData || placeData;

  const isLiked = isFavorite(activePlaceId);

  // Derived data
  const placeImage = activeData.image || activeData.image_urls || details?.image_urls || null;
  const placeRating = activeData.rating || details?.rating || null;
  const placeAddress = activeData.location || activeData.address || details?.address || null;
  const placeOpenTime = activeData.openTime || activeData.opening_hours || details?.opening_hours || null;
  const placeLat = activeData.lat || details?.lat || null;
  const placeLon = activeData.lon || details?.lon || null;

  // Reset internal nav state when modal opens/closes or placeId prop changes
  useEffect(() => {
    if (visible && placeId) {
      setInternalPlaceId(null);
      setInternalPlaceName(null);
      setInternalPlaceCategory(null);
      setInternalPlaceData(null);
    }
  }, [visible, placeId]);

  // Effects — fetch data when active place changes
  useEffect(() => {
    if (visible && activePlaceId) {
      setLoading(true);
      setError(null);
      setInsights(null);
      nearbyFetched.current = false;
      setNearbyPlaces([]);
      setDetails(null);
      setSelectedEngine('google');
      setSelectedCategory('Reviews');
      setFunctionTab('search');
      fetchInsights();
      fetchNearbyPlaces();
      if (!activeData.image || !activeData.lat) {
        fetchPlaceDetails();
      }
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    }
  }, [visible, activePlaceId]);

  useEffect(() => {
    if (visible) {
      Animated.spring(slideAnim, { toValue: 0, useNativeDriver: true, tension: 65, friction: 11 }).start();
    } else {
      Animated.timing(slideAnim, { toValue: SCREEN_HEIGHT, duration: 200, useNativeDriver: true }).start();
    }
  }, [visible]);

  // Fetchers
  const fetchInsights = async () => {
    const pid = internalPlaceId || placeId;
    try {
      const url = planId
        ? `${API_BASE_URL}/api/insights/${pid}?planId=${planId}`
        : `${API_BASE_URL}/api/insights/${pid}`;
      const response = await fetch(url, {
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
      });
      if (!response.ok) throw new Error('Failed to fetch insights');
      setInsights(await response.json());
    } catch (err) {
      console.error('Error fetching insights:', err);
      setError('Unable to load insights. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const fetchPlaceDetails = async () => {
    const pid = internalPlaceId || placeId;
    try {
      const response = await fetch(
        `${API_BASE_URL}/api/destination/details?id=${pid}`,
        { headers: { 'Content-Type': 'application/json' } }
      );
      if (response.ok) setDetails(await response.json());
    } catch (err) {
      console.error('Error fetching place details:', err);
    }
  };

  const fetchNearbyPlaces = async () => {
    if (nearbyFetched.current) return;
    const pid = internalPlaceId || placeId;
    setLoadingNearby(true);
    nearbyFetched.current = true;
    try {
      const response = await fetch(
        `${API_BASE_URL}/api/destination/nearby?id=${pid}`,
        { headers: { 'Content-Type': 'application/json' } }
      );
      if (response.ok) {
        const data = await response.json();
        setNearbyPlaces(Array.isArray(data) ? data : data.nearby || []);
      }
    } catch (err) {
      console.error('Error fetching nearby places:', err);
    } finally {
      setLoadingNearby(false);
    }
  };

  const handleToggleLike = async () => {
    if (isLiked) {
      const success = await removeFromTripbag(null, activePlaceId);
      if (!success) Alert.alert('Error', 'Failed to remove from tripbag');
    } else {
      const success = await addToTripbag(null, activePlaceId, activeData);
      if (!success) Alert.alert('Error', 'Failed to add to tripbag');
    }
  };

  // Navigate to a nearby place's insight (internal re-render, no modal close/open)
  const handleNearbyPress = (place) => {
    setInternalPlaceId(place.id);
    setInternalPlaceName(place.place_name || place.name || 'Place');
    setInternalPlaceCategory(place.category || '');
    setInternalPlaceData({
      image: place.image_urls || place.image,
      lat: place.lat,
      lon: place.lon,
      rating: place.place_rating || place.rating,
    });
  };

  const hours = parseOpeningHours(placeOpenTime);

  // ════════════════ RENDER ════════════════
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <View style={s.overlay}>
        <TouchableOpacity style={s.backdrop} onPress={onClose} />

        <Animated.View style={[s.modalContainer, { transform: [{ translateY: slideAnim }] }]}>
          {/* ── Drag handle bar ── */}
          <TouchableOpacity style={s.handleBar} onPress={onClose} activeOpacity={0.6}>
            <View style={s.handlePill} />
          </TouchableOpacity>

          <ScrollView
            ref={scrollRef}
            style={s.scrollView}
            showsVerticalScrollIndicator={false}
            bounces={false}
          >
            {/* ════ HERO IMAGE ════ */}
            <View style={s.heroWrap}>
              {placeImage ? (
                <Image
                  source={{
                    uri: typeof placeImage === 'string' && placeImage.includes(',')
                      ? placeImage.split(',')[0].trim()
                      : placeImage,
                  }}
                  style={s.heroImg}
                  resizeMode="cover"
                />
              ) : (
                <View style={[s.heroImg, s.heroPlaceholder]}>
                  <Ionicons name="image-outline" size={48} color="#ccc" />
                </View>
              )}

              {/* Close button (top-left) */}
              <TouchableOpacity
                style={s.closeBtn}
                onPress={onClose}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons name="close" size={22} color="#fff" />
              </TouchableOpacity>

              {/* Like button (top-left, next to close) */}
              <TouchableOpacity
                style={s.likeBtn}
                onPress={handleToggleLike}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons
                  name={isLiked ? 'heart' : 'heart-outline'}
                  size={22}
                  color={isLiked ? '#ff6b6b' : '#fff'}
                />
              </TouchableOpacity>

              {/* Match badge */}
              {insights?.match_percentage != null && (
                <MatchScoreBadge percentage={insights.match_percentage} />
              )}

              {/* Bottom gradient + tags + AI description */}
              <LinearGradient
                colors={['transparent', 'rgba(0,0,0,0.55)']}
                style={s.heroBottomGradient}
              >
                {/* Dynamic tags (bottom-left pills) */}
                {insights?.dynamic_tags && insights.dynamic_tags.length > 0 && (
                  <View style={s.heroTagsRow}>
                    {insights.dynamic_tags.slice(0, 3).map((tag, idx) => (
                      <View key={idx} style={s.heroTagPill}>
                        <Text style={s.heroTagText}>{tag}</Text>
                      </View>
                    ))}
                  </View>
                )}
                {/* AI short description */}
                {insights?.short_description && (
                  <Text style={s.heroDescription} numberOfLines={2}>
                    "{insights.short_description}"
                  </Text>
                )}
              </LinearGradient>
            </View>

            {/* ════ WHITE INFO CARD (overlaps hero) ════ */}
            <View style={s.infoCard} onLayout={(e) => { infoCardY.current = e.nativeEvent.layout.y; }}>
              {loading ? (
                <View style={s.loadingWrap}>
                  <ActivityIndicator size="large" color="#ae3cff" />
                  <Text style={s.loadingLabel}>Generating insights...</Text>
                </View>
              ) : error ? (
                <View style={s.errorWrap}>
                  <Ionicons name="alert-circle-outline" size={40} color="#FF6B6B" />
                  <Text style={s.errorLabel}>{error}</Text>
                  <TouchableOpacity style={s.retryBtn} onPress={fetchInsights}>
                    <Text style={s.retryLabel}>Try Again</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <>
                  {/* Place Name */}
                  <Text style={s.placeName}>{activePlaceName || 'Place'}</Text>

                  {/* Pro Tips (plain centered text, matching Figma) */}
                  {insights?.pro_tips && insights.pro_tips.length > 0 && (
                    <View style={s.tipsWrap}>
                      {insights.pro_tips.map((tip, i) => (
                        <Text key={i} style={s.tipLine}>
                          · {tip}
                        </Text>
                      ))}
                    </View>
                  )}

                  {/* Rating + Match line */}
                  <View style={s.ratingRow}>
                    {placeRating != null && (
                      <>
                        <Text style={s.ratingVal}>{placeRating} Star</Text>
                        <Text style={s.dot}> · </Text>
                      </>
                    )}
                    {insights?.match_percentage != null && (
                      <Text style={s.matchVal}>{insights.match_percentage}% Match</Text>
                    )}
                  </View>

                  {/* ──── Divider ──── */}
                  <View style={s.divider} />

                  {/* Opening hours */}
                  <View style={s.detailRow}>
                    <Text style={s.detailLabel}>Opening hours:</Text>
                    <Text
                      style={[
                        s.detailValue,
                        hours.isOpen === true && { color: '#419600' },
                        hours.isOpen === false && { color: '#ff4444' },
                      ]}
                    >
                      {hours.text}
                    </Text>
                  </View>

                  {/* Address + Map link */}
                  {placeAddress && (
                    <View style={s.detailRow}>
                      <Text style={s.detailLabel} numberOfLines={1}>
                        {placeAddress}
                      </Text>
                      {placeLat && placeLon && (
                        <TouchableOpacity
                          style={s.mapLink}
                          onPress={() => openMapsNavigation(placeLat, placeLon, activePlaceName)}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        >
                          <Ionicons name="map-outline" size={14} color="#ae3cff" />
                          <Text style={s.mapLinkText}>Map</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  )}

                  {/* Crowd Vibe */}
                  {insights?.crowd_vibe_guess && (
                    <View style={s.detailRow}>
                      <Text style={s.detailLabel}>Crowded Vibe:</Text>
                      <Text style={s.detailValue} numberOfLines={2}>
                        {insights.crowd_vibe_guess}
                      </Text>
                    </View>
                  )}

                  {/* ──── Divider ──── */}
                  <View style={s.divider} />

                  {/* ════ TAB TOGGLE (scroll-to anchors) ════ */}
                  <View style={s.tabRow}>
                    <TouchableOpacity
                      style={[s.tabItem, functionTab === 'search' && s.tabItemActive]}
                      onPress={() => {
                        setFunctionTab('search');
                        scrollRef.current?.scrollTo({ y: searchSectionY.current, animated: true });
                      }}
                    >
                      <Text style={[s.tabLabel, functionTab === 'search' && s.tabLabelActive]}>
                        Online Search
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[s.tabItem, functionTab === 'nearby' && s.tabItemActive]}
                      onPress={() => {
                        setFunctionTab('nearby');
                        scrollRef.current?.scrollTo({ y: nearbySectionY.current, animated: true });
                      }}
                    >
                      <Text style={[s.tabLabel, functionTab === 'nearby' && s.tabLabelActive]}>
                        Nearby
                      </Text>
                    </TouchableOpacity>
                  </View>

                  <View style={s.divider} />

                  {/* ════ ONLINE SEARCH SECTION ════ */}
                  <View onLayout={(e) => { searchSectionY.current = infoCardY.current + e.nativeEvent.layout.y; }}>
                    <Text style={s.sectionHeader}>Online Search</Text>
                    <View style={s.searchSection}>
                      {/* Engine selector */}
                      <Text style={s.sectionSmallLabel}>Select your engine</Text>
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={s.engineRow}
                      >
                        {SEARCH_ENGINE_LIST.map((eng) => {
                          const active = selectedEngine === eng.key;
                          return (
                            <TouchableOpacity
                              key={eng.key}
                              style={[s.engineBtn, active && s.engineBtnActive]}
                              onPress={() => setSelectedEngine(eng.key)}
                            >
                              <Ionicons name={eng.icon} size={18} color={active ? eng.color : '#999'} />
                              <Text style={[s.engineLabel, active && { color: eng.color }]}>
                                {eng.label}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </ScrollView>

                      {/* Content category cards */}
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={s.catCardRow}
                      >
                        {CONTENT_CATEGORIES.map((cat) => {
                          const active = selectedCategory === cat;
                          return (
                            <TouchableOpacity
                              key={cat}
                              style={[s.catCard, active && s.catCardActive]}
                              onPress={() => setSelectedCategory(cat)}
                            >
                              <Ionicons
                                name={CATEGORY_ICONS[cat] || 'search-outline'}
                                size={28}
                                color={active ? '#ae3cff' : '#888'}
                              />
                              <Text style={[s.catCardLabel, active && s.catCardLabelActive]}>
                                {cat}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </ScrollView>

                      {/* Search action */}
                      <TouchableOpacity
                        style={s.searchActionBtn}
                        onPress={() => openExternalSearch(selectedEngine, activePlaceName, selectedCategory)}
                      >
                        <Ionicons name="open-outline" size={16} color="#fff" />
                        <Text style={s.searchActionLabel}>
                          Search "{buildSearchQuery(activePlaceName, selectedCategory)}"
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>

                  <View style={s.divider} />

                  {/* ════ NEARBY SECTION ════ */}
                  <View onLayout={(e) => { nearbySectionY.current = infoCardY.current + e.nativeEvent.layout.y; }}>
                    <Text style={s.sectionHeader}>Nearby</Text>
                    <View style={s.nearbySection}>
                      {/* Map */}
                      {placeLat && placeLon && (
                        <View style={s.mapWrap}>
                          <MapSection
                            recommendations={nearbyPlaces
                              .filter((p) => p.lat && p.lon)
                              .map((p) => ({
                                id: p.id,
                                title: p.place_name || p.name,
                                lat: parseFloat(p.lat),
                                lon: parseFloat(p.lon),
                                displayCategory: p.category,
                                rating: p.place_rating || p.rating,
                              }))}
                            locations={[
                              {
                                id: placeId,
                                name: placeName,
                                coordinates: {
                                  latitude: parseFloat(placeLat),
                                  longitude: parseFloat(placeLon),
                                },
                                type: 'start',
                              },
                            ]}
                            center={{
                              latitude: parseFloat(placeLat),
                              longitude: parseFloat(placeLon),
                              latitudeDelta: 0.025,
                              longitudeDelta: 0.025,
                            }}
                            showRoute={nearbyPlaces.length > 0}
                            height="100%"
                            onMarkerPress={(loc) => {
                              if (loc.id !== activePlaceId) {
                                const np = nearbyPlaces.find(p => p.id === loc.id);
                                if (np) handleNearbyPress(np);
                              }
                            }}
                          />
                        </View>
                      )}

                      {/* Nearby place list */}
                      {loadingNearby ? (
                        <View style={s.nearbyLoadingWrap}>
                          <ActivityIndicator size="small" color="#ae3cff" />
                          <Text style={s.loadingLabel}>Finding nearby places...</Text>
                        </View>
                      ) : nearbyPlaces.length > 0 ? (
                        nearbyPlaces.map((place) => (
                          <NearbyPlaceCard
                            key={place.id}
                            place={place}
                            onPress={() => handleNearbyPress(place)}
                          />
                        ))
                      ) : (
                        <Text style={s.emptyLabel}>No nearby places found</Text>
                      )}
                    </View>
                  </View>
                </>
              )}
            </View>

            <View style={{ height: 50 }} />
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
};

/* ═══════════════ STYLES ═══════════════ */
const s = StyleSheet.create({
  /* Overlay */
  overlay: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.4)' },
  modalContainer: {
    height: SCREEN_HEIGHT * 0.93,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    overflow: 'hidden',
    backgroundColor: '#efefef',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 10,
  },
  /* Handle bar at top */
  handleBar: {
    alignItems: 'center',
    paddingTop: 8,
    paddingBottom: 4,
    backgroundColor: '#efefef',
    zIndex: 10,
  },
  handlePill: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#ccc',
  },
  scrollView: { flex: 1 },

  /* ── Hero ── */
  heroWrap: {
    width: '100%',
    height: HERO_HEIGHT,
    backgroundColor: '#ddd',
  },
  heroImg: { width: '100%', height: '100%' },
  heroPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#e8e8e8',
  },
  /* Close button (top-left of hero) */
  closeBtn: {
    position: 'absolute',
    top: 12,
    left: 12,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(0,0,0,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 5,
  },
  /* Like button (top-left, after close) */
  likeBtn: {
    position: 'absolute',
    top: 12,
    left: 56,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(0,0,0,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 5,
  },
  heroBottomGradient: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingTop: 40,
    paddingBottom: 22,
    paddingHorizontal: 12,
  },
  heroTagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: 5,
  },
  heroTagPill: {
    backgroundColor: 'rgba(255,255,255,0.22)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.6)',
    borderRadius: 14,
    paddingHorizontal: 9,
    paddingVertical: 3,
    marginRight: 6,
    marginBottom: 4,
  },
  heroTagText: {
    fontSize: 10,
    color: '#fff',
    fontWeight: '300',
    fontFamily: FontFamily.interRegular,
  },
  heroDescription: {
    fontSize: 11,
    color: '#fff',
    fontWeight: '300',
    fontStyle: 'italic',
    fontFamily: FontFamily.interRegular,
    lineHeight: 16,
  },

  /* ── Info Card ── */
  infoCard: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    marginTop: -18,
    paddingHorizontal: 20,
    paddingTop: 24,
    paddingBottom: 10,
    minHeight: 350,
  },

  /* Place name */
  placeName: {
    fontSize: 22,
    fontWeight: '800',
    color: '#000',
    textAlign: 'center',
    fontFamily: FontFamily.interSemiBold,
    marginBottom: 10,
  },

  /* Tips (plain centered gray text) */
  tipsWrap: { marginBottom: 10 },
  tipLine: {
    fontSize: 12,
    color: '#777',
    textAlign: 'center',
    lineHeight: 19,
    fontFamily: FontFamily.interRegular,
  },

  /* Rating + Match row */
  ratingRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
  },
  ratingVal: {
    fontSize: 12,
    color: '#000',
    fontWeight: '500',
    fontFamily: FontFamily.interMedium,
  },
  dot: { fontSize: 12, color: '#bbb' },
  matchVal: {
    fontSize: 12,
    color: '#000',
    fontWeight: '500',
    fontFamily: FontFamily.interMedium,
  },

  /* Divider */
  divider: {
    height: StyleSheet.hairlineWidth * 2,
    backgroundColor: '#e5e5e5',
    marginVertical: 12,
    marginHorizontal: -2,
  },

  /* Detail rows (label: value) */
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  detailLabel: {
    fontSize: 12,
    color: '#000',
    fontWeight: '500',
    fontFamily: FontFamily.interMedium,
    marginRight: 6,
    flexShrink: 1,
  },
  detailValue: {
    fontSize: 12,
    color: '#878787',
    fontFamily: FontFamily.interRegular,
    flex: 1,
  },
  mapLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginLeft: 'auto',
  },
  mapLinkText: {
    fontSize: 11,
    color: '#ae3cff',
    fontFamily: FontFamily.interMedium,
  },

  /* ── Tab Row ── */
  tabRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 40,
    paddingVertical: 2,
  },
  tabItem: {
    paddingVertical: 4,
  },
  tabLabel: {
    fontSize: 15,
    fontWeight: '500',
    color: '#000',
    fontFamily: FontFamily.interMedium,
  },
  tabLabelActive: {
    color: '#cc63e6',
    fontWeight: '800',
  },

  /* ── Section Header ── */
  sectionHeader: {
    fontSize: 16,
    fontWeight: '700',
    color: '#000',
    fontFamily: FontFamily.interSemiBold,
    marginBottom: 12,
    paddingHorizontal: 2,
  },

  /* ── Online Search ── */
  searchSection: { paddingTop: 0 },
  sectionSmallLabel: {
    fontSize: 11,
    color: '#000',
    fontFamily: FontFamily.interMedium,
    marginBottom: 10,
  },
  engineRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 2,
    paddingBottom: 4,
    marginBottom: 14,
  },
  engineBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 56,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: '#f5f5f5',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  engineBtnActive: {
    borderColor: '#cc63e6',
    backgroundColor: '#faf5ff',
  },
  engineLabel: {
    fontSize: 8,
    color: '#999',
    fontFamily: FontFamily.interMedium,
    marginTop: 3,
  },

  /* Content category cards (shadow cards matching Figma) */
  catCardRow: {
    paddingBottom: 6,
    paddingHorizontal: 2,
    gap: 10,
  },
  catCard: {
    width: 100,
    height: 100,
    borderRadius: 12,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 6,
    elevation: 3,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  catCardActive: {
    borderColor: '#cc63e6',
  },
  catCardLabel: {
    marginTop: 8,
    fontSize: 12,
    color: '#555',
    fontWeight: '500',
    fontFamily: FontFamily.interMedium,
  },
  catCardLabelActive: {
    color: '#cc63e6',
    fontWeight: '700',
  },

  /* Search action button */
  searchActionBtn: {
    flexDirection: 'row',
    backgroundColor: '#ae3cff',
    paddingVertical: 11,
    paddingHorizontal: 20,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 16,
    alignSelf: 'center',
  },
  searchActionLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#fff',
    fontFamily: FontFamily.interSemiBold,
  },

  /* ── Nearby Section ── */
  nearbySection: { paddingTop: 0 },
  mapWrap: {
    height: 210,
    borderRadius: 12,
    overflow: 'hidden',
    marginBottom: 16,
    backgroundColor: '#f0f0f0',
  },
  nearbyLoadingWrap: {
    alignItems: 'center',
    paddingVertical: 24,
    gap: 8,
  },
  emptyLabel: {
    textAlign: 'center',
    color: '#aaa',
    fontSize: 13,
    paddingVertical: 20,
    fontFamily: FontFamily.interRegular,
  },

  /* Loading / Error */
  loadingWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    gap: 14,
  },
  loadingLabel: {
    fontSize: 13,
    color: '#a1a1aa',
    fontFamily: FontFamily.interMedium,
  },
  errorWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    gap: 10,
  },
  errorLabel: {
    fontSize: 14,
    color: '#FF6B6B',
    textAlign: 'center',
    fontFamily: FontFamily.interMedium,
  },
  retryBtn: {
    backgroundColor: '#ae3cff',
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 20,
    marginTop: 6,
  },
  retryLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#fff',
    fontFamily: FontFamily.interSemiBold,
  },
});

export default PlaceInsightsModal;
