import React, { useState } from 'react';
import { View, Text, StyleSheet, ImageBackground, TouchableOpacity, Dimensions, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useTripContext } from '../contexts/TripContext';

const { width } = Dimensions.get('window');

// --- 1. Data Definitions (With Local Images) ---
const CATEGORIES = [
  { 
    id: '1', 
    key: 'wants_chill_cafe', 
    label: 'Chill Cafe', 
    subtitle: 'Relaxing coffee time', 
    image: require('../assets/tindercards/chill_cafe.png') 
  },
  { 
    id: '2', 
    key: 'wants_dining_nightlife', 
    label: 'Dining & Nightlife', 
    subtitle: 'Local food & party', 
    image: require('../assets/tindercards/dining_nightlife.png') 
  },
  { 
    id: '3', 
    key: 'wants_art_history', 
    label: 'Art & History', 
    subtitle: 'Museums & culture', 
    image: require('../assets/tindercards/art_history.png') 
  },
  { 
    id: '4', 
    key: 'wants_entertainment', 
    label: 'Entertainment', 
    subtitle: 'Fun & shows', 
    image: require('../assets/tindercards/entertainment.png') 
  },
  { 
    id: '5', 
    key: 'wants_nature', 
    label: 'Nature', 
    subtitle: 'Parks & hiking', 
    image: require('../assets/tindercards/nature.png') 
  },
  { 
    id: '6', 
    key: 'wants_shopping', 
    label: 'Shopping', 
    subtitle: 'Malls & boutiques', 
    image: require('../assets/tindercards/shopping.png') 
  },
  { 
    id: '7', 
    key: 'wants_accommodation', 
    label: 'Accommodation', 
    subtitle: 'Cozy stays', 
    image: require('../assets/tindercards/accommodation.png') 
  },
  { 
    id: '8', 
    key: 'wants_attractions', 
    label: 'Top Attractions', 
    subtitle: 'Must-see spots', 
    image: require('../assets/tindercards/attraction.png') 
  },
];

