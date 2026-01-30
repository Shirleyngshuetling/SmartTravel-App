import React, { useState, useEffect } from 'react';
import { View, StyleSheet, Dimensions, Text, ActivityIndicator, Platform } from 'react-native';
import MapView, { Marker, Polyline, UrlTile, PROVIDER_DEFAULT } from 'react-native-maps';
import Constants from 'expo-constants';

const { width } = Dimensions.get('window');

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
export default function MapSection({ locations = [], recommendations = [], routeCoordinates = null, center = null }) {
  const [isMapReady, setIsMapReady] = useState(false);
  const [route, setRoute] = useState(null);
  const mapRef = React.useRef(null);

  // Default center (Nottingham)
  const defaultCenter = center || {
    latitude: 52.9548,
    longitude: -1.1581,
    latitudeDelta: 0.05,
    longitudeDelta: 0.05,
  };

  // Sample route coordinates for demo
  const demoRoute = routeCoordinates || [
    { latitude: 52.9548, longitude: -1.1581 }, // Start
    { latitude: 52.9570, longitude: -1.1560 }, // Waypoint 1
    { latitude: 52.9590, longitude: -1.1540 }, // End
  ];

  // Convert recommendations to location format
  const poiLocations = recommendations.map(poi => ({
    id: poi.id,
    name: poi.title,
    coordinates: { latitude: poi.lat, longitude: poi.lon },
    type: 'poi',
    category: poi.displayCategory || poi.category,
    rating: poi.rating,
  }));

  // Combine all locations (POIs + custom locations)
  const allLocations = [...poiLocations, ...locations];

  // Sample locations for demo (only if no real data)
  const demoLocations = allLocations.length > 0 ? allLocations : [
    { 
      id: 1, 
      name: 'Start Location', 
      coordinates: { latitude: 52.9548, longitude: -1.1581 },
      type: 'start' 
    },
    { 
      id: 2, 
      name: 'End Location', 
      coordinates: { latitude: 52.9590, longitude: -1.1540 },
      type: 'end' 
    },
  ];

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

  // Calculate region when POIs change and map is ready
  useEffect(() => {
    if (isMapReady && mapRef.current && demoLocations.length > 0) {
      const region = calculateRegion(demoLocations);
      // Use a timeout to ensure markers are rendered before animating
      setTimeout(() => {
        mapRef.current.animateToRegion(region, 500);
      }, 100); 
    }
  }, [recommendations.length, isMapReady]);

  /**
   * Fetch route from OpenRouteService API
   * @param {Array} coordinates - Array of [longitude, latitude] pairs
   */
  const fetchRoute = async (coordinates) => {
    const apiKey = Constants.expoConfig?.extra?.openRouteServiceKey;
    
    if (!apiKey) {
      console.warn('⚠️ OpenRouteService API key not found. Add OPENROUTESERVICE_API_KEY to .env');
      return;
    }

    try {
      // Convert {lat, lng} to [lng, lat] format for ORS API
      const coords = coordinates.map(c => [c.longitude, c.latitude]);
      
      const response = await fetch(
        'https://api.openrouteservice.org/v2/directions/driving-car',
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
        setRoute(routeCoords);
      }
    } catch (error) {
      console.error('Error fetching route:', error);
    }
  };

  // Example: Fetch route when locations change (optional)
  // useEffect(() => {
  //   if (demoLocations.length >= 2) {
  //     fetchRoute(demoLocations.map(loc => loc.coordinates));
  //   }
  // }, [demoLocations]);

  return (
    <View style={styles.container}>
      <View style={styles.mapContainer}>
        {/* React Native Maps with OpenStreetMap Tiles */}
        <MapView
          ref={mapRef}
          style={styles.map}
          provider={PROVIDER_DEFAULT}
          initialRegion={calculateRegion(demoLocations)}
          onMapReady={() => setIsMapReady(true)}
          loadingEnabled={true}
          moveOnMarkerPress={false}
          pitchEnabled={false}
        >
          {/* OpenStreetMap Tile Layer */}
          <UrlTile
            urlTemplate="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
            maximumZ={19}
            flipY={false}
          />

          {/* Route Line */}
          {(route || routeCoordinates) && (
            <Polyline
              coordinates={route || demoRoute}
              strokeColor="#3b82f6"
              strokeWidth={5}
              lineCap="round"
              lineJoin="round"
            />
          )}

          {/* Location Markers - Using custom views to prevent disappearing on zoom */}
          {demoLocations.map((location) => {
            const markerColor = location.type === 'poi' ? '#ae3cff' : location.type === 'start' ? '#ef4444' : '#3b82f6';
            return (
              <Marker
                key={`marker-${location.id}`}
                coordinate={location.coordinates}
                title={location.name}
                description={location.category ? `${location.category}${location.rating ? ` • ⭐ ${location.rating}` : ''}` : undefined}
                tracksViewChanges={false}
                anchor={{ x: 0.5, y: 1 }}
              >
                <View style={styles.customMarker}>
                  <View style={[styles.markerPin, { backgroundColor: markerColor }]}>
                    <View style={styles.markerDot} />
                  </View>
                  <View style={[styles.markerArrow, { borderTopColor: markerColor }]} />
                </View>
              </Marker>
            );
          })}
        </MapView>

        {/* Loading Indicator */}
        {!isMapReady && (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color="#3b82f6" />
            <Text style={styles.loadingText}>Loading map...</Text>
          </View>
        )}

        {/* Info Notice */}
        <View style={styles.infoNotice}>
          <Text style={styles.infoText}>🗺️ OpenStreetMap</Text>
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
  // Custom marker styles to prevent disappearing on zoom
  customMarker: {
    alignItems: 'center',
  },
  markerPin: {
    width: 24,
    height: 24,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#fff',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 2,
    elevation: 3,
  },
  markerDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#fff',
  },
  markerArrow: {
    width: 0,
    height: 0,
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderTopWidth: 8,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    marginTop: -2,
  },
  markerContainer: {
    width: 20,
    height: 20,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  startMarker: {
    backgroundColor: '#ef4444',
  },
  endMarker: {
    backgroundColor: '#3b82f6',
    fontWeight: '500',
  },
});