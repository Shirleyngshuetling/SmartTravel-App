/**
 * AuthContext - Authentication State Management
 * @file AuthContext.js
 * @module contexts/AuthContext
 * @description Manages user authentication state including user ID and token
 */

import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const AuthContext = createContext();

const AUTH_STORAGE_KEY = '@smarttravel_auth';

/**
 * Hook to access AuthContext
 * @returns {Object} AuthContext value
 */
export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
};

/**
 * AuthProvider - Provides authentication state to the app
 * @component
 * @param {Object} props - Component props
 * @param {React.ReactNode} props.children - Child components
 * @returns {JSX.Element} Provider component
 */
export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  /**
   * Load stored auth data on app start
   */
  useEffect(() => {
    const loadStoredAuth = async () => {
      try {
        const storedAuth = await AsyncStorage.getItem(AUTH_STORAGE_KEY);
        if (storedAuth) {
          const { user: storedUser, token: storedToken } = JSON.parse(storedAuth);
          setUser(storedUser);
          setToken(storedToken);
          setIsAuthenticated(true);
          console.log('[AUTH] Restored session for user:', storedUser?.user_id);
        }
      } catch (error) {
        console.error('[AUTH] Failed to load stored auth:', error);
      } finally {
        setIsLoading(false);
      }
    };

    loadStoredAuth();
  }, []);

  /**
   * Log in the user and store auth data
   * @param {Object} userData - User data from backend (includes user_id, username, etc.)
   * @param {string} authToken - JWT token from backend
   */
  const login = useCallback(async (userData, authToken) => {
    try {
      setUser(userData);
      setToken(authToken);
      setIsAuthenticated(true);

      // Persist auth data
      await AsyncStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify({
        user: userData,
        token: authToken,
      }));

      console.log('[AUTH] User logged in:', userData?.user_id);
    } catch (error) {
      console.error('[AUTH] Failed to store auth data:', error);
    }
  }, []);

  /**
   * Log out the user and clear stored auth data
   */
  const logout = useCallback(async () => {
    try {
      setUser(null);
      setToken(null);
      setIsAuthenticated(false);

      await AsyncStorage.removeItem(AUTH_STORAGE_KEY);
      console.log('[AUTH] User logged out');
    } catch (error) {
      console.error('[AUTH] Failed to clear auth data:', error);
    }
  }, []);

  /**
   * Get the current user ID
   * @returns {string|null} User ID or null if not authenticated
   */
  const getUserId = useCallback(() => {
    return user?.user_id || null;
  }, [user]);

  const value = {
    user,
    token,
    isLoading,
    isAuthenticated,
    login,
    logout,
    getUserId,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};

export default AuthContext;
