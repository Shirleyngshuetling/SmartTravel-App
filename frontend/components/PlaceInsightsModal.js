/**
 * @fileoverview PlaceInsightsModal - AI-powered insights panel for places
 * Shows LLM-generated content, heuristics, explainability, and user feedback
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Animated,
  Dimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Constants from 'expo-constants';
import { Color, FontFamily } from '../GlobalStyles';
import analyticsService from '../utils/AnalyticsService';
import { useApiClient } from '../utils/apiClient';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const API_BASE_URL = Constants.expoConfig?.extra?.backendUrl || 'http://10.249.94.128:5000';

/**
 * Star rating component for user feedback
 */
const StarRating = ({ rating, onRate, label, readonly = false }) => {
  return (
    <View style={styles.starRatingContainer}>
      <Text style={styles.starLabel}>{label}</Text>
      <View style={styles.starsRow}>
        {[1, 2, 3, 4, 5].map((star) => (
          <TouchableOpacity
            key={star}
            onPress={() => !readonly && onRate(star)}
            disabled={readonly}
          >
            <Ionicons
              name={star <= rating ? 'star' : 'star-outline'}
              size={24}
              color={star <= rating ? '#FFD700' : '#d4d4d8'}
              style={styles.star}
            />
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
};

/**
 * Tag chip component
 */
const TagChip = ({ tag, selected, onPress, selectable = false }) => (
  <TouchableOpacity
    onPress={selectable ? onPress : undefined}
    activeOpacity={selectable ? 0.7 : 1}
  >
    <View style={[styles.tagChip, selected && styles.tagChipSelected]}>
      <Text style={[styles.tagText, selected && styles.tagTextSelected]}>
        {tag}
      </Text>
    </View>
  </TouchableOpacity>
);

/**
 * Combine-with suggestion card
 */
const CombineWithCard = ({ suggestion, onPress }) => (
  <TouchableOpacity style={styles.combineCard} onPress={onPress}>
    <View style={styles.combineCardHeader}>
      <Ionicons name="walk-outline" size={16} color="#ae3cff" />
      <Text style={styles.combineDistance}>
        {suggestion.walk_time_minutes} min walk
      </Text>
    </View>
    <Text style={styles.combineName} numberOfLines={1}>
      {suggestion.name}
    </Text>
    <Text style={styles.combineCategory}>{suggestion.category}</Text>
    <Text style={styles.combineReason} numberOfLines={2}>
      {suggestion.reason}
    </Text>
  </TouchableOpacity>
);

/**
 * Match score circle component
 */
const MatchScoreCircle = ({ percentage }) => {
  const getColor = () => {
    if (percentage >= 80) return '#ae3cff';
    if (percentage >= 60) return '#FFD93D';
    return '#FF6B6B';
  };

  return (
    <View style={[styles.matchCircle, { borderColor: getColor() }]}>
      <Text style={[styles.matchPercentage, { color: getColor() }]}>
        {percentage}%
      </Text>
      <Text style={styles.matchLabel}>Match</Text>
    </View>
  );
};

/**
 * Main PlaceInsightsModal component
 */
const PlaceInsightsModal = ({
  visible,
  onClose,
  placeId,
  placeName,
  placeCategory,
  planId,
  onNavigateToPlace, // Callback to navigate to a combined place
}) => {
  const { apiFetch } = useApiClient();
  const [loading, setLoading] = useState(true);
  const [insights, setInsights] = useState(null);
  const [error, setError] = useState(null);
  const [preVisitInterest, setPreVisitInterest] = useState(0);
  const [postVisitRating, setPostVisitRating] = useState(0);
  const [selectedFeedbackTags, setSelectedFeedbackTags] = useState([]);
  const [feedbackSubmitting, setFeedbackSubmitting] = useState(false);
  const [activeTab, setActiveTab] = useState('insights'); // 'insights' | 'feedback'
  const preVisitDirty = useRef(false);   // tracks whether pre-visit rating was changed
  const postVisitDirty = useRef(false);  // tracks whether post-visit rating was changed

  const slideAnim = useState(new Animated.Value(SCREEN_HEIGHT))[0];

  const FEEDBACK_TAG_OPTIONS = [
    '👍 As Expected',
    '😍 Better Than Expected',
    '📸 Great Photos',
    '🚶 Worth the Walk',
    '💰 Good Value',
    '👎 Disappointing',
    '🚫 Skip It',
    '⏰ Too Crowded',
  ];

  // Reset feedback state when placeId changes
  useEffect(() => {
    if (placeId) {
      // Clear previous feedback state before fetching new data
      setPreVisitInterest(0);
      setPostVisitRating(0);
      setSelectedFeedbackTags([]);
      preVisitDirty.current = false;
      postVisitDirty.current = false;
    }
  }, [placeId]);

  // Fetch insights when modal opens
  useEffect(() => {
    if (visible && placeId) {
      fetchInsights();
      fetchUserFeedback();
    }
  }, [visible, placeId]);

  // Animate modal
  useEffect(() => {
    if (visible) {
      Animated.spring(slideAnim, {
        toValue: 0,
        useNativeDriver: true,
        tension: 65,
        friction: 11,
      }).start();
    } else {
      Animated.timing(slideAnim, {
        toValue: SCREEN_HEIGHT,
        duration: 200,
        useNativeDriver: true,
      }).start();
    }
  }, [visible]);

  const fetchInsights = async () => {
    setLoading(true);
    setError(null);
    
    try {
      console.log(`[AI INSIGHTS PLAN]: ${planId}`);
      const url = planId 
        ? `${API_BASE_URL}/api/insights/${placeId}?planId=${planId}`
        : `${API_BASE_URL}/api/insights/${placeId}`;
      
      const data = await apiFetch(url, {
        cache: 'no-store', // Disable HTTP caching completely
      });
      setInsights(data);
    } catch (err) {
      console.error('Error fetching insights:', err);
      setError('Unable to load insights. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const fetchUserFeedback = async () => {
    try {
      const data = await apiFetch(`${API_BASE_URL}/api/insights/${placeId}/feedback`);
      if (data.pre_visit_interest) {
        setPreVisitInterest(data.pre_visit_interest);
      }
      if (data.post_visit_rating) {
        setPostVisitRating(data.post_visit_rating);
      }
      if (data.feedback_tags) {
        setSelectedFeedbackTags(data.feedback_tags);
      }
    } catch (err) {
      // Silently ignore - no feedback saved yet is expected
      console.log('No existing feedback for this place');
    }
  };

  /**
   * Submit feedback to backend - fire-and-forget style so it continues
   * even if modal closes. Pass values directly to avoid stale state issues.
   */
  const submitFeedback = (feedbackData) => {
    const { preVisit, postVisit, tags, targetPlaceId } = feedbackData;
    
    setFeedbackSubmitting(true);
    
    // Fire-and-forget: start the request now (continues after unmount)
    apiFetch(`${API_BASE_URL}/api/insights/${targetPlaceId}/feedback`, {
      method: 'POST',
      body: JSON.stringify({
        preVisitInterest: preVisit || null,
        postVisitRating: postVisit || null,
        feedbackTags: tags && tags.length > 0 ? tags : null,
      }),
    })
      .then(() => console.log('[Feedback] Saved successfully'))
      .catch((err) => console.error('Error submitting feedback:', err));
    
    // Clear submitting indicator after brief delay (best-effort UI feedback)
    setTimeout(() => setFeedbackSubmitting(false), 1000);
  };

  const toggleFeedbackTag = (tag) => {
    const newTags = selectedFeedbackTags.includes(tag)
      ? selectedFeedbackTags.filter(t => t !== tag)
      : [...selectedFeedbackTags, tag];

    setSelectedFeedbackTags(newTags);
    // Submit whichever ratings are already set so tags stay in sync
    if (preVisitInterest !== 0) {
      submitFeedback({ preVisit: preVisitInterest, postVisit: null, tags: newTags, targetPlaceId: placeId });
    }
    if (postVisitRating !== 0) {
      submitFeedback({ preVisit: null, postVisit: postVisitRating, tags: newTags, targetPlaceId: placeId });
    }
  };

  const handlePreVisitRate = (rating) => {
    setPreVisitInterest(rating);
    preVisitDirty.current = true;
    // Only submit pre-visit — post-visit is unchanged
    submitFeedback({
      preVisit: rating,
      postVisit: null,
      tags: selectedFeedbackTags,
      targetPlaceId: placeId,
    });
  };

  const handlePostVisitRate = (rating) => {
    setPostVisitRating(rating);
    postVisitDirty.current = true;
    // Only submit post-visit — pre-visit is unchanged
    submitFeedback({
      preVisit: null,
      postVisit: rating,
      tags: selectedFeedbackTags,
      targetPlaceId: placeId,
    });
  };

  // Fire one consolidated feedback_submitted event on modal close,
  // only if the user actually changed something.
  const handleModalClose = useCallback(() => {
    if (preVisitDirty.current && preVisitInterest !== 0) {
      analyticsService.trackFeedbackSubmitted(
        { id: placeId, name: placeName, displayCategory: placeCategory },
        preVisitInterest,
        'pre_visit',
        selectedFeedbackTags
      );
      preVisitDirty.current = false;
    }
    if (postVisitDirty.current && postVisitRating !== 0) {
      analyticsService.trackFeedbackSubmitted(
        { id: placeId, name: placeName, displayCategory: placeCategory },
        postVisitRating,
        'post_visit',
        selectedFeedbackTags
      );
      postVisitDirty.current = false;
    }
    onClose();
  }, [placeId, placeName, placeCategory, preVisitInterest, postVisitRating, selectedFeedbackTags, onClose]);

  const getWalkabilityIcon = (score) => {
    // Score is now numeric 1-100
    if (score >= 80) return { icon: 'walk', color: '#ae3cff', label: 'Excellent' };
    if (score >= 60) return { icon: 'walk', color: '#90EE90', label: 'Good' };
    if (score >= 40) return { icon: 'walk', color: '#FFD93D', label: 'Moderate' };
    return { icon: 'car', color: '#FF6B6B', label: 'Limited' };
  };

  const renderInsightsTab = () => {
    if (!insights) return null;

    const walkability = getWalkabilityIcon(insights.walkability_score);

    return (
      <ScrollView style={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Match Score Section */}
        <View style={styles.section}>
          <View style={styles.matchSection}>
            <MatchScoreCircle percentage={insights.match_percentage || 75} />
            <View style={styles.matchReasons}>
              <Text style={styles.matchTitle}>Why This Fits You</Text>
              {(insights.match_reasons || []).map((reason, idx) => (
                <View key={idx} style={styles.reasonRow}>
                  <Ionicons name="checkmark-circle" size={16} color="#ae3cff" />
                  <Text style={styles.reasonText}>{reason}</Text>
                </View>
              ))}
            </View>
          </View>
        </View>

        {/* Dynamic Tags */}
        {insights.dynamic_tags && insights.dynamic_tags.length > 0 && (
          <View style={styles.section}>
            <View style={styles.tagsContainer}>
              {insights.dynamic_tags.map((tag, idx) => (
                <TagChip key={idx} tag={tag} />
              ))}
            </View>
          </View>
        )}

        {/* Short Description */}
        {insights.short_description && (
          <View style={styles.section}>
            <Text style={styles.shortDescription}>"{insights.short_description}"</Text>
          </View>
        )}

        {/* Pro Tips */}
        {insights.pro_tips && insights.pro_tips.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>
              <Ionicons name="bulb-outline" size={18} color="#FFD93D" /> Pro Tips
            </Text>
            {insights.pro_tips.map((tip, idx) => (
              <View key={idx} style={styles.tipRow}>
                <Text style={styles.tipText}>• {tip}</Text>
              </View>
            ))}
          </View>
        )}

        {/* Must-Do Move */}
        {insights.must_do_move && (
          <View style={styles.highlightBox}>
            <Ionicons name="star" size={20} color="#FFD700" />
            <View style={styles.highlightContent}>
              <Text style={styles.highlightTitle}>Must-Do Move</Text>
              <Text style={styles.highlightText}>{insights.must_do_move}</Text>
            </View>
          </View>
        )}

        {/* Perfect For */}
        {insights.perfect_for && insights.perfect_for.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>
              <Ionicons name="people-outline" size={18} color="#ae3cff" /> Perfect For
            </Text>
            <View style={styles.tagsContainer}>
              {insights.perfect_for.map((item, idx) => (
                <TagChip key={idx} tag={item} />
              ))}
            </View>
          </View>
        )}

        {/* Perfect Pairings */}
        {insights.perfect_pairings && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>
              <Ionicons name="restaurant-outline" size={18} color="#FF6B6B" /> Perfect Pairings
            </Text>
            <Text style={styles.pairingsText}>
              {typeof insights.perfect_pairings === 'string'
                ? insights.perfect_pairings
                : Object.keys(insights.perfect_pairings).join(', ')}
            </Text>
          </View>
        )}

        {/* Crowd Vibe */}
        {insights.crowd_vibe_guess && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>
              <Ionicons name="pulse-outline" size={18} color="#9B59B6" /> Crowd Vibe
            </Text>
            <Text style={styles.vibeText}>{insights.crowd_vibe_guess}</Text>
          </View>
        )}

        {/* Walkability & Area */}
        <View style={styles.section}>
          <View style={styles.walkabilityRow}>
            <View style={styles.walkabilityItem}>
              <Ionicons name={walkability.icon} size={24} color={walkability.color} />
              <Text style={styles.walkabilityText}>
                Walkability: {walkability.label}
              </Text>
            </View>
            {insights.area_vibe && (
              <View style={styles.walkabilityItem}>
                <Ionicons name="location" size={24} color="#ae3cff" />
                <Text style={styles.walkabilityText}>{insights.area_vibe}</Text>
              </View>
            )}
          </View>
        </View>

        {/* Combine With Suggestions */}
        {insights.combine_with && insights.combine_with.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>
              <Ionicons name="git-merge-outline" size={18} color="#3498DB" /> Combine With
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {insights.combine_with.map((suggestion, idx) => (
                <CombineWithCard
                  key={idx}
                  suggestion={suggestion}
                  onPress={() => onNavigateToPlace?.(suggestion.place_id)}
                />
              ))}
            </ScrollView>
          </View>
        )}

        <View style={{ height: 30 }} />
      </ScrollView>
    );
  };

  const renderFeedbackTab = () => (
    <ScrollView style={styles.scrollContent} showsVerticalScrollIndicator={false}>
      {/* Pre-Visit Interest */}
      <View style={styles.feedbackSection}>
        <Text style={styles.feedbackTitle}>
          <Ionicons name="heart-outline" size={20} color="#FF6B6B" /> How interested are you?
        </Text>
        <Text style={styles.feedbackSubtitle}>Rate before your visit</Text>
        <StarRating
          rating={preVisitInterest}
          onRate={handlePreVisitRate}
          label="Interest Level"
        />
      </View>

      {/* Post-Visit Rating */}
      <View style={styles.feedbackSection}>
        <Text style={styles.feedbackTitle}>
          <Ionicons name="checkmark-circle-outline" size={20} color="#ae3cff" /> Already visited?
        </Text>
        <Text style={styles.feedbackSubtitle}>Rate your experience</Text>
        <StarRating
          rating={postVisitRating}
          onRate={handlePostVisitRate}
          label="Experience Rating"
        />
      </View>

      {/* Quick Feedback Tags */}
      <View style={styles.feedbackSection}>
        <Text style={styles.feedbackTitle}>
          <Ionicons name="pricetags-outline" size={20} color="#9B59B6" /> Quick Tags
        </Text>
        <Text style={styles.feedbackSubtitle}>Select all that apply</Text>
        <View style={styles.feedbackTagsContainer}>
          {FEEDBACK_TAG_OPTIONS.map((tag, idx) => (
            <TagChip
              key={idx}
              tag={tag}
              selected={selectedFeedbackTags.includes(tag)}
              selectable
              onPress={() => toggleFeedbackTag(tag)}
            />
          ))}
        </View>
        {feedbackSubmitting && (
          <View style={styles.autoSaveIndicator}>
            <ActivityIndicator size="small" color="#ae3cff" />
            <Text style={styles.autoSaveText}>Saving...</Text>
          </View>
        )}
      </View>

      <View style={{ height: 30 }} />
    </ScrollView>
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={handleModalClose}
    >
      <View style={styles.overlay}>
        <TouchableOpacity style={styles.backdrop} onPress={handleModalClose} />
        
        <Animated.View
          style={[
            styles.modalContainer,
            { transform: [{ translateY: slideAnim }] },
          ]}
        >
          <LinearGradient
            colors={['#ae3cff', Color.colorPlum, '#f3e8ff', '#ffffff']}
            locations={[0, 0.07, 0.14, 0.28]}
            style={styles.gradientBackground}
          >
            {/* Header */}
            <View style={styles.header}>
              <View style={styles.dragHandle} />
              <Text style={styles.headerTitle} numberOfLines={1}>
                {placeName || 'Place Insights'}
              </Text>
              <TouchableOpacity onPress={handleModalClose} style={styles.closeButton}>
                <Ionicons name="close" size={24} color="#fff" />
              </TouchableOpacity>
            </View>

            {/* Tabs */}
            <View style={styles.tabsContainer}>
              <TouchableOpacity
                style={[styles.tab, activeTab === 'insights' && styles.activeTab]}
                onPress={() => setActiveTab('insights')}
              >
                <Ionicons
                  name="sparkles-outline"
                  size={18}
                  color={activeTab === 'insights' ? '#ae3cff' : '#a1a1aa'}
                />
                <Text
                  style={[
                    styles.tabText,
                    activeTab === 'insights' && styles.activeTabText,
                  ]}
                >
                  AI Insights
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.tab, activeTab === 'feedback' && styles.activeTab]}
                onPress={() => setActiveTab('feedback')}
              >
                <Ionicons
                  name="chatbubble-outline"
                  size={18}
                  color={activeTab === 'feedback' ? '#ae3cff' : '#a1a1aa'}
                />
                <Text
                  style={[
                    styles.tabText,
                    activeTab === 'feedback' && styles.activeTabText,
                  ]}
                >
                  My Feedback
                </Text>
              </TouchableOpacity>
            </View>

            {/* Content */}
            {loading ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator size="large" color="#ae3cff" />
                <Text style={styles.loadingText}>Generating insights...</Text>
              </View>
            ) : error ? (
              <View style={styles.errorContainer}>
                <Ionicons name="alert-circle-outline" size={48} color="#FF6B6B" />
                <Text style={styles.errorText}>{error}</Text>
                <TouchableOpacity style={styles.retryButton} onPress={fetchInsights}>
                  <Text style={styles.retryText}>Try Again</Text>
                </TouchableOpacity>
              </View>
            ) : activeTab === 'insights' ? (
              renderInsightsTab()
            ) : (
              renderFeedbackTab()
            )}
          </LinearGradient>
        </Animated.View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
  },
  modalContainer: {
    height: SCREEN_HEIGHT * 0.85,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: 'hidden',
    shadowColor: '#7c3aed',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.15,
    shadowRadius: 16,
    elevation: 12,
  },
  gradientBackground: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 8,
  },
  dragHandle: {
    position: 'absolute',
    top: 8,
    left: '50%',
    marginLeft: -20,
    width: 40,
    height: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.5)',
    borderRadius: 2,
  },
  headerTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: '700',
    color: '#fff',
    textAlign: 'center',
    marginHorizontal: 40,
    fontFamily: FontFamily.interSemiBold,
  },
  closeButton: {
    padding: 8,
  },
  tabsContainer: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    marginBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#f0edf6',
  },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
    gap: 6,
  },
  activeTab: {
    borderBottomColor: '#ae3cff',
  },
  tabText: {
    fontSize: 14,
    color: '#a1a1aa',
    fontFamily: FontFamily.interMedium,
  },
  activeTabText: {
    color: '#ae3cff',
    fontWeight: '600',
    fontFamily: FontFamily.interSemiBold,
  },
  scrollContent: {
    flex: 1,
    paddingHorizontal: 16,
  },
  section: {
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    marginBottom: 10,
    fontFamily: FontFamily.interSemiBold,
  },
  matchSection: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    shadowColor: '#7c3aed',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
    borderWidth: 1,
    borderColor: '#ede9fe',
  },
  matchCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 16,
  },
  matchPercentage: {
    fontSize: 24,
    fontWeight: 'bold',
    fontFamily: FontFamily.interSemiBold,
  },
  matchLabel: {
    fontSize: 12,
    color: '#a1a1aa',
    fontFamily: FontFamily.interRegular,
  },
  matchReasons: {
    flex: 1,
  },
  matchTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
    marginBottom: 8,
    fontFamily: FontFamily.interSemiBold,
  },
  reasonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
    gap: 6,
  },
  reasonText: {
    fontSize: 13,
    color: '#555',
    flex: 1,
    fontFamily: FontFamily.interRegular,
  },
  tagsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  tagChip: {
    backgroundColor: '#f5f0ff',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#e0d4ff',
  },
  tagChipSelected: {
    backgroundColor: '#ae3cff',
    borderColor: '#ae3cff',
  },
  tagText: {
    fontSize: 13,
    color: '#ae3cff',
    fontFamily: FontFamily.interMedium,
  },
  tagTextSelected: {
    color: '#fff',
    fontWeight: '600',
  },
  shortDescription: {
    fontSize: 16,
    fontStyle: 'italic',
    color: '#555',
    textAlign: 'center',
    lineHeight: 24,
    fontFamily: FontFamily.interRegular,
  },
  tipRow: {
    marginBottom: 6,
  },
  tipText: {
    fontSize: 14,
    color: '#555',
    lineHeight: 20,
    fontFamily: FontFamily.interRegular,
  },
  highlightBox: {
    flexDirection: 'row',
    backgroundColor: '#fffbeb',
    borderRadius: 12,
    padding: 14,
    marginBottom: 20,
    gap: 12,
    alignItems: 'flex-start',
    borderWidth: 1,
    borderColor: '#fde68a',
  },
  highlightContent: {
    flex: 1,
  },
  highlightTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#d97706',
    marginBottom: 4,
    fontFamily: FontFamily.interSemiBold,
  },
  highlightText: {
    fontSize: 14,
    color: '#555',
    lineHeight: 20,
    fontFamily: FontFamily.interRegular,
  },
  pairingsText: {
    fontSize: 14,
    color: '#555',
    lineHeight: 20,
    fontFamily: FontFamily.interRegular,
  },
  vibeText: {
    fontSize: 14,
    color: '#555',
    lineHeight: 20,
    fontFamily: FontFamily.interRegular,
  },
  walkabilityRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 14,
    shadowColor: '#7c3aed',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 2,
    borderWidth: 1,
    borderColor: '#ede9fe',
  },
  walkabilityItem: {
    alignItems: 'center',
    gap: 6,
  },
  walkabilityText: {
    fontSize: 13,
    color: '#555',
    textTransform: 'capitalize',
    fontFamily: FontFamily.interRegular,
  },
  combineCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 12,
    marginRight: 12,
    width: 160,
    shadowColor: '#7c3aed',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
    borderWidth: 1,
    borderColor: '#ede9fe',
  },
  combineCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 6,
  },
  combineDistance: {
    fontSize: 12,
    color: '#ae3cff',
    fontFamily: FontFamily.interMedium,
  },
  combineName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
    marginBottom: 2,
    fontFamily: FontFamily.interSemiBold,
  },
  combineCategory: {
    fontSize: 12,
    color: '#a1a1aa',
    marginBottom: 6,
    fontFamily: FontFamily.interRegular,
  },
  combineReason: {
    fontSize: 12,
    color: '#666',
    lineHeight: 16,
    fontFamily: FontFamily.interRegular,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
  },
  loadingText: {
    fontSize: 14,
    color: '#a1a1aa',
    fontFamily: FontFamily.interMedium,
  },
  errorContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: 32,
  },
  errorText: {
    fontSize: 14,
    color: '#FF6B6B',
    textAlign: 'center',
    fontFamily: FontFamily.interMedium,
  },
  retryButton: {
    backgroundColor: '#ae3cff',
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 20,
    marginTop: 8,
  },
  retryText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#fff',
    fontFamily: FontFamily.interSemiBold,
  },
  feedbackSection: {
    marginBottom: 28,
  },
  feedbackTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    marginBottom: 4,
    fontFamily: FontFamily.interSemiBold,
  },
  feedbackSubtitle: {
    fontSize: 13,
    color: '#a1a1aa',
    marginBottom: 12,
    fontFamily: FontFamily.interRegular,
  },
  starRatingContainer: {
    alignItems: 'center',
  },
  starLabel: {
    fontSize: 13,
    color: '#888',
    marginBottom: 8,
    fontFamily: FontFamily.interRegular,
  },
  starsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  star: {
    marginHorizontal: 2,
  },
  feedbackTagsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  submitButton: {
    backgroundColor: '#ae3cff',
    paddingVertical: 12,
    borderRadius: 24,
    alignItems: 'center',
    marginTop: 16,
  },
  submitButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#fff',
    fontFamily: FontFamily.interSemiBold,
  },
  autoSaveIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
    gap: 8,
  },
  autoSaveText: {
    fontSize: 13,
    color: '#ae3cff',
    fontFamily: FontFamily.interMedium,
  },
});

export default PlaceInsightsModal;
