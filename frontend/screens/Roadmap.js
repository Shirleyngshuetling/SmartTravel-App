/**
 * Roadmap screen component for trip planning and scheduling
 * @file Roadmap.js
 * @module screens/Roadmap
 * @description Main trip planning screen with calendar, day management, and itinerary view
 */

import React, { useState, useMemo, useRef, useEffect } from "react";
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
  ActivityIndicator
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from '@react-navigation/native';

import BottomBar from "../components/BottomBar";
import RoadmapOverview from "../components/RoadmapOverview";
import RoadmapDay from "../components/RoadmapDay";
import MapSection from "../components/MapSection";
import { useTripContext } from '../contexts/TripContext';
import { useAuth } from '../contexts/AuthContext';
import { FontFamily, Color } from "../GlobalStyles";
import analyticsService from '../utils/AnalyticsService';

const { width, height } = Dimensions.get('window');

/**
 * Roadmap component - Main trip planning interface
 * @component
 * @description Provides trip planning functionality with calendar, day tabs, and itinerary management
 * @param {Object} props - Component props
 * @returns {JSX.Element} Roadmap screen UI
 * @example
 * // Basic usage
 * <Roadmap />
 */
const Roadmap = () => {
  const navigation = useNavigation();
  const { startDate, endDate, initializeTrip, updatePlanDates, addDay, aiAutoArrange, aiOptimizeDay, dayAssignments, loadPlanSchedule, getActivePlanName, currentCity, activePlan, fetchPlanDetails, saveTripToBackend, fetchUserPlans, savedPlans, isLoadingPlans, switchToPlan } = useTripContext();
  const { getUserId } = useAuth();
  
  const [activeTab, setActiveTab] = useState("Overview");
  const [showCalendar, setShowCalendar] = useState(false);
  const [mapHeight, setMapHeight] = useState(280);
  const [isSaving, setIsSaving] = useState(false);

  // Fetch user plans when there's no active plan
  useEffect(() => {
    if (!activePlan) {
      fetchUserPlans();
    }
  }, [activePlan]);

  // Track roadmap dwell time (mount/unmount)
  useEffect(() => {
    analyticsService.trackRoadmapOpen();
    return () => {
      analyticsService.trackRoadmapClose();
    };
  }, []);

  // Load plan schedule when active plan changes
  useEffect(() => {
    const loadActivePlanSchedule = async () => {
      if (activePlan && activePlan.backendId) {
        try {
          console.log('[ROADMAP] Active plan changed, fetching complete data:', activePlan.name);
          const completePlanData = await fetchPlanDetails(activePlan.backendId);
          loadPlanSchedule(completePlanData);
        } catch (error) {
          console.error('[ROADMAP] Failed to fetch plan data:', error);
          // Fallback to cached data if available
          if (activePlan.backendData) {
            console.log('[ROADMAP] Using cached plan data');
            loadPlanSchedule(activePlan.backendData);
          }
        }
      }
    };
    
    loadActivePlanSchedule();
  }, [activePlan?.id]); // Only trigger when plan ID changes

  // PanResponder for draggable map resize
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderMove: (evt, gestureState) => {
        const newHeight = Math.max(180, Math.min(500, mapHeight + gestureState.dy));
        setMapHeight(newHeight);
      },
      onPanResponderRelease: () => {},
    })
  ).current;

  // --- Calendar Logic (Fixed 6 Rows) ---
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedStartDate, setSelectedStartDate] = useState(startDate || new Date());
  const [selectedEndDate, setSelectedEndDate] = useState(endDate || new Date(new Date().setDate(new Date().getDate() + 2)));

  // Sync local calendar state with context dates
  useEffect(() => {
    if (startDate) setSelectedStartDate(startDate);
    if (endDate) setSelectedEndDate(endDate);
  }, [startDate, endDate]);

  /**
   * Changes the currently displayed month in calendar
   * @param {number} offset - Number of months to offset (positive for future, negative for past)
   */
  const handleMonthChange = (offset) => {
    const newDate = new Date(currentMonth);
    newDate.setMonth(newDate.getMonth() + offset);
    setCurrentMonth(newDate);
  };

  /**
   * Generates a 6x7 calendar grid for the current month
   * @returns {Array<(Date|null)>} 42-element array of dates (null for empty cells)
   */
  const generateCalendarGrid = () => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const firstDayObj = new Date(year, month, 1);
    const startDayOfWeek = firstDayObj.getDay(); // 0 = Sunday

    // Ensure fixed 6 rows * 7 cols = 42 slots
    const totalSlots = 42;
    const grid = [];

    // Fill previous month empty slots
    for (let i = 0; i < startDayOfWeek; i++) {
        grid.push(null);
    }
    // Fill current month days
    for (let i = 1; i <= daysInMonth; i++) {
        grid.push(new Date(year, month, i));
    }
    // Fill remaining slots
    const remaining = totalSlots - grid.length;
    for (let i = 0; i < remaining; i++) {
        grid.push(null);
    }
    return grid;
  };

  /**
   * Handles date selection in calendar
   * @param {Date} date - Selected date
   */
  const handleDatePress = (date) => {
    if (!date) return;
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

  /**
   * Determines the selection status of a date
   * @param {Date} date - Date to check
   * @returns {string|null} Selection status: "start", "end", "middle", or null
   */
  const isSelected = (date) => {
    if (!date) return null;
    // Clone before calling setHours so we never mutate the state Date objects
    const dTime = new Date(date).setHours(0, 0, 0, 0);
    const sTime = selectedStartDate ? new Date(selectedStartDate).setHours(0, 0, 0, 0) : null;
    const eTime = selectedEndDate  ? new Date(selectedEndDate).setHours(0, 0, 0, 0)  : null;

    if (sTime === dTime) return "start";
    if (eTime === dTime) return "end";
    if (sTime && eTime && dTime > sTime && dTime < eTime) return "middle";
    return null;
  };

  /**
   * Confirms selected dates and updates the trip
   */
  const handleConfirmDate = async () => {
    if (selectedStartDate && selectedEndDate) {
      try {
        await updatePlanDates(selectedStartDate, selectedEndDate);
        setShowCalendar(false);
      } catch (error) {
        console.error('Failed to update dates:', error);
        Alert.alert('Date Update Failed', 'Could not update the travel dates. Please try again.');
      }
    } else {
      Alert.alert("Select Dates", "Please select both start and end dates.");
    }
  };

  /**
   * Formats date for display
   * @param {Date} date - Date to format
   * @returns {string} Formatted date string (e.g., "15 Dec")
   */
  const formatDate = (date) => {
    if (!date) return "";
    return date.toLocaleDateString('en-US', { day: 'numeric', month: 'short' });
  };

  /**
   * Handles saving the entire trip schedule to the backend
   */
  const handleSaveAll = async () => {
    if (!activePlan) {
      Alert.alert("No Active Plan", "Please create or select a plan first.");
      return;
    }

    // Check if there's anything to save
    const totalPlaces = dayAssignments.days.reduce((sum, day) => sum + day.length, 0) + dayAssignments.unscheduled.length;
    if (totalPlaces === 0) {
      Alert.alert("Nothing to Save", "Add some places to your trip first.");
      return;
    }

    setIsSaving(true);
    try {
      const planInfo = {
        planId: activePlan.backendId || null,
        userId: activePlan.userId || getUserId(),
        planName: activePlan.name,
        city: activePlan.city || currentCity,
        cityId: activePlan.cityId || null,
        startDate: activePlan.startDate || startDate,
        endDate: activePlan.endDate || endDate,
        vibes: activePlan.vibes || {}
      };

      const savedPlan = await saveTripToBackend(planInfo);
      Alert.alert('Trip Saved!', 'All your days\' plan have been saved successfully.', [{ text: 'OK' }]);
      console.log('[SUCCESS] Full trip saved:', savedPlan);
    } catch (error) {
      Alert.alert('Save Failed', error.message || 'Could not save trip. Please try again.');
      console.error('[FAIL] Save error:', error);
    } finally {
      setIsSaving(false);
    }
  };
  // -----------------------------

  // Generate tabs: Overview + Day 1, Day 2, etc.
  const tabs = ["Overview", ...dayAssignments.days.map((_, i) => `Day ${i + 1}`)];

  // Compute locations for the map based on active tab
  const mapLocations = useMemo(() => {
    let places = [];
    
    if (activeTab === "Overview") {
      // Show all scheduled places from all days
      dayAssignments.days.forEach((dayPlaces) => {
        places = [...places, ...dayPlaces];
      });
    } else {
      // Show places for the selected day
      const dayIndex = parseInt(activeTab.split(" ")[1]) - 1;
      if (dayAssignments.days[dayIndex]) {
        places = dayAssignments.days[dayIndex];
      }
    }

    // Convert to location format with valid lat/lon
    return places
      .filter(place => place.lat && place.lon)
      .map((place, index) => ({
        id: place.id,
        name: place.title || place.name,
        coordinates: { latitude: Number(place.lat), longitude: Number(place.lon) },
        type: 'poi',
        category: place.displayCategory || place.category,
        rating: place.rating,
        order: index + 1
      }));
  }, [activeTab, dayAssignments]);

  // If no active plan, show plan selection or prompt to create one
  if (!activePlan) {
    return (
      <View style={styles.container}>
        <StatusBar barStyle="dark-content" />
        <SafeAreaView style={styles.noPlanContainer}>
          <Ionicons name="map-outline" size={80} color="#ae3cff" />
          <Text style={styles.noPlanTitle}>No Travel Plan Selected</Text>

          {isLoadingPlans ? (
            <ActivityIndicator size="large" color="#ae3cff" style={{ marginTop: 30 }} />
          ) : savedPlans.length > 0 ? (
            <>
              <Text style={styles.noPlanSubtitle}>
                Select an existing plan or create a new one to start planning.
              </Text>
              <ScrollView style={styles.planListContainer} contentContainerStyle={styles.planListContent}>
                {savedPlans.map((plan) => (
                  <TouchableOpacity
                    key={plan.id}
                    style={styles.planCard}
                    onPress={() => switchToPlan(plan.id)}
                  >
                    <View style={styles.planCardIcon}>
                      <Ionicons name={plan.icon || 'airplane'} size={22} color={plan.iconColor || '#ae3cff'} />
                    </View>
                    <View style={styles.planCardInfo}>
                      <Text style={styles.planCardName} numberOfLines={1}>{plan.name}</Text>
                      <Text style={styles.planCardCity}>{plan.city}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={20} color="#ccc" />
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <View style={styles.noPlanDivider}>
                <View style={styles.noPlanDividerLine} />
                <Text style={styles.noPlanDividerText}>or</Text>
                <View style={styles.noPlanDividerLine} />
              </View>
            </>
          ) : (
            <Text style={styles.noPlanSubtitle}>
              Create a travel plan to start building your itinerary and organizing your trip.
            </Text>
          )}

          <TouchableOpacity
            style={styles.createPlanButton}
            onPress={() => navigation.navigate('WherePage')}
          >
            <Ionicons name="add-circle-outline" size={20} color="white" />
            <Text style={styles.createPlanButtonText}>Create a Travel Plan</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.goBackButton}
            onPress={() => navigation.navigate('Explore')}
          >
            <Text style={styles.goBackButtonText}>Back To Explore</Text>
          </TouchableOpacity>
        </SafeAreaView>
        <BottomBar activeTab="Roadmap" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />
      
      {/* 1. Interactive Map showing itinerary POIs */}
      <View style={[styles.mapContainer, { height: mapHeight }]}>
        {mapLocations.length > 0 ? (
          <MapSection 
            key={activeTab}
            locations={mapLocations}
            showRoute={activeTab !== "Overview" && mapLocations.length >= 2}
            itineraryMode={true}
          />
        ) : (
          <>
            <View style={styles.emptyMapOverlay}>
              <Ionicons name="map-outline" size={40} color="rgba(255,255,255,0.8)" />
              <Text style={styles.emptyMapText}>Add places to see them on the map</Text>
            </View>
          </>
        )}
        {/* Gradient overlay for text visibility */}
        <View style={styles.mapOverlayGradient} pointerEvents="none" />
        
        <SafeAreaView style={styles.headerSafeArea} pointerEvents="box-none">
            <Text style={styles.headerTitle}>{getActivePlanName()}</Text>
        </SafeAreaView>

        <View style={styles.tripInfoOverlay} pointerEvents="box-none">
            <Text style={styles.cityText}>{currentCity}</Text>
            <TouchableOpacity onPress={() => setShowCalendar(true)} style={styles.dateButtonGlass}>
                <Ionicons name="calendar" size={14} color="white" />
                <Text style={styles.dateTextWhite}>
                    {startDate ? `${formatDate(startDate)} - ${formatDate(endDate)}` : "Select Dates"}
                </Text>
                <Ionicons name="chevron-down" size={12} color="rgba(255,255,255,0.8)" />
            </TouchableOpacity>
        </View>
      </View>

      {/* Map Resize Handle - Draggable */}
      <View style={styles.resizeHandleContainer} {...panResponder.panHandlers}>
        <View style={styles.resizeHandle}>
          <View style={styles.handleBar} />
          <Text style={styles.handleHint}>Drag to resize</Text>
        </View>
      </View>

      {/* 2. Tabs Navigation */}
      <View style={styles.tabsContainer}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabsContent}>
          {tabs.map((tab) => (
            <TouchableOpacity
              key={tab}
              style={[styles.tabPill, activeTab === tab && styles.activeTabPill]}
              onPress={() => setActiveTab(tab)}
            >
              <Text style={[styles.tabText, activeTab === tab && styles.activeTabText]}>
                {tab}
              </Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity 
            style={styles.addDayButton} 
            onPress={async () => {
              const result = await addDay();
              if (result && result.needsDateSelection) {
                Alert.alert(
                  "Select Dates First",
                  "Please select start and end dates for your trip before adding days.",
                  [
                    {
                      text: "Select Dates",
                      onPress: () => setShowCalendar(true)
                    },
                    {
                      text: "Cancel",
                      style: "cancel"
                    }
                  ]
                );
              }
            }}
          >
            <Ionicons name="add" size={18} color="#666" />
          </TouchableOpacity>
        </ScrollView>
      </View>

      {/* 3. Main Content Area */}
      <View style={styles.contentArea}>
        {activeTab === "Overview" ? (
          <RoadmapOverview onChangeTab={setActiveTab} />
        ) : (
          <RoadmapDay 
            dayIndex={parseInt(activeTab.split(" ")[1]) - 1} 
          />
        )}
      </View>

      {/* 4. GLOBAL FLOATING BUTTONS (Fixed & Working) */}
      <View style={styles.fabContainer}>
        <TouchableOpacity 
            style={styles.fabSave} 
            onPress={handleSaveAll}
            disabled={isSaving}
        >
           {isSaving ? (
             <ActivityIndicator size="small" color="#5aa8bc" />
           ) : (
             <Ionicons name="save" size={22} color="#4cadaf" />
           )}
        </TouchableOpacity>
        
        <TouchableOpacity 
            style={styles.fabAI} 
            onPress={async () => {
                console.log('AI button pressed, activeTab:', activeTab);
                
                if (activeTab === "Overview") {
                  // Overview mode: arrange unscheduled places
                  if (dayAssignments.unscheduled.length === 0) {
                    Alert.alert("Nothing to Schedule", "No unscheduled places to arrange. Add places from Explore first.");
                    return;
                  }
                  analyticsService.trackAiSortUsed('auto_arrange');
                  await aiAutoArrange();
                  Alert.alert("✨ AI Magic Complete!", "Your places have been organized across your trip days.");
                } else {
                  // Day mode: optimize current day
                  const dayIndex = parseInt(activeTab.split(" ")[1]) - 1;
                  const dayPlaces = dayAssignments.days[dayIndex] || [];
                  
                  if (dayPlaces.length === 0) {
                    Alert.alert("Nothing to Optimize", `Day ${dayIndex + 1} has no places yet. Add places from Overview first.`);
                    return;
                  }
                  
                  if (dayPlaces.length === 1) {
                    Alert.alert("Only One Place", "Need at least 2 places to optimize the route.");
                    return;
                  }
                  
                  analyticsService.trackAiSortUsed('optimize_day', dayIndex);
                  await aiOptimizeDay(dayIndex);
                  Alert.alert("✨ Day Optimized!", `Day ${dayIndex + 1} has been reordered for the shortest walking route.`);
                }
            }}
        >
           <Text style={styles.aiText}>AI</Text>
        </TouchableOpacity>
        
        <TouchableOpacity 
            style={styles.fabAdd} 
            onPress={() => {
                Alert.alert("Explore", "Redirecting to Explore page...", [
                    { text: "OK", onPress: () => navigation.navigate('Explore') }
                ]);
            }}
        >
           <Ionicons name="add" size={26} color="white" />
        </TouchableOpacity>
      </View>

      <BottomBar activeTab="Roadmap" />

      {/* Modern Calendar Modal */}
      <Modal visible={showCalendar} transparent animationType="slide">
        <TouchableOpacity 
            style={styles.modalOverlay} 
            activeOpacity={1} 
            onPress={() => setShowCalendar(false)}
        >
          <TouchableOpacity 
            activeOpacity={1} 
            style={styles.calendarCard}
            onPress={e => e.stopPropagation()}
          >
            <View style={styles.modalDragHandle} />
            
            <View style={styles.monthNav}>
                <TouchableOpacity onPress={() => handleMonthChange(-1)} style={styles.navArrow}>
                    <Ionicons name="chevron-back" size={24} color="#333" />
                </TouchableOpacity>
                <Text style={styles.monthTitle}>
                    {currentMonth.toLocaleString('en-US', { month: 'long', year: 'numeric' })}
                </Text>
                <TouchableOpacity onPress={() => handleMonthChange(1)} style={styles.navArrow}>
                    <Ionicons name="chevron-forward" size={24} color="#333" />
                </TouchableOpacity>
            </View>
            
            <View style={styles.weekHeaderRow}>
              {["Su","Mo","Tu","We","Th","Fr","Sa"].map((d,i) => (
                  <Text key={i} style={styles.weekHeader}>{d}</Text>
              ))}
            </View>

            <View style={styles.calendarGrid}>
              {(() => {
                // Chunk the flat 42-cell array into 6 rows of 7 so each row is
                // a flex container — this guarantees perfect column alignment
                // regardless of screen width (no fractional-pixel drift).
                const grid = generateCalendarGrid();
                const rows = [];
                for (let r = 0; r < 6; r++) {
                  rows.push(grid.slice(r * 7, r * 7 + 7));
                }
                return rows.map((row, rowIndex) => (
                  <View key={rowIndex} style={styles.calendarRow}>
                    {row.map((date, colIndex) => {
                      const status = isSelected(date);
                      if (!date) return <View key={colIndex} style={styles.dayCell} />;
                      return (
                        <TouchableOpacity
                          key={colIndex}
                          style={[
                            styles.dayCell,
                            status === "start" && styles.startDay,
                            status === "end"   && styles.endDay,
                            status === "middle" && styles.middleDay,
                          ]}
                          onPress={() => handleDatePress(date)}
                        >
                          <Text style={[
                            styles.dayText,
                            (status === "start" || status === "end") && styles.selectedDayText,
                            status === "middle" && styles.middleDayText,
                          ]}>{date.getDate()}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                ));
              })()}
            </View>
            
            <View style={styles.modalFooter}>
                <TouchableOpacity onPress={handleConfirmDate} style={styles.confirmButtonFull}>
                    <Text style={styles.confirmButtonText}>Confirm Schedule</Text>
                </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </View>
  );
};

/**
 * Stylesheet for Roadmap component
 * @type {Object}
 */
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F8F9FA" },
  
  // Header / Map
  mapContainer: { width: '100%', backgroundColor: '#ddd', position: 'relative' },
  mapImage: { width: '100%', height: '100%', opacity: 0.8 },
  mapOverlayGradient: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 120, backgroundColor: 'transparent', backgroundImage: 'linear-gradient(transparent, rgba(0,0,0,0.4))' },
  emptyMapOverlay: { ...StyleSheet.absoluteFillObject, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.3)' },
  emptyMapText: { color: 'rgba(255,255,255,0.9)', fontSize: 14, marginTop: 8, fontWeight: '500' },
  
  headerSafeArea: { 
    position: 'absolute', 
    top: 0, 
    width: '100%', 
    alignItems: 'center',     
    justifyContent: 'center', 
    paddingHorizontal: 16, 
    paddingTop: 10 
  },
  headerTitle: { color: 'white', fontSize: 18, fontWeight: '600', marginTop: 8 },
  
  tripInfoOverlay: { position: 'absolute', bottom: 20, left: 20, right: 20 },
  cityText: { fontSize: 32, fontFamily: FontFamily.interSemiBold, fontWeight: "800", color: "white", textShadowColor: 'rgba(0,0,0,0.3)', textShadowOffset: {width: 0, height: 2}, textShadowRadius: 4 },
  
  // Map Resize Handle
  resizeHandleContainer: { backgroundColor: 'white', borderBottomWidth: 1, borderBottomColor: '#f0f0f0', paddingVertical: 10, cursor: 'ns-resize' },
  resizeHandle: { alignItems: 'center' },
  handleBar: { width: 40, height: 5, backgroundColor: '#d0d0d0', borderRadius: 3, marginBottom: 4 },
  handleHint: { fontSize: 11, color: '#999', fontWeight: '500' },
  dateButtonGlass: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.25)', paddingVertical: 6, paddingHorizontal: 12, borderRadius: 20, alignSelf: 'flex-start', marginTop: 8, borderWidth: 1, borderColor: 'rgba(255,255,255,0.4)' },
  dateTextWhite: { fontSize: 13, color: "white", fontWeight: "600", marginHorizontal: 6 },

  // Tabs
  tabsContainer: { backgroundColor: 'white', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#f0f0f0', shadowColor: "#000", shadowOffset: {width: 0, height: 2}, shadowOpacity: 0.03, elevation: 2, zIndex: 5 },
  tabsContent: { paddingHorizontal: 16 },
  tabPill: { paddingVertical: 8, paddingHorizontal: 18, borderRadius: 20, backgroundColor: "#F5F5F5", marginRight: 10 },
  activeTabPill: { backgroundColor: "#333" },
  tabText: { color: "#666", fontSize: 13, fontWeight: '500' },
  activeTabText: { color: "white", fontWeight: "600" },
  addDayButton: { width: 34, height: 34, borderRadius: 17, backgroundColor: "#F5F5F5", alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#eee' },

  contentArea: { flex: 1 },

  // FABs (Global)
  fabContainer: { position: 'absolute', bottom: 100, right: 20, alignItems: 'center', gap: 16, zIndex: 999 },
  // Save Button
  fabSave: { width: 48, height: 48, borderRadius: 24, backgroundColor: "white", alignItems: 'center', justifyContent: 'center', shadowColor: "#4CAF50", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8, elevation: 6 },
  // AI Button (Standard Small Size)
  fabAI: { width: 48, height: 48, borderRadius: 24, backgroundColor: "white", alignItems: 'center', justifyContent: 'center', shadowColor: "#ae3cff", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8, elevation: 6 },
  aiText: { color: "#ae3cff", fontWeight: "900", fontSize: 16, fontFamily: FontFamily.interSemiBold },
  // Add Button (Modified to match AI button size)
  fabAdd: { width: 48, height: 48, borderRadius: 24, backgroundColor: "#ae3cff", alignItems: 'center', justifyContent: 'center', shadowColor: "#ae3cff", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8, elevation: 6 },

  // Calendar Modal
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: 'flex-end' },
  calendarCard: { backgroundColor: 'white', borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingBottom: 40, paddingTop: 12 },
  modalDragHandle: { width: 40, height: 4, backgroundColor: '#e0e0e0', borderRadius: 2, alignSelf: 'center', marginBottom: 20 },
  
  monthNav: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, marginBottom: 20 },
  monthTitle: { fontSize: 18, fontWeight: '700', color: '#333' },
  navArrow: { padding: 8 },
  
  weekHeaderRow: { flexDirection: 'row', paddingHorizontal: 10, marginBottom: 10 },
  weekHeader: { flex: 1, textAlign: 'center', color: '#999', fontSize: 12, fontWeight: '600' },
  
  calendarGrid: { paddingHorizontal: 10 },
  calendarRow: { flexDirection: 'row' },
  dayCell: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center', marginVertical: 2 },
  
  startDay: { backgroundColor: '#ae3cff', borderTopLeftRadius: 22, borderBottomLeftRadius: 22 },
  endDay: { backgroundColor: '#ae3cff', borderTopRightRadius: 22, borderBottomRightRadius: 22 },
  middleDay: { backgroundColor: '#F3E5FF' },
  
  dayText: { fontSize: 15, color: '#333', fontWeight: '500' },
  selectedDayText: { color: 'white', fontWeight: 'bold' },
  middleDayText: { color: '#ae3cff' },

  modalFooter: { marginTop: 20, paddingHorizontal: 20 },
  confirmButtonFull: { backgroundColor: '#ae3cff', paddingVertical: 16, borderRadius: 30, alignItems: 'center', shadowColor: "#ae3cff", shadowOffset: {width: 0, height: 4}, shadowOpacity: 0.3, elevation: 5 },
  confirmButtonText: { color: 'white', fontWeight: 'bold', fontSize: 16 },

  // No Active Plan screen
  noPlanContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 30 },
  noPlanTitle: { fontSize: 22, fontWeight: '700', color: '#333', marginTop: 20, textAlign: 'center' },
  noPlanSubtitle: { fontSize: 15, color: '#888', marginTop: 10, textAlign: 'center', lineHeight: 22, marginBottom: 10 },
  planListContainer: { width: '100%', maxHeight: 260, marginTop: 16 },
  planListContent: { paddingBottom: 4 },
  planCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'white', borderRadius: 14, paddingVertical: 14, paddingHorizontal: 16, marginBottom: 10, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 6, elevation: 2 },
  planCardIcon: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#F3E5FF', alignItems: 'center', justifyContent: 'center', marginRight: 14 },
  planCardInfo: { flex: 1 },
  planCardName: { fontSize: 15, fontWeight: '600', color: '#333' },
  planCardCity: { fontSize: 13, color: '#999', marginTop: 2 },
  noPlanDivider: { flexDirection: 'row', alignItems: 'center', width: '100%', marginVertical: 16 },
  noPlanDividerLine: { flex: 1, height: 1, backgroundColor: '#e0e0e0' },
  noPlanDividerText: { marginHorizontal: 12, fontSize: 13, color: '#aaa', fontWeight: '500' },
  createPlanButton: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#ae3cff', paddingVertical: 14, paddingHorizontal: 28, borderRadius: 30, marginTop: 10, gap: 8, shadowColor: '#ae3cff', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8, elevation: 5 },
  createPlanButtonText: { color: 'white', fontSize: 16, fontWeight: '700' },
  goBackButton: { marginTop: 16, paddingVertical: 10, paddingHorizontal: 20 },
  goBackButtonText: { color: '#888', fontSize: 14, fontWeight: '600' },
});

export default Roadmap;