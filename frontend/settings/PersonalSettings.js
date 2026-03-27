import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TextInput, TouchableOpacity, ScrollView, ActivityIndicator, Alert } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { FontFamily, Color } from '../GlobalStyles';
import { adjustColor, IconWallpaper, useThemeColor } from '../utils/themeUtils';
import { useAuth } from '../contexts/AuthContext';
import { useApiClient } from '../utils/apiClient';
import Constants from 'expo-constants';
import { useTranslation } from 'react-i18next';

const API_BASE_URL = Constants.expoConfig?.extra?.backendUrl || 'http://localhost:5000';


const PersonalSettings = ({ navigation, route }) => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { apiFetch } = useApiClient();
  const theme = useThemeColor();
  
  // State for the real data from DB
  const [fullName, setFullName] = useState('');
  const [age, setAge] = useState('');
  const [loading, setLoading] = useState(true);

  // Similar to your Profile.js: Load data once the user is available
  useEffect(() => {
    if (user?.user_id) {
      fetchUserData(user.user_id);
    }
  }, [user?.user_id]);

  const fetchUserData = async (id) => {
    try {
      setLoading(true);
      // Fetch the full record from your users table
        const data = await apiFetch(`${API_BASE_URL}/api/user/profile`);      
      if (data) {
        setFullName(data.full_name || '');
        setAge(data.age ? data.age.toString() : '');
      }
    } catch (error) {
      console.error('Error loading personal details:', error);
    } finally {
      setLoading(false);
    }
  };

return (
  <View style={styles.container}>
    <LinearGradient style={styles.topBar} colors={[theme.primary, theme.light]}>
      <IconWallpaper plan={theme.plan} />
      <SafeAreaView edges={['top']} style={styles.headerContainer}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <Ionicons name="arrow-back" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('personal_details')}</Text>
        <View style={{ width: 24 }} /> 
      </SafeAreaView>
    </LinearGradient>

    {loading ? (
      <ActivityIndicator size="large" color={theme.primary} style={{ marginTop: 50 }} />
    ) : (
      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        {/* Full Name Section */}
        <View style={styles.inputWrapper}>
          <Text style={styles.label}>{t('full_name')}</Text>
          <View style={[styles.inputContainer, { borderBottomColor: theme.primary }]}>
            <Ionicons name="person-outline" size={20} color={theme.dark} style={styles.inputIcon} />
            <TextInput
              style={styles.input}
              value={fullName}
              editable={false}
              placeholder={t('no_name_set')}
              placeholderTextColor="#999"
            />
          </View>
        </View>

        {/* Age Section */}
        <View style={styles.inputWrapper}>
          <Text style={styles.label}>{t('age')}</Text>
          <View style={[styles.inputContainer, { borderBottomColor: theme.primary }]}>
            <Ionicons name="calendar-outline" size={20} color={theme.dark} style={styles.inputIcon} />
            <TextInput
              style={styles.input}
              value={age}
              editable={false}
              placeholder={t('no_age_set')}
              placeholderTextColor="#999"
            />
          </View>
        </View>
      </ScrollView>
    )}
  </View>
);
};

const styles = StyleSheet.create({
  container: { 
    flex: 1, 
    backgroundColor: '#fff' 
  },
  topBar: { 
    width: '100%', 
    paddingBottom: 12 
  },
  headerContainer: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    justifyContent: 'space-between', 
    paddingHorizontal: 16, 
    paddingVertical: 12 
  },
  headerTitle: { 
    fontSize: 18, 
    color: '#fff', 
    fontFamily: FontFamily.interSemiBold 
  },
  backButton: {
    padding: 4
  },
  scrollContent: { 
    padding: 20 
  },
  inputWrapper: { 
    marginBottom: 24 
  },
  label: { 
    fontSize: 14, 
    color: '#666', 
    marginBottom: 8, 
    fontFamily: FontFamily.interMedium 
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f8f8f8',
    borderRadius: 12,
    paddingHorizontal: 15,
    height: 55,
    borderBottomWidth: 1,
    borderBottomColor: '#ae3cff',
  },
  inputIcon: {
    marginRight: 10
  },
  input: { 
    flex: 1,
    fontSize: 16, 
    color: '#333',
    fontFamily: FontFamily.interRegular 
  }
});

export default PersonalSettings;