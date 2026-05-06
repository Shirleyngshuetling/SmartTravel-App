/**
 * Visit screen - Keep-style trip tracking with GO button
 * Pre-GO: Day selector, map with user location, GO button
 * Post-GO: Route/Places tabs, slidable bottom panel, navigation, POI radar, media pins
 */

import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView, SafeAreaView,
  Dimensions, StatusBar, Animated, PanResponder, Platform, Alert,
  ActivityIndicator, Linking, Image, TextInput, KeyboardAvoidingView, Modal,
} from 'react-native';
import MapView, { Marker, Polyline, UrlTile, PROVIDER_DEFAULT } from 'react-native-maps';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { renderPlanIcon } from '../utils/renderPlanIcon';
import BottomNavigationBar from '../components/BottomNavigationBar';
import { useTripContext } from '../contexts/TripContext';
import { usePlaces } from '../contexts/PlacesContext';
import { useVisit } from '../contexts/VisitContext';
import { resolveImageUrl } from '../utils/imageUtils';
import analyticsService from '../utils/AnalyticsService';
import { PREFERENCE_TO_OSM_TAGS } from '../utils/planPreferences';
import { useTranslation } from 'react-i18next';


const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const TILE_SERVER_URL = Constants.expoConfig?.extra?.tileServerUrl ||
  'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ORS_KEY = Constants.expoConfig?.extra?.openRouteServiceKey || '';

const BOTTOM_SHEET_MIN = 190;
const BOTTOM_SHEET_MID = SCREEN_HEIGHT * 0.45;
const BOTTOM_SHEET_MAX = SCREEN_HEIGHT * 0.82;

// App accent colors
const PURPLE = '#C1AAFB';
const PURPLE_LIGHT = '#d79fff';
const PURPLE_BG = '#F8F0FF';

const formatDwell = (minutes) => {
  if (!minutes) return null;
  if (minutes < 60) return `${minutes}min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h}h` : `${h}h${m}m`;
};

const normalizeMediaPin = (pin) => {
  const lat = pin?.lat != null ? Number(pin.lat) : Number(pin?.location?.latitude);
  const lon = pin?.lon != null ? Number(pin.lon) : Number(pin?.location?.longitude);
  const hasCoords = Number.isFinite(lat) && Number.isFinite(lon);

  const rawTimestamp = pin?.timestamp ?? pin?.created_at;
  const parsedTimestamp = rawTimestamp instanceof Date
    ? rawTimestamp
    : (rawTimestamp ? new Date(rawTimestamp) : new Date());

  return {
    ...pin,
    id: pin?.id || pin?.pin_id,
    dayIndex: pin?.dayIndex ?? pin?.day_index ?? 0,
    photo: pin?.photo || pin?.photo_data || null,
    location: pin?.location || (hasCoords ? { latitude: lat, longitude: lon } : null),
    timestamp: Number.isNaN(parsedTimestamp.getTime()) ? new Date() : parsedTimestamp,
  };
};

