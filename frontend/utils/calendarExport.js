/**
* This file requests calendar permission from the user, creates a dedicated trip calendar, and saves the itinerary stops as events on to the user's device e.g. Google/Apple/Samsung/etc... calendar
* @returns {Promise<boolean>} true if granted, false if denied
* @author @psyeh8
*/
import * as Calendar from 'expo-calendar';
import { Platform } from 'react-native';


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
   const existing = calendars.find((c) => c.title === calTitle);
   if (existing) return existing.id;


   // iOS: needs a source from the default calendar (like icloud)
   if (Platform.OS === 'ios') {
    try {
      // Try the default calendar source first 
      const defaultCalendar = await Calendar.getDefaultCalendarAsync();
      const newId = await Calendar.createCalendarAsync({
        title: calTitle,
        color: '#ae3cff',
        entityType: Calendar.EntityTypes.EVENT,
        sourceId: defaultCalendar.source.id, // Required on iOS
        source: defaultCalendar.source,
        name: calTitle,
        ownerAccount: 'personal',
        accessLevel: Calendar.CalendarAccessLevel.OWNER,
      });
      console.log('[calendarExport] Created iOS calendar:', newId);
      return newId;

    } catch (iosErr) {
      
      console.warn('[calendarExport] getDefaultCalendarAsync failed, trying fallback:', iosErr);

      const writableSource = calendars.find(
        (c) => c.allowsModifications && c.source
      );

      if (!writableSource) {
        // No writable source found at all, therefore most likely no calendar, then report error
        console.error('[calendarExport] No writable calendar source found on iOS device');
        return null;
      }

      const newId = await Calendar.createCalendarAsync({
        title: calTitle,
        color: '#ae3cff',
        entityType: Calendar.EntityTypes.EVENT,
        sourceId: writableSource.source.id,
        source: writableSource.source,
        name: calTitle,
        ownerAccount: 'personal',
        accessLevel: Calendar.CalendarAccessLevel.OWNER,
      });
      console.log('[calendarExport] Created iOS calendar via fallback:', newId);
      return newId;
    }
  }


   // Android - google account to try to sync here. But, will send to local calendar if google account is not found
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


   const eventId = await Calendar.createEventAsync(calendarId, {
     title: event.title,
     location: event.location || '',
     notes: event.description || 'Added via SmartTravelApp',
     startDate,
     endDate,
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
