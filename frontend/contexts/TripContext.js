/**
 * TripContext - Combined Travel Plan and Trip Management
 * @file TripContext.js
 * @module contexts/TripContext
 * @description Manages travel plans, trip scheduling, and route optimization
 */

import React, { createContext, useContext, useState, useCallback, useRef, useEffect } from 'react';
import { Alert } from 'react-native';
import Constants from 'expo-constants';
import i18n from '../utils/i18n';
import { useApiClient } from '../utils/apiClient';
import { resolveImageUrl } from '../utils/imageUtils';
import analyticsService from '../utils/AnalyticsService';


const TripContext = createContext();

// Backend API base URL
const API_BASE_URL = Constants.expoConfig?.extra?.backendUrl || 'http://10.249.94.128:5000';

/**
 * Hook to access TripContext
 * @returns {Object} TripContext value
 */
export const useTripContext = () => {
  const context = useContext(TripContext);
  if (!context) {
    throw new Error('useTripContext must be used within TripProvider');
  }
  return context;
};

/**
 * TripProvider - Provides trip and plan state to the app
 * @component
 * @param {Object} props - Component props
 * @param {React.ReactNode} props.children - Child components
 * @returns {JSX.Element} Provider component
 */
export const TripProvider = ({ children }) => {

  // API client with automatic JWT injection
  const { apiFetch } = useApiClient();

  // ============================================
  // PLAN STATE (formerly from PlanContext)
  // ============================================
  
  // Current active city (name and ID)
  const [currentCity, setCurrentCity] = useState('London');
  const [currentCityId, setCurrentCityId] = useState(null);
  const [temperatureUnit, setTemperatureUnit] = useState('C'); // 'C' or 'F'
  const [distanceUnit, setDistanceUnit] = useState('KM'); // 'KM', 'MI', or 'M'
  const [currencyUnit, setCurrencyUnit] = useState('USD'); // 'USD', 'EUR', 'GBP', 'JPY', 'CNY'
  const [exchangeRates, setExchangeRates] = useState({}); // GBP-based rates

  // Active plan for the current city
  const [activePlan, setActivePlan] = useState(null);

  // Persisted day tab selection for VisitScreen (survives navigation, resets on plan switch)
  const [visitSelectedDayIndex, setVisitSelectedDayIndex] = useState(0);

  // Keep analytics events tagged with the latest active backend plan ID.
  useEffect(() => {
    analyticsService.setPlanId(activePlan?.backendId || null);
  }, [activePlan?.backendId]);
  
  // All saved plans
  const [savedPlans, setSavedPlans] = useState([]);
  
  // Loading state for fetching plans
  const [isLoadingPlans, setIsLoadingPlans] = useState(false);

  // ============================================
  // TRIP STATE (original TripContext)
  // ============================================
  
  const [startDate, setStartDate] = useState(null);
  const [endDate, setEndDate] = useState(null);
  const [sortMode, setSortMode] = useState('distance'); // 'distance', 'manual', 'name'
  const [routeCache, setRouteCache] = useState({}); // Cache for ORS routes

  
  
  // Storage structure: unscheduled is array, days is array of arrays (days[0] is Day 1's places)
  const [dayAssignments, setDayAssignments] = useState({
    unscheduled: [],
    days: [] 
  });
  
  // Ref to always have latest dayAssignments (avoids stale closures in async callbacks)
  const dayAssignmentsRef = useRef(dayAssignments);
  dayAssignmentsRef.current = dayAssignments;

  // Per-day start times for calendar export { [dayIndex]: { hour, minute } }
  const [dayStartTimes, setDayStartTimes] = useState({});

  const updateDayStartTime = useCallback((dayIndex, hour, minute) => {
    setDayStartTimes((prev) => ({ ...prev, [dayIndex]: { hour, minute } }));
  }, []);

  // Auto-save state
  const [saveStatus, setSaveStatus] = useState('idle'); // 'idle' | 'saving' | 'saved' | 'error'
  const saveTimeoutRef = useRef(null);
  const saveStatusTimeoutRef = useRef(null);
  const skipNextAutoSave = useRef(true); // Skip on initial load
  const saveRetryCountRef = useRef(0);
  const saveRetryTimeoutRef = useRef(null);

  // ============================================
  // PLAN FUNCTIONS (formerly from PlanContext)
  // ============================================

  /**
   * Fetch all travel plans for a user from the backend
   * @param {string} userId - The user ID to fetch plans for (uses logged-in user if not provided)
   * @returns {Promise<Array>} Array of travel plans
   */
  const fetchUserPlans = useCallback(async () => {
    setIsLoadingPlans(true);
    try {  
      const backendPlans = await apiFetch(`${API_BASE_URL}/api/travelplan`, {
        method: 'GET',
      });
      console.log('[SUCCESS] Fetched', backendPlans.length, 'plans from backend');

      // Transform backend plans to local format
      const localPlans = backendPlans.map(plan => {
        const icon = plan.plan_icon || 'airplane';
        const iconLib = plan.plan_icon_lib || 'Ionicons';
        const iconColor = plan.plan_icon_color || '#ae3cff';
        console.log(`[ICON] Plan "${plan.plan_name}" — icon: ${icon}, lib: ${iconLib}, color: ${iconColor} (raw: plan_icon=${plan.plan_icon}, plan_icon_lib=${plan.plan_icon_lib})`);
        return ({
        id: `plan_${plan.plan_id}`,
        backendId: plan.plan_id,
        name: plan.plan_name || 'Unnamed Plan',
        city: plan.city_name || 'Unknown City',
        cityId: plan.city_id,
        country: plan.country,
        icon,
        iconLib,
        iconColor,
        startDate: plan.start_date,
        endDate: plan.end_date,
        vibes: {
          wants_chill_cafe: plan.wants_chill_cafe || false,
          wants_dining_nightlife: plan.wants_dining_nightlife || false,
          wants_art_history: plan.wants_art_history || false,
          wants_entertainment: plan.wants_entertainment || false,
          wants_nature: plan.wants_nature || false,
          wants_shopping: plan.wants_shopping || false,
          wants_accommodation: plan.wants_accommodation || false,
          wants_attractions: plan.wants_attractions || false,
        },
        schedule: {},
        createdAt: plan.created_at,
        updatedAt: plan.updated_at,
        backendData: plan,
      });
      });

      setSavedPlans(localPlans);

      // Sync activePlan icon fields with fresh backend data
      setActivePlan(prev => {
        if (!prev) return prev;
        const fresh = localPlans.find(p => p.id === prev.id);
        if (!fresh) return prev;
        return { ...prev, icon: fresh.icon, iconLib: fresh.iconLib, iconColor: fresh.iconColor };
      });

      return localPlans;
    } catch (error) {
      console.error('[FAIL] Failed to fetch travel plans:', error);
      return [];
    } finally {
      setIsLoadingPlans(false);
    }
  }, [apiFetch]);


  const convertDistance = useCallback((meters) => {
  if (meters === null || meters === undefined) return '';

  switch (distanceUnit) {
    case 'MI':
      const miles = meters * 0.000621371;
      return `${miles.toFixed(1)} mi`;
    case 'M':
      return `${Math.round(meters)} m`;
    case 'KM':
    default:
      if (meters >= 1000) {
        return `${(meters / 1000).toFixed(1)} km`;
      }
      return `${Math.round(meters)} m`;
  }
}, [distanceUnit]);

  // Fetch GBP-based exchange rates from Frankfurter (free, no key required)
  useEffect(() => {
    fetch('https://api.frankfurter.app/latest?from=GBP&to=USD,EUR,JPY,CNY')
      .then((res) => res.json())
      .then((data) => {
        if (data?.rates) setExchangeRates(data.rates);
      })
      .catch(() => {}); // silently fail — GBP fallback will be used
  }, []);

  const CURRENCY_SYMBOLS = { USD: '$', EUR: '€', GBP: '£', JPY: '¥', CNY: '¥' };

  // Round a converted price to a "nice" number appropriate to its magnitude
  const roundToNice = (value) => {
    if (value < 5) return Math.round(value);
    if (value < 20) return Math.round(value / 5) * 5;
    if (value < 100) return Math.round(value / 10) * 10;
    if (value < 1000) return Math.round(value / 100) * 100;
    return Math.round(value / 500) * 500;
  };

  /**
   * Convert a GBP price string (e.g. "10-20" or "15") to the current currency unit.
   * Returns a formatted string like "$15-$25", or null if input is invalid/missing.
   */
  const convertPrice = useCallback((priceStr) => {
    if (!priceStr || priceStr === 'None' || priceStr === 'NULL') return null;
    const symbol = CURRENCY_SYMBOLS[currencyUnit] || currencyUnit;
    const rate = currencyUnit === 'GBP' ? 1 : exchangeRates[currencyUnit];
    if (!rate) return null; // rates not loaded yet

    if (String(priceStr).includes('-')) {
      const parts = String(priceStr).split('-').map(Number);
      if (parts.some(isNaN)) return null;
      const [min, max] = parts;
      return `${symbol}${roundToNice(min * rate)}-${symbol}${roundToNice(max * rate)}`;
    }

    const val = parseFloat(priceStr);
    if (isNaN(val)) return null;
    return `${symbol}${roundToNice(val * rate)}`;
  }, [currencyUnit, exchangeRates]);

  /**
   * Get plans for a specific city
   * @param {string} city - City name
   * @returns {Array} Plans for that city
   */
  const getPlansForCity = useCallback((city) => {
    return savedPlans.filter(plan => plan.city === city);
  }, [savedPlans]);

  /**
   * Fetch complete plan details including trip_days and schedule_entries
   * @param {string} planId - The backend plan ID to fetch
   * @returns {Promise<Object>} Complete plan data
   */
  const fetchPlanDetails = useCallback(async (planId) => {
    try {
      console.log('[FETCH] Fetching complete plan details for:', planId);
      
      const planData = await apiFetch(`${API_BASE_URL}/api/travelplan/${planId}`, {
        method: 'GET',
      });
      console.log('[SUCCESS] Fetched complete plan data');
      console.log('Trip days:', planData.trip_days?.length || 0);
      console.log('Schedule entries:', planData.schedule_entries?.length || 0);
      
      return planData;
    } catch (error) {
      console.error('[FAIL] Failed to fetch plan details:', error);
      throw error;
    }
  }, [apiFetch]);

  /**
   * Create a new travel plan (both locally and on the backend)
   * @param {Object} planData - { name, city, icon, iconLib, iconColor, cityId, startDate, endDate, userId }
   * @returns {Promise<Object>} The created plan
   */
  const createPlan = useCallback(async (planData) => {
    // Create local plan first for immediate UI feedback
    const localPlan = {
      id: `plan_${Date.now()}`,
      name: planData.name,
      city: planData.city,
      icon: planData.icon || 'airplane',
      iconLib: planData.iconLib || 'Ionicons',
      iconColor: planData.iconColor || '#ae3cff',
      vibes: {},
      schedule: {},
      createdAt: new Date().toISOString(),
    };

    // Update local state immediately
    setSavedPlans(prev => [...prev, localPlan]);
    setActivePlan(localPlan);
    setCurrentCity(planData.city);
    setCurrentCityId(planData.cityId || null);

    // Reset dates and schedule for the new plan
    setStartDate(planData.startDate ? new Date(planData.startDate) : null);
    setEndDate(planData.endDate ? new Date(planData.endDate) : null);
    setDayAssignments({ unscheduled: [], days: [] });
    
    console.log('[SUCCESS] Plan created locally:', localPlan.name);

    // Sync with backend
    try {
      const backendData = {
        plan_name: planData.name,
        ...(planData.cityId ? { city_id: planData.cityId } : { city: planData.city }),
        start_date: planData.startDate || null,
        end_date: planData.endDate || null,
        wants_chill_cafe: false,
        wants_dining_nightlife: false,
        wants_art_history: false,
        wants_entertainment: false,
        wants_nature: false,
        wants_shopping: false,
        wants_accommodation: false,
        wants_attractions: false,
        plan_icon: planData.icon || null,
        plan_icon_lib: planData.iconLib || null,
        plan_icon_color: planData.iconColor || null,
        entries: planData.entries || []
      };

      console.log('Syncing plan to backend...', backendData);

      const backendPlan = await apiFetch(`${API_BASE_URL}/api/travelplan`, {
        method: 'POST',
        body: JSON.stringify(backendData),
      });
      console.log('[SUCCESS] Plan synced to backend:', backendPlan);

      // Update local plan with backend ID
      const updatedPlan = {
        ...localPlan,
        backendId: backendPlan.plan_id,
        backendData: backendPlan,
      };

      setSavedPlans(prev => 
        prev.map(p => p.id === localPlan.id ? updatedPlan : p)
      );
      setActivePlan(updatedPlan);

      return updatedPlan;
    } catch (error) {
      console.error('[FAIL] Failed to sync plan to backend:', error);
      console.warn('[WARNING] Plan exists locally only');
      return localPlan;
    }
  }, [apiFetch]);

  /**
   * Update vibes/preferences for the active plan (sync to backend)
   * @param {Object} vibes - Swipe card preferences { key: boolean }
   */
  const updatePlanVibes = useCallback(async (vibes) => {
    if (!activePlan) {
      console.warn('No active plan to update vibes');
      return;
    }

    console.log('Received vibes from TindercardPage:', vibes);

    // Update locally first
    const updatedPlan = { ...activePlan, vibes };
    setActivePlan(updatedPlan);
    
    setSavedPlans(prev => 
      prev.map(p => p.id === activePlan.id ? updatedPlan : p)
    );
    
    console.log('[SUCCESS] Vibes updated locally for plan:', activePlan.name);

    // Sync to backend if plan has backendId
    if (activePlan.backendId) {
      try {
        const updates = {
          wants_chill_cafe: vibes.wants_chill_cafe || false,
          wants_dining_nightlife: vibes.wants_dining_nightlife || false,
          wants_art_history: vibes.wants_art_history || false,
          wants_entertainment: vibes.wants_entertainment || false,
          wants_nature: vibes.wants_nature || false,
          wants_shopping: vibes.wants_shopping || false,
          wants_accommodation: vibes.wants_accommodation || false,
          wants_attractions: vibes.wants_attractions || false,
        };

        console.log('Syncing vibes to backend...', updates);

        const backendPlan = await apiFetch(`${API_BASE_URL}/api/travelplan/${activePlan.backendId}`, {
          method: 'PATCH',
          body: JSON.stringify(updates),
        });
        console.log('[SUCCESS] Vibes synced to backend successfully!', backendPlan);
      } catch (error) {
        console.error('[FAIL] Failed to sync vibes to backend:', error);
        console.warn('[WARNING] Vibes updated locally only');
      }
    } else {
      console.warn('[WARNING] No backendId found - vibes not synced to backend');
    }
  }, [activePlan, apiFetch]);

  /**
   * Update plan dates both locally and in the backend
   * @param {Date} newStartDate - New start date
   * @param {Date} newEndDate - New end date
   */
  const updatePlanDates = useCallback(async (newStartDate, newEndDate) => {
    if (!newStartDate || !newEndDate) {
      console.warn('[UPDATE] Invalid dates provided');
      return;
    }

    // Calculate new number of days based on dates
    const diffTime = Math.abs(newEndDate - newStartDate);
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;

    // Get current state to check if we're reducing days
    const currentState = dayAssignmentsRef.current;
    const currentDayCount = currentState.days.length;
    
    // If reducing days, show confirmation dialog
    if (diffDays < currentDayCount) {
      const daysToRemove = currentState.days.slice(diffDays);
      const numDaysToRemove = currentDayCount - diffDays;
      
      const removeInfo = `${diffDays + 1}${numDaysToRemove > 1 ? ` - Day ${currentDayCount}` : ''}`;
      Alert.alert(
        i18n.t('reduce_travel_days'),
        i18n.t('reduce_days_message', { currentCount: currentDayCount, newCount: diffDays, removeInfo }),
        [
          {
            text: i18n.t('cancel'),
            style: "cancel",
            onPress: () => {
              console.log('[UPDATE] User cancelled date reduction');
            }
          },
          {
            text: i18n.t('sure'),
            style: "destructive",
            onPress: async () => {
              console.log('[UPDATE] User confirmed date reduction');
              await performDateUpdate(newStartDate, newEndDate, diffDays, true);
            }
          }
        ]
      );
    } else {
      // No confirmation needed for adding days or same day count
      await performDateUpdate(newStartDate, newEndDate, diffDays, false);
    }
  }, [activePlan]);

  // Helper function to perform the actual date update
  const performDateUpdate = useCallback(async (newStartDate, newEndDate, diffDays, isReducing) => {
    // Update local state
    setStartDate(newStartDate);
    setEndDate(newEndDate);

    // Get current state to collect schedule IDs BEFORE state update
    const currentState = dayAssignmentsRef.current;
    const currentDayCount = currentState.days.length;
    
    // Collect schedule IDs that need to be deleted (if reducing days)
    const removedScheduleIds = [];
    if (isReducing && diffDays < currentDayCount) {
      const daysToRemove = currentState.days.slice(diffDays);
      const movedPlaces = daysToRemove.flat();
      
      movedPlaces.forEach(place => {
        if (place.schedule_id) {
          removedScheduleIds.push(place.schedule_id);
        }
      });
      
      console.log(`[UPDATE] Removing ${currentDayCount - diffDays} day tabs (Day ${diffDays + 1} - Day ${currentDayCount})`);
      console.log(`[UPDATE] Moving ${movedPlaces.length} places to unscheduled`);
      console.log(`[UPDATE] Will delete ${removedScheduleIds.length} schedule entries from backend`);
    }
    
    // Adjust days array based on new date range
    setDayAssignments(prev => {
      if (diffDays === prev.days.length) {
        // No change in day count
        return prev;
      } else if (diffDays > prev.days.length) {
        // Add more days
        const additionalDays = diffDays - prev.days.length;
        console.log(`[UPDATE] Adding ${additionalDays} new day tabs`);
        return {
          ...prev,
          days: [...prev.days, ...Array.from({ length: additionalDays }, () => [])]
        };
      } else {
        // Remove excess days - move places to unscheduled
        const daysToKeep = prev.days.slice(0, diffDays);
        const daysToRemove = prev.days.slice(diffDays);
        const movedPlaces = daysToRemove.flat();
        
        // Filter out places that already exist in unscheduled (avoid duplicates)
        const newPlacesToAdd = movedPlaces.filter(
          place => !prev.unscheduled.find(p => p.id === place.id)
        );
        
        return {
          unscheduled: [...prev.unscheduled, ...newPlacesToAdd],
          days: daysToKeep  // This removes the day tabs
        };
      }
    });

    // Update activePlan dates
    if (activePlan) {
      const updatedPlan = {
        ...activePlan,
        startDate: newStartDate,
        endDate: newEndDate
      };
      setActivePlan(updatedPlan);

      // Sync to backend if plan has backendId
      if (activePlan.backendId) {
        try {
          const formatDate = (date) => {
            if (!date) return null;
            if (typeof date === 'string') return date;
            return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
          };

          console.log('[UPDATE] Syncing dates to backend:', activePlan.backendId);
          
          // Update plan dates
          const updatedBackendPlan = await apiFetch(`${API_BASE_URL}/api/travelplan/${activePlan.backendId}`, {
            method: 'PATCH',
            body: JSON.stringify({
              start_date: formatDate(newStartDate),
              end_date: formatDate(newEndDate)
            })
          });
          console.log('[SUCCESS] Dates synced to backend');

          // Delete removed schedule entries from backend
          if (removedScheduleIds.length > 0) {
            console.log('[DELETE] Removing', removedScheduleIds.length, 'schedule entries from backend');
            
            for (const scheduleId of removedScheduleIds) {
              try {
                await apiFetch(`${API_BASE_URL}/api/travelplan/schedule/${scheduleId}`, {
                  method: 'DELETE',
                });
                console.log('[SUCCESS] Deleted schedule entry:', scheduleId);
              } catch (deleteError) {
                console.warn('[WARNING] Error deleting schedule entry:', scheduleId, deleteError);
              }
            }
          }

          // Update local plan with backend response
          setActivePlan(prev => ({
            ...prev,
            backendData: updatedBackendPlan
          }));

          setSavedPlans(prev =>
            prev.map(p => p.id === activePlan.id ? { ...p, startDate: newStartDate, endDate: newEndDate, backendData: updatedBackendPlan } : p)
          );
        } catch (error) {
          console.error('[FAIL] Failed to sync dates to backend:', error);
          console.warn('[WARNING] Dates updated locally only');
        }
      }
    }

    console.log('[SUCCESS] Dates updated:', newStartDate.toDateString(), '-', newEndDate.toDateString());
  }, [activePlan, apiFetch]);

  /**
   * Load schedule data from a backend plan into dayAssignments
   * Preserves existing unscheduled places (e.g., from Tripbag)
   * @param {Object} plan - Plan object from backend with trip_days and schedule_entries
   */
  const loadPlanSchedule = useCallback((plan) => {
    if (!plan || !plan.trip_days || !plan.schedule_entries) {
      console.warn('[LOAD] Invalid plan data for loading schedule');
      return;
    }

    console.log('[LOAD] Loading schedule for plan:', plan.plan_name);
    console.log('[LOAD] Trip days:', plan.trip_days.length);
    console.log('[LOAD] Schedule entries:', plan.schedule_entries.length);
    console.log('[LOAD] Current unscheduled places:', dayAssignmentsRef.current.unscheduled.length);

    // Calculate numDays from the date range so empty days are preserved.
    // Fallback to trip_days.length if dates are missing.
    let numDays = plan.trip_days.length;
    if (plan.start_date && plan.end_date) {
      const start = new Date(plan.start_date);
      const end = new Date(plan.end_date);
      const diffTime = Math.abs(end - start);
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
      numDays = Math.max(diffDays, numDays);
    }
    const newDays = Array.from({ length: numDays }, () => []);

    // Group schedule entries by day_number and populate days
    plan.schedule_entries.forEach(entry => {
      const dayIndex = entry.day_number - 1; // day_number is 1-based

      if (dayIndex >= 0 && dayIndex < numDays && entry.place_id) {
        // Transform backend entry to frontend place format
        const place = {
          id: entry.place_id,
          place_id: entry.place_id,
          name: entry.place_name,
          title: entry.place_name,
          lat: entry.lat,
          lon: entry.lon,
          image: entry.image_urls ? { uri: resolveImageUrl(entry.image_urls.split(',')[0]) } : require('../assets/tindercards/placeholder.png'),
          category: entry.category,
          schedule_id: entry.schedule_id,
          is_completed: entry.is_completed || false,
          completed_at: entry.completed_at || null,
          notes: entry.notes,
          scheduled_time: entry.scheduled_time || null, // local-only, not persisted
          dwell_minutes: entry.dwell_minutes || null,
        };

        newDays[dayIndex].push(place);
      }
    });

    // Update state - PRESERVE existing unscheduled places
    // Skip auto-save since this is loading from backend, not a user change
    skipNextAutoSave.current = true;
    setDayAssignments({
      unscheduled: dayAssignmentsRef.current.unscheduled,
      days: newDays
    });

    // Always sync trip dates from the plan (reset to null if not set)
    setStartDate(plan.start_date ? new Date(plan.start_date) : null);
    setEndDate(plan.end_date ? new Date(plan.end_date) : null);

    // Restore per-day start times from trip_days
    const restoredStartTimes = {};
    (plan.trip_days || []).forEach(d => {
      if (d.start_time) {
        const [h, m] = d.start_time.split(':').map(Number);
        restoredStartTimes[d.day_number - 1] = { hour: h, minute: m };
      }
    });
    setDayStartTimes(restoredStartTimes);

    console.log('[SUCCESS] Schedule loaded:', newDays.map((day, i) => `Day ${i + 1}: ${day.length} places`).join(', '));
    console.log('[SUCCESS] Preserved', dayAssignmentsRef.current.unscheduled.length, 'unscheduled places');
  }, []);

  /**
   * Switch to an existing plan and load its complete schedule data
   * @param {string} planId - ID of the plan to switch to
   */
  const switchToPlan = useCallback(async (planId) => {
    const plan = savedPlans.find(p => p.id === planId);
    
    if (plan) {
      setActivePlan(plan);
      setCurrentCity(plan.city);
      setCurrentCityId(plan.cityId || null);
      setVisitSelectedDayIndex(0);

      // Immediately reset dates and schedule to avoid showing stale data
      skipNextAutoSave.current = true;
      setStartDate(plan.startDate ? new Date(plan.startDate) : null);
      setEndDate(plan.endDate ? new Date(plan.endDate) : null);
      setDayAssignments({ unscheduled: [], days: [] });

      console.log('[SWITCH] Switched to plan:', plan.name, 'City:', plan.city, 'CityId:', plan.cityId);
      
      // Fetch complete plan data from backend and load schedule
      if (plan.backendId) {
        try {
          console.log('[PLAN] Fetching complete plan data from backend...');
          const completePlanData = await fetchPlanDetails(plan.backendId);
          
          // Update the saved plan with complete backend data
          setSavedPlans(prev => 
            prev.map(p => p.id === planId ? { ...p, backendData: completePlanData } : p)
          );
          
          // Update active plan with complete data
          setActivePlan(prev => ({ ...prev, backendData: completePlanData }));
          
          // Load schedule into dayAssignments
          console.log('[PLAN] Loading schedule for plan:', plan.name);
          loadPlanSchedule(completePlanData);
        } catch (error) {
          console.error('[PLAN] Failed to fetch complete plan data:', error);
          // Fallback to existing backendData if available
          if (plan.backendData) {
            console.log('[PLAN] Using cached plan data');
            loadPlanSchedule(plan.backendData);
          }
        }
      }
    }
  }, [savedPlans, fetchPlanDetails, loadPlanSchedule]);

  /**
   * Set the current city (used when browsing without a plan)
   * @param {string} city - City name
   * @param {string} cityId - Optional city ID
   */
  const selectCity = useCallback((city, cityId = null) => {
    setCurrentCity(city);
    setCurrentCityId(cityId);
    // Clear active plan when switching cities — user must explicitly select a plan.
    // Auto-selection was removed because tripbag is per-city not per-plan,
    // so silently tagging events with a plan_id misattributes signals.
    if (!activePlan || activePlan.city !== city) {
      setActivePlan(null);
    }
  }, [activePlan]);

  /**
   * Get the active plan's name for display
   * @returns {string} Plan name or default text
   */
  const getActivePlanName = useCallback(() => {
    return activePlan?.name || 'No Plan Selected';
  }, [activePlan]);

  /**
   * Get the active plan's vibes for recommendations
   * @returns {Object} Vibes object or empty object
   */
  const getActiveVibes = useCallback(() => {
    return activePlan?.vibes || {};
  }, [activePlan]);

  /**
   * Check if a plan exists for the current city
   * @returns {boolean}
   */
  const hasActivePlan = useCallback(() => {
    return activePlan !== null && activePlan.city === currentCity;
  }, [activePlan, currentCity]);

  // ============================================
  // TRIP FUNCTIONS (original TripContext)
  // ============================================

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

  /**
   * Calculate leg statistics (walk/drive times) between consecutive places
   * Uses ORS Matrix API with fallback to Haversine estimation
   * @param {Array} places - Array of places with lat/lon
   * @returns {Object} Map of leg keys to stats { walkTime, driveTime, distance, bestMode }
   */
  const calculateLegStats = useCallback(async (places) => {
    if (!places || places.length < 2) {
      return {};
    }

    const apiKey = Constants.expoConfig?.extra?.openRouteServiceKey;
    const legStats = {};

    // Helper: Calculate fallback stats using Haversine
    const calculateFallbackStats = (placeA, placeB) => {
      const distance = calculateDistance(
        parseFloat(placeA.lat), parseFloat(placeA.lon),
        parseFloat(placeB.lat), parseFloat(placeB.lon)
      );
      const walkTime = Math.round(distance * 15); // 15 min per km
      const driveTime = Math.round(distance * 2 + 5); // 2 min per km + 5 min buffer
      const bestMode = walkTime < 20 ? 'walk' : 'drive';
      
      return {
        walkTime,
        driveTime,
        distance: Math.round(distance * 1000), // meters
        bestMode,
        source: 'fallback'
      };
    };

    // If no API key, use fallback for all legs
    if (!apiKey) {
      console.log('[FALLBACK] No ORS API key, using fallback estimates');
      for (let i = 0; i < places.length - 1; i++) {
        const placeA = places[i];
        const placeB = places[i + 1];
        const legKey = `${placeA.id}-${placeB.id}`;
        legStats[legKey] = calculateFallbackStats(placeA, placeB);
      }
      return legStats;
    }

    // Build coordinates array for ORS Matrix API
    const coordinates = places.map(p => [
      parseFloat(p.lon),
      parseFloat(p.lat)
    ]);

    try {
      console.log('[FETCH] Fetching ORS Matrix for', places.length, 'places...');

      // Fetch walking and driving matrices in parallel
      const [walkResponse, driveResponse] = await Promise.all([
        fetch('https://api.openrouteservice.org/v2/matrix/foot-walking', {
          method: 'POST',
          headers: {
            'Accept': 'application/json',
            'Content-Type': 'application/json',
            'Authorization': apiKey,
          },
          body: JSON.stringify({
            locations: coordinates,
            metrics: ['duration', 'distance'],
            units: 'm'
          }),
        }),
        fetch('https://api.openrouteservice.org/v2/matrix/driving-car', {
          method: 'POST',
          headers: {
            'Accept': 'application/json',
            'Content-Type': 'application/json',
            'Authorization': apiKey,
          },
          body: JSON.stringify({
            locations: coordinates,
            metrics: ['duration', 'distance'],
            units: 'm'
          }),
        })
      ]);

      const walkData = await walkResponse.json();
      const driveData = await driveResponse.json();

      // Check for valid responses
      if (walkData.durations && driveData.durations) {
        console.log('[SUCCESS] ORS Matrix data received');

        for (let i = 0; i < places.length - 1; i++) {
          const placeA = places[i];
          const placeB = places[i + 1];
          const legKey = `${placeA.id}-${placeB.id}`;

          const walkDuration = walkData.durations[i][i + 1]; // seconds
          const driveDuration = driveData.durations[i][i + 1]; // seconds
          const distance = walkData.distances?.[i]?.[i + 1] || 0; // meters

          const walkTime = Math.round(walkDuration / 60); // convert to minutes
          const driveTime = Math.round(driveDuration / 60); // convert to minutes
          const bestMode = walkTime < 20 ? 'walk' : 'drive';

          legStats[legKey] = {
            walkTime,
            driveTime,
            distance: Math.round(distance),
            bestMode,
            source: 'api'
          };
        }

        return legStats;
      } else {
        throw new Error('Invalid ORS Matrix response');
      }
    } catch (error) {
      console.warn('[WARNING] ORS Matrix API failed, using fallback:', error.message);

      // Fallback: calculate for each leg
      for (let i = 0; i < places.length - 1; i++) {
        const placeA = places[i];
        const placeB = places[i + 1];
        const legKey = `${placeA.id}-${placeB.id}`;
        legStats[legKey] = calculateFallbackStats(placeA, placeB);
      }

      return legStats;
    }
  }, [calculateDistance]);
  /**
   * Helper to convert temperature based on global unit
   * @param {number} temp - Temperature in Celsius
   * @returns {number} Converted temperature
   */
  const convertTemp = useCallback((temp, unit) => {
    if (temp === null || temp === undefined) return null;
    if (unit === 'F') {
      return Math.round((temp * 9/5) + 32);
    }
    return Math.round(temp);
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

  // Initialize dates and day containers
  const initializeTrip = useCallback((start, end) => {
    setStartDate(start);
    setEndDate(end);
    
    const diffTime = Math.abs(end - start);
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
    
    // Preserve existing unscheduled, reset days
    setDayAssignments(prev => ({
      ...prev,
      days: Array.from({ length: diffDays }, () => [])
    }));
  }, []);

  // Add place from Explore/Tripbag (goes to Unscheduled)
  const addPlaceToTrip = useCallback((place) => {
    setDayAssignments(prev => {
      // Avoid duplicate adds
      const existsInUnscheduled = prev.unscheduled.find(p => p.id === place.id);
      
      if (existsInUnscheduled) return prev;

      return {
        ...prev,
        unscheduled: [...prev.unscheduled, { ...place, id: place.id }]
      };
    });
  }, []);

  // Core move logic (for Overview interface)
  const movePlace = useCallback((placeId, fromLocation, toLocation) => {
    setDayAssignments(prev => {
      const newAssignments = { ...prev, days: [...prev.days.map(d => [...d])] };
      let movedPlace = null;

      // 1. Remove
      if (fromLocation === 'unscheduled') {
        const idx = newAssignments.unscheduled.findIndex(p => p.id === placeId);
        if (idx !== -1) {
          movedPlace = newAssignments.unscheduled[idx];
          newAssignments.unscheduled.splice(idx, 1);
          newAssignments.unscheduled = [...newAssignments.unscheduled];
        }
      } else {
        // fromLocation format is "day0", "day1"
        const dayIndex = parseInt(fromLocation.replace('day', ''));
        const idx = newAssignments.days[dayIndex].findIndex(p => p.id === placeId);
        if (idx !== -1) {
          movedPlace = newAssignments.days[dayIndex][idx];
          newAssignments.days[dayIndex].splice(idx, 1);
        }
      }

      if (!movedPlace) return prev;

      // 2. Add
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
  }, [sortMode, sortPlacesByDistance]);

  // Reorder (for RoadmapDay internal up/down movement)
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

  // Remove place from a day and move it back to unscheduled (auto-saved)
  // Removing from unscheduled deletes it completely
  const removePlaceFromTrip = useCallback((placeId, location, placeIndex) => {
    setDayAssignments(prev => {
      if (location === 'unscheduled') {
        return {
          ...prev,
          unscheduled: prev.unscheduled.filter(p => p.id !== placeId)
        };
      } else {
        const dayIndex = parseInt(location.replace('day', ''));
        const newDays = [...prev.days];
        const dayPlaces = [...newDays[dayIndex]];
        // Use placeIndex to remove the exact entry when provided (handles duplicates)
        const removeIdx = placeIndex !== undefined ? placeIndex : dayPlaces.findIndex(p => p.id === placeId);
        if (removeIdx === -1) return prev;
        const [place] = dayPlaces.splice(removeIdx, 1);
        newDays[dayIndex] = dayPlaces;
        // Move to unscheduled if not already there
        if (place && !prev.unscheduled.find(p => p.id === placeId)) {
          return { unscheduled: [...prev.unscheduled, place], days: newDays };
        }
        return { ...prev, days: newDays };
      }
    });
  }, []);

  // AI auto arrange - Uses ORS Optimization API for intelligent routing
  const aiAutoArrange = useCallback(async () => {
    const apiKey = Constants.expoConfig?.extra?.openRouteServiceKey;

    setDayAssignments(prev => {
      // Guard: must have days
      if (prev.days.length === 0) {
        console.warn('[AI] No days available. Select dates first.');
        return prev;
      }

      // Guard: must have places
      if (prev.unscheduled.length === 0) {
        console.warn('[AI] No unscheduled places to arrange.');
        return prev;
      }

      console.log('AI Auto Arrange started with', prev.unscheduled.length, 'places');

      // Preserve existing scheduled places, then distribute unscheduled evenly
      const newDays = prev.days.map(day => [...day]);
      prev.unscheduled.forEach((place, index) => {
        newDays[index % newDays.length].push(place);
      });

      // Optimize each day asynchronously
      const optimizeDays = async () => {
        for (let i = 0; i < newDays.length; i++) {
          if (newDays[i].length < 2) continue;

          try {
            if (apiKey) {
              console.log(`Optimizing Day ${i + 1} with ORS (${newDays[i].length} places)`);
              const optimized = await optimizeDayWithORS(newDays[i], apiKey);
              if (optimized) {
                newDays[i] = optimized;
                console.log(`[SUCCESS] Day ${i + 1} optimized successfully`);
              }
            } else {
              console.warn('[AI] ORS key missing, using local sort');
              newDays[i] = sortPlacesByDistance(newDays[i]);
            }
          } catch (err) {
            console.warn(`[FAIL] ORS failed for Day ${i + 1}, using fallback:`, err.message);
            newDays[i] = sortPlacesByDistance(newDays[i]);
          }
        }

        // Update state after all optimizations
        setDayAssignments({
          unscheduled: [],
          days: newDays
        });

        console.log('[SUCCESS] AI Auto Arrange completed!');
      };

      // Start async optimization
      optimizeDays();

      // Return immediate optimistic update
      return {
        unscheduled: [],
        days: newDays
      };
    });
  }, [sortPlacesByDistance]);

  // AI optimize single day - Uses ORS to optimize just one day's places
  const aiOptimizeDay = useCallback(async (dayIndex) => {
    const apiKey = Constants.expoConfig?.extra?.openRouteServiceKey;

    // Get CURRENT state from ref (avoids stale closure after drag reorder)
    const currentState = dayAssignmentsRef.current;

    // Guard: valid day index
    if (dayIndex < 0 || dayIndex >= currentState.days.length) {
      console.warn('[AI] Invalid day index');
      return;
    }

    // Guard: must have places in this day
    if (currentState.days[dayIndex].length === 0) {
      console.warn('[AI] No places in this day to optimize.');
      return;
    }

    console.log(`AI Optimizing Day ${dayIndex + 1} with ${currentState.days[dayIndex].length} places`);
    console.log('Current order:', currentState.days[dayIndex].map(p => p.name || p.title).join(' → '));

    try {
      const placesToOptimize = [...currentState.days[dayIndex]];
      let optimizedPlaces;

      if (apiKey && placesToOptimize.length >= 2) {
        console.log(`Calling ORS for Day ${dayIndex + 1} (${placesToOptimize.length} places)`);
        const result = await optimizeDayWithORS(placesToOptimize, apiKey);
        optimizedPlaces = result || sortPlacesByDistance(placesToOptimize);
      } else if (!apiKey) {
        console.warn('[AI] ORS key missing, using local sort');
        optimizedPlaces = sortPlacesByDistance(placesToOptimize);
      } else {
        optimizedPlaces = placesToOptimize;
      }

      // Update state with functional setState to avoid stale closures
      setDayAssignments(prev => {
        const newDays = [...prev.days.map(d => [...d])];
        newDays[dayIndex] = optimizedPlaces;
        return {
          ...prev,
          days: newDays
        };
      });

      console.log(`Day ${dayIndex + 1} optimization completed!`);
      console.log('New order:', optimizedPlaces.map(p => p.name || p.title).join(' → '));
    } catch (err) {
      console.warn(`[FAIL] ORS failed for Day ${dayIndex + 1}:`, err.message);
      
      // Fallback to distance sort
      setDayAssignments(prev => {
        const newDays = [...prev.days.map(d => [...d])];
        newDays[dayIndex] = sortPlacesByDistance([...prev.days[dayIndex]]);
        return {
          ...prev,
          days: newDays
        };
      });
    }
  }, [sortPlacesByDistance]);

  // Optimize a day's places using ORS Optimization API
  const optimizeDayWithORS = async (places, apiKey) => {
    if (places.length < 2) return places;

    try {
      // Build jobs (all places to visit) - ensure coordinates are numbers
      const jobs = places.map((place, index) => ({
        id: index + 1,
        location: [parseFloat(place.lon), parseFloat(place.lat)],
        service: 600 // 10 minutes visit time in seconds
      }));

      // Calculate centroid of all places for vehicle start (neutral starting point)
      const avgLon = places.reduce((sum, p) => sum + parseFloat(p.lon), 0) / places.length;
      const avgLat = places.reduce((sum, p) => sum + parseFloat(p.lat), 0) / places.length;

      // Vehicle starts from centroid - allows ORS to determine optimal first stop
      const vehicle = {
        id: 1,
        profile: 'foot-walking',
        start: [avgLon, avgLat]
      };

      console.log('Calling ORS Optimization API for', places.length, 'places...');
      console.log('Input order:', places.map(p => p.name || p.title).join(' → '));
      console.log('Vehicle start (centroid):', vehicle.start);
      
      const response = await fetch(
        'https://api.openrouteservice.org/optimization',
        {
          method: 'POST',
          headers: {
            'Accept': 'application/json',
            'Content-Type': 'application/json',
            'Authorization': apiKey,
          },
          body: JSON.stringify({
            jobs,
            vehicles: [vehicle]
          }),
        }
      );

      const data = await response.json();
      const routes =
        data?.solution?.routes ||
        data?.routes ||
        [];

      if (!routes.length) {
        console.warn('[WARNING] ORS Optimization returned no routes:', data);
        return null;
      }

      const route = routes[0];

      const optimizedOrder = route.steps
        .filter(step => step.type === 'job')
        .map(step => places[step.job - 1]);

      // Log the reordering
      const inputIds = places.map(p => p.id).join(',');
      const outputIds = optimizedOrder.map(p => p.id).join(',');
      const orderChanged = inputIds !== outputIds;

      console.log('[SUCCESS] ORS Optimization successful!');
      console.log('Distance:', route.distance, 'm | Duration:', Math.round(route.duration / 60), 'min');
      console.log('ORS optimized order:', optimizedOrder.map(p => p.name || p.title).join(' → '));
      console.log(orderChanged ? 'ORDER CHANGED!' : '✓ Order unchanged (already optimal)');

      return optimizedOrder;

    } catch (error) {
      console.error('[FAIL] ORS Optimization API error:', error);
      return null;
    }
  };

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

  // Manually add a day - extends end date by 1 day and syncs to backend
  const addDay = useCallback(async () => {
    // Check if dates are set
    if (!startDate || !endDate) {
      console.warn('[ADD_DAY] No dates set - cannot add day');
      return { needsDateSelection: true };
    }

    // Extend end date by 1 day
    const newEndDate = new Date(endDate);
    newEndDate.setDate(newEndDate.getDate() + 1);

    // Update dates (this will also add the day)
    await updatePlanDates(startDate, newEndDate);
    
    console.log('[ADD_DAY] Added new day, extended end date to:', newEndDate.toDateString());
    return { needsDateSelection: false };
  }, [startDate, endDate, updatePlanDates]);

  // Remove a day by index - moves its places to unscheduled, shrinks end date
  const removeDay = useCallback(async (dayIndex) => {
    if (!startDate || !endDate) return;
    const dayCount = dayAssignments.days.length;
    if (dayCount <= 1) {
      console.warn('[REMOVE_DAY] Cannot remove the last day');
      return;
    }
    if (dayIndex < 0 || dayIndex >= dayCount) return;

    // Move places from removed day to unscheduled
    const removedPlaces = dayAssignments.days[dayIndex] || [];
    const removedScheduleIds = removedPlaces.filter(p => p.schedule_id).map(p => p.schedule_id);

    setDayAssignments(prev => {
      const newDays = [...prev.days];
      const movedPlaces = newDays.splice(dayIndex, 1)[0] || [];
      return {
        unscheduled: [...prev.unscheduled, ...movedPlaces.map(p => { const { schedule_id, ...rest } = p; return rest; })],
        days: newDays,
      };
    });

    // Shrink end date by 1 day
    const newEndDate = new Date(endDate);
    newEndDate.setDate(newEndDate.getDate() - 1);
    try {
      await updatePlanDates(startDate, newEndDate);
    } catch (e) {
      console.error('[REMOVE_DAY] Failed to update dates:', e);
    }

    // Delete removed schedule entries from backend
    for (const sid of removedScheduleIds) {
      try {
        await apiFetch(`${API_BASE_URL}/api/travelplan/schedule/${sid}`, { method: 'DELETE' });
      } catch (e) {
        console.error('[REMOVE_DAY] Failed to delete schedule entry:', sid, e);
      }
    }
  }, [startDate, endDate, dayAssignments, updatePlanDates, apiFetch]);

  // Swap two days (used for drag-reorder)
  const swapDays = useCallback((fromIndex, toIndex) => {
    setDayAssignments(prev => {
      const newDays = [...prev.days];
      if (fromIndex < 0 || fromIndex >= newDays.length || toIndex < 0 || toIndex >= newDays.length) return prev;
      const [moved] = newDays.splice(fromIndex, 1);
      newDays.splice(toIndex, 0, moved);
      return { ...prev, days: newDays };
    });
  }, []);

  /**
   * Update the scheduled_time for a place in a specific day (local state only).
   * @param {number} dayIndex - The day index (0-based)
   * @param {string} placeId - The place ID to update
   * @param {string|null} time - The time string in HH:MM format, or null to clear
   */
  const updatePlaceTime = useCallback((dayIndex, placeId, time, placeIndex) => {
    setDayAssignments(prev => {
      const newDays = [...prev.days];
      const dayPlaces = [...(newDays[dayIndex] || [])];
      const placeIdx = placeIndex !== undefined ? placeIndex : dayPlaces.findIndex(p => (p.place_id || p.id) === placeId);
      if (placeIdx === -1 || placeIdx >= dayPlaces.length) return prev;

      dayPlaces[placeIdx] = { ...dayPlaces[placeIdx], scheduled_time: time };
      newDays[dayIndex] = dayPlaces;
      return { ...prev, days: newDays };
    });
  }, []);

  const updatePlaceNote = useCallback(async (dayIndex, placeId, notes, placeIndex) => {
    let scheduleId = null;

    setDayAssignments(prev => {
      const newDays = [...prev.days];
      const dayPlaces = [...(newDays[dayIndex] || [])];
      const placeIdx = placeIndex !== undefined ? placeIndex : dayPlaces.findIndex(p => (p.place_id || p.id) === placeId);
      if (placeIdx === -1 || placeIdx >= dayPlaces.length) return prev;

      scheduleId = dayPlaces[placeIdx].schedule_id;
      dayPlaces[placeIdx] = { ...dayPlaces[placeIdx], notes };
      newDays[dayIndex] = dayPlaces;
      return { ...prev, days: newDays };
    });

    if (scheduleId) {
      try {
        await apiFetch(`${API_BASE_URL}/api/travelplan/schedule/${scheduleId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ notes }),
        });
      } catch (error) {
        console.error('[FAIL] Failed to update notes:', error);
      }
    }
  }, [apiFetch]);

  const updatePlaceDwellTime = useCallback(async (dayIndex, placeId, dwellMinutes, placeIndex) => {
    let scheduleId = null;

    setDayAssignments(prev => {
      const newDays = [...prev.days];
      const dayPlaces = [...(newDays[dayIndex] || [])];
      const placeIdx = placeIndex !== undefined ? placeIndex : dayPlaces.findIndex(p => (p.place_id || p.id) === placeId);
      if (placeIdx === -1 || placeIdx >= dayPlaces.length) return prev;

      scheduleId = dayPlaces[placeIdx].schedule_id;
      dayPlaces[placeIdx] = { ...dayPlaces[placeIdx], dwell_minutes: dwellMinutes };
      newDays[dayIndex] = dayPlaces;
      return { ...prev, days: newDays };
    });

    if (scheduleId) {
      try {
        await apiFetch(`${API_BASE_URL}/api/travelplan/schedule/${scheduleId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dwell_minutes: dwellMinutes }),
        });
      } catch (error) {
        console.error('[FAIL] Failed to update dwell_minutes:', error);
      }
    }
  }, [apiFetch]);

  /**
   * Save trip schedule to backend
   * Converts dayAssignments into the format expected by the backend API
   * @param {Object} planInfo - Plan information { planId, userId, planName, city, cityId, startDate, endDate, vibes }
   * @returns {Promise<Object>} - The saved/updated travel plan from backend
   */
  const saveTripToBackend = useCallback(async (planInfo) => {
    const currentAssignments = dayAssignmentsRef.current;
    
    // Build entries array from dayAssignments
    const currentStartTimes = dayStartTimes;
    const entries = [];
    currentAssignments.days.forEach((dayPlaces, dayIndex) => {
      const dst = currentStartTimes[dayIndex];
      const startTimeStr = dst
        ? `${String(dst.hour).padStart(2, '0')}:${String(dst.minute).padStart(2, '0')}:00`
        : null;
      dayPlaces.forEach((place, sequenceIndex) => {
        entries.push({
          day_number: dayIndex + 1,
          place_id: place.place_id || place.id,
          schedule_id: place.schedule_id || null,
          sequence_order: sequenceIndex + 1,
          notes: place.notes || null,
          dwell_minutes: place.dwell_minutes || null,
          start_time: startTimeStr,
          tripbag_id: place.tripbag_id || null
        });
      });
    });

    // Format dates as YYYY-MM-DD strings
    const formatDate = (date) => {
      if (!date) return null;
      if (typeof date === 'string') return date;
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    };

    try {
      let savedPlan;
      
      if (planInfo.planId) {
        // Update existing plan
        const updateData = {
          plan_name: planInfo.planName,
          ...(planInfo.cityId ? { city_id: planInfo.cityId } : { city: planInfo.city }),
          start_date: formatDate(planInfo.startDate || startDate),
          end_date: formatDate(planInfo.endDate || endDate),
          wants_chill_cafe: planInfo.vibes?.wants_chill_cafe || false,
          wants_dining_nightlife: planInfo.vibes?.wants_dining_nightlife || false,
          wants_art_history: planInfo.vibes?.wants_art_history || false,
          wants_entertainment: planInfo.vibes?.wants_entertainment || false,
          wants_nature: planInfo.vibes?.wants_nature || false,
          wants_shopping: planInfo.vibes?.wants_shopping || false,
          wants_accommodation: planInfo.vibes?.wants_accommodation || false,
          wants_attractions: planInfo.vibes?.wants_attractions || false,
          entries
        };

        console.log('[SAVE] Updating travel plan:', planInfo.planId);
        console.log('[SAVE] Entries:', entries.length, 'places across', currentAssignments.days.length, 'days');

        savedPlan = await apiFetch(`${API_BASE_URL}/api/travelplan/${planInfo.planId}`, {
          method: 'PATCH',
          body: JSON.stringify(updateData)
        });
      } else {
        // Create new plan
        const createData = {
          plan_name: planInfo.planName,
          ...(planInfo.cityId ? { city_id: planInfo.cityId } : { city: planInfo.city }),
          start_date: formatDate(planInfo.startDate || startDate),
          end_date: formatDate(planInfo.endDate || endDate),
          wants_chill_cafe: planInfo.vibes?.wants_chill_cafe || false,
          wants_dining_nightlife: planInfo.vibes?.wants_dining_nightlife || false,
          wants_art_history: planInfo.vibes?.wants_art_history || false,
          wants_entertainment: planInfo.vibes?.wants_entertainment || false,
          wants_nature: planInfo.vibes?.wants_nature || false,
          wants_shopping: planInfo.vibes?.wants_shopping || false,
          wants_accommodation: planInfo.vibes?.wants_accommodation || false,
          wants_attractions: planInfo.vibes?.wants_attractions || false,
          entries
        };

        console.log('[SAVE] Creating new travel plan');
        console.log('[SAVE] Entries:', entries.length, 'places across', currentAssignments.days.length, 'days');

        savedPlan = await apiFetch(`${API_BASE_URL}/api/travelplan`, {
          method: 'POST',
          body: JSON.stringify(createData)
        });
      }

      console.log('[SUCCESS] Trip saved to backend:', savedPlan.plan_id);

      // Sync schedule identity/completion metadata back into local state.
      // We avoid replacing the full days array, which could wipe places added
      // while the save request was in-flight.
      if (savedPlan.schedule_entries?.length) {
        // Build dayId → dayNumber lookup from trip_days
        const dayIdToNumber = {};
        (savedPlan.trip_days || []).forEach(d => {
          dayIdToNumber[d.day_id] = d.day_number;
        });
        // Build lookup: "dayNumber-placeId-sequenceOrder" → schedule entry metadata
        const entryMap = {};
        savedPlan.schedule_entries.forEach(e => {
          const dayNum = e.day_number || dayIdToNumber[e.day_id];
          if (dayNum) {
            entryMap[`${dayNum}-${e.place_id}-${e.sequence_order}`] = {
              schedule_id: e.schedule_id,
              is_completed: !!e.is_completed,
              completed_at: e.completed_at || null,
            };
          }
        });
        skipNextAutoSave.current = true;
        setDayAssignments(prev => {
          const newDays = prev.days.map((dayPlaces, dayIndex) =>
            dayPlaces.map((place, seqIndex) => {
              const key = `${dayIndex + 1}-${place.place_id || place.id}-${seqIndex + 1}`;
              const syncedEntry = entryMap[key];
              return syncedEntry
                ? {
                    ...place,
                    schedule_id: syncedEntry.schedule_id,
                    is_completed: syncedEntry.is_completed,
                    completed_at: syncedEntry.completed_at,
                  }
                : place;
            })
          );
          return { ...prev, days: newDays };
        });
      }

      // Update activePlan with new backend data
      if (activePlan) {
        const updatedPlan = {
          ...activePlan,
          backendId: savedPlan.plan_id,
          backendData: savedPlan,
        };
        setActivePlan(updatedPlan);
        setSavedPlans(prev =>
          prev.map(p => p.id === activePlan.id ? updatedPlan : p)
        );
      }

      return savedPlan;
    } catch (error) {
      console.error('[FAIL] Failed to save trip to backend:', error);
      throw error;
    }
  }, [startDate, endDate, activePlan, apiFetch, dayStartTimes]);

  // ============================================
  // AUTO-SAVE EFFECT
  // ============================================

  // Helper to perform the actual save with automatic retry
  const performAutoSave = useCallback(async () => {
    const plan = activePlan;
    if (!plan?.backendId) return;

    setSaveStatus('saving');
    try {
      const planInfo = {
        planId: plan.backendId,
        userId: plan.userId || null,
        planName: plan.name,
        city: plan.city,
        cityId: plan.cityId || null,
        startDate: plan.startDate || startDate,
        endDate: plan.endDate || endDate,
        vibes: plan.vibes || {}
      };

      await saveTripToBackend(planInfo);
      setSaveStatus('saved');
      saveRetryCountRef.current = 0; // Reset retry count on success
      // Clear 'saved' indicator after 2s
      if (saveStatusTimeoutRef.current) clearTimeout(saveStatusTimeoutRef.current);
      saveStatusTimeoutRef.current = setTimeout(() => setSaveStatus('idle'), 2000);
      console.log('[AUTO-SAVE] Saved successfully');
    } catch (error) {
      console.error('[AUTO-SAVE] Failed:', error);
      const retryCount = saveRetryCountRef.current;
      const maxRetries = 3;

      if (retryCount < maxRetries) {
        // Retry with exponential backoff: 1s, 2s, 4s
        const delayMs = Math.pow(2, retryCount) * 1000;
        saveRetryCountRef.current = retryCount + 1;
        console.log(`[AUTO-SAVE] Retrying in ${delayMs}ms (attempt ${retryCount + 1}/${maxRetries})`);

        if (saveRetryTimeoutRef.current) clearTimeout(saveRetryTimeoutRef.current);
        saveRetryTimeoutRef.current = setTimeout(() => {
          performAutoSave();
        }, delayMs);
      } else {
        // Max retries exceeded, set error state
        setSaveStatus('error');
        console.error('[AUTO-SAVE] Max retries exceeded');
      }
    }
  }, [activePlan, startDate, endDate, saveTripToBackend]);

  // Debounced auto-save: triggers 0.5s after scheduled days change
  // Only watches dayAssignments.days — unscheduled places are not saved to backend,
  // so changes to unscheduled alone should not trigger a redundant save.
  useEffect(() => {
    if (skipNextAutoSave.current) {
      skipNextAutoSave.current = false;
      return;
    }
    if (!activePlan?.backendId) return;
    if (dayAssignments.days.length === 0) return;

    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    if (saveStatusTimeoutRef.current) clearTimeout(saveStatusTimeoutRef.current);

    saveTimeoutRef.current = setTimeout(() => {
      performAutoSave();
    }, 500);

    return () => {
      if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    };
  }, [dayAssignments.days, dayStartTimes]); // eslint-disable-line react-hooks/exhaustive-deps

const resetTripContext = useCallback(() => {
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = null;
    }
    if (saveStatusTimeoutRef.current) {
      clearTimeout(saveStatusTimeoutRef.current);
      saveStatusTimeoutRef.current = null;
    }

    setCurrentCity('London');
    setCurrentCityId(null);
    setActivePlan(null);
    setSavedPlans([]);
    setIsLoadingPlans(false);
    setStartDate(null);
    setEndDate(null);
    setSortMode('distance');
    setRouteCache({});
    setDayStartTimes({});
    setDayAssignments({ unscheduled: [], days: [] });
    setTemperatureUnit('C');
    setDistanceUnit('KM');
    setCurrencyUnit('USD');
    setSaveStatus('idle');
    skipNextAutoSave.current = true;
  }, []);

  // ============================================
  // CONTEXT VALUE
  // ============================================

  const value = {
    // Plan State (formerly PlanContext)
    currentCity,
    currentCityId,
    activePlan,
    savedPlans,
    isLoadingPlans,
    
    
    // Plan Actions (formerly PlanContext)
    createPlan,
    updatePlanVibes,
    switchToPlan,
    selectCity,
    fetchUserPlans,
    fetchPlanDetails,
    
    // Visit day tab persistence
    visitSelectedDayIndex,
    setVisitSelectedDayIndex,

    // Plan Helpers (formerly PlanContext)
    getPlansForCity,
    getActivePlanName,
    getActiveVibes,
    hasActivePlan,
    // Trip State
    startDate,
    endDate,
    dayAssignments,
    sortMode,
    setSortMode,
    routeCache,
    setRouteCache,
    
    // Trip Actions
    initializeTrip,
    updatePlanDates,
    addPlaceToTrip,
    movePlace,
    reorderPlaces,
    removePlaceFromTrip,
    aiAutoArrange,
    aiOptimizeDay,
    addDay,
    removeDay,
    swapDays,
    sortDay,
    calculateLegStats,
    saveTripToBackend,
    loadPlanSchedule,
    updatePlaceTime,
    updatePlaceNote,
    updatePlaceDwellTime,
    dayStartTimes,
    updateDayStartTime,

    // Auto-save
    saveStatus,

    temperatureUnit,
    setTemperatureUnit,
    convertTemp,
    distanceUnit,
    setDistanceUnit,
    convertDistance,
    currencyUnit,
    setCurrencyUnit,
    convertPrice,
    // Context Reset
    resetTripContext
  };

  return <TripContext.Provider value={value}>{children}</TripContext.Provider>;
};

export default TripContext;
