import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { renderPlanIcon } from '../utils/renderPlanIcon';
import { useTripContext } from '../contexts/TripContext';
import { FontFamily, Color } from '../GlobalStyles';
import { useTranslation } from 'react-i18next';
import { adjustColor, IconWallpaper, useThemeColor } from '../utils/themeUtils';

/**
 * Categorize plans into past, current, and future based on dates.
 * Plans without dates are placed in "future".
 */
export const categorizePlans = (plans) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const past = [];
  const current = [];
  const future = [];

  plans.forEach((plan) => {
    const start = plan.startDate ? new Date(plan.startDate) : null;
    const end = plan.endDate ? new Date(plan.endDate) : null;

    if (start) start.setHours(0, 0, 0, 0);
    if (end) end.setHours(0, 0, 0, 0);

    if (!start && !end) {
      // No dates set — show in future
      future.push(plan);
    } else if (end && end < today) {
      past.push(plan);
    } else if (start && start > today) {
      future.push(plan);
    } else {
      // start <= today <= end (or start exists but no end, meaning ongoing)
      current.push(plan);
    }
  });

  return { past, current, future };
};

const CATEGORY_CONFIG = {
  current: {
    icon: 'navigate-outline',
    emptyText: 'No trips in progress',
  },
  future: {
    icon: 'calendar-outline',
    emptyText: 'No upcoming trips',
  },
  past: {
    icon: 'checkmark-done-outline',
    emptyText: 'No past trips',
  },
};

const TripListScreen = ({ navigation, route }) => {
  const theme = useThemeColor();
  const { t } = useTranslation();
  const { category } = route.params;
  const { savedPlans, fetchUserPlans, isLoadingPlans, switchToPlan } = useTripContext();
  const [plans, setPlans] = useState([]);

  useEffect(() => {
    fetchUserPlans();
  }, []);

  useEffect(() => {
    const categorized = categorizePlans(savedPlans);
    setPlans(categorized[category] || []);
  }, [savedPlans, category]);

  const config = CATEGORY_CONFIG[category];

  const title =
    category === 'current'
      ? t('current_trips', 'Current Trips')
      : category === 'future'
      ? t('future_trips', 'Future Trips')
      : t('past_trips', 'Past Trips');

  const formatDateRange = (plan) => {
    if (!plan.startDate && !plan.endDate) return 'No dates set';
    const opts = { day: 'numeric', month: 'short', year: 'numeric' };
    const start = plan.startDate
      ? new Date(plan.startDate).toLocaleDateString('en-US', opts)
      : '?';
    const end = plan.endDate
      ? new Date(plan.endDate).toLocaleDateString('en-US', opts)
      : '?';
    return `${start} — ${end}`;
  };

  const handleSelectPlan = async (plan) => {
    await switchToPlan(plan.id);
    navigation.navigate('Schedule', { planId: plan.id });
  };

  return (
    <View style={styles.container}>
      <LinearGradient
        style={styles.topBar}
        locations={[0, 0.76]}
        colors={[theme.primary, theme.light]}
      >
        <IconWallpaper plan={theme.plan} />
        <SafeAreaView edges={['top']} style={styles.safeArea}>
          <View style={styles.headerRow}>
            <TouchableOpacity
              onPress={() => navigation.goBack()}
              style={styles.backBtn}
            >
              <Ionicons name="arrow-back" size={22} color="#fff" />
            </TouchableOpacity>
            <Text style={styles.headerTitle}>{title}</Text>
            <View style={{ width: 36 }} />
          </View>
        </SafeAreaView>
      </LinearGradient>

      {isLoadingPlans ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={theme.primary} />
        </View>
      ) : plans.length === 0 ? (
        <View style={styles.centered}>
          <Ionicons name={config.icon} size={56} color="#ddd" />
          <Text style={styles.emptyText}>{config.emptyText}</Text>
          {category === 'future' && (
            <TouchableOpacity
              style={[styles.createBtn, { backgroundColor: theme.primary }]}
              onPress={() => navigation.navigate('WherePage')}
            >
              <Ionicons name="add" size={18} color="#fff" />
              <Text style={styles.createBtnText}>Create a Plan</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : (
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {plans.map((plan) => (
            <TouchableOpacity
              key={plan.id}
              style={styles.planCard}
              activeOpacity={0.7}
              onPress={() => handleSelectPlan(plan)}
            >
              <View
                style={[
                  styles.planIcon,
                  { backgroundColor: (plan.iconColor || '#ae3cff') + '15' },
                ]}
              >
                {renderPlanIcon(plan, 22)}
              </View>
              <View style={styles.planInfo}>
                <Text style={styles.planName} numberOfLines={1}>
                  {plan.name}
                </Text>
                <Text style={styles.planCity}>{plan.city}</Text>
                <Text style={styles.planDate}>{formatDateRange(plan)}</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color="#ccc" />
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  topBar: { width: '100%', paddingBottom: 12 },
  safeArea: { paddingTop: 6, paddingBottom: 10 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontFamily: FontFamily.interSemiBold,
    color: '#fff',
    fontWeight: '600',
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 40,
  },
  emptyText: {
    fontSize: 16,
    color: '#999',
    fontFamily: FontFamily.interMedium,
    marginTop: 16,
  },
  createBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ae3cff',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 20,
    marginTop: 24,
    gap: 8,
  },
  createBtnText: {
    color: '#fff',
    fontSize: 15,
    fontFamily: FontFamily.interSemiBold,
    fontWeight: '600',
  },
  scrollView: { flex: 1 },
  scrollContent: { padding: 20, paddingBottom: 40 },
  planCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'white',
    borderRadius: 16,
    paddingVertical: 16,
    paddingHorizontal: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#F0F0F0',
  },
  planIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  planInfo: { flex: 1 },
  planName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
  },
  planCity: {
    fontSize: 13,
    color: '#888',
    marginTop: 4,
  },
  planDate: {
    fontSize: 12,
    color: '#999',
    marginTop: 2,
  },
});

export default TripListScreen;
