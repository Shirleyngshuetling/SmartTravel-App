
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



