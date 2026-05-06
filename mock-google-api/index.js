const express = require('express');
const fs = require('fs');
const path = require('path');
const { parse } = require('csv-parse/sync');

const app = express();
const PORT = process.env.MOCK_GOOGLE_PORT || 3001;
const PHOTOS_DIR = path.join(__dirname, 'photos');

// --- Load CSV data into a Map keyed by google_place_id ---

const csvPath = path.join(__dirname, 'data.csv');
const placeData = new Map();

function loadCsv() {
  const raw = fs.readFileSync(csvPath, 'utf-8');
  const records = parse(raw, { columns: true, skip_empty_lines: true });

  placeData.clear();
  for (const row of records) {
    if (row.google_place_id) {
      placeData.set(row.google_place_id, row);
    }
  }
  console.log(`Loaded ${placeData.size} places from CSV`);
}

loadCsv();

// --- Helpers ---

// Day columns in CSV are keyed mon–sun; JS getDay() returns 0=Sun..6=Sat
const DAY_MAP = [
  ['mon', 'Monday'], ['tue', 'Tuesday'], ['wed', 'Wednesday'],
  ['thu', 'Thursday'], ['fri', 'Friday'], ['sat', 'Saturday'], ['sun', 'Sunday']
];
// Mapping from JS getDay() (0=Sun) to DAY_MAP index
const JS_DAY_TO_INDEX = [6, 0, 1, 2, 3, 4, 5]; // Sun=6, Mon=0, …

/**
 * Parse a 12-hour time string like "9:00 AM" or "11:30 PM" into minutes since midnight.
 */
function parseTime(str) {
  const m = str.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!m) return null;
  let hours = parseInt(m[1], 10);
  const mins = parseInt(m[2], 10);
  const period = m[3].toUpperCase();
  if (period === 'AM' && hours === 12) hours = 0;
  if (period === 'PM' && hours !== 12) hours += 12;
  return hours * 60 + mins;
}

/**
 * Determine if the place is currently open based on today's hours string from the CSV.
 * Returns true/false/null (null when hours are unknown).
 */
function isOpenNow(todayHours) {
  if (!todayHours) return null;
  const lower = todayHours.toLowerCase().trim();
  if (lower === 'closed') return false;
  if (lower.includes('open 24 hours')) return true;

  // Expect "HH:MM AM – HH:MM PM" format
  const parts = todayHours.split('–').map(s => s.trim());
  if (parts.length !== 2) return null;

  const open = parseTime(parts[0]);
  const close = parseTime(parts[1]);
  if (open == null || close == null) return null;

  const now = new Date();
  const nowMins = now.getHours() * 60 + now.getMinutes();

  // Handle overnight ranges (e.g. 7:00 PM – 2:00 AM)
  if (close <= open) {
    return nowMins >= open || nowMins < close;
  }
  return nowMins >= open && nowMins < close;
}

function buildPlaceResponse(row, fieldMask) {
  const fields = fieldMask
    ? fieldMask.split(',').map(f => f.trim())
    : ['photos', 'currentOpeningHours', 'priceRange', 'rating', 'formattedAddress'];

  const result = {};

  if (fields.includes('photos') && row.photo_name) {
    result.photos = row.photo_name.split('|').filter(Boolean).map(name => ({ name }));
  }

  if (fields.includes('rating') && row.rating) {
    result.rating = parseFloat(row.rating);
  }

  if (fields.includes('formattedAddress') && row.formatted_address) {
    result.formattedAddress = row.formatted_address;
  }

  if (fields.includes('priceRange') && row.price_start && row.price_end) {
    result.priceRange = {
      startPrice: { units: row.price_start },
      endPrice: { units: row.price_end }
    };
  }

  if (fields.includes('currentOpeningHours')) {
    // Only include opening hours if the place actually has hours data
    const hasAnyHours = DAY_MAP.some(([key]) => row[`opening_hours_${key}`]?.trim());

    if (hasAnyHours) {
      const weekdayDescriptions = DAY_MAP.map(([key, fullName]) => {
        const val = row[`opening_hours_${key}`]?.trim();
        return `${fullName}: ${val || 'Closed'}`;
      });

      // Compute openNow from today's hours
      const todayIndex = JS_DAY_TO_INDEX[new Date().getDay()];
      const todayHours = row[`opening_hours_${DAY_MAP[todayIndex][0]}`];

      result.currentOpeningHours = {
        openNow: isOpenNow(todayHours),
        weekdayDescriptions
      };
    }
  }

  return result;
}

// --- Routes matching Google Places API v1 ---

// GET /v1/places/:placeId  — Place Details
app.get('/v1/places/:placeId', (req, res) => {
  const { placeId } = req.params;
  const fieldMask = req.headers['x-goog-fieldmask'] || '';

  const row = placeData.get(placeId);

  if (!row) {
    return res.status(404).json({
      error: { code: 404, message: 'No data loaded', status: 'NOT_FOUND' }
    });
  }

  console.log(`[mock] GET place details: ${placeId}`);
  res.json(buildPlaceResponse(row, fieldMask));
});

// GET /v1/places/:placeId/photos/:photoId/media  — Photo media
app.get('/v1/places/:placeId/photos/:photoId/media', (req, res) => {
  const { placeId, photoId } = req.params;
  console.log(`[mock] GET photo: ${placeId}/${photoId}`);

  // Determine photo index from the photo resource name
  const row = placeData.get(placeId);
  let photoIndex = 0;
  if (row && row.photo_name) {
    const names = row.photo_name.split('|');
    const fullName = `places/${placeId}/photos/${photoId}`;
    const idx = names.indexOf(fullName);
    if (idx >= 0) photoIndex = idx;
  }

  // Look for a downloaded photo: {placeId}_0.jpg, {placeId}_1.jpg, etc.
  const exts = ['jpg', 'png', 'webp'];
  for (const ext of exts) {
    const filePath = path.join(PHOTOS_DIR, `${placeId}_${photoIndex}.${ext}`);
    if (fs.existsSync(filePath)) {
      return res.sendFile(filePath);
    }
  }

  // Fallback: try legacy single-photo naming ({placeId}.jpg) for index 0
  if (photoIndex === 0) {
    for (const ext of exts) {
      const filePath = path.join(PHOTOS_DIR, `${placeId}.${ext}`);
      if (fs.existsSync(filePath)) {
        return res.sendFile(filePath);
      }
    }
  }

  // Fallback to placeholder
  const maxWidth = parseInt(req.query.maxWidthPx) || 400;
  res.redirect(`https://placehold.co/${maxWidth}x${Math.round(maxWidth * 0.75)}?text=No+Photo`);
});

// --- Reload CSV endpoint (useful during development) ---
app.post('/reload', (req, res) => {
  loadCsv();
  res.json({ message: 'CSV reloaded', count: placeData.size });
});

// --- Start ---

app.listen(PORT, () => {
  console.log(`Mock Google Places API running on http://localhost:${PORT}`);
  console.log(`Update googleClient.js URL to: http://localhost:${PORT}/v1/places/\${googlePlaceId}`);
});
