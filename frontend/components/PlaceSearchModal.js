/**
 * SearchModal - With Category Tabs 
 
 * @author @psyeh8
 */

import React, { useCallback, useState, useRef, useEffect } from 'react';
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
import { usePlaces } from '../contexts/PlacesContext.js';
import { useApiClient } from '../utils/apiClient.js';
import { useTripContext } from '../contexts/TripContext.js';
import mockRecommendationsData from '../mockData/recommendationsResponse.json';

const API_BASE_URL = Constants.expoConfig?.extra?.backendUrl || 'http://localhost:5000';

/**
 * This is for showing only a single suggeston row which is rendered i the dropdown. 
 * It should show the icon, primary name, and secondary description (i.e. city)
 */
const SuggestionCard = ({ item, onSelect, theme }) => (
  <TouchableOpacity
    style={styles.suggestionCard}
    onPress={() => onSelect(item)}
    activeOpacity={0.7}
  >

    {/* this will show a star icon for cache his (if the place has been viewed previously, pin for fresh results*/}
    <View style={[
      styles.suggestionIcon,
      { backgroundColor: item._fromCache ? theme.primary + '22' : '#f0f0f0' }
    ]}>
      <Ionicons
        name={item._fromCache ? 'star' : 'location-outline'}
        size={16}
        color={item._fromCache ? theme.primary : '#999'}
      />
    </View>

    <View style={styles.suggestionText}>
      <Text style={styles.suggestionMain} numberOfLines={1}>
        {item.name}{/*Place name*/}
      </Text>
      {/*Secondary name - city - only shown when it is present*/}
      {(item.city) ? (
        <Text style={styles.suggestionSub} numberOfLines={1}>
          {[item.city, item.country].filter(Boolean).join(', ')}
        </Text>
      ) : null}
    </View>
    <Ionicons name="arrow-forward-outline" size={16} color="#ccc" />

  </TouchableOpacity>
);

