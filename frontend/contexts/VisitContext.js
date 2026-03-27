import React, { createContext, useContext, useState, useCallback, useRef } from 'react';
import { Share } from 'react-native';
import Constants from 'expo-constants';
import { useApiClient } from '../utils/apiClient';

const API_BASE_URL = Constants.expoConfig?.extra?.backendUrl || 'http://localhost:5000';

const VisitContext = createContext();

export const useVisit = () => {
  const ctx = useContext(VisitContext);
  if (!ctx) throw new Error('useVisit must be used within VisitProvider');
  return ctx;
};

export const VisitProvider = ({ children }) => {
  const { apiFetch } = useApiClient();

  // ── Active visit session state ──
  const [isVisitActive, setIsVisitActive] = useState(false);
  const [activeDayIndex, setActiveDayIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [visitStartTime, setVisitStartTime] = useState(null);

  // place_id -> true for places marked visited in current session
  const [visitedPlaceIds, setVisitedPlaceIds] = useState({});

  // ── Persisted completion state (loaded from DB) ──
  // { [dayIndex]: boolean } — which days have all entries completed
  const [completedDays, setCompletedDays] = useState({});

  // { [planId]: true } — plans where all days are fully visited
  const [completedPlanIds, setCompletedPlanIds] = useState({});

  // ── Media pins (loaded from DB) ──
  // { [planId]: [ {pin_id, note, mood, photo_data, place_id, place_name, day_index, lat, lon, created_at} ] }
  const [mediaPinsMap, setMediaPinsMap] = useState({});

  // ── UI state for summary screens ──
  const [dayEndSummary, setDayEndSummary] = useState(null);
  const [tripEndSummary, setTripEndSummary] = useState(null);

  // Track the currently loaded plan to avoid redundant fetches
  const loadedPlanRef = useRef(null);

  // ─── Load completion status from DB for a plan ───
  const loadPlanCompletion = useCallback(async (planId) => {
    if (!planId) return;
    try {
      const data = await apiFetch(`${API_BASE_URL}/api/visit/completion/${planId}`);
      // Build completedDays map from DB response
      const days = {};
      const visitedIds = {};
      (data.days || []).forEach(d => {
        days[d.day_number - 1] = d.all_completed;
        d.entries.forEach(e => {
          if (e.is_completed) {
            visitedIds[String(e.place_id)] = true;
          }
        });
      });
      setCompletedDays(days);
      setVisitedPlaceIds(prev => ({ ...prev, ...visitedIds }));

      if (data.plan_completed) {
        setCompletedPlanIds(prev => ({ ...prev, [String(planId)]: true }));
      }
    } catch (err) {
      console.log('[VisitContext] Failed to load completion:', err.message);
    }
  }, [apiFetch]);

  // ─── Load media pins from DB for a plan ───
  const loadPlanMediaPins = useCallback(async (planId) => {
    if (!planId) return;
    try {
      const pins = await apiFetch(`${API_BASE_URL}/api/visit/media-pins/${planId}`);
      setMediaPinsMap(prev => ({ ...prev, [String(planId)]: pins || [] }));
    } catch (err) {
      console.log('[VisitContext] Failed to load media pins:', err.message);
    }
  }, [apiFetch]);

  // ─── Load all visit data for a plan (call when switching plans) ───
  const loadVisitData = useCallback(async (planId) => {
    if (!planId || loadedPlanRef.current === planId) return;
    loadedPlanRef.current = planId;
    await Promise.all([
      loadPlanCompletion(planId),
      loadPlanMediaPins(planId),
    ]);
  }, [loadPlanCompletion, loadPlanMediaPins]);

  // ─── Start a visit day ───
  const startVisit = useCallback((dayIndex) => {
    setActiveDayIndex(dayIndex);
    setIsVisitActive(true);
    setIsPaused(false);
    setVisitStartTime(new Date());
    setDayEndSummary(null);
    setTripEndSummary(null);
  }, []);

  const pauseVisit = useCallback(() => setIsPaused(true), []);
  const resumeVisit = useCallback(() => setIsPaused(false), []);

  // ─── Mark a single place as visited (persists to DB) ───
  const markPlaceVisited = useCallback(async (placeId, scheduleId) => {
    const key = String(placeId);
    setVisitedPlaceIds(prev => ({ ...prev, [key]: true }));

    // Persist to backend if we have a schedule_id
    if (scheduleId) {
      try {
        await apiFetch(`${API_BASE_URL}/api/visit/complete/${scheduleId}`, {
          method: 'PATCH',
          body: JSON.stringify({ is_completed: true }),
        });
      } catch (err) {
        console.log('[VisitContext] Failed to persist completion:', err.message);
      }
    }
  }, [apiFetch]);

  // ─── End visit day (check if all days done → plan complete) ───
  const endVisit = useCallback((planId, totalDays) => {
    setCompletedDays(prev => {
      const updated = { ...prev, [activeDayIndex]: true };
      const allDone = totalDays > 0 && Array.from({ length: totalDays }, (_, i) => i).every(i => updated[i]);
      if (allDone && planId) {
        setCompletedPlanIds(p => ({ ...p, [String(planId)]: true }));
        setTripEndSummary({ planId, totalDays });
      }
      return updated;
    });

    setDayEndSummary({ dayIndex: activeDayIndex, visitedPlaceIds: { ...visitedPlaceIds }, startTime: visitStartTime });
    setIsVisitActive(false);
    setIsPaused(false);
    setVisitStartTime(null);
  }, [activeDayIndex, visitedPlaceIds, visitStartTime]);

  const dismissDayEnd = useCallback(() => setDayEndSummary(null), []);
  const dismissTripEnd = useCallback(() => setTripEndSummary(null), []);

  // ─── Media Pins (persist to DB) ───
  const addMediaPin = useCallback(async (planId, pin) => {
    // Optimistic update
    const tempId = `temp_${Date.now()}`;
    const localPin = { ...pin, pin_id: tempId };
    setMediaPinsMap(prev => ({
      ...prev,
      [String(planId)]: [...(prev[String(planId)] || []), localPin],
    }));

    // Persist
    try {
      const saved = await apiFetch(`${API_BASE_URL}/api/visit/media-pin`, {
        method: 'POST',
        body: JSON.stringify({
          plan_id: planId,
          day_index: pin.dayIndex ?? 0,
          place_id: pin.placeId || null,
          photo: pin.photo || null,
          mood: pin.mood || null,
          note: pin.note || null,
          lat: pin.lat || null,
          lon: pin.lon || null,
        }),
      });
      // Replace temp with real DB record
      setMediaPinsMap(prev => ({
        ...prev,
        [String(planId)]: (prev[String(planId)] || []).map(p =>
          p.pin_id === tempId ? { ...saved, photo: pin.photo } : p
        ),
      }));
    } catch (err) {
      console.log('[VisitContext] Failed to persist media pin:', err.message);
    }
  }, [apiFetch]);

  const getMediaPins = useCallback((planId) => {
    return mediaPinsMap[String(planId)] || [];
  }, [mediaPinsMap]);

  const isPlanCompleted = useCallback((planId) => {
    return !!completedPlanIds[String(planId)];
  }, [completedPlanIds]);

  const isDayCompleted = useCallback((dayIdx) => {
    return !!completedDays[dayIdx];
  }, [completedDays]);

  const resetForNewPlan = useCallback(() => {
    loadedPlanRef.current = null;
    setCompletedDays({});
    setVisitedPlaceIds({});
    setDayEndSummary(null);
    setTripEndSummary(null);
  }, []);

  const shareMediaPins = useCallback(async (planName, pins) => {
    if (!pins || pins.length === 0) return;
    const lines = pins.map((p, i) => {
      let line = `📍 Stop ${i + 1}`;
      if (p.mood) line += ` ${p.mood}`;
      if (p.note) line += `: ${p.note}`;
      return line;
    });
    const message = `✈️ My trip: ${planName}\n\n${lines.join('\n')}\n\nShared from SmartTravel`;
    try {
      await Share.share({ message });
    } catch {}
  }, []);

  return (
    <VisitContext.Provider value={{
      isVisitActive,
      activeDayIndex,
      isPaused,
      visitStartTime,
      visitedPlaceIds,
      completedDays,
      completedPlanIds,
      dayEndSummary,
      tripEndSummary,
      startVisit,
      pauseVisit,
      resumeVisit,
      endVisit,
      dismissDayEnd,
      dismissTripEnd,
      markPlaceVisited,
      setActiveDayIndex,
      addMediaPin,
      getMediaPins,
      isPlanCompleted,
      isDayCompleted,
      resetForNewPlan,
      shareMediaPins,
      loadVisitData,
      loadPlanCompletion,
      loadPlanMediaPins,
    }}>
      {children}
    </VisitContext.Provider>
  );
};
