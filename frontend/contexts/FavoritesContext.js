import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import Constants from 'expo-constants';
import { useAuth } from './AuthContext';
import { useApiClient } from '../utils/apiClient';
import { usePlaces } from './PlacesContext';
import { useTripContext } from './TripContext';
import { resolveImageUrl } from '../utils/imageUtils';
import { normalizeCuisineArray } from '../utils/placeDataNormalization';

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
  const { token, user } = useAuth();
  const { apiFetch } = useApiClient();
  const { fetchPlaceDetails, getPlace, cachePlaces } = usePlaces();
  const { currentCity } = useTripContext();
  const [favorites, setFavorites] = useState([]);
  const [isLoading, setIsLoading] = useState(false);

  // Clear favorites when user changes (login/logout) so predictions don't leak between users
  useEffect(() => {
    setFavorites([]);
  }, [user?.user_id]);

  // Clear favorites when city changes so stale favorites from a previous city
  // are never used for smart recommendations in the new city
  useEffect(() => {
    setFavorites([]);
  }, [currentCity]);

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
   * @param {string} cityIdOrName - City ID (UUID) or city name to filter tripbag items (required)
   * @returns {Promise<Array>} Array of tripbag items
   */
  const fetchTripbagByCity = useCallback(async (cityIdOrName) => {
    if (!cityIdOrName) {
      console.warn('[TRIPBAG] City ID or name is required - skipping fetch');
      return [];
    }

    setIsLoading(true);
    try {
      const url = `${API_BASE_URL}/api/tripbag?city_id=${encodeURIComponent(cityIdOrName)}`;

      const data = await apiFetch(url, { method: 'GET' });

      // Build base items from tripbag response, then enrich via PlacesContext
      // Merge prediction from PlacesContext cache (set when Explore feed was fetched)
      const baseItems = (data.items || []).map(item => {
        const cached = getPlace(item.place_id);
        return {
          id: item.place_id,
          place_id: item.place_id,
          tripbag_id: item.tripbag_id,
          name: item.place_name,
          title: item.place_name,
          description: item.description,
          category: item.category,
          displayCategory: Array.isArray(item.tags) && item.tags.length > 0 ? item.tags[0] : item.category,
          rating: item.popularity_score,
          image: item.image_urls ? { uri: resolveImageUrl(item.image_urls.split(',')[0]) } : require('../assets/tindercards/placeholder.png'),
          tags: item.tags || [],
          cuisine: normalizeCuisineArray(item.cuisine),
          lat: item.lat,
          lon: item.lon,
          city_id: item.city_id,
          city_name: item.city_name,
          country: item.country,
          added_at: item.added_at,
          notes: item.notes,
          user_rating: item.user_rating,
          prediction: cached?.prediction ?? null,
        };
      });

      // Show items immediately with basic data
      setFavorites(baseItems);

      // Enrich each item with Google details via PlacesContext (cached)
      const enriched = await Promise.all(baseItems.map(async (item) => {
        try {
          const details = await fetchPlaceDetails(item.place_id);
          return {
            ...item,
            rating: details.rating ?? item.rating,
            image: details.images?.[0] ? { uri: resolveImageUrl(details.images[0]) } : item.image,
            cuisine: normalizeCuisineArray(details.cuisine).length > 0
              ? normalizeCuisineArray(details.cuisine)
              : item.cuisine,
            tags: details.tags || item.tags,
          };
        } catch {
          return item;
        }
      }));

      setFavorites(enriched);

      // Fetch DeepFM prediction for items that don't have one from the PlacesContext cache.
      // These are places the user saved but ML never recommended (excluded from feed).
      const needsPrediction = enriched.filter(item => item.prediction == null);
      if (needsPrediction.length > 0) {
        Promise.all(needsPrediction.map(async (item) => {
          try {
            const data = await apiFetch(
              `${API_BASE_URL}/api/destination/recommendation_score?place_id=${item.place_id}`
            );
            return { ...item, prediction: data.prediction ?? null };
          } catch {
            return item;
          }
        })).then((withPredictions) => {
          // Merge predictions back and update PlacesContext cache
          const predictionMap = new Map();
          withPredictions.forEach(p => {
            if (p.prediction != null) predictionMap.set(p.id, p.prediction);
          });

          if (predictionMap.size > 0) {
            cachePlaces(
              [...predictionMap.entries()].map(([id, prediction]) => ({ id, prediction }))
            );
            setFavorites(prev => prev.map(item =>
              predictionMap.has(item.id)
                ? { ...item, prediction: predictionMap.get(item.id) }
                : item
            ));
          }
        });
      }

      return enriched;
    } catch (error) {
      console.error('[FAIL] Failed to fetch tripbag:', error);
      return [];
    } finally {
      setIsLoading(false);
    }
  }, [apiFetch, fetchPlaceDetails, getPlace, cachePlaces]);

  /**
   * Add a place to the backend tripbag
   * @param {string} placeId - Place ID to add
   * @param {Object} placeData - Place data for local state
   * @returns {Promise<boolean>} Success status
   */
  const addToTripbag = useCallback(async (placeId, placeData = null) => {
    // Optimistic update: turn heart red immediately
    if (placeData) {
      setFavorites(prev => [...prev, { ...placeData, id: placeId, place_id: placeId }]);
    }

    try {
      console.log('[TRIPBAG] Adding place to backend:', placeId);

      await apiFetch(`${API_BASE_URL}/api/tripbag`, {
        method: 'POST',
        body: JSON.stringify({
          place_id: placeId,
        }),
      });

      console.log('[SUCCESS] Place added to backend tripbag');
      return true;
    } catch (error) {
      console.error('[FAIL] Failed to add to tripbag:', error);
      // Revert optimistic update on failure
      setFavorites(prev => prev.filter(item => item.id !== placeId));
      return false;
    }
  }, [apiFetch]);

  /**
   * Remove a place from the backend tripbag
   * @param {string} placeId - Place ID to remove
   * @returns {Promise<boolean>} Success status
   */
  const removeFromTripbag = useCallback(async (placeId) => {
    // Capture item for potential revert, then optimistically remove
    let removedItem = null;
    setFavorites(prev => {
      removedItem = prev.find(item => item.id === placeId) || null;
      return prev.filter(item => item.id !== placeId);
    });

    try {
      console.log('[TRIPBAG] Removing place from backend:', placeId);

      await apiFetch(`${API_BASE_URL}/api/tripbag/${placeId}`, {
        method: 'DELETE',
      });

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
  }, [apiFetch]);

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