import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import BottomBar from '../components/BottomBar';
import { FontFamily, Color } from '../GlobalStyles';
import { useAuth } from '../contexts/AuthContext';

/**
 * Profile screen component displaying user profile information and settings menu
 * @component
 * @param {Object} props - Component props
 * @param {Object} props.navigation - Navigation object for screen transitions
 * @returns {JSX.Element} Profile screen UI
 */
const Profile = ({ navigation }) => {
  const{user, isLoading} = useAuth();

  // Menu items configuration
  const manageAccountItems = [
    { id: 1, title: 'Personal details', icon: 'person-outline', screen: null },
    { id: 2, title: 'Security settings', icon: 'shield-checkmark-outline', screen: null },
    { id: 3, title: 'Manage family', icon: 'people-outline', screen: null },
  ];

  const preferencesItems = [
    { id: 4, title: 'Language', icon: 'language-outline', screen: null },
    { id: 5, title: 'Distance Units', icon: 'resize-outline', screen: 'DistanceSettings' },
    { id: 6, title: 'Temperature units', icon: 'thermometer-outline', screen: 'TemperatureSettings' },
    { id: 7, title: 'Appearance', icon: 'color-palette-outline', screen: null },
    { id: 8, title: 'Currency', icon: 'cash-outline', screen: 'CurrencySettings' },
  ];

  const privacySupportItems = [
    { id: 9, title: 'Contact Customer services', icon: 'mail-outline', screen: null },
    { id: 10, title: 'Privacy and data management', icon: 'lock-closed-outline', screen: null },
  ];

  /**
   * Handles menu item press events
   * @param {Object} item - Menu item object
   * @param {string} item.screen - Target screen name for navigation
   * @param {string} item.title - Menu item title for logging
   */
  const handleMenuPress = (item) => {
    if (item.screen) {
      // Navigate to specified screen if defined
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
            <View style={styles.profileImageWrapper}>
              <Ionicons name="person" size={60} color="#6b4c9a" />
            </View>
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

/**
 * Stylesheet for Profile component
 * @type {Object}
 */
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
    paddingBottom: 100, // Space for bottom nav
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