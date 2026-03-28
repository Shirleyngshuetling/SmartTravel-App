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
import { Ionicons } from '@expo/vector-icons';

// Context & I18n Imports
import { useTripContext } from '../contexts/TripContext';
import { useTranslation } from 'react-i18next';
import CITIES from '../utils/cities';

import { renderPlanIcon } from '../utils/renderPlanIcon';
const { width } = Dimensions.get('window');

const DestinationSelectionScreen = ({ navigation }) => {
  const { t } = useTranslation();
  
  // State Management
  const [selectedCity, setSelectedCity] = useState(null);
  const [selectedPlanId, setSelectedPlanId] = useState(null);
  const [searchText, setSearchText] = useState('');

  // 1. Get plan actions from Context
  const { savedPlans, switchToPlan, selectCity } = useTripContext();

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

  const formatPlanDateRange = (plan) => {
    const startRaw = plan?.startDate || plan?.start_date;
    const endRaw = plan?.endDate || plan?.end_date;

    if (!startRaw || !endRaw) return t('no_dates_set');

    const start = new Date(startRaw);
    const end = new Date(endRaw);

    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      return t('no_dates_set');
    }

    const opts = { month: 'short', day: 'numeric' };
    return `${start.toLocaleDateString('en-US', opts)} — ${end.toLocaleDateString('en-US', opts)}`;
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
      style={styles.background} 
      imageStyle={{
        resizeMode: 'cover',
        opacity: 1,
        transform: [{ scale: 1.2 }, { translateY: 15 }, { translateX: 6 }]
      }}
    >
      <SafeAreaView edges={['top']} style={styles.safeArea}>
        
        {/* Header - Sticks to the top */}
        <View style={styles.header}>
          <Text style={styles.headerTitle}>{t('Ready_to_start_a_new_travel')}</Text>
          <Text style={styles.headerSubtitle}>{t('Where_do_you_want_to_visit_this_time')}</Text>
        </View>

        {/* Main Card - Fills remaining space, square corners at the bottom */}
        <View style={styles.sheetContainer}>
          
          {/* Search Bar */}
          <View style={styles.searchContainer}>
             <View style={styles.searchBar}>
                <Ionicons name="search" size={20} color="#000" style={styles.searchIcon} />
                <TextInput 
                  placeholder={t('Search_destinations')} 
                  style={styles.searchInput}
                  placeholderTextColor="#666"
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
              <Text style={styles.sectionTitle}>{t('Popular_Destinations')}</Text>
              <View style={styles.gridContainer}>
                {filteredDestinations.map((dest) => (
                  <TouchableOpacity 
                    key={dest.name} 
                    style={[
                      styles.gridItem,
                      selectedCity === dest.name && !selectedPlanId && styles.selectedItem
                    ]}
                    onPress={() => handleSelectCity(dest.name)}
                  >
                    <Ionicons
                      name={dest.icon}
                      size={24}
                      color={selectedCity === dest.name && !selectedPlanId ? "#fff" : "#666"}
                      style={{ marginBottom: 8 }}
                    />
                    <Text style={[
                      styles.gridText,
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
                <Text style={styles.sectionTitle}>{t('Your_Travel_Plans')}</Text>
                <View style={styles.listContainer}>
                  {savedPlans.map((plan) => (
                      <TouchableOpacity 
                        key={plan.id} 
                        style={[
                          styles.planCard,
                          {
                            backgroundColor: '#fff',
                            borderColor: '#eee'
                          },
                          selectedPlanId === plan.id && styles.selectedPlanBorder
                        ]}
                        onPress={() => handleSelectPlan(plan.id, plan.city)}
                      >
                        <View style={[styles.planIconContainer, { backgroundColor: plan.iconColor || '#ae3cff' }]}>
                          {renderPlanIcon(plan, 22, '#fff')}
                        </View>
                        <View style={styles.planInfo}>
                          <Text style={styles.planName}>{plan.name}</Text>
                          <Text style={styles.planDate}>
                            {plan.city ? `${plan.city} • ${formatPlanDateRange(plan)}` : formatPlanDateRange(plan)}
                          </Text>
                        </View>
                        {selectedPlanId === plan.id && (
                          <Ionicons name="checkmark-circle" size={24} color="#000" />
                        )}
                      </TouchableOpacity>
                  ))}
                </View>
              </View>
            )}

          </ScrollView>

          {/* Footer - Continue Button */}
          {/* Use absolute positioning to float at the bottom, and add bottom padding to adapt to the iPhone Home Indicator */}
          <View style={styles.footer}>
             <TouchableOpacity 
                style={[
                  styles.continueButton,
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
  headerTitle: { fontFamily: 'Poppins-SemiBold', fontSize: 24, color: '#000', lineHeight: 32 },
  headerSubtitle: { fontFamily: 'Inter-Regular', fontSize: 16, color: '#333', marginTop: 8 },
  
  sheetContainer: {
    flex: 1,
    backgroundColor: '#ffffffff',
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    marginBottom: 0,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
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
    backgroundColor: '#fff',
    borderRadius: 30,
    height: 50,
    paddingHorizontal: 15,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 5,
    borderWidth: 1,
    borderColor: '#f0f0f0',
  },
  searchIcon: { marginRight: 10 },
  searchInput: { flex: 1, fontFamily: 'Inter-Medium', fontSize: 16, height: '100%' },

  scrollContent: { paddingBottom: 120 },
  section: { marginBottom: 24 },
  sectionTitle: { fontFamily: 'Poppins-SemiBold', fontSize: 18, color: '#000', marginBottom: 12 },

  // Popular Destinations Grid
  gridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 12,
  },
  gridItem: {
    width: '48%', 
    backgroundColor: '#f9f9f9',
    borderRadius: 16,
    padding: 16,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#eee',
    aspectRatio: 1.5, 
  },
  gridText: { fontFamily: 'Inter-SemiBold', fontSize: 14, color: '#333' },

  listContainer: { gap: 12 },
  planCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: '#eee',
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  planIconContainer: {
    width: 48,
    height: 48,
    backgroundColor: '#afa3e4ff',
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  planInfo: { flex: 1 },
  planName: { fontFamily: 'Inter-SemiBold', fontSize: 15, color: '#000', marginBottom: 2 },
  planDate: { fontFamily: 'Inter-Regular', fontSize: 12, color: '#666' },

  selectedItem: { backgroundColor: '#afa3e4ff', borderColor: '#c0abccff' },
  selectedText: { color: '#fff' },
  selectedPlanBorder: {
    borderColor: '#000',
    borderWidth: 2,
    backgroundColor: '#fdfdfd'
  },

  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#fff',
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: Platform.OS === 'ios' ? 40 : 20,
    borderTopWidth: 1,
    borderTopColor: '#f0f0f0',
  },
  continueButton: {
    backgroundColor: '#000',
    borderRadius: 12,
    height: 56,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 5,
    elevation: 8,
  },
  disabledButton: { backgroundColor: '#e0e0e0' },
  continueText: { fontFamily: 'Poppins-Bold', fontSize: 16, color: '#fff' },
});

export default DestinationSelectionScreen;