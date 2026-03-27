import React, { useState } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  ImageBackground, 
  TouchableOpacity, 
  TextInput, 
  ScrollView, 
  Dimensions, 
  Platform 
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';

// Context & I18n Imports
import { useTripContext } from '../contexts/TripContext';
import { useTranslation } from 'react-i18next';
import CITIES from '../utils/cities';

const { width } = Dimensions.get('window');

const DestinationSelectionScreen = ({ navigation }) => {
  const { t } = useTranslation();
  
  // State Management
  const [selectedCity, setSelectedCity] = useState(null);
  const [selectedPlanId, setSelectedPlanId] = useState(null);
  const [searchText, setSearchText] = useState('');

  // 1. Get theme and plan actions from Context
  const { savedPlans, switchToPlan, selectCity, theme } = useTripContext();

  // City icon mapping
  const cityIcons = {
    Nottingham: 'leaf-outline',
    London: 'business',
    Manchester: 'football',
    Birmingham: 'people',
    Edinburgh: 'color-palette-outline',
    Bristol: 'boat',
    Glasgow: 'pint',
    Liverpool: 'musical-notes',
    Leeds: 'trail-sign',
    Cardiff: 'flag',
  };

  const popularDestinations = CITIES.map((city) => ({
    name: t(city.key),
    canonicalName: city.name,
    icon: cityIcons[city.name] || 'location',
  }));

  const filteredDestinations = searchText.trim()
    ? popularDestinations.filter((dest) =>
        dest.name.toLowerCase().includes(searchText.trim().toLowerCase()) ||
        dest.canonicalName.toLowerCase().includes(searchText.trim().toLowerCase())
      )
    : popularDestinations;

  const handleSelectCity = (city) => {
    setSelectedCity(city);
    setSelectedPlanId(null);
  };

  const handleSelectPlan = (planId, planCity) => {
    setSelectedPlanId(planId);
    setSelectedCity(planCity);
  };

  const handleContinue = () => {
    if (selectedPlanId) {
      // Switch to existing plan
      switchToPlan(selectedPlanId);
      navigation.reset({
        index: 0,
        routes: [{ name: 'Explore' }],
      });
    } else if (selectedCity) {
      // Start new plan creation
      selectCity(selectedCity);
      navigation.navigate('NamePage', { selectedCity: selectedCity });
    }
  };

  return (
    <ImageBackground 
      source={require('../appPhoto/V1_background.png')} 
      style={[styles.background, isDark && { backgroundColor: '#121212' }]} 
      imageStyle={{ 
        resizeMode: 'cover', 
        opacity: isDark ? 0.5 : 1, // Lower opacity in dark mode for better contrast
        transform: [{ scale: 1.2 }, { translateY: 15 }, { translateX: 6 }] 
      }}
    >
      <SafeAreaView edges={['top']} style={styles.safeArea}>
        
        {/* Header - Text colors adapt to theme */}
        <View style={styles.header}>
          <Text style={[styles.headerTitle, { color: isDark ? '#fff' : '#000' }]}>
            {t('Ready_to_start_a_new_travel')}
          </Text>
          <Text style={[styles.headerSubtitle, { color: isDark ? '#ccc' : '#333' }]}>
            {t('Where_do_you_want_to_visit_this_time')}
          </Text>
        </View>

        {/* Main Sheet Container */}
        <View style={[styles.sheetContainer, { backgroundColor: themeColors.background.primary }]}>
          
          {/* Search Bar */}
          <View style={styles.searchContainer}>
             <View style={[
               styles.searchBar, 
               { 
                 backgroundColor: isDark ? '#2a2a2a' : '#fff', 
                 borderColor: isDark ? '#444' : '#f0f0f0' 
               }
             ]}>
                <Ionicons name="search" size={20} color={themeColors.text.primary} style={styles.searchIcon} />
                <TextInput 
                  placeholder={t('Search_destinations')} 
                  style={[styles.searchInput, { color: themeColors.text.primary }]}
                  placeholderTextColor={isDark ? "#888" : "#999"}
                  value={searchText}
                  onChangeText={setSearchText}
                />
             </View>
          </View>

          <ScrollView 
            showsVerticalScrollIndicator={false} 
            contentContainerStyle={styles.scrollContent}
          >
            
            {/* Popular Destinations (filtered by search) */}
            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: themeColors.text.primary }]}>
                {t('Popular_Destinations')}
              </Text>
              <View style={styles.gridContainer}>
                {filteredDestinations.map((dest) => (
                  <TouchableOpacity 
                    key={dest.name} 
                    style={[
                      styles.gridItem, 
                      { 
                        backgroundColor: isDark ? '#2a2a2a' : '#f9f9f9', 
                        borderColor: isDark ? '#444' : '#eee' 
                      },
                      selectedCity === dest.name && !selectedPlanId && styles.selectedItem
                    ]}
                    onPress={() => handleSelectCity(dest.name)}
                  >
                    <Ionicons 
                      name={dest.icon} 
                      size={24} 
                      color={selectedCity === dest.name && !selectedPlanId ? "#fff" : (isDark ? "#aaa" : "#666")} 
                      style={{ marginBottom: 8 }}
                    />
                    <Text style={[
                      styles.gridText, 
                      { color: themeColors.text.primary },
                      selectedCity === dest.name && !selectedPlanId && styles.selectedText
                    ]}>
                      {dest.name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {/* Section 3: Existing Plans */}
            {savedPlans.length > 0 && (
              <View style={styles.section}>
                <Text style={[styles.sectionTitle, { color: themeColors.text.primary }]}>
                  {t('Your_Travel_Plans')}
                </Text>
                <View style={styles.listContainer}>
                  {savedPlans.map((plan) => (
                      <TouchableOpacity 
                        key={plan.id} 
                        style={[
                          styles.planCard,
                          { 
                            backgroundColor: isDark ? '#2a2a2a' : '#fff', 
                            borderColor: isDark ? '#444' : '#eee' 
                          },
                          selectedPlanId === plan.id && { borderColor: themeColors.interactive.primary, borderWidth: 2 }
                        ]}
                        onPress={() => handleSelectPlan(plan.id, plan.city)}
                      >
                        <View style={[styles.planIconContainer, { backgroundColor: plan.iconColor || '#ae3cff' }]}>
                           <Ionicons name={plan.icon || 'map'} size={20} color="#fff" />
                        </View>
                        <View style={styles.planInfo}>
                          <Text style={[styles.planName, { color: themeColors.text.primary }]}>{plan.name}</Text>
                          <Text style={[styles.planDate, { color: themeColors.text.secondary }]}>{plan.city}</Text>
                        </View>
                        {selectedPlanId === plan.id && (
                          <Ionicons name="checkmark-circle" size={24} color={themeColors.interactive.primary} />
                        )}
                      </TouchableOpacity>
                  ))}
                </View>
              </View>
            )}

          </ScrollView>

          {/* Footer - Stays themed even when overlapping content */}
          <View style={[
            styles.footer, 
            { 
              backgroundColor: themeColors.background.primary, 
              borderTopColor: isDark ? '#333' : '#f0f0f0' 
            }
          ]}>
             <TouchableOpacity 
                style={[
                  styles.continueButton, 
                  isDark && { backgroundColor: themeColors.interactive.primary },
                  (!selectedCity && !selectedPlanId) && styles.disabledButton
                ]} 
                onPress={handleContinue}
                disabled={!selectedCity && !selectedPlanId}
             >
                <Text style={styles.continueText}>{t('Continue')}</Text>
             </TouchableOpacity>
          </View>
        </View>

      </SafeAreaView>
    </ImageBackground>
  );
};

const styles = StyleSheet.create({
  background: { flex: 1, backgroundColor: '#D1CBED' },
  safeArea: { flex: 1 },
  header: { 
    paddingHorizontal: 24, 
    marginTop: 16, 
    marginBottom: 20,
  },
  headerTitle: { fontSize: 24, fontWeight: '700', lineHeight: 32 },
  headerSubtitle: { fontSize: 16, marginTop: 8 },
  
  sheetContainer: {
    flex: 1,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    paddingTop: 24,
    paddingHorizontal: 20,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.1,
    shadowRadius: 10,
    elevation: 10,
    overflow: 'hidden',
  },
  
  searchContainer: { marginBottom: 20 },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 30,
    height: 50,
    paddingHorizontal: 15,
    borderWidth: 1,
  },
  searchIcon: { marginRight: 10 },
  searchInput: { flex: 1, fontSize: 16, height: '100%' },

  scrollContent: { paddingBottom: 120 },
  section: { marginBottom: 24 },
  sectionTitle: { fontSize: 18, fontWeight: '600', marginBottom: 12 },

  // Popular Destinations Grid
  gridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 12,
  },
  gridItem: {
    width: '48%', 
    borderRadius: 16,
    padding: 16,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    aspectRatio: 1.5, 
  },
  gridText: { fontSize: 14, fontWeight: '600' },

  listContainer: { gap: 12 },
  planCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
  },
  planIconContainer: {
    width: 48,
    height: 48,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  planInfo: { flex: 1 },
  planName: { fontSize: 15, fontWeight: '600', marginBottom: 2 },
  planDate: { fontSize: 12 },

  selectedItem: { backgroundColor: '#afa3e4ff', borderColor: '#c0abccff' },
  selectedText: { color: '#fff' },

  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: Platform.OS === 'ios' ? 40 : 20,
    borderTopWidth: 1,
  },
  continueButton: {
    backgroundColor: '#000',
    borderRadius: 12,
    height: 56,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 8,
  },
  disabledButton: { backgroundColor: '#e0e0e0' },
  continueText: { fontSize: 16, fontWeight: '700', color: '#fff' },
});

export default DestinationSelectionScreen;