import React, { createContext, useContext, useState, useCallback } from 'react';

const FavoritesContext = createContext();

export const useFavorites = () => {
  const context = useContext(FavoritesContext);
  if (!context) {
    throw new Error('useFavorites must be used within FavoritesProvider');
  }
  return context;
};

export const FavoritesProvider = ({ children }) => {
  const [favorites, setFavorites] = useState([]);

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

  const value = {
    favorites,
    favoritePlaces: favorites, // Alias for compatibility with original Tripbag code
    toggleFavorite,
    isFavorite,
    clearFavorites,
    getFavorite,
  };

  return (
    <FavoritesContext.Provider value={value}>
      {children}
    </FavoritesContext.Provider>
  );
};