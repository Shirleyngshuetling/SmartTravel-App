/**
 * AnalyticsService - Professional user behavior tracking service
 * Implements batch reporting, session management, and offline support
 * Aligned with database_design.md specifications for MongoDB collections
 * @module utils/AnalyticsService
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { Platform } from 'react-native';

const API_BASE_URL = Constants.expoConfig?.extra?.backendUrl || 'http://10.249.94.128:5000';
const TEST_MODE = Constants.expoConfig?.extra?.testModeFrontend === 'true';
const BATCH_SIZE = 10; // Send when we have 10 events
const BATCH_INTERVAL = 5000; // Or every 5 seconds
const MAX_RETRY_ATTEMPTS = 3;
const SESSION_STORAGE_KEY = '@analytics_session';
const PENDING_EVENTS_KEY = '@analytics_pending_events';

/**
 * Analytics Service - Singleton class for tracking user behavior
 */
class AnalyticsService {
  constructor() {
    this.sessionId = null;
    this.userId = 'u0001'; // Default user ID
    this.eventQueue = [];
    this.batchTimer = null;
    this.isInitialized = false;
    this.debugListeners = [];
    this.stats = {
      totalEvents: 0,
      impressions: 0,
      clicks: 0,
      dwells: 0,
      scrolls: 0,
      sent: 0,
      failed: 0,
      pending: 0
    };

    // Track visible cards for dwell time calculation
    this.visibleCards = new Map();

    // Current scroll depth
    this.currentScrollDepth = 0;

    // Track which scroll milestones have been reached (to avoid duplicates)
    this.scrollMilestonesReached = new Set();

    // Viewport bounds for accurate visibility detection
    // Set by the parent ScrollView's onLayout handler
    this.viewportTop = 0;
    this.viewportBottom = 9999;
  }

  /**
   * Set the visible viewport bounds (absolute screen coordinates).
   * Called by the parent screen when the ScrollView layout changes.
   */
  setViewportBounds(top, bottom) {
    this.viewportTop = top;
    this.viewportBottom = bottom;
  }

  /**
   * Initialize the analytics service
   */
  async initialize(userId = 'u0001') {
    if (this.isInitialized) return;

    this.userId = userId;

    // Try to restore existing session or create new one
    await this.restoreOrCreateSession();

    // Load pending events from storage
    await this.loadPendingEvents();

    // Start batch timer
    this.startBatchTimer();

    this.isInitialized = true;
    console.log(`📊 Analytics initialized - Session: ${this.sessionId}`);

    this.notifyDebugListeners();
  }

  /**
   * Restore existing session or create a new one
   */
  async restoreOrCreateSession() {
    try {
      const stored = await AsyncStorage.getItem(SESSION_STORAGE_KEY);
      if (stored) {
        const { sessionId, timestamp } = JSON.parse(stored);
        const now = Date.now();
        // Session expires after 30 minutes of inactivity
        if (now - timestamp < 30 * 60 * 1000) {
          this.sessionId = sessionId;
          console.log('📱 Restored session:', sessionId);
        }
      }

      if (!this.sessionId) {
        this.sessionId = `sess_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        await this.saveSession();
        console.log('🆕 Created new session:', this.sessionId);
      }
    } catch (error) {
      console.error('Failed to restore session:', error);
      this.sessionId = `sess_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    }
  }

  /**
   * Save session to storage
   */
  async saveSession() {
    try {
      await AsyncStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({
        sessionId: this.sessionId,
        timestamp: Date.now()
      }));
    } catch (error) {
      console.error('Failed to save session:', error);
    }
  }

  /**
   * Load pending events from storage
   */
  async loadPendingEvents() {
    try {
      const stored = await AsyncStorage.getItem(PENDING_EVENTS_KEY);
      if (stored) {
        const events = JSON.parse(stored);
        this.eventQueue.push(...events);
        this.stats.pending = events.length;
        console.log(`📦 Loaded ${events.length} pending events`);
      }
    } catch (error) {
      console.error('Failed to load pending events:', error);
    }
  }

  /**
   * Save pending events to storage
   */
  async savePendingEvents() {
    try {
      await AsyncStorage.setItem(PENDING_EVENTS_KEY, JSON.stringify(this.eventQueue));
    } catch (error) {
      console.error('Failed to save pending events:', error);
    }
  }

  /**
   * Start batch timer for periodic sending
   */
  startBatchTimer() {
    if (this.batchTimer) return;

    this.batchTimer = setInterval(() => {
      if (this.eventQueue.length > 0) {
        this.sendBatch();
      }
    }, BATCH_INTERVAL);
  }

  /**
   * Stop batch timer
   */
  stopBatchTimer() {
    if (this.batchTimer) {
      clearInterval(this.batchTimer);
      this.batchTimer = null;
    }
  }

