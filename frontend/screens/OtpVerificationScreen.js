import React, { useState } from 'react';
import { View, Text, StyleSheet, ImageBackground, TouchableOpacity, TextInput, KeyboardAvoidingView, Platform, ScrollView, Alert } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

const OtpVerificationScreen = ({ navigation, route }) => {
  const { t } = useTranslation();
  // Make sure these names match exactly what was sent from ForgotPassword
  const { email, otp, userName } = route.params;
  
  const [otpInput, setOtpInput] = useState('');

  const handleVerifyOTP = () => {
    // Debugging: This will show you in the console what the app thinks the OTP is
    console.log("Expected OTP:", otp);
    console.log("User Entered:", otpInput);

    if (otpInput.trim() === otp.toString()) {
      Alert.alert(t('success'), t('otp_verified'));
      navigation.navigate('NewPassword', { email: email, userName: userName });
    } else {
      Alert.alert(t('error'), t('incorrect_otp'));
    }
  };

  return (
    <ImageBackground source={require('../appPhoto/V1_background.png')} style={styles.background} imageStyle={styles.bgImageStyle}>
      <SafeAreaView style={styles.container}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
          <ScrollView contentContainerStyle={styles.scrollContent}>
            <View style={styles.headerSection}>
              <Text style={styles.title}>Verify Code</Text>
              <Text style={styles.subtitle}>Enter the 4-digit code sent to {email}</Text>
            </View>
            <View style={styles.otpContainer}>
              <TextInput
                style={styles.otpInput}
                placeholder="0000"
                value={otpInput}
                onChangeText={setOtpInput}
                keyboardType="number-pad"
                maxLength={4}
                letterSpacing={20}
              />
            </View>
            <TouchableOpacity style={styles.verifyButton} onPress={handleVerifyOTP}>
              <Text style={styles.verifyButtonText}>Verify & Proceed</Text>
            </TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ImageBackground>
  );
};

const styles = StyleSheet.create({
    background: { flex: 1 },
    bgImageStyle: { resizeMode: 'cover', transform: [{ scale: 1.2 }, { translateY: 15 }, { translateX: 6 }] },
    container: { flex: 1, paddingHorizontal: 24 },
    scrollContent: { flexGrow: 1, justifyContent: 'center' },
    headerSection: { marginBottom: 40 },
    title: { fontFamily: 'Poppins-Bold', fontSize: 32 },
    subtitle: { fontSize: 16, color: '#444' },
    otpContainer: { backgroundColor: 'white', borderRadius: 12, height: 80, justifyContent: 'center', marginBottom: 30 },
    otpInput: { textAlign: 'center', fontSize: 36, fontFamily: 'Poppins-Bold' },
    verifyButton: { backgroundColor: 'black', height: 56, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
    verifyButtonText: { color: 'white', fontFamily: 'Poppins-Bold', fontSize: 16 }
});
export default OtpVerificationScreen;