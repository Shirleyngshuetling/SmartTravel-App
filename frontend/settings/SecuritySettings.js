import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { FontFamily, Color } from '../GlobalStyles';
import { adjustColor, IconWallpaper, useThemeColor } from '../utils/themeUtils';
import { useAuth } from '../contexts/AuthContext';
import { useTranslation } from 'react-i18next';

const SecuritySettings = ({ navigation }) => {
  const { user } = useAuth();
  const { t } = useTranslation(); // 1. Hook must be called first
  const theme = useThemeColor();

  // 2. Define the array INSIDE the component so it can use the 't' function
  const securityItems = [
    { 
      title: t('change_password'), 
      key: 'change_password', // Better to use a static key for logic checks
      icon: 'key-outline', 
      screen: 'ForgotPassword' 
    },
    { 
      title: t('change_email'), 
      key: 'change_email', 
      icon: 'mail-outline', 
      screen: 'ChangeEmail' 
    },
  ];

  return (
    <View style={styles.container}>
      <LinearGradient style={styles.topBar} colors={[theme.primary, theme.light]}>
        <IconWallpaper plan={theme.plan} />
        <SafeAreaView edges={['top']} style={styles.headerContainer}>
          <TouchableOpacity onPress={() => navigation.goBack()}>
            <Ionicons name="arrow-back" size={24} color={Color.colorWhite} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{t('security')}</Text>
          <View style={{ width: 24 }} />
        </SafeAreaView>
      </LinearGradient>

      <View style={styles.content}>
        {securityItems.map((item, index) => (
          <TouchableOpacity 
            key={index} 
            style={styles.securityItem}
            onPress={() => {
              // Logic check: Use the screen name or a key instead of the translated title
              if (item.screen === 'ForgotPassword') {
                navigation.navigate('ForgotPassword', { email: user?.email });
              } else {
                navigation.navigate(item.screen);
              }
            }}
          >
            <View style={styles.row}>
              <Ionicons name={item.icon} size={22} color={theme.dark} style={{ marginRight: 15 }} />
              <Text style={styles.securityText}>{item.title}</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#999" />
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  topBar: { width: '100%', paddingBottom: 12 },
  headerContainer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12 },
  headerTitle: { fontSize: 20, color: Color.colorWhite, fontFamily: FontFamily.interSemiBold },
  content: { padding: 20 },
  securityItem: { flexDirection: 'row', justifyContent: 'space-between', padding: 18, backgroundColor: '#f8f8f8', borderRadius: 12, marginBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center' },
  securityText: { fontSize: 16, fontFamily: FontFamily.interMedium }
});

export default SecuritySettings;