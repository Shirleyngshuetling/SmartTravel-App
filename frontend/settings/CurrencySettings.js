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
import { adjustColor, IconWallpaper, useThemeColor } from '../utils/themeUtils';
import { useTranslation } from 'react-i18next';
import { useTripContext } from '../contexts/TripContext';
import { useApiClient } from '../utils/apiClient';
import Constants from 'expo-constants';

const API_BASE_URL = Constants.expoConfig?.extra?.backendUrl || 'http://localhost:5000';

/**
 * Currency Settings screen component for selecting preferred currency
 * @component
 * @param {Object} props - Component props
 * @param {Object} props.navigation - Navigation object for screen transitions
 * @returns {JSX.Element} Currency settings screen UI
 */
const CurrencySettings = ({ navigation }) => {
  const { t } = useTranslation();
  const theme = useThemeColor();
  // Available currencies
  const currencies = [
    { id: 1, code: 'USD', name: 'US Dollar', symbol: '$', flag: '🇺🇸' },
    { id: 2, code: 'EUR', name: 'Euro', symbol: '€', flag: '🇪🇺' },
    { id: 3, code: 'GBP', name: 'British Pound', symbol: '£', flag: '🇬🇧' },
    { id: 4, code: 'JPY', name: 'Japanese Yen', symbol: '¥', flag: '🇯🇵' },
    { id: 5, code: 'CNY', name: 'Chinese Yuan', symbol: '¥', flag: '🇨🇳' },
  ];

  const { currencyUnit, setCurrencyUnit } = useTripContext();
  const { apiFetch } = useApiClient();

  const handleSelectCurrency = (currencyCode) => {
    setCurrencyUnit(currencyCode);
    apiFetch(`${API_BASE_URL}/api/user/profile`, {
      method: 'PATCH',
      body: JSON.stringify({ preferred_currency: currencyCode }),
    }).catch((err) => console.warn('Failed to save currency preference:', err.message));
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
            <Text style={styles.headerTitle}>Currency</Text>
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
         {t('currency_description')}
        </Text>

        {/* Currency List */}
        <View style={styles.currencyList}>
          {currencies.map((currency) => (
            <TouchableOpacity
              key={currency.id}
              style={[
                styles.currencyItem,
                currencyUnit === currency.code && styles.currencyItemSelected,
                currencyUnit === currency.code && { backgroundColor: theme.veryLight, borderColor: theme.primary },
              ]}
              onPress={() => handleSelectCurrency(currency.code)}
            >
              <View style={styles.currencyLeft}>
                <Text style={styles.currencyFlag}>{currency.flag}</Text>
                <View style={styles.currencyInfo}>
                  <Text style={styles.currencyCode}>{currency.code}</Text>
                  <Text style={styles.currencyName}>{currency.name}</Text>
                </View>
              </View>

              <View style={styles.currencyRight}>
                <Text style={styles.currencySymbol}>{currency.symbol}</Text>
                {currencyUnit === currency.code && (
                  <Ionicons name="checkmark-circle" size={24} color={theme.primary} />
                )}
              </View>
            </TouchableOpacity>
          ))}
        </View>

        {/* Info Section */}
        <View style={styles.infoSection}>
          <Ionicons name="information-circle-outline" size={20} color="#666" />
          <Text style={styles.infoText}>
            {t('currency_info')}
          </Text>
        </View>

        {/* Bottom spacing */}
        <View style={styles.bottomSpacer} />
      </ScrollView>
    </View>
  );
};

/**
 * Stylesheet for CurrencySettings component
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
  currencyList: {
    paddingHorizontal: 20,
  },
  currencyItem: {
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
  currencyItemSelected: {
    backgroundColor: '#f3e8ff',
    borderColor: '#C1AAFB',
  },
  currencyLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  currencyFlag: {
    fontSize: 32,
    marginRight: 12,
  },
  currencyInfo: {
    flex: 1,
  },
  currencyCode: {
    fontSize: 16,
    fontFamily: FontFamily.interSemiBold,
    fontWeight: '600',
    color: Color.colorBlack,
    marginBottom: 2,
  },
  currencyName: {
    fontSize: 13,
    fontFamily: FontFamily.interRegular,
    color: '#666',
  },
  currencyRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  currencySymbol: {
    fontSize: 20,
    fontFamily: FontFamily.interSemiBold,
    fontWeight: '600',
    color: '#999',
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

export default CurrencySettings;