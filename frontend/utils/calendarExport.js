/**
* This file requests calendar permission from the user, creates a dedicated trip calendar, and saves the itinerary stops as events on to the user's device e.g. Google/Apple/Samsung/etc... calendar
* @returns {Promise<boolean>} true if granted, false if denied
* @author @psyeh8
*/
import * as Calendar from 'expo-calendar';
import { Platform } from 'react-native';

const isLocalCalendar = (calendar) => {
  if (!calendar) return false;
  return calendar.source?.isLocalAccount === true || calendar.source?.type === 'LOCAL';
};

const isGoogleLikeCalendar = (calendar) => {
  if (!calendar) return false;
  const sourceName = (calendar.source?.name || '').toLowerCase();
  const ownerAccount = (calendar.ownerAccount || '').toLowerCase();
  const title = (calendar.title || '').toLowerCase();
  return (
    sourceName.includes('google') ||
    sourceName.includes('gmail') ||
    ownerAccount.includes('gmail.com') ||
    ownerAccount.includes('google') ||
    title.includes('@gmail.com')
  );
};

const findExistingTripCalendar = (calendars, calTitle) => {
  const matches = (calendars || []).filter(
    (calendar) => calendar.title === calTitle && isWritableCalendar(calendar)
  );

  if (matches.length === 0) return null;

  if (Platform.OS === 'android') {
    const googleMatch = matches.find((calendar) => isGoogleLikeCalendar(calendar));
    if (googleMatch) return googleMatch;

    const nonLocalMatch = matches.find((calendar) => !isLocalCalendar(calendar));
    if (nonLocalMatch) return nonLocalMatch;
  }

  return matches[0];
};

const isWritableCalendar = (calendar) => {
  if (!calendar) return false;
  if (calendar.allowsModifications === false) return false;
  return true;
};

const findPreferredAndroidCreationSource = (calendars) => {
  const writableCalendars = (calendars || []).filter(isWritableCalendar);
  if (writableCalendars.length === 0) return null;

  const googleCalendar = writableCalendars.find((calendar) => isGoogleLikeCalendar(calendar));
  if (googleCalendar) return googleCalendar;

  const nonLocalCalendar = writableCalendars.find((calendar) => !isLocalCalendar(calendar));
  if (nonLocalCalendar) return nonLocalCalendar;

  return writableCalendars[0];
};

const findWritableCalendar = async (tripName) => {
  const calendars = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
  const preferredTitle = `${tripName}`;

  const existingTripCalendar = calendars.find(
    (calendar) => calendar.title === preferredTitle && isWritableCalendar(calendar)
  );
  if (existingTripCalendar) return existingTripCalendar;

  if (Platform.OS !== 'android') {
    try {
      const defaultCalendar = await Calendar.getDefaultCalendarAsync();
      if (isWritableCalendar(defaultCalendar)) return defaultCalendar;
    } catch (err) {
      console.warn('[calendarExport] Default calendar lookup failed:', err?.message || err);
    }
  }

  const localWritable = calendars.find(
    (calendar) =>
      isWritableCalendar(calendar) &&
      (calendar.source?.isLocalAccount || calendar.source?.type === 'LOCAL')
  );
  if (localWritable) return localWritable;

  const anyWritable = calendars.find((calendar) => isWritableCalendar(calendar));
  return anyWritable || null;
};

/**
 * Returns writable calendars for explicit user selection.
 * Sorted by: Google-like first, then non-local, then local.
 * @returns {Promise<Array<{id: string, title: string, ownerAccount: string, sourceName: string, isLocal: boolean, isGoogleLike: boolean}>>}
 */
export const getWritableCalendars = async () => {
  try {
    const calendars = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
    const writable = calendars.filter(isWritableCalendar);

    const sorted = [...writable].sort((left, right) => {
      const leftGoogle = isGoogleLikeCalendar(left) ? 1 : 0;
      const rightGoogle = isGoogleLikeCalendar(right) ? 1 : 0;
      if (leftGoogle !== rightGoogle) return rightGoogle - leftGoogle;

      const leftNonLocal = isLocalCalendar(left) ? 0 : 1;
      const rightNonLocal = isLocalCalendar(right) ? 0 : 1;
      if (leftNonLocal !== rightNonLocal) return rightNonLocal - leftNonLocal;

      return (left.title || '').localeCompare(right.title || '');
    });

    const normalized = sorted.map((calendar) => ({
      id: calendar.id,
      title: calendar.title,
      ownerAccount: calendar.ownerAccount || '',
      sourceName: calendar.source?.name || '',
      isLocal: isLocalCalendar(calendar),
      isGoogleLike: isGoogleLikeCalendar(calendar),
    }));

    return normalized;
  } catch (err) {
    console.error('[calendarExport] getWritableCalendars failed:', err);
    return [];
  }
};

/**
* This function requests calendar permission from the user
* @returns granted if allowed, false if denied
*/
export const requestCalendarPermission = async () => {
 try {
   const { status } = await Calendar.requestCalendarPermissionsAsync();
   return status === 'granted';
 } catch (err) {
   console.error('[calendarExport] Permission request failed:', err);
   return false;
 }
};


