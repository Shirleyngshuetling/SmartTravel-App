/**
 * SearchModal - With Category Tabs and Date Picker
 * Logic:
 * - Houses: Requires a Check-in and Check-out date range.
 * - Food & Attractions: Requires only a single date selection.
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
import { useTranslation } from 'react-i18next';
import { useThemeColor } from '../utils/themeUtils';
import { usePlaces } from '../contexts/PlacesContext.js'; 
import { useApiClient } from '../utils/apiClient.js';     
import { useTripContext } from '../contexts/TripContext.js';


/**
 * This is for showing only a single suggeston row which is rendered i the dropdown. 
 * It should show the icon, primary name, and secondary description (i.e. city)
 */
const SuggestionCard = ({item, onSelect, theme}) => (
  <TouchableOpacity
    style ={styles.suggestionCard}
    onPress={() => onSelect(item)}
    activeOpacity={0.7}
    >
    
    {/* this will show a star icon for cache his (if the place has been viewed previously, pin for fresh results*/}
    <View style ={[
      styles.suggestionIcon, 
      { backgroundColor: item._fromCache ?  theme.primary + '22' : '#f0f0f0'}
    ]}>
      <Ionicons
        name={item._fromCache ? 'star' : 'location-outline'}
        size={16}
        color={item._fromCache ? theme.primary : '#999'}
        />
    </View>

    <View style={styles.suggestionText}>
      <Text style ={styles.suggestionMain} numberOfLines={1}>
        {item.name}{/*Place name*/}
      </Text>
      {/*Secondary name - city - only shown when it is present*/}
      {(item.city) ? ( 
        <Text style ={styles.suggestionSub} numberOfLines={1}>
          {[item.city, item.country].filter(Boolean).join(', ')}
        </Text> 
      ) : null}
    </View>
    <Ionicons name ="arrow-forward-outline" size = {16} color ="#ccc"/>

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
    { name: 'Parks', label: t('Park'),icon: 'leaf' },
    { name: 'Hotels', label: t('Hotels'), icon: 'bed' },
    { name: 'Arts', label: t('Arts'),icon: 'color-palette' },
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
    if(!query || query.trim().length <2) {
      loadRelevantSuggestions();
      return;
    }

    lastQueryRef.current = query;
    setIsFetchingSuggestions(true);

    const isCategorySearch = false;
    try {
      // should return array of place objects - searches for POI in the current city
      const results = await apiFetch(
        `/api/destination/search?query=${encodeURIComponent(query)}&city=${encodeURIComponent(currentCity)}`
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

      //This checks which ones are already in the cahce and they will need to be marked
      const enriched = mapped.map((item) => {
        const cached = getPlace(item.id);
        if(cached) return{...cached, ...item, _fromCache: true};
        return item;
      });

      cachePlaces(enriched); //write back into the cache (cache-first)

      setSuggestions(enriched);
      setShowSuggestions(enriched.length > 0);
    } catch (err) {
      console.warn('[PlaceSearchModal]: error!', err);
      loadRelevantSuggestions(); //if there is an error, then fall back to relevant suggestions
    } finally {
      setIsFetchingSuggestions(false);
    
    }
  }, [apiFetch, currentCity, getPlace, cachePlaces, loadRelevantSuggestions]);

  /**
   * This should use the debounce ref from early as it is wired to the TextInput's onChangeText.
   * It will then wait 300ms after the user stops typing before hitting the backend (no overwhelming)
   */
  const handleQueryChange = useCallback ((text) => {
    setSearchQuery(text);
    setSelectedPlace(null); //user is editing - clear confirmed selection from the search results

    if(debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      fetchAutocompleteSuggestions(text);
    }, 300);
  }, [fetchAutocompleteSuggestions]);

  /**
   * This is called when the user taps a suggestion card.
   */
  const handleSuggestionSelect = useCallback((item) => {
    setSearchQuery(item.name);
    setSelectedPlace(item);
    setShowSuggestions(false);
    Keyboard.dismiss();
  }, []);

