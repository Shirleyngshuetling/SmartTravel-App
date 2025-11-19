import React, { createContext, useState, useContext } from 'react';

// Create context for favorites
const FavoritesContext = createContext();

// Provider component
export const FavoritesProvider = ({ children }) => {
  const [favorites, setFavorites] = useState({});
  const [favoritePlaces, setFavoritePlaces] = useState([]);

  // Toggle favorite status
  const toggleFavorite = (placeId, placeData) => {
    setFavorites((prev) => {
      const newFavorites = { ...prev };
      
      if (newFavorites[placeId]) {
        // Remove from favorites
        delete newFavorites[placeId];
        setFavoritePlaces((prevPlaces) => 
          prevPlaces.filter((place) => place.id !== placeId)
        );
      } else {
        // Add to favorites
        newFavorites[placeId] = true;
        setFavoritePlaces((prevPlaces) => [...prevPlaces, placeData]);
      }
      
      return newFavorites;
    });
  };

  // Check if a place is favorited
  const isFavorite = (placeId) => {
    return !!favorites[placeId];
  };

  // Get all favorite places
  const getFavoritePlaces = () => {
    return favoritePlaces;
  };

  return (
    <FavoritesContext.Provider
      value={{
        favorites,
        favoritePlaces,
        toggleFavorite,
        isFavorite,
        getFavoritePlaces,
      }}
    >
      {children}
    </FavoritesContext.Provider>
  );
};

// Custom hook to use favorites context
export const useFavorites = () => {
  const context = useContext(FavoritesContext);
  if (!context) {
    throw new Error('useFavorites must be used within a FavoritesProvider');
  }
  return context;
};