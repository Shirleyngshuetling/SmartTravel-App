import React, { useState, useEffect, useCallback } from 'react';
import { View, StyleSheet, Dimensions, Text, ActivityIndicator, Platform } from 'react-native';
import MapView, { Marker, Callout, Polyline, UrlTile, PROVIDER_DEFAULT } from 'react-native-maps';
import Constants from 'expo-constants';
import { useTripContext } from '../contexts/TripContext';
import { adjustColor, useThemeColor } from '../utils/themeUtils';

const { width } = Dimensions.get('window');

// Tile server configuration
// For production, use a commercial tile provider or self-hosted tiles
// OSM's tiles are only for testing/development
const TILE_SERVER_URL = Constants.expoConfig?.extra?.tileServerUrl || 
  'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const APP_NAME = Constants.expoConfig?.name || 'SmartTravel';
const APP_VERSION = Constants.expoConfig?.version || '1.0.0';

/**
 * Custom marker that enables tracksViewChanges briefly on Android
 * so the custom view is rasterized, then disables it for performance.
 */
function CustomMarkerView({ location, index, markerColor, itineraryMode, onPress, onCalloutPress }) {
  const [tracked, setTracked] = useState(Platform.OS === 'android');

  useEffect(() => {
    if (Platform.OS === 'android') {
      const timer = setTimeout(() => setTracked(false), 500);
      return () => clearTimeout(timer);
    }
  }, []);

  return (
    <Marker
      coordinate={location.coordinates}
      tracksViewChanges={tracked}
      anchor={{ x: 0.5, y: 1 }}
      onPress={() => onPress && onPress(location)}
    >
      <View style={styles.customMarker}>
        <View style={[styles.markerPin, { backgroundColor: markerColor }]}>
          {itineraryMode ? (
            <Text style={styles.markerNumber}>{index + 1}</Text>
          ) : (
            <View style={styles.markerDot} />
          )}
        </View>
        <View style={[styles.markerArrow, { borderTopColor: markerColor }]} />
      </View>
      <Callout
        tooltip
        onPress={() => onCalloutPress && onCalloutPress(location)}
      >
        <View style={styles.calloutContainer}>
          <Text style={styles.calloutTitle} numberOfLines={1}>{location.name}</Text>
          {location.category && (
            <Text style={styles.calloutCategory} numberOfLines={1}>
              {location.category}{location.rating ? ` · ★ ${location.rating}` : ''}
            </Text>
          )}
          <Text style={styles.calloutHint}>Tap to view details →</Text>
        </View>
      </Callout>
    </Marker>
  );
}

/**
 * MapSection component - Displays interactive map with OpenStreetMap tiles
 * @component
 * @param {Object} props
 * @param {Array} props.locations - Array of location objects with {id, name, coordinates: {latitude, longitude}, type}
 * @param {Array} props.recommendations - Array of POI recommendations from Explore page with {id, title, lat, lon}
 * @param {Array} props.routeCoordinates - Array of {latitude, longitude} for route line
 * @param {Object} props.center - Center coordinates {latitude, longitude}
 * @example
 * <MapSection 
 *   recommendations={[{id: 'p001', title: 'Museum', lat: 52.9548, lon: -1.1581}]}
 *   center={{latitude: 52.9548, longitude: -1.1581}}
 * />
 */
