import React, { useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ImageBackground,
  TouchableOpacity,
  TextInput,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView
} from 'react-native';
import Constants from 'expo-constants';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

const API_BASE_URL = Constants.expoConfig?.extra?.backendUrl || 'http://localhost:5000';

const validatePassword = (value) => {
  if (!value) return 'Password is required';
  if (value.length < 8) return 'Password must be at least 8 characters';
  if (!/[A-Z]/.test(value)) return 'Password must contain at least one uppercase letter';
  if (!/[a-z]/.test(value)) return 'Password must contain at least one lowercase letter';
  if (!/[0-9]/.test(value)) return 'Password must contain at least one number';
  if (!/[^a-zA-Z0-9]/.test(value)) return 'Password must contain at least one special character e.g. !@#$%';
  return null;
};

const getPasswordStrength = (value) => {
  if (!value) return { score: 0, label: '', color: '#ddd' };

  let score = 0;
  if (value.length >= 8) score++;
  if (/[A-Z]/.test(value)) score++;
  if (/[a-z]/.test(value)) score++;
  if (/[0-9]/.test(value)) score++;
  if (/[^a-zA-Z0-9]/.test(value)) score++;

  if (score <= 2) return { score, label: 'Weak', color: '#8a1307' };
  if (score === 3) return { score, label: 'Fair', color: '#f39c12' };
  if (score === 4) return { score, label: 'Good', color: '#27ae60' };
  return { score, label: 'Strong', color: '#124f2c' };
};

const errorStyles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    marginTop: -2,
    marginBottom: 10,
    paddingHorizontal: 12,
    paddingRight: 16,
    paddingVertical: 6,
    backgroundColor: 'rgba(255, 245, 244, 0.92)',
    borderColor: 'rgba(231, 76, 60, 0.32)',
    borderWidth: 1,
    borderRadius: 10,
  },
  icon: {
    marginRight: 6,
    flexShrink: 0,
  },
  text: {
    fontSize: 12,
    lineHeight: 16,
    color: '#8f1d14',
    flex: 1,
    flexShrink: 1,
  },
});

const FieldError = ({ message }) => {
  if (!message) return null;

  return (
    <View style={errorStyles.container}>
      <Ionicons
        name="alert-circle-outline"
        size={13}
        color="#e74c3c"
        style={errorStyles.icon}
      />
      <Text style={errorStyles.text}>{message}</Text>
    </View>
  );
};

