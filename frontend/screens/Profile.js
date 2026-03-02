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
import AsyncStorage from '@react-native-async-storage/async-storage'; 
/**
 * Profile screen component displaying user profile information and settings menu
 * @component
 * @param {Object} props - Component props
 * @param {Object} props.navigation - Navigation object for screen transitions
 * @returns {JSX.Element} Profile screen UI
 */
const Profile = ({ navigation }) => {
  const [profileImage, setProfileImage] = useState(null);
  const [userId, setUserId] = useState(null);
  
  const serverUrl = "http://192.168.1.104:5000";

  // 1. Initial Load: Get User ID and then their Image
  useEffect(() => {
    const initializeProfile = async () => {
      try {
        // Retrieve the unique ID saved during the Login process
        const savedId = await AsyncStorage.getItem('user_id');
        
        if (savedId) {
          setUserId(savedId);
          await loadSavedImage(savedId);
        } else {
          // Fallback for testing if login isn't implemented yet
          const testId = "5550422f-dcb9-43c1-985c-f0027b9fce56";
          setUserId(testId);
          await loadSavedImage(testId);
        }
      } catch (error) {
        console.error("Initialization error:", error);
      }
    };
    initializeProfile();
  }, []);

  /**
   * Fetches image from DB for the specific logged-in user
   */
  const loadSavedImage = async (id) => {
    try {
      const response = await fetch(`${serverUrl}/get_profile_image/${id}`);
      const data = await response.json();
      
      if (data && data.image_data) {
        // Ensure the base64 string has the correct URI prefix
        const formatted = data.image_data.startsWith('data:') 
          ? data.image_data 
          : `data:image/jpeg;base64,${data.image_data}`;
        setProfileImage(formatted);
      }
    } catch (error) {
      console.log("No image found in database for this user.");
    }
  };

  /**
   * Opens image library and handles selection
   */
  const pickImage = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission Denied', 'Sorry, we need camera roll permissions to make this work!');
      return;
    }

    let result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaType.IMAGES,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.3, // Optimized for DB storage
      base64: true,
    });

    if (!result.canceled) {
      const base64Image = `data:image/jpeg;base64,${result.assets[0].base64}`;
      setProfileImage(base64Image); // Update UI immediately
      saveImageToDB(base64Image);   // Persist to Postgres
    }
  };

  /**
   * Sends base64 image data to the backend
   * @param {string} base64Data - Formatted base64 string
   */
  const saveImageToDB = async (base64Data) => {
    try {
      const response = await fetch(`${serverUrl}/upload_profile_image`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: currentUserId,
          image: base64Data
        }),
      });
      
      if (response.ok) {
        Alert.alert('Success', 'Profile picture saved to database!');
      } else {
        Alert.alert('Upload Failed', 'Server accepted the request but failed to save.');
      }
    } catch (error) {
      console.error(error);
      Alert.alert('Error', 'Server unreachable. Image only saved locally.');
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
    if (item.screen) {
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
      >
        {/* Profile Section */}
        <View style={styles.profileSection}>
          <View style={styles.profileImageContainer}>
            <TouchableOpacity onPress={pickImage} style={styles.profileImageWrapper}>
              {profileImage ? (
                <Image source={{ uri: profileImage }} style={styles.profileImage} />
              ) : (
                <Ionicons name="camera-outline" size={40} color="#6b4c9a" />
              )}
            </TouchableOpacity>
          </View>
          <View style={styles.profileInfo}>
            <Text style={styles.username}>user1</Text>
            <Text style={styles.email}>user1@travel.com</Text>
          </View>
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
    alignItems: 'flex-start',
    paddingHorizontal: 20,
    paddingTop: 32,
    paddingBottom: 24,
  },
  profileImageContainer: {
    marginBottom: 16,
  },
  profileImageWrapper: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: '#d9c4f0',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  profileImage: {
    width: 120,
    height: 120,
    borderRadius: 60,
  },
  profileInfo: {
    alignItems: 'flex-start',
  },
  username: {
    fontSize: 24,
    fontFamily: FontFamily.interSemiBold,
    fontWeight: '600',
    color: Color.colorBlack,
    marginBottom: 4,
  },
  email: {
    fontSize: 16,
    fontFamily: FontFamily.interRegular,
    color: '#666',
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