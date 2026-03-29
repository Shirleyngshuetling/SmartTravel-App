/**
 * Schedule screen component for trip planning and scheduling
 */

import React, { useState, useMemo, useRef, useEffect, useCallback, act } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  SafeAreaView,
  Modal,
  Image,
  Dimensions,
  Alert,
  StatusBar,
  PanResponder,
  ActivityIndicator,
  Animated,
  Platform
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { renderPlanIcon } from '../utils/renderPlanIcon';
import { useNavigation, useRoute } from '@react-navigation/native';

import BottomNavigationBar from "../components/BottomNavigationBar";
import ScheduleOverviewSection from "../components/ScheduleOverviewSection";
import RoadmapDay from "../components/RoadmapDay";
import MapSection from "../components/MapSection";
import SaveStatusIndicator from "../components/SaveStatusIndicator";
import { useTripContext } from "../contexts/TripContext";
import { useFavorites } from "../contexts/FavoritesContext";
import { usePlaces } from "../contexts/PlacesContext";
import { FontFamily, Color } from "../GlobalStyles";
import analyticsService from "../utils/AnalyticsService";
import ItineraryCalendarExportModal from "../components/ItineraryCalendarExportModal";
import { resolveImageUrl } from "../utils/imageUtils";
import { useTranslation } from 'react-i18next';
import { adjustColor, IconWallpaper, DEFAULT_THEME_COLOR } from "../utils/themeUtils";
import { useVisit } from "../contexts/VisitContext";


const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get("window");

