import React from 'react';
import { View, StyleSheet, Dimensions, Text } from 'react-native';
import Svg, { Path, Circle, Polyline, Text as SvgText, Line, G } from 'react-native-svg';

const { width } = Dimensions.get('window');

export default function MapSection() {
  return (
    <View style={styles.container}>
      <View style={styles.mapContainer}>
        {/* 
          PLACEHOLDER FOR GOOGLE MAPS API INTEGRATION
          
          To integrate Google Maps:
          1. Install: expo install react-native-maps
          2. Get Google Maps API key from Google Cloud Console
          3. Add API key to app.json:
             "android": {
               "config": {
                 "googleMaps": {
                   "apiKey": "YOUR_API_KEY"
                 }
               }
             },
             "ios": {
               "config": {
                 "googleMapsApiKey": "YOUR_API_KEY"
               }
             }
          4. Replace this placeholder with MapView component:
             import MapView, { Marker, Polyline } from 'react-native-maps';
             
             <MapView
               style={styles.map}
               initialRegion={{
                 latitude: 52.9548,
                 longitude: -1.1581,
                 latitudeDelta: 0.05,
                 longitudeDelta: 0.05,
               }}
             >
               <Marker
                 coordinate={{ latitude: 52.9548, longitude: -1.1581 }}
                 title="Oakswood Avenue"
                 pinColor="red"
               />
               <Marker
                 coordinate={{ latitude: 52.9448, longitude: -1.1481 }}
                 title="Millwood Street"
                 pinColor="blue"
               />
               <Polyline
                 coordinates={[
                   { latitude: 52.9548, longitude: -1.1581 },
                   { latitude: 52.9498, longitude: -1.1531 },
                   { latitude: 52.9448, longitude: -1.1481 },
                 ]}
                 strokeColor="#3b82f6"
                 strokeWidth={4}
               />
             </MapView>
        */}
        
        {/* Temporary SVG Map Placeholder */}
        <View style={styles.mapBackground}>
          <Svg
            height="100%"
            width="100%"
            viewBox="0 0 350 280"
            style={styles.svg}
          >
            {/* Map Grid Background */}
            <G opacity="0.3">
              {[30, 60, 90, 120, 150, 180, 210, 240].map((y) => (
                <Line
                  key={`h-${y}`}
                  x1="20"
                  y1={y}
                  x2="330"
                  y2={y}
                  stroke="#d0d0d0"
                  strokeWidth="1"
                />
              ))}
              {[40, 80, 120, 160, 200, 240, 280, 320].map((x) => (
                <Line
                  key={`v-${x}`}
                  x1={x}
                  y1="20"
                  x2={x}
                  y2="260"
                  stroke="#d0d0d0"
                  strokeWidth="1"
                />
              ))}
            </G>

            {/* Street Names - Light gray rectangles */}
            <G opacity="0.6">
              <Path
                d="M 60 80 L 100 80 L 100 90 L 60 90 Z"
                fill="#e8e8e8"
              />
              <Path
                d="M 180 180 L 240 180 L 240 190 L 180 190 Z"
                fill="#e8e8e8"
              />
              <Path
                d="M 260 100 L 310 100 L 310 110 L 260 110 Z"
                fill="#e8e8e8"
              />
            </G>

            {/* Green parks/areas */}
            <Circle cx="80" cy="200" r="20" fill="#a8d5ba" opacity="0.5" />
            <Circle cx="280" cy="150" r="25" fill="#a8d5ba" opacity="0.5" />
            <Path
              d="M 140 240 L 160 240 L 160 260 L 140 260 Z"
              fill="#a8d5ba"
              opacity="0.5"
            />

            {/* Route Path */}
            <Polyline
              points="165,50 170,75 175,100 178,125 180,150 182,175 185,200"
              stroke="#3b82f6"
              strokeWidth="5"
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Start Location Pin - Red */}
            <Circle cx="165" cy="50" r="10" fill="#ef4444" />
            <Circle cx="165" cy="50" r="6" fill="#fff" />
            <Circle cx="165" cy="50" r="3" fill="#ef4444" />

            {/* End Location Pin - Blue */}
            <Circle cx="185" cy="200" r="10" fill="#3b82f6" />
            <Circle cx="185" cy="200" r="6" fill="#fff" />
            <Circle cx="185" cy="200" r="3" fill="#3b82f6" />

            {/* Location Labels */}
            <SvgText 
              x="175" 
              y="45" 
              fontSize="11" 
              fill="#333" 
              fontWeight="600"
            >
              Oakswood Avenue
            </SvgText>
            <SvgText 
              x="125" 
              y="170" 
              fontSize="10" 
              fill="#666"
            >
              Winter Street
            </SvgText>
            <SvgText 
              x="195" 
              y="215" 
              fontSize="11" 
              fill="#333" 
              fontWeight="600"
            >
              Millwood Street
            </SvgText>
            <SvgText 
              x="265" 
              y="107" 
              fontSize="9" 
              fill="#666"
            >
              Queensway
            </SvgText>
          </Svg>

          {/* Overlay text for API integration reminder */}
          <View style={styles.apiNotice}>
            <Text style={styles.apiNoticeText}>
              📍 Map Placeholder - Ready for Google Maps API
            </Text>
          </View>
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
  mapBackground: {
    flex: 1,
    backgroundColor: '#fafafa',
    position: 'relative',
  },
  svg: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
  map: {
    width: '100%',
    height: '100%',
  },
  apiNotice: {
    position: 'absolute',
    bottom: 10,
    left: 10,
    right: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    padding: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  apiNoticeText: {
    fontSize: 11,
    color: '#666',
    fontWeight: '500',
  },
});