import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, Image, TouchableOpacity, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTripContext } from '../contexts/TripContext';
import { usePlaces } from '../contexts/PlacesContext';
import { resolveImageUrl } from '../utils/imageUtils';
import { FontFamily } from '../GlobalStyles';
import analyticsService from '../utils/AnalyticsService';
import { useTranslation } from 'react-i18next';

/**
 * RoadmapOverview component for trip planning overview
 * @component
 * @param {Object} props - Component props
 * @param {Function} props.onChangeTab - Tab change handler
 * @returns {JSX.Element} Roadmap overview UI
 */
const ScheduleOverviewSection = ({
  mode = 'planning',
  completedPlaceIds = {},
  onChangeTab,
  onSwitchToTripbag,
  onExportPress,
  onAutoArrangePress,
}) => {
  const { t } = useTranslation();
  const { dayAssignments, movePlace, removePlaceFromTrip, addPlaceToTrip } = useTripContext();
  const { getPlace, fetchPlaceDetails } = usePlaces();
  const [selectedPlaceId, setSelectedPlaceId] = useState(null);
  const isActiveMode = mode === 'active';

  const getPlaceCompletionKey = (place) => (place?.schedule_id ? String(place.schedule_id) : null);
  const getCompletedCount = (places = []) => places.reduce((sum, place) => {
    const key = getPlaceCompletionKey(place);
    return sum + (key && completedPlaceIds[key] ? 1 : 0);
  }, 0);

  const totalPlacesCount = dayAssignments.days.reduce((sum, dayPlaces) => sum + dayPlaces.length, 0);
  const completedPlacesCount = dayAssignments.days.reduce((sum, dayPlaces) => sum + getCompletedCount(dayPlaces), 0);

  const getPlaceImage = (place) => {
    const details = getPlace(place.place_id || place.id);
    if (details?.image) return { uri: resolveImageUrl(details.image) };
    return typeof place.image === 'string' ? { uri: place.image } : place.image;
  };

  useEffect(() => {
    const allPlaces = [
      ...dayAssignments.unscheduled,
      ...dayAssignments.days.flat(),
    ];
    allPlaces.forEach(place => {
      const id = place.place_id || place.id;
      if (id && !getPlace(id)) fetchPlaceDetails(id).catch(() => null);
    });
  }, [dayAssignments]);

  const handleSelectPlace = (id) => {
    if (isActiveMode) return;
    setSelectedPlaceId(selectedPlaceId === id ? null : id);
  };

  const handleDeletePlace = (place) => {
    Alert.alert(t('removePlaceTitle'), t('removePlaceMessage', { placeName: place.name || t('defaultPlaceName') }), [
      { text: t('cancel'), style: "cancel" },
      { text: t('remove'), style: "destructive", onPress: () => {
          removePlaceFromTrip(place.id, 'unscheduled');
          setSelectedPlaceId(null);
      }}
    ]);
  };

  const handleCopyPlace = (place) => {
    const duplicatedPlace = { ...place, id: `${place.id}_copy_${Date.now()}` };
    addPlaceToTrip(duplicatedPlace);
    setSelectedPlaceId(null);
  };

  const handleDayPress = (dayIndex, dayLabel) => {
    if (isActiveMode) {
      onChangeTab(dayLabel);
      return;
    }

    if (selectedPlaceId) {
      const place = dayAssignments.unscheduled.find(p => p.id === selectedPlaceId);
      if (place) analyticsService.trackItineraryAdd(place, dayIndex);
      movePlace(selectedPlaceId, 'unscheduled', `day${dayIndex}`);
      setSelectedPlaceId(null);
    } else {
      onChangeTab(dayLabel);
    }
  };

  if (isActiveMode) {
    const completionPercent = totalPlacesCount > 0 ? Math.round((completedPlacesCount / totalPlacesCount) * 100) : 0;

    return (
      <View style={styles.container}>
        <View style={styles.activeHeaderContainer}>
          <Text style={styles.activeHeaderTitle}>Travel Mode</Text>
          <Text style={styles.activeHeaderSub}>
            {completedPlacesCount}/{totalPlacesCount} places visited
          </Text>
          <View style={styles.activeProgressTrack}>
            <View style={[styles.activeProgressFill, { width: `${completionPercent}%` }]} />
          </View>
        </View>

        <ScrollView style={styles.mainScroll} contentContainerStyle={{ paddingBottom: 120, paddingTop: 8 }} showsVerticalScrollIndicator={false}>
          {dayAssignments.days.map((places, index) => {
            const placeCount = places.length;
            const completed = getCompletedCount(places);
            const progressPercent = placeCount > 0 ? Math.round((completed / placeCount) * 100) : 0;
            const isCompleted = placeCount > 0 && completed === placeCount;

            return (
              <TouchableOpacity
                key={`active-day${index}`}
                style={styles.activeDayRow}
                onPress={() => handleDayPress(index, `Day ${index + 1}`)}
                activeOpacity={0.85}
              >
                <View style={styles.activeDayHeaderRow}>
                  <Text style={styles.activeDayLabel}>Day {index + 1}</Text>
                  <Text style={styles.activeDayCount}>{completed}/{placeCount || 0}</Text>
                </View>
                <View style={styles.activeDayProgressTrack}>
                  <View style={[styles.activeDayProgressFill, { width: `${progressPercent}%` }]} />
                </View>
                <View style={styles.activeDayFooterRow}>
                  <Text style={styles.activeDayStatus}>
                    {placeCount === 0 ? 'No places planned yet' : isCompleted ? 'Completed' : 'In progress'}
                  </Text>
                  <View style={styles.activeDayActionBadge}>
                    <Ionicons name={isCompleted ? 'checkmark-circle' : 'navigate-outline'} size={14} color="#1E5E37" />
                    <Text style={styles.activeDayActionText}>{isCompleted ? 'Review' : 'Open day'}</Text>
                  </View>
                </View>
              </TouchableOpacity>
            );
          })}

          <TouchableOpacity style={styles.exportBtn} onPress={onExportPress}>
            <Ionicons name="download-outline" size={16} color="#333" />
            <Text style={styles.exportBtnText}>Export</Text>
          </TouchableOpacity>
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      
      {/* 1. Unscheduled Reel (Minimalist Clean Section) */}
      <View style={styles.reelContainer}>
        <View style={styles.reelHeader}>
            <View style={styles.reelTitleRow}>
              <Text style={styles.reelTitle}>{t('unscheduledPlaces')}</Text>
              <View style={styles.badge}><Text style={styles.badgeText}>{dayAssignments.unscheduled.length}</Text></View>
              {onAutoArrangePress && (
                <TouchableOpacity style={styles.autoArrangeBtn} onPress={onAutoArrangePress}>
                  <Ionicons name="sparkles" size={12} color="#333" />
                  <Text style={styles.autoArrangeBtnText}>t('Auto Arrange')</Text>
                </TouchableOpacity>
              )}
            </View>
            {onSwitchToTripbag && (
              <TouchableOpacity onPress={onSwitchToTripbag} style={styles.addBtn}>
                <Ionicons name="add" size={18} color="#333" />
              </TouchableOpacity>
            )}
        </View>
        
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.reelContent}>
           {dayAssignments.unscheduled.length === 0 ? (
               <TouchableOpacity onPress={onSwitchToTripbag} style={styles.emptyStateReel}>
                   <View style={styles.emptyIconCircle}>
                     <Ionicons name="bag-add-outline" size={24} color="#999" />
                   </View>
                   <Text style={styles.emptyReelText}>{t('tapDayToAssign')}</Text>
               </TouchableOpacity>
           ) : (
               dayAssignments.unscheduled.map((place, idx) => {
                 const isSelected = selectedPlaceId === place.id;
                 return (
                   <TouchableOpacity 
                        key={`${place.id}-${idx}`} 
                        style={styles.placeCardWrapper}
                        onPress={() => handleSelectPlace(place.id)}
                        activeOpacity={0.9}
                   >
                        <View style={styles.imageContainer}>
                            <Image source={getPlaceImage(place)} style={styles.cardImage} />
                            
                            {/* Selected State Overlay */}
                            {isSelected && (
                                <View style={styles.actionOverlay}>
                                    <TouchableOpacity style={styles.iconAction} onPress={(e) => { e.stopPropagation(); handleDeletePlace(place); }}>
                                       <Ionicons name="trash-outline" size={20} color="white" />
                                    </TouchableOpacity>
                                    <View style={styles.actionDivider} />
                                    <TouchableOpacity style={styles.iconAction} onPress={(e) => { e.stopPropagation(); handleCopyPlace(place); }}>
                                       <Ionicons name="copy-outline" size={20} color="white" />
                                    </TouchableOpacity>
                                </View>
                            )}
                            {isSelected && <View style={styles.selectedRing} />}
                        </View>
                        
                        <View style={styles.cardTextContent}>
                             <Text style={styles.cardTitle} numberOfLines={1}>{place.name || place.title || t('defaultPlaceName')}</Text>
                             <Text style={styles.cardSub} numberOfLines={1}>{place.category || place.displayCategory || t('pointOfInterest')}</Text>
                        </View>
                   </TouchableOpacity>
                 );
               })
           )}
        </ScrollView>
        {selectedPlaceId && (
            <Text style={styles.instructionText}>{t('tapDayBelowToAssign')}</Text>
        )}
      </View>

      {/* 2. Days List (Clean Flat List) */}
      <ScrollView style={styles.mainScroll} contentContainerStyle={{paddingBottom: 120, paddingTop: 16}} showsVerticalScrollIndicator={false}>
        {dayAssignments.days.map((places, index) => {
          const placeCount = places.length;
          const placeName = places[0]?.name || places[0]?.title || t('defaultPlaceName');
          const subtitle = placeCount > 0 
              ? t('stops', { count: placeCount, s: placeCount > 1 ? 's' : '', placeName: placeName.substring(0,15) + '...' }) 
              : t('tapToPlanThisDay')

          return (
            <TouchableOpacity 
              key={`day${index}`}
              style={[styles.dayRow, selectedPlaceId && styles.targetDayRow]}
              onPress={() => handleDayPress(index, `Day ${index + 1}`)}
              activeOpacity={0.9}
            >
               <View style={styles.dayInfo}>
                  <Text style={styles.dayLabel}>{t('dayLabel', { day: index + 1 })}</Text>
                  <Text style={styles.daySubLabel}>{subtitle}</Text>
               </View>

               <View style={styles.rightSection}>
                   {selectedPlaceId ? (
                       <View style={styles.assignBadge}>
                           <Text style={styles.assignText}>{t('assign')}</Text>
                           <Ionicons name="arrow-down-circle" size={14} color="#333" />
                       </View>
                   ) : (
                       <View style={styles.previewStack}>
                           {places.slice(0, 3).map((p, i) => (
                               <Image key={`${p.id}-${i}`} source={getPlaceImage(p)} style={[styles.miniThumb, {zIndex: 3-i, marginLeft: i===0?0:-12}]} />
                           ))}
                           {placeCount === 0 && <Ionicons name="add-circle-outline" size={28} color="#E0E0E0" />}
                       </View>
                   )}
               </View>
            </TouchableOpacity>
          );
        })}

        <TouchableOpacity style={styles.exportBtn} onPress={onExportPress}>
          <Ionicons name="download-outline" size={16} color="#333" />
          <Text style={styles.exportBtnText}>{t('export')}</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  
  reelContainer: { paddingTop: 20, paddingBottom: 24, borderBottomWidth: 1, borderBottomColor: '#F5F5F5' },
  reelHeader: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 32, marginBottom: 16, alignItems: 'center' },
  reelTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  reelTitle: { fontWeight: '800', fontSize: 12, letterSpacing: 1, color: '#888' }, // PRO Airbnb uppercase look
  badge: { backgroundColor: '#F0F0F0', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 12 },
  badgeText: { fontSize: 11, fontWeight: '700', color: '#666' },
  autoArrangeBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#F5F5F5', paddingVertical: 4, paddingHorizontal: 8, borderRadius: 12 },
  autoArrangeBtnText: { fontSize: 11, fontWeight: '700', color: '#333' },
  addBtn: { padding: 4, backgroundColor: '#F5F5F5', borderRadius: 20 },
  
  reelContent: { paddingHorizontal: 32, gap: 16 }, 
  emptyStateReel: { width: 140, height: 100, borderRadius: 12, borderWidth: 1, borderColor: '#E0E0E0', borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FAFAFA' },
  emptyIconCircle: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#F0F0F0', alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  emptyReelText: { color: '#888', fontSize: 12, fontWeight: '500' },

  placeCardWrapper: { width: 140 },
  imageContainer: { width: 140, height: 100, borderRadius: 12, backgroundColor: '#f0f0f0', overflow: 'hidden', position: 'relative', borderWidth: 1, borderColor: '#F0F0F0' },
  cardImage: { width: '100%', height: '100%' },
  selectedRing: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderWidth: 3, borderColor: '#333', borderRadius: 12 },
  
  cardTextContent: { marginTop: 8 },
  cardTitle: { fontSize: 14, fontWeight: '700', color: '#333' },
  cardSub: { fontSize: 12, color: '#888', marginTop: 2, fontWeight: '500' },
  
  actionOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.5)', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', zIndex: 10 },
  iconAction: { padding: 12 },
  actionDivider: { width: 1, height: 24, backgroundColor: 'rgba(255,255,255,0.4)', marginHorizontal: 2 },

  instructionText: { textAlign: 'center', fontSize: 13, color: '#333', fontWeight: '600', marginTop: 16, backgroundColor: '#F5F5F5', alignSelf: 'center', paddingVertical: 6, paddingHorizontal: 16, borderRadius: 16 },

  mainScroll: { flex: 1, paddingHorizontal: 32 }, 
  dayRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#FFFFFF', paddingVertical: 24, borderBottomWidth: 1, borderBottomColor: '#F5F5F5' }, // Removed shadow, pure clean list
  targetDayRow: { backgroundColor: '#FAFAFA', paddingHorizontal: 16, marginHorizontal: -16, borderRadius: 12 }, // Subtle highlight when assigning
  
  dayInfo: { flex: 1, paddingRight: 16 },
  dayLabel: { fontSize: 18, fontWeight: '700', color: '#333', marginBottom: 4 },
  daySubLabel: { fontSize: 13, color: '#888' },
  
  rightSection: { flexDirection: 'row', alignItems: 'center' },
  assignBadge: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#F0F0F0', paddingVertical: 8, paddingHorizontal: 16, borderRadius: 24, gap: 4 },
  assignText: { color: '#333', fontSize: 13, fontWeight: '700' },

  activeHeaderContainer: { marginHorizontal: 32, marginTop: 20, backgroundColor: '#F2F7F3', borderRadius: 16, paddingVertical: 16, paddingHorizontal: 16, borderWidth: 1, borderColor: '#D6E8DA' },
  activeHeaderTitle: { fontSize: 12, fontWeight: '800', letterSpacing: 1, color: '#1E5E37' },
  activeHeaderSub: { fontSize: 14, fontWeight: '700', color: '#274132', marginTop: 6, marginBottom: 10 },
  activeProgressTrack: { height: 8, borderRadius: 8, backgroundColor: '#E0E9E3', overflow: 'hidden' },
  activeProgressFill: { height: '100%', borderRadius: 8, backgroundColor: '#0A7F3F' },

  activeDayRow: { marginHorizontal: 32, marginBottom: 12, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#F0F0F0', borderRadius: 14, paddingVertical: 14, paddingHorizontal: 14 },
  activeDayHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  activeDayLabel: { fontSize: 17, fontWeight: '700', color: '#333' },
  activeDayCount: { fontSize: 13, fontWeight: '700', color: '#666' },
  activeDayProgressTrack: { height: 7, borderRadius: 7, backgroundColor: '#EFEFEF', marginTop: 10, overflow: 'hidden' },
  activeDayProgressFill: { height: '100%', borderRadius: 7, backgroundColor: '#0A7F3F' },
  activeDayFooterRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 },
  activeDayStatus: { fontSize: 13, color: '#666', fontWeight: '600' },
  activeDayActionBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#E9F4EC', paddingVertical: 5, paddingHorizontal: 10, borderRadius: 12 },
  activeDayActionText: { fontSize: 12, fontWeight: '700', color: '#1E5E37' },
  
  previewStack: { flexDirection: 'row', alignItems: 'center' },
  miniThumb: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, borderColor: 'white' },

  exportBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#F5F5F5', borderRadius: 14, paddingVertical: 12, marginTop: 20 },
  exportBtnText: { fontSize: 13, fontWeight: '700', color: '#333' }
});

export default ScheduleOverviewSection;