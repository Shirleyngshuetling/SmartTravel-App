/**
 * AnalyticsService - User behaviour tracking across all screens
 *
 * Tracks 24 event types aligned with the MongoDB user_events schema:
 *   card_impression, card_dwell, card_click, modal_dwell,
 *   marker_click, tripbag_add, tripbag_remove, filter_click, scroll_depth,
 *   schedule_navigate_click, arrange_click, itinerary_add, itinerary_remove,
 *   ai_sort_used, manual_reorder, roadmap_dwell, feedback_submitted,
 *   visit_day_complete, visit_day_end_early, poi_completed, media_pin_drop,
 *   media_pin_share, visit_navigate_click, calendar_export
 *
 * Features: batch reporting, session management, offline queue.
 * @module utils/AnalyticsService
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { Platform, Dimensions, AppState } from 'react-native';
import { useAuth } from '../contexts/AuthContext';
import { normalizeCuisineArray, normalizeTagArray } from './placeDataNormalization';

const API_BASE_URL = Constants.expoConfig?.extra?.backendUrl || 'http://10.132.193.150:5000';
const BATCH_SIZE = 10;
const BATCH_INTERVAL = 5000; // ms
const MAX_RETRY_ATTEMPTS = 3;
const SESSION_STORAGE_KEY = '@analytics_session';
const PENDING_EVENTS_KEY = '@analytics_pending_events';
const CARD_CLICK_GUARD_MS = 2000;
const TRIPBAG_REVERSAL_WINDOW_MS = 5000;
const MIN_CARD_DWELL_MS = 1500;
const MAX_CARD_DWELL_MS = 120000;
const MIN_MODAL_DWELL_MS = 2000;
const MAX_MODAL_DWELL_MS = 900000;
const MAX_ROADMAP_DWELL_MS = 3600000;
const SCROLL_EVENT_MIN_DELTA_PX = 200;
const SCROLL_EVENT_MIN_INTERVAL_MS = 400;

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get('window');

class AnalyticsService {
  constructor() {
    this.sessionId = null;
    this.userId = null; // Set via initialize() from AuthContext
    this.planId = null;    // active travel plan ID — null when exploring without a plan
    this.recId = null;     // current recommendation batch ID
    this.currentContext = null; // destination context from last feed response (season, weather, etc.)
    this.eventQueue = [];
    this.batchTimer = null;
    this.isInitialized = false;
    this.debugListeners = [];

    // Stats aligned with the 17 event types
    this.stats = {
      totalEvents: 0,
      card_impression: 0,
      card_dwell: 0,
      card_click: 0,
      modal_dwell: 0,
      marker_click: 0,
      tripbag_add: 0,
      tripbag_remove: 0,
      filter_click: 0,
      scroll_depth: 0,
      schedule_navigate_click: 0,
      arrange_click: 0,
      itinerary_add: 0,
      itinerary_remove: 0,
      ai_sort_used: 0,
      manual_reorder: 0,
      roadmap_dwell: 0,
      feedback_submitted: 0,
      visit_day_complete: 0,
      visit_day_end_early: 0,
      poi_completed: 0,
      media_pin_drop: 0,
      media_pin_share: 0,
      visit_navigate_click: 0,
      calendar_export: 0,
      sent: 0,
      failed: 0,
      pending: 0,
    };

    // Dedup guard — tracks recent event keys with timestamps
    this._recentEvents = new Map(); // dedupKey → timestamp

    // Send-lock to prevent overlapping sendBatch calls
    this._isSending = false;

    // Roadmap screen dwell tracking
    this.roadmapOpenedAt = null;

    // Active modal tracking (for modal_dwell)
    this.activeModal = null; // { placeId, placeName, category, openedAt }

    // Visible-card tracker for dwell calculation
    this.visibleCards = new Map();

    // Current scroll depth (pixels)
    this.currentScrollDepth = 0;
    this.maxScrollDepthPx = 0;
    this.lastScrollDepthEventPx = 0;
    this.lastScrollEventAt = 0;

    // Deferred / correlated event guards
    this.pendingCardClick = null;
    this.pendingTripbagEvents = new Map();

    // App visibility guard (for dwell reliability)
    this.appState = AppState.currentState || 'active';
    this.isAppVisible = this.appState === 'active';
    this.hiddenSince = null;
    this.appStateSubscription = AppState.addEventListener('change', this.handleAppStateChange);

    // Viewport bounds — default (0,0) prevents premature impressions
    this.viewportTop = 0;
    this.viewportBottom = 0;
  }

  // ---------------------------------------------------------------------------
  // Active plan context
  // ---------------------------------------------------------------------------
  setPlanId(planId) {
    this.planId = planId || null;
  }

  // ---------------------------------------------------------------------------
  // Recommendation batch context
  // Called by Explore screen each time a new feed response arrives.
  // rec_id and context are both stamped directly onto every subsequent event
  // so the backend never needs a MongoDB lookup to know destination context.
  // ---------------------------------------------------------------------------
  setRecId(recId) {
    this.recId = recId || null;
  }

  setContext(context) {
    this.currentContext = context || null;
  }

  // ---------------------------------------------------------------------------
  // Viewport
  // ---------------------------------------------------------------------------
  setViewportBounds(top, bottom) {
    this.viewportTop = top;
    this.viewportBottom = bottom;
  }

  handleAppStateChange = (nextState) => {
    const now = Date.now();
    const wasVisible = this.isAppVisible;
    const isNowVisible = nextState === 'active';

    this.appState = nextState;
    this.isAppVisible = isNowVisible;

    if (wasVisible && !isNowVisible) {
      this.hiddenSince = now;
      return;
    }

    if (!wasVisible && isNowVisible && this.hiddenSince) {
      const hiddenDuration = now - this.hiddenSince;
      this.hiddenSince = null;

      if (this.activeModal?.openedAt) {
        this.activeModal.openedAt += hiddenDuration;
      }

      if (this.roadmapOpenedAt) {
        this.roadmapOpenedAt += hiddenDuration;
      }

      this.visibleCards.forEach((value) => {
        value.startTime += hiddenDuration;
      });
    }
  };

  _clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  _clearPendingCardClick() {
    if (this.pendingCardClick?.timer) {
      clearTimeout(this.pendingCardClick.timer);
    }
    this.pendingCardClick = null;
  }

  // ---------------------------------------------------------------------------
  // Initialisation & Session
  // ---------------------------------------------------------------------------

  /**
   * Decode JWT payload to extract user_id
   * @param {string} token - JWT token
   * @returns {string|null} User ID from token or null
   */
  decodeJwtUserId(token) {
    try {
      if (!token) return null;
      const parts = token.split('.');
      if (parts.length !== 3) return null;
      const payload = JSON.parse(atob(parts[1]));
      return payload.user_id || payload.userId || payload.sub || null;
    } catch (error) {
      console.warn('Analytics: Failed to decode JWT:', error.message);
      return null;
    }
  }

  async initialize(userId = null) {
    if (this.isInitialized) return;    
    // If no userId provided, try to extract from JWT token
    let resolvedUserId = userId;
    if (!resolvedUserId && this.userToken) {
      resolvedUserId = this.decodeJwtUserId(this.userToken);
      console.log('Analytics: Extracted user_id from JWT:', resolvedUserId);
    }
    
    if (!resolvedUserId) {
      console.warn('Analytics: No user ID provided and no JWT token set, skipping initialization');
      return;
    }
    
    this.userId = resolvedUserId;
    await this.restoreOrCreateSession();
    await this.loadPendingEvents();
    this.startBatchTimer();
    this.isInitialized = true;
    console.log(`Analytics initialized – Session: ${this.sessionId}, User: ${this.userId}`);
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
        // Clear immediately so a crash before the next savePendingEvents()
        // won't cause these events to be loaded (and sent) again.
        await AsyncStorage.removeItem(PENDING_EVENTS_KEY);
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
  buildEvent(eventType, { entity = null, ui = null, metrics = null, page = null } = {}) {
    return {
      ts: new Date().toISOString(),
      user_id: this.userId,
      session_id: this.sessionId,
      plan_id: this.planId,  // null when exploring without a plan
      event: eventType,
      page: page || 'explore',
      ...(entity && { entity }),
      ui: {
        surface: ui?.surface || page || 'explore',
        rank: ui?.rank ?? 0,
        scroll_depth: this.currentScrollDepth,
        card_visible_pct: ui?.card_visible_pct ?? null,
        ...(this.recId && { rec_id: this.recId }),
      },
      // Stamp destination context directly on the event — the backend reads
      // this without needing a MongoDB lookup, eliminating all race conditions.
      ...(this.currentContext && { context: this.currentContext }),
      ...(metrics && { metrics }),
      device: this.getDeviceInfo(),
    };
  }

  // ---------------------------------------------------------------------------
  // Helper: resolve the real place category from card data
  // Prefers displayCategory / tag (e.g. "Attraction", "Pub") over the raw
  // OSM category ("tourism", "amenity") or UI surface name.
  // ---------------------------------------------------------------------------
  _resolveCategory(d) {
    return d.displayCategory || d.category || d.tag || d.surface || '';
  }

  // ---------------------------------------------------------------------------
  // Helper: Build entity object with POI metadata for MongoDB schema alignment
  // ---------------------------------------------------------------------------
  _buildEntity(d) {
    const entity = {
      type: 'destination',
      id: String(d.place_id || d.id || ''),
      name: d.title || d.name || '',
      category: this._resolveCategory(d),
    };
    // POI metadata for DeepFM training (per init_mongo.js schema)
    // Handle both naming conventions: poi_tags/tags, poi_cuisines/cuisine
      const tags = Array.isArray(d.poi_tags)
        ? normalizeTagArray(d.poi_tags)
        : (Array.isArray(d.tags) ? normalizeTagArray(d.tags) : []);
      const cuisines = Array.isArray(d.poi_cuisines)
        ? normalizeCuisineArray(d.poi_cuisines)
        : (Array.isArray(d.cuisine)
          ? normalizeCuisineArray(d.cuisine)
          : (Array.isArray(d.cuisines) ? normalizeCuisineArray(d.cuisines) : []));
    const popularity = d.popularity_score ?? d.poi_popularity;
      if (tags.length > 0) entity.poi_tags = tags.join('|');
      if (cuisines.length > 0) entity.poi_cuisines = cuisines.join('|');
    if (popularity != null) entity.poi_popularity = Number(popularity);
    if (d.city != null) entity.poi_city = String(d.city);
    return entity;
  }

  // ---------------------------------------------------------------------------
  // 1a. trackCardEnter  (start dwell tracking only – no impression)
  //     Called by useCardTracker the instant a card enters the viewport.
  // ---------------------------------------------------------------------------
  trackCardEnter(cardData) {
    if (!this.isAppVisible) return;
    const key = cardData.trackingKey || cardData.place_id || cardData.id;
    this.autoCompleteStaleDwells();
    // (Re-)start dwell timer for this card
    this.visibleCards.set(key, { startTime: Date.now(), data: cardData });
  }

  // ---------------------------------------------------------------------------
  // 1b. card_impression  (fired after card is visible ≥ 1 s)
  //     useCardTracker handles cooldown / min-visible-time; this just records.
  // ---------------------------------------------------------------------------
  trackImpression(cardData) {
    if (!this.isAppVisible) return;

    const event = this.buildEvent('card_impression', {
      entity: this._buildEntity(cardData),
      ui: {
        surface: cardData.surface || 'explore',
        rank: cardData.rank ?? 0,
        card_visible_pct: cardData.card_visible_pct ?? null,
      },
    });

    this.addEvent(event);
    this.stats.card_impression++;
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
    if (!this.isAppVisible) {
      this.visibleCards.delete(key);
      return;
    }

    const rawDwellMs = Date.now() - cardInfo.startTime;
    this.visibleCards.delete(key);

    if (rawDwellMs < MIN_CARD_DWELL_MS) return;

    const dwellMs = this._clamp(rawDwellMs, MIN_CARD_DWELL_MS, MAX_CARD_DWELL_MS);

    const d = cardInfo.data;
    const followedByClick = cardInfo.wasClicked || false;
    const event = this.buildEvent('card_dwell', {
      entity: this._buildEntity(d),
      ui: { surface: d.surface || 'explore', rank: d.rank ?? 0 },
      metrics: { dwell_ms: dwellMs, followed_by_click: followedByClick },
    });

    this.addEvent(event);
    this.stats.card_dwell++;
  }

  autoCompleteStaleDwells() {
    const now = Date.now();
    if (this.visibleCards.size > 10) {
      const sorted = [...this.visibleCards.entries()].sort((a, b) => a[1].startTime - b[1].startTime);
      sorted.slice(0, Math.floor(sorted.length / 2)).forEach(([k, v]) => this.completeDwell(k, v));
    }
    this.visibleCards.forEach((v, k) => {
      if (now - v.startTime > MAX_CARD_DWELL_MS) this.completeDwell(k, v);
    });
  }

  // ---------------------------------------------------------------------------
  // 2b. card_click  (fired when user taps a card to open details modal)
  // ---------------------------------------------------------------------------
  trackCardClick(cardData) {
    // Note: wasClicked is now set in trackModalOpen() before dwells are
    // completed, since visibleCards is already empty by the time the
    // deferred card_click fires.
    const event = this.buildEvent('card_click', {
      entity: this._buildEntity(cardData),
      ui: {
        surface: cardData.surface || 'explore',
        rank: cardData.rank ?? 0,
      },
    });
    this.addEvent(event);
    this.stats.card_click++;
  }

  trackCardClickDeferred(cardData, delayMs = CARD_CLICK_GUARD_MS) {
    this._clearPendingCardClick();

    const placeId = String(cardData?.id || cardData?.place_id || '');
    const timer = setTimeout(() => {
      const stillVisibleModalForPlace =
        this.activeModal &&
        String(this.activeModal.placeId || '') === placeId &&
        this.isAppVisible;

      if (stillVisibleModalForPlace) {
        this.trackCardClick(cardData);
      }
      this.pendingCardClick = null;
    }, delayMs);

    this.pendingCardClick = { timer, placeId };
  }

  // ---------------------------------------------------------------------------
  // 2c. modal_dwell  (tracks time spent in PlaceInsightsModal)
  //     trackModalOpen() is called when the modal opens.
  //     trackModalClose() fires the event when the modal closes.
  // ---------------------------------------------------------------------------
  trackModalOpen(placeData) {
    this._clearPendingCardClick();

    // Complete all active dwells now so modal-viewing time doesn't inflate them.
    // Mark the clicked card's dwell as followed_by_click = true.
    const clickedId = String(placeData.id || placeData.place_id || '');
    this._pausedCards = [];
    if (this.visibleCards.size > 0) {
      // Snapshot entries — completeDwell mutates the map via delete()
      const entries = [...this.visibleCards.entries()];
      for (const [k, v] of entries) {
        const isClicked = String(v.data.place_id || v.data.id || '') === clickedId;
        if (isClicked) {
          v.wasClicked = true;
        }
        this.completeDwell(k, v);
        // Remember non-clicked cards so we can restart their dwell on modal close
        if (!isClicked) {
          this._pausedCards.push({ key: k, data: v.data });
        }
      }
    }

    this.activeModal = {
      placeId: clickedId,
      placeName: placeData.name || placeData.title || '',
      // Store full place data for POI metadata in modal_dwell event
      placeData: placeData,
      category: this._resolveCategory(placeData),
      openedAt: Date.now(),
    };
  }

  trackModalClose() {
    if (!this.activeModal) return;

    if (
      this.pendingCardClick &&
      this.pendingCardClick.placeId === String(this.activeModal.placeId || '')
    ) {
      this._clearPendingCardClick();
    }

    if (!this.isAppVisible) {
      this.activeModal = null;
      this._pausedCards = [];
      return;
    }

    const rawDwellMs = Date.now() - this.activeModal.openedAt;
    const m = this.activeModal;
    this.activeModal = null;

    if (rawDwellMs >= MIN_MODAL_DWELL_MS) {
      const dwellMs = this._clamp(rawDwellMs, MIN_MODAL_DWELL_MS, MAX_MODAL_DWELL_MS);

      const event = this.buildEvent('modal_dwell', {
        entity: m.placeData ? this._buildEntity(m.placeData) : {
          type: 'destination',
          id: m.placeId,
          name: m.placeName,
          category: m.category,
        },
        metrics: { dwell_ms: dwellMs },
      });
      this.addEvent(event);
      this.stats.modal_dwell++;
    }

    // Restart dwell tracking for cards that were paused when the modal opened.
    // These cards are still on-screen; their previous dwell was already recorded.
    this._resumePausedDwells();
  }

  _resumePausedDwells() {
    if (!this._pausedCards || this._pausedCards.length === 0) return;
    const now = Date.now();
    for (const { key, data } of this._pausedCards) {
      this.visibleCards.set(key, { startTime: now, data });
    }
    this._pausedCards = [];
  }

  // ---------------------------------------------------------------------------
  // 3. marker_click
  // ---------------------------------------------------------------------------
  trackMarkerClick(poiData) {
    const event = this.buildEvent('marker_click', {
      entity: this._buildEntity(poiData),
    });
    this.addEvent(event);
    this.stats.marker_click++;
  }

  // ---------------------------------------------------------------------------
  // 4. tripbag_add
  // ---------------------------------------------------------------------------
  trackTripbagAdd(poiData) {
    this._bufferTripbagEvent('tripbag_add', poiData);
  }

  // ---------------------------------------------------------------------------
  // 5. tripbag_remove
  // ---------------------------------------------------------------------------
  trackTripbagRemove(poiData, page = null) {
    this._bufferTripbagEvent('tripbag_remove', poiData, page);
  }

  _bufferTripbagEvent(eventType, poiData, page = null) {
    const placeId = String(poiData?.id || poiData?.place_id || '');
    if (!placeId) return;

    const oppositeType = eventType === 'tripbag_add' ? 'tripbag_remove' : 'tripbag_add';
    const pending = this.pendingTripbagEvents.get(placeId);

    if (pending && pending.type === oppositeType) {
      const elapsed = Date.now() - pending.startedAt;
      if (elapsed <= TRIPBAG_REVERSAL_WINDOW_MS) {
        clearTimeout(pending.timer);
        this.pendingTripbagEvents.delete(placeId);
        console.log(`Tripbag noise cancelled: ${oppositeType} + ${eventType} (${placeId})`);
        return;
      }
    }

    if (pending?.timer) {
      clearTimeout(pending.timer);
    }

    const timer = setTimeout(() => {
      const event = this.buildEvent(eventType, {
        entity: this._buildEntity(poiData),
        page,
      });
      this.addEvent(event);
      this.stats[eventType]++;
      this.pendingTripbagEvents.delete(placeId);
      console.log(`Tripbag settled: ${eventType} ${poiData.title || poiData.id}`);
    }, TRIPBAG_REVERSAL_WINDOW_MS);

    this.pendingTripbagEvents.set(placeId, {
      type: eventType,
      startedAt: Date.now(),
      timer,
    });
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
    console.log(`Filter: ${filterFrom} → ${filterTo}`);
  }

  // ---------------------------------------------------------------------------
  // 7. scroll_depth
  // ---------------------------------------------------------------------------
  trackScroll(scrollDepthPx, contentHeightPx = null) {
    if (!this.isAppVisible) return;

    const depthPx = Math.max(0, Number(scrollDepthPx) || 0);
    this.currentScrollDepth = depthPx;
    this.maxScrollDepthPx = Math.max(this.maxScrollDepthPx, depthPx);

    const now = Date.now();
    const depthDelta = this.maxScrollDepthPx - this.lastScrollDepthEventPx;
    const elapsed = now - this.lastScrollEventAt;

    const shouldEmit =
      this.lastScrollEventAt === 0 ||
      (depthDelta >= SCROLL_EVENT_MIN_DELTA_PX && elapsed >= SCROLL_EVENT_MIN_INTERVAL_MS);

    if (!shouldEmit) return;

    const event = this.buildEvent('scroll_depth', {
      entity: { type: 'page', id: 'explore', name: 'Explore' },
      metrics: {
        depth_px: this.maxScrollDepthPx,
        ...(contentHeightPx != null ? { content_height_px: Math.max(0, Number(contentHeightPx) || 0) } : {}),
      },
    });
    this.addEvent(event);
    this.stats.scroll_depth++;
    this.lastScrollDepthEventPx = this.maxScrollDepthPx;
    this.lastScrollEventAt = now;
  }

  // ---------------------------------------------------------------------------
  // 8. schedule_navigate_click  (user taps "Navigate" between two places on Roadmap)
  // ---------------------------------------------------------------------------
  trackNavigateClick(originPlace, destinationPlace, dayIndex) {
    const event = this.buildEvent('schedule_navigate_click', {
      entity: this._buildEntity(destinationPlace),
      metrics: {
        origin_id: String(originPlace.id),
        destination_id: String(destinationPlace.id),
        day_index: dayIndex,
      },
      page: 'roadmap',
    });
    this.addEvent(event);
    this.stats.schedule_navigate_click++;
    console.log(`Navigate: ${originPlace.name || originPlace.id} → ${destinationPlace.name || destinationPlace.id}`);
  }

  // ---------------------------------------------------------------------------
  // 9. arrange_click  (user taps "Arrange your map" in Tripbag)
  // ---------------------------------------------------------------------------
  trackArrangeClick(selectedPlaceIds) {
    const event = this.buildEvent('arrange_click', {
      entity: { type: 'page', id: 'tripbag', name: 'Tripbag' },
      metrics: { place_ids: selectedPlaceIds },
      page: 'tripbag',
    });
    this.addEvent(event);
    this.stats.arrange_click++;
    console.log(`Arrange click: ${selectedPlaceIds.length} places`);
  }

  // ---------------------------------------------------------------------------
  // 10. itinerary_add  (user assigns a place to a day in Roadmap Overview)
  // ---------------------------------------------------------------------------
  trackItineraryAdd(placeData, dayIndex) {
    const event = this.buildEvent('itinerary_add', {
      entity: this._buildEntity(placeData),
      metrics: { day_index: dayIndex },
      page: 'roadmap',
    });
    this.addEvent(event);
    this.stats.itinerary_add++;
    console.log(`Itinerary add: ${placeData.name || placeData.id} → Day ${dayIndex + 1}`);
  }

  // ---------------------------------------------------------------------------
  // 11. itinerary_remove  (user removes a place from a day in Roadmap)
  // ---------------------------------------------------------------------------
  trackItineraryRemove(placeData, dayIndex) {
    const event = this.buildEvent('itinerary_remove', {
      entity: this._buildEntity(placeData),
      metrics: { day_index: dayIndex },
      page: 'roadmap',
    });
    this.addEvent(event);
    this.stats.itinerary_remove++;
    console.log(`Itinerary remove: ${placeData.name || placeData.id} from Day ${dayIndex + 1}`);
  }

  // ---------------------------------------------------------------------------
  // 12. ai_sort_used  (user triggers AI auto-arrange or day optimize)
  // ---------------------------------------------------------------------------
  trackAiSortUsed(sortMode, dayIndex = null) {
    const event = this.buildEvent('ai_sort_used', {
      entity: { type: 'page', id: 'roadmap', name: 'Roadmap' },
      metrics: {
        sort_mode: sortMode,
        ...(dayIndex != null && { day_index: dayIndex }),
      },
      page: 'roadmap',
    });
    this.addEvent(event);
    this.stats.ai_sort_used++;
    console.log(`AI sort: ${sortMode}${dayIndex != null ? ` (Day ${dayIndex + 1})` : ''}`);
  }

  // ---------------------------------------------------------------------------
  // 13. manual_reorder  (user drags a place to reorder within a day)
  // ---------------------------------------------------------------------------
  trackManualReorder(placeData, dayIndex, fromIndex, toIndex) {
    const event = this.buildEvent('manual_reorder', {
      entity: this._buildEntity(placeData),
      metrics: {
        day_index: dayIndex,
        from_index: fromIndex,
        to_index: toIndex,
      },
      page: 'roadmap',
    });
    this.addEvent(event);
    this.stats.manual_reorder++;
    console.log(`Reorder: ${placeData.name || placeData.id} ${fromIndex} → ${toIndex} (Day ${dayIndex + 1})`);
  }

  // ---------------------------------------------------------------------------
  // 14. roadmap_dwell  (tracks time spent on the Roadmap screen)
  //     Call trackRoadmapOpen() on mount, trackRoadmapClose() on unmount.
  // ---------------------------------------------------------------------------
  trackRoadmapOpen() {
    if (!this.isAppVisible) return;
    this.roadmapOpenedAt = Date.now();
    console.log('Roadmap opened');
  }

  trackRoadmapClose() {
    if (!this.roadmapOpenedAt) return;

    if (!this.isAppVisible) {
      this.roadmapOpenedAt = null;
      return;
    }

    const rawDwellMs = Date.now() - this.roadmapOpenedAt;
    this.roadmapOpenedAt = null;

    if (rawDwellMs < 1000) return; // ignore sub-1s visits

    const dwellMs = this._clamp(rawDwellMs, 1000, MAX_ROADMAP_DWELL_MS);

    const event = this.buildEvent('roadmap_dwell', {
      entity: { type: 'page', id: 'roadmap', name: 'Roadmap' },
      metrics: { dwell_ms: dwellMs },
      page: 'roadmap',
    });
    this.addEvent(event);
    this.stats.roadmap_dwell++;
    console.log(`Roadmap dwell: ${dwellMs}ms`);
  }

  // ---------------------------------------------------------------------------
  // 15. feedback_submitted  (user submits a rating in PlaceInsightsModal)
  // ---------------------------------------------------------------------------
  trackFeedbackSubmitted(placeData, rating, ratingType) {
    const event = this.buildEvent('feedback_submitted', {
      entity: this._buildEntity(placeData),
      metrics: {
        rating: rating,
        rating_type: ratingType,
      },
      page: 'explore',
    });
    this.addEvent(event);
    this.stats.feedback_submitted++;
    console.log(`Feedback: ${placeData.name || placeData.id} ${ratingType}=${rating}`);
  }

  // ---------------------------------------------------------------------------
  // 16. visit_day_complete  (user ends a visit day with all POIs completed)
  // ---------------------------------------------------------------------------
  trackVisitComplete(dayIndex, totalCount, elapsedMs, sessionNumber = 1) {
    const event = this.buildEvent('visit_day_complete', {
      entity: { type: 'page', id: 'visit', name: 'Visit' },
      metrics: {
        day_index: dayIndex,
        total_count: totalCount,
        elapsed_ms: elapsedMs,
        visit_session_number: sessionNumber,
      },
      page: 'visit',
    });
    this.addEvent(event);
    this.stats.visit_day_complete++;
    console.log(`Visit complete: Day ${dayIndex + 1}, ${totalCount} POIs, ${elapsedMs}ms, session ${sessionNumber}`);
  }

  // ---------------------------------------------------------------------------
  // 17. visit_day_end_early  (user ends day with incomplete POIs via long press)
  // ---------------------------------------------------------------------------
  trackVisitEndEarly(dayIndex, completedCount, totalCount, completedPlaceIds, skippedPlaceIds, elapsedMs, sessionNumber = 1) {
    const event = this.buildEvent('visit_day_end_early', {
      entity: { type: 'page', id: 'visit', name: 'Visit' },
      metrics: {
        day_index: dayIndex,
        completed_count: completedCount,
        total_count: totalCount,
        completion_ratio: totalCount > 0 ? completedCount / totalCount : 0,
        completed_place_ids: completedPlaceIds,
        skipped_place_ids: skippedPlaceIds,
        elapsed_ms: elapsedMs,
        visit_session_number: sessionNumber,
      },
      page: 'visit',
    });
    this.addEvent(event);
    this.stats.visit_day_end_early++;
    console.log(`Visit end early: Day ${dayIndex + 1}, ${completedCount}/${totalCount} POIs, session ${sessionNumber}`);
  }

  // ---------------------------------------------------------------------------
  // 18. poi_completed  (user marks a POI as visited during visit mode)
  // ---------------------------------------------------------------------------
  trackPoiCompleted(placeData, dayIndex, elapsedSinceVisitStartMs, wasDwellPrompted = false) {
    const event = this.buildEvent('poi_completed', {
      entity: this._buildEntity(placeData),
      metrics: {
        day_index: dayIndex,
        elapsed_since_visit_start_ms: elapsedSinceVisitStartMs,
        was_dwell_prompted: wasDwellPrompted,
      },
      page: 'visit',
    });
    this.addEvent(event);
    this.stats.poi_completed++;
    console.log(`POI completed: ${placeData.name || placeData.title || placeData.id}`);
  }

  // ---------------------------------------------------------------------------
  // 19. media_pin_drop  (user saves a media pin at a location)
  // ---------------------------------------------------------------------------
  trackMediaPinDrop(placeData, mood, hasNote, hasPhoto) {
    const event = this.buildEvent('media_pin_drop', {
      entity: placeData ? this._buildEntity(placeData) : { type: 'page', id: 'visit', name: 'Visit' },
      metrics: {
        mood: mood || '',
        has_note: !!hasNote,
        has_photo: !!hasPhoto,
      },
      page: 'visit',
    });
    this.addEvent(event);
    this.stats.media_pin_drop++;
    console.log(`Media pin drop: mood=${mood}, note=${!!hasNote}, photo=${!!hasPhoto}`);
  }

  // ---------------------------------------------------------------------------
  // 20. media_pin_share  (user shares collected pins)
  // ---------------------------------------------------------------------------
  trackMediaPinShare(pinCount) {
    const event = this.buildEvent('media_pin_share', {
      entity: { type: 'page', id: 'visit', name: 'Visit' },
      metrics: { pin_count: pinCount },
      page: 'visit',
    });
    this.addEvent(event);
    this.stats.media_pin_share++;
    console.log(`Media pin share: ${pinCount} pins`);
  }

  // ---------------------------------------------------------------------------
  // 21. visit_navigate_click  (user taps Navigate to POI during visit mode)
  // ---------------------------------------------------------------------------
  trackVisitNavigate(placeData) {
    const event = this.buildEvent('visit_navigate_click', {
      entity: placeData ? this._buildEntity(placeData) : { type: 'page', id: 'visit', name: 'Visit' },
      page: 'visit',
    });
    this.addEvent(event);
    this.stats.visit_navigate_click++;
    console.log(`Visit navigate: ${placeData?.name || placeData?.title || placeData?.id || 'unknown'}`);
  }

  // ---------------------------------------------------------------------------
  // 22. calendar_export  (user exports itinerary to device calendar)
  // ---------------------------------------------------------------------------
  trackCalendarExport(numEventsExported, numDays) {
    const event = this.buildEvent('calendar_export', {
      entity: { type: 'page', id: 'schedule', name: 'Schedule' },
      metrics: {
        num_events_exported: numEventsExported,
        num_days: numDays,
      },
      page: 'roadmap',
    });
    this.addEvent(event);
    this.stats.calendar_export++;
    console.log(`Calendar export: ${numEventsExported} events, ${numDays} days`);
  }

  // ---------------------------------------------------------------------------
  // 23. trip_ended  (user explicitly ends trip via End Trip button)
  // ---------------------------------------------------------------------------
  trackTripEnded(planId, stats) {
    const event = this.buildEvent('trip_ended', {
      entity: { type: 'plan', id: String(planId), name: 'Plan' },
      metrics: {
        total_pois: stats?.total_pois || 0,
        completed_pois: stats?.completed_pois || 0,
        completion_ratio: stats?.total_pois > 0 ? stats.completed_pois / stats.total_pois : 0,
        total_days: stats?.total_days || 0,
        days_completed_fully: stats?.days_completed_fully || 0,
        days_ended_early: stats?.days_ended_early || 0,
      },
      page: 'schedule',
    });
    event.plan_id = planId ? String(planId) : null;
    this.addEvent(event);
    console.log(`Trip ended: plan=${planId}, ${stats?.completed_pois}/${stats?.total_pois} POIs`);
  }

  // ---------------------------------------------------------------------------
  // 24. plan_reopened  (user reopens a completed plan)
  // ---------------------------------------------------------------------------
  trackPlanReopened(planId) {
    const event = this.buildEvent('plan_reopened', {
      entity: { type: 'plan', id: String(planId), name: 'Plan' },
      page: 'schedule',
    });
    event.plan_id = planId ? String(planId) : null;
    this.addEvent(event);
    console.log(`Plan reopened: plan=${planId}`);
  }

  // ---------------------------------------------------------------------------
  // Event queue
  // ---------------------------------------------------------------------------
  addEvent(event) {
    // Deduplicate: skip if same event type + entity id (+ rating_type/day_index if present) within 2s window
    const now = Date.now();
    const entityId = event.entity?.id || '';
    const ratingType = event.metrics?.rating_type || '';
    const dayIndex = event.metrics?.day_index;
    const sessionNum = event.metrics?.visit_session_number;
    let dedupKey = `${event.event}:${entityId}`;
    if (ratingType) dedupKey += `:${ratingType}`;
    if (dayIndex != null) dedupKey += `:d${dayIndex}`;
    if (sessionNum != null) dedupKey += `:s${sessionNum}`;
    const DEDUP_WINDOW = 2000;

    // Prune expired entries
    for (const [key, ts] of this._recentEvents) {
      if (now - ts > DEDUP_WINDOW) this._recentEvents.delete(key);
    }

    if (this._recentEvents.has(dedupKey)) {
      console.log(`Dedup: skipped duplicate ${dedupKey}`);
      return;
    }
    this._recentEvents.set(dedupKey, now);

    this.eventQueue.push(event);
    this.stats.totalEvents++;
    this.stats.pending = this.eventQueue.length;
    this.notifyDebugListeners();
    if (this.eventQueue.length >= BATCH_SIZE) this.sendBatch();
    this.savePendingEvents();
  }

  async sendBatch(retryCount = 0) {
    if (this.eventQueue.length === 0) return;
    if (this._isSending) return; // prevent overlapping sends
    this._isSending = true;

    const batch = [...this.eventQueue];
    this.eventQueue = [];

    try {
      await Promise.all(
        batch.map((evt) =>
          fetch(`${API_BASE_URL}/api/interactions/event`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              ...(this.userToken ? { 'Authorization': `Bearer ${this.userToken}` } : {}),
            },
            body: JSON.stringify(evt),
          })
        )
      );
      this.stats.sent += batch.length;
      this.stats.pending = this.eventQueue.length;
      // Persist whatever remains (events added while the batch was in-flight)
      // instead of removeItem, which would wipe those new events.
      await this.savePendingEvents();
    } catch (error) {
      console.error('Batch send failed:', error.message);
      this._isSending = false;
      if (retryCount < MAX_RETRY_ATTEMPTS) {
        this.eventQueue.unshift(...batch);
        setTimeout(() => this.sendBatch(retryCount + 1), 2000 * (retryCount + 1));
        return; // skip notifyDebugListeners — retry will handle it
      } else {
        this.eventQueue.unshift(...batch);
        this.stats.failed += batch.length;
        this.stats.pending = this.eventQueue.length;
        await this.savePendingEvents();
      }
    }
    this._isSending = false;
    this.notifyDebugListeners();
  }

  setAuthToken(token) {
    this.userToken = token; //method to set the JWT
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
      planId: this.planId,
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
      card_click: 0, modal_dwell: 0,
      marker_click: 0, tripbag_add: 0, tripbag_remove: 0,
      filter_click: 0, scroll_depth: 0,
      schedule_navigate_click: 0, arrange_click: 0,
      itinerary_add: 0, itinerary_remove: 0,
      ai_sort_used: 0, manual_reorder: 0,
      roadmap_dwell: 0, feedback_submitted: 0,
      visit_day_complete: 0, visit_day_end_early: 0, poi_completed: 0,
      media_pin_drop: 0, media_pin_share: 0, visit_navigate_click: 0,
      calendar_export: 0,
      sent: 0, failed: 0, pending: 0,
    };
    this.eventQueue = [];
    this.activeModal = null;
    this.roadmapOpenedAt = null;
    this._clearPendingCardClick();
    this.pendingTripbagEvents.forEach((pending) => {
      if (pending?.timer) clearTimeout(pending.timer);
    });
    this.pendingTripbagEvents.clear();
    this.visibleCards.clear();
    this.currentScrollDepth = 0;
    this.maxScrollDepthPx = 0;
    this.lastScrollDepthEventPx = 0;
    this.lastScrollEventAt = 0;
    this.notifyDebugListeners();
  }

  /**
   * Full teardown — use only on logout, not on screen navigation.
   * The service is a singleton; the batch timer must keep running across screens.
   */
  async shutdown() {
    this.stopBatchTimer();
    await this.flush();
    this._clearPendingCardClick();
    this.pendingTripbagEvents.forEach((pending) => {
      if (pending?.timer) clearTimeout(pending.timer);
    });
    this.pendingTripbagEvents.clear();
    if (this.appStateSubscription) {
      this.appStateSubscription.remove();
      this.appStateSubscription = null;
    }
    // Clear persisted queue so a future initialize() won't reload sent events
    await AsyncStorage.removeItem(PENDING_EVENTS_KEY);
    this.eventQueue = [];
    this.isInitialized = false;
  }
}

const analyticsService = new AnalyticsService();
export default analyticsService;
