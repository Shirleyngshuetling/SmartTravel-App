import * as React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useFonts } from 'expo-font';
import { View, Text, StyleSheet } from 'react-native';

// Contexts
import { AuthProvider } from './contexts/AuthContext';
import { FavoritesProvider } from './contexts/FavoritesContext';
import { PlacesProvider } from './contexts/PlacesContext';
import { TripProvider } from './contexts/TripContext';

// Settings Screens
import CurrencySettings from './settings/CurrencySettings';
import DistanceSettings from './settings/DistanceSettings';
import TemperatureSettings from './settings/TemperatureSettings';
import LanguageSettings from './settings/LanguageSettings';
import PersonalSettings from './settings/PersonalSettings';
import SecuritySettings from './settings/SecuritySettings';
import ContactSupport from './settings/ContactSupport';
import PrivacySettings from './settings/PrivacySettings';


// Main Screens
import ExploreScreen from './screens/Explore';
import Tripbag from './screens/Tripbag';
import Roadmap from './screens/Roadmap.js';
import ProfileScreen from './screens/Profile';

// New Onboarding Screens
import LoginPage from './screens/LoginPage';
import RealLoginPage from './screens/RealLoginPage';
import RealSignupPage from './screens/RealSignupPage';
import ForgotPassword from './screens/ForgotPassword';
import OTPVerificationPage from './screens/OTPVerificationPage';
import NewPassword from './screens/NewPassword';
import StartPage from './screens/StartPage';
import WherePage from './screens/WherePage.js';
import NamePage from './screens/NamePage';
import TindercardPage from './screens/TindercardPage';

// Services
import analyticsService from './utils/AnalyticsService';

import { useAuth } from './contexts/AuthContext';

const Stack = createNativeStackNavigator();

const AppNavigator = () => {
  const { getUserId, token, isAuthenticated } = useAuth();

  React.useEffect(() => {
    if (isAuthenticated) {
      const userId = getUserId();
      if (userId) {
        analyticsService.setAuthToken(token);  
        analyticsService.initialize(userId);    // initialize session
      }
    }
  }, [isAuthenticated, token, getUserId]);

  return (
    <NavigationContainer>
    <Stack.Navigator initialRouteName="Login" screenOptions={{ headerShown: false }}>
      {/* Onboarding Screens */}
      <Stack.Screen name="Login" component={LoginPage} />
      <Stack.Screen name="RealLogin" component={RealLoginPage} />
      <Stack.Screen name="RealSignup" component={RealSignupPage} />
      <Stack.Screen name="ForgotPassword" component={ForgotPassword} />
      <Stack.Screen name="OTPVerificationPage" component={OTPVerificationPage} />
      <Stack.Screen name="NewPassword" component={NewPassword} />
      <Stack.Screen name="StartPage" component={StartPage} />
      <Stack.Screen name="WherePage" component={WherePage} />
      <Stack.Screen name="NamePage" component={NamePage} />
      <Stack.Screen name="TindercardPage" component={TindercardPage} />

      {/* Main App Screens */}
      <Stack.Screen name="Explore" component={ExploreScreen} />
      <Stack.Screen name="Tripbag" component={Tripbag} />
      <Stack.Screen name="Roadmap" component={Roadmap} />
      <Stack.Screen name="Profile" component={ProfileScreen} />

      {/* Settings */}
      <Stack.Screen name="CurrencySettings" component={CurrencySettings} />
      <Stack.Screen name="DistanceSettings" component={DistanceSettings} />
      <Stack.Screen name="TemperatureSettings" component={TemperatureSettings} />
    </Stack.Navigator>
  </NavigationContainer>
);
};

