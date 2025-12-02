import axios from 'axios';

const GOOGLE_API_KEY = process.env.GOOGLE_PLACES_API_KEY;

export async function getPlaceDetails(googlePlaceId) {
  if (!googlePlaceId || !GOOGLE_API_KEY) return null;

  try {
    // New Places API (v1)
    const url = `https://places.googleapis.com/v1/places/${googlePlaceId}`;
    const response = await axios.get(url, {
      headers: {
        'X-Goog-Api-Key': GOOGLE_API_KEY,
        'X-Goog-FieldMask': 'photos,currentOpeningHours,priceRange'
      }
    });

    console.log(response.data)

    return response.data;
  } catch (error) {
    console.error(`Error fetching Google place details for ${googlePlaceId}:`, error.message);
    return null;
  }
}

export function getPhotoUrl(photoName, maxWidth = 400) {
  if (!photoName || !GOOGLE_API_KEY) return null;
  return `https://places.googleapis.com/v1/${photoName}/media?key=${GOOGLE_API_KEY}&maxWidthPx=${maxWidth}`;
}
