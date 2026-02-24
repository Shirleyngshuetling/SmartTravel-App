import React, { useState, useRef, useEffect } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Image, TouchableOpacity, Alert, Animated, PanResponder, ActivityIndicator, Linking, Platform, FlatList
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTripContext } from '../contexts/TripContext';
import { useAuth } from '../contexts/AuthContext';
import analyticsService from '../utils/AnalyticsService';

/**
 * RoadmapDay component for displaying daily itinerary
 * @component
 * @param {Object} props - Component props
 * @param {number} props.dayIndex - Index of the day (0-based)
 * @returns {JSX.Element} Daily roadmap UI
 */
const RoadmapDay = ({ dayIndex }) => {
  const { dayAssignments, reorderPlaces, removePlaceFromTrip, sortDay, sortMode, calculateLegStats, saveTripToBackend, loadPlanSchedule, activePlan, savedPlans, isLoadingPlans, fetchUserPlans, switchToPlan } = useTripContext();
  const { getUserId } = useAuth();
  const places = dayAssignments.days[dayIndex] || [];
  const [draggedIndex, setDraggedIndex] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [legStats, setLegStats] = useState({});
  const [isLoadingStats, setIsLoadingStats] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [showPlanSelector, setShowPlanSelector] = useState(false);
  const scrollViewRef = useRef(null);
  const draggedY = useRef(new Animated.Value(0)).current;
  const itemHeight = 100; // Approximate height of each item

  // Fetch user plans on mount if none loaded
  useEffect(() => {
    if (savedPlans.length === 0 && !isLoadingPlans) {
      fetchUserPlans();
    }
  }, []);

  // Fetch leg stats when places change
  useEffect(() => {
    const fetchLegStats = async () => {
      if (places.length < 2) {
        setLegStats({});
        return;
      }

      setIsLoadingStats(true);
      try {
        const stats = await calculateLegStats(places);
        setLegStats(stats);
      } catch (error) {
        console.error('Failed to calculate leg stats:', error);
        setLegStats({});
      } finally {
        setIsLoadingStats(false);
      }
    };

    fetchLegStats();
  }, [places, calculateLegStats]);

  /**
   * Open native maps app for directions
   */
  const openMapDirections = (lat1, lon1, lat2, lon2) => {
    const origin = `${lat1},${lon1}`;
    const destination = `${lat2},${lon2}`;

    let url;
    if (Platform.OS === 'ios') {
      // Apple Maps with transit directions
      url = `http://maps.apple.com/?saddr=${origin}&daddr=${destination}&dirflg=r`;
    } else {
      // Google Maps with transit directions
      url = `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${destination}&travelmode=transit`;
    }

    Linking.canOpenURL(url)
      .then((supported) => {
        if (supported) {
          Linking.openURL(url);
        } else {
          Alert.alert('Error', 'Cannot open maps application');
        }
      })
      .catch((err) => console.error('Error opening maps:', err));
  };

  /**
   * Format time for display
   */
  const formatTime = (minutes) => {
    if (minutes < 60) {
      return `${minutes} min`;
    }
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;
    return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  };

  /**
   * Create PanResponder for drag handle
   */
  const createPanResponder = (index) => {
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        setDraggedIndex(index);
        setIsDragging(true); 
        draggedY.setValue(0);
      },
      onPanResponderMove: (evt, gestureState) => {
        draggedY.setValue(gestureState.dy);
      },
      onPanResponderRelease: (evt, gestureState) => {
        const dy = gestureState.dy;
        const movement = Math.round(dy / itemHeight);
        const newIndex = Math.max(0, Math.min(places.length - 1, index + movement));
        
        if (newIndex !== index) {
          analyticsService.trackManualReorder(places[index], dayIndex, index, newIndex);
          reorderPlaces(dayIndex, index, newIndex);
        }
        
        Animated.spring(draggedY, {
          toValue: 0,
          useNativeDriver: true,
        }).start(() => {
          setDraggedIndex(null);
          setIsDragging(false);  
        });
      },
    });
  };

  /**
   * Handles sorting options
   */
  const handleSort = () => {
    Alert.alert(
      'Sort Places',
      'Choose sorting method:',
      [
        { text: 'By Distance (Shortest Route)', onPress: () => sortDay(dayIndex, 'distance') },
        { text: 'By Name (A-Z)', onPress: () => sortDay(dayIndex, 'name') },
        { text: 'Cancel', style: 'cancel' }
      ]
    );
  };

  /**
   * Handles saving the trip schedule to the backend
   */
  const handleSave = async () => {
    if (!activePlan) {
      // Show plan selector instead of just an alert
      setShowPlanSelector(true);
      // Also refresh the plans list
      fetchUserPlans();
      return;
    }

    setIsSaving(true);
    try {
      const planInfo = {
        planId: activePlan.backendId || null, // Use backendId if plan was already synced
        userId: activePlan.userId || getUserId(),
        planName: activePlan.name,
        city: activePlan.city,
        cityId: activePlan.cityId || null,
        startDate: activePlan.startDate || null,
        endDate: activePlan.endDate || null,
        vibes: activePlan.vibes || {}
      };

      const savedPlan = await saveTripToBackend(planInfo);
      Alert.alert('Success', 'Your trip schedule has been saved!', [{ text: 'OK' }]);
      console.log('[SUCCESS] Trip saved:', savedPlan);
    } catch (error) {
      Alert.alert('Save Failed', error.message || 'Could not save trip. Please try again.');
      console.error('[FAIL] Save error:', error);
    } finally {
      setIsSaving(false);
    }
  };

  /**
   * Handle selecting a plan from the list
   */
  const handleSelectPlan = (plan) => {
    switchToPlan(plan.id, loadPlanSchedule);
    setShowPlanSelector(false);
    Alert.alert('Plan Selected', `Now using: ${plan.name}`);
  };

  /**
   * Render plan selector modal/overlay
   */
  const renderPlanSelector = () => {
    if (!showPlanSelector) return null;

    return (
      <View style={styles.planSelectorOverlay}>
        <View style={styles.planSelectorContainer}>
          <View style={styles.planSelectorHeader}>
            <Text style={styles.planSelectorTitle}>Select a Travel Plan</Text>
            <TouchableOpacity onPress={() => setShowPlanSelector(false)} style={styles.planSelectorClose}>
              <Ionicons name="close" size={24} color="#333" />
            </TouchableOpacity>
          </View>

          {isLoadingPlans ? (
            <View style={styles.planSelectorLoading}>
              <ActivityIndicator size="large" color="#ae3cff" />
              <Text style={styles.planSelectorLoadingText}>Loading your plans...</Text>
            </View>
          ) : savedPlans.length === 0 ? (
            <View style={styles.planSelectorEmpty}>
              <Ionicons name="map-outline" size={48} color="#ccc" />
              <Text style={styles.planSelectorEmptyTitle}>No Plans Found</Text>
              <Text style={styles.planSelectorEmptyText}>Create a new travel plan to get started</Text>
              <TouchableOpacity 
                style={styles.refreshBtn}
                onPress={() => fetchUserPlans()}
              >
                <Ionicons name="refresh" size={16} color="#ae3cff" />
                <Text style={styles.refreshBtnText}>Refresh</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <FlatList
              data={savedPlans}
              keyExtractor={(item) => item.id}
              renderItem={({ item }) => (
                <TouchableOpacity 
                  style={styles.planItem}
                  onPress={() => handleSelectPlan(item)}
                >
                  <View style={[styles.planItemIcon, { backgroundColor: item.iconColor || '#ae3cff' }]}>
                    <Ionicons name={item.icon || 'airplane'} size={20} color="#fff" />
                  </View>
                  <View style={styles.planItemContent}>
                    <Text style={styles.planItemName}>{item.name}</Text>
                    <Text style={styles.planItemCity}>{item.city}{item.country ? `, ${item.country}` : ''}</Text>
                    {item.startDate && (
                      <Text style={styles.planItemDate}>
                        {new Date(item.startDate).toLocaleDateString()} - {item.endDate ? new Date(item.endDate).toLocaleDateString() : 'TBD'}
                      </Text>
                    )}
                  </View>
                  <Ionicons name="chevron-forward" size={20} color="#ccc" />
                </TouchableOpacity>
              )}
              style={styles.planList}
              contentContainerStyle={{ paddingBottom: 20 }}
            />
          )}
        </View>
      </View>
    );
  };

  if (places.length === 0) {
    return (
      <View style={styles.emptyContainer}>
        {renderPlanSelector()}
        <Image source={require('../assets/adaptive-icon.png')} style={styles.emptyIcon} />
        <Text style={styles.emptyTitle}>No plans yet</Text>
        <Text style={styles.emptyText}>Go to Overview to add places to Day {dayIndex + 1}</Text>
      </View>
    );
  }

  return (
    <ScrollView 
        style={styles.container} 
        contentContainerStyle={{paddingBottom: 120, paddingTop: 20}}
        showsVerticalScrollIndicator={false}
        scrollEnabled={!isDragging}
    >
      {renderPlanSelector()}
      <View style={styles.headerRow}>
          <Text style={styles.headerTitle}>Day {dayIndex + 1} Schedule</Text>
          <View style={styles.headerActions}>
            <TouchableOpacity onPress={handleSort} style={styles.sortBtn}>
              <Ionicons name="swap-vertical" size={16} color="#ae3cff" />
              <Text style={styles.sortText}>Sort</Text>
            </TouchableOpacity>
            <TouchableOpacity 
              onPress={handleSave} 
              style={[styles.saveBtn, isSaving && styles.saveBtnDisabled]}
              disabled={isSaving}
            >
              {isSaving ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <>
                  <Ionicons name="cloud-upload" size={16} color="#fff" />
                  <Text style={styles.saveText}>Save</Text>
                </>
              )}
            </TouchableOpacity>
            <Text style={styles.itemCount}>{places.length} stops</Text>
          </View>
      </View>
      
      {draggedIndex !== null && (
        <View style={styles.dragHint}>
          <Ionicons name="hand-left" size={14} color="#ae3cff" />
          <Text style={styles.dragHintText}>Drag up or down to reorder</Text>
        </View>
      )}
      
      <View style={styles.timelineWrapper}>
        {places.map((place, index) => (
           <View key={`${place.id}-${index}`} style={styles.itemWrapper}>
                
                {/* Place Row */}
                <Animated.View style={[
                  styles.placeCard,
                  draggedIndex === index && styles.placeCardDragging,
                  draggedIndex === index && {
                    transform: [
                        { translateY: draggedY },
                        { scale: draggedIndex === index ? 1.03 : 1 }
                    ],
                    zIndex: 1000,
                  }
                ]}>
                    
                    {/* 1. Content */}
                    <Image source={place.image} style={styles.placeImage} />
                    
                    <View style={styles.textContainer}>
                        <Text style={styles.placeTitle} numberOfLines={1}>{place.name || place.title || 'Place'}</Text>
                        <View style={styles.metaRow}>
                            <Text style={styles.metaText}>{place.duration || '1-2h'} · {place.priceLevel || '$$'}</Text>
                        </View>
                        <TouchableOpacity style={styles.remarkBtn}>
                            <Ionicons name="create-outline" size={12} color="#aaa" />
                            <Text style={styles.remarkText}>Add note</Text>
                        </TouchableOpacity>
                    </View>

                    {/* 2. Actions (Right Side) */}
                    <View style={styles.actionCol}>
                        <TouchableOpacity onPress={() => { analyticsService.trackItineraryRemove(place, dayIndex); removePlaceFromTrip(place.id, `day${dayIndex}`); }} style={styles.delBtn}>
                            <Ionicons name="close" size={16} color="#ccc" />
                        </TouchableOpacity>
                        
                        <View 
                          {...createPanResponder(index).panHandlers}
                          style={styles.dragHandle}
                        >
                            <Ionicons name="reorder-three" size={24} color={draggedIndex === index ? "#ae3cff" : "#999"} />
                        </View>
                    </View>
                </Animated.View>

                {/* Timeline Decoration (Left Side Absolute) */}
                <View style={styles.timelineDecor}>
                    <View style={styles.dot}>
                        <Text style={styles.dotNum}>{index + 1}</Text>
                    </View>
                </View>

                {/* Transport Row (between items) */}
                {index !== places.length - 1 && (
                    <View style={styles.transportRow}>
                        {/* Dashed Line Connector */}
                        <View style={styles.transportLineConnector}>
                            <View style={styles.dashedLine} />
                        </View>
                        
                        {/* Transport Content */}
                        <View style={styles.transportContent}>
                            {isLoadingStats ? (
                                <View style={styles.transportLoading}>
                                    <ActivityIndicator size="small" color="#ae3cff" />
                                    <Text style={styles.transportLoadingText}>Calculating...</Text>
                                </View>
                            ) : (() => {
                                const nextPlace = places[index + 1];
                                const legKey = `${place.id}-${nextPlace.id}`;
                                const stats = legStats[legKey];
                                
                                if (!stats) {
                                    return (
                                        <View style={styles.transportInfo}>
                                            <Ionicons name="walk" size={12} color="#dbff3c" />
                                            <Text style={styles.transText}>--</Text>
                                        </View>
                                    );
                                }
                                
                                const isWalkBest = stats.bestMode === 'walk';
                                
                                return (
                                    <View style={styles.transportCard}>
                                        {/* Transport Modes */}
                                        <View style={styles.transportModes}>
                                            {/* Walk Mode */}
                                            <View style={[
                                                styles.transportMode,
                                                isWalkBest && styles.transportModeActive
                                            ]}>
                                                <Ionicons 
                                                    name="walk" 
                                                    size={14} 
                                                    color={isWalkBest ? "#ae3cff" : "#999"} 
                                                />
                                                <Text style={[
                                                    styles.transportModeText,
                                                    isWalkBest && styles.transportModeTextActive
                                                ]}>
                                                    {formatTime(stats.walkTime)}
                                                </Text>
                                            </View>
                                            
                                            {/* Divider */}
                                            <View style={styles.transportDivider} />
                                            
                                            {/* Drive Mode */}
                                            <View style={[
                                                styles.transportMode,
                                                !isWalkBest && styles.transportModeDriveActive
                                            ]}>
                                                <Ionicons 
                                                    name="car" 
                                                    size={14} 
                                                    color={!isWalkBest ? "#3b82f6" : "#999"} 
                                                />
                                                <Text style={[
                                                    styles.transportModeText,
                                                    !isWalkBest && styles.transportModeTextDrive
                                                ]}>
                                                    {formatTime(stats.driveTime)}
                                                </Text>
                                            </View>
                                        </View>
                                        
                                        {/* Distance Badge */}
                                        <View style={styles.distanceBadge}>
                                            <Text style={styles.distanceText}>
                                                {stats.distance >= 1000 
                                                    ? `${(stats.distance / 1000).toFixed(1)} km`
                                                    : `${stats.distance} m`
                                                }
                                            </Text>
                                        </View>
                                        
                                        {/* Navigate Button */}
                                        <TouchableOpacity
                                            style={styles.navigateBtn}
                                            onPress={() => {
                                                analyticsService.trackNavigateClick(place, nextPlace, dayIndex);
                                                openMapDirections(
                                                    place.lat, place.lon,
                                                    nextPlace.lat, nextPlace.lon
                                                );
                                            }}
                                        >
                                            <Text style={styles.navigateBtnText}>Navigate</Text>
                                            <Ionicons name="open-outline" size={12} color="#ae3cff" />
                                        </TouchableOpacity>
                                    </View>
                                );
                            })()}
                        </View>
                    </View>
                )}
           </View>
        ))}
      </View>
    </ScrollView>
  );
};

