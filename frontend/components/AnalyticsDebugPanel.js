/**
 * AnalyticsDebugPanel - Visual debugging component for analytics tracking
 * Shows real-time statistics and event tracking in development mode
 * @module components/AnalyticsDebugPanel
 */

import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Animated,
  ScrollView,
  Dimensions
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import analyticsService from '../utils/AnalyticsService';
import { FontFamily } from '../GlobalStyles';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

/**
 * AnalyticsDebugPanel component
 * Provides real-time visualization of analytics tracking
 */
const AnalyticsDebugPanel = ({ visible = true }) => {
  const [stats, setStats] = useState(analyticsService.getStats());
  const [isExpanded, setIsExpanded] = useState(false);
  const [recentEvents, setRecentEvents] = useState([]);
  const expandAnimation = useState(new Animated.Value(0))[0];

  useEffect(() => {
    // Subscribe to analytics updates
    const listener = (newStats) => {
      setStats(newStats);

      // Add to recent events (keep last 5)
      const eventTypes = [];
      if (newStats.impressions > stats.impressions) {
        eventTypes.push({ type: 'impression', time: Date.now() });
      }
      if (newStats.clicks > stats.clicks) {
        eventTypes.push({ type: 'click', time: Date.now() });
      }
      if (newStats.dwells > stats.dwells) {
        eventTypes.push({ type: 'dwell', time: Date.now() });
      }

      if (eventTypes.length > 0) {
        setRecentEvents(prev => [...eventTypes, ...prev].slice(0, 5));
      }
    };

    analyticsService.addDebugListener(listener);

    return () => {
      analyticsService.removeDebugListener(listener);
    };
  }, [stats]);

  useEffect(() => {
    Animated.timing(expandAnimation, {
      toValue: isExpanded ? 1 : 0,
      duration: 300,
      useNativeDriver: false
    }).start();
  }, [isExpanded]);

  const handleFlush = async () => {
    await analyticsService.flush();
  };

  const handleReset = () => {
    analyticsService.resetStats();
    setRecentEvents([]);
  };

  if (!visible) return null;

  const panelHeight = expandAnimation.interpolate({
    inputRange: [0, 1],
    outputRange: [60, 320]
  });

  const getEventIcon = (type) => {
    switch (type) {
      case 'impression': return 'eye-outline';
      case 'click': return 'hand-left-outline';
      case 'dwell': return 'time-outline';
      default: return 'analytics-outline';
    }
  };

  const getEventColor = (type) => {
    switch (type) {
      case 'impression': return '#3b82f6';
      case 'click': return '#10b981';
      case 'dwell': return '#f59e0b';
      default: return '#6b7280';
    }
  };

  return (
    <Animated.View style={[styles.container, { height: panelHeight }]}>
      {/* Header */}
      <TouchableOpacity
        style={styles.header}
        onPress={() => setIsExpanded(!isExpanded)}
        activeOpacity={0.8}
      >
        <View style={styles.headerLeft}>
          <Ionicons name="analytics" size={20} color="#fff" />
          <Text style={styles.headerTitle}>Analytics Tracking</Text>
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{stats.pending}</Text>
          </View>
        </View>
        <Ionicons
          name={isExpanded ? 'chevron-down' : 'chevron-up'}
          size={20}
          color="#fff"
        />
      </TouchableOpacity>

      {/* Expanded Content */}
      {isExpanded && (
        <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
          {/* Session Info */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Session Info</Text>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Session ID:</Text>
              <Text style={styles.infoValue} numberOfLines={1}>
                {stats.sessionId?.substring(0, 20)}...
              </Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>User ID:</Text>
              <Text style={styles.infoValue}>{stats.userId}</Text>
            </View>
          </View>

          {/* Statistics Grid */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Event Statistics</Text>
            <View style={styles.statsGrid}>
              <View style={styles.statCard}>
                <Ionicons name="eye-outline" size={20} color="#3b82f6" />
                <Text style={styles.statValue}>{stats.impressions}</Text>
                <Text style={styles.statLabel}>Impressions</Text>
              </View>
              <View style={styles.statCard}>
                <Ionicons name="hand-left-outline" size={20} color="#10b981" />
                <Text style={styles.statValue}>{stats.clicks}</Text>
                <Text style={styles.statLabel}>Clicks</Text>
              </View>
              <View style={styles.statCard}>
                <Ionicons name="time-outline" size={20} color="#f59e0b" />
                <Text style={styles.statValue}>{stats.dwells}</Text>
                <Text style={styles.statLabel}>Dwells</Text>
              </View>
              <View style={styles.statCard}>
                <Ionicons name="stats-chart-outline" size={20} color="#8b5cf6" />
                <Text style={styles.statValue}>{stats.totalEvents}</Text>
                <Text style={styles.statLabel}>Total</Text>
              </View>
            </View>
          </View>

          {/* Queue Status */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Queue Status</Text>
            <View style={styles.queueBar}>
              <View style={styles.queueSegment}>
                <Text style={[styles.queueText, { color: '#10b981' }]}>
                  Sent: {stats.sent}
                </Text>
              </View>
              <View style={styles.queueSegment}>
                <Text style={[styles.queueText, { color: '#f59e0b' }]}>
                  Pending: {stats.pending}
                </Text>
              </View>
              <View style={styles.queueSegment}>
                <Text style={[styles.queueText, { color: '#ef4444' }]}>
                  Failed: {stats.failed}
                </Text>
              </View>
            </View>
          </View>

          {/* Recent Events */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Recent Events</Text>
            {recentEvents.length === 0 ? (
              <Text style={styles.emptyText}>No recent events</Text>
            ) : (
              recentEvents.map((event, index) => (
                <View key={`${event.type}-${event.time}-${index}`} style={styles.eventItem}>
                  <Ionicons
                    name={getEventIcon(event.type)}
                    size={16}
                    color={getEventColor(event.type)}
                  />
                  <Text style={styles.eventType}>{event.type}</Text>
                  <Text style={styles.eventTime}>
                    {new Date(event.time).toLocaleTimeString()}
                  </Text>
                </View>
              ))
            )}
          </View>

          {/* Action Buttons */}
          <View style={styles.actions}>
            <TouchableOpacity
              style={[styles.actionButton, styles.flushButton]}
              onPress={handleFlush}
            >
              <Ionicons name="cloud-upload-outline" size={16} color="#fff" />
              <Text style={styles.actionButtonText}>Flush Queue</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.actionButton, styles.resetButton]}
              onPress={handleReset}
            >
              <Ionicons name="refresh-outline" size={16} color="#fff" />
              <Text style={styles.actionButtonText}>Reset Stats</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      )}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#1f2937',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 10,
    zIndex: 1000,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#374151',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerTitle: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    fontFamily: FontFamily.interSemiBold,
    marginLeft: 8,
  },
  badge: {
    backgroundColor: '#ef4444',
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 2,
    marginLeft: 8,
  },
  badgeText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '700',
  },
  content: {
    flex: 1,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  section: {
    marginBottom: 16,
  },
  sectionTitle: {
    color: '#9ca3af',
    fontSize: 12,
    fontWeight: '600',
    fontFamily: FontFamily.interSemiBold,
    textTransform: 'uppercase',
    marginBottom: 8,
    letterSpacing: 0.5,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  infoLabel: {
    color: '#9ca3af',
    fontSize: 13,
    fontFamily: FontFamily.interRegular,
  },
  infoValue: {
    color: '#fff',
    fontSize: 13,
    fontFamily: FontFamily.interMedium,
    flex: 1,
    textAlign: 'right',
  },
  statsGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  statCard: {
    flex: 1,
    backgroundColor: '#374151',
    borderRadius: 8,
    padding: 12,
    marginHorizontal: 4,
    alignItems: 'center',
  },
  statValue: {
    color: '#fff',
    fontSize: 20,
    fontWeight: '700',
    fontFamily: FontFamily.interBold,
    marginTop: 4,
  },
  statLabel: {
    color: '#9ca3af',
    fontSize: 10,
    fontFamily: FontFamily.interRegular,
    marginTop: 2,
  },
  queueBar: {
    flexDirection: 'row',
    backgroundColor: '#374151',
    borderRadius: 8,
    padding: 12,
    justifyContent: 'space-between',
  },
  queueSegment: {
    flex: 1,
  },
  queueText: {
    fontSize: 12,
    fontWeight: '600',
    fontFamily: FontFamily.interSemiBold,
    textAlign: 'center',
  },
  eventItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#374151',
    borderRadius: 6,
    padding: 8,
    marginBottom: 6,
  },
  eventType: {
    color: '#fff',
    fontSize: 13,
    fontFamily: FontFamily.interMedium,
    marginLeft: 8,
    flex: 1,
    textTransform: 'capitalize',
  },
  eventTime: {
    color: '#9ca3af',
    fontSize: 11,
    fontFamily: FontFamily.interRegular,
  },
  emptyText: {
    color: '#6b7280',
    fontSize: 13,
    fontFamily: FontFamily.interRegular,
    textAlign: 'center',
    paddingVertical: 8,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
    marginBottom: 8,
  },
  actionButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 8,
    marginHorizontal: 4,
  },
  flushButton: {
    backgroundColor: '#3b82f6',
  },
  resetButton: {
    backgroundColor: '#6b7280',
  },
  actionButtonText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '600',
    fontFamily: FontFamily.interSemiBold,
    marginLeft: 6,
  },
});

export default AnalyticsDebugPanel;