const App = () => {
  const [hideSplashScreen, setHideSplashScreen] = React.useState(false);

  // Load fonts including the new ones required for the UI design
  const [fontsLoaded, error] = useFonts({
    'Inter-Regular': require('./assets/fonts/Inter-Regular.ttf'),
    'Inter-Medium': require('./assets/fonts/Inter-Medium.ttf'),
    'Inter-SemiBold': require('./assets/fonts/Inter-SemiBold.ttf'),
    'OceanTrace': require('./assets/fonts/OceanTrace.ttf'),
    // Added for the new Login Page design
    'Poppins-Bold': require('./assets/fonts/Poppins-Bold.ttf'),
    'Poppins-SemiBold': require('./assets/fonts/Poppins-SemiBold.ttf'),
    'Poppins-Regular': require('./assets/fonts/Poppins-Regular.ttf'),
    'PlayfairDisplay-Bold': require('./assets/fonts/PlayfairDisplay.ttf'),
  });

  React.useEffect(() => {
    // Simulate splash screen delay
    setTimeout(() => {
      setHideSplashScreen(true);
    }, 1000);
  }, []);

  

  if (!fontsLoaded && !error) {
    return null;
  }

  return (
    <AuthProvider>
      <PlacesProvider>
        <FavoritesProvider>
          <TripProvider>
          <NavigationContainer>
            {hideSplashScreen ? (
              <Stack.Navigator
                initialRouteName="Login" // Set Login as the entry point
                screenOptions={{
                  headerShown: false,
                  animation: 'none',
                  animationDuration: 0,
                }}
              >
                {/* --- New Onboarding Flow --- */}
                <Stack.Screen
                  name="Login"
                  component={LoginPage}
                  options={{ animation: 'fade' }} 
              />
              <Stack.Screen
                name="RealLogin"
                component={RealLoginPage}
                options={{ animation: 'slide_from_right' }} 
              />
              <Stack.Screen
                name="RealSignup"
                component={RealSignupPage}
                options={{ animation: 'slide_from_right' }} 
              />
              <Stack.Screen
                name="ForgotPassword"
                component={ForgotPassword}
                options={{ animation: 'slide_from_right' }} 
              />
              <Stack.Screen
                name="OTPVerificationPage"
                component={OTPVerificationPage}
                options={{ animation: 'slide_from_right' }} 
              />
              <Stack.Screen
                name="NewPassword"
                component={NewPassword}
                options={{ animation: 'slide_from_right' }} 
              />
              <Stack.Screen
                name="StartPage"
                component={StartPage}
                options={{ animation: 'fade' }}
              />
              <Stack.Screen
                name="WherePage" 
                component={WherePage} 
                options={{ animation: 'slide_from_right' }} 
              />
              <Stack.Screen
                name="NamePage"
                component={NamePage}
                options={{ animation: 'slide_from_right' }}
              />
              <Stack.Screen 
                name="TindercardPage" 
                component={TindercardPage} 
                options={{ animation: 'slide_from_right' }} 
              />

              {/* --- Main App Screens --- */}
              <Stack.Screen
                name="Explore"
                component={ExploreScreen}
                options={{
                  headerShown: false,
                  animation: 'none',
                }}
              />
              <Stack.Screen
                name="Tripbag"
                component={Tripbag}
                options={{
                  headerShown: false,
                  animation: 'none',
                }}
              />
              <Stack.Screen
                name="Roadmap"
                component={Roadmap}
                options={{
                  headerShown: false,
                  animation: 'none',
                }}
              />
              <Stack.Screen
                name="Profile"
                component={ProfileScreen}
                options={{
                  headerShown: false,
                  animation: 'none',
                }}
              />

              {/* --- Settings Screens --- */}
              <Stack.Screen
                name="CurrencySettings"
                component={CurrencySettings}
                options={{
                  animation: 'slide_from_right',
                  animationDuration: 350,
                }}
              />
              <Stack.Screen
                name="DistanceSettings"
                component={DistanceSettings}
                options={{
                  animation: 'slide_from_right',
                  animationDuration: 350,
                }}
              />
              <Stack.Screen
                name="TemperatureSettings"
                component={TemperatureSettings}
                options={{
                  animation: 'slide_from_right',
                  animationDuration: 350,
                }}
              />
              <Stack.Screen
                name="LanguageSettings"
                component={LanguageSettings}
                options={{
                  animation: 'slide_from_right',
                  animationDuration: 350,
                }}
              />
              <Stack.Screen
                name="PersonalSettings"
                component={PersonalSettings}  
                options={{
                  animation: 'slide_from_right',
                  animationDuration: 350,
                }}
              />
              <Stack.Screen
                name="SecuritySettings"
                component={SecuritySettings}
                options={{
                  animation: 'slide_from_right',
                  animationDuration: 350,
                }}
              />
              <Stack.Screen 
                name="ContactSupport"
                component={ContactSupport}
                options={{
                  animation: 'slide_from_right',  
                  animationDuration: 350,
                }}
              />
              <Stack.Screen
                name="PrivacySettings"
                component={PrivacySettings}
                options={{
                  animation: 'slide_from_right',
                  animationDuration: 350,
                }}
              />

            </Stack.Navigator>
          ) : (
            // Display LoginPage as the fallback during the initial delay
            <LoginPage />
          )}
        </NavigationContainer>
          </TripProvider>
        </FavoritesProvider>
      </PlacesProvider>
    </AuthProvider>
  );
};

const styles = StyleSheet.create({
  placeholderScreen: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#fff',
  },
  placeholderText: {
    fontSize: 24,
    fontWeight: '600',
    color: '#000',
    marginBottom: 8,
  },
  placeholderSubtext: {
    fontSize: 16,
    color: '#666',
  },
});


export default App;