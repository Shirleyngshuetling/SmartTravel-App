/**
 * This file comtains a sheet where the users can review and change their itinerary times, 
 * then it will save all stops directly to their device calendar via the util -> calendarExport.js
 * @author @psyeh8
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Platform } from 'react-native';
import * as Calendar from 'expo-calendar';
import {
    requestCalendarPermission,
    getOrCreateCalendar,
    getWritableCalendars,
    hasAppManagedEvents,
    removeAppManagedEventsByPlanId,
    saveExportedEventIds,
    saveEventToCalendar,
    buildEventsFromDayAssignments,
    } from "../utils/calendarExport";
import { useThemeColor } from '../utils/themeUtils';
import { useTripContext } from "../contexts/TripContext";
import { useTranslation } from 'react-i18next';
import analyticsService from '../utils/AnalyticsService';

const HOURS = Array.from({length: 24 }, (_, i) => i); // all 24 hours for the hour scroll picker!
const MINUTES = [0,15,30,45]; //-> makes the code easier as it will be in quatre of an hour rather than unique times. someone can change that if they want haha!
const pad = (n) => String(n).padStart(2, "0"); //zero pads a number to two digits, so rather than 7, it will be 07

/**
 * A function that picks the time
 * @author @psyeh8
 */
const TimePicker = ({hour, minute, onChange}) => {
    const [showPicker, setShowPicker] = useState(false);
    const theme = useThemeColor();
    return (
        <View>
          <TouchableOpacity
            style={[styles.timeChip, { backgroundColor: theme.veryLight }]}
            onPress={() => setShowPicker((v) => !v)}
          >
            <Ionicons name="time-outline" size={13} color={theme.primary} />
            <Text style={[styles.timeChipText, { color: theme.primary }]}>
              {pad(hour)}:{pad(minute)}
            </Text>
            <Ionicons
              name={showPicker ? "chevron-up" : "chevron-down"}
              size={11}
              color={theme.primary}
            />
          </TouchableOpacity>
    
          {showPicker && (
            <View style={styles.timeDropdown}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.timeScrollRow}
              >
                {HOURS.map((h) => (
                  <TouchableOpacity
                    key={h}
                    style={[styles.timeOption, h === hour && styles.timeOptionActive, h === hour && { backgroundColor: theme.primary }]}
                    onPress={() => onChange(h, minute)}
                  >
                    <Text
                      style={[
                        styles.timeOptionText,
                        h === hour && styles.timeOptionTextActive,
                      ]}
                    >
                      {pad(h)}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <View style={styles.minuteRow}>
                {MINUTES.map((m) => (
                  <TouchableOpacity
                    key={m}
                    style={[
                      styles.minuteOption,
                      m === minute && styles.timeOptionActive,
                      m === minute && { backgroundColor: theme.primary },
                    ]}
                    onPress={() => {
                      onChange(hour, m);
                      setShowPicker(false);
                    }}
                  >
                    <Text
                      style={[
                        styles.timeOptionText,
                        m === minute && styles.timeOptionTextActive,
                      ]}
                    >
                      :{pad(m)}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          )}
        </View>
      );
    };
    
/**
 * This picks the duration
 */
    const DURATIONS = [30, 60, 90, 120];
    const durationLabel = (mins) =>
      mins < 60 ? `${mins}m` : mins === 60 ? "1h" : `${mins / 60}h`; //formats from minutes to a more readble value like 1.5
    
    /**
    * Row of duration buttons (30m / 1h / 1.5h / 2h).
    *
    * @param {Object} props
    * @param {number} props.value      - Currently selected duration in minutes
    * @param {Function} props.onChange - Called with new duration in minutes
    */
    const DurationPicker = ({ value, onChange }) => (
      <View style={styles.durationRow}>
        {DURATIONS.map((d) => (
          <TouchableOpacity
            key={d}
            style={[styles.durationChip, d === value && styles.durationChipActive]}
            onPress={() => onChange(d)}
          >
            <Text
              style={[
                styles.durationChipText,
                d === value && styles.durationChipTextActive,
              ]}
            >
              {durationLabel(d)}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
    );

    /**
     * This exports the progress of the user (small progress bar and label shown while events are being saved one by one)
     */
    const ExportProgress = ({ current, total, theme }) => { //current = number of events so far, total = number of events to save
      const percent = total > 0 ? Math.round((current / total) * 100) : 0;
      return (
        <View style={styles.progressContainer}>
          <View style={styles.progressBar}>
            <View
              style={[
                styles.progressFill,
                { width: `${percent}%`, backgroundColor: theme.primary },
              ]}
            />
          </View>
          <Text style={styles.progressText}>
            Saving {current} of {total} stops…
          </Text>
        </View>
      );
    };

      const createLocalCalendar = async (name, color = '#C1AAFB') => {
        try {
          if (Platform.OS === 'ios') {
            // Find a source that allows calendar creation.
            // The default calendar's source (e.g. Exchange/managed) may not permit it,
            // so we enumerate all sources and prefer local/iCloud CalDAV sources.
            const calendars = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
            const calendarSources = calendars.map((c) => c.source).filter(Boolean);

            let apiSources = [];
            if (typeof Calendar.getSourcesAsync === 'function') {
              try {
                apiSources = await Calendar.getSourcesAsync();
              } catch (err) {
                console.warn('[CalendarExportModal] Failed to load iOS sources via API:', err?.message || err);
              }
            }

            // Deduplicate sources by id
            const uniqueSources = [...new Map([...apiSources, ...calendarSources]
              .filter((s) => s?.id)
              .map((s) => [s.id, s])).values()];

            // Try the default calendar's source first
            let chosenSource = null;
            try {
              const defaultCalendar = await Calendar.getDefaultCalendarAsync();
              if (defaultCalendar?.source?.id) {
                chosenSource = defaultCalendar.source;
              }
            } catch (_) {
              // default calendar lookup can fail on some devices
            }

            // If the default source fails, try other sources (prefer local, then iCloud/CalDAV)
            const fallbackSources = uniqueSources
              .filter((s) => s.id !== chosenSource?.id)
              .sort((a, b) => {
                const rank = (source) => {
                  const type = String(source.type || '').toUpperCase();
                  const sourceName = String(source.name || '').toLowerCase();
                  if (source.isLocalAccount || type === 'LOCAL') return 0;
                  if (type === 'CALDAV' || sourceName.includes('icloud')) return 1;
                  return 2;
                };
                return rank(a) - rank(b);
              });

            const sourcesToTry = chosenSource
              ? [chosenSource, ...fallbackSources]
              : fallbackSources;

            if (sourcesToTry.length === 0) {
              console.error('[CalendarExportModal] No usable iOS calendar sources found');
              return null;
            }

            for (const source of sourcesToTry) {
              try {
                const newId = await Calendar.createCalendarAsync({
                  title: name,
                  color,
                  entityType: Calendar.EntityTypes.EVENT,
                  sourceId: source.id,
                  source,
                  name,
                });

                // Verify the calendar actually persisted — some iOS sources
                // return an ID but silently discard the calendar.
                const allCals = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
                const persisted = allCals.some((c) => c.id === newId);
                if (persisted) return newId;

                console.warn(`[CalendarExportModal] Source "${source.name || source.type || source.id}" returned id but calendar did not persist`);
                // try next source
              } catch (err) {
                console.warn(`[CalendarExportModal] Source "${source.name || source.type || source.id}" rejected creation:`, err?.message || err);
                // try next source
              }
            }

            console.error('[CalendarExportModal] No iOS source allowed calendar creation');
            return null;
          }
       
          // Android — local type
          const newId = await Calendar.createCalendarAsync({
            title: name,
            color,
            entityType: Calendar.EntityTypes.EVENT,
            name,
            ownerAccount: 'personal',
            accessLevel: Calendar.CalendarAccessLevel.OWNER,
            source: { isLocalAccount: true, name: 'SmartTravel', type: 'LOCAL' },
          });
          return newId;
        } catch (err) {
          console.error('[CalendarExportModal] createLocalCalendar failed:', err);
          return null;
        }
      };
      
/**
 * This is the calendar export modal -> what gets exported e.g. times, events
 * This is show when the user taps the calendar FAB on the roadmap screen.
 */
const ItineraryCalendarExportModal = ({
    visible,
    onClose,
    dayAssignments,
    startDate,
    tripName,
    planId,
  }) => {
    const { t } = useTranslation();
    const theme = useThemeColor();
    const [events, setEvents] = useState([]); //the list of event objects, one per itinerary stop
    const [exporting, setExporting] = useState(false); // is the export currently running?
    const [progress, setProgress] = useState({ current: 0, total: 0 }); // tracks how many events have been saved (for the progress bar)
    const [done, setDone] = useState(false); // true only if all events have been saved successfully with no errors
    const [calendarOptions, setCalendarOptions] = useState([]);
    const [selectedCalendarId, setSelectedCalendarId] = useState(null);
    const [loadingCalendars, setLoadingCalendars] = useState(false);

    const [showCreateLocal, setShowCreateLocal] = useState(false);   // show/hide input
    const [newCalendarName, setNewCalendarName] = useState('');       // typed name
    const [creatingCalendar, setCreatingCalendar] = useState(false);  // loading state

    const { dayStartTimes } = useTripContext();

    const [isUpdateMode, setIsUpdateMode] = useState(false);
    // true when tagged SmartTravel events already exist in selected calendar

    const selectedCalendar = calendarOptions.find((c) => c.id === selectedCalendarId) || null;

    const loadCalendarOptions = useCallback(async () => {
      setLoadingCalendars(true);
      try {
        const calendars = await getWritableCalendars();
        setCalendarOptions(calendars);

        if (calendars.length === 0) {
          setSelectedCalendarId(null);
          return;
        }

        setSelectedCalendarId((prev) => {
          if (prev && calendars.some((calendar) => calendar.id === prev)) return prev;

          const googleCandidate = calendars.find((calendar) => calendar.isGoogleLike && !calendar.isLocal);
          if (googleCandidate) return googleCandidate.id;

          const nonLocalCandidate = calendars.find((calendar) => !calendar.isLocal);
          if (nonLocalCandidate) return nonLocalCandidate.id;

          return calendars[0].id;
        });
      } catch (err) {
        console.error('[CalendarExportModal] Failed loading writable calendars:', err);
        setCalendarOptions([]);
        setSelectedCalendarId(null);
      } finally {
        setLoadingCalendars(false);
      }
    }, []);
  
    //Rebuild the event list when the modal opens or day start times change
    useEffect(() => {
      if (visible && dayAssignments && startDate) {
        setDone(false);
        setProgress({ current: 0, total: 0 });
        const built = buildEventsFromDayAssignments(dayAssignments, startDate, dayStartTimes);
        setEvents(built);
      }
    }, [visible, dayAssignments, startDate, dayStartTimes]);

    useEffect(() => {
      let active = true;

      const detectManagedEvents = async () => {
        if (!visible || !selectedCalendarId) {
          if (active) setIsUpdateMode(false);
          return;
        }

        const hasManaged = await hasAppManagedEvents(selectedCalendarId, events, planId, tripName);
        if (active) setIsUpdateMode(hasManaged);
      };

      detectManagedEvents();

      return () => {
        active = false;
      };
    }, [visible, selectedCalendarId, events, planId, tripName]);

  

    useEffect(() => {
      let active = true;

      const prepareCalendars = async () => {
        if (!visible) return;

        const granted = await requestCalendarPermission();
        if (!active) return;

        if (!granted) {
          setCalendarOptions([]);
          setSelectedCalendarId(null);
          return;
        }

        await loadCalendarOptions();
      };

      prepareCalendars();

      return () => {
        active = false;
      };
    }, [visible, loadCalendarOptions]);
  
    const updateEventTime = useCallback((index, hour, minute) => { //updates the start time for the specific event  by index
      setEvents((prev) =>
        prev.map((e, i) => (i === index ? { ...e, startHour: hour, startMinute: minute } : e)) //functional update to avoid a stale state!
      );
    }, []);
  
    const updateEventDuration = useCallback((index, durationMinutes) => {  //updates the duration time for a specific event by index
      setEvents((prev) =>
        prev.map((e, i) => (i === index ? { ...e, durationMinutes } : e)) 
      );
    }, []);

    /**
   * Creates a new local calendar with a provided name, then: adds to the list, auto chooses it and closes the creation panel.
   */
  const handleCreateLocalCalendar = async () => {
    setCreatingCalendar(true);
    try {
      const name = tripName || 'My Trip';
      const newId = await createLocalCalendar(name, theme.primary);
 
      if (!newId) {
        Alert.alert(t('error'), t('couldnt_create_calendar'));
        return;
      }
 
      // Add the new calendar to the chip list and select it
      const newCalendar = {
        id: newId,
        title: name,
        ownerAccount: 'personal',
        sourceName: 'Local',
        isLocal: true,
        isGoogleLike: false,
      };
 
      setCalendarOptions((prev) => [...prev, newCalendar]);
      setSelectedCalendarId(newId);
    } catch (err) {
      console.error('[CalendarExportModal] handleCreateLocalCalendar error:', err);
      Alert.alert(t('error'), t('something_went_wrong_calendar'));
    } finally {
      setCreatingCalendar(false);
    }
  };

  
    /**
     * Main export handler:
     * 1. Check there is something to actual export...
     * 2. Request calendar permission
     * 3. Find or create a dedicated trip calendar
     * 4. Save each event one by one with progress tracking
     * 5. Lastly, show a sucess or partial failure alert to the user
     */
    const handleExport = async () => {
      if (events.length === 0) { //No events, so length would be 0, so nothing to export, return.
        Alert.alert(t('nothing_to_export'));
        return;
      }
      
    
      setExporting(true);
      setProgress({ current: 0, total: events.length });
    
      try {
        
        const granted = await requestCalendarPermission(); //Requests permission to user, hence step 2
       
    
        if (!granted) {
          Alert.alert(t('calendar_access_denied'), t('allow_calendar_access_settings'));
          setExporting(false);
          return;
        }
    
        
        let calendarId = selectedCalendarId;

        // Verify the selected calendar still exists on the device — it may have
        // been silently removed by iOS or become stale since creation.
        if (calendarId) {
          const allCals = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
          if (!allCals.some((c) => c.id === calendarId)) {
            console.warn('[CalendarExportModal] Selected calendar no longer exists, falling back');
            calendarId = null;
            setSelectedCalendarId(null);
          }
        }

        if (!calendarId) {
          calendarId = await getOrCreateCalendar(tripName || "My Trip!"); //Finds or creates a dedicated calendar slot for the trip -> trip name or defaults to My Trip if no name added!
        }
        
    
        if (!calendarId) { //error handling!
          Alert.alert(t('calendar_error'), t('no_writable_calendar'));
          setExporting(false);
          return;
        }
    
      //Need to save each event one by one, plus update progress after each
        let saved = 0;
        let failed = 0;
        let replacedByPlanId = false;

        // Plan-aware update path:
        // if this plan already has stored event IDs, delete them all and re-add fresh.
        if (planId) {
          const hasExisting = await hasAppManagedEvents(calendarId, events, planId, tripName);

          if (hasExisting) {
            const removedCount = await removeAppManagedEventsByPlanId(calendarId, planId);
            replacedByPlanId = true;
            console.log(
              `[CalendarExportModal] Replacing plan events for planId=${planId}; removed ${removedCount}`
            );
          }
        }

        const savedEventIds = [];

        for (let i = 0; i < events.length; i++) {
          const appEvent = { ...events[i], planId, tripName };
          const eventId = await saveEventToCalendar(appEvent, calendarId);

          if (eventId) {
            saved++;
            savedEventIds.push(eventId);
          } else {
            failed++;
          }

          setProgress({ current: i + 1, total: events.length }); //updates the progress bar
        }

        // Persist event IDs so we can find and delete them later (works for Google calendars too)
        if (planId && savedEventIds.length > 0) {
          await saveExportedEventIds(planId, calendarId, savedEventIds);
        }

        if (saved > 0) {
          setIsUpdateMode(true);
          const numDays = dayAssignments?.days?.length || 0;
          analyticsService.trackCalendarExport(saved, numDays);
        }
    
        
        setDone(true);
    
        // Lastly show the results to the user.
      if (failed === 0) {
        // A little delay so the user sees 100% on the progress bar before the alert!
        setTimeout(() => {
          const action = t(replacedByPlanId ? 'updated_in' : 'added_to');
          Alert.alert(
            t(replacedByPlanId ? 'calendar_updated' : 'added_to_calendar'),
            t('calendar_stops_message', { saved, s: saved !== 1 ? 's' : '', action, tripName }),
            [{ text: t('thank_you'), onPress: onClose }]
          );
        }, 400);
      } else {
        Alert.alert(
          t('partially_saved'),
          t('partial_save_message', { saved, failed })
        );
      }
    } catch (err) {
      console.error('[CalendarExportModal] Export error:', err);
      Alert.alert(t('export_failed'), err.message || t('export_error_message'));
   } finally {
      setExporting(false);
    }
  };
    
  
    // Group events by day, e.g. Mon, Mar 25: [event, ...], ...
    const eventsByDay = events.reduce((acc, event, index) => {
      const dayKey = event.date.toLocaleDateString("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
      });
      if (!acc[dayKey]) acc[dayKey] = [];
      acc[dayKey].push({ ...event, _index: index }); //make sure updating the right event
      return acc;
    }, {});
  

    //Renders!
    return (
      <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
        <View style={styles.overlay}>
          <View style={styles.sheet}>
            <View style={styles.dragHandle} />
   
            {/* Header */}
            <View style={styles.header}>
              <View>
                <Text style={styles.headerTitle}>Add to Calendar</Text>
                <Text style={styles.headerSubtitle}>
                  {events.length} stop{events.length !== 1 ? "s" : ""} 
                </Text>
              </View>
              <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
                <Ionicons name="close" size={20} color="#555" />
              </TouchableOpacity>
            </View>
   
            {/* Destination banner */}
            <View style={[styles.calendarHint, { backgroundColor: theme.veryLight }]}>
              <Ionicons name="calendar" size={14} color={theme.primary} />
              <Text style={[styles.calendarHintText, { color: theme.dark }]}>
                Destination: <Text style={styles.calendarHintBold}>
                  {selectedCalendar ? selectedCalendar.title : "Auto-select"}
                </Text>
              </Text>
            </View>
   
            {/* Calendar picker */}
            <View style={styles.calendarSelectCard}>
              <View style={styles.calendarSelectHeader}>
                <Text style={styles.calendarSelectTitle}>Choose calendar</Text>
                <TouchableOpacity onPress={loadCalendarOptions} disabled={loadingCalendars}>
                  <Text style={[styles.refreshCalendarsText, { color: theme.primary }]}>
                    {loadingCalendars ? "Loading..." : "Refresh"}
                  </Text>
                </TouchableOpacity>
              </View>
   
              {calendarOptions.length === 0 ? (
                <Text style={styles.calendarSelectEmpty}>No writable calendars loaded yet.</Text>
              ) : (
                <>
                  {/* Existing calendar chips */}
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.calendarChipRow}
                  >
                    {calendarOptions.map((calendar) => {
                      const selected = calendar.id === selectedCalendarId;
                      return (
                        <TouchableOpacity
                          key={calendar.id}
                          style={[styles.calendarChip, selected && styles.calendarChipActive, selected && { borderColor: theme.primary, backgroundColor: theme.veryLight }]}
                          onPress={() => setSelectedCalendarId(calendar.id)}
                        >
                          <Text
                            style={[styles.calendarChipTitle, selected && styles.calendarChipTitleActive, selected && { color: theme.dark }]}
                            numberOfLines={1}
                          >
                            {calendar.title}
                          </Text>
                          <Text
                            style={[styles.calendarChipMeta, selected && styles.calendarChipMetaActive, selected && { color: theme.dark }]}
                            numberOfLines={1}
                          >
                            {calendar.ownerAccount || calendar.sourceName || 'Calendar'}
                          </Text>
                          {calendar.isGoogleLike ? (
                            <Text style={[styles.calendarChipTag, selected && styles.calendarChipTagActive, selected && { color: theme.dark }]}>
                              Google
                            </Text>
                          ) : calendar.isLocal ? (
                            <Text style={[styles.calendarChipTag, selected && styles.calendarChipTagActive, selected && { color: theme.dark }]}>
                              Local
                            </Text>
                          ) : null}
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
   
                  {/* Warning only shown when a local calendar is selected */}
                  {selectedCalendar?.isLocal ? (
                    <View style={styles.localWarningBox}>
                      <Ionicons name="warning-outline" size={14} color="#b06a00" />
                      <Text style={styles.localWarningText}>
                        Local calendars may not appear in the Google Calendar app.
                      </Text>
                    </View>
                  ) : null}
                </>
              )}
   
              {/* One-tap local calendar creation — uses trip name automatically, no input needed */}
              <TouchableOpacity
                style={styles.createLocalBtn}
                onPress={handleCreateLocalCalendar}
                disabled={creatingCalendar}
              >
                {creatingCalendar ? (
                  <ActivityIndicator size="small" color={theme.primary} />
                ) : (
                  <>
                    <Ionicons name="add-circle-outline" size={15} color={theme.primary} />
                    <Text style={[styles.createLocalBtnText, { color: theme.primary }]}>
                      Create local "{tripName || 'My Trip'}" calendar
                    </Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
   
            {/* Event list */}
            <ScrollView
              style={styles.eventList}
              contentContainerStyle={styles.eventListContent}
              showsVerticalScrollIndicator={false}
            >
              {events.length === 0 ? (
                <View style={styles.emptyState}>
                  <Ionicons name="calendar-outline" size={40} color="#ddd" />
                  <Text style={styles.emptyText}>No places scheduled yet</Text>
                </View>
              ) : (
                Object.entries(eventsByDay).map(([dayLabel, dayEvents], dayIdx) => (
                  <View key={dayLabel} style={styles.dayGroup}>
                    <View style={styles.dayHeader}>
                      <View style={[styles.dayBadge, { backgroundColor: theme.veryLight }]}>
                        <Text style={[styles.dayBadgeText, { color: theme.primary }]}>Day {dayIdx + 1}</Text>
                      </View>
                      <Text style={styles.dayLabel}>{dayLabel}</Text>
                    </View>
   
                    {dayEvents.map((event) => (
                      <View key={event._index} style={styles.eventCard}>
                        <View style={[styles.eventAccent, { backgroundColor: theme.primary }]} />
                        <View style={styles.eventIconWrap}>
                          <Ionicons name="location" size={16} color={theme.primary} />
                        </View>
                        <View style={styles.eventContent}>
                          <Text style={styles.eventTitle} numberOfLines={1}>{event.title}</Text>
                          {event.location ? (
                            <Text style={styles.eventLocation} numberOfLines={1}>{event.location}</Text>
                          ) : null}
                          <View style={styles.eventControls}>
                            <TimePicker
                              hour={event.startHour}
                              minute={event.startMinute}
                              onChange={(h, m) => updateEventTime(event._index, h, m)}
                            />
                            <DurationPicker
                              value={event.durationMinutes}
                              onChange={(d) => updateEventDuration(event._index, d)}
                            />
                          </View>
                        </View>
                      </View>
                    ))}
                  </View>
                ))
              )}
            </ScrollView>
   
            {/* Footer */}
            <View style={styles.footer}>
              {exporting && (
                <ExportProgress current={progress.current} total={progress.total} theme={theme} />
              )}
              <TouchableOpacity
                style={[styles.exportBtn, { backgroundColor: theme.primary, shadowColor: theme.primary }, (exporting || loadingCalendars || !selectedCalendarId) && styles.exportBtnDisabled]}
                onPress={handleExport}
                disabled={exporting || loadingCalendars || !selectedCalendarId}
              >
                {exporting ? (
                  <ActivityIndicator color="white" size="small" />
                ) : (
                  <>
                    <Ionicons name="calendar" size={18} color="white" />
                    <Text style={styles.exportBtnText}>
                      {isUpdateMode ? 'Update Calendar' : 'Save to My Calendar'}
                    </Text>
                  </>
                )}
              </TouchableOpacity>
              <Text style={styles.footerHint}>
                Exports to your selected calendar with a 30-min reminder per stop
              </Text>
            </View>
          </View>
        </View>
      </Modal>
    );
  };
   
  const styles = StyleSheet.create({
    overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "flex-end" },
    sheet: {
      backgroundColor: "white",
      borderTopLeftRadius: 26,
      borderTopRightRadius: 26,
      maxHeight: "88%",
      paddingBottom: 36,
    },
    dragHandle: {
      width: 40, height: 4, backgroundColor: "#e0e0e0", borderRadius: 2,
      alignSelf: "center", marginTop: 12, marginBottom: 4,
    },
    header: {
      flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start",
      paddingHorizontal: 20, paddingVertical: 16,
      borderBottomWidth: 1, borderBottomColor: "#f4f4f4",
    },
    headerTitle: { fontSize: 18, fontWeight: "700", color: "#1a1a1a" },
    headerSubtitle: { fontSize: 13, color: "#999", marginTop: 2 },
    closeBtn: {
      width: 32, height: 32, borderRadius: 16,
      backgroundColor: "#f4f4f4", alignItems: "center", justifyContent: "center",
    },
    calendarHint: {
      flexDirection: "row", alignItems: "center", gap: 6,
      backgroundColor: "#F3E5FF", marginHorizontal: 20, marginTop: 12,
      paddingHorizontal: 14, paddingVertical: 9, borderRadius: 12,
    },
    calendarHintText: { fontSize: 13, color: "#7b2fbe", flex: 1 },
    calendarHintBold: { fontWeight: "700" },
    calendarSelectCard: {
      marginHorizontal: 20, marginTop: 10, marginBottom: 2,
      backgroundColor: "#fafafa", borderWidth: 1, borderColor: "#f0f0f0",
      borderRadius: 12, padding: 10,
    },
    calendarSelectHeader: {
      flexDirection: "row", alignItems: "center",
      justifyContent: "space-between", marginBottom: 8,
    },
    calendarSelectTitle: { fontSize: 13, color: "#666", fontWeight: "700" },
    refreshCalendarsText: { fontSize: 12, color: "#C1AAFB", fontWeight: "700" },
    calendarSelectEmpty: { fontSize: 12, color: "#999" },
    calendarChipRow: { gap: 8, paddingRight: 2 },
    calendarChip: {
      minWidth: 160, maxWidth: 210, backgroundColor: "#fff",
      borderWidth: 1, borderColor: "#ececec", borderRadius: 10,
      paddingVertical: 8, paddingHorizontal: 10,
    },
    calendarChipActive: { borderColor: "#C1AAFB", backgroundColor: "#F3E5FF" },
    calendarChipTitle: { fontSize: 12, fontWeight: "700", color: "#3a3a3a" },
    calendarChipTitleActive: { color: "#7b2fbe" },
    calendarChipMeta: { fontSize: 11, color: "#888", marginTop: 2 },
    calendarChipMetaActive: { color: "#7b2fbe" },
    calendarChipTag: { fontSize: 10, color: "#666", marginTop: 4, fontWeight: "700" },
    calendarChipTagActive: { color: "#7b2fbe" },
    localWarningBox: {
      marginTop: 10, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8,
      backgroundColor: "#FFF6E5", borderWidth: 1, borderColor: "#F3D199",
      flexDirection: "row", alignItems: "flex-start", gap: 6,
    },
    localWarningText: { flex: 1, fontSize: 12, color: "#8a5a00", fontWeight: "500" },
   
    // One-tap create local calendar button (no panel/input needed)
    createLocalBtn: {
      flexDirection: "row", alignItems: "center", gap: 6,
      marginTop: 10, paddingVertical: 4,
    },
    createLocalBtnText: { fontSize: 12, color: "#C1AAFB", fontWeight: "600" },
   
    eventList: { flex: 1 },
    eventListContent: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 8 },
    emptyState: { alignItems: "center", paddingVertical: 40 },
    emptyText: { color: "#bbb", fontSize: 14, marginTop: 10 },
    dayGroup: { marginBottom: 20 },
    dayHeader: { flexDirection: "row", alignItems: "center", marginBottom: 10, gap: 10 },
    dayBadge: {
      backgroundColor: "#F3E5FF", paddingHorizontal: 10,
      paddingVertical: 3, borderRadius: 10,
    },
    dayBadgeText: { fontSize: 12, fontWeight: "700", color: "#C1AAFB" },
    dayLabel: { fontSize: 13, color: "#888", fontWeight: "500" },
    eventCard: {
      flexDirection: "row", alignItems: "flex-start", backgroundColor: "#fafafa",
      borderRadius: 14, marginBottom: 8, overflow: "hidden",
      borderWidth: 1, borderColor: "#f0f0f0",
    },
    eventAccent: { width: 4, backgroundColor: "#C1AAFB", alignSelf: "stretch" },
    eventIconWrap: { padding: 14, paddingRight: 10, paddingTop: 16 },
    eventContent: { flex: 1, paddingVertical: 12, paddingRight: 12 },
    eventTitle: { fontSize: 14, fontWeight: "600", color: "#1a1a1a", marginBottom: 2 },
    eventLocation: { fontSize: 12, color: "#aaa", marginBottom: 8 },
    eventControls: { flexDirection: "row", alignItems: "flex-start", flexWrap: "wrap", gap: 8 },
    timeChip: {
      flexDirection: "row", alignItems: "center", backgroundColor: "#F3E5FF",
      paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20, gap: 4,
    },
    timeChipText: { fontSize: 13, fontWeight: "700", color: "#C1AAFB" },
    timeDropdown: {
      marginTop: 6, backgroundColor: "white", borderRadius: 12,
      borderWidth: 1, borderColor: "#f0f0f0", padding: 8,
      shadowColor: "#000", shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.08, shadowRadius: 8, elevation: 4, zIndex: 999,
    },
    timeScrollRow: { marginBottom: 6 },
    timeOption: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, marginRight: 4 },
    timeOptionActive: { backgroundColor: "#C1AAFB" },
    timeOptionText: { fontSize: 13, color: "#1a1a1a", fontWeight: "500" },
    timeOptionTextActive: { color: "white", fontWeight: "700" },
    minuteRow: { flexDirection: "row", gap: 6 },
    minuteOption: { flex: 1, alignItems: "center", paddingVertical: 6, borderRadius: 8 },
    durationRow: { flexDirection: "row", gap: 6, flexWrap: "wrap" },
    durationChip: {
      paddingHorizontal: 10, paddingVertical: 5,
      borderRadius: 20, backgroundColor: "#f4f4f4",
    },
    durationChipActive: { backgroundColor: "#1a1a1a" },
    durationChipText: { fontSize: 12, color: "#777", fontWeight: "600" },
    durationChipTextActive: { color: "white" },
    progressContainer: { marginBottom: 12 },
    progressBar: {
      height: 4, backgroundColor: "#f0f0f0", borderRadius: 2,
      overflow: "hidden", marginBottom: 6,
    },
    progressFill: { height: "100%", backgroundColor: "#C1AAFB", borderRadius: 2 },
    progressText: { fontSize: 12, color: "#999", textAlign: "center" },
    footer: {
      paddingHorizontal: 20, paddingTop: 14,
      borderTopWidth: 1, borderTopColor: "#f4f4f4",
    },
    exportBtn: {
      backgroundColor: "#C1AAFB", flexDirection: "row", alignItems: "center",
      justifyContent: "center", paddingVertical: 16, borderRadius: 30, gap: 8,
      shadowColor: "#C1AAFB", shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.3, shadowRadius: 8, elevation: 5,
    },
    exportBtnDisabled: { opacity: 0.6 },
    exportBtnText: { color: "white", fontSize: 16, fontWeight: "700" },
    footerHint: { textAlign: "center", fontSize: 12, color: "#bbb", marginTop: 10 },
  });
   
  export default ItineraryCalendarExportModal;