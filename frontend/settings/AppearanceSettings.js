import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { FontFamily, Color } from '../GlobalStyles';
import { useTranslation } from 'react-i18next';
import { useTripContext } from '../contexts/TripContext';
import { getThemeColors, commonStyles } from '../utils/theme';

const AppearanceSettings = ({ navigation }) => {
  const { t } = useTranslation();
  const { theme, saveTheme } = useTripContext();
  const themeColors = getThemeColors(theme);

  const themes = [
    {
      id: 'light',
      name: t('light_mode') || 'Light Mode',
      icon: 'sunny-outline',
      description: t('light_desc') || 'Classic bright look',
    },
    {
      id: 'dark',
      name: t('dark_mode') || 'Dark Mode',
      icon: 'moon-outline',
      description: t('dark_desc') || 'Easy on the eyes at night',
    },
  ];

  return (
    <View style={[styles.container, { backgroundColor: themeColors.background.primary }]}>
      <LinearGradient
        style={styles.topBar}
        locations={[0, 0.76]}
        colors={['#ae3cff', Color.colorPlum]}
      >
        <SafeAreaView edges={['top']}>
          <View style={styles.headerContainer}>
            <TouchableOpacity onPress={() => navigation.goBack()}>
              <Ionicons name="arrow-back" size={24} color={Color.colorWhite} />
            </TouchableOpacity>
            <Text style={styles.headerTitle}>{t('appearance') || 'Appearance'}</Text>
            <View style={{ width: 32 }} />
          </View>
        </SafeAreaView>
      </LinearGradient>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        <Text style={[styles.sectionTitle, { color: themeColors.text.primary }]}>
          {t('choose_theme') || 'Choose your theme'}
        </Text>

        <View style={styles.themeList}>
          {themes.map((item) => {
            const isSelected = theme === item.id;
            return (
              <TouchableOpacity
                key={item.id}
                style={[
                  styles.themeItem,
                  {
                    backgroundColor: isSelected ? themeColors.interactive.primary : themeColors.background.secondary,
                    borderColor: isSelected ? themeColors.interactive.primary : themeColors.border.light,
                  },
                ]}
                onPress={() => saveTheme(item.id)}
              >
                <View style={styles.themeLeft}>
                  <View style={[
                    styles.iconCircle,
                    {
                      backgroundColor: isSelected ? themeColors.text.inverse : themeColors.background.tertiary,
                    }
                  ]}>
                    <Ionicons 
                      name={item.icon} 
                      size={24} 
                      color={isSelected ? themeColors.interactive.primary : themeColors.text.secondary} 
                    />
                  </View>
                  <View>
                    <Text style={[styles.themeName, { color: themeColors.text.primary }]}>
                        {item.name}
                    </Text>
                    <Text style={[styles.themeDesc, { color: themeColors.text.secondary }]}>{item.description}</Text>
                  </View>
                </View>
                {isSelected && (
                  <Ionicons name="checkmark-circle" size={26} color={themeColors.interactive.primary} />
                )}
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={[styles.previewCard, { backgroundColor: themeColors.background.secondary }]}>
           <Ionicons name="information-circle-outline" size={20} color={themeColors.text.secondary} />
           <Text style={[styles.previewText, { color: themeColors.text.secondary }]}>
             {t('theme_note') || "Changing the theme will update all screens in the app instantly."}
           </Text>
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  topBar: { width: '100%', paddingBottom: 12 },
  headerContainer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12 },
  headerTitle: { fontSize: 20, fontFamily: FontFamily.interSemiBold, color: Color.colorWhite },
  scrollContent: { padding: 20 },
  sectionTitle: { fontSize: 16, fontFamily: FontFamily.interSemiBold, marginBottom: 20, textAlign: 'center' },
  
  themeList: { gap: 12 },
  themeItem: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    justifyContent: 'space-between', 
    padding: 16, 
    borderRadius: 16,
    borderWidth: 2,
    borderColor: 'transparent'
  },
  
  themeLeft: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconCircle: { width: 48, height: 48, borderRadius: 24, justifyContent: 'center', alignItems: 'center' },
  
  themeName: { fontSize: 16, fontFamily: FontFamily.interSemiBold },
  themeDesc: { fontSize: 12, marginTop: 2 },
  
  previewCard: { flexDirection: 'row', padding: 20, borderRadius: 12, marginTop: 30, gap: 10, alignItems: 'center' },
  previewText: { flex: 1, fontSize: 13, lineHeight: 18 }
});

export default AppearanceSettings;