/**
 * This shows the relevant suggestions immediately when the field is focused. 
 */
  const handleInputFocus = useCallback(() => {
    setInputFocused(true);
    if(!searchQuery) loadRelevantSuggestions();
    else setShowSuggestions(suggestions.length > 0);
  }, [searchQuery, suggestions, loadRelevantSuggestions]);


  const handleInputBlur = useCallback(() => {
    setInputFocused(false);
    // small delay so tap on suggestion registers before dropdown hides
    setTimeout(() => setShowSuggestions(false), 150);
  }, []);

  //cleans up debounce on unmount
  useEffect(() => () => {if (debounceRef.current) clearTimeout(debounceRef.current);
  }, []);

  

  /** Finalizes search and passes data to parent component */
  const handleSearch = async () => {
    try {
      const results = await apiFetch(`/api/destination/search?query=${encodeURIComponent(searchQuery)}&city=${encodeURIComponent(currentCity)}`);
  
      if (!results || results.length === 0) {
        setShowNoResults(true);
        return;
      }
  
      setShowNoResults(false);
  
      onSearch({
        category: selectedCategory,
        destination: currentCity,
        query: searchQuery,
        results, //  pass results to parent
      });
  
    } catch (err) {
      console.error('Search failed :( :', err);
      setShowNoResults(true);
    }
  };

  /** Resets all form fields to initial state */
  const handleReset = () => {
    setSearchQuery('');
    setShowNoResults(false);
    setSelectedCategory('Attractions');
    setSelectedPlace(null);
    setShowSuggestions(false);
  };

  /** Validation logic for the Search button enabled state */
  const isSearchValid = () => {
    return Boolean(searchQuery.trim());
  };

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
            <Ionicons name="close" size={28} color="#333"  />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{t('Plan your trip')}</Text>
          <TouchableOpacity onPress={handleReset} style={styles.iconButton}>
            <Text style={[styles.resetText, { color: theme.primary }]}>{t('Reset')}</Text>
          </TouchableOpacity>
        </View>

        {/* --- Category Tabs --- */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{height: 60}}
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

        <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
          {showNoResults ? (
            /* --- Empty Results State --- */
            <View style={styles.noResultsContainer}>
              <Ionicons name="search-outline" size={80} color="#ccc" />
              <Text style={styles.noResultsTitle}>{t('No results found')}</Text>
              <Text style={styles.noResultsSubtitle}>
                {t('We couldn\'t find anything that meets your search criteria')} {t(selectedCategory).toLowerCase()} {t('in')} "{searchQuery}" {t('for_your_selected_dates.')}{'\n'}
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
                <Ionicons name="search-outline" size={18} color={inputFocused ? theme.primary : '#aaa'} style={{ marginRight: 8 }} />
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

        {/* --- Sticky Footer Search Button --- */}
        <View style={styles.footer}>
          <TouchableOpacity
            style={[
              styles.searchButton,
              { backgroundColor: theme.primary },
              !isSearchValid() && styles.searchButtonDisabled
            ]}
            onPress={handleSearch}
            disabled={!isSearchValid()}
          >
            <Ionicons name="search" size={20} color="#fff" />
            <Text style={styles.searchButtonText}>Search</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

// Styles remain the same as your provided version
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 16,
    paddingTop: 50,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
  iconButton: { padding: 8, width: 60 },
  headerTitle: { fontSize: 20, fontWeight: '700', color: '#333' },
  resetText: { fontSize: 16, color: '#ae3cff', fontWeight: '600' },
  categoryContainer: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#f9f9f9',
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
    gap: 8,
    alignItems: 'center',   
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
  section: { marginTop: 24, marginBottom: 16 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 16 },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: '#333', marginLeft: 12 },
  input: {
    flex: 1,
    fontSize: 16,
    color: '#333',
    padding: 0,
  },
  subsectionTitle: { fontSize: 14, fontWeight: '600', color: '#666', marginTop: 8, marginBottom: 12 },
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
  dateDisplay: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#f5f5f5',
    padding: 16,
    borderRadius: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#e0e0e0',
  },
  dateBox: { flex: 1 },
  singleDateDisplay: {
    backgroundColor: '#f5f5f5',
    padding: 16,
    borderRadius: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#e0e0e0',
  },
  dateLabel: { fontSize: 12, color: '#666', marginBottom: 4 },
  dateValue: { fontSize: 16, fontWeight: '600', color: '#333' },
  calendar: { backgroundColor: '#fff', borderRadius: 12, padding: 12, borderWidth: 1, borderColor: '#e0e0e0' },
  weekDays: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginBottom: 12,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  weekDayText: { fontSize: 12, fontWeight: '600', color: '#999', width: 42, textAlign: 'center' },
  datesGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-around' },
  dateCell: { width: 42, paddingVertical: 8, paddingHorizontal: 4, marginVertical: 4, alignItems: 'center', borderRadius: 8, backgroundColor: '#fff' },
  dateCellSelected: { backgroundColor: '#ae3cff' },
  dateCellInRange: { backgroundColor: '#f0e6ff' },
  dayText: { fontSize: 9, color: '#999', marginBottom: 2 },
  dateText: { fontSize: 16, fontWeight: '600', color: '#333' },
  dateTextSelected: { color: '#fff' },
  monthText: { fontSize: 9, color: '#999', marginTop: 2 },
  guestRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#f0f0f0' },
  guestLabel: { fontSize: 16, fontWeight: '600', color: '#333' },
  counter: { flexDirection: 'row', alignItems: 'center', gap: 20 },
  counterButton: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: '#333', alignItems: 'center', justifyContent: 'center' },
  counterValue: { fontSize: 18, fontWeight: '600', color: '#333', minWidth: 30, textAlign: 'center' },
  footer: { padding: 20, paddingBottom: 30, borderTopWidth: 1, borderTopColor: '#eee' },
  searchButton: {
    backgroundColor: '#ae3cff',
    flexDirection: 'row',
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

  inputWrapper:        { position: 'relative', zIndex: 10 },
  inputRow:            { flexDirection: 'row', alignItems: 'center', backgroundColor: '#f5f5f5', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 14, borderWidth: 1, borderColor: '#e0e0e0' },
  suggestionsDropdown: { backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: '#e8e8e8', marginTop: 6, shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.10, shadowRadius: 12, elevation: 6, overflow: 'hidden' },
  suggestionsHeader:   { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingTop: 10, paddingBottom: 6, gap: 6 },
  suggestionsLabel:    { fontSize: 11, fontWeight: '600', color: '#aaa', textTransform: 'uppercase', letterSpacing: 0.5 },
  suggestionCard:      { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 14, borderTopWidth: 1, borderTopColor: '#f5f5f5', gap: 12 },
  suggestionIcon:      { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  suggestionText:      { flex: 1 },
  suggestionMain:      { fontSize: 15, fontWeight: '600', color: '#222' },
  suggestionSub:       { fontSize: 12, color: '#999', marginTop: 2 },
});

export default PlaceSearchModal;