const VisitScreen = () => {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const {
    dayAssignments, activePlan, currentCity, getActivePlanName, getActiveVibes,
    savedPlans, switchToPlan, fetchPlanDetails, loadPlanSchedule,
    fetchUserPlans, isLoadingPlans,
    visitSelectedDayIndex, setVisitSelectedDayIndex,
  } = useTripContext();
  const { getPlace, fetchPlaceDetails } = usePlaces();
  const {
    isVisitActive, activeDayIndex, isPaused, visitStartTime,
    visitedPlaceIds, startVisit, pauseVisit, resumeVisit, endVisit,
    markPlaceVisited, setActiveDayIndex,
    addMediaPin, getMediaPins, dayEndSummary, tripEndSummary,
    dismissDayEnd, dismissTripEnd, shareMediaPins, isDayCompleted, isPlanCompleted,
    loadVisitData, reopenPlan, getDaySessionCount, loadPlanCompletion
  } = useVisit();

  const selectedDayIndex = visitSelectedDayIndex;
  const setSelectedDayIndex = setVisitSelectedDayIndex;
  const [userLocation, setUserLocation] = useState(null);
  const [locationError, setLocationError] = useState(null);
  const [locationDenied, setLocationDenied] = useState(false);
  const [showPlanList, setShowPlanList] = useState(false);
  const [routeCoordinates, setRouteCoordinates] = useState([]);
  const [elapsedTime, setElapsedTime] = useState(0);
  const [activeBottomTab, setActiveBottomTab] = useState('route'); // 'route' | 'places'
  const [nearbyPOIs, setNearbyPOIs] = useState([]);
  const [mediaPins, setMediaPins] = useState([]);
  const [showMediaModal, setShowMediaModal] = useState(false);
  const [mediaNoteText, setMediaNoteText] = useState('');
  const [mediaMood, setMediaMood] = useState('');
  const [mediaPhoto, setMediaPhoto] = useState(null);

  const mapRef = useRef(null);
  const sheetAnim = useRef(new Animated.Value(BOTTOM_SHEET_MIN)).current;
  const sheetHeight = useRef(BOTTOM_SHEET_MIN);
  const dwellAlertShownRef = useRef(null); // schedule_id of place we already alerted for
  const placeStartTimeRef = useRef(Date.now());
  const activePlaceScheduleRef = useRef(null);

  const isPlaceVisited = useCallback((place) => {
    if (!place?.schedule_id) return false;
    const scheduleKey = String(place.schedule_id);
    return !!visitedPlaceIds[scheduleKey] || !!place.is_completed;
  }, [visitedPlaceIds]);
  
  // Use refs so the focus effect can read latest values without re-running when they change
  const dayEndSummaryRef = useRef(dayEndSummary);
  const tripEndSummaryRef = useRef(tripEndSummary);
  const dismissDayEndRef = useRef(dismissDayEnd);
  const dismissTripEndRef = useRef(dismissTripEnd);
  useEffect(() => { dayEndSummaryRef.current = dayEndSummary; }, [dayEndSummary]);
  useEffect(() => { tripEndSummaryRef.current = tripEndSummary; }, [tripEndSummary]);
  useEffect(() => { dismissDayEndRef.current = dismissDayEnd; }, [dismissDayEnd]);
  useEffect(() => { dismissTripEndRef.current = dismissTripEnd; }, [dismissTripEnd]);

  // Dismiss summary screens when user navigates away and comes back
  useFocusEffect(
    useCallback(() => {
      return () => {
        // Screen is losing focus, mark that user navigated away
        if (dayEndSummaryRef.current) dismissDayEndRef.current();
        if (tripEndSummaryRef.current) dismissTripEndRef.current();
      };
    }, []) // empty deps, only fires on actual focus/blur transitions
  );

  // Elapsed timer
  useEffect(() => {
    if (!isVisitActive || isPaused || !visitStartTime) return;
    const interval = setInterval(() => {
      setElapsedTime(Math.floor((Date.now() - visitStartTime.getTime()) / 1000));
    }, 1000);
    return () => clearInterval(interval);
  }, [isVisitActive, isPaused, visitStartTime]);

  const formatElapsed = (secs) => {
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    return h > 0
      ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
      : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const handleMarkVisited = useCallback((scheduleId, wasDwellPrompted = false) => {
    if (!scheduleId) return;
    // Track poi_completed event
    const place = dayPlaces.find(p => String(p.schedule_id) === String(scheduleId));
    if (place) {
      const elapsedSinceStart = visitStartTime ? Date.now() - visitStartTime.getTime() : 0;
      analyticsService.trackPoiCompleted(place, activeDayIndex, elapsedSinceStart, wasDwellPrompted);
    }
    // Ensure the next POI always starts with a fresh dwell baseline.
    activePlaceScheduleRef.current = null;
    placeStartTimeRef.current = Date.now();
    dwellAlertShownRef.current = null;
    markPlaceVisited(scheduleId);
  }, [markPlaceVisited, dayPlaces, visitStartTime, activeDayIndex]);

  // Dwell time exceeded alert
  useEffect(() => {
    if (!isVisitActive) {
      activePlaceScheduleRef.current = null;
      return;
    }
    if (isPaused) return;

    const place = dayPlaces[currentPlaceIndex];
    if (!place?.dwell_minutes || !place.schedule_id) return;
    const scheduleKey = String(place.schedule_id);

    if (activePlaceScheduleRef.current !== scheduleKey) {
      activePlaceScheduleRef.current = scheduleKey;
      placeStartTimeRef.current = Date.now();
      dwellAlertShownRef.current = null;
    }

    if (isPlaceVisited(place)) return; // already visited
    if (dwellAlertShownRef.current === scheduleKey) return;

    const dwellMs = Number(place.dwell_minutes) * 60 * 1000;
    if (!Number.isFinite(dwellMs) || dwellMs <= 0) return;

    const elapsedMs = Date.now() - placeStartTimeRef.current;
    const remainingMs = Math.max(0, dwellMs - elapsedMs);

    const timeout = setTimeout(() => {
      if (dwellAlertShownRef.current === scheduleKey) return;
      dwellAlertShownRef.current = scheduleKey;
      Alert.alert(
        t('dwell_alert_title'),
        t('dwell_alert_message', { name: place.name || place.title || t('this_place'), dwell: formatDwell(place.dwell_minutes) }),
        [
          { text: t('stay_longer'), style: 'cancel' },
          { text: t('mark_visited'), onPress: () => handleMarkVisited(place.schedule_id, true) },
        ]
      );
    }, remainingMs);

    return () => clearTimeout(timeout);
  }, [isVisitActive, isPaused, currentPlaceIndex, dayPlaces, isPlaceVisited, handleMarkVisited]);

  // Request location (re-checks each mount; guides user to Settings if denied)
  useEffect(() => {
    let watchId = null;
    (async () => {
      try {
        const Location = require('expo-location');
        // Check existing permission first
        const { status: existing } = await Location.getForegroundPermissionsAsync();
        let status = existing;

        if (existing !== 'granted') {
          // Only prompt if not already permanently denied
          const { status: requested } = await Location.requestForegroundPermissionsAsync();
          status = requested;
        }

        if (status !== 'granted') {
          setLocationDenied(true);
          setLocationError(t('location_permission_denied'));
          return;
        }

        setLocationDenied(false);
        setLocationError(null);
        const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
        setUserLocation({ latitude: loc.coords.latitude, longitude: loc.coords.longitude });

        watchId = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.High, distanceInterval: 10, timeInterval: 5000 },
          (loc) => setUserLocation({ latitude: loc.coords.latitude, longitude: loc.coords.longitude }),
        );
      } catch {
        setLocationError(t('location_unavailable'));
      }
    })();
    return () => { if (watchId) watchId.remove(); };
  }, []);

  // Fetch plan details
  useEffect(() => { fetchUserPlans(); }, []);
  useEffect(() => {
    if (activePlan?.backendId) {
      (async () => {
        try {
          const data = await fetchPlanDetails(activePlan.backendId);
          loadPlanSchedule(data);
        } catch {
          if (activePlan.backendData) loadPlanSchedule(activePlan.backendData);
        }
        // Load visit completion + media pins from DB
        loadVisitData(activePlan.backendId);
      })();
    }
  }, [activePlan?.id]);

  useFocusEffect(
    useCallback(() => {
      if (activePlan?.backendId) {
        loadPlanCompletion(activePlan.backendId);
      }
    }, [activePlan?.backendId, loadPlanCompletion])
  );

  // Keep local pin UI in sync with persisted pins from VisitContext.
  useEffect(() => {
    if (!activePlan?.backendId) {
      setMediaPins([]);
      return;
    }

    const pins = getMediaPins(activePlan.backendId) || [];
    setMediaPins(pins.map(normalizeMediaPin));
  }, [activePlan?.backendId, getMediaPins]);

  useEffect(() => {
    const allPlaces = dayAssignments.days.flat();
    allPlaces.forEach(place => {
      const id = place.place_id || place.id;
      if (id && !getPlace(id)) fetchPlaceDetails(id).catch(() => null);
    });
  }, [dayAssignments]);

  // Current data
  const currentDayIdx = isVisitActive ? activeDayIndex : selectedDayIndex;
  const dayPlaces = useMemo(() => dayAssignments.days[currentDayIdx] || [], [dayAssignments, currentDayIdx]);

  const mapLocations = useMemo(() =>
    dayPlaces.filter(p => p.lat && p.lon).map((p, i) => ({
      id: p.schedule_id || p.id,
      name: p.title || p.name,
      latitude: Number(p.lat),
      longitude: Number(p.lon),
      order: i + 1,
    })),
    [dayPlaces]
  );

  // Current place (first unvisited)
  const currentPlaceIndex = useMemo(() => {
    const idx = dayPlaces.findIndex((p) => !p.schedule_id || !isPlaceVisited(p));
    return idx >= 0 ? idx : dayPlaces.length - 1;
  }, [dayPlaces, isPlaceVisited]);

  const currentPlace = dayPlaces[currentPlaceIndex] || null;
  const currentPlaceDetails = currentPlace ? getPlace(currentPlace.place_id || currentPlace.id) : null;

  // Fetch route between places
  useEffect(() => {
    if (mapLocations.length < 2) { setRouteCoordinates([]); return; }
    const coords = mapLocations.map(l => [l.longitude, l.latitude]);
    const body = JSON.stringify({ coordinates: coords });
    fetch('https://api.openrouteservice.org/v2/directions/foot-walking/geojson', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': ORS_KEY,
      },
      body,
    })
      .then(r => r.json())
      .then(data => {
        if (data?.features?.[0]?.geometry?.coordinates) {
          setRouteCoordinates(
            data.features[0].geometry.coordinates.map(([lng, lat]) => ({ latitude: lat, longitude: lng }))
          );
        }
      })
      .catch(() => setRouteCoordinates([]));
  }, [mapLocations]);

  // Nearby POI radar (route-adjacent, matching user vibes) 
  useEffect(() => {
    if (!isVisitActive || !userLocation || mapLocations.length === 0) return;
    const vibes = getActiveVibes();
    const activeTags = Object.entries(vibes)
      .filter(([, v]) => v)
      .flatMap(([k]) => (PREFERENCE_TO_OSM_TAGS[k] || '').split('|'))
      .filter(Boolean);
    if (activeTags.length === 0) return;

    // Build Overpass query around route center
    const lats = mapLocations.map(l => l.latitude);
    const lons = mapLocations.map(l => l.longitude);
    const centerLat = (Math.min(...lats) + Math.max(...lats)) / 2;
    const centerLon = (Math.min(...lons) + Math.max(...lons)) / 2;
    const radius = 800; // meters from route center

    const tagFilters = activeTags.map(tag => {
      const [k, v] = tag.split('=');
      return `node["${k}"="${v}"](around:${radius},${centerLat},${centerLon});`;
    }).join('\n');

    const query = `[out:json][timeout:10];(\n${tagFilters}\n);out body 20;`;

    fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `data=${encodeURIComponent(query)}`,
    })
      .then(r => r.json())
      .then(data => {
        if (data?.elements) {
          const pois = data.elements
            .filter(e => e.lat && e.lon && e.tags?.name)
            .map(e => ({
              id: e.id,
              name: e.tags.name,
              latitude: e.lat,
              longitude: e.lon,
              type: e.tags.amenity || e.tags.tourism || e.tags.leisure || e.tags.shop || 'poi',
            }));
          setNearbyPOIs(pois);
        }
      })
      .catch(() => {});
  }, [isVisitActive, userLocation, mapLocations]);

  // Fit map 
  useEffect(() => {
    if (!mapRef.current) return;
    const points = [];
    mapLocations.forEach(l => points.push({ latitude: l.latitude, longitude: l.longitude }));
    if (userLocation) points.push(userLocation);
    if (points.length >= 2) {
      setTimeout(() => {
        mapRef.current?.fitToCoordinates(points, { edgePadding: { top: 80, right: 60, bottom: 320, left: 60 }, animated: true });
      }, 500);
    } else if (points.length === 1) {
      mapRef.current?.animateToRegion({ ...points[0], latitudeDelta: 0.02, longitudeDelta: 0.02 }, 500);
    }
  }, [mapLocations, userLocation, isVisitActive]);

  // Bottom sheet pan responder
  const panRef = useRef(BOTTOM_SHEET_MIN);
  const sheetPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 10,
      onPanResponderGrant: () => { panRef.current = sheetHeight.current; },
      onPanResponderMove: (_, g) => {
        const h = Math.max(BOTTOM_SHEET_MIN, Math.min(BOTTOM_SHEET_MAX, panRef.current - g.dy));
        sheetAnim.setValue(h);
        sheetHeight.current = h;
      },
      onPanResponderRelease: (_, g) => {
        let snap;
        if (g.vy < -0.5 || sheetHeight.current > BOTTOM_SHEET_MID + 50) snap = BOTTOM_SHEET_MAX;
        else if (g.vy > 0.5 || sheetHeight.current < BOTTOM_SHEET_MIN + 50) snap = BOTTOM_SHEET_MIN;
        else snap = BOTTOM_SHEET_MID;
        sheetHeight.current = snap;
        Animated.spring(sheetAnim, { toValue: snap, useNativeDriver: false, tension: 80, friction: 12 }).start();
      },
    })
  ).current;

  // Actions 
  const handleGo = () => {
    if (dayPlaces.length === 0) {
      Alert.alert(t('no_places_title'), t('no_places_message'));
      return;
    }
    if (isPlanCompleted(activePlan?.backendId)) {
      Alert.alert(
        t('trip_complete_title'),
        t('trip_complete_reopen_message'),
        [
          { text: t('cancel'), style: 'cancel' },
          {
            text: t('reopen_trip'),
            onPress: async () => {
              await reopenPlan(activePlan.backendId);
              try {
                const data = await fetchPlanDetails(activePlan.backendId);
                loadPlanSchedule(data);
              } catch {}
            },
          },
        ]
      );
      return;
    }
    startVisit(selectedDayIndex, activePlan?.backendId || null);
    sheetHeight.current = BOTTOM_SHEET_MID;
    Animated.spring(sheetAnim, { toValue: BOTTOM_SHEET_MID, useNativeDriver: false }).start();
  };

  const handleEnd = () => {
    Alert.alert(t('end_day_title'), t('end_day_confirm', { day: activeDayIndex + 1 }), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('end_day_action'),
        style: 'destructive',
        onPress: () => {
          // Track visit completion analytics
          const elapsedMs = visitStartTime ? Date.now() - visitStartTime.getTime() : 0;
          const visited = dayPlaces.filter((p) => p.schedule_id && isPlaceVisited(p));
          const visitedAll = dayPlaces.length > 0 && visited.length === dayPlaces.length;

          const sessionNumber = getDaySessionCount(activeDayIndex, activePlan?.backendId || null) || 1;
          if (visitedAll) {
            analyticsService.trackVisitComplete(activeDayIndex, dayPlaces.length, elapsedMs, sessionNumber);
          } else {
            const completedIds = visited.map(p => String(p.place_id || p.id));
            const skippedIds = dayPlaces
              .filter((p) => !p.schedule_id || !isPlaceVisited(p))
              .map(p => String(p.place_id || p.id));
            analyticsService.trackVisitEndEarly(
              activeDayIndex, visited.length, dayPlaces.length,
              completedIds, skippedIds, elapsedMs, sessionNumber,
            );
          }

          endVisit(activePlan?.backendId, dayAssignments.days.length);
        },
      },
    ]);
  };

  const handleSelectPlan = (planId) => { switchToPlan(planId); setShowPlanList(false); };

  const getPlaceImage = (place) => {
    const details = getPlace(place.place_id || place.id);
    if (details?.image) return { uri: resolveImageUrl(details.image) };
    return typeof place.image === 'string' ? { uri: place.image } : place.image;
  };

  // Navigation (open maps) 
  const openNavigation = (destLat, destLon) => {
    const origin = userLocation ? `${userLocation.latitude},${userLocation.longitude}` : '';
    const dest = `${destLat},${destLon}`;
    const url = Platform.OS === 'ios'
      ? `http://maps.apple.com/?saddr=${origin}&daddr=${dest}&dirflg=w`
      : `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${dest}&travelmode=walking`;
    Linking.canOpenURL(url).then(ok => ok ? Linking.openURL(url) : Alert.alert(t('error'), t('cannot_open_maps')));
  };

  const navigateToCurrentPlace = () => {
    if (!currentPlace?.lat || !currentPlace?.lon) return;
    analyticsService.trackVisitNavigate(currentPlace);
    openNavigation(currentPlace.lat, currentPlace.lon);
  };

  // Quick search (restroom / convenience store)
  const quickSearch = (type) => {
    if (!userLocation) {
      if (locationDenied) {
        Alert.alert(
          t('location_permission_required_title'),
          t('location_permission_required_message'),
          [
            { text: t('cancel'), style: 'cancel' },
            { text: t('Open_Settings'), onPress: () => Linking.openSettings() },
          ],
        );
      } else {
        Alert.alert(t('location_unavailable_title'), t('location_unavailable_message'));
      }
      return;
    }
    const queries = {
      restroom: 'toilet|restroom|washroom',
      convenience: 'convenience store|コンビニ',
      rest_area: 'bench|park|rest area',
    };
    const query = queries[type] || type;
    const url = Platform.OS === 'ios'
      ? `http://maps.apple.com/?q=${encodeURIComponent(query)}&sll=${userLocation.latitude},${userLocation.longitude}&z=16`
      : `https://www.google.com/maps/search/${encodeURIComponent(query)}/@${userLocation.latitude},${userLocation.longitude},16z`;
    Linking.openURL(url).catch(() => Alert.alert(t('error'), t('cannot_open_maps')));
  };

  // Media pin 
  const handleAddMediaPin = async () => {
    setMediaNoteText('');
    setMediaMood('');
    setMediaPhoto(null);
    setShowMediaModal(true);
  };

  const handleTakePhoto = async () => {
    try {
      const ImagePicker = require('expo-image-picker');
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== 'granted') { Alert.alert(t('permission_needed'), t('camera_permission_message')); return; }
      const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.5, allowsEditing: true });
      if (!result.canceled && result.assets?.[0]) setMediaPhoto(result.assets[0].uri);
    } catch { Alert.alert(t('error'), t('camera_open_error')); }
  };

  const handlePickPhoto = async () => {
    try {
      const ImagePicker = require('expo-image-picker');
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') { Alert.alert(t('permission_needed'), t('gallery_permission_message')); return; }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.5, allowsEditing: true });
      if (!result.canceled && result.assets?.[0]) setMediaPhoto(result.assets[0].uri);
    } catch { Alert.alert(t('error'), t('gallery_open_error')); }
  };

  const handleSaveMediaPin = () => {
    if (!mediaNoteText.trim() && !mediaPhoto) { Alert.alert(t('add_content_title'), t('add_content_message')); return; }
    const fallbackLat = currentPlace?.lat ? Number(currentPlace.lat) : null;
    const fallbackLon = currentPlace?.lon ? Number(currentPlace.lon) : null;
    const capturedLat = userLocation?.latitude ?? fallbackLat;
    const capturedLon = userLocation?.longitude ?? fallbackLon;

    const pin = {
      id: `media_${Date.now()}`,
      note: mediaNoteText.trim(),
      mood: mediaMood,
      photo: mediaPhoto,
      placeId: currentPlace?.place_id || currentPlace?.id || null,
      lat: capturedLat,
      lon: capturedLon,
      location: capturedLat != null && capturedLon != null
        ? { latitude: capturedLat, longitude: capturedLon }
        : null,
      timestamp: new Date(),
    };
    analyticsService.trackMediaPinDrop(currentPlace, mediaMood, !!mediaNoteText.trim(), !!mediaPhoto);
    setMediaPins(prev => [...prev, pin]);
    if (activePlan?.backendId) {
      addMediaPin(activePlan.backendId, { ...pin, dayIndex: activeDayIndex });
    }
    setShowMediaModal(false);
  };

  const moods = ['😊', '🤩', '😌', '🥰', '😋', '🤔'];

  const handleDismissDayEnd = useCallback(() => {
    const completedDayIndex = dayEndSummary ? dayEndSummary.dayIndex : activeDayIndex;
    dismissDayEnd();
    const nextIndex = completedDayIndex + 1;
    if (nextIndex < dayAssignments.days.length) {
      setSelectedDayIndex(nextIndex);
    }
  }, [dismissDayEnd, dayEndSummary, activeDayIndex, dayAssignments.days.length]);

  // ═══════════════════════════════════════════════════════════════
  // PLAN LIST VIEW
  // ═══════════════════════════════════════════════════════════════
  if (!activePlan || showPlanList) {
    const otherPlans = savedPlans.filter(p => p.id !== activePlan?.id);
    return (
      <View style={vs.container}>
        <StatusBar barStyle="dark-content" />
        <SafeAreaView style={{ backgroundColor: 'white', borderBottomWidth: 1, borderBottomColor: '#F0F0F0' }}>
          <View style={vs.planListHeader}>
            <TouchableOpacity onPress={() => setShowPlanList(false)} style={vs.closeBtn}>
              <Ionicons name="close" size={22} color="#333" />
            </TouchableOpacity>
            <Text style={vs.planListTitle}>{t('Select_Trip')}</Text>
            <View style={{ width: 36 }} />
          </View>
        </SafeAreaView>
        <ScrollView style={{ flex: 1, paddingHorizontal: 32 }} contentContainerStyle={{ paddingBottom: 120, paddingTop: 24 }}>
          <Text style={vs.sectionLabel}>{t('Current_Trip')}</Text>
          {activePlan ? (
            <TouchableOpacity
              style={[vs.planCard, vs.planCardActive, { backgroundColor: (activePlan.iconColor || PURPLE) + '10', borderColor: activePlan.iconColor || PURPLE }]}
              onPress={() => setShowPlanList(false)}
            >
              <View style={[vs.planIcon, { backgroundColor: (activePlan.iconColor || PURPLE) + '20' }]}>{renderPlanIcon(activePlan, 22, activePlan.iconColor)}</View>
              <View style={{ flex: 1 }}>
                <Text style={vs.planName} numberOfLines={1}>{activePlan.name}</Text>
                <Text style={vs.planCity}>{activePlan.city}</Text>
              </View>
              <View style={vs.activeBadge}>
                <Text style={vs.activeBadgeText}>{t('Active')}</Text>
              </View>
            </TouchableOpacity>
          ) : (
            <View style={vs.noPlanCard}>
              <Ionicons name="airplane-outline" size={36} color="#ccc" />
              <Text style={vs.noPlanText}>{t('No_current_trip')}</Text>
            </View>
          )}
          {otherPlans.length > 0 && (
            <>
              <Text style={[vs.sectionLabel, { marginTop: 32 }]}>{t('Other_Trips')}</Text>
              {otherPlans.map(plan => (
                <TouchableOpacity
                  key={plan.id}
                  style={[vs.planCard, { backgroundColor: (plan.iconColor || PURPLE) + '08', borderColor: (plan.iconColor || PURPLE) + '30' }]}
                  onPress={() => handleSelectPlan(plan.id)}
                >
                  <View style={[vs.planIcon, { backgroundColor: (plan.iconColor || PURPLE) + '20' }]}>
                    {renderPlanIcon(plan, 22, plan.iconColor)}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={vs.planName} numberOfLines={1}>{plan.name}</Text>
                    <Text style={vs.planCity}>{plan.city}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={20} color="#ccc" />
                </TouchableOpacity>
              ))}
            </>
          )}
          <TouchableOpacity
            style={[vs.newPlanBtn, isVisitActive && { opacity: 0.4 }]}
            onPress={() => {
              if (isVisitActive) {
                Alert.alert(t('visit_in_progress_title'), t('visit_in_progress_message'));
                return;
              }
              navigation.navigate('WherePage');
            }}
          >
            <Ionicons name="add" size={20} color="white" />
            <Text style={vs.newPlanBtnText}>{t('Create_New_Plan')}</Text>
          </TouchableOpacity>
          {isLoadingPlans && <ActivityIndicator size="large" color={PURPLE} style={{ marginTop: 30 }} />}
        </ScrollView>
        <View style={vs.bottomBarWrap}><BottomNavigationBar activeTab="Visit" /></View>
      </View>
    );
  }

  // ═══════════════════════════════════════════════════════════════
  // TRIP-END SHARE SCREEN (all days completed)
  // ═══════════════════════════════════════════════════════════════
  if (tripEndSummary) {
    const allPins = mediaPins;
    return (
      <View style={vs.container}>
        <StatusBar barStyle="dark-content" />
        <SafeAreaView style={{ flex: 1, backgroundColor: 'white' }}>
          <View style={vs.summaryCenter}>
            <View style={vs.summaryIconCircle}>
              <Ionicons name="airplane" size={40} color={PURPLE} />
            </View>
            <Text style={vs.summaryTitle}>{t('trip_complete_heading')}</Text>
            <Text style={vs.summarySub}>
              {t('trip_complete_sub', { totalDays: tripEndSummary.totalDays })}
            </Text>
            {allPins.length > 0 && (
              <View style={vs.summaryPinsCard}>
                <Ionicons name="images-outline" size={20} color={PURPLE} />
                <Text style={vs.summaryPinsText}>
                  {t('footprints_collected', { count: allPins.length })}
                </Text>
              </View>
            )}
            {allPins.length > 0 && (
              <TouchableOpacity style={vs.shareFootprintsBtn} onPress={() => shareMediaPins(activePlan?.name || t('my_trip'), allPins)}>
                <Ionicons name="share-outline" size={18} color="white" />
                <Text style={vs.shareFootprintsBtnText}>{t('Share_Footprints')}</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity style={vs.summaryDismissBtn} onPress={dismissTripEnd}>
              <Text style={vs.summaryDismissBtnText}>{t('Done')}</Text>
            </TouchableOpacity>
          </View>
        </SafeAreaView>
        <View style={vs.bottomBarWrap}><BottomNavigationBar activeTab="Visit" /></View>
      </View>
    );
  }

  // ═══════════════════════════════════════════════════════════════
  // DAY-END SUMMARY SCREEN
  // ═══════════════════════════════════════════════════════════════
  if (dayEndSummary) {
    const dayPins = mediaPins.filter(p => p.dayIndex === dayEndSummary.dayIndex);
    const summaryDayPlaces = dayAssignments.days[dayEndSummary.dayIndex] || [];
    const dayTotal = summaryDayPlaces.length;
    const dayVisited = summaryDayPlaces.filter((p) => p.schedule_id && isPlaceVisited(p)).length;
    return (
      <View style={vs.container}>
        <StatusBar barStyle="dark-content" />
        <SafeAreaView style={{ flex: 1, backgroundColor: 'white' }}>
          <View style={vs.summaryCenter}>
            <View style={[vs.summaryIconCircle, { backgroundColor: '#E8F5E9' }]}>
              <Ionicons name="checkmark-circle" size={40} color="#388E3C" />
            </View>
            <Text style={vs.summaryTitle}>{t('Day')} {dayEndSummary.dayIndex + 1} {t('Complete')}</Text>
            <Text style={vs.summarySub}>
              {t('places_visited_count', { visited: dayVisited, total: dayTotal })}
            </Text>
            {dayPins.length > 0 && (
              <View style={vs.summaryPinsCard}>
                <Ionicons name="camera-outline" size={18} color={PURPLE} />
                <Text style={vs.summaryPinsText}>
                  {t('footprints_today', { count: dayPins.length })}
                </Text>
              </View>
            )}
            {dayPins.length > 0 && (
              <TouchableOpacity
                style={vs.shareFootprintsBtn}
                onPress={() => shareMediaPins(`${activePlan?.name || t('trip')} - ${t('Day')} ${dayEndSummary.dayIndex + 1}`, dayPins)}
              >
                <Ionicons name="share-outline" size={18} color="white" />
                <Text style={vs.shareFootprintsBtnText}>{t('Share_Today_s_Pins')}</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity style={vs.summaryDismissBtn} onPress={handleDismissDayEnd}>
              <Text style={vs.summaryDismissBtnText}>{t('Continue')}</Text>
            </TouchableOpacity>
          </View>
        </SafeAreaView>
        <View style={vs.bottomBarWrap}><BottomNavigationBar activeTab="Visit" /></View>
      </View>
    );
  }

  // ═══════════════════════════════════════════════════════════════
  // PRE-GO STATE
  // ═══════════════════════════════════════════════════════════════
  if (!isVisitActive) {
    const region = userLocation
      ? { ...userLocation, latitudeDelta: 0.015, longitudeDelta: 0.015 }
      : mapLocations.length > 0
        ? { latitude: mapLocations[0].latitude, longitude: mapLocations[0].longitude, latitudeDelta: 0.03, longitudeDelta: 0.03 }
        : { latitude: 48.8566, longitude: 2.3522, latitudeDelta: 0.05, longitudeDelta: 0.05 };

    return (
      <View style={vs.container}>
        <StatusBar barStyle="dark-content" />
        <SafeAreaView style={vs.safeHeader}>
          {/* Header: plan selector */}
          <View style={vs.headerRow}>
            <TouchableOpacity onPress={() => setShowPlanList(true)} style={vs.planSelector}>
              <Text style={vs.planSelectorText} numberOfLines={1}>{getActivePlanName()}</Text>
              <Ionicons name="chevron-down" size={14} color="#333" />
            </TouchableOpacity>
          </View>

          {/* Day selector */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={vs.dayTabsContent}>
            {dayAssignments.days.map((_, i) => {
              const done = isDayCompleted(i);
              return (
                <TouchableOpacity
                  key={i}
                  style={[vs.dayTab, selectedDayIndex === i && vs.dayTabActive, done && vs.dayTabDone]}
                  onPress={() => setSelectedDayIndex(i)}
                >
                  {done && <Ionicons name="checkmark-circle" size={14} color={selectedDayIndex === i ? 'white' : '#888'} style={{ marginRight: 4 }} />}
                  <Text style={[vs.dayTabText, selectedDayIndex === i && vs.dayTabTextActive]}>{t('Day')} {i + 1}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </SafeAreaView>

        {/* Map */}
        <View style={vs.mapContainer}>
          <MapView
            ref={mapRef}
            style={StyleSheet.absoluteFill}
            provider={PROVIDER_DEFAULT}
            initialRegion={region}
            showsUserLocation={false}
          >
            <UrlTile
              urlTemplate={TILE_SERVER_URL}
              maximumZ={19}
              flipY={false}
              shouldReplaceMapContent={true}
              tileSize={256}
              zIndex={-1}
              offlineMode={false}
              {...(Platform.OS === 'android' && {
                tileCachePath: '/OSM/',
                tileCacheMaxAge: 86400,
              })}
            />
            {userLocation && (
              <Marker coordinate={userLocation} anchor={{ x: 0.5, y: 0.5 }}>
                <View style={vs.userDot}>
                  <View style={vs.userDotInner} />
                </View>
              </Marker>
            )}
            {mapLocations.map((loc, i) => (
              <Marker key={`visit-pre-${loc.id}-${i}`} coordinate={{ latitude: loc.latitude, longitude: loc.longitude }} anchor={{ x: 0.5, y: 1 }}>
                <View style={vs.pinContainer}>
                  <View style={vs.pin}>
                    <Text style={vs.pinText}>{i + 1}</Text>
                  </View>
                  <View style={vs.pinArrow} />
                </View>
              </Marker>
            ))}
          </MapView>

          {locationError && (
            <View style={vs.locationErrorBadge}>
              <Ionicons name="warning-outline" size={14} color="#C45" />
              <Text style={vs.locationErrorText}>{locationError}</Text>
              {locationDenied && (
                <TouchableOpacity onPress={() => Linking.openSettings()} style={vs.settingsLink}>
                  <Text style={vs.settingsLinkText}>{t('Open_Settings')}</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {/* Day info overlay */}
          <View style={vs.dayInfoOverlay}>
            <Text style={vs.dayInfoText}>
              {t('places_planned', { count: dayPlaces.length })}
            </Text>
          </View>

          {/* Map attribution */}
          <View style={vs.mapAttribution}>
            <Text style={vs.mapAttributionText}>{t('map_attribution')}</Text>
          </View>
        </View>

        {/* GO Button */}
        <View style={vs.goContainer}>
          <TouchableOpacity style={vs.goButton} onPress={handleGo} activeOpacity={0.8}>
            <Text style={vs.goText}>{t('go_button')}</Text>
          </TouchableOpacity>
          <Text style={vs.goHint}>{t('Start_Day')} {selectedDayIndex + 1} {t('visit')}</Text>
        </View>

        <View style={vs.bottomBarWrap}><BottomNavigationBar activeTab="Visit" /></View>
      </View>
    );
  }

  // ═══════════════════════════════════════════════════════════════
  // POST-GO (ACTIVE) STATE
  // ═══════════════════════════════════════════════════════════════
  const visitedCount = dayPlaces.filter((p) => p.schedule_id && isPlaceVisited(p)).length;
  const allVisited = dayPlaces.length > 0 && visitedCount === dayPlaces.length;

  return (
    <View style={vs.container}>
      <StatusBar barStyle="dark-content" />

      {/* Full-screen map */}
      <MapView
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        provider={PROVIDER_DEFAULT}
        showsUserLocation={false}
      >
        <UrlTile
          urlTemplate={TILE_SERVER_URL}
          maximumZ={19}
          flipY={false}
          shouldReplaceMapContent={true}
          tileSize={256}
          zIndex={-1}
          offlineMode={false}
          {...(Platform.OS === 'android' && {
            tileCachePath: '/OSM/',
            tileCacheMaxAge: 86400,
          })}
        />
        {userLocation && (
          <Marker coordinate={userLocation} anchor={{ x: 0.5, y: 0.5 }}>
            <View style={vs.userDot}>
              <View style={vs.userDotInner} />
            </View>
          </Marker>
        )}
        {mapLocations.map((loc, i) => {
          const isVisited = isPlaceVisited(dayPlaces[i]);
          return (
            <Marker key={`visit-active-${loc.id}-${i}`} coordinate={{ latitude: loc.latitude, longitude: loc.longitude }} anchor={{ x: 0.5, y: 1 }}>
              <View style={vs.pinContainer}>
                <View style={[vs.pin, isVisited && vs.pinVisited]}>
                  {isVisited ? <Ionicons name="checkmark" size={14} color="white" /> : <Text style={vs.pinText}>{i + 1}</Text>}
                </View>
                <View style={[vs.pinArrow, isVisited && vs.pinArrowVisited]} />
              </View>
            </Marker>
          );
        })}
        {/* Route polyline */}
        {routeCoordinates.length > 0 && (
          <Polyline coordinates={routeCoordinates} strokeColor={PURPLE} strokeWidth={4} />
        )}
        {/* Nearby POI markers (radar) */}
        {activeBottomTab === 'route' && nearbyPOIs.map(poi => (
          <Marker key={`poi-${poi.id}`} coordinate={{ latitude: poi.latitude, longitude: poi.longitude }} anchor={{ x: 0.5, y: 0.5 }}>
            <View style={vs.poiDot}>
              <Ionicons name="sparkles" size={10} color={PURPLE} />
            </View>
          </Marker>
        ))}
        {/* Media pin markers */}
        {mediaPins.filter(p => p.location).map(pin => (
          <Marker key={pin.id} coordinate={pin.location} anchor={{ x: 0.5, y: 0.5 }}>
            <View style={vs.mediaPinMarker}>
              <Ionicons name={pin.photo ? 'camera' : 'chatbubble'} size={12} color="white" />
            </View>
          </Marker>
        ))}
      </MapView>

      {/* Map attribution */}
      <View style={vs.mapAttributionActive}>
        <Text style={vs.mapAttributionText}>{t('map_attribution')}</Text>
      </View>

      {/* Top bar overlay */}
      <SafeAreaView style={vs.activeTopBar} pointerEvents="box-none">
        <View style={vs.activeTopRow}>
          <View style={vs.activeTimeBadge}>
            <Ionicons name="time-outline" size={14} color={PURPLE} />
            <Text style={vs.activeTimeText}>{formatElapsed(elapsedTime)}</Text>
          </View>
          <Text style={vs.activeDayLabel}>{t('Day')} {activeDayIndex + 1}</Text>
          <View style={vs.activeCountBadge}>
            <Text style={vs.activeCountText}>{visitedCount}/{dayPlaces.length}</Text>
          </View>
        </View>
      </SafeAreaView>

      {/* Bottom sliding panel */}
      <Animated.View style={[vs.bottomSheet, { height: sheetAnim }]}>
        {/* Drag handle */}
        <View style={vs.sheetHandle} {...sheetPanResponder.panHandlers}>
          <View style={vs.sheetHandleBar} />
        </View>

        {/* Route / Places tab switcher */}
        <View style={vs.sheetTabRow}>
          <TouchableOpacity
            style={[vs.sheetTab, activeBottomTab === 'route' && vs.sheetTabActive]}
            onPress={() => setActiveBottomTab('route')}
          >
            <Ionicons name="git-branch-outline" size={16} color={activeBottomTab === 'route' ? PURPLE : '#888'} />
            <Text style={[vs.sheetTabText, activeBottomTab === 'route' && vs.sheetTabTextActive]}>{t('tab_route')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[vs.sheetTab, activeBottomTab === 'places' && vs.sheetTabActive]}
            onPress={() => setActiveBottomTab('places')}
          >
            <Ionicons name="location-outline" size={16} color={activeBottomTab === 'places' ? PURPLE : '#888'} />
            <Text style={[vs.sheetTabText, activeBottomTab === 'places' && vs.sheetTabTextActive]}>{t('tab_places')}</Text>
          </TouchableOpacity>
        </View>

        <ScrollView style={vs.sheetScroll} contentContainerStyle={{ paddingBottom: 140 }} showsVerticalScrollIndicator={false} nestedScrollEnabled>

          {/* ROUTE TAB */}
          {activeBottomTab === 'route' && (
            <View>
              {/* All places in order */}
              {dayPlaces.map((place, i) => {
                const isVisited = isPlaceVisited(place);
                const dwellText = formatDwell(place.dwell_minutes);
                const isNext = i === currentPlaceIndex;
                return (
                  <TouchableOpacity
                    key={`${place.id}-${i}`}
                    activeOpacity={isNext && !isVisited ? 0.7 : 1}
                    onPress={() => {
                      if (isNext && !isVisited) {
                        Alert.alert(
                          t('complete_visit_title'),
                          t('complete_visit_confirm', { name: place.name || place.title || t('this_place') }),
                          [
                            { text: t('cancel'), style: 'cancel' },
                            { text: t('complete'), onPress: () => handleMarkVisited(place.schedule_id) },
                          ]
                        );
                      }
                    }}
                  >
                    <View style={[vs.placeRow, isVisited && vs.placeRowVisited, isNext && vs.placeRowNext]}>
                      <View style={[vs.placeIndex, isVisited ? vs.placeIndexVisited : isNext ? vs.placeIndexNext : null]}>
                        {isVisited ? <Ionicons name="checkmark" size={14} color="white" /> : <Text style={[vs.placeIndexText, isNext && { color: 'white' }]}>{i + 1}</Text>}
                      </View>
                      <View style={vs.placeInfo}>
                        <Text style={[vs.placeName, isVisited && vs.placeNameVisited]} numberOfLines={1}>
                          {place.name || place.title || t('place_fallback')}
                        </Text>
                        <Text style={vs.placeSub} numberOfLines={1}>
                          {isNext && !isVisited ? t('tap_to_mark_visited') : (place.category || place.displayCategory || t('point_of_interest'))}
                        </Text>
                      </View>
                      {dwellText && (
                        <View style={vs.dwellBadge}>
                          <Ionicons name="time-outline" size={12} color="#666" />
                          <Text style={vs.dwellText}>{dwellText}</Text>
                        </View>
                      )}
                      {isNext && !isVisited ? (
                        <View style={vs.tapCompleteBadge}>
                          <Ionicons name="checkmark-circle" size={22} color="white" />
                        </View>
                      ) : place.lat && place.lon && !isVisited ? (
                        <TouchableOpacity style={vs.miniNavBtn} onPress={() => openNavigation(place.lat, place.lon)}>
                          <Ionicons name="navigate-outline" size={16} color={PURPLE} />
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  </TouchableOpacity>
                );
              })}

              {/* Nearby treasure POIs */}
              {nearbyPOIs.length > 0 && (
                <View style={vs.poiSection}>
                  <View style={vs.poiHeader}>
                    <Ionicons name="sparkles" size={16} color={PURPLE} />
                    <Text style={vs.poiHeaderText}>{t('nearby_discoveries')}</Text>
                  </View>
                  {nearbyPOIs.slice(0, 5).map(poi => (
                    <TouchableOpacity
                      key={poi.id}
                      style={vs.poiRow}
                      onPress={() => openNavigation(poi.latitude, poi.longitude)}
                    >
                      <View style={vs.poiIcon}>
                        <Ionicons name="diamond-outline" size={14} color={PURPLE} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={vs.poiName} numberOfLines={1}>{poi.name}</Text>
                        <Text style={vs.poiType}>{poi.type}</Text>
                      </View>
                      <Ionicons name="navigate-outline" size={16} color="#ccc" />
                    </TouchableOpacity>
                  ))}
                </View>
              )}

              {/* Controls */}
              <View style={vs.controlsContainer}>
                {allVisited ? (
                  <TouchableOpacity style={vs.endDayBtn} onPress={handleEnd}>
                    <Ionicons name="flag" size={20} color="white" />
                    <Text style={vs.endDayBtnText}>{t('End_Day')} {activeDayIndex + 1}</Text>
                  </TouchableOpacity>
                ) : isPaused ? (
                  <>
                    <TouchableOpacity style={vs.resumeBtn} onPress={resumeVisit}>
                      <Ionicons name="play" size={20} color="white" />
                      <Text style={vs.resumeBtnText}>{t('Continue')}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={vs.endBtn} onLongPress={handleEnd} delayLongPress={800} activeOpacity={0.6}>
                      <Ionicons name="stop-circle-outline" size={20} color="#C45" />
                      <Text style={vs.endBtnText}>{t('Long_press_to_end_early')}</Text>
                    </TouchableOpacity>
                  </>
                ) : (
                  <TouchableOpacity style={vs.pauseBtn} onPress={pauseVisit}>
                    <Ionicons name="pause" size={20} color="#333" />
                    <Text style={vs.pauseBtnText}>{t('Pause')}</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          )}

          {/* PLACES TAB */}
          {activeBottomTab === 'places' && (
            <View>
              {/* Current place hero card */}
              {currentPlace && (
                <View style={vs.heroCard}>
                  {getPlaceImage(currentPlace) && (
                    <Image source={getPlaceImage(currentPlace)} style={vs.heroImage} />
                  )}
                  <View style={vs.heroOverlay}>
                    <View style={vs.heroBadge}>
                      <Text style={vs.heroBadgeText}>{t('now_visiting')}</Text>
                    </View>
                    <Text style={vs.heroName}>{currentPlace.name || currentPlace.title || t('place_fallback')}</Text>
                    <Text style={vs.heroCategory}>
                      {currentPlace.category || currentPlace.displayCategory || t('point_of_interest')}
                    </Text>
                    {currentPlaceDetails?.rating && (
                      <View style={vs.heroRatingRow}>
                        <Ionicons name="star" size={14} color="#FFB800" />
                        <Text style={vs.heroRating}>{currentPlaceDetails.rating}</Text>
                      </View>
                    )}
                    {formatDwell(currentPlace.dwell_minutes) && (
                      <View style={vs.heroDwellRow}>
                        <Ionicons name="time-outline" size={14} color="white" />
                        <Text style={vs.heroDwellText}>{formatDwell(currentPlace.dwell_minutes)} {t('planned')}</Text>
                      </View>
                    )}
                  </View>
                  {/* Drop Pin button on hero */}
                  <TouchableOpacity style={vs.heroDropPinBtn} onPress={handleAddMediaPin}>
                    <Ionicons name="camera-outline" size={18} color="white" />
                    <Text style={vs.heroNavText}>Drop Pin</Text>
                  </TouchableOpacity>
                  {/* Navigate button on hero */}
                  <TouchableOpacity style={vs.heroNavBtn} onPress={navigateToCurrentPlace}>
                    <Ionicons name="navigate" size={18} color="white" />
                    <Text style={vs.heroNavText}>{t('navigate')}</Text>
                  </TouchableOpacity>
                </View>
              )}

              {/* Quick actions row */}
              <View style={vs.quickRow}>
                <TouchableOpacity style={vs.quickBtn} onPress={() => quickSearch('restroom')}>
                  <View style={[vs.quickIcon, { backgroundColor: '#E8F5E9' }]}>
                    <Ionicons name="water-outline" size={18} color="#388E3C" />
                  </View>
                  <Text style={vs.quickLabel}>{t('quick_restroom')}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={vs.quickBtn} onPress={() => quickSearch('convenience')}>
                  <View style={[vs.quickIcon, { backgroundColor: '#FFF3E0' }]}>
                    <Ionicons name="storefront-outline" size={18} color="#E65100" />
                  </View>
                  <Text style={vs.quickLabel}>{t('quick_store')}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={vs.quickBtn} onPress={() => quickSearch('rest_area')}>
                  <View style={[vs.quickIcon, { backgroundColor: '#E3F2FD' }]}>
                    <Ionicons name="leaf-outline" size={18} color="#1565C0" />
                  </View>
                  <Text style={vs.quickLabel}>{t('quick_rest_area')}</Text>
                </TouchableOpacity>
              </View>

              {/* Upcoming places */}
              {dayPlaces.length > 1 && (
                <View style={vs.upcomingSection}>
                  <Text style={vs.upcomingTitle}>{t('Upcoming')}</Text>
                  {dayPlaces.filter((_, i) => i > currentPlaceIndex).map((place, i) => {
                    const dwellText = formatDwell(place.dwell_minutes);
                    return (
                      <View key={`up-${place.id}-${i}`} style={vs.upcomingRow}>
                        <View style={vs.upcomingDot} />
                        <View style={{ flex: 1 }}>
                          <Text style={vs.upcomingName} numberOfLines={1}>{place.name || place.title || t('place_fallback')}</Text>
                          <Text style={vs.upcomingSub}>{place.category || place.displayCategory || ''}</Text>
                        </View>
                        {dwellText && <Text style={vs.upcomingDwell}>{dwellText}</Text>}
                      </View>
                    );
                  })}
                </View>
              )}

              {/* Media pins list */}
              {mediaPins.length > 0 && (
                <View style={vs.mediaPinsSection}>
                  <Text style={vs.mediaPinsTitle}>{t('Your_Footprints')}</Text>
                  {mediaPins.map(pin => (
                    <View key={pin.id} style={vs.mediaPinCard}>
                      {pin.photo && <Image source={{ uri: pin.photo }} style={vs.mediaPinPhoto} />}
                      <View style={{ flex: 1 }}>
                        {pin.mood ? <Text style={vs.mediaPinMood}>{pin.mood}</Text> : null}
                        <Text style={vs.mediaPinNote} numberOfLines={2}>{pin.note || t('photo_fallback')}</Text>
                        <Text style={vs.mediaPinTime}>
                          {pin.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </Text>
                      </View>
                    </View>
                  ))}
                </View>
              )}

              {/* Controls */}
              <View style={vs.controlsContainer}>
                {allVisited ? (
                  <TouchableOpacity style={vs.endDayBtn} onPress={handleEnd}>
                    <Ionicons name="flag" size={20} color="white" />
                    <Text style={vs.endDayBtnText}>{t('End_Day')} {activeDayIndex + 1}</Text>
                  </TouchableOpacity>
                ) : isPaused ? (
                  <>
                    <TouchableOpacity style={vs.resumeBtn} onPress={resumeVisit}>
                      <Ionicons name="play" size={20} color="white" />
                      <Text style={vs.resumeBtnText}>{t('Continue')}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={vs.endBtn} onLongPress={handleEnd} delayLongPress={800} activeOpacity={0.6}>
                      <Ionicons name="stop-circle-outline" size={20} color="#C45" />
                      <Text style={vs.endBtnText}>{t('Long_press_to_end_early')}</Text>
                    </TouchableOpacity>
                  </>
                ) : (
                  <TouchableOpacity style={vs.pauseBtn} onPress={pauseVisit}>
                    <Ionicons name="pause" size={20} color="#333" />
                    <Text style={vs.pauseBtnText}>{t('Pause')}</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          )}
        </ScrollView>
      </Animated.View>

      {/* Media pin FAB (Places tab only) */}
      {activeBottomTab === 'places' && (
        <TouchableOpacity style={vs.mediaFab} onPress={handleAddMediaPin} activeOpacity={0.85}>
          <Ionicons name="camera-outline" size={20} color="white" />
          <Text style={vs.mediaFabText}>{t('Drop_Pin')}</Text>
        </TouchableOpacity>
      )}

      {/* Media Pin Modal */}
      <Modal visible={showMediaModal} transparent animationType="slide">
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
          <TouchableOpacity style={vs.modalOverlay} activeOpacity={1} onPress={() => setShowMediaModal(false)}>
            <TouchableOpacity activeOpacity={1} style={vs.mediaModalCard} onPress={e => e.stopPropagation()}>
              <View style={vs.modalDragHandle} />
              <Text style={vs.mediaModalTitle}>{t('Drop_a_Pin')}</Text>
              <Text style={vs.mediaModalSub}>{t('Capture_this_moment')}</Text>

              {/* Photo */}
              <View style={vs.mediaPhotoRow}>
                {mediaPhoto ? (
                  <TouchableOpacity onPress={handleTakePhoto}>
                    <Image source={{ uri: mediaPhoto }} style={vs.mediaPhotoPreview} />
                  </TouchableOpacity>
                ) : (
                  <View style={vs.mediaPhotoActions}>
                    <TouchableOpacity style={vs.mediaPhotoBtn} onPress={handleTakePhoto}>
                      <Ionicons name="camera-outline" size={24} color={PURPLE} />
                      <Text style={vs.mediaPhotoBtnText}>{t('camera')}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={vs.mediaPhotoBtn} onPress={handlePickPhoto}>
                      <Ionicons name="images-outline" size={24} color={PURPLE} />
                      <Text style={vs.mediaPhotoBtnText}>{t('gallery')}</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>

              {/* Mood */}
              <Text style={vs.mediaLabel}>{t('mood_label')}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={vs.moodRow}>
                {moods.map(m => (
                  <TouchableOpacity
                    key={m}
                    style={[vs.moodBtn, mediaMood === m && vs.moodBtnActive]}
                    onPress={() => setMediaMood(mediaMood === m ? '' : m)}
                  >
                    <Text style={vs.moodEmoji}>{m}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              {/* Note */}
              <Text style={vs.mediaLabel}>{t('note_label')}</Text>
              <TextInput
                style={vs.mediaInput}
                placeholder={t('note_placeholder')}
                placeholderTextColor="#bbb"
                multiline
                value={mediaNoteText}
                onChangeText={setMediaNoteText}
                maxLength={200}
              />

              <TouchableOpacity style={vs.mediaSaveBtn} onPress={handleSaveMediaPin}>
                <Ionicons name="pin-outline" size={18} color="white" />
                <Text style={vs.mediaSaveBtnText}>{t('Pin_It')}</Text>
              </TouchableOpacity>
            </TouchableOpacity>
          </TouchableOpacity>
        </KeyboardAvoidingView>
      </Modal>

      <View style={vs.bottomBarWrap}><BottomNavigationBar activeTab="Visit" /></View>
    </View>
  );
};

// ── Styles ──
const vs = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  bottomBarWrap: { position: 'absolute', bottom: 0, left: 0, right: 0, zIndex: 9999, elevation: 20 },

  // Plan list
  planListHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 32, paddingVertical: 16 },
  planListTitle: { fontSize: 18, fontWeight: '700', color: '#333', textAlign: 'center', flex: 1 },
  closeBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#F0F0F0', alignItems: 'center', justifyContent: 'center' },
  sectionLabel: { fontSize: 20, fontWeight: '700', color: '#333', marginBottom: 14 },
  planCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'white', borderRadius: 16, paddingVertical: 16, paddingHorizontal: 16, marginBottom: 12, borderWidth: 1, borderColor: '#F0F0F0' },
  planCardActive: { borderWidth: 2, borderColor: '#333' },
  planIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginRight: 14 },
  planName: { fontSize: 16, fontWeight: '600', color: '#333' },
  planCity: { fontSize: 13, color: '#888', marginTop: 4 },
  noPlanCard: { backgroundColor: 'white', borderRadius: 16, padding: 28, alignItems: 'center', borderWidth: 1, borderColor: '#E0E0E0', borderStyle: 'dashed' },
  noPlanText: { fontSize: 15, color: '#999', marginTop: 10, marginBottom: 8 },
  activeBadge: { backgroundColor: '#F5F5F5', paddingVertical: 4, paddingHorizontal: 10, borderRadius: 12 },
  activeBadgeText: { fontSize: 11, fontWeight: '700', color: '#333' },
  newPlanBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#333', borderRadius: 16, paddingVertical: 16, marginTop: 24 },
  newPlanBtnText: { fontSize: 15, fontWeight: '700', color: 'white' },

  // Pre-GO header
  safeHeader: { backgroundColor: 'white', borderBottomWidth: 1, borderBottomColor: '#F0F0F0', zIndex: 10 },
  headerRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 24, paddingTop: Platform.OS === 'ios' ? 8 : 16, paddingBottom: 12 },
  planSelector: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#F5F5F5', paddingVertical: 8, paddingHorizontal: 16, borderRadius: 20, maxWidth: '75%' },
  planSelectorText: { fontSize: 15, fontWeight: '700', color: '#333', marginRight: 4 },

  // Day tabs
  dayTabsContent: { paddingHorizontal: 24, paddingBottom: 14, gap: 8 },
  dayTab: { paddingVertical: 8, paddingHorizontal: 20, borderRadius: 20, backgroundColor: '#F5F5F5' },
  dayTabActive: { backgroundColor: PURPLE },
  dayTabText: { fontSize: 14, fontWeight: '700', color: '#888' },
  dayTabTextActive: { color: 'white' },

  // Map container (pre-GO)
  mapContainer: { flex: 1, marginHorizontal: 20, marginTop: 12, borderRadius: 20, overflow: 'hidden', backgroundColor: '#F0F0F0' },
  locationErrorBadge: { position: 'absolute', top: 12, left: 12, right: 12, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(255,255,255,0.95)', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 12 },
  locationErrorText: { fontSize: 12, color: '#C45', fontWeight: '600' },
  dayInfoOverlay: { position: 'absolute', bottom: 16, left: 16, backgroundColor: 'rgba(255,255,255,0.95)', paddingVertical: 6, paddingHorizontal: 14, borderRadius: 14 },
  dayInfoText: { fontSize: 13, fontWeight: '700', color: '#333' },

  // Map attribution
  mapAttribution: { position: 'absolute', bottom: 8, right: 8, backgroundColor: 'rgba(255,255,255,0.9)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 4 },
  mapAttributionActive: { position: 'absolute', bottom: BOTTOM_SHEET_MIN + 8, right: 10, backgroundColor: 'rgba(255,255,255,0.9)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 4, zIndex: 10 },
  mapAttributionText: { fontSize: 10, color: '#666', fontWeight: '500' },

  // Location permission
  settingsLink: { marginLeft: 'auto', backgroundColor: PURPLE, paddingVertical: 4, paddingHorizontal: 10, borderRadius: 8 },
  settingsLinkText: { fontSize: 11, fontWeight: '700', color: 'white' },

  // User dot
  userDot: { width: 24, height: 24, borderRadius: 12, backgroundColor: PURPLE + '30', alignItems: 'center', justifyContent: 'center' },
  userDotInner: { width: 12, height: 12, borderRadius: 6, backgroundColor: PURPLE, borderWidth: 2, borderColor: 'white' },

  // Map pins
  pinContainer: { alignItems: 'center' },
  pin: { width: 28, height: 28, borderRadius: 14, backgroundColor: PURPLE, alignItems: 'center', justifyContent: 'center' },
  pinVisited: { backgroundColor: '#BBB' },
  pinText: { color: 'white', fontSize: 12, fontWeight: '800' },
  pinArrow: { width: 0, height: 0, borderLeftWidth: 6, borderRightWidth: 6, borderTopWidth: 8, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderTopColor: PURPLE, marginTop: -1 },
  pinArrowVisited: { borderTopColor: '#BBB' },

  // POI dots (radar)
  poiDot: { width: 22, height: 22, borderRadius: 11, backgroundColor: PURPLE_BG, borderWidth: 1.5, borderColor: PURPLE_LIGHT, alignItems: 'center', justifyContent: 'center' },

  // Media pin marker
  mediaPinMarker: { width: 24, height: 24, borderRadius: 12, backgroundColor: PURPLE, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: 'white' },

  // GO button
  goContainer: { alignItems: 'center', paddingVertical: 20, paddingBottom: Platform.OS === 'ios' ? 100 : 90, backgroundColor: 'white' },
  goButton: { width: 80, height: 80, borderRadius: 40, backgroundColor: PURPLE, alignItems: 'center', justifyContent: 'center', shadowColor: PURPLE, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.35, shadowRadius: 12, elevation: 8 },
  goText: { color: 'white', fontSize: 24, fontWeight: '900', letterSpacing: 2 },
  goHint: { fontSize: 13, color: '#888', fontWeight: '600', marginTop: 10 },

  // Active top bar
  activeTopBar: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 20 },
  activeTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: Platform.OS === 'ios' ? 8 : 16, paddingBottom: 8 },
  activeTimeBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(255,255,255,0.95)', paddingVertical: 6, paddingHorizontal: 12, borderRadius: 16 },
  activeTimeText: { fontSize: 14, fontWeight: '700', color: PURPLE },
  activeDayLabel: { fontSize: 16, fontWeight: '800', color: '#333', backgroundColor: 'rgba(255,255,255,0.95)', paddingVertical: 6, paddingHorizontal: 14, borderRadius: 16 },
  activeCountBadge: { backgroundColor: 'rgba(255,255,255,0.95)', paddingVertical: 6, paddingHorizontal: 12, borderRadius: 16 },
  activeCountText: { fontSize: 14, fontWeight: '700', color: '#333' },

  // Bottom sheet
  bottomSheet: { position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: 'white', borderTopLeftRadius: 24, borderTopRightRadius: 24, shadowColor: '#000', shadowOffset: { width: 0, height: -4 }, shadowOpacity: 0.1, shadowRadius: 12, elevation: 12, zIndex: 15 },
  sheetHandle: { height: 28, alignItems: 'center', justifyContent: 'center' },
  sheetHandleBar: { width: 40, height: 4, borderRadius: 2, backgroundColor: '#DDD' },
  sheetScroll: { flex: 1, paddingHorizontal: 24 },

  // Sheet tabs
  sheetTabRow: { flexDirection: 'row', marginHorizontal: 24, backgroundColor: '#F5F5F5', borderRadius: 16, padding: 3, marginBottom: 12 },
  sheetTab: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 8, borderRadius: 13 },
  sheetTabActive: { backgroundColor: 'white', shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 2, elevation: 1 },
  sheetTabText: { fontSize: 14, fontWeight: '600', color: '#888' },
  sheetTabTextActive: { color: PURPLE, fontWeight: '700' },

  // Place rows (route tab)
  placeRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#F5F5F5' },
  placeRowVisited: { opacity: 0.45 },
  placeRowNext: { backgroundColor: PURPLE_BG, marginHorizontal: -12, paddingHorizontal: 12, borderRadius: 14, borderBottomWidth: 0 },
  placeIndex: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#F0F0F0', alignItems: 'center', justifyContent: 'center', marginRight: 14 },
  placeIndexVisited: { backgroundColor: '#BBB' },
  placeIndexNext: { backgroundColor: PURPLE },
  placeIndexText: { color: '#666', fontSize: 12, fontWeight: '800' },
  placeInfo: { flex: 1, marginRight: 8 },
  placeName: { fontSize: 15, fontWeight: '700', color: '#333' },
  placeNameVisited: { textDecorationLine: 'line-through', color: '#888' },
  placeSub: { fontSize: 12, color: '#888', marginTop: 2 },
  dwellBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#F5F5F5', paddingVertical: 4, paddingHorizontal: 10, borderRadius: 12, marginRight: 8 },
  dwellText: { fontSize: 12, fontWeight: '700', color: '#666' },
  miniNavBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: PURPLE_BG, alignItems: 'center', justifyContent: 'center' },

  // Nearby POI section
  poiSection: { marginTop: 20, paddingTop: 16, borderTopWidth: 1, borderTopColor: '#F0F0F0' },
  poiHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12 },
  poiHeaderText: { fontSize: 15, fontWeight: '700', color: '#333' },
  poiRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, gap: 10 },
  poiIcon: { width: 30, height: 30, borderRadius: 15, backgroundColor: PURPLE_BG, alignItems: 'center', justifyContent: 'center' },
  poiName: { fontSize: 14, fontWeight: '600', color: '#333' },
  poiType: { fontSize: 12, color: '#888', marginTop: 1 },

  // Hero card (places tab)
  heroCard: { borderRadius: 20, overflow: 'hidden', backgroundColor: '#333', marginBottom: 16, height: 200 },
  heroImage: { width: '100%', height: '100%', position: 'absolute' },
  heroOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', padding: 20, justifyContent: 'flex-end' },
  heroBadge: { alignSelf: 'flex-start', backgroundColor: PURPLE, paddingVertical: 3, paddingHorizontal: 10, borderRadius: 10, marginBottom: 8 },
  heroBadgeText: { color: 'white', fontSize: 11, fontWeight: '700' },
  heroName: { color: 'white', fontSize: 22, fontWeight: '800', marginBottom: 4 },
  heroCategory: { color: 'rgba(255,255,255,0.8)', fontSize: 14, fontWeight: '600' },
  heroRatingRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 6 },
  heroRating: { color: 'white', fontSize: 14, fontWeight: '700' },
  heroDwellRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  heroDwellText: { color: 'rgba(255,255,255,0.85)', fontSize: 13, fontWeight: '600' },
  heroNavBtn: { position: 'absolute', bottom: 16, right: 16, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: PURPLE, paddingVertical: 8, paddingHorizontal: 16, borderRadius: 20 },
  heroDropPinBtn: { position: 'absolute', bottom: 60, right: 16, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(0,0,0,0.45)', paddingVertical: 8, paddingHorizontal: 16, borderRadius: 20 },
  heroNavText: { color: 'white', fontSize: 13, fontWeight: '700' },

  // Quick actions
  quickRow: { flexDirection: 'row', justifyContent: 'space-around', marginBottom: 20 },
  quickBtn: { alignItems: 'center', gap: 6 },
  quickIcon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  quickLabel: { fontSize: 12, fontWeight: '600', color: '#555' },

  // Upcoming places
  upcomingSection: { marginTop: 4 },
  upcomingTitle: { fontSize: 15, fontWeight: '700', color: '#333', marginBottom: 12 },
  upcomingRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, gap: 12, borderBottomWidth: 1, borderBottomColor: '#F5F5F5' },
  upcomingDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: PURPLE_LIGHT },
  upcomingName: { fontSize: 14, fontWeight: '600', color: '#333' },
  upcomingSub: { fontSize: 12, color: '#888', marginTop: 1 },
  upcomingDwell: { fontSize: 12, fontWeight: '700', color: '#888' },

  // Media pins section
  mediaPinsSection: { marginTop: 20, paddingTop: 16, borderTopWidth: 1, borderTopColor: '#F0F0F0' },
  mediaPinsTitle: { fontSize: 15, fontWeight: '700', color: '#333', marginBottom: 12 },
  mediaPinCard: { flexDirection: 'row', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#F5F5F5' },
  mediaPinPhoto: { width: 56, height: 56, borderRadius: 12, backgroundColor: '#F0F0F0' },
  mediaPinMood: { fontSize: 18, marginBottom: 2 },
  mediaPinNote: { fontSize: 14, fontWeight: '500', color: '#333' },
  mediaPinTime: { fontSize: 12, color: '#888', marginTop: 3 },

  // Media FAB
  mediaFab: { position: 'absolute', right: 20, bottom: BOTTOM_SHEET_MIN + 8, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: PURPLE, paddingVertical: 12, paddingHorizontal: 18, borderRadius: 24, zIndex: 16, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.2, shadowRadius: 6, elevation: 6 },
  mediaFabText: { fontSize: 13, fontWeight: '700', color: 'white' },

  // Media modal
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalDragHandle: { width: 40, height: 4, backgroundColor: '#e0e0e0', borderRadius: 2, alignSelf: 'center', marginBottom: 16 },
  mediaModalCard: { backgroundColor: 'white', borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 24, paddingTop: 12, paddingBottom: Platform.OS === 'ios' ? 40 : 24 },
  mediaModalTitle: { fontSize: 20, fontWeight: '800', color: '#333' },
  mediaModalSub: { fontSize: 14, color: '#888', marginTop: 2, marginBottom: 16 },
  mediaPhotoRow: { marginBottom: 16 },
  mediaPhotoActions: { flexDirection: 'row', gap: 12 },
  mediaPhotoBtn: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 20, backgroundColor: PURPLE_BG, borderRadius: 16, borderWidth: 1, borderColor: PURPLE + '30' },
  mediaPhotoBtnText: { fontSize: 13, fontWeight: '600', color: PURPLE },
  mediaPhotoPreview: { width: '100%', height: 160, borderRadius: 16, backgroundColor: '#F0F0F0' },
  mediaLabel: { fontSize: 13, fontWeight: '700', color: '#555', marginBottom: 8 },
  moodRow: { marginBottom: 16 },
  moodBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#F5F5F5', alignItems: 'center', justifyContent: 'center', marginRight: 8 },
  moodBtnActive: { backgroundColor: PURPLE_BG, borderWidth: 2, borderColor: PURPLE },
  moodEmoji: { fontSize: 20 },
  mediaInput: { backgroundColor: '#F5F5F5', borderRadius: 14, padding: 14, fontSize: 15, color: '#333', minHeight: 60, textAlignVertical: 'top', marginBottom: 16 },
  mediaSaveBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: PURPLE, paddingVertical: 16, borderRadius: 16 },
  mediaSaveBtnText: { fontSize: 16, fontWeight: '700', color: 'white' },

  // Controls
  controlsContainer: { marginTop: 24, gap: 12, paddingBottom: 20 },
  pauseBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#F5F5F5', paddingVertical: 16, borderRadius: 16 },
  pauseBtnText: { fontSize: 15, fontWeight: '700', color: '#333' },
  resumeBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: PURPLE, paddingVertical: 16, borderRadius: 16 },
  resumeBtnText: { fontSize: 15, fontWeight: '700', color: 'white' },
  endBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#FFF0F0', paddingVertical: 16, borderRadius: 16, borderWidth: 1, borderColor: '#FFD0D0' },
  endBtnText: { fontSize: 14, fontWeight: '700', color: '#C45' },

  // End day button (shown when all places visited)
  endDayBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: PURPLE, paddingVertical: 14, borderRadius: 16, marginTop: 8 },
  endDayBtnText: { fontSize: 15, fontWeight: '700', color: 'white' },

  // Tap-to-complete badge on current place card
  tapCompleteBadge: { width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.25)', alignItems: 'center', justifyContent: 'center' },

  // Day tab completed badge
  dayTabDone: { flexDirection: 'row', alignItems: 'center' },

  // Summary screens (day-end + trip-end)
  summaryCenter: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 40, paddingBottom: 80 },
  summaryIconCircle: { width: 80, height: 80, borderRadius: 40, backgroundColor: PURPLE_BG, alignItems: 'center', justifyContent: 'center', marginBottom: 20 },
  summaryTitle: { fontSize: 26, fontWeight: '800', color: '#333', marginBottom: 8 },
  summarySub: { fontSize: 16, color: '#888', fontWeight: '600', textAlign: 'center', marginBottom: 20 },
  summaryPinsCard: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: PURPLE_BG, paddingVertical: 10, paddingHorizontal: 20, borderRadius: 16, marginBottom: 20 },
  summaryPinsText: { fontSize: 14, fontWeight: '700', color: '#333' },
  shareFootprintsBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: PURPLE, paddingVertical: 14, paddingHorizontal: 32, borderRadius: 16, marginBottom: 12, width: '100%' },
  shareFootprintsBtnText: { fontSize: 15, fontWeight: '700', color: 'white' },
  summaryDismissBtn: { paddingVertical: 14, paddingHorizontal: 32, borderRadius: 16, backgroundColor: '#F5F5F5', width: '100%', alignItems: 'center' },
  summaryDismissBtnText: { fontSize: 15, fontWeight: '700', color: '#333' },
});

export default VisitScreen;