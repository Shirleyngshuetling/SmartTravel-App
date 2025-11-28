import * as React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useFonts } from 'expo-font';
import { View, Text, StyleSheet } from 'react-native';
import { FavoritesProvider } from './contexts/FavoritesContext';
import { TripProvider } from './contexts/TripContext';
import ExploreScreen from './screens/Explore';
import Tripbag from './screens/Tripbag';
import Roadmap from './screens/Roadmap.js';

const Stack = createNativeStackNavigator();

// Placeholder Profile screen
const ProfileScreen = () => (
  <View style={styles.placeholderScreen}>
    <Text style={styles.placeholderText}>Profile Screen</Text>
    <Text style={styles.placeholderSubtext}>Coming soon...</Text>
  </View>
);

const App = () => {
  const [hideSplashScreen, setHideSplashScreen] = React.useState(false);

  const [fontsLoaded, error] = useFonts({
    'Inter-Regular': require('./assets/fonts/Inter-Regular.ttf'),
    'Inter-Medium': require('./assets/fonts/Inter-Medium.ttf'),
    'Inter-SemiBold': require('./assets/fonts/Inter-SemiBold.ttf'),
    'OceanTrace': require('./assets/fonts/OceanTrace.ttf'),
  });

  React.useEffect(() => {
    setTimeout(() => {
      setHideSplashScreen(true);
    }, 1000);
  }, []);

  if (!fontsLoaded && !error) {
    return null;
  }

  return (
    <FavoritesProvider>
      <TripProvider>
        <NavigationContainer>
          {hideSplashScreen ? (
            <Stack.Navigator
              initialRouteName="Explore"
              screenOptions={{
                headerShown: false,
                animation: 'none',
                animationDuration: 0,
              }}
            >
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
            </Stack.Navigator>
          ) : (
            <ExploreScreen />
          )}
        </NavigationContainer>
      </TripProvider>
    </FavoritesProvider>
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