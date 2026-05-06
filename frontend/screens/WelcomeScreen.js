import React from 'react';
import { View, Text, StyleSheet, ImageBackground, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../contexts/AuthContext';

const WelcomeScreen = ({ navigation }) => {
  const { user } = useAuth();

  const handleStart = () => {
    navigation.navigate('WherePage');
  };

  const handleSkip = () => {
    navigation.replace('Explore');
  };

  // [Removed] handleBack function is no longer needed

  return (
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
        
        {/* [Removed] Top bar section completely */}

        {/* Welcome message section */}
        <View style={styles.promptSection}>
          <Text style={styles.welcomeTitle}>Hi {user?.username || 'there'},</Text>
          <Text style={styles.subTitle}>it's time for your next adventure!</Text>
        </View>

        {/* Bottom action section */}
        <View style={styles.actionSection}>
          <TouchableOpacity 
            style={styles.startButton} 
            onPress={handleStart} 
            activeOpacity={0.8}
          >
            <View style={styles.startButtonContent}>
              <Text style={styles.startButtonText}>Start my new journey</Text>
              <Ionicons name="arrow-forward" size={24} color="#fff" style={styles.iconStyle} />
            </View>
          </TouchableOpacity>

          <TouchableOpacity style={styles.skipButton} onPress={handleSkip}>
            <Text style={styles.skipText}>Skip</Text>
          </TouchableOpacity>
        </View>

      </SafeAreaView>
    </ImageBackground>
  );
};

const styles = StyleSheet.create({
  background: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  container: {
    flex: 1,
    paddingHorizontal: 24,
  },
  // [Removed] topBar and backButton styles
  promptSection: {
    // [Modified] Increased marginTop to compensate for the removed topBar (50 height + 10 margin + original 20)
    marginTop: 80, 
  },
  welcomeTitle: {
    fontFamily: 'Poppins-SemiBold',
    fontSize: 30,
    color: '#000',
    marginBottom: 8,
  },
  subTitle: {
    fontFamily: 'Inter-Regular',
    fontSize: 18,
    color: '#333',
  },
  actionSection: {
    flex: 1,
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingBottom: 40,
    gap: 20,
  },
  startButton: {
    backgroundColor: '#000',
    borderRadius: 12,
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
  startButtonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  startButtonText: {
    fontFamily: 'Poppins-Bold',
    fontSize: 18,
    color: '#fff',
    marginRight: 10,
  },
  iconStyle: {
    opacity: 0.9,
  },
  skipButton: {
    paddingVertical: 10,
    paddingHorizontal: 24,
  },
  skipText: {
    fontFamily: 'Inter-SemiBold',
    fontSize: 15,
    color: '#000',
    textShadowColor: 'rgba(255, 255, 255, 0.9)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
    textDecorationLine: 'underline'
  },
});

export default WelcomeScreen;