/**
 * Stylesheet for RoadmapDay component
 * @type {Object}
 */
const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: 20 },
  
  emptyContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', marginTop: 60 },
  emptyIcon: { width: 80, height: 80, opacity: 0.2, marginBottom: 20 },
  emptyTitle: { fontSize: 18, fontWeight: 'bold', color: '#333' },
  emptyText: { color: '#999', marginTop: 8, textAlign: 'center', width: '70%' },
  
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  headerTitle: { fontSize: 20, fontWeight: '700', color: '#333' },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sortBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#F3E5FF', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12, gap: 4 },
  sortText: { fontSize: 12, color: '#ae3cff', fontWeight: '600' },
  saveBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#ae3cff', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12, gap: 4, minWidth: 70, justifyContent: 'center' },
  saveBtnDisabled: { backgroundColor: '#cba6f7', opacity: 0.7 },
  saveText: { fontSize: 12, color: '#fff', fontWeight: '600' },
  itemCount: { fontSize: 12, color: '#999' },

  dragHint: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#F3E5FF', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, marginBottom: 16, gap: 6 },
  dragHintText: { fontSize: 12, color: '#ae3cff', fontWeight: '500', flex: 1 },

  timelineWrapper: { paddingLeft: 24 }, // Space for timeline line
  
  itemWrapper: { marginBottom: 0, position: 'relative', paddingBottom: 8 },
  
  // Timeline Styles
  timelineDecor: { position: 'absolute', left: -24, top: 0, height: 88, alignItems: 'center', width: 24 },
  dot: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#FFB7C5', alignItems: 'center', justifyContent: 'center', zIndex: 2, borderWidth: 2, borderColor: '#F8F9FA' },
  dotNum: { fontSize: 10, fontWeight: 'bold', color: 'white' },
  line: { width: 2, flex: 1, backgroundColor: '#E0E0E0', marginVertical: 4 },

  // Card
  placeCard: { flexDirection: 'row', backgroundColor: 'white', borderRadius: 16, padding: 12, shadowColor: "#000", shadowOffset: {width: 0, height: 2}, shadowOpacity: 0.05, elevation: 2, alignItems: 'center' },
  placeCardDragging: { opacity: 0.9, borderWidth: 2, borderColor: '#ae3cff', shadowOpacity: 0.3, elevation: 8 },
  placeImage: { width: 64, height: 64, borderRadius: 12, backgroundColor: '#eee' },
  textContainer: { flex: 1, marginLeft: 12, justifyContent: 'center' },
  placeTitle: { fontSize: 15, fontWeight: '600', color: '#333', marginBottom: 4 },
  metaRow: { flexDirection: 'row', marginBottom: 6 },
  metaText: { fontSize: 11, color: '#888', backgroundColor: '#f5f5f5', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, overflow: 'hidden' },
  remarkBtn: { flexDirection: 'row', alignItems: 'center' },
  remarkText: { fontSize: 11, color: '#ccc', marginLeft: 4 },

  // Actions
  actionCol: { justifyContent: 'space-between', alignItems: 'flex-end', height: 64 },
  delBtn: { padding: 4 },
  dragHandle: { padding: 4, backgroundColor: '#F9F9F9', borderRadius: 8 },

  // Transport Row Styles
  transportRow: { 
    flexDirection: 'row', 
    marginLeft: -24, 
    marginTop: -8,
    marginBottom: 8,
    minHeight: 50,
  },
  transportLineConnector: {
    width: 24,
    alignItems: 'center',
    paddingVertical: 4,
  },
  dashedLine: {
    width: 2,
    flex: 1,
    backgroundColor: 'transparent',
    borderLeftWidth: 2,
    borderLeftColor: '#E0E0E0',
    borderStyle: 'dashed',
  },
  transportContent: {
    flex: 1,
    paddingLeft: 8,
    justifyContent: 'center',
  },
  transportLoading: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    gap: 8,
  },
  transportLoadingText: {
    fontSize: 11,
    color: '#999',
  },
  transportCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FAFAFA',
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 10,
    gap: 8,
    borderWidth: 1,
    borderColor: '#f0f0f0',
  },
  transportModes: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  transportMode: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: 6,
    borderRadius: 8,
  },
  transportModeActive: {
    backgroundColor: '#F3E5FF',
  },
  transportModeDriveActive: {
    backgroundColor: '#EBF5FF',
  },
  transportModeText: {
    fontSize: 11,
    color: '#999',
    fontWeight: '500',
  },
  transportModeTextActive: {
    color: '#ae3cff',
    fontWeight: '600',
  },
  transportModeTextDrive: {
    color: '#3b82f6',
    fontWeight: '600',
  },
  transportDivider: {
    width: 1,
    height: 16,
    backgroundColor: '#E0E0E0',
  },
  distanceBadge: {
    backgroundColor: '#f5f5f5',
    paddingVertical: 3,
    paddingHorizontal: 6,
    borderRadius: 6,
  },
  distanceText: {
    fontSize: 10,
    color: '#666',
    fontWeight: '500',
  },
  navigateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F3E5FF',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 12,
    marginLeft: 'auto',
  },
  navigateBtnText: {
    fontSize: 11,
    color: '#ae3cff',
    fontWeight: '600',
  },
  
  // Legacy transport info (keep for fallback)
  transportInfo: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10, borderWidth: 1, borderColor: '#f0f0f0' },
  transText: { fontSize: 10, color: '#666', marginLeft: 4 },

  // Plan Selector Styles
  planSelectorOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.5)',
    zIndex: 1000,
    justifyContent: 'center',
    alignItems: 'center',
  },
  planSelectorContainer: {
    backgroundColor: '#fff',
    borderRadius: 20,
    width: '90%',
    maxHeight: '70%',
    overflow: 'hidden',
  },
  planSelectorHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  planSelectorTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#333',
  },
  planSelectorClose: {
    padding: 4,
  },
  planSelectorLoading: {
    padding: 40,
    alignItems: 'center',
  },
  planSelectorLoadingText: {
    marginTop: 12,
    fontSize: 14,
    color: '#666',
  },
  planSelectorEmpty: {
    padding: 40,
    alignItems: 'center',
  },
  planSelectorEmptyTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    marginTop: 12,
  },
  planSelectorEmptyText: {
    fontSize: 13,
    color: '#999',
    marginTop: 4,
    textAlign: 'center',
  },
  refreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F3E5FF',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    marginTop: 16,
  },
  refreshBtnText: {
    fontSize: 14,
    color: '#ae3cff',
    fontWeight: '600',
  },
  planList: {
    maxHeight: 300,
  },
  planItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#f5f5f5',
  },
  planItemIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  planItemContent: {
    flex: 1,
    marginLeft: 12,
  },
  planItemName: {
    fontSize: 15,
    fontWeight: '600',
    color: '#333',
  },
  planItemCity: {
    fontSize: 13,
    color: '#666',
    marginTop: 2,
  },
  planItemDate: {
    fontSize: 11,
    color: '#999',
    marginTop: 2,
  },
});

export default RoadmapDay;