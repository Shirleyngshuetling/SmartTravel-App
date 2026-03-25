import React, { useState } from 'react';
import { View, Text, StyleSheet, ImageBackground, TouchableOpacity, TextInput, KeyboardAvoidingView, Platform, TouchableWithoutFeedback, Keyboard, ScrollView, Dimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useTripContext } from '../contexts/TripContext';

const { width } = Dimensions.get('window');

// --- 1. Super Comprehensive Icon Library ---

// Row 1: The External World & Internal Mood (Nature, Adventure, Seasons)
const ROW_1_ICONS = [
  // --- TIER 1: Mass Market / Top Picks ---
  { name: 'island', lib: 'MaterialCommunityIcons' },         // 1. Island/Vacation (Always Top 1)
  { name: 'snowflake', lib: 'MaterialCommunityIcons' },      // 2. Snow/Winter (Seasonal Favorite)
  { name: 'hiking', lib: 'MaterialCommunityIcons' },         // 3. Hiking/Mountaineering (Outdoor Core)
  { name: 'waves', lib: 'MaterialCommunityIcons' },          // 4. Surfing/Seaside (Summer Core)
  { name: 'flower-tulip', lib: 'MaterialCommunityIcons' },   // 5. Flowers/Spring Outing (e.g. Netherlands/Japan)
  { name: 'heart', lib: 'MaterialCommunityIcons' },          // 6. Honeymoon/Anniversary
  { name: 'fire', lib: 'MaterialCommunityIcons' },           // 7. Camping/Bonfire (Social Favorite)

  // --- TIER 2: Advanced & Specific ---
  { name: 'telescope', lib: 'MaterialCommunityIcons' },      // Stargazing/Aurora Chasing
  { name: 'sail-boat', lib: 'MaterialCommunityIcons' },      // Sailing/Boating
  { name: 'leaf-maple', lib: 'MaterialCommunityIcons' },     // Maple Viewing/Autumn
  { name: 'cactus', lib: 'MaterialCommunityIcons' },         // Desert/Wild West
  { name: 'rv-truck', lib: 'MaterialCommunityIcons' },       // RV Trip/Road Trip
  { name: 'fish', lib: 'MaterialCommunityIcons' },           // Fishing
  { name: 'weather-rainy', lib: 'MaterialCommunityIcons' },  // Rain Listening/Secluded/Melancholic
  { name: 'ski', lib: 'MaterialCommunityIcons' },            // Skiing
  { name: 'terrain', lib: 'MaterialCommunityIcons' },        // Extreme Mountaineering/Snow Mountain
  { name: 'diving-scuba', lib: 'MaterialCommunityIcons' },   // Scuba Diving (Hardcore Diving)
];

// Row 2: The Social World & Activities (City, Lifestyle, Entertainment)
const ROW_2_ICONS = [
  // --- TIER 1: Mass Market / Top Picks ---
  { name: 'city-variant', lib: 'MaterialCommunityIcons' },   // 1. CityWalk/Metropolis
  { name: 'silverware-fork-knife', lib: 'MaterialCommunityIcons' }, // 2. Food Tour/Gastronomy
  { name: 'ferris-wheel', lib: 'MaterialCommunityIcons' },   // 3. Amusement Park/Theme Park (Disney/Universal)
  { name: 'shopping', lib: 'MaterialCommunityIcons' },       // 4. Shopping/Spree
  { name: 'camera', lib: 'MaterialCommunityIcons' },         // 5. Photography/Check-in
  { name: 'bank', lib: 'MaterialCommunityIcons' },           // 6. Museum/Historical Sites (Icon looks like Greek architecture)
  { name: 'glass-wine', lib: 'MaterialCommunityIcons' },     // 7. Winery/Tipsy/Nightlife

  // --- TIER 2: Advanced & Specific ---
  { name: 'laptop', lib: 'MaterialCommunityIcons' },         // Digital Nomad/Mobile Office/Business Trip
  { name: 'cards-playing', lib: 'MaterialCommunityIcons' },  // Macau/Las Vegas/Gambling
  { name: 'music-note', lib: 'MaterialCommunityIcons' },     // Music Festival/Concert
  { name: 'diamond-stone', lib: 'MaterialCommunityIcons' },  // Luxury Trip/High Tea
  { name: 'train', lib: 'MaterialCommunityIcons' },          // Train Enthusiast/Rail Travel
  { name: 'spa', lib: 'MaterialCommunityIcons' },            // Relaxing/Massage/Spa
  { name: 'baby-carriage', lib: 'MaterialCommunityIcons' },  // Family Trip/Parenting
  { name: 'dog-side', lib: 'MaterialCommunityIcons' },       // Pet-friendly Trip
  { name: 'golf', lib: 'MaterialCommunityIcons' },           // Golf
  { name: 'controller-classic', lib: 'MaterialCommunityIcons' }, // Gaming Expo/Pop Culture Pilgrimage
];