// ─── Embedded Tripbag Page ────────────────────
const ScheduleTripbag = ({ onAddPlace, targetLabel }) => {
  const { t } = useTranslation();
  const { favoritePlaces, fetchTripbagByCity, isLoading } = useFavorites();
  const { currentCity, currentCityId, activePlan } = useTripContext();
  const { getPlace } = usePlaces();
  const [confirmedIds, setConfirmedIds] = useState(new Set());
  const animRefs = useRef({});

  const handleAdd = (place) => {
    onAddPlace(place);
    setConfirmedIds((prev) => new Set(prev).add(place.id));
    if (!animRefs.current[place.id]) {
      animRefs.current[place.id] = new Animated.Value(0);
    }
    const anim = animRefs.current[place.id];
    anim.setValue(1);
    Animated.sequence([
      Animated.delay(400),
      Animated.timing(anim, { toValue: 0, duration: 400, useNativeDriver: true }),
    ]).start(() => {
      setConfirmedIds((prev) => {
        const next = new Set(prev);
        next.delete(place.id);
        return next;
      });
    });
  };

  useEffect(() => {
    const cityIdToUse = currentCityId || activePlan?.cityId || currentCity;
    if (cityIdToUse) fetchTripbagByCity(cityIdToUse);
  }, [currentCityId, activePlan?.cityId, currentCity]);

  if (isLoading) {
    return (
      <View style={tb.centered}>
        <ActivityIndicator size="large" color="#333" />
      </View>
    );
  }

  if (!favoritePlaces || favoritePlaces.length === 0) {
    return (
      <View style={tb.centered}>
        <Ionicons name="bag-outline" size={48} color="#e0e0e0" />
        <Text style={tb.emptyTitle}>{t('Your_Tripbag_is_empty')}</Text>
        <Text style={tb.emptyText}>{t('Go_to_Explore_to_add_some_places')}</Text>
      </View>
    );
  }

  const handleAddAll = () => {
    Alert.alert(
      t('add_all_places'),
      t('add_all_places_confirm', { count: favoritePlaces.length }),
      [
        { text: t('cancel'), style: "cancel" },
        { text: "Add All", onPress: () => {
          favoritePlaces.forEach((place, i) => {
            setTimeout(() => onAddPlace(place), i * 50);
          });
        }},
      ]
    );
  };

  return (
    <ScrollView
      style={tb.list}
      contentContainerStyle={{ paddingBottom: 120 }}
      showsVerticalScrollIndicator={false}
    >
      <View style={tb.headerRow}>
        <Text style={tb.header}>
          {targetLabel ? `Tap to add places to ${targetLabel}` : 'Tap to add places to your schedule'}
        </Text>
        <TouchableOpacity style={tb.addAllBtn} onPress={handleAddAll}>
          <Ionicons name="add-circle" size={16} color="#333" />
          <Text style={tb.addAllText}>Add All</Text>
        </TouchableOpacity>
      </View>
      {favoritePlaces.map((place) => {
        const isConfirmed = confirmedIds.has(place.id);
        const details = getPlace(place.place_id || place.id);
        const imageSource = details?.image
          ? { uri: resolveImageUrl(details.image) }
          : (typeof place.image === 'string' ? { uri: place.image } : place.image);
        return (
          <TouchableOpacity
            key={place.id}
            style={tb.card}
            activeOpacity={0.7}
            onPress={() => handleAdd(place)}
          >
            <Image
              source={imageSource}
              style={tb.cardImg}
            />
            <View style={tb.cardInfo}>
              <Text style={tb.cardName} numberOfLines={1}>
                {place.title || place.name || place.place_name || t('place')}
              </Text>
              <Text style={tb.cardSub} numberOfLines={1}>
                {place.displayCategory || place.tag || place.category || ""}
              </Text>
            </View>
            {isConfirmed ? (
              <Animated.View style={{ opacity: animRefs.current[place.id] || 0 }}>
                <Ionicons name="checkmark-circle" size={24} color="#4CAF50" />
              </Animated.View>
            ) : (
              <Ionicons name="add-circle-outline" size={24} color="#ccc" />
            )}
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
};

const tb = StyleSheet.create({
  centered: { flex: 1, justifyContent: "center", alignItems: "center", paddingHorizontal: 40 },
  emptyTitle: { fontSize: 17, fontWeight: "600", color: "#333", marginTop: 12 },
  emptyText: { fontSize: 14, color: "#888", marginTop: 4 },
  list: { flex: 1, paddingHorizontal: 32, backgroundColor: '#FFFFFF' },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 16, marginBottom: 16, paddingRight: 0 },
  header: { fontSize: 13, color: "#888", fontWeight: "500", flex: 1 },
  addAllBtn: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "#F0F0F0", paddingVertical: 6, paddingHorizontal: 14, borderRadius: 16 },
  addAllText: { fontSize: 13, fontWeight: "700", color: "#333" },
  card: { flexDirection: "row", alignItems: "center", backgroundColor: "white", borderRadius: 16, padding: 12, marginBottom: 12, borderWidth: 1, borderColor: '#F0F0F0' },
  cardImg: { width: 56, height: 56, borderRadius: 12, backgroundColor: "#f0f0f0", marginRight: 16 },
  cardInfo: { flex: 1 },
  cardName: { fontSize: 16, fontWeight: "600", color: "#333" },
  cardSub: { fontSize: 13, color: "#888", marginTop: 4 },
});

// ─── Main Schedule Component ─────────────────────────────────────────────────
const ScheduleScreen = () => {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const route = useRoute();
  const {
    startDate, endDate, updatePlanDates, addDay,
    aiAutoArrange, dayAssignments,
    loadPlanSchedule, getActivePlanName, currentCity,
    activePlan, fetchPlanDetails, fetchUserPlans,
    savedPlans, isLoadingPlans, switchToPlan,
    saveStatus, retrySave, addPlaceToTrip, movePlace
  } = useTripContext();

  const { isVisitActive, visitedPlaceIds, completedDays, loadVisitData, loadPlanCompletion, isPlanCompleted, isPaused, endTrip, reopenPlan } = useVisit();
  const [activeTab, setActiveTab] = useState(t("overview"));
  const scheduleMode = isPlanCompleted(activePlan?.backendId)
    ? "active"                                    // trip ended → locked
    : (isVisitActive && !isPaused)
      ? "active"                                  // visiting → locked
      : "planning";                               // paused or not visiting → editable
  // Show completion from both DB-loaded state and places' is_completed flag
  const completedPlaceIds = useMemo(() => {
    const ids = { ...visitedPlaceIds };
    // Also pick up is_completed from loaded schedule entries
    dayAssignments.days.flat().forEach(place => {
      if (place.is_completed && place.schedule_id) {
        ids[String(place.schedule_id)] = true;
      }
    });
    return ids;
  }, [visitedPlaceIds, dayAssignments]);
  const [showPlanList, setShowPlanList] = useState(false);
  const [showAllTrips, setShowAllTrips] = useState(false);
  const [showCalendar, setShowCalendar] = useState(false);
  const [showICSExport, setShowICSExport] = useState(false);

  // ── Map State & Animations ──
  const [showMap, setShowMap] = useState(false);
  const mapHeightAnim = useRef(new Animated.Value(0)).current;
  const currentMapHeight = useRef(350);
  const lastMapHeight = useRef(350);
  const isActiveMode = scheduleMode === "active";
  const tripCompleted = !isVisitActive && isPlanCompleted(activePlan?.backendId);

  const handleReopenTrip = async () => {
    if (!activePlan?.backendId) return;
    Alert.alert(t('reopen_trip'), t('reopen_trip_message'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: 'Reopen',
        onPress: async () => {
          await reopenPlan(activePlan.backendId);
          // Reload schedule to clear is_completed flags on places
          try {
            const data = await fetchPlanDetails(activePlan.backendId);
            loadPlanSchedule(data);
          } catch {}
        },
      },
    ]);
  };

  const handleEndTrip = () => {
    if (!activePlan?.backendId) return;
    const days = dayAssignments.days;
    const totalPois = days.reduce((sum, d) => sum + d.length, 0);
    const completedPois = days.reduce((sum, d) => sum + d.filter(p => p.schedule_id && completedPlaceIds[String(p.schedule_id)]).length, 0);
    const daysCompletedFully = days.filter((d, idx) => d.length > 0 && d.every(p => p.schedule_id && completedPlaceIds[String(p.schedule_id)])).length;
    const daysEndedEarly = days.filter((d, idx) => completedDays[idx] && !(d.length > 0 && d.every(p => p.schedule_id && completedPlaceIds[String(p.schedule_id)]))).length;

    Alert.alert('End Trip', 'Are you sure you want to end this trip? The schedule will be locked.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'End Trip',
        style: 'destructive',
        onPress: () => {
          endTrip(activePlan.backendId, {
            total_pois: totalPois,
            completed_pois: completedPois,
            total_days: days.length,
            days_completed_fully: daysCompletedFully,
            days_ended_early: daysEndedEarly,
          });
        },
      },
    ]);
  };

  useEffect(() => {
    mapHeightAnim.addListener(({ value }) => {
      currentMapHeight.current = value;
    });
    return () => mapHeightAnim.removeAllListeners();
  }, [mapHeightAnim]);

  const openMap = useCallback(() => {
    setShowMap(true);
    mapHeightAnim.setValue(140);
    Animated.spring(mapHeightAnim, { toValue: lastMapHeight.current, useNativeDriver: false }).start();
  }, []);

  const closeMap = useCallback(() => {
    Animated.timing(mapHeightAnim, { toValue: 140, duration: 250, useNativeDriver: false }).start(() => {
      setShowMap(false);
    });
  }, []);

  const toggleMap = useCallback(() => {
    if (showMap) closeMap();
    else openMap();
  }, [showMap, closeMap, openMap]);

  const mapDragRef = useRef(lastMapHeight.current);
  const mapPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        mapDragRef.current = currentMapHeight.current;
      },
      onPanResponderMove: (_, g) => {
        const h = Math.max(140, Math.min(SCREEN_HEIGHT * 0.8, mapDragRef.current + g.dy));
        mapHeightAnim.setValue(h);
      },
      onPanResponderRelease: (_, g) => {
        const h = mapDragRef.current + g.dy;
        if (h < 220) {
          closeMap();
        } else {
          const snap = Math.max(300, Math.min(SCREEN_HEIGHT * 0.8, h));
          lastMapHeight.current = snap;
          Animated.spring(mapHeightAnim, { toValue: snap, useNativeDriver: false }).start();
        }
      },
    })
  ).current;

  const headerPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, g) => !showMap && g.dy > 20 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderRelease: (_, g) => {
        if (g.dy > 60 && !showMap) openMap();
      }
    })
  ).current;

  // Swipeable pages
  const pagerRef = useRef(null);
  const [currentPage, setCurrentPage] = useState(0);
  const [pageHeight, setPageHeight] = useState(0);
  const [isDayDragging, setIsDayDragging] = useState(false);

  useEffect(() => { fetchUserPlans(); }, []);
  useEffect(() => {
    // If navigated from TripList with a specific planId, select that plan
    if (route.params?.planId) {
      setShowPlanList(false);
    }
  }, [route.params?.planId]);
  useEffect(() => { analyticsService.trackRoadmapOpen(); return () => analyticsService.trackRoadmapClose(); }, []);
  useEffect(() => {
    if (activePlan?.backendId) {
      (async () => {
        try {
          const data = await fetchPlanDetails(activePlan.backendId);
          loadPlanSchedule(data);
        } catch (e) {
          if (activePlan.backendData) loadPlanSchedule(activePlan.backendData);
        }
        loadVisitData(activePlan.backendId);
      })();
    }
  }, [activePlan?.id]);

  // Reload completion data after auto-save (schedule_ids change on re-insert)
  useEffect(() => {
    if (saveStatus === 'saved' && activePlan?.backendId) {
      loadPlanCompletion(activePlan.backendId);
    }
  }, [saveStatus]);

  // ── Calendar Logic ──
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedStartDate, setSelectedStartDate] = useState(startDate || new Date());
  const [selectedEndDate, setSelectedEndDate] = useState(
    endDate || new Date(new Date().setDate(new Date().getDate() + 2))
  );

  useEffect(() => {
    if (startDate) setSelectedStartDate(startDate);
    if (endDate) setSelectedEndDate(endDate);
  }, [startDate, endDate]);

  const handleMonthChange = (offset) => {
    const newDate = new Date(currentMonth);
    newDate.setMonth(newDate.getMonth() + offset);
    const today = new Date();
    if (newDate.getFullYear() < today.getFullYear() ||
        (newDate.getFullYear() === today.getFullYear() && newDate.getMonth() < today.getMonth())) {
      return;
    }
    setCurrentMonth(newDate);
  };
  const generateCalendarGrid = () => {
    const year = currentMonth.getFullYear(); const month = currentMonth.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate(); const startDow = new Date(year, month, 1).getDay();
    const grid = []; for (let i = 0; i < startDow; i++) grid.push(null);
    for (let i = 1; i <= daysInMonth; i++) grid.push(new Date(year, month, i));
    while (grid.length < 42) grid.push(null); return grid;
  };
  const handleDatePress = (date) => {
    if (!date) return;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (date < today) return;
    if (!selectedStartDate || (selectedStartDate && selectedEndDate)) {
      setSelectedStartDate(date);
      setSelectedEndDate(null);
    } else if (selectedStartDate && !selectedEndDate) {
      if (date < selectedStartDate) {
        setSelectedStartDate(date);
        setSelectedEndDate(null);
      } else {
        setSelectedEndDate(date);
      }
    }
  };
  const isSelected = (date) => {
    if (!date) return null; const dTime = new Date(date).setHours(0, 0, 0, 0);
    const sTime = selectedStartDate ? new Date(selectedStartDate).setHours(0, 0, 0, 0) : null;
    const eTime = selectedEndDate ? new Date(selectedEndDate).setHours(0, 0, 0, 0) : null;
    if (sTime !== null && eTime !== null && sTime === eTime && sTime === dTime) return "single";
    if (sTime === dTime) return "start"; if (eTime === dTime) return "end"; if (sTime && eTime && dTime > sTime && dTime < eTime) return "middle";
    return null;
  };
  const handleConfirmDate = async () => {
    if (selectedStartDate && selectedEndDate) {
      try { await updatePlanDates(selectedStartDate, selectedEndDate); setShowCalendar(false); }
      catch { Alert.alert(t('failed'), t('try_again')); }
    } else { Alert.alert(t('select_dates'), t('please_select_start_end_dates')); }
  };
  const formatDate = (date) => date ? date.toLocaleDateString("en-US", { day: "numeric", month: "short" }) : "";

  const tabs = ["Overview", ...dayAssignments.days.map((_, i) => `Day ${i + 1}`)];
  const mapLocations = useMemo(() => {
    let places = [];
    const dayIdx = parseInt(activeTab.split(" ")[1]) - 1;
    if (activeTab === "Overview" || isNaN(dayIdx)) dayAssignments.days.forEach((dp) => { places = [...places, ...dp]; });
    else { if (dayAssignments.days[dayIdx]) places = dayAssignments.days[dayIdx]; }
    return places.filter((p) => p.lat && p.lon).map((p, i) => ({
      id: p.id, name: p.title || p.name, coordinates: { latitude: Number(p.lat), longitude: Number(p.lon) },
      type: "poi", category: p.displayCategory || p.category, rating: p.rating, order: i + 1,
    }));
  }, [activeTab, dayAssignments]);

  const tripbagSourceTabRef = useRef('Overview');
  const scrollToPage = (page) => { pagerRef.current?.scrollTo({ x: page * SCREEN_WIDTH, animated: true }); setCurrentPage(page); };
  const switchToTripbag = () => { tripbagSourceTabRef.current = activeTab; scrollToPage(1); };

  useEffect(() => {
    if (scheduleMode === "active" && currentPage === 1) {
      scrollToPage(0);
    }
  }, [scheduleMode, currentPage]);

  const getTripbagTargetDayIndex = () => {
    const sourceTab = tripbagSourceTabRef.current;
    if (!sourceTab || sourceTab === 'Overview' || !sourceTab.startsWith('Day ')) return null;

    const dayIdx = parseInt(sourceTab.split(' ')[1], 10) - 1;
    if (Number.isNaN(dayIdx) || dayIdx < 0 || dayIdx >= dayAssignments.days.length) return null;

    return dayIdx;
  };

  const handleAddTripbagPlace = (place) => {
    const duplicatedPlace = { ...place, id: `${place.id}_copy_${Date.now()}` };
    const dayIdx = getTripbagTargetDayIndex();

    if (dayIdx != null) {
      addPlaceToTrip(duplicatedPlace);
      analyticsService.trackItineraryAdd(duplicatedPlace, dayIdx);
      movePlace(duplicatedPlace.id, 'unscheduled', `day${dayIdx}`);
      return;
    }

    addPlaceToTrip(duplicatedPlace);
  };
  const tripbagTargetDayIndex = getTripbagTargetDayIndex();
  const tripbagTargetLabel = tripbagTargetDayIndex != null ? `Day ${tripbagTargetDayIndex + 1}` : null;
  const handleSelectPlan = (planId) => { switchToPlan(planId); setShowPlanList(false); };
  const handleOverviewAutoArrange = async () => {
    if (dayAssignments.unscheduled.length === 0) {
      Alert.alert(t('nothing_to_schedule'), t('add_from_tripbag_first'));
      return;
    }
    analyticsService.trackAiSortUsed("auto_arrange");
    await aiAutoArrange();
    Alert.alert(t('ai_complete'), t('your_places_organized'));
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // PLAN LIST VIEW
  // ═══════════════════════════════════════════════════════════════════════════
  if (!activePlan || showPlanList) {
    const otherPlans = savedPlans.filter((p) => p.id !== activePlan?.id);
    const MAX_TRIPS = 3;
    const displayedPlans = showAllTrips ? otherPlans : otherPlans.slice(0, MAX_TRIPS);

    return (
      <View style={s.container}>
        <StatusBar barStyle="dark-content" />
        <SafeAreaView style={{ backgroundColor: "white", borderBottomWidth: 1, borderBottomColor: '#F0F0F0' }}>
            <View style={[s.headerRow, { paddingHorizontal: 32, paddingVertical: 16 }]}>
                <TouchableOpacity onPress={() => setShowPlanList(false)} style={s.headerBtnDark}>
                  <Ionicons name="close" size={22} color="#333" />
                </TouchableOpacity>
                <Text style={[s.headerTitle, { color: "#333", fontSize: 18 }]}>{t('your_trips')}</Text>
                <View style={{ width: 36 }} />
            </View>
        </SafeAreaView>

        <ScrollView style={s.planListScroll} contentContainerStyle={[s.planListContent, { paddingBottom: 160 }]} showsVerticalScrollIndicator={false}>

          <Text style={s.sectionLabel}>{t('current_trips')}</Text>
          {activePlan ? (
            <TouchableOpacity
              style={[s.planCard, s.planCardCurrent, { backgroundColor: (activePlan.iconColor || "#ae3cff") + "10", borderColor: activePlan.iconColor || "#ae3cff" }]}
              onPress={() => setShowPlanList(false)}
            >
              <View style={[s.planIcon, { backgroundColor: (activePlan.iconColor || "#ae3cff") + "20" }]}>
                {renderPlanIcon(activePlan, 22)}
              </View>
              <View style={s.planInfo}>
                <Text style={s.planName} numberOfLines={1}>{activePlan.name}</Text>
                <Text style={s.planCity}>{activePlan.city}</Text>
              </View>
              <View style={s.currentBadge}>
                <Text style={s.currentBadgeText}>{t('active')}</Text>
              </View>
            </TouchableOpacity>
          ) : (
            <View style={s.noPlanCard}>
              <Ionicons name="airplane-outline" size={36} color="#ccc" />
              <Text style={s.noPlanText}>{t('no_current_plan')}</Text>
            </View>
          )}

          {otherPlans.length > 0 && (
            <>
              <Text style={[s.sectionLabel, { marginTop: 32 }]}>{t('other_trips')}</Text>
              {displayedPlans.map((plan) => (
                <TouchableOpacity key={plan.id} style={[s.planCard, { backgroundColor: (plan.iconColor || "#ae3cff") + "08", borderColor: (plan.iconColor || "#ae3cff") + "30" }]} onPress={() => handleSelectPlan(plan.id)}>
                  <View style={[s.planIcon, { backgroundColor: (plan.iconColor || "#ae3cff") + "20" }]}>
                    {renderPlanIcon(plan, 22)}
                  </View>
                  <View style={s.planInfo}>
                    <Text style={s.planName} numberOfLines={1}>{plan.name}</Text>
                    <Text style={s.planCity}>{plan.city}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={20} color="#ccc" />
                </TouchableOpacity>
              ))}
              {otherPlans.length > MAX_TRIPS && !showAllTrips && (
                  <TouchableOpacity style={s.seeMoreBtn} onPress={() => setShowAllTrips(true)}>
                      <Text style={s.seeMoreText}>{t('see_more')} ({otherPlans.length - MAX_TRIPS})</Text>
                  </TouchableOpacity>
              )}
            </>
          )}

          <TouchableOpacity
            style={[s.newPlanBtn, isVisitActive && { opacity: 0.4 }]}
            onPress={() => {
              if (isVisitActive) {
                Alert.alert(t('visit_in_progress'), t('stop_visit_before_new_plan'));
                return;
              }
              navigation.navigate("WherePage");
            }}
          >
            <Ionicons name="add" size={20} color="white" />
            <Text style={s.newPlanBtnText}>{t('Create_New_Plan')}</Text>
          </TouchableOpacity>
          {isLoadingPlans && <ActivityIndicator size="large" color="#333" style={{ marginTop: 30 }} />}
        </ScrollView>
        <View style={s.bottomBarContainer}><BottomNavigationBar activeTab="Schedule" /></View>
      </View>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // SCHEDULE VIEW (active plan selected)
  // ═══════════════════════════════════════════════════════════════════════════

  const isMapTheme = showMap;
  const textColor = isMapTheme ? "#222" : "white";
  const subTextColor = isMapTheme ? "#555" : "rgba(255,255,255,0.85)";
  const iconColor = isMapTheme ? "#222" : "white";
  const btnBgColor = isMapTheme ? "rgba(255,255,255,0.9)" : "rgba(255,255,255,0.15)";
  const dragHandleBg = isMapTheme ? "rgba(255,255,255,0.95)" : "white";

  return (
    <View style={s.container}>
      <StatusBar barStyle={isMapTheme ? "dark-content" : "light-content"} />

      {/* ── Unified Map & Header Container ── */}
      <Animated.View
        style={[s.unifiedHeaderContainer, { height: showMap ? mapHeightAnim : undefined }]}
        {...(showMap ? {} : headerPanResponder.panHandlers)}
      >
        {showMap ? (
            <View style={StyleSheet.absoluteFill}>
                <MapSection
                  key={activeTab}
                  locations={mapLocations}
                  cityName={currentCity || activePlan?.city}
                  showRoute={activeTab !== "Overview" && !isNaN(parseInt(activeTab.split(" ")[1]) - 1) && mapLocations.length >= 2}
                  itineraryMode
                />
                <LinearGradient
                    colors={['rgba(255,255,255,0.95)', 'rgba(255,255,255,0.5)', 'transparent']}
                    style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 180 }}
                    pointerEvents="none"
                />
            </View>
        ) : (
            <View style={StyleSheet.absoluteFill}>
              <LinearGradient colors={[activePlan?.iconColor || "#ae3cff", adjustColor(activePlan?.iconColor || "#ae3cff", -30)]} style={StyleSheet.absoluteFill} />
              <IconWallpaper plan={activePlan} />
            </View>
        )}

        <SafeAreaView pointerEvents="box-none" style={{ paddingBottom: showMap ? 32 : 16 }}>
          <View style={s.headerSafe}>
            {/* Row 1: Plan selector + Map button */}
            <View style={s.headerRow}>
              <TouchableOpacity onPress={() => setShowPlanList(true)} style={[s.planSelectorBtn, { backgroundColor: btnBgColor, shadowColor: isMapTheme ? '#000' : 'transparent', elevation: isMapTheme ? 4 : 0 }]}>
                <Text style={[s.planSelectorText, { color: textColor }]} numberOfLines={1}>{getActivePlanName()}</Text>
                <Ionicons name="chevron-down" size={14} color={textColor} />
              </TouchableOpacity>

              <TouchableOpacity onPress={toggleMap} style={[s.headerBtnMap, { backgroundColor: btnBgColor, shadowColor: isMapTheme ? '#000' : 'transparent', elevation: isMapTheme ? 4 : 0 }]}>
                <Ionicons name={showMap ? "close" : "map-outline"} size={20} color={iconColor} />
              </TouchableOpacity>
            </View>

            {/* Row 2: City name + date selector inline */}
            <View style={s.cityDateRow}>
              <Text style={[s.cityText, { color: textColor }]} numberOfLines={1}>{currentCity}</Text>
              <TouchableOpacity
                onPress={() => {
                  if (isVisitActive || tripCompleted) return;
                  setShowCalendar(true);
                }}
                style={[s.dateBtn, (isVisitActive || tripCompleted) && { opacity: 0.5 }]}
                activeOpacity={isVisitActive || tripCompleted ? 1 : 0.2}
              >
                <Ionicons name="calendar-outline" size={13} color={subTextColor} />
                <Text style={[s.dateText, { color: subTextColor }]}>
                  {startDate ? `${formatDate(startDate)} – ${formatDate(endDate)}` : "Set dates"}
                </Text>
              </TouchableOpacity>
            </View>

            {!showMap && (
                <View style={s.pullHintContainer}>
                    <Ionicons name="chevron-down" size={16} color="rgba(255,255,255,0.4)" />
                </View>
            )}
          </View>
        </SafeAreaView>

        {showMap && (
          <View style={[s.mapDragHandle, { backgroundColor: dragHandleBg }]} {...mapPanResponder.panHandlers}>
            <View style={s.dragBar} />
          </View>
        )}
      </Animated.View>

      {/* ── Main Filter: Segmented Control ── */}
      <View style={[s.mainFilterContainer, { zIndex: 1 }]}>
        {(isVisitActive && !isPaused) ? (
          <View style={s.visitWarningBanner}>
            <View style={s.visitWarningLeft}>
              <Ionicons name="lock-closed" size={18} color="#ae3cff" />
              <View style={{ marginLeft: 10, flex: 1 }}>
                <Text style={s.visitWarningTitle}>{t('editing_locked_visit_in_progress')}</Text>
                <Text style={s.visitWarningSubtext} numberOfLines={2}>{t('end_day_pause_visit_to_edit')}</Text>
              </View>
            </View>
            <TouchableOpacity onPress={() => navigation.navigate('Visit')} style={s.visitWarningActionBtn}>
              <Ionicons name="open-outline" size={14} color="#ae3cff" />
              <Text style={[s.visitWarningActionText, { color: '#ae3cff' }]}>{t('visit_nav')}</Text>
            </TouchableOpacity>
          </View>
        ) : tripCompleted ? (
          <View style={s.visitWarningBanner}>
            <View style={s.visitWarningLeft}>
              <Ionicons name="checkmark-circle" size={18} color="#388E3C" />
              <View style={{ marginLeft: 10, flex: 1 }}>
                <Text style={s.visitWarningTitle}>{t('trip_completed')}</Text>
                <Text style={s.visitWarningSubtext} numberOfLines={2}>{t('reopen_edit_add_places')}</Text>
              </View>
            </View>
            <TouchableOpacity onPress={handleReopenTrip} style={s.visitWarningActionBtn}>
              <Ionicons name="refresh-outline" size={14} color="#388E3C" />
              <Text style={s.visitWarningActionText}>{t('reopen')}</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={s.segmentedControl}>
            <TouchableOpacity style={[s.segmentBtn, currentPage === 0 && s.segmentBtnActive]} onPress={() => scrollToPage(0)}>
              <Ionicons name={currentPage === 0 ? "calendar" : "calendar-outline"} size={16} color={currentPage === 0 ? "#333" : "#888"} style={{ marginRight: 6 }} />
              <Text style={[s.segmentText, currentPage === 0 && s.segmentTextActive]}>{t('days')}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[s.segmentBtn, currentPage === 1 && s.segmentBtnActive]} onPress={() => switchToTripbag()}>
              <Ionicons name={currentPage === 1 ? "bag" : "bag-outline"} size={16} color={currentPage === 1 ? "#333" : "#888"} style={{ marginRight: 6 }} />
              <Text style={[s.segmentText, currentPage === 1 && s.segmentTextActive]}>{t('tripbag_nav')}</Text>
            </TouchableOpacity>
          </View>
        )}
        {scheduleMode === "planning" && !tripCompleted && (
          <View style={s.saveIndicatorContainer}>
            <SaveStatusIndicator status={saveStatus} onRetry={retrySave} />
          </View>
        )}
      </View>

      {/* ── Swipeable Content ── */}
      <View style={{ flex: 1, backgroundColor: '#FFFFFF' }} onLayout={(e) => setPageHeight(e.nativeEvent.layout.height)}>
        {pageHeight > 0 && (
          <ScrollView
            ref={pagerRef} horizontal pagingEnabled showsHorizontalScrollIndicator={false} scrollEventThrottle={16}
            scrollEnabled={!isDayDragging && !isActiveMode}
            onMomentumScrollEnd={(e) => { const page = Math.round(e.nativeEvent.contentOffset.x / SCREEN_WIDTH); if (page === 1 && currentPage === 0) tripbagSourceTabRef.current = activeTab; setCurrentPage(page); }}
          >
            {/* ─── Page 1: Days ─── */}
            <View style={{ width: SCREEN_WIDTH, height: pageHeight }}>
              {/* Sub-tabs row: Day tabs */}
              <View style={s.subTabsContainer}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.subTabsContent}>
                  {tabs.map((tab) => (
                    <TouchableOpacity key={tab} style={[s.subTab, activeTab === tab && s.subTabActive]} onPress={() => setActiveTab(tab)}>
                      <Text style={[s.subTabText, activeTab === tab && s.subTabTextActive]}>{tab}</Text>
                    </TouchableOpacity>
                  ))}
                  {scheduleMode === "planning" && !tripCompleted && (
                    <TouchableOpacity style={s.addDayBtn} onPress={async () => {
                        const result = await addDay();
                        if (result?.needsDateSelection) Alert.alert(t('select_dates_first_title'), t('select_dates_before_adding_days'), [{ text: t('select_dates'), onPress: () => setShowCalendar(true) }, { text: t('cancel'), style: "cancel" }]);
                    }}>
                      <Ionicons name="add" size={16} color="#888" />
                    </TouchableOpacity>
                  )}
                </ScrollView>
              </View>

              <View style={{ flex: 1 }}>
                {(() => {
                  const dayIndex = parseInt(activeTab.split(" ")[1]) - 1;
                  if (activeTab === "Overview" || isNaN(dayIndex)) {
                    return (
                      <ScheduleOverviewSection
                        mode={scheduleMode}
                        completedPlaceIds={completedPlaceIds}
                        completedDays={completedDays}
                        isVisitActive={isVisitActive}
                        isPaused={isPaused}
                        isPlanCompleted={tripCompleted}
                        onEndTripPress={handleEndTrip}
                        onReopenTripPress={handleReopenTrip}
                        onChangeTab={setActiveTab}
                        onSwitchToTripbag={scheduleMode === "planning" && !tripCompleted ? switchToTripbag : undefined}
                        onExportPress={() => setShowICSExport(true)}
                        onAutoArrangePress={scheduleMode === "planning" && !tripCompleted ? handleOverviewAutoArrange : undefined}
                      />
                    );
                  }
                  return (
                    <RoadmapDay
                      dayIndex={dayIndex}
                      mode={scheduleMode}
                      completedPlaceIds={completedPlaceIds}
                      onDragStateChange={setIsDayDragging}
                      onSwitchToTripbag={scheduleMode === "planning" && !tripCompleted ? switchToTripbag : undefined}
                    />
                  );
                })()}
              </View>
            </View>

            {/* ─── Page 2: Tripbag ─── */}
            {scheduleMode === "planning" && !tripCompleted && (
              <View style={{ width: SCREEN_WIDTH, height: pageHeight }}>
                <ScheduleTripbag onAddPlace={handleAddTripbagPlace} targetLabel={tripbagTargetLabel} />
              </View>
            )}
          </ScrollView>
        )}
      </View>

      <ItineraryCalendarExportModal visible={showICSExport} onClose={() => setShowICSExport(false)} dayAssignments={dayAssignments} startDate={startDate} tripName={getActivePlanName()} planId={activePlan?.backendId} />

      <View style={s.bottomBarContainer}><BottomNavigationBar activeTab="Schedule" /></View>

      {/* ── Calendar Modal ── */}
      <Modal visible={showCalendar} transparent animationType="slide">
        <TouchableOpacity style={s.modalOverlay} activeOpacity={1} onPress={() => setShowCalendar(false)}>
          <TouchableOpacity activeOpacity={1} style={s.calendarCard} onPress={(e) => e.stopPropagation()}>
            <View style={s.modalDragHandle} />
            <View style={s.monthNav}>
              <TouchableOpacity onPress={() => handleMonthChange(-1)} style={s.navArrow}><Ionicons name="chevron-back" size={24} color="#333" /></TouchableOpacity>
              <Text style={s.monthTitle}>{currentMonth.toLocaleString("en-US", { month: "long", year: "numeric" })}</Text>
              <TouchableOpacity onPress={() => handleMonthChange(1)} style={s.navArrow}><Ionicons name="chevron-forward" size={24} color="#333" /></TouchableOpacity>
            </View>
            <View style={s.weekHeaderRow}>
              {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((d, i) => (<Text key={i} style={s.weekHeader}>{d}</Text>))}
            </View>
            <View style={s.calendarGrid}>
              {(() => {
                const grid = generateCalendarGrid(); const rows = [];
                for (let r = 0; r < 6; r++) rows.push(grid.slice(r * 7, r * 7 + 7));
                return rows.map((row, ri) => (
                  <View key={ri} style={s.calendarRow}>
                    {row.map((date, ci) => {
                      const status = isSelected(date);
                      if (!date) return <View key={ci} style={s.dayCell} />;
                      const today = new Date(); today.setHours(0, 0, 0, 0);
                      const isPast = date < today;
                      return (
                        <TouchableOpacity
                          key={ci}
                          style={[
                            s.dayCell,
                            status === "start" && s.startDay,
                            status === "end"   && s.endDay,
                            status === "middle" && s.middleDay,
                            status === "single" && s.singleDay,
                          ]}
                          onPress={() => handleDatePress(date)}
                          disabled={isPast}
                        >
                          <Text style={[
                            s.dayText,
                            (status === "start" || status === "end" || status === "single") && s.selectedDayText,
                            status === "middle" && s.middleDayText,
                            isPast && s.pastDayText,
                          ]}>{date.getDate()}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                ));
              })()}
            </View>
            <View style={s.modalFooter}>
              <TouchableOpacity onPress={handleConfirmDate} style={s.confirmBtn}><Text style={s.confirmBtnText}>Confirm Dates</Text></TouchableOpacity>
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </View>
  );
};

// ─── Styles ──────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#FFFFFF" },
  bottomBarContainer: { position: 'absolute', bottom: 0, left: 0, right: 0, zIndex: 9999, elevation: 20 },

  // Unified Header
  unifiedHeaderContainer: { width: '100%', zIndex: 10, overflow: 'hidden' },
  headerSafe: { paddingHorizontal: 32, paddingTop: Platform.OS === 'ios' ? 8 : 16 },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 24 },

  planSelectorBtn: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, paddingHorizontal: 16, borderRadius: 20, maxWidth: '75%', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.08, shadowRadius: 6 },
  planSelectorText: { fontSize: 15, fontWeight: '700', marginRight: 4 },

  headerBtnMap: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.08, shadowRadius: 6 },
  headerBtnDark: { width: 36, height: 36, borderRadius: 18, backgroundColor: "#F0F0F0", alignItems: "center", justifyContent: "center" },
  headerTitle: { flex: 1, textAlign: "center", marginHorizontal: 12, fontWeight: '700' },

  // City + date inline row
  cityDateRow: { flexDirection: 'row', alignItems: 'baseline', gap: 12, marginBottom: 4 },
  cityText: { fontSize: 26, fontWeight: "700", letterSpacing: -0.5 },
  dateBtn: { flexDirection: "row", alignItems: "center", gap: 4 },
  dateText: { fontSize: 13, fontWeight: "600" },

  pullHintContainer: { alignItems: 'center', marginTop: 4 },

  // Map
  mapDragHandle: { position: "absolute", bottom: 0, left: 0, right: 0, height: 24, alignItems: "center", justifyContent: "center", borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  dragBar: { width: 40, height: 4, backgroundColor: "#ccc", borderRadius: 2 },

  // Main Filter
  mainFilterContainer: { alignItems: "stretch", justifyContent: "center", backgroundColor: "white", paddingVertical: 10, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: "#F0F0F0" },
  segmentedControl: { flexDirection: "row", backgroundColor: "#F5F5F5", borderRadius: 20, padding: 3, alignSelf: 'center' },
  segmentBtn: { flexDirection: 'row', alignItems: 'center', paddingVertical: 7, paddingHorizontal: 24, borderRadius: 17 },
  segmentBtnActive: { backgroundColor: "white", shadowColor: "#000", shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 2, elevation: 1 },
  segmentText: { fontSize: 14, fontWeight: "600", color: "#888" },
  segmentTextActive: { color: "#333" },
  visitWarningBanner: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#F8F0FF', paddingVertical: 10, paddingHorizontal: 12, borderRadius: 14, borderWidth: 1, borderColor: '#EDE4F7', width: '100%' },
  visitWarningLeft: { flexDirection: 'row', alignItems: 'center', flex: 1, paddingRight: 10 },
  visitWarningTitle: { fontSize: 13, fontWeight: '700', color: '#333' },
  visitWarningSubtext: { fontSize: 11, color: '#888', marginTop: 2, lineHeight: 14, flexShrink: 1 },
  visitWarningIconBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#F0E6FA', alignItems: 'center', justifyContent: 'center' },
  visitWarningActionBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#E8F5E9', borderRadius: 16, paddingVertical: 7, paddingHorizontal: 12, minWidth: 80, justifyContent: 'center' },
  visitWarningActionText: { fontSize: 12, fontWeight: '600', color: '#388E3C', marginLeft: 4 },
  saveIndicatorContainer: { position: 'absolute', right: 16, top: 10 },

  // Sub Tabs
  subTabsContainer: { backgroundColor: "white", paddingTop: 12, borderBottomWidth: 1, borderBottomColor: '#F0F0F0' },
  subTabsContent: { paddingHorizontal: 32, gap: 20, paddingBottom: 10, alignItems: 'center' },
  subTab: { paddingBottom: 4 },
  subTabActive: { borderBottomWidth: 2, borderBottomColor: "#333" },
  subTabText: { color: "#999", fontSize: 13, fontWeight: "600" },
  subTabTextActive: { color: "#333", fontWeight: "700" },
  addDayBtn: { width: 24, height: 24, borderRadius: 12, backgroundColor: "transparent", alignItems: "center", justifyContent: "center" },

  // Plan List
  planListScroll: { flex: 1, backgroundColor: "#FFFFFF" },
  planListContent: { paddingHorizontal: 32, paddingTop: 24 },
  sectionLabel: { fontSize: 20, fontFamily: FontFamily.interSemiBold, fontWeight: "700", color: "#333", marginBottom: 14 },
  planCard: { flexDirection: "row", alignItems: "center", backgroundColor: "white", borderRadius: 16, paddingVertical: 16, paddingHorizontal: 16, marginBottom: 12, borderWidth: 1, borderColor: '#F0F0F0' },
  planCardCurrent: { borderWidth: 2, borderColor: "#333" },
  planIcon: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", marginRight: 14 },
  planInfo: { flex: 1 },
  planName: { fontSize: 16, fontWeight: "600", color: "#333" },
  planCity: { fontSize: 13, color: "#888", marginTop: 4 },
  currentBadge: { backgroundColor: "#F5F5F5", paddingVertical: 4, paddingHorizontal: 10, borderRadius: 12 },
  currentBadgeText: { fontSize: 11, fontWeight: "700", color: "#333" },
  noPlanCard: { backgroundColor: "white", borderRadius: 16, padding: 28, alignItems: "center", borderWidth: 1, borderColor: "#E0E0E0", borderStyle: "dashed" },
  noPlanText: { fontSize: 15, color: "#999", marginTop: 10, marginBottom: 16 },

  seeMoreBtn: { paddingVertical: 12, alignItems: 'center' },
  seeMoreText: { fontSize: 14, color: '#666', fontWeight: '600' },

  newPlanBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", paddingVertical: 16, marginTop: 24, gap: 8, backgroundColor: "#333", borderRadius: 16 },
  newPlanBtnText: { fontSize: 15, color: "white", fontWeight: "700" },

  // Calendar Modal
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" },
  calendarCard: { backgroundColor: "white", borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingBottom: 40, paddingTop: 12 },
  modalDragHandle: { width: 40, height: 4, backgroundColor: "#e0e0e0", borderRadius: 2, alignSelf: "center", marginBottom: 20 },
  monthNav: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 20, marginBottom: 20 },
  monthTitle: { fontSize: 18, fontWeight: "700", color: "#333" },
  navArrow: { padding: 8 },
  weekHeaderRow: { flexDirection: "row", paddingHorizontal: 10, marginBottom: 10 },
  weekHeader: { flex: 1, textAlign: "center", color: "#999", fontSize: 12, fontWeight: "600" },
  calendarGrid: { paddingHorizontal: 10 },
  calendarRow: { flexDirection: "row" },
  dayCell: { flex: 1, height: 44, alignItems: "center", justifyContent: "center", marginVertical: 2 },
  startDay: { backgroundColor: "#333", borderTopLeftRadius: 22, borderBottomLeftRadius: 22 },
  endDay: { backgroundColor: "#333", borderTopRightRadius: 22, borderBottomRightRadius: 22 },
  singleDay: { backgroundColor: "#333", borderRadius: 22 },
  middleDay: { backgroundColor: "#F0F0F0" },
  calDayText: { fontSize: 15, color: "#333", fontWeight: "500" },
  pastDayText: { color: '#ccc' },
  selectedDayText: { color: "white", fontWeight: "bold" },
  middleDayText: { color: "#333" },
  modalFooter: { marginTop: 20, paddingHorizontal: 20 },
  confirmBtn: { backgroundColor: "#333", paddingVertical: 16, borderRadius: 30, alignItems: "center" },
  confirmBtnText: { color: "white", fontWeight: "bold", fontSize: 16 },
});

export default ScheduleScreen;
