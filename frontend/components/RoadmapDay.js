import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, Image, TouchableOpacity, Alert, Animated, PanResponder, ActivityIndicator, Linking, Platform, Modal, TextInput, KeyboardAvoidingView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useTranslation } from 'react-i18next';
import { useTripContext } from '../contexts/TripContext';
import { usePlaces } from '../contexts/PlacesContext';
import { resolveImageUrl } from '../utils/imageUtils';
import analyticsService from '../utils/AnalyticsService';
import PlaceInsightsModal from './PlaceInsightsModal';
import { useThemeColor } from '../utils/themeUtils';

const AUTO_SCROLL_EDGE = 100;
const AUTO_SCROLL_SPEED = 10;
const AUTO_SCROLL_INTERVAL = 16;
const LONG_PRESS_MS = 300;
const CLAMP_PADDING = 20;
const BOTTOM_BAR_HEIGHT = 80;
const REORDER_PREVIEW_TRIGGER_RATIO = 0.8;
const FAST_DRAG_VELOCITY_ENTER = 1.45;
const FAST_DRAG_VELOCITY_EXIT = 0.95;

const toTimeDate = (hour, minute) => {
  const date = new Date();
  date.setHours(hour, minute, 0, 0);
  return date;
};

const formatDayStartTime = (hour, minute) =>
  toTimeDate(hour, minute).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

const DayStartPicker = ({ hour, minute, onChange }) => {
  const { t } = useTranslation();
  const [showPicker, setShowPicker] = useState(false);
  const [iosDraftTime, setIosDraftTime] = useState(() => toTimeDate(hour, minute));

  useEffect(() => {
    setIosDraftTime(toTimeDate(hour, minute));
  }, [hour, minute]);

  const handleAndroidChange = (event, selectedDate) => {
    if (event.type === 'dismissed') {
      setShowPicker(false);
      return;
    }

    if (selectedDate) {
      onChange(selectedDate.getHours(), selectedDate.getMinutes());
    }
    setShowPicker(false);
  };

  const handleIosChange = (_event, selectedDate) => {
    if (selectedDate) {
      setIosDraftTime(selectedDate);
    }
  };

  const handleIosCancel = () => {
    setIosDraftTime(toTimeDate(hour, minute));
    setShowPicker(false);
  };

  const handleIosConfirm = () => {
    onChange(iosDraftTime.getHours(), iosDraftTime.getMinutes());
    setShowPicker(false);
  };

  return (
    <View style={rdStyles.dayStartContainer}>
      <Text style={rdStyles.dayStartLabel}>{t('dayStartTime')}</Text>
      <TouchableOpacity
        style={rdStyles.dayStartChip}
        onPress={() => setShowPicker(true)}
      >
        <Ionicons name="time-outline" size={13} color="#ae3cff" />
        <Text style={rdStyles.dayStartChipText}>{formatDayStartTime(hour, minute)}</Text>
        <Ionicons name="chevron-forward" size={11} color="#ae3cff" />
      </TouchableOpacity>

      {showPicker && Platform.OS === 'android' && (
        <DateTimePicker
          value={toTimeDate(hour, minute)}
          mode="time"
          display="default"
          onChange={handleAndroidChange}
        />
      )}

      {showPicker && Platform.OS === 'ios' && (
        <Modal transparent animationType="fade" visible onRequestClose={handleIosCancel}>
          <TouchableOpacity style={rdStyles.timePickerOverlay} activeOpacity={1} onPress={handleIosCancel}>
            <TouchableOpacity style={rdStyles.timePickerCard} activeOpacity={1} onPress={(e) => e.stopPropagation()}>
              <Text style={rdStyles.timePickerTitle}>{t('dayStartTime')}</Text>
              <DateTimePicker
                value={iosDraftTime}
                mode="time"
                display="spinner"
                themeVariant="light"
                onChange={handleIosChange}
              />
              <View style={rdStyles.timePickerActions}>
                <TouchableOpacity style={rdStyles.timePickerButtonSecondary} onPress={handleIosCancel}>
                  <Text style={rdStyles.timePickerButtonSecondaryText}>{t('cancel')}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={rdStyles.timePickerButtonPrimary} onPress={handleIosConfirm}>
                  <Text style={rdStyles.timePickerButtonPrimaryText}>{t('done')}</Text>
                </TouchableOpacity>
              </View>
            </TouchableOpacity>
          </TouchableOpacity>
        </Modal>
      )}
    </View>
  );
};

const rdStyles = StyleSheet.create({
  dayStartContainer: {
    alignItems: 'flex-end',
  },
  dayStartLabel: {
    fontSize: 11,
    color: '#666',
    fontWeight: '600',
    marginBottom: 4,
  },
  dayStartChip: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#F3E5FF',
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20, gap: 4,
  },
  dayStartChipText: { fontSize: 13, fontWeight: '700', color: '#ae3cff' },
  timePickerOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  timePickerCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingTop: 16,
    paddingBottom: 14,
  },
  timePickerTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#333',
    textAlign: 'center',
    marginBottom: 8,
  },
  timePickerActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 8,
  },
  timePickerButtonSecondary: {
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: '#F5F5F5',
  },
  timePickerButtonSecondaryText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#666',
  },
  timePickerButtonPrimary: {
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: '#333',
  },
  timePickerButtonPrimaryText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#fff',
  },
});

const DWELL_OPTIONS = [
  { label: '30 min', value: 30 },
  { label: '1 h', value: 60 },
  { label: '1.5 h', value: 90 },
  { label: '2 h', value: 120 },
  { label: '2.5 h', value: 150 },
  { label: '3 h', value: 180 },
  { label: '4 h', value: 240 },
  { label: '5 h', value: 300 },
  { label: 'Half day', value: 360 },
  { label: 'Full day', value: 480 },
];

const formatDwell = (minutes) => {
  if (!minutes) return null;
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
};