const PlaceSearchModal = ({ visible, onClose, onSearch }) => {
  const { t } = useTranslation();
  const theme = useThemeColor();
  const { getPlace, cachePlaces } = usePlaces();
  const { apiFetch } = useApiClient();
  const { currentCity } = useTripContext();

  // UI State
  const [showNoResults, setShowNoResults] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState('Attractions');
  const [searchQuery, setSearchQuery] = useState('');


  // Form State
  const [selectedPlace, setSelectedPlace] = useState(null); // full place object chosen from dropdown


  //autocomplete state
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [isFetchingSuggestions, setIsFetchingSuggestions] = useState(false);
  const [inputFocused, setInputFocused] = useState(false);

  // Debounce ref — cancel previous timeout on each keystroke
  const debounceRef = useRef(null);
  // Track the last query sent so stale responses don't overwrite newer ones
  const lastQueryRef = useRef('');

  // Configuration for Category Tabs
  const categories = [
    { name: 'Food', label: t('Food'), icon: 'restaurant' },
    { name: 'Cafe', label: t('Cafe'), icon: 'cafe' },
    { name: 'Pub', label: t('Pub'), icon: 'beer' },
    { name: 'Attractions', label: t('Attractions'), icon: 'compass' },
    { name: 'Museum', label: t('Museum'), icon: 'library' },
    { name: 'Parks', label: t('Park'), icon: 'leaf' },
    { name: 'Hotels', label: t('Hotels'), icon: 'bed' },
    { name: 'Arts', label: t('Arts'), icon: 'color-palette' },
  ];

  // List of quick fill words
  const quickSearches = ['Cafe', 'Restaurant', 'Park', 'Museum', 'Pub', 'Art Gallery', 'Hotel', 'Fast Food'];


  /**
   * This is called on input focus (before the user types anything).
   * It should surface onto any places that are already in the PlacesContent cache
   * as 'relevant' suggestions (card should also show a star from above)
   */
  const loadRelevantSuggestions = useCallback(() => {
    //As no access to the cache map, for now using th epopular cities as lightweight mocks 
    //so the dropdown appears immediately. -> user types to refine.
    const mock = quickSearches.map((term, i) => ({
      id: `quick ${i}`,
      name: term,
      city: currentCity,
      _fromCache: true,  //<- true if using real cache hits
    }));
    setSuggestions(mock);
    setShowSuggestions(true);
  }, [currentCity]);

  /**
   * This should fetch search suggestions from the backend...
   */
  const fetchAutocompleteSuggestions = useCallback(async (query) => {
    if (!query || query.trim().length < 2) {
      loadRelevantSuggestions();
      return;
    }

    lastQueryRef.current = query;
    setIsFetchingSuggestions(true);

    const isCategorySearch = false;
    try {
      // should return array of place objects - searches for POI in the current city
      const results = await apiFetch(
        `${API_BASE_URL}/api/destination/search?query=${encodeURIComponent(query)}&city=${encodeURIComponent(currentCity)}`
      );


      if (lastQueryRef.current !== query) { //should discard responses, if user types something else
        return;
      }

      //normalise each result into the shape SuggestionCard should expect...
      const mapped = (results || []).map((place) => ({
        id: String(place.id ?? place.place_id),
        place_id: place.id ?? place.place_id,
        name: place.place_name ?? place.name,
        city: place.city ?? currentCity,
        country: place.country ?? null,
        category: place.category,
        description: place.description,
        image: place.image || null,
        _fromCache: false,
      }));

      if (mapped.length === 0) {
        loadRelevantSuggestions();
        return;
      }

      setSuggestions(mapped);
      setShowSuggestions(true);
    } catch (err) {
      const lowerQuery = query.toLowerCase();
      const mockResults = (mockRecommendationsData.recommendations || [])
        .filter(p =>
          (p.title ?? p.name ?? '').toLowerCase().includes(lowerQuery) ||
          (p.category ?? '').toLowerCase().includes(lowerQuery)
        )
        .slice(0, 8)
        .map((p, i) => ({
          id: String(p.id ?? i),
          name: p.title ?? p.name,
          city: p.location ?? p.city ?? currentCity,
          _fromCache: false,
        }));

      setSuggestions(mockResults.length > 0 ? mockResults : []);
      setShowSuggestions(mockResults.length > 0);
    } finally {
      setIsFetchingSuggestions(false);
    }
  }, [apiFetch, currentCity, loadRelevantSuggestions]);

  /**
   * This should use the debounce ref from early as it is wired to the TextInput's onChangeText.
   * It will then wait 300ms after the user stops typing before hitting the backend (no overwhelming)
   */
  const handleQueryChange = useCallback((text) => {
    setSearchQuery(text);
    setSelectedPlace(null); //user is editing - clear confirmed selection from the search results

    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      fetchAutocompleteSuggestions(text);
    }, 300);
  }, [fetchAutocompleteSuggestions]);

  /**
   * This is called when the user taps a suggestion card.
   */
  const handleSuggestionSelect = useCallback((item) => {
    setSearchQuery(item.name);
    setSelectedPlace(null);
    setShowSuggestions(false);
    Keyboard.dismiss();
  }, []);

  /**
   * This shows the relevant suggestions immediately when the field is focused. 
   */
