import React, { createContext, useContext, useState, useCallback } from 'react';
import Constants from 'expo-constants';
import { useAuth } from './AuthContext';

const FavoritesContext = createContext();

// Backend API base URL
const API_BASE_URL = Constants.expoConfig?.extra?.backendUrl || 'http://10.249.94.128:5000';

export const useFavorites = () => {
  const context = useContext(FavoritesContext);
  if (!context) {
    throw new Error('useFavorites must be used within FavoritesProvider');
  }
  return context;
};

export const FavoritesProvider = ({ children }) => {
  const { getUserId } = useAuth();
  const [favorites, setFavorites] = useState([]);
  const [isLoading, setIsLoading] = useState(false);

  // Toggle favorite status of a place
  const toggleFavorite = useCallback((placeId, placeData = null) => {
    setFavorites(prev => {
      const exists = prev.find(item => item.id === placeId);
      
      if (exists) {
        // Remove from favorites
        return prev.filter(item => item.id !== placeId);
      } else {
        // Add to favorites
        if (placeData) {
          return [...prev, { ...placeData, id: placeId }];
        }
        return prev;
      }
    });
  }, []);

  // Check if a place is favorited
  const isFavorite = useCallback((placeId) => {
    return favorites.some(item => item.id === placeId);
  }, [favorites]);

  // Clear all favorites
  const clearFavorites = useCallback(() => {
    setFavorites([]);
  }, []);

  // Get favorite by ID
  const getFavorite = useCallback((placeId) => {
    return favorites.find(item => item.id === placeId);
  }, [favorites]);

  /**
   * Fetch tripbag items from backend for a specific user and city
   * @param {string} userId - User ID to fetch tripbag for (uses logged-in user if not provided)
   * @param {string} cityIdOrName - City ID (UUID) or city name to filter tripbag items
   * @returns {Promise<Array>} Array of tripbag items
   */
  const fetchTripbagByCity = useCallback(async (userId = null, cityIdOrName = null) => {
    const effectiveUserId = userId || getUserId();
    if (!effectiveUserId) {
      console.error('[TRIPBAG] No user ID available');
      return [];
    }
    setIsLoading(true);
    try {
      console.log('[TRIPBAG] Fetching tripbag for user:', effectiveUserId, 'city:', cityIdOrName || 'all');
      
      let url = `${API_BASE_URL}/api/tripbag/${effectiveUserId}`;
      const queryParam = `city_id=${cityIdOrName}`;
      url += `?${queryParam}`;   
      
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        throw new Error(`Backend responded with ${response.status}`);
      }

      const data = await response.json();
      console.log('[SUCCESS] Fetched', data.items?.length || 0, 'tripbag items');
      
      // Transform backend data to match frontend format
      const transformedItems = (data.items || []).map(item => ({
        id: item.place_id,
        place_id: item.place_id,
        tripbag_id: item.tripbag_id,
        name: item.place_name,
        title: item.place_name,
        description: item.description,
        category: item.category,
        displayCategory: item.category_type,
        rating: item.popularity_score,
        image: item.image_urls ? { uri: item.image_urls.split(',')[0] } : require('../assets/tindercards/placeholder.png'),
        duration: item.typical_duration_minutes,
        tags: item.tags || [],
        cuisine: item.cuisine,
        lat: item.lat,
        lon: item.lon,
        city_id: item.city_id,
        city_name: item.city_name,
        country: item.country,
        added_at: item.added_at,
        notes: item.notes,
        user_rating: item.user_rating,
      }));
      
      setFavorites(transformedItems);
      return transformedItems;
    } catch (error) {
      console.error('[FAIL] Failed to fetch tripbag:', error);
      return [];
    } finally {
      setIsLoading(false);
    }
  }, [getUserId]);

  /**
   * Add a place to the backend tripbag
   * @param {string} userId - User ID (uses logged-in user if not provided)
   * @param {string} placeId - Place ID to add
   * @param {Object} placeData - Place data for local state
   * @returns {Promise<boolean>} Success status
   */
  const addToTripbag = useCallback(async (userId = null, placeId, placeData = null) => {
    const effectiveUserId = userId || getUserId();
    if (!effectiveUserId) {
      console.error('[TRIPBAG] No user ID available');
      return false;
    }
    // Optimistic update: turn heart red immediately
    if (placeData) {
      setFavorites(prev => [...prev, { ...placeData, id: placeId, place_id: placeId }]);
    }

    try {
      console.log('[TRIPBAG] Adding place to backend:', placeId);

      const response = await fetch(`${API_BASE_URL}/api/tripbag`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          user_id: effectiveUserId,
          place_id: placeId,
        }),
      });

      if (!response.ok) {
        throw new Error(`Backend responded with ${response.status}`);
      }

      console.log('[SUCCESS] Place added to backend tripbag');
      return true;
    } catch (error) {
      console.error('[FAIL] Failed to add to tripbag:', error);
      // Revert optimistic update on failure
      setFavorites(prev => prev.filter(item => item.id !== placeId));
      return false;
    }
  }, [getUserId]);

  /**
   * Remove a place from the backend tripbag
   * @param {string} userId - User ID (uses logged-in user if not provided)
   * @param {string} placeId - Place ID to remove
   * @returns {Promise<boolean>} Success status
   */
  const removeFromTripbag = useCallback(async (userId = null, placeId) => {
    const effectiveUserId = userId || getUserId();
    if (!effectiveUserId) {
      console.error('[TRIPBAG] No user ID available');
      return false;
    }
    // Capture item for potential revert, then optimistically remove
    let removedItem = null;
    setFavorites(prev => {
      removedItem = prev.find(item => item.id === placeId) || null;
      return prev.filter(item => item.id !== placeId);
    });

    try {
      console.log('[TRIPBAG] Removing place from backend:', placeId);

      const response = await fetch(`${API_BASE_URL}/api/tripbag/${effectiveUserId}/${placeId}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        throw new Error(`Backend responded with ${response.status}`);
      }

      console.log('[SUCCESS] Place removed from backend tripbag');
      return true;
    } catch (error) {
      console.error('[FAIL] Failed to remove from tripbag:', error);
      // Revert optimistic update on failure
      if (removedItem) {
        setFavorites(prev => [...prev, removedItem]);
      }
      return false;
    }
  }, [getUserId]);

  const value = {
    favorites,
    favoritePlaces: favorites, // Alias for compatibility with original Tripbag code
    isLoading,
    toggleFavorite,
    isFavorite,
    clearFavorites,
    getFavorite,
    fetchTripbagByCity,
    addToTripbag,
    removeFromTripbag,
  };

  return (
    <FavoritesContext.Provider value={value}>
      {children}
    </FavoritesContext.Provider>
  );
};