const ResetPasswordScreen = ({ navigation, route }) => {
  const { t } = useTranslation();
  const { resetToken } = route.params || {};
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [touched, setTouched] = useState({});
  const scrollViewRef = useRef(null);
  const cardYRef = useRef(0);
  const fieldYRef = useRef({});

  const validateConfirmPassword = (value) => {
    if (!value) return 'Please confirm your password';
    if (value !== newPassword) return t('passwords_do_not_match');
    return null;
  };

  const errors = {
    newPassword: validatePassword(newPassword),
    confirmPassword: validateConfirmPassword(confirmPassword),
  };

  const passwordStrength = getPasswordStrength(newPassword);
  const hasAnyError = Object.values(errors).some(Boolean);

  const markTouched = (field) => setTouched((prev) => ({ ...prev, [field]: true }));

  const setFieldY = (field, y) => {
    fieldYRef.current[field] = y;
  };

  const scrollFieldIntoView = (field, topPadding = 120) => {
    const fieldY = fieldYRef.current[field];
    if (typeof fieldY !== 'number') return;

    const targetY = Math.max(0, cardYRef.current + fieldY - topPadding);
    const animateScroll = () => {
      scrollViewRef.current?.scrollTo({ y: targetY, animated: true });
    };

    requestAnimationFrame(animateScroll);
    setTimeout(animateScroll, 180);
  };

  const fieldBorderColor = (field) => {
    if (!touched[field]) return '#ddd';
    return errors[field] ? '#e74c3c' : '#2ecc71';
  };


  const handleResetPassword = async () => {
    if (!resetToken) {
      Alert.alert(t('error'), 'Password reset session expired. Please request a new code.');
      return;
    }

    setTouched({ newPassword: true, confirmPassword: true });
    if (hasAnyError) {
      Alert.alert(t('error'), 'Check the highlighted password fields before continuing.');
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/api/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resetToken, newPassword }),
      });

      const payload = await response.json().catch(() => ({}));

      if (response.ok) {
        Alert.alert(t('success'), t('password_updated'), [
          { text: 'Login', onPress: () => navigation.navigate('RealLogin') }
        ]);
      } else {
        Alert.alert(t('error'), payload.message || t('failed_to_update_password'));
      }
    } catch (error) {
      Alert.alert(t('error'), t('server_unreachable'));
    } finally { setLoading(false); }
  };
  
  return (
    <ImageBackground source={require('../appPhoto/V1_background.png')} style={styles.background} imageStyle={styles.backgroundImageStyle}>
      <SafeAreaView style={styles.container}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.keyboardView}
        >
          <ScrollView
            ref={scrollViewRef}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
            automaticallyAdjustKeyboardInsets
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.topBar}>
              <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <Ionicons name="chevron-back" size={28} color="#000" />
              </TouchableOpacity>
            </View>

            <View
              style={styles.combinedCard}
              onLayout={(event) => {
                cardYRef.current = event.nativeEvent.layout.y;
              }}
            >
              <Text style={styles.title}>New Password</Text>
              <Text style={styles.subtitle}>Choose a secure password for your account.</Text>

              <View
                style={[styles.inputRow, { borderColor: fieldBorderColor('newPassword') }]}
                onLayout={(event) => setFieldY('newPassword', event.nativeEvent.layout.y)}
              >
                <Ionicons name="lock-closed-outline" size={20} color="#666" style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  placeholder="New Password"
                  secureTextEntry
                  value={newPassword}
                  onChangeText={setNewPassword}
                  onFocus={() => scrollFieldIntoView('newPassword', 130)}
                  onBlur={() => markTouched('newPassword')}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                {touched.newPassword && (
                  errors.newPassword
                    ? <Ionicons name="close-circle" size={18} color="#e74c3c" />
                    : <Ionicons name="checkmark-circle" size={18} color="#2ecc71" />
                )}
              </View>
              {touched.newPassword && <FieldError message={errors.newPassword} />}

              {newPassword.length > 0 && (
                <View style={styles.strengthContainer}>
                  <View style={styles.strengthBarRow}>
                    {[1, 2, 3, 4, 5].map((i) => (
                      <View
                        key={i}
                        style={[
                          styles.strengthSegment,
                          { backgroundColor: i <= passwordStrength.score ? passwordStrength.color : '#e0e0e0' }
                        ]}
                      />
                    ))}
                  </View>
                  <Text style={[styles.strengthLabel, { color: passwordStrength.color }]}>
                    {passwordStrength.label}
                  </Text>
                </View>
              )}

              {(touched.newPassword || newPassword.length > 0) && (
                <View style={styles.requirementsBox}>
                  {[
                    { label: 'At least 8 characters', met: newPassword.length >= 8 },
                    { label: 'One uppercase letter (A-Z)', met: /[A-Z]/.test(newPassword) },
                    { label: 'One lowercase letter (a-z)', met: /[a-z]/.test(newPassword) },
                    { label: 'One number (0-9)', met: /[0-9]/.test(newPassword) },
                    { label: 'One special character (!@#$%...)', met: /[^a-zA-Z0-9]/.test(newPassword) },
                  ].map(({ label, met }) => (
                    <View key={label} style={styles.requirementRow}>
                      <Ionicons
                        name={met ? 'checkmark-circle' : 'ellipse-outline'}
                        size={14}
                        color={met ? '#2ecc71' : '#bbb'}
                      />
                      <Text style={[styles.requirementText, met && styles.requirementMet]}>
                        {label}
                      </Text>
                    </View>
                  ))}
                </View>
              )}

              <View
                style={[styles.inputRow, { borderColor: fieldBorderColor('confirmPassword') }]}
                onLayout={(event) => setFieldY('confirmPassword', event.nativeEvent.layout.y)}
              >
                <Ionicons name="shield-checkmark-outline" size={20} color="#666" style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  placeholder="Confirm Password"
                  secureTextEntry
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  onFocus={() => scrollFieldIntoView('confirmPassword', 110)}
                  onBlur={() => markTouched('confirmPassword')}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                {touched.confirmPassword && (
                  errors.confirmPassword
                    ? <Ionicons name="close-circle" size={18} color="#e74c3c" />
                    : <Ionicons name="checkmark-circle" size={18} color="#2ecc71" />
                )}
              </View>
              {touched.confirmPassword && <FieldError message={errors.confirmPassword} />}

              <TouchableOpacity
                style={[styles.button, loading && { opacity: 0.7 }]}
                onPress={handleResetPassword}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color="white" />
                ) : (
                  <Text style={styles.buttonText}>Update Password</Text>
                )}
              </TouchableOpacity>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ImageBackground>
  );
};

const styles = StyleSheet.create({
  background: { flex: 1, width: '100%', height: '100%' },
  backgroundImageStyle: {
    resizeMode: 'cover',
    transform: [{ scale: 1.2 }, { translateY: 15 }, { translateX: 6 }],
  },
  keyboardView: { flex: 1 },
  container: { flex: 1, paddingHorizontal: 24 },
  scrollContent: { flexGrow: 1, paddingBottom: 96 },
  topBar: { height: 50, justifyContent: 'center', marginTop: 10 },
  backButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.5)',
    borderRadius: 20,
  },
  title: { fontFamily: 'Poppins-Bold', fontSize: 32, color: '#000' },
  subtitle: { fontFamily: 'Inter-Regular', fontSize: 16, color: '#444', marginTop: 6, marginBottom: 18 },
  combinedCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.82)',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.95)',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 4,
    padding: 20,
  },
  inputRow: {
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    minHeight: 56,
    borderRadius: 12,
    paddingHorizontal: 15,
    marginBottom: 4,
    borderWidth: 1.5,
    flexDirection: 'row',
    alignItems: 'center'
  },
  inputIcon: { marginRight: 10 },
  input: { flex: 1, height: 44, color: '#000' },
  strengthContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    marginBottom: 8,
    gap: 8,
  },
  strengthBarRow: { flex: 1, flexDirection: 'row', gap: 4 },
  strengthSegment: { flex: 1, height: 4, borderRadius: 2 },
  strengthLabel: { fontSize: 12, minWidth: 44, textAlign: 'right' },
  requirementsBox: {
    marginHorizontal: 2,
    marginBottom: 12,
    paddingHorizontal: 10,
    paddingVertical: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.78)',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.92)',
    gap: 4,
  },
  requirementRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  requirementText: { fontSize: 12, color: '#aaa' },
  requirementMet: { color: '#555' },
  button: {
    backgroundColor: 'black',
    height: 56,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 8,
  },
  buttonText: { color: 'white', fontWeight: 'bold' }
});

export default ResetPasswordScreen;