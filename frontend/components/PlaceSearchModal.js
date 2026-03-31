/**
 * Search modal for city-scoped POI lookup.
 * Search supports name, category, tag, and cuisine in the user's active city.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Keyboard,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { useTranslation } from 'react-i18next';
import { useThemeColor } from '../utils/themeUtils';
import { useApiClient } from '../utils/apiClient.js';
import { useTripContext } from '../contexts/TripContext.js';

const API_BASE_URL = Constants.expoConfig?.extra?.backendUrl || 'http://10.249.94.128:5000';

const PlaceSearchModal = ({ visible, onClose, onSearch }) => {
  const { t } = useTranslation();
  const theme = useThemeColor();
  const { apiFetch } = useApiClient();
  const { currentCity } = useTripContext();

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [isFetching, setIsFetching] = useState(false);
  const [inputFocused, setInputFocused] = useState(false);
  const [showNoResults, setShowNoResults] = useState(false);

  const debounceRef = useRef(null);
  const lastQueryRef = useRef('');

  const fetchSearchResults = useCallback(
    async (query) => {
      const trimmedQuery = (query || '').trim();
      if (trimmedQuery.length < 2) {
        setSearchResults([]);
        setShowNoResults(false);
        return;
      }

      if (!currentCity) {
        setSearchResults([]);
        setShowNoResults(true);
        return;
      }

      lastQueryRef.current = trimmedQuery;
      setIsFetching(true);

      try {
        const results = await apiFetch(
          `${API_BASE_URL}/api/destination/search?query=${encodeURIComponent(trimmedQuery)}&city=${encodeURIComponent(currentCity)}`,
        );

        if (lastQueryRef.current !== trimmedQuery) {
          return;
        }

        const mapped = (results || []).map((place) => ({
          id: String(place.id ?? place.place_id),
          name: place.place_name ?? place.name,
          city: place.city ?? currentCity,
          category: place.category ?? '',
          tags: Array.isArray(place.tags) ? place.tags : [],
          image: place.image ?? null,
          rating: place.rating ?? null,
        }));

        setSearchResults(mapped);
        setShowNoResults(mapped.length === 0);
      } catch (err) {
        if (lastQueryRef.current === trimmedQuery) {
          setSearchResults([]);
          setShowNoResults(true);
        }
        console.error('Search request failed:', err);
      } finally {
        setIsFetching(false);
      }
    },
    [apiFetch, currentCity],
  );

  const handleQueryChange = useCallback(
    (text) => {
      setSearchQuery(text);
      setShowNoResults(false);

      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }

      debounceRef.current = setTimeout(() => {
        fetchSearchResults(text);
      }, 300);
    },
    [fetchSearchResults],
  );

  const handleReset = () => {
    setSearchQuery('');
    setSearchResults([]);
    setShowNoResults(false);
  };

  const handleSelectResult = (place) => {
    Keyboard.dismiss();
    onSearch({
      selectedPlace: {
        id: String(place.id),
        name: place.name,
        category: place.category,
        city: place.city ?? currentCity,
        image: place.image,
        rating: place.rating,
        tags: place.tags,
      },
    });
    onClose();
  };

  useEffect(
    () => () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }
    },
    [],
  );

  const noResultsText = !currentCity
    ? t('No active city selected. Please select a city first.')
    : `No places found for "${searchQuery}" in ${currentCity}`;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={false}
      onRequestClose={onClose}
    >
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.iconButton}>
            <Ionicons name="close" size={28} color="#333" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{t('Plan your trip')}</Text>
          <TouchableOpacity onPress={handleReset} style={styles.iconButton}>
            <Text style={[styles.resetText, { color: theme.primary }]}>{t('Reset')}</Text>
          </TouchableOpacity>
        </View>

        <ScrollView
          style={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Ionicons name="search" size={24} color={theme.primary} />
              <View style={styles.sectionHeaderText}>
                <Text style={styles.sectionTitle}>Search places</Text>
                <Text style={styles.cityLabel}>in {currentCity || '-'}</Text>
              </View>
            </View>

            <View style={styles.inputWrapper}>
              <View style={[styles.inputRow, inputFocused && { borderColor: theme.primary }]}>
                <Ionicons
                  name="search-outline"
                  size={20}
                  color={inputFocused ? theme.primary : '#aaa'}
                  style={styles.searchIcon}
                />
                <TextInput
                  style={styles.input}
                  placeholder={t('Search by name, category, tag, or cuisine')}
                  value={searchQuery}
                  onChangeText={handleQueryChange}
                  onFocus={() => setInputFocused(true)}
                  onBlur={() => setInputFocused(false)}
                  placeholderTextColor="#999"
                  autoCorrect={false}
                  autoFocus
                />

                {isFetching && (
                  <ActivityIndicator size="small" color={theme.primary} style={styles.loadingIndicator} />
                )}

                {searchQuery.length > 0 && (
                  <TouchableOpacity
                    onPress={() => {
                      if (debounceRef.current) {
                        clearTimeout(debounceRef.current);
                      }
                      setSearchQuery('');
                      setSearchResults([]);
                      setShowNoResults(false);
                    }}
                  >
                    <Ionicons name="close-circle" size={18} color="#bbb" />
                  </TouchableOpacity>
                )}
              </View>

              {searchQuery.trim().length >= 2 && (searchResults.length > 0 || showNoResults) && (
                <View style={styles.resultsContainer}>
                  {searchResults.length === 0 ? (
                    <View style={styles.noResultsRow}>
                      <Ionicons name="search-outline" size={20} color="#ccc" />
                      <Text style={styles.noResultsText}>{noResultsText}</Text>
                    </View>
                  ) : (
                    searchResults.map((place, i) => (
                      <TouchableOpacity
                        key={String(place.id ?? i)}
                        style={styles.resultCard}
                        onPress={() => handleSelectResult(place)}
                      >
                        <View style={styles.resultIcon}>
                          <Ionicons name="location" size={16} color={theme.primary} />
                        </View>
                        <View style={styles.resultText}>
                          <Text style={styles.resultMain} numberOfLines={1}>
                            {place.name}
                          </Text>
                          <Text style={styles.resultSub} numberOfLines={1}>
                            {place.category || 'POI'} · {place.city || currentCity}
                          </Text>
                        </View>
                        <Ionicons name="arrow-forward-outline" size={16} color="#ccc" />
                      </TouchableOpacity>
                    ))
                  )}
                </View>
              )}

              {searchQuery.length === 0 && (
                <Text style={styles.hintText}>Type at least 2 characters to search in your current city.</Text>
              )}
            </View>
          </View>
          <View style={styles.bottomSpacing} />
        </ScrollView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 7,
    paddingTop: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
  iconButton: { padding: 8, width: 60 },
  headerTitle: { fontSize: 20, fontWeight: '700', color: '#333' },
  resetText: { fontSize: 16, fontWeight: '600' },
  content: { flex: 1, paddingHorizontal: 20 },
  section: { marginTop: 5, marginBottom: 4 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  sectionHeaderText: { marginLeft: 12 },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: '#333', marginLeft: 1 },
  cityLabel: { fontSize: 12, color: '#999', marginTop: 2 },
  inputWrapper: { position: 'relative', zIndex: 10 },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f5f5f5',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: '#e0e0e0',
  },
  searchIcon: { marginRight: 5 },
  input: { flex: 1, fontSize: 16, color: '#333', padding: 9 },
  loadingIndicator: { marginLeft: 8 },
  resultsContainer: {
    marginTop: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e8e8e8',
    backgroundColor: '#fff',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 4,
  },
  resultCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderTopWidth: 1,
    borderTopColor: '#f5f5f5',
    gap: 12,
  },
  resultIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#f0e6ff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultText: { flex: 1 },
  resultMain: { fontSize: 15, fontWeight: '600', color: '#222' },
  resultSub: { fontSize: 12, color: '#999', marginTop: 2 },
  noResultsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    gap: 10,
  },
  noResultsText: { fontSize: 14, color: '#aaa', flex: 1 },
  hintText: {
    fontSize: 13,
    color: '#bbb',
    textAlign: 'center',
    marginTop: 30,
  },
  bottomSpacing: { height: 40 },
});

export default PlaceSearchModal;
