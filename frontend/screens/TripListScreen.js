import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { renderPlanIcon } from '../utils/renderPlanIcon';
import { useTripContext } from '../contexts/TripContext';
import { useVisit } from '../contexts/VisitContext';
import { FontFamily, Color } from '../GlobalStyles';
import { useTranslation } from 'react-i18next';
import { getThemeColors } from '../utils/theme';

/**
 * Categorize plans into past, current, and future based on dates.
 * Plans without dates are placed in "future".
 * Plans marked as completed via Visit are always placed in "past".
 * @param {Array} plans - Array of plan objects
 * @param {Object} completedPlanIds - Map of planId -> true for user-completed plans
 */
/**
 * Categorize plans into past, current, and future based on dates & visit completion.
 * Past plans are tagged with pastReason: 'visited' | 'expired' | 'visited_and_expired'
 */
export const categorizePlans = (plans, completedPlanIds = {}) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const past = [];
  const current = [];
  const future = [];

  plans.forEach((plan) => {
    const isCompleted = !!completedPlanIds[String(plan.backendId || plan.id)];
    const end = plan.endDate ? new Date(plan.endDate) : null;
    if (end) end.setHours(0, 0, 0, 0);
    const isDatePast = end && end < today;

    if (isCompleted && isDatePast) {
      past.push({ ...plan, pastReason: 'visited_and_expired' });
    } else if (isCompleted) {
      past.push({ ...plan, pastReason: 'visited' });
    } else if (isDatePast) {
      past.push({ ...plan, pastReason: 'expired' });
    } else {
      const start = plan.startDate ? new Date(plan.startDate) : null;
      if (start) start.setHours(0, 0, 0, 0);

      if (!start && !end) {
        future.push(plan);
      } else if (start && start > today) {
        future.push(plan);
      } else {
        current.push(plan);
      }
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
  const { t } = useTranslation();
  const { category } = route.params;
  const { savedPlans, fetchUserPlans, isLoadingPlans, switchToPlan, theme } = useTripContext();
  const {
    completedPlanIds,
    getMediaPins,
    shareMediaPins,
    loadPlanMediaPins,
    loadPlanCompletion,
  } = useVisit();
  const themeColors = getThemeColors(theme);
  const [plans, setPlans] = useState([]);

  const CATEGORY_CONFIG = {
    current: {
      icon: 'navigate-outline',
      emptyText: t('no_trips_in_progress'),
    },
    future: {
      icon: 'calendar-outline',
      emptyText: t('no_upcoming_trips'),
    },
    past: {
      icon: 'checkmark-done-outline',
      emptyText: t('no_past_trips'),
    },
  };

  useEffect(() => {
    fetchUserPlans();
  }, []);

  useEffect(() => {
    savedPlans.forEach((plan) => {
      const planKey = String(plan?.backendId || '');
      if (!planKey) return;
      const hasCheckedCompletion = Object.prototype.hasOwnProperty.call(completedPlanIds, planKey);
      if (!hasCheckedCompletion) {
        loadPlanCompletion(planKey);
      }
    });
  }, [savedPlans, completedPlanIds, loadPlanCompletion]);

  useEffect(() => {
    const categorized = categorizePlans(savedPlans, completedPlanIds);
    const list = categorized[category] || [];
    setPlans(list);
    // Load media pins for plans that might have footprints
    list.forEach(p => {
      if (p.backendId) loadPlanMediaPins(p.backendId);
    });
  }, [savedPlans, category, completedPlanIds]);

  const config = CATEGORY_CONFIG[category];

  const title =
    category === 'current'
      ? t('current_trips', 'Current Trips')
      : category === 'future'
      ? t('future_trips', 'Future Trips')
      : t('past_trips', 'Past Trips');

  const formatDateRange = (plan) => {
    if (!plan.startDate && !plan.endDate) return t('no_dates_set');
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

  const renderPlanCard = (plan) => {
    const pins = getMediaPins(plan.backendId || plan.id);
    const hasFootprints = pins.length > 0;
    const isExpired = plan.pastReason === 'expired';
    return (
      <View key={plan.id}>
        <TouchableOpacity
          style={[styles.planCard, { backgroundColor: themeColors.background.secondary }]}
          activeOpacity={0.7}
          onPress={() => handleSelectPlan(plan)}
        >
          <View
            style={[
              styles.planIcon,
              { backgroundColor: (plan.iconColor || themeColors.interactive.primary) + '15' },
            ]}
          >
            {renderPlanIcon(plan, 22)}
          </View>
          <View style={styles.planInfo}>
            <Text style={[styles.planName, { color: themeColors.text.primary }]} numberOfLines={1}>
              {plan.name}
            </Text>
            <Text style={[styles.planCity, { color: themeColors.text.secondary }]}>{plan.city}</Text>
            <Text style={[styles.planDate, { color: themeColors.text.tertiary }]}>{formatDateRange(plan)}</Text>
          </View>
          {isExpired && (
            <View style={styles.expiredBadge}>
              <Text style={styles.expiredBadgeText}>Not visited</Text>
            </View>
          )}
          <Ionicons name="chevron-forward" size={20} color={themeColors.text.tertiary} />
        </TouchableOpacity>

        {hasFootprints && (
          <View style={styles.footprintCard}>
            <View style={styles.footprintHeader}>
              <Ionicons name="images-outline" size={16} color="#ae3cff" />
              <Text style={styles.footprintTitle}>Travel Footprints</Text>
              <Text style={styles.footprintCount}>{pins.length} pin{pins.length > 1 ? 's' : ''}</Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.footprintScroll}>
              {pins.slice(0, 6).map((pin) => (
                <View key={pin.pin_id || pin.id} style={styles.footprintItem}>
                  {(pin.photo || pin.photo_data) ? (
                    <Image source={{ uri: pin.photo || pin.photo_data }} style={styles.footprintPhoto} />
                  ) : (
                    <View style={styles.footprintNoteBg}>
                      {pin.mood ? <Text style={styles.footprintMood}>{pin.mood}</Text> : <Ionicons name="chatbubble-outline" size={16} color="#ae3cff" />}
                    </View>
                  )}
                </View>
              ))}
            </ScrollView>
            <TouchableOpacity
              style={styles.shareBtn}
              onPress={() => shareMediaPins(plan.name, pins)}
            >
              <Ionicons name="share-outline" size={16} color="#fff" />
              <Text style={styles.shareBtnText}>Share Footprints</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: themeColors.background.primary }]}>
      <LinearGradient
        style={styles.topBar}
        locations={[0, 0.76]}
        colors={['#ae3cff', Color.colorPlum]}
      >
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
          <ActivityIndicator size="large" color={themeColors.interactive.primary} />
        </View>
      ) : plans.length === 0 ? (
        <View style={styles.centered}>
          <Ionicons name={config.icon} size={56} color={themeColors.text.tertiary} />
          <Text style={[styles.emptyText, { color: themeColors.text.secondary }]}>{config.emptyText}</Text>
          {category === 'future' && (
            <TouchableOpacity
              style={[styles.createBtn, { backgroundColor: themeColors.interactive.primary }]}
              onPress={() => navigation.navigate('WherePage')}
            >
              <Ionicons name="add" size={18} color={themeColors.text.inverse} />
              <Text style={styles.createBtnText}>{t('create_a_plan')}</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : (
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {category === 'past' ? (
            <>
              {/* Visited section */}
              {(() => {
                const visited = plans.filter(p => p.pastReason === 'visited' || p.pastReason === 'visited_and_expired');
                if (visited.length === 0) return null;
                return (
                  <View style={{ marginBottom: 16 }}>
                    <View style={styles.sectionHeader}>
                      <Ionicons name="checkmark-circle" size={18} color="#0A7F3F" />
                      <Text style={styles.sectionTitle}>Visited</Text>
                      <Text style={styles.sectionCount}>{visited.length}</Text>
                    </View>
                    {visited.map(plan => renderPlanCard(plan))}
                  </View>
                );
              })()}
              {/* Expired section */}
              {(() => {
                const expired = plans.filter(p => p.pastReason === 'expired');
                if (expired.length === 0) return null;
                return (
                  <View style={{ marginBottom: 16 }}>
                    <View style={styles.sectionHeader}>
                      <Ionicons name="time-outline" size={18} color="#B45309" />
                      <Text style={[styles.sectionTitle, { color: '#B45309' }]}>Expired</Text>
                      <Text style={styles.sectionCount}>{expired.length}</Text>
                    </View>
                    {expired.map(plan => renderPlanCard(plan))}
                  </View>
                );
              })()}
            </>
          ) : (
            plans.map(plan => renderPlanCard(plan))
          )}
        </ScrollView>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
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
    fontFamily: FontFamily.interMedium,
    marginTop: 16,
  },
  createBtn: {
    flexDirection: 'row',
    alignItems: 'center',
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
    borderRadius: 16,
    paddingVertical: 16,
    paddingHorizontal: 16,
    marginBottom: 12,
    borderWidth: 1,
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
  },
  planCity: {
    fontSize: 13,
    marginTop: 4,
  },
  planDate: {
    fontSize: 12,
    marginTop: 2,
  },

  // Media footprint card
  footprintCard: {
    backgroundColor: '#F8F0FF',
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
    marginTop: -4,
    borderWidth: 1,
    borderColor: '#EDE4F7',
  },
  footprintHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 10,
  },
  footprintTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#333',
    flex: 1,
  },
  footprintCount: {
    fontSize: 12,
    fontWeight: '600',
    color: '#888',
  },
  footprintScroll: {
    gap: 8,
    paddingBottom: 10,
  },
  footprintItem: {
    width: 56,
    height: 56,
    borderRadius: 12,
    overflow: 'hidden',
  },
  footprintPhoto: {
    width: '100%',
    height: '100%',
  },
  footprintNoteBg: {
    width: '100%',
    height: '100%',
    backgroundColor: '#EDE4F7',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
  },
  footprintMood: {
    fontSize: 22,
  },
  shareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#ae3cff',
    paddingVertical: 10,
    borderRadius: 12,
  },
  shareBtnText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '700',
  },

  // Past trip sections
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0A7F3F',
    flex: 1,
  },
  sectionCount: {
    fontSize: 13,
    fontWeight: '600',
    color: '#888',
  },
  expiredBadge: {
    backgroundColor: '#FEF3C7',
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 8,
    marginRight: 8,
  },
  expiredBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#B45309',
  },
});

export default TripListScreen;