// Merge Logic
const ALL_ICONS = [...ROW_1_ICONS, ...ROW_2_ICONS];
const SPLIT_INDEX = ROW_1_ICONS.length; 

// --- 2. Color Palette (Unchanged) ---
const RAINBOW_COLORS = [
  '#000000', '#333333', '#808080', '#CCCCCC', 
  '#FF3B30', '#FF5A5F', '#FF2D55', 
  '#FF9500', '#FFCC00', '#F5A623', 
  '#4CD964', '#00A699', '#2E8B57', 
  '#007AFF', '#5856D6', '#5AC8FA', 
  '#a854c6', '#AF52DE', '#FF2D70', 
  '#8B4513', '#D2691E', '#CD853F', 
  '#FFD700', '#C0C0C0',            
];

const TripStyleSelectionScreen = ({ navigation, route }) => {
  const { selectedCity } = route.params || { selectedCity: 'London' };
  
  // TripContext for creating the plan
  const { createPlan } = useTripContext();
  
  const [journeyName, setJourneyName] = useState('');
  const [selectedIconObj, setSelectedIconObj] = useState(ALL_ICONS[0]); 
  const [iconColor, setIconColor] = useState('#000000'); 

  const handleContinue = () => {
    if (journeyName.trim().length > 0) {
      // Create the plan in context
      createPlan({
        name: journeyName.trim(),
        city: selectedCity,
        icon: selectedIconObj.name,
        iconLib: selectedIconObj.lib,
        iconColor: iconColor,
      });
      
      navigation.navigate('TindercardPage', { 
        journeyName: journeyName,
        city: selectedCity,
        customIcon: selectedIconObj.name,
        customIconLib: selectedIconObj.lib,
        customColor: iconColor
      });
    }
  };

  const handleSkip = () => {
    const autoName = `My ${selectedCity} Journey`;
    
    // Create the plan with auto-generated name
    createPlan({
      name: autoName,
      city: selectedCity,
      icon: selectedIconObj.name,
      iconLib: selectedIconObj.lib,
      iconColor: iconColor,
    });
    
    navigation.navigate('TindercardPage', { 
      journeyName: autoName,
      city: selectedCity,
      customIcon: selectedIconObj.name,
      customIconLib: selectedIconObj.lib,
      customColor: iconColor
    });
  };

  const clearInput = () => {
    setJourneyName('');
  };

  const renderIcon = (iconObj, size, color) => {
    if (iconObj.lib === 'Ionicons') {
      return <Ionicons name={iconObj.name} size={size} color={color} />;
    }
    return <MaterialCommunityIcons name={iconObj.name} size={size} color={color} />;
  };

  return (
    <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
      <ImageBackground 
        source={require('../appPhoto/V1_background.png')} 
        style={styles.background}
        imageStyle={{ 
        resizeMode: 'cover', 
        transform: [
          { scale: 1.2 }, 
          { translateY: 15 }, 
          { translateX: 6 }
        ] 
      }}
      >
        <SafeAreaView style={styles.container}>
          
          <View style={styles.header}>
            <Text style={styles.headerTitle}>Ready to start a new travel?</Text>
            <Text style={styles.headerSubtitle}>Customize your journey icon & name!</Text>
          </View>

          <KeyboardAvoidingView 
            behavior={Platform.OS === "ios" ? "padding" : "height"}
            style={styles.content}
          >
            
            {/* --- Customization Panel --- */}
            <View style={styles.customizationPanel}>
              
              {/* 1. Icon Selector */}
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.label}>Choose Icon</Text>
              </View>
              
              <View style={styles.iconGridContainer}>
                <ScrollView 
                  horizontal 
                  showsHorizontalScrollIndicator={false} 
                  contentContainerStyle={styles.iconScrollContent}
                  // Improve scrolling experience, especially for high refresh rate screens like M4 Max
                  decelerationRate="fast"
                  snapToInterval={56} // Optional: Add snapping effect (Icon width + gap)
                  snapToAlignment="start"
                >
                  <View>
                    {/* Row 1: Nature & Vibe */}
                    <View style={styles.iconRow}>
                      {ALL_ICONS.slice(0, SPLIT_INDEX).map((item, index) => (
                         <TouchableOpacity 
                           key={`r1-${item.name}-${index}`}
                           style={[
                             styles.iconOption, 
                             selectedIconObj.name === item.name && styles.iconOptionSelected,
                             selectedIconObj.name === item.name && { borderColor: iconColor }
                           ]}
                           onPress={() => setSelectedIconObj(item)}
                         >
                           {renderIcon(item, 22, selectedIconObj.name === item.name ? iconColor : '#555')}
                         </TouchableOpacity>
                      ))}
                    </View>
                    
                    {/* Row 2: City & Lifestyle */}
                    <View style={[styles.iconRow, { marginTop: 12 }]}>
                      {ALL_ICONS.slice(SPLIT_INDEX).map((item, index) => (
                         <TouchableOpacity 
                           key={`r2-${item.name}-${index}`}
                           style={[
                             styles.iconOption, 
                             selectedIconObj.name === item.name && styles.iconOptionSelected,
                             selectedIconObj.name === item.name && { borderColor: iconColor }
                           ]}
                           onPress={() => setSelectedIconObj(item)}
                         >
                           {renderIcon(item, 22, selectedIconObj.name === item.name ? iconColor : '#555')}
                         </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                </ScrollView>
              </View>

              <View style={styles.divider} />

              {/* 2. Color Selector */}
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.label}>Choose Color</Text>
              </View>
              
              <ScrollView 
                horizontal 
                showsHorizontalScrollIndicator={false} 
                style={styles.colorScroll}
                contentContainerStyle={styles.colorScrollContent}
              >
                {RAINBOW_COLORS.map((color) => (
                  <TouchableOpacity 
                    key={color} 
                    style={[
                      styles.colorOption, 
                      { backgroundColor: color },
                      iconColor === color && styles.colorOptionSelected
                    ]}
                    onPress={() => setIconColor(color)}
                  >
                     {iconColor === color && <View style={styles.colorSelectedDot} />}
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>

            {/* --- Input Field --- */}
            <View style={styles.inputWrapper}>
              <View style={styles.inputContainer}>
                <View style={styles.prefixIcon}>
                  {renderIcon(selectedIconObj, 28, iconColor)}
                </View>
                <TextInput 
                  style={styles.input}
                  placeholder={`e.g. ${selectedCity} Trip`}
                  placeholderTextColor="#999"
                  value={journeyName}
                  onChangeText={setJourneyName}
                  selectionColor={iconColor}
                />
                {journeyName.length > 0 && (
                  <TouchableOpacity onPress={clearInput} style={styles.clearButton}>
                    <Ionicons name="close-circle" size={20} color="#ccc" />
                  </TouchableOpacity>
                )}
              </View>
            </View>

          </KeyboardAvoidingView>

          {/* Bottom Buttons */}
          <View style={styles.footer}>
             <TouchableOpacity 
               style={[
                 styles.continueButton, 
                 journeyName.length === 0 && styles.disabledButton
               ]} 
               onPress={handleContinue}
               disabled={journeyName.length === 0}
               activeOpacity={0.8}
             >
               <View style={styles.buttonContent}>
                 <Text style={styles.continueText}>Continue</Text>
                 {journeyName.length > 0 && (
                   <Ionicons name="arrow-forward" size={20} color="#fff" style={{ marginLeft: 8 }} />
                 )}
               </View>
             </TouchableOpacity>

             <TouchableOpacity style={styles.skipButton} onPress={handleSkip}>
               <Text style={styles.skipText}>Skip</Text>
             </TouchableOpacity>
          </View>

        </SafeAreaView>
      </ImageBackground>
    </TouchableWithoutFeedback>
  );
};

const styles = StyleSheet.create({
  background: { flex: 1, backgroundColor: '#D1CBED' },
  container: { flex: 1, paddingHorizontal: 24 },
  
  header: { marginTop: 16, marginBottom: 10 },
  headerTitle: { fontFamily: 'Poppins-SemiBold', fontSize: 24, color: '#000', lineHeight: 32 },
  headerSubtitle: { fontFamily: 'Inter-Regular', fontSize: 16, color: '#333', marginTop: 4 },

  content: {
    flex: 1,
    justifyContent: 'flex-start',
    paddingTop: 10, 
  },

  // --- Customization Panel ---
  customizationPanel: {
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    borderRadius: 24,
    paddingVertical: 20,
    paddingHorizontal: 0, 
    marginBottom: 24,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.9)',
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
  },
  sectionHeaderRow: {
    paddingHorizontal: 20,
    marginBottom: 10,
  },
  label: {
    fontFamily: 'Inter-SemiBold',
    fontSize: 13,
    color: '#666',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  divider: {
    height: 1,
    backgroundColor: 'rgba(0,0,0,0.06)',
    marginVertical: 16,
    marginHorizontal: 20,
  },
  
  // Icon Grid Container
  iconGridContainer: {
    height: 115, 
  },
  iconScrollContent: {
    paddingHorizontal: 20, 
    paddingVertical: 10,
  },
  iconRow: {
    flexDirection: 'row',
    gap: 12,
  },
  iconOption: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#fff',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: 'transparent',
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
  },
  iconOptionSelected: {
    backgroundColor: '#fff',
    transform: [{ scale: 1.1 }], 
    shadowOpacity: 0.15,
  },

  // Color Styles
  colorScroll: {
    maxHeight: 50, 
  },
  colorScrollContent: {
    paddingHorizontal: 20, 
    paddingVertical:10,    
    alignItems: 'center',
  },
  colorOption: {
    width: 32,
    height: 32,
    borderRadius: 16,
    marginRight: 12,
    borderWidth: 2,
    borderColor: '#fff', 
    justifyContent: 'center',
    alignItems: 'center',
  },
  colorOptionSelected: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderColor: '#fff', 
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 3,
    elevation: 3,
  },
  colorSelectedDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#fff', 
  },

  // Input Field
  inputWrapper: { width: '100%' },
  inputContainer: {
    backgroundColor: '#fff',
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    height: 64,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 5,
    borderWidth: 1,
    borderColor: '#f0f0f0',
  },
  prefixIcon: {
    marginRight: 14,
    width: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    flex: 1,
    fontFamily: 'Inter-Medium',
    fontSize: 18,
    color: '#000',
    height: '100%',
  },
  clearButton: { padding: 5 },

  // Footer
  footer: {
    marginBottom: Platform.OS === 'ios' ? 20 : 20,
    alignItems: 'center',
    gap: 15,
  },
  continueButton: {
    backgroundColor: '#000',
    borderRadius: 30,
    width: '100%',
    height: 56,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 5,
    elevation: 8,
  },
  disabledButton: { backgroundColor: '#ccc', shadowOpacity: 0 },
  buttonContent: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  continueText: { fontFamily: 'Poppins-Bold', fontSize: 18, color: '#fff' },
  skipButton: { paddingVertical: 10, paddingHorizontal: 30 },
  skipText: { fontFamily: 'Inter-Medium', fontSize: 16, color: '#666', textDecorationLine: 'underline' },
});

export default TripStyleSelectionScreen;