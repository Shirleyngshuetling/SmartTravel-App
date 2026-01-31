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
  const [sortMode, setSortMode] = useState('distance'); // 'distance', 'manual', 'name'
  
  // 存储结构：unscheduled 是数组，days 是数组的数组 (days[0] 是 Day 1 的地点列表)
  const [dayAssignments, setDayAssignments] = useState({
    unscheduled: [],
    days: [] 
  });

  // Calculate distance between two coordinates (Haversine formula)
  const calculateDistance = useCallback((lat1, lon1, lat2, lon2) => {
    const R = 6371; // Earth's radius in km
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = 
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }, []);

  // Sort places by shortest distance (greedy nearest neighbor)
  const sortPlacesByDistance = useCallback((places) => {
    if (places.length <= 1) return places;
    
    const sorted = [places[0]];
    const remaining = [...places.slice(1)];
    
    while (remaining.length > 0) {
      const last = sorted[sorted.length - 1];
      let nearestIndex = 0;
      let minDistance = Infinity;
      
      remaining.forEach((place, index) => {
        const dist = calculateDistance(last.lat, last.lon, place.lat, place.lon);
        if (dist < minDistance) {
          minDistance = dist;
          nearestIndex = index;
        }
      });
      
      sorted.push(remaining[nearestIndex]);
      remaining.splice(nearestIndex, 1);
    }
    
    return sorted;
  }, [calculateDistance]);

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
        newAssignments.days[dayIndex].push(movedPlace);
        
        // Auto-sort by distance if sortMode is 'distance'
        if (sortMode === 'distance' && newAssignments.days[dayIndex].length > 1) {
          newAssignments.days[dayIndex] = sortPlacesByDistance(newAssignments.days[dayIndex]);
        }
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

  // Sort a specific day
  const sortDay = useCallback((dayIndex, mode) => {
    setDayAssignments(prev => {
      const newDays = [...prev.days];
      const places = [...newDays[dayIndex]];
      
      if (mode === 'distance') {
        newDays[dayIndex] = sortPlacesByDistance(places);
      } else if (mode === 'name') {
        newDays[dayIndex] = places.sort((a, b) => 
          (a.name || a.title || '').localeCompare(b.name || b.title || '')
        );
      }
      
      return { ...prev, days: newDays };
    });
  }, [sortPlacesByDistance]);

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
    sortMode,
    setSortMode,
    initializeTrip,
    addPlaceToTrip,
    movePlace,
    reorderPlaces,
    removePlaceFromTrip,
    aiAutoArrange,
    addDay,
    sortDay
  };

  return <TripContext.Provider value={value}>{children}</TripContext.Provider>;
};