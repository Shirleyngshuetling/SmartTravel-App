import React, { useState } from 'react';
import { View, Text, StyleSheet, ImageBackground, TouchableOpacity, TextInput, ScrollView, Dimensions, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useTripContext } from '../contexts/TripContext';
import { useTranslation } from 'react-i18next';

const { width } = Dimensions.get('window');

const WherePage = ({ navigation }) => {
  const { t } = useTranslation();
  const [selectedCity, setSelectedCity] = useState(null);
  const [selectedPlanId, setSelectedPlanId] = useState(null);
  const [searchText, setSearchText] = useState('');

  // Get existing plans from context
  const { savedPlans, switchToPlan, selectCity } = useTripContext();

  // Mock Data for cities
  const recentSearches = [t('London'), t('Nottingham'), t('York')];
  const popularDestinations = [
    { name: t('Manchester'), icon: 'business' },
    { name: t('Oxford'), icon: 'school' },
    { name: t('Cambridge'), icon: 'book' },
    { name: t('Liverpool'), icon: 'musical-notes' },
    { name: t('Edinburgh'), icon: 'image' },
    { name: t('Birmingham'), icon: 'people' },
  ];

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
      // User selected an existing plan - switch to it and go to Explore
      switchToPlan(selectedPlanId);
      navigation.reset({
        index: 0,
        routes: [{ name: 'Explore' }],
      });
    } else if (selectedCity) {
      // User selected a city - go to NamePage to create new plan
      selectCity(selectedCity);
      navigation.navigate('NamePage', { selectedCity: selectedCity });
    }
  };

  return (
    <ImageBackground 
      source={require('../appPhoto/V1_background.png')} 
      style={styles.background}
      // Fine-tune background image position to ensure the top part is reserved for the title
      imageStyle={{ 
        resizeMode: 'cover', 
        transform: [
          { scale: 1.2 }, 
          { translateY: 15 }, 
          { translateX: 6 }
        ] 
      }}
    >
      {/* [Key Modification] Removed SafeAreaView wrapping the entire page.
         Because if SafeAreaView wraps everything, the bottom white background gets pushed up by the Home Indicator (black bar), revealing the background image.
         We changed it to use SafeAreaView only for the Header or add manual Padding.
      */}
      <SafeAreaView edges={['top']} style={styles.safeArea}>
        
        {/* Header - Sticks to the top */}
        <View style={styles.header}>
          <Text style={styles.headerTitle}>{t('Ready_to_start_a_new_travel')}</Text>
          <Text style={styles.headerSubtitle}>{t('Where_do_you_want_to_visit_this_time')}</Text>
        </View>

        {/* Main Card - Fills remaining space, square corners at the bottom */}
        <View style={styles.sheetContainer}>
          
          {/* Search Bar - Embedded at the top of the white area */}
          <View style={styles.searchContainer}>
             <View style={styles.searchBar}>
                <Ionicons name="search" size={20} color="#000" style={styles.searchIcon} />
                <TextInput 
                  placeholder={t('Search_destinations')} 
                  style={[styles.searchInput, { color: '#000' }]}
                  placeholderTextColor="#999"
                  value={searchText}
                  onChangeText={setSearchText}
                />
             </View>
          </View>

          <ScrollView 
            showsVerticalScrollIndicator={false} 
            contentContainerStyle={styles.scrollContent}
          >
            
            {/* Section 1: Recent Searches */}
            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: '#000' }]}>{t('Recent Searches')}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.horizontalScroll}>
                {recentSearches.map((city) => (
                  <TouchableOpacity 
                    key={city} 
                    style={[
                      styles.recentPill, 
                      selectedCity === city && !selectedPlanId && styles.selectedItem
                    ]}
                    onPress={() => handleSelectCity(city)}
                  >
                    <View style={styles.recentIconBg}>
                      <Ionicons name="time-outline" size={16} color="#000" />
                    </View>
                    <Text style={[styles.recentText, selectedCity === city && !selectedPlanId && styles.selectedText]}>
                      {city}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>

            {/* Section 2: Popular Destinations */}
            <View style={styles(themeColors).section}>
              <Text style={[styles(themeColors).sectionTitle, { color: themeColors.text.primary }]}>{t('Popular_Destinations')}</Text>
              <View style={styles.gridContainer}>
                {popularDestinations.map((dest) => (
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
                  {savedPlans.map((plan) => {
                    // Format date for display
                    const createdDate = new Date(plan.createdAt);
                    const daysAgo = Math.floor((Date.now() - createdDate) / (1000 * 60 * 60 * 24));
                    const dateText = daysAgo === 0 ? 'Today' : daysAgo === 1 ? 'Yesterday' : `${daysAgo} days ago`;
                    
                    // Render plan icon
                    const renderPlanIcon = () => {
                      if (plan.iconLib === 'MaterialCommunityIcons') {
                        return <MaterialCommunityIcons name={plan.icon} size={20} color="#fff" />;
                      }
                      return <Ionicons name={plan.icon || 'map'} size={20} color="#fff" />;
                    };

                    return (
                      <TouchableOpacity 
                        key={plan.id} 
                        style={[
                          styles.planCard,
                          selectedPlanId === plan.id && styles.selectedPlanBorder
                        ]}
                        onPress={() => handleSelectPlan(plan.id, plan.city)}
                      >
                        <View style={[styles.planIconContainer, { backgroundColor: plan.iconColor || '#ae3cff' }]}>
                          {renderPlanIcon()}
                        </View>
                        <View style={styles.planInfo}>
                          <Text style={styles.planName}>{plan.name}</Text>
                          <Text style={styles.planDate}>{plan.city} • {dateText}</Text>
                        </View>
                        {selectedPlanId === plan.id && (
                          <Ionicons name="checkmark-circle" size={24} color="#000" />
                        )}
                      </TouchableOpacity>
                    );
                  })}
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
  safeArea: { flex: 1 }, // This layer is no longer responsible for the bottom safe area, only the top
  
  // Header
  header: { 
    paddingHorizontal: 24, 
    marginTop: 16, // [Modification 1] Move up, no longer leaving whitespace
    marginBottom: 20,
  },
  headerTitle: { fontFamily: 'Poppins-SemiBold', fontSize: 24, color: '#000', lineHeight: 32 },
  headerSubtitle: { fontFamily: 'Inter-Regular', fontSize: 16, color: '#333', marginTop: 8 },
  
  // Main Sheet Container
  sheetContainer: {
    flex: 1, // [Modification 2] Fill remaining space
    backgroundColor: '#ffffffff',
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    // [Modification 2] Remove bottom margin and radius to ensure it covers to the bottom
    marginBottom: 0,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    paddingTop: 24,
    paddingHorizontal: 20,
    // Shadow
    shadowColor: "#000",
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.1,
    shadowRadius: 10,
    elevation: 10,
    overflow: 'hidden', // Ensure content does not overflow the rounded corners
  },
  
  // Search Bar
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

  // Scroll Content
  scrollContent: { 
    paddingBottom: 120 // Leave enough space at the bottom for the floating button
  },
  section: { marginBottom: 24 },
  sectionTitle: { fontFamily: 'Poppins-SemiBold', fontSize: 18, color: '#000', marginBottom: 12 },

  // Recent Searches
  horizontalScroll: { flexDirection: 'row', overflow: 'visible' },
  recentPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f7f7f7',
    paddingVertical: 8,
    paddingRight: 16,
    paddingLeft: 8,
    borderRadius: 50,
    marginRight: 10,
    borderWidth: 1,
    borderColor: '#eee'
  },
  recentIconBg: {
    backgroundColor: '#fff',
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
  },
  recentText: { fontFamily: 'Inter-Medium', fontSize: 14, color: '#333' },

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

  // Existing Plans List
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

  // Selection States
  selectedItem: {
    backgroundColor: '#afa3e4ff',
    borderColor: '#c0abccff',
  },
  selectedText: { color: '#fff' },
  selectedPlanBorder: {
    borderColor: '#000',
    borderWidth: 2,
    backgroundColor: '#fdfdfd'
  },

  // Footer
  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#fff', // White background behind the button to prevent transparency when content scrolls
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: Platform.OS === 'ios' ? 40 : 20, // Adapt to iPhone bottom black bar (Home Indicator)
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

export default WherePage;