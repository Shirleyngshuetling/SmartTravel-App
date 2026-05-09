import React, { useState } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  ImageBackground, 
  TouchableOpacity, 
  TextInput, 
  KeyboardAvoidingView, 
  Platform,
  ScrollView,
  Alert,
  ActivityIndicator
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { useAuth } from '../contexts/AuthContext';
import { useTripContext } from '../contexts/TripContext';
import { useTranslation } from 'react-i18next';

const API_BASE_URL = Constants.expoConfig?.extra?.backendUrl || 'http://10.132.193.150:5000';

const LoginScreen = ({ navigation }) => {
  const { login } = useAuth();
  const { setTemperatureUnit, setDistanceUnit, setCurrencyUnit } = useTripContext();
  const { i18n } = useTranslation();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  const LOGIN_API_URL = `${API_BASE_URL}/api/auth/login`;

  const handleBackPress = () => {
    if (navigation.canGoBack()) {
      navigation.goBack();
      return;
    }

    navigation.navigate('Login');
  };

  const handleLoginSubmit = async () => {
    if (!username.trim() || !password.trim()) {
      Alert.alert('Error', 'Please fill in all fields');
      return;
    }

    setLoading(true);

    try {
      const response = await fetch(LOGIN_API_URL, {
        method: 'POST',
        headers: {
          'Accept': 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          username: username.trim(),
          password: password,
        }),
      });

      const data = await response.json();

      if (response.ok) {
        // Store user data in AuthContext
        await login(data.user, data.token);

        // Apply saved preferences
        const prefs = data.user;
        if (prefs.preferred_language) i18n.changeLanguage(prefs.preferred_language);
        if (prefs.preferred_temperature_unit) setTemperatureUnit(prefs.preferred_temperature_unit);
        if (prefs.preferred_distance_unit) setDistanceUnit(prefs.preferred_distance_unit);
        if (prefs.preferred_currency) setCurrencyUnit(prefs.preferred_currency);

        // Check if user has existing travel plans using the fresh token
        let destination = 'StartPage';
        try {
          const plansRes = await fetch(`${API_BASE_URL}/api/travelplan`, {
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${data.token}`,
            },
          });
          if (plansRes.ok) {
            const plans = await plansRes.json();
            if (plans.length > 0) {
              destination = 'Explore';
            }
          }
        } catch (e) {
          console.warn('Could not check travel plans, defaulting to StartPage');
        }

        Alert.alert('Success', `Welcome back, ${data.user?.username || 'User'}!`, [
          {
            text: 'OK',
            onPress: () => {
              navigation.reset({
                index: 0,
                routes: [{ name: destination }],
              });
            }
          }
        ]);
      } else {
        // FAILURE: Server returned 401 or 404
        Alert.alert('Login Failed', data.message || 'Invalid credentials');
      }
    } catch (error) {
      console.error('Login Error:', error);
      Alert.alert('Network Error', 'Check if your Docker Backend is running on port 5000.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ImageBackground 
      source={require('../appPhoto/V1_background.png')} 
      style={styles.background}
      imageStyle={styles.backgroundImageStyle}
    >
      <SafeAreaView style={styles.container}>
        <KeyboardAvoidingView 
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={{ flex: 1 }}
        >
          <ScrollView 
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.topBar}>
              <TouchableOpacity onPress={handleBackPress} style={styles.backButton}>
                <Ionicons name="chevron-back" size={28} color="#000" />
              </TouchableOpacity>
            </View>

            <View style={styles.headerSection}>
              <Text style={styles.title}>Welcome Back!</Text>
              <Text style={styles.subtitle}>Please enter your details.</Text>
            </View>

            <View style={styles.formCard}>
              <View style={styles.inputRow}>
                <Ionicons name="person-outline" size={20} color="#666" style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  placeholder="Username"
                  placeholderTextColor="#999"
                  value={username}
                  onChangeText={setUsername}
                  autoCapitalize="none"
                />
              </View>

              <View style={styles.divider} />

              <View style={styles.inputRow}>
                <Ionicons name="lock-closed-outline" size={20} color="#666" style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  placeholder="Password"
                  placeholderTextColor="#999"
                  value={showPassword ? password : '•'.repeat(password.length)}
                  onChangeText={(text) => {
                    if (showPassword) {
                      setPassword(text);
                      return;
                    }
                    const masked = '•'.repeat(password.length);
                    if (text.length >= masked.length) {
                      const added = text.slice(masked.length);
                      setPassword(password + added);
                    } else {
                      const removed = masked.length - text.length;
                      setPassword(password.slice(0, -removed));
                    }
                  }}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="off"
                  importantForAutofill="no"
                  textContentType="none"
                  spellCheck={false}
                />
                <TouchableOpacity
                  onPress={() => setShowPassword((prev) => !prev)}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  accessibilityRole="button"
                  accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                  style={styles.passwordToggle}
                >
                  <Ionicons
                    name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={20}
                    color="#666"
                  />
                </TouchableOpacity>
              </View>

              <View style={styles.divider} />

              <TouchableOpacity
                style={styles.forgotRow}
                onPress={() => navigation.navigate('ForgotPassword')}
              >
                <Text style={styles.forgotText}>Forgot Password?</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.actionSection}>
              <TouchableOpacity 
                style={[styles.loginButton, loading && { opacity: 0.7 }]} 
                onPress={handleLoginSubmit}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.loginButtonText}>Log In</Text>
                )}
              </TouchableOpacity>

              <View style={styles.footerRow}>
                <Text style={styles.footerText}>Don't have an account? </Text>
                <TouchableOpacity onPress={() => navigation.navigate('RealSignup')}>
                  <Text style={styles.signupLink}>Sign up</Text>
                </TouchableOpacity>
              </View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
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
  backgroundImageStyle: { 
    resizeMode: 'cover', 
    transform: [
      { scale: 1.2 }, 
      { translateY: 15 }, 
      { translateX: 6 }
    ] 
  },
  container: {
    flex: 1,
    paddingHorizontal: 24,
  },
  scrollContent: {
    flexGrow: 1, 
    paddingBottom: 20,
  },
  topBar: {
    height: 50,
    justifyContent: 'center',
    marginTop: 10,
  },
  backButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.5)',
    borderRadius: 20,
  },
  headerSection: {
    marginTop: 30,
    marginBottom: 40,
  },
  title: {
    fontFamily: 'Poppins-Bold',
    fontSize: 32,
    color: '#000',
  },
  subtitle: {
    fontFamily: 'Inter-Regular',
    fontSize: 16,
    color: '#444',
    marginTop: 5,
  },
  formCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.95)',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 4,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 56,
    paddingHorizontal: 18,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(0, 0, 0, 0.1)',
  },
  inputIcon: {
    marginRight: 12,
  },
  input: {
    flex: 1,
    height: '100%',
    fontFamily: 'Inter-Medium',
    fontSize: 16,
    color: '#000',
  },
  passwordToggle: { padding: 4, marginRight: 4 },
  forgotRow: {
    alignSelf: 'flex-end',
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  forgotText: {
    fontFamily: 'Inter-SemiBold',
    fontSize: 14,
    color: '#555',
    textDecorationLine: 'underline'
  },
  actionSection: {
    marginTop: 'auto', 
    paddingBottom: 20,
    paddingTop: 40,
    alignItems: 'center',
    gap: 20,
  },
  loginButton: {
    backgroundColor: '#000',
    borderRadius: 12,
    width: '100%',
    height: 56,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 8,
  },
  loginButtonText: {
    fontFamily: 'Poppins-Bold',
    fontSize: 16,
    color: '#fff',
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  footerText: {
    fontFamily: 'Inter-Medium', 
    fontSize: 14,
    color: '#333',
    textShadowColor: 'rgba(255, 255, 255, 0.9)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2, 
  },
  signupLink: {
    fontFamily: 'Poppins-SemiBold',
    fontSize: 15,
    color: '#000',
    textDecorationLine: 'underline',
    textShadowColor: 'rgba(255, 255, 255, 0.9)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3, 
    letterSpacing: 0.5,
  },
});

export default LoginScreen;