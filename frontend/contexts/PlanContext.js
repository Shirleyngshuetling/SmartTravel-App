/**
 * PlanContext - Travel Plan Management
 * @file PlanContext.js
 * @module contexts/PlanContext
 * @description Manages travel plans with vibes/preferences per user+city
 */

import React, { createContext, useContext, useState, useCallback } from 'react';
import Constants from 'expo-constants';

const PlanContext = createContext();

// Backend API base URL
const API_BASE_URL = Constants.expoConfig?.extra?.backendUrl || 'http://10.249.94.128:5000';

/**
 * Hook to access PlanContext
 * @returns {Object} PlanContext value
 */
export const usePlanContext = () => {
  const context = useContext(PlanContext);
  if (!context) {
    throw new Error('usePlanContext must be used within PlanProvider');
  }
  return context;
};

/**
 * PlanProvider - Provides travel plan state to the app
 * @component
 * @param {Object} props - Component props
 * @param {React.ReactNode} props.children - Child components
 * @returns {JSX.Element} Provider component
 */
export const PlanProvider = ({ children }) => {
  // Current active city (name and ID)
  const [currentCity, setCurrentCity] = useState('London');
  const [currentCityId, setCurrentCityId] = useState(null); // Track city ID separately
  
  // Active plan for the current city
  const [activePlan, setActivePlan] = useState(null);
  
  // All saved plans (would sync with database in production)
  const [savedPlans, setSavedPlans] = useState([]);
  
  // Loading state for fetching plans
  const [isLoadingPlans, setIsLoadingPlans] = useState(false);

  /**
   * Fetch all travel plans for a user from the backend
   * @param {string} userId - The user ID to fetch plans for
   * @returns {Promise<Array>} Array of travel plans
   */
  const fetchUserPlans = useCallback(async (userId = 'u0001') => {
    setIsLoadingPlans(true);
    try {
      console.log('[FETCH] Fetching travel plans for user:', userId);
      
      const response = await fetch(`${API_BASE_URL}/api/travelplan/user/${userId}`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        throw new Error(`Backend responded with ${response.status}`);
      }

      const backendPlans = await response.json();
      console.log('[SUCCESS] Fetched', backendPlans.length, 'plans from backend');

      // Transform backend plans to local format
      const localPlans = backendPlans.map(plan => ({
        id: `plan_${plan.plan_id}`, // Local ID
        backendId: plan.plan_id, // Backend ID for updates
        name: plan.plan_name || 'Unnamed Plan',
        city: plan.city_name || 'Unknown City',
        cityId: plan.city_id,
        country: plan.country,
        icon: 'airplane',
        iconLib: 'Ionicons',
        iconColor: '#ae3cff',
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
        backendData: plan, // Store full backend data for reference
      }));

      setSavedPlans(localPlans);
      return localPlans;
    } catch (error) {
      console.error('[FAIL] Failed to fetch travel plans:', error);
      return [];
    } finally {
      setIsLoadingPlans(false);
    }
  }, []);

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
      
      const response = await fetch(`${API_BASE_URL}/api/travelplan/${planId}`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        throw new Error(`Backend responded with ${response.status}`);
      }

      const planData = await response.json();
      console.log('[SUCCESS] Fetched complete plan data');
      console.log('Trip days:', planData.trip_days?.length || 0);
      console.log('Schedule entries:', planData.schedule_entries?.length || 0);
      
      return planData;
    } catch (error) {
      console.error('[FAIL] Failed to fetch plan details:', error);
      throw error;
    }
  }, []);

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
      vibes: {}, // Will be filled by swipe cards
      schedule: {}, // Will store arranged items per day
      createdAt: new Date().toISOString(),
    };

    // Update local state immediately
    setSavedPlans(prev => [...prev, localPlan]);
    setActivePlan(localPlan);
    setCurrentCity(planData.city);
    setCurrentCityId(planData.cityId || null); // Track city ID
    
    console.log('[SUCCESS] Plan created locally:', localPlan.name);

    // Sync with backend
    try {
      // Prepare backend request body
      const backendData = {
        user_id: planData.userId || 'u0001', // Use provided userId or default
        plan_name: planData.name,
        ...(planData.cityId ? { city_id: planData.cityId } : { city: planData.city }), // Send either city_id (UUID) or city (name)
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
        entries: planData.entries || [] // Will be populated later from Roadmap
      };

      console.log('Syncing plan to backend...', backendData);

      const response = await fetch(`${API_BASE_URL}/api/travelplan`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(backendData),
      });

      if (!response.ok) {
        throw new Error(`Backend responded with ${response.status}`);
      }

      const backendPlan = await response.json();
      console.log('[SUCCESS] Plan synced to backend:', backendPlan);

      // Update local plan with backend ID
      const updatedPlan = {
        ...localPlan,
        backendId: backendPlan.plan_id, // Store the backend plan_id
        backendData: backendPlan, // Store full backend response for reference
      };

      setSavedPlans(prev => 
        prev.map(p => p.id === localPlan.id ? updatedPlan : p)
      );
      setActivePlan(updatedPlan);

      return updatedPlan;
    } catch (error) {
      console.error('[FAIL] Failed to sync plan to backend:', error);
      console.warn('[WARNING] Plan exists locally only');
      // Return local plan even if backend sync fails
      return localPlan;
    }
  }, []);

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
        // Map vibes to backend preference fields (vibes object already has keys like 'wants_chill_cafe')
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

        const response = await fetch(`${API_BASE_URL}/api/travelplan/${activePlan.backendId}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(updates),
        });

        if (!response.ok) {
          throw new Error(`Backend responded with ${response.status}`);
        }

        const backendPlan = await response.json();
        console.log('[SUCCESS] Vibes synced to backend successfully!', backendPlan);
      } catch (error) {
        console.error('[FAIL] Failed to sync vibes to backend:', error);
        console.warn('[WARNING] Vibes updated locally only');
      }
    } else {
      console.warn('[WARNING] No backendId found - vibes not synced to backend');
    }
  }, [activePlan]);

  /**
   * Switch to an existing plan and load its complete schedule data
   * @param {string} planId - ID of the plan to switch to
   * @param {Function} loadScheduleCallback - Optional callback to load schedule into TripContext
   */
  const switchToPlan = useCallback(async (planId, loadScheduleCallback) => {
    const plan = savedPlans.find(p => p.id === planId);
    
    if (plan) {
      setActivePlan(plan);
      setCurrentCity(plan.city);
      setCurrentCityId(plan.cityId || null); // Update city ID when switching plans
      console.log('[SWITCH] Switched to plan:', plan.name, 'City:', plan.city, 'CityId:', plan.cityId);
      
      // Fetch complete plan data from backend if callback provided
      if (loadScheduleCallback && plan.backendId) {
        try {
          console.log('[PLAN] Fetching complete plan data from backend...');
          const completePlanData = await fetchPlanDetails(plan.backendId);
          
          // Update the saved plan with complete backend data
          setSavedPlans(prev => 
            prev.map(p => p.id === planId ? { ...p, backendData: completePlanData } : p)
          );
          
          // Update active plan with complete data
          setActivePlan(prev => ({ ...prev, backendData: completePlanData }));
          
          // Load schedule into TripContext
          console.log('[PLAN] Loading schedule for plan:', plan.name);
          loadScheduleCallback(completePlanData);
        } catch (error) {
          console.error('[PLAN] Failed to fetch complete plan data:', error);
          // Fallback to existing backendData if available
          if (plan.backendData) {
            console.log('[PLAN] Using cached plan data');
            loadScheduleCallback(plan.backendData);
          }
        }
      }
    }
  }, [savedPlans, fetchPlanDetails]);

  /**
   * Set the current city (used when browsing without a plan)
   * @param {string} city - City name
   * @param {string} cityId - Optional city ID (UUID)
   */
  const selectCity = useCallback((city, cityId = null) => {
    setCurrentCity(city);
    setCurrentCityId(cityId);
    // Check if there's an active plan for this city
    const cityPlans = savedPlans.filter(p => p.city === city);
    if (cityPlans.length > 0 && (!activePlan || activePlan.city !== city)) {
      // Auto-select the most recent plan for this city
      const selectedPlan = cityPlans[cityPlans.length - 1];
      setActivePlan(selectedPlan);
      setCurrentCityId(selectedPlan.cityId || cityId); // Use plan's cityId if available
    } else if (!activePlan || activePlan.city !== city) {
      setActivePlan(null);
    }
  }, [savedPlans, activePlan]);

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

  /**
   * Save schedule to the active plan (sync to backend)
   * @param {Object} schedule - Day assignments from TripContext
   */
  const savePlanSchedule = useCallback(async (schedule) => {
    if (!activePlan) return;

    // Update locally first
    const updatedPlan = { ...activePlan, schedule };
    setActivePlan(updatedPlan);
    
    setSavedPlans(prev => 
      prev.map(p => p.id === activePlan.id ? updatedPlan : p)
    );
    
    console.log('Schedule saved locally:', activePlan.name);

    // Sync to backend if plan has backendId
    if (activePlan.backendId) {
      try {
        // Transform schedule to backend entries format
        const entries = [];
        let sequenceCounter = 1;

        Object.entries(schedule).forEach(([dayNumber, items]) => {
          items.forEach((item) => {
            entries.push({
              day_number: parseInt(dayNumber),
              place_id: item.place_id || item.id,
              tripbag_id: item.tripbag_id || null,
              sequence_order: sequenceCounter++,
              notes: item.notes || null,
            });
          });
        });

        console.log('Syncing schedule to backend...', entries.length, 'entries');

        const response = await fetch(`${API_BASE_URL}/api/travelplan/${activePlan.backendId}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ entries }),
        });

        if (!response.ok) {
          throw new Error(`Backend responded with ${response.status}`);
        }

        const backendPlan = await response.json();
        console.log('[SUCCESS] Schedule synced to backend:', backendPlan);
      } catch (error) {
        console.error('[FAIL] Failed to sync schedule to backend:', error);
        console.warn('[WARNING] Schedule updated locally only');
      }
    }
  }, [activePlan]);

  const value = {
    // State
    currentCity,
    currentCityId, // Expose city ID
    activePlan,
    savedPlans,
    isLoadingPlans,
    
    // Actions
    createPlan,
    updatePlanVibes,
    switchToPlan,
    selectCity,
    savePlanSchedule,
    fetchUserPlans,
    fetchPlanDetails,
    
    // Helpers
    getPlansForCity,
    getActivePlanName,
    getActiveVibes,
    hasActivePlan,
  };

  return <PlanContext.Provider value={value}>{children}</PlanContext.Provider>;
};

export default PlanContext;