const PreferenceSwipeScreen = ({ navigation, route }) => {
  const params = route.params || {};
  const { journeyName } = params;

  // TripContext for saving vibes
  const { updatePlanVibes } = useTripContext();

  // --- States ---
  const [showIntro, setShowIntro] = useState(true); 
  const [currentIndex, setCurrentIndex] = useState(0); 
  const [userPreferences, setUserPreferences] = useState({}); 
  const [isFinished, setIsFinished] = useState(false); 

  // --- Logic 1: Intro Actions ---
  const handleStartSwiping = () => {
    setShowIntro(false);
  };

  const handleSkipAll = () => {
    navigateToExplore({}); 
  };

  // --- Logic 2: Card Actions ---
  const handleChoice = (liked) => {
    const currentCategory = CATEGORIES[currentIndex];
    
    const updatedPreferences = { 
      ...userPreferences, 
      [currentCategory.key]: liked 
    };
    setUserPreferences(updatedPreferences);

    if (currentIndex < CATEGORIES.length - 1) {
      setCurrentIndex(currentIndex + 1);
    } else {
      finishJourney(updatedPreferences);
    }
  };

  // --- Logic 3: Finish & Navigation ---
  const finishJourney = (finalPreferences) => {
    // Save vibes to the active plan
    updatePlanVibes(finalPreferences);
    
    setIsFinished(true);
    setTimeout(() => {
      navigateToExplore(finalPreferences);
    }, 800); 
  };

  const navigateToExplore = (finalPreferences) => {
    navigation.reset({
      index: 0,
      routes: [{ 
        name: 'Explore', 
        params: { 
          ...params, 
          preferences: finalPreferences 
        } 
      }],
    });
  };

  // --- Renders ---

  if (showIntro) {
    return (
      <ImageBackground 
        source={require('../appPhoto/V1_background.png')} 
        style={styles.background}
        // [Modification 1] Add blurRadius to achieve frosted glass effect; higher values mean more blur
        blurRadius={8}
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
          <View style={styles.introWrapper}>
            <View style={styles.introCard}>
              <View style={styles.iconContainer}>
                <Ionicons name="options" size={50} color="#000" />
              </View>
              <Text style={styles.introTitle}>Personalize Your Trip</Text>
              <Text style={styles.introSubtitle}>
                We have 8 quick questions to help us tailor recommendations for your "{journeyName}".
              </Text>
              
              <View style={styles.introButtons}>
                <TouchableOpacity style={styles.primaryButton} onPress={handleStartSwiping}>
                  <Text style={styles.primaryButtonText}>Start Customizing</Text>
                </TouchableOpacity>
                
                <TouchableOpacity style={styles.secondaryButton} onPress={handleSkipAll}>
                  <Text style={styles.secondaryButtonText}>Skip for Now</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </SafeAreaView>
      </ImageBackground>
    );
  }

  if (isFinished) {
    return (
      <View style={styles.finishedContainer}>
        <ImageBackground 
           source={require('../appPhoto/V1_background.png')} 
           style={styles.background}
           // [Modification 1] Keep the finished page blurred as well for consistent style
           blurRadius={8}
           imageStyle={{ resizeMode: 'cover', opacity: 0.5 }}
        >
          <View style={styles.centerContent}>
            <View style={styles.checkCircle}>
              <Ionicons name="checkmark" size={50} color="#fff" />
            </View>
            <Text style={styles.finishedTitle}>All Set!</Text>
            <Text style={styles.finishedSubtitle}>
              We've remembered your preferences.
            </Text>
            <ActivityIndicator size="large" color="#000" style={{ marginTop: 30 }} />
          </View>
        </ImageBackground>
      </View>
    );
  }

  const currentItem = CATEGORIES[currentIndex];

  return (
    <ImageBackground 
      source={require('../appPhoto/V1_background.png')} 
      style={styles.background}
      // [Modification 1] Add blur to the main interface background as well
      blurRadius={8}
      imageStyle={{ resizeMode: 'cover', transform: [{ scale: 1.15 }, { translateY: 20 }] }}
    >
      <SafeAreaView style={styles.container}>
        
        {/* Header - Alignment Fixed & Spacing Increased */}
        <View style={styles.header}>
          <View style={styles.headerTextContainer}>
            <Text style={styles.headerTitle}>Traveling Style</Text>
            <Text style={styles.headerSubtitle}>Show us what you like!</Text>
          </View>
          {/* Progress Pill */}
          <View style={styles.progressPill}>
            <Text style={styles.progressText}>{currentIndex + 1}/{CATEGORIES.length}</Text>
          </View>
        </View>

        {/* Card Area (9:16 Ratio) */}
        <View style={styles.cardWrapper}>
          <View style={styles.card}>
            <ImageBackground
              source={currentItem.image}
              style={styles.cardImage}
              resizeMode="cover"
            >
              <LinearGradient
                colors={['transparent', 'rgba(0,0,0,0.8)']}
                style={styles.cardGradient}
              >
                <Text style={styles.cardLabel}>{currentItem.label}</Text>
                <Text style={styles.cardSubLabel}>{currentItem.subtitle}</Text>
              </LinearGradient>
            </ImageBackground>
          </View>
        </View>

        {/* Action Buttons */}
        <View style={styles.actionContainer}>
          <TouchableOpacity 
            style={[styles.actionButton, styles.dislikeButton]} 
            onPress={() => handleChoice(false)}
            activeOpacity={0.7}
          >
            <Ionicons name="close" size={40} color="#FF5A5F" />
          </TouchableOpacity>

          <TouchableOpacity 
            style={[styles.actionButton, styles.likeButton]} 
            onPress={() => handleChoice(true)}
            activeOpacity={0.7}
          >
            <Ionicons name="heart" size={35} color="#4CD964" />
          </TouchableOpacity>
        </View>

      </SafeAreaView>
    </ImageBackground>
  );
};

