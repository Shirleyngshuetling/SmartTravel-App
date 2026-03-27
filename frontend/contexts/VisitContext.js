import React, { createContext, useContext, useState, useCallback } from 'react';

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

  const startVisit = useCallback((dayIndex) => {
    setActiveDayIndex(dayIndex);
    setIsVisitActive(true);
    setIsPaused(false);
    setVisitStartTime(new Date());
    setVisitedPlaceIds({});
  }, []);

  const pauseVisit = useCallback(() => {
    setIsPaused(true);
  }, []);

  const resumeVisit = useCallback(() => {
    setIsPaused(false);
  }, []);

  const endVisit = useCallback(() => {
    setIsVisitActive(false);
    setIsPaused(false);
    setVisitStartTime(null);
  }, []);

  const markPlaceVisited = useCallback((placeId) => {
    setVisitedPlaceIds(prev => ({ ...prev, [String(placeId)]: true }));
  }, []);

  return (
    <VisitContext.Provider value={{
      isVisitActive,
      activeDayIndex,
      isPaused,
      visitStartTime,
      visitedPlaceIds,
      startVisit,
      pauseVisit,
      resumeVisit,
      endVisit,
      markPlaceVisited,
      setActiveDayIndex,
    }}>
      {children}
    </VisitContext.Provider>
  );
};
