import React, { useState, useEffect } from 'react';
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
import BottomBar from '../components/BottomBar';
import { FontFamily, Color } from '../GlobalStyles';
import * as ImagePicker from 'expo-image-picker';
import Constants from 'expo-constants';
import { useAuth } from '../contexts/AuthContext';
import { useApiClient } from '../utils/apiClient';

const API_BASE_URL = Constants.expoConfig?.extra?.backendUrl || 'http://localhost:5000';

/**
 * Profile screen component displaying user profile information and settings menu
 * @component
 * @param {Object} props - Component props
 * @param {Object} props.navigation - Navigation object for screen transitions
 * @returns {JSX.Element} Profile screen UI
 */
const Profile = ({ navigation }) => {
  const { user, isLoading } = useAuth();
  const { apiFetch } = useApiClient();
  const [profileImage, setProfileImage] = useState(null);

  // Load profile image once the user is available
  useEffect(() => {
    if (user?.user_id) {
      loadSavedImage(user.user_id);
    }
  }, [user?.user_id]);

  /**
   * Fetches image from DB for the logged-in user
   */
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
      // 404 (no image yet) or network error — not fatal
      console.log('No profile image found:', error.message);
    }
  };

  /**
   * Opens image library and handles selection
   */
  const pickImage = async () => {
    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission Denied', 'Sorry, we need camera roll permissions to make this work!');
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
      console.error('Image picker error:', error);
      Alert.alert('Error', 'Could not open image picker.');
    }
  };

  /**
   * Sends base64 image data to the backend
   * @param {string} base64Data - Formatted base64 string
   */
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
      Alert.alert('Success', 'Profile picture synced!');
    } catch (error) {
      console.error('Upload error:', error);
      Alert.alert('Error', 'Server unreachable');
    }
  };


  // Menu items configuration
  const manageAccountItems = [
    { id: 1, title: 'Personal details', icon: 'person-outline', screen: 'PersonalSettings' },
    { id: 2, title: 'Security settings', icon: 'shield-checkmark-outline', screen: 'SecuritySettings' },
  ];

  const preferencesItems = [
    { id: 4, title: 'Language', icon: 'language-outline', screen: 'LanguageSettings' },
    { id: 5, title: 'Distance Units', icon: 'resize-outline', screen: 'DistanceSettings' },
    { id: 6, title: 'Temperature units', icon: 'thermometer-outline', screen: 'TemperatureSettings' },
    { id: 7, title: 'Appearance', icon: 'color-palette-outline', screen: null },
    { id: 8, title: 'Currency', icon: 'cash-outline', screen: 'CurrencySettings' },
  ];

  const privacySupportItems = [
    { id: 9, title: 'Contact Customer services', icon: 'mail-outline', screen: 'ContactSupport' },
    { id: 10, title: 'Privacy and data management', icon: 'lock-closed-outline', screen: 'PrivacySettings' },
  ];

  /**
   * Handles menu item press events
   * @param {Object} item - Menu item object
   */
  const handleMenuPress = (item) => {
    if (item.screen === 'PersonalSettings') {
      navigation.navigate('PersonalSettings', {
        userId: user?.user_id,
        onPhotoUpdate: (newPhoto) => setProfileImage(newPhoto),
      });
    } else if (item.screen) {
      navigation.navigate(item.screen);
    } else {
      console.log(`Maps to ${item.title}`);
    }
  };

  /**
   * Renders individual menu item
   * @param {Object} item - Menu item object
   * @returns {JSX.Element} Menu item component
   */
  const renderMenuItem = (item) => (
    <TouchableOpacity
      key={item.id}
      style={styles.menuItem}
      onPress={() => handleMenuPress(item)}
    >
      <Ionicons name={item.icon} size={20} color="#6b4c9a" style={styles.menuIcon} />
      <Text style={styles.menuItemText}>{item.title}</Text>
      <Ionicons name="chevron-forward" size={20} color="#999" />
    </TouchableOpacity>
  );

  return (
    <View style={styles.container}>
      {/* Top Bar with Gradient - Matching SmartTravel branding */}
      <LinearGradient
        style={styles.topBar}
        locations={[0, 0.76]}
        colors={['#ae3cff', Color.colorPlum]}
      >
        <SafeAreaView edges={['top']} style={styles.safeArea}>
          <Text style={styles.smarttravel}>SmartTravel</Text>
        </SafeAreaView>
      </LinearGradient>

      {/* Scrollable Content */}
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled" // Crucial for making clicks work inside a ScrollView
      >
        {/* Profile Section */}
        <View style={styles.profileSection}>
          <View style={styles.profileImageContainer}>
            <TouchableOpacity
              onPress={pickImage}
              style={styles.profileImageWrapper}
              activeOpacity={0.8}
            >
              {profileImage ? (
                <Image
                  source={{ uri: profileImage }}
                  style={styles.profileImage}
                  pointerEvents="none"
                />
              ) : (
                <Ionicons name="person" size={60} color="#6b4c9a" />
              )}
            </TouchableOpacity>
          </View>
          <View style={styles.profileInfo}>
            <Text style={styles.username}>
              {isLoading ? 'Loading...' : user?.username ?? 'User'}
            </Text>
            <Text style={styles.email}>
              {isLoading ? '' : user?.email ?? ''}
            </Text>
          </View>
        </View>

        {/* Trips Section (Airbnb-style) */}
        <View style={styles.tripsSection}>
          <TouchableOpacity style={styles.tripCard} activeOpacity={0.7}>
            <View style={styles.tripIconWrap}>
              <Ionicons name="navigate-outline" size={28} color="#ae3cff" />
            </View>
            <Text style={styles.tripCardTitle}>Current trips</Text>
            <Text style={styles.tripCardSub}>1 trip in progress</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.tripCard} activeOpacity={0.7}>
            <View style={styles.tripIconWrap}>
              <Ionicons name="calendar-outline" size={28} color="#ae3cff" />
            </View>
            <Text style={styles.tripCardTitle}>Future trips</Text>
            <Text style={styles.tripCardSub}>0 upcoming</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.tripCard} activeOpacity={0.7}>
            <View style={styles.tripIconWrap}>
              <Ionicons name="checkmark-done-outline" size={28} color="#ae3cff" />
            </View>
            <Text style={styles.tripCardTitle}>Past trips</Text>
            <Text style={styles.tripCardSub}>0 completed</Text>
          </TouchableOpacity>
        </View>

        {/* Manage Account Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Manage account</Text>
          {manageAccountItems.map(renderMenuItem)}
        </View>

        {/* Preferences Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Preferences</Text>
          {preferencesItems.map(renderMenuItem)}
        </View>

        {/* Privacy and Support Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Privacy and Support</Text>
          {privacySupportItems.map(renderMenuItem)}
        </View>

        {/* Bottom spacing for scroll */}
        <View style={styles.bottomSpacer} />
      </ScrollView>

      {/* Bottom Navigation Bar */}
      <BottomBar activeTab="Profile" />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
  },
  topBar: {
    width: '100%',
    paddingBottom: 12,
  },
  safeArea: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 6,
    paddingBottom: 16,
  },
  smarttravel: {
    fontSize: 20,
    fontFamily: 'OceanTrace',
    color: Color.colorWhite,
    fontWeight: '500',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 100,
  },
