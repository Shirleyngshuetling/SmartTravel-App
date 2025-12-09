import React from 'react';
import { View, Text, StyleSheet, ImageBackground, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons'; // Import icon library

const StartPage = ({ navigation }) => {

  const handleStart = () => {
    navigation.navigate('WherePage');
  };

  const handleSkip = () => {
    navigation.replace('Explore');
  };

  const handleBack = () => {
    navigation.goBack(); // Go back to previous page (Login)
  };

  return (
    <ImageBackground 
      // Remember to check the path
      source={require('../appPhoto/V1_background.png')} 
      style={styles.background}
      // [Key Modification] Scale up background image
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
        
        {/* Top bar: Back button */}
        <View style={styles.topBar}>
          <TouchableOpacity onPress={handleBack} style={styles.backButton}>
            <Ionicons name="chevron-back" size={28} color="#000" />
          </TouchableOpacity>
        </View>

        {/* Welcome message section */}
        <View style={styles.promptSection}>
          <Text style={styles.welcomeTitle}>Hi Ocean,</Text>
          <Text style={styles.subTitle}>it’s time for your next explore!</Text>
        </View>

        {/* Bottom action section */}
        <View style={styles.actionSection}>
          
          {/* [Core Modification] Beautified Start button */}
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

          {/* Skip button */}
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
  topBar: {
    height: 50,
    justifyContent: 'center',
    alignItems: 'flex-start', // Align left
    marginTop: 10,
  },
  backButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.5)', // Add a faint background to the back button to ensure visibility
    borderRadius: 20,
  },
  promptSection: {
    marginTop: 20,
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
    paddingBottom: 80,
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
    fontSize: 18, // Increase font size
    color: '#fff',
    marginRight: 10,
  },
  iconStyle: {
    opacity: 0.9,
  },
  skipButton: {
    paddingVertical: 10,
    paddingHorizontal: 30,
  },
  skipText: {
    fontFamily: 'Inter-Medium',
    fontSize: 16,
    color: '#1e1e1eff', 
    textDecorationLine: 'underline', // Add underline to Skip to indicate it is a secondary action
  },
});

export default StartPage;