import * as React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useFonts } from 'expo-font';
import { View, Text, StyleSheet } from 'react-native';
import { I18nextProvider } from 'react-i18next'; // Add this
import i18n from './utils/i18n';
// Contexts
import { AuthProvider } from './contexts/AuthContext';
import { FavoritesProvider } from './contexts/FavoritesContext';
import { PlacesProvider } from './contexts/PlacesContext';
import { TripProvider } from './contexts/TripContext';
import { VisitProvider } from './contexts/VisitContext';

// Settings Screens
import CurrencySettings from './settings/CurrencySettings';
import DistanceSettings from './settings/DistanceSettings';
import TemperatureSettings from './settings/TemperatureSettings';
import LanguageSettings from './settings/LanguageSettings';
import PersonalSettings from './settings/PersonalSettings';
import SecuritySettings from './settings/SecuritySettings';
import ContactSupport from './settings/ContactSupport';
import PrivacySettings from './settings/PrivacySettings';
import ChangeEmail from './settings/ChangeEmail';
import AppearanceSettings from './settings/AppearanceSettings';


// Main Screens
import ExploreScreen from './screens/ExploreScreen';
import TripbagScreen from './screens/TripbagScreen';
import ScheduleScreen from './screens/ScheduleScreen';
import VisitScreen from './screens/VisitScreen';
import ProfileScreen from './screens/ProfileScreen';
import TripListScreen from './screens/TripListScreen';

// New Onboarding Screens
import AuthLandingScreen from './screens/AuthLandingScreen';
import LoginScreen from './screens/LoginScreen';
import SignupScreen from './screens/SignupScreen';
import ForgotPasswordScreen from './screens/ForgotPasswordScreen';
import OtpVerificationScreen from './screens/OtpVerificationScreen';
import ResetPasswordScreen from './screens/ResetPasswordScreen';
import WelcomeScreen from './screens/WelcomeScreen';
import DestinationSelectionScreen from './screens/DestinationSelectionScreen';
import TripStyleSelectionScreen from './screens/TripStyleSelectionScreen';
import PreferenceSwipeScreen from './screens/PreferenceSwipeScreen';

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
      <Stack.Navigator
        initialRouteName="Login"
        screenOptions={{ headerShown: false, animation: 'none', animationDuration: 0 }}
      >
        {/* Onboarding Screens */}
        <Stack.Screen name="Login" component={AuthLandingScreen} options={{ animation: 'fade' }} />
        <Stack.Screen name="RealLogin" component={LoginScreen} options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="RealSignup" component={SignupScreen} options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="OTPVerificationPage" component={OtpVerificationScreen} options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="NewPassword" component={ResetPasswordScreen} options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="StartPage" component={WelcomeScreen} options={{ animation: 'fade' }} />
        <Stack.Screen name="WherePage" component={DestinationSelectionScreen} options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="NamePage" component={TripStyleSelectionScreen} options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="TindercardPage" component={PreferenceSwipeScreen} options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="ChangeEmail" component={ChangeEmail} options={{ animation: 'slide_from_right' }} />

        {/* Main App Screens */}
        <Stack.Screen name="Explore" component={ExploreScreen} />
        <Stack.Screen name="Tripbag" component={TripbagScreen} />
        <Stack.Screen name="Schedule" component={ScheduleScreen} />
        <Stack.Screen name="Visit" component={VisitScreen} />
        <Stack.Screen name="Profile" component={ProfileScreen} />
        <Stack.Screen name="TripList" component={TripListScreen} options={{ animation: 'slide_from_right', animationDuration: 350 }} />

        {/* Settings */}
        <Stack.Screen name="CurrencySettings" component={CurrencySettings} options={{ animation: 'slide_from_right', animationDuration: 350 }} />
        <Stack.Screen name="DistanceSettings" component={DistanceSettings} options={{ animation: 'slide_from_right', animationDuration: 350 }} />
        <Stack.Screen name="TemperatureSettings" component={TemperatureSettings} options={{ animation: 'slide_from_right', animationDuration: 350 }} />
        <Stack.Screen name="LanguageSettings" component={LanguageSettings} options={{ animation: 'slide_from_right', animationDuration: 350 }} />
        <Stack.Screen name="PersonalSettings" component={PersonalSettings} options={{ animation: 'slide_from_right', animationDuration: 350 }} />
        <Stack.Screen name="SecuritySettings" component={SecuritySettings} options={{ animation: 'slide_from_right', animationDuration: 350 }} />
        <Stack.Screen name="ContactSupport" component={ContactSupport} options={{ animation: 'slide_from_right', animationDuration: 350 }} />
        <Stack.Screen name="PrivacySettings" component={PrivacySettings} options={{ animation: 'slide_from_right', animationDuration: 350 }} />
        <Stack.Screen name="AppearanceSettings" component={AppearanceSettings} options={{ animation: 'slide_from_right', animationDuration: 350 }} />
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
    <I18nextProvider i18n={i18n}>
      <AuthProvider>
        <PlacesProvider>
          <FavoritesProvider>
            <TripProvider>
              <VisitProvider>
                {hideSplashScreen ? <AppNavigator /> : <AuthLandingScreen />}
              </VisitProvider>
            </TripProvider>
        </FavoritesProvider>
      </PlacesProvider>
    </AuthProvider>
  </I18nextProvider>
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