profileSection: {
    alignItems: 'center',
    paddingVertical: 30,
    backgroundColor: '#fff',
  },
  profileImageContainer: {
    marginBottom: 15,
  },
  profileImageWrapper: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: '#f3e8ff',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 3,
    borderColor: '#ae3cff',
    overflow: 'hidden', // Ensures the image stays round
  },
  profileImage: {
    width: '100%',
    height: '100%',
  },
  profileInfo: {
    alignItems: 'center',
  },
  username: {
    fontSize: 22,
    fontFamily: FontFamily.interSemiBold,
    color: '#333',
  },
  email: {
    fontSize: 14,
    color: '#666',
    marginTop: 4,
  },
  tripsSection: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    gap: 10,
    marginBottom: 24,
  },
  tripCard: {
    flex: 1,
    backgroundColor: '#f7f2fc',
    borderRadius: 16,
    padding: 14,
    justifyContent: 'space-between',
    minHeight: 120,
  },
  tripIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: '#ede4f7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tripCardTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: Color.colorBlack,
    fontFamily: FontFamily.interSemiBold,
    marginTop: 12,
  },
  tripCardSub: {
    fontSize: 12,
    color: '#888',
    fontFamily: FontFamily.interRegular,
  },
  section: {
    paddingHorizontal: 20,
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 18,
    fontFamily: FontFamily.interSemiBold,
    fontWeight: '600',
    color: Color.colorBlack,
    marginBottom: 12,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#e8dff5',
    borderRadius: 12,
    paddingVertical: 16,
    paddingHorizontal: 16,
    marginBottom: 8,
  },
  menuIcon: {
    marginRight: 12,
  },
  menuItemText: {
    flex: 1,
    fontSize: 15,
    fontFamily: FontFamily.interMedium,
    fontWeight: '500',
    color: Color.colorBlack,
  },
  bottomSpacer: {
    height: 20,
  },
});

export default Profile;