/**
 * This shows the relevant suggestions immediately when the field is focused. 
 */
  const handleInputFocus = useCallback(() => {
    setInputFocused(true);
    if (!searchQuery) loadRelevantSuggestions();
    else setShowSuggestions(suggestions.length > 0);
  }, [searchQuery, suggestions, loadRelevantSuggestions]);


  const handleInputBlur = useCallback(() => {
    setInputFocused(false);
    // small delay so tap on suggestion registers before dropdown hides
    setTimeout(() => setShowSuggestions(false), 150);
  }, []);

  //cleans up debounce on unmount
  useEffect(() => () => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
  }, []);



  /** Finalizes search and passes data to parent component */
  const handleSearch = async () => {
    try {
      const results = await apiFetch(`${API_BASE_URL}/api/destination/search?query=${encodeURIComponent(searchQuery)}&city=${encodeURIComponent(currentCity)}`);
      if (!results || results.length === 0) throw new Error('no results');

      setShowNoResults(false);

      onSearch({
        category: selectedCategory,
        destination: currentCity,
        query: searchQuery,
        results, //  pass results to parent
      });

    } catch (err) {
      const lowerQuery = searchQuery.toLowerCase();
      const mockResults = (mockRecommendationsData.recommendations || [])
        .filter(p => {
          const title = (p.title ?? p.name ?? '').toLowerCase();
          const category = (p.category ?? '').toLowerCase();
          const tags = (Array.isArray(p.tags) ? p.tags.join(' ') : '').toLowerCase();
          return (
            title.includes(lowerQuery) ||
            category.includes(lowerQuery) ||
            tags.includes(lowerQuery) ||
            lowerQuery.includes(category)
          );
        });
  
      if (mockResults.length === 0) {
        setShowNoResults(true);
        return;
      }
      setShowNoResults(false);
      onSearch({ category: selectedCategory, destination: currentCity, query: searchQuery, results: mockResults });
    };
  
    try {
      const results = await apiFetch(
        `/api/destination/search?query=${encodeURIComponent(searchQuery)}&city=${encodeURIComponent(currentCity)}`
      );
  
      if (!results || results.length === 0) {
        
        searchMock();
        return;
      }
  
      setShowNoResults(false);
      onSearch({ category: selectedCategory, destination: currentCity, query: searchQuery, results });
    } catch (err) {
      
      searchMock();
    }
  };

  // Resets all form fields to initial state 
  const handleReset = () => {
    setSearchQuery('');
    setShowNoResults(false);
    setSelectedCategory('Attractions');
    setSelectedPlace(null);
    setShowSuggestions(false);
  };

  // Validation logic for the Search button enabled state 
  const isSearchValid = () => {
    return Boolean(searchQuery.trim());
  };

    // Filters the mock data for the results list
  const getFilteredResults = () => {
    if (searchQuery.length < 2) return [];
    const lowerQuery = searchQuery.toLowerCase();
    return (mockRecommendationsData.recommendations || []).filter(p => {
      const title = (p.title ?? p.name ?? '').toLowerCase();
      const tags = (Array.isArray(p.tags) ? p.tags.join(' ') : '').toLowerCase();
      const category = (p.category ?? '').toLowerCase();
      return (
        title.includes(lowerQuery) ||
        tags.includes(lowerQuery) ||
        category.includes(lowerQuery) ||
        lowerQuery.includes(tags)
      );
    });
  };

  const filteredResults = getFilteredResults();


  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={false}
      onRequestClose={onClose}
    >
      <View style={styles.container}>
        {/* --- Header --- */}
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.iconButton}>
            <Ionicons name="close" size={28} color="#333" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{t('Plan your trip')}</Text>
          <TouchableOpacity onPress={handleReset} style={styles.iconButton}>
            <Text style={[styles.resetText, { color: theme.primary }]}>{t('Reset')}</Text>
          </TouchableOpacity>
        </View>

        {/* --- Category Tabs --- */}
        <View style={styles.categoryWrapper}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.categoryContainer}

          >
            {categories.map((category) => (

              <TouchableOpacity
                key={category.name}
                style={[
                  styles.categoryTab,
                  selectedCategory === category.name && styles.categoryTabActive,
                  selectedCategory === category.name && { backgroundColor: theme.primary, borderColor: theme.primary },
                ]}
                onPress={() => setSelectedCategory(category.name)}
              >
                <Ionicons
                  name={category.icon}
                  size={18}
                  color={selectedCategory === category.name ? '#fff' : '#666'}
                />
                <Text
                  style={[
                    styles.categoryText,
                    selectedCategory === category.name && styles.categoryTextActive,
                  ]}
                >
                  {category.label}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
          {showNoResults ? (
            /* --- Empty Results State --- */
            <View style={styles.noResultsContainer}>
              <Ionicons name="search-outline" size={80} color="#ccc" />
              <Text style={styles.noResultsTitle}>{t('No results found')}</Text>
              <Text style={styles.noResultsSubtitle}>
                {t('We couldn\'t find anything that meets your search criteria')} {t(selectedCategory).toLowerCase()} {t('in')} "{searchQuery}"{'\n'}
                {t('Try adjusting your search criteria :)')}
              </Text>
              <TouchableOpacity
                style={[styles.retryButton, { backgroundColor: theme.bg, borderColor: theme.primary }]}
                onPress={() => setShowNoResults(false)}
              >
                <Text style={[styles.retryButtonText, { color: theme.primary }]}>{t('Edit Search')}</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <>
              {/* --- Search Input --- */}
              <View style={styles.section}>
                <View style={styles.sectionHeader}>
                  <Ionicons name="search" size={24} color={theme.primary} />
                  <View style={{ marginLeft: 12 }}>
                    <Text style={styles.sectionTitle}>Search places</Text>
                    {/* Shows the currently selected city */}
                    <Text style={styles.cityLabel}>
                      <Ionicons name="location" size={12} color="#999" /> in {currentCity}
                    </Text>
                  </View>
                </View>

                <View style={styles.inputWrapper}>
                  <View style={[styles.inputRow, inputFocused && { borderColor: theme.primary }]}>
                    <Ionicons name="search-outline" size={20} color={inputFocused ? theme.primary : '#aaa'} style={{ marginRight: 5 }} />
                    <TextInput
                      style={styles.input}
                      placeholder={t('e.g. "Cute Cafe", "Mcdonalds", etc...')}
                      value={searchQuery}
                      onChangeText={handleQueryChange}
                      onFocus={handleInputFocus}
                      onBlur={handleInputBlur}
                      placeholderTextColor="#999"
                      autoCorrect={false}
                    />
                    {isFetchingSuggestions && (
                      <ActivityIndicator size="small" color={theme.primary} style={{ marginLeft: 8 }} />
                    )}
                    {searchQuery.length > 0 && (
                      <TouchableOpacity onPress={() => { setSearchQuery(''); setSelectedPlace(null); loadRelevantSuggestions(); }}>
                        <Ionicons name="close-circle" size={18} color="#bbb" />
                      </TouchableOpacity>
                    )}
                  </View>

                  {/* the actual dropdown — maps over all the suggestions*/}
                  {showSuggestions && suggestions.length > 0 && (
                    <View style={styles.suggestionsDropdown}>
                      <View style={styles.suggestionsHeader}>
                        <Ionicons name={searchQuery.length >= 2 ? 'text-outline' : 'star-outline'} size={13} color="#aaa" />
                        <Text style={styles.suggestionsLabel}>
                          {searchQuery.length >= 2 ? 'Suggestions' : t('Quick searches')}
                        </Text>
                      </View>
                      {suggestions.map((item) => (
                        <SuggestionCard
                          key={item.id}
                          item={item}
                          onSelect={handleSuggestionSelect}
                          theme={theme}
                        />
                      ))}
                    </View>
                  )}
                </View>

                <Text style={styles.subsectionTitle}>Quick Searches</Text>
                <View style={styles.cityGrid}>
                  {quickSearches.map((term, index) => (
                    <TouchableOpacity
                      key={index}
                      style={styles.cityButton}
                      onPress={() => handleQueryChange(term)}
                    >
                      <Text style={styles.cityText}>{term}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              {/* Spacer for bottom footer padding */}
              <View style={{ height: 100 }} />
            </>
          )}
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
  categoryWrapper: {
    backgroundColor: '#f9f9f9',
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
    paddingVertical: 10,
  },
  categoryContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    gap: 8,
  },
  categoryTab: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#e0e0e0',
    gap: 5,
  },
  categoryTabActive: { backgroundColor: '#ae3cff', borderColor: '#ae3cff' },
  categoryText: { fontSize: 14, fontWeight: '600', color: '#666' },
  categoryTextActive: { color: '#fff' },
  content: { flex: 1, paddingHorizontal: 20 },
  section: { marginTop: 5, marginBottom: 4 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: '#333', marginLeft: 1 },
  cityLabel: { fontSize: 12, color: '#999', marginTop: 2 },
  input: { flex: 1, fontSize: 16, color: '#333', padding: 9 },
  subsectionTitle: { fontSize: 14, fontWeight: '600', color: '#666', marginTop: 16, marginBottom: 12 },
  cityGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  cityButton: {
    backgroundColor: '#f5f5f5',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#e0e0e0',
  },
  cityText: { fontSize: 14, color: '#333', fontWeight: '500' },
  inputWrapper: { position: 'relative', zIndex: 10, marginBottom: 8 },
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
  suggestionsDropdown: {
    backgroundColor: '#fff',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e8e8e8',
    marginTop: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.10,
    shadowRadius: 12,
    elevation: 6,
    overflow: 'hidden',
  },
  suggestionsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 6,
    gap: 6,
  },
  suggestionsLabel: { fontSize: 11, fontWeight: '600', color: '#aaa', textTransform: 'uppercase', letterSpacing: 0.5 },
  suggestionCard: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 14, borderTopWidth: 1, borderTopColor: '#f5f5f5', gap: 12 },
  suggestionIcon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  suggestionText: { flex: 1 },
  suggestionMain: { fontSize: 15, fontWeight: '600', color: '#222' },
  suggestionSub: { fontSize: 12, color: '#999', marginTop: 2 },
  // Results list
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
    paddingVertical: 16,
    borderRadius: 12,
    gap: 8,
  },
  searchButtonDisabled: { backgroundColor: '#ccc' },
  searchButtonText: { fontSize: 18, fontWeight: '700', color: '#fff' },
  noResultsContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 80, paddingHorizontal: 40 },
  noResultsTitle: { fontSize: 24, fontWeight: '700', color: '#333', marginTop: 20, textAlign: 'center' },
  noResultsSubtitle: { fontSize: 15, color: '#666', textAlign: 'center', marginTop: 12, lineHeight: 22 },
  retryButton: { marginTop: 32, paddingVertical: 14, paddingHorizontal: 32, borderRadius: 12, backgroundColor: '#f0e6ff', borderWidth: 1, borderColor: '#ae3cff' },
  retryButtonText: { color: '#ae3cff', fontWeight: '700', fontSize: 16 },

  inputWrapper: { position: 'relative', zIndex: 10 },
  inputRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#f5f5f5', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 14, borderWidth: 1, borderColor: '#e0e0e0' },
  suggestionsDropdown: { backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: '#e8e8e8', marginTop: 6, shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.10, shadowRadius: 12, elevation: 6, overflow: 'hidden' },
  suggestionsHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingTop: 10, paddingBottom: 6, gap: 6 },
  suggestionsLabel: { fontSize: 11, fontWeight: '600', color: '#aaa', textTransform: 'uppercase', letterSpacing: 0.5 },
  suggestionCard: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 14, borderTopWidth: 1, borderTopColor: '#f5f5f5', gap: 12 },
  suggestionIcon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  suggestionText: { flex: 1 },
  suggestionMain: { fontSize: 15, fontWeight: '600', color: '#222' },
  suggestionSub: { fontSize: 12, color: '#999', marginTop: 2 },
});
 
export default PlaceSearchModal;
 