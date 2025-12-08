import * as React from "react";
import { useState, useEffect } from "react";
import { Ionicons } from "@expo/vector-icons";
import {
  ScrollView,
  Text,
  StyleSheet,
  View,
  TextInput,
  Pressable,
  Platform,
  KeyboardAvoidingView,
  TouchableOpacity,
  Alert,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useFonts } from 'expo-font'; 
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation } from '@react-navigation/native';
import BottomBar from "../components/BottomBar";
import { useFavorites } from '../contexts/FavoritesContext';
import { useTripContext } from '../contexts/TripContext';
import {
  FontFamily,
  Color,
} from "../GlobalStyles";

const Tripbag = () => {
  const navigation = useNavigation();
  const [fontsLoaded, fontError] = useFonts({
    'OceanTrace': require('../assets/fonts/OceanTrace.ttf'),
  });

  const { addPlaceToTrip } = useTripContext();

  const [activeFilter, setActiveFilter] = useState("All");

  const [selectedForArrange, setSelectedForArrange] = useState({});


    id: place.id,
    name: place.title,
    category: place.category,
    rating: place.rating,
  };


    const groups = {};
    tripbagPlaces.forEach(place => {

    }

    const sections = [];
        sections.push({
        });
      }
    });

    return sections;
  };

  const smartRecommendSections = getSmartRecommendSections();

  const getPlacesNotInSmartRecommend = () => {

    const placesInSmartRecommend = new Set();
    smartRecommendSections.forEach(section => {
    });

    return tripbagPlaces.filter(place => !placesInSmartRecommend.has(place.id));
  };

  const remainingPlaces = getPlacesNotInSmartRecommend();

  const toggleCheckbox = (placeId) => {
    setSelectedForArrange(prev => ({
      ...prev,
      [placeId]: !prev[placeId],
    }));
  };

  const handleDelete = (placeId) => {
    const placeData = favoritePlaces.find(p => p.id === placeId);
    if (placeData) {
      toggleFavorite(placeId, placeData);
    }
  };

  const handleArrangeMap = () => {
    const selectedPlaceIds = Object.keys(selectedForArrange).filter(id => selectedForArrange[id]);
    
    if (selectedPlaceIds.length === 0) {
      return;
    }
    const selectedPlaces = favoritePlaces.filter(place => 
      selectedPlaceIds.includes(place.id)
    );
    navigation.navigate('Roadmap');
  };

  const selectedCount = Object.values(selectedForArrange).filter(Boolean).length;

  const EmptyState = () => (
    <View style={styles.emptyContainer}>
      <Ionicons name="bag-outline" size={80} color="#d0d0d0" />
      <Text style={styles.emptyTitle}>Your Tripbag is empty</Text>
    </View>
  );

  return (
    <View style={styles.container}>
      <LinearGradient
        style={styles.topBar}
        locations={[0, 0.76]}
        colors={["#ae3cff", Color.colorPlum]}
      >
        <SafeAreaView edges={['top']} style={styles.safeArea}>
          <Text style={styles.smarttravel}>SmartTravel</Text>
        </SafeAreaView>

        <View style={styles.upperBar}>
          <View style={styles.locationWeatherContainer}>
            <View style={styles.locationRow}>
              <View style={styles.locationWithIcon}>
                <Ionicons name="location" size={14} color={Color.colorLemonchiffon} />
                <Text style={styles.locationText}>Nottingham</Text>
              </View>
            </View>
          </View>
          
          <View style={styles.searchContainer}>
            <Ionicons name="search" size={18} color="#ccc" />
            <TextInput
              style={styles.searchInput}
              placeholder="Make your final decision"
              placeholderTextColor="#ccc"
            />
          </View>
        </View>
      </LinearGradient>

      <KeyboardAvoidingView
        style={styles.contentContainer}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        {tripbagPlaces.length === 0 ? (
          <ScrollView style={styles.scrollView} contentContainerStyle={styles.scrollContent}>
            <EmptyState />
          </ScrollView>
        ) : (
          <>
            <View style={styles.headerSection}>
              <Text style={styles.selectionText}>
                Select places and Sketch your map !
              </Text>
                <Text style={styles.arrangeButtonText}>
                  Arrange your map ({selectedCount} places)
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.filterContainer}>
              {filterTabs.map((tab) => (
                <Pressable
                  key={tab}
                  style={[
                    styles.filterTab,
                    activeFilter === tab && styles.activeFilterTab
                  ]}
                  onPress={() => setActiveFilter(tab)}
                >
                  <Text
                    style={[
                      styles.filterText,
                      activeFilter === tab && styles.activeFilterText,
                    ]}
                  >
                    {tab}
                  </Text>
                </Pressable>
              ))}
            </View>

            <ScrollView
              style={styles.scrollView}
              contentContainerStyle={styles.scrollContent}
              showsVerticalScrollIndicator={false}
            >
                            />
                          ))}

              {activeFilter === "All" && remainingPlaces.length > 0 && (
                  {remainingPlaces.map((place) => (
                    <PlaceCard
                      key={place.id}
                      onToggleCheckbox={() => toggleCheckbox(place.id)}
                      onDelete={() => handleDelete(place.id)}
                    />
                  ))}
                </View>
              )}

              {activeFilter !== "All" && (
                <>
                  {filteredPlaces.map((place) => (
                    <PlaceCard
                      key={place.id}
                      onToggleCheckbox={() => toggleCheckbox(place.id)}
                      onDelete={() => handleDelete(place.id)}
                    />
                  ))}
                </>
              )}
              
              <View style={styles.bottomSpacer} />
            </ScrollView>
          </>
        )}

        <BottomBar activeTab="Tripbag" />
      </KeyboardAvoidingView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f5f5f5",
  },
  topBar: {
    width: "100%",
    paddingBottom: 16,
  },
  safeArea: {
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 6,
    paddingBottom: 12,
  },
  smarttravel: {
    fontSize: 20,
    fontFamily: "OceanTrace",
    color: Color.colorWhite,
    fontWeight: "500",
  },
  upperBar: {
    width: "100%",
    paddingHorizontal: 16,
  },
  locationWeatherContainer: {
    marginBottom: 12,
  },
  locationRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  locationWithIcon: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  locationText: {
    fontFamily: FontFamily.interSemiBold,
    fontWeight: "600",
    color: Color.colorLemonchiffon,
  },
  searchContainer: {
    backgroundColor: Color.colorWhite,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
  },
  searchInput: {
    fontSize: 13,
    fontFamily: FontFamily.interRegular,
    color: Color.colorBlack,
    flex: 1,
    marginLeft: 8,
  },
  contentContainer: {
    flex: 1,
  },
  headerSection: {
    backgroundColor: Color.colorWhite,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
  },
  selectionText: {
    fontSize: 15,
    fontFamily: FontFamily.interSemiBold,
    color: Color.colorBlack,
    marginBottom: 12,
  },
  arrangeButton: {
    backgroundColor: "#ffb7c5",
    borderRadius: 25,
    paddingVertical: 14,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  arrangeButtonText: {
    fontSize: 15,
    fontFamily: FontFamily.interSemiBold,
    color: Color.colorWhite,
    fontWeight: "600",
    textAlign: "center",
  },
  filterContainer: {
    paddingVertical: 12,
    backgroundColor: Color.colorWhite,
  },
  filterTab: {
  },
  activeFilterTab: {
    borderBottomWidth: 2,
    borderBottomColor: Color.colorBlack,
  },
  filterText: {
    fontSize: 13,
    fontFamily: FontFamily.interMedium,
    color: "#999",
  },
  activeFilterText: {
    color: Color.colorBlack,
    fontWeight: "600",
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingTop: 16,
    paddingBottom: 100,
  },
  emptyContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 100,
    paddingHorizontal: 40,
  },
  emptyTitle: {
    fontSize: 20,
    fontFamily: FontFamily.interSemiBold,
    color: Color.colorBlack,
    marginTop: 20,
    marginBottom: 8,
  },
  emptyText: {
    fontSize: 14,
    fontFamily: FontFamily.interRegular,
    color: "#999",
    textAlign: "center",
    lineHeight: 20,
  },
  bottomSpacer: {
    height: 20,
  },
});

export default Tripbag;