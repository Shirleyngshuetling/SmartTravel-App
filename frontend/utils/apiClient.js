/**
 * ../utils/apiClient.js
 * This file is just to wrap around fetch to automatically attach an authorisation header with the JWT from AuthContext. 
 * @author Elizabeth Hickmott (psyeh8)
 */ 
import { useAuth } from '../contexts/AuthContext';
import { useCallback } from 'react';

export const useApiClient = () => {
    const { token } = useAuth();
  
/**
 * This makes an API request with automatic JWT being injected in.
 * @param {string} url  - the full endpoint url
 * @param {*} options - fetches options like method, header, body, etc..
 * @returns  - resolves with JSON response
 * @throws {error} throws if the response is not okay
 * @author Elizabeth Hickmott (psyeh8)
 */
    const apiFetch = useCallback(async (url, options = {}) => {
        const headers = {
            'Content-Type': 'application/json',
            ...options.headers,
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
        };

        const res = await fetch(url, { ...options, headers });

        const data = await res.json();

        if (!res.ok) {
            // Create error object with response data for proper error handling
            const error = new Error(data?.details || `Request failed with status ${res.status}`);
            error.status = res.status;
            error.code = data?.code || 'UNKNOWN_ERROR';
            error.details = data?.details || '';
            error.errorData = data; // Include full response for debugging
            throw error;
        }

        return data;
        }, [token]);
        return {apiFetch};
    };