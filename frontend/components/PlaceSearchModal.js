/**
 * Search modal for city-scoped POI lookup.
 * Search supports name, category, tag, and cuisine in the user's active city.
 * @author @psyeh8 and @hfysn7
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  Modal,
  Pressable,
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useThemeColor } from '../utils/themeUtils';
import { useApiClient } from '../utils/apiClient.js';
import { useTripContext } from '../contexts/TripContext.js';

const API_BASE_URL = Constants.expoConfig?.extra?.backendUrl || 'http://10.249.94.128:5000';

const parsePointGeometry = (geom) => {
  if (!geom) return null;

  if (typeof geom === 'string') {
    const match = geom.match(/POINT\s*\(([-+]?\d*\.?\d+)\s+([-+]?\d*\.?\d+)\)/i);
    if (match) {
      const lon = Number(match[1]);
      const lat = Number(match[2]);
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        return { lat, lon };
      }
    }
  }

  if (typeof geom === 'object') {
    const lat = Number(geom.lat ?? geom.latitude ?? geom.y);
    const lon = Number(geom.lon ?? geom.longitude ?? geom.x);
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      return { lat, lon };
    }

    if (Array.isArray(geom.coordinates) && geom.coordinates.length >= 2) {
      const arrayLon = Number(geom.coordinates[0]);
      const arrayLat = Number(geom.coordinates[1]);
      if (Number.isFinite(arrayLat) && Number.isFinite(arrayLon)) {
        return { lat: arrayLat, lon: arrayLon };
      }
    }
  }

  return null;
};

const getPoiCoordinates = (place) => {
  const lat = Number(place?.lat ?? place?.latitude);
  const lon = Number(place?.lon ?? place?.longitude);
  if (Number.isFinite(lat) && Number.isFinite(lon)) {
    return { lat, lon };
  }

  return parsePointGeometry(place?.geom);
};

// ─── Quick-search chip data ───────────────────────────────────────────────────

const QUICK_CATEGORIES = [
  { label: 'Tourism',  icon: 'airplane-outline' },
  { label: 'Historic', icon: 'library-outline' },
  { label: 'Leisure',  icon: 'leaf-outline' },
  { label: 'Amenity',  icon: 'cafe-outline' },
  { label: 'Shop',     icon: 'bag-handle-outline' },
];

const QUICK_TAGS = [
  { label: 'Museum',     icon: 'business-outline' },
  { label: 'Restaurant', icon: 'restaurant-outline' },
  { label: 'Cafe',       icon: 'cafe-outline' },
  { label: 'Park',       icon: 'leaf-outline' },
  { label: 'Castle',     icon: 'home-outline' },
  { label: 'Hotel',      icon: 'bed-outline' },
  { label: 'Bar',        icon: 'wine-outline' },
  { label: 'Pub',        icon: 'beer-outline' },
  { label: 'Theatre',    icon: 'film-outline' },
  { label: 'Cinema',     icon: 'videocam-outline' },
  { label: 'Library',    icon: 'book-outline' },
  { label: 'Gallery',    icon: 'image-outline' },
  { label: 'Church',     icon: 'location-outline' },
  { label: 'Garden',     icon: 'flower-outline' },
];

const QUICK_CUISINES = [
  { label: 'Italian',     icon: 'pizza-outline' },
  { label: 'Chinese',     icon: 'globe-outline' },
  { label: 'Indian',      icon: 'flame-outline' },
  { label: 'French',      icon: 'ribbon-outline' },
  { label: 'Japanese',    icon: 'fish-outline' },
  { label: 'American',    icon: 'fast-food-outline' },
  { label: 'Thai',        icon: 'flower-outline' },
  { label: 'Greek',       icon: 'sunny-outline' },
  { label: 'Pizza',       icon: 'pizza-outline' },
  { label: 'Burger',      icon: 'fast-food-outline' },
  { label: 'Breakfast',   icon: 'sunny-outline' },
  { label: 'Coffee Shop', icon: 'cafe-outline' },
];

const QUICK_SECTIONS = [
  {
    key: 'categories',
    title: 'Categories',
    icon: 'grid-outline',
    accent: '#2f6eed9a',
    chips: QUICK_CATEGORIES,
  },
  {
    key: 'popular-tags',
    title: 'Popular tags',
    icon: 'pricetags-outline',
    accent: '#0f766dab',
    chips: QUICK_TAGS,
  },
  {
    key: 'cuisines',
    title: 'Cuisines',
    icon: 'restaurant-outline',
    accent: '#b45309b4',
    chips: QUICK_CUISINES,
  },
];

const QuickChip = ({ label, icon, onPress, color = '#2f6fed' }) => (
  <TouchableOpacity
    style={styles.chip}
    onPress={() => onPress(label)}
    activeOpacity={0.85}
  >
    <View style={[styles.chipIconWrap, { backgroundColor: `${color}16` }]}>
      <Ionicons name={icon} size={13} color={color} />
    </View>
    <Text style={styles.chipLabel}>{label}</Text>
  </TouchableOpacity>
);

const QuickSearchSection = ({ onChipPress }) => (
  <View style={styles.quickSection}>
    {QUICK_SECTIONS.map((section) => (
      <View key={section.key} style={styles.quickRow}>
        <View style={styles.quickRowHeader}>
          <View style={styles.quickRowTitleWrap}>
            <View style={[styles.quickRowIconWrap, { backgroundColor: `${section.accent}14` }]}>
              <Ionicons name={section.icon} size={13} color={section.accent} />
            </View>
            <Text style={styles.quickRowLabel}>{section.title}</Text>
          </View>
          <View style={styles.quickRowCountPill}>
            <Text style={[styles.quickRowCount, { color: section.accent }]}>{section.chips.length}</Text>
          </View>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipScroll}>
          {section.chips.map((item) => (
            <QuickChip
              key={`${section.key}-${item.label}`}
              label={item.label}
              icon={item.icon}
              onPress={onChipPress}
              color={section.accent}
            />
          ))}
        </ScrollView>
      </View>
    ))}
  </View>
);

const PlaceSearchModal = ({ visible, onClose, onSearch, onSearchSubmit, onClearSearchMode }) => {
  const { t } = useTranslation();
  const theme = useThemeColor();
  const { apiFetch } = useApiClient();
  const { currentCity } = useTripContext();
  const insets = useSafeAreaInsets();

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [isFetching, setIsFetching] = useState(false);
  const [inputFocused, setInputFocused] = useState(false);
  const [showNoResults, setShowNoResults] = useState(false);

  const debounceRef = useRef(null);
  const lastQueryRef = useRef('');
  const inputRef = useRef(null);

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

        const mapped = (results || []).map((place) => {
          const coords = getPoiCoordinates(place);

          return {
            id: String(place.id ?? place.place_id),
            name: place.place_name ?? place.name,
            city: place.city ?? currentCity,
            category: place.category ?? '',
            tags: Array.isArray(place.tags) ? place.tags : [],
            image: place.image ?? null,
            rating: place.rating ?? null,
            lat: coords?.lat ?? null,
            lon: coords?.lon ?? null,
            geom: place.geom ?? null,
          };
        });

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

  const handleChipPress = useCallback(
    (label) => {
      setSearchQuery(label);
      setShowNoResults(false);
      inputRef.current?.focus();
      if (debounceRef.current) clearTimeout(debounceRef.current);
      fetchSearchResults(label);
    },
    [fetchSearchResults],
  );

  const handleReset = () => {
    setSearchQuery('');
    setSearchResults([]);
    setShowNoResults(false);
    onClearSearchMode?.();
  };

  const handleSelectResult = (place) => {
    Keyboard.dismiss();
    const index = searchResults.findIndex((p) => String(p.id) === String(place.id));
    const queryForBar = searchQuery.trim() || place.name;

    if (onSearchSubmit) {
      onSearchSubmit(queryForBar, searchResults, index >= 0 ? index : 0);
    } else if (onSearch) {
      // Fallback path for legacy callers.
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
    }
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

  useEffect(() => {
    if (!visible) return undefined;

    // Delay focus slightly so keyboard opens after modal animation settles.
    const focusTimer = setTimeout(() => {
      inputRef.current?.focus();
    }, 180);

    return () => clearTimeout(focusTimer);
  }, [visible]);

  const noResultsText = !currentCity
    ? t('No active city selected. Please select a city first.')
    : `No places found for "${searchQuery}" in ${currentCity}`;

  const canReset = searchQuery.length > 0 || searchResults.length > 0;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={false}
      onRequestClose={onClose}
    >
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <View style={styles.headerSide}>
            <TouchableOpacity onPress={onClose} style={styles.closeButton} activeOpacity={0.75}>
              <Ionicons name="close" size={24} color="#334155" />
            </TouchableOpacity>
          </View>

          <Text style={styles.headerTitle}>{t('Plan your trip')}</Text>

          <View style={[styles.headerSide, styles.headerSideRight]}>
            <TouchableOpacity
              onPress={handleReset}
              style={[styles.resetButton, !canReset && styles.resetButtonDisabled]}
              activeOpacity={0.85}
              disabled={!canReset}
            >
              <Ionicons
                name="refresh-outline"
                size={14}
                color={canReset ? theme.primary : '#9ca3af'}
              />
              <Text style={[styles.resetText, { color: canReset ? theme.primary : '#9ca3af' }]}>
                {t('Reset')}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        <ScrollView
          style={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="always"
        >
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionHeaderText}>
                <Text style={styles.sectionTitle}>Search places in {currentCity || '-'}</Text>
              </View>
            </View>

            <View style={styles.inputWrapper}>
              <Pressable
                onPress={() => inputRef.current?.focus()}
                style={[
                  styles.inputRow,
                  inputFocused && styles.inputRowFocused,
                  inputFocused,
                ]}
              >
                <Ionicons
                  name="search-outline"
                  size={20}
                  color='#aaa'
                  style={styles.searchIcon}
                />
                <TextInput
                  ref={inputRef}
                  style={styles.input}
                  placeholder={t('Name, category, tag, or cuisine…')}
                  value={searchQuery}
                  onChangeText={handleQueryChange}
                  onFocus={() => setInputFocused(true)}
                  onBlur={() => setInputFocused(false)}
                  placeholderTextColor="#999"
                  autoCorrect={false}
                  autoFocus
                  showSoftInputOnFocus
                  returnKeyType="search"
                  onSubmitEditing={() => {
                    const q = searchQuery.trim();
                    if (q.length >= 2 && searchResults.length > 0) {
                      Keyboard.dismiss();
                      onSearchSubmit?.(q, searchResults);
                      onClose();
                    }
                  }}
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
                      onClearSearchMode?.();
                    }}
                  >
                    <Ionicons name="close-circle" size={18} color="#bbb" />
                  </TouchableOpacity>
                )}
              </Pressable>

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

            </View>
          </View>

          {searchQuery.trim().length < 2 && (
            <>
              <View style={styles.divider} />
              <View style={styles.quickSearchHeader}>
                <Ionicons name="flash-outline" size={14} color="#888" />
                <Text style={styles.quickSearchTitle}>Quick search</Text>
              </View>
              <QuickSearchSection onChipPress={handleChipPress} />
            </>
          )}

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
    paddingHorizontal: 20,
    paddingVertical: 10,
    paddingTop: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#e8edf3',
  },
  headerSide: {
    width: 96,
    justifyContent: 'center',
  },
  headerSideRight: {
    alignItems: 'flex-end',
  },
  closeButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f7f9fc',
    borderWidth: 1,
    borderColor: '#e5eaf2',
  },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 19, fontWeight: '700', color: '#1f2937' },
  resetButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#d8e1f0',
    backgroundColor: '#f6f8fc',
  },
  resetButtonDisabled: {
    borderColor: '#e5e7eb',
    backgroundColor: '#f7f7f8',
  },
  resetText: { fontSize: 13, fontWeight: '700' },
  content: { flex: 1, paddingHorizontal: 20 },
  section: { marginTop: 5, marginBottom: 4 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 20, marginTop: 20},
  sectionHeaderText: { marginLeft: 12 },
  sectionTitle: { fontSize: 18, fontWeight: '600', color: '#333', marginLeft: 1 },
  cityLabel: { fontSize: 12, color: '#999', marginTop: 2 },
  inputWrapper: { position: 'relative', zIndex: 10 },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f8f9fb',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: '#e1e8f1',
  },
  inputRowFocused: {
    backgroundColor: '#fff',
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 2,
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
  divider: {
    height: 1,
    backgroundColor: '#e7edf4',
    marginVertical: 18,
    marginHorizontal: 2,
  },
  quickSearchHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
  },
  quickSearchIconBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#eef3fb',
  },
  quickSearchTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#556274',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  quickSection: { gap: 12 },
  quickRow: {
    gap: 10,
    borderWidth: 1,
    borderColor: '#e4ebf4',
    borderRadius: 14,
    backgroundColor: '#f9fbff',
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  quickRowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  quickRowTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  quickRowIconWrap: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickRowLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#334155',
    letterSpacing: 0.1,
  },
  quickRowCountPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: '#edf2f9',
  },
  quickRowCount: {
    fontSize: 11,
    fontWeight: '700',
  },
  chipScroll: { paddingVertical: 2, paddingRight: 8, gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 8,
    paddingRight: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#dbe5f1',
    backgroundColor: '#fff',
    gap: 7,
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 2,
    elevation: 1,
  },
  chipIconWrap: {
    width: 21,
    height: 21,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipLabel: { fontSize: 12, fontWeight: '600', color: '#334155' },
  bottomSpacing: { height: 50 },
});

export default PlaceSearchModal;