export default function MapSection({
  locations = [],
  recommendations = [],
  routeCoordinates = null,
  center = null,
  cityName = null,
  showRoute = false,
  itineraryMode = false,
  height = '100%',
  onMarkerPress = null,
  onCalloutPress = null,
  focusLocation = null,
  highlightedPlaceId = null,
}) {
  const { routeCache, setRouteCache } = useTripContext();
  const theme = useThemeColor();

  // Default center (Nottingham)
  const defaultCenter = center || {
    latitude: 52.9548,
    longitude: -1.1581,
    latitudeDelta: 0.05,
    longitudeDelta: 0.05,
  };

  // Convert recommendations to location format
  const poiLocations = recommendations.map(poi => ({
    id: poi.id,
    name: poi.title,
    coordinates: { latitude: Number(poi.lat), longitude: Number(poi.lon) },
    type: 'poi',
    category: poi.displayCategory || poi.category,
    rating: poi.rating,
  }));

  // Combine all locations (POIs + custom locations)
  const allLocations = [...poiLocations, ...locations];

  /**
   * Calculate map region to fit all POI markers
   * @param {Array} locations - Array of location objects
   * @returns {Object} Region object with center and deltas
   */
  const calculateRegion = (locations) => {
    if (!locations || locations.length === 0) return defaultCenter;

    let minLat = locations[0].coordinates.latitude;
    let maxLat = locations[0].coordinates.latitude;
    let minLon = locations[0].coordinates.longitude;
    let maxLon = locations[0].coordinates.longitude;

    locations.forEach(loc => {
      minLat = Math.min(minLat, loc.coordinates.latitude);
      maxLat = Math.max(maxLat, loc.coordinates.latitude);
      minLon = Math.min(minLon, loc.coordinates.longitude);
      maxLon = Math.max(maxLon, loc.coordinates.longitude);
    });

    const centerLat = (minLat + maxLat) / 2;
    const centerLon = (minLon + maxLon) / 2;
    const latDelta = (maxLat - minLat) * 1.5; // Add 50% padding
    const lonDelta = (maxLon - minLon) * 1.5;

    return {
      latitude: centerLat,
      longitude: centerLon,
      latitudeDelta: Math.max(latDelta, 0.01), // Minimum zoom level
      longitudeDelta: Math.max(lonDelta, 0.01),
    };
  };

  const [isMapReady, setIsMapReady] = useState(false);
  const [route, setRoute] = useState(null);
  const [isLoadingRoute, setIsLoadingRoute] = useState(false);
  // Track if we are waiting for city geocoding to avoid showing default city
  const [isGeocoding, setIsGeocoding] = useState(() => !!cityName && allLocations.length === 0);
  const [mapKey, setMapKey] = useState(0);
  const mapRef = React.useRef(null);
  const lastFocusedCoordsRef = React.useRef(null);
  const [currentRegion, setCurrentRegion] = useState(() =>
    allLocations.length > 0 ? calculateRegion(allLocations) : defaultCenter
  );

  const geocodeCityCenter = useCallback(async (name) => {
    if (!name) return null;

    try {
      const response = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(name)}`,
        {
          headers: {
            Accept: 'application/json',
          },
        }
      );

      if (!response.ok) {
        console.warn(`City geocoding failed: API returned ${response.status}`);
        return null;
      }

      const data = await response.json();
      const first = Array.isArray(data) ? data[0] : null;
      if (!first?.lat || !first?.lon) return null;

      return {
        latitude: Number(first.lat),
        longitude: Number(first.lon),
        latitudeDelta: 0.12,
        longitudeDelta: 0.12,
      };
    } catch (error) {
      console.warn('City geocoding failed:', error?.message || error);
      return null;
    }
  }, []);

  // Calculate region when locations change; if none, center around city
  useEffect(() => {
    let cancelled = false;

    const updateRegion = async () => {
      // Search swipe mode drives camera via focusLocation; avoid competing animations.
      if (focusLocation?.latitude != null && focusLocation?.longitude != null) {
        setIsGeocoding(false);
        return;
      }

      // If we have locations, limit map to them
      if (allLocations.length > 0) {
        setIsGeocoding(false);
        const region = calculateRegion(allLocations);
        setCurrentRegion(region);
        console.log('Calculated region for', allLocations.length, 'locations');

        if (isMapReady && mapRef.current) {
          setTimeout(() => {
            mapRef.current?.animateToRegion(region, 500);
          }, 100);
        }
        return;
      }

      // If no locations, try to center on city
      if (cityName) {
        setIsGeocoding(true);
        const cityRegion = await geocodeCityCenter(cityName);
        
        if (cancelled) return;
        setIsGeocoding(false);

        if (cityRegion) {
          setCurrentRegion(cityRegion);
          console.log('Calculated region for city center:', cityName);

          if (isMapReady && mapRef.current) {
            setTimeout(() => {
              mapRef.current?.animateToRegion(cityRegion, 500);
            }, 100);
          }
        }
      } else {
        setIsGeocoding(false);
      }
    };

    updateRegion();

    return () => {
      cancelled = true;
    };
  }, [
    allLocations.length,
    JSON.stringify(allLocations.map(l => l.id)),
    cityName,
    geocodeCityCenter,
    isMapReady,
    focusLocation?.latitude,
    focusLocation?.longitude,
  ]);

  useEffect(() => {
    if (!mapRef.current || !route || route.length < 2) return;

    console.log('Fitting map to route with', route.length, 'points');
    mapRef.current.fitToCoordinates(route, {
      edgePadding: { top: 80, right: 80, bottom: 80, left: 80 },
      animated: true,
    });
  }, [route]);

  /**
   * Fetch route from OpenRouteService API (with caching)
   * @param {Array} coordinates - Array of [longitude, latitude] pairs
   * @param {string} cacheKey - Cache key for storing/retrieving route
   */
  const fetchRoute = async (coordinates, cacheKey) => {
    const apiKey = Constants.expoConfig?.extra?.openRouteServiceKey;
    
    if (!apiKey) {
      console.warn('[WARNING] OpenRouteService API key not found. Add OPENROUTESERVICE_API_KEY to .env');
      return;
    }

    if (coordinates.length < 2) {
      console.warn('Need at least 2 points to fetch route');
      return;
    }

    // Check cache first
    if (routeCache[cacheKey]) {
      console.log('Using cached route for:', cacheKey);
      setRoute(routeCache[cacheKey]);
      return;
    }

    setIsLoadingRoute(true);

    try {
      // Convert {lat, lng} to [lng, lat] format for ORS API
      const coords = coordinates.map(c => [c.longitude, c.latitude]);
      
      const response = await fetch(
        'https://api.openrouteservice.org/v2/directions/foot-walking/geojson',
        {
          method: 'POST',
          headers: {
            'Accept': 'application/json, application/geo+json',
            'Content-Type': 'application/json',
            'Authorization': apiKey,
          },
          body: JSON.stringify({
            coordinates: coords,
          }),
        }
      );

      const data = await response.json();
      
      if (data.features && data.features[0]) {
        // Convert GeoJSON coordinates to {latitude, longitude} format
        const routeCoords = data.features[0].geometry.coordinates.map(coord => ({
          latitude: coord[1],
          longitude: coord[0],
        }));
        console.log('[SUCCESS] Route fetched successfully:', routeCoords.length, 'points');
        setRoute(routeCoords);
        
        // Store in cache
        setRouteCache(prev => ({
          ...prev,
          [cacheKey]: routeCoords
        }));
        console.log('Route cached with key:', cacheKey);
      } else {
        console.warn('No route data in response');
      }
    } catch (error) {
      console.error('Error fetching route:', error);
    } finally {
      setIsLoadingRoute(false);
    }
  };

  // Animate to focusLocation when it changes (e.g. swipe through search results)
  useEffect(() => {
    if (!focusLocation || !isMapReady || !mapRef.current) return;

    const prev = lastFocusedCoordsRef.current;
    if (
      prev &&
      prev.latitude === focusLocation.latitude &&
      prev.longitude === focusLocation.longitude
    ) {
      return;
    }

    lastFocusedCoordsRef.current = {
      latitude: focusLocation.latitude,
      longitude: focusLocation.longitude,
    };

    mapRef.current.animateToRegion(
      {
        latitude: focusLocation.latitude,
        longitude: focusLocation.longitude,
        latitudeDelta: focusLocation.latitudeDelta ?? 0.01,
        longitudeDelta: focusLocation.longitudeDelta ?? 0.01,
      },
      500,
    );
  }, [focusLocation?.latitude, focusLocation?.longitude, isMapReady]);

  // Fetch route automatically when showRoute is true and we have locations
  useEffect(() => {
    if (!showRoute) {
      setRoute(null);
      return;
    }

    if (allLocations.length >= 2) {
      // Create cache key from location IDs
      const cacheKey = allLocations.map(l => l.id).join('-');
      
      console.log('Fetching route for', allLocations.length, 'locations (key:', cacheKey + ')');
      fetchRoute(allLocations.map(loc => loc.coordinates), cacheKey);
    }
  }, [showRoute, JSON.stringify(allLocations.map(l => l.id))]);

  // Force map update when route is loaded to trigger Polyline render
  useEffect(() => {
    if (route && route.length > 0) {
      console.log('Route loaded, forcing map refresh');
      // Force MapView to re-render by incrementing key
      setMapKey(prev => prev + 1);
      
      // Fit to route after remount
      setTimeout(() => {
        if (mapRef.current && route.length >= 2) {
          console.log('Re-fitting to route after refresh');
          mapRef.current.fitToCoordinates(route, {
            edgePadding: { top: 80, right: 80, bottom: 80, left: 80 },
            animated: true,
          });
        }
      }, 500);
    }
  }, [route?.length]);

  return (
    <View style={styles.container}>
      <View style={styles.mapContainer}>
        {/* React Native Maps with OpenStreetMap Tiles */}
        <MapView
          key={`map-${mapKey}`}
          ref={mapRef}
          style={styles.map}
          provider={PROVIDER_DEFAULT}
          initialRegion={currentRegion}
          onMapReady={() => setIsMapReady(true)}
          loadingEnabled={true}
          moveOnMarkerPress={false}
          pitchEnabled={false}
          userInterfaceStyle="light"
        >
          {/* OpenStreetMap Tile Layer */}
          {/* WARNING: OSM's tile server is only for development/testing.
              For production, use a commercial provider (Mapbox, Maptiler) or self-host.
              See: https://operations.osmfoundation.org/policies/tiles/ */}
          <UrlTile
            urlTemplate={TILE_SERVER_URL}
            maximumZ={19}
            flipY={false}
            shouldReplaceMapContent={true}
            tileSize={256}
            zIndex={-1}
            offlineMode={false}
            {...(Platform.OS === 'android' && {
              // Android-specific props for proper tile loading
              tileCachePath: '/OSM/',
              tileCacheMaxAge: 86400, // 24 hours in seconds
            })}
          />

          {/* Route Line */}
          {route && route.length > 0 && (
            <Polyline
              key={`route-${route.length}`}
              coordinates={route}
              strokeColor="#3b82f6"
              strokeWidth={5}
              lineCap="round"
              lineJoin="round"
            />
          )}

          {/* Location Markers */}
          {allLocations.map((location, index) => {
            const markerColor =
              highlightedPlaceId && String(location.id) === String(highlightedPlaceId)
                ? '#c188ff'
                : theme.pin;
            return (
              <CustomMarkerView
                key={`marker-${location.id}-${index}`}
                location={location}
                index={index}
                markerColor={markerColor}
                itineraryMode={itineraryMode}
                onPress={onMarkerPress}
                onCalloutPress={onCalloutPress}
              />
            );
          })}
        </MapView>

        {/* Loading Indicator */}
        {(!isMapReady || isGeocoding) && (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color="#3b82f6" />
            <Text style={styles.loadingText}>Loading map...</Text>
          </View>
        )}

        {/* Route Loading Indicator */}
        {isLoadingRoute && (
          <View style={styles.routeLoadingContainer}>
            <ActivityIndicator size="small" color="#3b82f6" />
            <Text style={styles.routeLoadingText}>Calculating route...</Text>
          </View>
        )}

        {/* Info Notice */}
        <View style={styles.infoNotice}>
          <Text style={styles.infoText}>© OpenStreetMap contributors{route ? ` • Route: ${route.length} points` : ''}</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    paddingHorizontal: 0,
  },
  mapContainer: {
    width: '100%',
    height: '100%',
    backgroundColor: '#fafafa',
    overflow: 'hidden',
    borderTopWidth: 1,
    borderTopColor: '#e0e0e0',
  },
  map: {
    flex: 1,
  },
  loadingContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#fafafa',
  },
  loadingText: {
    marginTop: 10,
    fontSize: 14,
    color: '#666',
  },
  routeLoadingContainer: {
    position: 'absolute',
    top: 20,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 3,
  },
  routeLoadingText: {
    marginLeft: 8,
    fontSize: 12,
    color: '#3b82f6',
    fontWeight: '500',
  },
  // Custom marker styles
  customMarker: {
    alignItems: 'center',
  },
  markerPin: {
    width: 22,
    height: 22,
    borderRadius: 11,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#fff',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 2,
    elevation: 5,
  },
  markerDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#fff',
  },
  markerNumber: {
    color: '#fff',
    fontSize: 10,
    fontWeight: 'bold',
  },
  markerArrow: {
    width: 0,
    height: 0,
    borderLeftWidth: 5,
    borderRightWidth: 5,
    borderTopWidth: 7,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    marginTop: -2,
  },
  calloutContainer: {
    backgroundColor: '#fff',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minWidth: 150,
    maxWidth: 220,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 4,
  },
  calloutTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#222',
    marginBottom: 2,
  },
  calloutCategory: {
    fontSize: 11,
    color: '#777',
    marginBottom: 4,
  },
  calloutHint: {
    fontSize: 10,
    color: '#d2f47d',
    fontWeight: '500',
  },
  infoNotice: {
    position: 'absolute',
    bottom: 10,
    right: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 2,
    elevation: 2,
  },
  infoText: {
    fontSize: 10,
    color: '#666',
    fontWeight: '500',
  },
});