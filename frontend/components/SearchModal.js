/**
 * SearchModal - With Category Tabs and Date Picker
 * Houses: Check-in/Check-out dates
 * Food & Attractions: Single date picker
 */

import React, { useState } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

const SearchModal = ({ visible, onClose, onSearch }) => {
  const [showNoResults, setShowNoResults] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState('Attractions');
  const [destination, setDestination] = useState('');
  const [checkIn, setCheckIn] = useState('');
  const [checkOut, setCheckOut] = useState('');
  const [selectedDate, setSelectedDate] = useState('');
  const [adults, setAdults] = useState(1);
  const [children, setChildren] = useState(0);

  const categories = [
    { name: 'Houses', icon: 'home' },
    { name: 'Food', icon: 'restaurant' },
    { name: 'Attractions', icon: 'compass' },
  ];

  const popularCities = ['London', 'Paris', 'Tokyo', 'New York', 'Barcelona', 'Dubai'];

  // Generate calendar dates (next 30 days)
  const generateCalendarDates = () => {
    const dates = [];
    const today = new Date();
    
    for (let i = 0; i < 30; i++) {
      const date = new Date(today);
      date.setDate(today.getDate() + i);
      dates.push(date);
    }
    
    return dates;
  };

  const calendarDates = generateCalendarDates();

  const formatDate = (date) => {
    return date.toISOString().split('T')[0];
  };

  const formatDisplayDate = (date) => {
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return {
      day: days[date.getDay()],
      date: date.getDate(),
      month: months[date.getMonth()],
    };
  };

  const handleDateSelect = (date) => {
    const dateStr = formatDate(date);
    
    if (selectedCategory === 'Houses') {
      // For houses, set check-in and check-out
      if (!checkIn || (checkIn && checkOut)) {
        // Start new selection
        setCheckIn(dateStr);
        setCheckOut('');
      } else if (checkIn && !checkOut) {
        // Set check-out
        if (new Date(dateStr) > new Date(checkIn)) {
          setCheckOut(dateStr);
        } else {
          // If selected date is before check-in, reset
          setCheckIn(dateStr);
          setCheckOut('');
        }
      }
    } else {
      // For Food and Attractions, just set single date
      setSelectedDate(dateStr);
    }
  };

  const isDateInRange = (date) => {
    if (selectedCategory !== 'Houses') return false;
    if (!checkIn || !checkOut) return false;
    
    const dateStr = formatDate(date);
    return dateStr >= checkIn && dateStr <= checkOut;
  };

  const isDateSelected = (date) => {
    const dateStr = formatDate(date);
    
    if (selectedCategory === 'Houses') {
      return dateStr === checkIn || dateStr === checkOut;
    } else {
      return dateStr === selectedDate;
    }
  };

  const handleSearch = () => {
    // Show no results screen
    setShowNoResults(true);
    
    const searchData = {
      category: selectedCategory,
      destination,
      adults,
      children,
    };

    if (selectedCategory === 'Houses') {
      searchData.dates = { checkIn, checkOut };
    } else {
      searchData.date = selectedDate;
    }

    // Still pass search data to parent (for future use)
    onSearch(searchData);
  };

  const handleReset = () => {
    setDestination('');
    setCheckIn('');
    setCheckOut('');
    setSelectedDate('');
    setAdults(1);
    setChildren(0);
    setShowNoResults(false);
    setSelectedCategory('Attractions');
  };

  const isSearchValid = () => {
    if (!destination) return false;
    
    if (selectedCategory === 'Houses') {
      return checkIn && checkOut;
    } else {
      return selectedDate !== '';
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={false}
      onRequestClose={onClose}
    >
      <View style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.iconButton}>
            <Ionicons name="close" size={28} color="#333" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Plan your trip</Text>
          <TouchableOpacity onPress={handleReset} style={styles.iconButton}>
            <Text style={styles.resetText}>Reset</Text>
          </TouchableOpacity>
        </View>

        {/* Category Tabs */}
        <View style={styles.categoryContainer}>
          {categories.map((category) => (
            <TouchableOpacity
              key={category.name}
              style={[
                styles.categoryTab,
                selectedCategory === category.name && styles.categoryTabActive,
              ]}
              onPress={() => setSelectedCategory(category.name)}
            >
              <Ionicons
                name={category.icon}
                size={20}
                color={selectedCategory === category.name ? '#fff' : '#666'}
              />
              <Text
                style={[
                  styles.categoryText,
                  selectedCategory === category.name && styles.categoryTextActive,
                ]}
              >
                {category.name}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
          {showNoResults ? (
            /* No Results View */
            <View style={styles.noResultsContainer}>
              <Ionicons name="search-outline" size={80} color="#ccc" />
              <Text style={styles.noResultsTitle}>No results found</Text>
              <Text style={styles.noResultsSubtitle}>
                We couldn't find any {selectedCategory.toLowerCase()} in "{destination}" for your selected dates.{'\n'}
                Try adjusting your search criteria.
              </Text>
              <TouchableOpacity 
                style={styles.retryButton} 
                onPress={() => setShowNoResults(false)}
              >
                <Text style={styles.retryButtonText}>Edit Search</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <>
          {/* Where Section */}
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Ionicons name="location" size={24} color="#ae3cff" />
              <Text style={styles.sectionTitle}>Where</Text>
            </View>
            
            <TextInput
              style={styles.input}
              placeholder="Enter destination"
              value={destination}
              onChangeText={setDestination}
            />

            <Text style={styles.subsectionTitle}>Popular destinations</Text>
            <View style={styles.cityGrid}>
              {popularCities.map((city, index) => (
                <TouchableOpacity
                  key={index}
                  style={styles.cityButton}
                  onPress={() => setDestination(city)}
                >
                  <Text style={styles.cityText}>{city}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          {/* When Section */}
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Ionicons name="calendar" size={24} color="#ae3cff" />
              <Text style={styles.sectionTitle}>
                {selectedCategory === 'Houses' ? 'Check-in & Check-out' : 'When'}
              </Text>
            </View>

            {/* Date Display */}
            {selectedCategory === 'Houses' ? (
              <View style={styles.dateDisplay}>
                <View style={styles.dateBox}>
                  <Text style={styles.dateLabel}>Check-in</Text>
                  <Text style={styles.dateValue}>
                    {checkIn || 'Select date'}
                  </Text>
                </View>
                <Ionicons name="arrow-forward" size={20} color="#999" />
                <View style={styles.dateBox}>
                  <Text style={styles.dateLabel}>Check-out</Text>
                  <Text style={styles.dateValue}>
                    {checkOut || 'Select date'}
                  </Text>
                </View>
              </View>
            ) : (
              <View style={styles.singleDateDisplay}>
                <Text style={styles.dateLabel}>Selected Date</Text>
                <Text style={styles.dateValue}>
                  {selectedDate || 'Select a date'}
                </Text>
              </View>
            )}

            {/* Calendar Grid */}
            <View style={styles.calendar}>
              <View style={styles.weekDays}>
                {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((day, index) => (
                  <Text key={index} style={styles.weekDayText}>{day}</Text>
                ))}
              </View>
              
              <View style={styles.datesGrid}>
                {calendarDates.map((date, index) => {
                  const display = formatDisplayDate(date);
                  const selected = isDateSelected(date);
                  const inRange = isDateInRange(date);
                  
                  return (
                    <TouchableOpacity
                      key={index}
                      style={[
                        styles.dateCell,
                        selected && styles.dateCellSelected,
                        inRange && !selected && styles.dateCellInRange,
                      ]}
                      onPress={() => handleDateSelect(date)}
                    >
                      <Text style={styles.dayText}>{display.day}</Text>
                      <Text style={[
                        styles.dateText,
                        selected && styles.dateTextSelected,
                      ]}>
                        {display.date}
                      </Text>
                      <Text style={styles.monthText}>{display.month}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </View>

          {/* Who Section */}
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Ionicons name="people" size={24} color="#ae3cff" />
              <Text style={styles.sectionTitle}>Who</Text>
            </View>

            <View style={styles.guestRow}>
              <Text style={styles.guestLabel}>Adults</Text>
              <View style={styles.counter}>
                <TouchableOpacity
                  style={styles.counterButton}
                  onPress={() => setAdults(Math.max(1, adults - 1))}
                >
                  <Ionicons name="remove" size={24} color="#333" />
                </TouchableOpacity>
                <Text style={styles.counterValue}>{adults}</Text>
                <TouchableOpacity
                  style={styles.counterButton}
                  onPress={() => setAdults(adults + 1)}
                >
                  <Ionicons name="add" size={24} color="#333" />
                </TouchableOpacity>
              </View>
            </View>

            <View style={styles.guestRow}>
              <Text style={styles.guestLabel}>Children</Text>
              <View style={styles.counter}>
                <TouchableOpacity
                  style={styles.counterButton}
                  onPress={() => setChildren(Math.max(0, children - 1))}
                >
                  <Ionicons name="remove" size={24} color="#333" />
                </TouchableOpacity>
                <Text style={styles.counterValue}>{children}</Text>
                <TouchableOpacity
                  style={styles.counterButton}
                  onPress={() => setChildren(children + 1)}
                >
                  <Ionicons name="add" size={24} color="#333" />
                </TouchableOpacity>
              </View>
            </View>
          </View>

          <View style={{ height: 100 }} />
          </>
          )}
        </ScrollView>

        {/* Search Button */}
        <View style={styles.footer}>
          <TouchableOpacity
            style={[
              styles.searchButton,
              !isSearchValid() && styles.searchButtonDisabled
            ]}
            onPress={handleSearch}
            disabled={!isSearchValid()}
          >
            <Ionicons name="search" size={20} color="#fff" />
            <Text style={styles.searchButtonText}>
              Search {selectedCategory}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 16,
    paddingTop: 50,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
  iconButton: {
    padding: 8,
    width: 60,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#333',
  },
  resetText: {
    fontSize: 16,
    color: '#ae3cff',
    fontWeight: '600',
  },
  categoryContainer: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 16,
    backgroundColor: '#f9f9f9',
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
    gap: 8,
  },
  categoryTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#e0e0e0',
    gap: 6,
  },
  categoryTabActive: {
    backgroundColor: '#ae3cff',
    borderColor: '#ae3cff',
  },
  categoryText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#666',
  },
  categoryTextActive: {
    color: '#fff',
  },
  content: {
    flex: 1,
    paddingHorizontal: 20,
  },
  section: {
    marginTop: 24,
    marginBottom: 16,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#333',
    marginLeft: 12,
  },
  input: {
    backgroundColor: '#f5f5f5',
    borderRadius: 12,
    padding: 16,
    fontSize: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#e0e0e0',
  },
  subsectionTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#666',
    marginTop: 8,
    marginBottom: 12,
  },
  cityGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  cityButton: {
    backgroundColor: '#f5f5f5',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#e0e0e0',
  },
  cityText: {
    fontSize: 14,
    color: '#333',
    fontWeight: '500',
  },
  dateDisplay: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#f5f5f5',
    padding: 16,
    borderRadius: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#e0e0e0',
  },
  dateBox: {
    flex: 1,
  },
  singleDateDisplay: {
    backgroundColor: '#f5f5f5',
    padding: 16,
    borderRadius: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#e0e0e0',
  },
  dateLabel: {
    fontSize: 12,
    color: '#666',
    marginBottom: 4,
  },
  dateValue: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
  },
  calendar: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#e0e0e0',
  },
  weekDays: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginBottom: 12,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  weekDayText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#999',
    width: 42,
    textAlign: 'center',
  },
  datesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-around',
  },
  dateCell: {
    width: 42,
    paddingVertical: 8,
    paddingHorizontal: 4,
    marginVertical: 4,
    alignItems: 'center',
    borderRadius: 8,
    backgroundColor: '#fff',
  },
  dateCellSelected: {
    backgroundColor: '#ae3cff',
  },
  dateCellInRange: {
    backgroundColor: '#f0e6ff',
  },
  dayText: {
    fontSize: 9,
    color: '#999',
    marginBottom: 2,
  },
  dateText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
  },
  dateTextSelected: {
    color: '#fff',
  },
  monthText: {
    fontSize: 9,
    color: '#999',
    marginTop: 2,
  },
  guestRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  guestLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
  },
  counter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 20,
  },
  counterButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#333',
    alignItems: 'center',
    justifyContent: 'center',
  },
  counterValue: {
    fontSize: 18,
    fontWeight: '600',
    color: '#333',
    minWidth: 30,
    textAlign: 'center',
  },
  footer: {
    padding: 20,
    paddingBottom: 30,
    borderTopWidth: 1,
    borderTopColor: '#eee',
  },
  searchButton: {
    backgroundColor: '#ae3cff',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    borderRadius: 12,
    gap: 8,
  },
  searchButtonDisabled: {
    backgroundColor: '#ccc',
  },
  searchButtonText: {
    fontSize: 18,
    fontWeight: '700',
    color: '#fff',
  },
  noResultsContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 80,
    paddingHorizontal: 40,
  },
  noResultsTitle: {
    fontSize: 24,
    fontWeight: '700',
    color: '#333',
    marginTop: 20,
    textAlign: 'center',
  },
  noResultsSubtitle: {
    fontSize: 15,
    color: '#666',
    textAlign: 'center',
    marginTop: 12,
    lineHeight: 22,
  },
  retryButton: {
    marginTop: 32,
    paddingVertical: 14,
    paddingHorizontal: 32,
    borderRadius: 12,
    backgroundColor: '#f0e6ff',
    borderWidth: 1,
    borderColor: '#ae3cff',
  },
  retryButtonText: {
    color: '#ae3cff',
    fontWeight: '700',
    fontSize: 16,
  },
});

export default SearchModal;