  /**
   * Get device information
   */
  getDeviceInfo() {
    return {
      ua: `${Device.osName}/${Device.osVersion}`,
      platform: Platform.OS,
      model: Device.modelName || 'unknown',
      screen: {
        w: Device.deviceName ? 390 : 1920, // Simplified
        h: Device.deviceName ? 844 : 1080
      }
    };
  }

  /**
   * Auto-complete dwell tracking for stale cards
   * This handles cards that scrolled out but didn't trigger exit events
   */
  autoCompleteStaleDwells() {
    const now = Date.now();
    const MAX_DWELL_TIME = 30000; // 30 seconds max dwell time

    // If we have too many visible cards, complete the oldest ones
    if (this.visibleCards.size > 10) {
      const sortedCards = Array.from(this.visibleCards.entries())
        .sort((a, b) => a[1].startTime - b[1].startTime);

      // Complete the oldest half
      const toComplete = sortedCards.slice(0, Math.floor(sortedCards.length / 2));
      toComplete.forEach(([cardId, cardInfo]) => {
        this.completeDwell(cardId, cardInfo);
      });
    }

    // Complete cards that have been visible for too long
    this.visibleCards.forEach((cardInfo, cardId) => {
      const dwellTime = now - cardInfo.startTime;
      if (dwellTime > MAX_DWELL_TIME) {
        this.completeDwell(cardId, cardInfo);
      }
    });
  }

  /**
   * Complete dwell tracking for a specific card
   */
  completeDwell(cardId, cardInfo) {
    const dwellMs = Date.now() - cardInfo.startTime;

    // Only track if user spent meaningful time (> 500ms)
    if (dwellMs > 500) {
      const cardData = cardInfo.data;
      const event = {
        rec_id: cardData.rec_id || 'unknown',
        ts: new Date().toISOString(),
        user_id: this.userId,
        session_id: this.sessionId,
        event: 'view',
        entity_type: 'destination',
        entity_id: cardId,
        city_id: cardData.city_id || 1,
        context: {
          surface: cardData.surface || 'explore',
          rank: cardData.rank || 0,
          algo: 'deepfm'
        },
        metrics: {
          dwell_ms: dwellMs,
          scroll_depth: this.currentScrollDepth
        },
        device: this.getDeviceInfo()
      };

      this.addEvent(event);
      this.stats.dwells++;

      console.log(`⏱️  Dwell: ${cardData.title || cardId} (${dwellMs}ms)`);
    }

    // Remove from tracking
    this.visibleCards.delete(cardId);
  }

  /**
   * Track card impression (card entered viewport)
   */
  trackImpression(cardData) {
    const place_id = cardData.place_id || cardData.id;
    const { rec_id, city_id, rank, surface = 'explore', trackingKey } = cardData;
    const key = trackingKey || place_id;

    // Don't track duplicate impressions for the same card instance
    if (this.visibleCards.has(key)) return;

    // Before tracking new impression, auto-complete dwells for old cards
    this.autoCompleteStaleDwells();

    const event = {
      rec_id: rec_id || 'unknown',
      ts: new Date().toISOString(),
      user_id: this.userId,
      session_id: this.sessionId,
      event: 'impression',
      entity_type: 'destination',
      entity_id: place_id,
      city_id: city_id || 1,
      context: {
        surface: surface,
        rank: rank || 0,
        algo: 'deepfm'
      },
      metrics: {
        dwell_ms: 0,
        scroll_depth: this.currentScrollDepth
      },
      device: this.getDeviceInfo()
    };

    this.addEvent(event);
    this.stats.impressions++;

    // Start tracking visibility for dwell time (using trackingKey for uniqueness)
    this.visibleCards.set(key, {
      startTime: Date.now(),
      data: cardData
    });

    console.log(`👁️  Impression: ${cardData.title || place_id} [${surface}]`);
  }

  /**
   * Track card click
   */
  trackClick(cardData) {
    const place_id = cardData.place_id || cardData.id;
    const { rec_id, city_id, rank, surface = 'explore', trackingKey } = cardData;
    const key = trackingKey || place_id;

    // Calculate dwell time if card was visible
    let dwellMs = 0;
    if (this.visibleCards.has(key)) {
      const cardInfo = this.visibleCards.get(key);
      dwellMs = Date.now() - cardInfo.startTime;
    }

    const event = {
      rec_id: rec_id || 'unknown',
      ts: new Date().toISOString(),
      user_id: this.userId,
      session_id: this.sessionId,
      event: 'click',
      entity_type: 'destination',
      entity_id: place_id,
      city_id: city_id || 1,
      context: {
        surface: surface,
        rank: rank || 0,
        algo: 'deepfm'
      },
      metrics: {
        dwell_ms: dwellMs,
        scroll_depth: this.currentScrollDepth
      },
      device: this.getDeviceInfo()
    };

    this.addEvent(event);
    this.stats.clicks++;

    console.log(`🖱️  Click: ${cardData.title || place_id} (dwell: ${dwellMs}ms)`);
  }

