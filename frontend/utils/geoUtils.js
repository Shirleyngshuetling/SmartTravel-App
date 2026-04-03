/**
 * Geo utilities for parsing and extracting coordinates from PostGIS geometry objects.
 * Consolidates duplicated parsing logic used across multiple screens and components.
 * @author Shirley Ng
 */

/**
 * Parses a PostGIS geometry value into { lat, lon }.
 * Handles WKT strings ("POINT(lon lat)"), GeoJSON objects with coordinates arrays,
 * and plain objects with lat/lon or latitude/longitude properties.
 * @param {string|object} geom - Geometry value from API response
 * @returns {object|null} Parsed {lat, lon} object, or null if parsing fails
 */
export const parsePointGeometry = (geom) => {
  if (!geom) return null;

  // Handle WKT string format: "POINT(lon lat)"
  if (typeof geom === 'string') {
    const match = geom.match(/POINT\s*\(([-+]?\d*\.?\d+)\s+([-+]?\d*\.?\d+)\)/i);
    if (match) {
      const lon = Number(match[1]);
      const lat = Number(match[2]);
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        return { lat, lon };
      }
    }
  }

  // Handle object format: {lat, latitude, y} and {lon, longitude, x}
  if (typeof geom === 'object') {
    const lat = Number(geom.lat ?? geom.latitude ?? geom.y);
    const lon = Number(geom.lon ?? geom.longitude ?? geom.x);
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      return { lat, lon };
    }

    // Handle GeoJSON format: {coordinates: [lon, lat]}
    if (Array.isArray(geom.coordinates) && geom.coordinates.length >= 2) {
      const arrayLon = Number(geom.coordinates[0]);
      const arrayLat = Number(geom.coordinates[1]);
      if (Number.isFinite(arrayLat) && Number.isFinite(arrayLon)) {
        return { lat: arrayLat, lon: arrayLon };
      }
    }
  }

  return null;
};

/**
 * Extracts latitude and longitude from a POI object.
 * First attempts to read numeric lat/lon fields directly.
 * Falls back to parsing the geom field if plain coordinates aren't available.
 * @param {object} poi - Place/POI object from API response
 * @returns {object|null} Extracted {lat, lon} object, or null if no coordinates found
 */
export const getPoiCoordinates = (poi) => {
  if (!poi) return null;

  // Try to read plain numeric lat/lon fields first (most common case)
  const lat = Number(poi.lat ?? poi.latitude);
  const lon = Number(poi.lon ?? poi.longitude);
  if (Number.isFinite(lat) && Number.isFinite(lon)) {
    return { lat, lon };
  }

  // Fall back to parsing geometry field
  return parsePointGeometry(poi.geom);
};
