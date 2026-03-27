/**
 * Visit screen - Keep-style trip tracking with GO button
 * Pre-GO: Day selector, map with user location, GO button
 * Post-GO: Route map, slidable bottom panel with places/dwell times, pause/end controls
 */

import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView, SafeAreaView,
  Dimensions, StatusBar, Animated, PanResponder, Platform, Alert, ActivityIndicator,
} from 'react-native';
import MapView, { Marker, Polyline, UrlTile, PROVIDER_DEFAULT } from 'react-native-maps';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { useNavigation } from '@react-navigation/native';
import { renderPlanIcon } from '../utils/renderPlanIcon';
import BottomNavigationBar from '../components/BottomNavigationBar';
import { useTripContext } from '../contexts/TripContext';
import { usePlaces } from '../contexts/PlacesContext';
import { useVisit } from '../contexts/VisitContext';
import { FontFamily } from '../GlobalStyles';
import { resolveImageUrl } from '../utils/imageUtils';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const TILE_SERVER_URL = Constants.expoConfig?.extra?.tileServerUrl ||
  'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

const BOTTOM_SHEET_MIN = 180;
const BOTTOM_SHEET_MID = SCREEN_HEIGHT * 0.45;
const BOTTOM_SHEET_MAX = SCREEN_HEIGHT * 0.82;

const formatDwell = (minutes) => {
  if (!minutes) return null;
  if (minutes < 60) return `${minutes}min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h}h` : `${h}h${m}m`;
};

