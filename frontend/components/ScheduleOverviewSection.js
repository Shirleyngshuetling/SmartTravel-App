import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, Image, TouchableOpacity, Alert, Animated, PanResponder, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTripContext } from '../contexts/TripContext';
import { usePlaces } from '../contexts/PlacesContext';
import { resolveImageUrl } from '../utils/imageUtils';
import analyticsService from '../utils/AnalyticsService';
import { useTranslation } from 'react-i18next';

const LONG_PRESS_MS = 300;
const DAY_ROW_HEIGHT = 73;
const AUTO_SCROLL_EDGE = 80;
const AUTO_SCROLL_SPEED = 8;
const AUTO_SCROLL_INTERVAL = 16;
const CLAMP_PADDING = 16;
const REORDER_PREVIEW_TRIGGER_RATIO = 0.8;
const FAST_DRAG_VELOCITY_ENTER = 1.45;
const FAST_DRAG_VELOCITY_EXIT = 0.95;

const ScheduleOverviewSection = ({
  mode = 'planning',
  completedPlaceIds = {},
  completedDays = {},
  isVisitActive = false,
  isPlanCompleted = false,
  onEndTripPress,
  onReopenTripPress,
  onChangeTab,
  onSwitchToTripbag,
  onExportPress,
  onAutoArrangePress,
}) => {
  const { t } = useTranslation();
  const { dayAssignments, movePlace, removePlaceFromTrip, addPlaceToTrip, removeDay, swapDays } = useTripContext();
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

  // ── Drag state ──
  const [draggedIndex, setDraggedIndex] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const draggedY = useRef(new Animated.Value(0)).current;

  const scrollViewRef = useRef(null);
  const scrollOffsetRef = useRef(0);
  const scrollViewLayoutRef = useRef({ y: 0, height: 0 });
  const autoScrollTimerRef = useRef(null);
  const scrollOffsetAtDragStartRef = useRef(0);
  const lastGestureDyRef = useRef(0);
  const updateDragPositionRef = useRef(null);
  const rowShiftValuesRef = useRef({});
  const rowShiftTargetsRef = useRef({});
  const targetIndexRef = useRef(null);
  const fastDragModeRef = useRef(false);
  const dragIndexRef = useRef(null);
  const longPressTimerRef = useRef(null);
  const longPressActiveRef = useRef(false);
  const cardStartScreenYRef = useRef(0);
  const handleDayTapRef = useRef(null);
  const cardRefs = useRef({});
  const panRespondersRef = useRef({});
  const dayRowHeightRef = useRef(DAY_ROW_HEIGHT);

  const dayCount = dayAssignments.days.length;
  const allDaysEnded = dayCount > 0 && dayAssignments.days.every((_, idx) => completedDays[idx]);
  const allPoisComplete = totalPlacesCount > 0 && completedPlacesCount === totalPlacesCount;
  const shouldShowEndTrip = allDaysEnded && !allPoisComplete && !isVisitActive && !isPlanCompleted && !!onEndTripPress;

  const getPlaceImage = (place) => {
    const details = getPlace(place.place_id || place.id);
    if (details?.image) return { uri: resolveImageUrl(details.image) };
    return typeof place.image === 'string' ? { uri: place.image } : place.image;
  };

  useEffect(() => {
    const allPlaces = [...dayAssignments.unscheduled, ...dayAssignments.days.flat()];
    allPlaces.forEach(place => {
      const id = place.place_id || place.id;
      if (id && !getPlace(id)) fetchPlaceDetails(id).catch(() => null);
    });
  }, [dayAssignments]);

  useEffect(() => {
    return () => { if (autoScrollTimerRef.current) clearInterval(autoScrollTimerRef.current); };
  }, []);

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

  const handleDayTap = (dayIndex) => {
    if (isActiveMode) {
      onChangeTab(`Day ${dayIndex + 1}`);
      return;
    }

    if (selectedPlaceId) {
      const place = dayAssignments.unscheduled.find(p => p.id === selectedPlaceId);
      if (place) analyticsService.trackItineraryAdd(place, dayIndex);
      movePlace(selectedPlaceId, 'unscheduled', `day${dayIndex}`);
      setSelectedPlaceId(null);
    } else {
      onChangeTab(`Day ${dayIndex + 1}`);
    }
  };

  handleDayTapRef.current = handleDayTap;

  const handleDeleteDay = (dayIndex) => {
    if (dayAssignments.days.length <= 1) {
      Alert.alert(t('cannot_delete'), t('must_have_one_day'));
      return;
    }
    const placeCount = dayAssignments.days[dayIndex]?.length || 0;
    const msg = placeCount > 0
      ? t('delete_day_with_places', { day: dayIndex + 1, count: placeCount, s: placeCount > 1 ? 's' : '' })
      : t('delete_day_simple', { day: dayIndex + 1 });
    Alert.alert(t('delete_day'), msg, [
      { text: t('cancel'), style: "cancel" },
      { text: t('delete'), style: "destructive", onPress: () => removeDay(dayIndex) },
    ]);
  };

  // ── Drag-to-reorder ──
  const getRowShiftValue = useCallback((index) => {
    if (!rowShiftValuesRef.current[index]) {
      rowShiftValuesRef.current[index] = new Animated.Value(0);
      rowShiftTargetsRef.current[index] = 0;
    }
    return rowShiftValuesRef.current[index];
  }, []);

  const setTarget = useCallback((nextTarget) => {
    targetIndexRef.current = nextTarget;
  }, []);

  const clearRowShifts = useCallback((animated = false) => {
    const animations = [];
    Object.keys(rowShiftValuesRef.current).forEach((key) => {
      const value = rowShiftValuesRef.current[key];
      if (!value) return;
      rowShiftTargetsRef.current[key] = 0;
      if (animated) {
        animations.push(Animated.timing(value, { toValue: 0, duration: 110, useNativeDriver: false }));
      } else {
        value.setValue(0);
      }
    });
    if (animated && animations.length) {
      Animated.parallel(animations).start();
    }
  }, []);

  const updateRowShiftPreview = useCallback((nextDraggedIndex, nextTargetIndex, options = {}) => {
    const { animated = true, suppress = false } = options;

    for (let index = 0; index < dayCount; index += 1) {
      const value = getRowShiftValue(index);
      let shift = 0;

      if (!suppress && nextDraggedIndex !== null && nextTargetIndex !== null && nextTargetIndex !== nextDraggedIndex) {
        if (nextDraggedIndex < nextTargetIndex && index > nextDraggedIndex && index <= nextTargetIndex) {
          shift = -Math.max(dayRowHeightRef.current || DAY_ROW_HEIGHT, 1);
        } else if (nextDraggedIndex > nextTargetIndex && index >= nextTargetIndex && index < nextDraggedIndex) {
          shift = Math.max(dayRowHeightRef.current || DAY_ROW_HEIGHT, 1);
        }
      }

      if (rowShiftTargetsRef.current[index] === shift) {
        continue;
      }

      rowShiftTargetsRef.current[index] = shift;
      if (animated) {
        Animated.spring(value, {
          toValue: shift,
          useNativeDriver: false,
          tension: 190,
          friction: 24,
        }).start();
      } else {
        value.setValue(shift);
      }
    }
  }, [dayCount, getRowShiftValue]);

  const computeTarget = useCallback((dy) => {
    const currentIdx = dragIndexRef.current;
    if (currentIdx === null) return null;
    const rowHeight = Math.max(dayRowHeightRef.current || DAY_ROW_HEIGHT, 1);
    const triggerDistance = rowHeight * REORDER_PREVIEW_TRIGGER_RATIO;
    const absDy = Math.abs(dy);
    const steps = absDy < triggerDistance
      ? 0
      : 1 + Math.floor((absDy - triggerDistance) / rowHeight);
    const delta = dy < 0 ? -steps : steps;
    return Math.max(0, Math.min(dayCount - 1, currentIdx + delta));
  }, [dayCount]);

  const updateDragPosition = useCallback((gestureDy) => {
    const scrollDelta = scrollOffsetRef.current - scrollOffsetAtDragStartRef.current;
    const effectiveDy = gestureDy + scrollDelta;
    const { y: layoutY, height: layoutH } = scrollViewLayoutRef.current;
    const rowHeight = Math.max(dayRowHeightRef.current || DAY_ROW_HEIGHT, 1);
    let clampedTranslateY = effectiveDy;
    if (layoutH) {
      const cardScreenY = cardStartScreenYRef.current + gestureDy;
      const minY = layoutY + CLAMP_PADDING;
      const maxY = layoutY + layoutH - CLAMP_PADDING - rowHeight;
      if (cardScreenY < minY) clampedTranslateY = effectiveDy + (minY - cardScreenY);
      else if (cardScreenY > maxY) clampedTranslateY = effectiveDy + (maxY - cardScreenY);
    }
    draggedY.setValue(clampedTranslateY);
    const newTarget = computeTarget(effectiveDy);
    const currentDraggedIndex = dragIndexRef.current;
    const suppressPreview = fastDragModeRef.current;
    if (currentDraggedIndex !== null) {
      updateRowShiftPreview(currentDraggedIndex, newTarget, {
        animated: !suppressPreview,
        suppress: suppressPreview,
      });
    }
    setTarget(newTarget);
  }, [computeTarget, draggedY, setTarget, updateRowShiftPreview]);

  updateDragPositionRef.current = updateDragPosition;

  const startAutoScroll = useCallback((moveY) => {
    if (autoScrollTimerRef.current) clearInterval(autoScrollTimerRef.current);
    const { y: layoutY, height: layoutH } = scrollViewLayoutRef.current;
    if (!layoutH) return;
    let scrollDelta = 0;
    if (moveY < layoutY + AUTO_SCROLL_EDGE) {
      const intensity = Math.min(1, (layoutY + AUTO_SCROLL_EDGE - moveY) / AUTO_SCROLL_EDGE);
      scrollDelta = -AUTO_SCROLL_SPEED * (0.3 + 0.7 * intensity);
    } else if (moveY > layoutY + layoutH - AUTO_SCROLL_EDGE) {
      const intensity = Math.min(1, (moveY - (layoutY + layoutH - AUTO_SCROLL_EDGE)) / AUTO_SCROLL_EDGE);
      scrollDelta = AUTO_SCROLL_SPEED * (0.3 + 0.7 * intensity);
    }
    if (scrollDelta === 0) { autoScrollTimerRef.current = null; return; }
    autoScrollTimerRef.current = setInterval(() => {
      scrollViewRef.current?.scrollTo({ y: Math.max(0, scrollOffsetRef.current + scrollDelta), animated: false });
    }, AUTO_SCROLL_INTERVAL);
  }, []);

  const stopAutoScroll = useCallback(() => {
    if (autoScrollTimerRef.current) { clearInterval(autoScrollTimerRef.current); autoScrollTimerRef.current = null; }
  }, []);

  // Per-row PanResponders — tap handled in release, drag via long-press
  const panResponders = useMemo(() => {
    const responders = {};
    dayAssignments.days.forEach((_, index) => {
      const key = `day-${index}`;

      const resetDrag = () => {
        draggedY.stopAnimation(); draggedY.setValue(0);
        clearRowShifts(false);
        dragIndexRef.current = null; longPressActiveRef.current = false;
        targetIndexRef.current = null;
        fastDragModeRef.current = false;
        if (longPressTimerRef.current) { clearTimeout(longPressTimerRef.current); longPressTimerRef.current = null; }
        setDraggedIndex(null); setTarget(null); setIsDragging(false);
        stopAutoScroll();
      };

      responders[key] = PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => longPressActiveRef.current,
        onPanResponderGrant: (_, gestureState) => {
          longPressActiveRef.current = false;
          cardStartScreenYRef.current = gestureState.y0;
          longPressTimerRef.current = setTimeout(() => {
            longPressActiveRef.current = true;
            dragIndexRef.current = index;
            scrollOffsetAtDragStartRef.current = scrollOffsetRef.current;
            lastGestureDyRef.current = 0;
            fastDragModeRef.current = false;
            clearRowShifts(false);
            const cardView = cardRefs.current[`day-${index}`];
            if (cardView) cardView.measureInWindow((_x, y) => { cardStartScreenYRef.current = y; });
            setDraggedIndex(index); setTarget(index); setIsDragging(true);
            draggedY.setValue(0);
          }, LONG_PRESS_MS);
        },
        onPanResponderMove: (_, gestureState) => {
          if (!longPressActiveRef.current) {
            if (longPressTimerRef.current && (Math.abs(gestureState.dx) > 5 || Math.abs(gestureState.dy) > 5)) {
              clearTimeout(longPressTimerRef.current); longPressTimerRef.current = null;
            }
            return;
          }
          lastGestureDyRef.current = gestureState.dy;
          const speed = Math.abs(gestureState.vy || 0);
          if (!fastDragModeRef.current && speed >= FAST_DRAG_VELOCITY_ENTER) {
            fastDragModeRef.current = true;
            updateRowShiftPreview(dragIndexRef.current, targetIndexRef.current, { animated: false, suppress: true });
          } else if (fastDragModeRef.current && speed <= FAST_DRAG_VELOCITY_EXIT) {
            fastDragModeRef.current = false;
          }
          updateDragPositionRef.current?.(gestureState.dy);
          startAutoScroll(gestureState.moveY);
        },
        onPanResponderRelease: (_, gestureState) => {
          if (!longPressActiveRef.current) {
            // Short tap — navigate to day or assign place
            if (longPressTimerRef.current) { clearTimeout(longPressTimerRef.current); longPressTimerRef.current = null; }
            handleDayTapRef.current?.(index);
            return;
          }
          // Drag complete
          stopAutoScroll();
          const currentIdx = dragIndexRef.current;
          const scrollDelta = scrollOffsetRef.current - scrollOffsetAtDragStartRef.current;
          const newIndex = computeTarget(gestureState.dy + scrollDelta);
          updateRowShiftPreview(currentIdx, currentIdx, { animated: true, suppress: false });
          if (newIndex !== null && newIndex !== currentIdx) {
            resetDrag();
            swapDays(currentIdx, newIndex);
          } else {
            Animated.spring(draggedY, { toValue: 0, useNativeDriver: false }).start(resetDrag);
          }
        },
        onPanResponderTerminate: () => resetDrag(),
        onPanResponderTerminationRequest: () => !longPressActiveRef.current,
      });
    });
    panRespondersRef.current = responders;
    return responders;
  }, [clearRowShifts, computeTarget, dayCount, setTarget, startAutoScroll, stopAutoScroll, swapDays, updateRowShiftPreview]);

  // ── Active mode UI ──
  if (isActiveMode) {
    const completionPercent = totalPlacesCount > 0 ? Math.round((completedPlacesCount / totalPlacesCount) * 100) : 0;

    return (
      <View style={styles.container}>
        <View style={styles.activeHeaderContainer}>
          <Text style={styles.activeHeaderTitle}>{t('Travel_Mode')}</Text>
          <Text style={styles.activeHeaderSub}>
            {t('placesVisited', { completed: completedPlacesCount, total: totalPlacesCount })}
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
                onPress={() => handleDayTap(index)}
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
                    {placeCount === 0 ? t('noPlacesPlannedYet') : isCompleted ? t('completedStatus') : t('inProgressStatus')}
                  </Text>
                  <View style={styles.activeDayActionBadge}>
                    <Ionicons name={isCompleted ? 'checkmark-circle' : 'navigate-outline'} size={14} color="#1E5E37" />
                    <Text style={styles.activeDayActionText}>{isCompleted ? t('reviewDay') : t('openDay')}</Text>
                  </View>
                </View>
              </TouchableOpacity>
            );
          })}

          {/* End Trip: visible when all days ended but not all POIs complete */}
          {shouldShowEndTrip && (
            <TouchableOpacity style={styles.endTripBtn} onPress={onEndTripPress}>
              <Ionicons name="flag-outline" size={16} color="#fff" />
              <Text style={styles.endTripBtnText}>{t('endTrip')}</Text>
            </TouchableOpacity>
          )}

          {/* Reopen Trip: visible when plan is completed */}
          {isPlanCompleted && onReopenTripPress && (
            <TouchableOpacity style={styles.reopenTripBtn} onPress={onReopenTripPress}>
              <Ionicons name="refresh-outline" size={16} color="#388E3C" />
              <Text style={styles.reopenTripBtnText}>{t('reopenTrip')}</Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity style={styles.exportBtn} onPress={onExportPress}>
            <Ionicons name="download-outline" size={16} color="#333" />
            <Text style={styles.exportBtnText}>{t('export')}</Text>
          </TouchableOpacity>
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={styles.container}>

      {/* 1. Unscheduled Reel */}
      <View style={styles.reelContainer}>
        <View style={styles.reelHeader}>
            <View style={styles.reelTitleRow}>
              <Text style={styles.reelTitle}>{t('unscheduledPlaces')}</Text>
              <View style={styles.badge}><Text style={styles.badgeText}>{dayAssignments.unscheduled.length}</Text></View>
              {onAutoArrangePress && (
                <TouchableOpacity style={styles.autoArrangeBtn} onPress={onAutoArrangePress}>
                  <Ionicons name="sparkles" size={12} color="#333" />
                  <Text style={styles.autoArrangeBtnText}>{t('autoArrange')}</Text>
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

      {/* 2. Days List — long-press to drag, small delete button */}
      <ScrollView
        ref={scrollViewRef}
        style={styles.mainScroll}
        contentContainerStyle={{paddingBottom: 120, paddingTop: 16}}
        showsVerticalScrollIndicator={false}
        scrollEnabled={!isDragging}
        onScroll={(e) => {
          scrollOffsetRef.current = e.nativeEvent.contentOffset.y;
          if (longPressActiveRef.current) updateDragPositionRef.current?.(lastGestureDyRef.current);
        }}
        scrollEventThrottle={16}
        onLayout={() => {
          scrollViewRef.current?.measureInWindow((_x, y, _w, height) => {
            scrollViewLayoutRef.current = { y, height };
          });
        }}
      >
        {dayAssignments.days.map((places, index) => {
          const placeCount = places.length;
          const placeName = places[0]?.name || places[0]?.title || t('defaultPlaceName');
          const subtitle = placeCount > 0 
              ? t('stops', { count: placeCount, s: placeCount > 1 ? 's' : '', placeName: placeName.substring(0,15) + '...' }) 
              : t('tapToPlanThisDay')

          const panKey = `day-${index}`;
          const responder = panResponders[panKey];
          const isBeingDragged = draggedIndex === index;
          const rowShiftY = getRowShiftValue(index);

          return (
            <View key={`day${index}`}>
              <Animated.View
                ref={(ref) => { cardRefs.current[panKey] = ref; }}
                onLayout={(e) => {
                  const nextHeight = e?.nativeEvent?.layout?.height;
                  if (!nextHeight) return;
                  if (Math.abs(dayRowHeightRef.current - nextHeight) > 1) {
                    dayRowHeightRef.current = nextHeight;
                  }
                }}
                style={[
                  styles.dayRow,
                  selectedPlaceId && styles.targetDayRow,
                  isBeingDragged && styles.draggedDayRow,
                  isBeingDragged && { transform: [{ translateY: draggedY }] },
                  !isBeingDragged && { transform: [{ translateY: rowShiftY }] },
                ]}
                {...(responder ? responder.panHandlers : {})}
              >
                <View style={styles.dayInfo}>
                  <Text style={styles.dayLabel}>{t('dayLabel', { day: index + 1 })}</Text>
                  <Text style={styles.daySubLabel}>{subtitle}</Text>
                </View>

                <View style={styles.rightSection}>
                    {selectedPlaceId ? (
                        <View style={styles.assignBadge}>
                            <Text style={styles.assignText}>{t('Assign')}</Text>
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

                {/* Small delete button — bottom-right corner */}
                {dayAssignments.days.length > 1 && !selectedPlaceId && (
                  <TouchableOpacity
                    style={styles.deleteDayBtn}
                    onPress={() => handleDeleteDay(index)}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  >
                    <Ionicons name="close-circle" size={18} color="#ccc" />
                  </TouchableOpacity>
                )}
              </Animated.View>
            </View>
          );
        })}

        {shouldShowEndTrip && (
          <TouchableOpacity style={styles.endTripBtn} onPress={onEndTripPress}>
            <Ionicons name="flag-outline" size={16} color="#fff" />
            <Text style={styles.endTripBtnText}>End Trip</Text>
          </TouchableOpacity>
        )}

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
  reelTitle: { fontWeight: '800', fontSize: 12, letterSpacing: 1, color: '#888' },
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

  // Day row — no TouchableOpacity wrapper, PanResponder on Animated.View directly
  dayRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', paddingVertical: 24, borderBottomWidth: 1, borderBottomColor: '#F5F5F5', position: 'relative' },
  targetDayRow: { backgroundColor: '#FAFAFA', paddingHorizontal: 16, marginHorizontal: -16, borderRadius: 12 },
  draggedDayRow: { backgroundColor: '#fff', borderRadius: 12, borderBottomWidth: 0, zIndex: 100, elevation: 10, shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.15, shadowRadius: 8, marginHorizontal: -8, paddingHorizontal: 8, opacity: 0.95 },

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

  // Small delete button in bottom-right corner
  deleteDayBtn: { position: 'absolute', bottom: 8, right: 0, padding: 2 },

  exportBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#F5F5F5', borderRadius: 14, paddingVertical: 12, marginTop: 20 },
  exportBtnText: { fontSize: 13, fontWeight: '700', color: '#333' },
  endTripBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#D32F2F', borderRadius: 14, paddingVertical: 14, marginTop: 20 },
  endTripBtnText: { fontSize: 14, fontWeight: '700', color: '#fff' },
  reopenTripBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#E8F5E9', borderRadius: 14, paddingVertical: 14, marginTop: 12 },
  reopenTripBtnText: { fontSize: 14, fontWeight: '700', color: '#388E3C' },
});

export default ScheduleOverviewSection;
