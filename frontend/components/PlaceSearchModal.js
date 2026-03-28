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
import { usePlaces } from 'frontend/contexts/PlacesContext.js'; 
import { useApiClient } from 'frontend/utils/apiClient.js';     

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
        {item.name} {/*Place name*/}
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
  
  // UI State
  const [showNoResults, setShowNoResults] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState('Attractions');
  
  // Form State
  const [destination, setDestination] = useState('');
  const [selectedPlace, setSelectedPlace] = useState(null); // full place object chosen from dropdown
  const [checkIn, setCheckIn] = useState('');
  const [checkOut, setCheckOut] = useState('');
  const [selectedDate, setSelectedDate] = useState('');
  const [adults, setAdults] = useState(1);
  const [children, setChildren] = useState(0);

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
    { name: 'Houses', label: t('Houses'), icon: 'home' },
    { name: 'Food', label: t('Food'), icon: 'restaurant' },
    { name: 'Attractions', label: t('Attractions'), icon: 'compass' },
  ];

  // List of quick-select cities
  const popularCities = [
    t('London'), t('Nottingham'), t('Manchester'), t('Liverpool')
  ];

  /**
   * Generates an array of Date objects for the next 30 days
   * used to populate the horizontal scrollable calendar.
   */
  const generateCalendarDates = () => {
    const dates = [];
    const today = new Date();
    
    for (let i = 0; i < 30; i++) {
      const date = new Date(today);
      date.setDate(today.getDate() + i);
      dates.push(date);
    }
    
    return dates;
  };

  const calendarDates = generateCalendarDates();

  /** Standardizes date objects to YYYY-MM-DD strings for comparison */
  const formatDate = (date) => {
    return date.toISOString().split('T')[0];
  };

  /** Formats date objects into readable strings for the UI cells */
  const formatDisplayDate = (date) => {
    const days = [t('Sun'), t('Mon'), t('Tue'), t('Wed'), t('Thu'), t('Fri'), t('Sat')];
    const months = [
      t('Jan'), t('Feb'), t('Mar'), t('Apr'), t('May'), t('Jun'), 
      t('Jul'), t('Aug'), t('Sep'), t('Oct'), t('Nov'), t('Dec')
    ];
    return {
      day: days[date.getDay()],
      date: date.getDate(),
      month: months[date.getMonth()],
    };
  };

  /**
   * Main logic for date selection.
   * Handles range logic for 'Houses' and single-tap logic for others.
   */
  const handleDateSelect = (date) => {
    const dateStr = formatDate(date);
    
    if (selectedCategory === 'Houses') {
      // Range selection logic
      if (!checkIn || (checkIn && checkOut)) {
        // Reset and start new range selection
        setCheckIn(dateStr);
        setCheckOut('');
      } else if (checkIn && !checkOut) {
        // Finalize the range
        if (new Date(dateStr) > new Date(checkIn)) {
          setCheckOut(dateStr);
        } else {
          // If user selects a date before the check-in, make that the new check-in
          setCheckIn(dateStr);
          setCheckOut('');
        }
      }
    } else {
      // Single date selection for Food/Attractions
      setSelectedDate(dateStr);
    }
  };

  /** Determines if a date cell should show the 'in-between' highlight color */
  const isDateInRange = (date) => {
    if (selectedCategory !== 'Houses') return false;
    if (!checkIn || !checkOut) return false;
    
    const dateStr = formatDate(date);
    return dateStr >= checkIn && dateStr <= checkOut;
  };

  /** Determines if a date cell is a selected start or end point */
  const isDateSelected = (date) => {
    const dateStr = formatDate(date);
    
    if (selectedCategory === 'Houses') {
      return dateStr === checkIn || dateStr === checkOut;
    } else {
      return dateStr === selectedDate;
    }
  };

  /**
   * This is called on input focus (before the user types anything).
   * It should surface onto any places that are already in the PlacesContent cache
   * as 'relevant' suggestions (card should also show a star from above)
   */
  const loadRelevantSuggestions = useCallback(() => {
    //As no access to the cache map, for now using th epopular cities as lightweight mocks 
    //so the dropdown appears immediately. -> user types to refine.
    const mock = popularCities.map((city, i) => ({
      id: `popular-${i}`,
      name: city,
      _fromCache: true,  //<- true if using real cache hits
    }));
    setSuggestions(mock);
    setShowSuggestions(true);
  }, [popularCities]); 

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

    try {
      // should return array of place objects
      const results = await apiFetch(`/api/destination/search?query=${encodeURIComponent(query)}`);

      if (lastQueryRef.current !== query) { //should discard responses, if user types something else
        return;
      }

      const places = Array.isArray(results) ? results : (results?.results ?? []);

      //normalise each result into the shape SuggestionCard should expect...
      const mapped = places.map((place) => ({
        id:  String(place.id ?? place.place_id),
        place_id:   place.id ?? place.place_id,
        name:       place.name,
        city:       place.city,
        country:    place.country,
        category:   place.category,
        _fromCache: false,
        ...place, //preserves the original fields :)!
      }));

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
  }, [apiFetch, getPlace, cachePlaces, loadRelevantSuggestions]);

  /**
   * This should use the debounce ref from early as it is wired to the TextInput's onChangeText.
   * It will then wait 300ms after the user stops typing before hitting the backend (no overwhelming)
   */
  const handleDestinationChange = useCallback ((text) => {
    setDestination(text);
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
    setDestination(item.name);
    setSelectedPlace(item);
    setShowSuggestions(false);
    Keyboard.dismiss();
  }, []);

