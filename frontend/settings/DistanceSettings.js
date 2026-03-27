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
import { FontFamily, Color } from '../GlobalStyles';
import { useTranslation } from 'react-i18next';
import { useTripContext } from '../contexts/TripContext'; // Import the global context

/**
 * Distance Settings screen component
 * Allows users to choose between Kilometers, Miles, and Meters globally.
 * * NOTE: This requires 'distanceUnit' and 'setDistanceUnit' to be 
 * defined in your TripContext.js.
 */
const DistanceSettings = ({ navigation }) => {
  const { t } = useTranslation();
  
  // Pull the global state from TripContext
  // This ensures the selection persists when moving between screens
  const { distanceUnit, setDistanceUnit } = useTripContext();

  /**
   * Available distance units configuration
   * code: The value stored in state (KM, MI, M)
   * icon: Ionicons name
   */
  const distanceUnits = [
    { 
      id: 1, 
      code: 'KM', 
      name: t('kilometers'), 
      description: t('metric_system_km'),
      icon: 'speedometer-outline',
      example: '1 km = 1,000 meters'
    },
    { 
      id: 2, 
      code: 'MI', 
      name: t('miles'), 
      description: t('imperial_system_mi'),
      icon: 'car-outline',
      example: '1 mile = 1.609 kilometers'
    },
    { 
      id: 3, 
      code: 'M', 
      name: t('meters'), 
      description: t('short_distances_m'),
      icon: 'walk-outline',
      example: '1 meter = 3.281 feet'
    },
  ];

  /**
   * Updates the global distance unit
   * @param {string} unitCode - 'KM', 'MI', or 'M'
   */
  const handleSelectUnit = (unitCode) => {
    setDistanceUnit(unitCode);
    console.log(`Global distance unit updated to: ${unitCode}`);
    // Optional: Add Haptic feedback or a Toast message here
  };

  return (
    <View style={styles.container}>
      {/* Top Bar: Consistent with the app's theme */}
      <LinearGradient
        style={styles.topBar}
        locations={[0, 0.76]}
        colors={['#ae3cff', Color.colorPlum]}
      >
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

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.description}>
          {t('choose_distance_unit_description')}
        </Text>

        {/* List of Units */}
        <View style={styles.unitList}>
          {distanceUnits.map((unit) => {
            const isSelected = distanceUnit === unit.code;
            
            return (
              <TouchableOpacity
                key={unit.id}
                activeOpacity={0.7}
                style={[
                  styles.unitItem,
                  isSelected && styles.unitItemSelected,
                ]}
                onPress={() => handleSelectUnit(unit.code)}
              >
                <View style={styles.unitLeft}>
                  <View style={[
                    styles.iconContainer,
                    isSelected && styles.iconContainerSelected
                  ]}>
                    <Ionicons 
                      name={unit.icon} 
                      size={24} 
                      color={isSelected ? '#ae3cff' : '#6b4c9a'} 
                    />
                  </View>
                  <View style={styles.unitInfo}>
                    <Text style={styles.unitName}>{unit.name}</Text>
                    <Text style={styles.unitDescription}>{unit.description}</Text>
                    <Text style={styles.unitExample}>{unit.example}</Text>
                  </View>
                </View>

                {/* Right side Checkmark */}
                <View style={styles.unitRight}>
                  {isSelected && (
                    <Ionicons name="checkmark-circle" size={28} color="#ae3cff" />
                  )}
                </View>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Educational Info Footer */}
        <View style={styles.infoSection}>
          <Ionicons name="information-circle-outline" size={20} color="#666" />
          <Text style={styles.infoText}>
            {t('distance_settings_impact_info')}
          </Text>
        </View>

        <View style={styles.bottomSpacer} />
      </ScrollView>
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
    paddingTop: 24,
    paddingBottom: 20,
    textAlign: 'center',
    lineHeight: 20,
  },
  unitList: {
    paddingHorizontal: 20,
  },
  unitItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#f8f8f8',
    borderRadius: 16, // Smoother corners
    paddingVertical: 18,
    paddingHorizontal: 16,
    marginBottom: 12,
    borderWidth: 2,
    borderColor: 'transparent',
    // Slight shadow for depth
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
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
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#e8dff5',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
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
    fontWeight: '700',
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
    marginTop: 24,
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
    height: 40,
  },
});

export default DistanceSettings;