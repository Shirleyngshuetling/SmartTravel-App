import React from 'react';
import {
  View, Text, StyleSheet, ScrollView, Image, TouchableOpacity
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
  const { dayAssignments, reorderPlaces, removePlaceFromTrip } = useTripContext();
  const places = dayAssignments.days[dayIndex] || [];

  /**
   * Moves place up in the itinerary
   * @param {number} index - Current index of the place
   */
  const handleMoveUp = (index) => {
    if (index > 0) reorderPlaces(dayIndex, index, index - 1);
  };

  /**
   * Moves place down in the itinerary
   * @param {number} index - Current index of the place
   */
  const handleMoveDown = (index) => {
    if (index < places.length - 1) reorderPlaces(dayIndex, index, index + 1);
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
    >
      <View style={styles.headerRow}>
          <Text style={styles.headerTitle}>Day {dayIndex + 1} Schedule</Text>
          <Text style={styles.itemCount}>{places.length} stops</Text>
      </View>
      
      <View style={styles.timelineWrapper}>
        {places.map((place, index) => (
           <View key={`${place.id}-${index}`} style={styles.itemWrapper}>
                
                {/* Place Row */}
                <View style={styles.placeCard}>
                    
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
                        
                        <View style={styles.sortControls}>
                            <TouchableOpacity 
                                onPress={() => handleMoveUp(index)} 
                                disabled={index === 0}
                                style={[styles.arrowBtn, index === 0 && styles.arrowDisabled]}
                            >
                                <Ionicons name="chevron-up" size={16} color={index === 0 ? "#eee" : "#ae3cff"} />
                            </TouchableOpacity>
                            <TouchableOpacity 
                                onPress={() => handleMoveDown(index)} 
                                disabled={index === places.length - 1}
                                style={[styles.arrowBtn, index === places.length - 1 && styles.arrowDisabled]}
                            >
                                <Ionicons name="chevron-down" size={16} color={index === places.length - 1 ? "#eee" : "#ae3cff"} />
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>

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
  
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 20 },
  headerTitle: { fontSize: 20, fontWeight: '700', color: '#333' },
  itemCount: { fontSize: 12, color: '#999' },

  timelineWrapper: { paddingLeft: 16 }, // Space for timeline line
  
  itemWrapper: { marginBottom: 0, position: 'relative', paddingBottom: 24 },
  
  // Timeline Styles
  timelineDecor: { position: 'absolute', left: -24, top: 0, bottom: 0, alignItems: 'center', width: 24 },
  dot: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#FFB7C5', alignItems: 'center', justifyContent: 'center', zIndex: 2, borderWidth: 2, borderColor: '#F8F9FA' },
  dotNum: { fontSize: 10, fontWeight: 'bold', color: 'white' },
  line: { width: 2, flex: 1, backgroundColor: '#E0E0E0', marginVertical: 4 },

  // Card
  placeCard: { flexDirection: 'row', backgroundColor: 'white', borderRadius: 16, padding: 12, shadowColor: "#000", shadowOffset: {width: 0, height: 2}, shadowOpacity: 0.05, elevation: 2, alignItems: 'center' },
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
  sortControls: { flexDirection: 'row', backgroundColor: '#F9F9F9', borderRadius: 8, padding: 2 },
  arrowBtn: { padding: 4 },
  arrowDisabled: { opacity: 0.3 },

  // Transport
  transportInfo: { position: 'absolute', left: 16, bottom: -12, flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, borderWidth: 1, borderColor: '#f0f0f0', zIndex: 1 },
  transText: { fontSize: 10, color: '#666', marginLeft: 4 }
});

export default RoadmapDay;