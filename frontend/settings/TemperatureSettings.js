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
 * Temperature Settings screen component for selecting temperature units
 * @component
 * @param {Object} props - Component props
 * @param {Object} props.navigation - Navigation object for screen transitions
 * @returns {JSX.Element} Temperature settings screen UI
 */
const TemperatureSettings = ({ navigation }) => {
  const { t } = useTranslation();
  const theme = useThemeColor();
  // Available temperature units
  const temperatureUnits = [
    { 
      id: 1, 
      code: 'C', 
      name: t('celsius'), 
      symbol: '°C',
      description: t('metric_system'),
      icon: 'thermometer-outline',
      example: t('water_freezes_celsius'),
      usedIn: t('used_worldwide')
    },
    { 
      id: 2, 
      code: 'F', 
      name: t('fahrenheit'), 
      symbol: '°F',
      description: t('imperial_system'),
      icon: 'thermometer-outline',
      example: t('water_freezes_fahrenheit'),
      usedIn: t('used_in_usa')
    },
  ];

  // State to track selected temperature unit (default: C)
  const [selectedUnit, setSelectedUnit] = useState('C');

  /**
   * Handles temperature unit selection
   * @param {string} unitCode - Selected unit code (C, F)
   */
  const handleSelectUnit = (unitCode) => {
    setSelectedUnit(unitCode);
    // Here you can also save to AsyncStorage or context for app-wide use
    console.log(`Selected temperature unit: ${unitCode}`);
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
            <Text style={styles.headerTitle}>{t('temperature_units')}</Text>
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
          {t('choose_temperature_unit')}
        </Text>

        {/* Temperature Units List */}
        <View style={styles.unitList}>
          {temperatureUnits.map((unit) => (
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
                    size={32} 
                    color={selectedUnit === unit.code ? theme.primary : theme.dark}
                  />
                  <Text style={[
                    styles.symbolOverlay,
                    { color: theme.dark },
                    selectedUnit === unit.code && styles.symbolOverlaySelected,
                    selectedUnit === unit.code && { color: theme.primary },
                  ]}>
                    {unit.symbol}
                  </Text>
                </View>
                <View style={styles.unitInfo}>
                  <Text style={styles.unitName}>{unit.name}</Text>
                  <Text style={styles.unitDescription}>{unit.description}</Text>
                  <Text style={styles.unitExample}>{unit.example}</Text>
                  <Text style={[styles.unitUsage, { color: theme.primary }]}>{unit.usedIn}</Text>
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

        {/* Conversion Info */}
        <View style={[styles.conversionCard, { backgroundColor: theme.veryLight }]}>
          <Text style={styles.conversionTitle}>{t('quick_conversion')}</Text>
          <View style={styles.conversionRow}>
            <View style={styles.conversionItem}>
              <Text style={[styles.conversionValue, { color: theme.primary }]}>0°C</Text>
              <Text style={styles.conversionLabel}>= 32°F</Text>
            </View>
            <View style={styles.conversionDivider} />
            <View style={styles.conversionItem}>
              <Text style={[styles.conversionValue, { color: theme.primary }]}>25°C</Text>
              <Text style={styles.conversionLabel}>= 77°F</Text>
            </View>
            <View style={styles.conversionDivider} />
            <View style={styles.conversionItem}>
              <Text style={[styles.conversionValue, { color: theme.primary }]}>100°C</Text>
              <Text style={styles.conversionLabel}>= 212°F</Text>
            </View>
          </View>
        </View>

        {/* Info Section */}
        <View style={styles.infoSection}>
          <Ionicons name="information-circle-outline" size={20} color="#666" />
          <Text style={styles.infoText}>
            {t('temperature_info')}
          </Text>
        </View>

        {/* Bottom spacing */}
        <View style={styles.bottomSpacer} />
      </ScrollView>
    </View>
  );
};

/**
 * Stylesheet for TemperatureSettings component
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
    paddingVertical: 20,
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
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#e8dff5',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 16,
    position: 'relative',
  },
  iconContainerSelected: {
    backgroundColor: '#d9c4f0',
  },
  symbolOverlay: {
    position: 'absolute',
    bottom: 4,
    fontSize: 12,
    fontFamily: FontFamily.interSemiBold,
    fontWeight: '600',
    color: '#6b4c9a',
  },
  symbolOverlaySelected: {
    color: '#ae3cff',
  },
  unitInfo: {
    flex: 1,
  },
  unitName: {
    fontSize: 18,
    fontFamily: FontFamily.interSemiBold,
    fontWeight: '600',
    color: Color.colorBlack,
    marginBottom: 2,
  },
  unitDescription: {
    fontSize: 13,
    fontFamily: FontFamily.interMedium,
    color: '#666',
    marginBottom: 4,
  },
  unitExample: {
    fontSize: 12,
    fontFamily: FontFamily.interRegular,
    color: '#999',
    marginBottom: 2,
  },
  unitUsage: {
    fontSize: 11,
    fontFamily: FontFamily.interRegular,
    color: '#ae3cff',
    fontStyle: 'italic',
  },
  unitRight: {
    marginLeft: 12,
  },
  conversionCard: {
    backgroundColor: '#f3e8ff',
    borderRadius: 12,
    padding: 20,
    marginHorizontal: 20,
    marginTop: 8,
    borderWidth: 1,
    borderColor: '#d9c4f0',
  },
  conversionTitle: {
    fontSize: 16,
    fontFamily: FontFamily.interSemiBold,
    fontWeight: '600',
    color: Color.colorBlack,
    marginBottom: 16,
    textAlign: 'center',
  },
  conversionRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  conversionItem: {
    alignItems: 'center',
  },
  conversionValue: {
    fontSize: 18,
    fontFamily: FontFamily.interSemiBold,
    fontWeight: '600',
    color: '#ae3cff',
    marginBottom: 4,
  },
  conversionLabel: {
    fontSize: 13,
    fontFamily: FontFamily.interRegular,
    color: '#666',
  },
  conversionDivider: {
    width: 1,
    height: 40,
    backgroundColor: '#d9c4f0',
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

export default TemperatureSettings;