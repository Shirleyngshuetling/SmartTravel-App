import React from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { FontFamily, Color } from '../GlobalStyles';
import { adjustColor, IconWallpaper, useThemeColor } from '../utils/themeUtils';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '../utils/apiClient';
import Constants from 'expo-constants';

const API_BASE_URL = Constants.expoConfig?.extra?.backendUrl || 'http://localhost:5000';

const LanguageSettings = ({ navigation }) => {
  const { t, i18n } = useTranslation();
  const theme = useThemeColor();
  const { apiFetch } = useApiClient();

  const languages = [
    { id: 1, name: 'English', sub: 'United States', code: 'en' },
    { id: 2, name: 'Español', sub: 'España', code: 'es' },
    { id: 3, name: 'Français', sub: 'France', code: 'fr' },
    { id: 4, name: 'Deutsch', sub: 'Deutschland', code: 'de' },
    { id: 5, name: 'Italiano', sub: 'Italia', code: 'it' },
    { id: 6, name: 'الْعَرَبِيَّة', sub: 'العالم العربي', code: 'ar' },
    { id: 7, name: '中文', sub: '中国', code: 'zh' },
  ];

  // Fix: Always use a fallback to prevent 'undefined' crashes
  const currentLanguage = i18n?.language || 'en';

  const handleLanguageChange = (code) => {
    i18n.changeLanguage(code);
    apiFetch(`${API_BASE_URL}/api/user/profile`, {
      method: 'PATCH',
      body: JSON.stringify({ preferred_language: code }),
    }).catch((err) => console.warn('Failed to save language preference:', err.message));
  };

  return (
    <View style={styles.container}>
      <LinearGradient style={styles.topBar} locations={[0, 0.76]} colors={[theme.primary, theme.light]}>
        <IconWallpaper plan={theme.plan} />
        <SafeAreaView edges={['top']} style={styles.safeArea}>
          <View style={styles.headerContainer}>
            <TouchableOpacity onPress={() => navigation.goBack()}>
              <Ionicons name="arrow-back" size={24} color={Color.colorWhite} />
            </TouchableOpacity>
            <Text style={styles.headerTitle}>{t('language')}</Text>
            <View style={{ width: 32 }} />
          </View>
        </SafeAreaView>
      </LinearGradient>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        <Text style={styles.description}>{t('select_language_desc')}</Text>
        
        {languages.map((lang) => {
          // Check if this specific language is the one active
          const isSelected = currentLanguage.startsWith(lang.code);

          return (
            <TouchableOpacity 
              key={lang.id} 
              style={[
                styles.item,
                isSelected && styles.itemSelected,
                isSelected && { backgroundColor: theme.veryLight, borderColor: theme.primary }
              ]}
              onPress={() => handleLanguageChange(lang.code)}
            >
              <View>
                <Text style={styles.itemName}>{lang.name}</Text>
                <Text style={styles.itemSub}>{lang.sub}</Text>
              </View>
              {isSelected && (
                <Ionicons name="checkmark-circle" size={24} color={theme.primary} />
              )}
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  topBar: { width: '100%', paddingBottom: 12 },
  safeArea: { paddingTop: 6 },
  headerContainer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12 },
  headerTitle: { fontSize: 20, fontFamily: FontFamily.interSemiBold, color: Color.colorWhite },
  scrollContent: { paddingHorizontal: 20, paddingTop: 20 },
  description: { fontSize: 14, color: '#666', marginBottom: 20, textAlign: 'center' },
  item: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#f8f8f8', padding: 18, borderRadius: 12, marginBottom: 12, borderWidth: 2, borderColor: 'transparent' },
  itemSelected: { backgroundColor: '#f3e8ff', borderColor: '#C1AAFB' },
  itemName: { fontSize: 16, fontFamily: FontFamily.interSemiBold, color: Color.colorBlack },
  itemSub: { fontSize: 13, color: '#666' }
});

export default LanguageSettings;