import React, { useState } from 'react';
import { View, Text, StyleSheet, TextInput, TouchableOpacity, Alert, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { adjustColor, IconWallpaper, useThemeColor } from '../utils/themeUtils';
import { useAuth } from '../contexts/AuthContext';
import { useTranslation } from 'react-i18next';
import Constants from 'expo-constants';

const API_BASE_URL = Constants.expoConfig?.extra?.backendUrl || 'http://localhost:5000';

const ChangeEmail = ({ navigation }) => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const theme = useThemeColor();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [loading, setLoading] = useState(false);

  const handleUpdateEmail = async () => {
    if (!currentPassword || !newEmail) {
      Alert.alert(t('error'), t('fill_in_all_fields'));
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/api/auth/update-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          userId: user.user_id, 
          currentPassword, 
          newEmail 
        }),
      });

      if (response.ok) {
        Alert.alert(t('success'), t('email_updated'));
        navigation.goBack();
      } else {
        const data = await response.json();
        Alert.alert(t('error'), data.message || t('failed_to_update_email'));
      }
    } catch (err) {
      Alert.alert(t('error'), t('could_not_connect_server'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Update Email Address</Text>
      
      <TextInput 
        style={styles.input} 
        placeholder="Enter Current Password" 
        secureTextEntry 
        onChangeText={setCurrentPassword} 
      />
      <TextInput 
        style={styles.input} 
        placeholder="Enter New Email" 
        keyboardType="email-address"
        onChangeText={setNewEmail} 
      />

      <TouchableOpacity style={[styles.button, { backgroundColor: theme.primary }]} onPress={handleUpdateEmail} disabled={loading}>
        {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Save New Email</Text>}
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20, backgroundColor: '#fff', justifyContent: 'center' },
  title: { fontSize: 22, fontWeight: 'bold', marginBottom: 20, textAlign: 'center' },
  input: { backgroundColor: '#f8f8f8', padding: 16, borderRadius: 12, marginBottom: 15, borderWidth: 1, borderColor: '#eee' },
  button: { backgroundColor: '#ae3cff', padding: 18, borderRadius: 12, alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: 'bold', fontSize: 16 }
});

export default ChangeEmail;