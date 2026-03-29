import React, { useState } from 'react';
import { View, Text, StyleSheet, ImageBackground, TouchableOpacity, TextInput, Alert, ActivityIndicator } from 'react-native';
import Constants from 'expo-constants';
import { useTranslation } from 'react-i18next';

const API_BASE_URL = Constants.expoConfig?.extra?.backendUrl || 'http://localhost:5000';

const ResetPasswordScreen = ({ navigation, route }) => {
  const { t } = useTranslation();
  const { email } = route.params; // email passed from OTP page
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);


  const handleResetPassword = async () => {
    if (newPassword !== confirmPassword) {
      Alert.alert(t('error'), t('passwords_do_not_match'));
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/api/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email, newPassword: newPassword }),
      });

      if (response.ok) {
        Alert.alert(t('success'), t('password_updated'), [
          { text: 'Login', onPress: () => navigation.navigate('RealLogin') }
        ]);
      } else {
        Alert.alert(t('error'), t('failed_to_update_password'));
      }
    } catch (error) {
      Alert.alert(t('error'), t('server_unreachable'));
    } finally { setLoading(false); }
  };
  
  return (
    <ImageBackground source={require('../appPhoto/V1_background.png')} style={styles.background}>
      <View style={styles.container}>
        <Text style={styles.title}>New Password</Text>
        <Text style={styles.subtitle}>Setting password for: {email}</Text>
        
        <TextInput 
          style={styles.input} 
          placeholder="New Password" 
          secureTextEntry 
          value={newPassword}
          onChangeText={setNewPassword} 
        />
        <TextInput 
          style={styles.input} 
          placeholder="Confirm Password" 
          secureTextEntry 
          value={confirmPassword}
          onChangeText={setConfirmPassword} 
        />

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
    </ImageBackground>
  );
};

const styles = StyleSheet.create({
    background: { flex: 1 },
    container: { flex: 1, padding: 24, justifyContent: 'center' },
    title: { fontSize: 32, fontWeight: 'bold', color: '#000', marginBottom: 10 },
    subtitle: { fontSize: 14, color: '#666', marginBottom: 20 },
    input: { backgroundColor: 'white', height: 56, borderRadius: 12, paddingHorizontal: 15, marginBottom: 15, borderWidth: 1, borderColor: '#ddd' },
    button: { backgroundColor: 'black', height: 56, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
    buttonText: { color: 'white', fontWeight: 'bold' }
});

export default ResetPasswordScreen;