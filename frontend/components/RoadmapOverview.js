import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Image,
  TouchableOpacity,
  Dimensions
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTripContext } from '../contexts/TripContext';
import { FontFamily, Color } from '../GlobalStyles';
import analyticsService from '../utils/AnalyticsService';
import { useTranslation } from 'react-i18next';

/**
 * RoadmapOverview component for trip planning overview
 * @component
 * @param {Object} props - Component props
 * @param {Function} props.onChangeTab - Tab change handler
 * @returns {JSX.Element} Roadmap overview UI
 */
const RoadmapOverview = ({ onChangeTab }) => {
  const { t } = useTranslation();
  const { dayAssignments, movePlace } = useTripContext();
  const [selectedPlaceId, setSelectedPlaceId] = useState(null);

  /**
   * Handles place selection for assignment
   * @param {string} id - Place ID
   */
  const handleSelectPlace = (id) => {
    setSelectedPlaceId(selectedPlaceId === id ? null : id);
  };

  /**
   * Handles day press for navigation or place assignment
   * @param {number} dayIndex - Day index (0-based)
   * @param {string} dayLabel - Day label
   */
  const handleDayPress = (dayIndex, dayLabel) => {
    if (selectedPlaceId) {
      // Track itinerary_add event
      const place = dayAssignments.unscheduled.find(p => p.id === selectedPlaceId);
      if (place) {
        analyticsService.trackItineraryAdd(place, dayIndex);
      }
      movePlace(selectedPlaceId, 'unscheduled', `day${dayIndex}`);
      setSelectedPlaceId(null);
    } else {
      onChangeTab(dayLabel);
    }
  };

  return (
    <View style={styles.container}>
      
      {/* 1. Top Reel (Premium Look) */}
      <View style={styles.reelContainer}>
        <View style={styles.reelHeader}>
            <Text style={styles.reelTitle}>{t('unscheduled_places')}</Text>
            <Text style={styles.reelSubtitle}>
                {selectedPlaceId ? t('tap_day_assign') : `${dayAssignments.unscheduled.length} places`}
            </Text>
        </View>
        
        <ScrollView 
            horizontal 
            showsHorizontalScrollIndicator={false} 
            contentContainerStyle={styles.reelContent}
        >
           {dayAssignments.unscheduled.length === 0 ? (
               <View style={styles.emptyStateReel}>
                   <Ionicons name="map-outline" size={20} color="#ccc" />
                   <Text style={styles.emptyReelText}>{t('no_unscheduled_places')}</Text>
               </View>
           ) : (
               dayAssignments.unscheduled.map((place, idx) => (
                   <TouchableOpacity 
                        key={`${place.id}-${idx}`} 
                        style={[
                            styles.placeCard, 
                            selectedPlaceId === place.id && styles.selectedCard
                        ]}
                        onPress={() => handleSelectPlace(place.id)}
                        activeOpacity={0.8}
                   >
                        <Image source={place.image} style={styles.cardImage} />
                        <View style={styles.cardOverlay}>
                             <Text style={styles.cardTitle} numberOfLines={1}>
                                {place.name || place.title || "Place"}
                             </Text>
                        </View>
                        {selectedPlaceId === place.id && (
                            <View style={styles.checkBadge}>
                                <Ionicons name="checkmark" size={12} color="white" />
                            </View>
                        )}
                   </TouchableOpacity>
               ))
           )}
        </ScrollView>
      </View>

      {/* 2. Days List */}
      <ScrollView 
        style={styles.mainScroll} 
        contentContainerStyle={{paddingBottom: 120, paddingTop: 16}}
        showsVerticalScrollIndicator={false}
      >
        {dayAssignments.days.map((places, index) => {
          const placeCount = places.length;
          const placeName = places[0]?.name || places[0]?.title || 'Place';
          const subtitle = placeCount > 0 
              ? `${placeCount} stop${placeCount > 1 ? 's' : ''} · ${placeName.substring(0,15)}...` 
              : t('tap_to_plan_this_day');

          return (
            <TouchableOpacity 
              key={`day${index}`}
              style={[
                  styles.dayRow,
                  selectedPlaceId && styles.targetDayRow
              ]}
              onPress={() => handleDayPress(index, `Day ${index + 1}`)}
              activeOpacity={0.9}
            >
               <View style={styles.dayInfo}>
                  <Text style={styles.dayLabel}>{t('day')} {index + 1}</Text>
                  <Text style={styles.daySubLabel}>{subtitle}</Text>
               </View>

               <View style={styles.rightSection}>
                   {selectedPlaceId ? (
                       <View style={styles.assignBadge}>
                           <Text style={styles.assignText}>{t('assign')}</Text>
                           <Ionicons name="arrow-down-circle" size={14} color="white" />
                       </View>
                   ) : (
                       <View style={styles.previewStack}>
                           {places.slice(0, 3).map((p, i) => (
                               <Image key={`${p.id}-${i}`} source={p.image} style={[styles.miniThumb, {zIndex: 3-i, marginLeft: i===0?0:-10}]} />
                           ))}
                           {placeCount === 0 && <Ionicons name="add-circle-outline" size={24} color="#ddd" />}
                       </View>
                   )}
               </View>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
};

/**
 * Stylesheet for RoadmapOverview component
 * @type {Object}
 */
const styles = StyleSheet.create({
  container: { flex: 1 },
  
  // Reel Styles
  reelContainer: { backgroundColor: 'white', paddingVertical: 16, shadowColor: "#000", shadowOffset: {width: 0, height: 4}, shadowOpacity: 0.05, elevation: 4, zIndex: 10 },
  reelHeader: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 20, marginBottom: 12, alignItems: 'center' },
  reelTitle: { fontWeight: '700', fontSize: 15, color: '#333' },
  reelSubtitle: { fontSize: 12, color: '#ae3cff', fontWeight: '600' },
  reelContent: { paddingHorizontal: 16 },
  
  emptyStateReel: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, gap: 8 },
  emptyReelText: { color: '#999', fontStyle: 'italic' },

  placeCard: { width: 100, height: 100, borderRadius: 12, marginRight: 12, backgroundColor: '#f0f0f0', overflow: 'hidden', position: 'relative' },
  selectedCard: { borderWidth: 3, borderColor: '#ae3cff' },
  cardImage: { width: '100%', height: '100%' },
  cardOverlay: { position: 'absolute', bottom: 0, width: '100%', backgroundColor: 'rgba(0,0,0,0.6)', padding: 4 },
  cardTitle: { color: 'white', fontSize: 10, fontWeight: '600', textAlign: 'center' },
  checkBadge: { position: 'absolute', top: 6, right: 6, backgroundColor: '#ae3cff', width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: 'white' },

  // Main List
  mainScroll: { flex: 1, paddingHorizontal: 20 },
  dayRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: 'white', padding: 16, borderRadius: 16, marginBottom: 12, shadowColor: "#000", shadowOffset: {width: 0, height: 2}, shadowOpacity: 0.03, elevation: 2 },
  targetDayRow: { backgroundColor: '#F3E5FF', borderColor: '#ae3cff', borderWidth: 1 },
  
  dayLabel: { fontSize: 18, fontFamily: FontFamily.interSemiBold, fontWeight: '700', color: '#333', marginBottom: 4 },
  daySubLabel: { fontSize: 12, color: '#888' },
  
  rightSection: { flexDirection: 'row', alignItems: 'center' },
  assignBadge: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#ae3cff', paddingVertical: 6, paddingHorizontal: 10, borderRadius: 20, gap: 4 },
  assignText: { color: 'white', fontSize: 10, fontWeight: 'bold' },
  
  previewStack: { flexDirection: 'row', alignItems: 'center' },
  miniThumb: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: 'white' }
});

export default RoadmapOverview;