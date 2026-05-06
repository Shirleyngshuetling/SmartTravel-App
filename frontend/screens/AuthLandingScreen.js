import React from 'react';
import { View, Text, StyleSheet, ImageBackground, Image, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const AuthLandingScreen = ({ navigation }) => {
  
  // [Modified] Navigate to Real Login Page
  const handleLogin = () => {
    if (navigation?.navigate) {
      navigation.navigate('RealLogin');
    }
  };

  // [Modified] Navigate to Real Signup Page
  const handleSignup = () => {
    if (navigation?.navigate) {
      navigation.navigate('RealSignup');
    }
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

          <TouchableOpacity style={styles.signupButton} onPress={handleSignup}>
            <Text style={styles.signupText}>Sign up</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </ImageBackground>
  );
};

// ... Styles keep unchanged ...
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
    paddingTop: -40, 
  },
  appName: {
    fontFamily: 'Poppins-Bold', 
    fontSize: 33, 
    color: '#b467d1ff', 
    marginBottom: 0, 
    lineHeight: 38, 
    textShadowColor: 'rgba(255, 255, 255, 1.0)', 
    textShadowOffset: { width: 1.5, height: 1.5 }, 
    textShadowRadius: 0, 
  },
  tagline: {
    fontFamily: 'Inter-SemiBold',
    fontSize: 16,
    color: '#ffffff', 
    letterSpacing: 0.5,
    textShadowColor: 'rgba(0,0,0,0.3)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  buttonSection: {
    marginBottom: 60,
    width: '100%',
    gap: 30, 
    alignItems: 'center', 
  },
  loginButton: {
    width: '85%', 
    height: 48, 
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    borderRadius: 12, 
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  loginText: {
    fontFamily: 'Inter-SemiBold', 
    fontSize: 16, 
    color: '#000',
  },
  signupButton: {
    width: '85%',
    height: 48,
    backgroundColor: 'rgba(0, 0, 0, 0.9)', 
    borderRadius: 12, 
    justifyContent: 'center',
    alignItems: 'center',
  },
  signupText: {
    fontFamily: 'Inter-SemiBold',
    fontSize: 16,
    color: '#fff',
  },
});

export default AuthLandingScreen;