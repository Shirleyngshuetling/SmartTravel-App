/**
 * AuthContext - Authentication State Management
 * @file AuthContext.js
 * @module contexts/AuthContext
 * @description Manages user authentication state including user ID and token
 */

import React, { createContext, useContext, useState, useCallback } from 'react';

const AuthContext = createContext();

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
  const [isLoading, setIsLoading] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  /**
   * Log in the user and store auth data
   * @param {Object} userData - User data from backend (includes user_id, username, etc.)
   * @param {string} authToken - JWT token from backend
   */
  const login = useCallback((userData, authToken) => {
    setUser(userData);
    setToken(authToken);
    setIsAuthenticated(true);
    console.log('[AUTH] User logged in:', userData?.user_id);
  }, []);

  /**
   * Log out the user and clear stored auth data
   */
  const logout = useCallback(() => {
    setUser(null);
    setToken(null);
    setIsAuthenticated(false);
    console.log('[AUTH] User logged out');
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
