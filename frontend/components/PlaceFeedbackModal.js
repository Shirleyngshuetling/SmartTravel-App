/**
 * @fileoverview FeedbackModal - Post-close feedback popup for places
 * Auto-shows after PlaceInsightsModal is closed to collect user feedback.
 */

import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ActivityIndicator,
  Dimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { FontFamily } from '../GlobalStyles';
import analyticsService from '../utils/AnalyticsService';
import { useApiClient } from '../utils/apiClient';
import { useThemeColor } from '../utils/themeUtils';
import { useTranslation } from 'react-i18next';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const API_BASE_URL = Constants.expoConfig?.extra?.backendUrl || 'http://10.249.94.128:5000';

const StarRating = ({ rating, onRate, label }) => (
  <View style={styles.starRatingContainer}>
    <Text style={styles.starLabel}>{label}</Text>
    <View style={styles.starsRow}>
      {[1, 2, 3, 4, 5].map((star) => (
        <TouchableOpacity key={star} onPress={() => onRate(star)}>
          <Ionicons
            name={star <= rating ? 'star' : 'star-outline'}
            size={28}
            color={star <= rating ? '#FFD700' : '#d4d4d8'}
            style={styles.star}
          />
        </TouchableOpacity>
      ))}
    </View>
  </View>
);

const TagChip = ({ tag, selected, onPress, theme }) => (
  <TouchableOpacity onPress={onPress} activeOpacity={0.7}>
    <View style={[styles.tagChip, selected && styles.tagChipSelected, selected && { backgroundColor: theme.primary, borderColor: theme.primary }]}>
      <Text style={[styles.tagText, { color: theme.primary }, selected && styles.tagTextSelected]}>
        {tag}
      </Text>
    </View>
  </TouchableOpacity>
);

