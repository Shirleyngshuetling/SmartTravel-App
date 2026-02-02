/**
 * PlanContext - Travel Plan Management
 * @file PlanContext.js
 * @module contexts/PlanContext
 * @description Manages travel plans with vibes/preferences per user+city
 */

import React, { createContext, useContext, useState, useCallback } from 'react';

const PlanContext = createContext();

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
  // Current active city
  const [currentCity, setCurrentCity] = useState('London');
  
  // Active plan for the current city
  const [activePlan, setActivePlan] = useState(null);
  
  // All saved plans (would sync with database in production)
  const [savedPlans, setSavedPlans] = useState([
    // Mock existing plans for demo
    // { id: '1', name: "Ocean's Nottingham journey", city: 'Nottingham', icon: 'island', iconLib: 'MaterialCommunityIcons', iconColor: '#007AFF', vibes: {}, createdAt: '2025-01-29' },
    // { id: '2', name: "Family Trip in London", city: 'London', icon: 'heart', iconLib: 'MaterialCommunityIcons', iconColor: '#FF3B30', vibes: {}, createdAt: '2025-01-24' },
  ]);

  /**
   * Get plans for a specific city
   * @param {string} city - City name
   * @returns {Array} Plans for that city
   */
  const getPlansForCity = useCallback((city) => {
    return savedPlans.filter(plan => plan.city === city);
  }, [savedPlans]);

  /**
   * Create a new travel plan
   * @param {Object} planData - { name, city, icon, iconLib, iconColor }
   * @returns {Object} The created plan
   */
  const createPlan = useCallback((planData) => {
    const newPlan = {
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

    setSavedPlans(prev => [...prev, newPlan]);
    setActivePlan(newPlan);
    setCurrentCity(planData.city);
    
    console.log('✅ Plan created:', newPlan.name);
    return newPlan;
  }, []);

  /**
   * Update vibes/preferences for the active plan
   * @param {Object} vibes - Swipe card preferences { key: boolean }
   */
  const updatePlanVibes = useCallback((vibes) => {
    if (!activePlan) {
      console.warn('No active plan to update vibes');
      return;
    }

    const updatedPlan = { ...activePlan, vibes };
    setActivePlan(updatedPlan);
    
    setSavedPlans(prev => 
      prev.map(p => p.id === activePlan.id ? updatedPlan : p)
    );
    
    console.log('🎯 Vibes updated for plan:', activePlan.name, vibes);
  }, [activePlan]);

  /**
   * Switch to an existing plan
   * @param {string} planId - ID of the plan to switch to
   */
  const switchToPlan = useCallback((planId) => {
    const plan = savedPlans.find(p => p.id === planId);
    if (plan) {
      setActivePlan(plan);
      setCurrentCity(plan.city);
      console.log('🔄 Switched to plan:', plan.name);
    }
  }, [savedPlans]);

  /**
   * Set the current city (used when browsing without a plan)
   * @param {string} city - City name
   */
  const selectCity = useCallback((city) => {
    setCurrentCity(city);
    // Check if there's an active plan for this city
    const cityPlans = savedPlans.filter(p => p.city === city);
    if (cityPlans.length > 0 && (!activePlan || activePlan.city !== city)) {
      // Auto-select the most recent plan for this city
      setActivePlan(cityPlans[cityPlans.length - 1]);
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
   * Save schedule to the active plan
   * @param {Object} schedule - Day assignments from TripContext
   */
  const savePlanSchedule = useCallback((schedule) => {
    if (!activePlan) return;

    const updatedPlan = { ...activePlan, schedule };
    setActivePlan(updatedPlan);
    
    setSavedPlans(prev => 
      prev.map(p => p.id === activePlan.id ? updatedPlan : p)
    );
    
    console.log('📅 Schedule saved to plan:', activePlan.name);
  }, [activePlan]);

  const value = {
    // State
    currentCity,
    activePlan,
    savedPlans,
    
    // Actions
    createPlan,
    updatePlanVibes,
    switchToPlan,
    selectCity,
    savePlanSchedule,
    
    // Helpers
    getPlansForCity,
    getActivePlanName,
    getActiveVibes,
    hasActivePlan,
  };

  return <PlanContext.Provider value={value}>{children}</PlanContext.Provider>;
};

export default PlanContext;
