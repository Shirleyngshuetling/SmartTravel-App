import React, { createContext, useContext, useState, useCallback } from 'react';
import { Share } from 'react-native';

const VisitContext = createContext();

export const useVisit = () => {
  const ctx = useContext(VisitContext);
  if (!ctx) throw new Error('useVisit must be used within VisitProvider');
  return ctx;
};

export const VisitProvider = ({ children }) => {
  const [isVisitActive, setIsVisitActive] = useState(false);
  const [activeDayIndex, setActiveDayIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [visitStartTime, setVisitStartTime] = useState(null);
  const [visitedPlaceIds, setVisitedPlaceIds] = useState({});

  // Track which days have been completed for the current plan
  const [completedDays, setCompletedDays] = useState({});

  // Media pins per plan: { [planId]: [ {id, note, mood, photo, location, timestamp, dayIndex} ] }
  const [mediaPinsMap, setMediaPinsMap] = useState({});

  // Track which plans the user has fully completed (all days visited)
  const [completedPlanIds, setCompletedPlanIds] = useState({});

  // Whether we just ended a day (shows day-end summary)
  const [dayEndSummary, setDayEndSummary] = useState(null);

  // Whether we just ended the whole trip (shows trip-end share prompt)
  const [tripEndSummary, setTripEndSummary] = useState(null);

  const startVisit = useCallback((dayIndex) => {
    setActiveDayIndex(dayIndex);
    setIsVisitActive(true);
    setIsPaused(false);
    setVisitStartTime(new Date());
    setVisitedPlaceIds({});
    setDayEndSummary(null);
    setTripEndSummary(null);
  }, []);

  const pauseVisit = useCallback(() => setIsPaused(true), []);
  const resumeVisit = useCallback(() => setIsPaused(false), []);

  const endVisit = useCallback((planId, totalDays) => {
    // Mark current day as completed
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

  const markPlaceVisited = useCallback((placeId) => {
    setVisitedPlaceIds(prev => ({ ...prev, [String(placeId)]: true }));
  }, []);

  const addMediaPin = useCallback((planId, pin) => {
    setMediaPinsMap(prev => ({
      ...prev,
      [String(planId)]: [...(prev[String(planId)] || []), pin],
    }));
  }, []);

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
    }}>
      {children}
    </VisitContext.Provider>
  );
};