const RoadmapDay = ({
  dayIndex,
  mode = 'planning',
  completedPlaceIds = {},
  onDragStateChange,
  onSwitchToTripbag,
}) => {
  const { t } = useTranslation();
  const { dayAssignments, reorderPlaces, removePlaceFromTrip, calculateLegStats, updatePlaceNote, updatePlaceDwellTime, movePlace, convertDistance, dayStartTimes, updateDayStartTime, aiOptimizeDay} = useTripContext();
  const { getPlace, fetchPlaceDetails } = usePlaces();
  const theme = useThemeColor();
  const rawPlaces = dayAssignments.days[dayIndex];
  const places = useMemo(() => rawPlaces || [], [rawPlaces]);
  const isActiveMode = mode === 'active';
  const isPlanningMode = !isActiveMode;

  // Action sheet state
  const [actionSheetPlace, setActionSheetPlace] = useState(null);
  const [actionSheetIndex, setActionSheetIndex] = useState(null);
  const actionSheetAnim = useRef(new Animated.Value(0)).current;

  // Note modal state
  const [noteModalPlace, setNoteModalPlace] = useState(null);
  const [noteModalIndex, setNoteModalIndex] = useState(null);
  const [noteText, setNoteText] = useState('');
  const [noteReadOnly, setNoteReadOnly] = useState(false);

  // Move-to-day modal state
  const [moveModalPlace, setMoveModalPlace] = useState(null);
  const [moveModalIndex, setMoveModalIndex] = useState(null);

  // Dwell time picker state
  const [dwellPickerPlace, setDwellPickerPlace] = useState(null);
  const [dwellPickerIndex, setDwellPickerIndex] = useState(null);

  // Place Insights modal state
  const [insightsPlace, setInsightsPlace] = useState(null);

  // Expanded notes
  const [expandedNoteId, setExpandedNoteId] = useState(null);

  // Drag state
  const [draggedIndex, setDraggedIndex] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [legStats, setLegStats] = useState({});
  const [isLoadingStats, setIsLoadingStats] = useState(false);
  const draggedY = useRef(new Animated.Value(0)).current;
  const CARD_HEIGHT = 88;
  const SLOT_HEIGHT = 136;

  const scrollViewRef = useRef(null);
  const scrollOffsetRef = useRef(0);
  const scrollViewLayoutRef = useRef({ y: 0, height: 0 });
  const autoScrollTimerRef = useRef(null);
  const lastMoveYRef = useRef(0);
  const scrollOffsetAtDragStartRef = useRef(0);
  const lastGestureDyRef = useRef(0);
  const updateDragPositionRef = useRef(null);
  const rowShiftValuesRef = useRef({});
  const rowShiftTargetsRef = useRef({});
  const targetIndexRef = useRef(null);
  const fastDragModeRef = useRef(false);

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

  const getPlaceCompletionKey = useCallback((place) => {
    if (!place) return null;
    // Completion is entry-specific, so only schedule_id is valid.
    if (!place.schedule_id) return null;
    return String(place.schedule_id);
  }, []);

  const isPlaceCompleted = useCallback((place) => {
    const key = getPlaceCompletionKey(place);
    if (!key) return false;
    return !!completedPlaceIds[key];
  }, [completedPlaceIds, getPlaceCompletionKey]);

  const completedCount = useMemo(
    () => places.filter((place) => isPlaceCompleted(place)).length,
    [places, isPlaceCompleted]
  );

  const nextPlace = useMemo(
    () => places.find((place) => !isPlaceCompleted(place)) || null,
    [places, isPlaceCompleted]
  );
  const placeOrderKey = useMemo(() => places.map((place) => place.id).join(','), [places]);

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

  // ── Action Sheet ──
  const openActionSheet = (place, index) => {
    setActionSheetPlace(place);
    setActionSheetIndex(index);
    actionSheetAnim.setValue(0);
    Animated.spring(actionSheetAnim, { toValue: 1, useNativeDriver: true, tension: 65, friction: 11 }).start();
  };

  const closeActionSheet = (callback) => {
    Animated.timing(actionSheetAnim, { toValue: 0, duration: 200, useNativeDriver: true }).start(() => {
      setActionSheetPlace(null);
      setActionSheetIndex(null);
      if (callback) callback();
    });
  };

  const handleActionSeeDetails = () => {
    const place = actionSheetPlace;
    closeActionSheet(() => setInsightsPlace(place));
  };

  const handleActionAddNote = (readOnly = false) => {
    const nextReadOnly = readOnly === true;
    const place = actionSheetPlace;
    const index = actionSheetIndex;
    closeActionSheet(() => {
      setNoteModalPlace(place);
      setNoteModalIndex(index);
      setNoteText(place.notes || '');
      setNoteReadOnly(nextReadOnly);
    });
  };

  const handleActionMoveToDay = () => {
    const place = actionSheetPlace;
    if (!place || isPlaceCompleted(place)) {
      closeActionSheet();
      return;
    }
    const index = actionSheetIndex;
    closeActionSheet(() => {
      setMoveModalPlace(place);
      setMoveModalIndex(index);
    });
  };

  const handleActionEditDwell = () => {
    const place = actionSheetPlace;
    if (!place || isPlaceCompleted(place)) {
      closeActionSheet();
      return;
    }
    const index = actionSheetIndex;
    closeActionSheet(() => {
      setDwellPickerPlace(place);
      setDwellPickerIndex(index);
    });
  };

  const handleActionDelete = () => {
    const place = actionSheetPlace;
    if (!place || isPlaceCompleted(place)) {
      closeActionSheet();
      return;
    }
    const index = actionSheetIndex;
    closeActionSheet(() => {
      analyticsService.trackItineraryRemove(place, dayIndex);
      removePlaceFromTrip(place.id, `day${dayIndex}`, index);
    });
  };

  // ── Dwell time (also opens from card tap on dwell badge) ──
  const openDwellPicker = (place, index) => {
    setDwellPickerPlace(place);
    setDwellPickerIndex(index);
  };

  const handleSelectDwell = (minutes) => {
    if (dwellPickerPlace) {
      updatePlaceDwellTime(dayIndex, dwellPickerPlace.place_id || dwellPickerPlace.id, minutes, dwellPickerIndex);
    }
    setDwellPickerPlace(null);
  };

  const handleClearDwell = () => {
    if (dwellPickerPlace) {
      updatePlaceDwellTime(dayIndex, dwellPickerPlace.place_id || dwellPickerPlace.id, null, dwellPickerIndex);
    }
    setDwellPickerPlace(null);
  };

  // ── Note Modal ──
  const handleSaveNote = () => {
    if (noteModalPlace) {
      updatePlaceNote(dayIndex, noteModalPlace.place_id || noteModalPlace.id, noteText, noteModalIndex);
    }
    setNoteModalPlace(null);
  };

  // ── Move to Day ──
  const handleMoveToDay = (targetDayIndex) => {
    if (moveModalPlace && targetDayIndex !== dayIndex) {
      movePlace(moveModalPlace.id, `day${dayIndex}`, `day${targetDayIndex}`);
    }
    setMoveModalPlace(null);
  };

  const handleMoveToUnscheduled = () => {
    if (moveModalPlace) {
      analyticsService.trackItineraryRemove(moveModalPlace, dayIndex);
      removePlaceFromTrip(moveModalPlace.id, `day${dayIndex}`, moveModalIndex);
    }
    setMoveModalPlace(null);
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

    for (let index = 0; index < places.length; index += 1) {
      const value = getRowShiftValue(index);
      let shift = 0;

      if (!suppress && nextDraggedIndex !== null && nextTargetIndex !== null && nextTargetIndex !== nextDraggedIndex) {
        if (nextDraggedIndex < nextTargetIndex && index > nextDraggedIndex && index <= nextTargetIndex) {
          shift = -SLOT_HEIGHT;
        } else if (nextDraggedIndex > nextTargetIndex && index >= nextTargetIndex && index < nextDraggedIndex) {
          shift = SLOT_HEIGHT;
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
  }, [getRowShiftValue, places.length, SLOT_HEIGHT]);

  const computeTarget = useCallback((dy) => {
    const currentIdx = dragIndexRef.current;
    if (currentIdx === null) return null;
    const triggerDistance = SLOT_HEIGHT * REORDER_PREVIEW_TRIGGER_RATIO;
    const absDy = Math.abs(dy);
    const steps = absDy < triggerDistance
      ? 0
      : 1 + Math.floor((absDy - triggerDistance) / SLOT_HEIGHT);
    const delta = dy < 0 ? -steps : steps;
    return Math.max(0, Math.min(places.length - 1, currentIdx + delta));
  }, [places.length, SLOT_HEIGHT]);

  const updateDragPosition = useCallback((gestureDy) => {
    const scrollDelta = scrollOffsetRef.current - scrollOffsetAtDragStartRef.current;
    const effectiveDy = gestureDy + scrollDelta;
    const { y: layoutY, height: layoutH } = scrollViewLayoutRef.current;
    const cardH = CARD_HEIGHT;
    let clampedTranslateY = effectiveDy;
    if (layoutH) {
      const cardScreenY = cardStartScreenYRef.current + gestureDy;
      const minY = layoutY + CLAMP_PADDING;
      const maxY = layoutY + layoutH - CLAMP_PADDING - cardH - BOTTOM_BAR_HEIGHT;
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
    const topEdge = layoutY;
    const bottomEdge = layoutY + layoutH;
    let scrollDelta = 0;
    if (moveY < topEdge + AUTO_SCROLL_EDGE) {
      const intensity = Math.min(1, (topEdge + AUTO_SCROLL_EDGE - moveY) / AUTO_SCROLL_EDGE);
      scrollDelta = -AUTO_SCROLL_SPEED * (0.3 + 0.7 * intensity);
    } else if (moveY > bottomEdge - AUTO_SCROLL_EDGE) {
      const intensity = Math.min(1, (moveY - (bottomEdge - AUTO_SCROLL_EDGE)) / AUTO_SCROLL_EDGE);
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

  const panRespondersRef = useRef({});
  const dragIndexRef = useRef(null);
  const longPressTimerRef = useRef(null);
  const longPressActiveRef = useRef(false);
  const cardStartScreenYRef = useRef(0);
  const cardRefs = useRef({});

  const panResponders = useMemo(() => {
    const responders = {};
    places.forEach((place, index) => {
      const key = `${dayIndex}-${place.id}-${index}`;
      if (panRespondersRef.current[key]) { responders[key] = panRespondersRef.current[key]; return; }
      const resetDrag = () => {
        draggedY.stopAnimation(); draggedY.setValue(0);
        clearRowShifts(false);
        dragIndexRef.current = null; longPressActiveRef.current = false;
        targetIndexRef.current = null;
        fastDragModeRef.current = false;
        if (longPressTimerRef.current) { clearTimeout(longPressTimerRef.current); longPressTimerRef.current = null; }
        setDraggedIndex(null); setTarget(null); setIsDragging(false);
        onDragStateChange?.(false); stopAutoScroll();
      };
      responders[key] = PanResponder.create({
        onStartShouldSetPanResponder: () => {
          return true;
        },
        onMoveShouldSetPanResponder: () => {
          return longPressActiveRef.current;
        },
        onPanResponderGrant: (_, gestureState) => {
          longPressActiveRef.current = false;
          cardStartScreenYRef.current = gestureState.y0;
          if (isActiveMode) return;
          longPressTimerRef.current = setTimeout(() => {
            longPressActiveRef.current = true;
            dragIndexRef.current = index;
            scrollOffsetAtDragStartRef.current = scrollOffsetRef.current;
            lastGestureDyRef.current = 0;
            fastDragModeRef.current = false;
            clearRowShifts(false);
            const cardView = cardRefs.current[`${dayIndex}-${place.id}-${index}`];
            if (cardView) cardView.measureInWindow((_x, y) => { cardStartScreenYRef.current = y; });
            setDraggedIndex(index); setTarget(index); setIsDragging(true);
            onDragStateChange?.(true); draggedY.setValue(0);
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
          lastMoveYRef.current = gestureState.moveY;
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
            if (longPressTimerRef.current) { clearTimeout(longPressTimerRef.current); longPressTimerRef.current = null; }
            openActionSheet(place, index);
            return;
          }
          stopAutoScroll();
          const currentIdx = dragIndexRef.current;
          const scrollDelta = scrollOffsetRef.current - scrollOffsetAtDragStartRef.current;
          const newIndex = computeTarget(gestureState.dy + scrollDelta);
          updateRowShiftPreview(currentIdx, currentIdx, { animated: true, suppress: false });
          if (newIndex !== null && newIndex !== currentIdx) {
            analyticsService.trackManualReorder(places[currentIdx], dayIndex, currentIdx, newIndex);
            resetDrag(); reorderPlaces(dayIndex, currentIdx, newIndex);
          } else {
            Animated.spring(draggedY, { toValue: 0, useNativeDriver: false }).start(resetDrag);
          }
        },
        onPanResponderTerminate: () => {
          resetDrag();
        },
        onPanResponderTerminationRequest: () => {
          const allow = !longPressActiveRef.current;
          return allow;
        },
      });
    });
    panRespondersRef.current = responders;
    return responders;
  }, [clearRowShifts, computeTarget, dayIndex, isActiveMode, onDragStateChange, placeOrderKey, reorderPlaces, setTarget, startAutoScroll, stopAutoScroll, updateRowShiftPreview]);

  if (places.length === 0) {
    return (
      <View style={styles.emptyContainer}>
        <Ionicons name="map-outline" size={48} color="#E0E0E0" style={{marginBottom: 16}} />
        <Text style={styles.emptyTitle}>{t('emptyDayTitle')}</Text>
        <Text style={styles.emptyText}>
          {isActiveMode ? t('noPlacesPlanned') : t('emptyDayText', { day: dayIndex + 1 })}
        </Text>
        {onSwitchToTripbag && (
          <TouchableOpacity style={styles.emptyAddBtn} onPress={onSwitchToTripbag} activeOpacity={0.7}>
            <Ionicons name="add-circle-outline" size={20} color="#999" />
            <Text style={styles.emptyAddBtnText}>{t('addPlaceFromTripbag')}</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  }

  // ── Render card content (shared for iOS/Android) ──
  const renderCardInner = (place, index, isCompleted) => (
    <>
      <Image source={getPlaceImage(place)} style={styles.placeImage} />
      <View style={styles.textContainer}>
        <Text style={[styles.placeTitle, isCompleted && styles.placeTitleCompleted]} numberOfLines={1}>{place.name || place.title || 'Place'}</Text>
        <View style={styles.metaRow}>
          {isActiveMode ? (
            <View style={[styles.visitStatusBadge, isCompleted && styles.visitStatusBadgeDone]}>
              <Ionicons name={isCompleted ? 'checkmark-circle' : 'location-outline'} size={12} color={isCompleted ? '#0A7F3F' : '#555'} />
              <Text style={[styles.visitStatusText, isCompleted && styles.visitStatusTextDone]}>
                {isCompleted ? t('visited') : t('inProgress')}
              </Text>
            </View>
          ) : (
            place.dwell_minutes ? (
              <TouchableOpacity
                style={styles.dwellBadge}
                onPress={(e) => {
                  e.stopPropagation?.();
                  if (isCompleted) return;
                  openDwellPicker(place, index);
                }}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="time-outline" size={12} color="#333" />
                <Text style={styles.dwellText}>{formatDwell(place.dwell_minutes)}</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={styles.dwellBadgeEmpty}
                onPress={(e) => {
                  e.stopPropagation?.();
                  if (isCompleted) return;
                  openDwellPicker(place, index);
                }}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="time-outline" size={12} color="#CCC" />
                <Text style={styles.dwellTextEmpty}>{t('setTime')}</Text>
              </TouchableOpacity>
            )
          )}
        </View>
      </View>
      {isActiveMode ? (
        <Ionicons name={isCompleted ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={isCompleted ? '#0A7F3F' : '#C4C4C4'} />
      ) : (
        <Ionicons name="chevron-forward" size={18} color="#CCC" />
      )}
    </>
  );

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        ref={scrollViewRef}
        style={styles.container}
        contentContainerStyle={{paddingBottom: 120, paddingTop: 20}}
        showsVerticalScrollIndicator={false}
        scrollEnabled={Platform.OS === 'android' ? true : !isDragging}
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
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.headerTitle}>Day {dayIndex + 1}</Text>
            {isActiveMode && (
              <Text style={styles.activeProgressText}>{completedCount}/{places.length} {t('visited')}</Text>
            )}
          </View>
          <View style={styles.headerActions}>
            {isPlanningMode && (
              <DayStartPicker
                hour={dayStartTimes[dayIndex]?.hour ?? 9}
                minute={dayStartTimes[dayIndex]?.minute ?? 0}
                onChange={(h, m) => updateDayStartTime(dayIndex, h, m)}
              />
            )}
            {isPlanningMode ? (
              <TouchableOpacity style={styles.headerBtn} onPress={handleOptimizeDay}>
                <Ionicons name="sparkles" size={14} color="#333" />
                <Text style={styles.headerBtnText}>{t('autoArrange')}</Text>
              </TouchableOpacity>
            ) : (
              <View style={styles.nextStopBadge}>
                <Ionicons name="navigate-outline" size={12} color="#333" />
                <Text style={styles.nextStopText} numberOfLines={1}>
                  {nextPlace ? `${t('next_place')} ${nextPlace.name || nextPlace.title || t('place')}` : t('day_complete')}
                </Text>
              </View>
            )}
          </View>
        </View>

        {isActiveMode && (
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${places.length ? Math.round((completedCount / places.length) * 100) : 0}%` }]} />
          </View>
        )}

        <View style={styles.timelineWrapper}>
          {places.map((place, index) => {
            const panKey = `${dayIndex}-${place.id}-${index}`;
            const responder = panResponders[panKey];
            const isBeingDragged = draggedIndex === index;
            const rowShiftY = getRowShiftValue(index);
            const isNoteExpanded = expandedNoteId === `${place.id}-${index}`;
            const isCompleted = isPlaceCompleted(place);
            return (
              <Animated.View
                key={`${place.id}-${index}`}
                style={[
                  styles.itemWrapper,
                  { transform: [{ translateY: isBeingDragged ? draggedY : rowShiftY }] },
                  isBeingDragged && { zIndex: 1000 },
                  !isBeingDragged && isDragging && styles.placeCardDimmed,
                ]}
              >
                <Animated.View
                  ref={(ref) => { cardRefs.current[panKey] = ref; }}
                  {...(responder ? responder.panHandlers : {})}
                  style={[
                    styles.placeCard,
                    isActiveMode && styles.placeCardActive,
                    isCompleted && styles.placeCardCompleted,
                    isBeingDragged && styles.placeCardDragging,
                    isBeingDragged && { transform: [{ scale: 1.05 }] },
                  ]}
                >
                  {renderCardInner(place, index, isCompleted)}
                </Animated.View>

                {/* Note below card (collapsible) */}
                {place.notes ? (
                  <TouchableOpacity
                    style={styles.noteContainer}
                    onPress={() => setExpandedNoteId(isNoteExpanded ? null : `${place.id}-${index}`)}
                    activeOpacity={0.7}
                  >
                    <Ionicons name="document-text-outline" size={13} color="#888" style={{ marginTop: 1 }} />
                    <Text style={[styles.noteText, !isNoteExpanded && styles.noteTextCollapsed]} numberOfLines={isNoteExpanded ? undefined : 1}>
                      {place.notes}
                    </Text>
                    <Ionicons name={isNoteExpanded ? "chevron-up" : "chevron-down"} size={14} color="#CCC" />
                  </TouchableOpacity>
                ) : null}

                {/* Timeline Dots */}
                <View style={styles.timelineDecor}>
                  <View style={styles.dot}><Text style={styles.dotNum}>{index + 1}</Text></View>
                </View>

                {/* Transport Row (compact, centered) */}
                {index !== places.length - 1 && (
                  <View style={styles.transportRow}>
                    <View style={styles.transportLineConnector}><View style={styles.dashedLine} /></View>
                    <View style={styles.transportContent}>
                      {isLoadingStats ? (
                        <ActivityIndicator size="small" color={theme.primary} style={{ paddingVertical: 6 }} />
                      ) : (() => {
                        const nextPlace = places[index + 1];
                        const stats = legStats[`${place.id}-${nextPlace.id}`];
                        if (!stats) return null;
                        const isWalkBest = stats.bestMode === 'walk';
                        return (
                          <View style={styles.transportCard}>
                            <View style={[styles.transportModeInfo, isWalkBest && styles.transportModeBest]}>
                              <Ionicons name="walk" size={12} color={isWalkBest ? "#333" : "#bbb"} />
                              <Text style={[styles.transportModeText, isWalkBest && styles.transportModeTextBest]}>{formatTime(stats.walkTime)}</Text>
                            </View>
                            <View style={styles.transportDivider} />
                            <View style={[styles.transportModeInfo, !isWalkBest && styles.transportModeBest]}>
                              <Ionicons name="car" size={12} color={!isWalkBest ? "#333" : "#bbb"} />
                              <Text style={[styles.transportModeText, !isWalkBest && styles.transportModeTextBest]}>{formatTime(stats.driveTime)}</Text>
                            </View>
                            <Text style={styles.distanceText}>{convertDistance(stats.distance)}</Text>
                            <TouchableOpacity style={styles.navigateBtn} onPress={() => { analyticsService.trackNavigateClick(place, nextPlace, dayIndex); openMapDirections(place.lat, place.lon, nextPlace.lat, nextPlace.lon); }}>
                              <Ionicons name="navigate-outline" size={12} color="#333" />
                            </TouchableOpacity>
                          </View>
                        );
                      })()}
                    </View>
                  </View>
                )}
              </Animated.View>
            );
          })}

          {/* Add place button */}
          {onSwitchToTripbag && isPlanningMode && (
            <TouchableOpacity style={styles.addPlaceBtn} onPress={onSwitchToTripbag} activeOpacity={0.7}>
              <Ionicons name="add-circle-outline" size={20} color="#999" />
              <Text style={styles.addPlaceBtnText}>{t('addPlaceFromTripbag')}</Text>
            </TouchableOpacity>
          )}
        </View>
      </ScrollView>

      {/* ── Apple-style Action Sheet ── */}
      {actionSheetPlace && (
        <Modal transparent animationType="none" visible onRequestClose={() => closeActionSheet()}>
          <TouchableOpacity style={styles.actionSheetOverlay} activeOpacity={1} onPress={() => closeActionSheet()}>
            <Animated.View
              style={[
                styles.actionSheetContainer,
                { transform: [{ translateY: actionSheetAnim.interpolate({ inputRange: [0, 1], outputRange: [400, 0] }) }], opacity: actionSheetAnim }
              ]}
            >
              <TouchableOpacity activeOpacity={1} onPress={(e) => e.stopPropagation()}>
                <View style={styles.actionSheetCard}>
                  <View style={styles.actionSheetHeader}>
                    <Text style={styles.actionSheetTitle} numberOfLines={1}>{actionSheetPlace.name || actionSheetPlace.title || 'Place'}</Text>
                  </View>

                  {(() => {
                    const lockedByCompletion = isPlaceCompleted(actionSheetPlace);
                    const readOnlyMode = isActiveMode || lockedByCompletion;

                    return (
                      <>
                        <TouchableOpacity style={styles.actionSheetItem} onPress={handleActionSeeDetails}>
                          <Ionicons name="information-circle-outline" size={22} color="#333" />
                          <Text style={styles.actionSheetItemText}>{t('seeDetails')}</Text>
                          <Ionicons name="chevron-forward" size={18} color="#CCC" />
                        </TouchableOpacity>

                        {readOnlyMode ? (
                          actionSheetPlace.notes ? (
                            <>
                              <View style={styles.actionSheetSeparator} />
                              <TouchableOpacity style={styles.actionSheetItem} onPress={() => handleActionAddNote(true)}>
                                <Ionicons name="document-text-outline" size={22} color="#333" />
                                <Text style={styles.actionSheetItemText}>{t('viewNote')}</Text>
                                <Ionicons name="chevron-forward" size={18} color="#CCC" />
                              </TouchableOpacity>
                            </>
                          ) : null
                        ) : (
                          <>
                            <View style={styles.actionSheetSeparator} />
                            <TouchableOpacity style={styles.actionSheetItem} onPress={() => handleActionAddNote(false)}>
                              <Ionicons name="create-outline" size={22} color="#333" />
                              <Text style={styles.actionSheetItemText}>{actionSheetPlace.notes ? t('editNote') : t('addNote')}</Text>
                              <Ionicons name="chevron-forward" size={18} color="#CCC" />
                            </TouchableOpacity>

                            <View style={styles.actionSheetSeparator} />

                            <TouchableOpacity style={styles.actionSheetItem} onPress={handleActionMoveToDay}>
                              <Ionicons name="swap-horizontal-outline" size={22} color="#333" />
                              <Text style={styles.actionSheetItemText}>{t('moveToAnotherDay')}</Text>
                              <Ionicons name="chevron-forward" size={18} color="#CCC" />
                            </TouchableOpacity>

                            <View style={styles.actionSheetSeparator} />

                            <TouchableOpacity style={styles.actionSheetItem} onPress={handleActionEditDwell}>
                              <Ionicons name="hourglass-outline" size={22} color="#333" />
                              <Text style={styles.actionSheetItemText}>{t('editStayingTime')}</Text>
                              {actionSheetPlace.dwell_minutes && <Text style={styles.actionSheetItemSub}>{formatDwell(actionSheetPlace.dwell_minutes)}</Text>}
                              <Ionicons name="chevron-forward" size={18} color="#CCC" />
                            </TouchableOpacity>

                            <View style={styles.actionSheetSeparator} />

                            <TouchableOpacity style={styles.actionSheetItem} onPress={handleActionDelete}>
                              <Ionicons name="trash-outline" size={22} color="#FF3B30" />
                              <Text style={[styles.actionSheetItemText, { color: '#FF3B30' }]}>{t('removeFromSchedule')}</Text>
                            </TouchableOpacity>
                          </>
                        )}
                      </>
                    );
                  })()}
                </View>

                <TouchableOpacity style={styles.actionSheetCancelBtn} onPress={() => closeActionSheet()}>
                  <Text style={styles.actionSheetCancelText}>{t('cancel')}</Text>
                </TouchableOpacity>
              </TouchableOpacity>
            </Animated.View>
          </TouchableOpacity>
        </Modal>
      )}

      {/* ── Dwell Time Picker Modal ── */}
      {dwellPickerPlace && (
        <Modal transparent animationType="slide" visible onRequestClose={() => setDwellPickerPlace(null)}>
          <TouchableOpacity style={styles.dwellModalOverlay} activeOpacity={1} onPress={() => setDwellPickerPlace(null)}>
            <TouchableOpacity activeOpacity={1} style={styles.dwellModalContent} onPress={(e) => e.stopPropagation()}>
              <View style={styles.noteModalHandle} />
              <Text style={styles.dwellModalTitle}>{t('stayingTime')}</Text>
              <Text style={styles.dwellModalSub}>{dwellPickerPlace.name || dwellPickerPlace.title}</Text>
              <View style={styles.dwellGrid}>
                {DWELL_OPTIONS.map((opt) => {
                  const isActive = dwellPickerPlace.dwell_minutes === opt.value;
                  return (
                    <TouchableOpacity
                      key={opt.value}
                      style={[styles.dwellOption, isActive && styles.dwellOptionActive]}
                      onPress={() => handleSelectDwell(opt.value)}
                    >
                      <Text style={[styles.dwellOptionText, isActive && styles.dwellOptionTextActive]}>{opt.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <View style={styles.dwellModalActions}>
                <TouchableOpacity onPress={handleClearDwell} style={styles.dwellClearBtn}>
                  <Text style={styles.dwellClearText}>{t('clear')}</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setDwellPickerPlace(null)} style={styles.dwellDoneBtn}>
                  <Text style={styles.dwellDoneText}>{t('done')}</Text>
                </TouchableOpacity>
              </View>
            </TouchableOpacity>
          </TouchableOpacity>
        </Modal>
      )}

      {/* ── Note Modal ── */}
      {noteModalPlace && (
        <Modal transparent animationType="slide" visible onRequestClose={() => setNoteModalPlace(null)}>
          <KeyboardAvoidingView style={styles.noteModalOverlay} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
            <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={() => setNoteModalPlace(null)} />
            <View style={styles.noteModalContent}>
              <View style={styles.noteModalHandle} />
              <Text style={styles.noteModalTitle}>{noteReadOnly ? t('noteLabel') : (noteModalPlace.notes ? t('editNoteLabel') : t('addNoteLabel'))}</Text>
              <Text style={styles.noteModalSub}>{noteModalPlace.name || noteModalPlace.title}</Text>
              <TextInput
                style={[styles.noteInput, noteReadOnly && { color: '#666', backgroundColor: '#F8F8F8' }]}
                value={noteText}
                onChangeText={setNoteText}
                placeholder={t('addPlaceNotePlaceholder')}
                placeholderTextColor="#BBB"
                multiline
                autoFocus={!noteReadOnly}
                editable={!noteReadOnly}
                maxLength={500}
              />
              <View style={styles.noteModalActions}>
                {!noteReadOnly && noteText.length > 0 && (
                  <TouchableOpacity onPress={() => setNoteText('')} style={styles.noteModalClearBtn}>
                    <Text style={styles.noteModalClearText}>{t('clear')}</Text>
                  </TouchableOpacity>
                )}
                <View style={{ flex: 1 }} />
                {noteReadOnly ? (
                  <TouchableOpacity onPress={() => setNoteModalPlace(null)} style={styles.noteModalSaveBtn}>
                    <Text style={styles.noteModalSaveText}>{t('close')}</Text>
                  </TouchableOpacity>
                ) : (
                  <>
                    <TouchableOpacity onPress={() => setNoteModalPlace(null)} style={styles.noteModalCancelBtn}>
                      <Text style={styles.noteModalCancelText}>{t('cancel')}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={handleSaveNote} style={styles.noteModalSaveBtn}>
                      <Text style={styles.noteModalSaveText}>{t('save')}</Text>
                    </TouchableOpacity>
                  </>
                )}
              </View>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      )}

      {/* ── Move to Day Modal ── */}
      {moveModalPlace && (
        <Modal transparent animationType="slide" visible onRequestClose={() => setMoveModalPlace(null)}>
          <TouchableOpacity style={styles.moveModalOverlay} activeOpacity={1} onPress={() => setMoveModalPlace(null)}>
            <TouchableOpacity activeOpacity={1} style={styles.moveModalContent} onPress={(e) => e.stopPropagation()}>
              <View style={styles.noteModalHandle} />
              <Text style={styles.moveModalTitle}>{t('moveTo')}</Text>
              <Text style={styles.moveModalSub}>{moveModalPlace.name || moveModalPlace.title}</Text>
              <ScrollView style={styles.moveModalList} showsVerticalScrollIndicator={false}>
                {dayAssignments.days.map((dayPlaces, idx) => {
                  const isCurrent = idx === dayIndex;
                  return (
                    <TouchableOpacity
                      key={idx}
                      style={[styles.moveModalDayRow, isCurrent && styles.moveModalDayRowCurrent]}
                      onPress={() => !isCurrent && handleMoveToDay(idx)}
                      disabled={isCurrent}
                    >
                      <Text style={[styles.moveModalDayText, isCurrent && styles.moveModalDayTextCurrent]}>
                        Day {idx + 1}
                      </Text>
                      <Text style={styles.moveModalDayCount}>
                        {dayPlaces.length} place{dayPlaces.length !== 1 ? 's' : ''}
                      </Text>
                      {isCurrent && <Text style={[styles.moveModalCurrentLabel, { color: theme.primary, backgroundColor: theme.veryLight }]}>{t('current')}</Text>}
                    </TouchableOpacity>
                  );
                })}
                <TouchableOpacity style={styles.moveModalUnscheduledRow} onPress={handleMoveToUnscheduled}>
                  <Ionicons name="arrow-undo-outline" size={18} color="#888" />
                  <Text style={styles.moveModalUnscheduledText}>{t('moveToUnscheduled')}</Text>
                </TouchableOpacity>
              </ScrollView>
            </TouchableOpacity>
          </TouchableOpacity>
        </Modal>
      )}

      {/* ── Place Insights Modal ── */}
      <PlaceInsightsModal
        visible={!!insightsPlace}
        onClose={() => setInsightsPlace(null)}
        placeId={insightsPlace?.place_id || insightsPlace?.id}
        placeName={insightsPlace?.name || insightsPlace?.title || ''}
        placeCategory={insightsPlace?.displayCategory || insightsPlace?.category || ''}
        placeData={insightsPlace || {}}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: 32, backgroundColor: '#FFFFFF' },

  emptyContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: 80 },
  emptyTitle: { fontSize: 20, fontWeight: '700', color: '#333' },
  emptyText: { color: '#888', marginTop: 8, textAlign: 'center', fontSize: 14, paddingHorizontal: 40 },
  emptyAddBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 24, borderWidth: 1, borderColor: '#E0E0E0', borderStyle: 'dashed', borderRadius: 14, paddingVertical: 14, paddingHorizontal: 40, width: '80%' },
  emptyAddBtnText: { fontSize: 15, fontWeight: '600', color: '#999' },

  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  headerTitle: { fontSize: 17, fontWeight: '700', color: '#333' },
  headerActions: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  headerBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#F5F5F5', paddingVertical: 6, paddingHorizontal: 12, borderRadius: 16 },
  headerBtnText: { fontSize: 12, fontWeight: '600', color: '#333' },
  activeProgressText: { fontSize: 12, color: '#666', marginTop: 2, fontWeight: '600' },
  nextStopBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#F2F7F3', borderWidth: 1, borderColor: '#D6E8DA', paddingVertical: 6, paddingHorizontal: 10, borderRadius: 14, maxWidth: 180 },
  nextStopText: { fontSize: 11, color: '#2F4D38', fontWeight: '600', flexShrink: 1 },
  progressTrack: { height: 8, backgroundColor: '#EBEBEB', borderRadius: 8, marginBottom: 14, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: '#0A7F3F', borderRadius: 8 },

  timelineWrapper: { paddingLeft: 20 },
  addPlaceBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 14, marginTop: 8, borderWidth: 1, borderColor: '#E0E0E0', borderStyle: 'dashed', borderRadius: 14 },
  addPlaceBtnText: { fontSize: 14, fontWeight: '500', color: '#999' },
  itemWrapper: { marginBottom: 0, position: 'relative', paddingBottom: 4 },

  timelineDecor: { position: 'absolute', left: -20, top: 16, height: 88, alignItems: 'center', width: 24 },
  dot: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#333', alignItems: 'center', justifyContent: 'center', zIndex: 2, borderWidth: 2, borderColor: '#FFFFFF' },
  dotNum: { fontSize: 10, fontWeight: '700', color: 'white' },

  placeCard: { flexDirection: 'row', backgroundColor: 'white', borderRadius: 16, padding: 12, borderWidth: 1, borderColor: '#F0F0F0', alignItems: 'center' },
  placeCardActive: { borderColor: '#E8ECEA' },
  placeCardCompleted: { backgroundColor: '#F7FBF8', borderColor: '#D6E8DA' },
  placeCardDragging: { borderColor: '#333', backgroundColor: '#F8F8F8', shadowColor: "#000", shadowOffset: {width: 0, height: 10}, shadowOpacity: 0.18, shadowRadius: 20, elevation: 14 },
  placeCardDimmed: { opacity: 0.65 },
  cardTouchable: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  placeImage: { width: 64, height: 64, borderRadius: 12, backgroundColor: '#F0F0F0' },
  textContainer: { flex: 1, marginLeft: 16, justifyContent: 'center' },
  placeTitle: { fontSize: 16, fontWeight: '600', color: '#333', marginBottom: 6 },
  placeTitleCompleted: { color: '#60826A', textDecorationLine: 'line-through' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  visitStatusBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#F2F3F2', paddingVertical: 4, paddingHorizontal: 8, borderRadius: 10 },
  visitStatusBadgeDone: { backgroundColor: '#E7F4EC' },
  visitStatusText: { fontSize: 12, fontWeight: '600', color: '#555' },
  visitStatusTextDone: { color: '#0A7F3F' },

  // Dwell time badges on card
  dwellBadge: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: '#F5F5F5', paddingVertical: 3, paddingHorizontal: 8, borderRadius: 10 },
  dwellText: { fontSize: 12, fontWeight: '600', color: '#333' },
  dwellBadgeEmpty: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  dwellTextEmpty: { fontSize: 12, fontWeight: '500', color: '#CCC' },

  // Note below card
  noteContainer: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, paddingHorizontal: 12, paddingVertical: 8, marginTop: 2, backgroundColor: '#FAFAFA', borderRadius: 12, borderWidth: 1, borderColor: '#F0F0F0' },
  noteText: { flex: 1, fontSize: 13, color: '#666', lineHeight: 18 },
  noteTextCollapsed: { },

  // Transport row (compact)
  transportRow: { flexDirection: 'row', marginLeft: -20, marginVertical: 4, minHeight: 28 },
  transportLineConnector: { width: 20, alignItems: 'center', paddingVertical: 2 },
  dashedLine: { width: 1.5, flex: 1, backgroundColor: '#E0E0E0' },
  transportContent: { flex: 1, paddingLeft: 12, justifyContent: 'center' },

  transportCard: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', backgroundColor: '#FAFAFA', borderRadius: 12, paddingVertical: 4, paddingHorizontal: 8, gap: 6, borderWidth: 1, borderColor: '#F0F0F0' },
  transportModeInfo: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingVertical: 1, paddingHorizontal: 4, borderRadius: 8 },
  transportModeBest: { backgroundColor: '#F0F0F0' },
  transportModeText: { fontSize: 11, color: '#bbb', fontWeight: '500' },
  transportModeTextBest: { color: '#333', fontWeight: '700' },
  transportDivider: { width: 1, height: 12, backgroundColor: '#E0E0E0' },
  navigateBtn: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#F0F0F0', alignItems: 'center', justifyContent: 'center' },

  // Action Sheet (Apple style)
  actionSheetOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  actionSheetContainer: { paddingHorizontal: 8, paddingBottom: Platform.OS === 'ios' ? 34 : 16 },
  actionSheetCard: { backgroundColor: '#F9F9F9', borderRadius: 14, overflow: 'hidden' },
  actionSheetHeader: { paddingVertical: 14, paddingHorizontal: 20, alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#E0E0E0' },
  actionSheetTitle: { fontSize: 13, fontWeight: '600', color: '#888' },
  actionSheetItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 16, paddingHorizontal: 20 },
  actionSheetItemText: { fontSize: 17, color: '#333', marginLeft: 14, flex: 1 },
  actionSheetItemSub: { fontSize: 13, color: '#888', marginRight: 4 },
  actionSheetSeparator: { height: StyleSheet.hairlineWidth, backgroundColor: '#E0E0E0', marginLeft: 56 },
  actionSheetCancelBtn: { backgroundColor: '#FFFFFF', borderRadius: 14, marginTop: 8, paddingVertical: 18, alignItems: 'center' },
  actionSheetCancelText: { fontSize: 17, fontWeight: '600', color: '#333' },

  // Dwell Time Picker Modal
  dwellModalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  dwellModalContent: { backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: 24, paddingBottom: Platform.OS === 'ios' ? 40 : 24, paddingTop: 12 },
  dwellModalTitle: { fontSize: 18, fontWeight: '700', color: '#333', marginBottom: 4 },
  dwellModalSub: { fontSize: 14, color: '#888', marginBottom: 20 },
  dwellGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  dwellOption: { paddingVertical: 12, paddingHorizontal: 18, borderRadius: 12, backgroundColor: '#F5F5F5', minWidth: 70, alignItems: 'center' },
  dwellOptionActive: { backgroundColor: '#333' },
  dwellOptionText: { fontSize: 15, fontWeight: '600', color: '#333' },
  dwellOptionTextActive: { color: '#fff' },
  dwellModalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12, marginTop: 24 },
  dwellClearBtn: { paddingVertical: 10, paddingHorizontal: 18, borderRadius: 12, backgroundColor: '#F5F5F5' },
  dwellClearText: { fontSize: 14, fontWeight: '600', color: '#999' },
  dwellDoneBtn: { paddingVertical: 10, paddingHorizontal: 20, borderRadius: 12, backgroundColor: '#333' },
  dwellDoneText: { fontSize: 14, fontWeight: '700', color: '#fff' },

  // Note Modal
  noteModalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  noteModalContent: { backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: 24, paddingBottom: Platform.OS === 'ios' ? 40 : 24, paddingTop: 12 },
  noteModalHandle: { width: 40, height: 4, backgroundColor: '#E0E0E0', borderRadius: 2, alignSelf: 'center', marginBottom: 16 },
  noteModalTitle: { fontSize: 18, fontWeight: '700', color: '#333', marginBottom: 4 },
  noteModalSub: { fontSize: 14, color: '#888', marginBottom: 16 },
  noteInput: { backgroundColor: '#F5F5F5', borderRadius: 14, padding: 16, fontSize: 16, color: '#333', minHeight: 120, textAlignVertical: 'top' },
  noteModalActions: { flexDirection: 'row', alignItems: 'center', marginTop: 16, gap: 12 },
  noteModalClearBtn: { paddingVertical: 10, paddingHorizontal: 16, borderRadius: 12, backgroundColor: '#F5F5F5' },
  noteModalClearText: { fontSize: 14, fontWeight: '600', color: '#999' },
  noteModalCancelBtn: { paddingVertical: 10, paddingHorizontal: 16, borderRadius: 12, backgroundColor: '#F5F5F5' },
  noteModalCancelText: { fontSize: 14, fontWeight: '600', color: '#333' },
  noteModalSaveBtn: { paddingVertical: 10, paddingHorizontal: 20, borderRadius: 12, backgroundColor: '#333' },
  noteModalSaveText: { fontSize: 14, fontWeight: '700', color: '#fff' },

  // Move to Day Modal
  moveModalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  moveModalContent: { backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: 24, paddingBottom: Platform.OS === 'ios' ? 40 : 24, paddingTop: 12, maxHeight: '60%' },
  moveModalTitle: { fontSize: 18, fontWeight: '700', color: '#333', marginBottom: 4 },
  moveModalSub: { fontSize: 14, color: '#888', marginBottom: 16 },
  moveModalList: { },
  moveModalDayRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#F0F0F0' },
  moveModalDayRowCurrent: { opacity: 0.4 },
  moveModalDayText: { fontSize: 16, fontWeight: '600', color: '#333', flex: 1 },
  moveModalDayTextCurrent: { color: '#888' },
  moveModalDayCount: { fontSize: 13, color: '#888', marginRight: 8 },
  moveModalCurrentLabel: { fontSize: 12, fontWeight: '600', color: '#ae3cff', backgroundColor: '#ae3cff15', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8 },
  moveModalUnscheduledRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 16, gap: 10, marginTop: 8, borderTopWidth: 1, borderTopColor: '#F0F0F0' },
  moveModalUnscheduledText: { fontSize: 15, fontWeight: '500', color: '#888' },
});

export default RoadmapDay;
