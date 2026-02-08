/**
 * AnalyticsService - User behaviour tracking for the Explore page
 *
 * Tracks seven event types aligned with the MongoDB user_events schema:
 *   card_impression, card_dwell, marker_click,
 *   tripbag_add, tripbag_remove, filter_click, scroll_depth
 *
 * Features: batch reporting, session management, offline queue.
 * @module utils/AnalyticsService
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { Platform, Dimensions } from 'react-native';

const API_BASE_URL = Constants.expoConfig?.extra?.backendUrl || 'http://10.249.82.158:5000';
const BATCH_SIZE = 10;
const BATCH_INTERVAL = 5000; // ms
const MAX_RETRY_ATTEMPTS = 3;
const SESSION_STORAGE_KEY = '@analytics_session';
const PENDING_EVENTS_KEY = '@analytics_pending_events';

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get('window');

class AnalyticsService {
  constructor() {
    this.sessionId = null;
    this.userId = 'u0001';
    this.eventQueue = [];
    this.batchTimer = null;
    this.isInitialized = false;
    this.debugListeners = [];

    // Stats aligned with the seven event types
    this.stats = {
      totalEvents: 0,
      card_impression: 0,
      card_dwell: 0,
      marker_click: 0,
      tripbag_add: 0,
      tripbag_remove: 0,
      filter_click: 0,
      scroll_depth: 0,
      sent: 0,
      failed: 0,
      pending: 0,
    };

    // Visible-card tracker for dwell calculation
    this.visibleCards = new Map();

    // Current scroll depth (0-1)
    this.currentScrollDepth = 0;
    this.scrollMilestonesReached = new Set();

    // Viewport bounds — default (0,0) prevents premature impressions
    this.viewportTop = 0;
    this.viewportBottom = 0;
  }

  // ---------------------------------------------------------------------------
  // Viewport
  // ---------------------------------------------------------------------------
  setViewportBounds(top, bottom) {
    this.viewportTop = top;
    this.viewportBottom = bottom;
  }

  // ---------------------------------------------------------------------------
  // Initialisation & Session
  // ---------------------------------------------------------------------------
  async initialize(userId = 'u0001') {
    if (this.isInitialized) return;
    this.userId = userId;
    await this.restoreOrCreateSession();
    await this.loadPendingEvents();
    this.startBatchTimer();
    this.isInitialized = true;
    console.log(`📊 Analytics initialized – Session: ${this.sessionId}`);
    this.notifyDebugListeners();
  }

  async restoreOrCreateSession() {
    try {
      const stored = await AsyncStorage.getItem(SESSION_STORAGE_KEY);
      if (stored) {
        const { sessionId, timestamp } = JSON.parse(stored);
        if (Date.now() - timestamp < 30 * 60 * 1000) {
          this.sessionId = sessionId;
        }
      }
      if (!this.sessionId) {
        this.sessionId = `sess_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        await this.saveSession();
      }
    } catch {
      this.sessionId = `sess_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    }
  }

  async saveSession() {
    try {
      await AsyncStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({
        sessionId: this.sessionId,
        timestamp: Date.now(),
      }));
    } catch (e) { /* silent */ }
  }

  // ---------------------------------------------------------------------------
  // Pending-event persistence (offline support)
  // ---------------------------------------------------------------------------
  async loadPendingEvents() {
    try {
      const stored = await AsyncStorage.getItem(PENDING_EVENTS_KEY);
      if (stored) {
        const events = JSON.parse(stored);
        this.eventQueue.push(...events);
        this.stats.pending = events.length;
      }
    } catch { /* silent */ }
  }

  async savePendingEvents() {
    try {
      await AsyncStorage.setItem(PENDING_EVENTS_KEY, JSON.stringify(this.eventQueue));
    } catch { /* silent */ }
  }

  // ---------------------------------------------------------------------------
  // Batch timer
  // ---------------------------------------------------------------------------
  startBatchTimer() {
    if (this.batchTimer) return;
    this.batchTimer = setInterval(() => {
      if (this.eventQueue.length > 0) this.sendBatch();
    }, BATCH_INTERVAL);
  }

  stopBatchTimer() {
    if (this.batchTimer) { clearInterval(this.batchTimer); this.batchTimer = null; }
  }

  // ---------------------------------------------------------------------------
  // Device helper
  // ---------------------------------------------------------------------------
  getDeviceInfo() {
    return {
      platform: Platform.OS,
      model: Device.modelName || 'unknown',
      screen: { w: SCREEN_W, h: SCREEN_H },
    };
  }

  // ---------------------------------------------------------------------------
  // Core: build a document that matches the MongoDB user_events schema
  // ---------------------------------------------------------------------------
  buildEvent(eventType, { entity = null, ui = null, metrics = null } = {}) {
    return {
      ts: new Date().toISOString(),
      user_id: this.userId,
      session_id: this.sessionId,
      event: eventType,
      page: 'explore',
      ...(entity && { entity }),
      ui: {
        surface: ui?.surface || 'explore',
        rank: ui?.rank ?? 0,
        scroll_depth: this.currentScrollDepth,
        card_visible_pct: ui?.card_visible_pct ?? null,
      },
      ...(metrics && { metrics }),
      device: this.getDeviceInfo(),
    };
  }

  // ---------------------------------------------------------------------------
  // 1. card_impression
  // ---------------------------------------------------------------------------
  trackImpression(cardData) {
    const key = cardData.trackingKey || cardData.place_id || cardData.id;
    if (this.visibleCards.has(key)) return;

    this.autoCompleteStaleDwells();

    const event = this.buildEvent('card_impression', {
      entity: {
        type: 'destination',
        id: String(cardData.place_id || cardData.id),
        name: cardData.title || '',
        category: cardData.surface || 'explore',
      },
      ui: {
        surface: cardData.surface || 'explore',
        rank: cardData.rank ?? 0,
        card_visible_pct: cardData.card_visible_pct ?? null,
      },
    });

    this.addEvent(event);
    this.stats.card_impression++;

    this.visibleCards.set(key, { startTime: Date.now(), data: cardData });
    console.log(`👁️  Impression: ${cardData.title || key} [${cardData.surface}]`);
  }

  // ---------------------------------------------------------------------------
  // 2. card_dwell  (fired when card exits viewport or on unmount)
  // ---------------------------------------------------------------------------
  trackCardExit(cardData) {
    const key = cardData.trackingKey || cardData.place_id || cardData.id;
    if (!this.visibleCards.has(key)) return;
    const info = this.visibleCards.get(key);
    this.completeDwell(key, info);
  }

  completeDwell(key, cardInfo) {
    const dwellMs = Date.now() - cardInfo.startTime;
    this.visibleCards.delete(key);

    if (dwellMs < 500) return; // ignore sub-500 ms glances

    const d = cardInfo.data;
    const event = this.buildEvent('card_dwell', {
      entity: {
        type: 'destination',
        id: String(d.place_id || d.id),
        name: d.title || '',
        category: d.surface || 'explore',
      },
      ui: { surface: d.surface || 'explore', rank: d.rank ?? 0 },
      metrics: { dwell_ms: dwellMs },
    });

    this.addEvent(event);
    this.stats.card_dwell++;
    console.log(`⏱️  Dwell: ${d.title || key} (${dwellMs}ms)`);
  }

  autoCompleteStaleDwells() {
    const now = Date.now();
    const MAX = 30000;
    if (this.visibleCards.size > 10) {
      const sorted = [...this.visibleCards.entries()].sort((a, b) => a[1].startTime - b[1].startTime);
      sorted.slice(0, Math.floor(sorted.length / 2)).forEach(([k, v]) => this.completeDwell(k, v));
    }
    this.visibleCards.forEach((v, k) => { if (now - v.startTime > MAX) this.completeDwell(k, v); });
  }

  // ---------------------------------------------------------------------------
  // 3. marker_click
  // ---------------------------------------------------------------------------
  trackMarkerClick(poiData) {
    const event = this.buildEvent('marker_click', {
      entity: {
        type: 'destination',
        id: String(poiData.id),
        name: poiData.name || poiData.title || '',
        category: poiData.category || '',
      },
    });
    this.addEvent(event);
    this.stats.marker_click++;
    console.log(`📍 Marker click: ${poiData.name || poiData.id}`);
  }

  // ---------------------------------------------------------------------------
  // 4. tripbag_add
  // ---------------------------------------------------------------------------
  trackTripbagAdd(poiData) {
    const event = this.buildEvent('tripbag_add', {
      entity: {
        type: 'destination',
        id: String(poiData.id),
        name: poiData.title || poiData.name || '',
        category: poiData.category || poiData.displayCategory || '',
      },
    });
    this.addEvent(event);
    this.stats.tripbag_add++;
    console.log(`❤️  Tripbag add: ${poiData.title || poiData.id}`);
  }

  // ---------------------------------------------------------------------------
  // 5. tripbag_remove
  // ---------------------------------------------------------------------------
  trackTripbagRemove(poiData) {
    const event = this.buildEvent('tripbag_remove', {
      entity: {
        type: 'destination',
        id: String(poiData.id),
        name: poiData.title || poiData.name || '',
        category: poiData.category || poiData.displayCategory || '',
      },
    });
    this.addEvent(event);
    this.stats.tripbag_remove++;
    console.log(`💔 Tripbag remove: ${poiData.title || poiData.id}`);
  }

  // ---------------------------------------------------------------------------
  // 6. filter_click
  // ---------------------------------------------------------------------------
  trackFilterClick(filterFrom, filterTo) {
    const event = this.buildEvent('filter_click', {
      entity: { type: 'filter', id: filterTo, name: filterTo },
      metrics: { filter_from: filterFrom, filter_to: filterTo },
    });
    this.addEvent(event);
    this.stats.filter_click++;
    console.log(`🏷️  Filter: ${filterFrom} → ${filterTo}`);
  }

  // ---------------------------------------------------------------------------
  // 7. scroll_depth
  // ---------------------------------------------------------------------------
  trackScroll(scrollDepth) {
    this.currentScrollDepth = scrollDepth;
    const milestones = [0.25, 0.5, 0.75, 0.9];
    milestones.forEach((m) => {
      if (scrollDepth >= m && !this.scrollMilestonesReached.has(m)) {
        this.scrollMilestonesReached.add(m);
        const event = this.buildEvent('scroll_depth', {
          entity: { type: 'page', id: 'explore', name: 'Explore' },
          metrics: { milestone: m },
        });
        this.addEvent(event);
        this.stats.scroll_depth++;
        console.log(`📜 Scroll depth: ${(m * 100).toFixed(0)}%`);
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Event queue
  // ---------------------------------------------------------------------------
  addEvent(event) {
    this.eventQueue.push(event);
    this.stats.totalEvents++;
    this.stats.pending = this.eventQueue.length;
    this.notifyDebugListeners();
    if (this.eventQueue.length >= BATCH_SIZE) this.sendBatch();
    this.savePendingEvents();
  }

  async sendBatch(retryCount = 0) {
    if (this.eventQueue.length === 0) return;
    const batch = [...this.eventQueue];
    this.eventQueue = [];

    try {
      console.log(`📤 Sending batch of ${batch.length} events…`);
      await Promise.all(
        batch.map((evt) =>
          fetch(`${API_BASE_URL}/api/interactions/event`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(evt),
          })
        )
      );
      this.stats.sent += batch.length;
      this.stats.pending = this.eventQueue.length;
      console.log(`✅ Batch sent (${batch.length} events)`);
      await AsyncStorage.removeItem(PENDING_EVENTS_KEY);
    } catch (error) {
      console.error('❌ Batch send failed:', error.message);
      if (retryCount < MAX_RETRY_ATTEMPTS) {
        this.eventQueue.unshift(...batch);
        setTimeout(() => this.sendBatch(retryCount + 1), 2000 * (retryCount + 1));
      } else {
        this.eventQueue.unshift(...batch);
        this.stats.failed += batch.length;
        this.stats.pending = this.eventQueue.length;
        await this.savePendingEvents();
      }
    }
    this.notifyDebugListeners();
  }

  async flush() { await this.sendBatch(); }

  // ---------------------------------------------------------------------------
  // Debug / stats
  // ---------------------------------------------------------------------------
  getStats() {
    return {
      ...this.stats,
      sessionId: this.sessionId,
      userId: this.userId,
      queueSize: this.eventQueue.length,
      visibleCardsCount: this.visibleCards.size,
    };
  }

  addDebugListener(listener) { this.debugListeners.push(listener); }
  removeDebugListener(listener) { this.debugListeners = this.debugListeners.filter((l) => l !== listener); }
  notifyDebugListeners() { const s = this.getStats(); this.debugListeners.forEach((l) => l(s)); }

  resetStats() {
    this.stats = {
      totalEvents: 0, card_impression: 0, card_dwell: 0,
      marker_click: 0, tripbag_add: 0, tripbag_remove: 0,
      filter_click: 0, scroll_depth: 0,
      sent: 0, failed: 0, pending: 0,
    };
    this.eventQueue = [];
    this.visibleCards.clear();
    this.scrollMilestonesReached.clear();
    this.currentScrollDepth = 0;
    this.notifyDebugListeners();
  }

  shutdown() {
    this.stopBatchTimer();
    this.flush();
    this.isInitialized = false;
  }
}

const analyticsService = new AnalyticsService();
export default analyticsService;
