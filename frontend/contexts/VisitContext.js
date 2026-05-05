import React, { createContext, useContext, useState, useCallback, useRef } from 'react';
import { Share } from 'react-native';
import Constants from 'expo-constants';
import { useApiClient } from '../utils/apiClient';
import analyticsService from '../utils/AnalyticsService';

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

  // ── Day session counts (for dedup: how many times each plan-day has been started) ──
  // key format: "<planId>:<dayIndex>"
  const [daySessionCounts, setDaySessionCounts] = useState({});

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
      const planKey = String(planId);
      // Build completedDays map from DB response
      const days = {};
      const visitedIds = {};
      (data.days || []).forEach(d => {
        days[d.day_number - 1] = d.all_completed;
        d.entries.forEach(e => {
          if (e.is_completed && e.schedule_id) {
            visitedIds[String(e.schedule_id)] = true;
          }
        });
      });
      setCompletedDays(days);
      setVisitedPlaceIds(prev => ({ ...prev, ...visitedIds }));
      // Cache both true and false so screens can know completion was checked.
      setCompletedPlanIds(prev => ({ ...prev, [planKey]: !!data.plan_completed }));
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

  const getDaySessionKey = useCallback((dayIndex, planId = null) => {
    const planKey = planId ? String(planId) : 'no_plan';
    return `${planKey}:${dayIndex}`;
  }, []);

  // ─── Start a visit day ───
  const startVisit = useCallback((dayIndex, planId = null) => {
    setActiveDayIndex(dayIndex);
    setIsVisitActive(true);
    setIsPaused(false);
    setVisitStartTime(new Date());
    setDayEndSummary(null);
    setTripEndSummary(null);
    const dayKey = getDaySessionKey(dayIndex, planId);
    setDaySessionCounts(prev => ({ ...prev, [dayKey]: (prev[dayKey] || 0) + 1 }));
  }, [getDaySessionKey]);

  const pauseVisit = useCallback(() => setIsPaused(true), []);
  const resumeVisit = useCallback(() => setIsPaused(false), []);

  // ─── Mark a single schedule entry as visited (persists to DB) ───
  // Keyed by schedule_id to avoid cross-day marking of the same POI
  const markPlaceVisited = useCallback(async (scheduleId) => {
    if (!scheduleId) return;
    setVisitedPlaceIds(prev => ({ ...prev, [String(scheduleId)]: true }));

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

  // ─── End visit day (then reload completion from DB to check plan-level status) ───
  const endVisit = useCallback(async (planId, totalDays) => {
    setCompletedDays(prev => ({ ...prev, [activeDayIndex]: true }));
    setDayEndSummary({ dayIndex: activeDayIndex, visitedPlaceIds: { ...visitedPlaceIds }, startTime: visitStartTime });
    setIsVisitActive(false);
    setIsPaused(false);
    setVisitStartTime(null);

    // Reload from DB — backend correctly treats empty days as completed
    if (planId) {
      try {
        const data = await apiFetch(`${API_BASE_URL}/api/visit/completion/${planId}`);
        if (data.plan_completed) {
          setCompletedPlanIds(p => ({ ...p, [String(planId)]: true }));
          setTripEndSummary({ planId, totalDays });
        }
      } catch (err) {
        // Fallback: local check ignoring empty days
        setCompletedDays(prev => {
          const allDone = totalDays > 0 && Array.from({ length: totalDays }, (_, i) => i).every(i => prev[i]);
          if (allDone) {
            setCompletedPlanIds(p => ({ ...p, [String(planId)]: true }));
            setTripEndSummary({ planId, totalDays });
          }
          return prev;
        });
      }
    }
  }, [activeDayIndex, visitedPlaceIds, visitStartTime, apiFetch]);

  const dismissDayEnd = useCallback(() => setDayEndSummary(null), []);
  const dismissTripEnd = useCallback(() => { setTripEndSummary(null); setDayEndSummary(null); }, []);

  // ─── End Trip explicitly (all days ended but not all POIs complete) ───
  const endTrip = useCallback((planId, completionStats) => {
    if (!planId) return;
    const planKey = String(planId);
    setCompletedPlanIds(prev => ({ ...prev, [planKey]: true }));
    setTripEndSummary({ planId, ...completionStats });
    analyticsService.trackTripEnded(planId, completionStats);
  }, []);

  // ─── Media Pins (persist to DB) ───
  const addMediaPin = useCallback(async (planId, pin) => {
    const resolvedLat = pin.lat ?? pin.location?.latitude ?? null;
    const resolvedLon = pin.lon ?? pin.location?.longitude ?? null;

    // Optimistic update
    const tempId = `temp_${Date.now()}`;
    const localPin = {
      ...pin,
      lat: resolvedLat,
      lon: resolvedLon,
      location: pin.location || (resolvedLat != null && resolvedLon != null
        ? { latitude: resolvedLat, longitude: resolvedLon }
        : null),
      pin_id: tempId,
    };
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
          lat: resolvedLat,
          lon: resolvedLon,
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

  const getDaySessionCount = useCallback((dayIdx, planId = null) => {
    const dayKey = getDaySessionKey(dayIdx, planId);
    return daySessionCounts[dayKey] || 0;
  }, [daySessionCounts, getDaySessionKey]);

  // ─── Reopen a completed plan (reset all completions in DB + local state) ───
  const reopenPlan = useCallback(async (planId) => {
    if (!planId) return;
    try {
      await apiFetch(`${API_BASE_URL}/api/visit/reopen/${planId}`, { method: 'PATCH' });
      // Reset local completion state
      setCompletedDays({});
      setCompletedPlanIds(prev => {
        const next = { ...prev };
        delete next[String(planId)];
        return next;
      });
      setVisitedPlaceIds({});
      setDaySessionCounts({});
      setDayEndSummary(null);
      setTripEndSummary(null);
      loadedPlanRef.current = null;
      analyticsService.trackPlanReopened(planId);
    } catch (err) {
      console.log('[VisitContext] Failed to reopen plan:', err.message);
    }
  }, [apiFetch]);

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
      analyticsService.trackMediaPinShare(pins.length);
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
      daySessionCounts,
      dayEndSummary,
      tripEndSummary,
      startVisit,
      pauseVisit,
      resumeVisit,
      endVisit,
      endTrip,
      dismissDayEnd,
      dismissTripEnd,
      markPlaceVisited,
      setActiveDayIndex,
      addMediaPin,
      getMediaPins,
      isPlanCompleted,
      isDayCompleted,
      getDaySessionCount,
      resetForNewPlan,
      reopenPlan,
      shareMediaPins,
      loadVisitData,
      loadPlanCompletion,
      loadPlanMediaPins,
    }}>
      {children}
    </VisitContext.Provider>
  );
};
