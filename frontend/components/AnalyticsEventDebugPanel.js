/**
 * AnalyticsDebugPanel - Real-time debug overlay for analytics tracking
 * Displays counts for all 7 user_events types, queue status, and recent events.
 * @module components/AnalyticsDebugPanel
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Animated,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import analyticsService from '../utils/AnalyticsService';
import { FontFamily } from '../GlobalStyles';
import { useAuth } from '../contexts/AuthContext';

// ── Event-type metadata (icon, colour, label) ───────────────────────────────
const EVENT_META = {
  card_impression: { icon: 'eye-outline',          color: '#3b82f6', label: 'Impr' },
  card_dwell:      { icon: 'time-outline',          color: '#f59e0b', label: 'Dwell' },
  card_click:      { icon: 'hand-left-outline',     color: '#f97316', label: 'Click' },
  modal_dwell:     { icon: 'reader-outline',        color: '#06b6d4', label: 'Modal' },
  marker_click:    { icon: 'location-outline',      color: '#ef4444', label: 'Marker' },
  tripbag_add:     { icon: 'heart',                 color: '#ec4899', label: 'Bag+' },
  tripbag_remove:  { icon: 'heart-dislike',         color: '#6b7280', label: 'Bag−' },
  filter_click:    { icon: 'funnel-outline',        color: '#8b5cf6', label: 'Filter' },
  scroll_depth:    { icon: 'swap-vertical-outline',  color: '#14b8a6', label: 'Scroll' },
};

const AnalyticsEventDebugPanel = ({ visible = true }) => {
  const { user, token } = useAuth();
  const [stats, setStats] = useState(analyticsService.getStats());
  const [isExpanded, setIsExpanded] = useState(false);
  const [recentEvents, setRecentEvents] = useState([]);
  const expandAnim = useRef(new Animated.Value(0)).current;
  const prevStatsRef = useRef(stats);

  // Subscribe to analytics updates
  useEffect(() => {
    const listener = (newStats) => {
      const prev = prevStatsRef.current;
      const fresh = [];
      Object.keys(EVENT_META).forEach((key) => {
        if ((newStats[key] || 0) > (prev[key] || 0)) {
          fresh.push({ type: key, time: Date.now() });
        }
      });
      if (fresh.length > 0) {
        setRecentEvents((r) => [...fresh, ...r].slice(0, 8));
      }
      prevStatsRef.current = newStats;
      setStats(newStats);
    };
    analyticsService.addDebugListener(listener);
    return () => analyticsService.removeDebugListener(listener);
  }, []);

  // Expand / collapse animation
  useEffect(() => {
    Animated.timing(expandAnim, {
      toValue: isExpanded ? 1 : 0,
      duration: 250,
      useNativeDriver: false,
    }).start();
  }, [isExpanded]);

  if (!visible) return null;

  const panelHeight = expandAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [42, 420],
  });

  const meta = (type) =>
    EVENT_META[type] || { icon: 'analytics-outline', color: '#6b7280', label: type };

  return (
    <Animated.View style={[styles.container, { height: panelHeight }]}>
      {/* ── Collapsed header ─────────────────────────────────────────── */}
      <TouchableOpacity
        style={styles.header}
        onPress={() => setIsExpanded(!isExpanded)}
        activeOpacity={0.8}
      >
        <View style={styles.headerLeft}>
          <Ionicons name="analytics" size={16} color="#fff" />
          <Text style={styles.headerTitle}>Analytics</Text>
          {Object.keys(EVENT_META).map((key) => {
            const m = meta(key);
            const val = stats[key] || 0;
            if (val === 0) return null;
            return (
              <View key={key} style={[styles.chip, { backgroundColor: m.color + '33' }]}>
                <Ionicons name={m.icon} size={10} color={m.color} />
                <Text style={[styles.chipText, { color: m.color }]}>{val}</Text>
              </View>
            );
          })}
        </View>
        <View style={styles.headerRight}>
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{stats.pending}</Text>
          </View>
          <Ionicons name={isExpanded ? 'chevron-down' : 'chevron-up'} size={16} color="#fff" />
        </View>
      </TouchableOpacity>

      {/* ── Expanded content ─────────────────────────────────────────── */}
      {isExpanded && (
        <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
          {/* Session info */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Session</Text>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>ID</Text>
              <Text style={styles.infoValue} numberOfLines={1}>
                {stats.sessionId?.substring(0, 24)}…
              </Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>User</Text>
              <Text style={styles.infoValue}>{stats.userId}</Text>
            </View>
          </View>

          {/* 7 event-type counters + Total */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Events</Text>
            <View style={styles.statsGrid}>
              {Object.keys(EVENT_META).map((key) => {
                const m = meta(key);
                return (
                  <View key={key} style={styles.statCard}>
                    <Ionicons name={m.icon} size={16} color={m.color} />
                    <Text style={styles.statValue}>{stats[key] || 0}</Text>
                    <Text style={styles.statLabel}>{m.label}</Text>
                  </View>
                );
              })}
              <View style={styles.statCard}>
                <Ionicons name="stats-chart-outline" size={16} color="#fff" />
                <Text style={styles.statValue}>{stats.totalEvents}</Text>
                <Text style={styles.statLabel}>Total</Text>
              </View>
            </View>
          </View>

          {/* Queue status */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Queue</Text>
            <View style={styles.queueBar}>
              <View style={styles.queueSegment}>
                <Text style={[styles.queueText, { color: '#10b981' }]}>Sent: {stats.sent}</Text>
              </View>
              <View style={styles.queueSegment}>
                <Text style={[styles.queueText, { color: '#f59e0b' }]}>Pending: {stats.pending}</Text>
              </View>
              <View style={styles.queueSegment}>
                <Text style={[styles.queueText, { color: '#ef4444' }]}>Failed: {stats.failed}</Text>
              </View>
            </View>
          </View>

          {/* Recent events */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Recent Events</Text>
            {recentEvents.length === 0 ? (
              <Text style={styles.emptyText}>No events yet</Text>
            ) : (
              recentEvents.map((evt, i) => {
                const m = meta(evt.type);
                return (
                  <View key={`${evt.type}-${evt.time}-${i}`} style={styles.eventItem}>
                    <Ionicons name={m.icon} size={14} color={m.color} />
                    <Text style={[styles.eventType, { color: m.color }]}>{m.label}</Text>
                    <Text style={styles.eventTime}>
                      {new Date(evt.time).toLocaleTimeString()}
                    </Text>
                  </View>
                );
              })
            )}
          </View>

          {/* Action buttons */}
          <View style={styles.actions}>
            <TouchableOpacity
              style={[styles.actionBtn, { backgroundColor: '#3b82f6' }]}
              onPress={() => analyticsService.flush()}
            >
              <Ionicons name="cloud-upload-outline" size={14} color="#fff" />
              <Text style={styles.actionText}>Flush</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.actionBtn, { backgroundColor: '#6b7280' }]}
              onPress={() => { analyticsService.resetStats(); setRecentEvents([]); }}
            >
              <Ionicons name="refresh-outline" size={14} color="#fff" />
              <Text style={styles.actionText}>Reset</Text>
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
    bottom: 0, left: 0, right: 0,
    backgroundColor: '#1f2937',
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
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
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#374151',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    gap: 4,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerTitle: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '600',
    fontFamily: FontFamily.interSemiBold,
    marginRight: 4,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 8,
    gap: 2,
  },
  chipText: { fontSize: 10, fontWeight: '700' },
  badge: {
    backgroundColor: '#ef4444',
    borderRadius: 10,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  badgeText: { color: '#fff', fontSize: 10, fontWeight: '700' },
  content: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  section: { marginBottom: 14 },
  sectionTitle: {
    color: '#9ca3af',
    fontSize: 10,
    fontWeight: '600',
    fontFamily: FontFamily.interSemiBold,
    textTransform: 'uppercase',
    marginBottom: 6,
    letterSpacing: 0.5,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 3,
  },
  infoLabel: { color: '#9ca3af', fontSize: 12, fontFamily: FontFamily.interRegular },
  infoValue: { color: '#fff', fontSize: 12, fontFamily: FontFamily.interMedium, flex: 1, textAlign: 'right' },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  statCard: {
    width: '22%',
    backgroundColor: '#374151',
    borderRadius: 8,
    paddingVertical: 8,
    alignItems: 'center',
  },
  statValue: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
    fontFamily: FontFamily.interBold,
    marginTop: 2,
  },
  statLabel: { color: '#9ca3af', fontSize: 8, fontFamily: FontFamily.interRegular, marginTop: 1 },
  queueBar: {
    flexDirection: 'row',
    backgroundColor: '#374151',
    borderRadius: 8,
    padding: 10,
    justifyContent: 'space-between',
  },
  queueSegment: { flex: 1 },
  queueText: { fontSize: 11, fontWeight: '600', fontFamily: FontFamily.interSemiBold, textAlign: 'center' },
  eventItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#374151',
    borderRadius: 6,
    padding: 6,
    marginBottom: 4,
  },
  eventType: { fontSize: 12, fontFamily: FontFamily.interMedium, marginLeft: 6, flex: 1 },
  eventTime: { color: '#9ca3af', fontSize: 10, fontFamily: FontFamily.interRegular },
  emptyText: { color: '#6b7280', fontSize: 12, fontFamily: FontFamily.interRegular, textAlign: 'center', paddingVertical: 6 },
  actions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
    marginBottom: 8,
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 8,
    marginHorizontal: 3,
    gap: 4,
  },
  actionText: { color: '#fff', fontSize: 12, fontWeight: '600', fontFamily: FontFamily.interSemiBold },
});

export default AnalyticsEventDebugPanel;
