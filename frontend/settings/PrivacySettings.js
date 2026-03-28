import React, { useState } from 'react';
import { View, Text, StyleSheet, Switch, TouchableOpacity, ScrollView } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { FontFamily, Color } from '../GlobalStyles';
import { adjustColor, IconWallpaper, useThemeColor } from '../utils/themeUtils';
import { useTranslation } from 'react-i18next';

const PrivacySettings = ({ navigation }) => {
  const { t } = useTranslation();
  const theme = useThemeColor();

  const [analytics, setAnalytics] = useState(true);
  const [personalizedAds, setPersonalizedAds] = useState(false);

  const PrivacyOption = ({ title, description, value, onValueChange }) => (
    <View style={styles.optionCard}>
      <View style={styles.optionTextContainer}>
        <Text style={styles.optionTitle}>{title}</Text>
        <Text style={styles.optionDescription}>{description}</Text>
      </View>
      <Switch
        trackColor={{ false: '#ddd', true: '#d9c4f0' }}
        thumbColor={value ? theme.primary : '#f4f3f4'}
        onValueChange={onValueChange}
        value={value}
      />
    </View>
  );

  return (
    <View style={styles.container}>
      <LinearGradient style={styles.topBar} colors={[theme.primary, theme.light]}>
        <IconWallpaper plan={theme.plan} />
        <SafeAreaView edges={['top']} style={styles.headerContainer}>
          <TouchableOpacity onPress={() => navigation.goBack()}>
            <Ionicons name="arrow-back" size={24} color={Color.colorWhite} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{t('privacy')}</Text>
          <View style={{ width: 32 }} />
        </SafeAreaView>
      </LinearGradient>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        <Text style={styles.sectionLabel}>Data Preferences</Text>
        
        <PrivacyOption 
          title={t('usage_analytics')} 
          description={t('analytics_desc')}
          value={analytics}
          onValueChange={setAnalytics}
        />

        <PrivacyOption 
          title={t('personalized_recommendations')} 
          description={t('recommendations_desc')}
          value={personalizedAds}
          onValueChange={setPersonalizedAds}
        />

        <Text style={[styles.sectionLabel, { marginTop: 20 }]}>Your Data</Text>
        
        <TouchableOpacity style={styles.actionItem}>
          <Ionicons name="download-outline" size={20} color={theme.dark} />
          <Text style={styles.actionText}>{t('download_data')}</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.actionItem}>
          <Ionicons name="trash-outline" size={20} color="#ff4d4d" />
          <Text style={[styles.actionText, { color: '#ff4d4d' }]}>{t('delete_account')}</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  topBar: { width: '100%', paddingBottom: 12 },
  headerContainer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12 },
  headerTitle: { fontSize: 20, fontFamily: FontFamily.interSemiBold, color: Color.colorWhite },
  scrollContent: { padding: 20 },
  sectionLabel: { fontSize: 13, textTransform: 'uppercase', color: '#999', marginBottom: 12, letterSpacing: 1 },
  optionCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#f8f8f8', padding: 16, borderRadius: 12, marginBottom: 12 },
  optionTextContainer: { flex: 1, paddingRight: 10 },
  optionTitle: { fontSize: 16, fontFamily: FontFamily.interSemiBold, color: Color.colorBlack, marginBottom: 4 },
  optionDescription: { fontSize: 13, color: '#666', lineHeight: 18 },
  actionItem: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#f8f8f8', padding: 18, borderRadius: 12, marginBottom: 12 },
  actionText: { marginLeft: 12, fontSize: 15, fontFamily: FontFamily.interMedium, color: Color.colorBlack }
});

export default PrivacySettings;