/**
 * This shows the relevant suggestions immediately when the field is focused. 
 */
  const handleInputFocus = useCallback(() => {
    setInputFocused(true);
    if(!destination) loadRelevantSuggestions();
    else setShowSuggestions(suggestions.length > 0);
  }, [destination, suggestions, loadRelevantSuggestions]);


  const handleInputBlur = useCallback(() => {
    setInputFocused(false);
    // small delay so tap on suggestion registers before dropdown hides
    setTimeout(() => setShowSuggestions(false), 150);
  }, []);

  //cleans up debounce on unmount
  useEffect(() => () => {if (debounceRef.current) clearTimeout(debounceRef.current);
  }, []);

  

  /** Finalizes search and passes data to parent component */
  const handleSearch = () => {
    // Note: showNoResults is toggled here for demonstration of the "Empty State" UI
    setShowNoResults(true); 
    
    const searchData = {
      category: selectedCategory,
      destination,
      adults,
      children,
    };

    if (selectedCategory === 'Houses') {
      searchData.dates = { checkIn, checkOut };
    } else {
      searchData.date = selectedDate;
    }

    onSearch(searchData);
  };

  /** Resets all form fields to initial state */
  const handleReset = () => {
    setDestination('');
    setCheckIn('');
    setCheckOut('');
    setSelectedDate('');
    setAdults(1);
    setChildren(0);
    setShowNoResults(false);
    setSelectedCategory('Attractions');
    setSelectedPlace(null);
    setShowSuggestions(false);
  };

  /** Validation logic for the Search button enabled state */
  const isSearchValid = () => {
    if (!destination) return false;
    
    if (selectedCategory === 'Houses') {
      return checkIn && checkOut;
    } else {
      return selectedDate !== '';
    }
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
            <Ionicons name="close" size={28} color="#333" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{t('Plan_your_trip')}</Text>
          <TouchableOpacity onPress={handleReset} style={styles.iconButton}>
            <Text style={[styles.resetText, { color: theme.primary }]}>{t('Reset')}</Text>
          </TouchableOpacity>
        </View>

        {/* --- Category Tabs --- */}
        <View style={styles.categoryContainer}>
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
                size={20}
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
        </View>

        <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
          {showNoResults ? (
            /* --- Empty Results State --- */
            <View style={styles.noResultsContainer}>
              <Ionicons name="search-outline" size={80} color="#ccc" />
              <Text style={styles.noResultsTitle}>{t('No_results_found')}</Text>
              <Text style={styles.noResultsSubtitle}>
                {t('We_couldnt_find_any')} {t(selectedCategory).toLowerCase()} {t('in')} "{destination}" {t('for_your_selected_dates.')}{'\n'}
                {t('Try_adjusting_your_search_criteria.')}
              </Text>
              <TouchableOpacity 
                style={[styles.retryButton, { backgroundColor: theme.bg, borderColor: theme.primary }]}
                onPress={() => setShowNoResults(false)}
              >
                <Text style={[styles.retryButtonText, { color: theme.primary }]}>{t('Edit_Search')}</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <>
          {/* --- Location Input --- */}
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Ionicons name="location" size={24} color={theme.primary} />
              <Text style={styles.sectionTitle}>{t('Where')}</Text>
            </View>
            
            <View style={styles.inputWrapper}>
          
            <View style={[styles.inputRow, inputFocused && { borderColor: theme.primary }]}>
              <Ionicons name="search-outline"  />
              <TextInput
                onChangeText={handleDestinationChange}  // <- triggers debounced fetch
                onFocus={handleInputFocus}              // <-shows relevant suggestions immediately
                onBlur={handleInputBlur}               // <-hides dropdown with delay
                
              />
              {isFetchingSuggestions && <ActivityIndicator />}  // ← spinner while loading
              {destination.length > 0 && <ClearButton />}
            </View>

            {/* the actual dropdown */}
            {showSuggestions && <SuggestionCard  />}
          </View>

            <Text style={styles.subsectionTitle}>{t('Popular_destinations')}</Text>
            <View style={styles.cityGrid}>
              {popularCities.map((city, index) => (
                <TouchableOpacity
                  key={index}
                  style={styles.cityButton}
                  onPress={() => setDestination(city)}
                >
                  <Text style={styles.cityText}>{city}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          {/* --- Date Selection Section --- */}
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Ionicons name="calendar" size={24} color={theme.primary} />
              <Text style={styles.sectionTitle}>
                {selectedCategory === 'Houses' ? t('Check_in_Check_out') : t('When')}
              </Text>
            </View>

            {/* Visual Feedback for Selected Dates */}
            {selectedCategory === 'Houses' ? (
              <View style={styles.dateDisplay}>
                <View style={styles.dateBox}>
                  <Text style={styles.dateLabel}>{t('Check_in')}</Text>
                  <Text style={styles.dateValue}>
                    {checkIn || t('Select_date')}
                  </Text>
                </View>
                <Ionicons name="arrow-forward" size={20} color="#999" />
                <View style={styles.dateBox}>
                  <Text style={styles.dateLabel}>{t('Check_out')}</Text>
                  <Text style={styles.dateValue}>
                    {checkOut || t('Select_date')}
                  </Text>
                </View>
              </View>
            ) : (
              <View style={styles.singleDateDisplay}>
                <Text style={styles.dateLabel}>{t('Selected_Date')}</Text>
                <Text style={styles.dateValue}>
                  {selectedDate || t('Select_a_date')}
                </Text>
              </View>
            )}

            {/* Horizontal Calendar Selection Grid */}
            <View style={styles.calendar}>
              <View style={styles.weekDays}>
                {[t('S'), t('M'), t('T'), t('W'), t('T'), t('F'), t('S')].map((day, index) => (
                  <Text key={index} style={styles.weekDayText}>{day}</Text>
                ))}
              </View>
              
              <View style={styles.datesGrid}>
                {calendarDates.map((date, index) => {
                  const display = formatDisplayDate(date);
                  const selected = isDateSelected(date);
                  const inRange = isDateInRange(date);
                  
                  return (
                    <TouchableOpacity
                      key={index}
                      style={[
                        styles.dateCell,
                        selected && styles.dateCellSelected,
                        selected && { backgroundColor: theme.primary },
                        inRange && !selected && styles.dateCellInRange,
                        inRange && !selected && { backgroundColor: theme.bg },
                      ]}
                      onPress={() => handleDateSelect(date)}
                    >
                      <Text style={styles.dayText}>{display.day}</Text>
                      <Text style={[
                        styles.dateText,
                        selected && styles.dateTextSelected,
                      ]}>
                        {display.date}
                      </Text>
                      <Text style={styles.monthText}>{display.month}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </View>

          {/* --- Guest Count Section --- */}
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Ionicons name="people" size={24} color={theme.primary} />
              <Text style={styles.sectionTitle}>{t('Who')}</Text>
            </View>

            {/* Adults Counter */}
            <View style={styles.guestRow}>
              <Text style={styles.guestLabel}>{t('Adults')}</Text>
              <View style={styles.counter}>
                <TouchableOpacity
                  style={styles.counterButton}
                  onPress={() => setAdults(Math.max(1, adults - 1))}
                >
                  <Ionicons name="remove" size={24} color="#333" />
                </TouchableOpacity>
                <Text style={styles.counterValue}>{adults}</Text>
                <TouchableOpacity
                  style={styles.counterButton}
                  onPress={() => setAdults(adults + 1)}
                >
                  <Ionicons name="add" size={24} color="#333" />
                </TouchableOpacity>
              </View>
            </View>

            {/* Children Counter */}
            <View style={styles.guestRow}>
              <Text style={styles.guestLabel}>{t('Children')}</Text>
              <View style={styles.counter}>
                <TouchableOpacity
                  style={styles.counterButton}
                  onPress={() => setChildren(Math.max(0, children - 1))}
                >
                  <Ionicons name="remove" size={24} color="#333" />
                </TouchableOpacity>
                <Text style={styles.counterValue}>{children}</Text>
                <TouchableOpacity
                  style={styles.counterButton}
                  onPress={() => setChildren(children + 1)}
                >
                  <Ionicons name="add" size={24} color="#333" />
                </TouchableOpacity>
              </View>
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
            <Text style={styles.searchButtonText}>
              {t('Search')} {t(selectedCategory)}
            </Text>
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
    paddingVertical: 16,
    backgroundColor: '#f9f9f9',
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
    gap: 8,
  },
  categoryTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#e0e0e0',
    gap: 6,
  },
  categoryTabActive: { backgroundColor: '#ae3cff', borderColor: '#ae3cff' },
  categoryText: { fontSize: 14, fontWeight: '600', color: '#666' },
  categoryTextActive: { color: '#fff' },
  content: { flex: 1, paddingHorizontal: 20 },
  section: { marginTop: 24, marginBottom: 16 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 16 },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: '#333', marginLeft: 12 },
  input: {
    backgroundColor: '#f5f5f5',
    borderRadius: 12,
    padding: 16,
    fontSize: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#e0e0e0',
    color: '#333',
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
});

export default PlaceSearchModal;