/**
* Finds or creates a dedicated trip calendar on the device.
* @param {string} tripName
* @returns {Promise<string|null>} Calendar ID or null on failure
*/
export const getOrCreateCalendar = async (tripName) => {
 try {
   const calTitle = `${tripName}`;
   const calendars = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);


   console.log('[calendarExport] Available calendars:', calendars.map(c => ({
       title: c.title,
       source: c.source,
       allowsModifications: c.allowsModifications,
     })));


    // Reuse if already exists
    const existing = findExistingTripCalendar(calendars, calTitle);
    if (existing) return existing.id;

    const fallbackCalendar = await findWritableCalendar(tripName);

    // iOS: creation can fail for some account types (Exchange/managed/restricted)
    // so we attempt creation first, then fall back to an existing writable calendar.
    if (Platform.OS === 'ios') {
      try {
        const defaultCalendar = await Calendar.getDefaultCalendarAsync();
        const source = defaultCalendar?.source;

        if (source?.id) {
          const newId = await Calendar.createCalendarAsync({
            title: calTitle,
            color: '#ae3cff',
            entityType: Calendar.EntityTypes.EVENT,
            sourceId: source.id,
            source,
            name: calTitle,
          });
          return newId;
        }
      } catch (err) {
        console.warn('[calendarExport] iOS calendar creation not allowed, using fallback calendar:', err?.message || err);
      }

      return fallbackCalendar?.id || null;
    }

    // Android: prefer creating with an existing writable source (Google on many devices).
    // If that fails, fall back to any writable existing calendar.
    const androidSourceCalendar = findPreferredAndroidCreationSource(calendars);

    if (androidSourceCalendar?.source?.id) {
      try {
        const newId = await Calendar.createCalendarAsync({
          title: calTitle,
          color: '#ae3cff',
          entityType: Calendar.EntityTypes.EVENT,
          name: calTitle,
          ownerAccount:
            androidSourceCalendar.ownerAccount || androidSourceCalendar.source.name || 'personal',
          accessLevel: Calendar.CalendarAccessLevel.OWNER,
          sourceId: androidSourceCalendar.source.id,
          source: androidSourceCalendar.source,
        });
        return newId;
      } catch (err) {
        console.warn('[calendarExport] Android source calendar creation failed, using fallback calendar:', err?.message || err);
      }
    }
  }


    // Some devices expose only local writable source for creation.
    try {
      const newId = await Calendar.createCalendarAsync({
        title: calTitle,
        color: '#ae3cff',
        entityType: Calendar.EntityTypes.EVENT,
        name: calTitle,
        ownerAccount: 'personal',
        accessLevel: Calendar.CalendarAccessLevel.OWNER,
        source: { isLocalAccount: true, name: 'SmartTravel', type: 'LOCAL' },
      });
      return newId;
    } catch (err) {
      console.warn('[calendarExport] Android local calendar creation failed, using fallback calendar:', err?.message || err);
      return fallbackCalendar?.id || null;
    }
  } catch (err) { //error handling! if there is an issue creating calendar
    console.error('[calendarExport] Calendar creation failed:', err);
    return null;
  }
};


/**
* Saves a single event to the device calendar.
* @param {{ title, location, description, date, startHour, startMinute, durationMinutes }} event
* @param {string} calendarId
* @returns {Promise<string|null>} Event ID or null on failure
*/
export const saveEventToCalendar = async (event, calendarId) => {
 try {
   const startDate = new Date(event.date);
   startDate.setHours(event.startHour, event.startMinute, 0, 0);


    const endDate = new Date(startDate);
    endDate.setMinutes(endDate.getMinutes() + (event.durationMinutes || 60));
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;

    const eventId = await Calendar.createEventAsync(calendarId, {
      title: event.title,
      location: event.location || '',
      notes: event.description || 'Added via SmartTravelApp',
      startDate,
      endDate,
      timeZone: timezone,
      alarms: [{ relativeOffset: -30 }], // 30 min reminder before each stop
    });

   return eventId;
 } catch (err) {
   console.error(`[calendarExport] Failed to save "${event.title}":`, err);
   return null;
 }
};


/**
* Converts dayAssignments + startDate into export-ready events.
* Uses existing scheduledTime where available, otherwise fills gaps
* with defaults (9am start, 1hr per place, 30min travel buffer).
*
* @param {{ days: Array<Array<Place>> }} dayAssignments
* @param {Date} tripStartDate
* @returns {Array} Flat array of event objects
*/
export const buildEventsFromDayAssignments = (dayAssignments, tripStartDate) => {
 const events = [];


 dayAssignments.days.forEach((dayPlaces, dayIndex) => {
   const dayDate = new Date(tripStartDate);
   dayDate.setDate(dayDate.getDate() + dayIndex);


   let cursorHour = 9;
   let cursorMinute = 0;


   dayPlaces.forEach((place) => {
     let startHour = cursorHour;
     let startMinute = cursorMinute;


     if (place.scheduledTime) {
       if (typeof place.scheduledTime === 'string') {
         const [h, m] = place.scheduledTime.split(':').map(Number);
         startHour = h;
         startMinute = m || 0;
       } else if (typeof place.scheduledTime === 'object') {
         startHour = place.scheduledTime.hour ?? cursorHour;
         startMinute = place.scheduledTime.minute ?? 0;
       }
     }


     const durationMinutes = place.durationMinutes || 60;


     events.push({
       title: place.title || place.name || 'Visit',
       location: place.address || place.location || '',
       description: place.description || place.category || '',
       date: dayDate,
       startHour,
       startMinute,
       durationMinutes,
     });


     // This will end the time and leave a 30 minute buffer between activities.
     const totalMins = startHour * 60 + startMinute + durationMinutes + 30;
     cursorHour = Math.floor(totalMins / 60) % 24;
     cursorMinute = totalMins % 60;
   });
 });


 return events;
};
