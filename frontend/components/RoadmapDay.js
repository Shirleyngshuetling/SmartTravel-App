import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, Image, TouchableOpacity, Alert, Animated, PanResponder, ActivityIndicator, Linking, Platform, Modal } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useTripContext } from '../contexts/TripContext';
import { usePlaces } from '../contexts/PlacesContext';
import { resolveImageUrl } from '../utils/imageUtils';
import analyticsService from '../utils/AnalyticsService';
import { useTranslation } from 'react-i18next';

/**
 * RoadmapDay component for displaying daily itinerary
 * @component
 * @param {Object} props - Component props
 * @param {number} props.dayIndex - Index of the day (0-based)
 * @returns {JSX.Element} Daily roadmap UI
 */

const AUTO_SCROLL_EDGE = 100;   // px from ScrollView edge to trigger auto-scroll
const AUTO_SCROLL_SPEED = 10;   // px per tick
const AUTO_SCROLL_INTERVAL = 16; // ~60fps
const LONG_PRESS_MS = 300;      // hold duration before drag activates
const CLAMP_PADDING = 20;       // px inset from ScrollView edges to clamp card

const BOTTOM_BAR_HEIGHT = 80; // approximate BottomBar height including safe area

const RoadmapDay = ({ dayIndex, onDragStateChange }) => {
  const { t } = useTranslation();
  const { dayAssignments, reorderPlaces, removePlaceFromTrip, sortDay, sortMode, calculateLegStats, updatePlaceTime, convertDistance } = useTripContext();
  const { getPlace, fetchPlaceDetails } = usePlaces();
  const [timePickerPlace, setTimePickerPlace] = useState(null);
  const [timePickerIndex, setTimePickerIndex] = useState(null);
  const [timePickerDate, setTimePickerDate] = useState(new Date());
  const places = dayAssignments.days[dayIndex] || [];
  const [draggedIndex, setDraggedIndex] = useState(null);
  const [targetIndex, setTargetIndex] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [legStats, setLegStats] = useState({});
  const [isLoadingStats, setIsLoadingStats] = useState(false);
  const draggedY = useRef(new Animated.Value(0)).current;
  const CARD_HEIGHT = 88;   // placeCard visual height (12 + 64 + 12 padding)
  const SLOT_HEIGHT = 136;  // full item slot: card 88 + paddingBottom 8 + transport row 40

  // Auto-scroll refs
  const scrollViewRef = useRef(null);
  const scrollOffsetRef = useRef(0);
  const scrollViewLayoutRef = useRef({ y: 0, height: 0 });
  const autoScrollTimerRef = useRef(null);
  const lastMoveYRef = useRef(0);
  const scrollOffsetAtDragStartRef = useRef(0);
  const lastGestureDyRef = useRef(0);
  const updateDragPositionRef = useRef(null);

  useEffect(() => {
    places.forEach(place => {
      const id = place.place_id || place.id;
      if (id && !getPlace(id)) fetchPlaceDetails(id).catch(() => null);
    });
  }, [places]);

  const getPlaceImage = (place) => {
    const details = getPlace(place.place_id || place.id);
    if (details?.image) return { uri: resolveImageUrl(details.image) };
    return typeof place.image === 'string' ? { uri: place.image } : place.image;
  };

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

  // Clean up auto-scroll on unmount
  useEffect(() => {
    return () => { if (autoScrollTimerRef.current) clearInterval(autoScrollTimerRef.current); };
  }, []);

  const openMapDirections = (lat1, lon1, lat2, lon2) => {
    const origin = `${lat1},${lon1}`; const destination = `${lat2},${lon2}`;
    const url = Platform.OS === 'ios' ? `http://maps.apple.com/?saddr=${origin}&daddr=${destination}&dirflg=r` : `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${destination}&travelmode=transit`;
    Linking.canOpenURL(url).then(s => s ? Linking.openURL(url) : Alert.alert('Error', 'Cannot open maps app'));
  };

  const handleOptimizeDay = async () => {
    if (places.length < 2) {
      Alert.alert(t('optimizeNeedPlacesTitle'), t('optimizeNeedPlacesMessage'));
      return;
    }
    analyticsService.trackAiSortUsed('optimize_day', dayIndex);
    await aiOptimizeDay(dayIndex);
    Alert.alert(t('dayOptimizedTitle'), t('dayOptimizedMessage', { day: dayIndex + 1 }));
  };

  const formatTime = (minutes) => minutes < 60 ? t('min', { minutes }) : t('h', { hours: Math.floor(minutes / 60) }) + (minutes % 60 > 0 ? t('m', { minutes: minutes % 60 }) : '');

  const openTimePicker = (place, index) => {
    const initial = new Date();
    if (place.scheduled_time) {
      const [h, m] = place.scheduled_time.split(':').map(Number);
      initial.setHours(h, m, 0, 0);
    } else {
      initial.setHours(9, 0, 0, 0);
    }
    setTimePickerDate(initial);
    setTimePickerPlace(place);
    setTimePickerIndex(index);
  };

  const handleTimeChange = (event, selectedDate) => {
    if (Platform.OS === 'android') {
      setTimePickerPlace(null);
      if (event.type === 'set' && selectedDate && timePickerPlace) {
        const hh = String(selectedDate.getHours()).padStart(2, '0');
        const mm = String(selectedDate.getMinutes()).padStart(2, '0');
        updatePlaceTime(dayIndex, timePickerPlace.place_id || timePickerPlace.id, `${hh}:${mm}`, timePickerIndex);
      }
      return;
    }
    if (selectedDate) setTimePickerDate(selectedDate);
  };

  const confirmTime = () => {
    if (timePickerPlace) {
      const hh = String(timePickerDate.getHours()).padStart(2, '0');
      const mm = String(timePickerDate.getMinutes()).padStart(2, '0');
      updatePlaceTime(dayIndex, timePickerPlace.place_id || timePickerPlace.id, `${hh}:${mm}`, timePickerIndex);
    }
    setTimePickerPlace(null);
  };

  const clearTime = () => {
    if (timePickerPlace) {
      updatePlaceTime(dayIndex, timePickerPlace.place_id || timePickerPlace.id, null, timePickerIndex);
    }
    setTimePickerPlace(null);
  };

  const computeTarget = useCallback((dy) => {
    const currentIdx = dragIndexRef.current;
    if (currentIdx === null) return null;
    return Math.max(0, Math.min(places.length - 1, currentIdx + Math.round(dy / SLOT_HEIGHT)));
  }, [places.length]);

  // Shared logic: recompute card translateY and drop target accounting for scroll
  const updateDragPosition = useCallback((gestureDy) => {
    const scrollDelta = scrollOffsetRef.current - scrollOffsetAtDragStartRef.current;
    const effectiveDy = gestureDy + scrollDelta;

    const { y: layoutY, height: layoutH } = scrollViewLayoutRef.current;
    const cardH = CARD_HEIGHT;
    let clampedTranslateY = effectiveDy;

    if (layoutH) {
      // Card screen Y = cardStartScreenYRef + gestureDy (independent of scroll)
      const cardScreenY = cardStartScreenYRef.current + gestureDy;
      const minY = layoutY + CLAMP_PADDING;
      const maxY = layoutY + layoutH - CLAMP_PADDING - cardH - BOTTOM_BAR_HEIGHT;
      if (cardScreenY < minY) {
        clampedTranslateY = effectiveDy + (minY - cardScreenY);
      } else if (cardScreenY > maxY) {
        clampedTranslateY = effectiveDy + (maxY - cardScreenY);
      }
    }

    draggedY.setValue(clampedTranslateY);

    const newTarget = computeTarget(effectiveDy);
    setTargetIndex(prev => prev !== newTarget ? newTarget : prev);
  }, [computeTarget, draggedY]);

  updateDragPositionRef.current = updateDragPosition;

  const startAutoScroll = useCallback((moveY) => {
    if (autoScrollTimerRef.current) clearInterval(autoScrollTimerRef.current);

    const { y: layoutY, height: layoutH } = scrollViewLayoutRef.current;
    if (!layoutH) return;

    // Top edge = ScrollView's absolute Y on screen
    // Bottom edge = layoutY + layoutH
    const topEdge = layoutY;
    const bottomEdge = layoutY + layoutH;
    let scrollDelta = 0;

    if (moveY < topEdge + AUTO_SCROLL_EDGE) {
      // Finger is near or above the top of the ScrollView — scroll up
      // intensity = 1 when at/above topEdge, fades to 0 at topEdge + EDGE
      const intensity = Math.min(1, (topEdge + AUTO_SCROLL_EDGE - moveY) / AUTO_SCROLL_EDGE);
      scrollDelta = -AUTO_SCROLL_SPEED * (0.3 + 0.7 * intensity);
    } else if (moveY > bottomEdge - AUTO_SCROLL_EDGE) {
      // Finger is near or below the bottom of the ScrollView — scroll down
      const intensity = Math.min(1, (moveY - (bottomEdge - AUTO_SCROLL_EDGE)) / AUTO_SCROLL_EDGE);
      scrollDelta = AUTO_SCROLL_SPEED * (0.3 + 0.7 * intensity);
    }

    if (scrollDelta === 0) {
      autoScrollTimerRef.current = null;
      return;
    }

    autoScrollTimerRef.current = setInterval(() => {
      // Only request the scroll — onScroll will update scrollOffsetRef with the
      // real position and call updateDragPosition, so the card never overshoots.
      scrollViewRef.current?.scrollTo({ y: Math.max(0, scrollOffsetRef.current + scrollDelta), animated: false });
    }, AUTO_SCROLL_INTERVAL);
  }, []);

  const stopAutoScroll = useCallback(() => {
    if (autoScrollTimerRef.current) {
      clearInterval(autoScrollTimerRef.current);
      autoScrollTimerRef.current = null;
    }
  }, []);

  // Stable PanResponder refs — one per place, keyed by place id
  const panRespondersRef = useRef({});
  const dragIndexRef = useRef(null);
  const longPressTimerRef = useRef(null);
  const longPressActiveRef = useRef(false);
  const cardStartScreenYRef = useRef(0); // card's screen Y when drag starts
  const cardRefs = useRef({});

  const panResponders = useMemo(() => {
    const responders = {};
    places.forEach((place, index) => {
      const key = `${place.id}-${index}`;
      if (panRespondersRef.current[key]) {
        responders[key] = panRespondersRef.current[key];
        return;
      }
      const resetDrag = () => {
        draggedY.stopAnimation();
        draggedY.setValue(0);
        dragIndexRef.current = null;
        longPressActiveRef.current = false;
        if (longPressTimerRef.current) { clearTimeout(longPressTimerRef.current); longPressTimerRef.current = null; }
        setDraggedIndex(null);
        setTargetIndex(null);
        setIsDragging(false);
        onDragStateChange?.(false);
        stopAutoScroll();
      };
      responders[key] = PanResponder.create({
        // Claim touch on press so we can start the long-press timer
        onStartShouldSetPanResponder: () => true,
        // Only claim movement after long press is active
        onMoveShouldSetPanResponder: () => longPressActiveRef.current,
        onPanResponderGrant: (_, gestureState) => {
          // Start long-press timer — don't activate drag yet
          longPressActiveRef.current = false;
          // Record finger start Y so we can compute card screen position later
          cardStartScreenYRef.current = gestureState.y0;
          longPressTimerRef.current = setTimeout(() => {
            longPressActiveRef.current = true;
            dragIndexRef.current = index;
            scrollOffsetAtDragStartRef.current = scrollOffsetRef.current;
            lastGestureDyRef.current = 0;
            // Measure the card's actual screen position
            const cardView = cardRefs.current[`${place.id}-${index}`];
            if (cardView) {
              cardView.measureInWindow((_x, y) => {
                cardStartScreenYRef.current = y;
              });
            }
            setDraggedIndex(index);
            setTargetIndex(index);
            setIsDragging(true);
            onDragStateChange?.(true);
            draggedY.setValue(0);
          }, LONG_PRESS_MS);
        },
        onPanResponderMove: (_, gestureState) => {
          if (!longPressActiveRef.current) {
            if (longPressTimerRef.current) { clearTimeout(longPressTimerRef.current); longPressTimerRef.current = null; }
            return;
          }

          lastGestureDyRef.current = gestureState.dy;
          lastMoveYRef.current = gestureState.moveY;
          updateDragPositionRef.current?.(gestureState.dy);
          startAutoScroll(gestureState.moveY);
        },
        onPanResponderRelease: (_, gestureState) => {
          if (!longPressActiveRef.current) {
            // Was never dragging — just clean up the timer
            if (longPressTimerRef.current) { clearTimeout(longPressTimerRef.current); longPressTimerRef.current = null; }
            return;
          }
          stopAutoScroll();
          const currentIdx = dragIndexRef.current;
          const scrollDelta = scrollOffsetRef.current - scrollOffsetAtDragStartRef.current;
          const newIndex = computeTarget(gestureState.dy + scrollDelta);
          if (newIndex !== null && newIndex !== currentIdx) {
            analyticsService.trackManualReorder(places[currentIdx], dayIndex, currentIdx, newIndex);
            resetDrag();
            reorderPlaces(dayIndex, currentIdx, newIndex);
          } else {
            Animated.spring(draggedY, { toValue: 0, useNativeDriver: false }).start(resetDrag);
          }
        },
        onPanResponderTerminate: () => resetDrag(),
        // Allow ScrollView to take over if long press hasn't fired yet
        onPanResponderTerminationRequest: () => !longPressActiveRef.current,
      });
    });
    panRespondersRef.current = responders;
    return responders;
  }, [places.map(p => p.id).join(','), dayIndex]);

  // Determine if a drop indicator should show before a given index
  const getDropIndicator = (index) => {
    if (draggedIndex === null || targetIndex === null || targetIndex === draggedIndex) return false;
    // Show indicator above the target position in both directions
    return index === targetIndex;
  };

  // Should this card shift to make visual room?
  const shouldShiftDown = (index) => {
    if (draggedIndex === null || targetIndex === null || targetIndex === draggedIndex) return false;
    if (index === draggedIndex) return false;
    if (draggedIndex < targetIndex) return index > draggedIndex && index <= targetIndex;
    return index >= targetIndex && index < draggedIndex;
  };

  const getTargetLabel = () => {
    if (targetIndex === null || draggedIndex === null || targetIndex === draggedIndex) return null;
    // The position number the card will occupy after drop
    return targetIndex + 1;
  };

  if (places.length === 0) {
    return (
      <View style={styles.emptyContainer}>
        <Ionicons name="map-outline" size={48} color="#E0E0E0" style={{marginBottom: 16}} />
        <Text style={styles.emptyTitle}>{t('emptyDayTitle')}</Text>
        <Text style={styles.emptyText}>{t('emptyDayText', { day: dayIndex + 1 })}</Text>
      </View>
    );
  }

  const dropLabel = getTargetLabel();

  const renderDropIndicator = () => (
    <View style={styles.dropIndicatorWrapper}>
      <View style={styles.dropIndicatorBadge}>
        <Text style={styles.dropIndicatorBadgeText}>{dropLabel}</Text>
      </View>
      <View style={styles.dropIndicatorLine} />
      <Ionicons name="chevron-down" size={12} color="#333" style={styles.dropIndicatorChevron} />
    </View>
  );

  return (
    <ScrollView
      ref={scrollViewRef}
      style={styles.container}
      contentContainerStyle={{paddingBottom: 120, paddingTop: 20}}
      showsVerticalScrollIndicator={false}
      scrollEnabled={Platform.OS === 'android' ? true : !isDragging}
      onScroll={(e) => {
        scrollOffsetRef.current = e.nativeEvent.contentOffset.y;
        // During auto-scroll the finger isn't moving but scroll is — keep card tracking
        if (longPressActiveRef.current) {
          updateDragPositionRef.current?.(lastGestureDyRef.current);
        }
      }}
      scrollEventThrottle={16}
      onLayout={() => {
        // Measure absolute position on screen so auto-scroll zones are correct
        scrollViewRef.current?.measureInWindow((_x, y, _w, height) => {
          scrollViewLayoutRef.current = { y, height };
        });
      }}
    >
      <View style={styles.headerRow}>
          <Text style={styles.headerTitle}>{t('dayHeader', { day: dayIndex + 1 })}</Text>
          <View style={styles.headerActions}>
            <TouchableOpacity style={styles.headerBtn} onPress={handleOptimizeDay}>
              <Ionicons name="sparkles" size={14} color="#333" />
              <Text style={styles.headerBtnText}>{t('autoArrange')}</Text>
            </TouchableOpacity>
          </View>
      </View>

      <View style={styles.timelineWrapper}>
        {places.map((place, index) => {
           const panKey = `${place.id}-${index}`;
           const responder = panResponders[panKey];
           const isBeingDragged = draggedIndex === index;
           const showIndicator = getDropIndicator(index);
           const shifting = shouldShiftDown(index);
           return (
             <View key={`${place.id}-${index}`} style={styles.itemWrapper}>
                {/* Drop indicator */}
                {showIndicator && renderDropIndicator()}

                <Animated.View
                  ref={(ref) => { cardRefs.current[panKey] = ref; }}
                  {...(Platform.OS !== 'android' && responder ? responder.panHandlers : {})}
                  style={[
                    styles.placeCard,
                    isBeingDragged && styles.placeCardDragging,
                    isBeingDragged && { transform: [{ translateY: draggedY }, { scale: 1.05 }], zIndex: 1000 },
                    !isBeingDragged && shifting && styles.placeCardShifted,
                    !isBeingDragged && isDragging && !shifting && styles.placeCardDimmed,
                  ]}
                >
                    <Image source={getPlaceImage(place)} style={styles.placeImage} />

                    <View style={styles.textContainer}>
                        <Text style={styles.placeTitle} numberOfLines={1}>{place.name || place.title || t('defaultPlaceName')}</Text>
                        <View style={styles.metaRow}>
                            {place.scheduled_time && (
                                <View style={styles.timeBadge}>
                                    <Ionicons name="time-outline" size={12} color="#ae3cff" />
                                    <Text style={styles.timeText}>{place.scheduled_time.substring(0, 5)}</Text>
                                </View>
                            )}
                            <Text style={styles.metaText}>{t('defaultDuration')}</Text>
                            {/* should be replaced with dwell duration*/}
                        </View>
                    </View>

                    <View style={styles.actionCol}>
                        <TouchableOpacity onPress={() => { analyticsService.trackItineraryRemove(place, dayIndex); removePlaceFromTrip(place.id, `day${dayIndex}`, index); }} style={styles.delBtn}>
                            <Ionicons name="close-circle" size={24} color="#E0E0E0" />
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => openTimePicker(place, index)} style={styles.timeBtn}>
                            <Ionicons name="time-outline" size={18} color={place.scheduled_time ? "#ae3cff" : "#CCC"} />
                        </TouchableOpacity>
                        {Platform.OS === 'android' ? (
                          <View style={styles.reorderArrows}>
                            <TouchableOpacity
                              onPress={() => { analyticsService.trackManualReorder(place, dayIndex, index, index - 1); reorderPlaces(dayIndex, index, index - 1); }}
                              disabled={index === 0}
                              style={styles.arrowBtn}
                            >
                              <Ionicons name="chevron-up" size={18} color={index === 0 ? "#E0E0E0" : "#999"} />
                            </TouchableOpacity>
                            <TouchableOpacity
                              onPress={() => { analyticsService.trackManualReorder(place, dayIndex, index, index + 1); reorderPlaces(dayIndex, index, index + 1); }}
                              disabled={index === places.length - 1}
                              style={styles.arrowBtn}
                            >
                              <Ionicons name="chevron-down" size={18} color={index === places.length - 1 ? "#E0E0E0" : "#999"} />
                            </TouchableOpacity>
                          </View>
                        ) : (
                          <View style={styles.dragHandle}>
                            <Ionicons name="menu" size={20} color={isBeingDragged ? "#333" : "#999"} />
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
                                <View style={styles.transportLoading}>
                                    <ActivityIndicator size="small" color="#ae3cff" />
                                    <Text style={styles.transportLoadingText}>{t('calculating')}</Text>
                                </View>
                            ) : (() => {
                                const nextPlace = places[index + 1];
                                const stats = legStats[`${place.id}-${nextPlace.id}`];
                                if (!stats) return null;
                                const isWalkBest = stats.bestMode === 'walk';
                                return (
                                    <View style={styles.transportCard}>
                                        <View style={[styles.transportModeInfo, isWalkBest && styles.transportModeBest]}>
                                            <Ionicons name="walk" size={14} color={isWalkBest ? "#333" : "#bbb"} />
                                            <Text style={[styles.transportModeText, isWalkBest && styles.transportModeTextBest]}>{formatTime(stats.walkTime)}</Text>
                                        </View>
                                        <View style={styles.transportDivider} />
                                        <View style={[styles.transportModeInfo, !isWalkBest && styles.transportModeBest]}>
                                            <Ionicons name="car" size={14} color={!isWalkBest ? "#333" : "#bbb"} />
                                            <Text style={[styles.transportModeText, !isWalkBest && styles.transportModeTextBest]}>{formatTime(stats.driveTime)}</Text>
                                        </View>
                                        <Text style={styles.distanceText}>{convertDistance(stats.distance)}</Text>
                                        <TouchableOpacity style={styles.navigateBtn} onPress={() => { analyticsService.trackNavigateClick(place, nextPlace, dayIndex); openMapDirections(place.lat, place.lon, nextPlace.lat, nextPlace.lon); }}>
                                            <Ionicons name="navigate-outline" size={14} color="#333" />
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

      {/* Time Picker Modal */}
      {timePickerPlace && (
        Platform.OS === 'ios' ? (
          <Modal transparent animationType="fade" visible>
            <View style={styles.timeModalOverlay}>
              <View style={styles.timeModalContent}>
                <Text style={styles.timeModalTitle}>{t('timePickerTitle', { placeName: timePickerPlace.name || timePickerPlace.title })}</Text>
                <DateTimePicker
                  value={timePickerDate}
                  mode="time"
                  display="spinner"
                  onChange={handleTimeChange}
                  minuteInterval={5}
                  themeVariant="light"
                  style={styles.timeModalText}
                />
                <View style={styles.timeModalActions}>
                  <TouchableOpacity onPress={clearTime} style={styles.timeModalBtnClear}>
                    <Text style={styles.timeModalBtnClearText}>{t('timePickerClear')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => setTimePickerPlace(null)} style={styles.timeModalBtnCancel}>
                    <Text style={styles.timeModalBtnCancelText}>{t('timePickerCancel')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={confirmTime} style={styles.timeModalBtnConfirm}>
                    <Text style={styles.timeModalBtnConfirmText}>{t('timePickerSet')}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          </Modal>
        ) : (
          <DateTimePicker
            value={timePickerDate}
            mode="time"
            display="default"
            onChange={handleTimeChange}
            minuteInterval={5}
          />
        )
      )}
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
  headerActions: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  headerBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#F5F5F5', paddingVertical: 6, paddingHorizontal: 12, borderRadius: 16 },
  headerBtnText: { fontSize: 12, fontWeight: '600', color: '#333' },
  sortBtn: { padding: 6, backgroundColor: '#F5F5F5', borderRadius: 16 },

  timelineWrapper: { paddingLeft: 20 },
  itemWrapper: { marginBottom: 0, position: 'relative', paddingBottom: 8 },

  timelineDecor: { position: 'absolute', left: -20, top: 16, height: 88, alignItems: 'center', width: 24 },
  dot: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#333', alignItems: 'center', justifyContent: 'center', zIndex: 2, borderWidth: 2, borderColor: '#FFFFFF' },
  dotNum: { fontSize: 10, fontWeight: '700', color: 'white' },

  placeCard: { flexDirection: 'row', backgroundColor: 'white', borderRadius: 16, padding: 12, borderWidth: 1, borderColor: '#F0F0F0', alignItems: 'center' },
  placeCardDragging: { borderColor: '#333', backgroundColor: '#F8F8F8', shadowColor: "#000", shadowOffset: {width: 0, height: 10}, shadowOpacity: 0.18, shadowRadius: 20, elevation: 14 },
  placeCardShifted: { opacity: 0.45, transform: [{ scale: 0.96 }] },
  placeCardDimmed: { opacity: 0.65 },
  placeImage: { width: 64, height: 64, borderRadius: 12, backgroundColor: '#F0F0F0' },
  textContainer: { flex: 1, marginLeft: 16, justifyContent: 'center' },
  placeTitle: { fontSize: 16, fontWeight: '600', color: '#333', marginBottom: 6 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  timeBadge: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  timeText: { fontSize: 12, fontWeight: '600', color: '#ae3cff' },
  metaText: { fontSize: 12, color: '#888', fontWeight: '500' },

  actionCol: { justifyContent: 'space-between', alignItems: 'flex-end', height: 64 },
  delBtn: { padding: 0 },
  timeBtn: { padding: 2 },
  dragHandle: { padding: 4 },
  reorderArrows: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  arrowBtn: { padding: 2 },

  dropIndicatorWrapper: { flexDirection: 'row', alignItems: 'center', marginVertical: 6, marginLeft: -20, zIndex: 500 },
  dropIndicatorBadge: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#333', alignItems: 'center', justifyContent: 'center' },
  dropIndicatorBadgeText: { fontSize: 9, fontWeight: '800', color: '#FFFFFF' },
  dropIndicatorLine: { flex: 1, height: 2.5, backgroundColor: '#333', borderRadius: 2 },
  dropIndicatorChevron: { marginLeft: -2 },

  transportRow: { flexDirection: 'row', marginLeft: -20, marginTop: -8, marginBottom: 8, minHeight: 40 },
  transportLineConnector: { width: 20, alignItems: 'center', paddingVertical: 4 },
  dashedLine: { width: 1.5, flex: 1, backgroundColor: '#E0E0E0' },
  transportContent: { flex: 1, paddingLeft: 16, justifyContent: 'center' },
  transportLoading: { paddingVertical: 8 },

  transportCard: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', backgroundColor: '#FAFAFA', borderRadius: 16, paddingVertical: 6, paddingHorizontal: 12, gap: 12, borderWidth: 1, borderColor: '#F0F0F0' },
  transportModeInfo: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 2, paddingHorizontal: 6, borderRadius: 10 },
  transportModeBest: { backgroundColor: '#F0F0F0' },
  transportModeText: { fontSize: 12, color: '#bbb', fontWeight: '500' },
  transportModeTextBest: { color: '#333', fontWeight: '700' },
  transportDivider: { width: 1, height: 14, backgroundColor: '#E0E0E0' },
  distanceText: { fontSize: 12, color: '#999' },
  navigateBtn: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#F0F0F0', alignItems: 'center', justifyContent: 'center' },

  timeModalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', alignItems: 'center' },
  timeModalContent: { color: '#333', backgroundColor: '#fff', borderRadius: 20, padding: 24, width: '85%', alignItems: 'center'},
  timeModalTitle: { fontSize: 16, fontWeight: '700', color: '#333', marginBottom: 12 },
  timeModalActions: { flexDirection: 'row', gap: 12, marginTop: 16},
  timeModalBtnClear: { paddingVertical: 10, paddingHorizontal: 18, borderRadius: 12, backgroundColor: '#F5F5F5' },
  timeModalBtnClearText: { fontSize: 14, fontWeight: '600', color: '#999' },
  timeModalBtnCancel: { paddingVertical: 10, paddingHorizontal: 18, borderRadius: 12, backgroundColor: '#F5F5F5' },
  timeModalBtnCancelText: { fontSize: 14, fontWeight: '600', color: '#333' },
  timeModalBtnConfirm: { paddingVertical: 10, paddingHorizontal: 18, borderRadius: 12, backgroundColor: '#ae3cff' },
  timeModalBtnConfirmText: { fontSize: 14, fontWeight: '700', color: '#fff' },

});

export default RoadmapDay;
