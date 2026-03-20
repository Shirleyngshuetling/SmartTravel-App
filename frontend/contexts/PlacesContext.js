import { createContext, useContext, useRef, useCallback, useEffect } from 'react';
import Constants from 'expo-constants';
import { useApiClient } from '../utils/apiClient';
import { useAuth } from './AuthContext';

const PlacesContext = createContext();

const API_BASE_URL = Constants.expoConfig?.extra?.backendUrl || 'http://10.249.94.128:5000';

export const usePlaces = () => {
  const context = useContext(PlacesContext);
  if (!context) {
    throw new Error('usePlaces must be used within PlacesProvider');
  }
  return context;
};

export const PlacesProvider = ({ children }) => {
  const { apiFetch } = useApiClient();
  const { user } = useAuth();
  // Map<place_id, place details object>
  const cache = useRef(new Map());

  // Clear cache when user changes (login/logout) so predictions don't leak between users
  useEffect(() => {
    cache.current.clear();
  }, [user?.user_id]);

  /**
   * Get a cached place by ID, or null if not cached.
   */
  const getPlace = useCallback((placeId) => {
    return cache.current.get(String(placeId)) || null;
  }, []);

  /**
   * Store an array of place objects into the cache.
   * Merges with any existing cached data for each place (newer fields overwrite).
   * Preserves existing `prediction` unless the incoming object explicitly provides one.
   */
  const cachePlaces = useCallback((places) => {
    if (!Array.isArray(places)) return;
    for (const place of places) {
      const id = String(place.id || place.place_id);
      if (!id) continue;
      const existing = cache.current.get(id);
      if (existing) {
        // Merge but preserve prediction if the new data doesn't carry one
        const merged = { ...existing, ...place };
        if (place.prediction == null && existing.prediction != null) {
          merged.prediction = existing.prediction;
        }
        cache.current.set(id, merged);
      } else {
        cache.current.set(id, { ...place });
      }
    }
  }, []);

  /**
   * Fetch full place details with cache-first strategy.
   * If the place has already been fetched via /api/destination/details (marked _detailsFetched),
   * returns the cached version immediately instead of hitting the backend (and Google API) again.
   *
   * @param {string} placeId
   * @returns {Promise<Object>} Place details
   */
  const fetchPlaceDetails = useCallback(async (placeId) => {
    const key = String(placeId);
    const cached = cache.current.get(key);
    if (cached && cached._detailsFetched) {
      return cached;
    }

    const details = await apiFetch(
      `${API_BASE_URL}/api/destination/details?id=${placeId}`
    );

    const enriched = { ...cached, ...details, _detailsFetched: true };
    cache.current.set(key, enriched);
    return enriched;
  }, [apiFetch]);

  /**
   * Clear the entire cache (e.g. on logout or city change if desired).
   */
  const clearCache = useCallback(() => {
    cache.current.clear();
  }, []);

  return (
    <PlacesContext.Provider value={{ getPlace, cachePlaces, fetchPlaceDetails, clearCache }}>
      {children}
    </PlacesContext.Provider>
  );
};
