import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  Alert
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import BottomNavigationBar from '../components/BottomNavigationBar';
import { FontFamily, Color } from '../GlobalStyles';
import * as ImagePicker from 'expo-image-picker';
import Constants from 'expo-constants';
import { useAuth } from '../contexts/AuthContext';
import { useApiClient } from '../utils/apiClient';
import { useTripContext } from '../contexts/TripContext';
import { useFavorites } from '../contexts/FavoritesContext';
import { usePlaces } from '../contexts/PlacesContext';
import { categorizePlans } from './TripListScreen';
import { useVisit } from '../contexts/VisitContext';
import { useTranslation } from 'react-i18next';
import analyticsService from '../utils/AnalyticsService';
import { getThemeColors } from '../utils/theme';

const API_BASE_URL = Constants.expoConfig?.extra?.backendUrl || 'http://localhost:5000';

const ProfileScreen = ({ navigation }) => {
  const { t } = useTranslation();
  const { user, isLoading, logout } = useAuth();
  const { apiFetch } = useApiClient();
  const { savedPlans, fetchUserPlans, resetTripContext, theme } = useTripContext();  const { clearFavorites } = useFavorites();
  const { clearCache } = usePlaces();
  const { completedPlanIds, loadPlanCompletion } = useVisit();
  const [profileImage, setProfileImage] = useState(null);
  const themeColors = getThemeColors(theme);

  // Categorize plans by date + visit completion
  const tripCounts = useMemo(() => {
    const { past, current, future } = categorizePlans(savedPlans, completedPlanIds);
    return { past: past.length, current: current.length, future: future.length };
  }, [savedPlans, completedPlanIds]);

  // 1. Define Menu Items INSIDE the component to use the 't' function
  const manageAccountItems = [
    { id: 1, title: t('personal_details'), icon: 'person-outline', screen: 'PersonalSettings' },
    { id: 2, title: t('security_settings'), icon: 'shield-checkmark-outline', screen: 'SecuritySettings' },
  ];

  const preferencesItems = [
    { id: 4, title: t('language'), icon: 'language-outline', screen: 'LanguageSettings' },
    { id: 5, title: t('distance_units'), icon: 'resize-outline', screen: 'DistanceSettings' },
    { id: 6, title: t('temperature_units'), icon: 'thermometer-outline', screen: 'TemperatureSettings' },
    { id: 7, title: t('appearance'), icon: 'color-palette-outline', screen: 'AppearanceSettings' },
    { id: 8, title: t('currency'), icon: 'cash-outline', screen: 'CurrencySettings' },
  ];

  const privacySupportItems = [
    { id: 9, title: t('contact_customer_services'), icon: 'mail-outline', screen: 'ContactSupport' },
    { id: 10, title: t('privacy_and_data_management'), icon: 'lock-closed-outline', screen: 'PrivacySettings' },
  ];

  useEffect(() => {
    fetchUserPlans();
  }, []);

  useEffect(() => {
    savedPlans.forEach((plan) => {
      const planKey = String(plan?.backendId || '');
      if (!planKey) return;
      const hasCheckedCompletion = Object.prototype.hasOwnProperty.call(completedPlanIds, planKey);
      if (!hasCheckedCompletion) {
        loadPlanCompletion(planKey);
      }
    });
  }, [savedPlans, completedPlanIds, loadPlanCompletion]);

  useEffect(() => {
    if (user?.user_id) {
      loadSavedImage(user.user_id);
    }
  }, [user?.user_id]);

  const loadSavedImage = async (id) => {
    try {
      const data = await apiFetch(`${API_BASE_URL}/api/profile-image/get/${id}`);
      if (data.image_data) {
        const formatted = data.image_data.startsWith('data:')
          ? data.image_data
          : `data:image/jpeg;base64,${data.image_data}`;
        setProfileImage(formatted);
      }
    } catch (error) {
      console.log('No profile image found:', error.message);
    }
  };

  const pickImage = async () => {
    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert(t('error'), t('permission_denied_msg'));
        return;
      }

      let result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.3,
        base64: true,
      });

      if (!result.canceled) {
        const base64Image = `data:image/jpeg;base64,${result.assets[0].base64}`;
        setProfileImage(base64Image);
        saveImageToDB(base64Image);
      }
    } catch (error) {
      Alert.alert(t('error'), t('picker_error'));
    }
  };

  const saveImageToDB = async (base64Data) => {
    if (!user?.user_id) return;
    try {
      await apiFetch(`${API_BASE_URL}/api/profile-image/upload`, {
        method: 'POST',
        body: JSON.stringify({
          userId: user.user_id,
          image: base64Data,
        }),
      });
      Alert.alert(t('success'), t('profile_picture_synced'));
    } catch (error) {
      Alert.alert(t('error'), t('server_unreachable'));
    }
  };

  const handleMenuPress = (item) => {
    if (item.screen === 'PersonalSettings') {
      navigation.navigate('PersonalSettings', {
        userId: user?.user_id,
        onPhotoUpdate: (newPhoto) => setProfileImage(newPhoto),
      });
    } else if (item.screen) {
      navigation.navigate(item.screen);
    }
  };

  const handleLogout = () => {
    Alert.alert(
      t('logout', 'Log out'),
      t('logout_confirmation', 'Are you sure you want to log out?'),
      [
        { text: t('cancel', 'Cancel'), style: 'cancel' },
        {
          text: t('logout', 'Log out'),
          style: 'destructive',
          onPress: async () => {
            try {
              clearFavorites();
              clearCache();
              resetTripContext();
              setProfileImage(null);
              await analyticsService.shutdown();
              analyticsService.setAuthToken(null);
              logout();
              navigation.reset({
                index: 0,
                routes: [{ name: 'RealLogin' }],
              });
            } catch (error) {
              console.error('[LOGOUT] Failed to logout cleanly:', error);
              logout();
              navigation.reset({
                index: 0,
                routes: [{ name: 'RealLogin' }],
              });
            }
          },
        },
      ]
    );
  };

  const renderMenuItem = (item) => (
    <TouchableOpacity
      key={item.id}
      style={[styles.menuItem, { backgroundColor: themeColors.background.secondary }]}
      onPress={() => handleMenuPress(item)}
    >
      <Ionicons name={item.icon} size={20} color={themeColors.interactive.primary} style={styles.menuIcon} />
      <Text style={[styles.menuItemText, { color: themeColors.text.primary }]}>{item.title}</Text>
      <Ionicons name="chevron-forward" size={20} color={themeColors.text.tertiary} />
    </TouchableOpacity>
  );

  return (
    <View style={[styles.container, { backgroundColor: themeColors.background.primary }]}>
      <LinearGradient
        style={styles.topBar}
        locations={[0, 0.76]}
        colors={['#ae3cff', Color.colorPlum]}
      >
        <SafeAreaView edges={['top']} style={styles.safeArea}>
          <Text style={styles.smarttravel}>SmartTravel</Text>
        </SafeAreaView>
      </LinearGradient>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.profileSection}>
          <View style={styles.profileImageContainer}>
            <TouchableOpacity onPress={pickImage} style={styles.profileImageWrapper}>
              {profileImage ? (
                <Image source={{ uri: profileImage }} style={styles.profileImage} />
              ) : (
                <Ionicons name="person" size={60} color={themeColors.interactive.primary} />
              )}
            </TouchableOpacity>
          </View>
          <View style={styles.profileInfo}>
            <Text style={[styles.username, { color: themeColors.text.primary }]}>
              {isLoading ? t('loading') : user?.username ?? t('user')}
            </Text>
            <Text style={[styles.email, { color: themeColors.text.secondary }]}>
              {isLoading ? '' : user?.email ?? ''}
            </Text>
          </View>
        </View>

        {/* Trips Section (Airbnb-style) */}
        <View style={styles.tripsSection}>
          <TouchableOpacity
            style={[styles.tripCard, { backgroundColor: themeColors.background.secondary }]}
            activeOpacity={0.7}
            onPress={() => navigation.navigate('TripList', { category: 'current' })}
          >
            <View style={[styles.tripIconWrap, { backgroundColor: themeColors.background.tertiary }]}>
              <Ionicons name="navigate-outline" size={28} color={themeColors.interactive.primary} />
            </View>
            <Text style={[styles.tripCardTitle, { color: themeColors.text.primary }]}>{t('current_trips')}</Text>
            <Text style={[styles.tripCardSub, { color: themeColors.text.secondary }]}>
              {tripCounts.current} {t('in_progress')}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tripCard, { backgroundColor: themeColors.background.secondary }]}
            activeOpacity={0.7}
            onPress={() => navigation.navigate('TripList', { category: 'future' })}
          >
            <View style={[styles.tripIconWrap, { backgroundColor: themeColors.background.tertiary }]}>
              <Ionicons name="calendar-outline" size={28} color={themeColors.interactive.primary} />
            </View>
            <Text style={[styles.tripCardTitle, { color: themeColors.text.primary }]}>{t('future_trips')}</Text>
            <Text style={[styles.tripCardSub, { color: themeColors.text.secondary }]}>
              {tripCounts.future} {t('upcoming')}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tripCard, { backgroundColor: themeColors.background.secondary }]}
            activeOpacity={0.7}
            onPress={() => navigation.navigate('TripList', { category: 'past' })}
          >
            <View style={[styles.tripIconWrap, { backgroundColor: themeColors.background.tertiary }]}>
              <Ionicons name="checkmark-done-outline" size={28} color={themeColors.interactive.primary} />
            </View>
            <Text style={[styles.tripCardTitle, { color: themeColors.text.primary }]}>{t('past_trips')}</Text>
            <Text style={[styles.tripCardSub, { color: themeColors.text.secondary }]}>
              {tripCounts.past} {t('completed')}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Manage Account Section */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: themeColors.text.primary }]}>{t('manage_account')}</Text>
          {manageAccountItems.map(renderMenuItem)}
        </View>

        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: themeColors.text.primary }]}>{t('preferences')}</Text>
          {preferencesItems.map(renderMenuItem)}
        </View>

        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: themeColors.text.primary }]}>{t('privacy_and_support')}</Text>
          {privacySupportItems.map(renderMenuItem)}
        </View>

        <View style={styles.section}>
          <TouchableOpacity style={styles.logoutButton} onPress={handleLogout}>
            <Ionicons name="log-out-outline" size={20} color="#b42318" style={styles.menuIcon} />
            <Text style={styles.logoutText}>{t('logout')}</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.bottomSpacer} />
      </ScrollView>

      <BottomNavigationBar activeTab="Profile" />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  topBar: { width: '100%', paddingBottom: 12 },
  safeArea: { alignItems: 'center', justifyContent: 'center', paddingTop: 6, paddingBottom: 16 },
  smarttravel: { fontSize: 20, fontFamily: 'OceanTrace', color: Color.colorWhite, fontWeight: '500' },
  scrollView: { flex: 1 },
  scrollContent: { paddingBottom: 100 },
  profileSection: { alignItems: 'center', paddingVertical: 30 },
  profileImageContainer: { marginBottom: 15 },
  profileImageWrapper: { width: 120, height: 120, borderRadius: 60, justifyContent: 'center', alignItems: 'center', borderWidth: 3, borderColor: '#ae3cff', overflow: 'hidden' },
  profileImage: { width: '100%', height: '100%' },
  profileInfo: { alignItems: 'center' },
  username: { fontSize: 22, fontFamily: FontFamily.interSemiBold },
  email: { fontSize: 14, marginTop: 4 },
  section: { paddingHorizontal: 20, marginBottom: 20 },
  sectionTitle: { fontSize: 18, fontFamily: FontFamily.interSemiBold, marginBottom: 12 },
  menuItem: { flexDirection: 'row', alignItems: 'center', borderRadius: 12, paddingVertical: 16, paddingHorizontal: 16, marginBottom: 8 },
  menuIcon: { marginRight: 12 },
  menuItemText: { flex: 1, fontSize: 15, fontFamily: FontFamily.interMedium },
  logoutButton: { flexDirection: 'row', alignItems: 'center', borderRadius: 12, paddingVertical: 16, paddingHorizontal: 16 },
  logoutText: { fontSize: 15, fontFamily: FontFamily.interSemiBold, color: '#b42318' },
  bottomSpacer: { height: 20 },


  tripsSection: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    gap: 10,
    marginBottom: 24,
  },
  tripCard: {
    flex: 1,
    borderRadius: 16,
    padding: 14,
    justifyContent: 'space-between',
    minHeight: 120,
  },
  tripIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tripCardTitle: {
    fontSize: 15,
    fontWeight: '600',
    fontFamily: FontFamily.interSemiBold,
    marginTop: 12,
  },
  tripCardSub: {
    fontSize: 12,
    fontFamily: FontFamily.interRegular,
  },
});

export default ProfileScreen;