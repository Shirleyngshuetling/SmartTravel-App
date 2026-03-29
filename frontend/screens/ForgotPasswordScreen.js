import React, { useState } from 'react';
import { 
  View, Text, StyleSheet, ImageBackground, TouchableOpacity, 
  TextInput, KeyboardAvoidingView, Platform, ScrollView, Alert, ActivityIndicator 
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { useTranslation } from 'react-i18next';

const API_BASE_URL = Constants.expoConfig?.extra?.backendUrl || 'http://localhost:5000';

const ForgotPasswordScreen = ({ navigation, route }) => {
  const { t } = useTranslation();
const [email, setEmail] = useState(route.params?.email || '');
  const [isLoading, setIsLoading] = useState(false);

  const OTP_API_URL = `${API_BASE_URL}/api/otp/send_recovery_email`;

  const handleSendOTP = async () => {
    if (!email) { Alert.alert(t('error'), t('enter_email')); return; }

    setIsLoading(true);
    const generatedOtp = Math.floor(1000 + Math.random() * 9000).toString();
    
    try {
      const response = await fetch(OTP_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recipient_email: email.toLowerCase(), OTP: generatedOtp }),
      });

      if (response.ok) {
        navigation.navigate('OTPVerificationPage', { email: email, otp: generatedOtp });
      } else {
        Alert.alert(t('error'), t('email_not_sent'));
      }
    } catch (error) { Alert.alert(t('error'), t('otp_server_down')); }
    finally { setIsLoading(false); }
};

  return (
    <ImageBackground source={require('../appPhoto/V1_background.png')} style={styles.background} imageStyle={styles.bgImageStyle}>
      <SafeAreaView style={styles.container}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
          <ScrollView contentContainerStyle={styles.scrollContent}>
            <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
              <Ionicons name="chevron-back" size={28} color="#000" />
            </TouchableOpacity>
            
            <View style={styles.headerSection}>
              <Text style={styles.title}>Forgot Password?</Text>
              <Text style={styles.subtitle}>Enter your email to receive a 4-digit verification code.</Text>
            </View>

            <View style={styles.formSection}>
              <View style={styles.inputContainer}>
                <Ionicons name="mail-outline" size={20} color="#666" style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  placeholder="Email Address"
                  value={email}
                  onChangeText={setEmail}
                  autoCapitalize="none"
                  keyboardType="email-address"
                />
              </View>
            </View>

            <View style={styles.actionSection}>
              <TouchableOpacity style={styles.resetButton} onPress={handleSendOTP} disabled={isLoading}>
                {isLoading ? <ActivityIndicator color="#fff" /> : <Text style={styles.resetButtonText}>Send OTP</Text>}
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
  bgImageStyle: { resizeMode: 'cover' },
  container: { flex: 1, paddingHorizontal: 24 },
  scrollContent: { flexGrow: 1 },
  backButton: { width: 40, height: 40, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.5)', borderRadius: 20, marginTop: 10 },
  headerSection: { marginTop: 30, marginBottom: 40 },
  title: { fontFamily: 'Poppins-Bold', fontSize: 32, color: '#000' },
  subtitle: { fontFamily: 'Inter-Regular', fontSize: 16, color: '#444', marginTop: 10 },
  formSection: { gap: 20 },
  inputContainer: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255, 255, 255, 0.8)', borderRadius: 12, height: 56, paddingHorizontal: 15, borderWidth: 1, borderColor: '#fff' },
  inputIcon: { marginRight: 10 },
  input: { flex: 1, height: '100%', fontFamily: 'Inter-Medium', fontSize: 16 },
  actionSection: { marginTop: 'auto', paddingBottom: 40 },
  resetButton: { backgroundColor: '#000', borderRadius: 12, height: 56, justifyContent: 'center', alignItems: 'center' },
  resetButtonText: { fontFamily: 'Poppins-Bold', fontSize: 16, color: '#fff' },
});

export default ForgotPasswordScreen;