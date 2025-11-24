import React from 'react';
import { View, TouchableOpacity, Text, StyleSheet, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { CommonActions } from '@react-navigation/native';
import { FontFamily, Color } from '../GlobalStyles';

const NAV_ITEMS = [
  { id: 'Explore', label: 'Explore', icon: 'compass-outline', iconActive: 'compass' },
  { id: 'Tripbag', label: 'Tripbag', icon: 'bag-outline', iconActive: 'bag' }, // Changed to bag icon
  { id: 'Roadmap', label: 'Roadmap', icon: 'map-outline', iconActive: 'map' },
  { id: 'Profile', label: 'Profile', icon: 'person-outline', iconActive: 'person' },
];

export default function BottomBar({ activeTab }) {
  const navigation = useNavigation();

  const handleNavigate = (screen) => {
    // Immediate navigation without animation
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
              color={isActive ? '#d79fff' : '#999'}
            />
            <Text
              style={[
                styles.label,
                { color: isActive ? '#d79fff' : '#999' }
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