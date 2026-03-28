import React, { useState } from 'react';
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
import { FontFamily, Color } from '../GlobalStyles';
import { adjustColor, IconWallpaper, useThemeColor } from '../utils/themeUtils';
import { useTranslation } from 'react-i18next';

/**
 * Distance Settings screen component for selecting distance measurement units
 * @component
 * @param {Object} props - Component props
 * @param {Object} props.navigation - Navigation object for screen transitions
 * @returns {JSX.Element} Distance settings screen UI
 */
const DistanceSettings = ({ navigation }) => {
  // Available distance units
  const { t } = useTranslation();
  const theme = useThemeColor();
  const distanceUnits = [
    { 
      id: 1, 
      code: 'KM', 
      name: t('kilometers'), 
      description: t('Metric system (km)'),
      icon: 'speedometer-outline',
      example: '1 km = 1,000 meters'
    },
    { 
      id: 2, 
      code: 'MI', 
      name: t('miles'), 
      description: t('Imperial system (mi)'),
      icon: 'car-outline',
      example: '1 mile = 1.609 kilometers'
    },
    { 
      id: 3, 
      code: 'M', 
      name: t('meters'), 
      description: t('Short distances (m)'),
      icon: 'walk-outline',
      example: '1 meter = 3.281 feet'
    },
  ];

  // State to track selected distance unit (default: KM)
  const [selectedUnit, setSelectedUnit] = useState('KM');

  /**
   * Handles distance unit selection
   * @param {string} unitCode - Selected unit code (KM, MI, M)
   */
  const handleSelectUnit = (unitCode) => {
    setSelectedUnit(unitCode);
    // Here you can also save to AsyncStorage or context for app-wide use
    console.log(`Selected distance unit: ${unitCode}`);
  };

  return (
    <View style={styles.container}>
      {/* Top Bar with Gradient and Back Button */}
      <LinearGradient
        style={styles.topBar}
        locations={[0, 0.76]}
        colors={[theme.primary, theme.light]}
      >
        <IconWallpaper plan={theme.plan} />
        <SafeAreaView edges={['top']} style={styles.safeArea}>
          <View style={styles.headerContainer}>
            <TouchableOpacity
              style={styles.backButton}
              onPress={() => navigation.goBack()}
            >
              <Ionicons name="arrow-back" size={24} color={Color.colorWhite} />
            </TouchableOpacity>
            <Text style={styles.headerTitle}>{t('distance_units')}</Text>
            <View style={styles.placeholder} />
          </View>
        </SafeAreaView>
      </LinearGradient>

      {/* Content */}
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.description}>
          {t('choose_distance_unit')}
        </Text>

        {/* Distance Units List */}
        <View style={styles.unitList}>
          {distanceUnits.map((unit) => (
            <TouchableOpacity
              key={unit.id}
              style={[
                styles.unitItem,
                selectedUnit === unit.code && styles.unitItemSelected,
                selectedUnit === unit.code && { backgroundColor: theme.veryLight, borderColor: theme.primary },
              ]}
              onPress={() => handleSelectUnit(unit.code)}
            >
              <View style={styles.unitLeft}>
                <View style={[
                  styles.iconContainer,
                  selectedUnit === unit.code && styles.iconContainerSelected
                ]}>
                  <Ionicons 
                    name={unit.icon} 
                    size={24} 
                    color={selectedUnit === unit.code ? theme.primary : theme.dark}
                  />
                </View>
                <View style={styles.unitInfo}>
                  <Text style={styles.unitName}>{unit.name}</Text>
                  <Text style={styles.unitDescription}>{unit.description}</Text>
                  <Text style={styles.unitExample}>{unit.example}</Text>
                </View>
              </View>

              <View style={styles.unitRight}>
                {selectedUnit === unit.code && (
                  <Ionicons name="checkmark-circle" size={28} color={theme.primary} />
                )}
              </View>
            </TouchableOpacity>
          ))}
        </View>

        {/* Info Section */}
        <View style={styles.infoSection}>
          <Ionicons name="information-circle-outline" size={20} color="#666" />
          <Text style={styles.infoText}>
            {t('distance_info')}
          </Text>
        </View>

        {/* Bottom spacing */}
        <View style={styles.bottomSpacer} />
      </ScrollView>
    </View>
  );
};

/**
 * Stylesheet for DistanceSettings component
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
    paddingTop: 6,
  },
  headerContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  backButton: {
    padding: 4,
  },
  headerTitle: {
    fontSize: 20,
    fontFamily: FontFamily.interSemiBold,
    fontWeight: '600',
    color: Color.colorWhite,
  },
  placeholder: {
    width: 32,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 40,
  },
  description: {
    fontSize: 14,
    fontFamily: FontFamily.interRegular,
    color: '#666',
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 16,
    textAlign: 'center',
  },
  unitList: {
    paddingHorizontal: 20,
  },
  unitItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#f8f8f8',
    borderRadius: 12,
    paddingVertical: 16,
    paddingHorizontal: 16,
    marginBottom: 12,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  unitItemSelected: {
    backgroundColor: '#f3e8ff',
    borderColor: '#ae3cff',
  },
  unitLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  iconContainer: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#e8dff5',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  iconContainerSelected: {
    backgroundColor: '#d9c4f0',
  },
  unitInfo: {
    flex: 1,
  },
  unitName: {
    fontSize: 16,
    fontFamily: FontFamily.interSemiBold,
    fontWeight: '600',
    color: Color.colorBlack,
    marginBottom: 2,
  },
  unitDescription: {
    fontSize: 13,
    fontFamily: FontFamily.interMedium,
    color: '#666',
    marginBottom: 2,
  },
  unitExample: {
    fontSize: 11,
    fontFamily: FontFamily.interRegular,
    color: '#999',
    fontStyle: 'italic',
  },
  unitRight: {
    marginLeft: 12,
  },
  infoSection: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#f0f0f0',
    borderRadius: 12,
    padding: 16,
    marginHorizontal: 20,
    marginTop: 20,
    gap: 12,
  },
  infoText: {
    flex: 1,
    fontSize: 13,
    fontFamily: FontFamily.interRegular,
    color: '#666',
    lineHeight: 18,
  },
  bottomSpacer: {
    height: 20,
  },
});

export default DistanceSettings;