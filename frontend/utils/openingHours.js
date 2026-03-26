const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const normalizeTimeRange = (rawTime) => {
  if (typeof rawTime !== 'string') return null;

  let simplifiedTime = rawTime
    .replace(/\s*([AaPp][Mm])\b/g, (_, meridiem) => meridiem.toUpperCase())
    .replace(/\s*–\s*/g, '-')
    .replace(/\s*-\s*/g, '-')
    .replace(/:00/g, '')
    .trim();

  const rangeMatch = simplifiedTime.match(/^(.+?)-(.+)$/);
  if (!rangeMatch) return simplifiedTime;

  let startTime = rangeMatch[1].trim();
  const endTime = rangeMatch[2].trim();
  const startHasMeridiem = /(AM|PM)$/i.test(startTime);
  const endMeridiemMatch = endTime.match(/(AM|PM)$/i);

  if (!startHasMeridiem && endMeridiemMatch) {
    startTime = `${startTime}${endMeridiemMatch[1].toUpperCase()}`;
  }

  return `${startTime}-${endTime}`;
};

const parseTimeToMinutes = (timeValue) => {
  const match = String(timeValue).trim().match(/^(\d{1,2})(?::(\d{2}))?(AM|PM)$/i);
  if (!match) return null;

  const hours = Number(match[1]);
  const minutes = Number(match[2] || '0');
  const meridiem = match[3].toUpperCase();

  if (Number.isNaN(hours) || Number.isNaN(minutes) || hours < 1 || hours > 12 || minutes < 0 || minutes > 59) {
    return null;
  }

  let normalizedHours = hours % 12;
  if (meridiem === 'PM') normalizedHours += 12;

  return (normalizedHours * 60) + minutes;
};

export const inferIsOpenFromTimeRange = (timeRange, now = new Date()) => {
  if (!timeRange || typeof timeRange !== 'string') return null;

  const rangeMatch = timeRange.match(/^(.+?)-(.+)$/);
  if (!rangeMatch) return null;

  const start = parseTimeToMinutes(rangeMatch[1]);
  const end = parseTimeToMinutes(rangeMatch[2]);
  if (start === null || end === null) return null;

  const currentMinutes = (now.getHours() * 60) + now.getMinutes();

  if (start <= end) {
    return currentMinutes >= start && currentMinutes <= end;
  }

  return currentMinutes >= start || currentMinutes <= end;
};

const getTodayDescription = (weekdayDescriptions, now = new Date()) => {
  if (!Array.isArray(weekdayDescriptions) || weekdayDescriptions.length === 0) return null;

  const todayName = DAY_NAMES[now.getDay()];
  return weekdayDescriptions.find((description) => String(description).startsWith(todayName)) || null;
};

export const deriveOpeningHoursState = (openingHours, now = new Date()) => {
  if (!openingHours || openingHours === 'None' || openingHours === 'NULL') {
    return { text: null, isOpen: null };
  }

  if (typeof openingHours === 'string') {
    const normalizedText = normalizeTimeRange(openingHours) || openingHours;
    const lowerText = normalizedText.toLowerCase();

    if (lowerText === 'closed') {
      return { text: 'Closed', isOpen: false };
    }

    if (lowerText.includes('open 24 hours')) {
      return { text: 'Open 24 hours', isOpen: true };
    }

    const inferredIsOpen = inferIsOpenFromTimeRange(normalizedText, now);
    if (inferredIsOpen !== null) {
      return { text: normalizedText, isOpen: inferredIsOpen };
    }

    return {
      text: normalizedText,
      isOpen: lowerText.includes('open') ? true : lowerText.includes('closed') ? false : null,
    };
  }

  if (typeof openingHours === 'object') {
    const todayDescription = getTodayDescription(openingHours.weekdayDescriptions, now);
    if (!todayDescription) {
      return { text: null, isOpen: null };
    }

    const timeMatch = todayDescription.match(/:\s*(.+)$/);
    if (!timeMatch) {
      return { text: null, isOpen: null };
    }

    const timeText = timeMatch[1].trim();
    const lowerText = timeText.toLowerCase();

    if (lowerText === 'closed') {
      return { text: 'Closed', isOpen: false };
    }

    if (lowerText.includes('open 24 hours')) {
      return { text: 'Open 24 hours', isOpen: true };
    }

    const normalizedText = normalizeTimeRange(timeText);
    return {
      text: normalizedText,
      isOpen: inferIsOpenFromTimeRange(normalizedText, now),
    };
  }

  return { text: null, isOpen: null };
};

export const getClosingTimeFromDisplayText = (displayText) => {
  if (!displayText || typeof displayText !== 'string') return null;
  const rangeMatch = displayText.match(/^(.+?)-(.+)$/);
  if (!rangeMatch) return null;
  return rangeMatch[2].trim() || null;
};