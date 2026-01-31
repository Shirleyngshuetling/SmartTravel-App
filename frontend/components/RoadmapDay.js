import React, { useState, useRef } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Image, TouchableOpacity, Alert, Animated, PanResponder
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTripContext } from '../contexts/TripContext';

/**
 * RoadmapDay component for displaying daily itinerary
 * @component
 * @param {Object} props - Component props
 * @param {number} props.dayIndex - Index of the day (0-based)
 * @returns {JSX.Element} Daily roadmap UI
 */
const RoadmapDay = ({ dayIndex }) => {
  const { dayAssignments, reorderPlaces, removePlaceFromTrip, sortDay, sortMode } = useTripContext();
  const places = dayAssignments.days[dayIndex] || [];
  const [draggedIndex, setDraggedIndex] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const scrollViewRef = useRef(null);
  const draggedY = useRef(new Animated.Value(0)).current;
  const itemHeight = 100; // Approximate height of each item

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

  if (places.length === 0) {
    return (
      <View style={styles.emptyContainer}>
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
      <View style={styles.headerRow}>
          <Text style={styles.headerTitle}>Day {dayIndex + 1} Schedule</Text>
          <View style={styles.headerActions}>
            <TouchableOpacity onPress={handleSort} style={styles.sortBtn}>
              <Ionicons name="swap-vertical" size={16} color="#ae3cff" />
              <Text style={styles.sortText}>Sort</Text>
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
                        <TouchableOpacity onPress={() => removePlaceFromTrip(place.id, `day${dayIndex}`)} style={styles.delBtn}>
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
                    {index !== places.length - 1 && <View style={styles.line} />}
                </View>

                {/* Transport (Visual) */}
                {index !== places.length - 1 && (
                    <View style={styles.transportInfo}>
                        <Ionicons name="walk" size={12} color="#ae3cff" />
                        <Text style={styles.transText}>10 min walk</Text>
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
  itemCount: { fontSize: 12, color: '#999' },

  dragHint: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#F3E5FF', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, marginBottom: 16, gap: 6 },
  dragHintText: { fontSize: 12, color: '#ae3cff', fontWeight: '500', flex: 1 },

  timelineWrapper: { paddingLeft: 16 }, // Space for timeline line
  
  itemWrapper: { marginBottom: 0, position: 'relative', paddingBottom: 24 },
  
  // Timeline Styles
  timelineDecor: { position: 'absolute', left: -24, top: 0, bottom: 0, alignItems: 'center', width: 24 },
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

  // Transport
  transportInfo: { position: 'absolute', left: 16, bottom: -12, flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, borderWidth: 1, borderColor: '#f0f0f0', zIndex: 1 },
  transText: { fontSize: 10, color: '#666', marginLeft: 4 }
});

export default RoadmapDay;