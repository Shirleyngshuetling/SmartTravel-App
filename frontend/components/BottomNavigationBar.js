import React from 'react';
import { View, TouchableOpacity, Text, StyleSheet, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, CommonActions } from '@react-navigation/native';
import { FontFamily, Color } from '../GlobalStyles';
import { useTranslation } from 'react-i18next';
import { DEFAULT_THEME_COLOR } from '../utils/themeUtils';

const NAV_ACTIVE_COLOR = DEFAULT_THEME_COLOR;
const NAV_INACTIVE_COLOR = '#999';

export default function BottomNavigationBar({ activeTab }) {
  const navigation = useNavigation();
  const { t } = useTranslation();

  // Define items inside the component
  const NAV_ITEMS = [
    { id: 'Explore', label: t('explore_nav'), icon: 'compass-outline', iconActive: 'compass' },
    { id: 'Tripbag', label: t('tripbag_nav'), icon: 'bag-outline', iconActive: 'bag' },
    { id: 'Schedule', label: t('schedule_nav'), icon: 'map-outline', iconActive: 'map' },
    { id: 'Visit', label: t('visit_nav'), icon: 'walk-outline', iconActive: 'walk' },
    { id: 'Profile', label: t('profile_nav'), icon: 'person-outline', iconActive: 'person' },
  ];

  const handleNavigate = (screen) => {
    navigation.dispatch(
      CommonActions.reset({
        index: 0,
        routes: [{ name: screen }],
      })
    );
  };

  return (
    <View style={styles.container}>
      {NAV_ITEMS.map(({ id, label, icon, iconActive }) => {
        // activeTab should match the English 'id' (e.g., 'Explore')
        const isActive = activeTab === id;
        return (
          <TouchableOpacity
            key={id}
            onPress={() => handleNavigate(id)}
            style={styles.navItem}
          >
            <Ionicons
              name={isActive ? iconActive : icon}
              size={24}
              color={isActive ? NAV_ACTIVE_COLOR : NAV_INACTIVE_COLOR}
            />
            <Text
              style={[
                styles.label,
                { color: isActive ? NAV_ACTIVE_COLOR : NAV_INACTIVE_COLOR }
              ]}
            >
              {label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}


const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: '#e0e0e0',
    paddingHorizontal: 8,
    paddingVertical: Platform.OS === 'ios' ? 12 : 8,
    paddingBottom: Platform.OS === 'ios' ? 24 : 8,
    justifyContent: 'space-around',
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
  },
  navItem: {
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 4,
  },
  label: {
    fontSize: 11,
    fontFamily: FontFamily.interMedium,
    fontWeight: '500',
    marginTop: 4,
  },
});