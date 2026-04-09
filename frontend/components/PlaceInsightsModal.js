/**
 * @fileoverview PlaceInsightsModal - Redesigned AI-powered place detail panel
 * Matches Figma design: Hero image → Place info → Feedback → Online Search → Nearby (all scrollable)
 * Includes user feedback (pre/post visit ratings) saved to database,
 * and a navigation stack for drilling into nearby places with back navigation.
 * Supports native swipe-right gesture to go back through the navigation stack.
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  ScrollView,
  FlatList,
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
import PlaceInsightsNearbyCard from './PlaceInsightsNearbyCard';
import { useFavorites } from '../contexts/FavoritesContext';
import { usePlaces } from '../contexts/PlacesContext';
import analyticsService from '../utils/AnalyticsService';
import { useApiClient } from '../utils/apiClient';
import useCardTracker from '../hooks/useCardTracker';
import { useTranslation } from 'react-i18next';
import { deriveOpeningHoursState } from '../utils/openingHours';
import { normalizeOllamaInsights } from '../utils/placeDataNormalization';
import { useThemeColor } from '../utils/themeUtils';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const API_BASE_URL = Constants.expoConfig?.extra?.backendUrl || 'http://10.249.94.128:5000';
const HERO_HEIGHT = 350;
const SWIPE_COMPLETE_RATIO = 0.5; // must drag left at least 50% of card width to advance
const SWIPE_ACTIVATION_X = 30; // initial horizontal distance required before taking over vertical scroll
const SWIPE_ACTIVATION_Y = 18; // small vertical movement should keep normal scroll behavior
const HORIZONTAL_INTENT_RATIO = 2.2; // horizontal must clearly dominate vertical before activating swipe
const HORIZONTAL_FINISH_RATIO = 1.6; // require mostly-horizontal total gesture before completing swipe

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

/* ─────────────── Star Rating Component ─────────────── */
const StarRating = ({ rating, onRate, label, readonly = false, size = 22 }) => (
  <View style={feedbackStyles.starRatingContainer}>
    {label ? <Text style={feedbackStyles.starLabel}>{label}</Text> : null}
    <View style={feedbackStyles.starsRow}>
      {[1, 2, 3, 4, 5].map((star) => (
        <TouchableOpacity
          key={star}
          onPress={() => !readonly && onRate(star)}
          disabled={readonly}
          hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
        >
          <Ionicons
            name={star <= rating ? 'star' : 'star-outline'}
            size={size}
            color={star <= rating ? '#FFD700' : '#d4d4d8'}
            style={{ marginHorizontal: 2 }}
          />
        </TouchableOpacity>
      ))}
    </View>
  </View>
);

/* ─────────────── Opening Hours Parser ─────────────── */
function parseOpeningHours(openingHours) {
  if (!openingHours || openingHours === 'None' || openingHours === 'NULL') {
    return { text: 'Whole day', isOpen: null };
  }

  const parsed = deriveOpeningHoursState(openingHours);
  if (parsed.text) {
    return parsed;
  }

  return { text: 'Whole day', isOpen: parsed.isOpen };
}

