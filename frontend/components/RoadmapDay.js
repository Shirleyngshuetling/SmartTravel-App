import React, { useState, useRef, useEffect, useMemo } from 'react';
import { View, Text, StyleSheet, ScrollView, Image, TouchableOpacity, Alert, Animated, PanResponder, ActivityIndicator, Linking, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTripContext } from '../contexts/TripContext';
import analyticsService from '../utils/AnalyticsService';

const RoadmapDay = ({ dayIndex }) => {
  const { dayAssignments, reorderPlaces, removePlaceFromTrip, sortDay, calculateLegStats } = useTripContext();
  const places = dayAssignments.days[dayIndex] || [];
  const [draggedIndex, setDraggedIndex] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [legStats, setLegStats] = useState({});
  const [isLoadingStats, setIsLoadingStats] = useState(false);
  const draggedY = useRef(new Animated.Value(0)).current;
  const itemHeight = 100;

  useEffect(() => {
    const fetchLegStats = async () => {
      if (places.length < 2) { setLegStats({}); return; }
      setIsLoadingStats(true);
      try { setLegStats(await calculateLegStats(places)); }
      catch { setLegStats({}); }
      finally { setIsLoadingStats(false); }
    };
    fetchLegStats();
  }, [places, calculateLegStats]);

  const openMapDirections = (lat1, lon1, lat2, lon2) => {
    const origin = `${lat1},${lon1}`; const destination = `${lat2},${lon2}`;
    const url = Platform.OS === 'ios' ? `http://maps.apple.com/?saddr=${origin}&daddr=${destination}&dirflg=r` : `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${destination}&travelmode=transit`;
    Linking.canOpenURL(url).then(s => s ? Linking.openURL(url) : Alert.alert('Error', 'Cannot open maps app'));
  };

  const formatTime = (minutes) => minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)}h ${minutes % 60 > 0 ? minutes % 60 + 'm' : ''}`;

  // Stable PanResponder refs — one per place, keyed by place id
  const panRespondersRef = useRef({});
  const dragIndexRef = useRef(null);

  const panResponders = useMemo(() => {
    const responders = {};
    places.forEach((place, index) => {
      // Reuse existing responder if same place at same index
      const key = `${place.id}-${index}`;
      if (panRespondersRef.current[key]) {
        responders[key] = panRespondersRef.current[key];
        return;
      }
      responders[key] = PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 5,
        onPanResponderGrant: () => {
          dragIndexRef.current = index;
          setDraggedIndex(index);
          setIsDragging(true);
          draggedY.setValue(0);
        },
        onPanResponderMove: (_, gestureState) => draggedY.setValue(gestureState.dy),
        onPanResponderRelease: (_, gestureState) => {
          const currentIdx = dragIndexRef.current;
          const newIndex = Math.max(0, Math.min(places.length - 1, currentIdx + Math.round(gestureState.dy / itemHeight)));
          if (newIndex !== currentIdx) {
            analyticsService.trackManualReorder(places[currentIdx], dayIndex, currentIdx, newIndex);
            reorderPlaces(dayIndex, currentIdx, newIndex);
          }
          Animated.spring(draggedY, { toValue: 0, useNativeDriver: true }).start(() => {
            setDraggedIndex(null);
            setIsDragging(false);
          });
        },
      });
    });
    panRespondersRef.current = responders;
    return responders;
  }, [places.map(p => p.id).join(','), dayIndex]);

  if (places.length === 0) {
    return (
      <View style={styles.emptyContainer}>
        <Ionicons name="map-outline" size={48} color="#E0E0E0" style={{marginBottom: 16}} />
        <Text style={styles.emptyTitle}>Your day is empty</Text>
        <Text style={styles.emptyText}>Switch to Overview to add places to Day {dayIndex + 1}</Text>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={{paddingBottom: 120, paddingTop: 20}} showsVerticalScrollIndicator={false} scrollEnabled={!isDragging}>
      <View style={styles.headerRow}>
          <Text style={styles.headerTitle}>Day {dayIndex + 1}</Text>
          <TouchableOpacity onPress={() => sortDay(dayIndex, 'distance')} style={styles.sortBtn}>
            <Ionicons name="options-outline" size={16} color="#333" />
          </TouchableOpacity>
      </View>

      <View style={styles.timelineWrapper}>
        {places.map((place, index) => {
           const panKey = `${place.id}-${index}`;
           const responder = panResponders[panKey];
           return (
             <View key={`${place.id}-${index}`} style={styles.itemWrapper}>
                <Animated.View style={[
                  styles.placeCard,
                  draggedIndex === index && styles.placeCardDragging,
                  draggedIndex === index && { transform: [{ translateY: draggedY }, { scale: 1.02 }], zIndex: 1000 }
                ]}>
                    <Image source={place.image} style={styles.placeImage} />

                    <View style={styles.textContainer}>
                        <Text style={styles.placeTitle} numberOfLines={1}>{place.name || place.title || 'Place'}</Text>
                        <Text style={styles.metaText}>{place.duration || '1-2h'} · {place.priceLevel || '$$'}</Text>
                    </View>

                    <View style={styles.actionCol}>
                        <TouchableOpacity onPress={() => { analyticsService.trackItineraryRemove(place, dayIndex); removePlaceFromTrip(place.id, `day${dayIndex}`); }} style={styles.delBtn}>
                            <Ionicons name="close-circle" size={24} color="#E0E0E0" />
                        </TouchableOpacity>
                        {responder && (
                          <View {...responder.panHandlers} style={styles.dragHandle}>
                              <Ionicons name="menu" size={20} color={draggedIndex === index ? "#333" : "#999"} />
                          </View>
                        )}
                    </View>
                </Animated.View>

                {/* Timeline Dots */}
                <View style={styles.timelineDecor}>
                    <View style={styles.dot}><Text style={styles.dotNum}>{index + 1}</Text></View>
                </View>

                {/* Transport Row */}
                {index !== places.length - 1 && (
                    <View style={styles.transportRow}>
                        <View style={styles.transportLineConnector}><View style={styles.dashedLine} /></View>
                        <View style={styles.transportContent}>
                            {isLoadingStats ? (
                                <View style={styles.transportLoading}><ActivityIndicator size="small" color="#999" /></View>
                            ) : (() => {
                                const nextPlace = places[index + 1];
                                const stats = legStats[`${place.id}-${nextPlace.id}`];
                                if (!stats) return null;
                                const isWalkBest = stats.bestMode === 'walk';
                                return (
                                    <View style={styles.transportCard}>
                                        <View style={styles.transportModeInfo}>
                                            <Ionicons name={isWalkBest ? "walk" : "car"} size={14} color="#666" />
                                            <Text style={styles.transportModeText}>{isWalkBest ? formatTime(stats.walkTime) : formatTime(stats.driveTime)}</Text>
                                        </View>
                                        <Text style={styles.distanceText}>{stats.distance >= 1000 ? `${(stats.distance / 1000).toFixed(1)} km` : `${stats.distance} m`}</Text>
                                        <TouchableOpacity style={styles.navigateBtn} onPress={() => { analyticsService.trackNavigateClick(place, nextPlace, dayIndex); openMapDirections(place.lat, place.lon, nextPlace.lat, nextPlace.lon); }}>
                                            <Text style={styles.navigateBtnText}>Dir</Text>
                                            <Ionicons name="arrow-forward" size={12} color="#333" />
                                        </TouchableOpacity>
                                    </View>
                                );
                            })()}
                        </View>
                    </View>
                )}
             </View>
           );
        })}
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: 32, backgroundColor: '#FFFFFF' },

  emptyContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', marginTop: 100 },
  emptyTitle: { fontSize: 20, fontWeight: '700', color: '#333' },
  emptyText: { color: '#888', marginTop: 8, textAlign: 'center', fontSize: 14 },

  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  headerTitle: { fontSize: 17, fontWeight: '700', color: '#333' },
  sortBtn: { padding: 6, backgroundColor: '#F5F5F5', borderRadius: 16 },

  timelineWrapper: { paddingLeft: 20 },
  itemWrapper: { marginBottom: 0, position: 'relative', paddingBottom: 8 },

  timelineDecor: { position: 'absolute', left: -20, top: 16, height: 88, alignItems: 'center', width: 24 },
  dot: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#333', alignItems: 'center', justifyContent: 'center', zIndex: 2, borderWidth: 2, borderColor: '#FFFFFF' },
  dotNum: { fontSize: 10, fontWeight: '700', color: 'white' },

  placeCard: { flexDirection: 'row', backgroundColor: 'white', borderRadius: 16, padding: 12, borderWidth: 1, borderColor: '#F0F0F0', alignItems: 'center' },
  placeCardDragging: { borderColor: '#333', shadowColor: "#000", shadowOffset: {width: 0, height: 4}, shadowOpacity: 0.1, shadowRadius: 8, elevation: 8 },
  placeImage: { width: 64, height: 64, borderRadius: 12, backgroundColor: '#F0F0F0' },
  textContainer: { flex: 1, marginLeft: 16, justifyContent: 'center' },
  placeTitle: { fontSize: 16, fontWeight: '600', color: '#333', marginBottom: 6 },
  metaText: { fontSize: 12, color: '#888', fontWeight: '500' },

  actionCol: { justifyContent: 'space-between', alignItems: 'flex-end', height: 64 },
  delBtn: { padding: 0 },
  dragHandle: { padding: 8 },

  transportRow: { flexDirection: 'row', marginLeft: -20, marginTop: -8, marginBottom: 8, minHeight: 40 },
  transportLineConnector: { width: 20, alignItems: 'center', paddingVertical: 4 },
  dashedLine: { width: 1.5, flex: 1, backgroundColor: '#E0E0E0' },
  transportContent: { flex: 1, paddingLeft: 16, justifyContent: 'center' },
  transportLoading: { paddingVertical: 8 },

  transportCard: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', backgroundColor: '#FAFAFA', borderRadius: 16, paddingVertical: 6, paddingHorizontal: 12, gap: 12, borderWidth: 1, borderColor: '#F0F0F0' },
  transportModeInfo: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  transportModeText: { fontSize: 12, color: '#666', fontWeight: '600' },
  distanceText: { fontSize: 12, color: '#999' },
  navigateBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#F0F0F0', paddingVertical: 4, paddingHorizontal: 8, borderRadius: 10 },
  navigateBtnText: { fontSize: 11, color: '#333', fontWeight: '700' },
});

export default RoadmapDay;
