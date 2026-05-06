import React, { useState } from 'react';
import { View, Text, StyleSheet, ImageBackground, TouchableOpacity, TextInput, KeyboardAvoidingView, Platform, ScrollView, Alert, ActivityIndicator } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';

const API_BASE_URL = Constants.expoConfig?.extra?.backendUrl || 'http://localhost:5000';

const OtpVerificationScreen = ({ navigation, route }) => {
  const { t } = useTranslation();
  const { challengeId, deliveryHint } = route.params || {};
  
  const [otpInput, setOtpInput] = useState('');
  const [loading, setLoading] = useState(false);

  const verifyOtpUrl = `${API_BASE_URL}/api/otp/verify-password-reset-otp`;

  const handleVerifyOTP = async () => {
    if (!challengeId) {
      Alert.alert(t('error'), 'Password reset session expired. Please request a new code.');
      return;
    }

    if (!otpInput.trim()) {
      Alert.alert(t('error'), t('incorrect_otp'));
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(verifyOtpUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          challengeId,
          otp: otpInput.trim(),
        }),
      });

      const payload = await response.json().catch(() => ({}));

      if (!response.ok || !payload.resetToken) {
        Alert.alert(t('error'), payload.message || t('incorrect_otp'));
        return;
      }

      Alert.alert(t('success'), t('otp_verified'));
      navigation.navigate('NewPassword', { resetToken: payload.resetToken });
    } catch {
      Alert.alert(t('error'), t('otp_server_down'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <ImageBackground source={require('../appPhoto/V1_background.png')} style={styles.background} imageStyle={styles.bgImageStyle}>
      <SafeAreaView style={styles.container}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <Ionicons name="chevron-back" size={28} color="#000" />
        </TouchableOpacity>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
          <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <View style={styles.cardCenterWrap}>
              <View style={styles.combinedCard}>
                <Text style={styles.title}>Verify Code</Text>
                <Text style={styles.subtitle}>Enter the verification code sent to {deliveryHint || 'your email'}</Text>

                <View style={styles.otpContainer}>
                  <TextInput
                    style={styles.otpInput}
                    placeholder="000000"
                    placeholderTextColor="#9aa0a6"
                    value={otpInput}
                    onChangeText={setOtpInput}
                    keyboardType="number-pad"
                    maxLength={8}
                    letterSpacing={16}
                  />
                </View>

                <TouchableOpacity style={[styles.verifyButton, loading && { opacity: 0.7 }]} onPress={handleVerifyOTP} disabled={loading}>
                  {loading ? <ActivityIndicator color="white" /> : <Text style={styles.verifyButtonText}>Verify & Proceed</Text>}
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
  background: { flex: 1, width: '100%', height: '100%' },
  bgImageStyle: { resizeMode: 'cover', transform: [{ scale: 1.2 }, { translateY: 15 }, { translateX: 6 }] },
  container: { flex: 1, paddingHorizontal: 24 },
  scrollContent: { flexGrow: 1, paddingBottom: 20 },
  cardCenterWrap: { flex: 1, justifyContent: 'center' },
  backButton: {
    position: 'absolute',
    top: 60,
    left: 24,
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.5)',
    borderRadius: 20,
    zIndex: 10,
  },
  title: { fontFamily: 'Poppins-Bold', fontSize: 32, color: '#000' },
  subtitle: { fontFamily: 'Inter-Regular', fontSize: 16, color: '#444', marginTop: 6, marginBottom: 18, lineHeight: 22 },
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
  otpContainer: {
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderRadius: 14,
    minHeight: 82,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.08)',
  },
  otpInput: { textAlign: 'center', fontSize: 34, fontFamily: 'Poppins-Bold', color: '#000' },
  verifyButton: {
    backgroundColor: 'black',
    height: 56,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 18,
  },
  verifyButtonText: { color: 'white', fontFamily: 'Poppins-Bold', fontSize: 16 }
});
export default OtpVerificationScreen;