const styles = StyleSheet.create({
  background: { flex: 1, backgroundColor: '#D1CBED' },
  container: { flex: 1, paddingHorizontal: 24 },
  
  // --- Intro Styles ---
  introWrapper: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  introCard: {
    backgroundColor: '#fff',
    borderRadius: 24,
    padding: 30,
    width: '100%',
    alignItems: 'center',
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 8,
  },
  iconContainer: {
    width: 80,
    height: 80,
    backgroundColor: '#f0f0f0',
    borderRadius: 40,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 20,
  },
  introTitle: { fontFamily: 'Poppins-Bold', fontSize: 24, color: '#000', textAlign: 'center', marginBottom: 10 },
  introSubtitle: { fontFamily: 'Inter-Regular', fontSize: 15, color: '#666', textAlign: 'center', marginBottom: 30, lineHeight: 22 },
  introButtons: { width: '100%', gap: 15 },
  primaryButton: {
    backgroundColor: '#000',
    height: 50,
    borderRadius: 25,
    justifyContent: 'center',
    alignItems: 'center',
    width: '100%',
  },
  primaryButtonText: { fontFamily: 'Poppins-Bold', fontSize: 16, color: '#fff' },
  secondaryButton: {
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  secondaryButtonText: { fontFamily: 'Inter-Medium', fontSize: 15, color: '#666', textDecorationLine: 'underline' },

  // --- Main Styles ---
  header: {
    marginTop: 12,
    marginBottom: 20,
    flexDirection: 'row',
    justifyContent: 'space-between',
    // Maintain bottom alignment
    alignItems: 'flex-end', 
  },
  headerTextContainer: {
    flex: 1,
    paddingRight: 10,
  },
  headerTitle: { 
    fontFamily: 'Poppins-SemiBold', 
    fontSize: 24, 
    color: '#000',
    textAlign: 'left',
  },
  headerSubtitle: { 
    fontFamily: 'Inter-Regular', 
    fontSize: 16, 
    color: '#333',
    textAlign: 'left',
    // [Modification 2] Changed spacing from -4 to 8 to increase the gap between text lines
    marginTop: 6,
    marginBottom: 4,
  },
  progressPill: {
    backgroundColor: 'rgba(255,255,255,0.8)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 15,
    // Since text spacing increased, raise the pill slightly to maintain visual balance
    marginBottom: 4, 
  },
  progressText: { fontFamily: 'Inter-Bold', fontSize: 14, color: '#000' },

  // --- Card Styles ---
  cardWrapper: {
    flex: 1,
    justifyContent: 'center', 
    alignItems: 'center',
    marginBottom: 20,
    width: '100%', 
  },
  card: {
    width: '100%', 
    aspectRatio: 9 / 16, 
    maxHeight: '100%', 
    borderRadius: 30,
    overflow: 'hidden',
    backgroundColor: '#fff',
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.2,
    shadowRadius: 20,
    elevation: 10,
  },
  cardImage: {
    width: '100%',
    height: '100%',
    justifyContent: 'flex-end',
  },
  cardGradient: {
    height: '40%',
    justifyContent: 'flex-end',
    padding: 24,
  },
  cardLabel: { fontFamily: 'Poppins-Bold', fontSize: 28, color: '#fff', marginBottom: 4, textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 6 },
  cardSubLabel: { fontFamily: 'Inter-Medium', fontSize: 16, color: '#f0f0f0' },

  // Action Buttons
  actionContainer: {
    flexDirection: 'row',
    justifyContent: 'space-evenly',
    alignItems: 'center',
    marginBottom: 30, 
  },
  actionButton: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#fff',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 5,
  },

  // --- Finished Styles ---
  finishedContainer: { flex: 1 },
  centerContent: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 40 },
  checkCircle: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: '#000',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 30,
  },
  finishedTitle: { fontFamily: 'Poppins-Bold', fontSize: 32, color: '#000', marginBottom: 10 },
  finishedSubtitle: { fontFamily: 'Inter-Regular', fontSize: 18, color: '#333', textAlign: 'center', lineHeight: 26 },
});

export default PreferenceSwipeScreen;