const PlaceFeedbackModal = ({
  visible,
  onClose,
  placeId,
  placeName,
  placeCategory,
}) => {
  const { t } = useTranslation();
  const { apiFetch } = useApiClient();
  const theme = useThemeColor();
  const [preVisitInterest, setPreVisitInterest] = useState(0);
  const [postVisitRating, setPostVisitRating] = useState(0);
  const [selectedFeedbackTags, setSelectedFeedbackTags] = useState([]);
  const [feedbackSubmitting, setFeedbackSubmitting] = useState(false);

  const FEEDBACK_TAG_OPTIONS = [
    t('asExpected'),
    t('betterThanExpected'),
    t('greatPhotos'),
    t('worthTheWalk'),
    t('goodValue'),
    t('disappointing'),
    t('skipIt'),
    t('tooCrowded'),
  ];

  useEffect(() => {
    if (visible && placeId) {
      fetchUserFeedback();
    }
  }, [visible, placeId]);

  const fetchUserFeedback = async () => {
    try {
      const data = await apiFetch(
        `${API_BASE_URL}/api/insights/${placeId}/feedback`
      );
      // Set ALL values from the response; use 0/[] for missing ones
      // so stale data from a previous place is cleared, but existing
      // ratings for THIS place are preserved.
      setPreVisitInterest(data.pre_visit_interest || 0);
      setPostVisitRating(data.post_visit_rating || 0);
      setSelectedFeedbackTags(data.feedback_tags || []);
    } catch (err) {
      // On error, clear everything to avoid showing stale data
      setPreVisitInterest(0);
      setPostVisitRating(0);
      setSelectedFeedbackTags([]);
      console.error('Error fetching feedback:', err);
    }
  };

  /**
   * Submit feedback — accepts explicit values to avoid stale-state closures.
   */
  const submitFeedback = async ({ preVisit, postVisit, tags } = {}) => {
    const pre = preVisit !== undefined ? preVisit : preVisitInterest;
    const post = postVisit !== undefined ? postVisit : postVisitRating;
    const feedbackTags = tags !== undefined ? tags : selectedFeedbackTags;
    setFeedbackSubmitting(true);
    try {
      await apiFetch(`${API_BASE_URL}/api/insights/${placeId}/feedback`, {
        method: 'POST',
        body: JSON.stringify({
          preVisitInterest: pre || null,
          postVisitRating: post || null,
          feedbackTags: feedbackTags.length > 0 ? feedbackTags : null,
        }),
      });
      console.log('[FeedbackModal] Saved successfully');
    } catch (err) {
      console.error('Error submitting feedback:', err);
    } finally {
      setFeedbackSubmitting(false);
    }
  };

  const toggleFeedbackTag = (tag) => {
    setSelectedFeedbackTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const handlePreVisitRate = (rating) => {
    setPreVisitInterest(rating);
    analyticsService.trackFeedbackSubmitted(
      { id: placeId, name: placeName, displayCategory: placeCategory },
      rating,
      'pre_visit'
    );
    // Pass new rating directly to avoid stale closure
    submitFeedback({ preVisit: rating });
  };

  const handlePostVisitRate = (rating) => {
    setPostVisitRating(rating);
    analyticsService.trackFeedbackSubmitted(
      { id: placeId, name: placeName, displayCategory: placeCategory },
      rating,
      'post_visit'
    );
    // Pass new rating directly to avoid stale closure
    submitFeedback({ postVisit: rating });
  };

  const handleClose = () => {
    // Submit any pending feedback before closing
    if (preVisitInterest > 0 || postVisitRating > 0 || selectedFeedbackTags.length > 0) {
      analyticsService.trackFeedbackSubmitted(
        { id: placeId, name: placeName, displayCategory: placeCategory },
        postVisitRating || preVisitInterest || 0,
        postVisitRating ? 'post_visit' : 'pre_visit'
      );
      submitFeedback();
    }
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleClose}>
      <View style={styles.overlay}>
        <TouchableOpacity style={styles.backdrop} onPress={handleClose} />
        <View style={styles.container}>
          {/* Header */}
          <View style={styles.header}>
            <Text style={styles.headerTitle}>{t('myFeedback')}</Text>
            <TouchableOpacity onPress={handleClose} style={styles.closeBtn}>
              <Ionicons name="close" size={22} color="#666" />
            </TouchableOpacity>
          </View>
          <Text style={[styles.placeName, { color: theme.primary }]} numberOfLines={1}>
            {placeName}
          </Text>

          {/* Pre-Visit */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>
              <Ionicons name="heart-outline" size={16} color="#FF6B6B" /> {t('howInterested')}
            </Text>
            <StarRating
              rating={preVisitInterest}
              onRate={handlePreVisitRate}
              label={t('interestLevel')}
            />
          </View>

          {/* Post-Visit */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>
              <Ionicons name="checkmark-circle-outline" size={16} color={theme.primary} /> {t('alreadyVisited')}
            </Text>
            <StarRating
              rating={postVisitRating}
              onRate={handlePostVisitRate}
              label={t('experienceRating')}
            />
          </View>

          {/* Quick Tags */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>
              <Ionicons name="pricetags-outline" size={16} color="#9B59B6" /> {t('quickTags')}
            </Text>
            <View style={styles.tagsContainer}>
              {FEEDBACK_TAG_OPTIONS.map((tag, idx) => (
                <TagChip
                  key={idx}
                  tag={tag}
                  selected={selectedFeedbackTags.includes(tag)}
                  onPress={() => toggleFeedbackTag(tag)}
                  theme={theme}
                />
              ))}
            </View>
          </View>

          {/* Submit */}
          {(preVisitInterest > 0 || postVisitRating > 0 || selectedFeedbackTags.length > 0) && (
            <TouchableOpacity
              style={[styles.submitButton, { backgroundColor: theme.primary }]}
              onPress={handleClose}
              disabled={feedbackSubmitting}
            >
              {feedbackSubmitting ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Text style={styles.submitText}>{t('done')}</Text>
              )}
            </TouchableOpacity>
          )}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
  container: {
    width: SCREEN_WIDTH * 0.88,
    maxHeight: '70%',
    backgroundColor: '#fff',
    borderRadius: 20,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 8,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#222',
    fontFamily: FontFamily.interSemiBold,
  },
  closeBtn: {
    padding: 4,
  },
  placeName: {
    fontSize: 13,
    color: '#ae3cff',
    fontFamily: FontFamily.interMedium,
    marginBottom: 16,
  },
  section: {
    marginBottom: 18,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
    marginBottom: 8,
    fontFamily: FontFamily.interSemiBold,
  },
  starRatingContainer: {
    alignItems: 'center',
  },
  starLabel: {
    fontSize: 12,
    color: '#888',
    marginBottom: 6,
    fontFamily: FontFamily.interRegular,
  },
  starsRow: {
    flexDirection: 'row',
    gap: 6,
  },
  star: {
    marginHorizontal: 1,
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
  submitButton: {
    backgroundColor: '#ae3cff',
    paddingVertical: 12,
    borderRadius: 24,
    alignItems: 'center',
    marginTop: 4,
  },
  submitText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#fff',
    fontFamily: FontFamily.interSemiBold,
  },
});

export default PlaceFeedbackModal;