  /**
   * Track card becoming invisible (to calculate dwell time)
   */
  trackCardExit(cardData) {
    const place_id = cardData.place_id || cardData.id;
    const { trackingKey } = cardData;
    const key = trackingKey || place_id;

    if (!this.visibleCards.has(key)) return;

    const cardInfo = this.visibleCards.get(key);
    this.completeDwell(key, cardInfo);
  }

  /**
   * Track scroll depth
   */
  trackScroll(scrollDepth) {
    this.currentScrollDepth = scrollDepth;

    // Track significant scroll milestones (only once per milestone)
    const milestones = [0.25, 0.5, 0.75, 0.9];

    milestones.forEach(milestone => {
      // Check if we've reached this milestone and haven't tracked it yet
      if (scrollDepth >= milestone && !this.scrollMilestonesReached.has(milestone)) {
        this.scrollMilestonesReached.add(milestone);
        this.stats.scrolls++;
        console.log(`📜 Scroll depth: ${(milestone * 100).toFixed(0)}%`);
      }
    });
  }

  /**
   * Add event to queue
   */
  addEvent(event) {
    this.eventQueue.push(event);
    this.stats.totalEvents++;
    this.stats.pending = this.eventQueue.length;

    this.notifyDebugListeners();

    // Auto-send if batch size reached
    if (this.eventQueue.length >= BATCH_SIZE) {
      this.sendBatch();
    }

    // Save to storage for offline support
    this.savePendingEvents();
  }

  /**
   * Send batch of events to backend
   */
  async sendBatch(retryCount = 0) {
    if (this.eventQueue.length === 0) return;

    const batch = [...this.eventQueue];
    this.eventQueue = [];

    try {
      console.log(`📤 Sending batch of ${batch.length} events...`);

      // In test mode, simulate successful send without actual network request
      if (TEST_MODE) {
        console.log('🧪 Test Mode: Simulating successful send (data not sent to backend)');
        await new Promise(resolve => setTimeout(resolve, 200)); // Simulate network delay
      } else {
        // Send each event individually (as per current API design)
        const promises = batch.map(event =>
          fetch(`${API_BASE_URL}/api/interactions/view`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(event),
            timeout: 5000
          })
        );

        await Promise.all(promises);
      }

      this.stats.sent += batch.length;
      this.stats.pending = this.eventQueue.length;

      console.log(`✅ Batch sent successfully (${batch.length} events)`);

      // Clear stored pending events
      await AsyncStorage.removeItem(PENDING_EVENTS_KEY);

      this.notifyDebugListeners();

    } catch (error) {
      console.error('❌ Failed to send batch:', error.message);

      // Retry logic
      if (retryCount < MAX_RETRY_ATTEMPTS) {
        console.log(`🔄 Retrying... (${retryCount + 1}/${MAX_RETRY_ATTEMPTS})`);
        this.eventQueue.unshift(...batch);
        setTimeout(() => this.sendBatch(retryCount + 1), 2000 * (retryCount + 1));
      } else {
        // Give up and put back in queue
        this.eventQueue.unshift(...batch);
        this.stats.failed += batch.length;
        this.stats.pending = this.eventQueue.length;
        await this.savePendingEvents();
      }

      this.notifyDebugListeners();
    }
  }

  /**
   * Manually flush all pending events
   */
  async flush() {
    console.log('🚀 Flushing all pending events...');
    await this.sendBatch();
  }

  /**
   * Get current statistics
   */
  getStats() {
    return {
      ...this.stats,
      sessionId: this.sessionId,
      userId: this.userId,
      queueSize: this.eventQueue.length,
      visibleCardsCount: this.visibleCards.size
    };
  }

  /**
   * Add debug listener for real-time updates
   */
  addDebugListener(listener) {
    this.debugListeners.push(listener);
  }

  /**
   * Remove debug listener
   */
  removeDebugListener(listener) {
    this.debugListeners = this.debugListeners.filter(l => l !== listener);
  }

  /**
   * Notify all debug listeners
   */
  notifyDebugListeners() {
    const stats = this.getStats();
    this.debugListeners.forEach(listener => listener(stats));
  }

  /**
   * Reset statistics (for testing)
   */
  resetStats() {
    this.stats = {
      totalEvents: 0,
      impressions: 0,
      clicks: 0,
      dwells: 0,
      scrolls: 0,
      sent: 0,
      failed: 0,
      pending: 0
    };
    this.eventQueue = [];
    this.visibleCards.clear();
    this.scrollMilestonesReached.clear();
    this.currentScrollDepth = 0;
    this.notifyDebugListeners();
  }

  /**
   * Cleanup and shutdown
   */
  shutdown() {
    this.stopBatchTimer();
    this.flush();
    this.isInitialized = false;
  }
}

// Export singleton instance
const analyticsService = new AnalyticsService();
export default analyticsService;