const VisitScreen = () => {
  const navigation = useNavigation();
  const {
    dayAssignments, activePlan, currentCity, getActivePlanName,
    savedPlans, switchToPlan, fetchPlanDetails, loadPlanSchedule,
    fetchUserPlans, isLoadingPlans,
  } = useTripContext();
  const { getPlace, fetchPlaceDetails } = usePlaces();
  const {
    isVisitActive, activeDayIndex, isPaused, visitStartTime,
    visitedPlaceIds, startVisit, pauseVisit, resumeVisit, endVisit,
    markPlaceVisited, setActiveDayIndex,
  } = useVisit();

  const [selectedDayIndex, setSelectedDayIndex] = useState(0);
  const [userLocation, setUserLocation] = useState(null);
  const [locationError, setLocationError] = useState(null);
  const [showPlanList, setShowPlanList] = useState(false);
  const [routeCoordinates, setRouteCoordinates] = useState([]);
  const [elapsedTime, setElapsedTime] = useState(0);

  const mapRef = useRef(null);
  const sheetAnim = useRef(new Animated.Value(BOTTOM_SHEET_MIN)).current;
  const sheetHeight = useRef(BOTTOM_SHEET_MIN);
  const placesScrollRef = useRef(null);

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

  // Request location
  useEffect(() => {
    let watchId = null;
    (async () => {
      try {
        const Location = require('expo-location');
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') {
          setLocationError('Location permission denied');
          return;
        }
        const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
        setUserLocation({ latitude: loc.coords.latitude, longitude: loc.coords.longitude });

        watchId = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.High, distanceInterval: 10, timeInterval: 5000 },
          (loc) => setUserLocation({ latitude: loc.coords.latitude, longitude: loc.coords.longitude }),
        );
      } catch {
        setLocationError('Could not get location');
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
      })();
    }
  }, [activePlan?.id]);

  // Fetch place details
  useEffect(() => {
    const allPlaces = dayAssignments.days.flat();
    allPlaces.forEach(place => {
      const id = place.place_id || place.id;
      if (id && !getPlace(id)) fetchPlaceDetails(id).catch(() => null);
    });
  }, [dayAssignments]);

  // Current day places
  const currentDayIdx = isVisitActive ? activeDayIndex : selectedDayIndex;
  const dayPlaces = useMemo(() => dayAssignments.days[currentDayIdx] || [], [dayAssignments, currentDayIdx]);

  // Map locations
  const mapLocations = useMemo(() =>
    dayPlaces.filter(p => p.lat && p.lon).map((p, i) => ({
      id: p.id,
      name: p.title || p.name,
      latitude: Number(p.lat),
      longitude: Number(p.lon),
      order: i + 1,
    })),
    [dayPlaces]
  );

  // Fetch route between places
  useEffect(() => {
    if (mapLocations.length < 2) { setRouteCoordinates([]); return; }
    const coords = mapLocations.map(l => [l.longitude, l.latitude]);
    const body = JSON.stringify({ coordinates: coords });
    fetch('https://api.openrouteservice.org/v2/directions/foot-walking/geojson', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': Constants.expoConfig?.extra?.openRouteServiceKey || '',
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

  // Fit map to markers
  useEffect(() => {
    if (!mapRef.current) return;
    const points = [];
    mapLocations.forEach(l => points.push({ latitude: l.latitude, longitude: l.longitude }));
    if (userLocation) points.push(userLocation);
    if (points.length >= 2) {
      setTimeout(() => {
        mapRef.current?.fitToCoordinates(points, { edgePadding: { top: 80, right: 60, bottom: 300, left: 60 }, animated: true });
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
        const h = sheetHeight.current;
        let snap;
        if (g.vy < -0.5 || h > BOTTOM_SHEET_MID + 50) snap = BOTTOM_SHEET_MAX;
        else if (g.vy > 0.5 || h < BOTTOM_SHEET_MIN + 50) snap = BOTTOM_SHEET_MIN;
        else snap = BOTTOM_SHEET_MID;
        sheetHeight.current = snap;
        Animated.spring(sheetAnim, { toValue: snap, useNativeDriver: false, tension: 80, friction: 12 }).start();
      },
    })
  ).current;

  const handleGo = () => {
    if (dayPlaces.length === 0) {
      Alert.alert('No Places', 'Add places to this day in Schedule first.');
      return;
    }
    startVisit(selectedDayIndex);
    sheetHeight.current = BOTTOM_SHEET_MID;
    Animated.spring(sheetAnim, { toValue: BOTTOM_SHEET_MID, useNativeDriver: false }).start();
  };

  const handlePause = () => pauseVisit();
  const handleResume = () => resumeVisit();

  const handleEnd = () => {
    Alert.alert('End Visit', 'Are you sure you want to end this visit?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'End', style: 'destructive', onPress: () => endVisit() },
    ]);
  };

  const handleSelectPlan = (planId) => { switchToPlan(planId); setShowPlanList(false); };

  const getPlaceImage = (place) => {
    const details = getPlace(place.place_id || place.id);
    if (details?.image) return { uri: resolveImageUrl(details.image) };
    return typeof place.image === 'string' ? { uri: place.image } : place.image;
  };

  // ── Plan List View ──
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
            <Text style={vs.planListTitle}>Select Trip</Text>
            <View style={{ width: 36 }} />
          </View>
        </SafeAreaView>
        <ScrollView style={{ flex: 1, paddingHorizontal: 32 }} contentContainerStyle={{ paddingBottom: 120, paddingTop: 24 }}>
          {activePlan && (
            <>
              <Text style={vs.sectionLabel}>Current Trip</Text>
              <TouchableOpacity style={[vs.planCard, vs.planCardActive]} onPress={() => setShowPlanList(false)}>
                <View style={vs.planIcon}>{renderPlanIcon(activePlan, 22)}</View>
                <View style={{ flex: 1 }}>
                  <Text style={vs.planName} numberOfLines={1}>{activePlan.name}</Text>
                  <Text style={vs.planCity}>{activePlan.city}</Text>
                </View>
              </TouchableOpacity>
            </>
          )}
          {otherPlans.length > 0 && (
            <>
              <Text style={[vs.sectionLabel, { marginTop: 24 }]}>Other Trips</Text>
              {otherPlans.map(plan => (
                <TouchableOpacity key={plan.id} style={vs.planCard} onPress={() => handleSelectPlan(plan.id)}>
                  <View style={[vs.planIcon, { backgroundColor: (plan.iconColor || '#ae3cff') + '15' }]}>
                    {renderPlanIcon(plan, 22)}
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
          {isLoadingPlans && <ActivityIndicator size="large" color="#333" style={{ marginTop: 30 }} />}
        </ScrollView>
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
            {dayAssignments.days.map((_, i) => (
              <TouchableOpacity
                key={i}
                style={[vs.dayTab, selectedDayIndex === i && vs.dayTabActive]}
                onPress={() => setSelectedDayIndex(i)}
              >
                <Text style={[vs.dayTabText, selectedDayIndex === i && vs.dayTabTextActive]}>Day {i + 1}</Text>
              </TouchableOpacity>
            ))}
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
            showsMyLocationButton={false}
          >
            <UrlTile urlTemplate={TILE_SERVER_URL} maximumZ={19} flipY={false} />
            {userLocation && (
              <Marker coordinate={userLocation} anchor={{ x: 0.5, y: 0.5 }}>
                <View style={vs.userDot}>
                  <View style={vs.userDotInner} />
                </View>
              </Marker>
            )}
            {mapLocations.map((loc, i) => (
              <Marker key={loc.id} coordinate={{ latitude: loc.latitude, longitude: loc.longitude }} anchor={{ x: 0.5, y: 1 }}>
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
            </View>
          )}

          {/* Day info overlay */}
          <View style={vs.dayInfoOverlay}>
            <Text style={vs.dayInfoText}>
              {dayPlaces.length} place{dayPlaces.length !== 1 ? 's' : ''} planned
            </Text>
          </View>
        </View>

        {/* GO Button */}
        <View style={vs.goContainer}>
          <TouchableOpacity style={vs.goButton} onPress={handleGo} activeOpacity={0.8}>
            <Text style={vs.goText}>GO</Text>
          </TouchableOpacity>
          <Text style={vs.goHint}>Start Day {selectedDayIndex + 1} visit</Text>
        </View>

        <View style={vs.bottomBarWrap}><BottomNavigationBar activeTab="Visit" /></View>
      </View>
    );
  }

  // ═══════════════════════════════════════════════════════════════
  // POST-GO (ACTIVE) STATE
  // ═══════════════════════════════════════════════════════════════
  const visitedCount = dayPlaces.filter(p => visitedPlaceIds[String(p.id ?? p.place_id ?? '')]).length;

  return (
    <View style={vs.container}>
      <StatusBar barStyle="dark-content" />

      {/* Full-screen map */}
      <MapView
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        provider={PROVIDER_DEFAULT}
        showsUserLocation={false}
        showsMyLocationButton={false}
      >
        <UrlTile urlTemplate={TILE_SERVER_URL} maximumZ={19} flipY={false} />
        {userLocation && (
          <Marker coordinate={userLocation} anchor={{ x: 0.5, y: 0.5 }}>
            <View style={vs.userDot}>
              <View style={vs.userDotInner} />
            </View>
          </Marker>
        )}
        {mapLocations.map((loc, i) => {
          const isVisited = visitedPlaceIds[String(dayPlaces[i]?.id ?? dayPlaces[i]?.place_id ?? '')];
          return (
            <Marker key={loc.id} coordinate={{ latitude: loc.latitude, longitude: loc.longitude }} anchor={{ x: 0.5, y: 1 }}>
              <View style={vs.pinContainer}>
                <View style={[vs.pin, isVisited && vs.pinVisited]}>
                  {isVisited ? <Ionicons name="checkmark" size={14} color="white" /> : <Text style={vs.pinText}>{i + 1}</Text>}
                </View>
                <View style={[vs.pinArrow, isVisited && vs.pinArrowVisited]} />
              </View>
            </Marker>
          );
        })}
        {routeCoordinates.length > 0 && (
          <Polyline coordinates={routeCoordinates} strokeColor="#0A7F3F" strokeWidth={4} lineDashPattern={[0]} />
        )}
      </MapView>

      {/* Top bar overlay */}
      <SafeAreaView style={vs.activeTopBar}>
        <View style={vs.activeTopRow}>
          <View style={vs.activeTimeBadge}>
            <Ionicons name="time-outline" size={14} color="#1E5E37" />
            <Text style={vs.activeTimeText}>{formatElapsed(elapsedTime)}</Text>
          </View>
          <Text style={vs.activeDayLabel}>Day {activeDayIndex + 1}</Text>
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

        {/* Panel content */}
        <ScrollView
          ref={placesScrollRef}
          style={vs.sheetScroll}
          contentContainerStyle={{ paddingBottom: 120 }}
          showsVerticalScrollIndicator={false}
          nestedScrollEnabled
        >
          {/* Places list */}
          {dayPlaces.map((place, i) => {
            const placeKey = String(place.id ?? place.place_id ?? '');
            const isVisited = !!visitedPlaceIds[placeKey];
            const dwellText = formatDwell(place.dwell_minutes);
            return (
              <TouchableOpacity
                key={`${place.id}-${i}`}
                style={[vs.placeRow, isVisited && vs.placeRowVisited]}
                activeOpacity={0.7}
                onPress={() => markPlaceVisited(placeKey)}
              >
                <View style={[vs.placeIndex, isVisited && vs.placeIndexVisited]}>
                  {isVisited ? <Ionicons name="checkmark" size={14} color="white" /> : <Text style={vs.placeIndexText}>{i + 1}</Text>}
                </View>
                <View style={vs.placeInfo}>
                  <Text style={[vs.placeName, isVisited && vs.placeNameVisited]} numberOfLines={1}>
                    {place.name || place.title || 'Place'}
                  </Text>
                  <Text style={vs.placeSub} numberOfLines={1}>
                    {place.category || place.displayCategory || 'Point of Interest'}
                  </Text>
                </View>
                {dwellText && (
                  <View style={vs.dwellBadge}>
                    <Ionicons name="time-outline" size={12} color="#666" />
                    <Text style={vs.dwellText}>{dwellText}</Text>
                  </View>
                )}
              </TouchableOpacity>
            );
          })}

          {/* Pause / End controls */}
          <View style={vs.controlsContainer}>
            {isPaused ? (
              <>
                <TouchableOpacity style={vs.resumeBtn} onPress={handleResume}>
                  <Ionicons name="play" size={20} color="white" />
                  <Text style={vs.resumeBtnText}>Continue</Text>
                </TouchableOpacity>
                <TouchableOpacity style={vs.endBtn} onPress={handleEnd} onLongPress={handleEnd} delayLongPress={800}>
                  <Ionicons name="stop-circle-outline" size={20} color="#C45" />
                  <Text style={vs.endBtnText}>Long press to end</Text>
                </TouchableOpacity>
              </>
            ) : (
              <TouchableOpacity style={vs.pauseBtn} onPress={handlePause}>
                <Ionicons name="pause" size={20} color="#333" />
                <Text style={vs.pauseBtnText}>Pause</Text>
              </TouchableOpacity>
            )}
          </View>
        </ScrollView>
      </Animated.View>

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

  // Pre-GO header
  safeHeader: { backgroundColor: 'white', borderBottomWidth: 1, borderBottomColor: '#F0F0F0', zIndex: 10 },
  headerRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 24, paddingTop: Platform.OS === 'ios' ? 8 : 16, paddingBottom: 12 },
  planSelector: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#F5F5F5', paddingVertical: 8, paddingHorizontal: 16, borderRadius: 20, maxWidth: '75%' },
  planSelectorText: { fontSize: 15, fontWeight: '700', color: '#333', marginRight: 4 },

  // Day tabs
  dayTabsContent: { paddingHorizontal: 24, paddingBottom: 14, gap: 8 },
  dayTab: { paddingVertical: 8, paddingHorizontal: 20, borderRadius: 20, backgroundColor: '#F5F5F5' },
  dayTabActive: { backgroundColor: '#1E5E37' },
  dayTabText: { fontSize: 14, fontWeight: '700', color: '#888' },
  dayTabTextActive: { color: 'white' },

  // Map container (pre-GO)
  mapContainer: { flex: 1, marginHorizontal: 20, marginTop: 12, borderRadius: 20, overflow: 'hidden', backgroundColor: '#F0F0F0' },
  locationErrorBadge: { position: 'absolute', top: 12, left: 12, right: 12, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(255,255,255,0.95)', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 12 },
  locationErrorText: { fontSize: 12, color: '#C45', fontWeight: '600' },
  dayInfoOverlay: { position: 'absolute', bottom: 16, left: 16, backgroundColor: 'rgba(255,255,255,0.95)', paddingVertical: 6, paddingHorizontal: 14, borderRadius: 14 },
  dayInfoText: { fontSize: 13, fontWeight: '700', color: '#333' },

  // User location dot
  userDot: { width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(66, 133, 244, 0.2)', alignItems: 'center', justifyContent: 'center' },
  userDotInner: { width: 12, height: 12, borderRadius: 6, backgroundColor: '#4285F4', borderWidth: 2, borderColor: 'white' },

  // Map pins
  pinContainer: { alignItems: 'center' },
  pin: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#1E5E37', alignItems: 'center', justifyContent: 'center' },
  pinVisited: { backgroundColor: '#888' },
  pinText: { color: 'white', fontSize: 12, fontWeight: '800' },
  pinArrow: { width: 0, height: 0, borderLeftWidth: 6, borderRightWidth: 6, borderTopWidth: 8, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderTopColor: '#1E5E37', marginTop: -1 },
  pinArrowVisited: { borderTopColor: '#888' },

  // GO button
  goContainer: { alignItems: 'center', paddingVertical: 20, paddingBottom: Platform.OS === 'ios' ? 100 : 90, backgroundColor: 'white' },
  goButton: { width: 80, height: 80, borderRadius: 40, backgroundColor: '#0A7F3F', alignItems: 'center', justifyContent: 'center', shadowColor: '#0A7F3F', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.35, shadowRadius: 12, elevation: 8 },
  goText: { color: 'white', fontSize: 24, fontWeight: '900', letterSpacing: 2 },
  goHint: { fontSize: 13, color: '#888', fontWeight: '600', marginTop: 10 },

  // Active top bar
  activeTopBar: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 20 },
  activeTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: Platform.OS === 'ios' ? 8 : 16, paddingBottom: 8 },
  activeTimeBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(255,255,255,0.95)', paddingVertical: 6, paddingHorizontal: 12, borderRadius: 16 },
  activeTimeText: { fontSize: 14, fontWeight: '700', color: '#1E5E37' },
  activeDayLabel: { fontSize: 16, fontWeight: '800', color: '#333', backgroundColor: 'rgba(255,255,255,0.95)', paddingVertical: 6, paddingHorizontal: 14, borderRadius: 16 },
  activeCountBadge: { backgroundColor: 'rgba(255,255,255,0.95)', paddingVertical: 6, paddingHorizontal: 12, borderRadius: 16 },
  activeCountText: { fontSize: 14, fontWeight: '700', color: '#333' },

  // Bottom sheet
  bottomSheet: { position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: 'white', borderTopLeftRadius: 24, borderTopRightRadius: 24, shadowColor: '#000', shadowOffset: { width: 0, height: -4 }, shadowOpacity: 0.1, shadowRadius: 12, elevation: 12, zIndex: 15 },
  sheetHandle: { height: 28, alignItems: 'center', justifyContent: 'center' },
  sheetHandleBar: { width: 40, height: 4, borderRadius: 2, backgroundColor: '#DDD' },
  sheetScroll: { flex: 1, paddingHorizontal: 24 },

  // Place rows
  placeRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#F5F5F5' },
  placeRowVisited: { opacity: 0.5 },
  placeIndex: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#1E5E37', alignItems: 'center', justifyContent: 'center', marginRight: 14 },
  placeIndexVisited: { backgroundColor: '#888' },
  placeIndexText: { color: 'white', fontSize: 12, fontWeight: '800' },
  placeInfo: { flex: 1, marginRight: 8 },
  placeName: { fontSize: 15, fontWeight: '700', color: '#333' },
  placeNameVisited: { textDecorationLine: 'line-through', color: '#888' },
  placeSub: { fontSize: 12, color: '#888', marginTop: 2 },
  dwellBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#F5F5F5', paddingVertical: 4, paddingHorizontal: 10, borderRadius: 12 },
  dwellText: { fontSize: 12, fontWeight: '700', color: '#666' },

  // Controls
  controlsContainer: { marginTop: 24, gap: 12, paddingBottom: 20 },
  pauseBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#F5F5F5', paddingVertical: 16, borderRadius: 16 },
  pauseBtnText: { fontSize: 15, fontWeight: '700', color: '#333' },
  resumeBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#0A7F3F', paddingVertical: 16, borderRadius: 16 },
  resumeBtnText: { fontSize: 15, fontWeight: '700', color: 'white' },
  endBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#FFF0F0', paddingVertical: 16, borderRadius: 16, borderWidth: 1, borderColor: '#FFD0D0' },
  endBtnText: { fontSize: 14, fontWeight: '700', color: '#C45' },
});

export default VisitScreen;