/* ─────────────── Nearby list sanitizer ─────────────── */
function dedupeNearbyPlaces(places) {
  if (!Array.isArray(places)) return [];

  const seenIds = new Set();
  const seenNameCoords = new Set();

  return places.filter((place) => {
    if (!place) return false;

    const id = place.id != null ? String(place.id) : null;
    if (id && seenIds.has(id)) return false;

    const normalizedName = String(place.place_name || place.name || '').trim().toLowerCase();
    const lat = Number.parseFloat(place.lat);
    const lon = Number.parseFloat(place.lon);
    const hasCoords = Number.isFinite(lat) && Number.isFinite(lon);
    const nameCoordKey = normalizedName && hasCoords
      ? `${normalizedName}|${lat.toFixed(5)}|${lon.toFixed(5)}`
      : null;

    if (nameCoordKey && seenNameCoords.has(nameCoordKey)) return false;

    if (id) seenIds.add(id);
    if (nameCoordKey) seenNameCoords.add(nameCoordKey);
    return true;
  });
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

/* ─────────────── Tracked wrapper for PlaceInsightsNearbyCard ─────────────── */
function TrackedNearbyPlaceCard({ place, onPress, rank, onRegisterChecker }) {
  const { cardRef, onLayout, checkVisibility } = useCardTracker(
    {
      id: place.id,
      title: place.place_name || place.name || 'Place',
      displayCategory: (place.category || '').split(';')[0].trim(),
      rating: place.place_rating || place.rating,
    },
    { surface: 'place_insights', rank }
  );

  React.useEffect(() => {
    const key = `${place.id}_${rank}`;
    if (onRegisterChecker) onRegisterChecker(key, checkVisibility);
    return () => { if (onRegisterChecker) onRegisterChecker(key, null); };
  }, [onRegisterChecker, place.id, rank, checkVisibility]);

  return <PlaceInsightsNearbyCard place={place} onPress={onPress} cardRef={cardRef} onLayout={onLayout} />;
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
  const { t } = useTranslation();
  const { apiFetch } = useApiClient();
  const theme = useThemeColor();
  const { fetchPlaceDetails: fetchCachedPlaceDetails, getPlace, cachePlaces } = usePlaces();
  const [loading, setLoading] = useState(true);
  const [insights, setInsights] = useState(null);
  const [error, setError] = useState(null);
  const [showAiDisclaimer, setShowAiDisclaimer] = useState(false);
  const heroOverlayOpacity = useRef(new Animated.Value(1)).current;
  const heroOverlayShown = useRef(true);
  const toggleHeroOverlay = () => {
    const toValue = heroOverlayShown.current ? 0 : 1;
    heroOverlayShown.current = !heroOverlayShown.current;
    Animated.timing(heroOverlayOpacity, {
      toValue,
      duration: 250,
      useNativeDriver: true,
    }).start();
  };
  const [details, setDetails] = useState(null);
  const [, setFunctionTab] = useState('search'); // 'search' | 'nearby'
  const [nearbyPlaces, setNearbyPlaces] = useState([]);
  const [loadingNearby, setLoadingNearby] = useState(false);
  const [similarPlaces, setSimilarPlaces] = useState([]);
  const [alsoSavedPlaces, setAlsoSavedPlaces] = useState([]);
  const [loadingAlsoSaved, setLoadingAlsoSaved] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [selectedEngine, setSelectedEngine] = useState('google');
  const [selectedCategory, setSelectedCategory] = useState('Reviews');

  // ── Navigation stack for nearby place drill-down ──
  const [navStack, setNavStack] = useState([]);
  // Current override from stack (null = use props)
  const [internalPlaceId, setInternalPlaceId] = useState(null);
  const [internalPlaceName, setInternalPlaceName] = useState(null);
  const [internalPlaceCategory, setInternalPlaceCategory] = useState(null);
  const [internalPlaceData, setInternalPlaceData] = useState(null);

  // ── Feedback state ──
  const [preVisitInterest, setPreVisitInterest] = useState(0);
  const [postVisitRating, setPostVisitRating] = useState(0);
  const [selectedFeedbackTags, setSelectedFeedbackTags] = useState([]);
  const [feedbackSubmitting, setFeedbackSubmitting] = useState(false);
  const preVisitDirty = useRef(false);
  const postVisitDirty = useRef(false);

  const slideAnim = useRef(new Animated.Value(SCREEN_HEIGHT)).current;
  const nearbyFetched = useRef(false);
  const nearbyRequestSeqRef = useRef(0);
  const scrollRef = useRef(null);
  const carouselRef = useRef(null);
  const searchSectionY = useRef(0);
  const searchSectionHeightRef = useRef(0);
  const scrollOffsetYRef = useRef(0);
  const scrollViewTopRef = useRef(0);
  const nearbySectionY = useRef(0);
  const alsoSavedSectionY = useRef(0);
  const infoCardY = useRef(0);
  // Tracks whether modal was already visible on the previous render of this effect,
  // so we know when activePlaceId changes within an open modal vs the initial open.
  const prevVisibleRef = useRef(false);
  // Registry of checkVisibility fns for nearby place cards
  const nearbyCheckers = useRef(new Map());
  const lastNearbyCheckTime = useRef(0);

  // Favorites hook for like button
  const { isFavorite, addToTripbag, removeFromTripbag } = useFavorites();

  // Register / unregister a nearby card's checkVisibility
  const registerNearbyChecker = useCallback((key, fn) => {
    if (fn) {
      nearbyCheckers.current.set(key, fn);
    } else {
      nearbyCheckers.current.delete(key);
    }
  }, []);

  // Throttled trigger: call all registered checkers (max once per 200ms)
  const triggerNearbyChecks = useCallback(() => {
    const now = Date.now();
    if (now - lastNearbyCheckTime.current < 150) return;
    lastNearbyCheckTime.current = now;
    nearbyCheckers.current.forEach((fn) => fn());
  }, []);

  // Use internal state if navigating to a nearby place, else use props
  const activePlaceId = internalPlaceId || placeId;
  const activePlaceName = internalPlaceName || placeName;
  const activePlaceCategory = (internalPlaceCategory || placeCategory || '').split(';')[0].trim();
  const activeData = internalPlaceData || placeData;

  const isLiked = isFavorite(activePlaceId);

  // Derived data — build array of up to 3 images for carousel
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const rawImage = details?.images || activeData.images || activeData.image || activeData.image_urls || details?.image_urls || null;
  const placeImages = React.useMemo(() => {
    let imgs = [];
    if (!rawImage) imgs = [];
    else if (Array.isArray(rawImage)) imgs = rawImage.slice(0, 3);
    else if (typeof rawImage === 'string' && rawImage.includes(',')) {
      imgs = rawImage.split(',').map((u) => u.trim()).filter(Boolean).slice(0, 3);
    } else {
      imgs = [rawImage];
    }
    // Normalize each item to a string URI; filter out nulls and objects
    const normalized = imgs.map((img) => {
      if (!img) return null;
      if (typeof img === 'string') return img;
      if (typeof img === 'object' && typeof img.uri === 'string') return img.uri;
      return null;
    }).filter(Boolean);
    console.log('[Carousel] rawImage type:', Array.isArray(rawImage) ? 'array' : typeof rawImage, '| placeImages count:', normalized.length, '| urls:', normalized);
    return normalized;
  }, [rawImage]);
  const cachedActivePlace = getPlace(activePlaceId);
  const placeRating = activeData.rating || details?.rating || null;
  const placeAddress = details?.address || cachedActivePlace?.address || activeData.address || activeData.location || null;
  const placeOpenTime = activeData.openTime || activeData.opening_hours || details?.opening_hours || null;
  const placeLat = activeData.lat || details?.lat || null;
  const placeLon = activeData.lon || details?.lon || null;

  // ── Swipe gesture: right = go back, left = next similar place ──
  // Refs to avoid stale closures in handleTouchEnd
  const navStackRef = useRef(navStack);
  navStackRef.current = navStack;
  const nearbyPlacesRef = useRef(nearbyPlaces);
  nearbyPlacesRef.current = nearbyPlaces;
  const similarPlacesRef = useRef(similarPlaces);
  similarPlacesRef.current = similarPlaces;
  const activePlaceIdRef = useRef(activePlaceId);
  activePlaceIdRef.current = activePlaceId;
  const activePlaceNameRef = useRef(activePlaceName);
  activePlaceNameRef.current = activePlaceName;
  const activePlaceCategoryRef = useRef(activePlaceCategory);
  activePlaceCategoryRef.current = activePlaceCategory;
  const activeDataRef = useRef(activeData);
  activeDataRef.current = activeData;

  // App Store style swipe hint — slides in from right, auto-dismiss
  const [showSwipeHint, setShowSwipeHint] = useState(false);
  const swipeHintOpacity = useRef(new Animated.Value(0)).current;
  const swipeHintSlide = useRef(new Animated.Value(60)).current;
  const swipeHintShownRef = useRef(false);

  const swipeAnim = useRef(new Animated.Value(0)).current;

  const getNextSimilarPlace = () => {
    const similar = similarPlacesRef.current;
    if (!similar || similar.length === 0) return null;
    const visitedIds = new Set([
      activePlaceIdRef.current,
      placeId,
      ...navStackRef.current.map(entry => entry.placeId),
    ]);
    return similar.find(p => !visitedIds.has(p.id)) || null;
  };

  const handleSwipeToNextSimilar = () => {
    const next = getNextSimilarPlace();
    if (next) {
      // Clear stale content immediately so old place details cannot flash when card recenters.
      setLoading(true);
      setError(null);
      setInsights(null);
      setDetails(null);
      handleNearbyPress(next);
      setShowSwipeHint(false);
      carouselRef.current?.scrollToOffset({ offset: 0, animated: false });
    }
  };

  // ── Raw touch handlers for horizontal swipe (bypasses ScrollView's gesture system) ──
  const touchStartRef = useRef({ x: 0, y: 0 });
  const gestureStartArmedRef = useRef(false);
  const swipingRef = useRef(false);
  const settlingSwipeRef = useRef(false);
  const gestureLockRef = useRef('none'); // 'none' | 'vertical' | 'horizontal'
  const touchInCarouselRef = useRef(false);
  const activeGestureTouchIdRef = useRef(null);
  const cardSwipeLockedRef = useRef(false);
  const swipeTranslateXRef = useRef(0);
  const engineScrollRef = useRef(null);
  const categoryScrollRef = useRef(null);
  const [scrollEnabled, setScrollEnabled] = useState(true);
  const [cardSwipeLocked, setCardSwipeLocked] = useState(false);

  const setHorizontalScrollEnabled = useCallback((enabled) => {
    const updateScrollable = (ref) => {
      ref.current?.setNativeProps?.({ scrollEnabled: enabled });
      ref.current?.getNativeScrollRef?.()?.setNativeProps?.({ scrollEnabled: enabled });
    };

    updateScrollable(carouselRef);
    updateScrollable(engineScrollRef);
    updateScrollable(categoryScrollRef);
  }, []);

  const lockCardSwipeInteractions = useCallback(() => {
    cardSwipeLockedRef.current = true;
    setScrollEnabled(false);
    setCardSwipeLocked(true);
    setHorizontalScrollEnabled(false);
  }, [setHorizontalScrollEnabled]);

  const releaseCardSwipeInteractions = useCallback(() => {
    cardSwipeLockedRef.current = false;
    setScrollEnabled(true);
    setCardSwipeLocked(false);
    setHorizontalScrollEnabled(true);
  }, [setHorizontalScrollEnabled]);

  const getEventTouch = useCallback((e) => {
    const changedTouch = e.nativeEvent.changedTouches?.[0];
    if (changedTouch) return changedTouch;

    const activeTouch = e.nativeEvent.touches?.[0];
    if (activeTouch) return activeTouch;

    return e.nativeEvent;
  }, []);

  const findTouchByIdentifier = useCallback((touches, identifier) => {
    if (!touches || identifier == null) return null;
    return Array.from(touches).find((touch) => touch.identifier === identifier) || null;
  }, []);

  const getTrackedTouch = useCallback((e) => {
    const activeTouchId = activeGestureTouchIdRef.current;
    if (activeTouchId == null) {
      return getEventTouch(e);
    }

    return (
      findTouchByIdentifier(e.nativeEvent.changedTouches, activeTouchId)
      || findTouchByIdentifier(e.nativeEvent.touches, activeTouchId)
      || (e.nativeEvent.identifier === activeTouchId ? e.nativeEvent : null)
    );
  }, [findTouchByIdentifier, getEventTouch]);

  const didTrackedTouchChange = useCallback((e) => {
    const activeTouchId = activeGestureTouchIdRef.current;
    if (activeTouchId == null) {
      return true;
    }

    return Boolean(
      findTouchByIdentifier(e.nativeEvent.changedTouches, activeTouchId)
      || e.nativeEvent.identifier === activeTouchId
    );
  }, [findTouchByIdentifier]);

  const isCardSwipeInProgress = useCallback(() => (
    cardSwipeLockedRef.current
    || swipingRef.current
    || settlingSwipeRef.current
    || Math.abs(swipeTranslateXRef.current) > 0.5
  ), []);

  const handleNestedHorizontalTouchStart = useCallback(() => {
    const ignoreParentSwipe = !isCardSwipeInProgress();
    touchInCarouselRef.current = ignoreParentSwipe;
    if (ignoreParentSwipe) {
      gestureStartArmedRef.current = false;
    }
  }, [isCardSwipeInProgress]);

  const handleNestedHorizontalTouchEnd = useCallback(() => {
    if (!isCardSwipeInProgress()) {
      touchInCarouselRef.current = false;
    }
  }, [isCardSwipeInProgress]);

  const handleTouchStartCapture = useCallback(() => {
    if (isCardSwipeInProgress()) {
      return;
    }
    touchInCarouselRef.current = false;
  }, [isCardSwipeInProgress]);

  const isTouchWithinOnlineSearchSection = useCallback((touchY) => {
    if (!Number.isFinite(touchY) || searchSectionHeightRef.current <= 0) {
      return false;
    }

    const top = scrollViewTopRef.current + searchSectionY.current - scrollOffsetYRef.current;
    const bottom = top + searchSectionHeightRef.current;
    return touchY >= top && touchY <= bottom;
  }, []);

  const handleTouchStart = useCallback((e) => {
    gestureStartArmedRef.current = false;
    const touchY = e.nativeEvent.locationY;

    if (isTouchWithinOnlineSearchSection(touchY)) {
      touchInCarouselRef.current = true;
      activeGestureTouchIdRef.current = null;
      swipingRef.current = false;
      gestureLockRef.current = 'none';
      return;
    }

    if (touchInCarouselRef.current) {
      return;
    }

    const touch = getEventTouch(e);
    const touchIdentifier = touch?.identifier;

    if (
      activeGestureTouchIdRef.current != null
      && (touchIdentifier == null || touchIdentifier !== activeGestureTouchIdRef.current)
    ) {
      return;
    }

    if (isCardSwipeInProgress()) {
      return;
    }

    activeGestureTouchIdRef.current = touchIdentifier ?? null;
    touchStartRef.current = { x: touch.pageX, y: touch.pageY };
    swipingRef.current = false;
    gestureLockRef.current = 'none';
    gestureStartArmedRef.current = true;
  }, [getEventTouch, isCardSwipeInProgress, isTouchWithinOnlineSearchSection]);

  const handleTouchMove = useCallback((e) => {
    if (touchInCarouselRef.current || !gestureStartArmedRef.current) return;

    const touch = getTrackedTouch(e);
    if (!touch) return;

    const dx = touch.pageX - touchStartRef.current.x;
    const dy = touch.pageY - touchStartRef.current.y;
    const absDx = Math.abs(dx);
    const absDy = Math.abs(dy);

    if (gestureLockRef.current === 'none') {
      if (absDx < 12 && absDy < 12) return;

      // Early vertical lock so upward/downward scroll does not accidentally trigger card swipe.
      if (absDy >= SWIPE_ACTIVATION_Y && absDy > absDx * 1.15) {
        gestureLockRef.current = 'vertical';
        return;
      }

      // Only commit to left swipe when horizontal intent is very clear.
      if (
        dx < 0
        && absDx >= SWIPE_ACTIVATION_X
        && absDx > absDy * HORIZONTAL_INTENT_RATIO
        && similarPlacesRef.current.length > 0
      ) {
        gestureLockRef.current = 'horizontal';
        swipingRef.current = true;
        settlingSwipeRef.current = false;
        lockCardSwipeInteractions();
      }
    }

    if (gestureLockRef.current !== 'horizontal' || !swipingRef.current) {
      return;
    }

    // Only allow leftward drag (negative dx), clamp to 0
    swipeAnim.setValue(Math.min(0, dx));
  }, [getTrackedTouch, swipeAnim, lockCardSwipeInteractions]);

  const handleTouchEnd = useCallback((e) => {
    if (touchInCarouselRef.current) {
      touchInCarouselRef.current = false;
      gestureStartArmedRef.current = false;
      return;
    }

    if (!didTrackedTouchChange(e)) {
      if (!swipingRef.current) {
        gestureStartArmedRef.current = false;
      }
      return;
    }

    const touch = getTrackedTouch(e);
    activeGestureTouchIdRef.current = null;
    gestureStartArmedRef.current = false;

    if (!touch) {
      swipingRef.current = false;
      gestureLockRef.current = 'none';
      if (!settlingSwipeRef.current) {
        releaseCardSwipeInteractions();
      }
      return;
    }

    const wasSwiping = swipingRef.current;
    swipingRef.current = false;
    gestureLockRef.current = 'none';
    if (!wasSwiping) {
      if (!settlingSwipeRef.current) {
        releaseCardSwipeInteractions();
      }
      return;
    }

    const dx = touch.pageX - touchStartRef.current.x;
    const dy = touch.pageY - touchStartRef.current.y;
    const draggedRatio = Math.abs(dx) / SCREEN_WIDTH;

    if (
      dx < 0
      && draggedRatio >= SWIPE_COMPLETE_RATIO
      && Math.abs(dx) > Math.abs(dy) * HORIZONTAL_FINISH_RATIO
      && getNextSimilarPlace()
    ) {
      settlingSwipeRef.current = true;
      // Slide current card off to the left, then swap content and reset
      Animated.timing(swipeAnim, {
        toValue: -SCREEN_WIDTH, duration: 200, useNativeDriver: true,
      }).start(() => {
        handleSwipeToNextSimilar();
        requestAnimationFrame(() => {
          swipeAnim.setValue(0);
          settlingSwipeRef.current = false;
          releaseCardSwipeInteractions();
        });
      });
    } else {
      settlingSwipeRef.current = true;
      Animated.spring(swipeAnim, {
        toValue: 0, useNativeDriver: true, tension: 100, friction: 10,
      }).start(() => {
        settlingSwipeRef.current = false;
        releaseCardSwipeInteractions();
      });
    }
  }, [didTrackedTouchChange, getTrackedTouch, swipeAnim, releaseCardSwipeInteractions]);

  const handleTouchCancel = useCallback((e) => {
    if (touchInCarouselRef.current) {
      touchInCarouselRef.current = false;
      gestureStartArmedRef.current = false;
      return;
    }

    if (!didTrackedTouchChange(e)) {
      if (!swipingRef.current) {
        gestureStartArmedRef.current = false;
      }
      return;
    }

    activeGestureTouchIdRef.current = null;
    gestureStartArmedRef.current = false;
    const wasSwiping = swipingRef.current;
    swipingRef.current = false;
    gestureLockRef.current = 'none';
    if (!wasSwiping) {
      if (!settlingSwipeRef.current) {
        releaseCardSwipeInteractions();
      }
      return;
    }
    settlingSwipeRef.current = true;
    Animated.spring(swipeAnim, {
      toValue: 0,
      useNativeDriver: true,
      tension: 100,
      friction: 10,
    }).start(() => {
      settlingSwipeRef.current = false;
      releaseCardSwipeInteractions();
    });
  }, [didTrackedTouchChange, swipeAnim, releaseCardSwipeInteractions]);

  useEffect(() => {
    const listenerId = swipeAnim.addListener(({ value }) => {
      swipeTranslateXRef.current = value;
    });

    return () => {
      swipeAnim.removeListener(listenerId);
    };
  }, [swipeAnim]);

  useEffect(() => {
    setHorizontalScrollEnabled(!cardSwipeLocked);
  }, [cardSwipeLocked, setHorizontalScrollEnabled]);

  useEffect(() => {
    // Prevent stale swipe translation from leaking into newly displayed cards.
    activeGestureTouchIdRef.current = null;
    gestureStartArmedRef.current = false;
    cardSwipeLockedRef.current = false;
    swipeTranslateXRef.current = 0;
    swipingRef.current = false;
    settlingSwipeRef.current = false;
    gestureLockRef.current = 'none';
    swipeAnim.setValue(0);
    releaseCardSwipeInteractions();
  }, [activePlaceId, visible, swipeAnim, releaseCardSwipeInteractions]);

  // Reset internal nav state when modal opens/closes or placeId prop changes
  useEffect(() => {
    if (visible && placeId) {
      setInternalPlaceId(null);
      setInternalPlaceName(null);
      setInternalPlaceCategory(null);
      setInternalPlaceData(null);
      setNavStack([]);
      // Reset feedback state
      setPreVisitInterest(0);
      setPostVisitRating(0);
      setSelectedFeedbackTags([]);
      preVisitDirty.current = false;
      postVisitDirty.current = false;
    }
  }, [visible, placeId]);

  // Effects — fetch data when active place changes
  useEffect(() => {
    if (visible && activePlaceId) {
      // If the modal was already open (navigation between places), close previous dwell
      // and open a new one. Skip on first open — Explore's handleCardPress already
      // called trackModalOpen for the initial place.
      if (prevVisibleRef.current === true) {
        analyticsService.trackModalClose();
        analyticsService.trackModalOpen({
          id: activePlaceId,
          title: activePlaceName,
          displayCategory: activePlaceCategory,
        });
      }
      setLoading(true);
      setError(null);
      setInsights(null);
      nearbyFetched.current = false;
      setNearbyPlaces([]);
      setSimilarPlaces([]);
      setAlsoSavedPlaces([]);
      setDetails(null);
      setSelectedEngine('google');
      setSelectedCategory('Reviews');
      setFunctionTab('search');
      setActiveImageIndex(0);
      // Reset feedback for new place
      setPreVisitInterest(0);
      setPostVisitRating(0);
      setSelectedFeedbackTags([]);
      preVisitDirty.current = false;
      postVisitDirty.current = false;
      fetchInsights();
      fetchNearbyPlaces();
      fetchSimilarPlaces();
      fetchAlsoSavedPlaces();
      fetchUserFeedback();
      fetchPlaceDetails();
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    }
    prevVisibleRef.current = visible;
  }, [visible, activePlaceId]);

  useEffect(() => {
    if (visible) {
      // Set viewport bounds so useCardTracker visibility checks work within the modal
      analyticsService.setViewportBounds(0, SCREEN_HEIGHT - 80);
      Animated.spring(slideAnim, { toValue: 0, useNativeDriver: true, tension: 65, friction: 11 }).start();
    } else {
      nearbyCheckers.current.clear();
      Animated.timing(slideAnim, { toValue: SCREEN_HEIGHT, duration: 200, useNativeDriver: true }).start();
    }
  }, [visible]);

  // Show swipe hint once when similar places first load — slide in, nudge left, then dismiss
  useEffect(() => {
    if (similarPlaces.length > 0 && visible && !swipeHintShownRef.current) {
      swipeHintShownRef.current = true;
      setShowSwipeHint(true);
      swipeHintOpacity.setValue(0);
      swipeHintSlide.setValue(60);
      // Slide in
      Animated.parallel([
        Animated.timing(swipeHintOpacity, { toValue: 1, duration: 300, useNativeDriver: true }),
        Animated.spring(swipeHintSlide, { toValue: 0, tension: 60, friction: 9, useNativeDriver: true }),
      ]).start(() => {
        // Nudge left twice to hint "swipe left"
        const nudge = Animated.sequence([
          Animated.timing(swipeHintSlide, { toValue: -12, duration: 200, useNativeDriver: true }),
          Animated.timing(swipeHintSlide, { toValue: 0, duration: 200, useNativeDriver: true }),
        ]);
        Animated.sequence([
          Animated.delay(400),
          nudge,
          Animated.delay(200),
          nudge,
          Animated.delay(1500),
          // Fade out
          Animated.parallel([
            Animated.timing(swipeHintOpacity, { toValue: 0, duration: 500, useNativeDriver: true }),
            Animated.timing(swipeHintSlide, { toValue: 60, duration: 500, useNativeDriver: true }),
          ]),
        ]).start(() => setShowSwipeHint(false));
      });
    }
  }, [similarPlaces.length, visible]);

  // Reset hint flag when modal reopens with a new place
  useEffect(() => {
    if (visible && placeId) {
      swipeHintShownRef.current = false;
    }
  }, [visible, placeId]);

  // ── Fetchers (using apiFetch for JWT auth) ──
  const fetchInsights = async () => {
    const pid = internalPlaceId || placeId;
    try {
      const prediction = activeData?.prediction;
      const predictionParam = prediction != null && !isNaN(parseFloat(prediction))
        ? `&prediction=${parseFloat(prediction)}`
        : '';
      const url = planId
        ? `${API_BASE_URL}/api/insights/${pid}?planId=${planId}${predictionParam}`
        : `${API_BASE_URL}/api/insights/${pid}${predictionParam ? `?${predictionParam.slice(1)}` : ''}`;
      const data = await apiFetch(url, {
        cache: 'no-store',
      });
      setInsights(normalizeOllamaInsights(data));
      // Cache the match percentage as prediction so other cards/screens can use it
      if (data?.match_percentage != null) {
        cachePlaces([{ id: pid, matchPercentage: data.match_percentage }]);
      }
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
      const data = await fetchCachedPlaceDetails(pid);
      setDetails(data);
    } catch (err) {
      console.error('Error fetching place details:', err);
    }
  };

  const enrichNearbyPlace = async (place) => {
    try {
      const details = await fetchCachedPlaceDetails(place.id);
      return {
        ...place,
        rating: details.rating ?? place.rating,
        opening_hours: (details.opening_hours && details.opening_hours !== 'None')
          ? details.opening_hours
          : place.opening_hours,
        image_urls: details.images?.[0] || details.image_urls || details.image || place.image_urls || place.image,
        images: details.images?.length > 0 ? details.images : undefined,
        address: details.address || details.location || place.address || place.location,
      };
    } catch {
      return place;
    }
  };

  const fetchNearbyPlaces = async () => {
    if (nearbyFetched.current) return;
    const pid = activePlaceIdRef.current;
    const requestSeq = nearbyRequestSeqRef.current + 1;
    nearbyRequestSeqRef.current = requestSeq;
    setLoadingNearby(true);
    nearbyFetched.current = true;
    try {
      const data = await apiFetch(
        `${API_BASE_URL}/api/destination/nearby?id=${pid}`
      );
      if (nearbyRequestSeqRef.current !== requestSeq || activePlaceIdRef.current !== pid) {
        return;
      }

      const raw = dedupeNearbyPlaces(Array.isArray(data) ? data : data.nearby || []);
      setNearbyPlaces(raw);
      // Enrich with cached place details (rating, hours, image) in background
      Promise.all(raw.map(enrichNearbyPlace)).then(enriched => {
        if (nearbyRequestSeqRef.current !== requestSeq || activePlaceIdRef.current !== pid) {
          return;
        }

        const dedupedEnriched = dedupeNearbyPlaces(enriched);
        setNearbyPlaces(dedupedEnriched);
        // Cache enriched nearby places so handleNearbyPress can access rating/prediction
        cachePlaces(dedupedEnriched.map(p => ({
          id: p.id,
          rating: p.rating,
        })));
        // Fetch predictions for nearby places that don't have one
        const needsPrediction = dedupedEnriched.filter(p => getPlace(p.id)?.prediction == null);
        if (needsPrediction.length > 0) {
          Promise.all(needsPrediction.map(async (p) => {
            try {
              const data = await apiFetch(
                `${API_BASE_URL}/api/destination/recommendation_score?place_id=${p.id}`
              );
              return { id: p.id, prediction: data.prediction ?? null };
            } catch {
              return { id: p.id, prediction: null };
            }
          })).then((results) => {
            if (nearbyRequestSeqRef.current !== requestSeq || activePlaceIdRef.current !== pid) {
              return;
            }

            const withPrediction = results.filter(r => r.prediction != null);
            if (withPrediction.length > 0) {
              cachePlaces(withPrediction.map(r => ({ id: r.id, prediction: r.prediction })));
            }
          });
        }
        // Trigger visibility checks after enriched cards re-render
        setTimeout(() => {
          if (nearbyRequestSeqRef.current === requestSeq && activePlaceIdRef.current === pid) {
            triggerNearbyChecks();
          }
        }, 300);
      }).catch((err) => {
        console.error('Error enriching nearby places:', err);
      });
    } catch (err) {
      console.error('Error fetching nearby places:', err);
    } finally {
      if (nearbyRequestSeqRef.current === requestSeq && activePlaceIdRef.current === pid) {
        setLoadingNearby(false);
      }
    }
  };

  const fetchSimilarPlaces = async () => {
    const pid = activePlaceIdRef.current;
    try {
      const data = await apiFetch(
        `${API_BASE_URL}/api/destination/similar?id=${pid}`
      );
      const raw = Array.isArray(data) ? data : data.similar || [];
      // Enrich with cached place details (rating, hours, image)
      Promise.all(raw.map(enrichNearbyPlace)).then(enriched => {
        // Only update if we're still viewing the same place (prevents stale responses)
        if (activePlaceIdRef.current === pid) {
          setSimilarPlaces(enriched);
        }
      });
    } catch (err) {
      console.error('Error fetching similar places:', err);
    }
  };

  const fetchAlsoSavedPlaces = async () => {
    const pid = internalPlaceId || placeId;
    setLoadingAlsoSaved(true);
    try {
      const data = await apiFetch(`${API_BASE_URL}/api/destination/also_saved?id=${pid}`);
      const raw = data.also_saved || [];
      Promise.all(raw.map(enrichNearbyPlace)).then(enriched => {
        setAlsoSavedPlaces(enriched);
      });
    } catch (err) {
      console.error('Error fetching also-saved places:', err);
    } finally {
      setLoadingAlsoSaved(false);
    }
  };

  // ── Feedback fetchers & submitters (using apiFetch) ──
  const fetchUserFeedback = async () => {
    const pid = internalPlaceId || placeId;
    try {
      const data = await apiFetch(`${API_BASE_URL}/api/insights/${pid}/feedback`);
      if (data.pre_visit_interest) setPreVisitInterest(data.pre_visit_interest);
      if (data.post_visit_rating) setPostVisitRating(data.post_visit_rating);
      if (data.feedback_tags) setSelectedFeedbackTags(data.feedback_tags);
    } catch (err) {
      // Silently ignore - no feedback saved yet is expected
      console.log('No existing feedback for this place');
    }
  };

  /**
   * Submit feedback to backend - fire-and-forget style so it continues
   * even if modal closes. Pass values directly to avoid stale state issues.
   */
  const submitFeedback = (feedbackData) => {
    const { preVisit, postVisit, tags, targetPlaceId } = feedbackData;
    setFeedbackSubmitting(true);

    apiFetch(`${API_BASE_URL}/api/insights/${targetPlaceId}/feedback`, {
      method: 'POST',
      body: JSON.stringify({
        preVisitInterest: preVisit || null,
        postVisitRating: postVisit || null,
        feedbackTags: tags && tags.length > 0 ? tags : null,
      }),
    })
      .then(() => console.log('[Feedback] Saved successfully'))
      .catch((err) => console.error('Error submitting feedback:', err));

    setTimeout(() => setFeedbackSubmitting(false), 1000);
  };

  const toggleFeedbackTag = (tag) => {
    const newTags = selectedFeedbackTags.includes(tag)
      ? selectedFeedbackTags.filter(t => t !== tag)
      : [...selectedFeedbackTags, tag];

    setSelectedFeedbackTags(newTags);
    // Submit whichever ratings are already set so tags stay in sync
    if (preVisitInterest !== 0) {
      submitFeedback({ preVisit: preVisitInterest, postVisit: null, tags: newTags, targetPlaceId: activePlaceId });
    }
    if (postVisitRating !== 0) {
      submitFeedback({ preVisit: null, postVisit: postVisitRating, tags: newTags, targetPlaceId: activePlaceId });
    }
  };

  const handlePreVisitRate = (rating) => {
    setPreVisitInterest(rating);
    preVisitDirty.current = true;
    submitFeedback({
      preVisit: rating,
      postVisit: null,
      tags: selectedFeedbackTags,
      targetPlaceId: activePlaceId,
    });
  };

  const handlePostVisitRate = (rating) => {
    setPostVisitRating(rating);
    postVisitDirty.current = true;
    submitFeedback({
      preVisit: null,
      postVisit: rating,
      tags: selectedFeedbackTags,
      targetPlaceId: activePlaceId,
    });
  };

  const handleClearRating = async () => {
    if (postVisitRating === 0 && preVisitInterest === 0) return;
    setFeedbackSubmitting(true);
    try {
      await apiFetch(`${API_BASE_URL}/api/insights/${activePlaceId}/feedback/rating`, {
        method: 'DELETE',
      });
      setPreVisitInterest(0);
      setPostVisitRating(0);
      preVisitDirty.current = false;
      postVisitDirty.current = false;
    } catch (err) {
      console.error('Error clearing rating:', err);
      Alert.alert(t('error'), t('failed_clear_rating'));
    } finally {
      setFeedbackSubmitting(false);
    }
  };

  // ── Like toggle ──
  const handleToggleLike = async () => {
    if (isLiked) {
      const success = await removeFromTripbag(activePlaceId);
      if (!success) Alert.alert(t('error'), t('failed_remove_tripbag'));
    } else {
      const success = await addToTripbag(activePlaceId, activeData);
      if (!success) Alert.alert(t('error'), t('failed_add_tripbag'));
    }
  };

  // ── Navigate to a nearby place (push onto stack) ──
  const handleNearbyPress = (place) => {
    // Track card_click for the tapped nearby card
    analyticsService.trackCardClick({
      id: place.id,
      title: place.place_name || place.name || 'Place',
      displayCategory: (place.category || '').split(';')[0].trim(),
      rating: place.place_rating || place.rating,
      surface: 'place_insights',
      rank: nearbyPlaces.findIndex((p) => p.id === place.id),
    });
    setNavStack((prev) => [
      ...prev,
      {
        placeId: activePlaceIdRef.current,
        placeName: activePlaceNameRef.current,
        placeCategory: activePlaceCategoryRef.current,
        placeData: activeDataRef.current,
      },
    ]);
    setInternalPlaceId(place.id);
    setInternalPlaceName(place.place_name || place.name || 'Place');
    setInternalPlaceCategory((place.category || '').split(';')[0].trim());
    // Include prediction from PlacesContext cache so insights modal can use it
    const cached = getPlace(place.id);
    setInternalPlaceData({
      image: place.image_urls || place.image,
      lat: place.lat,
      lon: place.lon,
      address: place.address,
      // rating is already 0-5 from enrichment (backend converts popularity if needed)
      rating: place.rating || cached?.rating || null,
      prediction: cached?.prediction ?? null,
    });
  };

  // ── Navigate back (pop from stack) ──
  const handleGoBack = () => {
    if (navStack.length === 0) return;
    const prev = navStack[navStack.length - 1];
    setNavStack((s) => s.slice(0, -1));
    if (navStack.length === 1) {
      // Going back to the original (prop-level) place
      setInternalPlaceId(null);
      setInternalPlaceName(null);
      setInternalPlaceCategory(null);
      setInternalPlaceData(null);
    } else {
      setInternalPlaceId(prev.placeId);
      setInternalPlaceName(prev.placeName);
      setInternalPlaceCategory(prev.placeCategory);
      setInternalPlaceData(prev.placeData);
    }
  };

  // ── Modal close with analytics tracking (dirty check) ──
  const handleModalClose = useCallback(() => {
    // End modal_dwell tracking for the currently displayed place
    analyticsService.trackModalClose();
    if (preVisitDirty.current && preVisitInterest !== 0) {
      analyticsService.trackFeedbackSubmitted(
        { id: activePlaceId, name: activePlaceName, displayCategory: activePlaceCategory },
        preVisitInterest,
        'pre_visit',
        selectedFeedbackTags
      );
      preVisitDirty.current = false;
    }
    if (postVisitDirty.current && postVisitRating !== 0) {
      analyticsService.trackFeedbackSubmitted(
        { id: activePlaceId, name: activePlaceName, displayCategory: activePlaceCategory },
        postVisitRating,
        'post_visit',
        selectedFeedbackTags
      );
      postVisitDirty.current = false;
    }
    // Pass the currently active place + ratings back so the parent can decide whether to show feedback popup
    onClose({
      id: activePlaceId,
      name: activePlaceName,
      category: activePlaceCategory,
      preVisitInterest,
      postVisitRating,
    });
  }, [activePlaceId, activePlaceName, activePlaceCategory, preVisitInterest, postVisitRating, selectedFeedbackTags, onClose]);

  const hours = parseOpeningHours(placeOpenTime);
  const canGoBack = navStack.length > 0;
  const swipeGapHintAccent = theme?.primary || '#7c3aed';
  const hasNextSimilarPlace = Boolean(getNextSimilarPlace());
  const swipeGapHintOpacity = swipeAnim.interpolate({
    inputRange: [-SCREEN_WIDTH * 0.8, -SCREEN_WIDTH * 0.18, 0],
    outputRange: [1, 0.72, 0],
    extrapolate: 'clamp',
  });
  const swipeGapHintTranslateX = swipeAnim.interpolate({
    inputRange: [-SCREEN_WIDTH, 0],
    outputRange: [0, 16],
    extrapolate: 'clamp',
  });

  const handleRequestClose = useCallback(() => {
    if (navStack.length > 0) {
      handleGoBack();
    } else {
      handleModalClose();
    }
  }, [navStack, handleGoBack, handleModalClose]);

  // ════════════════ RENDER ════════════════
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={handleRequestClose}>
      <View style={s.overlay}>
        <Animated.View style={[s.modalContainer, { transform: [{ translateY: slideAnim }] }]}>
          {/* ── Sticky top action buttons (Airbnb-style, always visible) ── */}
          <View style={s.stickyTopBar}>
            {/* Back or Close (position 1) */}
            {canGoBack ? (
              <TouchableOpacity
                style={s.stickyBtn}
                onPress={handleGoBack}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons name="chevron-back" size={22} color="#fff" />
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={s.stickyBtn}
                onPress={handleModalClose}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons name="close" size={22} color="#fff" />
              </TouchableOpacity>
            )}

            {/* Close (position 2, only when back is shown) */}
            {canGoBack && (
              <TouchableOpacity
                style={s.stickyBtn}
                onPress={handleModalClose}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons name="close" size={22} color="#fff" />
              </TouchableOpacity>
            )}

            <View style={{ flex: 1 }} />

            {/* Like button (right side) */}
            <TouchableOpacity
              style={s.stickyBtn}
              onPress={handleToggleLike}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons
                name={isLiked ? 'heart' : 'heart-outline'}
                size={22}
                color={isLiked ? '#ff6b6b' : '#fff'}
              />
            </TouchableOpacity>
          </View>

          {hasNextSimilarPlace && (
            <View pointerEvents="none" style={s.swipeGapHintLayer}>
              <Animated.View
                style={[
                  s.swipeGapHintBubble,
                  {
                    opacity: swipeGapHintOpacity,
                    borderColor: swipeGapHintAccent,
                    transform: [{ translateX: swipeGapHintTranslateX }],
                  },
                ]}
              >
                <Ionicons name="chevron-back" size={16} color={swipeGapHintAccent} />
                <Text style={[s.swipeGapHintText, { color: swipeGapHintAccent }]}>
                  Release past 50% to view next similar POI
                </Text>
              </Animated.View>
            </View>
          )}

          {/* Swipe-enabled scroll container */}
          <Animated.View
            style={{ flex: 1, transform: [{ translateX: swipeAnim }] }}
            onTouchStartCapture={handleTouchStartCapture}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            onTouchCancel={handleTouchCancel}
          >
            <ScrollView
              ref={scrollRef}
              style={s.scrollView}
              onLayout={(e) => {
                scrollViewTopRef.current = e.nativeEvent.layout.y;
              }}
              showsVerticalScrollIndicator={false}
              bounces={false}
              scrollEnabled={scrollEnabled}
              onScroll={(e) => {
                scrollOffsetYRef.current = e.nativeEvent.contentOffset.y;
                triggerNearbyChecks(e);
                setShowScrollTop(e.nativeEvent.contentOffset.y > 200);
              }}
              scrollEventThrottle={150}
            >
              {/* ════ HERO IMAGE CAROUSEL ════ */}
              <View
                style={s.heroWrap}
                onTouchStart={handleNestedHorizontalTouchStart}
              >
                {placeImages.length > 0 ? (
                  <>
                    <FlatList
                      ref={carouselRef}
                      data={placeImages}
                      horizontal
                      scrollEnabled={!cardSwipeLocked}
                      pagingEnabled
                      showsHorizontalScrollIndicator={false}
                      keyExtractor={(_, i) => String(i)}
                      onMomentumScrollEnd={(e) => {
                        const idx = Math.round(e.nativeEvent.contentOffset.x / SCREEN_WIDTH);
                        setActiveImageIndex(idx);
                      }}
                      renderItem={({ item }) => (
                        <TouchableOpacity
                          activeOpacity={1}
                          onPress={toggleHeroOverlay}
                          disabled={loading}
                        >
                          <Image
                            source={{ uri: item }}
                            style={{ width: SCREEN_WIDTH, height: HERO_HEIGHT }}
                            resizeMode="cover"
                          />
                        </TouchableOpacity>
                      )}
                    />
                    {/* Arrow navigation */}
                    {placeImages.length > 1 && (
                      <Animated.View style={{ opacity: heroOverlayOpacity, position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} pointerEvents="box-none">
                        {activeImageIndex > 0 && (
                          <TouchableOpacity
                            style={[s.carouselArrow, s.carouselArrowLeft]}
                            onPress={() => {
                              const next = activeImageIndex - 1;
                              carouselRef.current?.scrollToIndex({ index: next, animated: true });
                              setActiveImageIndex(next);
                            }}
                          >
                            <Ionicons name="chevron-back" size={22} color="#fff" />
                          </TouchableOpacity>
                        )}
                        {activeImageIndex < placeImages.length - 1 && (
                          <TouchableOpacity
                            style={[s.carouselArrow, s.carouselArrowRight]}
                            onPress={() => {
                              const next = activeImageIndex + 1;
                              carouselRef.current?.scrollToIndex({ index: next, animated: true });
                              setActiveImageIndex(next);
                            }}
                          >
                            <Ionicons name="chevron-forward" size={22} color="#fff" />
                          </TouchableOpacity>
                        )}
                      </Animated.View>
                    )}
                  </>
                ) : (
                  <View style={[s.heroImg, s.heroPlaceholder]}>
                    <Ionicons name="image-outline" size={48} color="#ccc" />
                  </View>
                )}

                {/* Bottom gradient + tags + AI description (fades on tap) */}
                <Animated.View style={[s.heroOverlayWrap, { opacity: heroOverlayOpacity }]} pointerEvents="none">
                  <LinearGradient
                    colors={['transparent', 'rgba(0,0,0,0.55)', 'rgba(0,0,0,0.78)']}
                    locations={[0, 0.55, 1]}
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
                </Animated.View>
              </View>

              {/* ════ WHITE INFO CARD (overlaps hero) ════ */}
              <View style={s.infoCard} onLayout={(e) => { infoCardY.current = e.nativeEvent.layout.y; }}>
                {loading ? (
                  <View style={s.loadingWrap}>
                    <ActivityIndicator size="large" color={theme.primary} />
                    <Text style={s.loadingLabel}>Generating insights...</Text>
                  </View>
                ) : error ? (
                  <View style={s.errorWrap}>
                    <Ionicons name="alert-circle-outline" size={40} color="#FF6B6B" />
                    <Text style={s.errorLabel}>{error}</Text>
                    <TouchableOpacity style={[s.retryBtn, { backgroundColor: theme.primary }]} onPress={fetchInsights}>
                      <Text style={s.retryLabel}>Try Again</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <>
                    {/* Place Name */}
                    <View style={s.placeNameRow}>
                      <Text style={s.placeName}>{activePlaceName || 'Place'}</Text>
                      <TouchableOpacity
                        onPress={() => setShowAiDisclaimer((v) => !v)}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Ionicons name="information-circle-outline" size={18} color="#aaa" />
                      </TouchableOpacity>
                    </View>
                    {showAiDisclaimer && (
                      <View style={s.aiDisclaimerBubble}>
                        <Text style={s.aiDisclaimerText}>
                          This info was generated by AI and may sometimes be inaccurate.
                        </Text>
                      </View>
                    )}

                    {/* App Store style left-swipe hint on right edge */}
                    {showSwipeHint && (
                      <Animated.View
                        style={[s.swipeHintPeek, { opacity: swipeHintOpacity, transform: [{ translateX: swipeHintSlide }] }]}
                        pointerEvents="none"
                      >
                        <View style={s.swipeHintPeekInner}>
                          <Ionicons name="chevron-back" size={16} color="#fff" />
                          <Text style={s.swipeHintPeekText}>Places you{'\n'}may like</Text>
                        </View>
                      </Animated.View>
                    )}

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
                          <Text style={s.ratingDot}> · </Text>
                        </>
                      )}
                      {insights?.match_percentage != null && insights.match_percentage >= 60 && (
                        <Text style={[s.matchVal, {color:"rgb(0, 162, 255)"}]}>
                          {insights.match_percentage >= 90
                            ? 'Excellent Match'
                            : insights.match_percentage >= 80
                              ? 'Great Match'
                              : insights.match_percentage >= 70
                                ? 'Good Match'
                                : 'Decent Match'}
                        </Text>
                      )}
                    </View>

                    {/* ──── Divider ──── */}
                    <View style={s.divider} />

                    {/* Opening hours — single line */}
                    <View style={s.detailRow}>
                      <Text style={s.detailLabel}>Opening hours:</Text>
                      <View style={s.detailContent}>
                        <Text
                          numberOfLines={1}
                          style={[
                            s.detailValue,
                            hours.isOpen === true && { color: '#419600' },
                            hours.isOpen === false && { color: '#ff4444' },
                          ]}
                        >
                          {hours.text}
                        </Text>
                      </View>
                    </View>

                    {/* Address + inline Map & Navigate buttons */}
                    {placeAddress && (
                      <View style={s.detailRow}>
                        <Text style={s.detailLabel}>Address:</Text>
                        <View style={s.addressRow}>
                          <Text style={[s.detailValue, { flex: 1 }]} numberOfLines={2}>
                            {placeAddress}
                          </Text>
                          {placeLat && placeLon && (
                            <View style={s.addressActions}>
                              <TouchableOpacity
                                style={s.mapLinkBtn}
                                onPress={() => {
                                  const url = Platform.select({
                                    ios: `maps:0,0?q=${encodeURIComponent(activePlaceName)}&ll=${placeLat},${placeLon}`,
                                    android: `geo:${placeLat},${placeLon}?q=${placeLat},${placeLon}(${encodeURIComponent(activePlaceName)})`,
                                    default: `https://www.google.com/maps/search/?api=1&query=${placeLat},${placeLon}`,
                                  });
                                  Linking.openURL(url).catch(() => {});
                                }}
                              >
                                <Ionicons name="map-outline" size={13} color="#555" />
                              </TouchableOpacity>
                              <TouchableOpacity
                                style={s.mapLinkBtn}
                                onPress={() => openMapsNavigation(placeLat, placeLon, activePlaceName)}
                              >
                                <Ionicons name="navigate-outline" size={13} color="#555" />
                              </TouchableOpacity>
                            </View>
                          )}
                        </View>
                      </View>
                    )}

                    {/* Crowd Vibe */}
                    {insights?.crowd_vibe_guess && (
                      <View style={s.detailRow}>
                        <Text style={s.detailLabel}>Crowded Vibe:</Text>
                        <View style={s.detailContent}>
                          <Text style={s.detailValue} numberOfLines={3}>
                            {insights.crowd_vibe_guess}
                          </Text>
                        </View>
                      </View>
                    )}

                    {/* ──── Divider ──── */}
                    <View style={s.divider} />

                    {/* ════ INLINE FEEDBACK SECTION (pre + post visit ratings) ════ */}
                    <View style={s.feedbackInlineSection}>
                      <Text style={s.sectionHeader}>My Rating</Text>
                      <TouchableOpacity
                        style={[s.clearRatingBtn, postVisitRating === 0 && preVisitInterest === 0 && s.clearRatingBtnDisabled]}
                        onPress={handleClearRating}
                        disabled={(postVisitRating === 0 && preVisitInterest === 0) || feedbackSubmitting}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Text style={[s.clearRatingText, { color: theme.primary }, postVisitRating === 0 && preVisitInterest === 0 && s.clearRatingTextDisabled]}>
                          Clear rating
                        </Text>
                      </TouchableOpacity>

                      {/* Pre-visit interest */}
                      <View style={s.feedbackRow}>
                        <View style={s.feedbackLabelWrap}>
                          <Ionicons name="heart-outline" size={16} color="#FF6B6B" />
                          <Text style={s.feedbackInlineLabel}>Pre-visit Interest</Text>
                        </View>
                        <StarRating
                          rating={preVisitInterest}
                          onRate={handlePreVisitRate}
                          size={20}
                        />
                      </View>

                      {/* Post-visit rating */}
                      <View style={s.feedbackRow}>
                        <View style={s.feedbackLabelWrap}>
                          <Ionicons name="checkmark-circle-outline" size={16} color={theme.primary} />
                          <Text style={s.feedbackInlineLabel}>Post-visit Rating</Text>
                        </View>
                        <StarRating
                          rating={postVisitRating}
                          onRate={handlePostVisitRate}
                          size={20}
                        />
                      </View>

                      {feedbackSubmitting && (
                        <View style={s.autoSaveRow}>
                          <ActivityIndicator size="small" color={theme.primary} />
                          <Text style={[s.autoSaveText, { color: theme.primary }]}>Saving...</Text>
                        </View>
                      )}
                    </View>

                    <View style={s.divider} />

                    {/* ════ TAB TOGGLE (scroll-to anchors) ════ */}
                    <View style={s.tabRow}>
                      {alsoSavedPlaces.length > 0 ? (
                        <>
                          <TouchableOpacity
                            style={s.tabItem}
                            onPress={() => {
                              setFunctionTab('nearby');
                              scrollRef.current?.scrollTo({ y: Math.max(0, nearbySectionY.current - 60), animated: true });
                            }}
                          >
                            <Text style={s.tabLabel}>
                              Nearby
                            </Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={s.tabItem}
                            onPress={() => {
                              scrollRef.current?.scrollTo({ y: Math.max(0, alsoSavedSectionY.current - 60), animated: true });
                            }}
                          >
                            <Text style={s.tabLabel}>
                              Also Saved
                            </Text>
                          </TouchableOpacity>
                        </>
                      ) : (
                        <>
                          <TouchableOpacity
                            style={s.tabItem}
                            onPress={() => {
                              setFunctionTab('search');
                              scrollRef.current?.scrollTo({ y: Math.max(0, searchSectionY.current - 60), animated: true });
                            }}
                          >
                            <Text style={s.tabLabel}>
                              Online Search
                            </Text>
                          </TouchableOpacity>

                          <TouchableOpacity
                              style={s.tabItem}
                              onPress={() => {
                                setFunctionTab('nearby');
                                scrollRef.current?.scrollTo({ y: Math.max(0, nearbySectionY.current - 60), animated: true });
                              }}
                            >
                              <Text style={s.tabLabel}>
                                Nearby
                              </Text>
                            </TouchableOpacity>
                        </>
                  
                      )}
                    </View>

                    <View style={s.divider} />

                    {/* ════ ONLINE SEARCH SECTION ════ */}
                    <View
                      onLayout={(e) => {
                        searchSectionY.current = infoCardY.current + e.nativeEvent.layout.y;
                        searchSectionHeightRef.current = e.nativeEvent.layout.height;
                      }}
                    >
                      <Text style={s.sectionHeader}>Online Search</Text>
                      <View style={s.searchSection}>
                        {/* Engine selector */}
                        <Text style={s.sectionSmallLabel}>Select your engine</Text>
                        <ScrollView
                          ref={engineScrollRef}
                          horizontal
                          scrollEnabled={!cardSwipeLocked}
                          showsHorizontalScrollIndicator={false}
                          contentContainerStyle={s.engineRow}
                          onTouchStart={handleNestedHorizontalTouchStart}
                          onTouchEnd={handleNestedHorizontalTouchEnd}
                          onTouchCancel={handleNestedHorizontalTouchEnd}
                        >
                          {SEARCH_ENGINE_LIST.map((eng) => {
                            const active = selectedEngine === eng.key;
                            return (
                              <TouchableOpacity
                                key={eng.key}
                                style={[s.engineBtn, active && [s.engineBtnActive, { borderColor: theme.primary, backgroundColor: '#fff' }]]}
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
                          ref={categoryScrollRef}
                          horizontal
                          scrollEnabled={!cardSwipeLocked}
                          showsHorizontalScrollIndicator={false}
                          contentContainerStyle={s.catCardRow}
                          onTouchStart={handleNestedHorizontalTouchStart}
                          onTouchEnd={handleNestedHorizontalTouchEnd}
                          onTouchCancel={handleNestedHorizontalTouchEnd}
                        >
                          {CONTENT_CATEGORIES.map((cat) => {
                            const active = selectedCategory === cat;
                            return (
                              <TouchableOpacity
                                key={cat}
                                style={[s.catCard, active && [s.catCardActive, { borderColor: theme.primary }]]}
                                onPress={() => setSelectedCategory(cat)}
                              >
                                <Ionicons
                                  name={CATEGORY_ICONS[cat] || 'search-outline'}
                                  size={28}
                                  color={active ? theme.primary : '#888'}
                                />
                                <Text style={[s.catCardLabel, active && [s.catCardLabelActive, { color: theme.primary}]]}>
                                  {cat}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </ScrollView>

                        {/* Search action */}
                        <TouchableOpacity
                          style={[s.searchActionBtn, { backgroundColor: theme.primary }]}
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
                          <View style={s.mapWrap} onTouchStart={handleNestedHorizontalTouchStart}>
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
                                  id: activePlaceId,
                                  name: activePlaceName,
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
                              showRoute={false}
                              height="100%"
                              onMarkerPress={(loc) => {
                                // Just track the click; callout will handle navigation
                              }}
                              onCalloutPress={(loc) => {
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
                            <ActivityIndicator size="small" color={theme.primary} />
                            <Text style={s.loadingLabel}>Finding nearby places...</Text>
                          </View>
                        ) : nearbyPlaces.length > 0 ? (
                          nearbyPlaces.map((place, idx) => (
                            <TrackedNearbyPlaceCard
                              key={place.id}
                              place={place}
                              rank={idx}
                              onPress={handleNearbyPress}
                              onRegisterChecker={registerNearbyChecker}
                            />
                          ))
                        ) : (
                          <Text style={s.emptyLabel}>No nearby places found</Text>
                        )}
                      </View>
                    </View>

                    {/* ════ ALSO SAVED SECTION ════ */}
                    {(loadingAlsoSaved || alsoSavedPlaces.length > 0) && (
                      <>
                        <View style={s.divider} />
                        <View onLayout={(e) => { alsoSavedSectionY.current = infoCardY.current + e.nativeEvent.layout.y; }}>
                          <Text style={s.sectionHeader}>Travellers also saved</Text>
                          <View style={s.nearbySection}>
                            {loadingAlsoSaved ? (
                              <View style={s.nearbyLoadingWrap}>
                                <ActivityIndicator size="small" color={theme.primary} />
                                <Text style={s.loadingLabel}>Finding related places...</Text>
                              </View>
                            ) : (
                              alsoSavedPlaces.map((place) => (
                                <PlaceInsightsNearbyCard
                                  key={place.id}
                                  place={place}
                                  onPress={handleNearbyPress}
                                />
                              ))
                            )}
                          </View>
                        </View>
                      </>
                    )}
                  </>
                )}
              </View>

              <View style={{ height: 50 }} />
            </ScrollView>

            {/* ── Floating scroll-to-top button ── */}
            {showScrollTop && <TouchableOpacity
              style={[s.scrollTopBtn, { backgroundColor: theme.primary }]}
              onPress={() => scrollRef.current?.scrollTo({ y: 0, animated: true })}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="chevron-up" size={20} color="#fff" />
            </TouchableOpacity>}
          </Animated.View>
        </Animated.View>
      </View>
    </Modal>
  );
};

/* ═══════════════ FEEDBACK STYLES ═══════════════ */
const feedbackStyles = StyleSheet.create({
  starRatingContainer: {
    alignItems: 'center',
  },
  starLabel: {
    fontSize: 12,
    color: '#888',
    marginBottom: 4,
    fontFamily: FontFamily.interRegular,
  },
  starsRow: {
    flexDirection: 'row',
    gap: 4,
  },
});

/* ═══════════════ STYLES ═══════════════ */
const s = StyleSheet.create({
  /* Overlay */
  overlay: { flex: 1 },
  modalContainer: {
    flex: 1,
    overflow: 'hidden',
    backgroundColor: '#fff',
  },
  /* Sticky top bar (Airbnb-style, floats above scroll content) */
  stickyTopBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 20,
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 50,
    paddingHorizontal: 14,
    paddingBottom: 8,
    gap: 10,
  },
  stickyBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(0,0,0,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollTopBtn: {
    position: 'absolute',
    bottom: 28,
    right: 18,
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#e1c7fd',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 30,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 6,
  },
  scrollView: { flex: 1 },
  swipeGapHintLayer: {
    position: 'absolute',
    top: 86,
    bottom: 0,
    left: 0,
    right: 0,
    justifyContent: 'center',
    alignItems: 'flex-end',
    paddingRight: 16,
    zIndex: 2,
  },
  swipeGapHintBubble: {
    maxWidth: 208,
    borderRadius: 14,
    borderWidth: 1,
    backgroundColor: 'rgba(255,255,255,0.93)',
    paddingVertical: 10,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 5,
    elevation: 4,
  },
  swipeGapHintText: {
    flex: 1,
    color: '#4b5563',
    fontSize: 11,
    lineHeight: 15,
    fontFamily: FontFamily.interMedium,
  },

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
  /* Carousel arrow navigation */
  carouselArrow: {
    position: 'absolute',
    top: '50%',
    marginTop: -17,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(0,0,0,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 4,
  },
  carouselArrowLeft: {
    left: 12,
  },
  carouselArrowRight: {
    right: 12,
  },
  heroOverlayWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  heroBottomGradient: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingTop: 70,
    paddingBottom: 24,
    paddingHorizontal: 12,
  },
  breadcrumbRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 6,
  },
  breadcrumbText: {
    fontSize: 10,
    color: 'rgba(255,255,255,0.8)',
    fontFamily: FontFamily.interRegular,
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
  placeNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginBottom: 10,
  },
  placeName: {
    fontSize: 22,
    fontWeight: '800',
    color: '#000',
    textAlign: 'center',
    fontFamily: FontFamily.interSemiBold,
  },
  aiDisclaimerBubble: {
    backgroundColor: '#f5f5f5',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 10,
    marginHorizontal: 4,
  },
  aiDisclaimerText: {
    fontSize: 12,
    color: '#777',
    textAlign: 'center',
    fontFamily: FontFamily.interRegular,
    lineHeight: 17,
  },

  /* App Store style peek hint on right edge */
  swipeHintPeek: {
    position: 'absolute',
    right: -6,
    top: 56,
    zIndex: 10,
  },
  swipeHintPeekInner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#d79fff',
    paddingVertical: 8,
    paddingLeft: 6,
    paddingRight: 14,
    borderTopLeftRadius: 18,
    borderBottomLeftRadius: 18,
    gap: 2,
    shadowColor: '#000',
    shadowOffset: { width: -2, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 4,
  },
  swipeHintPeekText: {
    fontSize: 9,
    color: '#fff',
    fontWeight: '600',
    fontFamily: FontFamily.interSemiBold,
    lineHeight: 12,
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
  ratingDot: { fontSize: 12, color: '#bbb' },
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
    alignItems: 'flex-start',
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  detailLabel: {
    fontSize: 12,
    color: '#000',
    fontWeight: '500',
    fontFamily: FontFamily.interMedium,
    width: 96,
    marginRight: 8,
    paddingTop: 1,
    flexShrink: 0,
  },
  detailContent: {
    flex: 1,
    minWidth: 0,
  },
  detailContentWithLink: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  detailValue: {
    fontSize: 12,
    color: '#878787',
    fontFamily: FontFamily.interRegular,
    flex: 1,
    minWidth: 0,
    lineHeight: 17,
  },
  mapLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginTop: 1,
  },
  mapLinkText: {
    fontSize: 11,
    color: '#ae3cff',
    fontFamily: FontFamily.interMedium,
  },
  addressRow: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  addressActions: {
    flexDirection: 'row',
    gap: 8,
    flexShrink: 0,
  },
  mapLinkBtn: {
    padding: 4,
  },

  /* ── Inline Feedback Section ── */
  feedbackInlineSection: {
    marginBottom: 4,
  },
  feedbackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    paddingVertical: 6,
  },
  feedbackLabelWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  feedbackInlineLabel: {
    fontSize: 13,
    color: '#555',
    fontFamily: FontFamily.interMedium,
  },
  autoSaveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingTop: 4,
  },
  autoSaveText: {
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

  /* ── Section Header ── */
  sectionHeader: {
    fontSize: 16,
    fontWeight: '700',
    color: '#000',
    fontFamily: FontFamily.interSemiBold,
    marginBottom: 12,
    paddingHorizontal: 2,
  },
  clearRatingBtn: {
    alignSelf: 'flex-end',
    marginTop: -6,
    marginBottom: 8,
    paddingVertical: 2,
    paddingHorizontal: 2,
  },
  clearRatingBtnDisabled: {
    opacity: 0.45,
  },
  clearRatingText: {
    fontSize: 12,
    color: '#ae3cff',
    fontFamily: FontFamily.interMedium,
  },
  clearRatingTextDisabled: {
    color: '#a1a1aa',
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
