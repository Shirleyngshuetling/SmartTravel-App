import React from 'react';
import { View, Text, StyleSheet, ImageBackground, Image, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const LoginPage = ({ navigation }) => {
  
  const handleLogin = () => {
    navigation.navigate('StartPage');
  };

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
        
        {/* Header Section */}
        <View style={styles.headerSectionRow}>
          <Image 
            source={require('../appPhoto/V1_logo.png')} 
            style={styles.logo}
            resizeMode="contain"
          />
          
          <View style={styles.headerTextContainer}>
            <Text style={styles.appName}>SmartTravel</Text>
            <Text style={styles.tagline}>Unburden your journey!</Text>
          </View>
        </View>

        {/* Button Section */}
        <View style={styles.buttonSection}>
          <TouchableOpacity style={styles.loginButton} onPress={handleLogin}>
            <Text style={styles.loginText}>Login</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.signupButton} onPress={handleLogin}>
            <Text style={styles.signupText}>Sign up</Text>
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
    backgroundColor: '#D1CBED', 
  },
  container: {
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 10,
  },
  headerSectionRow: {
    flexDirection: 'row', 
    alignItems: 'flex-start', 
    marginTop: 80, 
    paddingLeft: 10, 
  },
  logo: {
    width: 155, 
    height: 155,
    marginTop: -40, 
  },
  headerTextContainer: {
    flex: 1,
    marginLeft: 0, 
    marginTop: -15, 
    paddingTop: -40, // Visually align with the top solid part of the Logo
  },
  appName: {
    fontFamily: 'Poppins-Bold', 
    fontSize: 33, 
    color: '#b467d1ff', 
    marginBottom: 0, 
    lineHeight: 38, 
    
    // [Requirement 2] Simulate stroke effect
    // On iOS, this hard shadow can simulate a 3D stroke effect, making text "pop" from the background
    textShadowColor: 'rgba(255, 255, 255, 1.0)', // White hard edge, increases contrast
    textShadowOffset: { width: 1.5, height: 1.5 }, // Offset slightly to the bottom right
    textShadowRadius: 0, // Key: 0 radius means no blur, creating a hard edge
  },
  tagline: {
    fontFamily: 'Inter-SemiBold',
    fontSize: 16,
    color: '#ffffff', 
    letterSpacing: 0.5,
   // Add a slight shadow to the tagline to ensure readability
    textShadowColor: 'rgba(0,0,0,0.3)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  buttonSection: {
    marginBottom: 60,
    width: '100%',
    gap: 30, // Slightly reduce the gap between buttons
    alignItems: 'center', // [Requirement 1] Center the buttons
  },
  loginButton: {
    // [Requirement 1] Instagram style: Does not fill the full screen, leave margins on sides
    width: '85%', 
    height: 48, // Slightly reduced height for a more refined look
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    borderRadius: 12, // Instagram style usually has smaller border radius (6-10px) rather than fully rounded 25px
    justifyContent: 'center',
    alignItems: 'center',
    // Shadow
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  loginText: {
    fontFamily: 'Inter-SemiBold', // Or Inter-SemiBold
    fontSize: 16, // Font size fine-tuned to match button height
    color: '#000',
  },
  signupButton: {
    width: '85%',
    height: 48,
    // Transparent background, or very dark black background
    backgroundColor: 'rgba(0, 0, 0, 0.9)', 
    borderRadius: 12, // Keep border radius consistent
    justifyContent: 'center',
    alignItems: 'center',
  },
  signupText: {
    fontFamily: 'Inter-SemiBold',
    fontSize: 16,
    color: '#fff',
  },
});

export default LoginPage;