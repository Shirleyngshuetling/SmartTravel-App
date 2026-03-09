
import RNCalendarEvents from "react-native-calendar-events"; //user gives permission to use calendar, then will store events in here.

/**
 * This function requests permissions from the user to access and save the itinerary to the users calendar.
 * @returns false - if permissions failed, otherwise return authorised. 
 * @author @psyeh8
 */
export const requestCalendarPerms = async () => {
    try {
        const status = RNCalendarEvents.requestPermissions();
        return status === "authorised";
    } catch(err) {
        console.error("Calendar export: Permission request failed");
        return false;
    }
};

/**
 * This function finds or creates a calendar just for SmartTravel on the device. 
 * If one exists, it will reuse the existing one to void duplicates! 
 * @param {string} tripName - used as the calendar title
 * @returns - calendar id or null if there is an error caught
 *  @author @psyeh8
 */
export const getOrCreateCalendar = async (tripName) => {
    try {
        const calendar =  await RNCalendarEvents.findCalendars();
        const calTitle = '${tripName}';

        const existing = calendar.find((c) => c.title === calTitle && c.allowsModifications); //checking to see if the calendar still exists
        if(existing) {
            return existing.id;
        }

        const writableSource = calendar.find((c) => c.allowsModifications && c.source); //finds a writable source to attach the new calendar to.

        const newCalId = await RNCalendarEvents.saveCalendar({
            title: calTitle,
            color: "#ae3cff",
            entityType: "event",  //needed for iOS
            name: calTitle,
            accessLevel: "owner",
            ownerAccount: "primary",
            source: writableSource
                ? {name: writableSource.source, isLocalAccount: true}
                : {name: "SmartTravel", isLocalAccount: true},
        });

        return newCalId;

    } catch (err) {
        console.error("Calendar creation failed: ", err);
        return null;
    }
};

/**
 * This function will convert a date, hour and minute into the ISO format required for this library (found in docs)
 * @param {Date} date  - calendar data (year, moth, day) used
 * @param {*} hour 
 * @param {*} minute 
 * @returns string 
 * @author @psyeh8
 */
const changeToISO = (date, hour, minute) => {
    const d = new Date(date);
    d.setHours(hour, minute, 0, 0);
    return d.toISOString();
};

/**
 * This function will save an event (single) to the calendar app on device
 * @param {*} event 
 * @param {*} calendarID 
 * @returns event id or null if there is a failure!
 * @author @psyeh8
 */
export const saveEventToCalendar = async(event, calendarID) => {
    try {
        const startISO = changeToISO(event.date, event.startHour, event.startMinute);

        const totalEndMins = event.startHour * 60 + event.startMinute + (event.durationMinutes || 60);
        const endISO = changeToISO(event.date, Math.floor(totalEndMins / 60) % 24, totalEndMins % 60);

        const eventId = await RNCalendarEvents.saveEvent(event.title, {
            calendarID,
            startDate: startISO,
            endDate: endISO,
            location: event.location || "",
            notes: event.description || "Added via SmartTravelApp", //ios
            description: event.description || "Added via SmartTracelApp", //android
            alarms: [{date: -30}] // 30 min reminder before each stop?
        });

        return eventId;
    } catch(err) {
        console.error('Calendar export failed to save event: "${event.title}"', err);
        return null;
    }
};

/**
 * This converts dayEvents and startDate into a list to be exported. It uses existing scheduledTime on places where available, otherwise fills
 * gaps with some defaults like 9am start, 1hr per place and 30 min travel buffer (most average)
 * @param {*} dayEvents 
 * @param {*} tripStartDate 
 * @returns array of event objects
 * @author @psyeh8
 */
export const buildEventsFromDaySchedule = (dayEvents, tripStartDate) => {
    const events = [];

    dayEvents.days.forEach((dayPlaces, dayIndex) =>{
        const dayDate = new Date(tripStartDate);
        dayDate.setDate(dayDate.getDate() + dayIndex);

        let cursorHour = 9;
        let cursorMinute = 0;

        dayPlaces.forEach((place) => {
            let startHour = cursorHour;
            let startMinute = cursorMinute;

            if(place.scheduledTime) {
                if(typeof place.scheduleTime === "string") {
                    const [h, m] = place.scheduleTime.split(":").map(Number);
                    startHour = h;
                    startMinute = m || 0;
                } else if (typeof place.scheduleTime === "object") {
                    startHour = place.scheduledTime.hour ?? cursorHour;
                    startMinute = place.scheduleTime ?? 0;
                 }
            }

            const durationMinutes = place.durationMinutes || 60;

            events.push ({
                title: place.title || place.name || "Visit",
                location: place.address || place.location || "",
                description: place.description || place.category || "",
                date: dayDate,
                startHour,
                startMinute,
                durationMinutes,
            });

            const totalMins = startHour * 60 + startMinute + durationMinutes + 30;
            cursorHour = Math.floor(totalMins / 60) % 24;
            cursorMinute = totalMins % 60;
        });
    });

    return events;
};

