import React, { createContext, useContext, useState, useCallback } from 'react';

const TripContext = createContext();

export const useTripContext = () => {
  const context = useContext(TripContext);
  if (!context) {
    throw new Error('useTripContext must be used within TripProvider');
  }
  return context;
};

export const TripProvider = ({ children }) => {
  const [startDate, setStartDate] = useState(null);
  const [endDate, setEndDate] = useState(null);
  
  // 存储结构：unscheduled 是数组，days 是数组的数组 (days[0] 是 Day 1 的地点列表)
  const [dayAssignments, setDayAssignments] = useState({
    unscheduled: [],
    days: [] 
  });

  // 初始化日期和天数容器
  const initializeTrip = useCallback((start, end) => {
    setStartDate(start);
    setEndDate(end);
    
    const diffTime = Math.abs(end - start);
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
    
    // 保留现有的 unscheduled，重置 days
    setDayAssignments(prev => ({
      ...prev,
      days: Array.from({ length: diffDays }, () => [])
    }));
  }, []);

  // 从 Explore/Tripbag 添加地点 (进入 Unscheduled)
  const addPlaceToTrip = useCallback((place) => {
    setDayAssignments(prev => {
      // 避免重复添加
      const existsInUnscheduled = prev.unscheduled.find(p => p.id === place.id);
      const existsInDays = prev.days.some(day => day.find(p => p.id === place.id));
      
      if (existsInUnscheduled || existsInDays) return prev;

      return {
        ...prev,
        unscheduled: [...prev.unscheduled, { ...place, id: place.id }]
      };
    });
  }, []);

  // 核心移动逻辑 (用于 Overview 界面)
  const movePlace = useCallback((placeId, fromLocation, toLocation) => {
    setDayAssignments(prev => {
      const newAssignments = { ...prev, days: [...prev.days.map(d => [...d])] };
      let movedPlace = null;

      // 1. 移除
      if (fromLocation === 'unscheduled') {
        const idx = newAssignments.unscheduled.findIndex(p => p.id === placeId);
        if (idx !== -1) {
          movedPlace = newAssignments.unscheduled[idx];
          newAssignments.unscheduled.splice(idx, 1); // 注意：这里直接修改了拷贝的数组
          newAssignments.unscheduled = [...newAssignments.unscheduled]; // 重新赋值以触发更新
        }
      } else {
        // fromLocation 格式为 "day0", "day1"
        const dayIndex = parseInt(fromLocation.replace('day', ''));
        const idx = newAssignments.days[dayIndex].findIndex(p => p.id === placeId);
        if (idx !== -1) {
          movedPlace = newAssignments.days[dayIndex][idx];
          newAssignments.days[dayIndex].splice(idx, 1);
        }
      }

      if (!movedPlace) return prev;

      // 2. 添加
      if (toLocation === 'unscheduled') {
        newAssignments.unscheduled.push(movedPlace);
      } else {
        const dayIndex = parseInt(toLocation.replace('day', ''));
        // 简单的添加到末尾，如果需要插入排序可以在这里修改
        newAssignments.days[dayIndex].push(movedPlace);
      }

      return newAssignments;
    });
  }, []);

  // 重新排序 (用于 RoadmapDay 内部上下移动)
  const reorderPlaces = useCallback((dayIndex, fromIndex, toIndex) => {
    setDayAssignments(prev => {
      const newDays = [...prev.days];
      const currentDay = [...newDays[dayIndex]];
      
      const [movedPlace] = currentDay.splice(fromIndex, 1);
      currentDay.splice(toIndex, 0, movedPlace);
      
      newDays[dayIndex] = currentDay;
      return { ...prev, days: newDays };
    });
  }, []);

  // 删除地点 (根据需求：直接消失，不回 Unscheduled)
  const removePlaceFromTrip = useCallback((placeId, location) => {
    setDayAssignments(prev => {
      if (location === 'unscheduled') {
        return {
          ...prev,
          unscheduled: prev.unscheduled.filter(p => p.id !== placeId)
        };
      } else {
        const dayIndex = parseInt(location.replace('day', ''));
        const newDays = [...prev.days];
        newDays[dayIndex] = newDays[dayIndex].filter(p => p.id !== placeId);
        return { ...prev, days: newDays };
      }
    });
  }, []);

  // AI 自动排列 (简单的 Mock 算法：平均分配 Unscheduled 到每一天)
  const aiAutoArrange = useCallback(() => {
    setDayAssignments(prev => {
      const allPlaces = [...prev.unscheduled];
      const newDays = [...prev.days];
      
      if (allPlaces.length === 0) return prev; // 没有东西可以排

      let dayIndex = 0;
      while (allPlaces.length > 0) {
        const place = allPlaces.shift();
        newDays[dayIndex].push(place);
        
        // 循环分配给每一天
        dayIndex = (dayIndex + 1) % newDays.length;
      }

      return {
        unscheduled: [],
        days: newDays
      };
    });
  }, []);

  // 手动增加一天
  const addDay = useCallback(() => {
    setDayAssignments(prev => ({
      ...prev,
      days: [...prev.days, []]
    }));
    // 这里应该也更新 endDate，为简单起见暂略
  }, []);

  const value = {
    startDate,
    endDate,
    dayAssignments,
    initializeTrip,
    addPlaceToTrip,
    movePlace,
    reorderPlaces,
    removePlaceFromTrip,
    aiAutoArrange,
    addDay
  };

  return <TripContext.Provider value={value}>{children}</TripContext.Provider>;
};